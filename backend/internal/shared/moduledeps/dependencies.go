package moduledeps

import (
	"log/slog"

	"github.com/paari1023/AgriTech/backend/internal/database"
	identityhttp "github.com/paari1023/AgriTech/backend/internal/modules/identity/adapters/inbound/http"
)

type Dependencies struct {
	Database                 *database.Pool
	Identity                 *identityhttp.Handler
	Logger                   *slog.Logger
	AppOrigin                string
	SupabaseURL              string
	SupabaseSecretKey        string
	LogisticsDocumentsBucket string
}
