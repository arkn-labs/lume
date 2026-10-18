# Plano de implementação a partir do comparativo Jusfy

O [comparativo](README.md) define a prioridade e as estimativas. Este plano descreve os incrementos que podem ser construídos no K5 sem duplicar capacidades existentes. É uma proposta; nenhum módulo da aplicação foi alterado nesta investigação.

## 1. Acompanhamento de processos

O [plano aprofundado de OAB e monitoramento](processos-oab.md) detalha fontes, custos, contratos, fluxo assíncrono e estimativa revisada do piloto. A pesquisa complementar confirmou restrições comerciais no DataJud, que fica fora da proposta padrão para o Lume comercial.

### Primeira entrega com a base DJEN existente

O usuário abre o caso, informa ou confirma o CNJ e ativa o acompanhamento. A ficha mostra o que a fonte cobre, última consulta bem-sucedida, trabalho em andamento e próxima tentativa. Uma publicação nova aparece no caso e nas notificações. A pessoa pode pausá-lo e retomá-lo.

Reaproveitar `application/judicial-service.ts`, repositórios de links/assinaturas, scheduler, fila, coletor e notificações. Hoje a criação de assinatura não está ligada ao fluxo localizado no produto. O primeiro incremento deve integrar esse caminho, sem ampliar o significado de DJEN para autos completos.

1. Adicionar serviço de ativação/pausa do acompanhamento ao módulo judicial. Criar ou reativar assinatura de forma idempotente para o vínculo confirmado, escritório e instalação corretos. Definir a regra ao rejeitar, desvincular ou perder acesso ao caso. Não ativar silenciosamente todos os vínculos antigos.
2. Reconciliar vínculos existentes quando a pessoa pedir ativação. Evitar dupla cobrança/trabalho por assinatura duplicada. Verificar índices e invariantes do repositório antes de propor nova migração.
3. Expor estados de produto e sua origem. “Sem novidades”, “fonte indisponível”, “coleta atrasada”, “nunca coletado” e “pausado” precisam ser distinguíveis. Mostrar somente cobertura efetiva.
4. Ligar resultado do worker aos avisos existentes, com deduplicação por evento e versão. Reutilizar intervalos sobrepostos e tratamento de republicação já disponíveis.
5. Definir expectativa de atualização conforme a fonte homologada, sem prometer prazo de ingestão que o fornecedor não garante. Registrar atraso da fonte separadamente do atraso interno.

Aceite proposto: ativar pelo fluxo real cria exatamente uma assinatura autorizada; um tick elegível gera coleta e novidade no caso; repetir o tick ou receber o mesmo conteúdo não duplica o aviso; pausa/revogação impedem novas coletas; falha de fonte fica visível. Confrontar uma amostra proposta de 30 processos por 10 dias com a fonte acessível, contabilizando cobertura, ausências e divergências. São critérios futuros, não resultados desta análise.

### Da publicação à próxima ação

Adicionar “Criar tarefa” à publicação e mostrar o resumo das próximas ações na ficha do caso. Preencher referência ao evento, caso/cliente e sugestão de título. A pessoa define ou revisa data e responsável. IA pode propor descrição; não é necessária para vincular a tarefa.

Usar o serviço de Agenda e a autorização do caso. Garantir rastreabilidade entre tarefa e publicação; uma errata deve indicar que a origem mudou. O envio de uma publicação ao portal deve continuar uma escolha explícita do advogado.

Aceite proposto: publicação → tarefa em um fluxo curto, origem consultável, responsável correto e lembrete no sistema existente. Não apresentar uma data sugerida por IA como prazo processual calculado.

### Fonte processual e expansão por OAB

Fazer primeiro uma avaliação delimitada de fonte. Escolher os tribunais com base na carteira piloto; PE/RS aparecem em estudos anteriores do repositório, mas a prioridade deve ser confirmada pela carteira real. Comparar:

| Alternativa | Papel possível | Condição para prosseguir |
| --- | --- | --- |
| API oficial de tribunal ou integração autorizada | Dados e operações no recorte efetivamente oferecido | Acesso disponível, termos compatíveis e cobertura comprovada na amostra. |
| DataJud público | Fora da proposta padrão de produção comercial | Portaria CNJ 374/2026 restringe uso comercial e redistribuição. Rever somente com condição de uso documentada e compatível; não assumir descoberta por OAB ou autos. |
| Fornecedor especializado | Descoberta por OAB, movimentos e eventual documentação conforme contrato | Cotação por operação, direitos de uso, cobertura e tratamento de falhas explicitados. |

