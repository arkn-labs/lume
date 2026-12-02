---
id: feature-risk-assessment
label: Avaliação de risco jurídico de funcionalidade
description: Faça uma avaliação estruturada de risco jurídico de uma funcionalidade de produto, capacidade de negócio ou novo caso de uso, cobrindo cenários concretos de risco, probabilidade, impacto, mitigações, risco residual, panorama regulatório, precedentes pertinentes, opções e uma recomendação de decisão. Use para funcionalidades inéditas ou de alto impacto, questões de lançamento escalonadas ou comparação de opções para a gestão.
---

# Avaliação de risco jurídico de funcionalidade

Avalie uma funcionalidade ou caso de uso com profundidade suficiente para embasar uma decisão. Concentre-se nos poucos riscos capazes de mudar a decisão; não tome a decisão final de lançamento ou de aceitação de risco.

## Limites do ambiente da Justisia

1. O caso em contexto e o Cofre identificam o caso atual; o destino padrão é um documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou o Cofre. Para outros casos, siga as regras de acesso da Justisia: leia apenas o que a tarefa exigir, mantenha a procedência distinta e escreva em outro caso somente quando a pessoa pedir expressamente esse destino. Pastas externas vinculadas continuam somente leitura.
2. Não varra material sem relação com a tarefa nem combine casos silenciosamente. Sem caso em contexto, trabalhe com os materiais atuais e pergunte apenas os fatos capazes de reverter a avaliação.
3. Por padrão, responda no chat. Salve um relatório formal somente quando for pedido e somente em um documento da Justisia (`k5_artifacts_draft` para texto, `k5_artifacts_page` para conteúdo tabular ou visual) ou no Cofre, conforme as regras de acesso da Justisia.

## Use esta profundidade quando

- a questão for inédita ou estiver fora de uma calibragem existente;
- o resultado de uma triagem rápida for `precisa de revisão` ou `pausar`;
- a funcionalidade afetar dados sensíveis, crianças ou outros grupos de alto impacto, decisões automatizadas, transações importantes ou preocupações regulatórias ativas;
- a liderança precisar de uma comparação de opções e de uma decisão sobre o risco residual.

Use a triagem rápida para perguntas rotineiras e de baixo impacto.

## Confirme as informações de entrada

Identifique:

- o que a funcionalidade faz e o que muda em relação a hoje;
- as pessoas, os dados, os locais e o processo de negócio afetados;
- os piores resultados razoavelmente previsíveis;
- o desenho atual, os controles e o estágio de lançamento;
- a decisão, o responsável pela decisão e o prazo;
- política, calibragem, histórico ou apetite a risco da empresa que estejam documentados.

Faça apenas as uma a três perguntas faltantes com maior chance de mudar o resultado. Não apresente prática geral do setor como política da empresa.

## Fluxo de trabalho

### 1. Defina o escopo e a jurisdição

Indique a versão da funcionalidade, a decisão, os limites, as jurisdições aplicáveis e a data da avaliação. A jurisdição é uma informação de entrada, não um padrão presumido. Analise múltiplas jurisdições separadamente e nunca transfira uma conclusão de uma para outra sem fonte de autoridade verificada.

### 2. Monte a tabela de provas

Separe materiais verificados, declarações da pessoa, premissas explícitas e pontos desconhecidos. Para cada premissa crítica, diga como a avaliação muda se ela for falsa.

### 3. Analise de dois a cinco riscos relevantes para a decisão

Use a mesma estrutura para cada risco:

```markdown
### Risco [N]: [nome curto]

**Cenário de gatilho:** [fatos específicos que criam o problema]
**Partes afetadas:** [quem é afetado]
**Base fática:** [fonte ou desconhecida]
**Fundamento jurídico:** [fonte de autoridade verificada e procedência, ou pesquisa necessária]
**Probabilidade:** [baixa / média / alta] — [motivo]
**Impacto:** [baixo / médio / alto] — [motivo jurídico, financeiro, operacional ou reputacional]
**Controles existentes:** [controles cuja existência está comprovada]
**Lacuna:** [o que falta]
**Risco residual:** [risco e incerteza depois dos controles]
**Confiança nas provas:** [baixa / média / alta] — [suficiência do material]
```

