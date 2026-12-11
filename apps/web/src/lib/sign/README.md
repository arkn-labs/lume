# Motor de assinatura da Justisia

O motor preenche campos em PDF, emite certificados de conclusão e auditoria,
aplica o selo CAdES/PAdES e verifica assinaturas CMS. Também prepara revisões
incrementais para assinaturas dos signatários, coleta dados de validação
de longo prazo e gera uma miniatura JPEG da primeira página.

Execute os módulos em Node 26 no container `LumeProcessor` ou diretamente em Node
local. B3 é responsável por autenticação, persistência, custódia das revisões e
entrega dos arquivos.

## Processador de assinatura

Importe as operações de [`processor.ts`](processor.ts) em código de servidor. Na
Cloudflare, `PROCESSORS_ENABLED=true` usa `PROCESSORS.getByName('documents')`.
Se o binding estiver indisponível ou desativado, o Worker retorna
`SIGN_PROCESSOR_UNAVAILABLE`. Em Node local e nos testes, o mesmo cliente importa
o adaptador Node e usa o `ObjectStorage` do ambiente. O Vite resolve o adaptador
local para um stub no build Cloudflare. Os imports de tipos do motor são apagados.

| Operação | `POST` privado no container | Entrada e retorno |
| --- | --- | --- |
| `signFinalize` | `/sign/finalize` | `SignFinalizeInput` com `sourcePdfKey`, registros de envelope, signatários, campos e auditoria, `signingTime` em segundos Unix, destinos `outputs`, e `images`, `signedRevision` e `sealIdentity` opcionais. Retorna `generatedAt` e os três artefatos em `SignFinalizeResult`. |
| `signVerifyPdf` | `/sign/verify-pdf` | `source: { kind: 'storage', key }` ou `source: { kind: 'inline', bytes }`. O POST representa os bytes em `source.base64`. Aceita `trustStore` e `timestampTrustStore` em PEM e `at` em segundos Unix, todos opcionais. Retorna `PdfVerification`. |
| `signSealIdentity` | `/sign/seal-identity` | Corpo `{}`. Retorna `{ certificatePem, encryptedPrivateKey }`. |
| `signThumbnail` | `/sign/thumbnail` | `{ source: { key, sha256 }, outputKey }`. Grava um JPEG da primeira página e retorna a referência ao artefato. |

Cada referência de saída tem `key`, `sha256` e `byteSize`. Use chaves de
`storageKey()` geradas no servidor e autorize o acesso aos objetos antes do RPC.
O container lê e grava pelo proxy privado `k5-bindings` no bucket `VAULT`.
O PDF original usa o hash registrado no envelope. A revisão, as imagens PNG e
o PDF para miniatura usam `{ key, sha256 }`. Os campos desenhados apontam para a
respectiva imagem por `imageKey`. A finalização exige destinos distintos das
entradas e todas as chaves no mesmo escritório.

### Retentativas e limites

Fixe o `signingTime`, a identidade do selo, os registros e as chaves ao criar o
job. Aloque destinos exclusivos para cada finalização. Cada destino recebe um
recibo `.signmeta` com o SHA-256 da entrada normalizada e da configuração efetiva
do selo. Use `signOutputReceiptKey(key)` para remover o recibo junto com o
artefato na limpeza de B3. O processador recusa destinos de outra operação com
`SIGN_OUTPUT_CONFLICT` e nunca substitui um objeto em uma retentativa. Se uma
tentativa já gravou o PDF, os certificados usam o SHA-256 desse PDF, mesmo que
a TSA devolvesse um token diferente em outra chamada. B3 deve publicar os
artefatos no banco somente após a resposta completa e preservar as entradas
até o encerramento do job. Uma mudança de selo ou TSA durante uma finalização
parcial exige concluir com a configuração anterior ou alocar novos destinos.

O limite de PDF por chave é 50 MiB, compartilhado com a Pesquisa. O PDF inline
tem limite de 1 MiB. O JSON tem limite de 2.100.000 bytes. Cada PNG tem limite
de 1 MiB e 2.048 pixels por lado, com 8 MiB de imagens por envelope. O JPEG
gerado tem limite de 256 KiB. O esquema limita as coleções e os campos de texto.
O container lê o corpo em até 10 segundos e executa uma operação de assinatura
por vez, com prazo total de 90 segundos. Ao atingir o prazo, encerra a thread de
assinatura e retorna `SIGN_TIMEOUT`. O RPC do Worker tem 105 segundos para
incluir a inicialização do container. Em Node local, o prazo interrompe I/O e
impede novas gravações, mas um trecho síncrono pode adiar o retorno.

