import { useCallback, useEffect, useRef, useState } from 'react';
import { ClientPlantEngine } from '../lib/clientPlantEngine';
import type {
  AutomationConfig,
  DashboardState,
  SimScenario,
  WsServerMessage,
} from '../shared/types';

export interface ToastNotice {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}

export function useSmartPlant() {
  const [state, setState] = useState<DashboardState | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const clientEngineRef = useRef<ClientPlantEngine | null>(null);
  const isLocalFallbackRef = useRef(false);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryCountRef = useRef(0);

  const showToast = useCallback((message: string, tone: ToastNotice['tone'] = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: String(Date.now()), message, tone });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 3200);
  }, []);

  useEffect(() => {
    let disposed = false;
    let unsubLocal: (() => void) | null = null;

    const activateClientFallback = () => {
      if (disposed || isLocalFallbackRef.current) return;
      isLocalFallbackRef.current = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
      wsRef.current = null;

      const engine = new ClientPlantEngine();
      clientEngineRef.current = engine;
      unsubLocal = engine.subscribe((nextState) => {
        if (!disposed) {
          setState(nextState);
          setLoading(false);
          setWsConnected(true);
        }
      });
      engine.start();
    };

    const connectWs = () => {
      if (disposed || isLocalFallbackRef.current) return;
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;

      try {
        const ws = new WebSocket(url);
        wsRef.current = ws;

        ws.onopen = () => {
          if (disposed) return;
          retryCountRef.current = 0;
          setWsConnected(true);
        };

        ws.onmessage = (event) => {
          if (disposed) return;
          try {
            const msg = JSON.parse(event.data as string) as WsServerMessage;
            if (msg.type === 'init') {
              setState(msg.payload);
              setLoading(false);
              return;
            }
            setState((prev) => {
              if (!prev) return prev;
              switch (msg.type) {
                case 'telemetry:update': {
                  const last = prev.history[prev.history.length - 1];
                  const shouldAppend =
                    !last || msg.payload.timestamp - last.timestamp >= 5500;
                  const nextHistory = shouldAppend
                    ? [...prev.history, msg.payload].slice(-600)
                    : [...prev.history.slice(0, -1), msg.payload];
                  return {
                    ...prev,
                    telemetry: msg.payload,
                    history: nextHistory,
                    connection: {
                      ...prev.connection,
                      lastMessageAt: msg.payload.timestamp,
                      packetsReceived: prev.connection.packetsReceived + 1,
                    },
                  };
                }
                case 'actuator:update':
                  return { ...prev, actuators: msg.payload };
                case 'config:update':
                  return { ...prev, config: msg.payload };
                case 'connection:update':
                  return { ...prev, connection: msg.payload };
                case 'log:append': {
                  if (prev.logs.some((item) => item.id === msg.payload.id)) {
                    return prev;
                  }
                  return {
                    ...prev,
                    logs: [msg.payload, ...prev.logs].slice(0, 200),
                  };
                }
                case 'logs:reset':
                  return { ...prev, logs: msg.payload };
                default:
                  return prev;
              }
            });
          } catch {
            // ignore malformed frames
          }
        };

        ws.onclose = () => {
          if (disposed || isLocalFallbackRef.current) return;
          setWsConnected(false);
          const delay = Math.min(8000, 1000 * Math.pow(1.6, retryCountRef.current));
          retryCountRef.current += 1;
          reconnectTimerRef.current = setTimeout(connectWs, delay);
        };

        ws.onerror = () => {
          ws.close();
        };
      } catch {
        activateClientFallback();
      }
    };

    const bootstrap = async () => {
      try {
        const res = await fetch('/api/state', {
          headers: { Accept: 'application/json' },
        });
        const contentType = res.headers.get('content-type') || '';
        if (res.ok && contentType.includes('application/json')) {
          const data = (await res.json()) as DashboardState;
          if (!disposed) {
            setState(data);
            setLoading(false);
            connectWs();
          }
          return;
        }
        // Static deployment (e.g., Vercel) where Express backend is not running
        activateClientFallback();
      } catch {
        activateClientFallback();
      }
    };

    bootstrap();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      wsRef.current?.close();
      unsubLocal?.();
      clientEngineRef.current?.stop();
    };
  }, []);

  const sendActuatorCommand = useCallback(
    async (
      cmd: {
        mode?: 'auto' | 'manual';
        pump?: boolean;
        pumpDurationSec?: number;
        growLight?: boolean;
      },
      successMsg?: string
    ) => {
      if (isLocalFallbackRef.current && clientEngineRef.current) {
        clientEngineRef.current.handleActuatorCommand(cmd);
        if (successMsg) showToast(successMsg, 'success');
        return;
      }

      setBusyAction('actuator');
      try {
        const res = await fetch('/api/actuators/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(cmd),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Command failed');
        }
        setState((prev) => (prev ? { ...prev, actuators: data.actuators } : prev));
        if (successMsg) showToast(successMsg, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Request failed', 'error');
      } finally {
        setBusyAction(null);
      }
    },
    [showToast]
  );

  const saveConfig = useCallback(
    async (patch: Partial<AutomationConfig>, successMsg?: string) => {
      if (isLocalFallbackRef.current && clientEngineRef.current) {
        clientEngineRef.current.updateConfig(patch);
        if (successMsg) showToast(successMsg, 'success');
        return true;
      }

      setBusyAction('config');
      try {
        const res = await fetch('/api/config', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Save failed');
        }
        setState((prev) => (prev ? { ...prev, config: data.config } : prev));
        if (successMsg) showToast(successMsg, 'success');
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Save failed', 'error');
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [showToast]
  );

  const updateConnection = useCallback(
    async (
      patch: {
        sourceMode?: 'simulator' | 'mqtt';
        brokerUrl?: string;
        telemetryTopic?: string;
        commandTopic?: string;
        statusTopic?: string;
        clientId?: string;
        username?: string;
        password?: string;
      },
      successMsg?: string
    ) => {
      if (isLocalFallbackRef.current && clientEngineRef.current) {
        clientEngineRef.current.updateConnection(patch);
        if (successMsg) showToast(successMsg, 'info');
        return true;
      }

      setBusyAction('connection');
      try {
        const res = await fetch('/api/connection', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(patch),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Connection update failed');
        }
        setState((prev) => (prev ? { ...prev, connection: data.connection } : prev));
        if (successMsg) showToast(successMsg, 'success');
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Connection failed', 'error');
        return false;
      } finally {
        setBusyAction(null);
      }
    },
    [showToast]
  );

  const triggerScenario = useCallback(
    async (scenario: SimScenario, successMsg?: string) => {
      if (isLocalFallbackRef.current && clientEngineRef.current) {
        clientEngineRef.current.triggerScenario(scenario);
        if (successMsg) showToast(successMsg, 'info');
        return;
      }

      setBusyAction('scenario');
      try {
        const res = await fetch('/api/simulator/scenario', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ scenario }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || 'Scenario failed');
        }
        if (successMsg) showToast(successMsg, 'info');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Failed', 'error');
      } finally {
        setBusyAction(null);
      }
    },
    [showToast]
  );

  const clearLogs = useCallback(async () => {
    if (isLocalFallbackRef.current && clientEngineRef.current) {
      clientEngineRef.current.clearLogs();
      return;
    }

    setBusyAction('logs');
    try {
      const res = await fetch('/api/logs', { method: 'DELETE' });
      const data = await res.json();
      if (res.ok && data.ok) {
        setState((prev) => (prev ? { ...prev, logs: data.logs } : prev));
      }
    } finally {
      setBusyAction(null);
    }
  }, []);

  return {
    state,
    loading,
    wsConnected,
    busyAction,
    toast,
    sendActuatorCommand,
    saveConfig,
    updateConnection,
    triggerScenario,
    clearLogs,
  };
}
