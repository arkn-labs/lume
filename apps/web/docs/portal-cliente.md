# Portal do cliente

O portal é onde o cliente recebe o que o escritório libera, assina documentos, envia os documentos pedidos e conversa com o escritório. O advogado gerencia tudo na página do cliente (Escritório → Clientes → cliente), seção **Portal do cliente**, com as abas Acesso, Documentos, Mensagens e Pendências. O plano e as decisões estão em `docs/plano-portal-cliente-e-assinatura.md`.

## Acesso

O advogado informa o e-mail e libera o acesso. Com o envio de e-mail configurado, o convite sai por e-mail; o link também fica disponível para copiar ou mandar pelo WhatsApp (`wa.me`, com o telefone do cliente). O convite é secreto, de uso único e vale sete dias. Um novo convite invalida o anterior e suspende o acesso aceito até novo aceite. Revogar o acesso bloqueia consultas, envios e downloads daquele escritório na hora, sem tirar a pessoa do portal de outro escritório; a última revogação encerra a sessão do portal.

O cliente entra com um código de 6 dígitos enviado ao e-mail (`emailOTP` do Better Auth no realm `portal`: 10 minutos, 5 tentativas, código guardado como hash). Só e-mails com acesso convidado ou ativo recebem código; os demais recebem a mesma resposta e nenhum e-mail. Pelo convite, o cliente entra em um passo, só com nome e aceite dos Termos; o convite já prova o e-mail, sem segunda confirmação. A senha é opcional (`/client/conta`). A primeira entrada por código também exige o aceite dos Termos.

O portal usa uma instância própria do Better Auth (`/api/portal-auth`, cookie `lume-portal`, `session.realm = 'portal'`), separada da do escritório. A conta de cliente não cria escritório nem recebe papéis da equipe. A sessão do portal dura 30 dias deslizantes e é conferida no banco a cada pedido (`disableCookieCache`), então revogação e saída de todos os aparelhos valem na hora. Uma pessoa pode ter acesso a vários clientes ou escritórios e escolhe qual abrir em `/client`.

## O que o cliente vê

`/client` abre em **Para você**: mensagens não lidas, documentos para assinar, pedidos abertos e cobranças sem comprovante, por prazo. Depois vêm o que o escritório publicou, o que foi assinado e o que o cliente enviou. Avisos por e-mail levam direto ao item: `/client?acesso=<accessId>&item=assinatura:<id>` (também `pedido:<id>`, `cobranca:<id>`, `mensagens`, `enviar`). O formato é gerado por `portalDeepLink` (`src/lib/client-portal/emails.ts`) e lido só por `parsePortalLink` (`src/components/client-portal/client.ts`); o item sobrevive ao login (`next`, validado por `safe-next.ts`). Avisos de mensagem e de pendência esperam 15 minutos entre um e outro para o mesmo cliente.

## Documentos e assinatura

O advogado publica um PDF do computador, do Cofre ou uma versão salva de um documento da Justisia. A publicação copia os bytes para armazenamento privado; uma edição posterior não altera o PDF entregue. Documentos internos, fontes, observações e casos não aparecem sozinhos. Retirar um arquivo bloqueia novos downloads e preserva o registro interno.

O pedido de assinatura legado é um **aceite eletrônico simples** (`portal_signature_request`, migração `0113`): o cliente lê o PDF na própria página (pdf.js), digita o nome completo e marca "Li e concordo". Ficam registrados data e hora, IP, navegador e SHA-256 do arquivo, e o registro assinado não muda. Não é assinatura com certificado ICP-Brasil nem PDF selado. Não se criam mais pedidos desse tipo pela tela nem pela rota de gerenciamento (`send-for-signature` retorna `410`): os antigos ficam na aba Documentos marcados "Aceite simples", os abertos ainda podem ser cancelados e os assinados continuam só para leitura.

Os **envelopes** (`sign_envelope`, migrações `0134` e `0135`, `src/lib/sign/README.md`) usam o mesmo link, com o id `env-<uuid>`: `item=assinatura:env-<uuid>`. Aparecem em **Para você** enquanto for a vez do cliente, em **Assinados** depois ("Assinado, selando" até a conclusão e "Assinado e selado" depois) e em **Do escritório** quando foram recusados, venceram ou foram cancelados. A tela de assinatura (`src/components/sign/signing-room.tsx`) desenha o PDF com pdf.js e põe sobre cada página só os campos do cliente, nas coordenadas relativas à página. A assinatura e a rubrica são digitadas (fonte cursiva Great Vibes, a mesma do PDF) ou desenhadas (PNG de até 1 MiB e 2.048 px). CPF e CNPJ têm máscara e dígito verificador, e a OAB usa o formato `123456/UF`. **Assinar** só fica ativo depois de rolar até o fim, preencher os campos obrigatórios e marcar o consentimento (`legalBr.consent`). A página manda o SHA-256 do original, que o servidor compara. Concluído o envelope, o portal baixa o PDF assinado e o certificado do destinatário em `/api/client-portal/<acesso>/envelopes/<id>/downloads/signed` e `…/recipient-certificate`. O portal lê de novo quando a aba volta a ficar visível (no máximo a cada 10 s) e, enquanto o PDF é selado, a cada 15 s.

