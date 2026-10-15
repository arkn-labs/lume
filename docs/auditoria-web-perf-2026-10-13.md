# Desempenho da área interna do Lume — 13/10/2026

O principal problema encontrado foi o carregamento inicial no celular simulado: o LCP mediano ficou entre **7,10 e 7,87 segundos**, embora a primeira pintura ocorresse perto de 1,3 segundo. No desktop local, as três telas tiveram LCP mediano abaixo de 0,5 segundo. A prioridade é antecipar a apresentação do conteúdo autorizado e reduzir o JavaScript necessário para abrir o aplicativo.

Esta auditoria produziu diagnóstico e recomendações. Nenhuma otimização foi aplicada ao código do aplicativo.

**Escopo e método**

Foram avaliados Início (`/app/command-center`), Cofre/Casos (`/app/vault`) e Pesquisa (`/app/research`), com três carregamentos frios por tela e dispositivo: 18 amostras. O escritório descartável estava vazio, com uma conversa sem mensagens; não havia provedor de IA configurado. O tutorial e os avisos legais foram resolvidos antes da coleta.

O build de produção e o PostgreSQL rodaram em uma cópia isolada do código local, incluindo as alterações que já estavam no workspace. A referência Git era `0081eb58926b89dfc01f050b79b2b2da0fe1706d`; o commit sozinho não reproduz essas alterações locais. O runtime medido foi **Next.js 16.3.5/Turbopack**, React 19.2.8, Node 26.6.0 e Chromium 153.0.8010.12, conduzido por Playwright e Chrome DevTools Protocol.

| Perfil | Configuração |
|---|---|
| Desktop | 1440 × 900, CPU sem limitação, rede local sem limitação |
| Celular | 390 × 844, DPR 3, toque, CPU 4× mais lenta, download de 200.000 B/s (1,6 Mbit/s), upload de 93.750 B/s e latência configurada de 150 ms |

Cada amostra usou um contexto novo do navegador, preservando apenas a autenticação e as preferências preparadas. O service worker permaneceu habilitado. A coleta usou `web-vitals`, Resource Timing, observação de tarefas longas e árvore de acessibilidade. Após o carregamento, foram exercitados a busca, digitação, Escape e os controles de painel/tema disponíveis. Houve ainda três amostras de um experimento de bloqueio de arquivos e um trace separado de navegação.

**Limite de interpretação:** produção usa vinext/Vite na Cloudflare. Os tempos abaixo pertencem ao Next.js local; não são os tempos do site publicado nem o percentil 75 dos usuários. A análise dos arquivos públicos publicados aparece separadamente. Não foram medidos geração de IA, pesquisa com resultados, grandes acervos, uploads ou consultas remotas ao banco de produção.

**Métricas do cenário original**

Valores medianos de três amostras. O INP corresponde somente às interações breves do roteiro; o CLS corresponde à janela inicial observada.

| Tela | Perfil | LCP | Avaliação do LCP | INP observado | CLS |
|---|---|---:|---|---:|---:|
| Início | Desktop | 0,456 s | Bom | 40 ms | 0,031 |
| Cofre/Casos | Desktop | 0,380 s | Bom | 64 ms | < 0,001 |
| Pesquisa | Desktop | 0,356 s | Bom | 64 ms | < 0,001 |
| Início | Celular | 7,872 s | Ruim | 200 ms | 0,0044 |
| Cofre/Casos | Celular | 7,100 s | Ruim | 192 ms | 0 |
| Pesquisa | Celular | 7,320 s | Ruim | 184 ms | 0 |

