package credit

import (
	"context"
	"fmt"
	"math"

	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

// StubCreditRiskAssessor provides deterministic, explainable credit risk
// scoring behind the CreditRiskAssessor outbound port until live Phase 7 AI
// underwriting models are connected. Bank officers always retain final
// decision authority.
type StubCreditRiskAssessor struct{}

func NewStubCreditRiskAssessor() *StubCreditRiskAssessor {
	return &StubCreditRiskAssessor{}
}

func (a *StubCreditRiskAssessor) EvaluateCreditRisk(
	_ context.Context,
	req sharedports.CreditRiskRequest,
) (sharedports.CreditRiskEvaluation, error) {
	score := 580.0
	if req.DocumentsVerified {
		score += 95
	}
	if req.VerifiedLandCount > 0 {
		score += math.Min(float64(req.VerifiedLandCount)*45, 90)
	}
	if req.ActiveConsentCount > 0 {
		score += 45
	}
	if req.MaxPlanAmountLKR > 0 {
		ratio := req.RequestedAmountLKR / req.MaxPlanAmountLKR
		switch {
		case ratio <= 0.5:
			score += 45
		case ratio <= 0.85:
			score += 20
		case ratio > 1.0:
			score -= 60
		}
	}
	if score < 300 {
		score = 300
	}
	if score > 850 {
		score = 850
	}

	band := "medium_risk"
	recommendation := "manual_underwriting_review"
	switch {
	case score >= 740:
		band = "low_risk"
		recommendation = "eligible_for_approval"
	case score < 620:
		band = "high_risk"
		recommendation = "request_additional_collateral_or_docs"
	}

	basis := fmt.Sprintf(
		"Stub Phase-7 model evaluated docsVerified=%t, verifiedLands=%d, activeConsents=%d, requestedLKR=%.0f (maxPlanLKR=%.0f).",
		req.DocumentsVerified,
		req.VerifiedLandCount,
		req.ActiveConsentCount,
		req.RequestedAmountLKR,
		req.MaxPlanAmountLKR,
	)

	return sharedports.CreditRiskEvaluation{
		ScoreValue:        math.Round(score),
		ScoreBand:         band,
		RecommendedAction: recommendation,
		BasisSummary:      basis,
		ModelVersion:      "agritech-credit-stub-v1",
		HumanDecisionNote: "Decision support only — final loan approval or rejection is exclusively made by the Bank Officer.",
	}, nil
}
