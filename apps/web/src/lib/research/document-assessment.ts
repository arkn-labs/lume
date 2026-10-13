import type { Questions } from '@typesafe-ai/sdk';
import { researchAssessmentQuestions,composeResearchAssessment,researchAssessmentCompositionVersion } from './case-assessment-contracts';
import type { Evaluation } from '@/lib/typesafe/contracts';
import type { DocumentFit,ResearchQuestion } from './contracts';

export const documentAssessmentVersion='research-document-pt-BR-v1';
export function documentAssessmentQuestions(question:ResearchQuestion):Questions {
  const questions=researchAssessmentQuestions(!!question.thesis);
  if(!question.facts.some(fact=>fact.kind==='document_evidence'||fact.kind==='reported_in_piece'))delete questions.factual;
  if(!question.proceduralContext)delete questions.procedural;
  return questions;
}
/** Shares the case composition without manufacturing scores for unknown dimensions. Stance never changes relevance. */
export function documentAssessmentFit(question:ResearchQuestion,evaluation:Evaluation,evidence:string[]):DocumentFit {
  if(evaluation.status==='disabled')return {kind:'not_assessed',reason:'disabled'};
  if(evaluation.mode==='shadow')return {kind:'not_assessed',reason:'shadow'};
  if(evaluation.status!=='evaluated'||!evaluation.response)return {kind:'failed',reason:evaluation.status==='budget_exceeded'?'budget_exceeded':'unavailable'};
  const answers=evaluation.response.answers,adequacy=answers.adequacy;
  const limitations=[...question.gaps,...(!question.proceduralContext?['Fase e pedido não informados.']:[]),...(!question.facts.some(fact=>fact.kind==='document_evidence')?['A peça pode conter relatos ou alegações sem comprovação.']:[]),'Comparação baseada nos trechos recuperados; não confirma leitura integral.'];
  if(adequacy?.type!=='choice'||adequacy.choice==='insufficient')return {kind:'insufficient_evidence',limitations};
  const score=(name:string)=>answers[name]?.type==='score'?answers[name].score:null;
  const legal=score('legal'),factual=score('factual'),procedural=score('procedural');
  if(legal===null)return {kind:'failed',reason:'invalid_output'};
  const stance=answers.stance;
  const accepted=['supports','opposes','mixed','unrelated','insufficient'] as const;
  const stanceValue=stance?.type==='choice'?accepted.find(value=>value===stance.choice):undefined;
  return {kind:'assessed',legal,factual,procedural,composite:composeResearchAssessment(answers),adequacy:adequacy.choice==='adequate'&&factual!==null&&procedural!==null?'adequate':'partial',compositionVersion:researchAssessmentCompositionVersion,stance:question.thesis?stanceValue??'insufficient':'not_requested',reasons:[`Questão jurídica: ${legal}/4.`,...(factual===null?[]:[`Comparabilidade dos fatos: ${factual}/4.`]),...(procedural===null?[]:[`Contexto processual: ${procedural}/4.`])],evidence,limitations};
}
