package storage

import (
	"errors"
	"strings"
	"testing"
)

func TestValidateDocumentBytes(t *testing.T) {
	// Valid JPEG
	jpeg := []byte{0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10}
	ct, ext, err := ValidateDocumentBytes(jpeg)
	if err != nil || ct != "image/jpeg" || ext != ".jpg" {
		t.Fatalf("valid jpeg: got (%q, %q, %v)", ct, ext, err)
	}

	// Valid PNG
	png := []byte{0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0x00}
	ct, ext, err = ValidateDocumentBytes(png)
	if err != nil || ct != "image/png" || ext != ".png" {
		t.Fatalf("valid png: got (%q, %q, %v)", ct, ext, err)
	}

	// Valid PDF
	pdf := []byte("%PDF-1.7\n1 0 obj\n")
	ct, ext, err = ValidateDocumentBytes(pdf)
	if err != nil || ct != "application/pdf" || ext != ".pdf" {
		t.Fatalf("valid pdf: got (%q, %q, %v)", ct, ext, err)
	}

	// Disguised HTML / wrong type
	if _, _, err := ValidateDocumentBytes([]byte("<html><script>alert(1)</script></html>")); !errors.Is(err, ErrDocumentInvalidType) {
		t.Fatalf("wrong type: got %v, want ErrDocumentInvalidType", err)
	}

	// Empty file
	if _, _, err := ValidateDocumentBytes([]byte{}); !errors.Is(err, ErrDocumentEmpty) {
		t.Fatalf("empty file: got %v, want ErrDocumentEmpty", err)
	}

	// Oversize (> 5 MB)
	oversize := make([]byte, MaxDocumentSizeBytes+1)
	copy(oversize, jpeg)
	if _, _, err := ValidateDocumentBytes(oversize); !errors.Is(err, ErrDocumentTooLarge) {
		t.Fatalf("oversize file: got %v, want ErrDocumentTooLarge", err)
	}
}

func TestRandomObjectName(t *testing.T) {
	n1, err := RandomObjectName(".pdf")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	n2, err := RandomObjectName(".pdf")
	if err != nil {
		t.Fatalf("unexpected error: %v", err)
	}
	if n1 == n2 {
		t.Fatalf("expected unique random filenames, got %q twice", n1)
	}
	if !strings.HasSuffix(n1, ".pdf") || len(n1) != 36 {
		t.Fatalf("unexpected random filename format: %q", n1)
	}
}
