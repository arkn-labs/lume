import { DMSans_400Regular } from '@expo-google-fonts/dm-sans/400Regular';
import { DMSans_400Regular_Italic } from '@expo-google-fonts/dm-sans/400Regular_Italic';
import { DMSans_500Medium } from '@expo-google-fonts/dm-sans/500Medium';
import { DMSans_500Medium_Italic } from '@expo-google-fonts/dm-sans/500Medium_Italic';
import { DMSans_600SemiBold } from '@expo-google-fonts/dm-sans/600SemiBold';
import { DMSans_600SemiBold_Italic } from '@expo-google-fonts/dm-sans/600SemiBold_Italic';
import { DMSans_700Bold } from '@expo-google-fonts/dm-sans/700Bold';
import { DMSans_700Bold_Italic } from '@expo-google-fonts/dm-sans/700Bold_Italic';
import { Lora_400Regular } from '@expo-google-fonts/lora/400Regular';
import { useFonts } from 'expo-font';
import { HEADING, SANS, SANS_ITALIC } from '@/lib/typography';

// Only the weights the app uses, imported one by one so the other files stay out of the bundle.
const FILES = {
  [SANS['400']]: DMSans_400Regular,
  [SANS['500']]: DMSans_500Medium,
  [SANS['600']]: DMSans_600SemiBold,
  [SANS['700']]: DMSans_700Bold,
  [SANS_ITALIC['400']]: DMSans_400Regular_Italic,
  [SANS_ITALIC['500']]: DMSans_500Medium_Italic,
  [SANS_ITALIC['600']]: DMSans_600SemiBold_Italic,
  [SANS_ITALIC['700']]: DMSans_700Bold_Italic,
  [HEADING]: Lora_400Regular,
};

/** True once the fonts are loaded, or once loading failed: the app then opens in the system font rather than not at all. */
export function useAppFonts() {
  const [loaded, error] = useFonts(FILES);
  return loaded || Boolean(error);
}
