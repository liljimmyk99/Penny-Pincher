package http

import (
	"context"
	"errors"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
	"github.com/liljimmyk99/penny-pincher/backend/internal/logging"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// GetMe implements GET /v1/me. The auth middleware has already put the
// identity in the context; the 401 is a defensive fallback. It returns the signed-in user's account
// details.
func (s *Server) GetMe(ctx context.Context, _ api.GetMeRequestObject) (api.GetMeResponseObject, error) {
	id, ok := auth.FromContext(ctx)
	if !ok {
		return api.GetMe401JSONResponse{UnauthorizedJSONResponse: api.UnauthorizedJSONResponse(
			newError(api.ErrorErrorCodeUnauthenticated, "Missing, expired or invalid token."))}, nil
	}
	return api.GetMe200JSONResponse(toMe(id)), nil
}

// toMe converts id to the response shape.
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
// name or email. The username and role never change here. req holds the fields to change; null
// clears one. It returns the updated account, or 400 for a bad value.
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

// DeleteAllData implements DELETE /v1/me/data: the Danger zone. The body must
// carry the text the user typed, exactly "DELETE". req holds that text; anything else is a 400. It
// returns how many rows of each kind were deleted, or 409 while an import is running. The deletion
// is logged.
func (s *Server) DeleteAllData(ctx context.Context, req api.DeleteAllDataRequestObject) (api.DeleteAllDataResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	if req.Body.Confirm != "DELETE" {
		return api.DeleteAllData400JSONResponse(newError(api.ErrorErrorCodeConfirmationRequired, "Type DELETE to confirm.")), nil
	}
	c, err := store.DeleteAllData(ctx, s.admin.DB, uid)
	if errors.Is(err, store.ErrImportInProgress) {
		return api.DeleteAllData409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(
			newError(api.ErrorErrorCodeImportInProgress, "An import is running. Cancel it or wait for it to finish first."))}, nil
	}
	if err != nil {
		return nil, err
	}
	logAccountAction(ctx, logging.ActionDeleteAllData)
	return api.DeleteAllData200JSONResponse{
		Expenses:      int(c.Expenses),
		IncomeEntries: int(c.IncomeEntries),
		Templates:     int(c.Templates),
		Merchants:     int(c.Merchants),
		SavedTrends:   int(c.SavedTrends),
		Imports:       int(c.Imports),
	}, nil
}
