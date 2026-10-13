# Famílias adicionais

As calculadoras usam entradas revisadas pelo profissional e motores próprios. A investigação da Jusfy identifica fluxos; não certifica as fórmulas internas. Correção simples e avançada compartilham uma família no Lume. Assim, os 15 fluxos de referência são cobertos por 14 famílias, além de Consumidor e Tributário.

## Superendividamento

Simulação financeira, plano consensual e plano compulsório são modos separados. O consensual usa o saldo informado. O compulsório usa o principal previamente corrigido e documentado, taxa zero e primeiro vencimento até 180 dias da homologação. Os modos jurídicos excluem as categorias garantida, imobiliária, rural e má-fé; a simulação permite examiná-las sem afirmar elegibilidade.

Capacidade mensal é renda recebida menos a reserva de despesas essenciais e obrigações externas. A reserva é explícita, sem fixar automaticamente 30% ou R$ 600. O cronograma Price usa até 60 parcelas mensais. Carência representada pela primeira data não capitaliza juros. Prestações são rateadas proporcionalmente; centavos restantes vão aos maiores restos, com ordem estável em empates.

Referências: [Lei 14.181, arts. 104-A/B](https://www.planalto.gov.br/ccivil_03/_ato2019-2022/2021/lei/l14181.htm), [metodologia Price do BCB](https://www.bcb.gov.br/pre/calculo/calc_financiamento/metodologia.asp?frame=1) e [decisão do STF sobre o mínimo existencial em 2026](https://noticias.stf.jus.br/postsnoticias/governo-federal-deve-revisar-anualmente-valor-do-minimo-existencial-em-negociacoes-de-superendividamento/).

Referência independente: R$ 12.000 em 12 meses sem juros dá R$ 1.000 por mês. A 1% mensal, dá R$ 1.066,19 antes do acerto da última amortização. Renda R$ 5.000 menos reserva R$ 3.500 dá capacidade R$ 1.500.

## Divórcio e partilha

Regimes suportados: comunhão parcial, universal, separação convencional e participação final nos aquestos. A vigência e a classificação jurídica são declaradas e fundamentadas. O motor não presume comunicabilidade por data, nem converte separação obrigatória em convencional. Mudanças registram eficácia expressa; retroatividade precisa de título e revisão dos itens.

Bens somam e dívidas subtraem. Itens particulares pertencem à parte reconhecida. Itens comuns usam o percentual da primeira parte; a segunda recebe o restante exato. Aquestos elegíveis exigem o regime correspondente. Apuram-se os líquidos por titular; equaliza-se metade da diferença entre os líquidos positivos. O passivo excedente permanece com o titular (CC 1.677 e 1.686). A atribuição física usa a escolha explícita de cada item. A compensação é o valor líquido atribuído à primeira parte menos sua quota. Alimentos ficam separados do patrimônio. Separação ausente é representada como `null` em formulário e API.

Fonte: [Código Civil, arts. 1.658–1.688](https://www.planalto.gov.br/ccivil_03/leis/2002/l10406compilada.htm). Exemplo independente: bens de R$ 600.000 e R$ 80.000 menos dívida de R$ 180.000 dão R$ 500.000, R$ 250.000 para cada parte. Se a primeira recebe o imóvel e assume a dívida, paga R$ 170.000 à segunda.

## RMC e RCC

Restituição e conversão são operações diferentes. Na restituição, a dobra exige seleção do fundamento: título cobrindo o período, má-fé comprovada ou boa-fé objetiva para pagamentos posteriores a 30/03/2021. Incide nos descontos brutos; o capital a compensar é deduzido depois, nominalmente na data-base conforme o título. Na conversão mensal, juros são creditados antes do desconto. Saldo insuficientemente amortizado permanece. Só o excesso após a quitação entra na restituição, com atualização própria.

A conversão começa no mês seguinte à contratação; desconto no próprio mês é rejeitado. Exige um registro por mês após a contratação, inclusive meses com desconto zero documentado. Não suporta compras, novos saques, tarifas ou cronograma irregular. Descontos 217/268 são pagamentos; reservas 322/383 não são. A taxa e o enquadramento são expressos. A média BACEN não determina abusividade.

Fontes: [CDC](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm), [Tema 1.414 do STJ](https://processo.stj.jus.br/repetitivos/temas_repetitivos/pesquisa.jsp?cod_tema_final=1414&cod_tema_inicial=1414&novaConsulta=true&tipo_pesquisa=T) e [INSS, IN 138](https://www.gov.br/inss/pt-br/centrais-de-conteudo/legislacao/instrucao-normativa/2022/in138pres-inss-alterada19-5-2026.pdf). Exemplo: capital R$ 1.000, juros 1%, dois descontos de R$ 600. Primeiro saldo R$ 410; segundo exigível R$ 414,10; excesso R$ 185,90, ou R$ 371,80 com dobra reconhecida.

## PASEP

O regime anual de extrato parte de saldo documentado após julho/1986 e termina no máximo no exercício 2019/2020. Períodos anteriores ficam indisponíveis porque a conversão de fevereiro/1986 exige os créditos e critérios pro rata anteriores. Não se inventa essa ponte a partir de uma taxa anual.

O catálogo congelado contém componentes oficiais de 1976/1977 a 2019/2020. O fator é `(1+RAC) × (1+atualização) × (1+juros+RLA)`, usando a precisão dos componentes, não a coluna total já arredondada. O saldo elegível inclui depósitos e deduz retiradas legítimas antes da valorização. Retiradas contestadas ficam discriminadas e dependem de fundamento; a matemática não presume desfalque.

Saldo inicial usa a moeda de abertura do exercício. Movimentos usam a moeda do encerramento. Conversões de 1989 e 1993 desprezam frações de centavo. Em 1994, o quociente usa quatro casas antes de desprezar frações inferiores a um centavo. Rendimentos arredondam em duas casas por exercício. Encerramento de 2019/2020 é 31/05/2020. Comparar saldos na mesma data e após as mesmas retiradas. Conversão nominal posterior ao último exercício não recompõe poder de compra.

Fontes: [Tesouro, tabela e fórmula](https://www.gov.br/tesouronacional/pt-br/viii-2-historico-de-valorizacao-das-contas-dos-participantes.pdf/@@display-file/file), [Lei 7.730](https://www.planalto.gov.br/ccivil_03/leis/l7730.htm), [Lei 8.697](https://www.planalto.gov.br/ccivil_03/leis/l8697.htm), [Lei 9.069, art. 12](https://www.planalto.gov.br/ccivil_03/leis/l9069.htm) e [DL 2.284, art. 6º](https://www2.camara.leg.br/legin/fed/declei/1980-1987/decreto-lei-2284-10-marco-1986-367002-publicacaooriginal-1-pe.html). Referência independente: R$ 1.000 em 1999/2000, sem movimentos, multiplicado por `1,02267 × 1,06021 × 1,06`, dá R$ 1.149,30.

## Descontos em benefícios INSS

Restituição ordinária, judicial e acordo administrativo de 2025 têm seleção própria. O administrativo exige restituição simples, IPCA, juros adicionais zero e descontos entre março/2020 e março/2025. Não declara reabertura de contestação nem admite dobra por padrão. Rubrica, entidade e fundamento são revisados por parcela. Ressarcimentos parciais são eventos da memória. A oferta de acordo é uma simulação percentual separada do saldo apurado.

A convenção de atualização usa meses completos após o desconto até o mês anterior à data-base. Não certifica a rotina interna da folha administrativa. Fontes: [Lei 15.327/2026](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15327.htm), [orientação oficial do acordo](https://www.gov.br/previdencia/pt-br/noticias/2025/julho/governo-federal-abre-prazo-para-adesao-ao-acordo-de-ressarcimento-dos-descontos-indevidos/perguntas-e-respostas.pdf), [IBGE fevereiro/2025](https://agenciadenoticias.ibge.gov.br/agencia-sala-de-imprensa/2013-agencia-de-noticias/releases/42829-em-fevereiro-ipca-fica-em-1-31) e [março/2025](https://agenciadenoticias.ibge.gov.br/agencia-sala-de-imprensa/2013-agencia-de-noticias/releases/43116-em-marco-ipca-fica-em-0-56). Dois descontos de R$ 100 em janeiro e fevereiro atualizados até 01/04/2025 com 1,31% e 0,56% dão R$ 202,44.

## Contribuições acima do teto

Há tabelas oficiais incorporadas de 2021 a 2026, incluindo a mudança do mínimo em maio/2023. Tabelas anteriores ou futuras ausentes impedem conclusão. Empregados RGPS usam progressividade, vínculo por vínculo, na ordem informada, truncando cada faixa em centavos. O 13º é categoria separada. O regime individual calcula retenção de empresa a 11% antes de trabalho próprio a 20%, sobre o teto residual. Não mistura RPPS, MEI, facultativo ou alíquotas especiais.

O excesso é recolhido menos devido, limitado a zero por competência. Insuficiência é informada separadamente. A janela de cinco anos usa a data do recolhimento e do pedido, sem decisão automática de prescrição. Cada competência tem a data de recolhimento documentada comum aos seus vínculos; recolhimentos em datas diferentes precisam ser separados em cenários revisados. Atualização tributária soma SELIC, sem IPCA ou capitalização, acrescida de 1% no mês final. Não gera PER/DCOMP.

Fontes: [tabela INSS](https://www.gov.br/inss/pt-br/direitos-e-deveres/inscricao-e-contribuicao/tabela-de-contribuicao-mensal), [manual eSocial](https://www.gov.br/esocial/pt-br/documentacao-tecnica/manuais/mos-s-1-3-consolidada-ate-a-no-s-1-3-11-2026-retificada.pdf), [CTN, art. 168](https://www.planalto.gov.br/ccivil_03/leis/l5172compilado.htm) e [Receita, atualização](https://www.gov.br/receitafederal/pt-br/assuntos/orientacao-tributaria/restituicao-ressarcimento-reembolso-e-compensacao/restituicao/atualizacao-das-restituicoes-compensacoes). Referência 2026: dois salários de R$ 6.000, descontados isoladamente em R$ 641,50 cada, devem recolher R$ 988,07 conjuntamente na convenção de truncamento. Excesso R$ 294,93.

## FGTS histórico

Comparação econômica e cumprimento de título são modos expressos. Depósitos sem saques no período usam índice e juros anuais equivalentes proporcionais aos dias de cada competência, do depósito inclusivo à data-base exclusiva. Meses parciais também exigem índice publicado. Seguem com precisão conservada até o saldo de cada depósito. JAM exige saldo-base elegível e crédito observado por competência. A diferença é rendimento comparado menos crédito observado; JAM não é depósito novo.

O modo de depósitos exige extrato sem saques no período. Havendo saques, use saldos-base documentados por competência. Juros anuais de 4%, 5% ou 6% exigem fundamento histórico. O motor não substitui retroativamente TR por IPCA por causa da ADI 5090 e não inventa complemento mensal do piso anual. Fonte: [Lei 8.036, art. 13](https://www.planalto.gov.br/ccivil_03/leis/l8036consol.htm) e [acórdão ADI 5090](https://www.trt6.jus.br/portal/sites/default/files/documents/adi_5090.pdf). Referência independente: R$ 10.000, índice zero e 3% anuais por 12 meses, sem arredondamento intermediário, dão R$ 10.300.

## Progressão de regime

A guia define dias remanescentes por condenação, data-base, edição e fração racional. Edições catalogadas incluem regras históricas e Leis 11.464, 13.769 (fração especial 1/8), 13.964, 14.994, 15.358 e 15.402. Título judicial admite fração fundamentada específica. O motor não presume a aplicação temporal da lei ou interpreta reincidência/natureza do crime apenas pela data.

Lapso ponderado soma produtos e despreza a fração final. A estratégia Art. 76 usa a ordem conferida das penas e soma lapsos inteiros individuais. O dia inicial é incluído. Suspensões são inclusivas e não podem se sobrepor. Trabalho dá um dia por três dias reconhecidos; estudo dá um dia por 12 horas distribuídas em pelo menos três dias. Conclusão certificada acrescenta um terço, desprezando a fração. Restos de trabalho e horas de estudo são conservados entre eventos. O bônus usa dias do curso documentados e ainda não bonificados. Perdas judiciais não excedem um terço da remição disponível. Outros dias e perdas exigem decisão. Falta grave reinicia pela data e penas remanescentes confirmadas, sem descontar novamente créditos anteriores já incluídos na decisão.

A saída é requisito objetivo, condicionado aos requisitos subjetivos. Uma etapa sucessiva exige nova base reconhecida; não permite salto fechado → aberto. Fontes: [LEP](https://www.planalto.gov.br/ccivil_03/leis/l7210compilado.htm), [CP, arts. 10–11](https://www.planalto.gov.br/ccivil_03/decreto-lei/del2848compilado.htm), [Lei 15.358](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15358.htm), [Lei 15.402](https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/lei/l15402.htm). Exemplo: 1.200 dias × 20% = 240; desde 01/01/2025, inclusive, dá 28/08/2025. Dez dias de detração e dez de remição dão 08/08/2025.

## Dosimetria

As três fases são separadas. Pena-base expressa, 1/8 do intervalo ou 1/6 do mínimo por circunstância são critérios fundamentados, sem pretensão de obrigatoriedade. Segunda fase soma frações assinadas sobre a pena-base, com compensação aritmética, e limita aos extremos abstratos. Terceira fase aplica causas sucessivas, podendo ultrapassar esses extremos. Frações de dia são desprezadas ao encerrar cada fase.

Concurso material soma. Formal próprio aumenta a maior pena, limitado à soma. Continuidade simples aumenta a maior pena, também limitada à soma material. Multas somam no material/formal; na continuidade, a convenção aumenta a maior multa. A multa geral aceita 10–360 dias-multa e fração entre 1/30 e cinco salários mínimos do fato. Leis especiais exigem outro regime. Não determina automaticamente regime inicial, sursis, substituição, bis in idem ou reconhecimento das circunstâncias.

Fontes: [CP, arts. 49 e 68–72](https://www.planalto.gov.br/ccivil_03/decreto-lei/del2848compilado.htm), [Súmula 231/STJ](https://processo.stj.jus.br/SCON/sumstj/toc.jsp?sumula=231.num.) e [salário mínimo de 2025](https://planalto.gov.br/ccivil_03/_ato2023-2026/2024/decreto/d12342.htm). Referência: mínimo 720, máximo 2.160, uma circunstância por 1/8 do intervalo dá 900 dias. Agravante de 1/6 dá 1.050; minorante de 1/3 dá 700. Dezoito dias-multa a 1/30 de R$ 1.518 dão R$ 910,80.

## Corpus

`apps/web/tests/calc-families.test.ts` contém valores esperados literais. Os testes alteram temporariamente catálogos em memória para provar que a reprodução usa as tabelas congeladas. `calc-service.test.ts` salva todas as famílias via serviço autenticado e verifica isolamento. `e2e/calc-families.e2e.ts` preenche os formulários reais, salva versões e confere unidades e celular. Os cenários e2e de FGTS/INSS evitam dependência de rede; os casos com índices oficiais ficam no corpus numérico e nos testes de transporte, sem afirmar homologação de conectividade externa.
