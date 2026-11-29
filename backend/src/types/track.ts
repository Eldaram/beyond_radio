export interface Track {
  id: string;
  filename: string;
  relativePath: string;
  filepath: string;
  title: string;
  artist: string;
  album: string;
  duration: number | null;
  format: string;
  order: number;
  addedAt: string;
}

export interface PublicTrack {
  id: string;
  filename: string;
  title: string;
  artist: string;
  album: string;
  duration: number | null;
  format: string;
  order: number;
}

export interface NowPlaying {
  trackId: string | null;
  title: string;
  artist: string;
  album: string;
  duration: number | null;
  startedAt: string;
}

export interface RadioStatus {
  online: boolean;
  streamUrl: string;
  nowPlaying: NowPlaying | null;
  totalTracks: number;
  listeners: number | null;
  listenerAuthEnabled: boolean;
  updatedAt: string;
}

export function toPublicTrack(track: Track): PublicTrack {
  return {
    id: track.id,
    filename: track.filename,
    title: track.title,
    artist: track.artist,
    album: track.album,
    duration: track.duration,
    format: track.format,
    order: track.order
  };
}

