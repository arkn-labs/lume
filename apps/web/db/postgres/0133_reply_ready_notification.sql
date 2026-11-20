-- Aviso de resposta pronta do Lume no celular: a notificação aponta para a conversa que terminou.
ALTER TABLE notification_event DROP CONSTRAINT notification_event_source_kind_check;
ALTER TABLE notification_event ADD CONSTRAINT notification_event_source_kind_check CHECK(source_kind IN (
  'activity','case','document','run','artifact','judicial_alert','system','honorario','conversation'
));
