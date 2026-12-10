/**
 * Profil — avatar : couleurs prédéfinies et validation de la photo.
 * La photo est recadrée/compressée en JPEG 256×256 par le navigateur ; le
 * serveur ne fait confiance à rien : taille, signature JPEG, propriétaire.
 */

export const AVATAR_COLORS = [
  { key: "rouge", label: "Rouge", from: "#E10600", to: "#F97316" },
  { key: "bleu", label: "Bleu", from: "#2563EB", to: "#22D3EE" },
  { key: "vert", label: "Vert", from: "#059669", to: "#A3E635" },
  { key: "violet", label: "Violet", from: "#7C3AED", to: "#EC4899" },
  { key: "or", label: "Or", from: "#D97706", to: "#FACC15" },
  { key: "carbone", label: "Carbone", from: "#1F2937", to: "#6B7280" },
] as const;

export type AvatarColorKey = (typeof AVATAR_COLORS)[number]["key"];
export const AVATAR_COLOR_KEYS = AVATAR_COLORS.map((c) => c.key) as [
  AvatarColorKey,
  ...AvatarColorKey[],
];

export function avatarGradient(key: string | null | undefined): string {
  const color = AVATAR_COLORS.find((c) => c.key === key) ?? AVATAR_COLORS[0];
  return `linear-gradient(135deg, ${color.from}, ${color.to})`;
}

export const AVATAR_MAX_BYTES = 150_000;

export function isJpeg(bytes: Uint8Array): boolean {
  return (
    bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  );
}

export type AvatarUploadCheck =
  | { ok: true }
  | { ok: false; error: "EMPTY" | "TOO_LARGE" | "NOT_JPEG" };

export function checkAvatarUpload(bytes: Uint8Array): AvatarUploadCheck {
  if (bytes.length === 0) return { ok: false, error: "EMPTY" };
  if (bytes.length > AVATAR_MAX_BYTES) return { ok: false, error: "TOO_LARGE" };
  if (!isJpeg(bytes)) return { ok: false, error: "NOT_JPEG" };
  return { ok: true };
}
