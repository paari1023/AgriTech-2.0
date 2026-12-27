package logisticshttp

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"path/filepath"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/paari1023/AgriTech/backend/internal/database"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/adapters/outbound/storage"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application/ports"
	"github.com/paari1023/AgriTech/backend/internal/shared/httpx"
)

const (
	signedURLExpirySeconds = 60
	maxMultipartMemory     = 6 << 20 // 6 MB ceiling
)

var errApprovedDocument = errors.New("approved document cannot be removed")

var colomboLocation = func() *time.Location {
	loc, err := time.LoadLocation("Asia/Colombo")
	if err != nil {
		return time.FixedZone("Asia/Colombo", 5*60*60+30*60)
	}
	return loc
}()

func colomboToday(now time.Time) string {
	return now.In(colomboLocation).Format("2006-01-02")
}

type DocumentRecord struct {
	ID              string  `json:"id"`
	DocumentType    string  `json:"documentType"`
	FileName        string  `json:"fileName"`
	MimeType        string  `json:"mimeType,omitempty"`
	SizeBytes       int64   `json:"sizeBytes,omitempty"`
	ExpiryDate      *string `json:"expiryDate,omitempty"`
	Status          string  `json:"status"`
	RejectionReason string  `json:"rejectionReason,omitempty"`
	UploadedAt      string  `json:"uploadedAt,omitempty"`
}

type DocumentsHandler struct {
	db        *database.Pool
	storage   ports.DocumentStorage
	identity  *identityhttp.Handler
	appOrigin string
	logger    *slog.Logger
}

func NewDocumentsHandler(
	db *database.Pool,
	store ports.DocumentStorage,
	identity *identityhttp.Handler,
	appOrigin string,
	logger *slog.Logger,
) *DocumentsHandler {
	return &DocumentsHandler{
		db:        db,
		storage:   store,
		identity:  identity,
		appOrigin: strings.TrimRight(strings.TrimSpace(appOrigin), "/"),
		logger:    logger,
	}
}

func (h *DocumentsHandler) Register(mux *http.ServeMux) {
	if h.identity == nil {
		return
	}
	driverMW := func(fn http.HandlerFunc) http.Handler {
		return h.identity.Authenticate(identityhttp.RequireRole("driver", fn))
	}
	ownerMW := func(fn http.HandlerFunc) http.Handler {
		return h.identity.Authenticate(identityhttp.RequireRole("vehicle_owner", fn))
	}

	mux.Handle("POST /api/logistics/driver/documents", driverMW(h.uploadDriverDocument))
	mux.Handle("GET /api/logistics/driver/documents/{id}/signed-url", driverMW(h.signDriverDocument))
	mux.Handle("DELETE /api/logistics/driver/documents/{id}", driverMW(h.deleteDriverDocument))

	mux.Handle("GET /api/logistics/vehicle-owner/vehicles/{id}/documents", ownerMW(h.listVehicleDocuments))
	mux.Handle("POST /api/logistics/vehicle-owner/vehicles/{id}/documents", ownerMW(h.uploadVehicleDocument))
	mux.Handle("GET /api/logistics/vehicle-owner/vehicles/{id}/documents/{docId}/signed-url", ownerMW(h.signVehicleDocument))
	mux.Handle("DELETE /api/logistics/vehicle-owner/vehicles/{id}/documents/{docId}", ownerMW(h.deleteVehicleDocument))
}

func (h *DocumentsHandler) sameOrigin(w http.ResponseWriter, r *http.Request) bool {
	if h.appOrigin == "" || r.Header.Get("Origin") == "" || r.Header.Get("Origin") != h.appOrigin {
		httpx.Error(w, http.StatusForbidden, "Request origin is not permitted.")
		return false
	}
	return true
}

