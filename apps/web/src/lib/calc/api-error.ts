import { ZodError } from 'zod';
import { apiError } from '@/lib/workspace-api';
import { CapabilityError } from '@/lib/capabilities/errors';

export function calcApiError(error: unknown) {
  if (error instanceof ZodError) return Response.json({ error: error.issues[0]?.code === 'custom' ? error.issues[0].message : 'Confira os campos indicados.', fields: Object.fromEntries(error.issues.map(issue => [issue.path.join('.').replace(/^input\./, ''), issue.code === 'custom' ? issue.message : 'Confira este campo.'])) }, { status: 400 });
  if (error instanceof CapabilityError && error.code === 'INVALID') {
    const field = /^([a-zA-Z][a-zA-Z0-9.]*)\s*:\s*(.+)$/.exec(error.message);
    if (field) return Response.json({ error: 'Confira os campos indicados.', code: error.code, fields: { [field[1]]: field[2] } }, { status: 400 });
  }
  return apiError(error);
}
