package http

import (
	"context"
	"errors"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
)

const (
	msgLabelNotFound  = "No such label."
	msgLabelNameTaken = "A label with this name already exists."
)

// toAPILabel converts l to the response shape.
func toAPILabel(l store.Label) api.Label {
	return api.Label{Id: formatID(l.ID), Name: l.Name, ExpenseCount: l.ExpenseCount}
}

// ListLabels implements GET /v1/labels.
func (s *Server) ListLabels(ctx context.Context, _ api.ListLabelsRequestObject) (api.ListLabelsResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	labels, err := s.labels.List(ctx, uid)
	if err != nil {
		return nil, err
	}
	out := make([]api.Label, len(labels))
	for i, l := range labels {
		out[i] = toAPILabel(l)
	}
	return api.ListLabels200JSONResponse{Items: out}, nil
}

// CreateLabel implements POST /v1/labels. req holds the name. It returns 201, 400 for a bad name or
// 409 when it is taken.
func (s *Server) CreateLabel(ctx context.Context, req api.CreateLabelRequestObject) (api.CreateLabelResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	l, err := s.labels.Create(ctx, uid, req.Body.Name)
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.CreateLabel400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNameTaken):
		return api.CreateLabel409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(
			newError(api.ErrorErrorCodeNameTaken, msgLabelNameTaken))}, nil
	case err != nil:
		return nil, err
	}
	return api.CreateLabel201JSONResponse(toAPILabel(l)), nil
}

// UpdateLabel implements PATCH /v1/labels/{id}. req names the label and holds its new name.
func (s *Server) UpdateLabel(ctx context.Context, req api.UpdateLabelRequestObject) (api.UpdateLabelResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.UpdateLabel404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, msgLabelNotFound))}
	id, ok := parseID(req.Id)
	if !ok {
		return notFound, nil
	}
	l, err := s.labels.Rename(ctx, uid, id, req.Body.Name)
	var ve *store.ValidationError
	switch {
	case errors.As(err, &ve):
		return api.UpdateLabel400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(validationError(ve))}, nil
	case errors.Is(err, store.ErrNotFound):
		return notFound, nil
	case errors.Is(err, store.ErrNameTaken):
		return api.UpdateLabel409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(
			newError(api.ErrorErrorCodeNameTaken, msgLabelNameTaken))}, nil
	case err != nil:
		return nil, err
	}
	return api.UpdateLabel200JSONResponse(toAPILabel(l)), nil
}

// DeleteLabel implements DELETE /v1/labels/{id}. req names the label. Its expenses stay.
func (s *Server) DeleteLabel(ctx context.Context, req api.DeleteLabelRequestObject) (api.DeleteLabelResponseObject, error) {
	uid, ok := userID(ctx)
	if !ok {
		return nil, errNoIdentity
	}
	notFound := api.DeleteLabel404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, msgLabelNotFound))}
	id, ok := parseID(req.Id)
	if !ok {
		return notFound, nil
	}
	err := s.labels.Delete(ctx, uid, id)
	if errors.Is(err, store.ErrNotFound) {
		return notFound, nil
	}
	if err != nil {
		return nil, err
	}
	return api.DeleteLabel204Response{}, nil
}
