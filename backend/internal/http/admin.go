package http

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/liljimmyk99/penny-pincher/backend/internal/api"
	"github.com/liljimmyk99/penny-pincher/backend/internal/auth"
	"github.com/liljimmyk99/penny-pincher/backend/internal/backup"
	"github.com/liljimmyk99/penny-pincher/backend/internal/logging"
	"github.com/liljimmyk99/penny-pincher/backend/internal/store"
	"github.com/oapi-codegen/nullable"
)

// Backups is what the admin routes need from the backup service. A nil
// Backups means backups are not configured.
type Backups interface {
	// Start begins a backup of the given kind in the background and returns the running one, or
	// backup.ErrBusy when one is already running.
	Start(kind backup.Kind) (backup.Run, error)
	// Runs returns the known backups, newest first.
	Runs(ctx context.Context) ([]backup.Run, error)
	// LastRun returns this process's most recent backup, or nil when it has started none.
	LastRun(ctx context.Context) *backup.Run
	// Open returns the encrypted file of backup id for streaming. It fails with backup.ErrNotFound,
	// or with backup.ErrNotReady when the backup didn't finish successfully.
	Open(ctx context.Context, id string) (backup.Download, error)
	// Subscribe returns live updates for backup id, running or finished, or backup.ErrNotFound.
	Subscribe(ctx context.Context, id string) (*backup.Subscription, error)
}

var _ Backups = (*backup.Service)(nil)

// logAdminAction writes one security-event line for something an admin did.
// The auth middleware has put the admin's identity on ctx. action is one of the logging.Action
// constants and backupID the backup it concerns.
func logAdminAction(ctx context.Context, action, backupID string) {
	id, _ := auth.FromContext(ctx)
	slog.Info("admin action",
		"event", logging.EventAdminAction,
		"action", action,
		"user_id", id.ID,
		"backup_id", backupID,
	)
}

// logAdminPasswordReset logs that an admin reset a password: ids only. targetID is the user whose
// password was reset.
func logAdminPasswordReset(ctx context.Context, targetID int64) {
	id, _ := auth.FromContext(ctx)
	slog.Info("admin action",
		"event", logging.EventAdminAction,
		"action", logging.ActionPasswordReset,
		"user_id", id.ID,
		"target_user_id", targetID,
	)
}

// logAdminUserAdded logs that an admin added a user: ids only, never the new
// user's username or email. newUserID is the new user's id.
func logAdminUserAdded(ctx context.Context, newUserID int64) {
	id, _ := auth.FromContext(ctx)
	slog.Info("admin action",
		"event", logging.EventAdminAction,
		"action", logging.ActionUserAdded,
		"user_id", id.ID,
		"target_user_id", newUserID,
	)
}

// toAPIBackup converts r to the response shape. Empty and nil fields become null.
func toAPIBackup(r backup.Run) api.Backup {
	b := api.Backup{
		Id:        r.ID,
		Kind:      api.BackupKind(r.Kind),
		Status:    api.BackupStatus(r.Status),
		StartedAt: &r.Started,
	}
	b.FinishedAt = nullableOf(r.Finished)
	b.SizeBytes = nullableOf(r.Size)
	var msg *string
	if r.Error != "" {
		msg = &r.Error
	}
	b.ErrorMessage = nullableOf(msg)
	if r.Phase != "" {
		p := api.BackupPhase(r.Phase)
		b.Phase = nullableOf(&p)
	} else {
		b.Phase = nullableOf[api.BackupPhase](nil)
	}
	if r.Verification != "" {
		v := api.BackupVerification(r.Verification)
		b.Verification = nullableOf(&v)
	} else {
		b.Verification = nullableOf[api.BackupVerification](nil)
	}
	b.BytesDone = nullableOf(r.BytesDone)
	b.BytesTotal = nullableOf(r.BytesTotal)
	b.Location = nullableOf(strPtr(r.Location))
	b.HostPath = nullableOf(strPtr(r.HostPath))
	b.CopyCommand = nullableOf(strPtr(r.CopyCommand))
	var ms *int64
	if r.Duration != nil {
		v := r.Duration.Milliseconds()
		ms = &v
	}
	b.DurationMs = nullableOf(ms)
	return b
}

// strPtr returns a pointer to s, or nil when it is empty.
func strPtr(s string) *string {
	if s == "" {
		return nil
	}
	return &s
}

