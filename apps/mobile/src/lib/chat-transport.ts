import { DefaultChatTransport, type UIMessage } from 'ai';
import { fetch as expoFetch } from 'expo/fetch';
import { sessionEnded, sessionHeaders } from './api';
import { SERVER_URL } from './config';

/**
 * Talks to the same chat API as the web. React Native's fetch cannot stream a body, so the transport uses
 * expo/fetch, with the session cookie and the app's origin on every request.
 */
export function createChatTransport(conversationId: string) {
  return new DefaultChatTransport<UIMessage>({
    api: `${SERVER_URL}/api/chat`,
    prepareSendMessagesRequest: ({ messages, trigger, messageId }) => ({
      body: {
        conversationId,
        message: messages.findLast(message => message.role === 'user'),
        trigger,
        messageId,
        documentIds: [],
        researchReferenceIds: [],
        attachmentIds: [],
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    }),
    fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      const headers = { ...Object.fromEntries(new Headers(init?.headers).entries()), ...await sessionHeaders() };
      const response = await expoFetch(url, { method: init?.method, body: init?.body as string | undefined, signal: init?.signal ?? undefined, headers, credentials: 'omit' });
      if (response.status === 401) void sessionEnded();
      return response as unknown as Response;
    }) as typeof fetch,
  });
}
