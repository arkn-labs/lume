-- A redação do Lume roda fora da vez do chat: k5_artifacts_draft cria o documento vazio com
-- drafting='running' e o modelo de redação o preenche depois, como uma nova versão. Se falhar, fica
-- 'failed' com a mensagem para a pessoa. NULL é um documento pronto, como todos os anteriores.
ALTER TABLE ai_artifact ADD COLUMN drafting TEXT CHECK (drafting IN ('running', 'failed'));
ALTER TABLE ai_artifact ADD COLUMN drafting_error TEXT;
ALTER TABLE ai_artifact ADD COLUMN drafting_started_at TIMESTAMPTZ;
