type Message = unknown;
type Sink = (message: Message) => void;

const topicToSinks = new Map<string, Set<Sink>>();

export function subscribe(topic: string, sink: Sink): () => void {
  if (!topicToSinks.has(topic)) {
    topicToSinks.set(topic, new Set());
  }
  const set = topicToSinks.get(topic)!;
  set.add(sink);
  return () => {
    set.delete(sink);
    if (set.size === 0) topicToSinks.delete(topic);
  };
}

export function broadcast(topic: string, message: Message): number {
  const set = topicToSinks.get(topic);
  if (!set || set.size === 0) return 0;
  let n = 0;
  for (const s of set) {
    try {
      s(message);
      n++;
    } catch {
      // ignore per-sink errors
    }
  }
  return n;
}

export function topicCount(topic: string): number {
  return topicToSinks.get(topic)?.size ?? 0;
}

export function resetHub(): void {
  topicToSinks.clear();
}
