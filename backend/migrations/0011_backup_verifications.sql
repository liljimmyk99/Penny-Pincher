-- What the check of each stored backup found (#354), by its storage key.
-- Backups are server-wide, so there is no user_id. Removed when a snapshot is pruned.
CREATE TABLE backup_verifications (
    key         TEXT PRIMARY KEY,
    sha256      TEXT NOT NULL,  -- of the encrypted file, as written
    result      TEXT NOT NULL CHECK (result IN ('verified', 'failed')),
    verified_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
) STRICT;
