import { tokens } from '@k5/design-tokens';
import { useColorScheme } from 'react-native';

export function useColors() {
  return tokens.colors[useColorScheme() === 'dark' ? 'dark' : 'light'];
}
