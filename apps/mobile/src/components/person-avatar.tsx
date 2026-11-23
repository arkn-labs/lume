import { View } from 'react-native';
import { Text } from '@/components/text';
import { initials } from '@k5/contracts/profile';
import { useColors } from '@/lib/theme';

const AVATAR_SIZE = 36;

/** The round placeholder with a person's two letters; the name beside it is what a screen reader says. */
export function PersonAvatar({ name }: { name: string }) {
  const colors = useColors();
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={{ width: AVATAR_SIZE, height: AVATAR_SIZE, borderRadius: AVATAR_SIZE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted }}>
      <Text style={{ color: colors.foreground, fontSize: 13, fontWeight: '500' }}>{initials(name)}</Text>
    </View>
  );
}