func (h *DocumentsHandler) withTx(ctx context.Context, userID string, fn func(pgx.Tx) error) error {
	tx, err := h.db.Begin(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = tx.Rollback(ctx) }()
	if err := database.WithPrincipal(ctx, tx, userID); err != nil {
		return err
	}
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func readUploadedFile(w http.ResponseWriter, r *http.Request) (data []byte, origName string, contentType string, ext string, ok bool) {
	r.Body = http.MaxBytesReader(w, r.Body, maxMultipartMemory)
	if err := r.ParseMultipartForm(maxMultipartMemory); err != nil {
		var maxErr *http.MaxBytesError
		if errors.As(err, &maxErr) {
			httpx.Error(w, http.StatusRequestEntityTooLarge, "File exceeds the 5 MB size limit.")
			return nil, "", "", "", false
		}
		httpx.Error(w, http.StatusBadRequest, "Invalid multipart upload request.")
		return nil, "", "", "", false
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "Please attach a JPG, PNG, or PDF file.")
		return nil, "", "", "", false
	}
	defer file.Close()

	limited := io.LimitReader(file, storage.MaxDocumentSizeBytes+1)
	raw, err := io.ReadAll(limited)
	if err != nil {
		httpx.Error(w, http.StatusBadRequest, "Could not read uploaded file.")
		return nil, "", "", "", false
	}
	ct, detectedExt, err := storage.ValidateDocumentBytes(raw)
	if err != nil {
		switch {
		case errors.Is(err, storage.ErrDocumentTooLarge):
			httpx.Error(w, http.StatusRequestEntityTooLarge, "File exceeds the 5 MB size limit.")
		case errors.Is(err, storage.ErrDocumentEmpty):
			httpx.Error(w, http.StatusBadRequest, "Uploaded file is empty.")
		default:
			httpx.Error(w, http.StatusBadRequest, "Only valid JPG, PNG, and PDF files are allowed.")
		}
		return nil, "", "", "", false
	}
	cleanName := filepath.Base(strings.TrimSpace(header.Filename))
	if cleanName == "" || cleanName == "." || cleanName == "/" {
		cleanName = "document" + detectedExt
	}
	return raw, cleanName, ct, detectedExt, true
}

func isValidDriverDocType(docType string) bool {
	return docType == "licence_front" || docType == "licence_back"
}

func isValidVehicleDocType(docType string) bool {
	return docType == "registration_book" || docType == "insurance" || docType == "revenue_license"
}

func sanitizeDisplayFileName(name, fallback string) string {
	cleaned := filepath.Base(strings.TrimSpace(name))
	if cleaned == "" || cleaned == "." || cleaned == "/" {
		cleaned = fallback
	}
	runes := []rune(cleaned)
	if len(runes) > 120 {
		cleaned = string(runes[:120])
	}
	return cleaned
}

func (h *DocumentsHandler) uploadDriverDocument(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	data, origName, contentType, ext, fileOK := readUploadedFile(w, r)
	if !fileOK {
		return
	}
	docType := strings.TrimSpace(r.FormValue("documentType"))
	if !isValidDriverDocType(docType) {
		httpx.Error(w, http.StatusBadRequest, "Document type must be licence_front or licence_back.")
		return
	}
	fallbackName := "License front"
	if docType == "licence_back" {
		fallbackName = "License back"
	}
	displayFileName := sanitizeDisplayFileName(origName, fallbackName)
	randName, err := storage.RandomObjectName(ext)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "Could not generate storage name.")
		return
	}
	objectPath := "drivers/" + principal.UserID + "/" + randName

	if err := h.storage.Upload(r.Context(), objectPath, contentType, data); err != nil {
		if h.logger != nil {
			h.logger.Error("driver document upload failed", "error", err)
		}
		httpx.Error(w, http.StatusBadGateway, "Unable to store document. Please retry.")
		return
	}

	var doc DocumentRecord
	var oldPath string
	err = h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		_ = tx.QueryRow(r.Context(), `
			SELECT storage_path FROM identity.verification_documents
			WHERE user_id = $1::uuid AND document_type = $2
			LIMIT 1
		`, principal.UserID, docType).Scan(&oldPath)
		return tx.QueryRow(r.Context(), `
			INSERT INTO identity.verification_documents (user_id, document_type, storage_path, original_file_name, status)
			VALUES ($1::uuid, $2, $3, $4, 'pending')
			ON CONFLICT (user_id, document_type) WHERE document_type IN ('licence_front', 'licence_back') DO UPDATE
			SET storage_path = EXCLUDED.storage_path,
			    original_file_name = EXCLUDED.original_file_name,
			    status = 'pending',
			    review_note = NULL,
			    reviewed_at = NULL,
			    reviewed_by = NULL
			RETURNING id::text, document_type, COALESCE(NULLIF(original_file_name, ''), storage_path), COALESCE(status, 'pending'), COALESCE(review_note, '')
		`, principal.UserID, docType, objectPath, displayFileName).Scan(&doc.ID, &doc.DocumentType, &doc.FileName, &doc.Status, &doc.RejectionReason)
	})
	if err != nil {
		_ = h.storage.Delete(r.Context(), objectPath)
		if h.logger != nil {
			h.logger.Error("driver document metadata save failed", "error", err)
		}
		httpx.Error(w, http.StatusInternalServerError, "Unable to save document record.")
		return
	}
	if oldPath != "" && oldPath != objectPath {
		if delErr := h.storage.Delete(r.Context(), oldPath); delErr != nil && h.logger != nil {
			h.logger.Warn("driver document old storage object cleanup failed", "documentId", doc.ID, "documentType", docType, "error", delErr)
		}
	}
	doc.FileName = filepath.Base(doc.FileName)
	doc.MimeType = contentType
	doc.SizeBytes = int64(len(data))
	httpx.JSON(w, http.StatusCreated, map[string]any{"document": doc})
}