// StreamBackupEvents implements GET /v1/admin/backups/{id}/events (admins
// only, enforced by the auth middleware): `progress` events while the backup
// runs, then one `finished` event with the final Backup, which carries the
// stored id. A finished backup gets `finished` at once. req names the backup, by run id or stored
// id; an unknown one, or no configured backups, is a 404.
func (s *Server) StreamBackupEvents(ctx context.Context, req api.StreamBackupEventsRequestObject) (api.StreamBackupEventsResponseObject, error) {
	notFound := api.StreamBackupEvents404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, "Backup not found."))}
	if s.backups == nil {
		return notFound, nil
	}
	sub, err := s.backups.Subscribe(ctx, req.Id)
	if errors.Is(err, backup.ErrNotFound) {
		return notFound, nil
	}
	if err != nil {
		return nil, err
	}
	return &backupEventStream{ctx: ctx, sub: sub}, nil
}

type backupEventStream struct {
	ctx context.Context
	sub *backup.Subscription
}

// VisitStreamBackupEventsResponse writes the event stream to w until the backup finishes or the
// client goes away. A comment line every streamPing keeps the connection open. It always returns
// nil, since the 200 has been sent by the time anything can fail.
func (e *backupEventStream) VisitStreamBackupEventsResponse(w http.ResponseWriter) error {
	h := w.Header()
	h.Set("Content-Type", "text/event-stream")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Accel-Buffering", "no")
	w.WriteHeader(http.StatusOK)
	rc := http.NewResponseController(w)
	// send writes one event with v as its JSON data and flushes it.
	send := func(event string, v any) error {
		data, err := json.Marshal(v)
		if err != nil {
			return err
		}
		if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", event, data); err != nil {
			return err
		}
		return rc.Flush()
	}
	// finish sends the final backup, even if the request was cancelled.
	finish := func() error {
		return send("finished", toAPIBackup(e.sub.Final(context.WithoutCancel(e.ctx))))
	}
	select {
	case <-e.sub.Done():
		finish()
		return nil
	default:
	}
	ping := time.NewTicker(streamPing)
	defer ping.Stop()
	for {
		// The service notifies a few times a second at most, and at once on a
		// step change, so every notification is sent.
		changed := e.sub.Changed() // before reading, so no update is missed
		cur := e.sub.Current()
		if cur.Status == backup.StatusRunning {
			if err := send("progress", toAPIBackup(cur)); err != nil {
				return nil // client went away
			}
		}
	wait:
		for {
			select {
			case <-changed:
				break wait
			case <-ping.C:
				if _, err := fmt.Fprint(w, ": ping\n\n"); err != nil {
					return nil
				}
				if err := rc.Flush(); err != nil {
					return nil
				}
			case <-e.sub.Done():
				finish()
				return nil
			case <-e.ctx.Done():
				return nil
			}
		}
	}
}

// GetAdminStatus implements GET /v1/admin/status (admins only, enforced by
// the auth middleware). It returns the version, uptime, database size and last write, and the
// backup schedule and last run, which is null without backups.
func (s *Server) GetAdminStatus(ctx context.Context, _ api.GetAdminStatusRequestObject) (api.GetAdminStatusResponseObject, error) {
	info, err := s.admin.Info(ctx)
	if err != nil {
		return nil, err
	}
	now := s.now()
	started := s.start
	var st api.AdminStatus
	st.Version = s.version
	st.StartedAt = &started
	st.UptimeSeconds = int(now.Sub(s.start).Seconds())
	st.Database.SizeBytes = info.SizeBytes
	st.Database.LastWriteAt = nullableOf(info.LastWrite)
	st.Backups.Schedule = backup.ScheduleText
	st.Backups.Retention.Weekly = backup.Retention[backup.Weekly]
	st.Backups.Retention.Monthly = backup.Retention[backup.Monthly]
	st.Backups.NextWeeklyAt = backup.NextWeekly(now)
	st.Backups.NextMonthlyAt = backup.NextMonthly(now)
	var last *api.Backup
	if s.backups != nil {
		if r := s.backups.LastRun(ctx); r != nil {
			b := toAPIBackup(*r)
			last = &b
		}
	}
	st.Backups.LastRun = nullableOf(last)

	return api.GetAdminStatus200JSONResponse(st), nil
}

// ListBackups implements GET /v1/admin/backups. It returns the known backups, or an empty list when
// backups are not configured.
func (s *Server) ListBackups(ctx context.Context, _ api.ListBackupsRequestObject) (api.ListBackupsResponseObject, error) {
	items := []api.Backup{}
	if s.backups != nil {
		runs, err := s.backups.Runs(ctx)
		if err != nil {
			return nil, err
		}
		for _, r := range runs {
			items = append(items, toAPIBackup(r))
		}
	}
	return api.ListBackups200JSONResponse{Items: items}, nil
}

