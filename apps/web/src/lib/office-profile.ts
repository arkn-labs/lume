import 'server-only';
import { randomUUID } from 'node:crypto';
import { database, withTransaction } from '@/lib/database';
import { CapabilityError } from '@/lib/capabilities/errors';
import { imageMatchesType, imageSize } from '@/lib/image-signature';
import type { Owner } from '@/lib/ai-store';
import type { OfficePdfBranding } from '@/lib/document-pdfcn-model';
import {
  legalAreas as validLegalAreas,
  legalAreaLabels,
  letterheadMargin,
  officeLetterheadMaxBytes,
  officeLetterheadTypes,
  officeLetterheadUrl,
  officeLogoMaxBytes,
  officeLogoTypes,
  officeLogoUrl,
  type OfficeLetterheadType,
  officeProfileInput,
  writingToneMeta,
  type LegalArea,
  type OfficeHeaderVariant,
  type OfficeLogoType,
  type OfficeProfileCard,
  type WritingTone,
} from './office-profile-contract';

type OfficeProfileRow = {
  officeId: string;
  officeName: string;
  legalAreas: unknown;
  practiceSummary: string | null;
  writingTone: string | null;
  societyRegistration: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  footerText: string | null;
  headerVariant: string | null;
  brandColor: string | null;
  logoVersion: string | null;
  letterheadVersion: string | null;
  letterheadTop: number | null;
  letterheadBottom: number | null;
  letterheadSide: number | null;
  updatedAt: Date | string | null;
};

export type OfficeDocxBranding = {
  officeName: string;
  subtitle?: string;
  address?: string;
  phone?: string;
  email?: string;
  website?: string;
  footerText?: string;
  logo?: { bytes: Buffer; type: OfficeLogoType } | null;
};

function parseAreas(raw: unknown): LegalArea[] {
  const list = Array.isArray(raw) ? raw : [];
  const allowed = new Set<string>(validLegalAreas);
  return [...new Set(list.filter((item): item is LegalArea => typeof item === 'string' && allowed.has(item)))];
}

function toCard(row: OfficeProfileRow): OfficeProfileCard {
  const societyRegistration = row.societyRegistration ?? '';
  const address = row.address ?? '';
  const phone = row.phone ?? '';
  const email = row.email ?? '';
  const website = row.website ?? '';
  const footerText = row.footerText ?? '';
  const logoVersion = row.logoVersion ?? null;
  const hasLogo = Boolean(logoVersion);
  const hasBranding = hasLogo || Boolean(row.letterheadVersion) || Boolean(societyRegistration || address || phone || email || footerText);
  return {
    officeId: row.officeId,
    officeName: row.officeName,
    legalAreas: parseAreas(row.legalAreas),
    practiceSummary: row.practiceSummary ?? '',
    writingTone: (row.writingTone ?? '') as '' | WritingTone,
    societyRegistration,
    address,
    phone,
    email,
    website,
    footerText,
    headerVariant: (row.headerVariant || 'logo-left') as OfficeHeaderVariant,
    brandColor: row.brandColor ?? '',
    logoUrl: officeLogoUrl(logoVersion),
    hasLogo,
    letterheadUrl: officeLetterheadUrl(row.letterheadVersion ?? null),
    hasLetterhead: Boolean(row.letterheadVersion),
    letterheadTop: row.letterheadTop ?? letterheadMargin.top.initial,
    letterheadBottom: row.letterheadBottom ?? letterheadMargin.bottom.initial,
    letterheadSide: row.letterheadSide ?? letterheadMargin.side.initial,
    hasBranding,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  };
}

const selectCard = `
  SELECT o.id AS "officeId", o.name AS "officeName",
    p.legal_areas AS "legalAreas", p.practice_summary AS "practiceSummary", p.writing_tone AS "writingTone",
    p.society_registration AS "societyRegistration", p.address, p.phone, p.email, p.website,
    p.footer_text AS "footerText", p.header_variant AS "headerVariant", p.brand_color AS "brandColor",
    p.logo_version AS "logoVersion", p.letterhead_version AS "letterheadVersion",
    p.letterhead_top AS "letterheadTop", p.letterhead_bottom AS "letterheadBottom", p.letterhead_side AS "letterheadSide",
    p.updated_at AS "updatedAt"
  FROM office o
  LEFT JOIN office_profile p ON p.office_id = o.id
  WHERE o.id = ?
`;

