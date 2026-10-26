import { Extension } from "@tiptap/react";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

/** A review comment as the editor marks it: the text it sits on. */
export type CommentAnchor = { key: string; quote: string };

/**
 * Where a quote sits in the document: the first block whose text holds it, matched exactly and
 * then ignoring case and spacing. A quote that spans blocks or was edited away is not found.
 */
export function findQuote(doc: ProseMirrorNode, quote: string): { from: number; to: number } | null {
  const wanted = quote.replace(/\s+/g, " ").trim();
  if (!wanted) return null;
  let found = null as { from: number; to: number } | null;
  for (const loose of [false, true]) {
    doc.descendants((node, pos) => {
      if (found) return false;
      if (!node.isTextblock) return true;
      // Each character of the block's text, with the document position it starts at.
      const chars: { char: string; at: number }[] = [];
      node.descendants((child, offset) => {
        if (child.isText) for (let index = 0; index < child.text!.length; index++) chars.push({ char: child.text![index], at: pos + 1 + offset + index });
        return true;
      });
      const kept = loose ? chars.filter((item, index) => !/\s/.test(item.char) || index > 0 && !/\s/.test(chars[index - 1].char)) : chars;
      const text = kept.map((item) => loose && /\s/.test(item.char) ? " " : item.char).join("");
      const index = loose ? text.toLocaleLowerCase("pt-BR").indexOf(wanted.toLocaleLowerCase("pt-BR")) : text.indexOf(wanted);
      if (index >= 0) found = { from: kept[index].at, to: kept[index + wanted.length - 1].at + 1 };
      return false;
    });
    if (found) return found;
  }
  return null;
}

/**
 * Marks the text each open comment sits on. Decorations only: nothing is written into the
 * document, so the marks never reach the Markdown or the Word file.
 */
export const commentMarksKey = new PluginKey<DecorationSet>("commentMarks");

export const CommentMarks = Extension.create({
  name: "commentMarks",
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      key: commentMarksKey,
      state: {
        init: () => DecorationSet.empty,
        apply: (tr, set) => {
          const next = tr.getMeta(commentMarksKey) as DecorationSet | undefined;
          return next ?? set.map(tr.mapping, tr.doc);
        },
      },
      props: { decorations: (state) => commentMarksKey.getState(state) },
    })];
  },
});

export function commentDecorations(doc: ProseMirrorNode, comments: readonly CommentAnchor[], active: string | null) {
  return DecorationSet.create(doc, comments.flatMap(({ key, quote }) => {
    const range = findQuote(doc, quote);
    return range ? [Decoration.inline(range.from, range.to, { class: key === active ? "document-comment document-comment-active" : "document-comment", "data-comment": key })] : [];
  }));
}
