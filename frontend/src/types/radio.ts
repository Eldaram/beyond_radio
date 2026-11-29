export interface Track {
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

export interface PlaylistResponse {
  tracks: Track[];
  total: number;
  nowPlaying: NowPlaying | null;
}

export interface ReloadResponse {
  message: string;
  summary: {
    total: number;
    added: number;
    removed: number;
  };
  tracks: Track[];
  total: number;
}