export async function getOfficeProfile(officeId: string): Promise<OfficeProfileCard> {
  const row = await database.prepare(selectCard).get<OfficeProfileRow>(officeId);
  if (!row) throw new CapabilityError('NOT_FOUND', 'Escritório não encontrado.');
  return toCard(row);
}

export async function updateOfficeProfile(officeId: string, raw: unknown): Promise<OfficeProfileCard> {
  const input = officeProfileInput.parse(raw);
  const current = await getOfficeProfile(officeId);

  const next = {
    officeName: input.officeName ?? current.officeName,
    legalAreas: input.legalAreas ?? current.legalAreas,
    practiceSummary: input.practiceSummary ?? current.practiceSummary,
    writingTone: input.writingTone ?? current.writingTone,
    societyRegistration: input.societyRegistration ?? current.societyRegistration,
    address: input.address ?? current.address,
    phone: input.phone ?? current.phone,
    email: input.email ?? current.email,
    website: input.website ?? current.website,
    footerText: input.footerText ?? current.footerText,
    headerVariant: input.headerVariant ?? current.headerVariant,
    brandColor: input.brandColor ?? current.brandColor,
    letterheadTop: input.letterheadTop ?? current.letterheadTop,
    letterheadBottom: input.letterheadBottom ?? current.letterheadBottom,
    letterheadSide: input.letterheadSide ?? current.letterheadSide,
  };

  await withTransaction(async tx => {
    if (input.officeName !== undefined && input.officeName !== current.officeName) {
      await tx.prepare('UPDATE office SET name = ? WHERE id = ?').run(next.officeName, officeId);
    }
    await tx.prepare(`
      INSERT INTO office_profile (
        office_id, legal_areas, practice_summary, writing_tone, society_registration,
        address, phone, email, website, footer_text, header_variant, brand_color,
        letterhead_top, letterhead_bottom, letterhead_side, updated_at
      ) VALUES (?, ?::jsonb, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
      ON CONFLICT (office_id) DO UPDATE SET
        legal_areas = excluded.legal_areas,
        practice_summary = excluded.practice_summary,
        writing_tone = excluded.writing_tone,
        society_registration = excluded.society_registration,
        address = excluded.address,
        phone = excluded.phone,
        email = excluded.email,
        website = excluded.website,
        footer_text = excluded.footer_text,
        header_variant = excluded.header_variant,
        brand_color = excluded.brand_color,
        letterhead_top = excluded.letterhead_top,
        letterhead_bottom = excluded.letterhead_bottom,
        letterhead_side = excluded.letterhead_side,
        updated_at = CURRENT_TIMESTAMP
    `).run(
      officeId,
      JSON.stringify(next.legalAreas),
      next.practiceSummary,
      next.writingTone,
      next.societyRegistration,
      next.address,
      next.phone,
      next.email,
      next.website,
      next.footerText,
      next.headerVariant,
      next.brandColor,
      next.letterheadTop,
      next.letterheadBottom,
      next.letterheadSide,
    );
  });

  return getOfficeProfile(officeId);
}

export async function setOfficeLogo(officeId: string, bytes: Buffer, type: string): Promise<OfficeProfileCard> {
  if (!(officeLogoTypes as readonly string[]).includes(type)) {
    throw new CapabilityError('INVALID', 'Envie a logo em PNG, JPEG ou WebP.');
  }
  if (!bytes.length || bytes.length > officeLogoMaxBytes) {
    throw new CapabilityError('INVALID', 'A logo precisa ter até 512 KB.');
  }
  if (!imageMatchesType(bytes, type)) {
    throw new CapabilityError('INVALID', 'O arquivo não é uma imagem válida.');
  }
  await database.prepare(`
    INSERT INTO office_profile (office_id, logo, logo_type, logo_version, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (office_id) DO UPDATE SET
      logo = excluded.logo,
      logo_type = excluded.logo_type,
      logo_version = excluded.logo_version,
      updated_at = CURRENT_TIMESTAMP
  `).run(officeId, bytes, type, randomUUID());
  return getOfficeProfile(officeId);
}

