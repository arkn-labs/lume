-- Guarda o último aviso por e-mail enviado ao cliente para evitar encher a caixa de entrada
-- quando o escritório envia várias mensagens ou cria várias pendências seguidas.
ALTER TABLE client_portal_access
  ADD COLUMN last_message_notice_at TIMESTAMPTZ,
  ADD COLUMN last_task_notice_at TIMESTAMPTZ;
