import type { ServerWebSocket } from 'bun';
import { parseCookies, verifySession } from './security';
import { COOKIE_SESSION } from './config';
import { findUserById, type UserRow } from './auth';
import { getTicketMeta } from './services/tickets';
import { createLogger } from './logger';

const log = createLogger('ws');

export interface WsData {
  userId: number;
  role: 'user' | 'admin';
  username: string;
  subscriptions: Set<number>; // ticket ids
  authedAt: number;
}

type Ws = ServerWebSocket<WsData>;

const socketsByUser = new Map<number, Set<Ws>>();
const adminSockets = new Set<Ws>();

export function authenticateWsRequest(req: Request): UserRow | null {
  const cookies = parseCookies(req.headers.get('cookie'));
  const payload = verifySession(cookies[COOKIE_SESSION]);
  if (!payload) return null;
  const row = findUserById(payload.uid);
  if (!row || row.is_banned || row.session_version !== payload.v) return null;
  return row;
}

export function wsOpen(ws: Ws): void {
  const set = socketsByUser.get(ws.data.userId) ?? new Set<Ws>();
  set.add(ws);
  socketsByUser.set(ws.data.userId, set);
  if (ws.data.role === 'admin') adminSockets.add(ws);
  send(ws, { type: 'subscribed', ticketId: 0 });
}

export function wsClose(ws: Ws): void {
  const set = socketsByUser.get(ws.data.userId);
  if (set) {
    set.delete(ws);
    if (set.size === 0) socketsByUser.delete(ws.data.userId);
  }
  adminSockets.delete(ws);
}

export function wsMessage(ws: Ws, raw: string | Buffer): void {
  let msg: { type?: string; ticketId?: number };
  try {
    msg = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
  } catch {
    send(ws, { type: 'error', error: 'invalid_json' });
    return;
  }
  if (msg.type === 'ping') {
    send(ws, { type: 'pong' });
    return;
  }
  if (msg.type === 'subscribe' && typeof msg.ticketId === 'number') {
    const ticketId = msg.ticketId;
    const meta = getTicketMeta(ticketId);
    if (!meta) {
      send(ws, { type: 'error', error: 'ticket_not_found', ticketId });
      return;
    }
    if (ws.data.role !== 'admin' && meta.user_id !== ws.data.userId) {
      send(ws, { type: 'error', error: 'forbidden', ticketId });
      return;
    }
    ws.data.subscriptions.add(ticketId);
    ws.subscribe(topicFor(ticketId));
    send(ws, { type: 'subscribed', ticketId });
    return;
  }
  if (msg.type === 'unsubscribe' && typeof msg.ticketId === 'number') {
    ws.data.subscriptions.delete(msg.ticketId);
    ws.unsubscribe(topicFor(msg.ticketId));
  }
}

export function wsDrain(ws: Ws): void {
  // no-op — backpressure handled by Bun
  void ws;
}

export function topicFor(ticketId: number): string {
  return `ticket:${ticketId}`;
}

export function send(ws: Ws, payload: unknown): void {
  try {
    ws.send(JSON.stringify(payload));
  } catch (err) {
    log.warn('ws send gagal', err);
  }
}

export interface BroadcastTicketMessageArgs {
  ticketId: number;
  ownerUserId: number;
  message: unknown;
  ticket: unknown;
}

/**
 * Broadcast a ticket message to:
 *  - every socket subscribed to the ticket topic (realtime clients viewing it)
 *  - all admin sockets (so the admin desk updates live)
 *  - the ticket owner's sockets (for status/unread updates)
 */
export function broadcastTicketMessage(_server: unknown, args: BroadcastTicketMessageArgs): void {
  const payloadStr = JSON.stringify({ type: 'message', ticketId: args.ticketId, message: args.message, ticket: args.ticket });
  // Message goes to every socket watching this ticket (subscribers + owner + all admins).
  // Clients dedupe by message id, so double delivery is harmless.
  for (const ownerWs of socketsByUser.get(args.ownerUserId) ?? []) {
    if (ownerWs.readyState === 1) {
      try {
        ownerWs.send(payloadStr);
      } catch {
        // ignore
      }
    }
  }
  for (const adminWs of adminSockets) {
    if (adminWs.readyState === 1) {
      try {
        adminWs.send(payloadStr);
      } catch {
        // ignore
      }
    }
  }
  // Any user who subscribed to the ticket (e.g. a non-owner impossible by design,
  // but keep the loop for completeness).
  for (const set of socketsByUser.values()) {
    for (const ws of set) {
      if (ws.data.subscriptions.has(args.ticketId) && ws.data.userId !== args.ownerUserId && ws.data.role !== 'admin' && ws.readyState === 1) {
        try {
          ws.send(payloadStr);
        } catch {
          // ignore
        }
      }
    }
  }
}

export function broadcastTicketUpdate(args: { ticketId: number; ownerUserId: number; ticket: unknown }): void {
  const payload = JSON.stringify({ type: 'ticket_update', ticketId: args.ticketId, ticket: args.ticket });
  for (const ownerWs of socketsByUser.get(args.ownerUserId) ?? []) {
    try {
      if (ownerWs.readyState === WebSocket.OPEN) ownerWs.send(payload);
    } catch {
      // ignore
    }
  }
  for (const adminWs of adminSockets) {
    try {
      if (adminWs.readyState === WebSocket.OPEN) adminWs.send(payload);
    } catch {
      // ignore
    }
  }
}

export function wsStats(): { users: number; admins: number; sockets: number } {
  let sockets = 0;
  for (const set of socketsByUser.values()) sockets += set.size;
  return { users: socketsByUser.size, admins: adminSockets.size, sockets };
}
