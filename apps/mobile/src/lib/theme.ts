import { tokens } from '@k5/design-tokens';
import { useColorScheme } from 'react-native';

/*
  The tokens come from the site's globals.css. Two of them miss WCAG contrast in the app, so the app darkens (light) or
  lightens (dark) them here and leaves the site as it is (T79): subtleForeground reaches 4.5:1 and the field border
  (input) 3:1 on the page, card and muted backgrounds, including pressed and selected rows for the text.
*/
// The state colors of globals.css the token generator does not carry: green done, amber attention (T100).
const states = {
  light: { success: '#1E8A5B', successInk: '#17693F', warning: '#BF7B0E', warningInk: '#84570A' },
  dark: { success: '#4CC48C', successInk: '#6FD6A3', warning: '#E8AE45', warningInk: '#EDBB63' },
} as const;

const colors = {
  light: { ...tokens.colors.light, ...states.light, subtleForeground: '#616C7D', input: 'rgba(18, 26, 38, 0.51)' },
  dark: { ...tokens.colors.dark, ...states.dark, subtleForeground: '#919191', input: 'rgba(255, 255, 255, 0.37)' },
} as const;

export function useColors() {
  return colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
