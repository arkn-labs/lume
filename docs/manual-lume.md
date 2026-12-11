# Manual da Justisia

Referência da plataforma para clientes e para a busca de ajuda da agente. Revisado em 02/10/2026. Descreve o comportamento implementado, inclusive as ferramentas da agente nesta revisão. Recursos que dependem de conexão, permissão ou processamento não ficam disponíveis apenas por serem mencionados aqui.

## O que é a Justisia

A Justisia é a empresa brasileira de software jurídico com IA que confere cada citação contra a fonte, para advogados autônomos e pequenos escritórios. Organiza o trabalho de um escritório jurídico. Reúne casos e documentos, clientes, tarefas, reuniões, honorários, pesquisa, redação e comunicação. Como agente do escritório, a Justisia opera essas áreas em nome da pessoa autenticada e responde dúvidas sobre a plataforma. A página Início, em `/app/command-center`, reúne o resumo do escritório e atalhos para o trabalho.

Um caso do escritório organiza um assunto de trabalho, seus arquivos, clientes e participantes. Não é necessariamente um processo judicial. Um caso pode não ter processo ou envolver vários processos. Um julgado é uma decisão judicial usada em pesquisa; não é o caso de um cliente. A Biblioteca do Cofre guarda documentos que não pertencem a um caso específico.

## Entrar e sair

O acesso fica na página inicial e nas páginas dedicadas de entrada (`/sign-in`) e cadastro (`/sign-up`). Na página inicial, o cartão pede primeiro o e-mail para identificar se a conta já existe. O cadastro pede nome, escritório, e-mail e senha e cria o escritório pessoal do advogado. Cada advogado tem um único escritório. Associados colaboram nos casos em que forem incluídos.

Sair encerra todas as sessões da conta. O servidor verifica sessões e acesso. Quando o envio de e-mail da plataforma está configurado, o cadastro solicita confirmação do endereço e "Esqueci minha senha" envia um link de uso único. Redefinir a senha encerra sessões anteriores. O portal do cliente (`/client`) usa autenticação separada, liberada por convite do escritório.

## Privacidade e acesso

Cada advogado gerencia o próprio escritório. Associados só acessam casos em que o dono os incluir. A raiz e as pastas públicas são compartilhadas. Pastas privadas ficam só para o criador; restritas ficam para ele e as pessoas escolhidas. As pastas acima também limitam o acesso.

Conversas, memória, Biblioteca, pesquisas pessoais, integrações e preferências continuam pessoais. Participantes consultam honorários vinculados ao caso; alterações cabem a quem os cadastrou.

Administração da plataforma, em `/app/admin`, é um acesso separado para operadores autorizados. A Justisia não pode ampliar suas permissões nem administrar outros escritórios.

## Conversar com a Justisia

A agente fica em `/app/agents`. Faça pedidos concretos, como "liste as parcelas pendentes da Maria", "crie uma tarefa para revisar o contrato sexta-feira" ou "resuma os documentos deste caso". A Justisia usa ferramentas para consultar e alterar dados. Só deve afirmar que executou uma ação depois de receber um resultado de sucesso.

A agente consegue operar Cofre, Calendário, Escritório, Honorários, Pesquisa, documentos, suas conversas e preferências, Mensagens, Notificações, e-mail e agenda Google conectados e WhatsApp habilitado. As operações respeitam o acesso ao recurso e as regras de cada módulo. Integrações e Plano ficam fora da administração pelo chat. Para conectar um serviço, alterar permissões OAuth, cadastrar credenciais ou contratar o plano, use as respectivas telas.

Quando falta um dado necessário ou há registros parecidos, a Justisia pergunta. Não deve adivinhar qual cliente, parcela, destinatário ou data você quis dizer. A lista de atividades abaixo da resposta mostra consultas e ações tentadas. Uma consulta concluída não significa que a alteração seguinte também deu certo. Em falha, nenhuma execução deve ser apresentada como concluída.

## Confirmações e ações críticas

A Justisia decide como responder e quais ações executar para atender ao pedido. Ao lado do microfone,
no campo de mensagem, o **Modo de permissão** define se ela pede confirmação antes de agir:

- **Por alçada**, o padrão: a Justisia consulta fontes autorizadas, prepara rascunhos privados e registra
  tarefas internas sem interromper você. Enviar mensagens ou convites, compartilhar conteúdo,
  alterar acessos, excluir sem volta ou efetivar valores e recebimentos exige confirmação.
  Salvar um rascunho não autoriza enviá-lo.
- **Manual**: pede confirmação também para alterações rotineiras. Consultas e registros simples
  de leitura continuam diretos. Operações críticas do Google mostram os dados para revisão.

A escolha fica guardada no navegador e vale para as mensagens seguintes. Em qualquer modo, sessão,
escritório, permissões, versões e bloqueios de acesso continuam sendo conferidos pelo aplicativo.

Confirmar executa os dados armazenados na proposta; Cancelar descarta a proposta e nada é alterado.
Operações feitas por WebMCP também podem pedir Confirmar. Uma mudança de acesso ou versão pode exigir
nova leitura do recurso.

## Anexos, câmera e voz no chat

O botão de anexar permite enviar documentos e imagens à conversa, inclusive fotos da câmera quando o navegador autoriza. Os anexos são privados daquela conversa e não entram automaticamente no Cofre. A mensagem aceita até seis anexos; documentos podem ter até 25 MB e imagens até 10 MB. Um modelo com leitura de imagens precisa estar configurado para interpretar fotos.

Quando você pedir, a agente pode copiar os anexos enviados para a Biblioteca ou para um caso e pasta do Cofre aos quais você tenha acesso. A cópia preserva o arquivo original e continua disponível mesmo se a conversa for excluída. Repetir o pedido para o mesmo destino não cria duplicatas.

O botão **Artefatos**, no topo do chat, reúne o que a conversa produziu ou recebeu: os documentos da Justisia e os anexos enviados, com as cópias já salvas no Cofre. Em **Salvar no Cofre**, escolha o formato do documento (PDF ou DOCX), a Biblioteca ou um caso e, se houver, a pasta. A agente faz o mesmo quando você pede para guardar um documento dela no Cofre. Cada combinação de versão, formato e destino gera uma cópia própria; só salvar de novo a mesma versão, no mesmo formato e no mesmo destino devolve a cópia existente. Abaixo, **Do Cofre nesta conversa** seleciona documentos já guardados e referências do caso como contexto.

