# Plano: rebranding de Lume para Tensor Jud

Aberto em 05/11/2026. O produto deixa de se chamar Lume e passa a se chamar **Tensor Jud**, o sistema de superinteligência jurídica da **Tensor SI** (Tensor Super Intelligence), empresa que constrói sistemas superinteligentes movidos por IA. O assistente do chat passa a se chamar **Jud**.

Cada frente segue o formato dos outros planos: **Situação anterior**, **Feito**, **Pendente** e **Decisões**. Cada frente tem um commit próprio no mesmo pull request.

## Estado geral

| Frente | Estado | Onde |
| --- | --- | --- |
| 1. Marca, metadados e páginas públicas | Feita, falta o nome da Labs | `apps/web/src/app`, `apps/web/public` |
| 2. Assistente Jud na interface do escritório | Feita | `apps/web/src/components` |
| 3. Prompts, ferramentas e conteúdo gerado | Feita, falta publicar a ajuda | `apps/web/src/lib`, `apps/web/src/workers`, `docs/skills`, `docs/playbooks`, `docs/manual-lume.md` |
| 4. Documentação viva e testes | Feita | `README.md`, `AGENTS.md`, `CONTEXT.md`, `apps/web/DESIGN.md`, `apps/web/README.md`, `apps/web/tests`, skill `verify-lume` |
| 5. Propostas de logo | Aguardando escolha | `docs/brand/tensor-jud/` |
| 6. Empresa responsável nos termos e na política | Aguardando dados | `apps/web/src/components/legal-document.tsx`, `apps/web/src/lib/legal-version.ts` |
| 7. Domínio novo | Depois | Cloudflare, e-mail, Better Auth, Google OAuth |

## Regras de nomeação

Estas regras valem para todo texto que alguém lê: interface, e-mails, mensagens de erro, prompts do agente, descrições de ferramentas, manual, playbooks e skills.

### Tensor Jud ou Jud

- **Tensor Jud** é o produto e o serviço: a plataforma, a conta, a assinatura e o plano, a entrada e a sessão, o site, o aplicativo instalado, os dados guardados, os termos e a política, os tutoriais e o manual, os e-mails enviados pela plataforma e o nome do arquivo exportado.
  - Exemplos: "Entre novamente no Tensor Jud", "Plano Tensor Jud", "O arquivo sai do Tensor Jud e da busca", "Tutoriais do Tensor Jud", "Manual do Tensor Jud", "O Tensor Jud é um serviço de...".
- **Jud** é o assistente que age: conversa, lê, redige, pesquisa, lembra, pede confirmação, trabalha, sugere e consulta.
  - Exemplos: "Pergunte ao Jud", "O Jud está trabalhando.", "Memória do Jud", "Personalizar Jud", "Documentos do Jud", "Lido pelo Jud", "Permissão do Jud", "Conversas com o Jud ficam particulares".
- Na dúvida, pergunte se a frase faz sentido com "o assistente" no lugar do nome. Se fizer, use **Jud**. Se fizer sentido com "a plataforma", use **Tensor Jud**.

### Gramática

- Os dois nomes são masculinos. "o Lume", "ao Lume", "do Lume", "no Lume", "pelo Lume" e "um Lume" viram "o Jud", "ao Jud", "do Jud", "no Jud" e "pelo Jud", ou as formas com Tensor Jud. Nunca use "a Jud" nem "da Jud".
- Escreva sempre "Tensor Jud", com espaço e as duas iniciais maiúsculas. Não use "TensorJud", "Tensor-Jud", "TJ" nem "tensor jud" em texto corrido.
- **Tensor SI** é a empresa. Ela aparece onde hoje aparece a empresa responsável, como "Tensor Jud, da Tensor SI". Não substitui "Lume" em frases de produto.
- O prompt do agente apresenta o assistente assim: "Você é o Jud, o assistente jurídico do Tensor Jud".
- Mantenha o pt-BR, o tom e a estrutura da frase. Troque o nome e, se a concordância pedir, o artigo. Não reescreva o resto.

### O que não muda