Falhas do POST retornam `{ code }`. O cliente expõe um `SignProcessorError` com
o mesmo código. `SIGN_BUSY` pede uma nova tentativa. `SIGN_SEAL_UNAVAILABLE`
indica um problema com o P12, a URL de TSA configurada ou a identidade persistida.
`SIGN_STORAGE_UNAVAILABLE` indica falha de leitura ou gravação. O relatório
operacional usa a operação e o código, sem entradas, chaves ou mensagens do
parser no Sentry.

## Envelopes e finalização

A migração [0134](../../../db/postgres/0134_sign_envelopes.sql) registra envelopes,
signatários, campos, destinatários de cópia, eventos e jobs por escritório.
O rascunho tem uma cópia do PDF e um SHA-256 próprios. Edições, envio e
cancelamento exigem a versão atual. A miniatura é gerada após a criação.
A trilha usa SHA-256 sobre JSON canônico, com o hash anterior e a sequência
por envelope. A exclusão do escritório pode remover a trilha e enfileira a
remoção dos objetos e recibos. A exportação inclui os PDFs concluídos e a trilha.

O portal usa `assinatura:env-<uuid>`. A sessão precisa corresponder ao acesso
e ao e-mail registrados no envelope. Cada cliente vê os próprios campos.
O certificado interno é exclusivo do escritório. A lista do portal devolve
`item` no formato aceito por `parsePortalLink`.

A última assinatura muda o envelope para `finalizing` e cria um job na mesma
transação. O job fixa o horário, as três chaves de destino e o ID da identidade
global ou a configuração externa. O Worker agendado e o runner local disputam
jobs com `SKIP LOCKED` e leases de três minutos. Só a lease vigente publica o
resultado. Os três hashes e tamanhos, o estado `completed` e o evento de
conclusão são gravados juntos.

`SIGN_BUSY`, `SIGN_TIMEOUT`, `SIGN_PROCESSOR_UNAVAILABLE` e
`SIGN_STORAGE_UNAVAILABLE` reentram na fila após 1, 5, 15 e 30 minutos. São
até cinco tentativas. Uma lease vencida pode ser assumida por outro runner.
Falhas de entrada, de configuração e esgotamento de tentativas encerram o
job com código consultável pelo escritório. O envelope permanece em
`finalizing` e o escritório pode cancelá-lo. Mantenha o P12 e a TSA fixos
até concluir os jobs que dependem deles. O worker também expira envelopes
enviados ou em andamento cujo prazo passou.

Depois do commit da última assinatura, a rota tenta processar o job do
envelope. No Worker, `after` usa `waitUntil` e a tarefa tem um pool próprio
de PostgreSQL. Em Node, o runner continua em segundo plano. O agendamento
tenta até seis jobs e começa cada tentativa dentro de uma janela de 45 s.
O RPC iniciado pode levar até 105 s.
`POST /api/sign/envelopes/<id>/retry` recebe a `version` atual e recoloca um
job com falha definitiva na fila com zero tentativas. O horário, o selo e os
destinos ficam fixos. A trilha e a auditoria do escritório registram a ação.
Os recibos do processador usam a trilha até a assinatura, sem os eventos
de falha e reprocessamento da fila.

## Signatários por link

Ao enviar o envelope, o serviço cria um token de 256 bits por signatário
externo. O token é a HMAC de um UUID aleatório por signatário e do escopo do
envelope, com `K5_CREDENTIALS_KEY`. O banco guarda o UUID independente e o
SHA-256 do token. Isso permite reenviar o mesmo link sem guardar o token
original. Mantenha a chave anterior no keyring durante uma rotação enquanto
houver avisos pendentes para links que dependem dela.

O serviço só libera a vez de um signatário quando todos os signatários de
ordem menor tiverem assinado. Signatários com a mesma ordem podem agir em
paralelo. Os clientes vinculados ao portal usam a sessão do portal. Os
demais recebem `/sign#<token>` no envio inicial, na liberação da vez, nos
lembretes e no aviso de vencimento. Os e-mails incluem o escritório, o título
e o prazo. O documento fica no armazenamento da Justisia.

