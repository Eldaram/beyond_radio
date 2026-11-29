import { createHash } from 'node:crypto';
import type { NowPlaying, PublicTrack, Track } from '../types/track.js';
import { toPublicTrack } from '../types/track.js';

export type TrackInput = Omit<Track, 'id' | 'order' | 'addedAt'>;

export function generateTrackId(relativePath: string): string {
  const normalized = relativePath.replace(/\\/g, '/').toLowerCase();
  return createHash('sha256').update(normalized).digest('hex').slice(0, 16);
}

export class PlaylistManager {
  private tracks: Track[] = [];
  private cursor = 0;
  private nowPlaying: NowPlaying | null = null;

  public getTracks(): Track[] {
    return this.tracks.map((track) => ({ ...track }));
  }

  public getPublicPlaylist(): PublicTrack[] {
    return this.tracks.map(toPublicTrack);
  }

  public getTrackById(id: string): Track | undefined {
    const found = this.tracks.find((track) => track.id === id);
    return found ? { ...found } : undefined;
  }

  public getTrackByFilepath(filepath: string): Track | undefined {
    const normalized = filepath.replace(/\\/g, '/');
    const found = this.tracks.find(
      (track) => track.filepath.replace(/\\/g, '/') === normalized
    );
    return found ? { ...found } : undefined;
  }

  public size(): number {
    return this.tracks.length;
  }

  /**
   * Synchronise la playlist à partir d'un scan complet du dossier /music
   * tout en préservant l'ordre personnalisé (Drag & Drop) des pistes existantes.
   */
  public syncTracks(inputs: TrackInput[]): {
    total: number;
    added: number;
    removed: number;
  } {
    const incomingMap = new Map<string, TrackInput>();
    for (const input of inputs) {
      const id = generateTrackId(input.relativePath);
      incomingMap.set(id, input);
    }

    const previousIds = new Set(this.tracks.map((t) => t.id));
    const nextTracks: Track[] = [];
    let removed = 0;

    // 1. Conserver les pistes encore présentes dans leur ordre personnalisé
    for (const existing of this.tracks) {
      const updatedInput = incomingMap.get(existing.id);
      if (updatedInput) {
        nextTracks.push({
          ...updatedInput,
          id: existing.id,
          order: nextTracks.length,
          addedAt: existing.addedAt
        });
        incomingMap.delete(existing.id);
      } else {
        removed += 1;
      }
    }

    // 2. Ajouter les nouvelles pistes triées par chemin relatif à la fin
    const newEntries = Array.from(incomingMap.entries()).sort(([, a], [, b]) =>
      a.relativePath.localeCompare(b.relativePath)
    );

    const now = new Date().toISOString();
    let added = 0;
    for (const [id, input] of newEntries) {
      if (!previousIds.has(id)) {
        added += 1;
      }
      nextTracks.push({
        ...input,
        id,
        order: nextTracks.length,
        addedAt: now
      });
    }

    this.tracks = nextTracks;
    if (this.tracks.length === 0) {
      this.cursor = 0;
    } else {
      this.cursor = this.cursor % this.tracks.length;
    }

    return {
      total: this.tracks.length,
      added,
      removed
    };
  }

  public upsertTrack(input: TrackInput): Track {
    const id = generateTrackId(input.relativePath);
    const existingIndex = this.tracks.findIndex((t) => t.id === id);

    if (existingIndex >= 0) {
      const updated: Track = {
        ...input,
        id,
        order: existingIndex,
        addedAt: this.tracks[existingIndex].addedAt
      };
      this.tracks[existingIndex] = updated;
      return { ...updated };
    }

    const created: Track = {
      ...input,
      id,
      order: this.tracks.length,
      addedAt: new Date().toISOString()
    };
    this.tracks.push(created);
    return { ...created };
  }

