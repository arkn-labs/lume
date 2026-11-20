-- Push do app nativo: o aparelho entra na mesma tabela das inscrições da web, com o serviço que o entrega.
-- Assim a saída da conta, o horário de silêncio, as categorias e a limpeza de inscrições inválidas valem
-- para o celular sem caminho paralelo. Só a web usa chave VAPID; FCM e APNs usam as credenciais do servidor.
ALTER TABLE push_subscription ADD COLUMN transport TEXT NOT NULL DEFAULT 'web';
ALTER TABLE push_subscription ADD CONSTRAINT push_subscription_transport CHECK (transport IN ('web','fcm','apns'));
ALTER TABLE push_subscription ALTER COLUMN vapid_key_id DROP NOT NULL;
ALTER TABLE push_subscription ADD CONSTRAINT push_subscription_vapid_by_transport CHECK ((transport = 'web') = (vapid_key_id IS NOT NULL));
