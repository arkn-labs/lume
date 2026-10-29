-- Página do Lume: um documento HTML completo (k5_artifacts_page) mostrado num iframe isolado, sem
-- rede nem acesso ao app. Fica na mesma tabela dos documentos para herdar dono, versões e políticas.
ALTER TABLE ai_artifact DROP CONSTRAINT ai_artifact_kind_check;
ALTER TABLE ai_artifact ADD CONSTRAINT ai_artifact_kind_check CHECK (kind IN ('draft','chronology','document','page'));
ALTER TABLE ai_artifact DROP CONSTRAINT ai_artifact_origin;
ALTER TABLE ai_artifact ADD CONSTRAINT ai_artifact_origin CHECK (run_id IS NOT NULL OR kind IN ('document','page'));