export async function removeOfficeLogo(officeId: string): Promise<OfficeProfileCard> {
  await database.prepare(`
    UPDATE office_profile
    SET logo = NULL, logo_type = NULL, logo_version = NULL, updated_at = CURRENT_TIMESTAMP
    WHERE office_id = ?
  `).run(officeId);
  return getOfficeProfile(officeId);
}

export async function readOfficeLogo(officeId: string): Promise<{ bytes: Buffer; type: OfficeLogoType } | null> {
  const row = await database.prepare(
    'SELECT logo, logo_type AS type FROM office_profile WHERE office_id = ? AND logo IS NOT NULL',
  ).get<{ logo: Buffer; type: OfficeLogoType }>(officeId);
  return row ? { bytes: Buffer.from(row.logo), type: row.type } : null;
}

export async function setOfficeLetterhead(officeId: string, bytes: Buffer, type: string): Promise<OfficeProfileCard> {
  if (!(officeLetterheadTypes as readonly string[]).includes(type)) throw new CapabilityError('INVALID', 'Envie o papel timbrado como imagem PNG ou JPEG.');
  if (!bytes.length || bytes.length > officeLetterheadMaxBytes) throw new CapabilityError('INVALID', 'O papel timbrado precisa ter até 2 MB.');
  if (!imageMatchesType(bytes, type)) throw new CapabilityError('INVALID', 'O arquivo não é uma imagem válida.');
  const size = imageSize(bytes, type);
  // An A4 page is 1 : 1.414. Anything far from that would be stretched over the page.
  if (!size || Math.abs(size.height / size.width - Math.SQRT2) > 0.06) throw new CapabilityError('INVALID', 'Exporte o papel timbrado como uma página A4 em pé (por exemplo, 1240 × 1754 px).');
  await database.prepare(`
    INSERT INTO office_profile (office_id, letterhead, letterhead_type, letterhead_version, updated_at)
    VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (office_id) DO UPDATE SET letterhead = excluded.letterhead, letterhead_type = excluded.letterhead_type,
      letterhead_version = excluded.letterhead_version, updated_at = CURRENT_TIMESTAMP
  `).run(officeId, bytes, type, randomUUID());
  return getOfficeProfile(officeId);
}

export async function removeOfficeLetterhead(officeId: string): Promise<OfficeProfileCard> {
  await database.prepare(`UPDATE office_profile SET letterhead = NULL, letterhead_type = NULL, letterhead_version = NULL, updated_at = CURRENT_TIMESTAMP WHERE office_id = ?`).run(officeId);
  return getOfficeProfile(officeId);
}

export async function readOfficeLetterhead(officeId: string): Promise<{ bytes: Buffer; type: OfficeLetterheadType } | null> {
  const row = await database.prepare('SELECT letterhead, letterhead_type AS type FROM office_profile WHERE office_id = ? AND letterhead IS NOT NULL')
    .get<{ letterhead: Buffer; type: OfficeLetterheadType }>(officeId);
  return row ? { bytes: Buffer.from(row.letterhead), type: row.type } : null;
}

const MM = 72 / 25.4;

/** Structured branding payload for PDFcn export (replaces plain-text officeName-only header). */
export async function officePdfBranding(officeId: string): Promise<OfficePdfBranding | null> {
  const [profile, logo, letterhead] = await Promise.all([
    getOfficeProfile(officeId).catch(() => null),
    readOfficeLogo(officeId),
    readOfficeLetterhead(officeId),
  ]);
  if (!profile) return null;
  const logoDataUri = logo ? `data:${logo.type};base64,${logo.bytes.toString('base64')}` : null;
  const logoSize = logo ? imageSize(logo.bytes, logo.type) : null;
  const subtitle = [profile.societyRegistration, profile.website].filter(Boolean).join(' · ') || undefined;
  return {
    officeName: profile.officeName,
    subtitle,
    address: profile.address || undefined,
    phone: profile.phone || undefined,
    email: profile.email || undefined,
    footerText: profile.footerText || undefined,
    variant: logoDataUri ? 'logo-left' : profile.headerVariant === 'logo-left' ? (profile.address || profile.phone || profile.email ? 'two-column' : 'simple') : profile.headerVariant,
    brandColor: profile.brandColor || undefined,
    logoDataUri: logoDataUri ?? undefined,
    logoAspect: logoSize ? logoSize.width / logoSize.height : undefined,
    letterhead: letterhead ? {
      dataUri: `data:${letterhead.type};base64,${letterhead.bytes.toString('base64')}`,
      top: Math.round(profile.letterheadTop * MM), bottom: Math.round(profile.letterheadBottom * MM), side: Math.round(profile.letterheadSide * MM),
    } : undefined,
  };
}

