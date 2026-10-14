# Implementação da jurisprudência

As etapas 1–3 do desenho escolhido estão integradas e verificadas no código desta branch. Após as correções de revisão, a suíte completa passou com 1.146 testes, junto com lint, typecheck e build. Os três e2e afetados passaram na integração inicial; o e2e documental foi repetido nesta revisão e passou em desktop e 390 px. Fontes externas documentais, DOC legado, anexos de conversa e expansão nacional continuam na etapa 4.

## Contratos e pesquisa direta

- [Contratos compartilhados](../../apps/web/src/lib/research/contracts.ts) definem tema, identificador e documento, critérios, períodos civis, estados, revisões e evidências. Capacidades, UI, agente e WebMCP importam esses schemas. O formato temático antigo continua decodificável.
- [Recuperação](../../apps/web/src/lib/research/retrieval.ts) aplica tribunais múltiplos, categoria conhecida/desconhecida, instalação, datas inclusivas de julgamento e ordem antes do limite. Identificadores têm lookup próprio e não passam por FTS quando ausentes. Um processo pode corresponder a várias decisões.
- A [migração 0099](../../apps/web/db/postgres/0099_research_document.sql) acrescenta aliases com proveniência, tipos documentados e snapshots. O STJ conserva processo e registro nativos, distingue espelho de documento e usa o dataset como proveniência do tipo. Publicação judicial vem de metadados judiciais, nunca do timestamp de publicação no acervo.
- [Citação e snippets](../../apps/web/src/lib/research/citation.ts) usam texto e metadados da versão fixada. O leitor, histórico e cópia conservam essa versão. Metadados incompletos recebem conferência pendente; histórico antigo sem snapshot continua explicitamente legado. Material indisponível vira placeholder na posição salva, sem substituição por uma versão atual.
- O catálogo deriva das instalações aptas e dos materiais presentes. A consulta externa já existente por tema permanece opcional. Critérios globais que o adaptador externo não aplica são recusados e cobertura por página é declarada; não foi implementado um novo recuperador externo documental.

## Operação documental privada

O [serviço documental](../../apps/web/src/lib/application/research-document-service.ts) possui uma pesquisa pessoal, seu snapshot, revisões e checkpoints. A captura usa PDF/DOCX do Cofre ou texto salvo do editor. O Cofre continua dono de bytes, upload, extração e OCR. A UI reutiliza seu uploader e informa que novos arquivos ficam na Biblioteca; outros destinos e acessos são escolhidos no Cofre.

Captura, versão atual, extração correspondente, ACL e políticas são conferidas na mesma transação. Referências e trechos são conferidos no servidor. São admitidos até 10 MiB, 60 mil caracteres e 100 páginas quando a unidade página é conhecida. Parágrafos do editor/DOCX não viram páginas inventadas. Não há truncamento escondido. O snapshot conserva recorte, seções omitidas, digest e obrigações da fonte. Uma alteração posterior não troca o texto capturado.

O planejamento resolve a tarefa configurável `extraction.research_questions`. O modelo propõe questões, relatos/evidências e lacunas. Identidades e offsets são atribuídos pelo servidor a trechos literais verificados. Trecho repetido exige offset conferido; sem uma ocorrência determinada, a proposta é recusada. Falta de modelo, saldo, texto, arquivo válido ou recorte recebe estado próprio.

Buscar com estas questões grava a revisão imutável e inicia recuperação numa ação. A revisão compara a versão esperada e a chave de idempotência. Um período relativo sem alteração conserva as datas da revisão mostrada. Novos critérios produzem outra revisão e preservam os resultados anteriores. A UI permite revisar uma pesquisa concluída e reabrir revisões anteriores como histórico.

O executor Node reclama trabalho com `SKIP LOCKED`, lease, fence e geração. A entrada de processamento tem restrição mecânica de importação nos adaptadores. Cancelar avança a geração antes do abort e não cancela a extração compartilhada. Leitura usa sessão e ACL atuais; tentativa em execução usa a sessão original. Retomada explícita registra nova autoridade. Despacho sem conclusão comprovada fica interrompido e não é redisparado automaticamente.

## Recuperação e comparação

São até três questões, duas consultas por questão, seis consultas, vinte hits por consulta e sessenta candidatos deduplicados por decisão. Consultas principais e de contraponto/distinção conservam origem, ranks, critérios e cobertura. A união intercala consultas e questões em rodadas determinísticas. Não são criadas pesquisas temáticas ocultas.

Até trinta candidatos entram na comparação. Cada questão associada recebe uma comparação própria, com até três trechos públicos localizados. [TypeSafe documental](../../apps/web/src/lib/research/document-assessment.ts) reutiliza perguntas e composição puras existentes com versão de documento, sem fabricar um caso/perfil. Fatos ou fase desconhecidos continuam sem nota. Posição sobre cada tese fica separada da relevância. Motivos são rótulos de dimensões e links a evidências conferidas, sem uma chamada generativa adicional.

