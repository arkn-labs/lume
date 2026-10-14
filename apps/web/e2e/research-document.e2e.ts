import { spawn } from 'node:child_process';
import { expect } from 'e2e';
import { test,overflowsHorizontally } from './support/fixtures';
import { ApiSession,uniqueAccount } from './support/accounts';
import { signInWithSession } from './support/sign-in';

async function fixture(mode:'seed'|'step',email:string):Promise<string> {
  return new Promise((resolve,reject)=>{const child=spawn(process.execPath,['--import','tsx','e2e/support/research-document-fixture.mts',mode,email],{windowsHide:true,env:process.env});let output='',error='';child.stdout.on('data',chunk=>{output+=chunk;});child.stderr.on('data',chunk=>{error+=chunk;});child.once('error',reject);child.once('exit',code=>code===0?resolve(output):reject(new Error(error)));});
}
test('peça revisada busca no mesmo histórico, reabre e copia a versão fixa em desktop e celular',async({app,screen,browser,sql})=>{
  const account=uniqueAccount('Peça jurisprudência'),api=await new ApiSession(app.baseUrl!).signIn(account);
  const title='Peça sintética da jornada documental';
  await api.json('/api/artifacts',{json:{title,content:'O passageiro relata atraso do voo e pede indenização. A prova do dano será apresentada.'}});
  const seeded=JSON.parse(await fixture('seed',account.email)) as {tribunal:string};
  await signInWithSession({app,screen,browser},api);await app.open('/app/research?mode=jurisprudence');
  await screen.getByRole('button','Por documento',{exact:true}).tap();await screen.getByRole('button',new RegExp(title)).tap();
  await screen.getByRole('checkbox',seeded.tribunal,{exact:true}).check();
  await screen.getByRole('button','Preparar questões',{exact:true}).tap();await expect(screen.getByRole('status').filter({hasText:'Preparando questões'})).toBeVisible();
  await fixture('step',account.email);await screen.getByRole('button','Atualizar estado',{exact:true}).tap();
  await expect(screen.getByLabel('Questão jurídica',{exact:true})).toHaveValue('O atraso do voo justifica indenização?');
  await screen.getByLabel('Questão jurídica',{exact:true}).fill('O atraso do voo exige prova do dano para indenizar?');
  await screen.getByRole('button','Buscar com estas questões',{exact:true}).press('Enter');await fixture('step',account.email);await fixture('step',account.email);await screen.getByRole('button','Atualizar estado',{exact:true}).tap();
  await expect(screen.getByRole('link','Contraponto sintético verificável',{exact:true})).toBeVisible();
  await app.screenshot('documento-resultados-desktop');
  const records=await sql<{id:string;kind:string}>(`SELECT s.id,s.kind FROM research_search s JOIN "user" u ON u.id=s.user_id WHERE u.email=$1`,[account.email]);expect(records.length).toBe(1);expect(records[0].kind).toBe('document');
  const before=await sql<{n:number}>('SELECT COUNT(*)::int AS n FROM ai_usage WHERE user_id=(SELECT id FROM "user" WHERE email=$1)',[account.email]);expect(before[0].n).toBe(1);
  await browser.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(text:string)=>{sessionStorage.setItem('document-copy-test',text);}}});return null;});
  await screen.getByRole('button','Copiar ementa com citação',{exact:true}).tap();expect(await browser.evaluate(()=>sessionStorage.getItem('document-copy-test'))).toContain('ausência de prova de dano');
  await app.open('/app/research');await screen.getByRole('link',new RegExp(title)).press('Enter');await expect(screen.getByRole('link','Contraponto sintético verificável',{exact:true})).toBeVisible();
  await browser.setViewport({width:390,height:844});expect(await browser.evaluate(overflowsHorizontally)).toBe(false);await expect(screen.getByRole('button','Copiar ementa com citação',{exact:true})).toBeVisible();
  await app.screenshot('documento-resultados-mobile');
  const after=await sql<{n:number}>('SELECT COUNT(*)::int AS n FROM ai_usage WHERE user_id=(SELECT id FROM "user" WHERE email=$1)',[account.email]);expect(after[0].n).toBe(before[0].n);
});
