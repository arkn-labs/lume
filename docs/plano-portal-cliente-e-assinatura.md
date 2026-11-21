# Plano: Portal do cliente completo e assinatura eletrônica (Signum Sign)

Iniciado em 19/11/2026. Objetivo: transformar o Portal do cliente na camada de comunicação entre advogado e cliente, com o cliente assinando documentos (motor portado do SignuDoc, fork em `dgstack/signum-sign`) e enviando documentos pedidos pelo advogado, integrado ao Espaço do Advogado e em evidência na landing.

Relatórios de origem (19/11/2026): auditoria do motor SignuDoc, revisão do portal e proposta de design. O resumo deles está nas seções "Situação anterior" abaixo.

## Decisões gerais

- **Ordem:** portal primeiro (Fase A, com os dados de hoje), depois o motor de assinatura (Fase B), depois PKI de produção e extras (Fase C).
- **Arquitetura do motor:** código em `apps/web/src/lib/sign/engine/*`, puro e com os mesmos nomes de arquivo do upstream (`signum-sign/src/lib/services/*`), para acompanhar correções do SignuDoc. Worker: envelopes, `/sign`, código por e-mail, campos. Container `LumeProcessor` (Node 26): finalização (campos no PDF, certificado de conclusão, selo PAdES, carimbo do tempo, LTV) e verificação criptográfica. Nada de serviço separado na Vercel: o cliente teria dois logins.
- **Aceite simples atual (`0113`, `portal_signature_request`):** fica somente leitura para o histórico. Pedidos novos usam o motor quando a Fase B estiver no ar.
- **Selo:** lançamento com selo autoassinado da Signum (decisão de 20/11/2026, revendo a de 19/11): o PDF sai selado em PAdES e qualquer alteração aparece; o Acrobat e o ITI Validar mostram a identidade como não confiável, e `/verify` confirma o arquivo. Carimbo do tempo opcional (TSA configurável, sem TSA o nível é PAdES-B-B). O selo é configurável: o e-CNPJ A1 da Signum e uma TSA RFC 3161 entram depois, só com configuração.
- **Container:** a finalização usa o `LumeProcessor` que já existe, em fila assíncrona; sem instância `signing` nem aumento de `max_instances` por ora.
- **PR:** Fases A e B vão juntas num único PR, uma frente por commit (decisão de 20/11/2026).
- **Entrada do cliente:** código de 6 dígitos por e-mail como padrão, senha opcional, sem verificação dupla de e-mail, sessão do portal de 30 dias, revogável na hora.
- **Planos:** assinatura inclusa em todos os planos, sem limite por ora; o uso é registrado em `platform-usage.ts` para decidir depois.
- **Quem faz:** código não-UI: Gemini 4 Neon high; com o Antigravity fora (20/11/2026), GPT 6.2 Sol high, que não escreve testes (o orquestrador escreve). Telas e front-end: Opus 5.5 medium. Verificação prática em instância local (`verify-lume`, navegador): GPT 6.2 Sol high, só com autorização. Revisão, validação e commits: Claude (orquestrador). Um commit por frente.

## Fase A: portal visível e fácil

### A1. Entrada do cliente (servidor)

**Situação anterior.** Primeiro acesso exige senha de 8+ caracteres e, com e-mail configurado, uma segunda confirmação do e-mail que o convite já provou (`requireEmailVerification` vale para os dois realms, `src/lib/auth-core.ts:83`; o hook de criação consome o convite e notifica o escritório antes de haver sessão). Sessão de 8h ociosa igual ao escritório. Avisos por e-mail sempre apontam para `/client`, sem link para o item. `createTask` não confere se há acesso ativo.

**Feito.** Servidor (19/11/2026): entrada por código de 6 dígitos no realm `portal` (`emailOTP` do Better Auth, 10 min, 5 tentativas, código guardado como hash), só para e-mails com acesso convidado ou ativo; para os demais a resposta é a mesma e nenhum código sai. A primeira entrada por código cria a conta e exige o aceite dos Termos, como o cadastro. Convite aceito em um passo, com ou sem senha (`/api/portal-auth/portal/accept-invite`), e-mail já verificado; o escritório só é avisado quando há sessão. Senha opcional (`/api/client-portal/password`). Sessão do portal de 30 dias deslizantes, conferida no banco a cada pedido; o escritório segue com 8h. Avisos com link direto e espera de 15 min entre avisos de mensagem ou pendência (migração `0132`). `next` validado no login (`safe-next.ts`). `createTask` recusa cliente sem acesso. Testes em `tests/client-portal-auth.test.ts` e `client-portal-emails.test.ts`.

