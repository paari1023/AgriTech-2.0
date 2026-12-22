package http_test

import (
	"crypto/sha256"
	"encoding/base64"
)

func makeTestToken(seed byte) string {
	raw := make([]byte, 32)
	for i := range raw {
		raw[i] = seed + byte(i)
	}
	return base64.RawURLEncoding.EncodeToString(raw)
}

func sha256String(token string) string {
	sum := sha256.Sum256([]byte(token))
	return string(sum[:])
}
