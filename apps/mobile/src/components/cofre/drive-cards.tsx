import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import { Icon } from '@/components/icon';
import { Text } from '@/components/text';
import type { FileKind } from '@/lib/file-kind';
import { useColors } from '@/lib/theme';
import { HEADING } from '@/lib/typography';
import type { ItemView } from '@/lib/view-preference';

type IconName = Parameters<typeof Icon>[0]['name'];

/** The web's StatusText tones a card or tile line takes: green done, amber near, red late, otherwise quiet. */
export type StatusTone = 'success' | 'warning' | 'danger' | 'muted';

function useToneStyle(tone: StatusTone) {
  const colors = useColors();
  const color = { success: colors.successInk, warning: colors.warningInk, danger: colors.destructive, muted: colors.mutedForeground }[tone];
  return { color, fontWeight: tone === 'muted' ? '400' as const : '500' as const };
}

const fileGlyph: IconName = { ios: 'doc', android: 'draft' };
const imageGlyph: IconName = { ios: 'photo', android: 'image' };
const seals: Partial<Record<FileKind, string>> = { pdf: 'PDF', doc: 'DOC', sheet: 'XLS' };
const PAPER_LINES = ['100%', '100%', '80%', '100%', '60%'] as const;

/**
 * The web's FileThumbnail: a 4:5 block on `muted` with no border. A Lume document is a sheet of paper with its title in
 * Lora over a few lines; a file is its type's seal (the page with "PDF" or "DOC" under it), drawn, not read from the file.
 */
export function FileThumbnail({ kind, title }: { kind: 'lume' | FileKind; title: string }) {
  const colors = useColors();
  const frame = { aspectRatio: 4 / 5, width: '100%' as const, borderRadius: tokens.radii.lg, backgroundColor: colors.muted, overflow: 'hidden' as const };
  if (kind === 'lume') {
    return (
      <View style={{ ...frame, paddingHorizontal: '14%', paddingTop: '14%' }}>
        <View style={{ flex: 1, gap: 6, paddingHorizontal: 10, paddingTop: 12, backgroundColor: colors.card, borderTopLeftRadius: 4, borderTopRightRadius: 4,
          borderWidth: 1, borderBottomWidth: 0, borderColor: colors.border }}>
          <Text numberOfLines={3} style={{ fontFamily: HEADING, fontSize: 11, lineHeight: 13, color: colors.foreground }}>{title}</Text>
          {PAPER_LINES.map((width, index) => (
            <View key={index} style={{ height: 3, width, borderRadius: 2, backgroundColor: colors.muted, marginTop: index ? 0 : 4 }} />
          ))}
        </View>
      </View>
    );
  }
  const seal = seals[kind];
  return (
    <View style={{ ...frame, alignItems: 'center', justifyContent: 'center' }}>
      <View style={{ alignItems: 'center' }}>
        <Icon name={kind === 'image' ? imageGlyph : fileGlyph} color={colors.mutedForeground} size={seal ? 24 : 32} />
        {seal ? <Text style={{ color: colors.mutedForeground, fontSize: 10, lineHeight: 12, fontWeight: '700', letterSpacing: 0.6 }}>{seal}</Text> : null}
      </View>
    </View>
  );
}

type CardProps = { kind: 'lume' | FileKind; title: string; detail: string; tone?: StatusTone; label: string; onPress?: () => void };

/** The web's DriveCard: the thumbnail, then the name cut to one line and one meta line under it. */
export function FileCard({ kind, title, detail, tone = 'muted', label, onPress }: CardProps) {
  const colors = useColors();
  const toneStyle = useToneStyle(tone);
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={label} disabled={!onPress} onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minWidth: 0, gap: 8, opacity: pressed ? 0.85 : 1 })}>
      <FileThumbnail kind={kind} title={title} />
      <View style={{ gap: 2, paddingHorizontal: 2 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 13, fontWeight: '500' }}>{title}</Text>
        {detail ? <Text numberOfLines={1} style={{ fontSize: 12.5, ...toneStyle }}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

/** The web's grid of cards on a phone: two columns, 14px apart, 24px between rows. A last odd card keeps its width. */
export function CardGrid({ children, rowGap = 24 }: { children: ReactNode[]; rowGap?: number }) {
  const rows: ReactNode[][] = [];
  children.forEach((child, index) => (index % 2 ? rows[rows.length - 1].push(child) : rows.push([child])));
  return (
    <View style={{ gap: rowGap }}>
      {rows.map((row, index) => (
        <View key={index} style={{ flexDirection: 'row', gap: 14 }}>
          {row}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </View>
  );
}

const caseGlyph: IconName = { ios: 'folder.badge.person.crop', android: 'folder_shared' };
const folderGlyph: IconName = { ios: 'folder', android: 'folder' };

/** The web's FolderTile: a gray card with the folder icon, the name and its state, red when a deadline went by. */
export function FolderTile({ isCase, name, status, tone, label, onPress }: { isCase: boolean; name: string; status: string; tone: StatusTone; label: string; onPress: () => void }) {
  const colors = useColors();
  const toneStyle = useToneStyle(tone);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => ({ minHeight: 68, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12,
        borderRadius: tokens.radii.lg, backgroundColor: pressed ? colors.panel : colors.canvas })}>
      <Icon name={isCase ? caseGlyph : folderGlyph} color={colors.mutedForeground} size={20} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 15, fontWeight: '500' }}>{name}</Text>
        <Text numberOfLines={1} style={{ fontSize: 13, ...toneStyle }}>{status}</Text>
      </View>
    </Pressable>
  );
}

const viewOptions: { value: ItemView; label: string; icon: IconName }[] = [
  { value: 'grid', label: 'Ver em cartões', icon: { ios: 'square.grid.2x2', android: 'grid_view' } },
  { value: 'list', label: 'Ver em lista', icon: { ios: 'list.bullet', android: 'format_list_bulleted' } },
];

/** The web's ViewToggle on a phone: two round 44px pills, the chosen one in ink. */
export function ViewToggle({ view, onChange }: { view: ItemView; onChange: (view: ItemView) => void }) {
  const colors = useColors();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel="Modo de exibição" style={{ flexDirection: 'row', gap: 4 }}>
      {viewOptions.map(option => {
        const selected = option.value === view;
        return (
          <Pressable key={option.value} accessibilityRole="radio" accessibilityLabel={option.label} accessibilityState={{ checked: selected }}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center',
              backgroundColor: selected ? colors.primary : pressed ? colors.selected : colors.secondary })}>
            <Icon name={option.icon} color={selected ? colors.primaryForeground : colors.foreground} size={16} />
          </Pressable>
        );
      })}
    </View>
  );
}
