import { AdminCanvas } from '@/components/admin/admin-canvas';
import { officePage } from '@/components/lume/canvas-leaf';
import { redirect } from 'next/navigation';

/** A/B model evaluations moved from Suporte into Configurações → Avaliações A/B. */
function PlatformFeedbackHistoryPage() { return redirect('/app/admin/settings?secao=avaliacoes'); }

export default officePage('/app/admin/feedback/historico', PlatformFeedbackHistoryPage, AdminCanvas);
