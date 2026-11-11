import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import { sourceHref } from '@k5/contracts/citations/labels';
import type { HumanReviewItem } from '@k5/contracts/documents/human-review';
import { isOpen, isReplied } from '@k5/contracts/documents/review-replies';
import { Markdown } from '@/components/markdown';
import { ActionResult, QuietButton, useAction } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { documentPassages, QUOTE_LIMIT, quoteFits, quoteOf, type Passage } from '@/lib/document-passages';
import { addComment, decideComment, editComment, listComments, removeComment, type ReviewComments } from '@/lib/documents';
import { useColors } from '@/lib/theme';

type Decision = HumanReviewItem['decision'];
const COMMENT_LIMIT = 2000;

/**
 * The document's comments, read again whenever the document's version changes. A change answered for another
 * version means the document moved on, so `stale` asks the screen to read it again.
 */
export function useDocumentComments(documentId: string, version: number | null, stale: () => void) {
  const [state, setState] = useState<ReviewComments | null>(null);
  const [error, setError] = useState('');
  const request = useRef(0);
  const load = useCallback(async () => {
    const mine = ++request.current;
    setError('');
    try {
      const next = await listComments(documentId);
      if (mine !== request.current) return;
      setState(next);
      if (version !== null && next.version !== version) stale();
    } catch (cause) {
      if (mine === request.current) setError(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar os comentários.');
    }
  }, [documentId, version, stale]);
  useEffect(() => { if (version !== null) void load(); }, [load, version]);
  const apply = useCallback((next: ReviewComments) => {
    request.current++;
    setState(next);
    if (version !== null && next.version !== version) stale();
  }, [version, stale]);
  const open = useMemo(() => state?.items.filter(isOpen) ?? [], [state]);
  return { state, open, error, load, apply };
}
export type DocumentCommentsState = ReturnType<typeof useDocumentComments>;

function Quote({ text }: { text: string }) {
  const colors = useColors();
  return <Text numberOfLines={3} style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20, borderLeftWidth: 2, borderLeftColor: colors.brand, paddingLeft: 8 }}>{text}</Text>;
}

function Card({ children, label }: { children: React.ReactNode; label: string }) {
  const colors = useColors();
  return <View accessibilityLabel={label} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, gap: 8, backgroundColor: colors.card }}>{children}</View>;
}

type CardProps = { item: HumanReviewItem; disabled: boolean; decide: (item: HumanReviewItem, decision: Decision, note: string) => Promise<boolean> };

/** The person's own comment: what they want changed in the passage, theirs to edit or delete. */
function OwnComment({ item, disabled, decide, edit, remove }: CardProps & { edit: (item: HumanReviewItem, body: string) => Promise<boolean>; remove: (item: HumanReviewItem) => void }) {
  const colors = useColors();
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(item.note);
  const sent = item.decision === 'needs_adjustment';
  async function save() { if (await edit(item, body.trim())) setEditing(false); }
  return (
    <Card label={`Seu comentário: ${item.note}`}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 15, fontWeight: '600' }}>Seu comentário</Text>
        {sent ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Enviado ao Lume</Text> : null}
      </View>
      {item.quote ? <Quote text={item.quote} /> : null}
      {editing ? <>
        <TextField label="Comentário" value={body} onChangeText={setBody} multiline maxLength={COMMENT_LIMIT} editable={!disabled} autoFocus style={{ minHeight: 88, paddingTop: 12, textAlignVertical: 'top' }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 16 }}>
          <QuietButton bare label="Cancelar" disabled={disabled} onPress={() => { setBody(item.note); setEditing(false); }} />
          <QuietButton bare label="Salvar" disabled={disabled || !body.trim() || body.trim() === item.note} onPress={() => void save()} />
        </View>
      </> : <>
        <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 21 }}>{item.note}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
          <QuietButton bare label="Resolver" disabled={disabled} onPress={() => void decide(item, 'confirmed', item.note)} />
          {!sent ? <QuietButton bare label="Editar" disabled={disabled} onPress={() => setEditing(true)} /> : null}
          <QuietButton bare label="Excluir" disabled={disabled} onPress={() => remove(item)} />
        </View>
      </>}
    </Card>
  );
}

