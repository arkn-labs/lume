-- Meu Drive: pastas do próprio escritório, fora de qualquer caso. Uma pasta do Drive só organiza;
-- ela não dá nem tira acesso de ninguém. Por isso fica numa tabela própria, longe de vault_folder:
-- nenhuma função de acesso de caso (vault_folder_visible, lume_resource_visible) lê drive_folder,
-- e um participante de caso de outro escritório nunca chega a ela. Arquivos da Biblioteca
-- (vault_document com scope='library') e documentos do Lume (ai_artifact) ganham um lugar
-- opcional; sem lugar, ficam na raiz do Meu Drive. Quem vê cada item continua decidido como antes:
-- a Biblioteca pelo escritório (lume_vault_visible) e o documento do Lume pelo autor e pela
-- content_policy.
CREATE TABLE drive_folder (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL REFERENCES office(id) ON DELETE CASCADE,
  parent_id TEXT,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120 AND name = trim(name)),
  created_by TEXT NOT NULL REFERENCES "user"(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  deleted_at TIMESTAMPTZ,
  UNIQUE (office_id, id),
  CHECK (parent_id IS DISTINCT FROM id),
  -- A pasta-mãe é sempre do mesmo escritório: a chave composta impede apontar para a de outro.
  FOREIGN KEY (office_id, parent_id) REFERENCES drive_folder(office_id, id) ON DELETE CASCADE
);
CREATE INDEX drive_folder_children ON drive_folder(office_id, parent_id) WHERE deleted_at IS NULL;
-- Nome único por nível, entre as pastas vivas, sem diferenciar maiúsculas.
CREATE UNIQUE INDEX drive_folder_root_name ON drive_folder(office_id, lower(name)) WHERE deleted_at IS NULL AND parent_id IS NULL;
CREATE UNIQUE INDEX drive_folder_sibling_name ON drive_folder(office_id, parent_id, lower(name)) WHERE deleted_at IS NULL AND parent_id IS NOT NULL;

ALTER TABLE vault_document ADD COLUMN drive_folder_id TEXT;
ALTER TABLE vault_document ADD CONSTRAINT vault_document_drive_folder_fk
  FOREIGN KEY (office_id, drive_folder_id) REFERENCES drive_folder(office_id, id) ON DELETE SET NULL (drive_folder_id);
-- Só arquivo da Biblioteca tem lugar no Drive; arquivo de caso fica nas pastas do caso.
ALTER TABLE vault_document ADD CONSTRAINT vault_document_drive_library
  CHECK (drive_folder_id IS NULL OR (scope = 'library' AND case_id IS NULL AND folder_id IS NULL));
CREATE INDEX vault_document_drive ON vault_document(office_id, drive_folder_id) WHERE deleted_at IS NULL AND scope = 'library';

ALTER TABLE ai_artifact ADD COLUMN drive_folder_id TEXT;
ALTER TABLE ai_artifact ADD CONSTRAINT ai_artifact_drive_folder_fk
  FOREIGN KEY (office_id, drive_folder_id) REFERENCES drive_folder(office_id, id) ON DELETE SET NULL (drive_folder_id);
CREATE INDEX ai_artifact_drive ON ai_artifact(office_id, user_id, drive_folder_id);