**Pendente.** O link nos avisos entra com a rota `manage` no commit de A7.

**Decisões.** O link nos avisos não leva segredo: só abre a seção e o item, e o login continua exigido. Um subagente rodou os testes com PostgreSQL embutido sem autorização (19/11); o script apagou o banco e a pasta temporária, e não sobrou processo.

### A2. Entrada do cliente (telas)

**Situação anterior.** Convite → cadastro com senha → segundo e-mail → login → procurar a aba. Conta logada com outro e-mail recebe aviso sem botão "Sair". Convite só pode ser copiado; não há envio pelo WhatsApp.

**Feito.** (19/11/2026) Entrada em três passos na mesma tela: e-mail, código (campo numérico com `one-time-code`, envia ao 6º dígito, reenvio após 1 minuto) e senha como caminho secundário; os Termos aparecem só quando o servidor pede, sem gastar o código. Convite pede só nome e Termos e entra sem senha ("Prefiro criar uma senha" é opcional); sumiu a tela "Confira seu e-mail". Conta logada com outro e-mail ganha "Sair e continuar como …". `/client/conta` cria ou troca a senha e sai do portal; link "Sua conta" na faixa do portal. "Enviar pelo WhatsApp" (`whatsapp.tsx`, `wa.me` com o telefone do cliente, com 55 para número brasileiro, ou sem número para o advogado escolher) no convite, nas assinaturas pendentes e nos pedidos abertos, com o link direto do item e o nome do escritório (que passa a vir em `GET /api/client-portal/manage`).

**Pendente.** Conferir no navegador: preenchimento automático do código, colar código, contagem com leitor de tela, foco, 390px, `wa.me` no celular e no computador, códigos de erro reais do Better Auth (`OTP_EXPIRED`, `TOO_MANY_ATTEMPTS`, 429).

**Decisões.** —

### A3. Home do portal e assinatura na mesma página

**Situação anterior.** Abas com cartões de números; o PDF abre em nova aba e o formulário só libera ao voltar (`visibilitychange`), frágil no navegador do WhatsApp e no iOS. Seletor de escritório sem identidade visual.

**Feito.** (19/11/2026) "Para você" abre o portal: mensagens não lidas, documentos para assinar, pedidos abertos e cobranças sem comprovante, por prazo (atrasados primeiro); depois "Do escritório", "Assinados" e "Enviados por você". Saíram os cartões de números e as abas com contagem. O PDF é desenhado na página com pdf.js (`pdfjs-dist`, já dependência), com `<iframe>` de reserva e "Abrir em tela cheia"; abrir o PDF marca `first_viewed_at` pela mesma rota de antes e libera o aceite, sem `visibilitychange`. Tela "Documento assinado" com quem, quando, IP, navegador, SHA-256 e download. Pedido de documento: "Tirar foto" (câmera) e vários arquivos de uma vez; o envio conclui o pedido. Link direto `?acesso=<id>&item=assinatura:<id>|pedido:<id>|cobranca:<id>|mensagens|enviar`, lido só por `parsePortalLink` (`client.ts`) e gerado no servidor por `portalDeepLink` (`emails.ts`); o item sobrevive ao login (`next`). Estados de carregamento, vazio e erro; link "Ir para o conteúdo"; foco no título do item e de volta à linha.

**Pendente.** Conferir no navegador: o worker do pdf.js no build (vinext) e no navegador do WhatsApp, PDFs longos no iOS, câmera, botão voltar, 390px e teclado. Atualizar a lista ao voltar para a aba. Link "Próximo" na tela de assinado. Link para `/client/conta` (A2).

**Decisões.** —

### A4. Pedido de documento completo

**Situação anterior.** `portal_task.wants_file` cobre pedido avulso: o cliente envia o arquivo e depois precisa clicar "Marcar como feita" (se esquecer, o escritório não é avisado). Sem checklist por item, sem devolver com motivo, sem câmera nem vários arquivos de uma vez, sem "Salvar no Cofre", sem vínculo com caso. Uploads avulsos e comprovantes não notificam o escritório.

