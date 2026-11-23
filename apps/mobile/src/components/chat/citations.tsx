import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import * as WebBrowser from 'expo-web-browser';
import { tokens } from '@k5/design-tokens';
import { citationGroups, citationLabel, toReview } from '@k5/contracts/citations/labels';
import type { CitationItem } from '@k5/contracts/citations/types';
import type { WebReference } from '@k5/contracts/citations/web-references';
import { useColors } from '@/lib/theme';

/** The web sets this many citations open from the start; more read better collapsed. */
const OPEN_UP_TO = 6;

function OpenLink({ label, url }: { label: string; url: string }) {
  const colors = useColors();
  return (
    <Pressable accessibilityRole="link" accessibilityHint="Abre no navegador" onPress={() => void WebBrowser.openBrowserAsync(url)} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ color: colors.brandInk, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

function Disclosure({ title, count, initiallyOpen, children }: { title: string; count: number; initiallyOpen: boolean; children: React.ReactNode }) {
  const colors = useColors();
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.md }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12 }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 14, fontWeight: '600' }}>{title} <Text style={{ color: colors.subtleForeground, fontWeight: '400' }}>({count})</Text></Text>
        <Text style={{ color: colors.subtleForeground, fontSize: 13 }}>{open ? 'ocultar' : 'mostrar'}</Text>
      </Pressable>
      {open && <View style={{ gap: 16, padding: 12, borderTopWidth: 1, borderTopColor: colors.border }}>{children}</View>}
    </View>
  );
}

/**
 * The answer's legal citations, checked against what the conversation consulted, as on the web: the ones the
 * sources do not fully back, grouped by law, for the lawyer to confirm before relying on them.
 */
export function CitationsList({ items }: { items: CitationItem[] }) {
  const colors = useColors();
  const groups = useMemo(() => citationGroups(toReview(items)), [items]);
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  const confirmed = items.length - toReview(items).length;
  if (!items.length) return null;
  return (
    <View accessibilityLabel="Citações da resposta" style={{ gap: 8 }}>
      {total > 0 && (
        <Disclosure title="Citações para conferir" count={total} initiallyOpen={total <= OPEN_UP_TO}>
          {groups.map(group => (
            <View key={group.law?.id ?? 'outras'} style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, color: colors.foreground, fontSize: 13, fontWeight: '600' }}>{group.law?.label ?? 'Julgados e outras normas'}</Text>
                {group.law && <OpenLink label="texto integral" url={group.law.url} />}
              </View>
              {group.items.map(item => (
                <View key={item.id} style={{ gap: 2 }}>
                  <Text selectable style={{ color: colors.foreground, fontSize: 14, lineHeight: 20 }}>
                    {item.text}
                    {item.count > 1 && <Text style={{ color: colors.subtleForeground, fontSize: 13 }}> · {item.count}×</Text>}
                  </Text>
                  <Text style={{ color: item.status === 'contradicted' ? colors.destructive : colors.subtleForeground, fontSize: 13, lineHeight: 18 }}>{citationLabel(item)}</Text>
                  {item.href && <OpenLink label={item.law ? 'Ler o artigo' : item.source?.title || 'Abrir fonte'} url={item.href} />}
                </View>
              ))}
            </View>
          ))}
        </Disclosure>
      )}
      {confirmed > 0 && <Text style={{ color: colors.subtleForeground, fontSize: 12 }}>{confirmed === 1 ? '1 citação confere' : `${confirmed} citações conferem`} com as fontes consultadas nesta conversa.</Text>}
    </View>
  );
}

/** The pages a web search read, once each, behind one line. */
export function WebSources({ sources }: { sources: WebReference[] }) {
  const unique = useMemo(() => [...new Map(sources.map(source => [source.url, source])).values()], [sources]);
  if (!unique.length) return null;
  return (
    <Disclosure title="Fontes da pesquisa" count={unique.length} initiallyOpen={false}>
      {unique.map(source => <OpenLink key={source.url} label={source.title || source.url} url={source.url} />)}
    </Disclosure>
  );
}
