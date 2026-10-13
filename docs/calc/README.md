# Calc: evolução e metodologia

O Calc mantém Correção, Pensão, Aluguel, Revisional, Trabalhista, Consumidor e Tributário. A investigação da Jusfy é referência dos fluxos e contratos de entrada, sem acesso às fórmulas internas. Os motores do Lume são independentes e não consultam APIs privadas da Jusfy.

As nove famílias adicionais e seus limites estão em [Famílias e referências independentes](familias.md). Importação, rascunhos, versões e compartilhamento estão em [Jornadas e acesso](jornadas.md). O [registro de decisões](decisions.tsv) identifica as verificações e correções realizadas. A [verificação independente](verificacao.md) registra as provas e limitações.

## Precisão e reprodução

Valores são inteiros em centavos. A aritmética usa `decimal.js`, precisão de 40 algarismos e `ROUND_HALF_UP`. O motor anterior `2026.10.1` permanece em `legacy-engine.ts`. A função `reproduce` seleciona o motor da memória, com as observações congeladas, sem consultar índices atuais. A leitura e as exportações usam a memória salva, sem recalcular. Revisar parâmetros cria outra versão.

IPCA, INPC, SELIC e Taxa Legal são consultados no BCB com identificação da série, competência, valor, endereço e data de consulta. Índice ausente, duplicado, inválido ou não publicado impede concluir. Salários mínimos documentados têm fonte e edição explícitas por competência. Não há aproximação silenciosa por zero.

## Correção avançada

Compartilha a convenção do motor anterior: competências completas entre o mês seguinte à origem e o anterior à data-base. Mudanças de índice acontecem no primeiro dia da competência. Os períodos têm início inclusivo e fim exclusivo; fora deles aplica-se a regra geral indicada no formulário. Sobreposição é erro de campo. Juros simples usam os dias corridos de cada mês. A Taxa Legal só é admitida desde 30/08/2024. Na atualização avançada, sua proporção mensal é arredondada a seis casas decimais (HALF_EVEN, NBR 5891) antes de aplicar ao saldo.

Eventos incluem pagamentos, aberturas mensais e mudanças de juros. Pagamentos quitam juros, multa e principal corrigido, nessa ordem. O principal arredonda a cada correção; juros conservam precisão até pagamento e saldo final. Despesas são corrigidas separadamente, sem juros. Multas e honorários adicionais são calculados na data-base sobre principal remanescente, principal com juros ou saldo com despesas, conforme escolha explícita. Esses encargos não entram na base uns dos outros.

Essa é uma convenção selecionável de liquidação, não uma regra universal de todos os títulos. Confira incidências e marco inicial. Fontes: [Lei 14.905/2024](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2024/lei/l14905.htm), [CMN 5.171](https://www.bcb.gov.br/estabilidadefinanceira/exibenormativo?numero=5171&tipo=resolu%C3%A7%C3%A3o+cmn) e [metodologia BCB](https://www3.bcb.gov.br/CALCIDADAO/jsp/ajudaGeralCalCidadao.jsp).

## Pensão

Cada competência precisa de uma única vigência inclusiva, com base fixa, remuneração ou salário mínimo documentado. A condição de desemprego seleciona o valor previsto para ela; o piso aplica-se depois. O 13º exige valor e fundamento expressos por ano. Não presume 30% nem remuneração adicional.

O dia de vencimento é limitado ao último dia do mês, inclusive 29/02. Regenerar usa chaves `competência:regular` e `competência:13` para preservar pagamentos. Retirar parcela paga impede a regeneração até a pessoa realocar ou remover o pagamento explicitamente. O cálculo no servidor gera novamente as obrigações a partir das vigências. Fonte do enquadramento: [Código Civil, arts. 1.694 e seguintes](https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm), combinado com o título informado.

## Aluguel

O reajuste contratual é separado da atualização em atraso. O gerador acumula IPCA/INPC no intervalo anterior ao aniversário ou aplica percentual fixo, com periodicidade mínima de 12 meses. Variação negativa pode ser aplicada ou limitada a zero se a cláusula permitir. O novo aluguel é arredondado em cada aniversário e compõe o principal da parcela. Mora começa no vencimento. A geração preserva pagamentos por competência. Fontes: [Lei 10.192, art. 2º](https://planalto.gov.br/ccivil_03/leis/leis_2001/l10192.htm), [Lei 8.245](https://www.planalto.gov.br/ccivil_03/leis/l8245.htm) e cláusula contratual.

Sem geração, cada valor informado é o aluguel-base anterior ao primeiro aniversário. O percentual anual é acumulado até o vencimento da parcela e o principal resultante é arredondado uma vez em centavos, inclusive no fluxo avançado. Parcelas produzidas pelo gerador já contêm o reajuste e não recebem esse percentual novamente.

## Revisional

O regime suportado é mensal fixo, Price ou SAC. Encargos financiados integram o capital de cada cenário; encargos mensais são somados às prestações. Carência desloca vencimentos e só capitaliza se essa escolha estiver expressa. Não suporta indexação de saldo, calendário irregular, mora ou refinanciamento. Pagamentos são discriminados no cronograma, sem simular amortização extraordinária. A diferença nominal não é conclusão de abusividade nem CET.

Price usa `P × i / (1 − (1+i)^−n)`; taxa zero usa `P/n`. SAC usa amortização `P/n` e juros sobre saldo. Juros e amortização arredondam por parcela; a última amortiza o saldo exato. Fonte: [metodologia oficial BCB](https://www.bcb.gov.br/pre/calculo/calc_financiamento/metodologia.asp?frame=1).

## Trabalhista

As rubricas básicas anteriores permanecem. A expansão discrimina horas extras, sobreaviso, adicional noturno, intervalos, insalubridade, periculosidade, DSR, multas 467/477, férias em dobro, salário-família, alimentação, transporte, seguro-desemprego, comissões e diversos. Cada item tem período e fundamento. Reflexos são explicitamente ligados à verba e à fração selecionada, sem cascata automática.

Horas extras e intervalos usam `salário/divisor × horas × (1+adicional)`. Sobreaviso usa 1/3 da hora normal; adicional noturno calcula só o acréscimo. As horas noturnas já devem estar reduzidas pelo responsável. DSR usa remuneração variável dividida pelos dias úteis e multiplicada pelos descansos. Multa 467 usa 50% da base incontroversa; 477 usa a base salarial elegível informada. Benefícios e indenizações dependentes de tabelas/documentação usam valores conferidos, não uma elegibilidade presumida. Tributos e exportação PJe-Calc estão fora do regime. Fonte: [CLT](https://www.planalto.gov.br/ccivil_03/decreto-lei/del5452compilado.htm), especialmente arts. 71, 73, 137, 192, 193, 244, 467 e 477.

## Verificação

Os exemplos literais em `tests/calc-engine.test.ts` e `tests/calc-advanced.test.ts` foram calculados com operações independentes. Incluem limites, ano bissexto, pagamento parcial, mudança de índice, dados ausentes, carência, centavos finais e reprodução. A evolução é registrada em [decisions.tsv](decisions.tsv). Os resultados dos checks do aplicativo e e2e serão registrados ao concluir cada etapa.
