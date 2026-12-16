package http

import (
	"context"
	"errors"
	"net/http"
	"strings"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/imports"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

const (
	msgMerchantNotFound  = "Merchant not found."
	msgMerchantNameTaken = "A merchant with this name already exists. Merge them instead."
	msgMergeNeedsTwo     = "Choose at least two merchants to merge."
	msgMerchantInUse     = "This merchant has entries and cannot be deleted. Merge or rename it instead."
)

// ListMerchants implements GET /v1/merchants: autocomplete (a prefix q) and
// the Settings list (match=contains, include_counts=true).
func (s *Server) ListMerchants(ctx context.Context, req api.ListMerchantsRequestObject) (api.ListMerchantsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	var opts store.ListOptions
	if req.Params.Q != nil {
		opts.Query = *req.Params.Q
	}
	if m := req.Params.Match; m != nil {
		switch *m {
		case api.Contains:
			opts.Contains = true
		case api.Prefix:
		default:
			return api.ListMerchants400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
				validationError(&store.ValidationError{Field: "match", Issue: "must be prefix or contains"}))}, nil
		}
	}
	opts.IncludeCounts = req.Params.IncludeCounts != nil && *req.Params.IncludeCounts
	mers, next, err := s.merchants.List(ctx, uid, opts, pageOf(req.Params.Limit, req.Params.Cursor))
	if status, e, ok := expenseError(err); ok && status == http.StatusBadRequest {
		return api.ListMerchants400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(e)}, nil
	}
	if err != nil {
		return nil, err
	}
	out := make([]api.Merchant, len(mers))
	for i, m := range mers {
		out[i] = toAPIMerchant(m)
		if opts.IncludeCounts {
			n, t, st := m.EntryCount, m.TemplateItemCount, m.SavedTrendCount
			out[i].EntryCount, out[i].TemplateItemCount, out[i].SavedTrendCount = &n, &t, &st
			if m.TopCategoryID != 0 {
				id := formatID(m.TopCategoryID)
				out[i].TopCategoryId = &id
			}
		}
	}
	return api.ListMerchants200JSONResponse{Items: out, NextCursor: cursorOf(next)}, nil
}

// RenameMerchant implements PATCH /v1/merchants/{id}.
func (s *Server) RenameMerchant(ctx context.Context, req api.RenameMerchantRequestObject) (api.RenameMerchantResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.RenameMerchant404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, msgMerchantNotFound))}
	id, ok := parseID(req.Id)
	if !ok {
		return notFound, nil
	}
	m, err := s.merchants.Rename(ctx, uid, id, req.Body.Name)
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.RenameMerchant400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrNameTaken):
		return api.RenameMerchant409JSONResponse(newError(api.ErrorErrorCodeNameTaken, msgMerchantNameTaken)), nil
	case err != nil:
		return nil, err
	}
	return api.RenameMerchant200JSONResponse(toAPIMerchant(m)), nil
}

// DeleteMerchant implements DELETE /v1/merchants/{id}.
func (s *Server) DeleteMerchant(ctx context.Context, req api.DeleteMerchantRequestObject) (api.DeleteMerchantResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.DeleteMerchant404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, msgMerchantNotFound))}
	id, ok := parseID(req.Id)
	if !ok {
		return notFound, nil
	}
	switch err := s.merchants.Delete(ctx, uid, id); {
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrMerchantInUse):
		return api.DeleteMerchant409JSONResponse(newError(api.ErrorErrorCodeMerchantInUse, msgMerchantInUse)), nil
	case err != nil:
		return nil, err
	}
	return api.DeleteMerchant204Response{}, nil
}

// MergeMerchants implements POST /v1/merchants/merge.
func (s *Server) MergeMerchants(ctx context.Context, req api.MergeMerchantsRequestObject) (api.MergeMerchantsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	ids := make([]int64, len(req.Body.Ids))
	for i, s := range req.Body.Ids {
		ids[i] = idOrZero(s)
	}
	res, err := s.merchants.Merge(ctx, uid, ids, req.Body.Name)
	var ve *store.ValidationError
	switch {
	case errors.Is(err, store.ErrMergeNeedsTwo):
		return api.MergeMerchants400JSONResponse(newError(api.ErrorErrorCodeMergeNeedsTwo, msgMergeNeedsTwo)), nil
	case errors.As(err, &ve):
		return api.MergeMerchants400JSONResponse(validationError(ve)), nil
	case errors.Is(err, store.ErrNotFound):
		return api.MergeMerchants404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
			newError(api.ErrorErrorCodeNotFound, msgMerchantNotFound))}, nil
	case errors.Is(err, store.ErrNameTaken):
		return api.MergeMerchants409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(
			newError(api.ErrorErrorCodeNameTaken, msgMerchantNameTaken))}, nil
	case err != nil:
		return nil, err
	}
	return api.MergeMerchants200JSONResponse{
		Merchant:           toAPIMerchant(res.Merchant),
		EntriesChanged:     int(res.EntriesChanged),
		SavedTrendsChanged: int(res.SavedTrendsChanged),
	}, nil
}

// SimilarMerchants implements GET /v1/merchants/similar: the stored merchants
// close to a typed name, by the import review's rules.
func (s *Server) SimilarMerchants(ctx context.Context, req api.SimilarMerchantsRequestObject) (api.SimilarMerchantsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	name := strings.TrimSpace(req.Params.Name)
	if name == "" || len([]rune(name)) > 100 {
		return api.SimilarMerchants400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "name", Issue: "must be 1 to 100 characters"}))}, nil
	}
	stored, err := s.imports.MerchantNames(ctx, uid)
	if err != nil {
		return nil, err
	}
	kind, similar := imports.MatchMerchant(name, stored)
	return api.SimilarMerchants200JSONResponse{Kind: api.ImportMerchantMatchKind(kind), Similar: similar}, nil
}

func toAPIMerchant(m store.Merchant) api.Merchant {
	return api.Merchant{Id: formatID(m.ID), Name: m.Name}
}
