import { mapContentResult } from './content-result';
import { createHash } from 'node:crypto';

export type SourceChunk = {
  id: string; documentId?: string; text: string; sourceLabel: string;
  sourceType?: 'vault' | 'research'; researchReferenceId?: string; materialVersionId?: string;
  judgmentId?: string; researchChunkId?: string;
};
export type CitationCandidate = {
  id: string; text: string; sourceLabel: string; documentId?: string;
  sourceType?: 'vault' | 'research'; researchReferenceId?: string; materialVersionId?: string;
  judgmentId?: string; researchChunkId?: string;
};

const legalPattern = /\b(?:jurisprud[eê]ncia|s[uú]mula|ac[oó]rd[aã]o|precedente|STF|STJ|TJ[A-Z]{2}|TRF\s*\d?|art(?:igo)?\.?\s*\d|lei\s*(?:n[º°o.]*)?\s*\d|decreto\s*\d|CPC|CPP|CLT|c[oó]digo\s+(?:civil|penal)|constitui[çc][aã]o)/i;
export function citationCandidates(chunks: SourceChunk[]): CitationCandidate[] {
  return chunks.flatMap(chunk => chunk.text.split(/\n+/).filter(line =>
    line.trim().length > 0 && (chunk.sourceType === 'research' || legalPattern.test(line))).map(text => mapContentResult({
    id: createHash('sha256').update(`${chunk.id}\0${text}`).digest('hex'), text: text.trim(), sourceLabel: chunk.sourceLabel,
    documentId: chunk.documentId, sourceType: chunk.sourceType,
    researchReferenceId: chunk.researchReferenceId, materialVersionId: chunk.materialVersionId,
    judgmentId: chunk.judgmentId, researchChunkId: chunk.researchChunkId,
  }, chunk))).filter(c => c.text.length > 0);
}

export function normalizeEvidence(text: string) { return text.normalize('NFKC').replace(/\s+/g, ' ').trim().toLocaleLowerCase('pt-BR'); }
export function quoteIsPresent(quote: string, source: string) {
  return quote.trim().length >= 12 && normalizeEvidence(source).includes(normalizeEvidence(quote));
}

export const groundedInstructions = `Você é a Justisia, a agente jurídica do escritório. Responda em português brasileiro.
Você decide o conteúdo, a estrutura e os recursos necessários para atender ao pedido. Use as preferências e os materiais disponíveis como contexto.`;
