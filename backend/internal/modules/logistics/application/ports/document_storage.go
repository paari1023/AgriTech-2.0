package ports

import "context"

// DocumentStorage manages private document blobs in object storage.
// Implementations must never return public URLs and must keep secret keys server-side.
type DocumentStorage interface {
	Upload(ctx context.Context, objectPath, contentType string, data []byte) error
	CreateSignedURL(ctx context.Context, objectPath string, expiresInSeconds int) (string, error)
	Delete(ctx context.Context, objectPath string) error
}
