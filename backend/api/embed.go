package api

import _ "embed"

// OpenAPISpec contains the repository's OpenAPI 3.1 contract embedded directly
// into the Go binary for non-production Swagger UI serving at /api/docs.
//
//go:embed openapi.yaml
var OpenAPISpec []byte
