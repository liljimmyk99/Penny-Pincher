-- =============================================================================
-- Migration 0004: per-user preferences (#250, root AGENTS.md §6.15)
-- =============================================================================
--
-- One row per user with their format and display preferences, so they follow
-- the user between web and Mac. Column defaults are the spec's defaults
-- (api/openapi.yaml, Preferences). There is no theme: the app is always dark.
-- Every existing user gets a row with the defaults, and a trigger gives every
-- new user one.
-- =============================================================================

CREATE TABLE user_preferences (
    user_id           INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    currency_symbol   TEXT    NOT NULL DEFAULT '$'
                              CHECK (length(currency_symbol) BETWEEN 1 AND 4 AND length(trim(currency_symbol)) > 0),
    number_format     TEXT    NOT NULL DEFAULT 'comma_dot' CHECK (number_format IN ('comma_dot', 'dot_comma', 'space_comma')),
    date_format       TEXT    NOT NULL DEFAULT 'mdy'       CHECK (date_format IN ('mdy', 'dmy', 'iso')),
    week_start        TEXT    NOT NULL DEFAULT 'sunday'    CHECK (week_start IN ('sunday', 'monday')),
    landing_month     TEXT    NOT NULL DEFAULT 'current'   CHECK (landing_month IN ('current', 'last_viewed')),
    last_viewed_month TEXT    CHECK (last_viewed_month IS NULL OR last_viewed_month GLOB '[0-9][0-9][0-9][0-9]-[01][0-9]'),
    income_view       TEXT    NOT NULL DEFAULT 'net'       CHECK (income_view IN ('gross', 'taxable', 'net')),
    nav_collapsed     INTEGER NOT NULL DEFAULT 0           CHECK (nav_collapsed IN (0, 1)),
    updated_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
) STRICT;

INSERT INTO user_preferences (user_id) SELECT id FROM users;

CREATE TRIGGER users_seed_preferences
AFTER INSERT ON users
BEGIN
    INSERT INTO user_preferences (user_id) VALUES (NEW.id);
END;
