import type {
  MultiplayerRoomState,
  PlayerProfile,
  RemoteCarTelemetry,
  TrackId,
} from './types';

export interface MultiplayerCallbacks {
  onConnected?: (selfId: string) => void;
  onDisconnected?: () => void;
  onRoomUpdate?: (room: MultiplayerRoomState | null, selfId: string) => void;
  onRaceStarted?: (room: MultiplayerRoomState) => void;
  onRemoteTelemetry?: (telemetry: RemoteCarTelemetry) => void;
  onPlayerLeft?: (playerId: string) => void;
  onError?: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private selfId = '';
  private room: MultiplayerRoomState | null = null;
  private callbacks: MultiplayerCallbacks;
  private lastSendAt = 0;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
  }

  public get connected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN;
  }

  public get currentRoom(): MultiplayerRoomState | null {
    return this.room;
  }

  public get id(): string {
    return this.selfId;
  }

  public connect(): Promise<void> {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return Promise.resolve();
    }

    return new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const socket = new WebSocket(url);
      this.ws = socket;

      let settled = false;

      socket.onopen = () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      };

      socket.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error('Could not connect to multiplayer server.'));
        }
        this.callbacks.onError?.('WebSocket connection error.');
      };

      socket.onclose = () => {
        this.room = null;
        this.callbacks.onDisconnected?.();
        this.callbacks.onRoomUpdate?.(null, this.selfId);
      };

      socket.onmessage = (evt) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(evt.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'welcome' && typeof msg.playerId === 'string') {
          this.selfId = msg.playerId;
          this.callbacks.onConnected?.(this.selfId);
        } else if (msg.type === 'room:joined' || msg.type === 'room:state') {
          this.room = (msg.room as MultiplayerRoomState) || null;
          if (typeof msg.selfId === 'string') this.selfId = msg.selfId;
          this.callbacks.onRoomUpdate?.(this.room, this.selfId);
        } else if (msg.type === 'race:started') {
          this.room = (msg.room as MultiplayerRoomState) || this.room;
          if (this.room) {
            this.callbacks.onRaceStarted?.(this.room);
          }
        } else if (msg.type === 'car:telemetry' && msg.data) {
          this.callbacks.onRemoteTelemetry?.(msg.data as RemoteCarTelemetry);
        } else if (msg.type === 'player:left' && typeof msg.playerId === 'string') {
          this.callbacks.onPlayerLeft?.(msg.playerId);
        } else if (msg.type === 'error' && typeof msg.message === 'string') {
          this.callbacks.onError?.(msg.message);
        }
      };
    });
  }

  private send(payload: unknown): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private serializeProfile(profile: PlayerProfile) {
    return {
      name: profile.driverName,
      color: profile.customization.paintHex,
      accentColor: profile.customization.accentHex,
      wingStyle: profile.customization.wingStyle,
      rimStyle: profile.customization.rimStyle,
      underglowHex: profile.customization.underglowHex,
      upgrades: profile.upgrades,
    };
  }

  public async createRoom(trackId: TrackId, profile: PlayerProfile): Promise<void> {
    await this.connect();
    this.send({
      type: 'room:create',
      trackId,
      profile: this.serializeProfile(profile),
    });
  }

  public async joinRoom(code: string, profile: PlayerProfile): Promise<void> {
    await this.connect();
    this.send({
      type: 'room:join',
      code: code.trim().toUpperCase(),
      profile: this.serializeProfile(profile),
    });
  }

  public setReady(ready: boolean): void {
    this.send({ type: 'player:ready', ready });
  }

  public setTrack(trackId: TrackId): void {
    this.send({ type: 'room:track', trackId });
  }

  public startRace(): void {
    this.send({ type: 'race:start' });
  }

  public leaveRoom(): void {
    this.send({ type: 'room:leave' });
    this.room = null;
    this.callbacks.onRoomUpdate?.(null, this.selfId);
  }

  public sendTelemetry(data: Omit<RemoteCarTelemetry, 'id' | 'ts'>): void {
    const now = performance.now();
    if (now - this.lastSendAt < 48) return; // ~20Hz
    this.lastSendAt = now;
    this.send({ type: 'car:telemetry', data });
  }

  public dispose(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