**Feito.** Servidor (20/11/2026, GPT 6.2 Sol): pedido com checklist de até 20 itens (`portal_task_item`, migração `0133`); cada item recebe seus arquivos e o último envio conclui o pedido; sem checklist o fluxo continua o de antes. O advogado aceita ou devolve o pedido inteiro ou um item, com motivo de até 300 caracteres que o cliente lê no portal e recebe por e-mail; o envio antigo deixa de valer para o que foi devolvido; aceite e devolução vão para a auditoria. `case_id` opcional em pendência, arquivo e assinatura, validado contra o vínculo cliente–caso (`crm_client_case`) e o acesso ao caso; o envio do cliente herda o caso do pedido; apagar o caso limpa só o vínculo, também numa assinatura registrada. "Salvar no Cofre" (`save-to-vault`) copia um arquivo recebido para o caso, com nome, tipo e SHA-256, uma vez só, respeitando a política de conteúdo. O upload do cliente gera o aviso `portal.file.uploaded`. Revogar o acesso de um escritório não tira a pessoa do portal de outro; a última revogação encerra a sessão. Testes (escritos pelo orquestrador) em `tests/client-portal-requests.test.ts`; 64 testes do portal, auth, exportação e uso passam.

Telas (20/11/2026): o advogado monta o pedido com checklist (até 20 itens, reordenáveis) e caso opcional entre os casos do cliente; "Pedir documento" abre com "Pede arquivo" marcado e o caso preenchido quando há um só. Revisão por item e do pedido inteiro ("Enviado para revisão" em âmbar, "Aceito" em verde, "Devolvido" em vermelho com o motivo); envios anteriores à devolução ficam em cinza. "Salvar no Cofre" nos arquivos recebidos, pedindo o caso quando há mais de um. No portal, cada item tem seu próprio envio e o motivo da devolução aparece em vermelho no topo do pedido. A aba "Pendências" passa a se chamar "Pedidos".

**Pendente.** Escolher pasta no "Salvar no Cofre" (vai para a raiz do caso). "Salvo no Cofre" só aparece na sessão em que se clicou; mostrar sempre pede um `vaultDocumentId` nos dados do arquivo. Lembretes de prazo. Conferir no navegador: foco depois de enviar um item, câmera por item, 390px, tema escuro.

**Decisões.** —

### A5. Portal no Espaço do Advogado

**Situação anterior.** O portal só aparece no rodapé da ficha do cliente (`client-detail.tsx:129`). Início, lista de clientes, Cofre e mensagens não mostram assinaturas pendentes, documentos recebidos, mensagens sem resposta nem pendências atrasadas; o caso mostra só um resumo com link.

**Feito.** Servidor (19/11/2026): `GET /api/client-portal/overview` devolve, para o escritório, assinaturas pendentes (há quanto tempo, se o cliente abriu), assinadas recentes, pendências atrasadas e concluídas, arquivos e comprovantes enviados pelo cliente e mensagens sem resposta, com link para a aba da ficha do cliente, totais por tipo e limite de 50 (`office-overview.ts`, padrão de 7 dias). `GET /api/client-portal/overview/clients` devolve estado do portal e contagens por cliente numa consulta só. Leitura restrita a quem pode listar clientes e recusada a quem só vê casos compartilhados. Novo aviso `portal.file.uploaded` (documento ou comprovante enviado pelo cliente) no catálogo de notificações. Testes em `tests/client-portal-overview.test.ts`.

Telas (20/11/2026): seção "Com clientes" no Início, depois de "Precisa de você", só quando há algo: "Em aberto" (mensagens, pendências atrasadas, assinaturas esperando) e "Nos últimos 7 dias" (assinou, enviou arquivo ou comprovante, concluiu pendência), com o status em texto colorido e há quanto tempo; some quando vazia ou sem permissão, e uma linha discreta com "Tentar novamente" no erro. Lista de clientes com o status mais urgente do portal em cor. Na ficha do cliente o portal sobe para debaixo dos contatos, com uma linha de estado ("Portal ativo, último acesso ontem") e "Pedir assinatura" e "Pedir documento", que abrem a aba certa com o foco no formulário. O aviso `portal.file.uploaded` aparece nas notificações como os demais.

