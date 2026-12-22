package http

import (
	"context"
	"errors"
	"time"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/imports"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// The review routes (AGENTS.md §6.14, #284): list, edit, skip, restore and
// revert the checked rows of an import in status `review`, with a step history.
// Cell values and merchant names are never logged.

const (
	defaultReviewPageSize = 100
	msgReviewOnly         = "Rows can only be reviewed while the import is waiting to be started."
)

// wrongStatus returns the 409 body for an import that is no longer in review.
func wrongStatus() api.ConflictJSONResponse {
	return api.ConflictJSONResponse(newError(api.ErrorErrorCodeImportWrongStatus, msgReviewOnly))
}

// reviewStart expires stale imports and parses the id. ok is false when the id
// cannot name an import (reported as not found). rawID is the id from the path and uid the user.
// Whether the import exists is left to the store.
func (s *Server) reviewStart(ctx context.Context, uid int64, rawID string) (int64, bool, error) {
	id, ok := parseID(rawID)
	if !ok {
		return 0, false, nil
	}
	if _, err := s.imports.ExpireStale(ctx, uid, s.now()); err != nil {
		return 0, false, err
	}
	return id, true, nil
}

// revalidator returns the check that applies the upload's rules to one row, using uid's current
// category and income source names.
func (s *Server) revalidator(ctx context.Context, uid int64) (store.Revalidate, error) {
	cats, srcs, err := s.importLookups(ctx, uid)
	if err != nil {
		return nil, err
	}
	rv := imports.NewRevalidator(imports.Lookups{Categories: cats, Sources: srcs})
	return rv.Check, nil
}

// toFilter converts the request filter f to the store's, or returns nil when there is none.
func toFilter(f *api.ImportRowFilter) *store.ReviewFilter {
	if f == nil {
		return nil
	}
	out := store.ReviewFilter{}
	if f.Sheet != nil {
		out.Sheet = string(*f.Sheet)
	}
	if f.Year != nil {
		out.Year = int(*f.Year)
	}
	if f.Month != nil {
		out.Month = *f.Month
	}
	if f.Status != nil {
		out.Status = string(*f.Status)
	}
	if f.Q != nil {
		out.Q = *f.Q
	}
	return &out
}

// toTarget converts the request target t to the store's, which checks it.
func toTarget(t api.ImportRowTarget) store.RowTarget {
	out := store.RowTarget{Filter: toFilter(t.Filter)}
	if t.Rows != nil {
		for _, r := range *t.Rows {
			out.Rows = append(out.Rows, store.RowRef{Sheet: string(r.Sheet), RowNumber: r.RowNumber})
		}
	}
	return out
}

// toChanges converts the request changes c to the store's. A date change without its value is left
// empty, which the store rejects.
func toChanges(c api.ImportRowChanges) store.RowChanges {
	out := store.RowChanges{
		Category: c.Category, Source: c.Source, Merchant: c.Merchant, Note: c.Note,
		Amount: c.AmountCents, Gross: c.GrossCents, Taxable: c.GrossTaxableCents, Net: c.NetCents,
	}
	if d := c.Date; d != nil {
		dc := &store.DateChange{}
		switch d.Mode {
		case api.ImportDateChangeModeExact:
			if d.Date != nil {
				dc.Exact = d.Date.Format(time.DateOnly)
			}
		case api.ImportDateChangeModeDayOfMonth:
			if d.Day != nil {
				dc.Day = *d.Day
			}
		}
		out.Date = dc
	}
	return out
}

// historyView converts h to the response shape.
func historyView(h store.EditHistory) api.ImportEditHistory {
	out := api.ImportEditHistory{
		CanRedo: h.CanRedo, CanUndo: h.CanUndo, Trimmed: h.Trimmed,
		Items: make([]api.ImportEditStep, len(h.Items)),
	}
	for i, st := range h.Items {
		out.Items[i] = api.ImportEditStep{
			Action: api.ImportEditAction(st.Action), CreatedAt: st.CreatedAt, Fields: nonNil(st.Fields),
			Id: int(st.ID), RowsChanged: st.RowsChanged, Undone: st.Undone,
		}
	}
	return out
}

// editResultView converts r to the response shape.
func editResultView(r store.EditResult) api.ImportEditResult {
	return api.ImportEditResult{
		Matched: r.Matched, Changed: r.Changed, Unchanged: r.Unchanged,
		StillWithProblems: r.StillWithProblems, History: historyView(r.History),
		Import: importSummary(r.Import),
	}
}

// rowStatus returns r's status. Skipped wins over ready and problem.
func rowStatus(r store.ImportRow) api.ImportRowStatus {
	switch {
	case r.Skipped:
		return api.ImportRowStatus(store.RowStatusSkipped)
	case r.Ready:
		return api.ImportRowStatus(store.RowStatusReady)
	default:
		return api.ImportRowStatus(store.RowStatusProblem)
	}
}

// reviewRowView converts r to the response shape. stored are the user's merchant names, which an
// expense row's merchant is matched against.
func reviewRowView(r store.ReviewRow, stored []string) api.ImportReviewRow {
	out := api.ImportReviewRow{
		Sheet: api.ImportSheet(r.Sheet), RowNumber: r.RowNumber, Status: rowStatus(r.ImportRow),
		Edited: r.Edited, Category: nullableOf(r.Category), Merchant: nullableOf(r.Merchant),
		Source: nullableOf(r.Source), AmountCents: nullableOf(r.Amount), GrossCents: nullableOf(r.Gross),
		GrossTaxableCents: nullableOf(r.Taxable), NetCents: nullableOf(r.Net), Note: nullableOf(r.Note),
		Issues: make([]api.ImportIssue, len(r.Issues)), PossibleDuplicate: r.PossibleDuplicate,
		MerchantMatch: api.ImportMerchantMatch{Kind: api.ImportMerchantMatchKindNew, Similar: []string{}},
	}
	var date *openapi_types.Date
	if r.Date != nil {
		if t, err := time.Parse(time.DateOnly, *r.Date); err == nil {
			date = &openapi_types.Date{Time: t}
		}
	}
	out.Date = nullableOf(date)
	for i, is := range r.Issues {
		out.Issues[i] = api.ImportIssue{
			Code: api.ImportIssueCode(is.Code), Column: is.Column, Message: is.Message,
			Row: is.RowNumber, Sheet: api.ImportSheet(is.Sheet), Value: is.Value,
		}
	}
	if r.Sheet == store.SheetExpenses && r.Merchant != nil {
		kind, similar := imports.MatchMerchant(*r.Merchant, stored)
		out.MerchantMatch = api.ImportMerchantMatch{Kind: api.ImportMerchantMatchKind(kind), Similar: similar}
	}
	return out
}

// ListImportRows implements GET /v1/imports/{id}/rows. req names the import and holds the filters
// and the 1-based page. It returns the rows and the total that match, 400 for a bad filter or page,
// 404 when the import isn't the user's, or 409 when it isn't in review.
func (s *Server) ListImportRows(ctx context.Context, req api.ListImportRowsRequestObject) (api.ListImportRowsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.ListImportRows404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	p := req.Params
	f := store.ReviewFilter{}
	if p.Sheet != nil {
		f.Sheet = string(*p.Sheet)
	}
	if p.Year != nil {
		f.Year = int(*p.Year)
	}
	if p.Month != nil {
		f.Month = *p.Month
	}
	if p.Status != nil {
		f.Status = string(*p.Status)
	}
	if p.Q != nil {
		f.Q = *p.Q
	}
	page, size := 1, defaultReviewPageSize
	if p.Page != nil {
		page = *p.Page
	}
	if p.PageSize != nil {
		size = *p.PageSize
	}
	rows, total, err := s.imports.ListRows(ctx, uid, id, f, page, size)
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.ListImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.ListImportRows409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	stored, err := s.imports.MerchantNames(ctx, uid)
	if err != nil {
		return nil, err
	}
	items := make([]api.ImportReviewRow, len(rows))
	for i, r := range rows {
		items[i] = reviewRowView(r, stored)
	}
	return api.ListImportRows200JSONResponse{Items: items, Page: page, PageSize: size, Total: total}, nil
}

// EditImportRows implements POST /v1/imports/{id}/rows/edit. req names the import and holds the
// target rows and the changes. It returns what changed and the new history, 400 for a bad target or
// change, 404 when the import isn't the user's, or 409 when it isn't in review.
func (s *Server) EditImportRows(ctx context.Context, req api.EditImportRowsRequestObject) (api.EditImportRowsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.EditImportRows404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	if req.Body == nil {
		return api.EditImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "body", Issue: "is required"}))}, nil
	}
	reval, err := s.revalidator(ctx, uid)
	if err != nil {
		return nil, err
	}
	res, err := s.imports.EditRows(ctx, uid, id, toTarget(req.Body.Target), toChanges(req.Body.Changes), reval)
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.EditImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.EditImportRows409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	return api.EditImportRows200JSONResponse(editResultView(res)), nil
}