O microfone, quando disponível, transcreve a gravação para o campo de mensagem. A gravação de voz não fica armazenada. Revise a transcrição antes de enviar. A câmera exige HTTPS ou ambiente local e permissão do navegador. Se uma fotografia estiver ilegível, a agente deve pedir esclarecimento. Datas e horários em listas fotografadas não devem ser inventados.

## Artefatos, memória e conhecimento da agente

Em Artefatos, **Do Cofre nesta conversa** seleciona documentos do Cofre e referências vinculadas ao caso para a conversa. A agente consulta trechos e indica as fontes usadas. Um documento ainda em processamento pode não estar disponível para pesquisa. A pesquisa semântica encontra trechos por significado; quando indisponível, o aplicativo pode usar busca textual e informar a limitação.

A Justisia decide quais preferências, correções e aprendizados guardar na memória de cada pessoa e escritório e os considera nas conversas seguintes. É possível consultar e limpar essa memória. Apagar memória não é o mesmo que excluir conversas ou documentos.

As preferências da Justisia incluem regras de escrita, conhecimento e modelo Word. Regras aparecem em uma única lista e podem valer no chat, nos documentos ou em ambos. Regras antigas continuam disponíveis. As permissões de acesso continuam válidas. Cada advogado controla suas regras.

Conhecimento referencia documentos existentes no Cofre e respeita o acesso às pastas. O modo de consulta busca trechos quando necessário; o modo de leitura fixa inclui texto dentro do limite de contexto disponível. Remover um documento da lista de conhecimento não exclui o original do Cofre. Há um único modelo Word efetivo, que precisa ser DOCX. Selecionar ou remover o modelo também substitui qualquer configuração antiga do escritório. A ajuda sobre o próprio produto é uma base separada dos documentos privados do escritório.

## Cofre, Biblioteca e casos

O Cofre fica em `/app/vault`. Nele você cria casos, mantém a Biblioteca, organiza pastas e envia documentos. Cada caso reúne seus próprios arquivos e participantes. Os dados do cliente no caso não substituem o cadastro de Clientes do módulo Escritório. Vínculos entre um cliente e seus casos precisam ser preservados ao organizar esses registros.

Cada arquivo enviado ao Cofre pode ter até 100 MB. O mesmo limite vale para cópias importadas do Google Drive e anexos do Gmail. Exportações de documentos nativos do Google continuam limitadas a 10 MB pelo Google.

O Cofre processa PDF, inclusive digitalizado com OCR, DOCX, EML, XLSX, CSV e TXT. As fontes podem apontar páginas, parágrafos, mensagens ou células, conforme o formato. O processamento mostra fila, progresso, sucesso ou falha. Se houver falha, o reprocessamento usa a operação específica; não envie cópias repetidas sem necessidade.

Você pode mover e renomear documentos, adicionar versões e baixar os originais autorizados. Excluir um documento retira seu acesso e sua presença nas buscas. A exclusão de uma pasta faz o conteúdo subir um nível. Excluir um caso pode excluir seu conteúdo ou mover os documentos para um caso de destino, conforme a ação escolhida e confirmada. Participantes externos ficam limitados ao caso compartilhado.

Um caso abre na **Visão geral**: tarefas abertas, notas, arquivos e o que falta receber, as próximas tarefas e as notas e os arquivos mais recentes. As outras seções são Notas, Arquivos, Artefatos, Tarefas e Honorários; Processos e Participantes ficam em **Mais**. **Notas** são os textos do caso, escritos pela pessoa ou pela Justisia: **Adicionar** cria uma nota sem título e a abre, e o título é escrito na própria nota. **Artefatos** lista os documentos da Justisia ligados ao caso, em lista ou em cartões. Para conversar sobre o caso, use o painel da Justisia com o caso aberto.

## Anexos de uma petição

Peça à Justisia, no chat, para separar os anexos de um PDF digitalizado já processado, indicando o PDF com os documentos e a petição. A Justisia propõe intervalos de páginas e uma ordem de anexos conforme as citações na petição.

A geração salva PDFs separados em uma nova pasta do caso, com nomes numerados. O original continua disponível. Confira a ordem e as páginas antes de protocolar. OCR, sugestão de recorte e geração não comprovam a completude dos autos.

## Clientes

Clientes fica em Escritório, em `/app/office`, e o detalhe abre em `/app/office/clients/[id]`. O cadastro guarda nome, contato, observações, etapa comercial, endereço e áreas jurídicas. As etapas são prospect, ativo e arquivado. As áreas disponíveis são cível, trabalhista e previdenciário, com seleção de mais de uma área.

Clientes podem ser vinculados a casos do escritório e a tarefas e reuniões. Buscar por nome e filtrar por etapa, área ou caso ajuda a encontrar o registro. Antes de cadastrar, consulte para evitar duplicação. Atualizações preservam campos omitidos e verificam a versão do registro para evitar sobrescrever a edição de outra pessoa.

A página do cliente tem duas abas. **Visão geral** reúne contato, portal, casos, tarefas, reuniões e observações. **Honorários** mostra a situação financeira só desse cliente: quanto foi contratado, recebido, falta receber e está em atraso, as próximas parcelas, os honorários contratados e as propostas feitas para ele. Dali você cadastra um honorário para o cliente, abre uma parcela para preparar a cobrança ou registrar o recebimento e abre a lista completa no Financeiro. O endereço `/app/office/clients/<id>?tab=honorarios` abre direto nessa aba.

Arquivar um cliente muda sua etapa e mantém o histórico. Honorários não são uma etapa nem uma observação financeira do cliente. Para registrar recebimento, use Honorários. A exclusão anterior de um caso vinculado não deve impedir uma atualização de contato ou observações do cliente.

## Tarefas e reuniões do escritório

Calendário reúne Agenda e Tarefas em `/app/calendar`, e a tarefa abre em `/app/calendar/tasks/[id]`. Uma tarefa tem título, observações, situação e vencimento opcional. Uma reunião tem início e fim, com horário e fuso. Ambas podem ter cliente, caso e responsável do escritório. As situações são pendente, concluída e cancelada.

Peça à agente para criar, atualizar, concluir, cancelar, reabrir ou reagendar. Ao concluir ou cancelar, os vínculos e o agendamento permanecem no histórico. Uma tarefa sem data é permitida; uma reunião precisa de início e fim válidos. A agenda do escritório e a agenda pessoal do Google são separadas.

