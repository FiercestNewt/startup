import { useCallback, useEffect, useRef, useState } from 'react';

// Opens a WebSocket to the service, sends `subscription` once connected, and
// calls `onMessage` for every message the server pushes. Reconnects with
// backoff if the connection drops, and re-subscribes so the server sends a
// fresh copy of the current state. Pass null to stay disconnected.
// Returns 'connecting', 'open', or 'closed'.
export function useLiveSocket(subscription, onMessage) {
  const [status, setStatus] = useState('connecting');
  const handlerRef = useRef(onMessage);
  const subscriptionKey = subscription ? JSON.stringify(subscription) : null;

  useEffect(() => {
    handlerRef.current = onMessage;
  });

  useEffect(() => {
    if (!subscriptionKey) {
      setStatus('closed');
      return undefined;
    }

    let socket;
    let retryTimer;
    let attempts = 0;
    let stopped = false;

    function connect() {
      setStatus('connecting');
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      socket = new WebSocket(`${protocol}://${window.location.host}/ws`);

      socket.onopen = () => {
        attempts = 0;
        setStatus('open');
        socket.send(subscriptionKey);
      };

      socket.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch {
          return;
        }
        handlerRef.current?.(message);
      };

      socket.onclose = () => {
        if (stopped) return;
        setStatus('closed');
        const delay = Math.min(500 * 2 ** attempts, 8000);
        attempts += 1;
        retryTimer = window.setTimeout(connect, delay);
      };
    }

    connect();
    return () => {
      stopped = true;
      window.clearTimeout(retryTimer);
      socket?.close();
    };
  }, [subscriptionKey]);

  return status;
}

// A short message that disappears on its own.
// tone: 'info' | 'error' | 'buy' | 'sell'
export function useToast(duration = 3500) {
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = window.setTimeout(() => setToast(null), duration);
    return () => window.clearTimeout(timer);
  }, [toast, duration]);

  const showToast = useCallback((text, tone = 'info') => {
    setToast({ text, tone, id: `${Date.now()}-${Math.random()}` });
  }, []);

  return [toast, showToast];
}
