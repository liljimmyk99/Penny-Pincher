-- =============================================================================
-- Migration 0015: bulk delete in the bulk edit history (#357)
-- =============================================================================
-- action         what the batch did
-- snapshot       JSON of the full rows a delete removed, and the refund links it
--                cut (the shape of template_applies.snapshot). NULL for edits.
-- entry_created  the edited entry's created_at. SQLite reuses ids, so undo and
--                redo need both to be sure it is the same row.
-- =============================================================================

ALTER TABLE bulk_edits ADD COLUMN action TEXT NOT NULL DEFAULT 'edit' CHECK (action IN ('edit', 'delete'));
ALTER TABLE bulk_edits ADD COLUMN snapshot TEXT;
ALTER TABLE bulk_edit_entries ADD COLUMN entry_created TEXT;

-- A row created after the batch took a freed id and is not its entry. Entries
-- left NULL never match, so undo and redo skip them.
UPDATE bulk_edit_entries AS b SET entry_created = (
    SELECT x.created_at FROM
        (SELECT 'expense' AS kind, id, user_id, created_at FROM expenses
         UNION ALL SELECT 'income', id, user_id, created_at FROM income_entries) x
    JOIN bulk_edits e ON e.id = b.edit_id
    WHERE x.kind = b.kind AND x.id = b.entry_id AND x.user_id = b.user_id AND x.created_at <= e.created_at);
