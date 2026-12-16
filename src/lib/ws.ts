import type { WsTicketEvent } from '@shared/types';

/**
 * Realtime ticket socket with automatic exponential-backoff reconnect.
 * Falls back gracefully: if WebSocket cannot connect after a couple attempts,
 * listeners receive `onFallback()` so the UI can enable polling.
 */

export interface TicketSocketHandlers {
  onEvent: (event: WsTicketEvent) => void;
  onStatus: (status: 'connecting' | 'open' | 'reconnecting' | 'fallback') => void;
}

export class TicketSocket {
  private ws: WebSocket | null = null;
  private handlers: TicketSocketHandlers;
  private attempts = 0;
  private closedByUser = false;
  private reconnectTimer: number | null = null;
  private fallbackMode = false;
  private subscriptions = new Set<number>();
  private openedBefore = false;

  constructor(handlers: TicketSocketHandlers) {
    this.handlers = handlers;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.closedByUser = false;
    this.attempts = 0;
    this.fallbackMode = false;
    this.open();
  }

  private wsUrl(): string {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const base = (import.meta.env.VITE_API_URL as string | undefined) || '';
    if (base) {
      try {
        const u = new URL(base);
        return `${u.protocol === 'https:' ? 'wss:' : 'ws:'}//${u.host}/ws/tickets`;
      } catch {
        // fall through
      }
    }
    return `${proto}//${window.location.host}/ws/tickets`;
  }

  private open() {
    this.handlers.onStatus(this.openedBefore ? 'reconnecting' : 'connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.wsUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;

    ws.onopen = () => {
      this.attempts = 0;
      this.openedBefore = true;
      this.fallbackMode = false;
      this.handlers.onStatus('open');
      for (const id of this.subscriptions) this.rawSend({ type: 'subscribe', ticketId: id });
    };

    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(String(ev.data)) as WsTicketEvent;
        this.handlers.onEvent(data);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      if (this.ws === ws) this.ws = null;
      if (this.closedByUser) return;
      this.scheduleReconnect();
    };

    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // ignore
      }
    };
  }

  private scheduleReconnect() {
    if (this.closedByUser) return;
    this.attempts += 1;
    if (this.attempts >= 4) {
      // Switch to polling fallback but keep trying slowly in the background.
      if (!this.fallbackMode) {
        this.fallbackMode = true;
        this.handlers.onStatus('fallback');
      }
    } else {
      this.handlers.onStatus('reconnecting');
    }
    const delay = Math.min(15000, 1000 * Math.pow(1.7, this.attempts - 1));
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(() => this.open(), delay);
  }

  private rawSend(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      try {
        this.ws.send(JSON.stringify(payload));
      } catch {
        // ignore
      }
    }
  }

  subscribe(ticketId: number) {
    if (this.subscriptions.has(ticketId)) return;
    this.subscriptions.add(ticketId);
    this.rawSend({ type: 'subscribe', ticketId });
  }

  unsubscribe(ticketId: number) {
    this.subscriptions.delete(ticketId);
    this.rawSend({ type: 'unsubscribe', ticketId });
  }

  close() {
    this.closedByUser = true;
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    try {
      this.ws?.close();
    } catch {
      // ignore
    }
    this.ws = null;
  }
}
