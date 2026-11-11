import { Platform, useWindowDimensions } from 'react-native';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';

type Props = {
  /** The SF Symbol on iPhone and the Material Symbol on Android, the same glyph the web draws. */
  name: { ios: Extract<SymbolViewProps['name'], string>; android: string };
  color: string;
  size?: number;
};

/** A glyph of the phone's own icon set, drawn at 18px like the web's bar unless told otherwise. */
export function Icon({ name, color, size = 18 }: Props) {
  const { fontScale } = useWindowDimensions();
  // On Android the Material Symbol is a font glyph that grows with the system font size inside a box of fixed size,
  // and a large font cut it off; the glyph keeps its size, as an SF Symbol does.
  const glyph = Platform.OS === 'android' ? size / fontScale : size;
  return <SymbolView name={name as SymbolViewProps['name']} tintColor={color} size={glyph} style={{ width: size, height: size }} />;
}
