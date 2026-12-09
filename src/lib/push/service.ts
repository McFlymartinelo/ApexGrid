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

export type PushSendResult = { ok: boolean; gone: boolean };

export async function sendWebPush(
  subscription: PushSubscription,
  payload: PushPayload,
): Promise<PushSendResult> {
  try {
    await webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: 3600,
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