/** Structured branding payload for plain DOCX export when no custom `.docx` template is configured. */
export async function officeDocxBranding(officeId: string): Promise<OfficeDocxBranding | null> {
  const [profile, logo] = await Promise.all([
    getOfficeProfile(officeId).catch(() => null),
    readOfficeLogo(officeId),
  ]);
  if (!profile || (!profile.hasBranding && !logo)) return null;
  return {
    officeName: profile.officeName,
    subtitle: profile.societyRegistration || undefined,
    address: profile.address || undefined,
    phone: profile.phone || undefined,
    email: profile.email || undefined,
    website: profile.website || undefined,
    footerText: profile.footerText || undefined,
    logo,
  };
}

/**
 * Compact, cache-stable (~300–500 chars) identity block for Layer 2 of the chat system prompt,
 * document drafting (`conversation-drafting.ts`), and Gmail insights/replies.
 */
export async function officeIdentityPrompt(owner: Owner): Promise<string> {
  const [officeRow, userRow, templateRow] = await Promise.all([
    database.prepare(selectCard).get<OfficeProfileRow>(owner.officeId),
    database.prepare(`
      SELECT u.name, p.headline, p.oab, p.location
      FROM "user" u
      LEFT JOIN user_profile p ON p.user_id = u.id
      WHERE u.id = ?
    `).get<{ name: string; headline: string | null; oab: string | null; location: string | null }>(owner.userId),
    database.prepare(
      'SELECT 1 AS has FROM agent_document_template WHERE office_id = ? AND user_id IN (?, ?) LIMIT 1',
    ).get<{ has: number }>(owner.officeId, owner.userId, ''),
  ]);

  const lines: string[] = [];
  if (officeRow) {
    const profile = toCard(officeRow);
    const officeParts = [profile.officeName, profile.societyRegistration].filter(Boolean);
    if (officeParts.length) lines.push(`- Escritório: ${officeParts.join(' · ')}`);
    if (profile.legalAreas.length) {
      const names = profile.legalAreas.map(area => legalAreaLabels[area] ?? area).join(', ');
      lines.push(`- Áreas de atuação: ${names}`);
    }
    if (profile.writingTone) {
      lines.push(`- Tom de redação preferido: ${writingToneMeta[profile.writingTone].promptDirective}`);
    }
    if (profile.practiceSummary) {
      lines.push(`- Perfil do escritório: ${profile.practiceSummary.replace(/\s+/g, ' ')}`);
    }
    const contacts = [profile.address, profile.phone, profile.email, profile.website].filter(Boolean);
    if (contacts.length) lines.push(`- Contato institucional: ${contacts.join(' | ')}`);
    if (templateRow || profile.hasLogo) {
      const assets = [templateRow ? 'timbrado Word (.docx)' : '', profile.hasLogo ? 'logo do escritório' : ''].filter(Boolean).join(' e ');
      lines.push(`- Identidade visual configurada: ${assets} (aplicada automaticamente ao exportar documentos).`);
    }
  }
  if (userRow) {
    const personParts = [
      userRow.name?.trim(),
      userRow.oab?.trim() ? `OAB ${userRow.oab.trim()}` : '',
      userRow.location?.trim(),
      userRow.headline?.trim(),
    ].filter(Boolean);
    if (personParts.length) lines.push(`- Advogado(a) titular: ${personParts.join(' · ')}`);
  }

  return lines.length ? `<identidade_do_escritorio>\n${lines.join('\n')}\n</identidade_do_escritorio>` : '';
}
