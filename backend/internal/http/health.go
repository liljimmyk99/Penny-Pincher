package http

import (
	"context"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
)

// Pinger checks that the database is reachable.
type Pinger interface {
	// PingContext returns nil when the database answers before ctx ends.
	PingContext(ctx context.Context) error
}

// GetHealth implements GET /healthz. It returns 200, or 503 with status degraded when the database
// doesn't answer within two seconds.
func (s *Server) GetHealth(ctx context.Context, _ api.GetHealthRequestObject) (api.GetHealthResponseObject, error) {
	h := api.Health{
		Status:        api.Ok,
		Version:       s.version,
		UptimeSeconds: int(s.now().Sub(s.start).Seconds()),
	}
	if s.db != nil {
		ctx, cancel := context.WithTimeout(ctx, 2*time.Second)
		defer cancel()
		if err := s.db.PingContext(ctx); err != nil {
			h.Status = api.Degraded
			return api.GetHealth503JSONResponse(h), nil
		}
	}
	return api.GetHealth200JSONResponse(h), nil
}
