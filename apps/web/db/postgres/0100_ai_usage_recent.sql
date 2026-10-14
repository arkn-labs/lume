-- The administration's Uso section reads AI usage by period, across offices and for one office.
CREATE INDEX ai_usage_recent ON ai_usage(created_at DESC);
CREATE INDEX ai_usage_office_recent ON ai_usage(office_id, created_at DESC);