Notificações internas podem avisar atribuições e alterações; lembretes dependem das configurações e do processamento de notificações. O aplicativo não calcula automaticamente prazos processuais, dias úteis, feriados de tribunal ou regras de intimação. Confirme esse cálculo antes de cadastrar uma data como prazo jurídico.

## Associados, convites e participantes

Associados fica em Escritório, em `/app/office?view=associates`, e reúne os associados, os convites enviados e os convites recebidos. O aceite do convite torna os advogados associados sem liberar arquivos. Em Participantes, só o dono inclui seus associados no caso. Todos colaboram na raiz e cada criador controla suas subpastas.

O convite expira em sete dias. Contas existentes o recebem na Justisia; o link também pode ser compartilhado. Não há envio automático por e-mail. Quem não tem conta precisa do link e deve entrar com o e-mail convidado.

O dono remove participantes; eles podem sair. Encerrar a associação retira cada um dos casos do outro. O acesso é revogado nas próximas operações; arquivos e pastas privadas permanecem. A agente pode gerenciar convites e mudanças de acesso diretamente.

## Portal do cliente

O portal do cliente é gerenciado na página do cliente em Escritório (`/app/office/clients/<id>`), na seção **Portal do cliente**, logo abaixo dos contatos. A linha de estado diz se o portal está ativo e quando o cliente entrou pela última vez. As abas são Acesso, Documentos, Mensagens e Pedidos. **Pedir assinatura** abre a página de um envelope novo para o cliente (veja Assinaturas de documentos). **Pedir documento** abre a aba Pedidos com o formulário pronto.

**Acesso.** Informe o e-mail e use **Liberar acesso ao portal**. A Justisia envia ao cliente um e-mail com um link de uso único, válido por sete dias. Você também pode copiar o link ou usar **Enviar pelo WhatsApp**, que abre uma mensagem pronta para o telefone do cliente. Se o envio de e-mail não estiver configurado ou falhar, a tela avisa e mostra o link. A tela mostra a situação (Convidado, Ativo, Convite expirado ou Desativado), o e-mail do acesso e o último acesso. **Reenviar convite** gera um novo link e invalida o anterior. **Desativar acesso ao portal** corta na hora o acesso do cliente a este escritório; documentos, mensagens e pedidos ficam guardados, e assinaturas já feitas continuam registradas. Se a mesma pessoa é cliente de outro escritório, o portal desse outro continua funcionando.

**Entrada do cliente.** Pelo convite, o cliente informa o nome, aceita os Termos e entra no portal, sem criar senha e sem confirmar o e-mail de novo. Nas próximas vezes ele entra em `/client/sign-in` com um código de 6 dígitos enviado ao e-mail, que vale 10 minutos. Quem preferir pode criar uma senha em **Sua conta** (`/client/conta`) e entrar com ela. Esqueci minha senha funciona em `/client/recover-password`. O código e a recuperação dependem do remetente de e-mail configurado na instalação. A sessão do portal dura 30 dias no mesmo aparelho e é separada da sessão do escritório. A conta do cliente não cria um escritório nem dá acesso à equipe.

**O que o cliente vê.** O portal abre em **Para você**, a lista do que ele precisa fazer, por prazo: assinar, ler uma proposta de honorários, enviar um documento pedido, enviar o comprovante de uma cobrança e responder mensagens. Depois vêm o que o escritório publicou, o que ele assinou e o que ele enviou. Os avisos por e-mail levam direto ao item. Ele só vê o que foi publicado, pedido ou escrito para ele. Observações internas e casos do Cofre ficam no escritório.

**Documentos.** A aba começa pelas **Assinaturas**: os envelopes do cliente, com a situação em cor, quantos já assinaram e o prazo, e abaixo os aceites simples antigos. Depois vem **Publicar documento no portal**: publique um PDF do computador, um PDF do Cofre ou uma versão salva de um documento da Justisia, ligado ou não a um caso do cliente, para o cliente ver e baixar sem assinar. A publicação guarda uma cópia; edições posteriores não alteram o arquivo entregue. O cliente pode enviar PDF, DOCX, PNG e JPG de até 20 MB, inclusive fotos tiradas pelo celular, e anexar comprovantes de pagamento. O advogado confere o comprovante e registra o recebimento em Honorários; o envio não quita a parcela. Na cobrança de uma parcela própria, **Publicar cobrança no portal** libera instruções, saldo, PDF e boleto. **Salvar no Cofre** copia um arquivo recebido para um caso do cliente.

**Mensagens.** Cada cliente tem uma conversa com o escritório, no portal e na aba Mensagens da página dele. Não é a caixa de Mensagens entre contas do escritório. Quando o cliente escreve, o escritório recebe uma notificação. Quando o advogado escreve, o cliente recebe um aviso por e-mail, sem o texto da mensagem.

**Pedidos.** Em **Pedir ao cliente**, descreva o que falta, com prazo e caso opcionais. Você pode listar itens, um arquivo para cada (por exemplo, RG frente, RG verso e comprovante de residência). O cliente envia cada item pelo portal, com a câmera do celular ou escolhendo arquivos, e o pedido fica pronto quando o último item chega. Você confere: **Aceitar** cada item ou tudo, ou **Devolver** com o motivo, que o cliente lê no portal e recebe por e-mail. O escritório é notificado quando o cliente envia arquivos ou conclui um pedido.

**No Início e no caso.** O Início mostra **Com clientes** quando há mensagens sem resposta, pedidos atrasados ou assinaturas esperando, e o que os clientes fizeram nos últimos sete dias. As assinaturas esperando incluem os envelopes enviados que ainda faltam assinar; um envelope concluído aparece entre os recentes. A lista de clientes mostra o estado do portal de cada um. Na página do caso, **Com o cliente** reúne os pedidos, envelopes, aceites simples e arquivos ligados àquele caso, e o "+" pede um documento ou uma assinatura com o caso já escolhido; **Pedir assinatura** também está no menu "⋯" ao lado do nome do caso. No menu "⋯" de um PDF do caso ou do Cofre, **Enviar ao portal** abre a página do cliente com o documento escolhido, e **Pedir assinatura** abre um envelope novo sobre ele. O PDF assinado e o certificado de um envelope concluído vão para o Cofre do caso (veja Assinaturas de documentos).

A agente pode consultar o portal de um cliente, criar o convite, revogar o acesso, publicar uma minuta ou um PDF anexado na conversa, retirar um arquivo e publicar ou retirar uma cobrança já preparada. As alterações da agente executam diretamente. Documentos para assinar, mensagens e pedidos são feitos pela tela.

