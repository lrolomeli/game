import WebSocket from 'ws';
import type { ClientMessage, ServerMessage } from '@game/shared';

type MessageOf<K extends ServerMessage['type']> = Extract<ServerMessage, { type: K }>;

interface Waiter {
  type: ServerMessage['type'];
  predicate: (message: ServerMessage) => boolean;
  resolve: (message: ServerMessage) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

/** Cliente WebSocket de pruebas con bandeja de mensajes y esperas tipadas. */
export class TestClient {
  readonly ws: WebSocket;
  readonly all: ServerMessage[] = [];
  private readonly inbox: ServerMessage[] = [];
  private readonly waiters: Waiter[] = [];
  private closed = false;

  private constructor(ws: WebSocket) {
    this.ws = ws;
    ws.on('message', (data) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(data.toString()) as ServerMessage;
      } catch {
        return;
      }
      this.all.push(message);
      if (!this.deliver(message)) this.inbox.push(message);
    });
    ws.on('close', () => {
      this.closed = true;
      for (const waiter of this.waiters.splice(0)) {
        clearTimeout(waiter.timer);
        waiter.reject(new Error(`socket cerrado esperando ${waiter.type}`));
      }
    });
    ws.on('error', () => {
      /* el close se encarga */
    });
  }

  static async connect(baseUrl: string): Promise<TestClient> {
    const wsUrl = baseUrl.replace(/^http/, 'ws') + '/ws';
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', (error) => reject(error));
    });
    return new TestClient(ws);
  }

  send(message: ClientMessage): void {
    this.ws.send(JSON.stringify(message));
  }

  /** Vacía la bandeja de mensajes no consumidos (útil antes de una acción nueva). */
  flushInbox(): void {
    this.inbox.length = 0;
  }

  private deliver(message: ServerMessage): boolean {
    for (let i = 0; i < this.waiters.length; i++) {
      const waiter = this.waiters[i];
      if (waiter.type !== message.type) continue;
      if (!waiter.predicate(message)) continue;
      this.waiters.splice(i, 1);
      clearTimeout(waiter.timer);
      waiter.resolve(message);
      return true;
    }
    return false;
  }

  waitFor<K extends ServerMessage['type']>(
    type: K,
    predicate: (message: MessageOf<K>) => boolean = () => true,
    timeoutMs = 5000,
  ): Promise<MessageOf<K>> {
    const index = this.inbox.findIndex(
      (message) => message.type === type && predicate(message as MessageOf<K>),
    );
    if (index >= 0) {
      const [message] = this.inbox.splice(index, 1);
      return Promise.resolve(message as MessageOf<K>);
    }
    if (this.closed) return Promise.reject(new Error(`socket ya cerrado; no llegará ${type}`));
    return new Promise<MessageOf<K>>((resolve, reject) => {
      const waiter: Waiter = {
        type,
        predicate: (message) => predicate(message as MessageOf<K>),
        resolve: (message) => resolve(message as MessageOf<K>),
        reject,
        timer: setTimeout(() => {
          const idx = this.waiters.indexOf(waiter);
          if (idx >= 0) this.waiters.splice(idx, 1);
          const pending = this.inbox
            .map((m) => (m.type === 'error' ? `error:${(m as { code: string }).code}:${(m as { message: string }).message}` : m.type))
            .join(', ');
          reject(new Error(`timeout esperando ${type}. Bandeja: [${pending}]`));
        }, timeoutMs),
      };
      this.waiters.push(waiter);
    });
  }

  /** Espera a que no queden mensajes pendientes de un tipo (para asserts negativos). */
  async expectNone<K extends ServerMessage['type']>(
    type: K,
    predicate: (message: MessageOf<K>) => boolean = () => true,
    marginMs = 120,
  ): Promise<void> {
    await sleep(marginMs);
    const found = this.all.some((message) => message.type === type && predicate(message as MessageOf<K>));
    const pending = this.inbox.some((message) => message.type === type && predicate(message as MessageOf<K>));
    if (found || pending) throw new Error(`No se esperaba ningún mensaje ${type}`);
  }

  async close(): Promise<void> {
    if (this.closed || this.ws.readyState === WebSocket.CLOSED) return;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.ws.terminate();
        resolve();
      }, 1000);
      this.ws.once('close', () => {
        clearTimeout(timer);
        resolve();
      });
      this.ws.close();
    });
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function nextTick(): Promise<void> {
  await sleep(0);
}
