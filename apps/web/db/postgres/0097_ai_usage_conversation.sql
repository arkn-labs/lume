-- The composer reads a conversation's calculated usage every few seconds (conversationCredits).
CREATE INDEX ai_usage_conversation ON ai_usage(office_id,user_id,conversation_id) WHERE conversation_id IS NOT NULL;
