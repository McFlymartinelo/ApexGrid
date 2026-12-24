import { and, eq, inArray } from "drizzle-orm";

import { getDb } from "../db";
import { pushSubscriptions } from "../db/schema";
import { sendWebPush, type PushPayload, type PushSendOptions } from "./service";

/**
 * Sends one payload to every device of a player and removes the dead
 * subscriptions (404/410). True when at least one device accepted it.
 */
export async function deliverToUser(
  userId: string,
  payload: PushPayload,
  options: PushSendOptions = {},
  send: typeof sendWebPush = sendWebPush,
): Promise<boolean> {
  const db = getDb();
  const subscriptions = await db
    .select()
    .from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId));

  let delivered = false;
  const goneIds: string[] = [];

  for (const subscription of subscriptions) {
    const result = await send(
      {
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.auth },
      },
      payload,
      options,
    );
    if (result.ok) delivered = true;
    if (result.gone) goneIds.push(subscription.id);
  }

  if (goneIds.length > 0) {
    await db
      .delete(pushSubscriptions)
      .where(
        and(
          eq(pushSubscriptions.userId, userId),
          inArray(pushSubscriptions.id, goneIds),
        ),
      );
  }

  return delivered;
}