A página `/sign` lê `location.hash` no navegador e envia o token apenas no
cabeçalho `X-Signum-Sign-Token` das chamadas a `/api/sign/public` e suas
subrotas. Um cabeçalho ausente ou malformado recebe HTTP 404 com
`{"code":"SIGN_ENVELOPE_NOT_FOUND","error":"Envelope não encontrado."}`.

O código de seis dígitos vale por 10 minutos, permite até cinco tentativas
e só pode ser usado uma vez. Um novo pedido invalida os códigos anteriores.
O banco guarda a HMAC do código com o UUID do registro. O envio e a
verificação registram `code_sent`, `code_verified` ou `code_failed` com o
IP confiável e o agente do navegador.

Ao validar o código, o servidor emite um cookie de 30 minutos protegido por
HMAC e vinculado ao escritório, envelope, signatário e hash do token. O
cookie é `HttpOnly`, `Secure`, `SameSite=Strict` e usa `Path=/api/sign/public`.
Validar outro link no mesmo navegador substitui o cookie anterior. Essa
sessão dispensa uma consulta a uma tabela de sessões. Em cada
operação, o servidor confere o cookie e a autorização no estado atual do
envelope. Vencimento, cancelamento, recusa e conclusão bloqueiam a sessão
e o link. A consulta passa a retornar apenas o estado de encerramento.

| Método e caminho | Contrato |
| --- | --- |
| `GET /api/sign/public` | Estado, título, escritório, prazo, consentimento e os campos do próprio signatário quando for sua vez. As respostas aos campos exigem o cookie. |
| `POST /api/sign/public/code` | JSON com `turnstileToken` da ação `sign-code`, exigido com Turnstile configurado. |
| `POST /api/sign/public/code/verify` | JSON com `code`, uma string de seis dígitos. A resposta bem-sucedida inclui o cookie. |
| `GET /api/sign/public/source` | PDF original, com cookie e verificação de SHA-256 antes da resposta. A página lê o corpo como `Blob`. O cabeçalho `X-Sign-Source-SHA256` fornece o digest exigido pela ação de assinatura. |
| `POST /api/sign/public/actions` | Com cookie. Recebe `signerActionInput` com `action` igual a `submit`, `sign` ou `decline`. |
| `GET, POST /api/client-portal/<acesso>/envelopes/<id>` | Sessão do portal para consultar ou enviar as mesmas ações. |
| `GET /api/client-portal/<acesso>/envelopes/<id>/downloads/<kind>` | Sessão do portal. Aceita `source`, `signed` ou `recipient-certificate`. `?inline=1` abre o original no navegador. |
| `GET /api/sign/download/<kind>?token=<token>` | Aceita `signed` e `recipient-certificate` com um token de download válido. |
| `POST /api/sign/verify` | JSON com `sha256` ou multipart com `pdf` de até 10 MiB. Usa `turnstileToken` da ação `sign-verify` se configurado. |

Em `/api/sign/verify`, um PDF retorna integridade criptográfica,
assinaturas e os bytes finais fora da área assinada. Para consulta só por
hash, `intact` é `true` se o hash coincide com um PDF assinado registrado
e `null` se não há registro. Quando há registro, a resposta inclui o título,
a data da conclusão e o tipo de selo. A resposta de um hash sem registro
omite esses dados.

Os limites reutilizam o armazenamento do Better Auth. Por IP, a leitura
do envelope admite 60 por minuto, o original 15 por minuto, e ações e
downloads 30 por minuto cada. O envio de código e a verificação pública
admitem 10 por 10 minutos cada, e a validação do código 30 por 10 minutos.
Por signatário, o envio permite um código por minuto e cinco por hora.
A conferência permite 10 tentativas por 10 minutos no signatário e cinco
em cada código. Sem IP confiável, as requisições usam um limite compartilhado.

## Entrega e lembretes

A migração [0135](../../../db/postgres/0135_sign_public_delivery.sql) guarda
os marcadores de aviso. Para cada pendência apta a assinar, o worker envia
até três lembretes, com três dias entre avisos regulares, e um aviso nas
24 horas anteriores ao vencimento. Os clientes do portal recebem
`assinatura:env-<uuid>` no e-mail.

A transação de conclusão cria uma linha de download por signatário, o
cliente do portal inclusive (desde 11/12/2026), e por destinatário de
cópia. O link vale por 30 dias a partir da conclusão e o banco registra
apenas o SHA-256 do token. O mesmo token abre o PDF assinado e o
certificado do destinatário. O e-mail do cliente do portal com acesso
ativo leva também o link do envelope no portal. O aviso de conclusão do
portal, sem links de download, só sai para envelopes concluídos antes
disso, em que o cliente do portal não tem linha de download.

