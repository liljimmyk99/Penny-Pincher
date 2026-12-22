package http

import (
	"context"
	"errors"
	"log/slog"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
	"github.com/liljimmyk99/penny-pincher/backend/internal/logging"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// logAccountAction writes one security-event line for something a user did
// to their own account: ids and counts only, never a token. action is one of the logging.Action
// constants and attrs are extra key/value pairs.
func logAccountAction(ctx context.Context, action string, attrs ...any) {
	id, _ := auth.FromContext(ctx)
	slog.Info("account action", append([]any{
		"event", logging.EventAccountAction,
		"action", action,
		"user_id", id.ID,
	}, attrs...)...)
}

// ListSessions implements GET /v1/sessions: the caller's unexpired sessions,
// newest first, with the calling one marked current.
func (s *Server) ListSessions(ctx context.Context, _ api.ListSessionsRequestObject) (api.ListSessionsResponseObject, error) {
	id, ok := auth.FromContext(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	rows, err := s.sessions.List(ctx, uid)
	if err != nil {
		return nil, err
	}
	out := make([]api.Session, len(rows))
	for i, r := range rows {
		out[i] = api.Session{
			Id:         formatID(r.ID),
			CreatedAt:  r.CreatedAt,
			EndsAt:     r.EndsAt,
			LastUsedAt: r.LastUsedAt,
			Current:    r.ID == id.SessionID,
			Client:     api.SessionClient(r.Client),
		}
	}
	return api.ListSessions200JSONResponse{Items: out}, nil
}

// RevokeSession implements DELETE /v1/sessions/{id}. Revoking the calling
// session signs this device out, like POST /v1/auth/logout. req names the session. It returns 204,
// or 404 when it isn't one of the user's.
func (s *Server) RevokeSession(ctx context.Context, req api.RevokeSessionRequestObject) (api.RevokeSessionResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.RevokeSession404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, "Session not found."))}
	sid, ok := parseID(req.Id)
	if !ok {
		return notFound, nil
	}
	err := s.sessions.RevokeForUser(ctx, uid, sid)
	if errors.Is(err, store.ErrNotFound) {
		return notFound, nil
	}
	if err != nil {
		return nil, err
	}
	logAccountAction(ctx, logging.ActionSessionRevoked, "session_id", sid)
	return api.RevokeSession204Response{}, nil
}

// RevokeOtherSessions implements DELETE /v1/sessions?others=true: every
// session of the caller but the calling one is signed out. req must have others set to true, else
// it is a 400. It returns how many were signed out.
func (s *Server) RevokeOtherSessions(ctx context.Context, req api.RevokeOtherSessionsRequestObject) (api.RevokeOtherSessionsResponseObject, error) {
	id, ok := auth.FromContext(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	if !req.Params.Others {
		return api.RevokeOtherSessions400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "others", Issue: "must be true"}))}, nil
	}
	n, err := s.sessions.RevokeOthers(ctx, uid, id.SessionID)
	if err != nil {
		return nil, err
	}
	logAccountAction(ctx, logging.ActionOtherSessionsRevoked, "count", n)
	return api.RevokeOtherSessions200JSONResponse{Revoked: int(n)}, nil
}