O escritório prepara e acompanha os envelopes em `/app/office/clients/<cliente>/assinaturas/nova` e `…/assinaturas/<envelope>` (`src/components/sign/envelope-new.tsx`, `envelope-page.tsx`, `envelope-editor.tsx`, `envelope-follow.tsx`, `field-placer.tsx`), sobre as rotas `/api/sign/envelopes/**` de B3. O rascunho se salva com `PATCH` e a `version`; num 409 a página relê o rascunho e reenvia as edições locais. Os campos ficam em frações da página (`x + width <= 1`), e cada signatário tem uma cor (`--signer-1` a `--signer-6`). O cliente entra no rascunho vinculado ao acesso ativo do portal (`portalAccessId`); sem acesso ativo, assina por e-mail. A lista na aba Documentos e em "Com o cliente" do caso vem de `GET /api/sign/envelopes?clientId=…`, que traz `progress` (assinaram, recusaram) e `finalization` (estado e código do último erro do selo) de cada envelope.

"Pedir assinatura" abre `/app/office/clients/<cliente>/assinaturas/nova` (`newEnvelopeHref`) com a origem já escolhida: `caso` vindo do "⋯" do caso (`vault-case-view.tsx`) e do "+" de "Com o cliente"; `documento`, `nome` e `caso` vindos do "⋯" de um PDF do caso ou do Cofre (`usePortalSend`); `sig`, `versao` e `nome` vindos do editor de documentos da Justisia (`document-workspace.tsx`), que antes grava a tela como uma versão. O caso e o editor perguntam o cliente com `useAskSignature` (`src/components/sign/ask-signature.tsx`): um cliente no caso vai direto, vários abrem a escolha, e um documento sem caso com cliente busca entre os clientes do escritório.

Concluído o envelope, o PDF assinado e o certificado interno vão para a raiz do caso (B5a, "Arquivamento no Cofre" em `src/lib/sign/README.md`). O detalhe traz `vaultArchive`, e `envelope-follow.tsx` mostra o quadro "No Cofre": `archived` com links para `/app/vault/files/<id>`, `queued` com "Salvando no Cofre…" e nova leitura a cada 15 s, e `pending` com a escolha do caso. "Salvar no Cofre" chama `POST /api/sign/envelopes/<id>/vault` com `{ caseId }` (`fileSignEnvelopeInVault`, `src/lib/sign/vault-archive.ts`): só para envelope concluído, confere o caso com `requirePortalCase`, grava `case_id` apenas quando o arquivamento está pendente (sem caso válido), registra `sign.envelope_vault_case_chosen` na auditoria do escritório e roda o arquivamento daquele envelope. Repetir a chamada não muda o caso já válido nem duplica as cópias.

Signatários sem portal usam `/sign#<token>` (`src/components/sign/public-sign.tsx`). A página tira o token do endereço e do histórico com `history.replaceState`, guarda-o no `sessionStorage` da aba e o envia só no cabeçalho `X-Signum-Sign-Token`. Pede o código por e-mail (com Turnstile quando configurado) e depois mostra a mesma tela de assinatura. `/verify` (`src/components/sign/verify-page.tsx`) confere um PDF ou um SHA-256 em `POST /api/sign/verify`.

## Pedidos de documento

Um pedido (`portal_task`) pode pedir um arquivo ou trazer um checklist de até 20 itens (`portal_task_item`, migração `0133`), cada um com seus arquivos; o último envio conclui o pedido. O cliente fotografa com o celular ou escolhe vários arquivos. O advogado aceita ou devolve o pedido ou um item, com um motivo que o cliente lê no portal e recebe por e-mail. **Salvar no Cofre** copia um arquivo recebido para um caso do cliente, com o mesmo nome, tipo e SHA-256, uma vez só.

Pendências, arquivos e assinaturas podem ficar ligados a um caso (`case_id`), sempre um caso vinculado àquele cliente; o envio do cliente herda o caso do pedido.

## Cobranças

Em uma parcela, **Publicar cobrança no portal** libera os dados de pagamento, o saldo, o PDF e o boleto anexado; **Retirar cobrança do portal** desfaz. Só quem cadastrou o honorário publica. O cliente baixa o boleto e envia o comprovante, que o escritório confere no cadastro; o comprovante não dá baixa automática.

## No Espaço do Advogado

O Início mostra "Com clientes" quando há algo pendente (mensagens, pedidos atrasados, assinaturas esperando) ou recente; a lista de clientes mostra o estado do portal de cada um; a ficha do cliente traz o portal no topo, com "Pedir assinatura" (envelope novo) e "Pedir documento". A leitura vem de `GET /api/client-portal/overview` e `GET /api/client-portal/overview/clients`. "Assinaturas esperando" soma os aceites simples abertos e os envelopes enviados ou em andamento (itens `envelope_pending`); envelopes concluídos nos últimos dias entram como `envelope_completed`, e as duas linhas abrem a página do envelope. Envios do cliente geram o aviso `portal.file.uploaded`.

As ações feitas pela tela vão para a auditoria do escritório, e a exportação do escritório inclui as tabelas do portal e os arquivos ativos em `portal/<cliente>/`.

## Limites e segurança

Arquivos do cliente: PDF, DOCX, PNG e JPG, até 20 MB. Publicações do escritório: PDF, até 20 MB. O portal mostra os cem arquivos e cobranças mais recentes por cliente. O conteúdo dos arquivos não é executado nem levado às conversas da Justisia. Downloads usam armazenamento privado, conferem o SHA-256 e revalidam a sessão e o acesso depois de ler os bytes.

O envio de e-mail usa o mesmo transporte das outras mensagens: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_EMAIL_API_TOKEN` e `TISES_MESSAGES_FROM`. Sem remetente, o código por e-mail fica indisponível e a tela de entrada diz isso; o convite continua podendo ser copiado ou mandado pelo WhatsApp, e quem criou senha entra com ela.