Caso e Cofre (20/11/2026): grupo "Com o cliente" na coluna do caso, depois de Pessoas, com pedidos, assinaturas e arquivos ligados ao caso (o que espera o advogado primeiro) e "+" para pedir documento; "Enviar ao portal" e "Pedir assinatura" no "⋯" de um PDF do caso e da lista do Cofre, que abrem a ficha do cliente com o documento e o caso preenchidos (e perguntam qual cliente quando o caso tem mais de um).

**Pendente.** O grupo do caso faz duas leituras por cliente ligado; trocar por uma leitura por caso no servidor. Conferir no navegador: troca de aba vinda do Início, foco depois do carregamento, celular e tema escuro.

**Decisões.** —

### A6. Landing e documentação

**Situação anterior.** O portal aparece como uma pílula, uma resposta de FAQ e um item de plano, sem imagem. A pílula diz "orientação para assinatura pelo gov.br" (`landing-sections.tsx:124`), o que não corresponde ao produto. `apps/web/docs/portal-cliente.md` chama o produto de Lume e não descreve mensagens, pendências, assinaturas nem e-mails.

**Feito.** Landing (19/11/2026): seção `#cliente` "O cliente assina pelo celular" (`client-scene.tsx`) entre as etapas e o filme, com três quadros (escritório envia, celular do cliente assina, PDF assinado de volta ao caso) e marcas Enviado, Aberto e Assinado em texto colorido; fixada no computador, empilhada no celular, estática com movimento reduzido. Textos da pílula, FAQ, quarto fato do hero, item de plano e JSON-LD saem de `client-copy.ts`; a afirmação "assinatura pelo gov.br" saiu. O texto descreve o fim da Fase A (código por e-mail, link por e-mail ou WhatsApp, aceite eletrônico, documentos pela câmera, boleto e comprovante); `CLIENT_COPY_PHASE_B` fica pronto para a Fase B. `DESIGN.md` descreve a seção.

Documentação (20/11/2026): `apps/web/docs/portal-cliente.md` reescrito (Signum, código por e-mail, realm do portal, link direto, aceite simples, pedidos com checklist, caso, Cofre, Espaço do Advogado); seções "Portal do cliente" e "Assinaturas de documentos" do manual (`docs/manual-lume.md`, fonte da ajuda) atualizadas e `pnpm help:generate` rodado.

**Pendente.** Conferir a seção da landing no navegador (computador, celular, movimento reduzido) na verificação da Fase A. Publicar o índice da ajuda (`pnpm help:publish`) no deploy. Trocar para `CLIENT_COPY_PHASE_B` quando a Fase B estiver no ar.

**Decisões.** A landing não diz que o cliente paga pelo portal: ele baixa o boleto e envia o comprovante. Pagamento pelo portal não existe hoje.

### A7. Higiene

**Situação anterior.** Publicar e retirar pela tela não grava `office_audit_event` (só pelo Sig). `office-export.ts` omite assinaturas, mensagens e pendências do portal. `platform-usage.ts:101` conta a tabela morta `signature_request`. `revokePortal` apaga todas as sessões do portal da pessoa, derrubando o acesso a outros escritórios.

**Feito.** (19/11/2026) A rota `manage` grava `office_audit_event` ao publicar e retirar arquivo e cobrança, publicar do Cofre ou do editor, remover arquivo, cancelar e reabrir pendência e enviar mensagem (novas entradas no catálogo, sem o texto da mensagem); pedidos de assinatura e pendências criadas seguem auditados no serviço, sem registro duplo com o Sig. Upload direto de PDF pelo escritório também é auditado. A exportação do escritório inclui acessos, arquivos, cobranças, assinaturas, mensagens e pendências do portal, sem token, chave de armazenamento nem política interna, e copia os arquivos ativos em `portal/<cliente>/`. `platform-usage.ts` conta as assinaturas atuais (`portal_signature_request`) e ganha a linha "Portal do cliente". A rota `manage` também leva os links diretos dos avisos (A1). `credential-rotation.ts` conferido: `signature_connection` e `signature_request` ainda existem no esquema; nada mudou.

