-- migrate: rebuild
-- =============================================================================
-- Migration 0005: default template and undoable template delete (#253)
-- =============================================================================
--
-- The runner sees the "migrate: rebuild" marker on line 1 and applies this file
-- with foreign keys OFF (dropping `templates` would otherwise cascade-delete
-- every template item), then runs PRAGMA foreign_key_check before committing.
--
-- `templates` gains:
--   is_default  exactly one live template per user is the default (a partial
--               unique index). A deleted template keeps its flag, so a restore
--               knows it was the default.
--   deleted_at  set when the template is deleted. It stays, hidden, for 10
--               minutes so the delete can be undone, then the API removes it
--               for good. While hidden its name is free to reuse, so the
--               table-level UNIQUE (user_id, name) becomes a partial index on
--               live templates.
-- Each user's oldest template becomes their default.
-- =============================================================================

CREATE TABLE templates_new (
    id          INTEGER PRIMARY KEY,
    user_id     INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    name        TEXT    NOT NULL COLLATE NOCASE CHECK (length(trim(name)) > 0),
    is_default  INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
    deleted_at  TEXT,
    created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (id, user_id)
) STRICT;

INSERT INTO templates_new (id, user_id, name, is_default, created_at, updated_at)
SELECT t.id, t.user_id, t.name,
       t.id = (SELECT o.id FROM templates o WHERE o.user_id = t.user_id ORDER BY o.created_at, o.id LIMIT 1),
       t.created_at, t.updated_at
  FROM templates t;

DROP TABLE templates;
ALTER TABLE templates_new RENAME TO templates;

CREATE UNIQUE INDEX templates_live_name   ON templates (user_id, name) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX templates_one_default ON templates (user_id) WHERE is_default = 1 AND deleted_at IS NULL;
CREATE INDEX        templates_deleted     ON templates (deleted_at) WHERE deleted_at IS NOT NULL;
