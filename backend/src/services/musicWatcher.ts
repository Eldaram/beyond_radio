import { readdir } from 'node:fs/promises';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import { parseFile } from 'music-metadata';
import type { FastifyBaseLogger } from 'fastify';
import { PlaylistManager, type TrackInput } from './playlistManager.js';

const SUPPORTED_EXTENSIONS = new Set([
  '.mp3',
  '.flac',
  '.ogg',
  '.opus',
  '.wav',
  '.m4a',
  '.aac'
]);

export function isSupportedAudioFile(filepath: string): boolean {
  return SUPPORTED_EXTENSIONS.has(path.extname(filepath).toLowerCase());
}

export function parseFallbackMetadataFromFilename(filename: string): {
  title: string;
  artist: string;
} {
  const baseName = path.basename(filename, path.extname(filename)).trim();
  const separatorIdx = baseName.indexOf(' - ');
  if (separatorIdx > 0) {
    return {
      artist: baseName.slice(0, separatorIdx).trim() || 'Artiste inconnu',
      title: baseName.slice(separatorIdx + 3).trim() || baseName
    };
  }
  return {
    artist: 'Artiste inconnu',
    title: baseName || filename
  };
}

export interface MusicWatcherLike {
  start(): Promise<void>;
  stop(): Promise<void>;
  reload(): Promise<{ total: number; added: number; removed: number }>;
}

export class MusicWatcher implements MusicWatcherLike {
  private watcher: FSWatcher | null = null;

  constructor(
    private readonly musicDir: string,
    private readonly playlistManager: PlaylistManager,
    private readonly logger?: FastifyBaseLogger
  ) {}

  public async start(): Promise<void> {
    await this.reload();

    this.watcher = chokidar.watch(this.musicDir, {
      ignoreInitial: true,
      awaitWriteFinish: {
        stabilityThreshold: 800,
        pollInterval: 200
      }
    });

    this.watcher
      .on('add', (filepath) => {
        void this.handleFileUpsert(filepath);
      })
      .on('change', (filepath) => {
        void this.handleFileUpsert(filepath);
      })
      .on('unlink', (filepath) => {
        if (!isSupportedAudioFile(filepath)) return;
        const relativePath = path.relative(this.musicDir, filepath);
        const removed = this.playlistManager.removeByRelativePath(relativePath);
        if (removed) {
          this.logger?.info({ relativePath }, 'Piste audio supprimée de la playlist');
        }
      })
      .on('error', (error) => {
        this.logger?.error({ err: error }, 'Erreur du watcher chokidar sur /music');
      });
  }

  public async stop(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
      this.watcher = null;
    }
  }

  /**
   * Resynchronisation manuelle complète du dossier /music (déclenchée au démarrage
   * ou via le bouton « Recharger » du backoffice).
   */
  public async reload(): Promise<{ total: number; added: number; removed: number }> {
    const files = await this.collectAudioFiles(this.musicDir);
    const parsedTracks: TrackInput[] = [];

    for (const filepath of files) {
      const track = await this.extractTrackMetadata(filepath);
      if (track) {
        parsedTracks.push(track);
      }
    }

    const summary = this.playlistManager.syncTracks(parsedTracks);
    this.logger?.info(summary, 'Synchronisation du dossier /music terminée');
    return summary;
  }

  private async handleFileUpsert(filepath: string): Promise<void> {
    if (!isSupportedAudioFile(filepath)) return;
    const track = await this.extractTrackMetadata(filepath);
    if (track) {
      this.playlistManager.upsertTrack(track);
      this.logger?.info({ title: track.title, artist: track.artist }, 'Piste audio indexée');
    }
  }

  private async collectAudioFiles(dir: string): Promise<string[]> {
    const collected: string[] = [];

    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch (error) {
      this.logger?.warn({ dir, err: error }, 'Dossier /music inaccessible ou inexistant');
      return collected;
    }

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const nested = await this.collectAudioFiles(fullPath);
        collected.push(...nested);
      } else if (entry.isFile() && isSupportedAudioFile(fullPath)) {
        collected.push(fullPath);
      }
    }

    return collected.sort((a, b) => a.localeCompare(b));
  }

  private async extractTrackMetadata(filepath: string): Promise<TrackInput | null> {
    const filename = path.basename(filepath);
    const relativePath = path.relative(this.musicDir, filepath);
    const fallback = parseFallbackMetadataFromFilename(filename);
    const ext = path.extname(filename).replace('.', '').toUpperCase() || 'AUDIO';

    try {
      const metadata = await parseFile(filepath, { duration: true });
      return {
        filename,
        relativePath,
        filepath,
        title: metadata.common.title?.trim() || fallback.title,
        artist: metadata.common.artist?.trim() || fallback.artist,
        album: metadata.common.album?.trim() || '',
        duration:
          typeof metadata.format.duration === 'number' && Number.isFinite(metadata.format.duration)
            ? Math.round(metadata.format.duration)
            : null,
        format: metadata.format.container || ext
      };
    } catch (error) {
      this.logger?.warn(
        { filepath, err: error },
        'Extraction des métadonnées échouée, utilisation du nom de fichier'
      );
      return {
        filename,
        relativePath,
        filepath,
        title: fallback.title,
        artist: fallback.artist,
        album: '',
        duration: null,
        format: ext
      };
    }
  }
}

