-- Add structured v0.5.0 crowd verdict columns & impersonation consensus columns
ALTER TABLE block_reports ADD COLUMN impersonated_uid TEXT DEFAULT NULL;
ALTER TABLE block_reports ADD COLUMN impersonated_handle TEXT DEFAULT NULL;

ALTER TABLE account_reputation ADD COLUMN impersonation_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE account_reputation ADD COLUMN ai_slop_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE account_reputation ADD COLUMN crypto_shill_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE account_reputation ADD COLUMN top_impersonated_uid TEXT DEFAULT NULL;
ALTER TABLE account_reputation ADD COLUMN top_impersonated_handle TEXT DEFAULT NULL;
ALTER TABLE account_reputation ADD COLUMN top_impersonated_votes INTEGER NOT NULL DEFAULT 0;