// SkipImportRows implements POST /v1/imports/{id}/rows/skip. req names the import and holds the
// target rows. The answers are those of EditImportRows.
func (s *Server) SkipImportRows(ctx context.Context, req api.SkipImportRowsRequestObject) (api.SkipImportRowsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.SkipImportRows404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	if req.Body == nil {
		return api.SkipImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "body", Issue: "is required"}))}, nil
	}
	res, err := s.imports.SkipRows(ctx, uid, id, toTarget(req.Body.Target))
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.SkipImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.SkipImportRows409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	return api.SkipImportRows200JSONResponse(editResultView(res)), nil
}

// RestoreImportRows implements POST /v1/imports/{id}/rows/restore. req names the import and holds
// the target rows. The answers are those of EditImportRows.
func (s *Server) RestoreImportRows(ctx context.Context, req api.RestoreImportRowsRequestObject) (api.RestoreImportRowsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.RestoreImportRows404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	if req.Body == nil {
		return api.RestoreImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "body", Issue: "is required"}))}, nil
	}
	res, err := s.imports.RestoreRows(ctx, uid, id, toTarget(req.Body.Target))
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.RestoreImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.RestoreImportRows409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	return api.RestoreImportRows200JSONResponse(editResultView(res)), nil
}

// RevertImportRows implements POST /v1/imports/{id}/rows/revert. req names the import and holds the
// target rows. The answers are those of EditImportRows.
func (s *Server) RevertImportRows(ctx context.Context, req api.RevertImportRowsRequestObject) (api.RevertImportRowsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.RevertImportRows404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	if req.Body == nil {
		return api.RevertImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
			validationError(&store.ValidationError{Field: "body", Issue: "is required"}))}, nil
	}
	reval, err := s.revalidator(ctx, uid)
	if err != nil {
		return nil, err
	}
	res, err := s.imports.RevertRows(ctx, uid, id, toTarget(req.Body.Target), reval)
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.RevertImportRows400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.RevertImportRows409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	return api.RevertImportRows200JSONResponse(editResultView(res)), nil
}