Identificadores internos ficam como estão. Quem usa o produto não os vê, e renomeá-los exigiria migrações, quebraria preferências salvas e encheria a revisão de ruído:

- Funções e colunas SQL (`lume_vault_visible`, `lume_enabled` e outras) e as migrações já aplicadas, inclusive os comentários.
- Classes de Durable Object e bindings (`LumeChatRun`, `LumeProcessor`, `LumeTrademarkRun`), nomes de Worker e de recursos Cloudflare, e `wrangler*.jsonc`.
- Nomes de componentes, hooks, tipos, arquivos e pastas (`LumeLogo`, `useLumeWorkspace`, `lume-panel/`), classes CSS (`lume-*`), chaves de `localStorage` e de eventos (`lume:day`, `lume:session-ended`), ids de capacidades (`k5_*`) e valores de enum (`lume-document`).
- O domínio `lume.software`, os endereços de e-mail (`nao-responda@notify.lume.software`), o Sentry (`lume-wr`) e as URLs.
- O caminho público `/manual-lume.md`, porque a busca de ajuda o referencia. O conteúdo muda; o nome do arquivo fica.
- Comentários de código. Eles podem ser atualizados quando o arquivo for editado por outro motivo.
- Documentos históricos em `docs/` (planos, auditorias, pesquisas, coletas, incidentes). Eles registram o que aconteceu com o nome da época.
- O nome da skill `verify-lume` e dos scripts dela.

Mudam também alguns textos em minúsculas que as pessoas veem: nomes de arquivos exportados (`lume-exportacao-...` vira `tensor-jud-exportacao-...`), o autor de PDF ou DOCX e os textos alternativos e `aria-label`.

## Frente 1. Marca, metadados e páginas públicas

### Situação anterior

O título, o `applicationName`, o `siteName` e o manifest do PWA dizem "Lume" (`apps/web/src/app/layout.tsx:17-21`, `apps/web/src/app/manifest.ts`). A landing, o vídeo tutorial, a página offline, a política de privacidade e os termos de uso apresentam o produto como Lume.

### Feito

- Título, `applicationName`, `siteName`, `appleWebApp` e manifest: "Tensor Jud"; o nome do app instalado é "Tensor Jud — Seu escritório", e o atalho do assistente se chama "Jud".
- Landing, página offline, vídeo tutorial, erros e páginas do escritório em `apps/web/src/app/**` seguem as regras.
- Política de privacidade e termos de uso: só o nome do produto. Frases sobre a memória do assistente usam Jud ("pedindo ao próprio Jud").
- Arquivos baixados: `tensor-jud-exportacao-<dia>.zip`, `tensor-jud-atividade-<dia>.csv`, `tensor-jud-avaliacao.json` e `tensor-jud-dataset-corrigido.json`.
- Notificação push sem conteúdo (`scripts/service-worker.js`): "Tensor Jud" e "Você tem uma atualização no Tensor Jud.".
- Scripts de gravação de tutorial, capítulo "Jud" da biblioteca de tutoriais (`packages/tutorial-library`) e a vinheta dos vídeos (`apps/tutorials`).

### Pendente

- Nome e título da página Lume Labs (`apps/web/src/app/labs/page.tsx`). O título ocupa a largura da tela em uma linha, então o nome novo também decide o tamanho da fonte. O rodapé da landing já diz "Tensor Jud Labs".
- Legendas dos vídeos atuais (`apps/web/public/tutorial/videos/*/legendas.pt-BR.vtt`) ficam como estão até a regravação, porque acompanham o áudio que diz "Lume".

### Decisões

- O logo atual, a Justiça vendada com a faísca, continua. Ele não tem o nome escrito.
- Ícones do app e favicon continuam, porque usam o mesmo desenho.
- Logs de operador, mensagens de verificação do Sentry e a telemetria (`invoke_agent Lume chat`, `gen_ai.agent.name`) ficam como estão: os painéis e filtros do Sentry dependem desses nomes.

## Frente 2. Assistente Jud na interface do escritório

### Situação anterior

