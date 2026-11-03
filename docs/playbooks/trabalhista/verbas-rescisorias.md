---
id: verbas-rescisorias
area: trabalhista
label: Verbas rescisórias
description: Verbas por modalidade de rescisão, com os valores apurados no módulo de cálculos
linha: Lista as verbas de cada modalidade de rescisão.
forma: matriz
marca: calculos
---

## Cuidados deste playbook

- **Estimativa para revisão.** Não substitui o cálculo da folha nem o termo de rescisão.
- **Encargos (INSS e IRRF) dependem das tabelas vigentes.** Não calcule descontos de memória: indique a incidência e deixe o valor para a folha, ou peça as tabelas atuais.
- **Os valores saem do módulo de cálculos, não de conta de cabeça.** Selecione o módulo calc e use k5_calc_preview com `kind: labor` para dispensa sem justa causa (`dismissal`), pedido de demissão (`resignation`) ou acordo do art. 484-A (`agreement`); salve com k5_calc_save se a pessoa quiser guardar. Justa causa e término de contrato a prazo não têm modalidade própria no cálculo: monte o quadro pelas regras abaixo, mostre a memória e marque para conferência.

## Dados mínimos

- Salário mensal e médias de variáveis (horas extras, comissões, adicionais habituais) dos últimos 12 meses.
- Data de admissão e data de saída (último dia trabalhado).
- Modalidade e, se sem justa causa, se o aviso será trabalhado ou indenizado.
- Férias vencidas não gozadas (quantos períodos).
- Saldo do FGTS para fins rescisórios (extrato), se disponível.
- 13º já adiantado no ano.

## Regras de base

- **Aviso prévio proporcional:** 30 dias para quem tem até 1 ano na empresa, mais 3 dias por ano de serviço, até 60 dias de acréscimo, total de 90 dias (Lei 12.506/2011, art. 1º `[conferido out/2026]`). A corrente majoritária no TST aplica o acréscimo só em favor do empregado — no pedido de demissão, o empregado cumpre 30 dias —, mas há decisões que o tratam como recíproco `[verificar]`. Vale para rescisões após 13/10/2011 (Súmula 441 TST `[verificar]`).
- **Projeção do aviso indenizado:** a falta de aviso pelo empregador dá direito aos salários do período e garante a integração desse período no tempo de serviço (art. 487, §1º `[conferido out/2026]`), inclusive para avos de 13º e férias; a data de saída na CTPS é o fim do aviso projetado (OJ 82 SDI-1 `[verificar]`).
- **Avos:** para o 13º, fração igual ou superior a 15 dias conta como mês (Lei 4.090/62, art. 1º, §2º `[conferido out/2026]`); para férias proporcionais, fração superior a 14 dias (CLT art. 146, parágrafo único `[conferido out/2026]`).
- **Férias:** sempre com terço constitucional (CF art. 7º, XVII `[consolidado]`). A CLT prevê férias proporcionais após 12 meses, salvo justa causa (art. 146, parágrafo único `[conferido out/2026]`); o TST estende a quem tem menos de 1 ano, inclusive no pedido de demissão, e mantém a exclusão na justa causa (Súmulas 171 e 261 TST `[verificar]` — há sinais de revisão da Súmula 171). Férias concedidas após o período concessivo são pagas em dobro (art. 137 `[conferido out/2026]`).
- **FGTS:** 8% da remuneração (Lei 8.036/90, art. 15 `[conferido out/2026]`), incluindo saldo de salário, 13º e aviso prévio indenizado do mês da rescisão `[verificar]`.
- **Multa do FGTS:** 40% sobre todos os depósitos do contrato, atualizados (Lei 8.036/90, art. 18, §1º `[conferido out/2026]`); 20% na culpa recíproca ou força maior reconhecida pela Justiça do Trabalho (§2º `[conferido out/2026]`).

## Quadro por modalidade

| Verba | Sem justa causa / rescisão indireta | Pedido de demissão | Justa causa | Acordo 484-A | Término de contrato a prazo |
|---|---|---|---|---|---|
| Saldo de salário | sim | sim | sim | sim | sim |
| Aviso prévio | indenizado ou trabalhado, proporcional | empregado cumpre ou tem desconto (art. 487, §2º) | não | metade, se indenizado | não |
| 13º proporcional | sim | sim | não | sim | sim |
| Férias vencidas + 1/3 | sim | sim | sim | sim | sim |
| Férias proporcionais + 1/3 | sim | sim | não | sim | sim |
| Multa FGTS | 40% | não | não | 20% | não* |
| Saque do FGTS | sim | não | não | até 80% | sim |
| Seguro-desemprego | sim, se elegível | não | não | não | não |

\* Antecipação do término pelo empregador em contrato a prazo gera indenização de metade da remuneração até o fim do contrato (art. 479 `[conferido out/2026]`), salvo cláusula assecuratória do direito recíproco de rescisão (art. 481 `[conferido out/2026]`), que atrai as regras do contrato por prazo indeterminado. Rescisão indireta (art. 483 `[conferido out/2026]`) segue as verbas da dispensa sem justa causa, com saque do FGTS (Lei 8.036/90, art. 20, I `[conferido out/2026]`). No acordo do art. 484-A `[conferido out/2026]`: metade do aviso indenizado e da multa do FGTS, demais verbas integrais, saque de até 80% e sem seguro-desemprego.

Some as verbas adicionais da norma coletiva, se houver.

## Saída

Responda em markdown, sem bloco de código, com esta estrutura:

### Estimativa de verbas rescisórias — [cargo, sem nome]
- **Modalidade:** ...
- **Admissão:** ...
- **Saída:** ...
- **Saída projetada com aviso:** ...
- **Base de cálculo:** salário R$ ... + média de variáveis R$ ...

| Verba | Memória de cálculo | Valor (R$) | INSS | IRRF | FGTS |
|---|---|---|---|---|---|
| Saldo de salário (X dias) | salário / 30 × X | | incide | incide | incide |
| ... |

- **Total bruto estimado:** R$ ...
- **Multa do FGTS (sobre saldo informado de R$ ...):** R$ ...
- **Prazo de pagamento:** até [data] (10 dias do término — art. 477, §6º)

- **Premissas e pendências:** ...

> **Nota ao revisor:** fontes e marcas, o que conferir na folha.

A coluna de incidências mostra se o encargo incide; valores de INSS e IRRF ficam para a folha, salvo se o usuário fornecer as tabelas vigentes.
