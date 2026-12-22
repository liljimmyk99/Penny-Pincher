// Package logging builds the structured logger. Financial data (amounts,
// merchants, notes) and tokens must never be logged; a redacting handler
// drops any attribute with a sensitive key as a safety net.
package logging

import (
	"context"
	"io"
	"log/slog"
	"strings"
)

var sensitive = []string{"amount", "cents", "gross", "net", "merchant", "note", "token", "authorization", "password", "secret"}

// isSensitive reports whether key contains one of the sensitive words, ignoring case.
func isSensitive(key string) bool {
	k := strings.ToLower(key)
	for _, s := range sensitive {
		if strings.Contains(k, s) {
			return true
		}
	}
	return false
}

type redactHandler struct{ slog.Handler }

// Handle passes r on with its sensitive attributes redacted.
func (h redactHandler) Handle(ctx context.Context, r slog.Record) error {
	nr := slog.NewRecord(r.Time, r.Level, r.Message, r.PC)
	r.Attrs(func(a slog.Attr) bool {
		nr.AddAttrs(redact(a))
		return true
	})
	return h.Handler.Handle(ctx, nr)
}

// WithAttrs returns a handler that adds as to every record, with the sensitive ones redacted.
func (h redactHandler) WithAttrs(as []slog.Attr) slog.Handler {
	out := make([]slog.Attr, len(as))
	for i, a := range as {
		out[i] = redact(a)
	}
	return redactHandler{h.Handler.WithAttrs(out)}
}

// WithGroup returns a handler that puts later attributes in the group n and still redacts them.
func (h redactHandler) WithGroup(n string) slog.Handler { return redactHandler{h.Handler.WithGroup(n)} }

// redact returns a with its value replaced by "[redacted]" when its key is sensitive, and does the
// same for every attribute inside a group value.
func redact(a slog.Attr) slog.Attr {
	if isSensitive(a.Key) {
		return slog.String(a.Key, "[redacted]")
	}
	v := a.Value.Resolve()
	if v.Kind() != slog.KindGroup {
		return a
	}
	group := make([]slog.Attr, len(v.Group()))
	for i, g := range v.Group() {
		group[i] = redact(g)
	}
	return slog.Attr{Key: a.Key, Value: slog.GroupValue(group...)}
}

// New returns a JSON logger at the given level (debug|info|warn|error). It writes to w. An unknown
// level means info.
func New(w io.Writer, level string) *slog.Logger {
	var l slog.Level
	_ = l.UnmarshalText([]byte(level))
	return slog.New(redactHandler{slog.NewJSONHandler(w, &slog.HandlerOptions{Level: l})})
}

// Security events (AGENTS.md section 8, docs/security.md). Each is one log
// line whose "event" attribute is one of these, so the alert check and anyone
// reading the logs can find them. They carry who, where and why, never a
// token, a query string or any financial data.
const (
	// EventAuthFailure is a refused request: a missing, invalid or revoked
	// token, an expired session, a failed sign-in, or a member on an admin
	// route. Attributes: reason, status, ip, method, path, and user_id when known.
	EventAuthFailure = "auth_failure"
	// EventAdminAction is something an admin did: start or download a
	// backup. Attributes: action, user_id, backup_id.
	EventAdminAction = "admin_action"
	// EventAccountAction is a security-relevant change a user made to their own
	// account: signing out a session or every other session, or deleting all
	// of their data. Attributes: action, user_id, and session_id or count.
	// Not alerted on (deploy/security-alert.sh counts admin actions only).
	EventAccountAction = "account_action"
)

// Reasons for EventAuthFailure.
const (
	ReasonMissingToken   = "missing_token"
	ReasonInvalidToken   = "invalid_token" // unknown or revoked session token
	ReasonSessionExpired = "session_expired"
	ReasonAdminRequired  = "admin_required"
	// ReasonInvalidCredentials is a failed sign-in or a wrong current
	// password. Never logged with the username or password.
	ReasonInvalidCredentials = "invalid_credentials"
	// ReasonRateLimited is a sign-in refused by the per-IP or per-username
	// limit or the lock-out. Never logged with the username.
	ReasonRateLimited = "rate_limited"
	// ReasonPasswordChangeRequired is a request refused because the user must
	// choose a new password first.
	ReasonPasswordChangeRequired = "password_change_required"
)

// Actions for EventAdminAction.
const (
	ActionBackupStarted    = "backup_started"
	ActionBackupDownloaded = "backup_downloaded"
	ActionUserAdded        = "user_added"
	ActionPasswordReset    = "password_reset"
)

// Actions for EventAccountAction.
const (
	ActionSessionRevoked       = "session_revoked"
	ActionOtherSessionsRevoked = "other_sessions_revoked"
	ActionDeleteAllData        = "delete_all_data"
)
