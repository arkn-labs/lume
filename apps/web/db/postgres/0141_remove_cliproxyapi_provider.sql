-- CLIProxyAPI was retired together with api.lume.software. Clear any remaining assignments,
-- deactivate active connections and forbid new ones while keeping soft-deleted audit history valid.
DELETE FROM ai_model_assignment
WHERE connection_id IN (SELECT id FROM ai_connection WHERE provider = 'cliproxyapi');

UPDATE ai_connection
SET encrypted_api_key = NULL,
    enabled = 0,
    deleted_at = COALESCE(deleted_at, CURRENT_TIMESTAMP),
    updated_at = CURRENT_TIMESTAMP
WHERE provider = 'cliproxyapi'
  AND (deleted_at IS NULL OR enabled <> 0 OR encrypted_api_key IS NOT NULL);

ALTER TABLE ai_connection DROP CONSTRAINT IF EXISTS ai_connection_provider_check;
ALTER TABLE ai_connection ADD CONSTRAINT ai_connection_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'google', 'deepseek', 'inception', 'openrouter', 'vercel', 'bedrock')) NOT VALID;
