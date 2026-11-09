# Plano: o Jud lê o artigo antes de citar

Novembro de 2026. Branch `feat/jud-le-o-artigo`.

## Situação anterior

Numa resposta sobre o contrato de opção de compra da Lume Software, o Jud citou o "Art. 5º da LC 182/2021" e os "Arts. 463, 464 e 1.057 do Código Civil". A conferência de citações mostrou "2 sem fonte" e, em cada uma, "Não conferida; leia o artigo no texto oficial". O próprio Jud escreveu que a citação "foi feita de memória".

Isso acontecia por três motivos:

- **O Jud não tinha como ler um artigo.** A busca na web (`web_search`) devolve só trechos, de até 2.500 caracteres por página no Exa. Já `k5_legislation_lookup` (LexML) identifica a norma pelo nome oficial, pela ementa e pelos links, mas "sem o texto dos artigos".
- **A conferência só aceita fontes consultadas.** `reviewCitations` compara cada citação com as fontes da conversa em `conversation_source`. Sem fonte, a citação fica `no_source`, e `labels.ts` exibe o aviso. O resultado do LexML nem era gravado como fonte, porque `sourcesFromTool` não o trata.
- **Uma citação de norma fora da lista ficava com a lei vizinha.** `lawForCitation` cai para a lei mencionada antes no texto quando a citação nomeia uma norma que `laws.ts` não conhece. Foi assim que o "Art. 5º da LC 182/2021" apareceu como "Código Civil", com link para o art. 5º do Código Civil.

### O que as fontes oficiais oferecem (sondado em 09/11/2026)

- **Planalto** (`planalto.gov.br`): reseta a conexão a partir da máquina de desenvolvimento, em HTTP e em HTTPS. Não dá para contar com ele no servidor sem testar a partir do Cloudflare Workers.
- **normas.leg.br** (Senado e Câmara), com a API pública `GET https://normas.leg.br/api/public/normas?urn=<urn>&tipo_documento=maior-detalhe`: devolve JSON-LD com a norma inteira. Cada dispositivo (`@id` terminado em `!art5`, `!art5_cpt`, `!art5_par1`, `!art4_cpt_inc2`…) tem `legislationType` (artigo, caput, parágrafo, inciso…) e `workExample` com todas as versões: `Original_Version`, `Text_Change_Version`, `Insertion_Version`, `Repeal_Version`, `Suppression_Version` e `Court_Decision_Version`, cada uma com data, rótulo (`name`) e texto. Dispositivo incluído depois ganha sufixo (`art1052_par1,lei-13874-2019-09-20`), e artigo com letra vira hífen e número (`art980-1` é o "Art. 980-A."). A URN curta, só com o ano (`urn:lex:br:federal:lei:2002;10406`), funciona.
  - **Com texto estruturado:** CF (4,7 MB, cerca de 2 s), Código Civil (5,3 MB, 1,5 s com o servidor aquecido e 17 s na primeira vez), CPC (4,1 MB), LGPD e LC 182/2021.
  - **Sem artigos, só metadados:** CLT, CDC, CP, CPP, CTN, ECA, LINDB, Lei de Arbitragem, Lei 9.099, Lei do FGTS, Lei 6.019, Lei 8.213, Lei 11.419, Marco Civil, Lei 6.404, LC 123 e Lei 12.506. O arquivo HTML "Current" (`/api/binario/<id>/texto`) devolve 404.
  - O valor legal é `UnofficialLegalValue`: a compilação é do Congresso, mas não é a publicação oficial. `dateModified` traz a data da compilação; a do Código Civil é 28/06/2024.

## Frente 1: ler o texto do artigo

**Feito:**

