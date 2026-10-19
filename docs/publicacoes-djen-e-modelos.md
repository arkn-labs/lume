# Publicações pela OAB e modelos de petição

## Publicações pela OAB

O módulo `/app/publications` consulta o Diário de Justiça Eletrônico Nacional pela API pública oficial do CNJ. A pessoa informa o número da OAB, incluindo a letra complementar quando houver, e a UF. Uma busca avulsa aceita um intervalo de disponibilização de até 31 dias. Ela não ativa acompanhamento nem cria casos no Cofre.

**Ativar acompanhamento** registra uma autorização recorrente no escritório. O processador judicial consulta a fonte periodicamente sem depender de uma aba aberta. A tela informa a última coleta, a próxima verificação e o estado da tarefa. Pausar ou encerrar invalida as tarefas antigas, inclusive respostas que estavam em trânsito.

A primeira coleta cobre o dia da ativação em Brasília e forma uma base silenciosa, sem avisos retroativos. As seguintes ocorrem a cada seis horas e retomam a última janela concluída com sobreposição de dois dias para encontrar publicações que chegaram com atraso. As publicações são deduplicadas, mas cada consulta mantém seus próprios resultados. Isso permite que um texto já encontrado em outro acompanhamento apareça também na OAB correspondente.

O escopo inclui publicações do DJEN. Não inclui carteira histórica de processos, movimentação completa, Domicílio Judicial Eletrônico, protocolo de petições ou contagem automática de prazos. A data de disponibilização fica separada da data de publicação quando ambas são declaradas pela fonte.

### Fonte e limites

O contrato está no [Swagger oficial do DJEN](https://comunicaapi.pje.jus.br/swagger/djen.yml), consultado em 17/10/2026. O conector usa somente `GET /api/v1/comunicacao`, com `numeroOab`, `ufOab`, `dataDisponibilizacaoInicio`, `dataDisponibilizacaoFim`, `pagina` e `itensPorPagina=100`.

O DJEN limita buscas por OAB a 10.000 resultados e controla requisições por IP. O coletor respeita o orçamento compartilhado e aguarda pelo menos um minuto após uma resposta HTTP 429. Não há uso de múltiplos IPs para contornar limites. Uma coleta interrompida, limitada ou com registros rejeitados aparece como incompleta, sem avançar a última janela concluída. Limites de cobertura ou registros incompatíveis suspendem o acompanhamento e geram um aviso para revisão. Falhas transitórias têm tentativas com espera crescente.

A migração `0104_judicial_oab.sql` cadastra a instalação oficial somente quando ela ainda não existe. Configurações anteriores do operador, inclusive desativações, permanecem válidas. As permissões de documentos, redistribuição e processamento por IA não são inferidas da consulta pública.

Não há fornecedor pago, chave de API judicial nem cobrança de créditos de IA na busca. A execução usa PostgreSQL e o processador judicial já existentes, com custo de infraestrutura conforme o volume.

### Operação

Em Node, execute o processador existente `pnpm --filter @k5/web judicial:worker` no ambiente configurado. Na Cloudflare, o cron existente identifica assinaturas e tarefas judiciais pendentes e acorda o processador quando `PROCESSORS_ENABLED=true`. Sem esse processador, as buscas permanecem na fila; o navegador não executa a coleta.

A implantação precisa aplicar as migrações e incluir o código do processador, além da aplicação web. Não basta publicar somente a tela. Se a instalação oficial já estava desativada, o operador deve revisar sua configuração pelo comando `judicial:admin` existente antes de habilitá-la.

## Modelos de petição

A biblioteca `/app/petition-models` reúne textos-base originais e modelos pessoais. A busca filtra o acervo por texto, área, categoria e origem. Os textos-base contêm campos a preencher e precisam de adaptação ao caso concreto.

Usar um modelo cria um documento privado no editor atual. Alterar o documento não modifica o modelo. A criação preserva a versão usada e aceita repetição segura da mesma solicitação. Os modelos pessoais também mantêm versões, com detecção de alterações concorrentes.

O modelo de conteúdo é independente do timbrado Word. Os documentos criados continuam usando o fluxo existente de edição, revisão, salvamento e exportação. Quando há vínculo autorizado a um caso, a política do documento conserva essa restrição de acesso.

Nenhum texto do catálogo da Jusfy foi incorporado. Não há geração por IA nem chamadas a APIs pagas na escolha e cópia de um modelo.
