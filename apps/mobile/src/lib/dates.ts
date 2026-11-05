import { localDate } from '@k5/contracts/agenda';

/** "2026-11-05" as a person types it, "05/11/2026"; empty stays empty. */
export const typedDate = (date: string) => (date ? `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}` : '');

/** "05/11/2026" as "2026-11-05", or null when it is not a day of the calendar. */
export function civilDate(text: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? localDate(date) : null;
}
