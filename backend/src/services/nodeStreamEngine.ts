import { readFile } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import type { Track } from '../types/track.js';
import { createSilentMp3Frame, findMp3SyncOffset, stripId3Tags } from './mp3Frames.js';
import { resolveResumeTarget, type ResumeTarget } from './playbackResume.js';
import type { PlaylistManager } from './playlistManager.js';
import type { PersistedRadioState } from './radioStateStore.js';

export { createSilentMp3Frame, stripId3Tags } from './mp3Frames.js';

export interface StreamControllerLike {
  playNow(filepath: string): Promise<void>;
  skip(): Promise<void>;
  ping(): Promise<boolean>;
}

const TICK_MS = 100;
const DEFAULT_BYTES_PER_SECOND = 24_000; // 192 kbps fallback
const SILENCE_BYTES_PER_SECOND = 16_000; // 128 kbps MPEG-1 Layer 3 silent frame
const MAX_BURST_BYTES = 32 * 1024;
const MAX_CLIENT_BACKPRESSURE = 512 * 1024;

interface LoadedAudioTrack {
  track: Track;
  data: Buffer;
  offset: number;
  bytesPerSecond: number;
}

export interface NodeStreamEngineOptions {
  radioName?: string;
  logger?: FastifyBaseLogger;
}

/**
 * Moteur de diffusion audio MP3 continu 100% Node.js (conçu pour o2switch / Phusion Passenger).
 */
export class NodeStreamEngine implements StreamControllerLike {
  private readonly clients = new Set<ServerResponse>();
  private readonly silentFrame = createSilentMp3Frame();
  private readonly radioName: string;
  private readonly logger?: FastifyBaseLogger;

  private current: LoadedAudioTrack | null = null;
  private burstChunks: Buffer[] = [];
  private burstSize = 0;
  private timer: NodeJS.Timeout | null = null;
  private lastTickMs = 0;
  private running = false;
  private loadingNext = false;
  private trackGeneration = 0;

  constructor(
    private readonly playlistManager: PlaylistManager,
    options: NodeStreamEngineOptions = {}
  ) {
    this.radioName = options.radioName ?? 'Beyond Radio';
    this.logger = options.logger;
  }

  public start(initialState: PersistedRadioState | null = null): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTickMs = Date.now();

    void this.startInitialPlayback(initialState);

