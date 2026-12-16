-- migrate: rebuild
-- =============================================================================
-- Migration 0016: saved trend filters, split and time range (#403)
-- =============================================================================
--
-- SQLite can't change a CHECK, so `saved_trends` is rebuilt (foreign keys OFF
-- through the "migrate: rebuild" marker, then PRAGMA foreign_key_check).
--
--   category_id        still the match of a category trend; now also allowed on
--                      a merchant or note trend, where it narrows it to that
--                      category. Deleting it deletes the trend (cascade).
--   split_by_category  chart a merchant or note trend per category as well.
--                      Not with a narrowing category.
--   range_kind         the time range (the API's `range`; RANGE is an SQLite
--                      keyword): last 3/6/12/24 months, all time, or since
--                      since_date.
--   since_date         set exactly when range_kind = 'since'.
-- Existing rows keep their values and get the defaults (no split, last 12).
-- =============================================================================

CREATE TABLE saved_trends_new (
    id                 INTEGER PRIMARY KEY,
    user_id            INTEGER NOT NULL,
    name               TEXT    NOT NULL COLLATE NOCASE CHECK (length(trim(name)) > 0),
    match_type         TEXT    NOT NULL CHECK (match_type IN ('merchant', 'category', 'note')),
    merchant_id        INTEGER,
    category_id        INTEGER,
    match_text         TEXT,
    split_by_category  INTEGER NOT NULL DEFAULT 0 CHECK (split_by_category IN (0, 1)),
    range_kind         TEXT    NOT NULL DEFAULT 'last_12'
                       CHECK (range_kind IN ('last_3', 'last_6', 'last_12', 'last_24', 'all', 'since')),
    since_date         TEXT    CHECK (since_date IS NULL OR date(since_date) IS since_date),
    measure            TEXT    NOT NULL CHECK (measure IN ('amount', 'count')),
    sort_order         INTEGER NOT NULL DEFAULT 0,
    created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    FOREIGN KEY (merchant_id, user_id) REFERENCES merchants  (id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (category_id, user_id) REFERENCES categories (id, user_id) ON DELETE CASCADE,
    CHECK (
        (match_type = 'merchant' AND merchant_id IS NOT NULL AND match_text IS NULL) OR
        (match_type = 'category' AND category_id IS NOT NULL AND merchant_id IS NULL AND match_text IS NULL) OR
        (match_type = 'note'     AND length(trim(match_text)) > 0 AND merchant_id IS NULL)
    ),
    CHECK (split_by_category = 0 OR (match_type IN ('merchant', 'note') AND category_id IS NULL)),
    CHECK ((range_kind = 'since') = (since_date IS NOT NULL)),
    UNIQUE (user_id, name)
) STRICT;

INSERT INTO saved_trends_new
    (id, user_id, name, match_type, merchant_id, category_id, match_text, measure, sort_order, created_at, updated_at)
SELECT id, user_id, name, match_type, merchant_id, category_id, match_text, measure, sort_order, created_at, updated_at
  FROM saved_trends;

DROP TABLE saved_trends;
ALTER TABLE saved_trends_new RENAME TO saved_trends;
