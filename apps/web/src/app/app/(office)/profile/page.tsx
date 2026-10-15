import { officePage } from '@/components/lume/canvas-leaf';
import { requireWorkspace } from '@/lib/session';
import { ownProfile } from '@/lib/profile';
import { ProfilePage } from '@/components/profile/profile-page';
import { openDeletionRequest } from '@/lib/office-deletion';
import { personalEmailSettings } from '@/lib/personal-chat/email-transport';
import { usageMeter } from '@/lib/billing/usage';

export const metadata = { title: 'Perfil' };

async function Profile() {
  const { user, office } = await requireWorkspace();
  const [profile, deletion, meter] = await Promise.all([ownProfile(user.id), openDeletionRequest(office.officeId), usageMeter(office.officeId, user.id)]);
  return <ProfilePage initial={profile} deletion={deletion ?? null} meter={meter} emailConfirmation={Boolean(personalEmailSettings())} />;
}

export default officePage('/app/profile', Profile);