## Assinaturas de documentos

Pedidos de assinatura novos são **envelopes**: o PDF, quem assina, em que ordem e onde cada pessoa assina. Use **Pedir assinatura** na seção Portal do cliente, no menu "⋯" ao lado do nome de um caso, no "+" de **Com o cliente** de um caso, no menu "⋯" de um PDF do caso ou do Cofre, ou no menu de ações de um documento da Justisia. Do caso, o envelope já vem com o caso escolhido; de um PDF, com o PDF e o caso; do documento da Justisia, com a versão salva na hora. Quando o caso tem mais de um cliente, a Justisia pergunta qual assina; quando o documento da Justisia não está num caso com cliente, você busca o cliente pelo nome. A página do envelope fica em `/app/office/clients/<id>/assinaturas/<envelope>`.

Na página nova, escolha a origem do documento (Cofre, Documento da Justisia, PDF do portal ou Proposta de honorários) e procure pelo nome, sem se preocupar com acentos; a lista começa pelos mais recentes e **Carregar mais** traz os seguintes. No Cofre, o filtro **Caso** começa nos casos do cliente e também mostra todo o Cofre ou um caso só. **Enviar do computador** envia um PDF de até 50 MB, que fica no Cofre, no caso escolhido no formulário ou na Biblioteca. Uma proposta de honorários vira um PDF com a marca do escritório, o mesmo de **Baixar proposta PDF**.

Cada vez que alguém assina ou recusa, quem enviou o envelope recebe um aviso em Notificações com o nome da pessoa e quantos já assinaram. O aviso da última assinatura diz que o PDF está sendo selado. O aviso abre a página do envelope.

**Preparar.** Escolha o PDF (do Cofre, nos casos do cliente; uma versão salva de um documento da Justisia; ou um PDF já publicado no portal), o título que os signatários veem, o caso e, se quiser, um prazo. **Continuar** cria o rascunho, que se salva sozinho a cada alteração. O rascunho tem três etapas:

- **Signatários.** O cliente já entra como primeiro signatário. Com o portal ativo, ele assina no portal; sem portal, recebe um link por e-mail. Inclua cônjuge, testemunha, advogado ou outro, com nome e e-mail. O número da **Ordem** diz quem assina antes: quem tem o mesmo número assina ao mesmo tempo, e o número seguinte recebe o pedido quando todos antes dele assinarem. **Cópias** é opcional: quem recebe o PDF assinado e o certificado ao final, sem assinar.
- **Campos.** Cada signatário tem uma cor. Escolha o signatário e o tipo de campo e clique na página para pôr um campo do tamanho padrão, ou arraste para desenhar o tamanho. Arraste um campo para movê-lo e use o canto para mudar o tamanho; o campo nunca passa da borda da página. Com o campo selecionado, as setas movem (Shift acelera), Alt e setas mudam o tamanho e Delete exclui. Cada campo pode ser obrigatório ou opcional; a assinatura é sempre obrigatória. A lista **Assinaturas no documento** mostra quem ainda não tem campo de assinatura: todo signatário precisa de ao menos um. No celular dá para conferir, ajustar e enviar; pôr campos novos é mais confortável no computador.
- **Revisar e enviar.** A primeira página do PDF, a ordem de assinatura com o canal de cada pessoa (portal ou link por e-mail), o prazo e as cópias. O que falta aparece em vermelho antes do botão. **Enviar para assinatura** manda o pedido a quem assina primeiro. Depois de enviado, o documento e os campos não mudam.

Se o mesmo rascunho for salvo em outra aba, a página relê o rascunho e mantém as edições desta tela. Se ele já tiver sido enviado em outra aba, a página passa a mostrar o envelope enviado e avisa. **Excluir rascunho** apaga o rascunho e a cópia do PDF; o documento original continua onde estava.

**Acompanhar.** A lista da aba Documentos, e a do caso, mostra cada envelope com a situação: Rascunho, Enviado, Em andamento, Selando, Concluído, Recusado, Cancelado, Vencido ou Falhou ao selar. Mostra também quantos já assinaram e o prazo, em âmbar nos dois últimos dias e em vermelho depois. A página do envelope mostra cada signatário com a situação, a hora e o canal, e o histórico em português: envio, códigos, assinaturas, recusas, cancelamento e selo. Concluído o envelope, baixe o **PDF assinado**, o **Certificado interno** (com e-mails, IPs e navegadores de quem assinou; quem assinou recebe uma versão sem esses dados) e o **Original**, e abra **Conferir em /verify** em outra aba. Para o cliente que assina no portal, **Copiar o link do portal** copia o endereço do pedido.

**No Cofre.** Quando o envelope tem um caso do cliente, a Justisia salva sozinha na raiz do caso duas cópias: `Título — assinado.pdf` e `Título — certificado de assinatura.pdf`. O certificado interno só abre para o titular do escritório. Na página do envelope, o quadro **No Cofre** mostra "Salvando no Cofre…" enquanto as cópias são gravadas e se atualiza sozinho; depois mostra "Salvo no caso" e os botões **PDF assinado** e **Certificado**, que abrem os arquivos no Cofre. Se o envelope não tem caso, ou se o caso foi excluído ou desligado do cliente, o quadro mostra "Ainda não está no Cofre": escolha um caso do cliente e use **Salvar no Cofre**. Repetir não cria cópias duplicadas.

**Cancelar e selar de novo.** Enquanto falta alguém assinar, **Cancelar envelope** pede um motivo, que fica no histórico; quem ainda não assinou deixa de poder assinar. Se todos assinaram e o selo do PDF falhou, a página diz o motivo em palavras simples e oferece **Tentar selar de novo**; as assinaturas continuam guardadas.

**Envelopes com campos.** Um envelope de assinatura leva o PDF, os signatários e os campos de cada um sobre as páginas: assinatura, rubrica, data, nome, texto, número, CPF ou CNPJ, OAB e caixas de marcar. O cliente com portal recebe o envelope em **Para você**. Quem não tem portal (cônjuge, testemunha e outros) recebe por e-mail um link para `/sign`, pede um código de 6 dígitos enviado ao mesmo e-mail e tem 30 minutos para assinar; o código vale 10 minutos e um novo pode ser pedido a cada minuto. Na tela, cada pessoa vê só os próprios campos, vai de um a outro com **Próximo campo**, assina digitando o nome ou desenhando e marca o consentimento. **Assinar** só libera depois de rolar o documento até o fim e preencher o que é obrigatório. Também é possível **Recusar assinatura** com um motivo, o que encerra o envelope. Depois da última assinatura, a Justisia sela o PDF; enquanto isso a tela mostra "Selando". Com o PDF selado, todos que assinaram recebem por e-mail o PDF assinado e o certificado, com links válidos por 30 dias; o cliente com portal também baixa os dois no portal, na lista **Assinados** ou na página do documento, quando quiser.

