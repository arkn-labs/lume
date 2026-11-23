import { useEffect, useMemo, useState } from 'react';
import { Pressable } from 'react-native';
import { OptionsSheet } from '@/components/choice-field';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import { listCases } from '@/lib/cases';
import type { ChatCase } from '@/lib/chat-transport';
import { useColors } from '@/lib/theme';

const LABEL = 'Caso ou pasta';
const NONE = '';

/** The web's "Caso ou pasta" under Início's field: the case the new conversation works on. */
export function CaseScope({ value, onChange }: { value: ChatCase | undefined; onChange: (chatCase: ChatCase | undefined) => void }) {
  const colors = useColors();
  const [open, setOpen] = useState(false);
  const [cases, setCases] = useState<ChatCase[]>([]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    listCases().then(found => { if (live) setCases(found.map(item => ({ id: item.id, name: item.name }))); }, () => undefined);
    return () => { live = false; };
  }, [open]);
  const options = useMemo(() => [
    { value: NONE, label: LABEL },
    ...(value && !cases.some(item => item.id === value.id) ? [{ value: value.id, label: value.name }] : []),
    ...cases.map(item => ({ value: item.id, label: item.name })),
  ], [cases, value]);

  function pick(id: string) {
    if (id === NONE) return onChange(undefined);
    const found = cases.find(item => item.id === id) ?? (value?.id === id ? value : undefined);
    if (found) onChange(found);
  }

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${LABEL} do pedido: ${value?.name ?? 'nenhum'}`} accessibilityHint="Abre as opções" onPress={() => setOpen(true)}
        style={({ pressed }) => ({ minHeight: 44, maxWidth: '70%', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, borderRadius: 8, backgroundColor: pressed ? colors.accent : 'transparent' })}>
        <Icon name={{ ios: 'folder', android: 'folder' }} color={colors.mutedForeground} size={14} />
        <Text numberOfLines={1} style={{ flexShrink: 1, color: colors.mutedForeground, fontSize: 13 }}>{value?.name ?? LABEL}</Text>
        <Icon name={{ ios: 'chevron.down', android: 'expand_more' }} color={colors.mutedForeground} size={14} />
      </Pressable>
      <OptionsSheet label={LABEL} options={options} selected={option => option === (value?.id ?? NONE)} open={open} onPick={pick} onClose={() => setOpen(false)} />
    </>
  );
}
