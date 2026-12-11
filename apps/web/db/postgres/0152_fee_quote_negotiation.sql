-- Propostas de honorários enviadas ao cliente pelo portal e negociadas lá.
--
-- O escritório publica uma versão salva da proposta para o cliente dela (fee_quote_publication): o
-- conteúdo que o cliente lê fica congelado no envio, com o SHA-256 dele, e uma edição posterior
-- cria outra versão em vez de mudar o que o cliente viu. Cada passo da negociação é uma linha que
-- só se inclui (fee_quote_event): versões enviadas, mensagens de cada lado, aceite, recusa e
-- retirada. O aceite guarda quem aceitou, quando, qual versão, o hash do conteúdo, o IP e o
-- navegador, como o aceite eletrônico simples do portal (0113). O estado da proposta fica em
-- fee_quote.status; "expirada" não se grava: é uma proposta enviada cuja validade já passou.
ALTER TABLE fee_quote
  ADD COLUMN status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sent', 'negotiating', 'accepted', 'declined', 'withdrawn')),
  ADD COLUMN sent_version INTEGER CHECK (sent_version IS NULL OR sent_version > 0),
  ADD COLUMN sent_at TIMESTAMPTZ,
  ADD COLUMN status_changed_at TIMESTAMPTZ,
  ADD CONSTRAINT fee_quote_sent_has_version CHECK ((status = 'draft') = (sent_version IS NULL)),
  ADD CONSTRAINT fee_quote_sent_has_instant CHECK ((sent_version IS NULL) = (sent_at IS NULL)),
  ADD CONSTRAINT fee_quote_sent_version_exists CHECK (sent_version IS NULL OR sent_version <= version);

CREATE TABLE fee_quote_publication (
  office_id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  client_id TEXT NOT NULL,
  access_id TEXT NOT NULL,
  content JSONB NOT NULL,
  content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  valid_until DATE,
  published_by TEXT NOT NULL REFERENCES "user"(id),
  published_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (office_id, quote_id, version),
  FOREIGN KEY (office_id, quote_id, version) REFERENCES fee_quote_version(office_id, quote_id, version),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id),
  FOREIGN KEY (office_id, client_id, access_id) REFERENCES client_portal_access(office_id, client_id, id)
);
CREATE INDEX fee_quote_publication_client ON fee_quote_publication (office_id, client_id, published_at DESC);

CREATE TABLE fee_quote_event (
  id TEXT NOT NULL,
  office_id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  sequence INTEGER NOT NULL CHECK (sequence > 0),
  kind TEXT NOT NULL CHECK (kind IN ('sent', 'office_message', 'withdrawn', 'client_message', 'accepted', 'declined')),
  version INTEGER NOT NULL,
  author_kind TEXT NOT NULL CHECK (author_kind IN ('office', 'client')),
  author_user_id TEXT NOT NULL REFERENCES "user"(id),
  access_id TEXT,
  body TEXT CHECK (body IS NULL OR length(btrim(body)) BETWEEN 1 AND 4000),
  proposed_total_cents BIGINT CHECK (proposed_total_cents IS NULL OR proposed_total_cents BETWEEN 1 AND 99999999999),
  proposed_payment_terms TEXT CHECK (proposed_payment_terms IS NULL OR length(btrim(proposed_payment_terms)) BETWEEN 1 AND 2000),
  idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (office_id, id),
  UNIQUE (office_id, quote_id, sequence),
  UNIQUE (office_id, quote_id, author_user_id, idempotency_key),
  FOREIGN KEY (office_id, quote_id) REFERENCES fee_quote(office_id, id),
  FOREIGN KEY (office_id, quote_id, version) REFERENCES fee_quote_version(office_id, quote_id, version),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id),
  FOREIGN KEY (office_id, client_id, access_id) REFERENCES client_portal_access(office_id, client_id, id),
  CHECK ((author_kind = 'office') = (kind IN ('sent', 'office_message', 'withdrawn'))),
  CHECK ((author_kind = 'client') = (access_id IS NOT NULL)),
  CHECK (kind NOT IN ('office_message', 'client_message') OR body IS NOT NULL),
  CHECK (kind = 'client_message' OR (proposed_total_cents IS NULL AND proposed_payment_terms IS NULL))
);

CREATE TABLE fee_quote_acceptance (
  office_id TEXT NOT NULL,
  quote_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  client_id TEXT NOT NULL,
  access_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES "user"(id),
  signer_name TEXT NOT NULL CHECK (length(btrim(signer_name)) BETWEEN 5 AND 160),
  signer_email TEXT NOT NULL CHECK (length(signer_email) <= 254),
  acceptance_text TEXT NOT NULL CHECK (length(acceptance_text) <= 600),
  content_sha256 TEXT NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  signer_ip TEXT CHECK (length(signer_ip) <= 64),
  signer_user_agent TEXT CHECK (length(signer_user_agent) <= 300),
  accepted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (office_id, quote_id),
  FOREIGN KEY (office_id, quote_id, version) REFERENCES fee_quote_publication(office_id, quote_id, version),
  FOREIGN KEY (office_id, client_id, access_id) REFERENCES client_portal_access(office_id, client_id, id)
);

-- Envios, negociação e aceite só se incluem. Só a exclusão do escritório os remove (LGPD), com a
-- mesma marca de transação que a exclusão usa para a trilha das assinaturas.
CREATE FUNCTION fee_quote_negotiation_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('k5.sign_purge_office', true) = OLD.office_id THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'O histórico da proposta só permite inclusão.' USING ERRCODE = '42501';
END $$;
CREATE TRIGGER fee_quote_publication_append_only BEFORE UPDATE OR DELETE ON fee_quote_publication
  FOR EACH ROW EXECUTE FUNCTION fee_quote_negotiation_append_only();
CREATE TRIGGER fee_quote_event_append_only BEFORE UPDATE OR DELETE ON fee_quote_event
  FOR EACH ROW EXECUTE FUNCTION fee_quote_negotiation_append_only();
CREATE TRIGGER fee_quote_acceptance_append_only BEFORE UPDATE OR DELETE ON fee_quote_acceptance
  FOR EACH ROW EXECUTE FUNCTION fee_quote_negotiation_append_only();
