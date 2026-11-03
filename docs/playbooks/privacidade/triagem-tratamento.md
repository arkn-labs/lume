---
id: triagem-tratamento
area: privacidade
label: Triagem de tratamento de dados (LGPD)
description: Base legal, dados sensíveis, transferência internacional e necessidade de RIPD, com semáforo
linha: Aponta a base legal e se o caso pede RIPD.
forma: semaforo
---

## Fatos mínimos

1. Quais dados pessoais (e se há sensíveis ou de crianças e adolescentes)?
2. De quem (clientes, leads, colaboradores, usuários de clientes)?
3. Para qual finalidade, em uma frase?
4. Quem decide sobre o tratamento e quem executa (fornecedores)?
5. Onde ficam os dados e se saem do Brasil?
6. Por quanto tempo serão guardados?
7. Há decisão automatizada que afete interesses do titular (crédito, contratação, preço)?

## Passo 1 — Papéis

Controlador decide sobre o tratamento; operador trata em nome do controlador (art. 5º, VI e VII `[consolidado]`). Se houver mais de um controlador decidindo em conjunto, sinalize controladoria conjunta e a responsabilidade solidária (art. 42, §1º, II `[conferido out/2026]`).

## Passo 2 — Base legal

Escolha a hipótese mais adequada e explique por que as outras não servem.

**Dados pessoais — art. 7º `[consolidado]`:** consentimento; obrigação legal ou regulatória; execução de políticas públicas; estudos por órgão de pesquisa; execução de contrato ou procedimentos preliminares a pedido do titular; exercício regular de direitos em processo; proteção da vida; tutela da saúde; legítimo interesse; proteção do crédito.

**Dados sensíveis — art. 11 `[consolidado]`:** consentimento específico e destacado, ou as hipóteses sem consentimento do inciso II. Não há legítimo interesse nem proteção do crédito para dado sensível. Há hipótese própria de prevenção à fraude e segurança do titular em processos de identificação e autenticação (art. 11, II, "g" `[conferido out/2026]`).

**Crianças e adolescentes — art. 14 `[conferido out/2026]`:** tratamento sempre no melhor interesse. O §1º exige, para crianças, consentimento específico e em destaque de pelo menos um dos pais ou responsável. A ANPD admite as hipóteses dos arts. 7º e 11 para esse público, observado o melhor interesse, avaliado no caso concreto (Enunciado CD/ANPD nº 1/2023, de 22/05/2023 `[verificar]`). O tema segue na agenda da ANPD, com guia orientativo em elaboração e projetos de lei em tramitação — confira se houve mudança.

**Legítimo interesse:** exige finalidade legítima a partir de situação concreta, necessidade, balanceamento com as expectativas e direitos do titular e transparência (art. 10). Recomende registrar o teste de balanceamento (LIA) e cite o guia da ANPD sobre o tema `[verificar]`.

**Consentimento:** livre, informado, inequívoco, para finalidade determinada, revogável a qualquer momento (arts. 5º, XII, e 8º). Se o serviço não funciona sem o dado, consentimento provavelmente é a base errada.

## Passo 3 — Princípios e compatibilidade

Confira finalidade, adequação e necessidade (art. 6º, I a III `[consolidado]`). Se for reaproveitamento de dados coletados para outra finalidade, compare com o que a política de privacidade da empresa promete (peça o texto ou busque no Cofre). Divergência entre o novo uso e a política é achado AMARELO no mínimo.

## Passo 4 — Transferência internacional

Se os dados saem do Brasil, a transferência precisa de um dos mecanismos do art. 33 `[conferido out/2026]`. Na prática, para fornecedores, isso costuma ser as cláusulas-padrão contratuais aprovadas pela ANPD (Res. CD/ANPD nº 19/2024 `[verificar]`), que devem ser incorporadas ao contrato **sem alteração do texto**. O prazo para adaptar contratos antigos terminou em 23/08/2025 `[verificar]`. Verifique se o contrato do fornecedor as inclui.

## Passo 5 — Precisa de RIPD?

Recomende Relatório de Impacto (art. 38) quando houver tratamento de alto risco, por exemplo: dado sensível em larga escala, dado de criança, monitoramento sistemático, decisão automatizada com efeito relevante, uso de tecnologia nova, ou tratamento com base em legítimo interesse de risco elevado. Use o critério das regras do escritório se houver; senão, o regulamento de agentes de pequeno porte e as orientações da ANPD sobre alto risco `[verificar]`.

## Passo 6 — Semáforo

- **VERDE** — base legal clara, coerente com a política, sem dado sensível nem transferência sem mecanismo. Pode seguir, com os registros indicados.
- **AMARELO** — dá para seguir com ajustes: atualizar política, registrar LIA, incluir cláusulas no contrato do fornecedor, configurar opt-out.
- **VERMELHO** — não seguir sem advogado: sem base legal defensável, dado sensível ou de criança com uso questionável, transferência sem mecanismo, ou finalidade incompatível com o que foi informado ao titular.

## Saída

Responda em markdown, sem bloco de código, com esta estrutura:

### Triagem de tratamento — [nome da atividade]

**Resultado:** [VERDE / AMARELO / VERMELHO]

- **Papel:** [controlador / operador / conjunta]
- **Dados:** [categorias]
- **Sensíveis:** [sim/não]
- **Crianças:** [sim/não]
- **Base legal proposta:** [hipótese + artigo + marca]
- **Por que não as outras:** [1-2 linhas]
- **Transferência internacional:** [não / sim — mecanismo]
- **RIPD:** [recomendado / não necessário — motivo]

#### Achados
1. ...

#### Próximos passos
- [ ] registrar no inventário de operações (art. 37)
- [ ] ...

> **Nota ao revisor:** fontes e marcas, premissas, o que conferir.

Se a pessoa não for advogada, troque "pode seguir" por "pontos para levar ao advogado antes de seguir".
