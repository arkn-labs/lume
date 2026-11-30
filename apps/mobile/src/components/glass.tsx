import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

/** True only on an iPhone whose system draws Liquid Glass (iOS 26 on); Android and older iPhones keep the flat look. */
export const LIQUID_GLASS = isLiquidGlassAvailable();

type Props = ViewProps & {
  /** What the surface wears where there is no glass: its fill and hairline. */
  flat?: StyleProp<ViewStyle>;
  /** The glass reacts to a touch, as the system's own buttons do. It cannot change after the first draw. */
  interactive?: boolean;
  tint?: string;
};

/** A surface of the system's glass where the phone has it, and a plain view with the `flat` style elsewhere. */
export function Glass({ style, flat, interactive = false, tint, children, ...rest }: Props) {
  if (!LIQUID_GLASS) return <View {...rest} style={[style, flat]}>{children}</View>;
  return <GlassView {...rest} isInteractive={interactive} tintColor={tint} style={style}>{children}</GlassView>;
}
