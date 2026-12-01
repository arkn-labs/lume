import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { redirect } from 'next/navigation';

/** Credential rotation now lives in Configurações → Credenciais. */
function CredentialsPage() { return redirect('/app/admin/settings?secao=credenciais'); }

export default officePage('/app/admin/credentials', CredentialsPage, AdminCanvas);
