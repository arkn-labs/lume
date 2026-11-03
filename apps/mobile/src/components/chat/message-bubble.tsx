import type { UIMessage } from 'ai';
import { useMemo } from 'react';
import { Text, View } from 'react-native';
import { tokens } from '@k5/design-tokens';
import type { ApprovalDecision } from '@k5/contracts/chat-approval-state';
import { buildPlan, type PlanPart } from '@k5/contracts/chat-plan';
import { THINKING } from '@k5/contracts/chat-status';
import { Markdown } from '@/components/markdown';
import { useColors } from '@/lib/theme';
import type { CitationItem } from '@k5/contracts/citations/types';
import { citationMarkdown, webReference } from '@k5/contracts/citations/web-references';
import { ApprovalCard, type ApprovalData } from './approval-card';
import { CitationsList, WebSources } from './citations';
import { TurnSteps } from './turn-steps';

type Props = {
  message: UIMessage;
  conversationId: string;
  /** The status line of the turn in progress ("Consultando o Cofre…"), only for the newest answer while it runs. */
  working?: string | null;
  onApprovalDecided: (approvalId: string, decision: ApprovalDecision) => void;
};

function UserMessage({ message }: { message: UIMessage }) {
  const colors = useColors();
  const text = message.parts.flatMap(part => (part.type === 'text' ? [part.text] : [])).join('');
  const files = message.parts.flatMap(part => (part.type === 'data-attachment' && part.data && typeof part.data === 'object' && 'name' in part.data ? [String(part.data.name)] : []));
  if (!text && !files.length) return null;
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '85%', gap: 6, alignItems: 'flex-end' }}>
      {files.map((name, index) => (
        <View key={index} accessibilityLabel={`Anexo: ${name}`} style={{ borderRadius: tokens.radii.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 14 }}>📎 {name}</Text>
        </View>
      ))}
      {text ? (
        <View style={{ borderRadius: tokens.radii.lg, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.secondary }}>
          <Text selectable style={{ color: colors.secondaryForeground, fontSize: 16, lineHeight: 22 }}>{text}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** The Lume's answer, as on the web: what the turn did above, then the text and the confirmations in order. */
function AssistantMessage({ message, conversationId, working = null, onApprovalDecided }: Props) {
  const colors = useColors();
  const running = working !== null;
  const label = running ? working || THINKING : null;
  const parts = useMemo<PlanPart[]>(() => message.parts.flatMap(part => (part.type.startsWith('data-') && 'data' in part ? [{ name: part.type.slice(5), data: part.data }] : [])), [message.parts]);
  const plan = useMemo(() => buildPlan(parts, { running: label }), [parts, label]);
  const stepRunning = plan.steps.some(step => step.state === 'running' && step.id !== 'running');
  const lastText = message.parts.findLastIndex(part => part.type === 'text');
  // The web sources of the search, which turn the answer's source markers into "Fonte 1" links.
  const sources = useMemo(() => parts.flatMap(part => {
    if (part.name !== 'web-sources') return [];
    const parsed = webReference.array().safeParse(part.data && typeof part.data === 'object' && 'sources' in part.data ? part.data.sources : []);
    return parsed.success ? parsed.data : [];
  }), [parts]);
  return (
    <View style={{ gap: 12 }}>
      <TurnSteps plan={plan} running={running} />
      {message.parts.map((part, index) => {
        if (part.type === 'text') return part.text ? <Markdown key={index} text={citationMarkdown(part.text, sources)} streaming={running && index === lastText} /> : null;
        if (!part.type.startsWith('data-') || !('data' in part) || !part.data || typeof part.data !== 'object') return null;
        if (part.type === 'data-approval' && 'approvalId' in part.data) {
          return <ApprovalCard key={index} data={part.data as ApprovalData} conversationId={conversationId} onDecided={onApprovalDecided} />;
        }
        if (part.type === 'data-citations' && 'items' in part.data && Array.isArray(part.data.items)) return <CitationsList key={index} items={part.data.items as CitationItem[]} />;
        return null;
      })}
      {sources.length > 0 && <WebSources sources={sources} />}
      {label && !stepRunning && <Text accessibilityLiveRegion="polite" style={{ color: colors.mutedForeground, fontSize: 14 }}>{label}</Text>}
    </View>
  );
}

export function MessageBubble(props: Props) {
  return props.message.role === 'user' ? <UserMessage message={props.message} /> : <AssistantMessage {...props} />;
}
