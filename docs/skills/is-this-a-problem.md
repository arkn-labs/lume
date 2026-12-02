---
id: is-this-a-problem
label: Triagem rápida de questão jurídica
description: Faça a triagem de uma pergunta jurídica rápida de produto ou de negócio em seguir com a preparação atual, precisa de revisão, ou pausar e escalonar, identificando o fato faltante mais importante e a próxima ação. Use para “isso é um problema”, “podemos fazer isso”, “o Jurídico precisa revisar”, “pergunta rápida” ou checagens de bom senso imediatas.
---

# Triagem rápida de questão jurídica

Dê a resposta responsável mais curta para uma pergunta de decisão. Esta é uma triagem inicial, não aconselhamento jurídico final nem substituto de revisão especializada.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos expostos a esta sessão. Leia apenas o que a tarefa exigir e mantenha a procedência distinta. Não varra material sem relação com a tarefa; trate fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita suportada.
2. Sem caso em contexto, responda com base neste turno. Não exija a criação de um caso.
3. Responda no chat. Não crie arquivos, não altere o estado do caso nem afirme que houve aprovação ou registro de acompanhamento.
4. Aplique a calibragem, a política, as permissões contratuais e os limites de aprovação documentados da empresa, quando disponíveis. Se não houver nenhum, diga que o resultado não está calibrado para a empresa.

## Triagem

### 1. Reformule a decisão

Confirme em uma frase o que a pessoa quer fazer, onde, para quem e com quais dados ou materiais. Não reduza várias perguntas complexas a um único resultado de triagem.

### 2. Faça uma pergunta-armadilha

Faça a única pergunta faltante com maior chance de reverter a resposta.

| A pergunta soa como | Pergunte |
|---|---|
| Adicionar um fornecedor ou integração | Quais dados ou acessos chegam ao fornecedor, e que uso é permitido por contrato? |
| Mudar um padrão ou inscrever usuários automaticamente | Isso preserva as escolhas existentes de consentimento, preferência e opt-out? |
| Usar um nome, logotipo, marca ou conteúdo | Que permissão escrita cobre este uso e este canal? |
| Treinar ou construir com dados existentes | Que finalidade e direitos de uso foram informados ou acordados na coleta? |
| Automatizar uma decisão ou recomendação | Quem é afetado, qual a relevância do resultado e há revisão humana? |
| “Só interno” | De quem são os dados tratados: empregados, clientes ou terceiros? |
| “Já fazemos algo parecido” | O que é substancialmente diferente desta vez? |

Se uma resposta for insuficiente, escolha `precisa de revisão` e liste o conjunto mínimo de fatos, em vez de conduzir uma longa entrevista.

### 3. Faça apenas a verificação mínima

Se uma regra jurídica, data de vigência ou fonte de autoridade resolver a questão e uma skill autorizada de consulta correspondente constar do catálogo de skills da Justisia, carregadas com `k5_skills_load`, use-a. Encaminhe questões com múltiplos temas, múltiplas jurisdições ou inéditas para uma skill especializada. Se as ferramentas ativas não conseguirem verificar o direito necessário, não o substitua por uma resposta confiante de memória.

### 4. Escolha um status

#### ✅ Seguir com a preparação atual

Use somente quando os fatos críticos forem suficientes, a ação se enquadrar na política ou autorização documentada, nenhum gatilho especializado for aparente e toda fonte de autoridade necessária tiver sido de fato verificada. Isto não é aprovação final nem permissão para assinar ou lançar.

#### ⚠️ Precisa de revisão

Use quando faltar um fato decisivo, o direito atual, a posição da empresa, um direito contratual ou uma avaliação especializada. Indique exatamente o que revisar e o material mínimo necessário.

#### 🛑 Pausar e escalonar

Use quando a ação externa pretendida for difícil de reverter e apresentar risco relevante razoavelmente fundamentado, conflitar com uma proibição ou escolha expressa, carecer de material crítico ou exigir aceitação de risco por quem tem competência. Indique qual etapa deve pausar e que condição libera a pausa. Não use a pausa apenas porque a resposta é incerta.

## Saída

Mantenha a resposta em três a seis linhas:

```markdown
[✅ Seguir com a preparação atual | ⚠️ Precisa de revisão | 🛑 Pausar e escalonar]

**Por quê:** [uma frase separando fatos de pontos desconhecidos]
**Próximo passo:** [uma ação concreta]
**Limite:** [premissa, jurisdição, calibragem ou item não verificado]
```

Se a pergunta for complexa demais, diga isso e encaminhe apenas para uma skill que conste no momento do catálogo de skills da Justisia.

## Salvaguardas

- Não troque velocidade por falsa certeza.
- Não transforme “nenhum problema encontrado até agora” em “nenhum risco”.
- Não cite lei ou fiscalização com base na memória do modelo.
- Não invente política, escopo de aprovação, responsável ou prazo.
- Não deixe a triagem crescer até virar um memorando; encaminhe o trabalho complexo.
