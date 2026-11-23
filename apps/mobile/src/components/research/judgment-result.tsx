import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '@/components/text';
import { copyResearchEmenta, decisionTypeLabels } from '@k5/contracts/research/display';
import type { DocumentFit, ResearchQuestion, ResearchResult } from '@k5/contracts/research/jurisprudence';
import { QuietButton } from '@/components/portal/portal-kit';
import { useColors } from '@/lib/theme';

const stances = { supports: 'apoia', opposes: 'contraria', mixed: 'mista', unrelated: 'não enfrenta', insufficient: 'indeterminada', not_requested: 'não solicitada' } as const;

/** The snippet with the search's terms marked, as the web's <mark>. */
function Snippet({ result }: { result: ResearchResult }) {
  const colors = useColors();
  const snippet = result.snapshot?.snippet;
  if (!snippet) return <Text numberOfLines={3} style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>{result.ementa}</Text>;
  const parts: { text: string; marked: boolean }[] = [];
  let offset = 0;
  for (const span of snippet.highlights) {
    parts.push({ text: snippet.text.slice(offset, span.utf16Start), marked: false }, { text: snippet.text.slice(span.utf16Start, span.utf16End), marked: true });
    offset = span.utf16End;
  }
  parts.push({ text: snippet.text.slice(offset), marked: false });
  return (
    <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>
      {parts.map((part, index) => (part.marked ? <Text key={index} style={{ color: colors.foreground, backgroundColor: colors.accent }}>{part.text}</Text> : part.text))}
    </Text>
  );
}

function FitSummary({ fit }: { fit: DocumentFit | undefined }) {
  const colors = useColors();
  const small = { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 } as const;
  if (fit?.kind === 'assessed') {
    return <View style={{ gap: 2 }}>
      <Text style={small}>{fit.reasons.join(' ')}</Text>
      <Text style={small}>Posição sobre esta tese: {stances[fit.stance]}.</Text>
      {fit.limitations.map((text, index) => <Text key={index} style={small}>{text}</Text>)}
    </View>;
  }
  const why = fit?.kind === 'failed' ? fit.reason === 'budget_exceeded' ? ' por limite do orçamento.' : ' porque a comparação ficou indisponível.'
    : fit?.kind === 'not_assessed' && fit.reason === 'shadow' ? ' aplicada, em modo de observação.' : '.';
  return <Text style={small}>Resultados recuperados, sem análise de pertinência{why}</Text>;
}

const basis = (result: ResearchResult) => (!result.snapshot ? 'Histórico legado sem snapshot completo; confira a versão atual no leitor.'
  : result.snapshot.coverage === 'ementa' ? 'Base: ementa da versão fixada.'
    : result.snapshot.coverage === 'full_text_excerpt' ? 'Base: trecho do inteiro teor da versão fixada.' : 'Base: metadados.');

/** A found judgment, as the web's row: the title opens the reader on the version this search pinned. */
export function JudgmentResult({ result, searchId, questions }: { result: ResearchResult; searchId: string; questions: ResearchQuestion[] }) {
  const colors = useColors();
  const [copy, setCopy] = useState('');
  const small = { color: colors.mutedForeground, fontSize: 12, lineHeight: 17 } as const;
  if (result.availability) {
    return <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 2 }}>
      <Text style={{ color: colors.foreground, fontSize: 15 }}>Julgado indisponível</Text>
      <Text style={small}>{result.availability.reason}</Text>
    </View>;
  }
  const meta = [result.tribunal, decisionTypeLabels[result.decisionType ?? 'unknown'], result.caseNumber, result.decisionDate ? `Julgamento em ${result.decisionDate}` : null].filter(Boolean).join(' · ');
  const wording = (id: string) => questions.find(question => question.id === id)?.wording;
  const open = () => router.push({ pathname: '/julgado/[id]', params: { id: result.id, busca: searchId } });
  async function copyEmenta() {
    if (!result.snapshot) return;
    try {
      await Clipboard.setStringAsync(copyResearchEmenta(result.snapshot));
      setCopy('Ementa e citação da mesma versão copiadas.');
    } catch {
      setCopy('Não foi possível copiar. Abra o leitor e selecione o texto.');
    }
  }
  return (
    <View style={{ paddingVertical: 12, gap: 6 }}>
      <Pressable accessibilityRole="link" accessibilityLabel={`${result.title}, ${meta}`} accessibilityHint="Abre o leitor do julgado" onPress={open}
        style={({ pressed }) => ({ paddingHorizontal: 16, paddingVertical: 4, gap: 4, backgroundColor: pressed ? colors.accent : 'transparent' })}>
        <Text style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{result.title}</Text>
        <Text style={small}>{meta}</Text>
      </Pressable>
      <View style={{ paddingHorizontal: 16, gap: 6 }}>
        {result.questionIds?.map(id => <Text key={id} style={small}>Questão: {wording(id) ?? 'Questão da revisão'}</Text>)}
        <Snippet result={result} />
        <Text style={small}>{basis(result)}</Text>
        {result.snapshot?.identity !== 'consistent' ? <Text style={small}>Identidade pendente de conferência.</Text> : null}
        {result.comparisons?.length
          ? result.comparisons.map(comparison => <View key={comparison.questionId} style={{ gap: 2 }}>
            <Text style={small}>Comparação da questão: {wording(comparison.questionId) ?? comparison.questionId}</Text>
            <FitSummary fit={comparison.fit} />
          </View>)
          : <FitSummary fit={result.fit} />}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          {result.snapshot?.ementa ? <QuietButton bare label="Copiar ementa com citação" onPress={() => void copyEmenta()} /> : null}
          {result.sourceUrl?.startsWith('https://') ? <QuietButton bare label="Fonte oficial" accessibilityLabel="Fonte oficial, abre no navegador" onPress={() => void WebBrowser.openBrowserAsync(result.sourceUrl!)} /> : null}
        </View>
        {copy ? <Text accessibilityLiveRegion="polite" style={small}>{copy}</Text> : null}
      </View>
    </View>
  );
}
