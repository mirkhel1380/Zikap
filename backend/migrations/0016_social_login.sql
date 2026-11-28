-- Provider subject, never an unverified email, identifies a linked login.
CREATE TABLE IF NOT EXISTS customer_identities (
 provider TEXT NOT NULL CHECK(provider IN ('google','apple')),
 subject TEXT NOT NULL,
 user_id TEXT NOT NULL REFERENCES customer_users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL,
 PRIMARY KEY(provider,subject),
 UNIQUE(user_id,provider)
);
CREATE TABLE IF NOT EXISTS customer_oauth_flows (
 state_hash TEXT PRIMARY KEY,
 browser_hash TEXT NOT NULL,
 provider TEXT NOT NULL,
 nonce TEXT NOT NULL,
 verifier TEXT NOT NULL,
 user_id TEXT REFERENCES customer_users(id) ON DELETE CASCADE,
 credential_hash TEXT,
 expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS customer_oauth_expiry ON customer_oauth_flows(expires_at);

-- This file is replayed before every deployment. Keep existing identity records intact.
CREATE TABLE IF NOT EXISTS customer_microsoft_identities (
 subject TEXT PRIMARY KEY NOT NULL,
 user_id TEXT NOT NULL UNIQUE REFERENCES customer_users(id) ON DELETE CASCADE,
 created_at TEXT NOT NULL
);
