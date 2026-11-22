# Origem do motor

Base `1df503d` do fork `arkn-labs/signum-sign`, versão 0.3.0 de SignuDoc,
© 2026 Nyllon Software. A licença MIT está em [LICENSE-SignuDoc](LICENSE-SignuDoc).
As dependências de PDF do fork partiam de `pdf-lib` 1.17.1 e `pdfjs-dist` 5.5.207.
O port usa `pdf-lib` 1.17.1 e `pdfjs-dist` 6.3.289 já instalados no K5.

O sufixo `.ts` dos imports internos espelhados foi omitido para seguir a
configuração TypeScript do K5.

| Origem na SignuDoc | Arquivo em `engine/` | Alterações da Signum |
| --- | --- | --- |
| `src/lib/services/pdf-finalize.ts` | `pdf-finalize.ts` | Recebe bytes, imagens e registros simples. Devolve artefatos e hashes em memória. Certificados e manifestações em pt-BR, horários em UTC e Brasília, trilha a partir de eventos fornecidos, URL opcional de conferência (`/verify`) e dados pessoais do certificado apenas na versão interna. Retirada da lógica Part 11, configuração do selo por argumento e verificação da revisão final recebida. |
| `src/lib/services/pdf-seal.ts` | `pdf-seal.ts` | Metadados de selo em pt-BR com codificação Unicode. Valida correspondência da chave RSA, usa o fetch protegido para TSA e confere assinatura, vínculo do certificado, nonce e digest do token. |
| `src/lib/services/pdf-ltv.ts` | `pdf-ltv.ts` | Mantém OCSP, CRL, AIA e guarda de rede com DNS fixado à conexão. Lê políticas, extensões de cadeia e CPF/CNPJ nos `otherName` ICP-Brasil. Rejeita URLs com credenciais. |
| `src/lib/services/pdf-incremental.ts` | `pdf-incremental.ts` | Preserva revisões incrementais e DSS. Localiza o nome do carimbo de arquivo e valida limites básicos ao localizar intervalos. |
| `src/lib/services/pdf-revision.ts` | `pdf-revision.ts` | Usa o mapa de imagens e os tipos locais. Identifica campos e erros de página em pt-BR. |
| `src/lib/services/pdf-fonts.ts` | `pdf-fonts.ts` | Resolve fontes a partir do módulo e o WASM via resolução de pacotes Node. Mantém HarfBuzz para recortar fontes com subconjuntos compatíveis com os leitores. Fontes e pacotes são resolvidos a partir de `apps/web` por `app-root.ts` (novo na Signum), não de `import.meta.url`, que o Next.js reescreve e o Turbopack lê como import de asset. Sem o fallback CJK do upstream (decisão de 21/11/2026): a cobertura é latino, grego e cirílico, e chinês, japonês, coreano e outras escritas sem suporte usam o caractere de substituição. |
| `src/lib/services/signer-cms.ts` | `signer-cms.ts` | Distingue assinatura válida de cadeia confiável. Reconhece políticas ICP-Brasil e mantém QcStatements. Valida o CMS de carimbo e devolve também CPF/CNPJ quando presentes no certificado. |
| `src/lib/services/der.ts` | `der.ts` | Espelho sem alteração. |
| `src/lib/services/seal-identity.ts` | `seal-identity.ts` | Usa o formato cifrado do K5, devolve a identidade ao chamador e lê P12 e TSA da configuração. Removidos cache global, integração de storage e gestão de banco da SignuDoc. |
| `src/lib/services/signing-providers.ts` | `signing-providers.ts` | Adaptador de ambiente local e credenciais injetáveis. Seleção CSC qualificada exige cadeia configurada. Chamadas com credenciais recusam redirecionamentos HTTP. |
| `src/lib/services/thumbnails.ts` e `src/lib/pdf-thumbnail.ts` | `thumbnails.ts` | Mantém a validação JPEG e o ETag. Renderiza a primeira página a partir de bytes com PDF.js 6 e canvas Node, com recursos locais. As funções de upload, URL e fila de navegador ficam no upstream. |
| `src/lib/utils/pdf-coords.ts` | `pdf-coords.ts` | Dimensões da página com tipo estrutural local. |
| `src/lib/utils/canonical-json.ts` | `canonical-json.ts` | Espelho sem alteração. |

`certificate-trust.ts` e `verify-cms.ts` são novos. A SignuDoc verificava o
arquivo por consulta ao SHA-256 no banco em `src/lib/verify.ts`. O guardião
das consultas de validação está em `pdf-ltv.ts` no commit-base. `types.ts` e
`legal-br.ts` isolam contratos de dados e texto de referência da Signum.

## Fontes

Os arquivos de `src/assets/fonts/` foram copiados para
[apps/web/assets/sign-fonts](../../../assets/sign-fonts/), exceto o Noto Sans
CJK JP (13.870.100 bytes), retirado em 21/11/2026 para não pesar no
repositório e na imagem do container. As licenças OFL 1.1 e a origem de cada fonte estão nos
[avisos de terceiros](THIRD_PARTY_NOTICES.md).

## Atualizações

1. Compare a base acima com o commit desejado do upstream usando
   `git diff 1df503d <commit> -- <caminho-na-SignuDoc>` no clone da SignuDoc.
2. Aplique e revise os trechos nos arquivos correspondentes. Confira as
   interfaces de bytes, confiança, proteção de rede e a redação em pt-BR.
3. Valide os PDFs e a suíte portada. Atualize o commit-base, as dependências
   e os avisos de licença pertinentes.
