# Ambientes da Justisia

O banco transacional é PostgreSQL. O código usa `pg` diretamente nos processos Node e pelo binding `HYPERDRIVE` no Worker web e no Worker de notificações. Conexões de Workers pertencem à requisição e ficam abertas até terminar o streaming. As migrações ficam em `apps/web/db/postgres/`.

| Recurso | Node local / Docker | Cloudflare web | Workers Node do staging |
| --- | --- | --- | --- |
| Banco transacional | `DATABASE_URL` | `HYPERDRIVE` | `DATABASE_URL` para o mesmo banco |
| Migrações e importação | `DATABASE_URL_UNPOOLED` | Executadas antes do deploy | Endpoint direto |
| Originais do Cofre e da Pesquisa | Diretórios locais compartilhados | R2 `VAULT` | Mesmo R2 via credenciais S3 |
| Índice vetorial | PostgreSQL exato ou pgvector | `KNOWLEDGE` (Vectorize) | Mesmo Vectorize via REST |

O filtro de escritório, geração e documentos autorizados continua dentro das consultas. O Hyperdrive deve ter **cache de consultas desativado**: revogação de sessão e permissões precisam consultar o estado atual. [Documentação do cache](https://developers.cloudflare.com/hyperdrive/concepts/query-caching/).

## Desenvolvimento local

Com PostgreSQL já disponível, configure `DATABASE_URL` e `DATABASE_URL_UNPOOLED` em `apps/web/.env.local`, depois rode na raiz:

```sh
pnpm install
pnpm db:setup
pnpm dev
pnpm worker
pnpm judicial:worker
```

Os dois últimos comandos rodam em terminais separados. OCR e coleta judicial continuam em Node. `K5_ENV_FILE` seleciona o arquivo privado de ambiente dos workers; todos precisam das mesmas chaves de criptografia e do mesmo banco/armazenamento.

Sem servidor PostgreSQL instalado, `pnpm --filter @k5/web db:local` mantém uma instância em loopback na porta 55432. A conexão fica no arquivo privado `apps/web/.data/postgres-migration/dev.env`; copie suas duas variáveis para `.env.local`. O processo deve permanecer ativo enquanto usa o aplicativo. Dados locais anteriores só entram com importação explícita.

`pnpm test` inicia outro PostgreSQL temporário e cria um esquema isolado por fixture. `TEST_DATABASE_URL` é opcional e deve apontar para um servidor de testes onde o usuário possa criar esquemas. Testes não usam o banco do aplicativo.

## Docker

```sh
cp .env.example .env
# Configure BETTER_AUTH_SECRET e K5_CREDENTIALS_KEY.
docker compose up
```

`postgres` guarda os dados transacionais em volume próprio. `vectors` mantém o pgvector opcional. `setup` aplica migrações antes de iniciar `web`, `worker`, `judicial-worker` e `notifications`. O volume `appdata` conserva os originais. `docker compose down` preserva esses volumes.

## Cloudflare

Veja a [configuração do domínio e do Asaas em produção](dominio-lume.md).

Web: <https://justisia.com.br>, Worker `lume`. Os Workers `lume-integrations` e `lume-notifications` usam, respectivamente, `integrations.justisia.com.br` e `notifications.justisia.com.br`. Os três domínios estão declarados nos arquivos `wrangler*.jsonc`. Os Workers de fundo trabalham por cron e filas; suas rotas HTTP retornam 404. Callbacks e webhooks públicos chegam ao Worker web.

Configure `BETTER_AUTH_URL=https://justisia.com.br` como secret nos Workers `lume` e `lume-integrations`. Para Google, use `GOOGLE_OAUTH_REDIRECT_URI=https://justisia.com.br/api/integrations/google/callback` no web e `GOOGLE_CALENDAR_WEBHOOK_URL=https://justisia.com.br/api/integrations/google/notify` nos dois Workers. Cadastre a mesma origem e callback no cliente OAuth e atualize os referrers da chave Picker no Google Cloud. Zernio recebe eventos em `https://justisia.com.br/api/whatsapp/webhook`; o Asaas (pagamentos do Plano) em `https://justisia.com.br/api/billing/webhook`, cadastrado por `pnpm --filter @k5/web billing:webhook` com os secrets `BILLING_ASAAS_API_KEY` e `BILLING_ASAAS_WEBHOOK_TOKEN` no Worker `lume`. Essas configurações externas não são alteradas pelo deploy. O desenvolvimento local continua com `BETTER_AUTH_URL=http://localhost:3000`.

Os recursos de arquivo/vetores existentes continuam sendo `k5-vault-staging` e `k5-knowledge-staging` (1536 dimensões, cosseno), e as filas mantêm seus nomes `k5-*-staging`. O PostgreSQL é o PlanetScale acessado pelo Hyperdrive; o ID configurado precisa ser o mesmo em todos os `wrangler*.jsonc`. Os scripts de deploy recusam um ID nulo. Veja [PostgreSQL e Hyperdrive](migracao-postgres.md).

```sh
pnpm --filter @k5/web db:migrate
pnpm --filter @k5/web deploy:vinext
pnpm --filter @k5/web notifications:deploy
```

O Worker web é publicado pelo [Workers Builds](https://developers.cloudflare.com/workers/ci-cd/builds/) da Cloudflare a cada push ao `main`, sem aprovação manual. O CI roda em runners da Blacksmith (`.github/workflows/ci.yml`) e não bloqueia o deploy: o que protege a produção é o PR passar no CI antes do merge.
- **Configuração** (Worker `lume` → Settings → Build): repositório `Tensor-SI/lume`, branch `main`, diretório raiz vazio (a raiz do monorepo), sem comando de build, comando de deploy `pnpm --filter @k5/web deploy:workers-builds`. Desative os builds de outras branches: o comando de preview do Workers Builds não migra nem publica containers.
- **Variáveis e secrets do build:** `DATABASE_URL_UNPOOLED` e `PROCESSOR_DATABASE_URL`, para as migrações, e `SENTRY_AUTH_TOKEN`. O token da Cloudflare é o que o próprio Workers Builds gera.
- **O que o comando faz** (`scripts/deploy-workers-builds.ts`): sobe um PostgreSQL descartável (`embedded-postgres`) para o `db:setup` e a coleta de páginas do build, e roda `deploy:vinext`, que aplica as migrações pendentes, compila com o Sentry ligado e source maps do próprio build, e publica o Worker e o container `LumeProcessor`. As URLs de produção só chegam a esse último passo, porque o `db:setup` prefere `DATABASE_URL_UNPOOLED` a `DATABASE_URL`.
- **Concorrência:** dois pushes seguidos podem gerar dois builds. As migrações usam um advisory lock (`src/lib/db/migrate.ts`), então nunca correm juntas. A publicação que terminar por último fica no ar, mesmo que seja de um commit anterior. Se isso acontecer, o próximo push corrige, ou use **Retry build** no build mais recente.
- **Workers de fundo:** `notifications:deploy` e o Worker de integrações continuam manuais.

`deploy:vinext` já compila antes de publicar, então rodar `build:vinext` antes dele, na máquina local, compila duas vezes.

Web usa os bindings `VAULT` e `KNOWLEDGE`. Os processos Node usam `R2_BUCKET`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` e, para Vectorize, `CF_ACCOUNT_ID`, `VECTORIZE_INDEX`, `CF_API_TOKEN`. Não coloque credenciais em arquivos versionados.

O deploy web não inicia os workers Node. Sem eles, extração/OCR, embeddings e coleta externa permanecem pendentes. A pesquisa no acervo usa PostgreSQL e não depende de um filesystem dentro do Worker. A ausência de fonte temática habilitada continua sendo apresentada como cobertura parcial.

Originais públicos usam chaves por SHA-256 em `research/sha256/`; leitura confere integridade. A limpeza de órfãos em R2 ainda requer uma rotina de inventário própria; o coletor local não enumera nem apaga objetos remotos. O Vectorize pode demorar para disponibilizar novos vetores, enquanto a busca lexical continua disponível.
