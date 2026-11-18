// SSE framing — response headers and one `data:` frame.

export const SSE_HEADERS = {
  "content-type": "text/event-stream",
  "cache-control": "no-cache",
  connection: "keep-alive",
};

export function frame(
  id: number,
  event: string | undefined,
  data: string
): string {
  const name = event === undefined ? "" : `event: ${event}\n`;
  return `id: ${id}\n${name}data: ${data}\n\n`;
}