// StartBackup implements POST /v1/admin/backups. It returns 202 with the running backup, 409 when
// one is already running, and 501 when backups are not configured. The start is logged as an admin
// action.
func (s *Server) StartBackup(ctx context.Context, _ api.StartBackupRequestObject) (api.StartBackupResponseObject, error) {
	if s.backups == nil {
		return nil, api.ErrNotImplemented // backups not configured
	}
	run, err := s.backups.Start(backup.Manual)
	if errors.Is(err, backup.ErrBusy) {
		return api.StartBackup409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(
			newError(api.ErrorErrorCodeBackupInProgress, "A backup is already running."))}, nil
	}
	if err != nil {
		return nil, err
	}
	logAdminAction(ctx, logging.ActionBackupStarted, run.ID)
	return api.StartBackup202JSONResponse(toAPIBackup(run)), nil
}

// DownloadBackup implements GET /v1/admin/backups/{id}/download. It streams
// the stored age-encrypted object as is; nothing is decrypted. req names the backup: an unknown one
// is a 404, and one that didn't finish successfully a 409. The download is logged as an admin
// action.
func (s *Server) DownloadBackup(ctx context.Context, req api.DownloadBackupRequestObject) (api.DownloadBackupResponseObject, error) {
	if s.backups == nil {
		return api.DownloadBackup404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
			newError(api.ErrorErrorCodeNotFound, "Backup not found."))}, nil
	}
	d, err := s.backups.Open(ctx, req.Id)
	switch {
	case errors.Is(err, backup.ErrNotFound):
		return api.DownloadBackup404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
			newError(api.ErrorErrorCodeNotFound, "Backup not found."))}, nil
	case errors.Is(err, backup.ErrNotReady):
		return api.DownloadBackup409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(
			newError(api.ErrorErrorCodeBackupNotReady, "This backup has not finished successfully."))}, nil
	case err != nil:
		return nil, err
	}
	logAdminAction(ctx, logging.ActionBackupDownloaded, req.Id)
	cd := fmt.Sprintf("attachment; filename=%q", d.Name)
	return api.DownloadBackup200ApplicationoctetStreamResponse{
		Body:          d.Body,
		ContentLength: d.Size,
		Headers:       api.DownloadBackup200ResponseHeaders{ContentDisposition: &cd},
	}, nil
}

// toAPIUser converts u to the response shape. A last active time that is missing or unreadable
// becomes null.
func toAPIUser(u store.UserRow) api.AdminUser {
	out := api.AdminUser{
		Id:                 formatID(u.ID),
		Username:           u.Username,
		MustChangePassword: u.MustChangePassword,
		Email:              nullableOf(u.Email),
		DisplayName:        nullableOf(u.DisplayName),
		Role:               api.AdminUserRole(u.Role),
	}
	if t, err := time.Parse(time.RFC3339Nano, u.CreatedAt); err == nil {
		out.CreatedAt = &t
	}
	out.LastActiveAt = nullable.NewNullNullable[time.Time]()
	if u.LastActiveAt != nil {
		if t, err := time.Parse(time.RFC3339Nano, *u.LastActiveAt); err == nil {
			out.LastActiveAt = nullableOf(&t)
		}
	}
	return out
}

// ListUsers implements GET /v1/admin/users. It returns account details only.
func (s *Server) ListUsers(ctx context.Context, _ api.ListUsersRequestObject) (api.ListUsersResponseObject, error) {
	rows, err := store.ListUsers(ctx, s.admin.DB)
	if err != nil {
		return nil, err
	}
	items := make([]api.AdminUser, 0, len(rows))
	for _, u := range rows {
		items = append(items, toAPIUser(u))
	}
	return api.ListUsers200JSONResponse{Items: items}, nil
}

// addUserInvalid returns AddUser's 400 for a bad field, with issue completing the message.
func addUserInvalid(field, issue string) api.AddUserResponseObject {
	return api.AddUser400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(
		validationError(&store.ValidationError{Field: field, Issue: issue}))}
}

// addUserWeak returns AddUser's 400 weak_password, with issue saying which rule the password
// breaks.
func addUserWeak(issue string) api.AddUserResponseObject {
	return api.AddUser400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(weakPasswordError("password", issue))}
}

// maxUsername bounds the username; the spec allows 1 to 64 characters.
const maxUsername = 64

