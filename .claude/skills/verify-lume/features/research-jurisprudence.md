# Pesquisa e leitura de julgados

Receita e teste derivados do código. Registrar cada execução e sua evidência separadamente. ID estável: `research-jurisprudence`.

## Sub-features

- `research-jurisprudence-01`: Pesquisar tema e tribunal cria pesquisa recuperável no histórico pessoal.
- `research-jurisprudence-02`: Consulta ao acervo e a fontes oficiais distingue resultados vazios, pendentes e falha de fonte.
- `research-jurisprudence-03`: Carregar mais resultados não repete nem perde itens.
- `research-jurisprudence-04`: Leitor apresenta ementa/inteiro teor e original quando disponível, com fonte oficial.
- `research-jurisprudence-05`: Documento salvo prepara questões, permite revisão humana e confirma uma pesquisa privada com histórico e cópia da versão fixa.

## How to get to it (user POV)

- `/app/research?mode=jurisprudence`
- `/app/research/judgments/[id]`

## Driving it with e2e

Test: `apps/web/e2e/research-document.e2e.ts`

O teste cria a peça pela API pública do editor e dirige preparação, revisão, confirmação, resultado, histórico e cópia pela UI em desktop e 390px. O corpus público sintético é pré-condição. O worker real usa transporte controlado na fronteira de IA; o teste não injeta os estados privados que pretende comprovar. Para o harness, passar `K5_E2E_ISOLATED_DATABASE=1` no banco descartável desta instância. Os cenários temáticos e externos abaixo continuam exigindo prova própria.

Preconditions: instância isolada saudável segundo `doctor`, contas descartáveis e dados do cenário. Preparar os resultados de [authentication](./authentication.md). Dependências adicionais de cenários: `research-sources`, `document-worker`. Consultar [o catálogo e o escopo das dependências](../coverage/README.md); elas não bloqueiam automaticamente os cenários locais.

1. Abra Jurisprudência e consulte tema com tribunal conhecido no acervo de teste.
2. Ative fontes oficiais em cenário separado e registre a fonte habilitada.
3. Abra julgado, inspecione original, navegue a próxima página e reabra a pesquisa pelo histórico.
4. Para cada subitem, registrar ação, estado anterior/posterior, evidência, desktop e 390px quando houver interface, acesso por teclado e persistência por recarga/leitura autenticada. Aplicar cenários negativos de autorização com outra conta.

## Gotchas

- O teste documental não comprova cobertura nacional, consultas a tribunais externos nem qualidade jurídica de modelos de produção.
- Resultado verde de arquivo de teste não aprova automaticamente todos os subitens; separar mocks, preparação por API e fluxo real.
- Origem da receita: [apps/web/src/components/jurisprudence-workspace.tsx](../../../../apps/web/src/components/jurisprudence-workspace.tsx), [apps/web/src/components/research-reader.tsx](../../../../apps/web/src/components/research-reader.tsx), [apps/web/src/lib/research/runtime.ts](../../../../apps/web/src/lib/research/runtime.ts).
- [Grafo, estados e prompt para o agente](../coverage/README.md).
