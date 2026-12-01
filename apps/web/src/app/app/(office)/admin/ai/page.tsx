import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { redirect } from 'next/navigation';

/** AI models and connections now live in Configurações → IA e conexões. */
function PlatformAiPage() { return redirect('/app/admin/settings'); }

export default officePage('/app/admin/ai', PlatformAiPage, AdminCanvas);
