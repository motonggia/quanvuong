-- Run only inside the dedicated sandbox database, never against business tables.
CREATE SCHEMA IF NOT EXISTS qv_mona_sbx;
CREATE TABLE IF NOT EXISTS qv_mona_sbx.documents (
 code text PRIMARY KEY, amount integer NOT NULL CHECK(amount>0), pending boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS qv_mona_sbx.receipts (
 transaction_code text PRIMARY KEY, amount integer NOT NULL, code text REFERENCES qv_mona_sbx.documents,
 status text NOT NULL, preview text, received_at timestamptz DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS mona_sbx_once ON qv_mona_sbx.receipts(code) WHERE status='awaiting_owner';
