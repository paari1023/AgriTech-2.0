package httpx

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
)

const MaxBodyBytes = 64 << 10

type FieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

type ErrorResponse struct {
	Code    string       `json:"code,omitempty"`
	Error   string       `json:"error"`
	Details []FieldError `json:"details,omitempty"`
	Request string       `json:"requestId,omitempty"`
}

type Response[T any] struct {
	Data      T         `json:"data"`
	Meta      *PageMeta `json:"meta,omitempty"`
	RequestID string    `json:"requestId,omitempty"`
}

func Decode(w http.ResponseWriter, r *http.Request, destination any) error {
	r.Body = http.MaxBytesReader(w, r.Body, MaxBodyBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(destination); err != nil {
		return err
	}
	if err := decoder.Decode(new(any)); !errors.Is(err, io.EOF) {
		return errors.New("request must contain one JSON value")
	}
	return nil
}

func JSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func Error(w http.ResponseWriter, status int, message string) {
	JSON(w, status, ErrorResponse{Error: message})
}

func ErrorWithRequestID(w http.ResponseWriter, status int, message, requestID string) {
	JSON(w, status, ErrorResponse{Error: message, Request: requestID})
}
