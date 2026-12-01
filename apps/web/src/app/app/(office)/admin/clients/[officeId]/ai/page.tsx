import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { redirect } from 'next/navigation';

/** AI is configured once for the platform in Configurações → IA e conexões. */
function ClientAiPage() { return redirect('/app/admin/settings'); }

export default officePage('/app/admin/clients/[officeId]/ai', ClientAiPage, AdminCanvas);