// ListImportEdits implements GET /v1/imports/{id}/edits. req names the import. It returns the
// review's steps, newest first, 404 when the import isn't the user's, or 409 when it isn't in
// review.
func (s *Server) ListImportEdits(ctx context.Context, req api.ListImportEditsRequestObject) (api.ListImportEditsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.ListImportEdits404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	h, err := s.imports.Edits(ctx, uid, id)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.ListImportEdits409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	return api.ListImportEdits200JSONResponse(historyView(h)), nil
}

// nothingTo returns the 400 body for an empty history; what is "undo" or "redo".
func nothingTo(what string) api.BadRequestJSONResponse {
	return api.BadRequestJSONResponse(validationError(&store.ValidationError{Field: "history", Issue: "has nothing to " + what}))
}

// UndoImportEdit implements POST /v1/imports/{id}/edits/undo. req names the import. It undoes the
// latest step and returns what changed, 400 when there is no step to undo, 404 when the import
// isn't the user's, or 409 when it isn't in review.
func (s *Server) UndoImportEdit(ctx context.Context, req api.UndoImportEditRequestObject) (api.UndoImportEditResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.UndoImportEdit404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	res, err := s.imports.UndoEdit(ctx, uid, id)
	switch {
	case errors.Is(err, store.ErrNothingToUndo):
		return api.UndoImportEdit400JSONResponse{BadRequestJSONResponse: nothingTo("undo")}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.UndoImportEdit409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	return api.UndoImportEdit200JSONResponse(editResultView(res)), nil
}

// RedoImportEdit implements POST /v1/imports/{id}/edits/redo. req names the import. It redoes the
// step undone last and returns what changed, 400 when there is none, 404 when the import isn't the
// user's, or 409 when it isn't in review.
func (s *Server) RedoImportEdit(ctx context.Context, req api.RedoImportEditRequestObject) (api.RedoImportEditResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.RedoImportEdit404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(importNotFound())}
	id, ok, err := s.reviewStart(ctx, uid, req.Id)
	if err != nil {
		return nil, err
	}
	if !ok {
		return notFound, nil
	}
	res, err := s.imports.RedoEdit(ctx, uid, id)
	switch {
	case errors.Is(err, store.ErrNothingToRedo):
		return api.RedoImportEdit400JSONResponse{BadRequestJSONResponse: nothingTo("redo")}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrImportWrongStatus):
		return api.RedoImportEdit409JSONResponse{ConflictJSONResponse: wrongStatus()}, nil
	case err != nil:
		return nil, err
	}
	return api.RedoImportEdit200JSONResponse(editResultView(res)), nil
}
