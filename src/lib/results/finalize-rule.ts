/** §2.5 — a result may be finalized 24 h after the session and after 24 h of hash stability. */
export const FINAL_DELAY_MS = 24 * 60 * 60 * 1000;

export function shouldFinalize(input: {
  endsAtUtc: Date;
  stableSince: Date;
  now: Date;
}): boolean {
  const nowMs = input.now.getTime();
  return (
    nowMs >= input.endsAtUtc.getTime() + FINAL_DELAY_MS &&
    nowMs >= input.stableSince.getTime() + FINAL_DELAY_MS
  );
}
