import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID,createHash } from 'node:crypto';
import { z } from 'zod';
assert.ok(process.env.DATABASE_URL,'O harness exige a base do runner isolado.');
assert.ok(process.env.K5_E2E_ISOLATED_DATABASE==='1'||process.env.CI==='true','Use somente um banco temporário de e2e e K5_E2E_ISOLATED_DATABASE=1.');
const require=createRequire(new URL('../../package.json',import.meta.url)),serverOnly=require.resolve('server-only');
require.cache[serverOnly]={id:serverOnly,filename:serverOnly,loaded:true,exports:{}} as NodeJS.Module;
const {database:db,authStore}=await import('../../src/lib/database');
const [mode,email]=process.argv.slice(2);assert.match(email,/@k5\.test$/);
const actor=await db.prepare(`SELECT m.user_id,m.office_id,s.id AS session_id FROM office_member m JOIN "user" u ON u.id=m.user_id JOIN session s ON s."userId"=u.id WHERE u.email=? AND s."expiresAt">clock_timestamp() ORDER BY s."createdAt" DESC LIMIT 1`).get<{user_id:string;office_id:string;session_id:string}>(email);assert.ok(actor);
try {
  if(mode==='seed') {
    const {upsertInstallation}=await import('../../src/lib/judicial/repositories/installations'),{upsertSourceJudgment}=await import('../../src/lib/research/catalog');
    const source=await upsertInstallation({kind:'jurisprudence_api',courtCode:`TJ${randomUUID().slice(0,6)}`,courtName:'Tribunal sintético da jornada documental',degree:'second',system:'proprietary',purpose:'jurisprudence',authKind:'none',discoveryStatus:'pilot',permissions:{query:'permitido',cache:'permitido',documents:'permitido',redistribution:'permitido',ai:'permitido'},enabled:true,allowedHosts:[],rateLimitPerMinute:1000,dailyRequestBudget:1000});
    const judgmentId=await upsertSourceJudgment(source,{sourceJudgmentId:randomUUID(),tribunal:source.courtCode,courtUnit:'Turma sintética',caseNumber:'0000001-00.2026.8.07.0001',title:'Contraponto sintético verificável',className:'Cível',rapporteur:null,decisionType:'acordao',decisionDate:'2026-10-10',sourceUpdatedAt:null,sourceUrl:null,ementa:'Atraso do voo. A ausência de prova de dano afasta indenização. Contraponto da peça sintética.',fullText:null,fullTextStatus:'unavailable'});
    console.log(JSON.stringify({installationId:source.id,tribunal:source.courtCode,judgmentId}));
  } else if(mode==='step') {
    const {processNextResearchDocumentRun}=await import('../../src/lib/application/research-document-service');
    const processed=await processNextResearchDocumentRun({model:{task:'extraction.research_questions',provider:'openai',modelId:'gpt-6-luna',apiKey:'synthetic-no-network',connectionId:'document-browser-fixture',effort:null,modelSource:'controlled-test',effortSource:'controlled-test'},planSend:async({prompt,dispatch})=>{
      await dispatch(createHash('sha256').update(prompt).digest('hex'));
      const input=z.object({sections:z.array(z.object({id:z.string(),text:z.string()}))}).parse(JSON.parse(prompt)),section=input.sections[0];assert.ok(section);
      return {object:{questions:[{wording:'O atraso do voo justifica indenização?',quotes:[{sectionId:section.id,quote:section.text}],facts:[{kind:'reported_in_piece',text:'A peça relata atraso do voo.',quoteIndexes:[0]}],proceduralContext:null,thesis:'A demora justifica indenização.',gaps:['Prova do dano não foi apresentada.'],queries:[{text:'atraso voo indenização',purpose:'main'},{text:'ausência dano atraso voo',purpose:'counterpoint'}]}]},usage:{inputTokens:20,outputTokens:10}};
    },assessmentSend:async(_key,request)=>({model:request.model,answers:Object.fromEntries(Object.entries(request.questions).map(([name,question])=>[name,question.type==='score'?{type:'score',score:3,confidence:1,probabilities:Object.fromEntries(question.criteria.map((_,i)=>[String(i),i===3?1:0]))}:{type:'choice',choice:name==='stance'?'opposes':'partial',confidence:1,probabilities:Object.fromEntries(Object.keys(question.type==='choice'?question.criteria:{}).map(choice=>[choice,choice===(name==='stance'?'opposes':'partial')?1:0]))}])),usage:{input_tokens:20,output_tokens:10}})});
    console.log(JSON.stringify({processed}));
  } else throw new Error('Modo de fixture não reconhecido.');
}finally{await(await authStore()).end();}
