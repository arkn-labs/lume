import { DefaultChatTransport, generateId, type UIMessage } from 'ai';
import { attachmentPart, type ChatAttachment } from '@k5/contracts/chat-attachment-contract';
import { chatMentionSchema, mentionPart, type ChatMention } from '@k5/contracts/chat-mention-contract';
import { fetch as expoFetch } from 'expo/fetch';
import { sessionEnded, sessionHeaders } from './api';
import { readPermissionMode } from './permission-mode';
import { SERVER_URL } from './config';
import { USAGE_LIMIT_STATUS, appUsageMessage } from './usage-limit';

/** The case a conversation is about: every message sends it, as the web does while the case is open. */
export type ChatCase = { id: string; name: string };

/** What the person sends: the text, the files already uploaded and what the text mentions with "@". */
export type Outgoing = { text: string; attachments: readonly ChatAttachment[]; mentions: readonly ChatMention[] };

/** The person's message as the web shows it: the text, then each file and each mention as a part. */
export function userMessage({ text, attachments, mentions }: Outgoing) {
  return { role: 'user' as const, parts: [{ type: 'text' as const, text }, ...attachments.map(attachmentPart), ...mentions.map(mentionPart)] };
}

/** The mentions a message carries, which the server checks again before the Lume reads them. */
function mentionsOf(message: UIMessage | undefined): ChatMention[] {
  return message?.parts.flatMap(part => {
    if (part.type !== 'data-mention') return [];
    const parsed = chatMentionSchema.safeParse(part.data);
    return parsed.success ? [parsed.data] : [];
  }) ?? [];
}

/** What a reconnection needs: the newest message shown, and whether the last one found no turn running (204). */
export type StreamLink = { shows: (messageId: string) => void; reset: () => void; noRunningTurn: () => boolean };

/**
 * Talks to the same chat API as the web. React Native's fetch cannot stream a body, so the transport uses
 * expo/fetch, with the session cookie and the app's origin on every request.
 */
export function createChatTransport(conversationId: string, lastMessageId = '', caseId?: string) {
  let last = lastMessageId;
  let noRunningTurn = false;
  const link: StreamLink = { shows: id => { last = id; }, reset: () => { noRunningTurn = false; }, noRunningTurn: () => noRunningTurn };
  const path = encodeURIComponent(conversationId);
  const transport = new DefaultChatTransport<UIMessage>({
    api: `${SERVER_URL}/api/chat`,
    prepareReconnectToStreamRequest: () => ({ api: `${SERVER_URL}/api/chat/${path}/stream?last=${encodeURIComponent(last)}` }),
    prepareSendMessagesRequest: ({ messages, trigger, messageId }) => {
      const message = messages.findLast(item => item.role === 'user');
      const mentions = mentionsOf(message);
      const attachmentIds = message?.parts.flatMap(part => (part.type === 'data-attachment' && part.data && typeof part.data === 'object' && 'id' in part.data ? [String(part.data.id)] : [])) ?? [];
      return {
        body: {
          conversationId,
          message,
          trigger,
          messageId,
          documentIds: [],
          researchReferenceIds: [],
          attachmentIds,
          ...(mentions.length ? { mentions } : {}),
          ...(caseId ? { caseId } : {}),
          permissionMode: readPermissionMode(),
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        },
      };
    },
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const headers = { ...Object.fromEntries(new Headers(init?.headers).entries()), ...await sessionHeaders() };
      const response = await expoFetch(url, { method: init?.method, body: init?.body as string | undefined, signal: init?.signal ?? undefined, headers, credentials: 'omit' });
      if (response.status === 401) void sessionEnded();
      if (url.includes('/stream?')) noRunningTurn = response.status === 204;
      if (response.status === USAGE_LIMIT_STATUS) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        return new Response(JSON.stringify({ error: appUsageMessage(body?.error) }), { status: USAGE_LIMIT_STATUS, headers: { 'content-type': 'application/json' } });
      }
      return response as unknown as Response;
    }) as typeof fetch,
  });
  return { transport, link };
}

/**
 * Sends a first message no screen shows: the server stores it and runs the turn on its own, so the answer
 * is not read here and waits in the conversation.
 */
export async function sendAway(conversationId: string, message: Outgoing, caseId?: string) {
  const { transport } = createChatTransport(conversationId, '', caseId);
  const answer = await transport.sendMessages({ trigger: 'submit-message', chatId: conversationId, messageId: undefined, messages: [{ id: generateId(), ...userMessage(message) }], abortSignal: undefined });
  await answer.cancel();
}
