/** Folds a text for the search: no accents, no case, as the web's Cofre compares names. */
const fold = (text: string) => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');

/** The web's filterListing: the folders and items whose name holds the typed text, ignoring case and accents. */
export function filterListing<F extends { name: string }, I extends { title: string }>(listing: { folders: readonly F[]; items: readonly I[] }, query: string) {
  const needle = fold(query.trim());
  if (!needle) return { folders: listing.folders, items: listing.items };
  return {
    folders: listing.folders.filter(folder => fold(folder.name).includes(needle)),
    items: listing.items.filter(item => fold(item.title).includes(needle)),
  };
}
