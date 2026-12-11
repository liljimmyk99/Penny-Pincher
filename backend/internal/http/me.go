package http

import (
	"context"
	"errors"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// GetMe implements GET /v1/me. The auth middleware has already put the
// identity in the context; the 401 is a defensive fallback.
func (s *Server) GetMe(ctx context.Context, _ api.GetMeRequestObject) (api.GetMeResponseObject, error) {
	id, ok := auth.FromContext(ctx)
	if !ok {
		return api.GetMe401JSONResponse{UnauthorizedJSONResponse: api.UnauthorizedJSONResponse(
			newError(api.ErrorErrorCodeUnauthenticated, "Missing, expired or invalid token."))}, nil
	}
	return api.GetMe200JSONResponse(toMe(id)), nil
}

func toMe(id auth.Identity) api.Me {
	return api.Me{
		Id:                 id.ID,
		Username:           id.Username,
		Email:              nullableOf(id.Email),
		DisplayName:        nullableOf(id.DisplayName),
		Role:               api.MeRole(id.Role),
		MustChangePassword: id.MustChangePassword,
	}
}

// UpdateMe implements PATCH /v1/me: the signed-in user changes their display
// name or email. The username and role never change here.
func (s *Server) UpdateMe(ctx context.Context, req api.UpdateMeRequestObject) (api.UpdateMeResponseObject, error) {
	id, ok := auth.FromContext(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	var p store.ProfilePatch
	if req.Body.DisplayName.IsSpecified() {
		p.SetDisplayName = true
		p.DisplayName = ptrOf(req.Body.DisplayName)
	}
	if req.Body.Email.IsSpecified() {
		p.SetEmail = true
		if e := ptrOf(req.Body.Email); e != nil {
			s := string(*e)
			p.Email = &s
		}
	}
	u, err := store.UpdateProfile(ctx, s.admin.DB, uid, p)
	var ve *store.ValidationError
	if errors.As(err, &ve) {
		return api.UpdateMe400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	}
	if err != nil {
		return nil, err
	}
	id.Email, id.DisplayName = u.Email, u.DisplayName
	return api.UpdateMe200JSONResponse(toMe(id)), nil
}
