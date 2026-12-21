# syntax=docker/dockerfile:1

# Stage 1: Build static Go binary
FROM golang:1.26-alpine AS builder

WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/agritech-api ./cmd/api

# Stage 2: Minimal non-root runtime image
FROM alpine:3.21 AS runner

RUN apk add --no-cache ca-certificates tzdata wget \
  && addgroup -S agritech \
  && adduser -S -G agritech agritech

WORKDIR /app

COPY --from=builder /out/agritech-api /app/agritech-api

ENV APP_ENV=production \
    API_HOST=0.0.0.0 \
    API_PORT=8080

USER agritech

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["/app/agritech-api"]
