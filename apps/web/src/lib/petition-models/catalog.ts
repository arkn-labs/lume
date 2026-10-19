import type { PetitionModel } from './contracts';

const closing = `
Nesses termos, pede deferimento.

[Cidade], [data].

[Nome de quem assina]
[OAB/UF e número]`;
const address = `[Juízo ou órgão destinatário]

Processo nº [número do processo]

[Nome da parte], [qualificação ou indicação de que já está qualificada], por seu advogado, apresenta o requerimento a seguir.`;

export const petitionCatalog: readonly PetitionModel[] = [
  {
    kind: 'base', id: 'juntada-de-documentos', version: 1, title: 'Juntada de documentos',
    description: 'Base para identificar os documentos apresentados e explicar sua finalidade no processo.',
    area: 'general', category: 'request', content: `# Juntada de documentos

${address}

## Documentos apresentados

Requer a juntada dos seguintes documentos:

1. [Nome e identificação do documento].
2. [Nome e identificação de outro documento, se houver].

Os documentos se destinam a demonstrar [fato ou questão a que cada documento se refere].

## Contexto da apresentação

[Explique por que os documentos são apresentados nesta oportunidade. Confira a necessidade de justificar apresentação posterior e de assegurar manifestação da outra parte.]

## Requerimentos

Requer o recebimento dos documentos e sua consideração na análise de [questão concreta].

[Inclua outros requerimentos apenas quando adequados ao procedimento e ao caso.]
${closing}`,
  },
  {
    kind: 'base', id: 'habilitacao-de-advogado', version: 1, title: 'Habilitação de advogado',
    description: 'Base para informar a representação e indicar os dados de cadastro e comunicação.',
    area: 'general', category: 'request', content: `# Habilitação de advogado

${address}

## Representação

Informa que [nome do advogado], inscrito na OAB/[UF] sob nº [número], passa a representar [nome da parte], conforme [procuração ou substabelecimento] anexo.

Dados de contato profissional: [endereço, e-mail e telefone].

[Esclareça se há manutenção, substituição ou atuação conjunta com os procuradores já cadastrados, conforme o instrumento apresentado.]

## Requerimentos

Requer a habilitação do advogado no processo e a atualização dos dados de representação.

[Indique o pedido relativo às futuras comunicações e seus destinatários, após conferir os requisitos aplicáveis e os nomes e números de inscrição.]

Anexo: [identificação do instrumento de representação].
${closing}`,
  },
  {
    kind: 'base', id: 'manifestacao-sobre-documentos', version: 1, title: 'Manifestação sobre documentos',
    description: 'Base para responder a documentos juntados, separando pontos admitidos, controvérsias e pedidos.',
    area: 'general', category: 'statement', content: `# Manifestação sobre documentos

${address}

Em atenção a [ato ou comunicação que abriu a oportunidade de manifestação], apresenta as considerações abaixo.

## Documentos examinados

[Identifique os documentos e suas referências nos autos.]

## Pontos relevantes

[Descreva o que os documentos demonstram e os pontos que permanecem controvertidos. Distinga fatos admitidos, interpretação do conteúdo e eventual impugnação específica.]

[Se houver impugnação de autenticidade, integridade ou conteúdo, apresente os motivos concretos e confira o procedimento e os requisitos aplicáveis.]

## Requerimentos

Requer [providência específica e sua justificativa].

[Indique eventual necessidade de prova complementar e explique sua finalidade.]
${closing}`,
  },
  {
    kind: 'base', id: 'requerimento-de-prazo', version: 1, title: 'Requerimento de prazo',
    description: 'Base para descrever a providência pendente e justificar um pedido de prazo, sujeito às regras aplicáveis.',
    area: 'general', category: 'request', content: `# Requerimento de prazo

${address}

## Providência pendente

[Descreva a determinação, o ato a praticar e a referência nos autos. Confira a data da comunicação e a contagem do prazo com os documentos oficiais.]

## Justificativa

[Relate os motivos concretos do pedido, as diligências já realizadas e os documentos que os comprovam.]

## Requerimento

Requer [concessão ou prorrogação, conforme juridicamente cabível] de prazo de [quantidade e unidade], para [providência].

[Confira a possibilidade do pedido neste procedimento, sua tempestividade e os critérios de contagem. O pedido não presume suspensão nem alteração do prazo vigente.]
${closing}`,
  },
  {
    kind: 'base', id: 'peticao-inicial-civel', version: 1, title: 'Petição inicial cível',
    description: 'Estrutura inicial para organizar partes, fatos, fundamentos, provas e pedidos de uma demanda cível.',
    area: 'civil', category: 'initial', content: `# Petição inicial cível

[Juízo competente, após conferir as regras de competência]

[Nome e qualificação da parte autora], representada por [advogado e dados profissionais], propõe [identificação da demanda] em face de [nome e qualificação da parte ré].

## Fatos

[Narre os fatos em ordem compreensível. Identifique as datas, os envolvidos e os documentos que sustentam cada afirmação relevante.]

## Fundamentos

[Desenvolva os fundamentos jurídicos aplicáveis aos fatos. Confira a redação e a vigência das normas e a pertinência de qualquer precedente antes de citá-los.]

## Questões processuais

[Examine os requisitos específicos da demanda, legitimidade, interesse, competência e outras questões cabíveis. Inclua pedidos especiais somente quando seus pressupostos estiverem demonstrados.]

## Pedidos

1. [Providência processual inicial cabível].
2. [Pedido principal, com objeto e alcance definidos].
3. [Demais pedidos compatíveis e seus respectivos fundamentos].

## Provas

[Indique as provas e sua relação com os fatos controvertidos.]

## Valor da causa

Atribui-se à causa o valor de R$ [valor], calculado conforme [critério aplicável].

[Confira os requisitos da petição e do procedimento escolhido, os documentos necessários e as opções processuais que devem ser expressamente informadas.]
${closing}`,
  },
  {
    kind: 'base', id: 'contestacao-civel', version: 1, title: 'Contestação cível',
    description: 'Estrutura para conferir alegações, questões processuais, resposta de mérito e provas.',
    area: 'civil', category: 'defense', content: `# Contestação cível

${address}

Apresenta contestação à demanda proposta por [nome da parte autora].

## Síntese da demanda

[Identifique os pedidos e as alegações que precisam de resposta, sem tratar a narrativa da outra parte como fato admitido.]

## Questões processuais

[Examine tempestividade, representação e eventuais questões preliminares efetivamente presentes. Indique seus fundamentos e consequências.]

## Resposta de mérito

[Responda de modo específico às alegações relevantes. Separe fatos admitidos, fatos controvertidos e fundamentos jurídicos. Associe os documentos às afirmações que sustentam.]

## Provas

[Indique as provas necessárias e a finalidade de cada uma.]

## Pedidos

Requer [resultado pretendido para cada questão processual e pedido de mérito], pelas razões expostas.

[Inclua pedidos adicionais somente após conferir sua pertinência e os requisitos próprios. Confira as regras do procedimento, as consequências de omissões e os documentos necessários.]
${closing}`,
  },
];
