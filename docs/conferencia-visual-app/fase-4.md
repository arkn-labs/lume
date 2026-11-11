# Conferência visual da Fase 4: casos, detalhe, tarefas e leitor (T44)

Feita em 11/11/2026. O site foi aberto a 375×812 no navegador do app de desktop, com a conta verify@lume.test na instância local. O app foi aberto no emulador Android `lume`, com os mesmos dados. Os casos usados foram "Caso Teste T47" (um PDF e um documento do Lume publicado no caso) e "Caso do Push" (uma tarefa com prazo vencido).

## Ajustado no app

- Tarefas do caso, quando a lista está vazia: o texto agora segue o do site. Com prazos abertos, aparece "As tarefas com data estão em Prazos."; sem prazos, "Nenhuma tarefa neste caso ainda.". Antes o app dizia só "Nenhuma tarefa.".
- Arquivos do caso, quando a lista está vazia: "Nenhum arquivo neste caso ainda.", como no site.

## Diferenças intencionais (celular)

- O detalhe do caso usa o cabeçalho de pilha do app, com voltar e "Editar". O site mantém o menu lateral e põe o caminho "Cofre › caso" acima do título.
- "Perguntar ao Lume" é um botão no topo do caso. No site, a conversa fica no painel do Lume.
- "Enviar arquivo" é um botão abaixo da lista. No site, é o ícone de envio na barra do caso.
- Nos prazos, o app mostra uma caixa de marcar, que conclui a tarefa com um toque. O site mostra uma ampulheta, e a tarefa se conclui ao abri-la.

## Diferenças maiores, para decidir

1. **Cofre.** O site abre com o título "Cofre", o botão redondo "+", a busca "Procurar aqui", a troca entre grade e lista e as abas Cofre, Casos, Compartilhados comigo e Recentes. Abaixo ficam "Pastas", com os casos e o resumo "1 prazo" ou "Nada pendente", e "Arquivos", com os arquivos e os documentos do Lume em grade. O app mostra os links "Documentos do Lume" e "Novo caso", a busca e uma lista simples de casos com cliente, descrição e "N arquivos · atualizado em". O resumo de prazos vem de outra rota do site (a do Cofre em pastas, `folderMeta` em `components/drive/drive-model.ts`).
2. **Detalhe do caso.**
   - O site tem as abas Arquivos, Conversas e Notas, e uma lista única de arquivos com os documentos do Lume publicados no caso. O app separa "Documentos" de "Documentos do Lume" e não tem Conversas nem Notas.
   - O site tem a seção Pessoas, com o botão "+" para adicionar alguém ao caso. O app não tem.
   - Prazos e Tarefas têm "+" no site, para "Novo prazo" e "Nova tarefa". O app não cria tarefa a partir do caso.
   - O app mostra a seção Honorários no fim do caso. O site também a tem (`case-collaboration.tsx`), mas ela não apareceu na captura do celular.
3. **Documento do Lume publicado no caso.** No app, a linha diz "abre na web" e não reage ao toque, mas o app não tem caminho para a web. No site, a linha abre a página do caso (`/app/vault/cases/[id]/pages/[pageId]`).
4. **Leitor de arquivo.** O site mostra o caminho até o caso, o título, "Baixar original", o "Texto extraído" com a página de cada trecho e o "Histórico deste documento", com "Ver toda a atividade". Para um PDF, o app mostra só "PDF: abra no visualizador do aparelho." e "Abrir com outro app".

## Observado no caminho

- Na primeira abertura do PDF, o app mostrou "Não foi possível baixar o arquivo". O servidor respondeu 200, mas levou 9,9 s porque compilava a rota pela primeira vez. Na segunda tentativa, abriu. Isso só acontece no servidor de desenvolvimento.
