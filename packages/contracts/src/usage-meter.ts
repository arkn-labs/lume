/**
 * What a person sees of the AI usage limit: how much is used and when it renews, with no amounts. `used` is a share
 * of the limit, from 0 to 1 (a call may take it slightly past 1).
 */
export type UsageMeter = { kind: 'plan' | 'trial'; used: number; renewsAt: string | null; exempt: boolean };

/** From this share on, the limit starts to need the person, and the bar turns to the warning colour. */
const NEAR_PERCENT = 90;

const shortDay = (value: string) => new Date(value).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' });

/** The meter's words and share, the same on the web's Perfil and Plano and in the app's Perfil. */
export function usageMeterView(meter: UsageMeter) {
  const percent = Math.min(100, Math.round(meter.used * 100));
  const label = meter.kind === 'plan' ? 'Uso do mês do plano' : 'Uso inicial';
  const near = !meter.exempt && percent >= NEAR_PERCENT;
  const note = meter.exempt ? 'Como administrador da plataforma, seu uso não conta no limite.'
    : meter.kind === 'plan' && meter.renewsAt
      ? percent >= 100 ? `Limite atingido. Renova em ${shortDay(meter.renewsAt)}.` : `Renova em ${shortDay(meter.renewsAt)}`
      : percent >= 100 ? 'O uso inicial acabou. Assine o plano para continuar usando a IA.' : 'Para experimentar a Signum. Com o plano, o uso renova todo mês.';
  return { percent, label, near, note, valueText: `${percent}% usado` };
}
