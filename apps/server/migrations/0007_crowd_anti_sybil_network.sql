-- Add privacy-preserving network origin hash & ASN telemetry for anti-Sybil crowd consensus
ALTER TABLE block_reports ADD COLUMN reporter_net_hash TEXT DEFAULT NULL;
ALTER TABLE block_reports ADD COLUMN reporter_asn INTEGER DEFAULT NULL;
CREATE INDEX IF NOT EXISTS idx_block_reports_target_net ON block_reports(target_uid, reporter_net_hash);

ALTER TABLE account_reputation ADD COLUMN distinct_asn_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE account_reputation ADD COLUMN asn_tagged_objective_count INTEGER NOT NULL DEFAULT 0;
