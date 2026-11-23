import { View } from 'react-native';
import { Text } from '@/components/text';
import {
  assessmentAdequacyLabels, assessmentConfidenceText, assessmentScoreLabels, assessmentStanceLabels, researchAssessmentStatusCopy,
} from '@k5/contracts/research/case-references';
import type { Assessment } from '@/lib/research';
import { useColors } from '@/lib/theme';

const dimensions = [['legal', 'Pertinência jurídica'], ['factual', 'Semelhança factual'], ['procedural', 'Contexto processual']] as const;
const MAX_SCORE = 4;

/** A comparison of the case with the judgment, as the web's AssessmentView: its state, then each dimension's score. */
export function AssessmentView({ assessment, hasThesis }: { assessment: Assessment; hasThesis: boolean }) {
  const colors = useColors();
  const { status, result } = assessment;
  const muted = { color: colors.mutedForeground, fontSize: 14, lineHeight: 20 } as const;
  const line = { color: colors.foreground, fontSize: 14, lineHeight: 20 } as const;
  return (
    <View accessibilityLiveRegion="polite" style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
      <Text style={line}>{researchAssessmentStatusCopy[status]}</Text>
      {!assessment.current && status !== 'stale' ? <Text style={muted}>Os dados do caso ou do material mudaram. Avalie novamente.</Text> : null}
      {result ? <>
        {dimensions.map(([key, label]) => {
          const answer = result.answers[key];
          const value = answer?.type === 'score'
            ? `${answer.score.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}/4 · Critério mais próximo: ${assessmentScoreLabels[key][Math.max(0, Math.min(MAX_SCORE, Math.round(answer.score)))]} · ${assessmentConfidenceText(answer.confidence)}`
            : 'Não avaliado';
          return <Text key={key} style={line}><Text style={muted}>{label}: </Text>{value}</Text>;
        })}
        <Text style={line}><Text style={muted}>Relação com a tese: </Text>{hasThesis && result.answers.stance?.type === 'choice'
          ? `${assessmentStanceLabels[result.answers.stance.choice] ?? 'Informação insuficiente'} · ${assessmentConfidenceText(result.answers.stance.confidence)}` : 'Não avaliado'}</Text>
        <Text style={line}><Text style={muted}>Evidência para comparação: </Text>{result.answers.adequacy?.type === 'choice'
          ? `${assessmentAdequacyLabels[result.answers.adequacy.choice] ?? 'Não avaliada'} · ${assessmentConfidenceText(result.answers.adequacy.confidence)}` : 'Não avaliada'}</Text>
        <Text style={muted}>Trechos considerados: {result.coverage.caseChunksUsed} do caso e {result.coverage.materialChunksUsed} do julgado{result.coverage.partial ? '. A cobertura foi parcial.' : '.'}</Text>
      </> : null}
    </View>
  );
}