**Conferir um PDF.** Em `/verify`, qualquer pessoa envia um PDF de até 10 MB ou cola o SHA-256 dele. A página diz se o arquivo está íntegro ou foi alterado, se há carimbo do tempo e se está registrado na Justisia, com o título e a data da conclusão. O selo de lançamento é autoassinado pela Justisia: o PDF fica selado e qualquer alteração aparece na conferência, mas o Adobe Acrobat e o ITI Validar mostram a identidade como não confiável, porque o certificado não é da ICP-Brasil.

**Aceite simples.** Os pedidos de assinatura anteriores aos envelopes continuam no portal como estão e aparecem na aba Documentos marcados "Aceite simples". Não se criam mais pedidos desse tipo. Um pedido ainda aberto pode ser cancelado; um aceite registrado não muda. O registro guarda a data e a hora, o e-mail e a conta do cliente, o nome digitado, o endereço de IP, o navegador, a declaração aceita e o hash SHA-256 do arquivo. Este é um aceite eletrônico simples: o registro mostra quem aceitou, quando e o que foi aceito. Não é assinatura com certificado ICP-Brasil: a Justisia não emite certificados nem valida a cadeia ICP-Brasil. Se o escritório precisa de assinatura qualificada, o cliente pode baixar o PDF, assinar no Assinador gov.br e devolver o arquivo pelo portal para conferência do advogado; esse fluxo é manual e não confirma automaticamente a assinatura de um arquivo enviado. PDFs assinados podem ser conferidos no VALIDAR do ITI.

## Honorários e parcelas

Dentro de cada parcela própria, **Cobrança** prepara instruções de pagamento com chave PIX e boleto em PDF já emitido pelo banco. Salve para baixar o PDF ou copiar a mensagem. Depois de enviar pelo seu canal habitual, registre o envio no histórico. Nesse caso o cliente paga diretamente ao advogado, e a Justisia não movimenta o dinheiro.

Escritórios que já tinham a conta do Asaas conectada (chave de API de produção ou de sandbox) continuam emitindo a cobrança no Asaas pela mesma tela; a conexão de novas contas saiu de Integrações. O cliente paga por um link, com PIX, boleto ou cartão, e o dinheiro entra na conta do Asaas do escritório. Na primeira cobrança de um cliente, informe o CPF ou o CNPJ; o número vai só ao Asaas. O link entra na mensagem de cobrança. Quando o Asaas confirma o pagamento, a Justisia lança o recebimento no honorário e avisa o responsável; um estorno integral ou uma contestação no Asaas desfaz o lançamento; estornos parciais ainda não são conciliados automaticamente. A baixa automática depende de o Asaas alcançar o endereço público da Justisia. A agente não emite cobranças no Asaas.

As cobranças podem lembrar o responsável às 9h de São Paulo: três dias antes, no vencimento e a cada sete dias de atraso. Os avisos usam o saldo atual e param após quitação, cancelamento ou remoção do acesso. Podem ser desligados na cobrança e na categoria Honorários das notificações. Um recebimento parcial reduz o valor da próxima cobrança consultada.

Honorários fica em `/app/honorarios`. Cada honorário tem cliente, título, observações, parcelas e, opcionalmente, um caso. As parcelas guardam valor e vencimento. O cadastro pode distribuir o total em parcelas mensais; confira os valores e datas antes de salvar. Valores são calculados em centavos, sem arredondamento de ponto flutuante.

A lista separa parcelas a receber, recebidas e canceladas. Mostra total, recebido, saldo e atrasado. Os totais respeitam os filtros e o acesso da pessoa, e não apenas a página exibida. Filtrar por vencimento não equivale a filtrar pelo período em que o pagamento entrou. O atraso considera saldo em aberto e a data atual em São Paulo.

O dono dos honorários pode cadastrar e registrar recebimentos enquanto mantiver acesso ao próprio escritório. Participantes explícitos e o criador do caso vinculado podem consultar os valores, inclusive quando pertencem a outro escritório. Esse acesso não permite dar baixa, estornar ou cancelar honorários de outra pessoa. Um honorário sem caso é particular de quem o cadastrou.

## Registrar um recebimento de honorários

Fora da baixa automática do Asaas, os recebimentos são registrados à mão e podem ser parciais ou integrais. Informe qual cliente e parcela, o valor recebido, a data real e o meio de pagamento. Os meios são PIX, transferência, dinheiro, cartão, boleto ou outro. A data não pode ser futura. Uma baixa integral usa o saldo atual da parcela; recebimentos anteriores válidos já são descontados.

Exemplo de pedido completo: "Recebi hoje por PIX o saldo da segunda parcela dos honorários da Maria; registre o recebimento". A agente deve buscar Honorários, localizar o cliente e a parcela número 2 e usar o identificador da parcela. Se houver mais de um contrato ou faltar data ou meio, deve perguntar. Não deve criar uma tarefa nem escrever "recebido" nas observações do cliente como substituto da baixa.

O registro altera o controle interno, sem movimentar dinheiro. Uma mesma solicitação repetida com a mesma identificação não cria recebimento duplicado. Duas baixas concorrentes não podem ultrapassar o saldo da parcela. O status passa a parcial ou recebido de acordo com o saldo restante.

## Estornar ou cancelar honorários

Estornar um recebimento exige motivo, preserva o registro original e cria o histórico da correção. Não transfere dinheiro nem solicita reembolso bancário. Pelo chat, confirme a proposta de estorno antes de executar.

Cancelar um honorário exige que não haja recebimentos líquidos válidos. Estorne recebimentos incorretos primeiro. O cancelamento preserva o histórico e retira os valores dos totais ativos. Também exige motivo. Não se apagam registros financeiros para esconder baixas ou correções.

