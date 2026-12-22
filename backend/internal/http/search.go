package http

import (
	"context"
	"errors"
	"fmt"
	"time"

	openapi_types "github.com/oapi-codegen/runtime/types"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

// Search and bulk edit (#294). Never log the query, merchants, notes or amounts.

const (
	msgNotLatestBatch = "Only the latest edit that is not undone can be undone."
	msgNothingToRedo  = "Only the edit that was undone last can be redone."
	msgBatchNotFound  = "No such edit."
)

// idPtr parses the optional id p. nil stays nil, and a value that isn't one of our ids gives 0,
// which matches nothing.
func idPtr(p *api.Id) *int64 {
	if p == nil {
		return nil
	}
	id := idOrZero(*p)
	return &id
}

// searchFilterFrom converts the request filter p to the store's, which checks it.
func searchFilterFrom(p api.SearchFilter) store.SearchFilter {
	f := store.SearchFilter{
		CategoryID: idPtr(p.CategoryId), SourceID: idPtr(p.SourceId),
		MinAmount: p.MinAmountCents, MaxAmount: p.MaxAmountCents, LabelID: idPtr(p.LabelId),
	}
	if p.Q != nil {
		f.Q = *p.Q
	}
	if p.Type != nil {
		f.Kind = string(*p.Type)
	}
	if p.Year != nil {
		f.Year = *p.Year
	}
	if p.Month != nil {
		f.Month = *p.Month
	}
	f.RefundsOnly = p.RefundsOnly != nil && *p.RefundsOnly
	return f
}

// SearchEntries implements GET /v1/search. req holds the text, the filters, the sort and the page.
// It returns the page with the counts and the merchants group, or 400 for a bad filter or cursor.
func (s *Server) SearchEntries(ctx context.Context, req api.SearchEntriesRequestObject) (api.SearchEntriesResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	p := req.Params
	f := searchFilterFrom(api.SearchFilter{
		Q: p.Q, Type: p.Type, Year: p.Year, Month: p.Month, CategoryId: p.CategoryId, SourceId: p.SourceId,
		MinAmountCents: p.MinAmountCents, MaxAmountCents: p.MaxAmountCents, RefundsOnly: p.RefundsOnly, LabelId: p.LabelId,
	})
	if p.Sort != nil {
		f.Sort = string(*p.Sort)
	}
	if p.Order != nil {
		f.Order = string(*p.Order)
	}
	res, err := s.search.Run(ctx, uid, f, pageOf(p.Limit, p.Cursor))
	var ve *store.ValidationError
	if errors.As(err, &ve) {
		return api.SearchEntries400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	}
	if err != nil {
		return nil, err
	}
	out := api.SearchResult{
		Items:      make([]api.SearchEntry, len(res.Items)),
		NextCursor: cursorOf(res.NextCursor),
		Counts: api.SearchCounts{Expenses: int(res.Counts.Expenses), Income: int(res.Counts.Income),
			Total: int(res.Counts.Total)},
		Merchants: make([]api.SearchMerchant, len(res.Merchants)),
	}
	for i, e := range res.Items {
		out.Items[i] = searchEntryView(e)
	}
	for i, m := range res.Merchants {
		out.Merchants[i] = api.SearchMerchant{Id: formatID(m.ID), Name: m.Name, Entries: int(m.Entries), TotalCents: m.TotalCents}
	}
	return api.SearchEntries200JSONResponse(out), nil
}

// searchEntryView converts e to the response shape. Only the fields of its kind are set.
func searchEntryView(e store.SearchEntry) api.SearchEntry {
	out := api.SearchEntry{
		Type: api.SearchKind(e.Kind), Id: formatID(e.ID), Date: openapi_types.Date{Time: mustDate(e.Date)},
		Note: e.Note, Confirmed: e.Confirmed,
	}
	if e.Kind == store.KindIncome {
		src, g, t, n := formatID(e.SourceID), e.Gross, e.Taxable, e.Net
		out.IncomeSourceId, out.IncomeSourceName = &src, &e.SourceName
		out.GrossCents, out.GrossTaxableCents, out.NetCents = &g, &t, &n
		return out
	}
	cat, amt := formatID(e.CategoryID), e.Amount
	out.CategoryId, out.AmountCents = &cat, &amt
	out.Merchant = &api.Merchant{Id: formatID(e.Merchant.ID), Name: e.Merchant.Name}
	if e.RefundedID != 0 {
		orig := formatID(e.RefundedID)
		out.RefundedExpenseId = &orig
	}
	return out
}

// entryValuesView converts v to the response shape. Only the fields of its kind are set.
func entryValuesView(v store.EntryValues) api.BulkEditEntryValues {
	out := api.BulkEditEntryValues{Date: openapi_types.Date{Time: mustDate(v.Date)}, Note: v.Note, Confirmed: v.Confirmed}
	if v.CategoryID != 0 {
		c, m, a := formatID(v.CategoryID), v.Merchant, v.Amount
		out.CategoryId, out.Merchant, out.AmountCents = &c, &m, &a
	}
	if v.LabelIDs != nil {
		ids := formatIDs(*v.LabelIDs)
		out.LabelIds = &ids
	}
	if v.SourceID != 0 {
		s, g, t, n := formatID(v.SourceID), v.Gross, v.Taxable, v.Net
		out.IncomeSourceId, out.GrossCents, out.GrossTaxableCents, out.NetCents = &s, &g, &t, &n
	}
	return out
}

// batchView converts b to the response shape.
func batchView(b store.BulkBatch) api.BulkEditBatch {
	created := b.CreatedAt
	return api.BulkEditBatch{Id: formatID(b.ID), Action: api.BulkEditBatchAction(b.Action), CreatedAt: &created, Fields: nonNil(b.Fields),
		EntriesChanged: b.EntriesChanged, Undone: b.Undone}
}

// bulkHistoryView converts h to the response shape.
func bulkHistoryView(h store.BulkHistory) api.BulkEditHistory {
	out := api.BulkEditHistory{Items: make([]api.BulkEditBatch, len(h.Items)), CanUndo: h.CanUndo, CanRedo: h.CanRedo}
	for i, b := range h.Items {
		out.Items[i] = batchView(b)
	}
	return out
}

// bulkTargetFrom converts the request target t to the store's. A value that isn't one of our ids
// gives 0, which the store rejects.
func bulkTargetFrom(t api.BulkEditTarget) store.BulkTarget {
	out := store.BulkTarget{}
	if t.ExpenseIds != nil {
		for _, id := range *t.ExpenseIds {
			out.ExpenseIDs = append(out.ExpenseIDs, idOrZero(id))
		}
	}
	if t.IncomeIds != nil {
		for _, id := range *t.IncomeIds {
			out.IncomeIDs = append(out.IncomeIDs, idOrZero(id))
		}
	}
	if t.Filter != nil {
		f := searchFilterFrom(*t.Filter)
		out.Filter = &f
	}
	return out
}

// bulkChangesFrom converts the request changes c to the store's, which checks them.
func bulkChangesFrom(c api.BulkEditChanges) store.BulkChanges {
	out := store.BulkChanges{
		CategoryID: idPtr(c.CategoryId), SourceID: idPtr(c.SourceId), Merchant: c.Merchant, Note: c.Note,
		Amount: c.AmountCents, Gross: c.GrossCents, Taxable: c.GrossTaxableCents, Net: c.NetCents,
		AddLabels: parseIDList(c.AddLabelIds), RemoveLabels: parseIDList(c.RemoveLabelIds),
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

// ApplyBulkEdit implements POST /v1/bulk-edits. req holds the target and either the changes or
// delete, and may ask for a dry run, which writes nothing. It returns what changed (or would
// change) and the history. A bad target or change is a 400, as is an edit whose entries would fail
// the checks, with the first 20 problems listed.
func (s *Server) ApplyBulkEdit(ctx context.Context, req api.ApplyBulkEditRequestObject) (api.ApplyBulkEditResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	dry := req.Body.DryRun != nil && *req.Body.DryRun
	target := bulkTargetFrom(req.Body.Target)
	var res store.BulkResult
	var err error
	switch del := req.Body.Delete != nil && *req.Body.Delete; {
	case del && req.Body.Changes != nil:
		err = &store.ValidationError{Field: "changes", Issue: "must be left out when delete is true"}
	case del:
		res, err = s.bulkEdits.Delete(ctx, uid, target, dry)
	default:
		var changes store.BulkChanges
		if req.Body.Changes != nil {
			changes = bulkChangesFrom(*req.Body.Changes)
		}
		reval, rerr := s.revalidator(ctx, uid)
		if rerr != nil {
			return nil, rerr
		}
		res, err = s.bulkEdits.Apply(ctx, uid, target, changes, dry, reval)
	}

	var ve *store.ValidationError
	var pe *store.BulkProblemsError
	switch {
	case errors.As(err, &ve):
		return api.ApplyBulkEdit400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.As(err, &pe):
		e := newError(api.ErrorErrorCodeInvalidRequest,
			fmt.Sprintf("%d entries would fail the checks. Nothing was changed.", len(pe.Problems)))
		details := []struct {
			Field string `json:"field"`
			Issue string `json:"issue"`
		}{}
		for i, p := range pe.Problems {
			if i == 20 {
				break
			}
			details = append(details, struct {
				Field string `json:"field"`
				Issue string `json:"issue"`
			}{Field: p.Kind + " " + formatID(p.ID) + " " + p.Column, Issue: p.Message})
		}
		e.Error.Details = &details
		return api.ApplyBulkEdit400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(e)}, nil
	case err != nil:
		return nil, err
	}

	out := api.BulkEditResult{
		DryRun: res.DryRun, Matched: res.Matched, Changed: res.Changed, Unchanged: res.Unchanged,
		CreatedMerchants: nonNil(res.CreatedMerchants),
		Items:            make([]api.BulkEditItem, len(res.Items)),
		Problems:         make([]api.BulkEditProblem, len(res.Problems)),
	}
	for i, it := range res.Items {
		out.Items[i] = api.BulkEditItem{Type: api.SearchKind(it.Kind), Id: formatID(it.ID),
			Before: entryValuesView(it.Before), After: entryValuesView(it.After)}
	}
	for i, p := range res.Problems {
		out.Problems[i] = api.BulkEditProblem{Type: api.SearchKind(p.Kind), Id: formatID(p.ID), Column: p.Column,
			Code: p.Code, Message: p.Message}
	}
	if res.Batch != nil {
		b := batchView(*res.Batch)
		out.Batch = &b
	}
	if res.Deletion != nil {
		d := bulkDeletionView(*res.Deletion)
		out.Deletion = &d
	}
	h := bulkHistoryView(res.History)
	out.History = &h
	return api.ApplyBulkEdit200JSONResponse(out), nil
}

// bulkDeletionView converts d to the response shape.
func bulkDeletionView(d store.BulkDeletion) api.BulkDeletion {
	out := api.BulkDeletion{
		ExpenseCount: int(d.ExpenseCount), ExpenseCents: d.ExpenseCents,
		RefundCount: int(d.RefundCount), RefundCents: d.RefundCents,
		IncomeCount: int(d.IncomeCount), GrossCents: d.Gross, GrossTaxableCents: d.Taxable, NetCents: d.Net,
		UnlinkedRefunds: d.UnlinkedRefunds,
		Items:           make([]api.BulkDeletionItem, len(d.Items)),
	}
	for i, it := range d.Items {
		out.Items[i] = api.BulkDeletionItem{Type: api.SearchKind(it.Kind), Id: formatID(it.ID),
			Values: entryValuesView(it.Before)}
	}
	return out
}

// ListBulkEdits implements GET /v1/bulk-edits. It returns the user's stored edits and deletes,
// newest first.
func (s *Server) ListBulkEdits(ctx context.Context, _ api.ListBulkEditsRequestObject) (api.ListBulkEditsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	h, err := s.bulkEdits.List(ctx, uid)
	if err != nil {
		return nil, err
	}
	return api.ListBulkEdits200JSONResponse(bulkHistoryView(h)), nil
}

// bulkUndoView converts r to the response shape.
func bulkUndoView(r store.BulkUndoResult) api.BulkEditUndoResult {
	return api.BulkEditUndoResult{Restored: r.Restored, Skipped: r.Skipped, History: bulkHistoryView(r.History)}
}

// UndoBulkEdit implements POST /v1/bulk-edits/{id}/undo. req names the edit. It returns how many
// entries were restored and skipped, 404 when it isn't the user's, or 409 when it isn't the latest
// one in effect.
func (s *Server) UndoBulkEdit(ctx context.Context, req api.UndoBulkEditRequestObject) (api.UndoBulkEditResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	id, ok := parseID(req.Id)
	if !ok {
		return api.UndoBulkEdit404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(newError(api.ErrorErrorCodeNotFound, msgBatchNotFound))}, nil
	}
	res, err := s.bulkEdits.Undo(ctx, uid, id)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return api.UndoBulkEdit404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(newError(api.ErrorErrorCodeNotFound, msgBatchNotFound))}, nil
	case errors.Is(err, store.ErrNotLatestBatch):
		return api.UndoBulkEdit409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(newError(api.ErrorErrorCodeNotLatestBatch, msgNotLatestBatch))}, nil
	case err != nil:
		return nil, err
	}
	return api.UndoBulkEdit200JSONResponse(bulkUndoView(res)), nil
}

// RedoBulkEdit implements POST /v1/bulk-edits/{id}/redo. req names the edit. It returns how many
// entries were changed again and skipped, 404 when it isn't the user's, or 409 when it isn't
// undone.
func (s *Server) RedoBulkEdit(ctx context.Context, req api.RedoBulkEditRequestObject) (api.RedoBulkEditResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	id, ok := parseID(req.Id)
	if !ok {
		return api.RedoBulkEdit404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(newError(api.ErrorErrorCodeNotFound, msgBatchNotFound))}, nil
	}
	res, err := s.bulkEdits.Redo(ctx, uid, id)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return api.RedoBulkEdit404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(newError(api.ErrorErrorCodeNotFound, msgBatchNotFound))}, nil
	case errors.Is(err, store.ErrNothingToRedo):
		return api.RedoBulkEdit409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(newError(api.ErrorErrorCodeNothingToRedo, msgNothingToRedo))}, nil
	case err != nil:
		return nil, err
	}
	return api.RedoBulkEdit200JSONResponse(bulkUndoView(res)), nil
}