Off e shadow conservam a recuperação sem aplicar notas ou reordenar por comparação. Falha, limite central ou fonte sem permissão de IA preservam candidatos sem recomendação afirmativa. Na interface, conteúdo público admitido para leitura continua disponível. Agente/WebMCP recebem placeholders sem texto, citação ou motivos de materiais que não podem ser enviados à IA. Guards de conteúdo continuam no caminho do provedor.

Os resultados e o estado terminal, inclusive parcial/motivo, são salvos por revisão. Paginação usa o pool salvo; reabrir, paginar e copiar não chamam IA. Mais recentes ordena por data entre os candidatos recuperados, sem prometer um ranking global do tribunal. Adicionar ao caso continua exigindo a avaliação atual e correspondente à versão e ao perfil, inclusive quando há bypass explícito de status.

## Conclusão paga

[generateStructured](../../apps/web/src/lib/ai-runtime.ts) tem completion opt-in. A tentativa persiste UUID estável, input digest, configuração e autoridade antes do despacho. O transporte permite um único dispatch, com retries automáticos desabilitados para esta operação. Schema/evidências são validados antes da conclusão.

Checkpoint, recibo, `ai_usage` e débito comprometem na mesma transação de ACL, sessão, geração e fence. O recibo é reconciliado antes de repetir um commit local; output incompatível conflita. Um commit ambíguo não registra um segundo failed usage nem chama o modelo novamente. Resposta recusada por cancelamento/fence não publica conteúdo privado e conserva a política de uso failed sem débito de sucesso.

O client [TypeSafe](../../apps/web/src/lib/typesafe/client.ts) coordena resposta/checkpoint com a atualização final de `typesafe_evaluation`. Mantém orçamento e reservas centrais separados dos créditos do escritório. Cada unidade mede os bytes do pedido e respeita os limites existentes do client.

## Evidências e validação

| Verificação | Estado nesta atualização |
| --- | --- |
| Pesquisa/core/capabilities/case/STJ e créditos existentes | PASS, 59 testes, executados pelo coordenador |
| Documental, HTTP e canvas | PASS, 63/63 na rodada integrada; após acrescentar o caso de autorização, PASS 35/35 documentais/HTTP (32 + 3). Os 29 testes do controlador passaram na suíte completa |
| Compatibilidade e privacidade do catálogo | PASS, 5/5 de capabilities e 14/14 de catálogo/derivações após as correções |
| Typecheck | PASS após encerrar a instância de navegador, no código final |
| Lint | PASS, zero erros; um warning preexistente em `judicial/connectors/transport.ts`. Usado heap Node de 8 GiB após esgotar o limite padrão |
| Build | PASS com Turbopack, setup prévio no banco temporário e ambiente isolado. Avisos de tracing em storage preexistente |
| Suíte completa | PASS, 1.146/1.146 após as correções de revisão, incluindo os sete novos testes. A rodada anterior passou com 1.138 testes, antes da correção de autorização de páginas de caso |
| E2e desktop/390 px | PASS, 3/3 na integração inicial: documental, troca de caso durante resposta atrasada e aprovação/perfil restrito. Após a revisão, PASS 1/1 no e2e documental, repetido sem cache |

A [suíte documental](../../apps/web/tests/research-document.test.ts) usa PostgreSQL real isolado, Cofre/extrator reais, PDF e DOCX sintéticos e transporte de IA controlado. Cobre privacidade, versões, recorte, sessão, revisão, páginas, quotes, off/shadow/enabled, orçamento, cancelamento, workers concorrentes, fence, despacho incerto, reconciliação de commit e recibo incompatível. Não usa provedor pago.

A [suíte HTTP](../../apps/web/tests/research-document-http.test.ts) usa cadastro e sessão reais do Better Auth. Confere origem dos POST privados, isolamento entre autores, revogação da sessão e leitura humana de fontes sem permissão de IA com projeção redigida no WebMCP. As rotas humanas passam pelo adaptador de capabilities com `private, no-store`; o endpoint WebMCP mantém sua invocação e aprovações.

A revisão do e2e identificou uma corrida de restauração do canvas: duas URLs ainda desconhecidas da mesma vista podiam competir com identidades temporárias diferentes. O [controlador](../../apps/web/src/lib/lume-workspace.ts) passou a usar a identidade estrutural do módulo desde o início da resolução. Um [teste de concorrência](../../apps/web/tests/lume-workspace.test.ts) cobre o histórico aberto enquanto a restauração anterior termina. A identidade continua conservando um único canvas de Jurisprudência.

A [jornada e2e](../../apps/web/e2e/research-document.e2e.ts) cria a peça por API pública, inicia/revisa/confirma pela UI, executa o worker real com transporte controlado, reabre o histórico por teclado e confere cópia/mobile. Seu [harness](../../apps/web/e2e/support/research-document-fixture.mts) exige banco temporário do runner com `K5_E2E_ISOLATED_DATABASE=1` ou CI. O seed é somente de corpus público sintético; não injeta estados review/ready ou resultados privados para provar o fluxo. O TypeSafe desabilitado da instância conserva candidatos sem nota; modos e orçamento têm cobertura na suíte documental.