Não use uma única cor ou nota para esconder a incerteza.

### 4. Verifique o direito e sua atualidade

Use apenas as ferramentas de pesquisa autorizadas da jurisdição ativa (Brasil). Inclua links reais das fontes, datas de vigência, território, nível de autoridade e procedência. Marque o material trazido pela pessoa como fornecido pela pessoa. Se as ferramentas instaladas não conseguirem verificar a fonte de autoridade necessária, informe a lacuna de cobertura e mantenha a questão em aberto; não a preencha com a memória do modelo nem com uma fonte da web não autorizada.

### 5. Acrescente o panorama regulatório quando for pertinente

Inclua uma seção separada quando os reguladores estiverem ativamente atentos à área. Identifique o regulador, as declarações ou medidas oficiais atuais, por que a funcionalidade pode atrair atenção e as datas das fontes. Omita a seção quando não houver material verificado e relevante para a decisão.

### 6. Acrescente precedentes comparáveis quando for útil

Descreva produtos comparáveis, casos de fiscalização, litígios ou incidentes operacionais verificados. Explique as semelhanças e as diferenças. A ausência de fiscalização contra um concorrente não é prova de segurança. Identifique tudo o que for apenas uma pista e mantenha fora da recomendação até ser verificado.

### 7. Compare as opções

Apresente ao menos duas opções executáveis, como lançar conforme projetado, acrescentar controles, reduzir o escopo, adiar ou remover um componente.

| Opção | Ação | Mudança no risco | Custo ou prazo | Pré-condições | Responsável pela decisão |
|---|---|---|---|---|---|

Não invente custo de engenharia, prazo, responsável ou aceitação pelo negócio.

### 8. Recomende e calibre

Escolha uma recomendação sustentada pelas provas. Indique o risco residual, quem deve aceitá-lo e qual fato novo exige reavaliação. Calibre com base na postura de risco documentada da empresa, quando disponível; caso contrário, identifique a recomendação como não calibrada ao apetite específico da empresa.

### 9. Encaminhe o trabalho especializado

Se uma skill que de fato conste do catálogo de skills da Justisia, carregadas com `k5_skills_load`, cobrir privacidade, contratos, governança de IA, relações de trabalho, propriedade intelectual ou outra questão, execute-a conforme necessário. Se não constar do catálogo, liste-a como trabalho posterior, sem inventar comando nem afirmar que foi concluída.

## Saída

```markdown
# Avaliação de risco jurídico de [funcionalidade / caso de uso]

## Sumário executivo
- **Recomendação:** [opção]
- **Principais riscos:** [até três]
- **Condições da decisão:** [fatos ou controles exigidos]

## Escopo, jurisdição, versão e premissas
[escopo e tabela de provas]

## Análise de riscos
[riscos estruturados]

## Panorama regulatório (se pertinente)
[atividade atual verificada]

## Precedentes comparáveis (se útil)
[comparação verificada e limites]

## Opções
[tabela comparativa]

## Recomendação e aceitação de risco
[trade-off, risco residual, responsável pela decisão]

## Ações posteriores
- [ ] [ação, responsável se conhecido, prazo se conhecido]

## Fontes e itens não resolvidos
- Verificadas: [fontes]
- Não resolvidos: [itens]
```

## Salvaguardas

- Não faça o inventário de todo risco imaginável; concentre-se nos riscos capazes de mudar a decisão.
- Não invente política da empresa, apetite a risco, incidentes, controles ou aprovação.
- Não se baseie em lei, fiscalização ou precedente não verificados.
- Não equipare inconveniência comercial a risco jurídico nem permissão legal a recomendação de lançamento.
- Não afirme que houve revisão especializada sem um resultado real.
