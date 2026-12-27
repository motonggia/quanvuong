-- Monthly customer XLSX archives; private and short-lived.
CREATE TABLE IF NOT EXISTS qv_private.qv_monthly_exports (
 customer text NOT NULL REFERENCES qv_private.accounts(username),
 month_start date NOT NULL CHECK (EXTRACT(day FROM month_start)=1),
 expires_at timestamptz NOT NULL,
 file_bytes bytea NOT NULL CHECK (octet_length(file_bytes)>0),
 source_hash text NOT NULL CHECK (source_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(customer,month_start)
);
ALTER TABLE qv_private.qv_monthly_exports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON qv_private.qv_monthly_exports FROM anon,authenticated;
CREATE INDEX IF NOT EXISTS qv_monthly_exports_expires_idx ON qv_private.qv_monthly_exports(expires_at);
CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('qv-monthly-export-purge','0 17 * * *',$qv$DELETE FROM qv_private.qv_monthly_exports WHERE expires_at <= CURRENT_TIMESTAMP;$qv$);
