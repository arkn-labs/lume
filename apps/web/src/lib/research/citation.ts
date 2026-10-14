import { resultCitationSnapshotSchema, type JudgmentSummary, type ResultCitationSnapshot,type ResearchResult } from './contracts';

export function safeResearchSnippet(text:string,query:string,reference='ementa'):ResultCitationSnapshot['snippet'] {
  const terms=query.match(/[\p{L}\p{N}]{2,}/gu)??[];
  const first=terms.map(term=>text.toLocaleLowerCase('pt-BR').indexOf(term.toLocaleLowerCase('pt-BR'))).filter(index=>index>=0).sort((a,b)=>a-b)[0]??0;
  const start=Math.max(0,first-120),excerpt=text.slice(start,start+700);
  const ranges:Array<{utf16Start:number;utf16End:number}>=[];
  for(const term of terms) {
    const escaped=term.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
    for(const match of excerpt.matchAll(new RegExp(escaped,'giu')))ranges.push({utf16Start:match.index,utf16End:match.index+match[0].length});
  }
  ranges.sort((a,b)=>a.utf16Start-b.utf16Start);
  const highlights:typeof ranges=[];
  for(const range of ranges){const previous=highlights.at(-1);if(previous&&range.utf16Start<=previous.utf16End)previous.utf16End=Math.max(previous.utf16End,range.utf16End);else highlights.push({...range});}
  return {text:excerpt,reference,highlights};
}
export function unavailableResearchResult(result:Pick<ResearchResult,'id'|'resultId'|'position'|'origin'|'questionIds'>,kind:'unavailable'|'restricted'):ResearchResult {
  return {id:result.id,resultId:result.resultId,position:result.position,origin:result.origin,questionIds:result.questionIds,installationId:'',sourceJudgmentId:'',tribunal:'',courtUnit:null,caseNumber:null,title:'Julgado indisponível',decisionDate:null,sourceUrl:null,sourceStatus:'restricted',ementa:null,ementaVersionId:null,fullTextStatus:'restricted',fullTextVersionId:null,fit:{kind:'failed',reason:'unavailable'},availability:{kind,reason:kind==='restricted'?'Este material não está admitido para envio à IA. Consulte a pesquisa na interface.':'A versão fixada ficou indisponível. O resultado foi conservado sem substituir seu texto ou citação.'}};
}

export function formatResearchCitation(snapshot:ResultCitationSnapshot):string {
  const c=snapshot.citation;
  return [c.tribunal,c.courtUnit,c.caseNumber,c.title,c.decisionDate?`julgamento em ${c.decisionDate}`:null,c.judicialPublicationDate?`publicação judicial em ${c.judicialPublicationDate}`:null,c.sourceUrl].filter(Boolean).join(' · ');
}
export function copyResearchEmenta(snapshot:ResultCitationSnapshot):string {
  return [snapshot.ementa,formatResearchCitation(snapshot),snapshot.identity!=='consistent'?'Identidade pendente de conferência.':null].filter(Boolean).join('\n\n');
}
export function projectResearchSnapshot(summary:JudgmentSummary,snapshot:ResultCitationSnapshot):JudgmentSummary {
  const c=snapshot.citation;
  return {...summary,tribunal:c.tribunal,courtUnit:c.courtUnit,caseNumber:c.caseNumber,title:c.title,decisionDate:c.decisionDate,sourceUrl:c.sourceUrl,decisionType:c.decisionType,judicialPublicationDate:c.judicialPublicationDate,ementa:snapshot.snippet.text||null,ementaVersionId:snapshot.coverage==='ementa'?snapshot.materialVersionId:null,fullTextVersionId:snapshot.coverage==='full_text_excerpt'?snapshot.materialVersionId:summary.fullTextVersionId,snapshot:resultCitationSnapshotSchema.parse(snapshot)};
}
