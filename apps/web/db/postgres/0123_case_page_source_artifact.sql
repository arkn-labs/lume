-- A página publicada a partir de um artefato particular guarda a origem, para a lista de
-- Artefatos do caso mostrar a cópia liberada e marcar o original como liberado. Sem chave
-- estrangeira: excluir o original não tira a cópia liberada da lista de Artefatos.
ALTER TABLE case_page ADD COLUMN source_artifact_id TEXT;
CREATE INDEX case_page_source_artifact ON case_page(source_artifact_id) WHERE source_artifact_id IS NOT NULL;