/** A point the Lume or the citation check raised, which the person answers or resolves. */
function ReviewComment({ item, disabled, decide }: CardProps) {
  const colors = useColors();
  const [editing, setEditing] = useState(!item.note.trim());
  const [note, setNote] = useState(item.note);
  const [details, setDetails] = useState(false);
  const href = item.source?.url ? sourceHref(item.source.url) : null;
  const status = item.decision === 'needs_adjustment' ? 'Enviado ao Lume' : isReplied(item) ? 'Respondido' : null;
  async function reply() {
    const answer = note.trim();
    if (await decide(item, answer ? 'in_review' : 'pending', answer)) setEditing(!answer);
  }
  return (
    <Card label={item.label}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ flex: 1, color: colors.foreground, fontSize: 15, fontWeight: '600' }}>{item.label}</Text>
        {status ? <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>{status}</Text> : null}
      </View>
      {item.quote ? <Quote text={item.quote} /> : null}
      <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 21 }}>{item.automaticStatus}</Text>
      {item.excerpt ? <>
        <QuietButton bare label={details ? 'Ocultar detalhes' : 'Detalhes'} onPress={() => setDetails(value => !value)} />
        {details ? <Markdown text={item.excerpt} /> : null}
      </> : null}
      {item.source ? (href ? (
        <Pressable accessibilityRole="link" onPress={() => void WebBrowser.openBrowserAsync(href)} hitSlop={8} style={{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }}>
          <Text style={{ color: colors.brandInk, fontSize: 14, textDecorationLine: 'underline' }}>{item.source.title || 'Abrir fonte'}</Text>
        </Pressable>
      ) : <Text style={{ color: colors.mutedForeground, fontSize: 14 }}>{item.source.title}</Text>) : null}
      {editing ? <>
        <TextField label="Resposta ao comentário" placeholder="Responder: o que o Lume deve fazer aqui?" value={note} onChangeText={setNote} multiline maxLength={COMMENT_LIMIT}
          editable={!disabled} style={{ minHeight: 72, paddingTop: 12, textAlignVertical: 'top' }} />
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 16 }}>
          {item.note.trim() ? <QuietButton bare label="Cancelar" disabled={disabled} onPress={() => { setNote(item.note); setEditing(false); }} /> : null}
          <QuietButton bare label="Responder" disabled={disabled || note.trim() === item.note.trim()} onPress={() => void reply()} />
        </View>
      </> : (
        <View style={{ borderRadius: 8, backgroundColor: colors.muted, padding: 10, gap: 4 }}>
          <Text selectable style={{ color: colors.foreground, fontSize: 15, lineHeight: 21 }}>{item.note}</Text>
          {item.decision !== 'needs_adjustment' ? <QuietButton bare label="Editar resposta" disabled={disabled} onPress={() => setEditing(true)} /> : null}
        </View>
      )}
      <QuietButton bare label="Resolver" disabled={disabled} onPress={() => void decide(item, 'confirmed', item.note)} />
    </Card>
  );
}

/** "Comentar um trecho": the person picks a line of the text, may narrow it, and writes what should change. */
function NewComment({ passages, busy, back, send }: { passages: Passage[]; busy: boolean; back: () => void; send: (quote: string, body: string) => Promise<boolean> }) {
  const colors = useColors();
  const [passage, setPassage] = useState<Passage | null>(null);
  const [quote, setQuote] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  async function submit() {
    if (!passage) return;
    if (!quoteFits(quote, passage.text)) return setError('O trecho precisa ser um pedaço da linha escolhida.');
    setError('');
    if (await send(quote.trim(), body.trim())) back();
  }
  if (!passage) {
    return (
      <View style={{ gap: 8 }}>
        <Text style={{ color: colors.foreground, fontSize: 16 }}>Toque no trecho que você quer comentar.</Text>
        <QuietButton bare label="Cancelar" onPress={back} />
        {passages.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15 }}>Este documento ainda não tem texto para comentar.</Text> : null}
        {passages.map(item => (
          <Pressable key={item.key} accessibilityRole="button" accessibilityLabel={`Comentar: ${item.text}`} onPress={() => { setPassage(item); setQuote(quoteOf(item.text)); }}
            style={({ pressed }) => ({ borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 12, backgroundColor: pressed ? colors.accent : colors.card })}>
            <Text numberOfLines={4} style={{ color: colors.foreground, fontSize: 15, lineHeight: 21 }}>{item.text}</Text>
          </Pressable>
        ))}
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <TextField label="Trecho" value={quote} onChangeText={setQuote} multiline maxLength={QUOTE_LIMIT} editable={!busy} style={{ minHeight: 72, paddingTop: 12, textAlignVertical: 'top' }} />
      <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Você pode encurtar o trecho; ele precisa continuar igual ao texto.</Text>
      <TextField label="Comentário" placeholder="O que deve mudar neste trecho?" value={body} onChangeText={setBody} multiline maxLength={COMMENT_LIMIT} editable={!busy} autoFocus
        style={{ minHeight: 88, paddingTop: 12, textAlignVertical: 'top' }} />
      {error ? <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text> : null}
      <PrimaryButton label="Comentar" busyLabel="Comentando…" busy={busy} disabled={!quote.trim() || !body.trim()} onPress={() => void submit()} />
      <QuietButton label="Escolher outro trecho" disabled={busy} onPress={() => setPassage(null)} />
    </View>
  );
}

