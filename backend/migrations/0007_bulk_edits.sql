-- Bulk edit batches (#294, parent #292): each applied bulk edit of saved entries is
-- stored with the entries' values before and after, so it can be undone and redone.
--
-- Stack rules (enforced by the store): only the newest batch that is not undone can be
-- undone; only the batch with undone = 1 can be redone, and there is at most one; a new
-- edit deletes it. Entries are not foreign keys: an entry deleted later is skipped on
-- undo and redo. The store keeps the latest 50 batches per user.
--
-- before / after are JSON objects of the entry's values: date, note, confirmed, and
-- category_id, merchant_id, merchant, amount_cents (expense) or income_source_id,
-- gross_cents, gross_taxable_cents, net_cents (income).
-- AUTOINCREMENT: a dropped batch's id is never reused for a later one.
CREATE TABLE bulk_edits (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id          INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    fields           TEXT    NOT NULL DEFAULT '[]',   -- JSON array of the changed field names
    entries_changed  INTEGER NOT NULL CHECK (entries_changed >= 1),
    undone           INTEGER NOT NULL DEFAULT 0 CHECK (undone IN (0, 1)),
    created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (id, user_id)
) STRICT;

CREATE INDEX bulk_edits_user ON bulk_edits (user_id, id);

CREATE TABLE bulk_edit_entries (
    id        INTEGER PRIMARY KEY,
    edit_id   INTEGER NOT NULL,
    user_id   INTEGER NOT NULL,
    kind      TEXT    NOT NULL CHECK (kind IN ('expense', 'income')),
    entry_id  INTEGER NOT NULL,
    before    TEXT    NOT NULL,
    after     TEXT    NOT NULL,
    FOREIGN KEY (edit_id, user_id) REFERENCES bulk_edits (id, user_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX bulk_edit_entries_edit ON bulk_edit_entries (edit_id);
