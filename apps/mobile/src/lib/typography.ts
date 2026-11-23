/*
  The site's type, as globals.css sets it: DM Sans for the interface, and Lora at a normal weight for titles
  (font-heading on the 17, 20 and 28 px headings). A font loaded from a file has no bold of its own, so each weight is
  its own family here, and the weight itself goes back to normal: Android and iOS would otherwise thicken the family a
  second time.
*/
type Weight = '400' | '500' | '600' | '700';

export const SANS: Record<Weight, string> = {
  '400': 'DMSans_400Regular',
  '500': 'DMSans_500Medium',
  '600': 'DMSans_600SemiBold',
  '700': 'DMSans_700Bold',
};

export const SANS_ITALIC: Record<Weight, string> = {
  '400': 'DMSans_400Regular_Italic',
  '500': 'DMSans_500Medium_Italic',
  '600': 'DMSans_600SemiBold_Italic',
  '700': 'DMSans_700Bold_Italic',
};

export const HEADING = 'Lora_400Regular';

/** The smallest heading the site sets in Lora; smaller headings there are labels in DM Sans. */
export const HEADING_MIN_SIZE = 17;

type FontStyle = { fontFamily?: string; fontWeight?: string | number; fontStyle?: string; fontSize?: number };

function weightOf(fontWeight: FontStyle['fontWeight']): Weight {
  if (fontWeight === 'bold') return '700';
  const value = Number(fontWeight);
  if (!Number.isFinite(value) || value <= 400) return '400';
  if (value >= 700) return '700';
  return value >= 600 ? '600' : '500';
}

/**
 * The font a text gets, or null to keep what it has. A text inside another text that sets no weight or style of its
 * own inherits the outer one's font, so a word inside a bold title stays bold. A family the screen chose itself
 * (serif for a document, monospace for a number) is kept.
 */
export function resolveFont(style: FontStyle, { header, nested }: { header: boolean; nested: boolean }) {
  if (style.fontFamily) return null;
  if (header && (style.fontSize ?? 0) >= HEADING_MIN_SIZE) return { fontFamily: HEADING, fontWeight: 'normal' as const };
  if (nested && style.fontWeight === undefined && style.fontStyle === undefined) return null;
  const family = style.fontStyle === 'italic' ? SANS_ITALIC : SANS;
  return { fontFamily: family[weightOf(style.fontWeight)], fontWeight: 'normal' as const, fontStyle: 'normal' as const };
}
