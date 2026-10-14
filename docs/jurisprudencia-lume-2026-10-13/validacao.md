# Critérios de aceite da jurisprudência

Critérios de verificação do desenho escolhido. A entrega original de design não executou testes de aplicação. O [registro de implementação](implementacao.md) acompanha as verificações agora executadas pelo coordenador; os cenários abaixo permanecem critérios de aceite de comportamento, persistência e autoridade.

## Contratos e pesquisa direta

| Cenário | Resultado exigido |
| --- | --- |
| Dois tribunais e um tipo | Filtros atuam no conjunto recuperado antes da ordenação e paginação; não apenas nos cartões da página |
| Intervalo e datas ausentes | Datas inclusivas de julgamento, com fuso/documentação definidos; dado ausente não vira data inventada |
| Ordem recente | Ordem por data conhecida, com desempate estável e sem depender de score da IA |
| Número de processo | Correspondência normalizada preserva identificadores nativos; decisões distintas do mesmo processo continuam distintas |
| Número ambíguo ou sem fonte | A pessoa vê as correspondências disponíveis ou a limitação de cobertura, sem promessa de inexistência nacional |
| Reabrir histórico | Critérios e modalidade permanecem os mesmos; não chama fonte ou modelo novamente |
| Próxima página repetida | Mesmo cursor/pedido não cria outra página nem nova coleta; resultados já exibidos não reaparecem |
| Fonte sem suporte a filtro | Não informa total filtrado da fonte a partir de uma página parcial; explica quais resultados/cobertura conseguiu consultar |

## Documento e proveniência

| Cenário | Resultado exigido |
| --- | --- |
| PDF textual e DOCX | Questões derivadas do texto efetivamente usado, com referência verificável de página/parágrafo |
| PDF misto e digitalizado | Páginas sem texto passam por OCR no runtime correto; nenhuma omissão é apresentada como leitura completa |
| Documento vazio, inválido ou acima do limite | Estado próprio e ação útil; nenhuma consulta vazia ou lista inventada |
| Documento editado durante a operação | Resultado identifica a versão fixada; nunca mistura chunks atuais com o original anterior |
| Trecho enviado pelo navegador que não existe no documento | Servidor rejeita a origem alegada |
| Anexo de outra pessoa/conversa | Servidor recusa antes de ler bytes, extrair ou despachar IA |
| Fonte privada revogada | Interrompe novas saídas e publicação dependentes; respostas e cache deixam de expor texto derivado |
| Extração compartilhada ainda em execução | Cancelar a recomendação não cancela o trabalho necessário a outra operação |
| Histórico reaberto após atualização do acervo | Mostra a versão que sustentou a recomendação ou informa explicitamente que ficou indisponível |

## Recuperação, seleção e citação

Preparar um conjunto sintético anotado por questão, contendo decisões úteis favoráveis e contrárias, decisões do mesmo tema sem responder à questão, decisões duplicadas em fontes diferentes e metadados incompletos. Guardar a anotação fora do resultado gerado pelo modelo.

O sistema deve encontrar candidatos por questão, explicar qual questão cada resultado atende e conservar os contrapontos pertinentes. A posição favorável não aumenta, por si, a nota de relevância. Uma avaliação parcial, indisponível ou desabilitada aparece como tal.

Cada destaque deve resolver para um trecho exato da versão indicada. A cópia de ementa e a citação usam o mesmo snapshot. Um modelo não pode inventar ID, URL, trecho ou data. O teste inclui a divergência observada na Jusfy entre registro do título, registro estruturado e URL, para impedir que uma referência incoerente seja apresentada como conferida.

Ler resultado, abrir inteiro teor, copiar ementa e adicionar referência ao caso continuam ações diferentes. Adicionar ao caso mantém o gate existente de avaliação atual e correspondente ao caso/material. Bypass permite o status não avaliado, com escolha explícita, e não aceita avaliação de outro caso ou outra versão.

## Concorrência, cobrança e recuperação

Usar transporte de IA controlado e pontos de falha, sem provedor real, para demonstrar:

- Duplo clique com a mesma identidade de pedido recupera a mesma operação.
- Mesma chave com entrada diferente é recusada.
- Dois workers não publicam o mesmo estágio com leases distintos.
- Crash antes do despacho não cobra IA.
- Resposta concluída, seguida de falha no commit, não deixa cobrança sem resultado retomável nem permite um segundo débito para a mesma tentativa.
- Estado incerto depois do despacho é explicitado; não se promete execução exatamente uma vez no provedor.
- Cancelamento durante a chamada envia AbortSignal, impede novas etapas e publicação tardia; chamadas já concluídas seguem a política de cobrança registrada.
- Reabrir, paginar e copiar resultados não regeneram questões ou avaliações.
- OCR retomado não cobra novamente a mesma unidade do original.
- Sessão encerrada, participação removida ou política alterada impedem despacho e retorno de conteúdo dependente.
- Retomada por nova ação da pessoa reautoriza as fontes e registra a nova autoridade; não reutiliza a sessão encerrada como permissão.

## UI e operação

Conferir desktop, 390 px, teclado e temas claro/escuro conforme [DESIGN.md](../../apps/web/DESIGN.md). A Pesquisa permanece em uma aba do canvas e usa a conversa existente. Controles têm nomes acessíveis, status anunciado, foco devolvido ao fechar e alvos de 44 px no celular. Perguntas, filtros, fonte/material indisponível e estados de retomada devem caber sem overflow horizontal.

Antes de liberar a recomendação, executar a jornada com uma peça sintética, corpus determinístico e configuração de avaliação off/shadow/enabled. Conferir por fonte a atualização, o número de materiais disponíveis, os filtros aptos e as falhas; nenhum fixture demonstra cobertura nacional ou qualidade jurídica de produção.

## Onde estender a verificação

Os arquivos abaixo existem e serão pontos de extensão. Uma suíte própria de recomendações deve exercitar a API/capacidades e as retomadas, em vez de replicar funções internas.

- [Pesquisa e fontes](../../apps/web/tests/research-core.test.ts).
- [Capacidades e histórico privado](../../apps/web/tests/research-capabilities.test.ts).
- [Avaliações, versões e referências](../../apps/web/tests/research-case.test.ts).
- [Extração](../../apps/web/tests/document-extraction.test.ts) e [créditos](../../apps/web/tests/credits.test.ts).
- [E2e de fontes](../../apps/web/e2e/research-source-round3.e2e.ts), [corridas do linker](../../apps/web/e2e/research-linker-race.e2e.ts) e [upload](../../apps/web/e2e/vault-upload.e2e.ts).

Na implementação, rodar os checks relevantes da raiz, `pnpm lint`, `pnpm typecheck` e `pnpm test`. Rotas/configuração/compilação exigem build com ambiente e setup válidos. Iniciar testes locais, bancos temporários, servidores, build ou e2e depende de autorização conforme [AGENTS.md](../../AGENTS.md). A limpeza preserva processos, bancos, dados e caches que existiam antes do ensaio.