  public removeByRelativePath(relativePath: string): boolean {
    const id = generateTrackId(relativePath);
    const before = this.tracks.length;
    this.tracks = this.tracks.filter((t) => t.id !== id);
    if (this.tracks.length === before) {
      return false;
    }
    this.reindex();
    if (this.tracks.length === 0) {
      this.cursor = 0;
    } else if (this.cursor >= this.tracks.length) {
      this.cursor = 0;
    }
    return true;
  }

  /**
   * Réorganise la playlist selon la liste d'IDs reçue du backoffice (Drag & Drop).
   * Les pistes éventuellement non mentionnées sont conservées en fin de liste.
   */
  public reorder(orderedIds: string[]): PublicTrack[] {
    const uniqueIds = new Set(orderedIds);
    if (uniqueIds.size !== orderedIds.length) {
      throw new Error('La liste de réorganisation contient des identifiants en double.');
    }

    const byId = new Map(this.tracks.map((track) => [track.id, track]));
    const reordered: Track[] = [];

    for (const id of orderedIds) {
      const track = byId.get(id);
      if (!track) {
        throw new Error(`Piste introuvable dans la playlist : ${id}`);
      }
      reordered.push(track);
      byId.delete(id);
    }

    // Ajouter les pistes restantes (cas d'ajout concurrent pendant le Drag & Drop)
    for (const remaining of byId.values()) {
      reordered.push(remaining);
    }

    this.tracks = reordered;
    this.reindex();

    // Repositionner le curseur juste après le titre actuellement joué si connu
    if (this.nowPlaying?.trackId) {
      const playingIdx = this.tracks.findIndex((t) => t.id === this.nowPlaying?.trackId);
      if (playingIdx >= 0 && this.tracks.length > 0) {
        this.cursor = (playingIdx + 1) % this.tracks.length;
      }
    }

    return this.getPublicPlaylist();
  }

  /**
   * Retourne la prochaine piste dans l'ordre de la playlist (boucle infinie).
   */
  public getNextTrack(): Track | null {
    if (this.tracks.length === 0) {
      return null;
    }

    const safeIndex = this.cursor % this.tracks.length;
    const track = this.tracks[safeIndex];
    this.cursor = (safeIndex + 1) % this.tracks.length;
    return { ...track };
  }

  /**
   * Définit le titre en cours lors d'une lecture forcée par l'administrateur
   * et place le curseur sur la piste suivante de la playlist.
   */
  public markPlayingTrack(track: Track): NowPlaying {
    const idx = this.tracks.findIndex((t) => t.id === track.id);
    if (idx >= 0 && this.tracks.length > 0) {
      this.cursor = (idx + 1) % this.tracks.length;
    }

    this.nowPlaying = {
      trackId: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      duration: track.duration,
      startedAt: new Date().toISOString()
    };

    return { ...this.nowPlaying };
  }

  public updateNowPlayingFromMetadata(meta: {
    title?: string;
    artist?: string;
    album?: string;
    filename?: string;
  }): NowPlaying {
    const matched = meta.filename ? this.getTrackByFilepath(meta.filename) : undefined;

    if (matched) {
      this.nowPlaying = {
        trackId: matched.id,
        title: meta.title?.trim() || matched.title,
        artist: meta.artist?.trim() || matched.artist,
        album: meta.album?.trim() || matched.album,
        duration: matched.duration,
        startedAt: new Date().toISOString()
      };
    } else {
      this.nowPlaying = {
        trackId: null,
        title: meta.title?.trim() || 'Beyond Radio Live',
        artist: meta.artist?.trim() || 'Beyond Radio',
        album: meta.album?.trim() || '',
        duration: null,
        startedAt: new Date().toISOString()
      };
    }

    return { ...this.nowPlaying };
  }

  public getNowPlaying(): NowPlaying | null {
    return this.nowPlaying ? { ...this.nowPlaying } : null;
  }

  private reindex(): void {
    this.tracks = this.tracks.map((track, idx) => ({
      ...track,
      order: idx
    }));
  }
}

