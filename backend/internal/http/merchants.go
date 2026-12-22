package http

import (
	"cmp"
	"context"
	"errors"
	"net/http"
	"slices"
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
// the Settings list (match=contains, include_counts=true). req holds the text, the options and the
// page. It returns the merchants and the next cursor, or 400 for a bad option or cursor.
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
			out[i] = toAPIMerchantWithCounts(m)
		}
	}
	return api.ListMerchants200JSONResponse{Items: out, NextCursor: cursorOf(next)}, nil
}

// RenameMerchant implements PATCH /v1/merchants/{id}. req names the merchant and holds the new
// name. It returns the renamed merchant, 400 for a bad name, 404 when it isn't the user's, or 409
// when another merchant has the name.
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

// DeleteMerchant implements DELETE /v1/merchants/{id}. req names the merchant. It returns 204, 404
// when it isn't the user's, or 409 when entries or template items use it.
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

// MergeMerchants implements POST /v1/merchants/merge. req holds the ids to merge and the name to
// keep. It returns the merged merchant, what changed and the id to undo it with, 400 for a bad name
// or fewer than two merchants, 404 when one isn't the user's, or 409 when a merchant outside the
// merge has the name.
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
		UndoId:             formatID(res.UndoID),
	}, nil
}

// UndoMerchantMerge implements POST /v1/merchants/merges/{id}/undo. req names the merge. It returns
// what changed back, 404 when the user has no such merge, or 409 when it isn't the latest one, its
// window has passed, or an old name has been taken since.
func (s *Server) UndoMerchantMerge(ctx context.Context, req api.UndoMerchantMergeRequestObject) (api.UndoMerchantMergeResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.UndoMerchantMerge404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, "Nothing to undo."))}
	id, ok := parseID(req.Id)
	if !ok {
		return notFound, nil
	}
	res, err := s.merchants.UndoMerge(ctx, uid, id)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrNotLatestBatch):
		return api.UndoMerchantMerge409JSONResponse(newError(api.ErrorErrorCodeNotLatestBatch, "Undo the newer merge first.")), nil
	case errors.Is(err, store.ErrRestoreExpired):
		return api.UndoMerchantMerge409JSONResponse(newError(api.ErrorErrorCodeRestoreExpired, "This merge can no longer be undone.")), nil
	case errors.Is(err, store.ErrNameTaken):
		return api.UndoMerchantMerge409JSONResponse(newError(api.ErrorErrorCodeNameTaken,
			"A merchant with one of the old names exists now. Rename it and try again.")), nil
	case err != nil:
		return nil, err
	}
	return api.UndoMerchantMerge200JSONResponse{
		EntriesChanged:     int(res.EntriesChanged),
		SavedTrendsChanged: int(res.SavedTrendsChanged),
	}, nil
}

// SimilarMerchants implements GET /v1/merchants/similar: the stored merchants
// close to a typed name, by the import review's rules. req holds the name, 1 to 100 characters,
// else it is a 400. It returns whether the name is stored, close to stored ones or new, and the
// close ones.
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

const maxSuggestions = 50

// ListMerchantSuggestions implements GET /v1/merchants/suggestions. It returns at most
// maxSuggestions pairs of merchants that look like the same one, most entries first, leaving out
// dismissed pairs. In each pair the merchant with more entries comes first.
func (s *Server) ListMerchantSuggestions(ctx context.Context, _ api.ListMerchantSuggestionsRequestObject) (api.ListMerchantSuggestionsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	var mers []store.Merchant
	page := store.Page{Limit: store.MaxLimit}
	for {
		got, next, err := s.merchants.List(ctx, uid, store.ListOptions{IncludeCounts: true}, page)
		if err != nil {
			return nil, err
		}
		mers = append(mers, got...)
		if next == "" {
			break
		}
		page.Cursor = next
	}
	dismissed, err := s.merchants.DismissedSuggestions(ctx, uid)
	if err != nil {
		return nil, err
	}
	names := make([]string, len(mers))
	for i, m := range mers {
		names[i] = m.Name
	}
	var pairs [][2]store.Merchant
	for _, p := range imports.SimilarPairs(names) {
		a, b := mers[p[0]], mers[p[1]]
		if dismissed[[2]int64{min(a.ID, b.ID), max(a.ID, b.ID)}] {
			continue
		}
		if b.EntryCount > a.EntryCount {
			a, b = b, a
		}
		pairs = append(pairs, [2]store.Merchant{a, b})
	}
	slices.SortFunc(pairs, func(x, y [2]store.Merchant) int {
		return cmp.Or(
			cmp.Compare(y[0].EntryCount+y[1].EntryCount, x[0].EntryCount+x[1].EntryCount),
			cmp.Compare(x[0].ID, y[0].ID),
			cmp.Compare(x[1].ID, y[1].ID))
	})
	out := []api.MerchantSuggestion{}
	for _, p := range pairs[:min(len(pairs), maxSuggestions)] {
		out = append(out, api.MerchantSuggestion{
			Merchants: []api.Merchant{toAPIMerchantWithCounts(p[0]), toAPIMerchantWithCounts(p[1])},
		})
	}
	return api.ListMerchantSuggestions200JSONResponse{Items: out}, nil
}

// DismissMerchantSuggestion implements POST /v1/merchants/suggestions/dismiss. req holds the two
// merchant ids, in any order. It returns 204, 400 unless there are two different ids, or 404 when
// one isn't the user's.
func (s *Server) DismissMerchantSuggestion(ctx context.Context, req api.DismissMerchantSuggestionRequestObject) (api.DismissMerchantSuggestionResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	ids := req.Body.MerchantIds
	if len(ids) != 2 || ids[0] == ids[1] {
		return api.DismissMerchantSuggestion400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "merchant_ids", Issue: "must be two different merchants"}))}, nil
	}
	switch err := s.merchants.DismissSuggestion(ctx, uid, idOrZero(ids[0]), idOrZero(ids[1])); {
	case errors.Is(err, store.ErrNotFound):
		return api.DismissMerchantSuggestion404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
			newError(api.ErrorErrorCodeNotFound, msgMerchantNotFound))}, nil
	case err != nil:
		return nil, err
	}
	return api.DismissMerchantSuggestion204Response{}, nil
}

// toAPIMerchantWithCounts converts m to the response shape with its usage counts and usual
// category.
func toAPIMerchantWithCounts(m store.Merchant) api.Merchant {
	out := toAPIMerchant(m)
	n, t, st := m.EntryCount, m.TemplateItemCount, m.SavedTrendCount
	out.EntryCount, out.TemplateItemCount, out.SavedTrendCount = &n, &t, &st
	if m.TopCategoryID != 0 {
		id := formatID(m.TopCategoryID)
		out.TopCategoryId = &id
	}
	return out
}

// toAPIMerchant converts m to the response shape, with only its id and name.
func toAPIMerchant(m store.Merchant) api.Merchant {
	return api.Merchant{Id: formatID(m.ID), Name: m.Name}
}
