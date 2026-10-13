# Verificação da evolução do Calc

O [registro de decisões](decisions.tsv) é aditivo. Linhas posteriores corrigem a abrangência de afirmações anteriores, sem apagar execuções que falharam. O histórico verificável está nesta [conversa de implementação](t3-thread://v1/f629f9be-3bd7-43fa-8672-e89a32ac2239).

## Revisão independente do registro

Claude Opus 5.5 revisou o registro e a conversa em modo somente leitura. Os pontos encontrados e as respostas são:

| Ponto da revisão | Resposta e evidência |
| --- | --- |
| Instâncias locais sem pergunta prévia, mensagem de 12:30:50 | O pedido de executar checks e testes foi interpretado como autorização para instâncias isoladas. Há divergência com a instrução local de perguntar antes; a decisão está registrada na linha `authorization`. |
| Passe da jornada citado às 14:50 após novas mudanças | A linha `audit` posterior esclarece que o passe foi às 14:21, antes da rodada 4; o resultado final depende da repetição posterior. |
| Lint e tipos da etapa 1 anteriores ao último ajuste | A linha `audit` corrige a abrangência temporal. As verificações finais cobrem os arquivos posteriores. |
| Consumidor passou dentro de uma execução com outro teste falhando | O registro distingue o passe desse teste do resultado da execução. Os artefatos temporários foram removidos conforme AGENTS; a conversa guarda a saída. |
| Mensagem de 14:30 antecipou o typecheck do workspace | O comando terminou às 14:31:58. A correção está registrada, sem atribuir o passe ao horário anterior. |
| Contagem de 28 testes não aparecia na saída truncada do revisor | A leitura completa do item 207 da conversa mostra `tests 28`, `pass 28`, `fail 0`. |
| Falhas intermediárias e rodadas de revisão ausentes | As linhas `audit` e `review` posteriores registram esperas, 404, variável ausente no build, limite de uso do revisor e correções das rodadas 3 e 4. |
| Falta de referência ao navegador após os ajustes matemáticos | Os nove fluxos foram repetidos e aprovados após os ajustes; a linha `validation` identifica essa execução. |
| Extração com IA real sem teste | JSON completo e parcial, conversão decimal documental e extrator/OCR foram testados. A chamada da nova tarefa a um provedor real não foi exercitada nesta instância sem conexão de IA. |
| Dois scripts específicos desta tarefa | São auxiliares temporários de build e limpeza, removidos antes da entrega. |
| Propriedade da pasta `.next-verify` | O inventário inicial, item 34, mostra `.next` preexistente e nenhuma `.next-verify`. A limpeza remove somente os diretórios criados nesta execução; `.next` e o banco de desenvolvimento são preservados. |
| Artefatos e instância ainda ativos durante a revisão | Eram recursos de verificações em andamento. O encerramento e a limpeza são registrados ao terminar. |

## Escopo das provas

Os testes dos motores comparam resultados literais calculados independentemente. Exercitam datas limite, pagamentos parciais, mudanças de regime, arredondamentos, dados ausentes e reprodução com tabelas congeladas. Os testes de serviço verificam propriedade, sessão, caso autorizado, revogação, concorrência e vínculos exatos de versões.

Os testes de navegador usam controles e APIs reais do Lume, com contas próprias em PostgreSQL temporário. Cobrem os formulários, a memória, exportações, proposta, rascunhos, importação JSON e compartilhamento, em desktop e 390 px. As integrações externas ficam desligadas; essa execução não comprova a qualidade de extração de um modelo real nem uma decisão jurídica sobre os enquadramentos informados.

Os números e resultados finais dos comandos ficam nas últimas linhas de `decisions.tsv`. Falha, execução parcial ou passe anterior não substitui a verificação final.

## Conferência de encerramento

Na rodada 6, Claude Opus 5.5 confirmou os passes finais, a rota de produção e a remoção das instâncias e dos auxiliares. Encontrou um cache dos tutoriais gerado pelo typecheck desta execução; ele foi removido após a revisão, com correção aditiva no registro. O código permaneceu igual após os checks; a conversa estava ativa para conferir as evidências.

Permanecem a divergência registrada sobre perguntar antes de iniciar instâncias locais e a limitação de não ter exercitado a extração com um provedor real. O teste completo começou antes de ajustes posteriores em componentes de tela; nenhum teste unitário importa esses componentes, e lint, tipos, build e navegador posteriores os verificaram.

## Correções de revisão do PR 55

Os três apontamentos foram confirmados no código atual. A geração exige origem confiável antes de ler o corpo, o cliente usa a mensagem localizada para respostas de erro sem JSON, e o aluguel manual aplica o percentual anual até cada vencimento também no motor avançado. Parcelas geradas mantêm o reajuste que já contêm.

Nesta rodada, passaram `pnpm lint`, `pnpm typecheck` e 22 testes de `calc-client.test.ts`, `calc-advanced.test.ts` e `calc-engine.test.ts`. O lint mantém um aviso preexistente em `judicial/connectors/transport.ts:416`. A regressão autenticada de origem foi adicionada a `invalid-input-routes.test.ts`; ela será executada no CI. O usuário recusou iniciar PostgreSQL temporário, e2e e build localmente e pediu o envio direto ao PR. Esses checks não foram executados novamente nesta rodada. A documentação do CodeRabbit foi consultada; a revisão local opcional não foi executada porque o CLI não está disponível.
