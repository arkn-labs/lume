import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { redirect } from 'next/navigation';

/** TypeSafe now lives in Configurações → TypeSafe. */
function PlatformTypesafePage() { return redirect('/app/admin/settings?secao=typesafe'); }

export default officePage('/app/admin/typesafe', PlatformTypesafePage, AdminCanvas);