O CNJ descreve a [API pública DataJud](https://www.cnj.jus.br/sistemas/datajud/api-publica/) como acesso a metadados processuais. A pesquisa aprofundada obteve a [Portaria CNJ 374/2026](https://atos.cnj.jus.br/atos/detalhar/6972) e confirmou restrições comerciais que retiram essa fonte do desenho padrão deste SaaS. Também não há descoberta por OAB ou autos completos comprovados nessa API pública. O [plano específico](processos-oab.md) registra a revisão da decisão e as fontes alternativas.

Após a escolha, implementar um adaptador real com parsing de fronteira, operações suportadas, paginação, proveniência, orçamento, idempotência e observabilidade. Aproveitar os contratos judiciais existentes. Cada operação deve devolver limites/cobertura claros. A autorização vem de `requireWorkspace()`, acesso ao caso e instalação habilitada.

A descoberta por OAB deve produzir uma lista para revisão, com origem, titularidade informada e possível correspondência com casos/clientes existentes. Deduplicar por CNJ e identidade da fonte, sem criar clientes duplicados nem compartilhar processos automaticamente. Separar “encontrado”, “importado” e “monitorado”. A inclusão em lote deve devolver sucesso/erro por item.

Aceite proposto: ficha e movimentos de uma carteira piloto conciliados com a origem, reprocessamento sem duplicação, retomada após falha, novas distribuições encontradas dentro da janela contratada e custos por escritório observáveis. Só anunciar cobertura dos tribunais e operações efetivamente homologados.

### Evoluções posteriores

Um resumo periódico por e-mail pode agrupar novidades já autorizadas, respeitando preferências e provando o estado de entrega. Não usar o resumo como única forma de avisar falha do monitoramento.

O motor jurídico de prazo é uma entrega separada. Precisa representar evento inicial, regra aplicável, calendário e sua versão, suspensões, memória de cálculo e decisão de revisão. Começar por um recorte validado com profissional jurídico. A base de tarefas e lembretes não resolve a contagem. Não foi observado motor equivalente na Jusfy para justificar tratá-lo como requisito imediato de paridade.

## 2. Biblioteca de modelos de petição

### Primeiro catálogo e uso no caso

O usuário encontra um modelo por finalidade/área, lê o resumo, a data de revisão e os dados necessários e escolhe “Usar no caso”. O Lume abre uma cópia no editor, preenche os dados autorizados disponíveis e destaca lacunas para revisão. O documento exportado mantém a versão do modelo usada e o timbrado escolhido.

1. Criar módulo de catálogo, com modelo, versão editorial, conteúdo, finalidade, área, tipo de peça, tags, origem/autoria, revisor, data de revisão e variáveis. Separar modelos públicos curados, do escritório e pessoais; versões de conteúdo podem ser imutáveis com publicação editorial explícita.
2. Publicar um acervo inicial proposto de 15–20 peças próprias/licenciadas. Selecionar a partir do público piloto, sem copiar o catálogo da Jusfy. Responsável jurídico aprova finalidade, campos obrigatórios e atualização.
3. Adicionar listagem, busca lexical normalizada, filtros curtos e detalhe com prévia. PostgreSQL já atende esse primeiro recorte; busca vetorial não é pré-requisito.
4. Usar o serviço existente de documentos para criar a cópia. O modelo é conteúdo/estrutura; `resolveDocumentTemplateId` e o DOCX escolhido continuam tratando de estilo e exportação. Preservar as duas responsabilidades.
5. Reutilizar minutas por IA para adaptação opcional. Registrar dados e fontes utilizados, campos não preenchidos e alterações do modelo. A biblioteca deve funcionar sem chamada a modelo de IA para simplesmente copiar uma peça.
6. Incorporar modelos próprios sobre a mesma entidade, com autorização derivada da sessão/caso e permissões de compartilhamento definidas. Um associado de caso não ganha acesso automático a todo o acervo do escritório.

Reaproveitar `documents/service.ts`, `document-workflows.ts`, editor/revisões e `document-export.ts`. Estender a navegação compartilhada em `navigation.ts`; a área pode aparecer como “Modelos” e ser aberta contextualizada pelo caso. Manter pt-BR e componentes de `DESIGN.md`, com busca por teclado, filtros utilizáveis no celular e estados vazio/erro/carregando.

Aceite proposto: localizar modelo, criar cópia, preencher apenas dados autorizados, editar e exportar DOCX/PDF preservando timbrado. A atualização editorial do catálogo não altera documentos já criados. Verificar isolamento entre escritórios, tratamento de versão e exportação com campos faltantes. Medir o tempo até uma peça revisada em comparação à jornada atual; o benefício não deve ser inferido do volume do acervo.

### Cálculo e documento

Os cálculos já existem. Após biblioteca estável, permitir escolher uma versão salva do cálculo e anexar sua memória ao documento, com valores e premissas rastreáveis. Antes de criar outro mecanismo, conferir as jornadas existentes de cálculo/propostas. A integração deve preservar o resultado aprovado, sem refazer valores silenciosamente durante a redação.

## 3. Assinatura integrada

Conectar documentos e portal ao provedor escolhido, mantendo o caminho manual existente durante a adoção. Inspecionar primeiro as migrações `0051_document_signatures.sql` e `0052_signature_webhooks.sql`: há esquema legado, mas não foi localizado fluxo ativo que o utilize.

Implementar preparação de documento/versionamento, signatários, expiração, envio, estados, reconciliação por webhook e obtenção de arquivo/certificado. O envio exige ação autorizada; respostas duplicadas e fora de ordem precisam convergir ao estado correto. Publicar no portal somente a versão e os documentos autorizados, com histórico consultável.

Aceite proposto: envelope concluído, recusado e expirado, webhook repetido, indisponibilidade do provedor e acesso de outro cliente/escritório. Fechar apenas quando o arquivo final e a evidência de conclusão forem recuperáveis. Contrato e custo do provedor fazem parte da decisão de produto.

## 4. Evoluções condicionadas ao uso

| Incremento | Como aproveitar o Lume | Evidência de benefício antes de ampliar |
| --- | --- | --- |
| Cobertura de jurisprudência | Fontes/adaptadores, questões, histórico, referências e processamento atuais | Consultas reais do segmento com resultados úteis, íntegra acessível e origem verificável; medir ausência por tribunal. |
| Calculadoras e cobrança | Motores versionados, observações, memória, honorários e Asaas atuais | Conjunto independente de referência por família, reconciliação de cobranças e taxa de conclusão da jornada. Não presumir paridade por nome da calculadora. |
| Funil comercial | Cadastro atual, responsável e atividades; criar oportunidade/etapa somente se o modelo pedir | Escritórios com contatos recorrentes precisam acompanhar conversão e próximas ações. Separar arquivamento de cliente de perda comercial. |
| WhatsApp com triagem | Rollout, caixa, recepção, envio e vínculo já existentes | Piloto estável, transferência para pessoa, limites por conversa, mensagens idempotentes e custo de atendimento conhecidos. Respostas automáticas não devem surgir apenas porque chegou uma mensagem. |
| Consultas patrimoniais | Autorização de escritório, orçamento e caso como contexto | Fornecedor contratado, finalidade registrada, resultado persistido com acesso controlado e margem positiva por operação. Começar pelo tipo de consulta usado no piloto. |
| Site e e-mail | Perfil/conexões existentes quando úteis; parceiro para domínio/hospedagem | Conversão comercial que compense suporte e custo recorrente. Não construir hospedagem de e-mail apenas para adicionar um item ao menu. |
| Mapa de relações | Partes do fornecedor processual depois de disponíveis | Uso em casos com muitas partes; tabela simples atende o primeiro incremento. |

## 5. Dependências e validação

```mermaid
flowchart LR
  A[CNJ confirmado] --> B[Monitoramento ativo]
  B --> C[Publicação e alerta]
  C --> D[Tarefa revisada]
  D --> E[Modelo no editor]
  E --> F[Documento revisado]
  F --> G[Assinatura e portal]
  H[Fonte processual homologada] --> I[Andamentos e carteira por OAB]
  I --> C
```

As dependências externas precisam ser resolvidas antes de prometer o escopo completo: acesso judicial, operação de workers, conteúdo editorial, credenciais de cobrança/assinatura, dados jurisprudenciais e piloto WhatsApp. Quantidade de telas não remove essas dependências.

Cada incremento deve preservar autorização pelo usuário e escritório da sessão, acesso por caso e comportamento dos associados. Adicionar migração nova quando necessário, sem alterar migrações aplicadas nem dados/segredos locais. Escolher novos contratos como uniões de estados claros, validar a entrada externa e manter adaptadores de fornecedor separados dos serviços de produto.

A análise de TypeScript utilizou `typescript-best-practices` e `principle-type-system-discipline` como apoio à leitura dos contratos. Na execução futura, ler os guias Next.js relevantes antes de escrever rotas/componentes e seguir o desenho de `apps/web/DESIGN.md`.

O plano de validação futura inclui `pnpm lint`, `pnpm typecheck`, `pnpm test`, e2e do fluxo alterado e build quando exigido pelas instruções do repositório. Antes de iniciar testes com instâncias, bancos, e2e ou builds locais, solicitar a autorização exigida em `AGENTS.md`, inventariar o que já existe e limpar somente os recursos criados pela execução. Nada disso foi iniciado nesta análise documental.
