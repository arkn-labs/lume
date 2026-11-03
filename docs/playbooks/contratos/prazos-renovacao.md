---
id: prazos-renovacao
area: contratos
label: Prazos de renovação e denúncia
description: Vencimentos, renovações automáticas, prazos de denúncia e reajustes dos contratos
linha: Lista vencimentos, renovações e prazos de denúncia.
forma: renovacao
marca: prazo
---

## Cuidados deste playbook

- **Toda data é um alerta, não uma agenda.** O dado do CLM ou da planilha pode divergir do contrato assinado. Cada linha cita a cláusula de onde a data saiu; quem decide denunciar ou renovar confere no documento.
- **Aditivos mudam prazos.** Procure aditivos e use a versão mais recente; se não achar, diga.
## Campos por contrato

| Campo | Onde costuma estar |
|---|---|
| Partes e objeto | preâmbulo, cláusula 1 |
| Data de início | assinatura ou data definida |
| Prazo inicial | cláusula de vigência |
| Renovação automática | sim/não, por quanto tempo |
| Aviso de denúncia | dias de antecedência e forma (notificação escrita, e-mail) |
| Rescisão imotivada | permitida? aviso? multa? |
| Reajuste | índice e data-base |
| Outras datas | fim de carência, marcos de pagamento, revisão de preço, garantia |
| Aditivos considerados | lista |

## Cálculo

- **Fim do prazo atual:** início + prazo inicial + renovações já ocorridas.
- **Último dia para denunciar:** fim do prazo atual − aviso de denúncia. Se o contrato contar o aviso em dias úteis ou exigir recebimento pela outra parte, ajuste e registre a premissa.
- **Data do alerta:** último dia para denunciar − antecedência das regras do escritório (sem regra, 30 dias).
- Contratos com prazo indeterminado: registre o aviso de resilição e o art. 473, parágrafo único, do Código Civil se houve investimentos consideráveis `[conferido out/2026]`.

## Saída

Responda em markdown, sem bloco de código, com esta estrutura:

### Quadro de prazos — gerado em [data] | janela: próximos [N] dias
- **Contratos analisados:** [N]
- **Com data crítica na janela:** [N]
- **Sem dados suficientes:** [N]

#### 🔴 Denúncia vence em até 15 dias

| Contrato | Contraparte | Último dia para denunciar | Renovação se nada for feito | Cláusula | Ação sugerida |
|---|---|---|---|---|---|

#### 🟠 16 a 45 dias
...

#### 🟡 Reajustes na janela

| Contrato | Índice | Data-base | Cláusula |
|---|---|---|---|

#### ⚪ Não foi possível extrair

| Arquivo | O que faltou |
|---|---|

> **Nota ao revisor:** premissas de contagem, aditivos não encontrados, divergências entre CLM e contrato.

Se a pessoa pedir, ofereça criar tarefas na agenda para cada data de denúncia ou redigir a mensagem de alerta para quem cuida do contrato. Se houver muitos contratos, ofereça gerar uma planilha.
