package moduledeps

import (
	"log/slog"

	"github.com/paari1023/AgriTech/backend/internal/database"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
	sharedports "github.com/paari1023/AgriTech/backend/internal/shared/ports"
)

type Dependencies struct {
	Database                 *database.Pool
	Identity                 *identityhttp.Handler
	Logger                   *slog.Logger
	AppOrigin                string
	Actors                   sharedports.ActorDirectory
	Auditor                  sharedports.AuditRecorder
	MarketPrices             sharedports.MarketPriceSummaryReader
	PaymentLedger            sharedports.PaymentLedgerSummaryReader
	Cropland                 sharedports.CroplandVerificationReader
	SupabaseURL              string
	SupabaseSecretKey        string
	GoogleMapsServerKey      string
	LogisticsDocumentsBucket string
}
