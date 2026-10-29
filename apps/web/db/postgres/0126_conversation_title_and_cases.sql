-- Um título dado pela pessoa fica: gravar mensagens só recalcula o título automático.
ALTER TABLE ai_conversation ADD COLUMN title_custom BOOLEAN NOT NULL DEFAULT FALSE;

-- Casos citados em cada conversa, pelas menções do compositor. A conversa é privada: a linha leva o
-- dono da conversa, e a lista do caso filtra por ele mesmo quando o caso é compartilhado. Excluir a
-- conversa apaga as linhas pela chave composta.
CREATE TABLE ai_conversation_case (
  conversation_id TEXT NOT NULL,
  case_id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  cited_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (conversation_id, case_id),
  FOREIGN KEY (conversation_id, office_id, user_id)
    REFERENCES ai_conversation(id, office_id, user_id) ON DELETE CASCADE
);
CREATE INDEX ai_conversation_case_owner ON ai_conversation_case(case_id, office_id, user_id);

-- O índice acompanha o histórico na mesma escrita, venha ela de onde vier (saveMessages, a vez do
-- chat, a delegação de tarefa). Lê as menções guardadas em metadata.lumeScope.mentions e as partes
-- data-mention; as duas vêm da mesma lista já autorizada no servidor. Uma menção conta pelo caseId
-- que o servidor resolveu: o próprio caso, ou o caso de uma nota, arquivo ou tarefa mencionados.
-- AFTER: na inserção a conversa já existe quando a chave estrangeira é conferida.
CREATE FUNCTION ai_conversation_case_sync() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  -- Sem "case" no texto não há menção a caso; poupa a leitura do JSON a cada mensagem.
  IF strpos(NEW.messages, '"case') = 0 THEN
    DELETE FROM ai_conversation_case WHERE conversation_id = NEW.id;
    RETURN NULL;
  END IF;
  BEGIN
    WITH mention AS (
      SELECT item.value AS value
      FROM jsonb_array_elements(NEW.messages::jsonb) AS message
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(message.value->'metadata'->'lumeScope'->'mentions') = 'array'
          THEN message.value->'metadata'->'lumeScope'->'mentions' ELSE '[]'::jsonb END
      ) AS item(value)
      UNION ALL
      SELECT part.value->'data'
      FROM jsonb_array_elements(NEW.messages::jsonb) AS message
      CROSS JOIN LATERAL jsonb_array_elements(
        CASE WHEN jsonb_typeof(message.value->'parts') = 'array'
          THEN message.value->'parts' ELSE '[]'::jsonb END
      ) AS part(value)
      WHERE part.value->>'type' = 'data-mention'
    ), cited AS (
      SELECT DISTINCT case_id FROM (
        SELECT COALESCE(NULLIF(value->>'caseId', ''),
          CASE WHEN value->>'kind' = 'case' THEN NULLIF(value->>'id', '') END) AS case_id
        FROM mention
        WHERE jsonb_typeof(value) = 'object'
      ) AS reference
      WHERE case_id IS NOT NULL
    ), removed AS (
      DELETE FROM ai_conversation_case existing
      WHERE existing.conversation_id = NEW.id
        AND NOT EXISTS (SELECT 1 FROM cited WHERE cited.case_id = existing.case_id)
    )
    INSERT INTO ai_conversation_case(conversation_id, case_id, office_id, user_id, cited_at)
    SELECT NEW.id, cited.case_id, NEW.office_id, NEW.user_id, NEW.updated_at FROM cited
    ON CONFLICT (conversation_id, case_id) DO NOTHING;
  EXCEPTION WHEN invalid_text_representation OR invalid_parameter_value THEN
    -- Um histórico legado com JSON inválido não impede a escrita nem a migração; fica sem índice.
    NULL;
  END;
  RETURN NULL;
END;
$$;

CREATE TRIGGER ai_conversation_case_sync
  AFTER INSERT OR UPDATE OF messages ON ai_conversation
  FOR EACH ROW EXECUTE FUNCTION ai_conversation_case_sync();

-- Preenche as conversas existentes pelo mesmo caminho. Só toca as que podem citar um caso, e não
-- muda updated_at: cited_at fica com a última atividade da conversa.
UPDATE ai_conversation SET messages = messages WHERE strpos(messages, '"case') > 0;
