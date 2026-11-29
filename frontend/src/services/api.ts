import type {
  NowPlaying,
  PlaylistResponse,
  RadioStatus,
  ReloadResponse,
  Track
} from '@/types/radio';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const contentType = response.headers.get('content-type') ?? '';
  const body = contentType.includes('application/json') ? await response.json() : null;

  if (!response.ok) {
    const message =
      (body && typeof body.message === 'string' && body.message) ||
      `Erreur HTTP ${response.status}`;
    throw new ApiError(response.status, message);
  }

  return body as T;
}

function adminHeaders(password: string, withJsonBody = false): HeadersInit {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${password}`
  };
  if (withJsonBody) {
    headers['Content-Type'] = 'application/json';
  }
  return headers;
}

export const radioApi = {
  getStatus(): Promise<RadioStatus> {
    return requestJson<RadioStatus>('/api/status');
  },

  getPlaylist(): Promise<PlaylistResponse> {
    return requestJson<PlaylistResponse>('/api/playlist');
  },

  verifyAdmin(password: string): Promise<{ authenticated: boolean }> {
    return requestJson<{ authenticated: boolean }>('/api/admin/verify', {
      method: 'POST',
      headers: adminHeaders(password)
    });
  },

  getAdminPlaylist(password: string): Promise<PlaylistResponse> {
    return requestJson<PlaylistResponse>('/api/admin/playlist', {
      headers: adminHeaders(password)
    });
  },

  reorderPlaylist(
    password: string,
    orderedIds: string[]
  ): Promise<{ message: string; tracks: Track[]; total: number }> {
    return requestJson('/api/admin/playlist/reorder', {
      method: 'PUT',
      headers: adminHeaders(password, true),
      body: JSON.stringify({ orderedIds })
    });
  },

  playTrackNow(
    password: string,
    trackId: string
  ): Promise<{ message: string; nowPlaying: NowPlaying }> {
    return requestJson(`/api/admin/play/${encodeURIComponent(trackId)}`, {
      method: 'POST',
      headers: adminHeaders(password)
    });
  },

  skipTrack(password: string): Promise<{ message: string }> {
    return requestJson('/api/admin/skip', {
      method: 'POST',
      headers: adminHeaders(password)
    });
  },

  reloadMusic(password: string): Promise<ReloadResponse> {
    return requestJson<ReloadResponse>('/api/admin/reload', {
      method: 'POST',
      headers: adminHeaders(password)
    });
  }
};