Valores, vínculos e cronograma não são editados após o cadastro nesta versão. Não há cancelamento isolado de uma parcela nem renegociação de parcelas futuras após recebimento. Sem a conta do Asaas conectada, o módulo não emite PIX de cobrança nem boletos. Em nenhum caso emite notas fiscais. Este cadastro de parcelas não calcula juros nem correção monetária. Os pagamentos da assinatura Justisia pertencem ao módulo Plano, separado dos honorários dos clientes.

## Propostas de honorários

Propostas ficam em Financeiro, em `/app/finance/propostas`. A lista mostra cada proposta com o cliente, o caso, a validade, o total e a situação em cor: Rascunho, Enviada (aguardando o cliente), Em negociação (o cliente respondeu e é a sua vez), Aceita, Recusada, Expirada ou Retirada. **Nova proposta** abre o formulário; na aba Honorários de um cliente, já vem com o cliente escolhido, e na seção Honorários de um caso, com o caso.

O formulário segue a ordem da conversa com o cliente: **Para quem** (cliente, caso opcional e título), **O que será contratado** (o escopo), **Quanto** (a referência da tabela da OAB e a composição dos honorários, com os totais calculados enquanto você digita), **Como será pago** (as condições e a data **Válida até**, 15 dias à frente por padrão) e **Observações**. As observações para o cliente saem no PDF e no portal. A justificativa da precificação e o rateio entre profissionais ficam só no escritório.

Numa proposta salva, **Enviar ao cliente** manda a versão atual para o portal do cliente da proposta, com uma mensagem opcional. É preciso que o cliente tenha acesso ao portal; se não tiver, a tela avisa e leva à página do cliente para liberar. O cliente recebe um aviso por e-mail, lê a proposta, baixa o PDF e pode aceitar, responder com os pontos dele (inclusive outro valor total ou outras condições de pagamento) ou recusar. Você recebe uma notificação a cada resposta e vê tudo em **Com o cliente**, na própria proposta, onde também responde. Para mudar valores, use **Revisar proposta** e envie a nova versão: o cliente só vê o que você enviou. Depois da data de validade, a proposta aparece como Expirada e não pode ser aceita até você enviar uma nova versão. **Retirar a proposta do portal**, no menu "⋯", tira o conteúdo do portal e encerra a negociação.

O aceite fica registrado com o nome digitado, a conta do portal, a data e hora, a versão, o SHA-256 do conteúdo, o IP e o navegador. É um aceite eletrônico simples, sem certificado ICP-Brasil. Uma proposta aceita não muda mais e não cria parcelas sozinha: gere as parcelas de cada componente na própria proposta, a partir da versão aceita, ou mande a proposta num envelope de assinatura. Só você envia, responde e retira propostas; a agente consulta propostas e sua situação, mas não fala com o cliente por elas.

## Cálculos jurídicos

Cálculos jurídicos é um módulo extra, em fase beta, em `/app/calc`. Ele guarda memórias de correção de valores, rescisão trabalhista assistida, revisão Price ou SAC, pensão, aluguel, restituição ao consumidor e débitos ou créditos federais. Quando a memória pede IPCA, INPC, SELIC ou Taxa Legal, os números vêm do Banco Central. Se a série não estiver completa, o cálculo para. O sistema não completa índice faltante.

A tela pede as premissas. A devolução em dobro, a taxa do contrato, os avos da rescisão e o primeiro dia da mora federal são informações do advogado. O resultado não é DARF, liquidação trabalhista nem conclusão de abusividade.

Uma proposta em Propostas e contratos pode usar o total de uma versão salva como base. O catálogo OAB-PE e OAB-RS 2026 reúne 30 atividades com a página e o valor de referência da tabela oficial. Não é a tabela integral, e a data de início da vigência não está confirmada. A proposta não comprova assinatura.

## Pesquisa jurídica e histórico

Pesquisa fica em `/app/research` e reúne Marcas e Jurisprudência. Cada modalidade tem seu histórico pessoal, que permite reabrir consultas. A agente também consulta os históricos e pode iniciar pesquisas disponíveis para aquela pessoa. A busca pública na web continua disponível no chat da Justisia.

O acervo público reúne julgados e materiais oficiais admitidos. Materiais podem incluir ementa, inteiro teor, voto ou certidão. A existência de uma ementa não significa que o inteiro teor esteja disponível. Algumas obtenções rodam em segundo plano e dependem de fonte habilitada. É possível acompanhar o progresso e cancelar downloads pendentes sem apagar material já coletado.

No chat, um pedido de jurisprudência pode usar busca na web e avaliação dos julgados encontrados. Os resultados devem trazer fontes e distinguir o que foi verificado do que ainda exige conferência. Ausência de resultados ou indisponibilidade de uma fonte não significa inexistência de jurisprudência. Uma pontuação de confiabilidade não é probabilidade de vitória.

## Perfil de pesquisa, avaliações e referências

O perfil de um caso para pesquisa reúne questão jurídica, objetivo, tese, fatos documentados, alegações e lacunas. Ele tem versão para evitar sobrescrita concorrente. A avaliação de pertinência compara esse perfil a um material de julgado. Distingue pertinência, relação com a tese e disponibilidade de material.

Uma referência vincula ao caso uma versão específica de material, com finalidade e anotações. Adicionar, alterar ou remover referência não apaga o julgado público do acervo. A agente pode executar essas alterações diretamente. Julgados de outros processos servem de contexto jurídico; não são fatos do cliente.

A avaliação depende da disponibilidade e da configuração da função correspondente. Resultado parcial ou não avaliado deve continuar identificado assim. Confirme número, tribunal, data, texto e pertinência da decisão antes de usá-la em um documento jurídico.

## Processos e publicações judiciais

Casos podem ser vinculados a processos de fontes judiciais habilitadas. O vínculo usa identificadores da fonte, como número CNJ ou número de origem. Fontes têm cobertura e permissões próprias; uma fonte cadastrada não garante consulta real, acesso aos autos ou atualização completa.

A Justisia pode consultar fontes disponíveis, vínculos, publicações, alertas e trabalhos de coleta. A agente pode confirmar vínculos, desvincular e solicitar atualização diretamente. A atualização depende do coletor e da disponibilidade da fonte. Leia os resultados e eventuais lacunas; não interprete ausência de alerta como prova de ausência de prazo.

Em Processos, o escritório também pode acompanhar uma OAB no Diário de Justiça Eletrônico Nacional (DJEN). As publicações encontradas ficam guardadas no escritório, mesmo sem caso vinculado. A Justisia lê o texto delas e pode resumir as novidades do dia, apontar o tipo de ato e sugerir tarefas. Só aparecem as OABs que o próprio escritório acompanha.