-- Mudanças no Drive de um escritório são serializadas pela mesma trava, então duas mudanças
-- simultâneas não formam ciclo, não passam do limite de 8 níveis e não põem item em pasta removida.
CREATE FUNCTION drive_folder_guard() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
  ancestor RECORD;
  cursor_id TEXT;
  depth INTEGER := 0;
  height INTEGER := 0;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('lume:drive:' || NEW.office_id, 0));
  IF TG_OP = 'UPDATE' AND NEW.office_id IS DISTINCT FROM OLD.office_id THEN
    RAISE EXCEPTION 'drive: uma pasta não muda de escritório';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.deleted_at IS NOT NULL AND NEW.deleted_at IS NULL THEN
    RAISE EXCEPTION 'drive: pasta removida não volta';
  END IF;
  -- Remover só pasta vazia: sem subpasta viva, sem arquivo vivo e sem documento do Lume.
  IF NEW.deleted_at IS NOT NULL AND (TG_OP = 'INSERT' OR OLD.deleted_at IS NULL) THEN
    IF EXISTS (SELECT 1 FROM drive_folder c WHERE c.parent_id = NEW.id AND c.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM vault_document d WHERE d.drive_folder_id = NEW.id AND d.deleted_at IS NULL)
      OR EXISTS (SELECT 1 FROM ai_artifact a WHERE a.drive_folder_id = NEW.id) THEN
      RAISE EXCEPTION 'drive: pasta não está vazia';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.deleted_at IS NULL AND NEW.parent_id IS NOT NULL
    AND (TG_OP = 'INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id) THEN
    cursor_id := NEW.parent_id;
    WHILE cursor_id IS NOT NULL LOOP
      depth := depth + 1;
      IF cursor_id = NEW.id THEN RAISE EXCEPTION 'drive: uma pasta não entra nela mesma'; END IF;
      IF depth > 8 THEN RAISE EXCEPTION 'drive: limite de níveis'; END IF;
      SELECT parent_id, office_id, deleted_at INTO ancestor FROM drive_folder WHERE id = cursor_id;
      IF NOT FOUND OR ancestor.office_id <> NEW.office_id OR ancestor.deleted_at IS NOT NULL THEN
        RAISE EXCEPTION 'drive: pasta de destino indisponível';
      END IF;
      cursor_id := ancestor.parent_id;
    END LOOP;
  END IF;
  IF NEW.deleted_at IS NULL AND (TG_OP = 'INSERT' OR NEW.parent_id IS DISTINCT FROM OLD.parent_id) THEN
    IF TG_OP = 'UPDATE' THEN
      WITH RECURSIVE below AS (
        SELECT id, 1 AS level FROM drive_folder WHERE parent_id = NEW.id AND deleted_at IS NULL
        UNION ALL SELECT f.id, b.level + 1 FROM drive_folder f JOIN below b ON f.parent_id = b.id
          WHERE f.deleted_at IS NULL AND b.level < 16
      ) SELECT COALESCE(max(level), 0) INTO height FROM below;
    END IF;
    IF depth + 1 + height > 8 THEN RAISE EXCEPTION 'drive: limite de níveis'; END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER drive_folder_guard BEFORE INSERT OR UPDATE ON drive_folder
  FOR EACH ROW EXECUTE FUNCTION drive_folder_guard();

-- Um item só entra em pasta viva do próprio escritório (a chave composta garante o escritório).
-- Um arquivo que vai para um caso sai do Drive: o lugar dele passa a ser a pasta do caso.
CREATE FUNCTION drive_item_guard() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  -- Aninhado: ai_artifact não tem scope, e o plpgsql resolveria NEW.scope mesmo depois de um AND falso.
  IF TG_TABLE_NAME = 'vault_document' THEN
    -- Só limpa quando a pasta não mudou nesta escrita; pôr um arquivo de caso numa pasta cai na CHECK.
    IF TG_OP = 'UPDATE' AND NEW.scope <> 'library' AND NEW.drive_folder_id IS NOT DISTINCT FROM OLD.drive_folder_id THEN
      NEW.drive_folder_id := NULL;
    END IF;
  END IF;
  IF NEW.drive_folder_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.drive_folder_id IS DISTINCT FROM OLD.drive_folder_id) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('lume:drive:' || NEW.office_id, 0));
    IF NOT EXISTS (SELECT 1 FROM drive_folder f WHERE f.id = NEW.drive_folder_id AND f.office_id = NEW.office_id AND f.deleted_at IS NULL) THEN
      RAISE EXCEPTION 'drive: pasta de destino indisponível';
    END IF;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER vault_document_drive_guard BEFORE INSERT OR UPDATE OF drive_folder_id, scope, case_id, office_id ON vault_document
  FOR EACH ROW EXECUTE FUNCTION drive_item_guard();
CREATE TRIGGER ai_artifact_drive_guard BEFORE INSERT OR UPDATE OF drive_folder_id, office_id ON ai_artifact
  FOR EACH ROW EXECUTE FUNCTION drive_item_guard();