As referências de boa experiência são LCP até 2,5 s, INP até 200 ms e CLS até 0,1. A aprovação de Core Web Vitals exige dados de campo no percentil 75; essas medianas de laboratório não estabelecem aprovação do produto. O CLS ficou bom nas amostras. O INP do celular ficou próximo do limite: Início variou de 184 a 216 ms e Cofre de 184 a 208 ms. [Referência: Web Vitals](https://web.dev/articles/vitals).

| Tela | LCP celular: amostras em ms | FCP mediano | Título do canvas inserido no DOM | JavaScript comprimido carregado |
|---|---|---:|---:|---:|
| Início | 7872 / 7772 / 8132 | 1,296 s | 7,237 s | 637.861 B |
| Cofre/Casos | 7180 / 7096 / 7100 | 1,292 s | 7,085 s | 644.694 B |
| Pesquisa | 7364 / 7232 / 7320 | 1,344 s | 7,302 s | 723.560 B |

No Início móvel, o LCP foi um botão de sugestão do chat, inicialmente aberto. Em Cofre e Pesquisa, foi o texto do estado vazio. A inserção do título no DOM mede a montagem do canvas; no Início móvel ele pode estar atrás do painel do Lume. O TTFB mediano local ficou entre 23 e 35 ms, sem permitir concluir sobre a latência da Cloudflare ou do banco remoto.

**1. Prioridade alta: apresentar o conteúdo antes de concluir a hidratação do workspace**

Em [canvas-host.tsx](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/lume/canvas-host.tsx:21), `PublishCanvasLeaf` retorna `null` e publica a página em um `useEffect`. O registro de páginas começa vazio em [lume-workspace.tsx](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/lume/lume-workspace.tsx:57). Assim, mesmo o conteúdo que o servidor já autorizou e preparou só entra no canvas após a hidratação do cliente.

A evidência combina o código com a diferença de cerca de seis segundos entre FCP e montagem do canvas móvel. O trace adicional encontrou 20 eventos `RunTask` acima de 50 ms na thread principal, chegando a 645 ms, durante a carga e as navegações com CPU limitada. Os eventos internos `ThreadControllerImpl::RunTask` foram excluídos dessa contagem para evitar duplicação.

A correção estrutural é fornecer uma apresentação inicial da página autorizada durante o SSR e transferi-la ao registro do canvas quando ele estiver pronto. Isso precisa preservar abas retidas, rascunhos e revogação de acesso de [canvas-leaf.tsx](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/lume/canvas-leaf.tsx:15). O ganho em segundos exige implementar e repetir o teste; os seis segundos observados não são uma promessa de economia integral.

Como complemento, separar os componentes usados apenas ao abrir um diálogo. [office-shell.tsx](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/shell/office-shell.tsx:141) importa e monta busca, notificações e feedback mesmo fechados. Usar importação dinâmica acompanhada de montagem sob demanda, preservando foco e estado de abertura. Apenas trocar o import e continuar montando tudo imediatamente não adia necessariamente o download. O chat deve preservar a conversa e seu ciclo de vida ao recolher o painel.

**2. Prioridade média: adiar 294,6 kB de arquivos dispensáveis na abertura interna**

| Recurso observado na rede | Corpo transferido | Ação específica |
|---|---:|---|
| `/lume-reflexo.webp` | 216.118 B | Carregar a animação quando o estado visual a exigir |
| Lora normal | 40.648 B | Restringir a fonte/preload às telas que usam Lora |
| Lora itálico | 37.792 B | Mesma restrição |
| Total | **294.558 B** | Cerca de 25% dos bytes dos recursos iniciais do Início móvel |

[LiveLumeMark](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/live-lume-mark.tsx:9) e [SmartMark](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/smart-options.tsx:14) inserem a imagem animada mesmo quando o CSS a oculta. Corrigir ambos evita que o segundo consumidor mantenha o download. Não contabilizei duas vezes o corpo da imagem quando o navegador revalidou a mesma URL.

A Lora está no [layout raiz](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/app/layout.tsx:13), com preload padrão. A busca no código encontrou seu uso visual nas páginas públicas, autenticação e Labs; as telas internas medidas usam Geist/Geist Mono. Mover a configuração da Lora para as superfícies que a usam, preservando os diálogos dessas telas, evita os dois preloads internos.

O experimento bloqueou somente esses três arquivos no navegador, sem alterar a aplicação. Resultado no Início móvel:

| Mediana | Original | Com arquivos bloqueados |
|---|---:|---:|
| Bytes dos recursos, com cabeçalhos e sem documento HTML | 1.182.995 B | 887.237 B |
| FCP | 1,296 s | 1,028 s |
| LCP | 7,872 s | 8,156 s |
| INP do roteiro | 200 ms | 448 ms |

O bloqueio reduziu tráfego e antecipou a primeira pintura, mas **não demonstrou melhora de LCP ou INP**. As três amostras de LCP foram 8992 / 8156 / 7844 ms. O teste sequencial com recursos bloqueados não equivale a uma implementação corrigida nem isola variações de carga da máquina. Esse achado justifica retirar bytes desnecessários; não justifica prometer resolver o carregamento de sete segundos.

**3. Prioridade média: eliminar a consulta serial redundante ao abrir uma página nova**

[lume-workspace.tsx](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/lume/lume-workspace.tsx:227) espera `/api/canvas/resource` antes de executar `router.push`. A página de destino também faz sua autorização no servidor.

No trace móvel, a consulta de autorização levou 174 ms para Casos e 173 ms para Pesquisa. A requisição da página começou, respectivamente, 211 e 251 ms após o início daquela consulta. O tempo entre a seleção e o título visível foi 1,152 s e 0,942 s. São duas observações diagnósticas, sem pretensão de representar uma distribuição de navegações.

Consolidar a resolução do recurso e a resposta da página autorizada, ou preparar a resposta em paralelo sem expor dados antes da autorização, pode retirar uma ida e volta serial. A economia potencial observada é da ordem dessa consulta de 173–174 ms; não é todo o tempo da navegação. Manter a checagem antes de reexibir abas já retidas e preservar a revogação imediata. As checagens das outras abas já ocorrem em paralelo e não constituem uma fila serial por aba.

**4. Prioridade média: cache HTTP dos arquivos publicados com hash**

Na Cloudflare, arquivos JS/CSS/fontes consultados retornaram `Cache-Control: public, max-age=0, must-revalidate`. Uma confirmação direta em [lume-workspace-BXEovAar.js](https://lume.software/_next/static/chunks/lume-workspace-BXEovAar.js) recebeu aproximadamente 158 kB Brotli; a requisição condicional com o ETag recebeu `304`, sem corpo. Existe revalidação, não um download integral obrigatório a cada visita.

[public/_headers](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/public/_headers:1) não define cache imutável para esses arquivos. O ajuste deve ocorrer nessa camada, pois os assets são servidos pelo binding da Cloudflare. Para os arquivos cujo nome efetivamente contém hash de conteúdo, uma regra candidata é:

```text
/_next/static/*
  Cache-Control: public, max-age=31536000, immutable
```

Antes de aplicar a regra ampla, confirmar que todos os arquivos cobertos são versionados por conteúdo; caso contrário, restringir os padrões. Preservar as regras atuais de `/sw.js`, HTML e APIs. A documentação da Cloudflare confirma o cabeçalho padrão e o uso de `_headers` para sobrescrevê-lo. [Referência: headers de static assets](https://developers.cloudflare.com/workers/static-assets/headers/).

O [service worker existente](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/public/sw.js:140) já atende assets estáticos pelo cache quando disponíveis. Portanto, o ganho adicional do cache HTTP está nas páginas sem controle do service worker e nas faltas desse cache; não foi atribuído um ganho universal às visitas repetidas.

O grafo de imports estáticos do workspace publicado, incluindo runtime e dependências compartilhadas, somou 90 arquivos JavaScript, aproximadamente 582 kB Brotli e 1,91 MB descomprimidos. Isso reforça a oportunidade de reduzir a carga comum. Não é um HAR de uma tela autenticada: exclui dados da tela, CSS, fontes e imports dinâmicos, e não deve ser somado aos números do build Next.js local.

**Ajustes secundários, com impacto de carga identificado e sem ganho de LCP quantificado**

| Evidência | Correção proposta | Impacto verificável |
|---|---|---|
| `useNavigationSession` no workspace e `useSessionWatch` no shell chamam `getSession`; a rede registrou duas chamadas na abertura e nas trocas de tela | Unificar o observador de sessão, preservando expiração, revogação e logout global | Retirar uma requisição duplicada por evento; não introduzir cache que prolongue sessões |
| O layout chama `planTaskModel` para chat e transcrição; cada chamada lê o mesmo snapshot de atribuições e conexões | Compartilhar o snapshot dentro da mesma requisição | Reduzir essas quatro consultas SQL para duas; não armazenar globalmente configurações sensíveis |
| `ConversationCredits` atualiza a cada cinco segundos quando há conversa selecionada e a página está visível, inclusive com painel recolhido | Priorizar os eventos de uso/créditos já existentes e atualização ao voltar ao painel, com fallback menos frequente | Até 12 requisições periódicas por minuto por página visível nesse estado |

Referências: [sessão no workspace](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/lume/lume-workspace.tsx:29), [sessão no shell](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/shell/use-office-chrome.ts:11), [planejamento no layout](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/app/app/(office)/layout.tsx:44), [carregamento do snapshot](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/lib/ai-assignments-core.ts:63) e [polling de créditos](C:/Users/douglas.araujo/Documents/dgstack/k5/apps/web/src/components/lume-panel/conversation-credits.tsx:36).

**Verificação e encerramento**

O build isolado de produção concluiu a compilação, a verificação TypeScript e a geração das rotas. As 18 amostras originais terminaram sem exceção JavaScript da página, sem resposta HTTP de erro registrada e sem transbordamento horizontal. As árvores de acessibilidade apresentaram títulos, regiões e nomes dos controles exercitados; digitação e Escape funcionaram. A inspeção de desktop/celular cobriu os estados vazios. Contraste, ordem completa de foco, dados volumosos e todos os estados de erro não foram auditados.

Não houve execução da suíte completa de lint, testes unitários ou e2e do projeto: a entrega altera apenas este documento. Não foi calculada uma nota Lighthouse nem coletado CrUX/RUM autenticado. Uma próxima rodada após as correções deve repetir o protocolo e medir também o runtime vinext publicado, com dados representativos e métricas de campo por dispositivo.

Durante a preparação, uma tentativa de execução pelo pnpm na cópia temporária reajustou links de dependências compartilhadas. Ela foi interrompida; as dependências foram restauradas a partir do lockfile com `pnpm install --frozen-lockfile --prod=false`, e o build seguinte usou subprocessos diretos. Os manifestos e o lockfile permaneceram sem alterações desta auditoria.

O servidor, o PostgreSQL e os navegadores isolados foram encerrados. A cópia de build, o banco descartável, os scripts de coleta e os artefatos temporários foram removidos após a consolidação deste relatório. Os diretórios de desenvolvimento preexistentes e as alterações de outras tarefas foram preservados.
