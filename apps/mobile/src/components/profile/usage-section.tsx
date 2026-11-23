import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from '@/components/text';
import { usageMeterView, type UsageMeter } from '@k5/contracts/usage-meter';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { ApiRequestError } from '@/lib/api';
import { getUsage } from '@/lib/profile';
import { useColors } from '@/lib/theme';

/** A server from before the route answers 404: there the section stays out, as before. */
const NOT_FOUND = 404;

/**
 * The web's "Uso": how much of the AI usage limit is taken, as a bar and a share, never amounts. The plan is seen and
 * changed on the site, so "Ver plano" stays there.
 */
export function UsageSection() {
  const colors = useColors();
  const [meter, setMeter] = useState<UsageMeter | null>(null);
  const [error, setError] = useState('');
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    try {
      setMeter(await getUsage());
      setError('');
    } catch (cause) {
      if (cause instanceof ApiRequestError && cause.status === NOT_FOUND) { setMissing(true); return; }
      setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar o uso.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (missing) return null;
  const view = meter && usageMeterView(meter);
  return (
    <View style={{ gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Uso</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>Quanto do seu limite de uso da IA do Lume já foi usado.</Text>
      </View>
      {!view && !error ? <ActivityIndicator accessibilityLabel="Carregando o uso…" color={colors.brand} style={{ alignSelf: 'flex-start' }} /> : null}
      {view ? (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
            <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{view.label}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 14, fontVariant: ['tabular-nums'] }}>{view.valueText}</Text>
          </View>
          <View accessible accessibilityRole="progressbar" accessibilityLabel={view.label}
            accessibilityValue={{ min: 0, max: 100, now: view.percent, text: view.valueText }}
            style={{ height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colors.muted }}>
            <View style={{ height: '100%', width: `${view.percent}%`, borderRadius: 4, backgroundColor: view.near ? colors.brand : colors.foreground }} />
          </View>
          <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{view.note}</Text>
        </View>
      ) : null}
      {error ? <>
        <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{error}</AlertText>
        <QuietButton label="Tentar novamente" onPress={() => void load()} />
      </> : null}
    </View>
  );
}
