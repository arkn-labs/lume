-- Conversa entre o cliente e o escritório, uma por cliente. Não é a caixa de Mensagens entre
-- contas do escritório: o cliente tem conta do portal, sem escritório, e vê só a sua conversa.
-- read_at é a leitura do outro lado: o cliente lê as mensagens do escritório e o escritório lê as do cliente.
CREATE TABLE portal_message (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  sender_kind TEXT NOT NULL CHECK (sender_kind IN ('client', 'office')),
  sender_user_id TEXT NOT NULL REFERENCES "user"(id),
  body TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 4000),
  idempotency_key TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  read_at TIMESTAMPTZ,
  UNIQUE (office_id, id),
  UNIQUE (office_id, client_id, sender_user_id, idempotency_key),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id)
);
CREATE INDEX portal_message_thread ON portal_message (office_id, client_id, created_at DESC, id DESC);
CREATE INDEX portal_message_unread ON portal_message (office_id, client_id, sender_kind) WHERE read_at IS NULL;
