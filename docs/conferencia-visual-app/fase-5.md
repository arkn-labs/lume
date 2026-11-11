# Conferência visual da Fase 5: notificações e Perfil (T45)

Feita em 11/11/2026, com o mesmo método da Fase 4: o site a 375×812 com a conta verify@lume.test na instância local, e o app no emulador Android `lume`, com os mesmos dados.

## Notificações

O site abre as notificações num painel que sobe da parte de baixo (`/app/command-center?notificacoes=1`). O app abre uma tela inteira pelo sino do cabeçalho. Os dois mostram as abas Novas e Arquivadas, o texto vazio "Nada novo por aqui." e, em cada item, o título, o texto e a data e hora.

Diferenças pequenas, mantidas:

- As abas são pílulas no app e abas sublinhadas no site. O app usa pílulas nas outras telas também (Calendário, Honorários).
- "Excluir todas" é um texto em vermelho no app e um ícone de lixeira no site. No site, a aba Novas também tem "Arquivar todas", que só aparece com mais de uma notificação. Com a conta de teste, Novas estava vazia, então isso não foi visto no app.
- No site, a data e hora usam fonte monoespaçada.
- A hora fica 3 h adiantada no app porque o emulador está em UTC. Não é defeito.

Defeito do site, fora do app: abrir `/app/notifications` direto dá erro 500 ("Invalid office leaf."). A página só redireciona para o painel, e `canonicalCanvasHref` recusa o caminho. Links antigos para essa página caem nesse erro.

## Perfil

Esta é a maior diferença da conferência, e fica para decidir.

O app mostra só o nome, o e-mail e o botão "Sair". O site tem:

- **Sobre você:** foto, nome, atuação, OAB, cidade e "Sobre" (até 600 caracteres), com "Salvar perfil".
- **Como os outros veem:** o resumo que aparece para quem pesquisa o seu e-mail.
- **Uso:** quanto do limite de uso da IA já foi usado, e "Ver plano".
- **Acesso:** trocar o e-mail e a senha, as duas com a senha atual.
- **Sessões e dispositivos:** onde a conta está aberta, e "Sair de todos os dispositivos".
- **Lume:** "Personalizar Lume" e "Memória do Lume".
- **Seus dados:** "Exportar dados" e "Excluir conta".

"Excluir conta" pesa para as lojas. A Apple exige que a conta possa ser excluída dentro do app quando o app permite criar conta. O app do Lume não cria conta, mas a revisão costuma pedir mesmo assim.
