import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TicketSocket } from './ws';
import type { WsTicketEvent } from '@shared/types';

export type RealtimeStatus = 'connecting' | 'open' | 'reconnecting' | 'fallback';

/** Owns one TicketSocket for the life of a component; supports subscribe/unsubscribe. */
export function useTicketSocket(onEvent: (ev: WsTicketEvent) => void) {
  const [status, setStatus] = useState<RealtimeStatus>('connecting');
  const handlerRef = useRef(onEvent);
  handlerRef.current = onEvent;

  const socket = useMemo(
    () =>
      new TicketSocket({
        onEvent: (ev) => handlerRef.current(ev),
        onStatus: (s) => setStatus(s),
      }),
    [],
  );

  useEffect(() => {
    socket.connect();
    const ping = window.setInterval(() => {
      // keep-alive is handled by the socket; nothing to do here
    }, 25000);
    return () => {
      window.clearInterval(ping);
      socket.close();
    };
  }, [socket]);

  const subscribe = useCallback((ticketId: number) => socket.subscribe(ticketId), [socket]);
  const unsubscribe = useCallback((ticketId: number) => socket.unsubscribe(ticketId), [socket]);

  return { status, subscribe, unsubscribe };
}
