-- Add exclude_words and pack_category columns to cloud_keywords for v0.4.0 engine parity
ALTER TABLE cloud_keywords ADD COLUMN exclude_words TEXT DEFAULT NULL;
ALTER TABLE cloud_keywords ADD COLUMN pack_category TEXT DEFAULT NULL;
