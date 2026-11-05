import { router } from 'expo-router';
import { View } from 'react-native';
import { legalAreaLabels, stageLabels, type CrmClient } from '@k5/contracts/crm-client';
import { Row } from '@/components/agenda/agenda-rows';
import { Icon } from '@/components/icon';
import { useColors } from '@/lib/theme';

/** "Cível, Família e Trabalhista", as the web's Intl.ListFormat; Hermes on the phone has no ListFormat. */
const andList = (items: string[]) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} e ${items[items.length - 1]}`);

/** The relationship and the legal areas, as the line under a client's name on the web. */
export function clientSummary(client: CrmClient) {
  const areas = client.legalAreas.map(area => legalAreaLabels[area]);
  return [stageLabels[client.stage], areas.length ? andList(areas) : ''].filter(Boolean).join(' · ');
}

/** A row of Clientes: the relationship and areas under the name, the cases and the city on the right. */
export function ClientRow({ client }: { client: CrmClient }) {
  const colors = useColors();
  const cases = client.caseIds.length;
  const meta = cases ? `${cases} ${cases === 1 ? 'caso' : 'casos'}` : 'sem caso';
  const place = [client.city, client.state].filter(Boolean).join('/') || undefined;
  const detail = clientSummary(client);
  return (
    <Row lead={<View style={{ width: 52, alignItems: 'center' }}><Icon name={{ ios: 'person.2', android: 'group' }} color={colors.mutedForeground} /></View>}
      title={client.name} detail={detail} meta={meta} status={place} label={[client.name, detail, meta, place].filter(Boolean).join(', ')}
      onPress={() => router.push({ pathname: '/cliente/[id]', params: { id: client.id } })} />
  );
}
