/**
 * Dev-only simulation switches (§9). Requires `NEXT_PUBLIC_DEV_TOOLS=1` and a
 * non-production runtime, so a production deployment keeps the admin gate
 * even if the flag leaks into its environment. Also reveals the Admin tab
 * locally without a real `ADMIN_EMAILS` account.
 */
export function devToolsEnabled() {
  return (
    process.env.NEXT_PUBLIC_DEV_TOOLS === "1" &&
    process.env.NODE_ENV !== "production"
  );
}

/**
 * V3 — OpenF1 historical enrichment (weather, stints, pit, grid, overtakes).
 * Enabled by default; set `OPENF1_HISTORY_ENABLED=0` to run ApexGrid without
 * any OpenF1 call (the Race Intelligence blocks simply stay hidden).
 */
export function openF1HistoryEnabled(): boolean {
  return process.env.OPENF1_HISTORY_ENABLED !== "0";
}

/**
 * Official F1 live timing (free, no account, but undocumented). Off by
 * default. The replay pipeline is independent of this flag and remains
 * available in development.
 */
export function f1LiveEnabled(): boolean {
  return process.env.F1_LIVE_ENABLED === "1";
}
