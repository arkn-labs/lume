---
id: review
label: Encaminhamento e integração da revisão de contratos
description: Identifica a estrutura de um pacote contratual, encaminha cada contrato ou anexo às skills de revisão de contratos disponíveis no momento e integra todos os achados em um único relatório rastreável à fonte. Use quando a pessoa pedir a revisão de MSA, NDA, contrato de SaaS, formulário de pedido, DPA, SLA, pacote de aditivos ou outro conjunto de contratos, recebido ou enviado.
---

# Encaminhamento e integração da revisão de contratos

Mapeie o pacote de documentos antes de revisá-lo, selecione as capacidades que realmente constam do catálogo de skills da Justisia, carregadas com `k5_skills_load`, e devolva um único resultado integrado. Prefira skills especializadas de revisão quando disponíveis. Quando nenhuma estiver disponível, use a revisão de base desta skill e informe a limitação.

## Limites do ambiente da Justisia

1. Use apenas o caso em contexto, o Cofre e os recursos disponibilizados nesta sessão. Leia apenas o que a tarefa exigir, preserve a procedência e escreva em outro caso apenas quando a pessoa solicitar expressamente esse destino. Trate as fontes externas conectadas como somente leitura, salvo se a pessoa autorizar expressamente uma ação de escrita suportada.
2. Não varra material sem relação com o pedido. Grave os relatórios ou redlines solicitados apenas em documento da Justisia (k5_artifacts_draft para texto, k5_artifacts_page para conteúdo tabular ou visual) ou no Cofre, conforme as regras de acesso da Justisia.
3. Use playbook do caso, guia de cláusulas, matriz de alçadas ou posição anterior apenas quando realmente existirem. Não invente padrões internos.
4. Quando o pacote contratual fornecido contiver um DOCX, adote por padrão uma cópia de trabalho revisada em Word, com controle de alterações e comentários, por meio de `contract-review` e `legal-docx-revisor`. Use saída apenas no chat somente quando a pessoa pedir expressamente. Salve o entregável em Word apenas em documento da Justisia (k5_artifacts_draft para texto, k5_artifacts_page para conteúdo tabular ou visual) ou no Cofre.
5. Não dependa de namespaces de plugin, comandos de barra (slash commands) nem sistemas de gestão de contratos não conectados.

## Confirme o enquadramento

Pergunte apenas quando uma omissão alterar o escopo ou o resultado:

- a lista de arquivos e a relação entre o contrato, os anexos, os pedidos e os aditivos;
- o papel da empresa e o lado da transação;
- a saída desejada: questões, redação para negociação, comentários, redline ou uma combinação;
- a jurisdição aplicável e os termos de precedência de idioma, quando pertinente;
- o playbook, os limites de aprovação e o prazo aplicáveis.

A jurisdição é um dado de entrada, não um padrão. Se uma conclusão sobre validade jurídica depender de uma jurisdição desconhecida, confirme-a ou marque a questão como não resolvida.

## Fluxo de trabalho

### 1. Faça o inventário do pacote

Leia primeiro os títulos, as capas, os sumários e os nomes dos anexos.

| Arquivo | Papel | Relação | Versão ou data | Legibilidade |
|---|---|---|---|---|

Não deduza o tipo de documento apenas por palavras-chave do corpo do texto. Um contrato de serviços que contém cláusulas de confidencialidade não é necessariamente um NDA.

### 2. Mapeie a estrutura

| Documento ou seção | Tratamento na revisão |
|---|---|
| Contrato principal de serviços, compra, venda, fornecimento ou consultoria, ou SOW | revisão do contrato principal |
| NDA ou acordo de confidencialidade como documento principal | revisão com foco em confidencialidade |
| SaaS, assinatura, serviço em nuvem, licença de software ou pedido recorrente | acrescente análise de renovação, dados, continuidade do serviço e saída |
| DPA ou termos de tratamento de dados | acrescente análise de dados e privacidade |
| SLA | acrescente análise de padrão de serviço, remédio, dependência e continuidade |
| Aditivo ou adendo | estabeleça primeiro sua relação e o efeito sobre a versão vigente |

Se o título for genérico, leia texto operativo suficiente para identificar a transação antes de tirar conclusões.

### 3. Encaminhe às skills do catálogo

Consulte o catálogo de skills da Justisia, carregadas com `k5_skills_load`:

