import * as webpush from "web-push";
import type { PushSubscription } from "web-push";

export type VapidConfig = {
  publicKey: string;
  privateKey: string;
  subject: string;
};

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag?: string;
  /** Button label on Android and desktop; iOS only shows the text. */
  action?: string;
};

let configured = false;

export function getVapidConfig(): VapidConfig | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  return {
    publicKey,
    privateKey,
    subject: process.env.VAPID_SUBJECT?.trim() || "mailto:admin@example.com",
  };
}

export function configureWebPush(config: VapidConfig): void {
  if (configured) return;
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
  configured = true;
}

export type PushSendOptions = {
  /** How long the push service keeps it for an offline device. */
  ttlSeconds?: number;
  /** `high` wakes up a dozing phone: time-critical messages only. */
  urgency?: "normal" | "high";
};

export type PushSendResult = { ok: boolean; gone: boolean };

export async function sendWebPush(
  subscription: PushSubscription,
  payload: PushPayload,
  options: PushSendOptions = {},
): Promise<PushSendResult> {
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: options.ttlSeconds ?? 3600,
      urgency: options.urgency ?? "normal",
    });
    return { ok: true, gone: false };
  } catch (error) {
    const statusCode =
      typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode?: number }).statusCode)
        : undefined;
    return {
      ok: false,
      gone: statusCode === 404 || statusCode === 410,
    };
  }
}
