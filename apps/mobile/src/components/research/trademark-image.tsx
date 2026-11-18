import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { Icon } from '@/components/icon';
import { sessionHeaders } from '@/lib/api';
import { SERVER_URL } from '@/lib/config';
import { useColors } from '@/lib/theme';

/**
 * A trademark's image, as the web's: one the server keeps (a path under /api) is asked for with the session, the
 * WIPO's own and a logo just picked on the phone are read as they are. Without one, or when it fails, a quiet square.
 */
export function TrademarkImage({ url, label, size }: { url: string | null; label: string; size: number }) {
  const colors = useColors();
  const ours = Boolean(url?.startsWith('/'));
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    if (!ours) return;
    let live = true;
    sessionHeaders().then(next => { if (live) setHeaders(next); }, () => undefined);
    return () => { live = false; };
  }, [ours]);

  const box = { width: size, height: size, borderRadius: tokens.radii.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border };
  const usable = url && failed !== url && (url.startsWith('https://') || url.startsWith('file:') || url.startsWith('content:') || (ours && headers));
  if (usable) {
    const source = ours ? { uri: `${SERVER_URL}${url}`, headers: headers ?? undefined } : { uri: url };
    return <Image accessibilityLabel={label} source={source} resizeMode="contain" onError={() => setFailed(url)} style={box} />;
  }
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ ...box, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted, borderWidth: 0 }}>
      <Icon name={{ ios: 'magnifyingglass', android: 'search' }} color={colors.mutedForeground} size={Math.round(size / 2.5)} />
    </View>
  );
}