**Pendente.** — (a revogação restrita ao acesso entrou com A4).

**Decisões.** O subagente rodou os testes com PostgreSQL embutido de novo, sem autorização (29 de 29 passaram, segundo ele); nada ficou no disco nem em processo.

### Verificação da Fase A

**Feito.** (20/11/2026, GPT 6.2 Sol, instância isolada `verify-lume`, Chromium a 1280 e 390 px) Passaram: landing (`#cliente`, pílula sem gov.br, FAQ, quatro fatos), convite com `wa.me`, entrada pelo convite sem senha, senha opcional em `/client/conta`, assinatura com pdf.js inline e registro no banco, pedido com checklist, devolução e aceite, "Salvar no Cofre" com o mesmo SHA-256, Início, lista de clientes, "Com o cliente" no caso, ações no "⋯" do PDF, links diretos com `next` e revogação no servidor. Evidências em `apps/web/.e2e/verify/20261120T165046-262e03/` (fora do git). Quatro problemas encontrados e corrigidos: o botão "Sair e continuar como …" estourava a 390 px; aceitar um item e logo devolver outro dava 409 porque a tela usava a versão anterior à primeira revisão; o foco caía na página depois de enviar um item do checklist; a aba aberta depois da revogação continuava mostrando o escritório (agora um 401 do portal leva ao login com `next`).

**Pendente.** Não cobertos pela instância: entrega do código de 6 dígitos (e-mail desligado), aviso no painel de notificações (sem o worker de notificações; os eventos ficaram gravados como pendentes), conversão de DOCX e PDF de cobrança (sem LibreOffice). Conferir esses três num ambiente com e-mail, worker e LibreOffice antes do merge.

## Fase B: motor de assinatura

### B1. Motor portado

**Situação anterior.** SignuDoc v0.3.0 (`1df503d`) traz finalização, selo PAdES, LTV, revisões incrementais, CMS e auditoria encadeada, escritos para ESIGN/UETA/eIDAS e em inglês. `isQualifiedSignatureCertificate()` só reconhece OIDs eIDAS.

**Feito.** (20/11/2026, GPT 6.2 Sol) `apps/web/src/lib/sign/engine/*` com os nomes do upstream (base `1df503d`, lista e mudanças em `UPSTREAM.md`, licença MIT em `LICENSE-SignuDoc`, avisos de terceiros e OFL das fontes). Entradas e saídas em memória: `finalizeEnvelope` devolve o PDF assinado, o certificado interno e o do destinatário (com dados ocultados), cada um com SHA-256; `verifyPdfSignatures` separa integridade, confiança no certificado e bytes não assinados no fim; `createSealIdentity`/`decryptSealIdentity` guardam o selo cifrado pelo `platform-crypto.ts`; `loadSealConfiguration` aceita P12 externo e TSA por variável (`SIGN_SEAL_P12_BASE64`, `SIGN_SEAL_P12_PASSWORD`, `SIGN_SEAL_TIMESTAMP_URL`). Certificado de conclusão em pt-BR com UTC e horário de Brasília; texto legal versionado em `legal-br.ts` (`br-2026-v1`); Part 11 removido. Políticas ICP-Brasil e CPF/CNPJ extraídos do certificado; qualificado só com cadeia até uma AC configurada. Fontes em `apps/web/assets/sign-fonts/` (Noto Sans, Noto Sans CJK JP com 13,2 MiB, Great Vibes), copiadas pelo `Dockerfile.processors`. Dependências: `node-forge` 1.4.2, `@pdf-lib/fontkit` 1.1.1, `harfbuzzjs` 1.6.4, `@signpdf/*` 3.3.0. Teste manual em Node: selou, verificou como B-B com certificado não confiável, rejeitou byte alterado e sufixo não assinado.

