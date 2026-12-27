package domain

import (
	"errors"
	"strings"
	"time"
)

var (
	ErrPriceRecordInvalidInput = errors.New("invalid price record parameters")
	ErrPriceRecordNotFound     = errors.New("price record not found")
	ErrPriceRecordForbidden    = errors.New("price record access is not permitted")
	ErrPriceRecordUnavailable  = errors.New("market price regulation service is unavailable")
)

type RegulatedPriceRecord struct {
	ID             string    `json:"id"`
	CropType       string    `json:"cropType"`
	Region         string    `json:"region"`
	FairPrice      float64   `json:"fairPrice"`
	EffectiveFrom  time.Time `json:"effectiveFrom"`
	IsOverridden   bool      `json:"isOverridden"`
	OverridePrice  *float64  `json:"overridePrice,omitempty"`
	OverrideReason string    `json:"overrideReason,omitempty"`
	OverriddenBy   string    `json:"overriddenBy,omitempty"`
	OverriddenName string    `json:"overriddenByName,omitempty"`
}

type CreatePriceRecordInput struct {
	CropType       string
	Region         string
	FairPrice      float64
	EffectiveFrom  *time.Time
	IsOverridden   bool
	OverridePrice  *float64
	OverrideReason string
}

type UpdatePriceRecordInput struct {
	ID             string
	FairPrice      float64
	IsOverridden   bool
	OverridePrice  *float64
	OverrideReason string
}

func ValidateCreatePriceRecord(input CreatePriceRecordInput) (CreatePriceRecordInput, error) {
	input.CropType = strings.TrimSpace(input.CropType)
	input.Region = strings.TrimSpace(input.Region)
	input.OverrideReason = strings.TrimSpace(input.OverrideReason)
	if len(input.CropType) < 2 || len(input.CropType) > 80 || len(input.Region) > 80 {
		return CreatePriceRecordInput{}, ErrPriceRecordInvalidInput
	}
	if input.FairPrice <= 0 || input.FairPrice > 1_000_000 {
		return CreatePriceRecordInput{}, ErrPriceRecordInvalidInput
	}
	if input.IsOverridden {
		if input.OverridePrice == nil || *input.OverridePrice <= 0 || *input.OverridePrice > 1_000_000 {
			return CreatePriceRecordInput{}, ErrPriceRecordInvalidInput
		}
		if len(input.OverrideReason) < 3 || len(input.OverrideReason) > 400 {
			return CreatePriceRecordInput{}, ErrPriceRecordInvalidInput
		}
	} else {
		input.OverridePrice = nil
		input.OverrideReason = ""
	}
	return input, nil
}

func ValidateUpdatePriceRecord(input UpdatePriceRecordInput) (UpdatePriceRecordInput, error) {
	input.ID = strings.TrimSpace(input.ID)
	input.OverrideReason = strings.TrimSpace(input.OverrideReason)
	if input.ID == "" || input.FairPrice <= 0 || input.FairPrice > 1_000_000 {
		return UpdatePriceRecordInput{}, ErrPriceRecordInvalidInput
	}
	if input.IsOverridden {
		if input.OverridePrice == nil || *input.OverridePrice <= 0 || *input.OverridePrice > 1_000_000 {
			return UpdatePriceRecordInput{}, ErrPriceRecordInvalidInput
		}
		if len(input.OverrideReason) < 3 || len(input.OverrideReason) > 400 {
			return UpdatePriceRecordInput{}, ErrPriceRecordInvalidInput
		}
	} else {
		input.OverridePrice = nil
		input.OverrideReason = ""
	}
	return input, nil
}
