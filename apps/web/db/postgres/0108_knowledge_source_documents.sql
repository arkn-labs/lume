-- Fontes das buscas do Lume no Cofre (docs/plano-auditoria-escritorio.md, frente 4).
-- A busca agregada já guardava só quantas fontes usou; agora guarda também quais
-- documentos do Cofre foram usados, só o identificador e o nome na hora da busca.
-- Nunca guarda a consulta em texto (continua o hash em `query`) nem trecho do documento.
ALTER TABLE knowledge_retrieval_audit
  ADD COLUMN source_documents JSONB NOT NULL DEFAULT '[]'::jsonb
  CHECK (jsonb_typeof(source_documents) = 'array' AND length(source_documents::text) <= 4000);