O painel, o chat, o Drive, o editor de documentos, a memória, a personalização, a agenda e a colaboração chamam o assistente de "Lume" (cerca de 350 ocorrências em 118 arquivos de `apps/web/src/components`). O cabeçalho da barra lateral mostra o logo e o nome "Lume".

### Feito

- 90 arquivos de `apps/web/src/components`: painel, chat, Drive, editor, comentários, memória, Personalizar Jud, agenda, colaboração, portal do cliente, integrações, plano, landing e demo.
- O cabeçalho da barra lateral, a barra do celular e o rodapé da landing mostram "Tensor Jud" ao lado do logo. O painel do assistente se chama "Jud" (`aside#lume-panel`), e o composer pede "Peça algo ao Jud".
- A frase do manifesto da landing fala pela empresa: "Na Tensor SI, construímos o software jurídico que trabalha ao lado do advogado, e não no lugar dele."

### Pendente

### Decisões

- O cabeçalho da barra lateral e o Início mostram "Tensor Jud" ao lado do logo. As frases sobre o assistente usam "Jud".
- O que roda sem a pessoa, como a consulta ao DJEN e a conferência com o Google, é "Tensor Jud", mesmo com verbo de ação: é a plataforma trabalhando, não o assistente na conversa.
- Chaves, dados guardados e integrações ("O Tensor Jud não guarda o número", "Desconectar remove a chave do Tensor Jud") usam o produto.
- A avaliação de produto ("Avaliar o Tensor Jud", "equipe do Tensor Jud") usa o produto; a avaliação das respostas usa Jud.

## Frente 3. Prompts, ferramentas e conteúdo gerado

### Situação anterior

O prompt de sistema, as descrições das capacidades (`apps/web/src/lib/capabilities/contracts.ts`), as mensagens de erro, os e-mails (`apps/web/src/lib/auth-email.ts`, remetente "Lume" em `apps/web/src/lib/personal-chat/email-transport.ts`), a auditoria do escritório e o conteúdo gerado de skills, playbooks e ajuda usam "Lume". O conteúdo gerado vem de `docs/skills/`, `docs/playbooks/` e `docs/manual-lume.md`.

### Feito

- `apps/web/src/lib` e `apps/web/src/workers`: o prompt do chat abre com "Você é o Jud, o assistente jurídico do Tensor Jud"; descrições das capacidades, resumos das ferramentas, mensagens de erro, auditoria do escritório, e-mails (assuntos, corpo e remetente "Tensor Jud"), notificações, exportação do escritório e metadados de PDF seguem as regras. O nome do agente no Mastra é "Jud"; o id continua `k5`.
- Arquivos dentro da exportação: `conversas-jud`, `documentos-jud`, `instrucoes-jud` e `memoria-jud.md`.
- User-Agent enviado a serviços externos: `TensorJud/1.0`, `TensorJud-Judicial/0.1` e `TensorJud`.
- Webhook do plano no Asaas: "Tensor Jud — Plano". O script encontra o webhook existente pela URL e só atualiza o nome.
- Fontes em `docs/skills/`, `docs/playbooks/` e `docs/manual-lume.md` editadas; skills (29), playbooks (13) e ajuda (32 seções) regeradas, e os três `:check` passam. O manual abre com "Manual do Tensor Jud" e apresenta o Tensor Jud como sistema de superinteligência jurídica da Tensor SI, com o assistente Jud.
- Testes ajustados aos textos novos.

### Pendente

- Depois do deploy, publicar a ajuda nova com `pnpm --filter @k5/web help:publish`, que reindexa a busca de ajuda.

### Decisões

- O agente se apresenta como Jud. Conversas e memórias antigas que dizem "Lume" ficam como estão: são registro do que foi dito.
- Rotinas automáticas da plataforma (monitor sintético, conferência de cobranças, verificação de tarefas) usam "Tensor Jud".

## Frente 4. Documentação viva e testes

### Situação anterior

`README.md`, `AGENTS.md`, `CONTEXT.md`, `apps/web/README.md`, `apps/web/DESIGN.md` e `apps/web/.env.example` descrevem o produto como Lume. Os testes conferem textos com "Lume". A skill `verify-lume` procura textos da interface que vão mudar.

