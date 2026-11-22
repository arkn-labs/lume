ALTER TABLE sign_signer
  ADD COLUMN access_token_nonce UUID,
  ADD COLUMN notified_at TIMESTAMPTZ,
  ADD COLUMN last_reminded_at TIMESTAMPTZ,
  ADD COLUMN reminder_count INTEGER NOT NULL DEFAULT 0 CHECK (reminder_count BETWEEN 0 AND 3),
  ADD COLUMN expiry_notice_at TIMESTAMPTZ,
  ADD COLUMN notice_retry_at TIMESTAMPTZ;

ALTER TABLE sign_download_token ADD COLUMN notice_claimed_at TIMESTAMPTZ, ADD COLUMN notice_retry_at TIMESTAMPTZ;
CREATE UNIQUE INDEX sign_download_signer ON sign_download_token (office_id, envelope_id, signer_id) WHERE signer_id IS NOT NULL;
CREATE UNIQUE INDEX sign_download_copy ON sign_download_token (office_id, envelope_id, copy_recipient_id) WHERE copy_recipient_id IS NOT NULL;
CREATE INDEX sign_download_notice_due ON sign_download_token (expires_at) WHERE notice_claimed_at IS NULL AND revoked_at IS NULL;

ALTER TABLE sign_envelope ADD COLUMN portal_completion_notice_at TIMESTAMPTZ, ADD COLUMN portal_completion_retry_at TIMESTAMPTZ;
UPDATE sign_envelope SET portal_completion_notice_at = completed_at
WHERE status = 'completed' AND portal_access_id IS NOT NULL;

-- O envio anterior já tentava avisar o signatário do portal.
UPDATE sign_signer s SET notified_at = e.sent_at, status = 'notified'
FROM sign_envelope e
WHERE e.office_id = s.office_id AND e.id = s.envelope_id AND s.portal_access_id IS NOT NULL
  AND s.status = 'pending' AND e.status IN ('sent', 'in_progress')
  AND EXISTS (SELECT 1 FROM client_portal_access a
    WHERE a.office_id = e.office_id AND a.client_id = e.client_id AND a.id = s.portal_access_id
      AND lower(a.email) = s.email AND a.revoked_at IS NULL AND a.accepted_at <= e.sent_at);

CREATE INDEX sign_portal_completion_notice_due ON sign_envelope (completed_at)
  WHERE status = 'completed' AND portal_access_id IS NOT NULL AND portal_completion_notice_at IS NULL;

CREATE INDEX sign_rate_limit_cleanup ON "rateLimit" ("lastRequest") WHERE "key" LIKE 'sign:%';