    this.timer = setInterval(() => {
      this.tick();
    }, TICK_MS);
    this.timer.unref?.();
  }

  public stop(): void {
    this.running = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const client of this.clients) {
      try {
        client.end();
      } catch {
        // Ignorer les sockets déjà fermées
      }
    }
    this.clients.clear();
    this.current = null;
    this.clearBurst();
  }

  public getListenerCount(): number {
    return this.clients.size;
  }

  public attachClient(res: ServerResponse): void {
    const cleanup = (): void => {
      this.clients.delete(res);
    };

    res.on('close', cleanup);
    res.on('error', cleanup);
    res.on('finish', cleanup);
    res.setTimeout?.(0);
    res.socket?.setKeepAlive?.(true);

    try {
      res.writeHead(200, {
        'Content-Type': 'audio/mpeg',
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
        'Access-Control-Allow-Origin': '*',
        'icy-name': this.radioName
      });

      // Envoyer le petit buffer récent pour un démarrage quasi instantané du lecteur
      for (const chunk of this.burstChunks) {
        if (res.destroyed || res.writableEnded) {
          cleanup();
          return;
        }
        res.write(chunk);
      }

      if (!res.destroyed && !res.writableEnded) {
        this.clients.add(res);
      }
    } catch {
      cleanup();
      res.destroy();
    }
  }

  public async playNow(filepath: string): Promise<void> {
    const matched = this.playlistManager.getTrackByFilepath(filepath);
    if (!matched) {
      throw new Error('Piste introuvable pour la lecture immédiate.');
    }
    if (path.extname(matched.filepath).toLowerCase() !== '.mp3') {
      throw new Error(
        `Le mode autonome Node.js (/stream) diffuse uniquement des fichiers MP3 (reçu : ${matched.format}).`
      );
    }

    const gen = ++this.trackGeneration;
    this.loadingNext = false;
    const loaded = await this.loadTrackBuffer(matched);
    if (gen !== this.trackGeneration) {
      return;
    }

    this.current = loaded;
    this.clearBurst();
    this.playlistManager.markPlayingTrack(matched);
    this.logger?.info(
      { title: matched.title, artist: matched.artist },
      'Lecture immédiate démarrée (moteur Node.js)'
    );
  }

  public async skip(): Promise<void> {
    this.trackGeneration += 1;
    this.current = null;
    this.clearBurst();
    await this.advanceToNextTrack(true);
  }

  public async ping(): Promise<boolean> {
    return this.running;
  }

  private tick(): void {
    if (!this.running) return;

    const now = Date.now();
    const elapsedSec = Math.min(0.5, Math.max(0.01, (now - this.lastTickMs) / 1000));
    this.lastTickMs = now;

    if (!this.current) {
      if (!this.loadingNext) {
        void this.advanceToNextTrack();
      }
      this.emitSilence(elapsedSec);
      return;
    }

    const bytesToSend = Math.max(512, Math.round(this.current.bytesPerSecond * elapsedSec));
    const remaining = this.current.data.length - this.current.offset;

    if (remaining <= 0) {
      this.current = null;
      if (!this.loadingNext) {
        void this.advanceToNextTrack();
      }
      return;
    }

    const sliceSize = Math.min(bytesToSend, remaining);
    const chunk = this.current.data.subarray(
      this.current.offset,
      this.current.offset + sliceSize
    );
    this.current.offset += sliceSize;

    this.broadcast(chunk);

    if (this.current.offset >= this.current.data.length) {
      this.current = null;
      if (!this.loadingNext) {
        void this.advanceToNextTrack();
      }
    }
  }

  private emitSilence(elapsedSec: number): void {
    const bytesNeeded = Math.max(
      this.silentFrame.length,
      Math.round(SILENCE_BYTES_PER_SECOND * elapsedSec)
    );
    const frameCount = Math.max(1, Math.round(bytesNeeded / this.silentFrame.length));
    const chunk = Buffer.concat(
      Array.from({ length: frameCount }, () => this.silentFrame)
    );
    this.broadcast(chunk);
  }

  private broadcast(chunk: Buffer): void {
    this.pushBurst(chunk);

    if (this.clients.size === 0) {
      return;
    }

    for (const client of this.clients) {
      if (client.destroyed || client.writableEnded) {
        this.clients.delete(client);
        continue;
      }

      if (client.writableLength > MAX_CLIENT_BACKPRESSURE) {
        this.logger?.warn('Client /stream trop lent déconnecté pour préserver le temps réel');
        this.clients.delete(client);
        client.destroy();
        continue;
      }

      try {
        client.write(chunk);
      } catch {
        this.clients.delete(client);
        client.destroy();
      }
    }
  }

  private pushBurst(chunk: Buffer): void {
    const copy = Buffer.from(chunk);
    this.burstChunks.push(copy);
    this.burstSize += copy.length;
    while (this.burstSize > MAX_BURST_BYTES && this.burstChunks.length > 1) {
      const removed = this.burstChunks.shift();
      if (removed) {
        this.burstSize -= removed.length;
      }
    }
  }

  private clearBurst(): void {
    this.burstChunks = [];
    this.burstSize = 0;
  }

  private async startInitialPlayback(initialState: PersistedRadioState | null): Promise<void> {
    const target = resolveResumeTarget(this.playlistManager.getTracks(), initialState);
    if (target && (await this.tryResumeTrack(target))) {
      return;
    }
    await this.advanceToNextTrack(true);
  }

  private async tryResumeTrack(target: ResumeTarget): Promise<boolean> {
    if (path.extname(target.track.filepath).toLowerCase() !== '.mp3') {
      return false;
    }

    this.loadingNext = true;
    const gen = ++this.trackGeneration;

    try {
      const loaded = await this.loadTrackBuffer(target.track);
      if (gen !== this.trackGeneration) {
        return true;
      }

      const rawOffset = Math.round(target.offsetSeconds * loaded.bytesPerSecond);
      if (rawOffset >= loaded.data.length) {
        this.playlistManager.markPlayingTrack(target.track, target.startedAt);
        return false;
      }

      loaded.offset = findMp3SyncOffset(loaded.data, rawOffset, loaded.data.length);
      this.current = loaded;
      this.playlistManager.markPlayingTrack(target.track, target.startedAt);
      this.logger?.info(
        {
          title: target.track.title,
          artist: target.track.artist,
          offsetSeconds: Math.round(target.offsetSeconds)
        },
        'Reprise de la diffusion après redémarrage (moteur Node.js)'
      );
      return true;
    } catch (err) {
      this.logger?.warn(
        { err, filepath: target.track.filepath },
        'Impossible de reprendre la piste sauvegardée, passage à la suivante'
      );
      return false;
    } finally {
      if (gen === this.trackGeneration) {
        this.loadingNext = false;
      }
    }
  }

  private async advanceToNextTrack(force = false): Promise<void> {
    if (this.loadingNext && !force) return;
    this.loadingNext = true;
    const gen = ++this.trackGeneration;

    try {
      const total = this.playlistManager.size();
      if (total === 0) {
        return;
      }

      for (let attempt = 0; attempt < total; attempt++) {
        const next = this.playlistManager.getNextTrack();
        if (!next) return;

        if (path.extname(next.filepath).toLowerCase() !== '.mp3') {
          this.logger?.warn(
            { filepath: next.filepath },
            'Fichier ignoré par le diffuseur MP3 autonome (format non-MP3)'
          );
          continue;
        }

        try {
          const loaded = await this.loadTrackBuffer(next);
          if (gen !== this.trackGeneration) {
            return;
          }
          this.current = loaded;
          this.playlistManager.markPlayingTrack(next);
          this.logger?.info(
            { title: next.title, artist: next.artist, bytesPerSecond: loaded.bytesPerSecond },
            'Diffusion de la piste suivante (moteur Node.js)'
          );
          return;
        } catch (err) {
          this.logger?.warn(
            { err, filepath: next.filepath },
            'Impossible de lire le fichier MP3, passage à la piste suivante'
          );
        }
      }
    } finally {
      if (gen === this.trackGeneration) {
        this.loadingNext = false;
      }
    }
  }

  private async loadTrackBuffer(track: Track): Promise<LoadedAudioTrack> {
    const raw = await readFile(track.filepath);
    const data = stripId3Tags(raw);
    if (data.length === 0) {
      throw new Error(`Fichier MP3 vide ou illisible : ${track.filename}`);
    }

    let bytesPerSecond = DEFAULT_BYTES_PER_SECOND;
    if (typeof track.duration === 'number' && track.duration > 0) {
      const estimated = Math.round(data.length / track.duration);
      if (Number.isFinite(estimated) && estimated >= 8_000 && estimated <= 64_000) {
        bytesPerSecond = estimated;
      }
    }

    return {
      track,
      data,
      offset: 0,
      bytesPerSecond
    };
  }
}
