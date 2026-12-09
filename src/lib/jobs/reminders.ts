import { and, eq, gte, inArray, lte, notExists } from "drizzle-orm";

import { getDb } from "../db";
import {
  grandsPrix,
  leagueMembers,
  leagues,
  predictions,
  pushSubscriptions,
  reminderLog,
  sessions,
} from "../db/schema";
import { SESSION_LABELS } from "../domain";
import {
  configureWebPush,
  getVapidConfig,
  sendWebPush,
} from "../push/service";

const WINDOW_MIN_MS = 30 * 60 * 1000;
const WINDOW_MAX_MS = 60 * 60 * 1000;

export type ReminderJobResult = {
  sent: number;
  skippedNoVapid: boolean;
  sessions: number;
};

/**
 * §6 — Reminder push: OPEN sessions locking in 30–60 min, league members with
 * no grid and no reminder_log. A successful send is followed by an
 * ON CONFLICT DO NOTHING insert; dead subscriptions (404/410) are removed.
 */
export type ReminderDeps = {
  send?: typeof sendWebPush;
};

export async function runReminderJob(
  now: Date = new Date(),
  deps: ReminderDeps = {},
): Promise<ReminderJobResult> {
  const send = deps.send ?? sendWebPush;
  const vapid = getVapidConfig();
  if (!vapid) {
    return { sent: 0, skippedNoVapid: true, sessions: 0 };
  }
  configureWebPush(vapid);

  const db = getDb();
  const from = new Date(now.getTime() + WINDOW_MIN_MS);
  const to = new Date(now.getTime() + WINDOW_MAX_MS);

  const dueSessions = await db
    .select({
      id: sessions.id,
      type: sessions.type,
      lockAtUtc: sessions.lockAtUtc,
      grandPrixName: grandsPrix.name,
      grandPrixId: grandsPrix.id,
      seasonId: grandsPrix.seasonId,
    })
    .from(sessions)
    .innerJoin(grandsPrix, eq(sessions.grandPrixId, grandsPrix.id))
    .where(
      and(
        eq(sessions.status, "OPEN"),
        gte(sessions.lockAtUtc, from),
        lte(sessions.lockAtUtc, to),
      ),
    );

  let sent = 0;

  for (const session of dueSessions) {
    const eligible = await db
      .selectDistinct({ userId: leagueMembers.userId })
      .from(leagueMembers)
      .innerJoin(leagues, eq(leagues.id, leagueMembers.leagueId))
      .where(
        and(
          eq(leagues.seasonId, session.seasonId),
          notExists(
            db
              .select({ id: predictions.id })
              .from(predictions)
              .where(
                and(
                  eq(predictions.userId, leagueMembers.userId),
                  eq(predictions.sessionId, session.id),
                ),
              ),
          ),
          notExists(
            db
              .select({ userId: reminderLog.userId })
              .from(reminderLog)
              .where(
                and(
                  eq(reminderLog.userId, leagueMembers.userId),
                  eq(reminderLog.sessionId, session.id),
                ),
              ),
          ),
        ),
      );

    for (const { userId } of eligible) {
      const subscriptions = await db
        .select()
        .from(pushSubscriptions)
        .where(eq(pushSubscriptions.userId, userId));

      if (subscriptions.length === 0) continue;

      const payload = {
        title: "Grille à valider",
        body: `${session.grandPrixName} — ${SESSION_LABELS[session.type]} verrouille bientôt.`,
        url: `/grid?gp=${session.grandPrixId}&session=${session.type}`,
        tag: `reminder:${session.id}`,
      };

      let delivered = false;
      const goneIds: string[] = [];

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

      if (delivered) {
        await db
          .insert(reminderLog)
          .values({ userId, sessionId: session.id })
          .onConflictDoNothing();
        sent += 1;
      }
    }
  }

  return { sent, skippedNoVapid: false, sessions: dueSessions.length };
}
