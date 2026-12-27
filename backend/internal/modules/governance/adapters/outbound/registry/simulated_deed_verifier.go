package registry

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"

	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

// SimulatedDeedRegistryVerifier provides deterministic institutional Land
// Registry verification references behind the DeedRegistryVerifier outbound
// port until live Land Registry APIs are connected.
type SimulatedDeedRegistryVerifier struct{}

func NewSimulatedDeedRegistryVerifier() *SimulatedDeedRegistryVerifier {
	return &SimulatedDeedRegistryVerifier{}
}

func (v *SimulatedDeedRegistryVerifier) VerifyDeedRecord(
	_ context.Context,
	req sharedports.DeedRegistryCheckRequest,
) (sharedports.DeedRegistryCheckResult, error) {
	deed := strings.ToUpper(strings.TrimSpace(req.DeedNumber))
	sum := sha256.Sum256([]byte(fmt.Sprintf("%s|%s|%.2f", strings.TrimSpace(req.PlotID), deed, req.ExtentAcres)))
	code := strings.ToUpper(hex.EncodeToString(sum[:4]))
	ref := fmt.Sprintf("LRO-SIM-%s", code)

	matched := req.Decision == "verified" && req.BoundaryVerified && deed != ""
	summary := "Simulated Land Registry verification recorded."
	if matched {
		summary = fmt.Sprintf("Deed %s and boundary extent (%.2f ac) confirmed under simulated institutional approval (%s).", deed, req.ExtentAcres, ref)
	}

	return sharedports.DeedRegistryCheckResult{
		RegistryReference: ref,
		Matched:           matched,
		Summary:           summary,
	}, nil
}
