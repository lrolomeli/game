import type { ClientMessage, ServerMessage } from '@game/shared';

export interface NetHandlers {
  onOpen?: () => void;
  onMessage: (message: ServerMessage) => void;
  onClose?: (event: CloseEvent) => void;
  onError?: () => void;
}

/** Envoltorio mínimo de WebSocket: JSON tipado, misma URL que sirve el cliente. */
export class NetClient {
  private ws: WebSocket | null = null;
  private readonly handlers: NetHandlers;
  private manualClose = false;

  constructor(handlers: NetHandlers) {
    this.handlers = handlers;
  }

  get isOpen(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  connect(): Promise<void> {
    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/ws`);
      this.ws = ws;
      let settled = false;

      ws.addEventListener('open', () => {
        settled = true;
        this.handlers.onOpen?.();
        resolve();
      });
      ws.addEventListener('message', (event) => {
        let message: ServerMessage;
        try {
          message = JSON.parse(String(event.data)) as ServerMessage;
        } catch {
          return;
        }
        this.handlers.onMessage(message);
      });
      ws.addEventListener('close', (event) => {
        if (this.ws === ws) this.ws = null;
        if (!settled) {
          settled = true;
          reject(new Error('No se pudo conectar con el servidor.'));
        }
        if (!this.manualClose) this.handlers.onClose?.(event);
      });
      ws.addEventListener('error', () => {
        this.handlers.onError?.();
        if (!settled) {
          settled = true;
          reject(new Error('No se pudo conectar con el servidor.'));
        }
      });
    });
  }

  send(message: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  close(): void {
    this.manualClose = true;
    const ws = this.ws;
    this.ws = null;
    if (!ws) return;
    try {
      ws.close();
    } catch {
      /* ignorar */
    }
  }
}
