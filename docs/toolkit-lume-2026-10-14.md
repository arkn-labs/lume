# Toolkit do Lume e chat mobile

Revisão de 14/10/2026, a partir do catálogo de capabilities, executores, serviços e rotas da aplicação. O print mostrou uma falha real: existia exclusão de arquivos do Cofre, mas não de documentos pessoais do Lume.

## Operações adicionadas

| Módulo | Ferramenta | Comportamento |
| --- | --- | --- |
| Documentos | `k5_artifacts_delete` | Exclui o documento pessoal e suas versões após Confirmar. A versão lida deve continuar atual. |
| Agenda | `k5_agenda_delegate_task` | Inicia uma conversa própria para executar uma tarefa após Confirmar, com versão vinculada à proposta. |
| Colaboração | `k5_collaboration_case_activity` | Consulta o histórico autorizado do caso e preserva as políticas de suas fontes. |
| Notificações | `k5_notifications_read_all` | Marca leitura até o limite consultado, preservando novas chegadas. |
| Notificações | `k5_notifications_delete_all` | Limpa apenas a caixa da pessoa no escritório após Confirmar. |
| Portal | `k5_portal_get` | Consulta acesso, arquivos e documentos elegíveis para publicação. |
| Portal | `k5_portal_invite` | Cria ou renova convite para e-mail e versão exatos após Confirmar. Devolve o link. |
| Portal | `k5_portal_revoke` | Revoga o acesso na versão confirmada. |
| Portal | `k5_portal_publish_artifact` | Publica uma cópia PDF da versão confirmada, mantendo as políticas de entrega. |
| Portal | `k5_portal_publish_attachment` | Publica uma cópia do PDF anexado à conversa atual após Confirmar. |
| Portal | `k5_portal_publish_charge` | Publica uma cobrança já preparada após Confirmar. |
| Portal | `k5_portal_withdraw_charge` | Retira a publicação da cobrança após Confirmar e preserva os honorários. |
| Portal | `k5_portal_remove_file` | Retira o acesso ao arquivo publicado após Confirmar. |

`k5_artifacts_list` também ganhou `query`, `offset` e `nextOffset`. A busca pelo título é literal e continua restrita ao contexto autorizado, salvo uso expresso de `everywhere`. Nenhuma relação com um caso é inferida pelo título.

O seletor oferece as ferramentas por módulo e explica onde encontrar minutas, arquivos do Cofre e publicações para clientes. As operações do agente reutilizam os serviços da interface, sessão e escritório autenticados. Aprovações guardam os argumentos completos. A exclusão de documento e o consumo de sua aprovação são atômicos; tentativas repetidas não excluem outro documento. Cópias no Cofre e no portal são recursos separados.

O catálogo publica 202 capabilities para o agente. A disponibilidade real depende das permissões, conexões e flags do escritório. O seletor começa com 26 ferramentas; a maior combinação permitida de três módulos oferece 104, ou 105 contando a pesquisa web do provedor. O agente consegue consultar o toolkit por módulo sem enviar todo o catálogo em cada chamada.

## Chat no celular

O composer usa colunas com espaço reservado para anexo, menção, contexto, áudio e envio. No celular, os créditos ficam numa linha própria e nomes longos truncam dentro do espaço disponível. O texto de entrada começa com uma linha, usa 16 px e mantém a área de toque de 44 px. O cabeçalho reduz o espaçamento para acomodar seus controles.

## Ações que continuam na interface

Configuração de conexões e credenciais, OAuth/Google Picker, pagamentos da assinatura, administração global, exclusão de conta e revisão humana de documentos têm fluxos próprios. Habilitar o Lume num caso continua sendo uma decisão da pessoa responsável. Uploads de novos arquivos precisam de arquivos reais; o agente opera sobre anexos e documentos autorizados, sem inventar caminhos locais.

Mensagens enviadas não oferecem exclusão; clientes são arquivados; honorários preservam histórico por cancelamento e estorno. O toolkit segue essas operações do produto.

## Validação

A cobertura nova fica em [agent-toolkit.test.ts](../apps/web/tests/agent-toolkit.test.ts). Os fluxos de confirmação ficam em [agent-approvals.e2e.ts](../apps/web/e2e/agent-approvals.e2e.ts), e o layout mobile em [conversation-credits.e2e.ts](../apps/web/e2e/conversation-credits.e2e.ts). A execução do navegador verifica o layout e as APIs reais de aprovação; não depende de um provedor de IA externo. O uso em andamento é um evento sintético para conferir sua apresentação.

- A suíte completa executou 1.159 testes: 1.158 passaram e o teste de rotas do catálogo falhou porque seus exemplos não incluíam os campos das novas ferramentas. Após corrigir os exemplos, os 23 testes de `capabilities.test.ts` passaram.
- Os nove testes novos do toolkit passaram, incluindo exclusão, repetição, cancelamento, versão obsoleta, sessão revogada, isolamento entre escritórios, publicação de bytes originais e preservação das cópias.
- Os testes e2e de confirmações, shell e créditos passaram. O layout foi verificado em 320, 390 e 1.440 px, com contexto longo, créditos elevados e confirmação por teclado.
- O teste de restauração passou após mover seu diretório temporário para a área que o runner remove. O runner também remove o armazenamento temporário em execuções com falha.
- `help:check` passou para o manual atualizado.
- `pnpm lint` passou com dois avisos preexistentes em `judicial/connectors/transport.ts` e `research/contracts.ts`. A repetição usou 4 GB de heap após o limite inicial de 2 GB ser atingido.
- `pnpm typecheck` passou depois de desligar a instância de desenvolvimento isolada.
- O build de produção passou com `pnpm --filter @k5/web build --webpack`, banco temporário migrado e saída `.next-agent-verify`. Usou 6 GB de heap. A primeira compilação atingiu o limite de memória; outra tentativa encontrou tipos temporários incompletos do `next dev`. Desligar a instância isolada removeu esses tipos. O ambiente separado do build também foi corrigido para incluir `SESSION_IDLE_SECONDS=28800`.
- As instâncias e os bancos temporários foram desligados. As saídas de build, evidências, logs e caches desta validação foram removidos. Os diretórios que já existiam foram restaurados; os hashes de `next-env.d.ts`, `tsconfig.tsbuildinfo` e `public/sw.js` conferem com os arquivos preservados antes da validação.
