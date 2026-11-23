import { createContext, useContext, type ComponentProps } from 'react';
import { Text as NativeText, StyleSheet } from 'react-native';
import { resolveFont } from '@/lib/typography';

const InsideText = createContext(false);

/** React Native's Text in the site's fonts (see lib/typography). Every screen imports Text from here. */
export function Text({ style, children, ...props }: ComponentProps<typeof NativeText>) {
  const nested = useContext(InsideText);
  const font = resolveFont(StyleSheet.flatten(style) ?? {}, { header: props.accessibilityRole === 'header', nested });
  return (
    <NativeText style={font ? [style, font] : style} {...props}>
      {nested ? children : <InsideText.Provider value>{children}</InsideText.Provider>}
    </NativeText>
  );
}
