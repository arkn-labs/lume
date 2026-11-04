import { apiError, apiPersonalWorkspace, limitedJson } from '@/lib/workspace-api';
import { nativePushDeviceInput, registerNativePushDevice } from '@/lib/application/notifications-service';
import { noStore } from '@/lib/notifications/repository';
import { workspaceContext } from '@/lib/application/context';

/**
 * Registers a phone of the native app for push. Removal goes through /api/notifications/subscriptions/:id,
 * as for a browser, and signing out revokes every device of the account.
 */
export async function POST(request: Request) {
  try {
    const workspace = await apiPersonalWorkspace(request, true);
    const input = nativePushDeviceInput.parse(await limitedJson(request, 10_000));
    return noStore(Response.json(await registerNativePushDevice(workspaceContext(workspace), input)));
  } catch (error) { return noStore(apiError(error)); }
}
