package storage

import (
	"bytes"
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

const MaxDocumentSizeBytes = 5 * 1024 * 1024 // 5 MB

var (
	ErrDocumentEmpty       = errors.New("document file is empty")
	ErrDocumentTooLarge    = errors.New("document file exceeds the 5 MB limit")
	ErrDocumentInvalidType = errors.New("only JPG, PNG, and PDF files are allowed")
	ErrStorageNotReady     = errors.New("private document storage is not configured")
)

// ValidateDocumentBytes inspects magic bytes (not just filename) and enforces the 5 MB limit.
func ValidateDocumentBytes(data []byte) (contentType string, ext string, err error) {
	if len(data) == 0 {
		return "", "", ErrDocumentEmpty
	}
	if len(data) > MaxDocumentSizeBytes {
		return "", "", ErrDocumentTooLarge
	}
	// Check exact magic bytes first for reliability
	switch {
	case len(data) >= 3 && data[0] == 0xFF && data[1] == 0xD8 && data[2] == 0xFF:
		return "image/jpeg", ".jpg", nil
	case len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A}):
		return "image/png", ".png", nil
	case len(data) >= 5 && bytes.Equal(data[:5], []byte("%PDF-")):
		return "application/pdf", ".pdf", nil
	default:
		// Fallback sniff for clarity, still strictly allow-listed
		sniffed := http.DetectContentType(data)
		switch sniffed {
		case "image/jpeg":
			return "image/jpeg", ".jpg", nil
		case "image/png":
			return "image/png", ".png", nil
		case "application/pdf":
			return "application/pdf", ".pdf", nil
		default:
			return "", "", ErrDocumentInvalidType
		}
	}
}

// RandomObjectName generates a random storage filename with the given extension.
func RandomObjectName(ext string) (string, error) {
	buf := make([]byte, 16)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return hex.EncodeToString(buf) + ext, nil
}

// SupabaseStorage talks to a private Supabase Storage bucket using the server-side secret key.
// Never log or expose secretKey.
type SupabaseStorage struct {
	baseURL   string
	secretKey string
	bucket    string
	client    *http.Client
}

func NewSupabaseStorage(supabaseURL, secretKey, bucket string) *SupabaseStorage {
	return &SupabaseStorage{
		baseURL:   strings.TrimRight(strings.TrimSpace(supabaseURL), "/"),
		secretKey: strings.TrimSpace(secretKey),
		bucket:    strings.TrimSpace(bucket),
		client:    &http.Client{Timeout: 20 * time.Second},
	}
}

func (s *SupabaseStorage) ready() bool {
	return s != nil && s.baseURL != "" && s.secretKey != "" && s.bucket != ""
}

func (s *SupabaseStorage) setAuth(req *http.Request) {
	req.Header.Set("apikey", s.secretKey)
	req.Header.Set("Authorization", "Bearer "+s.secretKey)
}

func (s *SupabaseStorage) Upload(ctx context.Context, objectPath, contentType string, data []byte) error {
	if !s.ready() {
		return ErrStorageNotReady
	}
	endpoint := fmt.Sprintf("%s/storage/v1/object/%s/%s", s.baseURL, s.bucket, strings.TrimLeft(objectPath, "/"))
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(data))
	if err != nil {
		return err
	}
	s.setAuth(req)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("x-upsert", "false")

	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		return fmt.Errorf("storage upload failed with status %d", resp.StatusCode)
	}
	return nil
}

func (s *SupabaseStorage) CreateSignedURL(ctx context.Context, objectPath string, expiresInSeconds int) (string, error) {
	if !s.ready() {
		return "", ErrStorageNotReady
	}
	if expiresInSeconds <= 0 || expiresInSeconds > 300 {
		expiresInSeconds = 60
	}
	endpoint := fmt.Sprintf("%s/storage/v1/object/sign/%s/%s", s.baseURL, s.bucket, strings.TrimLeft(objectPath, "/"))
	payload, err := json.Marshal(map[string]int{"expiresIn": expiresInSeconds})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	s.setAuth(req)
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
		return "", fmt.Errorf("storage sign url failed with status %d", resp.StatusCode)
	}
	var result struct {
		SignedURL string `json:"signedURL"`
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 16384)).Decode(&result); err != nil {
		return "", err
	}
	if result.SignedURL == "" {
		return "", errors.New("storage did not return a signed URL")
	}
	if strings.HasPrefix(result.SignedURL, "http://") || strings.HasPrefix(result.SignedURL, "https://") {
		return result.SignedURL, nil
	}
	if strings.HasPrefix(result.SignedURL, "/storage/v1/") {
		return s.baseURL + result.SignedURL, nil
	}
	return s.baseURL + "/storage/v1" + result.SignedURL, nil
}

func (s *SupabaseStorage) Delete(ctx context.Context, objectPath string) error {
	if !s.ready() {
		return ErrStorageNotReady
	}
	endpoint := fmt.Sprintf("%s/storage/v1/object/%s/%s", s.baseURL, s.bucket, strings.TrimLeft(objectPath, "/"))
	req, err := http.NewRequestWithContext(ctx, http.MethodDelete, endpoint, nil)
	if err != nil {
		return err
	}
	s.setAuth(req)

	resp, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode >= 200 && resp.StatusCode < 300 || resp.StatusCode == http.StatusNotFound {
		return nil
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	return fmt.Errorf("storage delete failed with status %d", resp.StatusCode)
}
