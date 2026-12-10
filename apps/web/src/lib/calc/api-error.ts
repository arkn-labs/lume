import { ZodError } from 'zod';
import { apiError } from '@/lib/workspace-api';
import { CapabilityError } from '@/lib/capabilities/errors';
import { issueFields, issueSummary } from './issue-message';

export function calcApiError(error: unknown) {
  if (error instanceof ZodError) {
    const { fields, general } = issueFields(error.issues, /^input(\.|$)/);
    return Response.json({ error: issueSummary(general, fields), fields }, { status: 400 });
  }
  if (error instanceof CapabilityError && error.code === 'INVALID') {
    const field = /^([a-zA-Z][a-zA-Z0-9.]*)\s*:\s*(.+)$/.exec(error.message);
    // The sentence goes to the banner too: the field it names may sit in a closed section, or be a whole list.
    if (field) { const message = field[2].charAt(0).toUpperCase() + field[2].slice(1); return Response.json({ error: message, code: error.code, fields: { [field[1]]: message } }, { status: 400 }); }
  }
  return apiError(error);
}
