import { officePage } from '@/components/lume/canvas-leaf';
import { redirect } from 'next/navigation';

// The address before the product was called Justisia; links saved by people still open the page.
function FormerSettingsPage() {
  return redirect('/app/profile/justisia');
}

export default officePage('/app/profile/lume', FormerSettingsPage);
