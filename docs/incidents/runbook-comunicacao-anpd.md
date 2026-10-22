# Runbook: incidente de segurança e comunicação à ANPD

Como reconstruir um incidente com a trilha de auditoria e cumprir a comunicação à ANPD e aos titulares em **3 dias úteis** (LGPD, art. 48, e Resolução CD/ANPD nº 15/2024). Este runbook é o procedimento; cada incidente real ganha o seu registro datado nesta pasta, como os demais arquivos de `docs/incidents/`. A operação geral de incidentes continua em [observability-runbook.md](../observability-runbook.md) e o que a trilha guarda, em [auditoria-e-registros.md](../auditoria-e-registros.md).

Responsável primário: Douglas Araújo. Canal de privacidade: `info@lume.software`. Suspeitas de quem usa o Lume chegam por esse canal; a tela de Atividade e os alertas da frente 6 são a outra porta de entrada.

## 1. Detectar e abrir o registro (hora 0)

Fontes de detecção: alerta da trilha (novo dispositivo, 5 falhas de entrada em 15 minutos, mais de 30 downloads em 10 minutos), aviso de um escritório, Sentry ou provedor.

Ao abrir o registro, anote: quem detectou e quando, o que foi observado, escritórios possivelmente afetados, e se há acesso em curso. Não copie conteúdo de documento, senha, token ou IP completo para o registro; identificadores de evento e de recurso bastam.

## 2. Conter

Na menor medida que interrompa o acesso indevido: encerrar as sessões da conta (Perfil > Sessões e dispositivos, ou a revogação global), trocar a senha, desconectar a integração comprometida e revogar compartilhamentos do portal. Cada uma dessas ações já entra na trilha, então a contenção fica provada sem anotação manual. Se a contenção exigir acesso operacional à trilha de um escritório, siga o registro prévio em `platform_audit_log` descrito em [auditoria-e-registros.md](../auditoria-e-registros.md#acesso-operacional-em-incidente).

## 3. Reconstruir com a trilha

Consulte `office_audit_event` do escritório afetado, do primeiro sinal para trás e para a frente:

- **Entradas**: `auth.sign_in`, `auth.sign_in_failed`, `auth.account_created` — IP, região, dispositivo e se o dispositivo era novo (`details.newDevice`). Um `device_id` que nunca apareceu para aquela pessoa é o marco do acesso estranho.
- **O que foi tocado**: `vault.document_opened`, `vault.document_downloaded`, `vault.document_link`, exportações e o `resource_label` de cada um. O nome guardado é o da hora do evento, então documento excluído depois continua legível.
- **O que o Lume fez**: eventos `agent` e aprovações ou recusas, com a pessoa que conversava como responsável. Nas buscas, `knowledge_retrieval_audit.source_documents` diz quais documentos foram usados como fonte.
- **O que saiu**: portal do cliente, pastas restritas, integrações conectadas e exclusões no período.

Monte a linha do tempo só com fatos da trilha (quem, o quê, quando em UTC, de onde). O que a trilha não mostra — por exemplo, o que foi feito com um arquivo já baixado — entra no registro como desconhecido, não como suposição.

## 4. Avaliar se comunica

Comunique à ANPD e aos titulares afetados quando o incidente puder acarretar risco ou dano relevante: acesso não autorizado a dados de clientes de um escritório, download ou exportação em volume, credencial comprometida ou compartilhamento externo indevido são os casos típicos desta trilha. Entrada isolada sem sucesso, sem outro sinal, em geral não comunica, mas a decisão e o motivo ficam no registro do incidente.

Quando o Lume atua como operador dos dados de um escritório, avise o escritório controlador sem demora com a linha do tempo da trilha, para que ele avalie os deveres dele. A comunicação do Lume como controlador cobre as contas e a plataforma.

## 5. Comunicar em até 3 dias úteis

Prazo contado do conhecimento do incidente. Se nem tudo estiver apurado, comunique o que se sabe e complemente depois; não espere a investigação fechar.

À **ANPD**, pelo canal oficial vigente: identificação do controlador e do encarregado quando designado, natureza do incidente, dados e titulares afetados (categorias e quantidade aproximada), como foi detectado, medidas de contenção e de mitigação, riscos prováveis e o que ainda está em apuração.

Aos **titulares afetados** (e ao escritório controlador, quando for o caso), em linguagem simples: o que aconteceu e quando, quais dados podem ter sido acessados, o que já foi feito, o que a pessoa deve fazer (trocar a senha, encerrar sessões, conferir a própria Atividade) e o canal para dúvidas. Não inclua dados de outros titulares nem detalhe técnico que facilite repetir o acesso.

Guarde no registro do incidente: cópia das comunicações, destinatários, datas e o protocolo da ANPD.

## 6. Encerrar

Critérios: causa ou limite do que se sabe explicitados, contenção demonstrada na trilha, comunicações feitas ou decisão de não comunicar fundamentada, e acompanhamento marcado se downloads em volume ou novas entradas do mesmo dispositivo precisarem de vigilância. Incidentes comunicados ficam guardados pelo prazo da categoria governança da trilha (5 anos), junto do registro nesta pasta.
