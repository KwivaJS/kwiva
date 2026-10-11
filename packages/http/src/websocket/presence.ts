// Presence — join/leave tracking for WebSocket rooms (11-server.md).
//
// `presence(pattern)` declares a room template (e.g. `chat:{roomId}`) with
// `.onJoin`/`.onLeave` callbacks. The per-connection handle on the WS ctx
// (`ctx.presence`) shares the same member store; joining/leaving through the
// handle fires every template whose pattern matches the room id.

import { broadcast as hubBroadcast } from "./hub.js";

export interface Member {
  id: string;
  [k: string]: unknown;
}

export interface PresenceRoom {
  readonly roomId: string;
  join(id: string, user: Partial<Member>): Member;
  leave(id: string): boolean;
  members(): Member[];
}

type JoinFn = (evt: {
  user: Member;
  roomId: string;
}) => unknown | Promise<unknown>;
type LeaveFn = (evt: {
  user: Member;
  roomId: string;
}) => unknown | Promise<unknown>;

/** Per-connection presence handle (what WS handlers receive as `presence`). */
export interface PresenceHandle {
  join(roomId: string, user: Partial<Member>): Member;
  leave(roomId: string, userId: string): boolean;
  members(roomId: string): Member[];
}

export interface Presence {
  readonly pattern: string;
  onJoin(fn: JoinFn): Presence;
  onLeave(fn: LeaveFn): Presence;
  room(key: string): PresenceRoom;
  join(key: string, user: Partial<Member>): Member;
  leave(key: string, userId: string): boolean;
  members(key: string): Member[];
}

const rooms = new Map<string, Map<string, Member>>();

interface Template {
  pattern: RegExp;
  joinFn?: JoinFn;
  leaveFn?: LeaveFn;
}

const templates: Template[] = [];

function toRegExp(pattern: string): RegExp {
  const escaped = pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replace(/\\\{[^}]*\\\}/g, "[^/]+")}$`);
}

function getRoomMap(roomId: string): Map<string, Member> {
  let m = rooms.get(roomId);
  if (!m) {
    m = new Map();
    rooms.set(roomId, m);
  }
  return m;
}

function fireJoin(user: Member, roomId: string): void {
  for (const t of templates) {
    if (!t.pattern.test(roomId) || t.joinFn === undefined) continue;
    void Promise.resolve(t.joinFn({ user, roomId })).catch(() => undefined);
  }
  hubBroadcast(`presence:${roomId}`, { type: "join", user, roomId });
}

function fireLeave(user: Member, roomId: string): void {
  for (const t of templates) {
    if (!t.pattern.test(roomId) || t.leaveFn === undefined) continue;
    void Promise.resolve(t.leaveFn({ user, roomId })).catch(() => undefined);
  }
  hubBroadcast(`presence:${roomId}`, { type: "leave", user, roomId });
}

function joinRoom(roomId: string, user: Partial<Member>): Member {
  const map = getRoomMap(roomId);
  const m: Member = { id: user.id ?? String(Date.now()), ...user };
  map.set(m.id, m);
  fireJoin(m, roomId);
  return m;
}

function leaveRoom(roomId: string, userId: string): boolean {
  const map = getRoomMap(roomId);
  const existed = map.get(userId);
  const ok = map.delete(userId);
  if (ok && existed !== undefined) fireLeave(existed, roomId);
  return ok;
}

/**
 * Build the per-connection presence handle (shares the member store).
 * Joins made through the handle are tracked: when the socket closes, the
 * connection auto-leaves every room it joined (idempotent — an explicit
 * `leave`, e.g. from a generator return-cleanup, wins and the auto-leave
 * becomes a no-op). `try/finally` inside the handler works as well.
 */
export function createPresenceHandle(
  onCleanup?: (fn: () => void) => void
): PresenceHandle {
  const held: Array<{ roomId: string; userId: string }> = [];
  if (onCleanup !== undefined) {
    onCleanup(() => {
      for (const h of held.splice(0)) leaveRoom(h.roomId, h.userId);
    });
  }
  return {
    join: (roomId, user) => {
      const m = joinRoom(roomId, user);
      held.push({ roomId, userId: m.id });
      return m;
    },
    leave: (roomId, userId) => leaveRoom(roomId, userId),
    members: (roomId) => Array.from(getRoomMap(roomId).values()),
  };
}

export function presence(pattern: string): Presence {
  const template: Template = { pattern: toRegExp(pattern) };
  templates.push(template);

  const p: Presence = {
    pattern,
    onJoin(fn: JoinFn) {
      template.joinFn = fn;
      return this;
    },
    onLeave(fn: LeaveFn) {
      template.leaveFn = fn;
      return this;
    },
    room(key: string): PresenceRoom {
      const roomId = key;
      const map = getRoomMap(roomId);
      return {
        roomId,
        join(id: string, user: Partial<Member>) {
          const m: Member = { id, ...user };
          map.set(id, m);
          fireJoin(m, roomId);
          return m;
        },
        leave(id: string) {
          return leaveRoom(roomId, id);
        },
        members() {
          return Array.from(map.values());
        },
      };
    },
    join(key: string, user: Partial<Member>) {
      return joinRoom(key, user);
    },
    leave(key: string, userId: string) {
      return leaveRoom(key, userId);
    },
    members(key: string) {
      return Array.from(getRoomMap(key).values());
    },
  };
  return p;
}

export function resetPresence(): void {
  rooms.clear();
  templates.length = 0;
}
