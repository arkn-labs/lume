-- Trilha de auditoria do escritório (docs/plano-auditoria-escritorio.md, frentes 1 e 7).
-- Uma linha por evento, só acrescentada: o gatilho abaixo recusa UPDATE, DELETE e TRUNCATE, a não
-- ser na transação que ativa k5.audit_retention (a retenção e a exclusão de escritório).
-- Nunca guarda conteúdo: identificadores, o nome do recurso na hora do evento, quantidades e o
-- resultado. office_id não tem chave estrangeira: os registros de acesso sobrevivem à exclusão
-- do escritório pelo prazo do Marco Civil (art. 15).
CREATE TABLE office_audit_event (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL CHECK (length(office_id) BETWEEN 1 AND 64),
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  actor_kind TEXT NOT NULL CHECK (actor_kind IN ('owner', 'associate', 'client', 'agent', 'system')),
  actor_user_id TEXT CHECK (length(actor_user_id) <= 64),
  action TEXT NOT NULL CHECK (action ~ '^[a-z_]+(\.[a-z_]+)+$' AND length(action) <= 80),
  category TEXT NOT NULL CHECK (category IN ('acesso', 'conteudo', 'compartilhamento', 'exclusao', 'lume', 'integracoes', 'configuracoes')),
  sensitivity TEXT NOT NULL CHECK (sensitivity IN ('normal', 'sensivel')),
  retention TEXT NOT NULL CHECK (retention IN ('acesso', 'conteudo', 'governanca')),
  resource_kind TEXT CHECK (length(resource_kind) <= 40),
  resource_id TEXT CHECK (length(resource_id) <= 64),
  resource_label TEXT CHECK (length(resource_label) <= 200),
  case_id TEXT CHECK (length(case_id) <= 64),
  outcome TEXT NOT NULL DEFAULT 'ok' CHECK (outcome IN ('ok', 'denied', 'error')),
  ip_address TEXT CHECK (length(ip_address) <= 64),
  region TEXT CHECK (length(region) <= 16),
  user_agent TEXT CHECK (length(user_agent) <= 300),
  device_id TEXT CHECK (length(device_id) <= 64),
  session_id TEXT CHECK (length(session_id) <= 64),
  request_id TEXT CHECK (length(request_id) <= 64),
  details JSONB NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(details) = 'object' AND length(details::text) <= 4000)
);

-- A tela só lê páginas por cursor (occurred_at, id); cada filtro tem o seu índice.
CREATE INDEX office_audit_event_recent ON office_audit_event (office_id, occurred_at DESC, id DESC);
CREATE INDEX office_audit_event_category ON office_audit_event (office_id, category, occurred_at DESC, id DESC);
CREATE INDEX office_audit_event_actor ON office_audit_event (office_id, actor_user_id, occurred_at DESC, id DESC);
CREATE INDEX office_audit_event_resource ON office_audit_event (office_id, resource_kind, resource_id, occurred_at DESC);
-- Regras de alerta (novo dispositivo, falhas repetidas) e a retenção por classe.
CREATE INDEX office_audit_event_actor_action ON office_audit_event (actor_user_id, action, occurred_at DESC);
CREATE INDEX office_audit_event_retention ON office_audit_event (retention, occurred_at);

CREATE FUNCTION office_audit_event_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('k5.audit_retention', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'office_audit_event é somente acréscimo' USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE TRIGGER office_audit_event_append_only BEFORE UPDATE OR DELETE ON office_audit_event
  FOR EACH ROW EXECUTE FUNCTION office_audit_event_append_only();
CREATE TRIGGER office_audit_event_no_truncate BEFORE TRUNCATE ON office_audit_event
  FOR EACH STATEMENT EXECUTE FUNCTION office_audit_event_append_only();

-- Retenção por classe (frente 7), em lotes para não segurar a tabela:
--   acesso: IP, região e navegador apagados depois de 6 meses; o evento sai aos 12 meses;
--   conteudo: 12 meses;
--   governanca: 5 anos.
-- Devolve quantas linhas mudou; quem chama repete enquanto vier um lote cheio.
CREATE FUNCTION office_audit_retention(p_batch INTEGER DEFAULT 5000) RETURNS INTEGER LANGUAGE plpgsql AS $$
DECLARE
  changed INTEGER := 0;
  step INTEGER;
BEGIN
  PERFORM set_config('k5.audit_retention', 'on', true);
  UPDATE office_audit_event SET ip_address = NULL, region = NULL, user_agent = NULL
    WHERE id IN (SELECT id FROM office_audit_event WHERE retention = 'acesso' AND occurred_at < now() - INTERVAL '6 months'
      AND (ip_address IS NOT NULL OR user_agent IS NOT NULL OR region IS NOT NULL) LIMIT p_batch);
  GET DIAGNOSTICS step = ROW_COUNT; changed := changed + step;
  DELETE FROM office_audit_event WHERE id IN (SELECT id FROM office_audit_event
    WHERE (retention IN ('acesso', 'conteudo') AND occurred_at < now() - INTERVAL '12 months')
       OR (retention = 'governanca' AND occurred_at < now() - INTERVAL '5 years') LIMIT p_batch);
  GET DIAGNOSTICS step = ROW_COUNT; changed := changed + step;
  PERFORM set_config('k5.audit_retention', 'off', true);
  RETURN changed;
END $$;
