-- O acesso do cliente ao Portal passa a ter ciclo de vida visível ao escritório: quando o convite
-- saiu por e-mail (e se o envio foi aceito) e quando o cliente entrou pela última vez.
-- Desativar continua sendo revoked_at; reativar é um novo convite (a mesma linha volta a convidado).
ALTER TABLE client_portal_access
  ADD COLUMN last_access_at TIMESTAMPTZ,
  ADD COLUMN invite_sent_at TIMESTAMPTZ,
  ADD COLUMN invite_delivery TEXT CHECK (invite_delivery IN ('sent', 'failed', 'not_configured'));

-- Chaves compostas que ligam as tabelas do portal ao mesmo cliente e escritório: um registro de
-- assinatura, de mensagem ou de pendência nunca aponta para o arquivo ou o acesso de outro cliente.
ALTER TABLE client_portal_access ADD CONSTRAINT client_portal_access_office_client_id_key UNIQUE (office_id, client_id, id);
ALTER TABLE client_portal_file ADD CONSTRAINT client_portal_file_office_client_id_key UNIQUE (office_id, client_id, id);