**Testes.** (20/11/2026, Opus 5.5) `apps/web/tests/sign-*.test.ts`, sem banco: os sete do upstream (seal, ltv, revision, providers, fonts, thumbnails, finalize) e dois da Signum (seal-identity, verify), 104 casos passando, com uma AC de teste local (`tests/support/sign-pki.ts`: OCSP, CRL e TSA com tokens assinados de verdade). Cobrem políticas ICP-Brasil e CPF/CNPJ do certificado, qualificado só com AC configurada, B-B quando a TSA falha e identidade do selo com chave errada, rotacionada ou adulterada. Com `signedRevision`, `finalizeEnvelope` acrescenta uma atualização de validação não assinada e a verificação do próprio motor diz "não íntegro"; o teste fixa esse comportamento até a decisão abaixo. O fluxo com selo da Signum não usa `signedRevision`. `finalizeEnvelope` não aceita `fetch` injetado, então a finalização com TSA não tem teste. `pdfsig` não está instalado e os testes dele se pulam.

**Pendente.** Escolher a AC e a TSA de produção. Decidir como a verificação mostra uma revisão assinada seguida de uma atualização DSS não assinada. TSA, OCSP e CRL reais não testados. Avaliar tirar a fonte CJK (13 MiB no repositório e na imagem).

### B2. Finalização no `LumeProcessor`

**Feito.** (20/11/2026, GPT 6.2 Sol; revisão, correção de tipo e checagens por mim) `src/lib/sign/processor.ts` expõe `signFinalize`, `signVerifyPdf`, `signSealIdentity` e `signThumbnail`. Na Cloudflare, com `PROCESSORS_ENABLED=true`, chamam `LumeProcessor` (instância `documents`, sem instância nova nem mudança de `max_instances`); em Node local e nos testes, importam `processor-node.ts`, que o Vite troca por um stub no build do Worker. Contrato e limites em `processor-contract.ts`, validados com zod nas duas pontas: PDF até 50 MiB por chave (`pdf-limits.ts`, compartilhado com a Pesquisa), 1 MiB inline, JSON até 2,1 MB, PNG até 1 MiB e 2.048 px, 90 s por operação no container e 105 s no RPC. No container, `scripts/sign-processor-http.ts` roda uma operação por vez numa thread com 384 MB e a encerra no prazo. Retentativa segura: cada destino recebe um recibo `.signmeta` com o hash da entrada e do selo; outro job no mesmo destino dá `SIGN_OUTPUT_CONFLICT`, nada é sobrescrito, e se o PDF já foi gravado os certificados usam o hash dele. Gravação condicional (`putIfAbsent`) nos quatro armazenamentos e no proxy `k5-bindings` (`If-None-Match: *`). Erros com códigos estáveis (`SIGN_INPUT_INVALID`, `SIGN_TIMEOUT`, `SIGN_SEAL_UNAVAILABLE`, `SIGN_BUSY` etc.) e Sentry só com operação e código. `SIGN_SEAL_*` vão do Worker ao container por `envVars`; o RPC não carrega o P12. Detalhes em `src/lib/sign/README.md`. Smoke em Node com PDF sintético e armazenamento temporário, incluindo falha entre a gravação do PDF e a dos certificados.

**Pendente.** Testes de B2 (retentativa, conflito de destino, chaves de outro escritório, limites, verificação inline e por chave), sem GPT Sol. Conferir no container real (imagem, thread com `tsx`, saída para TSA pelo proxy). O container pode rodar uma conversão e uma assinatura ao mesmo tempo; medir memória antes de produção.

### B3. Dados, serviços e rotas

**Feito (B3a).** A migração `0134` inclui envelopes, signatários, campos, cópias, trilha encadeada, selo, fila de finalização e tabelas para hashes de tokens e códigos. A API do escritório cria rascunhos a partir de PDF do Cofre, versão do Sig ou PDF publicado no portal. Ela também edita por versão, envia, cancela, lista e baixa artefatos com verificação de SHA-256. O envio conta no uso da plataforma. O portal lista envelopes vinculados ao acesso e pode registrar a ação do signatário autenticado. A última assinatura enfileira a finalização. O worker conclui com uma lease, e a exportação e o purge cobrem os dados e artefatos de assinatura.

**Feito (B3b).** (21/11/2026) API pública do signatário com link por e-mail, Turnstile, código de uso único, cookie de 30 minutos e limites por IP e signatário. O original só é entregue após a conferência do código e do SHA-256. A migração `0135` acrescenta controle de entrega, lembretes e aviso de vencimento. A conclusão cria links de 30 dias para o PDF assinado e o certificado dos destinatários e avisa o cliente do portal no item do envelope. O portal tem rotas para consultar, agir e baixar. `POST /api/sign/verify` confere um PDF ou consulta seu SHA-256. A última assinatura dispara a finalização após o commit. O cron admite até seis jobs por ciclo com uma janela de 45 s para iniciar tentativas. O escritório pode reenfileirar falhas definitivas com a versão atual do envelope, mantendo horário, selo e destinos.

