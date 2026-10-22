-- O Portal do cliente tem sessão própria, separada da sessão do escritório: outra rota de
-- autenticação (/api/portal-auth) e outro cookie (lume-portal). Cada sessão guarda o lado a que
-- pertence; o escritório só aceita as suas e o portal só as dele, e sair de um não encerra o outro.
ALTER TABLE "session"
  ADD COLUMN "realm" TEXT NOT NULL DEFAULT 'office' CHECK ("realm" IN ('office', 'portal'));

-- As sessões abertas das contas de cliente vieram do cookie do escritório, que o portal deixa de
-- ler: elas não valem mais em lugar nenhum, e o cliente entra de novo pelo portal.
DELETE FROM "session" s
  USING "user" u
  WHERE u.id = s."userId" AND u."accountKind" = 'client'
    AND NOT EXISTS (SELECT 1 FROM office_member m WHERE m.user_id = u.id);
