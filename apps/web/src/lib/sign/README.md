# Motor de assinatura da Signum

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
  dos secrets existentes do Worker. B3 passa a identidade persistida em
  `sealIdentity`. O RPC de criação gera uma nova identidade a cada chamada.
  A criação concorrente e a rotação do registro ficam com B3.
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
autoassinado da Signum como identidade sem confiança estabelecida. A aplicação
pode confirmar a origem do artefato comparando seu SHA-256 com o registro.