Cada assinatura e cada recusa grava, na mesma transação, um aviso em
Notificações para quem criou o envelope (`sign.envelope.signed` e
`sign.envelope.declined`, `office-notices.ts`), com o título, o nome do
signatário e a contagem; o da última assinatura tem `last` e diz que o PDF
está sendo selado.

O runner registra a tentativa antes de chamar o transporte, fora da
transação. Concorrentes pulam o aviso já reservado. Se o provedor confirma
que limitou o envio, o runner libera a tentativa para um minuto depois.
Se o resultado é incerto, o runner conserva o marcador para evitar
duplicatas. Uma interrupção após a reserva pode deixar um aviso sem entrega.
O cron retoma os avisos que ainda não foram reservados.

Os caminhos de assinatura e download ficam livres de credenciais. O link
da página usa o fragmento, a API do signatário usa o cabeçalho e apenas os
links de download da conclusão usam a query. A página e as respostas da API
usam `Cache-Control: private, no-store` e `Referrer-Policy: no-referrer`.
O Sentry descarta query e fragmento das URLs. Logs e traces dos Workers
continuam ativos, com redação da query em produção e preview. O Next local
omite a rota de download dos logs de acesso.

## Arquivamento no Cofre

A migração [0136](../../../db/postgres/0136_sign_vault_archive.sql) guarda os
IDs das duas cópias no envelope. Após o commit da conclusão, o runner tenta
gravar `Título — assinado.pdf` e `Título — certificado de assinatura.pdf` na
raiz do caso vinculado ao cliente. O certificado interno usa a política de
conteúdo do Cofre para limitar a leitura ao titular do escritório.

Cada cópia confere o tamanho e SHA-256 do PDF contra o resultado do job.
O serviço de gravação do Cofre cria uma chave de armazenamento própria e
um ID determinístico para cada artefato. O ID fica no envelope na mesma
transação que cria o documento. O PDF assinado segue a fila normal de
extração e indexação do Cofre. A última cópia grava `vault_archived_at`,
`archived_to_vault` na trilha e `sign.envelope_archived_to_vault` na auditoria
do escritório.

O agendamento da Cloudflare e o worker Node retomam cópias pendentes a
partir de um minuto após a última tentativa, inclusive para envelopes
concluídos antes da migração. Uma falha registra somente um código e o
envelope permanece concluído. A retentativa continua pelas cópias que faltam.

`getSignEnvelope` devolve `vaultArchive` com `status`, `archivedAt`,
`signedDocumentId` e `certificateDocumentId` para o escritório. `queued`
é o arquivamento automático em aberto. `pending` indica que o envelope
concluído precisa de um destino escolhido na interface, pois o Cofre tem
uma Biblioteca do escritório e casos, sem uma pasta padrão por cliente.
Um caso excluído ou desvinculado também deixa o arquivamento pendente.
`archived` indica que as duas cópias foram gravadas. A leitura só oferece
IDs de documentos ainda acessíveis ao usuário.

A exportação registra os vínculos no envelope e inclui as cópias pelos
caminhos do Cofre. O purge encontra as chaves separadas pelas linhas dos
documentos, versões e jobs, e enfileira cada chave uma vez.

## Entradas e saídas

```ts
// engine/pdf-finalize
finalizeEnvelope(input: FinalizeEnvelopeInput, config: SealConfiguration):
  Promise<FinalizedEnvelopeArtifacts>

// engine/pdf-seal e engine/seal-identity
saveSealedPdf(pdf: PDFDocument, identity: SealIdentity, options: SealOptions):
  Promise<Uint8Array>
saveInstallSealedPdf(pdf: PDFDocument, purpose: SealPurpose, config: SealConfiguration):
  Promise<Uint8Array>
createSealIdentity(key: Uint8Array | CredentialKeyring): EncryptedSealIdentity
decryptSealIdentity(stored: EncryptedSealIdentity, key: Uint8Array | CredentialKeyring):
  SealIdentity
loadSealConfiguration(fallback?: { stored: EncryptedSealIdentity; key: Uint8Array | CredentialKeyring },
  env?: Readonly<Record<string, string | undefined>>): SealConfiguration

// engine/verify-cms e engine/thumbnails
verifyPdfSignatures(bytes: Uint8Array, options?: PdfVerificationOptions):
  Promise<PdfVerification>
renderPdfThumbnail(source: Uint8Array): Promise<Buffer>
```

