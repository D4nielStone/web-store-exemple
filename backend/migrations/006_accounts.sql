CREATE TABLE profiles (
    id uuid PRIMARY KEY,
    email text NOT NULL UNIQUE,
    password_hash text,
    google_subject text UNIQUE,
    CHECK ((password_hash IS NULL) <> (google_subject IS NULL))
);

CREATE TABLE account_sessions (
    token_hash bytea PRIMARY KEY,
    profile_id uuid NOT NULL REFERENCES profiles ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);
CREATE INDEX account_sessions_expiry ON account_sessions(expires_at);
ALTER TABLE orders ADD COLUMN profile_id uuid REFERENCES profiles ON DELETE CASCADE;
CREATE INDEX orders_profile_history ON orders(profile_id, created_at DESC);
