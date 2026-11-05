import { SymbolView, type SymbolViewProps } from 'expo-symbols';

type Props = {
  /** The SF Symbol on iPhone and the Material Symbol on Android, the same glyph the web draws. */
  name: { ios: Extract<SymbolViewProps['name'], string>; android: string };
  color: string;
  size?: number;
};

/** A glyph of the phone's own icon set, drawn at 18px like the web's bar unless told otherwise. */
export function Icon({ name, color, size = 18 }: Props) {
  return <SymbolView name={name as SymbolViewProps['name']} tintColor={color} size={size} />;
}
