/**
 * Preset profile avatars: the UrsaDeFi bear mark (BrandMark) in brand colours.
 * Local CSS only, no external or paid services. The id list must match the CHECK
 * constraint in supabase/migrations/0007_profile_avatar.sql.
 */
export const AVATARS = [
  { id: 'bear', label: 'Bear (theme)', color: null },
  { id: 'bear-blue', label: 'Ledger blue', color: '#2563eb' },
  { id: 'bear-green', label: 'Emerald', color: '#059669' },
  { id: 'bear-gold', label: 'Gold', color: '#d97706' },
  { id: 'bear-rose', label: 'Rose', color: '#e11d48' },
  { id: 'bear-violet', label: 'Violet', color: '#7c3aed' },
] as const;

export type AvatarId = (typeof AVATARS)[number]['id'];
export const DEFAULT_AVATAR: AvatarId = 'bear';
export const AVATAR_IDS: readonly string[] = AVATARS.map((a) => a.id);

export const isAvatarId = (v: unknown): v is AvatarId => typeof v === 'string' && AVATAR_IDS.includes(v);
/** Anything missing or unknown (e.g. column not migrated yet) falls back to the default bear. */
export const avatarOrDefault = (v: unknown): AvatarId => (isAvatarId(v) ? v : DEFAULT_AVATAR);
export const avatarColor = (id: unknown): string | null => AVATARS.find((a) => a.id === avatarOrDefault(id))!.color;
