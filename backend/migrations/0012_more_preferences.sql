-- =============================================================================
-- Migration 0012: more preferences (#359, root AGENTS.md §6.15)
-- =============================================================================
-- Existing rows get the defaults (api/openapi.yaml, Preferences).
-- =============================================================================

ALTER TABLE user_preferences ADD COLUMN open_on TEXT NOT NULL DEFAULT 'summary'
    CHECK (open_on IN ('summary', 'transactions', 'trends', 'yearly'));
ALTER TABLE user_preferences ADD COLUMN show_cents INTEGER NOT NULL DEFAULT 1 CHECK (show_cents IN (0, 1));
ALTER TABLE user_preferences ADD COLUMN compare_last_month INTEGER NOT NULL DEFAULT 1 CHECK (compare_last_month IN (0, 1));
ALTER TABLE user_preferences ADD COLUMN show_unconfirmed INTEGER NOT NULL DEFAULT 1 CHECK (show_unconfirmed IN (0, 1));
