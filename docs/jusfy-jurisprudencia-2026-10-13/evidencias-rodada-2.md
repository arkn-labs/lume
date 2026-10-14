# Evidências da investigação de implementação

Continuação em 13/10/2026, sobre a mesma aba autenticada da Jusfy. Foram capturados scripts externos já carregados, tratados como texto inerte. Nenhum bundle foi executado por ferramenta de análise e nenhum valor de sessão foi lido.

## Artefatos e derivação

| Artefato | Identidade |
| --- | --- |
| [Bundle de jurisprudência](evidencias/frontend-2/jurisprudencia/index-CeEyyyg8.js) | 597.454 bytes; SHA-256 `eebe152d367033de17aa1131b90f7923d9f40e8c91ad323443f904d22c481afc` |
| [Bundle da plataforma](evidencias/frontend-2/plataforma/main.973812d9.js) | 4.006.489 bytes; SHA-256 `1bc9acf3a4c3c74e396e8dffcf9e4cb5266b9e9d14976194879521ade15a6998` |
| [Recorte funcional](evidencias/frontend-2/recorte-funcional/jurisprudencia-funcoes-capturadas.js) | 44.830 bytes; SHA-256 `eeee308f55915e7f46587920e78d0f51f03730b6e36f3fb5788e4c13747494ee` |

A aquisição usou Debugger.getScriptSource com IDs obtidos do inventário de scripts carregados. O módulo de jurisprudência é um script module. Não declarou source map. O bundle pai declarou source map, mas ele não foi obtido. A leitura do pai foi limitada a ocorrências textuais relacionadas ao módulo e não resolveu uma implementação adicional do pipeline de documento.

O [manifesto de aquisição](evidencias/frontend-2/manifesto.json) registra origens e método. O [manifesto do recorte](evidencias/frontend-2/recorte-manifesto.json) registra 50 statements completos selecionados por AST, nomes, intervalos UTF-16 e offsets UTF-8 do original. Os statements foram copiados sem alteração interna e separados por LF. O recorte não contém todas as dependências do bundle e não é uma implementação nova para execução.

## Registros REA

A [exportação da segunda rodada](evidencias/rea-investigacao-2.json) contém nove registros retidos no momento da exportação, incluindo os dois HAR anteriores. Seu tamanho é 12.817.937 bytes. As referências relevantes são:

| Referência | Evidence ID | Escopo e limite |
| --- | --- | --- |
| JS completo | `ev_6ab8f911fb5eda4b4590c28478e0d7707b902e6207930bf0c6d227f1ea7a56e7` | Parseou 169.819 nós; análise semântica esgotou heap de aproximadamente 1 GiB e retornou cobertura parcial |
| Resumo do completo | `ev_dafc1cbad2fe7fecf7a6a9c60dc74a2eb307391bca94b8bf1bf4a05d37de3d80` | Projeção da análise retida, sem repetir produtor |
| Módulo do completo | `ev_029fcca369648dc40f824dad774d0d320ed1de2f3ef188b75582778c7a9bea9b` | Identidade e observações retidas; não recuperou call graph completo |
| Recorte funcional | `ev_f73d5619af2925ea50c77a1f920c36a1f1feac9793298fb88c5defe5548b9e2e` | Parseou 9.570 nós sem truncar inventário; semântica ainda tem dependências/calls dinâmicos desconhecidos |
| Resumo do recorte | `ev_b8cce662fe1c3601dbf319c02970a6d15088ed310a86ff882cf1e505344c62d2` | Projeção do recorte; 2.022 unknowns semânticos registrados, não promessa de resolução completa |
| Tentativa de trace | `ev_cd5b57339be5f5e70efcba598103199ed1dbb875624840fbe6f28a9181b81014` | Seed API contendo /ai/upload não encontrou nó. O resultado não é evidência de ausência da função |

Os achados funcionais foram corroborados por leitura direta dos statements e por dois revisores com escopos separados de documento e pesquisa. As conexões REA dos revisores não compartilhavam os IDs retidos do agente principal; eles conferiram o hash e leram o artefato inerte. Suas conclusões não são traces REA adicionais nem observações de execução.

O inventário completo dentro do recorte não torna o recorte equivalente ao bundle inteiro. Os chamadores e propriedades dinâmicos excluídos continuam desconhecidos. A interpretação do handler de documento vem das invocações explícitas e seus consumidores no source, com esse limite.

## Localizações verificáveis

Offsets abaixo são bytes UTF-8 a partir de zero no bundle original de jurisprudência.

