import { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Text } from '@/components/text';
import { initials, type ProfileCard } from '@k5/contracts/profile';
import { tokens } from '@k5/design-tokens';
import { sessionHeaders } from '@/lib/api';
import { SERVER_URL } from '@/lib/config';
import { useColors } from '@/lib/theme';

const PHOTO_SIZE = 48;
const since = new Intl.DateTimeFormat('pt-BR', { month: 'short', year: 'numeric', timeZone: 'America/Sao_Paulo' });

/**
 * The person's photo, or the two letters when there is none. Photos are for signed-in people only, so the image is
 * asked for with the session; until the session is read, and when the photo fails to load, the letters show.
 */
export function ProfilePhoto({ name, avatarUrl, size = PHOTO_SIZE }: { name: string; avatarUrl: string | null; size?: number }) {
  const colors = useColors();
  const [headers, setHeaders] = useState<Record<string, string> | null>(null);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    sessionHeaders().then(next => { if (live) setHeaders(next); }, () => undefined);
    return () => { live = false; };
  }, []);

  const round = { width: size, height: size, borderRadius: size / 2 };
  if (avatarUrl && headers && failedUrl !== avatarUrl) {
    return <Image accessibilityLabel={`Foto de ${name}`} source={{ uri: `${SERVER_URL}${avatarUrl}`, headers }} onError={() => setFailedUrl(avatarUrl)} style={{ ...round, backgroundColor: colors.muted }} />;
  }
  return (
    <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ ...round, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.muted }}>
      <Text style={{ color: colors.foreground, fontSize: Math.round(size / 3), fontWeight: size > PHOTO_SIZE ? '400' : '500' }}>{initials(name)}</Text>
    </View>
  );
}

/** The card another person sees when looking up this e-mail, as the web's "Como os outros veem". */
export function ProfileSummary({ profile }: { profile: ProfileCard }) {
  const colors = useColors();
  const details = [profile.oab && `OAB ${profile.oab}`, profile.location].filter(Boolean).join(' · ');
  const muted = { color: colors.mutedForeground, fontSize: 13 };
  return (
    <View style={{ gap: 12, padding: 16, borderWidth: 1, borderColor: colors.border, borderRadius: tokens.radii.lg, backgroundColor: colors.card }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <ProfilePhoto name={profile.name} avatarUrl={profile.avatarUrl} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 16, fontWeight: '500' }}>{profile.name}</Text>
          {profile.headline ? <Text numberOfLines={1} style={muted}>{profile.headline}</Text> : null}
        </View>
      </View>
      {details ? <Text style={muted}>{details}</Text> : null}
      {profile.bio ? <Text numberOfLines={3} style={{ color: colors.foreground, fontSize: 13, lineHeight: 19 }}>{profile.bio}</Text> : null}
      <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>No Lume desde {since.format(new Date(profile.memberSince))}</Text>
    </View>
  );
}