/** The comments under the text, as the web's column: the open ones as cards, the resolved ones folded below. */
export function DocumentComments({ documentId, content, comments }: { documentId: string; content: string; comments: DocumentCommentsState }) {
  const colors = useColors();
  const action = useAction();
  const [adding, setAdding] = useState(false);
  const [showResolved, setShowResolved] = useState(false);
  const passages = useMemo(() => documentPassages(content), [content]);
  const { state, open, error, load, apply } = comments;

  const change = useCallback((work: () => Promise<ReviewComments>) => action.run(async () => { apply(await work()); }), [action, apply]);
  const decide = useCallback((item: HumanReviewItem, decision: Decision, note: string) =>
    state ? change(() => decideComment(documentId, state.version, item, decision, note)) : Promise.resolve(false), [change, documentId, state]);
  const edit = useCallback((item: HumanReviewItem, body: string) => change(() => editComment(documentId, item.commentId ?? '', body)), [change, documentId]);
  const remove = useCallback((item: HumanReviewItem) => {
    Alert.alert('Excluir comentário?', 'O comentário sai do documento e não pode ser recuperado.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Excluir', style: 'destructive', onPress: () => void change(() => removeComment(documentId, item.commentId ?? '')) },
    ]);
  }, [change, documentId]);
  const send = useCallback((quote: string, body: string) => change(() => addComment(documentId, quote, body)), [change, documentId]);

  if (adding) return <NewComment passages={passages} busy={action.pending} back={() => setAdding(false)} send={send} />;
  if (!state) {
    return error ? (
      <View style={{ gap: 12 }}>
        <Text accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ color: colors.destructive, fontSize: 14 }}>{error}</Text>
        <QuietButton label="Tentar novamente" onPress={() => void load()} />
      </View>
    ) : <Text accessibilityRole="progressbar" style={{ color: colors.mutedForeground, fontSize: 15 }}>Carregando comentários…</Text>;
  }

  const resolved = state.items.filter(item => !isOpen(item));
  const disabled = action.pending;
  return (
    <View style={{ gap: 12 }}>
      <QuietButton label="Comentar um trecho" disabled={disabled} onPress={() => setAdding(true)} />
      <ActionResult error={action.error || error} notice="" />
      {open.length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 15, lineHeight: 21 }}>
        Nenhum comentário aberto. Comente um trecho do texto. O Lume também comenta aqui os pontos que pedem conferência e as citações que a fonte não sustenta.
      </Text> : null}
      {open.map(item => item.origin === 'person'
        ? <OwnComment key={`${item.key}-${item.revision}`} item={item} disabled={disabled} decide={decide} edit={edit} remove={remove} />
        : <ReviewComment key={`${item.key}-${item.revision}`} item={item} disabled={disabled} decide={decide} />)}
      {resolved.length > 0 ? <>
        <QuietButton bare label={`${showResolved ? 'Ocultar' : 'Ver'} resolvidos (${resolved.length})`} onPress={() => setShowResolved(value => !value)} />
        {showResolved ? resolved.map(item => (
          <View key={item.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 10 }}>
            <Text style={{ flex: 1, color: colors.mutedForeground, fontSize: 14 }}>{item.origin === 'person' ? item.note : item.label}</Text>
            <QuietButton bare label="Reabrir" disabled={disabled}
              onPress={() => void decide(item, item.origin !== 'person' && item.note.trim() ? 'in_review' : 'pending', item.note)} />
          </View>
        )) : null}
      </> : null}
      <Text style={{ color: colors.mutedForeground, fontSize: 13, lineHeight: 19 }}>
        Para o Lume ajustar o texto pelos comentários, use “Enviar ao Lume” no documento, na web.
      </Text>
    </View>
  );
}
