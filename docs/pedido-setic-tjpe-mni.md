# Pedido à SETIC do TJPE: acesso autenticado ao MNI do PJe

Rascunho de 11/12/2026, **não enviado**. O envio é decisão de produto e fica registrado na ficha da fonte com data, canal e protocolo, como pede o [runbook](Refinos-MVP/runbook-habilitacao-fonte.md). Contexto técnico em [plano-pje-tjpe.md](plano-pje-tjpe.md).

Canal: a [página de acesso automatizado](https://portal.tjpe.jus.br/web/transparencia/tic/dados-abertos) indica a SETIC, Assessoria de Governança de TIC, como unidade responsável, com e-mail na própria página e o [chat da SETIC](https://chat.tjpe.jus.br/chat-externo). Se o chat não receber pedidos de integração, usar a Ouvidoria.

Antes de enviar, preencher os campos entre colchetes. Não anexar documento de cliente nem informar credencial de advogado.

## Texto

**Assunto:** Integração de software de escritório de advocacia ao MNI do PJe (consulta de processos e documentos)

Prezados,

Sou [nome], responsável pela Justisia ([CNPJ]), software de gestão usado por escritórios de advocacia de Pernambuco. Escrevo para esclarecer como integrar o sistema ao PJe do TJPE dentro das regras do Tribunal.

Testamos, com poucas requisições, o serviço publicado na página de acesso automatizado por sistemas externos (`https://pjemni.app.tjpe.jus.br/1g/servico-intercomunicacao-2.2.2` e o equivalente do 2º grau), operação `consultarProcesso`, sem credencial. Ele atende aos andamentos de processos públicos. Não devolve documentos, e processos em segredo de justiça respondem como não encontrados, o que é o esperado para uma consulta anônima.

Os advogados que usam a Justisia precisam acompanhar, no próprio sistema, os processos em que estão habilitados, inclusive os que correm em segredo de justiça, e obter as peças dos autos. Para isso, peço que informem:

1. **Endpoint autenticado.** Qual endereço do MNI atende sistemas externos que atuam em nome de advogado habilitado nos autos, no 1º e no 2º grau, e em qual versão do MNI.
2. **Autenticação.** Se o serviço aceita certificado digital ICP-Brasil do advogado (A1) como certificado cliente na conexão. Se a autenticação for por usuário e senha do PJe, como ela se combina com o login único da PDPJ e com a autenticação em duas etapas exigida de usuários externos desde novembro de 2025.
3. **Credenciamento.** Se o fornecedor do software precisa de credenciamento, termo de adesão ou convênio, qual é o procedimento e a quem dirigir o pedido.
4. **Operações.** Quais operações ficam disponíveis. Nosso interesse é só `consultarProcesso`, com movimentos e documentos. Não pretendemos usar operações de ciência, de consulta ao teor de comunicação nem de peticionamento, e pedimos que confirmem que `consultarProcesso` com documentos não gera ciência de intimação pendente.
5. **Limites.** Limite de requisições por minuto e por dia, horários recomendados, tamanho ou quantidade de documentos por requisição e a política de bloqueio.
6. **Condições de uso.** Se há restrição a armazenar as respostas no sistema do escritório, a exibi-las ao advogado e ao cliente dele, e a processá-las com ferramentas de inteligência artificial contratadas pelo escritório.
7. **Homologação.** Se existe ambiente de homologação para testar antes da produção.

As mesmas perguntas de limite e de condições de uso (itens 5 e 6) valem para o serviço público: pretendemos consultá-lo em ritmo conservador, de poucas requisições por minuto, e queremos ajustá-lo ao que o Tribunal considerar adequado.

Fico à disposição para detalhar a arquitetura da integração e as medidas de proteção de dados adotadas.

Atenciosamente,
[nome, cargo]
[e-mail e telefone]

## Depois do envio

- Registrar data, canal e protocolo aqui e nas fichas [`tjpe-pje-1g.json`](../apps/web/db/sources/tjpe-pje-1g.json) e [`tjpe-pje-2g.json`](../apps/web/db/sources/tjpe-pje-2g.json), e passar `discoveryStatus` para `access_pending`.
- Sem resposta, as permissões seguem `nao_esclarecido`. Silêncio não vira autorização.