### Feito

- `README.md`, `AGENTS.md`, `CONTEXT.md`, `apps/web/README.md`, `apps/web/DESIGN.md`, `apps/web/.env.example`, `apps/web/docs/integracao-whatsapp.md`: nome novo, e as regras de nomeação resumidas em `AGENTS.md` e no início do `DESIGN.md`, para que trabalho novo já nasça com os nomes certos.
- `DESIGN.md` cita os textos novos da interface ("Peça algo ao Jud", "Plano Tensor Jud", "Personalizar Jud", "Barra do Tensor Jud").
- Testes ajustados nos commits das frentes 1 e 3.
- Roteiros da skill `verify-lume` (cópias em `.claude/` e `.agents/`, idênticas) procuram os textos novos. A skill e os scripts mantêm o nome.

### Pendente

- O mapa de cobertura datado em `verify-lume/coverage/` continua com os textos de 06/10/2026, como registro daquela revisão.

### Decisões

- Os roteiros que citavam textos que já não existiam antes do rebranding ("Entre no Lume", "Recolher o Lume") só tiveram o nome trocado. Conferir esses roteiros na próxima verificação no navegador.

## Frente 5. Propostas de logo

### Situação anterior

O logo é a Justiça vendada com uma faísca acima da mão aberta (`apps/web/public/brand/lume-logo-claro.png`), desenhado na cor do texto por máscara (`apps/web/src/components/lume-logo.tsx`). Não há assinatura com o nome.

### Feito

- `docs/brand/tensor-jud/propostas.html`: quatro direções, cada uma com justificativa, assinaturas horizontal e empilhada em fundo claro e escuro, ícone de app em 512, 64, 32 e 16 px, cabeçalho da barra lateral, aba do navegador, cores e tipografia.
  1. **Evolução**: a Justiça atual com uma assinatura "Tensor Jud" em Lora.
  2. **Balança T**: o T de Tensor desenhado como balança, com a faísca em azul.
  3. **Bloco vendado**: um bloco 3D (o tensor) com a venda da Justiça.
  4. **Família Tensor**: uma grade 3×3 em T para a Tensor SI, em que o Tensor Jud troca um quadrado por um sinal de igual.

### Pendente

- Escolher uma direção. Depois, desenhar a versão final em vetor e trocar `public/brand`, `src/app/icon.svg`, `favicon.ico`, os ícones do PWA e o logo dos e-mails.

### Decisões

- Até a escolha, o produto usa o logo atual.
- A Justiça atual existe só em PNG e vira borrão abaixo de 32 px. Por isso a proposta 1 usa só a faísca no favicon.

## Frente 6. Empresa responsável nos termos e na política

### Situação anterior

Os termos de uso e a política de privacidade dizem que o serviço é da WEB STAR STUDIO DESENVOLVIMENTO DE SOFTWARE LTDA, CNPJ 57.717.768/0001-06 (`apps/web/src/components/legal-document.tsx:12`).

### Feito

### Pendente

- Receber razão social, CNPJ e endereço da Tensor SI.
- Revisão por advogado da troca de controladora antes de publicar.
- Aumentar `LEGAL_VERSION` (`apps/web/src/lib/legal-version.ts`) no mesmo commit, para que todos aceitem os termos novos.

### Decisões

- A troca da empresa é jurídica e fica fora deste PR até ter os dados e a revisão.

## Frente 7. Domínio novo

### Situação anterior

O domínio `lume.software` aparece nos e-mails, nos links, no Sentry e na configuração do deploy.

### Pendente

- Escolher e registrar o domínio do Tensor Jud.
- Migrar DNS, Workers, remetente de e-mail, `BETTER_AUTH_URL` e origens confiáveis, redirecionamento do domínio antigo e URIs de redirecionamento do Google OAuth.

### Decisões

- O domínio fica como está nesta primeira fase.

## Frente 8. Signum: um nome só (decisão de 11/11/2026)