func (h *DocumentsHandler) signDriverDocument(w http.ResponseWriter, r *http.Request) {
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	docID := strings.TrimSpace(r.PathValue("id"))
	var storagePath, ownerID string
	err := h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
			SELECT user_id::text, storage_path
			FROM identity.verification_documents
			WHERE id = $1::uuid
		`, docID).Scan(&ownerID, &storagePath)
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, http.StatusNotFound, "Document not found.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Could not look up document.")
		return
	}
	if ownerID != principal.UserID {
		httpx.Error(w, http.StatusForbidden, "You do not have permission to view this document.")
		return
	}
	url, err := h.storage.CreateSignedURL(r.Context(), storagePath, signedURLExpirySeconds)
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "Unable to generate signed document link.")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"url": url, "expiresIn": signedURLExpirySeconds})
}

func (h *DocumentsHandler) deleteDriverDocument(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	docID := strings.TrimSpace(r.PathValue("id"))
	var storagePath string
	err := h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		var ownerID, status string
		if err := tx.QueryRow(r.Context(), `
			SELECT user_id::text, storage_path, COALESCE(status, 'pending')
			FROM identity.verification_documents
			WHERE id = $1::uuid
		`, docID).Scan(&ownerID, &storagePath, &status); err != nil {
			return err
		}
		if ownerID != principal.UserID {
			return pgx.ErrNoRows
		}
		if strings.EqualFold(status, "verified") {
			return errApprovedDocument
		}
		tag, err := tx.Exec(r.Context(), `DELETE FROM identity.verification_documents WHERE id = $1::uuid AND user_id = $2::uuid`, docID, principal.UserID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, http.StatusNotFound, "Document not found.")
			return
		}
		if errors.Is(err, errApprovedDocument) {
			httpx.Error(w, http.StatusConflict, "Approved documents cannot be removed.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Unable to delete document.")
		return
	}
	if delErr := h.storage.Delete(r.Context(), storagePath); delErr != nil && h.logger != nil {
		h.logger.Warn("driver document storage delete failed after db commit", "documentId", docID, "error", delErr)
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *DocumentsHandler) listVehicleDocuments(w http.ResponseWriter, r *http.Request) {
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	vehicleID := strings.TrimSpace(r.PathValue("id"))
	docs := []DocumentRecord{}
	err := h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		var ownerID string
		if err := tx.QueryRow(r.Context(), `SELECT owner_id::text FROM logistics.vehicles WHERE id = $1::uuid`, vehicleID).Scan(&ownerID); err != nil {
			return err
		}
		if ownerID != principal.UserID {
			return errors.New("forbidden")
		}
		rows, err := tx.Query(r.Context(), `
			SELECT id::text, document_type, file_name, mime_type, size_bytes, expiry_date, status, COALESCE(rejection_reason, ''), uploaded_at
			FROM logistics.vehicle_documents
			WHERE vehicle_id = $1::uuid AND owner_id = $2::uuid
			ORDER BY document_type
		`, vehicleID, principal.UserID)
		if err != nil {
			return err
		}
		defer rows.Close()
		for rows.Next() {
			var d DocumentRecord
			var exp *time.Time
			var up time.Time
			if err := rows.Scan(&d.ID, &d.DocumentType, &d.FileName, &d.MimeType, &d.SizeBytes, &exp, &d.Status, &d.RejectionReason, &up); err != nil {
				return err
			}
			if exp != nil {
				s := exp.Format("2006-01-02")
				d.ExpiryDate = &s
			}
			d.UploadedAt = up.UTC().Format(time.RFC3339)
			docs = append(docs, d)
		}
		return rows.Err()
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, http.StatusNotFound, "Vehicle not found.")
			return
		}
		if err.Error() == "forbidden" {
			httpx.Error(w, http.StatusForbidden, "You do not have permission to access this vehicle's documents.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Unable to load vehicle documents.")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"documents": docs})
}

func (h *DocumentsHandler) uploadVehicleDocument(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	vehicleID := strings.TrimSpace(r.PathValue("id"))
	data, origName, contentType, ext, fileOK := readUploadedFile(w, r)
	if !fileOK {
		return
	}
	docType := strings.TrimSpace(r.FormValue("documentType"))
	if !isValidVehicleDocType(docType) {
		httpx.Error(w, http.StatusBadRequest, "Document type must be registration_book, insurance, or revenue_license.")
		return
	}
	var expiryDate *string
	rawExp := strings.TrimSpace(r.FormValue("expiryDate"))
	if rawExp == "" && (docType == "insurance" || docType == "revenue_license") {
		httpx.Error(w, http.StatusBadRequest, "Expiry date is required for insurance and revenue license.")
		return
	}
	if rawExp != "" {
		if _, err := time.Parse("2006-01-02", rawExp); err != nil {
			httpx.Error(w, http.StatusBadRequest, "Expiry date must use YYYY-MM-DD format.")
			return
		}
		if rawExp < colomboToday(time.Now()) {
			httpx.Error(w, http.StatusBadRequest, "Expiry date cannot be in the past.")
			return
		}
		expiryDate = &rawExp
	}

	// Verify vehicle ownership BEFORE uploading to storage
	err := h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		var ownerID string
		if err := tx.QueryRow(r.Context(), `SELECT owner_id::text FROM logistics.vehicles WHERE id = $1::uuid`, vehicleID).Scan(&ownerID); err != nil {
			return err
		}
		if ownerID != principal.UserID {
			return errors.New("forbidden")
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, http.StatusNotFound, "Vehicle not found.")
			return
		}
		if err.Error() == "forbidden" {
			httpx.Error(w, http.StatusForbidden, "You do not have permission to upload documents for this vehicle.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Unable to verify vehicle ownership.")
		return
	}

	randName, err := storage.RandomObjectName(ext)
	if err != nil {
		httpx.Error(w, http.StatusInternalServerError, "Could not generate storage name.")
		return
	}
	objectPath := "vehicles/" + principal.UserID + "/" + vehicleID + "/" + randName

	if err := h.storage.Upload(r.Context(), objectPath, contentType, data); err != nil {
		if h.logger != nil {
			h.logger.Error("vehicle document storage upload failed", "vehicleId", vehicleID, "documentType", docType, "error", err)
		}
		httpx.Error(w, http.StatusBadGateway, "Unable to store document. Please retry.")
		return
	}
	if h.logger != nil {
		h.logger.Info("vehicle document uploaded to storage", "vehicleId", vehicleID, "documentType", docType, "sizeBytes", len(data))
	}

	var doc DocumentRecord
	var oldPath string
	err = h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		_ = tx.QueryRow(r.Context(), `
			SELECT storage_path FROM logistics.vehicle_documents
			WHERE vehicle_id = $1::uuid AND document_type = $2
		`, vehicleID, docType).Scan(&oldPath)
		var exp *time.Time
		var up time.Time
		scanErr := tx.QueryRow(r.Context(), `
			INSERT INTO logistics.vehicle_documents (
				vehicle_id, owner_id, document_type, storage_path, file_name, mime_type, size_bytes, expiry_date, status, rejection_reason, uploaded_at
			)
			VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8::date, 'pending', NULL, now())
			ON CONFLICT (vehicle_id, document_type) DO UPDATE
			SET storage_path = EXCLUDED.storage_path,
			    file_name = EXCLUDED.file_name,
			    mime_type = EXCLUDED.mime_type,
			    size_bytes = EXCLUDED.size_bytes,
			    expiry_date = EXCLUDED.expiry_date,
			    status = 'pending',
			    rejection_reason = NULL,
			    uploaded_at = now(),
			    reviewed_at = NULL
			RETURNING id::text, document_type, file_name, mime_type, size_bytes, expiry_date, status, COALESCE(rejection_reason, ''), uploaded_at
		`, vehicleID, principal.UserID, docType, objectPath, origName, contentType, int64(len(data)), expiryDate).Scan(
			&doc.ID, &doc.DocumentType, &doc.FileName, &doc.MimeType, &doc.SizeBytes, &exp, &doc.Status, &doc.RejectionReason, &up,
		)
		if scanErr != nil {
			return scanErr
		}
		if exp != nil {
			s := exp.Format("2006-01-02")
			doc.ExpiryDate = &s
		}
		doc.UploadedAt = up.UTC().Format(time.RFC3339)
		return nil
	})
	if err != nil {
		delErr := h.storage.Delete(r.Context(), objectPath)
		if h.logger != nil {
			h.logger.Error("vehicle document metadata save failed; cleaned up storage object", "vehicleId", vehicleID, "documentType", docType, "cleanupErr", delErr, "error", err)
		}
		httpx.Error(w, http.StatusInternalServerError, "Unable to save vehicle document record.")
		return
	}
	if oldPath != "" && oldPath != objectPath {
		if delErr := h.storage.Delete(r.Context(), oldPath); delErr != nil && h.logger != nil {
			h.logger.Warn("vehicle document old storage object cleanup failed", "vehicleId", vehicleID, "documentId", doc.ID, "documentType", docType, "error", delErr)
		}
	}
	httpx.JSON(w, http.StatusCreated, map[string]any{"document": doc})
}

func (h *DocumentsHandler) signVehicleDocument(w http.ResponseWriter, r *http.Request) {
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	vehicleID := strings.TrimSpace(r.PathValue("id"))
	docID := strings.TrimSpace(r.PathValue("docId"))
	var storagePath, ownerID string
	err := h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		return tx.QueryRow(r.Context(), `
			SELECT owner_id::text, storage_path
			FROM logistics.vehicle_documents
			WHERE id = $1::uuid AND vehicle_id = $2::uuid
		`, docID, vehicleID).Scan(&ownerID, &storagePath)
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, http.StatusNotFound, "Document not found.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Could not look up document.")
		return
	}
	if ownerID != principal.UserID {
		httpx.Error(w, http.StatusForbidden, "You do not have permission to view this document.")
		return
	}
	url, err := h.storage.CreateSignedURL(r.Context(), storagePath, signedURLExpirySeconds)
	if err != nil {
		httpx.Error(w, http.StatusBadGateway, "Unable to generate signed document link.")
		return
	}
	httpx.JSON(w, http.StatusOK, map[string]any{"url": url, "expiresIn": signedURLExpirySeconds})
}

func (h *DocumentsHandler) deleteVehicleDocument(w http.ResponseWriter, r *http.Request) {
	if !h.sameOrigin(w, r) {
		return
	}
	principal, ok := identityhttp.CurrentPrincipal(r.Context())
	if !ok {
		httpx.Error(w, http.StatusUnauthorized, "Authentication required.")
		return
	}
	vehicleID := strings.TrimSpace(r.PathValue("id"))
	docID := strings.TrimSpace(r.PathValue("docId"))
	var storagePath string
	err := h.withTx(r.Context(), principal.UserID, func(tx pgx.Tx) error {
		var ownerID, status string
		if err := tx.QueryRow(r.Context(), `
			SELECT owner_id::text, storage_path, COALESCE(status, 'pending')
			FROM logistics.vehicle_documents
			WHERE id = $1::uuid AND vehicle_id = $2::uuid
		`, docID, vehicleID).Scan(&ownerID, &storagePath, &status); err != nil {
			return err
		}
		if ownerID != principal.UserID {
			return pgx.ErrNoRows
		}
		if strings.EqualFold(status, "verified") {
			return errApprovedDocument
		}
		tag, err := tx.Exec(r.Context(), `
			DELETE FROM logistics.vehicle_documents
			WHERE id = $1::uuid AND vehicle_id = $2::uuid AND owner_id = $3::uuid
		`, docID, vehicleID, principal.UserID)
		if err != nil {
			return err
		}
		if tag.RowsAffected() == 0 {
			return pgx.ErrNoRows
		}
		return nil
	})
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpx.Error(w, http.StatusNotFound, "Document not found.")
			return
		}
		if errors.Is(err, errApprovedDocument) {
			httpx.Error(w, http.StatusConflict, "Approved documents cannot be removed.")
			return
		}
		httpx.Error(w, http.StatusInternalServerError, "Unable to delete document.")
		return
	}
	if delErr := h.storage.Delete(r.Context(), storagePath); delErr != nil && h.logger != nil {
		h.logger.Warn("vehicle document storage delete failed after db commit", "vehicleId", vehicleID, "documentId", docID, "error", delErr)
	}
	httpx.JSON(w, http.StatusOK, map[string]bool{"ok": true})
}
