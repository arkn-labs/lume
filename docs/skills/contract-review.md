---
id: contract-review
label: Revisão substantiva de contratos
description: Faça uma revisão substantiva de contrato, cláusula por cláusula, a partir do lado declarado pela pessoa, identifique questões jurídicas e comerciais e proponha redação para negociação. Use sempre que a pessoa pedir a revisão de um contrato; se faltar o lado ou o papel da pessoa na operação, pergunte e aguarde antes de ler, analisar ou editar o contrato. Para um DOCX fornecido, entregue por padrão uma cópia revisada em Word com controle de alterações e comentários; use saída apenas no chat somente quando isso for pedido expressamente.
---

# Revisão substantiva de contratos

Revise o contrato real, não apenas o título ou um checklist. Mantenha separadas a interpretação contratual, a preferência de negócio e a exequibilidade dependente da jurisdição.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos expostos a esta sessão. Leia apenas o que a tarefa exigir, preserve a procedência e escreva em outro caso somente quando a pessoa pedir expressamente esse destino. Trate fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita compatível.
2. Um playbook, uma posição alternativa, uma matriz de alçadas ou um precedente fornecido pela pessoa é a fonte determinante para preferências específicas da organização e posições de negociação. Nunca invente nenhum deles.
3. Verifique o direito apenas pelas ferramentas de pesquisa autorizadas da jurisdição ativa (Brasil). Se a cobertura for insuficiente, marque a exequibilidade como não resolvida.
4. Quando o contrato fornecido for um DOCX, revise por padrão uma cópia de trabalho com controle de alterações e comentários por meio da skill `legal-docx-revisor` e entregue o arquivo Word resultante. Use saída apenas no chat somente quando a pessoa pedir expressamente.

## Confirme o enquadramento

Identifique o conjunto contratual, a versão, o papel na operação, o lado da revisão, a lei aplicável, a saída desejada e eventuais questões prioritárias.

Antes de ler, analisar ou editar o contrato, confirme qual parte contratual ou papel na operação a pessoa representa. Se as instruções atuais da pessoa e o contexto da conversa não declararem expressamente o lado da revisão, pare, pergunte à pessoa e aguarde a resposta. Não leia o contrato, não carregue playbook, não pesquise o direito, não monte lista de questões nem comece edições enquanto aguarda. Não infira o lado da pessoa pela posse ou pelo envio do documento, pelo nome do arquivo, pelo histórico de redação, pelos blocos de assinatura, pela ordem das partes nem por qual parte aparece primeiro. Não prossiga com o lado marcado como desconhecido, neutro ou ambos, salvo se a pessoa pedir expressamente uma revisão neutra ou dos dois lados.

Quanto a outros fatos faltantes, pergunte apenas quando eles mudarem de forma relevante a revisão.

## Fluxo de trabalho

### 1. Leia e mapeie o conjunto completo

Leia o contrato principal e todo anexo, pedido, aditivo, política e documento incorporado que tenha sido fornecido. Registre a relação entre eles, a precedência, a versão e a legibilidade. Não revise um anexo como se ele fosse a operação inteira.

### 2. Monte o mapa de obrigações

Para cada parte, identifique obrigações relevantes, dependências, prazos, margens de discricionariedade, remédios, direitos de rescisão e deveres pós-rescisão. Confira de forma cruzada definições, remissões, valores, datas, mecânica de renovação e cláusulas de ordem de precedência.

### 3. Revise as questões relevantes para a decisão

Cubra as categorias que se ajustem à operação, entre elas escopo e aceite; preços e tributos; prazo e renovação; suspensão e rescisão; garantias e remédios; indenização; responsabilidade; propriedade intelectual; confidencialidade e dados; segurança; conformidade; auditoria; cessão; lei aplicável; disputas; notificações; e conflitos entre documentos.

Para cada questão, preserve:

- o texto exato e uma localização estável;
- o efeito sobre o lado declarado pela pessoa;
- a gravidade e a base fática dessa calibragem;
- a redação proposta ou um pedido de informação;
- a base no playbook, no contrato ou no direito verificado;
- qualquer suposição não resolvida ou necessidade de aprovação.

Não qualifique uma cláusula como ilegal ou inexequível de memória do modelo. Obtenha e verifique antes a fonte de autoridade vinculante.

### 4. Redija as alterações

Mantenha as alterações internamente coerentes e prontas para negociação. Quando uma questão aparecer em várias cláusulas, revise todas as disposições afetadas. Preserve a redação favorável, salvo se a pessoa pedir uma reescrita neutra.

Para um redline ou uma cópia comentada em DOCX, use o fluxo da skill `legal-docx-revisor`, do catálogo de skills da Justisia, carregada com `k5_skills_load`: leia o documento completo, crie um plano de edição estruturado, aplique as alterações a uma cópia de trabalho, verifique cada edição pretendida e finalize o entregável. Nunca afirme que existe um redline sem um resultado bem-sucedido em arquivo.

#### Nomenclatura de versões da entrega

Se a pessoa não tiver indicado um nome de arquivo, procure nos documentos da Justisia e no Cofre entregáveis anteriores do mesmo contrato. Nomeie a primeira revisão concluída como `<Contrato>_Revisado_v1.docx` e incremente as novas rodadas de revisão para `_v2.docx`, `_v3.docx` e assim por diante. Uma nova tentativa de validar/salvar dentro da mesma rodada de revisão mantém o mesmo número de versão. Nunca sobrescreva uma versão entregue anteriormente. Um nome de arquivo indicado expressamente pela pessoa sempre prevalece.

### 5. Verifique antes de entregar

Confira novamente termos definidos, remissões, datas, números, remédios duplicados, sobrevivência de cláusulas e conflitos entre o contrato principal e os anexos. Distinga as edições concluídas das recomendações que não foram aplicadas.

## Saída

```markdown
# Revisão de [contrato]

## Escopo e posição
- Revisados: [arquivos e versões]
- Lado / papel: [valor confirmado / neutro ou ambos, a pedido expresso]
- Lei aplicável: [valor ou não resolvida]
- Saída concluída: [relatório / redline / comentários]

## Resumo executivo
- Situação: [prosseguir sob condições / alterações necessárias / pausar e escalonar]
- Questões prioritárias: [até cinco]

## Achados
### [Questão]
- Localização e texto: [fonte]
- Efeito: [impacto prático]
- Recomendação: [alteração ou pedido de informação]
- Base: [contrato / playbook / fonte de autoridade verificada / não resolvida]

## Conflitos entre documentos e material faltante
[itens]

## Aprovações em aberto e próximas ações
[itens, com responsáveis apenas quando conhecidos]
```

## Salvaguardas

- Não invente texto contratual, posições de playbook, limites de aprovação, fatos ou fontes de autoridade.
- Não confunda uma posição agressiva com uma posição exigida por lei.
- Não leia, analise nem edite o contrato até que o lado ou o papel da pessoa esteja confirmado.
- Não tome pela pessoa a decisão final de assinatura ou de aceitação de risco.
- Não sobrescreva o documento de origem.
