import {
  refreshAllCircuitInsights,
  type AllCircuitInsightsRefresh,
} from "../insights-service";

/** V2 Lot A §2.1 — weekly, idempotent circuit-context refresh. */
export async function runCircuitInsightsJob(): Promise<AllCircuitInsightsRefresh> {
  return refreshAllCircuitInsights();
}
