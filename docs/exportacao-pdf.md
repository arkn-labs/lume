# Exportação PDF

No editor, **Exportar → Exportar PDF** salva a edição atual e baixa o PDF. **Exportar DOCX** continua disponível no mesmo menu. Um conflito de edição impede a exportação até a pessoa resolver a versão atual. O endpoint aceita `format=pdf|docx` e uma versão esperada; o padrão permanece DOCX para os consumidores existentes.

O servidor monta o DOCX com o modelo escolhido para o documento, pessoal ou do escritório, nessa ordem (a menos que a pessoa opte por omitir o timbrado/dados do escritório neste documento). LibreOffice Writer converte esse arquivo para preservar timbrado, tabelas, margens, cabeçalhos e rodapés. Fontes ausentes no servidor usam as substituições do LibreOffice; instale as fontes licenciadas do escritório se for necessária correspondência exata. A aba **Ver** mostra o PDF real quando o documento exporta com PDFcn (ou quando a pessoa seleciona PDF), e usa docx-preview para o layout Word.

Em Windows, a instalação padrão é `C:/Program Files/LibreOffice/program/soffice.exe`. Em Linux, o padrão é `soffice` no PATH. `LIBREOFFICE_PATH` permite configurar outro executável. As imagens Docker web e processadores incluem Writer e fontes Liberation/DejaVu. Não é necessário um serviço externo de conversão.

No runtime Cloudflare, o servidor autoriza a leitura e chama o processador privado por RPC. O endpoint `/convert/pdf` existe somente no container, sem rota pública no Worker. O processador limita concorrência e tamanho, usa uma pasta temporária e um perfil de conversão exclusivo, bloqueia relacionamentos externos e macros do arquivo e apaga os temporários após a operação. A sessão e o vínculo com o escritório são revalidados antes do download.

O limite de entrada é 16 MB, com timeout de 90 segundos por conversão e duas conversões simultâneas por processo. Falhas deixam o documento editável e permitem tentar novamente ou exportar DOCX.

`apps/web/tests/document-pdf.test.ts` cobre o limite de entrada (413) e o conversor ausente (503), sem LibreOffice. O CI não instala o LibreOffice, e nenhum teste faz a conversão real; ela é conferida no navegador, pela receita `document-pdf` do verify-lume.

## PDF do Lume (PDFcn)

O PDF que o agente entrega (`k5_artifacts_export_pdf`, `k5_vault_save_artifact` em PDF) e o PDF do Lume gerado pelo servidor (`engine=pdfcn`, páginas de caso) são montados por `src/lib/document-pdfcn-node.tsx` com componentes do registro [pdfcn](https://www.pdfcn.dev/docs/registry) sobre o Forme, sem LibreOffice e sem serviço externo. O pdfcn não oferece servidor MCP nem API de geração: o "MCP" da documentação dele é o do shadcn, para escolher componentes no editor. Os componentes ficam copiados em `src/components/pdf/` (veja `NOTICE.md`).

O layout inclui:

- **Cabeçalho** opcional com o nome do escritório, tomado do escritório da sessão autenticada (nunca do texto do documento). Começa desativado por padrão (documento limpo) e é controlado pela pessoa no editor/preview, na exportação/salvamento ou pelas ferramentas do Sig (`k5_artifacts_set_export_options`, `k5_artifacts_export_pdf`, `k5_vault_save_artifact`, `k5_case_pages_set_export_options`, `k5_case_pages_export`). Quando desativado ou sem nome, o cabeçalho é omitido.
- **Rodapé** fixo com o título do documento e "Página X de Y".
- **Títulos junto do texto**: um título fica na mesma página do parágrafo curto (até 700 caracteres) ou da tabela pequena (até 8 linhas) que o segue. Linhas de tabela nunca se partem.
- **Quadro de dados**: lista de itens `- **Rótulo:** valor` (dois ou mais itens, todos nesse formato) vira rótulo à esquerda e valor à direita. Qualquer outra lista continua lista.
- **Assinaturas**: uma linha só de underscores (`______________________`) com o nome logo abaixo, sem linha em branco, e o cargo ou a OAB na linha seguinte. `CONTRATANTE: Nome` põe o papel acima da linha. Assinaturas seguidas ficam duas por linha, e o parágrafo de fecho que as antecede acompanha a página delas. Uma linha divisória comum (`---` ou underscores com linha em branco depois) continua divisória.

A convenção de Markdown consta nas instruções do redator (`conversation-drafting.ts`) e nas descrições das ferramentas, para o agente escrever documentos já nesse formato.

O QR Code e os blocos de relatório do registro não são usados: não há destino estável para um QR e os documentos jurídicos não seguem esses modelos. A exportação por modelo Word (LibreOffice) acima não muda.

`apps/web/tests/document-pdfcn.test.ts` cobre o mapeamento do Markdown (sem banco) e renderiza PDFs reais para verificar cabeçalho, paginação, quadro de dados e assinaturas.
