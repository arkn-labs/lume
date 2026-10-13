# Jurisprudência Jusfy: investigação e plano para o Lume

Investigação de 13/10/2026 da [página autenticada da Jusfy](https://app.jusfy.com.br/jurisprudencia). O fluxo de pesquisa por tema foi exercitado no Chrome do usuário e a rede capturada foi analisada pelo REA. A fase de investigação produziu somente documentação e evidências; a implementação posterior do Lume está registrada separadamente.

A continuação recuperou o frontend carregado e estabeleceu o caminho de upload para recomendação. Após resolver o acesso a arquivos da extensão, um envio sintético confirmou os dois endpoints e retornou vinte julgados. A resposta revelou três consultas e pool informado de quarenta candidatos. O código do servidor permanece desconhecido.

A Jusfy separa a pesquisa direta de julgados da pesquisa orientada por uma peça. A primeira entrega resultados paginados, filtros, destaques de termos, ementa e acesso à fonte oficial. A segunda recebe um documento e contexto opcional e informa consumo de uma conversa de IA. Foi exercitada uma vez com um PDF fictício, sem cliente ou processo real.

A comparação inicial recomendou ampliar o módulo Pesquisa do Lume. O acervo, o histórico privado, o leitor e os vínculos versionados a casos já estavam no código. As principais diferenças identificadas eram os filtros estruturados, os trechos destacados, a citação acessível no resultado e a entrada por documento. A abrangência nacional da Jusfy depende de dados e operação de coleta que esta investigação não revela.

## Documentos

O [design concreto da implementação do Lume](../jurisprudencia-lume-2026-10-13/README.md) consolidou a fase documental em contratos, execução, persistência e critérios de aceite. As etapas 1–3 foram depois integradas e verificadas na aplicação, conforme o [registro da implementação](../jurisprudencia-lume-2026-10-13/implementacao.md). A etapa 4 permanece futura.

- [Visão comparativa com o Lume](comparativo-lume.md): recursos existentes, diferenças e prioridades.
- [Implementação recuperada](implementacao-jusfy.md): fluxo do frontend, contratos por documento, cache, erros e correções da primeira rodada.
- [Ensaio por documento](ensaio-documento.md): envio único, respostas reais, consultas geradas e limites dos resultados.
- [Evidências da segunda rodada](evidencias-rodada-2.md): bundles, recorte inerte, análise REA e pré-condição do ensaio por documento.
- [Comportamento observado](comportamento.md): telas, ações, estados, mobile e limites da investigação.
- [Contratos observados](contratos.md): requisições, campos de resposta, paginação, filtros e histórico.
- [Plano para o Lume](plano.md): pontos existentes, mudanças propostas, ordem de implementação e critérios de aceite.
- [Registro de evidências](evidencias.md): referências REA, nove respostas HTTP, capturas e perguntas em aberto.

## Cobertura

Foram conferidos pesquisa por tema, pesquisa por um número de processo conhecido, segunda página, seleção de tribunais, tipo Acórdãos, período relativo, período explícito, ordenação por data, expansão de ementa, histórico e reabertura de uma busca. Também foram conferidos o estado sem resultados, o carregamento e a apresentação desktop em 1536 × 816. O override mobile solicitado foi 390 × 844; as imagens exportadas têm 390 × 843.

O formulário de busca por peça foi inspecionado, incluindo formatos, limite anunciado, contexto opcional e botão desabilitado sem arquivo. O código e o ensaio confirmaram POST /ai/upload seguido de POST /ai/recommend com referências a documentos e contexto. A resposta trouxe as consultas geradas e os julgados selecionados. Extração, modelo e ranking no servidor permanecem desconhecidos. O conteúdo de cópia foi recuperado do código; clipboard, links externos de inteiro teor e erros de rede não foram exercitados.

## Método e efeitos da observação

O Chrome estava acessível pela extensão, sem endpoint CDP de loopback identificado. A inspeção visual e a captura de eventos usaram a capacidade CDP da extensão. Na primeira rodada, o REA executou `inspect_web_network_capture` sobre um HAR local normalizado dessas respostas, sem acessar novamente os URLs registrados. Na segunda, executou análise estática de JavaScript capturado e de um recorte com intervalos rastreáveis ao original. Não houve inspeção REA direta da página ou acesso ao código do servidor da Jusfy.

O HAR exclui cabeçalhos e cookies. Os identificadores privados do histórico foram substituídos. Tempos de transporte são desconhecidos; os zeros dos campos obrigatórios do HAR não são medições de latência. As respostas de julgados contêm textos e links públicos retornados pela pesquisa, preservados como evidência.

As consultas de observação criaram seis entradas no histórico da Jusfy. Ao fim da primeira rodada, a aba foi devolvida à tela inicial de pesquisa por tema, com filtros padrão e viewport restaurado. Ao fim da continuação, ficou na tela dos vinte resultados da peça sintética. Houve um envio autorizado de documento. O débito de conversa não foi medido e o agente não alterou configurações da conta ou da extensão.

## Validação da investigação

REA analisou os nove registros do HAR e exportou dois registros de evidência, incluindo a captura preliminar. Na continuação, analisou o bundle de jurisprudência e um recorte funcional rastreável; o relatório registra a cobertura parcial e os limites semânticos. Foram conferidos links locais, conteúdo, hashes, recortes, estrutura das capturas e imagens. A fase de investigação documental não iniciou testes de aplicação, build, servidor local ou banco temporário. Os testes da implementação posterior constam no [registro da implementação](../jurisprudencia-lume-2026-10-13/implementacao.md). A [segunda rodada](evidencias-rodada-2.md) também registra a limpeza recusada do diretório temporário de ReportLab.
