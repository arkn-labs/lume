/** A new request's conversation, while the server creates it: each new request on screen has its own. */
export type DraftConversation = Promise<string>;

export type FirstMessageSteps = {
  /** The draft the screen shows by the time the conversation exists, or null once another conversation is open. */
  onScreen: () => DraftConversation | null;
  open: (conversationId: string) => void;
  sendAway: (conversationId: string) => Promise<void>;
};

/**
 * Opens the new conversation only while its draft is still on screen. When the person chose another
 * conversation or another new request meanwhile, the screen stays on that choice and the message still goes
 * to the conversation created for it, which then shows in the recent ones.
 */
export async function settleFirstMessage(draft: DraftConversation, steps: FirstMessageSteps) {
  const conversationId = await draft;
  if (steps.onScreen() === draft) {
    steps.open(conversationId);
    return 'opened' as const;
  }
  await steps.sendAway(conversationId);
  return 'sent-away' as const;
}
