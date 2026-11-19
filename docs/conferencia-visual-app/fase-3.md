# Conferência visual da Fase 3: conversa (T43)

Feita em 11/11/2026, com o mesmo método das Fases 4 e 5: o site a 375×812 com a conta verify@lume.test na instância local, e o app no emulador Android `lume`.

A chave do Claude foi posta na instância, com a Conversa no claude-haiku-4-5. Pelo app, saiu uma conversa sobre o "Caso do Push":

- uma pergunta sobre os prazos do caso, que gerou "3 ações";
- um pedido de tarefa, em Modo Manual, que terminou num cartão de confirmação deixado pendente;
- um "Oi" numa conversa nova.

O custo foi de US$ 0,55, em 5 chamadas. A mesma conversa foi aberta no site.

## Ajustado no app

- **Campo de mensagem escondido pelo teclado.** No Android, o campo ficava atrás do teclado, coberto pela altura do cabeçalho. O `KeyboardAvoidingView` mede a posição a partir da tela, não da janela, e não descontava a barra do topo que entrou com o menu lateral (T46). `usePhoneBarHeight()`, em `components/shell/phone-bar.tsx`, agora passa essa altura como `keyboardVerticalOffset`. Isso vale para a conversa e para o formulário de Processos.
- **Texto do campo:** "Peça algo ao Lume", como no site. Antes era "Pergunte ao Lume".
- **Título no cabeçalho:** a conversa nova passa a mostrar o texto da primeira mensagem, cortado em 80 caracteres, que é a mesma regra de `conversationTitle` no servidor. Antes ficava em "Nova conversa" até reabrir pelo histórico.
- **Menu lateral:** segue a ordem e os nomes do site, Cofre, Agenda, Mensagens e Escritório. Processos e Honorários vêm depois. No site, os dois ficam dentro de "Experimental".

## Iguais nos dois

- **Mensagens:** a pergunta da pessoa fica em balão à direita, e a resposta em texto corrido, com negrito e listas.
- **Ações:** "3 ações" e "2 ações · 1 precisa de você" aparecem na mesma linha recolhível, com a lista de passos.
- **Cartão de confirmação:** "Tarefas do caso", o mesmo texto, "O Lume só faz isso com a sua confirmação." e os botões Cancelar e Confirmar.
- **Recentes:** o menu lateral lista as conversas pelo título, depois "Ver todas".

## Diferenças maiores, para decidir

1. **Aviso de IA, que pesa juridicamente.**
   - O site mostra "Antes de usar o Lume" antes da primeira conversa: o envio do texto, dos anexos e dos trechos a provedores de IA, sem anonimização. O aceite é gravado no servidor (`ai_notice`).
   - O app não mostra esse aviso, e o servidor não o exige em `/api/chat`. Com a conta de teste, o app conversou sem o aceite.
   - Para o app mostrar o aviso, falta uma rota no servidor que diga se a pessoa já aceitou. Hoje `/api/legal/acceptance` só tem POST.
2. **Tela inicial.**
   - O site abre no Início: saudação, campo "O que vamos fazer hoje?" com "Caso ou pasta" e o modo, "Precisa de você", "Recentes no Cofre" e "Primeiros passos".
   - O app abre na conversa vazia, com "Como posso ajudar?".
   - O "Precisa de você" do site também lista o pedido do Lume que espera confirmação ("Confirmar ação · Pedido do Lume aguardando você").
3. **Ações por resposta.** O site tem "Copiar resposta" e "Gerar novamente" embaixo de cada resposta. O app não tem nenhuma das duas.
4. **Campo de mensagem.**
   - O site põe numa linha só: "+", "@" (mencionar), o caso, o modo (ícone de raio), o microfone e o botão redondo de enviar.
   - O app põe o modo acima do campo e tem "+", o campo e "Enviar" escrito.
   - O app não grava áudio.
5. **Recentes.** No site, cada conversa tem lápis (renomear) e lixeira (excluir). No app, não.

## Não conferido

- **Citações e fontes da web:** precisam de uma pesquisa jurídica ou da busca na web ligada, que esta instância não tem.
- **Aviso de limite de uso:** forçá-lo exigiria mexer no limite do escritório de teste.

## Observado no caminho

- O texto da resposta vem colado entre os trechos separados por ferramentas ("para você.Encontrei"). Isso acontece nos dois, porque é o servidor que grava os trechos assim. Já estava anotado na Fase 3.
- O cartão de confirmação mostra "Estado pending.", texto que vem do servidor em inglês. Acontece nos dois.
- Corrida que já existia no app e que o CodeRabbit apontou: a primeira mensagem espera a conversa ser criada no servidor. Se, nesse intervalo, a pessoa abre outra conversa pelo histórico ou começa outra, a conversa criada abre por cima da escolha dela. A correção pede identificar cada rascunho e não perder a mensagem enviada. Corrigido em T71 (cada rascunho é identificado em `@k5/contracts/first-message`) e conferido no emulador em T89, com o servidor lento simulado por um substituto local (capturas `capturas/T89-*.png`). T89 fechou ainda um caso que sobrava: depois de uma falha ao abrir uma conversa, tocar nela de novo no histórico não fazia nada, e a primeira mensagem abria por cima.
