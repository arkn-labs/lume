import assert from "node:assert/strict";
import test from "node:test";
import { marked, type Tokens } from "marked";
import {
  blockKey,
  hasLinkReferenceDefinitions,
  hashRaw,
  lexMarkdownIncremental,
  tableToTsv,
  trimStreamingMarkers,
} from "@k5/contracts/markdown-blocks";

test("trimStreamingMarkers remove abridores não fechados no fim, mantendo o texto", () => {
  assert.equal(trimStreamingMarkers("Olá **mundo"), "Olá mundo");
  assert.equal(trimStreamingMarkers("Olá __mundo"), "Olá mundo");
  assert.equal(trimStreamingMarkers("Olá *mundo"), "Olá mundo");
  assert.equal(trimStreamingMarkers("Olá _mundo"), "Olá mundo");
  assert.equal(trimStreamingMarkers("veja `codigo"), "veja codigo");
  assert.equal(trimStreamingMarkers("Olá **"), "Olá ");
  assert.equal(trimStreamingMarkers("Olá *"), "Olá ");
  assert.equal(trimStreamingMarkers("fim `"), "fim ");
  assert.equal(trimStreamingMarkers(""), "");
});

test("trimStreamingMarkers preserva marcadores fechados e fences", () => {
  assert.equal(trimStreamingMarkers("Olá **mundo** de novo"), "Olá **mundo** de novo");
  assert.equal(trimStreamingMarkers("**a** e *b* e `c`"), "**a** e *b* e `c`");
  assert.equal(trimStreamingMarkers("texto simples"), "texto simples");
  assert.equal(trimStreamingMarkers("valor snake_case aqui"), "valor snake_case aqui");
  assert.equal(trimStreamingMarkers("```ts\nconst a = 1;"), "```ts\nconst a = 1;");
  assert.equal(trimStreamingMarkers("`fechado` e **aberto"), "`fechado` e aberto");
});

test("trimStreamingMarkers remove link incompleto no fim", () => {
  assert.equal(trimStreamingMarkers("veja [art. 186"), "veja art. 186");
  assert.equal(trimStreamingMarkers("veja [fonte](https://exa"), "veja fonte");
  assert.equal(trimStreamingMarkers("veja [fonte][re"), "veja fonte");
  assert.equal(trimStreamingMarkers("veja ["), "veja ");
  assert.equal(trimStreamingMarkers("veja [fonte](https://exemplo.com) ok"), "veja [fonte](https://exemplo.com) ok");
});

test("tableToTsv gera TSV com cabeçalho, inline e células limpas", () => {
  const tokens = marked.lexer("| Nome | Valor |\n| --- | ---: |\n| **Ana** | `10` |\n| Bia | [fonte](https://exemplo.com) |\n", { gfm: true, breaks: true });
  const table = tokens.find((token) => token.type === "table") as Tokens.Table;
  assert.ok(table);
  assert.equal(tableToTsv(table), "Nome\tValor\nAna\t10\nBia\tfonte");
  const messy = {
    type: "table",
    raw: "",
    align: ["left"],
    header: [{ text: "A\tB", tokens: [{ type: "text", raw: "A\tB", text: "A\tB" }], align: "left", header: true }],
    rows: [[{ text: "x\ny", tokens: [{ type: "text", raw: "x\ny", text: "x\ny" }], align: "left", header: false }]],
  } as unknown as Tokens.Table;
  assert.equal(tableToTsv(messy), "A B\nx y");
});

test("lexMarkdownIncremental reaproveita blocos estáveis e equivale ao lex completo", () => {
  const first = "# Título\n\nPrimeiro parágrafo.\n\nSegundo parágrafo";
  const second = "# Título\n\nPrimeiro parágrafo.\n\nSegundo parágrafo continua aqui.\n\nTerceiro.";
  const a = lexMarkdownIncremental(first, null);
  const b = lexMarkdownIncremental(second, a.cache);
  const full = marked.lexer(second, { gfm: true, breaks: true });
  assert.deepEqual(b.tokens.map((token) => token.raw), full.map((token) => token.raw));
  // Finished blocks keep token identity; only the growing tail is re-lexed.
  assert.equal(b.tokens[0], a.tokens[0]);
  assert.equal(b.tokens[2], a.tokens[2]);
});

test("lexMarkdownIncremental faz fallback com definições de link e texto divergente", () => {
  assert.equal(hasLinkReferenceDefinitions("veja [a][1]\n\n[1]: https://exemplo.com"), true);
  assert.equal(hasLinkReferenceDefinitions("veja [a](https://exemplo.com)"), false);
  const withDef = "Veja [fonte][1].\n\nParágrafo final";
  const a = lexMarkdownIncremental(withDef, null);
  const extended = `${withDef} cresce.\n\n[1]: https://exemplo.com`;
  const b = lexMarkdownIncremental(extended, a.cache);
  const full = marked.lexer(extended, { gfm: true, breaks: true });
  assert.deepEqual(b.tokens.map((token) => token.raw), full.map((token) => token.raw));

  const diverged = lexMarkdownIncremental("Outro texto inteiro", a.cache);
  assert.deepEqual(diverged.tokens.map((token) => token.raw), marked.lexer("Outro texto inteiro", { gfm: true, breaks: true }).map((token) => token.raw));
});

test("blockKey é estável para o mesmo bloco e muda com o conteúdo", () => {
  const [one] = marked.lexer("Parágrafo um", { gfm: true, breaks: true });
  const [same] = marked.lexer("Parágrafo um", { gfm: true, breaks: true });
  const [other] = marked.lexer("Parágrafo dois", { gfm: true, breaks: true });
  assert.equal(blockKey(one, 0), blockKey(same, 0));
  assert.notEqual(blockKey(one, 0), blockKey(other, 0));
  assert.notEqual(blockKey(one, 0), blockKey(one, 1));
  assert.equal(hashRaw(""), "811c9dc5");
});
