# Go module template

Copy this directory to `backend/internal/modules/<module>/` when a team starts a new module. Each real module must keep this shape:

```text
<module>/
  domain/
  application/
    ports/
  adapters/
    inbound/http/
    outbound/postgres/
  module.go
```

## Rules

- `domain/`: entities, value objects, domain errors, and pure rules. No HTTP, SQL, provider, or framework imports.
- `application/`: use cases that depend only on domain types and `application/ports` interfaces.
- `application/ports/`: interfaces for persistence and external providers owned by this module.
- `adapters/inbound/http/`: request decoding, auth/role checks, error translation, and route registration. Never put business rules here.
- `adapters/outbound/postgres/`: parameterized SQL implementing this module's ports. Never query another module's tables.
- `module.go`: construct dependencies and implement `server.Module` by registering only routes that have real handlers.

Do not add fake endpoints, example data, or `TODO` routes. Unimplemented module APIs are handled centrally with `503` by the Go server.

## Module registration contract

`backend/internal/shared/server` defines:

```go
type Module interface {
	Register(*http.ServeMux)
}
```

A minimal `module.go` is:

```go
package <module>

import (
    "net/http"

    "github.com/paari1023/AgriTech/backend/internal/shared/moduledeps"
)

type Module struct {
    dependencies moduledeps.Dependencies
}

func NewModule(dependencies moduledeps.Dependencies) *Module {
    return &Module{dependencies: dependencies}
}

func (m *Module) Register(_ *http.ServeMux) {}
```

When the module has real handlers, inject them in `NewModule` and mount them in `Register`:

```go
func (m *Module) Register(mux *http.ServeMux) {
	m.HTTP.Register(mux)
}
```

When real handlers exist, construct them from `dependencies.Database` and `dependencies.Identity`, then mount only implemented routes in `Register`. The composition root `backend/cmd/api/main.go` passes the shared database pool and Go identity handler to each business module. `backend/internal/modules/identity/module.go` constructs those shared services. Keep all seven modules in the server registration list.

## Database work

Create a sequential SQL file in `database/migrations/`. Do not edit or rerun an applied migration, and do not change another module's schema, roles, grants, or RLS policies. Request approval before applying anything to the shared Supabase project.