- use `contract-review` como fluxo de trabalho substantivo principal, quando estiver no catálogo;
- acrescente skills especializadas do catálogo em NDA, SaaS, dados, privacidade, propriedade intelectual, segurança, trabalhista ou outras apenas quando o pacote as exigir;
- use `amendment-history` primeiro quando o histórico de versões for central;
- use `escalation-flagger` após a revisão quando um limite comprovado de playbook ou de autoridade for excedido.

Execute por inteiro cada fluxo selecionado e depois integre os resultados. Nunca invente nem acione uma skill que não esteja no catálogo.

### 4. Revisão de base quando não houver skill substantiva no catálogo

Não pare no encaminhamento e não alegue uma revisão completa por playbook. Revise o contrato à luz do objetivo declarado pela pessoa e de qualquer playbook real, cobrindo as categorias aplicáveis abaixo:

- partes, poderes, escopo, entregáveis, aceite e dependências;
- preço, pagamento, tributos, despesas, compromissos mínimos e alterações de preço;
- prazo, renovação, rescisão, suspensão, transição e devolução de dados;
- declarações, garantias, isenções de responsabilidade, níveis de serviço e remédios;
- indenização, procedimento de defesa, limites de responsabilidade, exclusões e ressalvas;
- titularidade de propriedade intelectual, licenças, feedback e materiais de terceiros;
- confidencialidade, divulgação permitida, sobrevivência das obrigações, uso de dados, segurança e deveres em incidentes;
- obrigações de conformidade, direitos de auditoria, registros, seguros e subcontratados;
- cessão, mudança de controle, publicidade, exclusividade, não aliciamento e restrições;
- lei aplicável, procedimento de disputas, notificações, ordem de precedência e conflitos entre documentos.

Para cada questão, preserve uma citação exata e uma localização estável, explique o impacto prático e ofereça uma proposta de negociação ou um pedido de informação acionável. Distinga a interpretação contratual da exequibilidade jurídica. Verifique o direito apenas por meio das ferramentas de pesquisa autorizadas da jurisdição ativa (Brasil); se essas ferramentas não cobrirem a questão, marque-a para pesquisa adicional.

A revisão de base é uma alternativa segura, não um substituto para a análise especializada ausente. Liste os temas que ainda exigem um especialista.

### 5. Integre os resultados

- Produza um único relatório em vez de saídas separadas por skill.
- Elimine questões duplicadas, preservando todos os arquivos e localizações afetados.
- Separe o texto do contrato, as declarações da pessoa, os padrões internos e as conclusões jurídicas.
- Mostre lado a lado as disposições conflitantes; não fabrique citação combinada nem decida a precedência sem base adequada.
- Proponha contraredação específica quando solicitada e respaldada, mas não alegue que existe um arquivo com controle de alterações a menos que um resultado real de edição de documento o comprove.

### 6. Verifique o escalonamento e o estado da entrega

Use uma matriz de alçadas real, quando existir. Se nenhuma matriz cobrir a questão, diga que o responsável pela aprovação é desconhecido. Não alegue que um relatório, redline, pedido, lembrete ou fluxo foi salvo ou enviado sem um arquivo ou resultado de ferramenta.

## Saída

```markdown
# Revisão de [pacote contratual / contraparte]

## Escopo e encaminhamento
- Revisado: [arquivos e versões]
- Estrutura do pacote: [contrato principal / anexo / aditivo]
- Papel da empresa: [papel ou desconhecido]
- Fluxos utilizados: [skills efetivamente usadas ou revisão de base]
- Não coberto: [arquivos ausentes, direito ou capacidade especializada]

## Resumo executivo
- **Situação:** [Seguir sob condições / Alterações ou informações necessárias / Pausar e escalonar]
- **Questões principais:** [até cinco]

## Achados
### [Questão]
- **Localização:** [arquivo, seção, página]
- **Texto:** [citação curta e exata]
- **Efeito prático:** [impacto]
- **Recomendação:** [alteração, informação ou opção de negociação]
- **Base e limite:** [playbook, fonte de autoridade verificada ou item não resolvido]

## Conflitos e material ausente
- [conflito, anexo ausente, ambiguidade de versão ou problema de definição]

## Aprovação e próximas ações
- [concluído / em aberto / desconhecido] [ação e responsável, se conhecido]
```

## Salvaguardas

- Não trate o encaminhamento como revisão substantiva concluída.
- Não invente conclusão de especialista, playbook, papel, jurisdição nem responsável pela aprovação.
- Não emende texto de cláusulas separadas em uma citação falsa.
- Não tome decisões finais de aprovação ou assinatura no lugar de uma pessoa autorizada.