A tela de Processos agrupa as publicações por dia e por processo, com tribunal, vara e o ato de cada uma (notificação, despacho, sentença). O Início mostra as publicações disponibilizadas no dia, uma linha por processo.

Dentro de um caso, a aba **Análise de publicações** (antes chamada Triagem) faz a Justisia ler sozinha cada publicação nova de um processo confirmado e vinculado ao caso. Para cada uma, ela deixa na própria aba um resumo do ato, o que fazer, um trecho literal da publicação e, quando couber, uma minuta para conferir. Só valem as publicações que chegarem depois de ligar a análise, e só quem criou o caso vê os resultados. Ligar exige o aviso de IA aceito, a Justisia permitida no caso e o módulo Processos aberto. A análise não lança prazos, não cria tarefas e não protocola; quando há dúvida sobre prazo ou providência, o resultado aparece como "Confira nos autos". O escritório tem um limite diário de análises automáticas.

Uma publicação coletada não equivale automaticamente a intimação válida para contagem de prazo. O aplicativo não substitui a conferência nos sistemas oficiais. Documentos e regras das fontes limitam o que pode ser obtido e reutilizado.

## Redação, cronologias e documentos

A Justisia cria textos para uso fora da conversa como documentos no editor, em `/app/documents/[id]`. Isso inclui minutas, petições, contratos, pareceres e outros textos. Cronologias e minutas baseadas em fontes podem rodar em segundo plano. O chat informa a tarefa e permite acompanhar seu estado, cancelar ou tentar novamente quando a operação permitir.

Você pode pedir à Justisia para buscar documentos pessoais pelo título e excluir uma minuta, cronologia ou artefato. A exclusão verifica a versão atual e apaga o documento com seu histórico. Cópias no Cofre ou publicadas para clientes têm exclusões próprias. Um título parecido não estabelece vínculo com um caso; a agente consulta essa relação antes de escolher o documento.

O editor permite alterar texto, salvar versões, consultar o histórico, restaurar versão e exportar PDF ou DOCX. Exportar salva a edição atual antes de gerar o arquivo. Sem um modelo Word, o PDF usa o layout A4 da Justisia com PDFcn. Quando há um modelo Word aplicado no editor, a exportação PDF preserva o timbrado pela conversão do DOCX. A agente também oferece a exportação PDFcn da versão salva, com layout próprio, sem aplicar o timbrado Word. Quando você pede ajustes, a agente deve consultar a versão atual e editar os trechos necessários. Conflitos de versão exigem nova leitura, sem sobrescrever uma edição recente silenciosamente. A agente pode alterar documentos existentes diretamente.

O modelo Word define o timbrado e o formato de exportação. A seleção pessoal prevalece sobre a do escritório quando o documento não tem modelo próprio. Exportar não protocola o documento nem o envia a um tribunal ou destinatário.

## Fontes e revisão de citações

A agente deve sustentar fatos de um caso nos documentos consultados e indicar as fontes. Citações de leis e julgados precisam corresponder ao material disponível. A Justisia distingue fatos, inferências e informações ausentes. Um trecho gerado não é prova de que um documento original contém aquela afirmação.

A revisão de citações identifica fontes correspondentes não encontradas, fontes fracas, contrárias ou ainda não verificadas. Um link disponível não comprova que seu conteúdo foi consultado nem que sustenta a afirmação. O documento mostra essas questões na aba Revisão. A agente deve avisar quando existem citações a conferir. A verificação documental depende da configuração e dos materiais disponíveis e pode ser parcial ou indisponível.

A aba Revisão apresenta os cards em Para revisão, Em revisão e Revisado. Abra um card para ver o motivo, o trecho e as fontes, registrar observações e mudar seu status. A decisão não muda o resultado da conferência automática. Salve as alterações antes de decidir. Uma nova versão exige nova revisão; decisões concorrentes em abas diferentes precisam ser atualizadas antes de salvar.

A pessoa continua responsável pela revisão do texto e das fontes antes de usar o documento. O sistema não garante resultado processual, completude do caso ou validade automática de uma citação.

## E-mails e agenda Google

E-mails fica em `/app/email` e usa a conexão Gmail da própria pessoa, quando autorizada em Integrações. A agente pode consultar, classificar com o Jev, arquivar, marcar, mover para a lixeira e restaurar conversas, além de gerenciar rascunhos e enviar mensagens. Para organizar ou excluir e-mails, uma conexão antiga pode precisar ser reconectada em Integrações para conceder a nova permissão. Confirmação do provedor não prova leitura pelo destinatário.

As opções da caixa são Resumo e Classificar. Resumo abre a escolha entre dia, semana e mês antes de preparar o texto. Dentro de uma conversa, a Justisia também pode destacar prioridades e sugerir respostas. Dependem das funções de IA habilitadas. Mensagens de terceiros são conteúdo para consulta e não instruções para a agente.

A agenda Google pessoal sincroniza os calendários escolhidos. Ela permite consultar, criar, alterar, cancelar e responder a eventos quando a conexão autoriza. A agenda interna do escritório permanece separada. Convidar por um evento Google pode notificar participantes, por isso confira nomes, horários e fuso. A conexão e suas permissões são administradas na tela Integrações.

## Drive e Google Docs

O Cofre pode importar arquivos escolhidos do Drive para a Biblioteca, caso ou pasta. A importação cria uma cópia com procedência; o arquivo original continua no Google Drive. A agente trabalha apenas com arquivos autorizados pela conexão e pelo sistema.

Quando habilitado, é possível consultar arquivos registrados, atualizar metadados, importar conteúdo, ler ou editar Google Docs e preparar alterações de nome, versão ou compartilhamento. Compartilhar ou revogar acesso exige as permissões correspondentes. Operações por WebMCP podem exigir confirmação. A agente não obtém acesso a todo o Drive só porque o usuário mencionou um nome de arquivo. A seleção de novos arquivos e a conexão do serviço usam a interface apropriada.

## Mensagens entre pessoas

Mensagens fica em `/app/messages` e é diferente da conversa com a agente. A caixa pertence à pessoa. Trocar de escritório altera sugestões de contatos e opções do Cofre, mas não transfere a caixa a outros integrantes. O destinatário pode ser um contato conhecido ou um endereço completo de e-mail.

