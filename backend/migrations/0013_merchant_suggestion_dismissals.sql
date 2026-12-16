-- =============================================================================
-- Migration 0013: dismissed merchant merge suggestions (#352)
-- =============================================================================
-- A pair the user said is not the same merchant, stored lower id first. The
-- cascade drops it with either merchant, so a reused id can't inherit it.
-- =============================================================================

CREATE TABLE merchant_suggestion_dismissals (
    user_id    INTEGER NOT NULL,
    lower_id   INTEGER NOT NULL,
    higher_id  INTEGER NOT NULL,
    PRIMARY KEY (user_id, lower_id, higher_id),
    CHECK (lower_id < higher_id),
    FOREIGN KEY (lower_id, user_id) REFERENCES merchants (id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (higher_id, user_id) REFERENCES merchants (id, user_id) ON DELETE CASCADE
) STRICT;
