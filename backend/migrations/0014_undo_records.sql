-- =============================================================================
-- Migration 0014: undo records (#350)
-- =============================================================================
-- What a destructive action changed, kept for a short undo window. `kind` says
-- what the JSON payload is ('category_delete'); target_id is the id of the row
-- that was removed, which SQLite may since have reused.
-- =============================================================================

CREATE TABLE undo_records (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind        TEXT    NOT NULL,
    target_id   INTEGER NOT NULL,
    payload     TEXT    NOT NULL CHECK (json_valid(payload)),
    created_at  TEXT    NOT NULL
) STRICT;

CREATE INDEX undo_records_target ON undo_records (user_id, kind, target_id);