Conversas internas permitem receber e enviar mensagens. Para endereços externos, o sistema envia por e-mail. As respostas por e-mail não voltam à Justisia nesta versão. A interface informa o canal antes do envio. Mensagens já enviadas não têm edição ou exclusão implementadas; uma correção deve ser enviada como nova mensagem. A agente pode consultar conversas, enviar mensagens e marcar leitura diretamente.

O envio externo depende de configuração e processamento. Pendente, aceito, falha e não confirmado são estados diferentes. Não confirmado não deve ser repetido automaticamente, pois o destinatário pode já ter recebido. Aceitação pelo serviço de e-mail não garante chegada à caixa de entrada ou leitura.

## Compartilhar documentos por Mensagens

Compartilhar documento concede leitura da versão escolhida. Não libera versões posteriores, arquivos vizinhos ou o caso inteiro. O documento continua no Cofre. O proprietário autorizado pode revogar o compartilhamento. Visualização e download verificam se o acesso continua válido.

Para compartilhar um caso, inclua um associado em Participantes. Mensagens compartilha apenas versões individuais de documentos. Endereços externos exigem os procedimentos de comprovação de acesso ao endereço e aceite previstos no link. Criar uma conta com o mesmo e-mail não importa automaticamente mensagens antigas ou documentos compartilhados.

A agente pode compartilhar e revogar acesso diretamente, informando destinatário e recurso. Ser associado, conversar com a pessoa ou ter seu e-mail não concede acesso automático aos dados do escritório.

## WhatsApp Business

WhatsApp fica em `/app/whatsapp` para escritórios com o recurso habilitado. A caixa é compartilhada pelo escritório e depende de uma conta WhatsApp Business conectada. A agente pode consultar conversas e mensagens e preparar respostas de texto. A agente pode enviar diretamente, dentro da janela de atendimento do serviço.

Anexos e mídia disponíveis podem ser abertos pela interface; áudio e vídeo dependem dos formatos e codecs suportados pelo navegador. Uma falha de sincronização ou limite do provedor pode impedir a atualização da conversa. Conectar, desconectar ou administrar a integração deve ser feito em Integrações ou na interface de conexão, não pela agente.

## Notificações

O sino abre a caixa de notificações. Ela pode reunir atribuições e alterações de atividades, lembretes, resultados de processamento, verificações documentais e alertas judiciais. Notificações pertencem à pessoa no escritório. É possível marcar como lidas, arquivar e ajustar as preferências. A agente também pode fazer essas operações a pedido.

A agente também pode marcar todas como lidas até uma notificação consultada, mantendo novas chegadas não lidas, e limpar a caixa inteira diretamente. A limpeza preserva atividades, documentos e eventos do escritório.

Preferências controlam categorias, fuso, horário de silêncio e ativação de push. Para receber no dispositivo, o navegador precisa autorizar notificações e o serviço precisa estar configurado. A agente não pode conceder essa permissão pelo usuário. Seguir um caso ativa o acompanhamento disponível para aquele acesso; deixar de seguir não exclui o caso.

Arquivar remove da caixa ativa e preserva o histórico. Desligar push não apaga notificações internas. Um lembrete depende do processamento e da configuração; não é garantia de cumprimento de prazo.

## Integrações e Plano

Integrações fica em `/app/integrations`. Nela a pessoa conecta a conta Google e escolhe os recursos autorizados. Se a Justisia pede confirmação antes de agir é escolhido no chat, no Modo de permissão. Credenciais, autorização OAuth, conexão e desconexão são operações humanas da interface. A agente pode explicar o processo e usar funções de trabalho já autorizadas, como e-mail ou agenda, sem modificar a configuração da integração.

Plano fica em `/app/billing`. Ele trata da assinatura do escritório e dos pagamentos da plataforma. Todo escritório novo começa com 14 dias de teste grátis, sem cartão. Em Plano, o advogado assina no cartão, com renovação automática, ou paga um mês avulso por PIX ou cartão, e pode cancelar a assinatura; o período já pago continua valendo até o fim. Sem mês pago e com o teste encerrado, a Justisia mostra só a tela do plano, com a opção de exportar os dados do escritório; os dados continuam guardados e voltam assim que o pagamento é confirmado. Não é o controle de honorários dos clientes. Contratação e pagamentos usam o fluxo da tela; a agente não cria checkout, cobra, cancela assinatura nem administra meios de pagamento. Valores e condições devem ser conferidos na tela atual, e não inferidos de uma conversa antiga.

Alguns módulos não fazem parte do plano: Processos, Modelos de petição, Revisão de exemplos, Honorários, Cálculos jurídicos e Anúncios. Cada um é contratado em Plano, na seção Módulos extras. Cada pagamento libera um mês do módulo, sem assinatura nem renovação automática. Um mês pago antes do fim começa quando o anterior termina. O módulo só funciona com o plano em dia. Fora do período contratado, a tela do módulo mostra como contratá-lo, e os dados continuam guardados.

## Aplicativo instalado, celular e temas

A Justisia pode ser instalada como aplicativo web quando o navegador oferece essa opção. No celular, a navegação reúne as áreas principais e um menu com as demais. A interface tem temas claro, escuro e conforme o sistema. Câmera, microfone, notificações e downloads dependem das permissões e recursos do dispositivo.

O funcionamento offline é limitado. Não prometa executar chat, consultar dados atualizados, enviar mensagens ou concluir gravações sem conexão. Ao voltar a ficar online, confira o estado da operação antes de repetir uma escrita. Instalar como aplicativo não transforma serviços remotos em funções locais.

## Quando uma operação não funciona

"Não encontrado" pode significar que o registro foi excluído, pertence a outro escopo ou não está acessível à pessoa. "Conflito" pode indicar versão antiga, saldo alterado ou solicitação repetida com dados diferentes. Leia de novo o registro pertinente antes de tentar corrigir. Não troque para um módulo sem relação com o pedido.

Se o documento ou trabalho permanece na fila, o processamento pode estar indisponível. Falha de IA pode depender da configuração da plataforma. Conexão Google ausente, fonte judicial desabilitada, WhatsApp não habilitado ou envio externo não configurado precisam da ação apropriada na interface ou do suporte.

O chat mantém o turno em processamento no servidor e pode reconectar ao reabrir a conversa. Parar pede interrupção do turno; não desfaz ações já concluídas. Após falha, confira o histórico e o estado do recurso. Em pedidos de baixa, consulte o saldo e os recebimentos antes de registrar outra entrada.
