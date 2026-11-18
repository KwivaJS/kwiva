// SSE heartbeat — fixed-interval keep-alive comments for idle streams.

/** Start a heartbeat; returns a stop function (no-op when `ms <= 0`). */
export function startHeartbeat(beat: () => void, ms: number): () => void {
  if (ms <= 0) return () => {};
  const timer = setInterval(beat, ms);
  return () => clearInterval(timer);
}
