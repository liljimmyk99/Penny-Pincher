-- When the user was last active (#355). Kept on the user, so it survives sign-out and session sweeps.
ALTER TABLE users ADD COLUMN last_active_at TEXT;

UPDATE users SET last_active_at = (SELECT max(last_used_at) FROM sessions WHERE user_id = users.id);

-- Triggers, so it changes in the same write as sessions.last_used_at.
CREATE TRIGGER sessions_insert_last_active
AFTER INSERT ON sessions
BEGIN
    UPDATE users SET last_active_at = NEW.last_used_at WHERE id = NEW.user_id;
END;

CREATE TRIGGER sessions_update_last_active
AFTER UPDATE OF last_used_at ON sessions
BEGIN
    UPDATE users SET last_active_at = NEW.last_used_at WHERE id = NEW.user_id;
END;
