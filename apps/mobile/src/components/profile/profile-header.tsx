import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { PageHeader } from '@/components/page-header';
import { ProfilePhoto } from '@/components/profile/profile-summary';
import { Text } from '@/components/text';
import { authClient } from '@/lib/auth';
import { getProfile } from '@/lib/profile';
import { useColors } from '@/lib/theme';

const AVATAR_SIZE = 56;

/**
 * The top of the web's Perfil on a phone: "Perfil" in Lora, then the photo or the initials beside the name and the
 * e-mail. The photo is read again whenever Perfil comes back into view, since "Sobre você" may have changed it.
 */
export function ProfileHeader() {
  const colors = useColors();
  const { data: session } = authClient.useSession();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);

  useFocusEffect(useCallback(() => {
    let live = true;
    // Without the photo the initials stay, as they do while it loads.
    getProfile().then(profile => { if (live) setAvatarUrl(profile.avatarUrl); }, () => undefined);
    return () => { live = false; };
  }, []));

  const name = session?.user.name ?? '';
  return (
    <PageHeader title="Perfil">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
        <ProfilePhoto name={name} avatarUrl={avatarUrl} size={AVATAR_SIZE} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, lineHeight: 21, fontWeight: '500' }}>{name}</Text>
          <Text numberOfLines={1} style={{ color: colors.mutedForeground, fontSize: 14 }}>{session?.user.email}</Text>
        </View>
      </View>
    </PageHeader>
  );
}