- `apps/web/src/lib/research/legislation-text.ts` traz a ferramenta `k5_legislation_read`. Ela recebe espécie, número, ano e até 10 artigos ("5", "1.057", "980-A") e devolve, pelo normas.leg.br, o texto vigente de cada artigo com rótulo, revogação, aviso de decisão judicial, data da compilação e link para o artigo.
- O texto vigente é a versão mais recente de cada dispositivo. Dispositivo revogado aparece como "(Revogado)", e dispositivo suprimido sai do texto. Cada artigo fica limitado a 6.000 caracteres.
- Os status são `found`, `not_found` (norma ou artigos inexistentes, com a lista dos que faltaram), `no_text` (norma sem artigos estruturados, com links oficiais) e `unavailable` (rede, prazo de 30 s ou resposta inválida; nada é inventado).
- Até 4 leis lidas ficam guardadas na memória do processo por 1 hora, e pedidos simultâneos da mesma lei viram uma única busca.
- Os testes em `apps/web/tests/legislation-text.test.ts` usam trechos reais em `apps/web/tests/fixtures/normas/`: o Código Civil com os arts. 4, 980-A, 1.015, 1.052 e 1.057, a LC 182 com o art. 5º e a CLT sem artigos.
- Prova ao vivo (09/11/2026): os arts. 463, 464 e 1.057 do CC vieram em 1,2 s, o art. 5º da LC 182 e o art. 5º da CF (com aviso de decisão judicial) também; a CLT respondeu `no_text` e a Lei 99.999/2099 respondeu `not_found`.

**Pendente:** —

## Frente 2: o texto lido vira fonte da conferência

**Feito:**

- Cada artigo lido vira uma fonte em `conversation_source` (`legislationSources`, chamada em `chat-turn.ts` e em `sourcesFromTool`). O título junta artigo, nome popular e número da lei ("Art. 1.057. — Código Civil (Lei nº 10.406/2002)"), para que `candidateSources` ache a fonte. Na prova ao vivo, "Art. 5º da LC 182/2021" e "art. 1.057 do CC" acharam a fonte certa. Resultados `no_text` e `unavailable` não viram fonte.
- A ferramenta fica ativa desde o primeiro passo (`selection.ts`), com o status "Lendo o texto da lei…" e o resumo "Leu o texto da legislação no Normas.leg.br".
- O prompt do Jud manda ler o artigo antes de usá-lo como fundamento e, quando vier `no_text` ou `unavailable`, dizer que o artigo não foi conferido no texto oficial.

**Pendente:**

- Um trecho com vários artigos ("Arts. 463, 464 e 1.057 do Código Civil") só procura fonte pelo primeiro número (`candidateSources`), então os outros artigos não entram na conferência. Pode sair "em parte" mesmo com os três artigos lidos.
- Conferir num chat real, numa instância isolada, que o Jud chama a ferramenta e que as citações saem como "Confere com a fonte consultada".

## Frente 3: cada citação com a sua lei

**Feito:**

- `lawIn` (`laws.ts`) reconhece qualquer norma federal citada por espécie, número e ano: lei, LC, decreto, decreto-lei, MP (inclusive "2.200-2") e EC. O ano com dois dígitos vira 19xx ou 20xx. A norma ganha o rótulo da citação ("LC 182/2021") e o link para o normas.leg.br. As 14 leis já catalogadas mantêm o endereço do Planalto.
- `lawHref` aponta para o artigo: `!art5` no normas.leg.br e `#art5` no Planalto, com letra ("980-A" vira `art980-1`).
- `detect.ts` aceita artigo com letra e número de norma com sufixo.
- Regressão coberta em `apps/web/tests/citation-laws.test.ts`: numa resposta que fala antes do Código Civil, "Art. 5º da LC 182/2021" fica com a LC 182/2021 e com o link para o art. 5º dela.

**Pendente:** —

## Decisões

- **Fonte do texto:** normas.leg.br, porque é estruturado, traz todas as versões e responde a partir daqui. O Planalto fica como link na tela.
- **Leis sem texto estruturado:** a ferramenta diz "texto não disponível" e devolve os links oficiais. O Jud não cita de memória como se tivesse lido, e o aviso na tela continua.
- **Cache em memória, sem tabela nova.** Uma tabela só valeria se a latência ou o tráfego medidos pedirem.

## Fora desta entrega

- Texto das leis sem estrutura no normas.leg.br (CLT, CDC, CP, CPP, CTN…): testar o Planalto a partir do Workers ou as publicações do Senado.
- A conferência buscar sozinha o artigo das citações "sem fonte", mesmo quando o Jud não chamou a ferramenta.
