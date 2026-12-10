import { and, eq, inArray } from "drizzle-orm";

import { getDb } from "../db";
import { pushSubscriptions } from "../db/schema";
import {
  configureWebPush,
  getVapidConfig,
  sendWebPush,
  type PushPayload,
} from "../push/service";
import {
  buildScoreChangeMessage,
  type ScoreAdjustmentDraft,
} from "../results/adjustments";

export type ScoreChangeNotification = {
  userId: string;
  adjustments: readonly ScoreAdjustmentDraft[];
  /** Deep-link shown when the member opens the push. */
  url: string;
  /** Results hash, also used by `notification_log` for deduplication. */
  ref: string;
};

/** Pure payload builder, so tests never touch the push network. */
export function buildScoreChangePush(
  notification: ScoreChangeNotification,
): PushPayload {
  const message = buildScoreChangeMessage(notification.adjustments);
  return {
    title: message.title,
    body: message.body,
    url: notification.url,
    tag: `score-change:${notification.ref}`,
  };
}

export type ScoreChangeDeps = {
  send?: typeof sendWebPush;
};

/**
 * V1.5 §3.2 — sends one push per player and per results set. The caller has
 * already claimed the deduplication row in the recalculation transaction, so
 * a failure here never rolls the scores back. Dead subscriptions are removed.
 */
export async function sendScoreChangeNotifications(
  notifications: readonly ScoreChangeNotification[],
  deps: ScoreChangeDeps = {},
): Promise<number> {
  if (notifications.length === 0) return 0;

  const vapid = getVapidConfig();
  if (!vapid) return 0;
  configureWebPush(vapid);

  const send = deps.send ?? sendWebPush;
  const db = getDb();
  let delivered = 0;

  for (const notification of notifications) {
    const subscriptions = await db
      .select()
      .from(pushSubscriptions)
      .where(eq(pushSubscriptions.userId, notification.userId));

    if (subscriptions.length === 0) continue;

    const payload = buildScoreChangePush(notification);
    const goneIds: string[] = [];
    let anyDelivered = false;

    for (const subscription of subscriptions) {
      const result = await send(
        {
          endpoint: subscription.endpoint,
          keys: {
            p256dh: subscription.p256dh,
            auth: subscription.auth,
          },
        },
        payload,
      );
      if (result.ok) anyDelivered = true;
      if (result.gone) goneIds.push(subscription.id);
    }

    if (goneIds.length > 0) {
      await db
        .delete(pushSubscriptions)
        .where(
          and(
            eq(pushSubscriptions.userId, notification.userId),
            inArray(pushSubscriptions.id, goneIds),
          ),
        );
    }

    if (anyDelivered) delivered += 1;
  }

  return delivered;
}
