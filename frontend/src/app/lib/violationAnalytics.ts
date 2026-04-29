import { apiRequest } from "./api";
import type { ViolationAnalyticsDto as ViolationAnalytics } from "../../../../shared/dto";

export function fetchViolationAnalytics(
  token: string,
  days: number = 7,
): Promise<ViolationAnalytics> {
  const params = new URLSearchParams({ days: String(days) });
  return apiRequest<ViolationAnalytics>(`/violations/analytics?${params.toString()}`, { token });
}
