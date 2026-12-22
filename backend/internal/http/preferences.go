package http

import (
	"context"
	"errors"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// GetPreferences implements GET /v1/me/preferences. It returns the user's preferences, with the
// defaults for any never set.
func (s *Server) GetPreferences(ctx context.Context, _ api.GetPreferencesRequestObject) (api.GetPreferencesResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	p, err := s.preferences.Get(ctx, uid)
	if err != nil {
		return nil, err
	}
	return api.GetPreferences200JSONResponse(toAPIPreferences(p)), nil
}

// UpdatePreferences implements PATCH /v1/me/preferences: only the fields sent
// change, and `last_viewed_month: null` clears that one. req holds those fields; a bad value is a
// 400. It returns all preferences.
func (s *Server) UpdatePreferences(ctx context.Context, req api.UpdatePreferencesRequestObject) (api.UpdatePreferencesResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	b := req.Body
	patch := store.PreferencesPatch{
		CurrencySymbol: b.CurrencySymbol,
		NumberFormat:   (*string)(b.NumberFormat),
		DateFormat:     (*string)(b.DateFormat),
		WeekStart:      (*string)(b.WeekStart),
		LandingMonth:   (*string)(b.LandingMonth),
		IncomeView:     (*string)(b.IncomeView),
		NavCollapsed:   b.NavCollapsed,
		OpenOn:         (*string)(b.OpenOn),

		ShowCents:        b.ShowCents,
		CompareLastMonth: b.CompareLastMonth,
		ShowUnconfirmed:  b.ShowUnconfirmed,
	}
	if b.LastViewedMonth.IsSpecified() {
		patch.SetLastViewedMonth = true
		patch.LastViewedMonth = ptrOf(b.LastViewedMonth)
	}
	p, err := s.preferences.Update(ctx, uid, patch)
	var ve *store.ValidationError
	if errors.As(err, &ve) {
		return api.UpdatePreferences400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	}
	if err != nil {
		return nil, err
	}
	return api.UpdatePreferences200JSONResponse(toAPIPreferences(p)), nil
}

// toAPIPreferences converts p to the response shape.
func toAPIPreferences(p store.Preferences) api.Preferences {
	return api.Preferences{
		CurrencySymbol:  p.CurrencySymbol,
		NumberFormat:    api.NumberFormat(p.NumberFormat),
		DateFormat:      api.DateFormat(p.DateFormat),
		WeekStart:       api.WeekStart(p.WeekStart),
		LandingMonth:    api.LandingMonth(p.LandingMonth),
		LastViewedMonth: nullableOf(p.LastViewedMonth),
		IncomeView:      api.IncomeView(p.IncomeView),
		NavCollapsed:    p.NavCollapsed,
		OpenOn:          api.OpenOn(p.OpenOn),

		ShowCents:        p.ShowCents,
		CompareLastMonth: p.CompareLastMonth,
		ShowUnconfirmed:  p.ShowUnconfirmed,
	}
}