Esta frente **supera** as frentes 1 a 7 onde elas divergem. A verificação de marca (`signum-verificacao-e-marca.md`, fora do repositório) mostrou que Signum só está livre em `.adv.br` e já é usado por seis empresas ativas, incluindo uma plataforma de IA (`signum.ai`) e a dona de `signum.com.br`. Mesmo assim, **o nome escolhido foi Signum**, aceitando esse custo: nunca ter `signum.com.br` nem `signum.ai`, competir nas buscas com esses usos e conviver com o risco de oposição em classes 9/42. As alternativas avaliadas e não escolhidas foram Iudicata (a recomendada pela verificação) e Veridicta.

### Decisões

- **Um nome só:** empresa = produto = **Signum** (feminino: "a Signum", "na Signum", "da Signum"). Sem "Signum Labs", "Signum Tecnologia" ou outros sufixos-entidade. O braço de pesquisa, se nascer, é subordinado e óbvio no domínio.
- O assistente continua **Jud** (masculino). "Tensor Jud" e "Tensor SI" saem da copy pública; identificadores internos continuam `lume_*`/`Lume*`, como nas frentes anteriores.
- **Frase canônica** (idêntica em toda superfície pública; fonte única em `apps/web/src/lib/brand.ts`): "A Signum é a empresa brasileira de software jurídico com IA que confere cada citação contra a fonte, para advogados autônomos e pequenos escritórios."
- **Tagline principal:** "Cada citação, conferida na fonte." A expressão "superinteligência jurídica" está aposentada da copy pública.
- Domínio, 301 e INPI ficam fora deste PR: o site continua em `lume.software` até o domínio Signum existir e a migração da Frente 7 ser refeita para ele.

### Feito

- `apps/web/src/lib/brand.ts`: nome, frase canônica, tagline, URL e e-mail atuais num lugar só.
- Landing (`apps/web/src/app/page.tsx` e `src/components/landing/`): marca Signum no cabeçalho, hero, anúncio, rodapé e cartão de acesso; hero sem "superinteligência jurídica"; schemas `Organization` e `SoftwareApplication` (com o preço vigente do plano) ao lado dos de `WebSite`/`FAQPage`; meta description da home é a frase canônica.
- Metadados e instalação: `layout.tsx`, `manifest.ts`, `public/offline.html` e a notificação do service worker (`scripts/service-worker.js`) dizem Signum; `PLAN_NAME` é "Plano Signum".
- `/sobre` (`apps/web/src/app/sobre/page.tsx`): primeira página institucional, abre com a frase canônica e a origem do nome (*signum*, latim: sinal, marca); link "Sobre" no rodapé público.
- `apps/web/public/llms.txt` com a frase canônica e os links públicos atuais.
- Documentos vivos: `AGENTS.md`, `README.md` e o início de `apps/web/DESIGN.md` registram a decisão; as descrições das telas do escritório continuam como estão até a frente de renomeação abaixo.

- Renomeação de 13/11/2026: a copy do escritório (`apps/web/src/components`), das páginas (`apps/web/src/app`, incluindo termos e política), do servidor (`apps/web/src/lib`, `apps/web/src/workers`), dos e-mails, dos prompts e dos scripts diz Signum, com concordância feminina. Os prompts abrem com "Você é o Jud, o assistente jurídico da Signum".
- Arquivos baixados: `signum-exportacao-<dia>.zip`, `signum-atividade-<dia>.csv`, `signum-avaliacao.json` e `signum-dataset-corrigido.json`. User-Agent: `Signum/1.0`, `Signum-Judicial/0.1` e `Signum`. Webhooks no Asaas: "Signum — Plano" e "Signum - honorários".
- Manual, skills e ajuda regerados a partir de `docs/manual-lume.md` e `docs/skills/`; os três `:check` passam. Documentos vivos e roteiros da skill `verify-lume` procuram os textos novos.
- Landing: a seção "Pergunte ao Jud sem sair da tela em que está" saiu da página (`product-demo.tsx` fica no repositório como desenho de referência do escritório, ver `apps/web/DESIGN.md`), e a pílula do cabeçalho mostra só o logo.

