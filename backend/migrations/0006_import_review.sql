-- Import review (AGENTS.md §6.14, #284/#287): edit, skip and revert checked rows
-- before the import starts, with a step history for undo and redo.

-- skipped: left out by the user; ready-to-import means ready = 1 AND skipped = 0.
-- edited:  changed by an edit since the upload.
-- cells:   the row's current cells as a JSON array of text, in template column
--          order. Edits change them and the row is checked again from them.
--          original (the cells as uploaded, used by revert) is now kept for
--          every row, not only rows with problems.
ALTER TABLE import_rows ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0 CHECK (skipped IN (0, 1));
ALTER TABLE import_rows ADD COLUMN edited  INTEGER NOT NULL DEFAULT 0 CHECK (edited IN (0, 1));
ALTER TABLE import_rows ADD COLUMN cells   TEXT;

-- Imports still in review when this runs: rebuild the cells of ready rows from
-- their parsed values (integer arithmetic only), then treat them as the original.
UPDATE import_rows SET original = CASE sheet
    WHEN 'expenses' THEN json_array(
        coalesce(occurred_on, ''), coalesce(category, ''), coalesce(merchant, ''),
        CASE WHEN amount_cents IS NULL THEN ''
             ELSE printf('%s%d.%02d', CASE WHEN amount_cents < 0 THEN '-' ELSE '' END,
                         abs(amount_cents) / 100, abs(amount_cents) % 100) END,
        coalesce(note, ''))
    ELSE json_array(
        coalesce(occurred_on, ''), coalesce(source, ''),
        CASE WHEN gross_cents IS NULL THEN ''
             ELSE printf('%d.%02d', gross_cents / 100, gross_cents % 100) END,
        CASE WHEN gross_taxable_cents IS NULL THEN ''
             ELSE printf('%d.%02d', gross_taxable_cents / 100, gross_taxable_cents % 100) END,
        CASE WHEN net_cents IS NULL THEN ''
             ELSE printf('%d.%02d', net_cents / 100, net_cents % 100) END,
        coalesce(note, ''))
    END
WHERE original IS NULL;
UPDATE import_rows SET cells = original WHERE cells IS NULL;

-- Rows and an index for the duplicate check, which runs when rows are read.
CREATE INDEX import_rows_dupes ON import_rows (import_id, sheet, occurred_on, amount_cents);

-- True once the oldest history steps were dropped to stay within the caps.
ALTER TABLE imports ADD COLUMN history_trimmed INTEGER NOT NULL DEFAULT 0 CHECK (history_trimmed IN (0, 1));

-- -----------------------------------------------------------------------------
-- History. One row per step (edit, skip, restore, revert). seq increases within
-- an import. undone = 1 for the one step redo can bring back.
-- import_edit_rows holds, per row the step touched, the row's values on the
-- *other* side of the step: undo and redo swap them with the live row, so one
-- snapshot serves both. Both are deleted with the import.
-- -----------------------------------------------------------------------------
CREATE TABLE import_edits (
    id            INTEGER PRIMARY KEY,
    import_id     INTEGER NOT NULL,
    user_id       INTEGER NOT NULL,
    seq           INTEGER NOT NULL CHECK (seq >= 1),
    action        TEXT    NOT NULL CHECK (action IN ('edit', 'skip', 'restore', 'revert')),
    fields        TEXT    NOT NULL DEFAULT '[]',   -- JSON array of field names ('edit' only)
    rows_changed  INTEGER NOT NULL CHECK (rows_changed >= 0),
    undone        INTEGER NOT NULL DEFAULT 0 CHECK (undone IN (0, 1)),
    created_at    TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    UNIQUE (import_id, seq),
    FOREIGN KEY (import_id, user_id) REFERENCES imports (id, user_id) ON DELETE CASCADE
) STRICT;

CREATE TABLE import_edit_rows (
    id                   INTEGER PRIMARY KEY,
    edit_id              INTEGER NOT NULL REFERENCES import_edits (id) ON DELETE CASCADE,
    import_id            INTEGER NOT NULL,
    sheet                TEXT    NOT NULL CHECK (sheet IN ('expenses', 'income')),
    row_number           INTEGER NOT NULL CHECK (row_number >= 2),
    ready                INTEGER NOT NULL,
    skipped              INTEGER NOT NULL,
    edited               INTEGER NOT NULL,
    occurred_on          TEXT,
    category             TEXT,
    merchant             TEXT,
    source               TEXT,
    amount_cents         INTEGER,
    gross_cents          INTEGER,
    gross_taxable_cents  INTEGER,
    net_cents            INTEGER,
    note                 TEXT,
    cells                TEXT,
    issues               TEXT    NOT NULL DEFAULT '[]',  -- JSON array of {column, code, value, message}
    UNIQUE (edit_id, sheet, row_number)
) STRICT;

CREATE INDEX import_edit_rows_import ON import_edit_rows (import_id);