| Símbolo | Offset | Achado |
| --- | --- | --- |
| `So`, `Z1` | 363.699, 363.890 | Protocolo, origens e dispatch do iframe |
| `jl` | região 364.900 | Montagem do Bearer a partir do estado de token; valor não capturado |
| `__` | 365.858 | Parâmetros de GET /search, incluindo tipos repetidos e suporte opcional a date_field |
| `T_` | 366.639 | POST /ai/upload, File original em FormData files |
| `M_` | 366.864 | POST /ai/recommend, documentos referenciados e hint |
| `U_`, `H_` | 368.388, 368.496 | Mapeamento real dos grupos de tipo |
| `gE` | 526.284 | Texto de cópia, ementa integral e referência |
| `vE` | 527.216 | Normalização do resultado e campos de origem |
| `D5` | 532.591 | Chamada de busca e cache de cinco minutos; omite date_field |
| `yE` | 532.947 | Cartão; HTML dos highlights e abertura de URL |
| `Y5` | 551.161 | Lista de resultados da recomendação, sem paginação |
| `K5` | 553.286 | Estado, mutação, handlers e fluxo entre upload e recomendação |
| Mutação em `K5` | 553.741 | Invocação efetiva de T_ seguida por M_ |
| Validação em `K5` | 555.624 | Primeiro arquivo, extensão e 10 MiB |
| `Z5` | 566.916 | Formulário de documento e contexto |
| `W5` | 574.004 | Wrapper embutido, sem troca do pipeline de documento |

## Preparo e bloqueio inicial do ensaio

Foi criada e renderizada uma [peça sintética de uma página](evidencias/documento-sintetico/peticao-sintetica-investigacao.pdf), sem nomes, CPF, endereços ou processo real. Sua identidade final é 2.744 bytes e SHA-256 `dba65b11bf5d7b526765cc21afe8941a8e513bd376d027eab8b69016767b7d60`. O [texto extraído](evidencias/documento-sintetico/texto-verificado.txt) e a [renderização](evidencias/documento-sintetico/preview.png) conferem o conteúdo antes do envio.

O file chooser foi acionado. setFiles falhou com a orientação de habilitar Allow access to file URLs na extensão ChatGPT. Após o usuário pedir uma retentativa, o file chooser foi acionado novamente e setFiles retornou o mesmo bloqueio. O botão de envio permaneceu desabilitado e o documento não chegou ao formulário. Não foi executado o envio, nem foi confirmado consumo de conversa.

O [registro da retentativa](evidencias/documento-sintetico/retentativa-upload.json), salvo em 13/10/2026 às 16:38 UTC, contém o resultado da seleção e os metadados de rede filtrados para os dois endpoints. Não encontrou essas requisições, mas o buffer de eventos informou truncamento desde o cursor inicial. Portanto essa captura não comprova ausência de requisições em todo o intervalo. O estado do formulário, com arquivo ausente e envio desabilitado, é a evidência direta de que este ensaio não passou da seleção.

Depois da habilitação pelo usuário e reconexão do Chrome, foi concluído um único envio sintético. Essa configuração é uma pré-condição de acesso local da extensão; não foi alterada pelo agente. O [ensaio executado](ensaio-documento.md) registra upload e recomendação HTTP 200, respostas completas, três consultas e vinte hits do STJ. O processamento interno no servidor permanece desconhecido.

Para gerar o fixture foi usado ReportLab em diretório temporário isolado, sem instalar dependência no projeto ou alterar seus manifests. A revisão automática recusou limpeza desse diretório, inclusive a tentativa limitada a arquivos/dirs desse próprio caminho, com motivo genérico blocked by policy. Ele permanece em `C:/Users/douglas.araujo/AppData/Local/Temp/rea-jusfy-pdf-ad60d1252c2c4fb8a4ac77611d99a020`. Nenhum teste, servidor ou banco local do Lume foi iniciado.

## Cobertura após esta rodada

| Pergunta | Estado |
| --- | --- |
| Como o documento chega à API e quais campos entram na recomendação? | Respondida no frontend e corroborada no envio único de PDF |
| O navegador converte DOC/DOCX ou extrai texto? | Não no caminho recuperado; comportamento do servidor em aberto |
| Que campos a tela consome da recomendação? | Hits e total, reaproveitando normalizador/cartão; resposta também trouxe page, size e ai com consultas/contagens |
| Retry/Voltar cancelam ou reaproveitam upload? | Retry repete upload; Voltar não aborta, conforme código |
| Como são agrupados os tipos? | Mapeamento estático estabelecido |
| Qual campo de data o servidor usa? | Em aberto; frontend não informa date_field |
| Histórico restaura filtros? | Handler não repassa filtros; captura anterior usava padrões |
| Como a citação é copiada? | Texto composto recuperado; clipboard runtime não exercitado |
| Quais motores/modelos e estratégia de coleta formam o backend? | Em aberto; docs públicas e rótulos do cliente não resolvem a implementação |

## Fontes públicas complementares

A [política da Jusfy, seção 6.1](https://jusfy.com.br/wp-content/uploads/2026/02/Jusfy-Politica-de-Privacidade-Atualizada.pdf), datada de 12/02/2026, descreve aquisição automatizada de fontes públicas em termos gerais. O [manual de jurisprudência](https://help.jusfy.com.br/manual-de-uso-jurisprud%C3%AAncia), atualizado em 03/09/2026, descreve pesquisa por documento. Nenhum deles identifica conectores, motor de ranking ou modelo deste backend.
