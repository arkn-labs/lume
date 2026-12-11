/**
 * Text as search compares it: accents and case aside, so "contestacao" finds "Contestação".
 * The letters are the same ones `lume_fold` (migration 0150) translates in PostgreSQL; both sides of a
 * comparison fold there, and this copy keeps the two in step (tests/search-fold.test.ts).
 */
export const FOLD_FROM = 'ÁÀÂÃÄÅáàâãäåÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñÝýÿ';
export const FOLD_TO = 'aaaaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuuccnnyyy';
/** Combining accents of text typed decomposed (grave, acute, circumflex, tilde, diaeresis, ring, cedilla): dropped. */
export const FOLD_DROP = '̧̀́̂̃̈̊';

const folds = new Map<string, string>([...[...FOLD_FROM].map((letter, index) => [letter, FOLD_TO[index]] as const), ...[...FOLD_DROP].map(mark => [mark, ''] as const)]);

export function foldSearchText(value: string) {
  return [...value].map(letter => folds.get(letter) ?? letter).join('').toLowerCase();
}