// AddUser implements POST /v1/admin/users: the account, its initial password
// (stored only as an argon2id hash) and its seeded defaults. req holds the account details. Without
// a role the user is a member, and unless told otherwise they must choose their own password at
// first sign-in. It returns 201 with the user, 400 for a bad field or a weak password, and 409 when
// the username is taken.
func (s *Server) AddUser(ctx context.Context, req api.AddUserRequestObject) (api.AddUserResponseObject, error) {
	in := store.NewUser{
		Username:           strings.TrimSpace(req.Body.Username),
		Role:               store.RoleMember,
		MustChangePassword: true,
	}
	if req.Body.MustChangePassword != nil {
		in.MustChangePassword = *req.Body.MustChangePassword
	}
	if e := ptrOf(req.Body.Email); e != nil {
		in.Email = strings.TrimSpace(*e)
	}
	if n := ptrOf(req.Body.DisplayName); n != nil {
		in.DisplayName = strings.TrimSpace(*n)
	}
	if req.Body.Role != nil {
		in.Role = string(*req.Body.Role)
	}
	password := ""
	if req.Body.Password != nil {
		password = *req.Body.Password
	}
	switch {
	case in.Username == "":
		return addUserInvalid("username", "is required"), nil
	case len(in.Username) > maxUsername:
		return addUserInvalid("username", "must be at most 64 characters"), nil
	case in.Role != store.RoleAdmin && in.Role != store.RoleMember:
		return addUserInvalid("role", "must be admin or member"), nil
	case len(in.DisplayName) > 100:
		return addUserInvalid("display_name", "must be at most 100 characters"), nil
	}
	if issue := auth.CheckPasswordRules(password); issue != "" {
		return addUserWeak(issue), nil
	}
	if in.Email != "" {
		if a, err := mail.ParseAddress(in.Email); err != nil || a.Address != in.Email || len(in.Email) > 254 {
			return addUserInvalid("email", "must be an email address"), nil
		}
	}
	hash, err := s.hasher.Hash(password)
	if err != nil {
		return nil, err
	}
	in.PasswordHash = hash
	id, err := store.AddUser(ctx, s.admin.DB, in)
	if errors.Is(err, store.ErrUserExists) {
		return api.AddUser409JSONResponse{ConflictJSONResponse: api.ConflictJSONResponse(
			newError(api.ErrorErrorCodeUserExists, "That username is already taken."))}, nil
	}
	if err != nil {
		return nil, err
	}
	row, err := store.GetUserRow(ctx, s.admin.DB, id)
	if err != nil {
		return nil, err
	}
	logAdminUserAdded(ctx, id)
	return api.AddUser201JSONResponse(toAPIUser(row)), nil
}

// ResetUserPassword implements POST /v1/admin/users/{id}/password. It signs
// the user out everywhere. The new password is never logged or returned. req names the user and
// holds the new password; unless told otherwise the user must choose their own at next sign-in. It
// returns 204, 400 for a weak password, or 404 for an unknown user.
func (s *Server) ResetUserPassword(ctx context.Context, req api.ResetUserPasswordRequestObject) (api.ResetUserPasswordResponseObject, error) {
	notFound := api.ResetUserPassword404JSONResponse{NotFoundJSONResponse: api.NotFoundJSONResponse(
		newError(api.ErrorErrorCodeNotFound, "User not found."))}
	uid, ok := parseID(req.Id)
	if !ok {
		return notFound, nil
	}
	password := ""
	if req.Body != nil && req.Body.Password != nil {
		password = *req.Body.Password
	}
	if issue := auth.CheckPasswordRules(password); issue != "" {
		return api.ResetUserPassword400JSONResponse{BadRequestJSONResponse: api.BadRequestJSONResponse(weakPasswordError("password", issue))}, nil
	}
	must := true
	if req.Body.MustChangePassword != nil {
		must = *req.Body.MustChangePassword
	}
	if _, err := store.GetUserRow(ctx, s.admin.DB, uid); errors.Is(err, sql.ErrNoRows) {
		return notFound, nil
	} else if err != nil {
		return nil, err
	}
	hash, err := s.hasher.Hash(password)
	if err != nil {
		return nil, err
	}
	if err := store.SetPassword(ctx, s.admin.DB, uid, "", hash, must); errors.Is(err, store.ErrNoUser) {
		return notFound, nil
	} else if err != nil {
		return nil, err
	}
	logAdminPasswordReset(ctx, uid)
	return api.ResetUserPassword204Response{}, nil
}