Comandos executados, da raiz:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm --filter @k5/web exec e2e run e2e/research-document.e2e.ts
```

A primeira falha de compatibilidade veio da busca temática antiga: a chave reutilizada com outro pedido voltou a responder `CONFLICT`. Os outros dois testes ainda exigiam falha integral quando uma versão se tornava indisponível. Agora conferem o placeholder na posição salva e a ausência de texto, citação e observações daquele material; os guards de envio à IA e de derivação privada continuam cobertos.

A rodada seguinte identificou fixtures antigas nas entradas WebMCP e na citação de um material sem metadados históricos. A tabela de entradas recebeu as novas capacidades. O cenário de citação passou a gravar metadados e SHA-256 reais da versão, conservando sua expectativa e o teste de revogação. Os 31 testes dos dois arquivos passaram, seguidos da suíte completa verde. Não foi introduzido fallback de metadados atuais para inventar uma citação histórica.

A conferência final reproduziu um erro que diferenciava a versão de uma página de caso antes de autorizar sua leitura. A observação autorizada agora precede a conferência da versão. O teste novo exige a mesma recusa para uma pessoa sem acesso, tanto com a versão correta quanto com outra; o dono continua recebendo conflito quando escolhe versão antiga.

O e2e usa somente banco descartável. Os testes existentes também recebem a chave de criptografia criada para a instância. Nenhum provedor de IA pago foi chamado pelo fluxo sob teste. O Muse revisou as fronteiras de privacidade, snapshots, conclusão paga, revisões e rotas humanas; a última rodada fechou o bloqueio da rota humana. A conferência manual reabriu o histórico, verificou teclado/erro de identificador e copiou pela área de transferência real em 390 px, sem overflow horizontal.

Capturas do corpus sintético: [desktop](evidencias/documento-desktop.png) e [celular](evidencias/documento-mobile.png). Elas demonstram a interface e persistência desse cenário, sem qualificar corpus ou modelo de produção.

As quatro instâncias usadas na verificação/build, seus processos, bancos e arquivos temporários com segredos foram removidos por `verify-lume down`. O arquivo gerado `next-env.d.ts` e o service worker foram restaurados ao estado anterior. Os bancos separados das suítes foram removidos por seus runners, inclusive nas rodadas que falharam. Nenhum processo, banco ou artefato preexistente foi apagado.

A revisão automática recusou as remoções restantes com a mensagem literal `blocked by policy`, sem motivo adicional. Não houve tentativa de contornar a recusa por outro programa. Permanecem fora do Git os diretórios `.next-research-qa`, `.next-agent-verify`, `.next-verify`, `.e2e/verify/20261013T191147-48aef3`, `.e2e/verify/20261013T193059-6ae213`, o diretório vazio `.e2e/verify/20261013T204854-1342b3`, o cache temporário `lume-juris-turbo-20261013` e três screenshots do navegador sob `.t3/userdata/browser-artifacts`. As duas capturas acima são evidências deliberadamente conservadas na documentação. Atributos Git preservam os bytes das capturas REA; 49 arquivos no índice foram comparados ao original por SHA-256, sem divergência.

## Correções após revisão

A revisão posterior confirmou os sete grupos de comentários. A paginação documental agora valida o estado e exige uma revisão pronta ou parcial antes de carregar o pool e salvar páginas. O upsert conserva tipo, tipo nativo, versão do mapeamento e publicação judicial quando a coleta omite esses campos. A composição compartilhada foi versionada e renormaliza os pesos das dimensões disponíveis; a avaliação documental conserva notas desconhecidas como `null` e registra adequação parcial.

O caminho de completion do TypeSafe classifica 401/403 como falha de credencial e aplica o registro operacional, os contadores e o circuito às falhas elegíveis. Cancelamento, mudança de configuração, recusa de transporte e `invalid_response` explícito ficam fora dessa contabilização. O histórico usa uma consulta limitada a cem resumos, conta as páginas da revisão atual e conserva as verificações de fonte e política por item, sem carregar pools ou materiais. A síntese e os documentos da Jusfy distinguem a investigação histórica da implementação posterior.

Sete novos testes passaram na suíte completa de 1.146 testes. Lint completo e direcionado, typecheck após encerrar a instância, setup e build isolados também passaram. O e2e documental repetiu preparação, revisão, pesquisa, histórico e cópia em desktop e 390 px. Foram conferidos 19 documentos, 226 links locais e 13 JSONs, sem erros. A CLI CodeRabbit não estava disponível no ambiente e sua revisão opcional não foi executada. A remoção dos artefatos desta rodada em `.e2e/verify/20261013T231354-b36b44` também foi recusada com `blocked by policy`; o banco, os processos e os segredos da instância foram removidos.

## Limites de liberação

O corpus sintético testa contratos e concorrência, não qualidade jurídica ou cobertura nacional. Produção, fontes ativas, modelos ativos e corpus anotado real não foram auditados. A liberação de classificação depende da avaliação prevista em [validação](validacao.md). Originais ficam no Cofre; derivados privados seguem o histórico pessoal e seus cascades, sem segunda cópia do arquivo em storage público. As tabelas filhas possuem FK para a pesquisa, evitando órfãos independentes de snapshot/tentativa.
