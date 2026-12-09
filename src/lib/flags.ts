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
