import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import { Text } from '@/components/text';
import { profileInput, type ProfileCard, type ProfileInput } from '@k5/contracts/profile';
import { AlertText } from '@/components/alert-text';
import { QuietButton } from '@/components/portal/portal-kit';
import { PrimaryButton } from '@/components/primary-button';
import { TextField } from '@/components/text-field';
import { ApiRequestError } from '@/lib/api';
import { authClient } from '@/lib/auth';
import { ProfilePhoto, ProfileSummary } from '@/components/profile/profile-summary';
import { canSendPhoto, getProfile, removePhoto, saveProfile, sendPhoto } from '@/lib/profile';
import { useColors } from '@/lib/theme';

const BIO_MAX = 600;

const fieldsOf = (profile: ProfileCard): ProfileInput => ({ name: profile.name, headline: profile.headline, oab: profile.oab, location: profile.location, bio: profile.bio });
const same = (a: ProfileInput, b: ProfileInput) => (Object.keys(a) as (keyof ProfileInput)[]).every(key => a[key] === b[key]);

/**
 * The web's "Sobre você" and "Como os outros veem": the photo, name, atuação, OAB, cidade and the text others see
 * when they look the person up, then the card as they see it. A build from before the module that shrinks pictures
 * sends the person to the web for a new photo.
 */
export function AboutSection() {
  const colors = useColors();
  const [profile, setProfile] = useState<ProfileCard | null>(null);
  const [fields, setFields] = useState<ProfileInput | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<keyof ProfileInput, string>>>({});
  const [loadFailure, setLoadFailure] = useState('');
  const [failure, setFailure] = useState('');
  const [saved, setSaved] = useState('');
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [sending, setSending] = useState(false);

  function load() {
    setLoadFailure('');
    getProfile().then(
      next => { setProfile(next); setFields(fieldsOf(next)); },
      cause => setLoadFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível carregar o perfil.'),
    );
  }
  useEffect(load, []);

  const heading = <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Sobre você</Text>;
  if (!profile || !fields) {
    return (
      <View style={{ gap: 12 }}>
        {heading}
        {loadFailure ? <>
          <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{loadFailure}</AlertText>
          <QuietButton label="Tentar novamente" onPress={load} />
        </> : <ActivityIndicator accessibilityLabel="Carregando o perfil…" color={colors.brand} style={{ alignSelf: 'flex-start' }} />}
      </View>
    );
  }

  const dirty = !same(fields, fieldsOf(profile));
  const set = (key: keyof ProfileInput) => (value: string) => {
    setFields(current => current && { ...current, [key]: value });
    setFieldErrors(current => ({ ...current, [key]: undefined }));
    setSaved('');
  };

  async function save() {
    const parsed = profileInput.safeParse(fields);
    if (!parsed.success) {
      const errors: Partial<Record<keyof ProfileInput, string>> = {};
      for (const issue of parsed.error.issues) errors[issue.path[0] as keyof ProfileInput] ??= issue.message;
      setFieldErrors(errors);
      return;
    }
    setSaving(true); setFailure(''); setSaved('');
    try {
      const next = await saveProfile(parsed.data);
      setProfile(next); setFields(fieldsOf(next)); setSaved('Perfil salvo.');
      // The name in the side menu and at the top of Perfil comes from the session.
      void authClient.$store.atoms.session.get().refetch();
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  }

  async function changePhoto() {
    setSending(true); setFailure(''); setSaved('');
    try {
      const next = await sendPhoto();
      if (!next) return;
      // Only the photo changed: what the person is typing stays.
      setProfile(current => current && { ...current, avatarUrl: next.avatarUrl });
      setSaved('Foto atualizada.');
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível enviar a foto. Tente outra imagem.');
    } finally {
      setSending(false);
    }
  }

  async function takePhotoAway() {
    setRemoving(true); setFailure(''); setSaved('');
    try {
      const next = await removePhoto();
      // Only the photo changed: what the person is typing stays.
      setProfile(current => current && { ...current, avatarUrl: next.avatarUrl });
      setSaved('Foto removida.');
    } catch (cause) {
      setFailure(cause instanceof ApiRequestError ? cause.message : 'Não foi possível remover a foto.');
    } finally {
      setRemoving(false);
    }
  }
  const confirmPhotoRemoval = () => Alert.alert('Remover a foto?', 'No lugar dela ficam as iniciais do seu nome.', [
    { text: 'Cancelar', style: 'cancel' },
    { text: 'Remover', style: 'destructive', onPress: () => void takePhotoAway() },
  ]);

  const field = (key: keyof ProfileInput, label: string, max: number, extra: object = {}) => (
    <View style={{ gap: 4 }}>
      <TextField label={label} value={fields[key]} onChangeText={set(key)} maxLength={max} {...extra} />
      {fieldErrors[key] ? <AlertText style={{ color: colors.destructive, fontSize: 13 }}>{fieldErrors[key]}</AlertText> : null}
    </View>
  );
  return (
    <View style={{ gap: 14 }}>
      {heading}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <ProfilePhoto name={profile.name} avatarUrl={profile.avatarUrl} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12 }}>
            {canSendPhoto() ? <QuietButton bare label={sending ? 'Enviando…' : profile.avatarUrl ? 'Trocar foto' : 'Enviar foto'} disabled={sending || removing} onPress={() => void changePhoto()} /> : null}
            {profile.avatarUrl ? <QuietButton bare label={removing ? 'Removendo…' : 'Remover foto'} disabled={sending || removing} onPress={confirmPhotoRemoval} /> : null}
          </View>
          {canSendPhoto() ? null : <Text style={{ color: colors.mutedForeground, fontSize: 13 }}>Para enviar uma foto nova, abra o Perfil no site do Lume.</Text>}
        </View>
      </View>
      {field('name', 'Nome', 120, { autoComplete: 'name' })}
      {field('headline', 'Atuação', 120, { placeholder: 'Advocacia trabalhista' })}
      {field('oab', 'OAB', 40, { placeholder: 'SP 123.456', autoCapitalize: 'characters' })}
      {field('location', 'Cidade', 120, { placeholder: 'São Paulo, SP' })}
      {field('bio', 'Sobre', BIO_MAX, { placeholder: 'Áreas, experiência, como prefere trabalhar em parceria.', multiline: true, style: { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 } })}
      <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>{fields.bio.length} de {BIO_MAX} caracteres. Quem pesquisa seu e-mail para convidar você vê este resumo.</Text>
      {failure ? <AlertText style={{ color: colors.destructive, fontSize: 14 }}>{failure}</AlertText> : null}
      {saved ? <Text accessibilityLiveRegion="polite" style={{ color: colors.foreground, fontSize: 14 }}>{saved}</Text> : null}
      <PrimaryButton label="Salvar perfil" busyLabel="Salvando…" busy={saving} disabled={!dirty} onPress={() => void save()} />
      {dirty && !saving ? <QuietButton bare label="Descartar alterações" onPress={() => { setFields(fieldsOf(profile)); setFieldErrors({}); }} /> : null}
      <View style={{ gap: 8, paddingTop: 12 }}>
        <Text accessibilityRole="header" style={{ color: colors.foreground, fontSize: 17, fontWeight: '600' }}>Como os outros veem</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 20 }}>Quem pesquisa seu e-mail para convidar você a um caso ou como associado vê este resumo.</Text>
        {/* The card follows what is being typed, as on the web, before it is saved. */}
        <ProfileSummary profile={{ ...profile, ...fields }} />
      </View>
    </View>
  );
}
