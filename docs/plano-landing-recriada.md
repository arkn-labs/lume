# Landing recriada e acesso na página inicial

Plano iniciado em 17/10/2026. A referência é a landing do Hark Pro, gravada em vídeo pelo dono do produto: a mesma estrutura, com as informações do Lume. As imagens e os vídeos do sistema entram depois; até lá, cada lugar de mídia tem um placeholder sem dados.

Cada frente segue o mesmo formato:

- **Situação anterior** registra o diagnóstico antes da mudança, para comparação.
- **Feito** lista o que está no código.
- **Pendente** lista o trabalho restante.
- **Decisões** registra as escolhas tomadas e as que continuam abertas.

## Estado geral

| Frente | Estado |
| --- | --- |
| Regras da landing no `DESIGN.md` | Feito |
| Acesso na página inicial | Pendente |
| Landing nova com placeholders | Pendente |
| Testes e roteiros | Pendente |

## A referência

A página do Hark, de cima a baixo:

1. Cabeçalho fixo e transparente: a marca à esquerda e uma pílula "Sign Up" à direita.
2. Hero em duas colunas: um vídeo com uma pessoa real e o balão de um pedido à esquerda; à direita, sobre um céu desfocado, a marca, duas linhas de proposta e o formulário de acesso (o e-mail primeiro, depois "Continuar").
3. Um carrossel automático de cartões em perspectiva, ainda sobre o céu: o cartão do centro mostra o agente trabalhando e o pedido num balão; os laterais mostram resultados.
4. Um vídeo de apresentação num cartão largo com degradê de entardecer.
5. Cinco blocos alternando texto e imagem: título em serifa, parágrafos curtos e a imagem num cartão arredondado com degradê e interface "de vidro" por cima.
6. Duas declarações enormes e centralizadas, cada uma com uma pílula.
7. O formulário de acesso de novo, sobre um arco de horizonte em degradê.
8. Rodapé com a marca, colunas de links, as lojas de aplicativos e o copyright.

## Regras da landing no `DESIGN.md`

### Situação anterior

A landing seguia as regras do escritório: coluna de 1152px entre duas linhas-guia, Lora em tudo, preto mais um laranja, sem degradês, sem animação de entrada, sem logos de terceiros e com figuras feitas de barras cinza. Os temas claro e escuro valiam também para ela.

### Feito

A seção da landing no `DESIGN.md` foi reescrita para a nova estrutura, e as proibições de degradê, animação de entrada e logos passaram a valer só para o escritório.

### Decisões

- Degradês e brilhos são permitidos na landing, com moderação: a cor fica nos fundos das imagens, no céu do hero e no arco final. O resto é papel.
- Movimento é permitido: entrada ao rolar, o carrossel automático e os cartões em perspectiva. Sob movimento reduzido, tudo fica parado. O carrossel tem um botão para pausar.
- Pessoas reais e logos de terceiros são permitidos. O hero usa o vídeo das telas de acesso (`public/media/acesso.mp4`).
- A landing continua sem dados inventados: nada de clientes, nomes ou números. As capturas do sistema que substituírem os placeholders virão de um escritório de demonstração e com os dados anonimizados.
- Lora continua em tudo, inclusive no corpo.
- A grade de linhas-guia sai; a página fica aberta.
- A landing fica só no tema claro, sem o seletor de tema.

## Acesso na página inicial

### Situação anterior

`/sign-in` e `/sign-up` eram telas próprias (`AuthShell` com `AuthForm`): um cartão com todos os campos e, no computador, o vídeo de acesso ao lado. Convites (`?invite=`) e resgates de mensagem (`?messageClaim=`) chegavam a essas telas, e cerca de 25 arquivos apontavam para elas: sessão expirada, recuperação de senha, a tela de convite, notificações, os roteiros de gravação e o teste sintético de observabilidade. A landing só tinha links para as duas telas.

### Pendente

- Um cartão de acesso na landing, com a alternância "Criar conta / Entrar". Ele pede o e-mail primeiro e, em "Continuar", abre os outros campos.
- `/sign-in` e `/sign-up` passam a redirecionar para a landing, levando os parâmetros.
- Os pontos do código que mandam para o acesso passam a usar o endereço novo.

### Decisões

- A alternância define o modo, e o e-mail nunca é consultado antes do envio. Assim ninguém descobre, pela landing, se um endereço tem conta.
- Sem login social por enquanto.
- O endereço do acesso é `/?acesso=entrar` ou `/?acesso=criar`, com `invite`, `messageClaim` e `returnTo` quando houver. `/sign-in` e `/sign-up` continuam existindo só como redirecionamentos, para os links já enviados por e-mail e para quem os tiver salvos.
- Quem já está conectado vê "Abrir o Lume" no lugar do formulário.
- O portal do cliente (`/client/sign-in`) e a recuperação de senha não mudam.

## Landing nova com placeholders

### Pendente

A página inteira na estrutura da referência, com o conteúdo do Lume.

## Testes e roteiros

### Pendente

Os e2e da landing, das telas de acesso e do site público, o login pelo formulário usado pelos outros e2e, o teste sintético de observabilidade e os roteiros de gravação.
