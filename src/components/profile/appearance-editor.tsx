"use client";

import { Camera, Trash2 } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { updateAppearanceAction } from "@/app/(app)/profile/actions";
import { DriverAvatar } from "@/components/ui/driver-avatar";
import { TeamLogo } from "@/components/ui/team-logo";
import { UserAvatar } from "@/components/ui/user-avatar";
import { AVATAR_COLORS } from "@/lib/profile-avatar";
import type { SeasonPicksView } from "@/lib/season-picks-service";

import {
  ProfileSelect,
  type ProfileSelectOption,
} from "./profile-select";

const SIZE = 256;

/** Centre-crops the picked image to a SIZE×SIZE JPEG under the server limit. */
async function toAvatarJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    SIZE,
    SIZE,
  );
  bitmap.close();
  for (const quality of [0.85, 0.7, 0.5]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality),
    );
    if (blob && blob.size <= 140_000) return blob;
  }
  throw new Error("too-large");
}

export function AppearanceEditor({
  userId,
  seed,
  initialColor,
  initialVersion,
  initialDriver,
  initialTeam,
  picks,
}: {
  userId: string;
  seed: string;
  initialColor: string | null;
  initialVersion: number | null;
  initialDriver: string | null;
  initialTeam: string | null;
  picks: SeasonPicksView | null;
}) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [color, setColor] = useState(initialColor);
  const [version, setVersion] = useState(initialVersion);
  const [driver, setDriver] = useState(initialDriver);
  const [team, setTeam] = useState(initialTeam);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, startTransition] = useTransition();

  async function onFile(file: File | undefined) {
    if (!file) return;
    setMessage(null);
    setBusy(true);
    try {
      if (!file.type.startsWith("image/")) throw new Error("type");
      const blob = await toAvatarJpeg(file);
      const response = await fetch("/api/avatar", {
        method: "POST",
        headers: { "content-type": "image/jpeg" },
        body: blob,
        credentials: "same-origin",
      });
      const data = (await response.json().catch(() => ({}))) as { version?: number };
      if (!response.ok || !data.version) throw new Error("upload");
      setVersion(data.version);
      setMessage({ ok: true, text: "Photo mise à jour." });
      router.refresh();
    } catch {
      setMessage({ ok: false, text: "Impossible d'utiliser cette image. Essaie une autre photo." });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function removePhoto() {
    setBusy(true);
    setMessage(null);
    const response = await fetch("/api/avatar", {
      method: "DELETE",
      credentials: "same-origin",
    });
    setBusy(false);
    if (response.ok) {
      setVersion(null);
      router.refresh();
    } else {
      setMessage({ ok: false, text: "Suppression impossible, réessaie." });
    }
  }

  function save() {
    setMessage(null);
    startTransition(async () => {
      const result = await updateAppearanceAction({
        avatarColor: color as (typeof AVATAR_COLORS)[number]["key"] | null,
        favoriteDriver: driver,
        favoriteTeam: team,
      });
      setMessage(
        result.ok
          ? { ok: true, text: "Profil enregistré." }
          : { ok: false, text: "Enregistrement impossible, réessaie." },
      );
      if (result.ok) router.refresh();
    });
  }

  const driverOptions: ProfileSelectOption[] = [
    { value: "", label: "Aucun", hint: "Pas de pilote favori" },
    ...(picks?.drivers ?? []).map((option) => ({
      value: option.externalId,
      label: option.fullName,
      hint: option.teamName,
      position: option.standingPosition,
      leading: (
        <DriverAvatar
          code={option.code}
          headshotUrl={option.headshotUrl}
          teamColorHex={option.teamColorHex}
          size={32}
        />
      ),
    })),
  ];

  const teamOptions: ProfileSelectOption[] = [
    { value: "", label: "Aucune", hint: "Pas d'écurie favorite" },
    ...(picks?.constructors ?? []).map((option) => ({
      value: option.teamName,
      label: option.teamName,
      position: option.standingPosition,
      leading: picks ? (
        <TeamLogo
          teamName={option.teamName}
          seasonYear={picks.seasonYear}
          teamColorHex={option.teamColorHex}
          size={28}
        />
      ) : null,
    })),
  ];

  return (
    <section
      aria-labelledby="appearance-title"
      className="rounded-2xl border border-borderSubtle bg-surface p-4"
    >
      <h2 id="appearance-title" className="text-sm font-extrabold text-textMain">
        Personnalisation
      </h2>

      <div className="mt-3 flex items-center gap-4">
        <UserAvatar userId={userId} seed={seed} color={color} version={version} size={72} />
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="sr-only"
            aria-label="Choisir une photo de profil"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
          <button
            type="button"
            disabled={busy}
            onClick={() => fileRef.current?.click()}
            className="flex min-h-touch items-center gap-2 rounded-xl bg-racingRed px-3.5 text-xs font-extrabold text-white disabled:opacity-60"
          >
            <Camera className="h-4 w-4" aria-hidden="true" />
            {version ? "Changer la photo" : "Ajouter une photo"}
          </button>
          {version ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void removePhoto()}
              className="flex min-h-touch items-center gap-2 rounded-xl border border-borderSubtle bg-bgMain px-3.5 text-xs font-extrabold text-textMuted disabled:opacity-60"
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
              Retirer
            </button>
          ) : null}
        </div>
      </div>

      <fieldset className="mt-4">
        <legend className="font-mono text-[11px] uppercase tracking-wider text-textMuted">
          Couleur des initiales
        </legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {AVATAR_COLORS.map((option) => (
            <button
              key={option.key}
              type="button"
              onClick={() => setColor(option.key)}
              aria-label={option.label}
              aria-pressed={color === option.key || (color === null && option.key === "rouge")}
              className={`h-9 w-9 rounded-full border-2 transition ${
                color === option.key || (color === null && option.key === "rouge")
                  ? "border-white"
                  : "border-transparent opacity-80"
              }`}
              style={{ background: `linear-gradient(135deg, ${option.from}, ${option.to})` }}
            />
          ))}
        </div>
      </fieldset>

      {picks ? (
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <ProfileSelect
            label="Pilote favori"
            value={driver ?? ""}
            onChange={(value) => setDriver(value || null)}
            options={driverOptions}
          />
          <ProfileSelect
            label="Écurie favorite"
            value={team ?? ""}
            onChange={(value) => setTeam(value || null)}
            options={teamOptions}
          />
        </div>
      ) : null}

      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={save}
          className="min-h-touch rounded-xl border border-borderSubtle bg-bgMain px-4 text-xs font-extrabold text-textMain transition hover:bg-surfaceAlt disabled:opacity-60"
        >
          Enregistrer
        </button>
        {message ? (
          <p
            role={message.ok ? "status" : "alert"}
            className={`text-[11px] font-bold ${message.ok ? "text-emerald-400" : "text-rose-300"}`}
          >
            {message.text}
          </p>
        ) : null}
      </div>
    </section>
  );
}
