import { View } from 'react-native';
import { Text } from '@/components/text';
import { useColors } from '@/lib/theme';
import { clock } from '@/lib/voice-recording';

const MIN_BAR = 0.12;
const BAR_HEIGHT = 22;

/** The recording's rolling level meter and its time, in the place of the case while the person speaks, as on the web. */
export function VoiceMeter({ levels, seconds }: { levels: number[]; seconds: number }) {
  const colors = useColors();
  return (
    <View accessibilityRole="text" accessibilityLabel={`Gravando áudio, ${clock(seconds)}`} accessibilityLiveRegion="polite"
      style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6 }}>
      <View importantForAccessibility="no-hide-descendants" style={{ flex: 1, minWidth: 0, height: BAR_HEIGHT, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 3, overflow: 'hidden' }}>
        {levels.map((value, index) => (
          <View key={index} style={{ width: 3, height: Math.max(MIN_BAR, value) * BAR_HEIGHT, borderRadius: 2, backgroundColor: colors.brand }} />
        ))}
      </View>
      <Text importantForAccessibility="no" style={{ color: colors.mutedForeground, fontSize: 13, fontVariant: ['tabular-nums'] }}>{clock(seconds)}</Text>
    </View>
  );
}
