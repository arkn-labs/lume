import type { UIMessage } from 'ai';
import { useMemo } from 'react';
import { View } from 'react-native';
import { Text } from '@/components/text';
import { tokens } from '@k5/design-tokens';
import type { ApprovalDecision } from '@k5/contracts/chat-approval-state';
import { buildPlan, type PlanPart } from '@k5/contracts/chat-plan';
import { THINKING } from '@k5/contracts/chat-status';
import { chatMentionSchema, type ChatMention } from '@k5/contracts/chat-mention-contract';
import { mentionsOutsideText, splitMentions } from '@k5/contracts/chat-mention-text';
import { Markdown } from '@/components/markdown';
import { useColors } from '@/lib/theme';
import type { CitationItem } from '@k5/contracts/citations/types';
import { citationMarkdown, webReference } from '@k5/contracts/citations/web-references';
import { AnswerActions } from './answer-actions';
import { ApprovalCard, type ApprovalData } from './approval-card';
import { CitationsList, WebSources } from './citations';
import { TurnSteps } from './turn-steps';

type Props = {
  message: UIMessage;
  conversationId: string;
  /** The status line of the turn in progress ("Consultando o Cofre…"), only for the newest answer while it runs. */
  working?: string | null;
  onApprovalDecided: (approvalId: string, decision: ApprovalDecision) => void;
  /** Asks the Lume for a new answer to the same question; given only to the newest answer, once it has ended. */
  onRegenerate?: () => void;
};

function UserMessage({ message }: { message: UIMessage }) {
  const colors = useColors();
  const text = message.parts.flatMap(part => (part.type === 'text' ? [part.text] : [])).join('');
  const files = message.parts.flatMap(part => (part.type === 'data-attachment' && part.data && typeof part.data === 'object' && 'name' in part.data ? [String(part.data.name)] : []));
  const mentions = message.parts.flatMap(part => {
    const parsed = part.type === 'data-mention' ? chatMentionSchema.safeParse(part.data) : null;
    return parsed?.success ? [parsed.data] : [];
  });
  // A mention whose "@Nome" the person erased still went with the message, so it shows apart.
  const loose = mentionsOutsideText(text, mentions);
  const chips = [
    ...files.map(name => ({ text: `📎 ${name}`, spoken: `Anexo: ${name}` })),
    ...loose.map((item: ChatMention) => ({ text: `@${item.label}`, spoken: `Menção: ${item.label}` })),
  ];
  if (!text && !chips.length) return null;
  return (
    <View style={{ alignSelf: 'flex-end', maxWidth: '85%', gap: 6, alignItems: 'flex-end' }}>
      {chips.map((chip, index) => (
        <View key={index} accessibilityLabel={chip.spoken} style={{ borderRadius: tokens.radii.md, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 12, paddingVertical: 8 }}>
          <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 14 }}>{chip.text}</Text>
        </View>
      ))}
      {text ? (
        <View style={{ borderRadius: tokens.radii.lg, paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.secondary }}>
          <Text selectable style={{ color: colors.secondaryForeground, fontSize: 16, lineHeight: 22 }}>
            {splitMentions(text, mentions).map((segment, index) => (
              segment.mention ? <Text key={index} style={{ color: colors.brandInk, fontWeight: '600' }}>{segment.text}</Text> : segment.text
            ))}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The Lume's answer, as on the web: what the turn did above, then the text and the confirmations in order. */
function AssistantMessage({ message, conversationId, working = null, onApprovalDecided, onRegenerate }: Props) {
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
  // What "Copiar resposta" copies: the answer as written, in Markdown, as the web's button.
  const answer = useMemo(() => message.parts.flatMap(part => (part.type === 'text' && part.text ? [part.text] : [])).join('\n\n'), [message.parts]);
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
      {!running && answer ? <AnswerActions text={answer} onRegenerate={onRegenerate} /> : null}
    </View>
  );
}

export function MessageBubble(props: Props) {
  return props.message.role === 'user' ? <UserMessage message={props.message} /> : <AssistantMessage {...props} />;
}
