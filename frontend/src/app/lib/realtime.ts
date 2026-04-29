import { API_BASE_URL } from "./api";

const defaultWsUrl = `${API_BASE_URL.replace(/^http/, "ws").replace(/\/api$/, "")}/ws/violations`;
export const WS_VIOLATIONS_URL =
  (import.meta.env.VITE_WS_VIOLATIONS_URL as string | undefined) ?? defaultWsUrl;

export type ViolationSocketEvent = {
  event: "violation.created";
  data: Record<string, unknown>;
};

export function subscribeToViolationEvents(
  onEvent: (event: ViolationSocketEvent) => void,
  token: string,
): () => void {
  const websocketUrl = new URL(WS_VIOLATIONS_URL);
  websocketUrl.searchParams.set("token", token);
  const socket = new WebSocket(websocketUrl.toString());

  socket.onmessage = (message) => {
    try {
      const parsed = JSON.parse(message.data) as ViolationSocketEvent;
      if (parsed.event === "violation.created") {
        onEvent(parsed);
      }
    } catch {
      // ignore malformed events
    }
  };

  return () => socket.close();
}
