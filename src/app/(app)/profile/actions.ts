"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";

import {
  DISPLAY_NAME_MAX_LENGTH,
  DISPLAY_NAME_MIN_LENGTH,
} from "@/lib/auth/constants";
import { getCurrentUser } from "@/lib/auth/current-user";
import { makeAvatarSeed, normalizeDisplayName } from "@/lib/auth/service";
import { getDb } from "@/lib/db";
import { drivers, seasons, users } from "@/lib/db/schema";
import { devToolsEnabled } from "@/lib/flags";
import { AVATAR_COLOR_KEYS } from "@/lib/profile-avatar";
import { SEASON_PICK_KINDS } from "@/lib/season-picks";
import {
  saveSeasonPick,
  type SaveSeasonPickResult,
} from "@/lib/season-picks-service";

export type ProfileActionResult =
  | { ok: true }
  | { ok: false; error: string };

const seasonPickSchema = z.object({
  kind: z.enum(SEASON_PICK_KINDS),
  choice: z.string().min(1).max(64),
});

export async function saveSeasonPickAction(
  input: z.input<typeof seasonPickSchema>,
): Promise<SaveSeasonPickResult | { ok: false; error: "UNAUTHENTICATED" | "INVALID_INPUT" }> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = seasonPickSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  const result = await saveSeasonPick(
    user.id,
    parsed.data.kind,
    parsed.data.choice,
    new Date(),
    { bypassLock: devToolsEnabled() },
  );
  if (result.ok) revalidatePath("/profile");
  return result;
}

const displayNameSchema = z.object({ displayName: z.string().max(200) });

export async function updateDisplayNameAction(
  input: z.input<typeof displayNameSchema>,
): Promise<ProfileActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = displayNameSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_DISPLAY_NAME" };

  const displayName = normalizeDisplayName(parsed.data.displayName);
  if (
    displayName.length < DISPLAY_NAME_MIN_LENGTH ||
    displayName.length > DISPLAY_NAME_MAX_LENGTH ||
    /[\u0000-\u001F\u007F]/.test(displayName)
  ) {
    return { ok: false, error: "INVALID_DISPLAY_NAME" };
  }

  await getDb()
    .update(users)
    .set({
      displayName,
      avatarSeed: makeAvatarSeed(displayName, user.email),
    })
    .where(eq(users.id, user.id));

  revalidatePath("/", "layout");
  return { ok: true };
}

const appearanceSchema = z.object({
  avatarColor: z.enum(AVATAR_COLOR_KEYS).nullable(),
  favoriteDriver: z.string().min(1).max(64).nullable(),
  favoriteTeam: z.string().min(1).max(64).nullable(),
});

/** Colour preset + favourite driver/team, validated against the active season. */
export async function updateAppearanceAction(
  input: z.input<typeof appearanceSchema>,
): Promise<ProfileActionResult> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, error: "UNAUTHENTICATED" };

  const parsed = appearanceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "INVALID_INPUT" };

  const db = getDb();
  const [season] = await db
    .select({ id: seasons.id })
    .from(seasons)
    .where(eq(seasons.isActive, true))
    .limit(1);
  const activeDrivers = season
    ? await db
        .select({ externalId: drivers.externalId, teamName: drivers.teamName })
        .from(drivers)
        .where(and(eq(drivers.seasonId, season.id), eq(drivers.isActive, true)))
    : [];

  const { favoriteDriver, favoriteTeam } = parsed.data;
  if (
    favoriteDriver !== null &&
    !activeDrivers.some((d) => d.externalId === favoriteDriver)
  ) {
    return { ok: false, error: "INVALID_CHOICE" };
  }
  if (
    favoriteTeam !== null &&
    !activeDrivers.some((d) => d.teamName === favoriteTeam)
  ) {
    return { ok: false, error: "INVALID_CHOICE" };
  }

  await db
    .update(users)
    .set({
      avatarColor: parsed.data.avatarColor,
      favoriteDriver,
      favoriteTeam,
    })
    .where(eq(users.id, user.id));

  revalidatePath("/", "layout");
  return { ok: true };
}
