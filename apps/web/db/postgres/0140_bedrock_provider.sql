-- Amazon Bedrock joins the providers, for Amazon Ergo through Bedrock's OpenAI-compatible endpoint.
-- Like CLIProxyAPI it only answers the tasks assigned to it, so no default or fallback changes here.
ALTER TABLE ai_connection DROP CONSTRAINT ai_connection_provider_check;
ALTER TABLE ai_connection ADD CONSTRAINT ai_connection_provider_check
  CHECK (provider IN ('openai', 'anthropic', 'google', 'deepseek', 'inception', 'openrouter', 'vercel', 'cliproxyapi', 'bedrock'));

-- Ergo's on-demand prices (2026-12-01): Global and US cross-Region profiles, cache writes live 30 minutes.
INSERT INTO ai_model_price (model_id, input_usd_mtok, cached_input_usd_mtok, cache_write_usd_mtok, output_usd_mtok, web_search_usd_call, long_context_tokens, long_input_multiplier, long_output_multiplier) VALUES
  ('global.amazon.ergo-1.0', 1.00, 0.03, 1.25, 3.00, 0.01, NULL, 1, 1),
  ('us.amazon.ergo-1.0', 1.10, 0.033, 1.375, 3.30, 0.01, NULL, 1, 1)
ON CONFLICT (model_id) DO NOTHING;
