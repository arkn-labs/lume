# Comentários, revisão, personalização, memória, PDF e portal do cliente

Branch `feat/comentarios-portal-memoria`, um commit por frente. Cada frente mantém a situação anterior para comparar com o que mudou.

## 1. Comentários do documento vão para o Lume

**Situação anterior.** O topo da coluna de comentários tinha "Conferir citações". O envio ao Lume ("Enviar N ao Lume") ficava num rodapé fixo e não dizia por que estava desabilitado. A partir de `lg` a coluna de 320px estava sempre aberta.

**Feito.**
- "Enviar ao Lume" vai para o topo da coluna, reaproveitando o envio existente (`repliesMessage` → `workspace.ask`), com cada comentário e o trecho citado.
- Desabilitado, uma linha diz o motivo (`sendState` em `src/lib/review-replies.ts`, com teste).
- "Conferir citações" fica em "Fontes e citações", no pé da coluna.
- O botão "Comentários n", na linha Editar/Página ao lado do nome do modelo, recolhe e mostra a coluna (`aria-expanded`/`aria-controls`). A escolha fica no navegador; no celular o botão abre a gaveta.

**Pendente.** Conferir no navegador. Decidir se pontos do Lume ainda sem resposta também devem ser enviados (hoje não vão).

**Decisões.** Mover o envio existente em vez de criar outro caminho. Manter a conferência de citações, útil depois de editar o texto à mão.

## 2. Revisão de exemplos

Detalhes em [plano-revisao-de-exemplos.md](plano-revisao-de-exemplos.md).

**Situação anterior.** Lista longa de cartões com ids como nome, caixa enorme de "Prompt (user)" e o formulário com "Salvar revisão" no fim da rolagem. Progresso numa frase, sem atalhos.

**Feito.** Um exemplo por vez, com progresso no topo, fila com nomes legíveis e filtros, pedido recolhido, resposta em destaque e barra fixa Aprovar / Corrigir / Reprovar com avanço ao próximo pendente. Corrigir mostra original e versão lado a lado. Atalhos J/K/A/C/R e rascunhos preservados. Lógica pura em `src/lib/dataset-review/queue.ts`, com testes.

**Pendente.** Conferir no navegador, inclusive a barra fixa no celular acima da pílula do Lume. Decidir se as notas detalhadas devem ser obrigatórias: "Aprovar" grava as notas neutras 3/5, como antes.

**Decisões.** Sem mudança de API ou formato. Reprovar pede confirmação.

## 3. Personalizar Lume

**Situação anterior.** Três seções com títulos de tamanhos diferentes, contadores soltos em texto miúdo, estados vazios só com texto e divisórias inconsistentes. O modo de leitura do conhecimento era um select sem explicação.

**Feito.** Introdução da página, seções com o mesmo componente (título, descrição, medidor de uso, conteúdo, ações), estados vazios com a ação principal, e escolha "Ler sempre" / "Buscar quando precisar" com explicação por documento. Mesmo comportamento e endpoints.

**Pendente.** Conferir no navegador em desktop e celular.

**Decisões.** Escolha segmentada com rádios nativos, para teclado sem código extra.

## 4. Memória do Lume no perfil

**Situação anterior.** A memória de trabalho (um texto Markdown por pessoa e escritório em `mastra_resources`) só era lida e apagada pelas ferramentas do agente. A pessoa não via o que estava salvo.

**Feito.** Página `/app/profile/memory`, ligada ao Perfil e a Personalizar Lume: anotações por seção, editar e apagar cada uma, "Apagar toda a memória" com confirmação (rota existente, com auditoria) e as conclusões do Honcho em leitura. Rotas `PUT/DELETE /api/agent/memory/entries/[id]` derivam pessoa e escritório da sessão e recusam alteração sobre uma versão desatualizada da memória.

**Pendente.** Rodar os testes com Postgres (`tests/agent-memory-manage.test.ts`). O Honcho continua com o que aprendeu de uma anotação apagada; a página avisa.

**Decisões.** Uma anotação é uma linha com conteúdo. Limites novos de 600 caracteres por anotação e 20 mil no total. Sem migração.

## 5. PDF do Lume com pdfcn

**Situação anterior.** O pedido era usar o MCP do pdfcn, mas esse MCP é o do shadcn, para o editor instalar componentes, e não gera PDF. O Lume já gerava PDF localmente com componentes pdfcn sobre Forme, só com título e conteúdo.

**Feito.** Componentes do registro pdfcn (cabeçalho, rodapé, número de página, keep-together, divisória, quadro de dados, assinatura) em `src/components/pdf/`. O PDF sai com o nome do escritório no cabeçalho, título e "Página X de Y" no rodapé, títulos presos ao bloco seguinte, listas `- **Rótulo:** valor` como quadro de dados, e linhas de underscores seguidas do nome como assinaturas. Instruções do redator e descrições das ferramentas ensinam a convenção. Ver [exportacao-pdf.md](exportacao-pdf.md).

**Pendente.** Conferir no navegador e no container do Cloudflare. Decidir se o PDF de página de caso compartilhado mostra o escritório dono do caso em vez do de quem exporta.

**Decisões.** Sem dependência nem serviço externo. A exportação por modelo Word não muda.

## 6. Portal do cliente

**Situação anterior.** O portal tinha um realm próprio do Better Auth (migração 0109) e um convite só por link, que o advogado copiava e mandava. Havia arquivos, cobranças e comprovantes. Desativar o acesso não encerrava as sessões do cliente. Não havia assinatura, mensagens nem pendências.

**Feito.**
- A página do cliente no Escritório é o único lugar de gestão: convite por e-mail, o cliente cria a senha pelo link, status e último acesso, reenviar, desativar e reativar. Desativar apaga as sessões do portal na mesma transação.
- Documentos para assinar (do Cofre, de um documento do Lume ou de um PDF já publicado) com aceite eletrônico simples: nome digitado e "li e concordo", registrando instante, IP, navegador, texto aceito e SHA-256 do arquivo. Não é assinatura ICP-Brasil. O cliente precisa abrir o documento antes de assinar.
- Conversa por cliente entre o cliente e o escritório.
- Pendências com prazo opcional e anexo do cliente.
- Início do portal com resumo e abas; notificações `portal.*` ao escritório, auditoria e avisos por e-mail sem conteúdo.
- Migrações `0112`–`0115`; testes em `tests/client-portal-work.test.ts` e `tests/client-portal-emails.test.ts`.

**Pendente.** Rodar os testes com Postgres e conferir no navegador. Ferramentas do agente para assinaturas, mensagens e pendências. Comprovante de assinatura para baixar. Status do portal na lista de Clientes. Deixar o cliente desfazer "marcar como feita".

**Decisões.** Tabela nova `portal_signature_request` em vez das antigas `signature_*`, feitas para um provedor externo removido. O módulo Mensagens fica como está, porque é entre contas do escritório. Desativar encerra todas as sessões de portal da pessoa, mesmo se ela for cliente de outro escritório.