### Pendente

- Depois do deploy, publicar a ajuda nova com `pnpm --filter @k5/web help:publish`.
- Os termos e a política trocaram só o nome do produto. `LEGAL_VERSION` não mudou; a troca da empresa responsável continua na Frente 6.
- INPI: busca e pedido nas classes 9, 42 e 35 antes de investir em mídia.
- Registrar `signum.adv.br` e grafias defensivas; confirmar se a PJ pode registrar `.adv.br`; reservar `@signum` (ou variante única) nas redes.
- Domínio e 301: refazer a Frente 7 para o domínio Signum, mantendo os 301 de `lume.software` por no mínimo 12 meses.
- Página Labs: aposentar ou renomear sem criar uma segunda entidade; por enquanto o rodapé linka só "Labs" e a página `/labs` mantém o título herdado até essa decisão.
- Empresa responsável (Frente 6) passa a ser a pessoa jurídica da Signum quando os dados chegarem.

## Frente 9. Sig: o agente da Signum

Esta decisão supera as anteriores quanto ao nome e à descrição do agente.

- **Sig** é o agente jurídico da Signum, não um assistente de chat. É masculino: "o Sig", "ao Sig", "do Sig", "pelo Sig".
- **Signum** continua sendo o produto, o serviço e a empresa, no feminino.
- Prompts: "Você é o Sig, o agente jurídico da Signum". Interface, acessibilidade, ferramentas, manual, skills, playbooks, tutoriais e nomes de arquivos exportados usam Sig.
- Rotas, IDs técnicos (`k5`, `lume_*`, `Lume*`), integrações e nomes de arquivos-fonte existentes continuam como estão. Conversas, memórias e documentos já guardados não são reescritos.
- As frentes anteriores e os materiais de pesquisa registram decisões históricas; referências a Tensor Jud e ao antigo nome Jud nesses registros não são nomes atuais.
- Depois do deploy, publicar a ajuda atualizada com `pnpm --filter @k5/web help:publish` e regravar os vídeos que ainda mostram a interface antiga.

## Fora do código

Itens que dependem de painéis externos ou de gravação. Ficam listados para não se perderem:

- Nome do app na tela de consentimento do Google OAuth (Google Cloud Console).
- Nome da empresa e descrição das cobranças na conta Asaas.
- Vídeos de tutorial e showreel (`apps/web/public/tutorial/videos`, `apps/web/public/media/lume-showreel.mp4`), que mostram a interface com o nome antigo. Regravar com `apps/web/scripts/record-tutorial.ts` depois do deploy.
- Perfis e materiais de marketing.

## Frente 10. Justisia (decisão de 02/12/2026)

Esta frente **supera** as frentes 1 a 9: marca, produto, empresa e agente passam a se chamar **Justisia**, sob o domínio **`justisia.com.br`**.

- **Um nome só em toda a superfície:** empresa = produto = serviço = agente = **Justisia**, sempre no feminino ("a Justisia", "da Justisia", "na Justisia", "à Justisia", "pela Justisia", "a agente"). Não há nome separado para o agente nem sufixos como "Justisia Labs".
- **Domínio e contato:** `justisia.com.br` (com `integrations.justisia.com.br`, `notifications.justisia.com.br` e `notify.justisia.com.br`) e `contato@justisia.com.br`.
- **Preservação de identificadores internos:** continuam inalterados `lume_*`, `Lume*`, `lume-*`, `k5_*`, os nomes dos Workers (`lume`, `lume-integrations`, `lume-notifications`, `lume-monitoring`), o caminho `/manual-lume.md` (`docs/manual-lume.md`) e o nome da skill `verify-lume`.
- **Histórico preservado:** as frentes 1 a 9 e os registros datados permanecem como histórico das decisões anteriores (Lume, Tensor Jud/Jud e Signum/Sig).
- **Pós-deploy:** publicar a ajuda atualizada com `pnpm --filter @k5/web help:publish`, atualizar webhooks e OAuth para `justisia.com.br` e regravar os vídeos de tutorial com a nova identidade.
