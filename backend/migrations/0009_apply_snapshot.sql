-- =============================================================================
-- Migration 0009: snapshot and undo for "replace the whole month" (#360)
-- =============================================================================
-- snapshot   JSON copy of the entries a replace_month apply deleted (and the
--            refund links into them). NULL when nothing was deleted, and again
--            once Undo has put them back.
-- undone_at  set by Undo. An undone apply no longer blocks undoing an earlier
--            one of the same month.
-- =============================================================================

ALTER TABLE template_applies ADD COLUMN snapshot TEXT;
ALTER TABLE template_applies ADD COLUMN undone_at TEXT;