Passe o PDF de origem, o SHA-256 registrado, os campos, as imagens PNG das
assinaturas desenhadas por chave, os signatários e os eventos de auditoria.
Datas nos registros usam segundos Unix. `finalizeEnvelope` devolve
`signedPdf`, `certificate` e `recipientCertificate`, cada um com `body` e `sha256`,
além de `generatedAt`. O certificado dos destinatários omite e-mails, IP,
agente do navegador e dados do certificado pessoal exibidos na versão interna.
Se houver uma revisão assinada pelo signatário, o chamador deve vinculá-la ao
envelope antes de fornecê-la. O motor conserva os bytes cobertos pelas assinaturas
e acrescenta dados de validação como revisão incremental.

`verifyPdfSignatures` verifica o CMS dos campos PAdES compatíveis e informa
a integridade dos bytes, a confiança no certificado e os bytes sem cobertura
ao fim do arquivo. Inclusive uma atualização que acrescente somente dados de
validação pode deixar um sufixo sem cobertura. Compare também o SHA-256 com o
artefato registrado. `trustStore` e `timestampTrustStore` recebem listas de
certificados de AC em PEM ou DER, selecionados para a finalidade correspondente.
A verificação da cadeia da assinatura usa `now`. A verificação do carimbo de
documento usa a data contida no token. A presença de um carimbo de assinatura
criptograficamente válido é informada separadamente. A consulta de revogação
pertence à coleta LTV. A versão `br-2026-v1` do texto de referência e do
consentimento fica em [legal-br.ts](engine/legal-br.ts).

## Configuração

- Gere uma vez com `signSealIdentity` e persista o PEM público e o
  `encryptedPrivateKey` resultante, com um único selo ativo. O blob é compatível
  com `encryptCredential` e `decryptCredential` do K5. O chamador pode montar o
  keyring com `K5_CREDENTIALS_KEY`, `K5_CREDENTIALS_NEXT_KEY` e
  `K5_CREDENTIALS_PREVIOUS_KEYS`. O `LumeProcessor` injeta esse keyring a partir
  dos secrets existentes do Worker. O job passa a identidade persistida em
  `sealIdentity`. O RPC gera uma nova identidade a cada chamada. A restrição de
  selo ativo define qual delas é persistida quando há chamadas concorrentes.
- `SIGN_SEAL_P12_BASE64` e `SIGN_SEAL_P12_PASSWORD` selecionam um PKCS#12 RSA
  externo, com o certificado e a cadeia disponível no arquivo. Sem P12,
  `loadSealConfiguration` abre a identidade autoassinada persistida.
- `SIGN_SEAL_TIMESTAMP_URL` seleciona uma TSA RFC 3161. Sem TSA ou se a
  solicitação falhar, o selo fica em PAdES-B-B. Com TSA, o motor tenta incorporar
  os dados disponíveis de validação e um carimbo de arquivo. As consultas de
  TSA, OCSP e CRL usam o mesmo controle de endereços e redirecionamentos.
- Na Cloudflare, configure as três variáveis `SIGN_SEAL_*` como secrets do Worker.
  `LumeProcessor.envVars` repassa as variáveis definidas ao container. Em Node
  local, use as mesmas variáveis de ambiente. O RPC não transporta o P12 nem
  sua senha.
- Para os provedores opcionais, os construtores recebem configuração e segredo
  do chamador. O adaptador de ambiente aceita `SIGNING_PROVIDER` (`csc` ou
  `eideasy`), `CSC_API_URL`, `CSC_OAUTH_URL`, `CSC_CLIENT_ID`, `CSC_CLIENT_SECRET`,
  `CSC_PROVIDER_NAME`, `EIDEASY_API_URL`, `EIDEASY_CLIENT_ID` e `EIDEASY_SECRET`.
  Use a mesma lista de ACs na seleção CSC e na validação do CMS recebido.

O selo de lançamento permite conferir a integridade do arquivo. Leitores que
confiem apenas nas suas autoridades conhecidas apresentarão o certificado
autoassinado da Justisia como identidade sem confiança estabelecida. A aplicação
pode confirmar a origem do artefato comparando seu SHA-256 com o registro.
