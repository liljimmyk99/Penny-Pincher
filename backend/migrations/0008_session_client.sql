-- Which client signed in (#361), as the client says; never derived from the User-Agent.
-- Sessions from before this stay 'unknown'.
ALTER TABLE sessions ADD COLUMN client TEXT NOT NULL DEFAULT 'unknown'
    CHECK (client IN ('web', 'mac', 'unknown'));
