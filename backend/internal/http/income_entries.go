package http

import (
	"context"
	"errors"
	"net/http"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

const msgIncomeEntryNotFound = "No such income entry."

// ListIncomeEntries implements GET /v1/income-entries. req holds the filters and the page. It
// returns the matching entries and the next cursor, or 400 for a bad filter or cursor.
func (s *Server) ListIncomeEntries(ctx context.Context, req api.ListIncomeEntriesRequestObject) (api.ListIncomeEntriesResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	p := req.Params
	f := store.IncomeEntryFilter{Confirmed: p.Confirmed}
	if p.Month != nil {
		f.Month = *p.Month
	}
	if p.From != nil {
		f.From = p.From.String()
	}
	if p.To != nil {
		f.To = p.To.String()
	}
	if p.IncomeSourceId != nil {
		id := idOrZero(*p.IncomeSourceId)
		f.SourceID = &id
	}
	entries, next, err := s.incomeEntries.List(ctx, uid, f, pageOf(p.Limit, p.Cursor))
	if status, e, ok := incomeEntryError(err); ok && status == http.StatusBadRequest {
		return api.ListIncomeEntries400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(e)}, nil
	}
	if err != nil {
		return nil, err
	}
	items := make([]api.IncomeEntry, len(entries))
	for i, e := range entries {
		items[i] = toAPIIncomeEntry(e)
	}
	return api.ListIncomeEntries200JSONResponse{Items: items, NextCursor: cursorOf(next)}, nil
}

// CreateIncomeEntry implements POST /v1/income-entries. req holds the new entry, which is confirmed
// unless it says otherwise. It returns 201 with the stored one, or 400 for a bad field.
func (s *Server) CreateIncomeEntry(ctx context.Context, req api.CreateIncomeEntryRequestObject) (api.CreateIncomeEntryResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	b := req.Body
	entry, err := s.incomeEntries.Create(ctx, uid, store.NewIncomeEntry{
		SourceID:          idOrZero(b.IncomeSourceId),
		Date:              dateString(b.Date),
		GrossCents:        b.GrossCents,
		GrossTaxableCents: b.GrossTaxableCents,
		NetCents:          b.NetCents,
		Note:              ptrOf(b.Note),
		Confirmed:         b.Confirmed == nil || *b.Confirmed,
	})
	if status, e, ok := incomeEntryError(err); ok && status == http.StatusBadRequest {
		return api.CreateIncomeEntry400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(e)}, nil
	}
	if err != nil {
		return nil, err
	}
	return api.CreateIncomeEntry201JSONResponse(toAPIIncomeEntry(entry)), nil
}

// GetIncomeEntry implements GET /v1/income-entries/{id}. req names the entry; one that isn't the
// user's is a 404.
func (s *Server) GetIncomeEntry(ctx context.Context, req api.GetIncomeEntryRequestObject) (api.GetIncomeEntryResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	id, ok := parseID(req.Id)
	if !ok {
		return api.GetIncomeEntry404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
			newError(api.ErrorErrorCodeNotFound, msgIncomeEntryNotFound))}, nil
	}
	entry, err := s.incomeEntries.Get(ctx, uid, id)
	if status, e, ok := incomeEntryError(err); ok && status == http.StatusNotFound {
		return api.GetIncomeEntry404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(e)}, nil
	}
	if err != nil {
		return nil, err
	}
	return api.GetIncomeEntry200JSONResponse(toAPIIncomeEntry(entry)), nil
}

// UpdateIncomeEntry implements PATCH /v1/income-entries/{id}. req names the entry and holds the
// fields to change; a null note clears it. It returns the updated entry, 400 for a bad field, or
// 404 when it isn't the user's.
func (s *Server) UpdateIncomeEntry(ctx context.Context, req api.UpdateIncomeEntryRequestObject) (api.UpdateIncomeEntryResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	id, ok := parseID(req.Id)
	if !ok {
		return api.UpdateIncomeEntry404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
			newError(api.ErrorErrorCodeNotFound, msgIncomeEntryNotFound))}, nil
	}
	b := req.Body
	p := store.IncomeEntryPatch{
		GrossCents:        b.GrossCents,
		GrossTaxableCents: b.GrossTaxableCents,
		NetCents:          b.NetCents,
		SetNote:           b.Note.IsSpecified(),
		Note:              ptrOf(b.Note),
		Confirmed:         b.Confirmed,
	}
	if b.Date != nil {
		d := dateString(*b.Date)
		p.Date = &d
	}
	if b.IncomeSourceId != nil {
		src := idOrZero(*b.IncomeSourceId)
		p.SourceID = &src
	}
	entry, err := s.incomeEntries.Update(ctx, uid, id, p)
	if status, e, ok := incomeEntryError(err); ok {
		switch status {
		case http.StatusBadRequest:
			return api.UpdateIncomeEntry400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(e)}, nil
		case http.StatusNotFound:
			return api.UpdateIncomeEntry404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(e)}, nil
		}
	}
	if err != nil {
		return nil, err
	}
	return api.UpdateIncomeEntry200JSONResponse(toAPIIncomeEntry(entry)), nil
}

// DeleteIncomeEntry implements DELETE /v1/income-entries/{id}. req names the entry; one that isn't
// the user's is a 404.
func (s *Server) DeleteIncomeEntry(ctx context.Context, req api.DeleteIncomeEntryRequestObject) (api.DeleteIncomeEntryResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	id, ok := parseID(req.Id)
	if !ok {
		return api.DeleteIncomeEntry404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
			newError(api.ErrorErrorCodeNotFound, msgIncomeEntryNotFound))}, nil
	}
	err := s.incomeEntries.Delete(ctx, uid, id)
	if status, e, ok := incomeEntryError(err); ok && status == http.StatusNotFound {
		return api.DeleteIncomeEntry404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(e)}, nil
	}
	if err != nil {
		return nil, err
	}
	return api.DeleteIncomeEntry204Response{}, nil
}

// incomeEntryError maps a store error to an HTTP status and error body. ok is
// false for nil and for unexpected errors, which become 500. err is what the income entry store
// returned.
func incomeEntryError(err error) (int, api.Error, bool) {
	var ve *store.ValidationError
	switch {
	case err == nil:
		return 0, api.Error{}, false
	case errors.As(err, &ve):
		return http.StatusBadRequest, validationError(ve), true
	case errors.Is(err, store.ErrNotFound):
		return http.StatusNotFound, newError(api.ErrorErrorCodeNotFound, msgIncomeEntryNotFound), true
	}
	return 0, api.Error{}, false
}

// toAPIIncomeEntry converts e to the response shape.
func toAPIIncomeEntry(e store.IncomeEntry) api.IncomeEntry {
	var apply, imp *string
	if e.TemplateApplyID != nil {
		s := formatID(*e.TemplateApplyID)
		apply = &s
	}
	if e.ImportID != nil {
		s := formatID(*e.ImportID)
		imp = &s
	}
	return api.IncomeEntry{
		Id:                formatID(e.ID),
		IncomeSourceId:    formatID(e.SourceID),
		Date:              openapi_types.Date{Time: mustDate(e.Date)},
		GrossCents:        e.GrossCents,
		GrossTaxableCents: e.GrossTaxableCents,
		NetCents:          e.NetCents,
		Note:              nullableOf(e.Note),
		Confirmed:         e.Confirmed,
		TemplateApplyId:   nullableOf(apply),
		ImportId:          nullableOf(imp),
		CreatedAt:         &e.CreatedAt,
		UpdatedAt:         &e.UpdatedAt,
	}
}
