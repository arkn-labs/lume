import { apiError, apiPersonalWorkspace } from '@/lib/workspace-api';
import { exportPdfcn } from '@/lib/document-pdfcn';
import { officePdfBranding } from '@/lib/office-profile';

export const runtime = 'nodejs';

const sample = `# Contrato de prestação de serviços advocatícios

Pelo presente instrumento, as partes abaixo qualificadas ajustam a prestação de serviços advocatícios, nos termos das cláusulas a seguir.

## Partes

- **Contratante:** Maria da Silva, brasileira, empresária
- **Contratado:** o escritório, por seus advogados
- **Objeto:** Ação de cobrança, do ajuizamento ao trânsito em julgado

## Honorários

| Parcela | Vencimento | Valor |
| :-- | :-- | --: |
| Entrada | 10/01/2027 | R$ 3.000,00 |
| 2ª parcela | 10/02/2027 | R$ 3.000,00 |
| Êxito | No recebimento | 20% do proveito |

## Disposições gerais

O contratante fornecerá os documentos necessários no prazo de dez dias. As despesas processuais correm por sua conta e serão comprovadas pelo escritório.

Este documento é um exemplo para conferir a marca do escritório nos PDFs.

____
Maria da Silva
Contratante

____
Advogado responsável
OAB/UF 00.000
`;

/** A sample document in the session office's brand, so the person sees a real page before using it. */
export async function GET(request: Request) {
  try {
    const { office } = await apiPersonalWorkspace(request);
    const branding = await officePdfBranding(office.officeId);
    const bytes = await exportPdfcn({ title: 'Exemplo da marca', content: sample, officeName: branding?.officeName ?? null, branding });
    return new Response(new Uint8Array(bytes), { headers: {
      'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="exemplo-da-marca.pdf"',
      'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    } });
  } catch (error) { return apiError(error); }
}
