# Publicações pela OAB e modelos de petição

## Publicações pela OAB

O módulo `/app/publications` consulta o Diário de Justiça Eletrônico Nacional pela API pública oficial do CNJ. A pessoa informa o número da OAB, incluindo a letra complementar quando houver, e a UF. Uma busca avulsa aceita um intervalo de disponibilização de até 31 dias. Ela não ativa acompanhamento nem cria casos no Cofre.

**Ativar acompanhamento** registra uma autorização recorrente no escritório. O processador judicial consulta a fonte periodicamente sem depender de uma aba aberta. A tela informa a última coleta, a próxima verificação e o estado da tarefa. Pausar ou encerrar invalida as tarefas antigas, inclusive respostas que estavam em trânsito.

A primeira coleta cobre o dia da ativação em Brasília e forma uma base silenciosa, sem avisos retroativos. As seguintes ocorrem a cada seis horas e retomam a última janela concluída com sobreposição de dois dias para encontrar publicações que chegaram com atraso. As publicações são deduplicadas, mas cada consulta mantém seus próprios resultados. Isso permite que um texto já encontrado em outro acompanhamento apareça também na OAB correspondente.

O escopo inclui publicações do DJEN. Não inclui carteira histórica de processos, movimentação completa, Domicílio Judicial Eletrônico, protocolo de petições ou contagem automática de prazos. A data de disponibilização fica separada da data de publicação quando ambas são declaradas pela fonte.

### Fonte e limites

O contrato está no [Swagger oficial do DJEN](https://comunicaapi.pje.jus.br/swagger/djen.yml), consultado em 17/10/2026. O conector usa somente `GET /api/v1/comunicacao`, com `numeroOab`, `ufOab`, `dataDisponibilizacaoInicio`, `dataDisponibilizacaoFim`, `pagina` e `itensPorPagina=100`.

O DJEN limita buscas por OAB a 10.000 resultados e controla requisições por IP. O coletor respeita o orçamento compartilhado e aguarda pelo menos um minuto após uma resposta HTTP 429. Não há uso de múltiplos IPs para contornar limites. Uma coleta interrompida, limitada ou com registros rejeitados aparece como incompleta, sem avançar a última janela concluída. Limites de cobertura ou registros incompatíveis suspendem o acompanhamento e geram um aviso para revisão. Falhas transitórias têm tentativas com espera crescente.

A migração `0104_judicial_oab.sql` cadastra a instalação oficial somente quando ela ainda não existe. Configurações anteriores do operador, inclusive desativações, permanecem válidas. As permissões de documentos, redistribuição e processamento por IA não são inferidas da consulta pública. A migração `0119_djen_ai_permission.sql` registrou uma autorização **expressa** para IA na instalação oficial que `0104` cadastrou; isso não libera outras instalações, documentos nem redistribuição. O piloto sempre verifica a permissão atual da instalação.

Não há fornecedor pago, chave de API judicial nem cobrança de créditos de IA na busca. A execução usa PostgreSQL e o processador judicial já existentes, com custo de infraestrutura conforme o volume.

### Operação

Em Node, execute o processador existente `pnpm --filter @k5/web judicial:worker` no ambiente configurado. Na Cloudflare, o cron existente identifica assinaturas e tarefas judiciais pendentes e acorda o processador quando `PROCESSORS_ENABLED=true`. Sem esse processador, as buscas permanecem na fila; o navegador não executa a coleta.

A implantação precisa aplicar as migrações e incluir o código do processador, além da aplicação web. Não basta publicar somente a tela. Se a instalação oficial já estava desativada, o operador deve revisar sua configuração pelo comando `judicial:admin` existente antes de habilitá-la.

### Piloto: triagem privada por caso

A triagem começa desligada. Com o módulo **Publicações** aberto e o Sig habilitado no caso, o responsável pode autorizar a preparação privada depois de aceitar as versões vigentes dos Termos e do aviso de IA. O opt-in sozinho não ativa fontes: só há triagem quando a publicação corresponde a um vínculo CNJ confirmado em fonte que permita IA. Ativar acompanhamento da OAB, confirmar o vínculo ou seguir as notificações não ativa a triagem. O acompanhamento recorrente precisa ser do mesmo usuário que autorizou a triagem. A busca avulsa e a primeira coleta histórica não geram entregas.

O processador recebe novas publicações vinculadas e grava no próprio caso um resumo privado, o trecho da fonte e uma recomendação: providência preparada (com minuta quando couber), nenhuma providência justificada ou revisão necessária. O job envia só o texto normalizado da publicação, título e descrição do caso e, para correções identificadas, o texto anterior do mesmo vínculo. Não abre o chat nem lê documentos do Cofre, conversas, e-mails ou dados cadastrais do cliente. Erratas reconhecidas substituem a entrega anterior; se não der para identificar o original, a nova publicação fica para conferência humana.

**A triagem não lança prazo, não cria tarefa compartilhada, não protocola nem envia nada.** Dúvidas materiais ficam marcadas na entrega particular para revisão. O aviso atual de publicação continua independente; pausar a triagem impede jobs novos ou em voo e conserva somente as entregas já concluídas e ainda autorizadas. Desligar o Sig, remover o vínculo ou retirar a autorização da fonte invalida entregas sob aquela política; sem o módulo, o conteúdo fica indisponível.

**Operação:** aplique `0131_judicial_publication_triage.sql` antes de atualizar o app, o cron e a imagem do processador. `pnpm judicial:worker` em Node e o cron Cloudflare já existente processam a fila, sem depender de browser. Em **Administração → IA → Modelos por tarefa**, use a tarefa **Triagem de publicação** (`summary.publication_triage`) para verificar ou ajustar a conexão; sem configuração específica, ela segue o grupo **Resumo e texto curto**. O consumo segue os limites gerais do escritório e o piloto reserva até **10 despachos por dia por escritório** (horário de Brasília, incluindo tentativas que chegaram ao provedor). O job tem lease de dois minutos, timeout de 45 segundos por chamada, até três tentativas e expira após 24 horas. Limite diário ou falhas esgotadas registram uma conferência manual enquanto a autorização estiver válida.

Na homologação, compare as entregas com a revisão do advogado antes de ampliar o piloto. Para acompanhar sem abrir os textos privados, use `judicial_triage_job` (estado, tentativas, `created_at`, `completed_at`), `judicial_triage_budget` e `ai_usage` filtrada pela tarefa. Verifique tempo até a primeira entrega útil, correções e casos urgentes não escalados. Não copie o campo `result`, texto de publicação ou prompt para logs e chamados de operação.

## Modelos de petição

A biblioteca `/app/petition-models` reúne textos-base originais e modelos pessoais. A busca filtra o acervo por texto, área, categoria e origem. Os textos-base contêm campos a preencher e precisam de adaptação ao caso concreto.

Usar um modelo cria um documento privado no editor atual. Alterar o documento não modifica o modelo. A criação preserva a versão usada e aceita repetição segura da mesma solicitação. Os modelos pessoais também mantêm versões, com detecção de alterações concorrentes.

O modelo de conteúdo é independente do timbrado Word. Os documentos criados continuam usando o fluxo existente de edição, revisão, salvamento e exportação. Quando há vínculo autorizado a um caso, a política do documento conserva essa restrição de acesso.

Nenhum texto do catálogo da Jusfy foi incorporado. Não há geração por IA nem chamadas a APIs pagas na escolha e cópia de um modelo.
