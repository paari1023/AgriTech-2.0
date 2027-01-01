package logistics

import (
	"net/http"

	logisticshttp "github.com/paari1023/AgriTech/backend/internal/modules/logistics/adapters/inbound/http"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/adapters/outbound/googlemaps"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/adapters/outbound/postgres"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/adapters/outbound/storage"
	"github.com/paari1023/AgriTech/backend/internal/modules/logistics/application"
	"github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
	dependencies  moduledeps.Dependencies
	HTTP          *logisticshttp.Handler
	OwnerHTTP     *logisticshttp.VehicleOwnerHandler
	DocumentsHTTP *logisticshttp.DocumentsHandler
	mapsHandler   *logisticshttp.MapsHandler
	buyerHandler  *logisticshttp.BuyerHandler
	sellerHandler *logisticshttp.SellerHandler
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
	driverRepo := postgres.NewDriverRepository(dependencies.Database)
	driverService := application.NewDriverService(driverRepo)
	driverHandler := logisticshttp.NewHandler(driverService, dependencies.Identity, dependencies.AppOrigin).WithLogger(dependencies.Logger)

	ownerRepo := postgres.NewVehicleOwnerRepository(dependencies.Database)
	ownerService := application.NewVehicleOwnerService(ownerRepo)
	ownerHandler := logisticshttp.NewVehicleOwnerHandler(ownerService, dependencies.Identity, dependencies.AppOrigin).WithLogger(dependencies.Logger)

	buyerRepo := postgres.NewBuyerRepository(dependencies.Database)
	buyerService := application.NewBuyerService(buyerRepo)

	sellerRepo := postgres.NewSellerRepository(dependencies.Database)
	sellerService := application.NewSellerService(sellerRepo)

	docStore := storage.NewSupabaseStorage(
		dependencies.SupabaseURL,
		dependencies.SupabaseSecretKey,
		dependencies.LogisticsDocumentsBucket,
	)
	docsHandler := logisticshttp.NewDocumentsHandler(
		dependencies.Database,
		docStore,
		dependencies.Identity,
		dependencies.AppOrigin,
		dependencies.Logger,
	)

	mapsClient := googlemaps.NewClient(dependencies.GoogleMapsServerKey)
	mapsService := application.NewGoogleMapsService(mapsClient, driverRepo, dependencies.GoogleMapsServerKey != "")
	mapsHandler := logisticshttp.NewMapsHandler(mapsService)

	return &Module{
		dependencies:  dependencies,
		HTTP:          driverHandler,
		OwnerHTTP:     ownerHandler,
		DocumentsHTTP: docsHandler,
		mapsHandler:   mapsHandler,
		buyerHandler:  logisticshttp.NewBuyerHandler(buyerService),
		sellerHandler: logisticshttp.NewSellerHandler(sellerService),
	}
}

func (m *Module) Register(mux *http.ServeMux) {
	if m.HTTP != nil {
		m.HTTP.Register(mux)
	}
	if m.OwnerHTTP != nil {
		m.OwnerHTTP.Register(mux)
	}
	if m.DocumentsHTTP != nil {
		m.DocumentsHTTP.Register(mux)
	}
	if m.buyerHandler != nil {
		m.buyerHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	}
	if m.sellerHandler != nil {
		m.sellerHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	}
	if m.mapsHandler != nil {
		m.mapsHandler.Register(mux, m.dependencies.Identity, m.dependencies.AppOrigin)
	}
}
