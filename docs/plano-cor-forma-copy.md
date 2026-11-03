# Plano: cor, forma e copy no escritório

## Situação anterior

O `apps/web/DESIGN.md` pedia "ink plus one brand color", proibia badges e ilustrações e não limitava a quantidade de texto. A escala do escritório usava 14px com altura de linha 1.45, linhas de 44px e título e detalhe na mesma linha. O resultado era uma interface monocromática e densa, descrita por Douglas como "um grande artigo jurídico".

## Decisões

- Cor só quando significa algo: verde, âmbar e vermelho dizem um estado. Módulos continuam sem cor (03/11/2026).
- Status é texto colorido, sem cápsula nem fundo tingido. Badges arredondados saem do escritório (03/11/2026).
- Se um fato tem forma, a tela desenha a forma (03/11/2026).
- Toda a copy de tela passa pelo `unslop` (03/11/2026).
- Botão principal preto no modo claro, em todo o sistema (`--primary: #000000`, 03/11/2026).
- O pedido de confirmação do Lume perde a frase "O Lume só faz isso com a sua confirmação." (03/11/2026).
- Cada tela passa por mockup e aprovação antes do código.
- Playbooks é item fixo da barra lateral, depois de Escritório, sem BETA e sem cobrança à parte (03/11/2026).

## Feito

- Etapa 1 (base): regras no `DESIGN.md`, tokens `success` e `warning`, botão preto, `StatusText`, `SegmentedBar` e a nova escala de `CanvasPage`, `CanvasSection` e `CanvasRow`.
- Mockups de todas as telas aprovados.

## Etapas

Um commit por etapa, tudo no mesmo PR.

1. Base (feita).
2. Telas principais: Início, Cofre, página do caso, Agenda, Mensagens e Escritório (feita).
3. Documento e painel do Lume (feita).
4. Playbooks (feita).
5. Experimentais e telas de conta (feita).

## Pendente

| Tela | Mockup | Copy revista | Código |
|---|---|---|---|
| Playbooks | aprovado | aplicada | feito |
| Página do caso (sem responsáveis nas linhas de tarefa) | aprovado | aplicada | feito |
| Início (com "Esta semana", sem "Recentes no Cofre") | aprovado | aplicada | feito |
| Cofre (primeira aba "Início", casos por urgência) | aprovado | aplicada | feito |
| Agenda (abas Compromissos e Tarefas) | aprovado | aplicada | feito |
| Mensagens, E-mails e WhatsApp (prioridade em âmbar) | aprovado | aplicada | feito |
| Escritório (Clientes, Associados e Atividade; potencial cliente em âmbar) | aprovado | aplicada | feito |
| Documento ("Liberar para o caso" como nome único) | aprovado | aplicada | feito |
| Painel do Lume | aprovado | aplicada | feito |
| Módulos experimentais (Processos, Modelos, Revisão, Honorários, Cálculos e Anúncios) | aprovado | aplicada | feito |
| Perfil, Plano, Integrações, Tutorial e Administração | aprovado | aplicada | feito |

## Questões em aberto

- Administração, Clientes: o mockup mostra Plano e Situação por escritório, mas `listOfficesForPlatform` não devolve esses dados. Hoje a tabela mostra pessoas e data de cadastro.
- Anúncios não foi visto no navegador: a instância de teste não tem a rollout `chatgpt-ads` ligada.
- Revisão: "Adicionar observação" abre a avaliação inteira (marcas, comentário e notas), não só um campo de observação.
- A demonstração da landing (`product-demo.tsx`) ainda mostra "O Lume só faz isso com a sua confirmação.", que saiu do produto.
- `document-verification.tsx` não é importado por nenhuma tela. Pode ser removido.
- Parcelas de honorários em "Hoje" não têm caixa de concluir, porque recebem baixa em Honorários.
- `revisao-nda`: nenhum resultado cobre quatro ou mais amarelos sem vermelho. Precisa de decisão jurídica.
- Playbooks: os textos novos (`docs/playbooks/telas.json` e as linhas dos cartões) precisam de revisão jurídica. Os roteiros em si só mudaram em "conforme playbook", agora "conforme as regras do escritório", no NDA.