Os caminhos de assinatura e download ficam livres de credenciais. O link do signatário usa `/sign#<token>`. A página passa o token pelo cabeçalho `X-Signum-Sign-Token` nas chamadas à API pública, cujo cookie usa `Path=/api/sign/public`. Só os downloads da conclusão usam a query em `/api/sign/download/<kind>?token=<token>`. Logs e traces dos Workers ficam ativos em produção e preview, com redação da query. O Sentry descarta query e fragmento das URLs.

**Pendente.** Testes de B3a (isolamento, edição concorrente, cadeia da trilha, retentativas, purge e exportação) e de B3b (ordem dos avisos, expiração e concorrência dos códigos, isolamento do cookie, privacidade das respostas, downloads, verificação, lembretes e retomada da fila). Conferir o disparo com `waitUntil` no Worker real. Desligar as rotas de escrita do aceite simples quando a nova assinatura entrar no ar.

**Decisões.** O selo autoassinado é global e sobrevive à exclusão de um escritório. O job fixa o horário, a identidade e as chaves de destino. Os envelopes usam `assinatura:env-<uuid>` no portal. Os tokens usam HMAC sobre um UUID aleatório para o runner reconstituir os links, e só o SHA-256 do token fica no banco. O runner reserva o aviso antes da entrega e tenta de novo quando o provedor confirma que limitou o envio. Modelos e tabelas de provedores foram para a Fase C.

### B4. Telas de preparo, assinatura e verificação

**Feito (B4a).** (21/11/2026, Opus 5.5) Telas de quem assina. `src/components/sign/signing-room.tsx`, usado pelo portal e por `/sign`: o PDF em páginas com pdf.js 6 (carregador comum em `sign/pdfjs.ts`, também usado pelo aceite simples) e, sobre cada página, só os campos do signatário, em coordenadas relativas à página, que seguem a largura e o zoom. Assinatura e rubrica são digitadas, na Great Vibes que o selo usa, ou desenhadas em canvas: o PNG sai recortado, com até 2.048 px e 1 MiB, e uma assinatura adotada vale para os outros campos do mesmo tipo. Data, nome, texto, número, CPF ou CNPJ (máscara e dígito verificador), OAB (`123456/UF`), caixa e opção são preenchidos num diálogo com campo de 44 px (`field-dialogs.tsx`). A barra segmentada mostra o progresso dos obrigatórios, "Próximo campo" vai ao próximo que falta e, no celular, fica numa barra fixa embaixo. O consentimento vem de `legalBr.consent`, com caixa. "Assinar" libera depois de rolar até o fim do documento; a página confere o SHA-256 do original e o envia. Há "Recusar assinatura", com motivo. Estados em `sign-outcome.tsx`: carregando, erro, assinado (aguardando outras pessoas, selando ou selado, na linha Enviado, Assinado e Selado), recusado, vencido, cancelado, ainda não é a vez e link inválido. Sem pdf.js, o PDF abre no visualizador do navegador e os campos viram lista.

Portal: envelopes em "Para você" (com o prazo), em "Assinados" ("Assinado, selando" e "Assinado e selado") e em "Do escritório" quando recusados, vencidos ou cancelados, ao lado do aceite simples, que não mudou. `assinatura:env-…` abre `portal-envelope.tsx`, com os downloads do PDF assinado e do certificado depois da conclusão. O portal lê de novo quando a aba volta a ficar visível (no máximo a cada 10 s), o envelope aberto também, e enquanto o PDF é selado a leitura se repete a cada 15 s, até 40 vezes.

`/sign` (`public-sign.tsx`): lê o token do fragmento, tira-o do endereço e do histórico com `replaceState`, guarda-o no `sessionStorage` da aba e o envia só no cabeçalho. Mostra o escritório, o título e o prazo no céu, "Enviar código" com Turnstile, o código de 6 dígitos (`one-time-code`, colar, envio no 6º dígito) com reenvio após 60 s, a tela de assinatura em papel e a conclusão. Se a sessão de 30 minutos acaba, volta ao código sem perder o que foi preenchido. A página é `noindex`, `no-referrer`, e tem o cabeçalho `no-store` de B3b.

