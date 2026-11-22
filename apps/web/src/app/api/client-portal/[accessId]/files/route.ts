import { apiError, limitedFormData, ApiError } from '@/lib/workspace-api';
import { apiClientPortal } from '@/lib/client-portal/http';
import { uploadClientFile } from '@/lib/client-portal/service';
import { uploadClientFileForm } from '@/lib/client-portal/contracts';
import { auditRequestFrom } from '@/lib/office-audit/request';
export async function POST(request: Request, { params }: { params: Promise<{ accessId: string }> }) {
  try {
    const context = await apiClientPortal(request, true);
    const form = await limitedFormData(request, 20_064_000);
    const file = form.get('file'); if (!(file instanceof File)) throw new ApiError(400, 'Escolha um arquivo.');
    const input = uploadClientFileForm.parse({ idempotencyKey: form.get('idempotencyKey'),
      installmentId: form.get('installmentId'), taskId: form.get('taskId'), itemId: form.get('itemId') });
    return Response.json(await uploadClientFile(context, (await params).accessId, file, input.idempotencyKey,
      input.installmentId, input.taskId, input.itemId, auditRequestFrom(request.headers)), { status: 201 });
  } catch (error) { return apiError(error); }
}
