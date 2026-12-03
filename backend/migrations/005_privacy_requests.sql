CREATE TABLE privacy_requests (
    reference_hash text PRIMARY KEY,
    topic text NOT NULL CHECK (topic IN ('access','correction','deletion','objection','other')),
    message text NOT NULL,
    reply text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX privacy_requests_retention ON privacy_requests(created_at);