`/verify` (`verify-page.tsx`): PDF de até 10 MiB ou SHA-256, com Turnstile. A resposta mostra "Íntegro", "Alterado" ou "Sem registro", "Registrado na Signum" com título e data da conclusão, os selos, o carimbo do tempo, bytes depois do selo e "Selo autoassinado da Signum", com duas linhas sobre o Acrobat e o ITI. A conclusão leva a `/verify`, e o e-mail com os downloads também. Manual (`docs/manual-lume.md`, `pnpm help:generate` rodado) e `apps/web/docs/portal-cliente.md` atualizados.

Cola no servidor: `GET /api/sign/public` devolve `signerName` depois do código, para preencher a assinatura digitada e o campo de nome; e o e-mail dos downloads (`signDownloadEmail`) ganhou a linha "Para conferir o PDF, envie o arquivo em <origem>/verify.".

**Pendente.** B4b: preparo do envelope pelo escritório (campos sobre o PDF, signatários com papéis, ordem), lista e acompanhamento no Espaço do Advogado. Conferir no navegador (roteiro no relatório de B4a): 390 px, zoom com pinça, teclado, leitor de tela, Turnstile real, colar o código, câmera do iOS e WhatsApp. O certificado de conclusão (`engine/pdf-finalize.ts`, "Como conferir este registro") ainda não cita `/verify`: o motor não conhece a origem da instalação. Testes de B4a ficam com outro agente.

**Decisões.** Status em texto colorido com marca (ponto, ícone ou barra), sem pílula, como pediu o dono em 03/11. `dropdown` vira texto livre, porque o campo não traz opções; `radio` funciona como caixa, porque não há grupo. Uma caixa obrigatória só conta marcada. Cada campo abre um diálogo em vez de um campo dentro da caixa, que no celular pode ter poucos pixels; a caixa ganha área de toque de 44 px. O token fica no `sessionStorage` da aba, nunca em URL nem em `localStorage`.

### B5. Integração

**Feito (B5a).** O PDF assinado e o certificado interno vão para a raiz do caso após o commit da conclusão. O runner confere o SHA-256 dos artefatos e usa o serviço do Cofre para copiá-los com chaves próprias. A migração `0136` registra os IDs, a data de arquivamento e o prazo da próxima tentativa. O runner retoma as cópias que faltam, e as duas auditorias registram os IDs quando termina. O detalhe do envelope devolve `vaultArchive` com o estado e os IDs visíveis ao escritório. A exportação registra os vínculos, e o purge usa a fila de exclusão do Cofre.

**Pendente.** Entradas para criar envelopes a partir do Cofre, do caso e do editor. Ações “Abrir no Cofre” e “Salvar no Cofre” no detalhe do envelope. Acompanhamento do envelope no portal e troca do texto da landing para a assinatura com selo. Testar a gravação concorrente, a retomada parcial, a integridade dos PDFs, a privacidade do certificado e o purge e a exportação das cópias.

**Decisões.** A Biblioteca pertence ao escritório. Um envelope sem caso válido fica pendente para o escritório escolher onde salvar, inclusive quando o caso foi excluído ou desvinculado do cliente. O PDF assinado usa a fila normal de extração e indexação do Cofre, e a política do certificado interno restringe a leitura ao titular do escritório.

## Fase C: produção e extras

- e-CNPJ A1 da Signum e TSA configurados como secrets (compra pela Signum).
- Modelos de envelope e persistência de provedores. Assinatura qualificada ICP-Brasil em nuvem via CSC v2, com provedor a escolher e testar.
- Sig com acesso à fila do portal (mensagens, pendências, assinaturas) e criação de pedidos com aprovação.
- Lembretes automáticos ao cliente e ao advogado; WhatsApp pelo piloto Zernio quando houver janela aberta.

## Decisões pendentes

- Autorizados em 20/11/2026: testes com PostgreSQL embutido e verificação em `verify-lume`.
- O PR único deve passar de 150 arquivos, limite em que o CodeRabbit deixa de revisar.
