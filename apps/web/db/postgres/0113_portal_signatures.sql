-- Documentos para assinar no Portal do cliente: aceite eletrônico simples. O advogado envia um
-- arquivo já publicado no portal; o cliente confere o documento, digita o nome completo e marca
-- "li e concordo". O registro guarda quando, de onde (IP que a borda confirma e navegador), quem
-- (conta do portal) e o hash SHA-256 do arquivo assinado. Não é assinatura ICP-Brasil.
-- A tabela signature_request (0051) era da integração com um provedor externo, hoje removida.
CREATE TABLE portal_signature_request (
  id TEXT PRIMARY KEY,
  office_id TEXT NOT NULL,
  client_id TEXT NOT NULL,
  file_id TEXT NOT NULL,
  title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 200),
  message TEXT CHECK (message IS NULL OR length(message) <= 1000),
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'signed', 'cancelled')),
  document_sha256 TEXT NOT NULL CHECK (document_sha256 ~ '^[0-9a-f]{64}$'),
  requested_by TEXT NOT NULL REFERENCES "user"(id),
  idempotency_key TEXT NOT NULL,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  first_viewed_at TIMESTAMPTZ,
  signed_at TIMESTAMPTZ,
  signer_access_id TEXT,
  signer_user_id TEXT REFERENCES "user"(id),
  signer_name TEXT CHECK (signer_name IS NULL OR length(btrim(signer_name)) BETWEEN 5 AND 160),
  signer_email TEXT,
  acceptance_text TEXT CHECK (acceptance_text IS NULL OR length(acceptance_text) <= 600),
  signed_sha256 TEXT CHECK (signed_sha256 IS NULL OR signed_sha256 ~ '^[0-9a-f]{64}$'),
  signer_ip TEXT CHECK (length(signer_ip) <= 64),
  signer_user_agent TEXT CHECK (length(signer_user_agent) <= 300),
  cancelled_at TIMESTAMPTZ,
  cancelled_by TEXT REFERENCES "user"(id),
  UNIQUE (office_id, id),
  UNIQUE (office_id, requested_by, idempotency_key),
  FOREIGN KEY (office_id, client_id) REFERENCES crm_client(office_id, id),
  FOREIGN KEY (office_id, client_id, file_id) REFERENCES client_portal_file(office_id, client_id, id),
  FOREIGN KEY (office_id, client_id, signer_access_id) REFERENCES client_portal_access(office_id, client_id, id),
  CHECK ((state = 'signed') = (signed_at IS NOT NULL)),
  CHECK ((state = 'signed') = (signer_name IS NOT NULL AND signer_user_id IS NOT NULL AND signer_access_id IS NOT NULL
    AND acceptance_text IS NOT NULL AND signed_sha256 IS NOT NULL AND signed_sha256 = document_sha256)),
  CHECK ((state = 'cancelled') = (cancelled_at IS NOT NULL))
);
-- Um arquivo tem no máximo um pedido em aberto ou assinado; cancelado, pode ser pedido de novo.
CREATE UNIQUE INDEX portal_signature_open_file ON portal_signature_request (office_id, file_id) WHERE state IN ('pending', 'signed');
CREATE INDEX portal_signature_client ON portal_signature_request (office_id, client_id, requested_at DESC, id DESC);

-- Uma assinatura registrada não se edita. Só a exclusão do escritório a remove (LGPD).
CREATE FUNCTION portal_signature_request_signed_is_final() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state = 'signed' THEN
    RAISE EXCEPTION 'Uma assinatura registrada não pode ser alterada.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER portal_signature_request_signed_is_final BEFORE UPDATE ON portal_signature_request
  FOR EACH ROW EXECUTE FUNCTION portal_signature_request_signed_is_final();
