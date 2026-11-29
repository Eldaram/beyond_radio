import type { FastifyInstance } from 'fastify';
import type { AppConfig } from '../config/env.js';
import type { NodeStreamEngine } from '../services/nodeStreamEngine.js';
import type { PlaylistManager } from '../services/playlistManager.js';
import type { RadioStatus } from '../types/track.js';

export interface PublicRoutesDeps {
  config: AppConfig;
  playlistManager: PlaylistManager;
  nodeStreamEngine?: NodeStreamEngine;
}

export async function registerPublicRoutes(
  app: FastifyInstance,
  deps: PublicRoutesDeps
): Promise<void> {
  const { config, playlistManager, nodeStreamEngine } = deps;

  if (nodeStreamEngine) {
    const streamPath = config.STREAM_PUBLIC_URL.startsWith('/')
      ? config.STREAM_PUBLIC_URL
      : '/stream';

    app.get(streamPath, async (_request, reply) => {
      reply.hijack();
      nodeStreamEngine.attachClient(reply.raw);
    });
  }

  app.get('/api/health', async () => {
    return {
      status: 'ok',
      service: 'beyond-radio',
      timestamp: new Date().toISOString()
    };
  });

  app.get('/api/status', async (): Promise<RadioStatus> => {
    return {
      online: true,
      streamUrl: config.STREAM_PUBLIC_URL,
      nowPlaying: playlistManager.getNowPlaying(),
      totalTracks: playlistManager.size(),
      listeners: nodeStreamEngine ? nodeStreamEngine.getListenerCount() : null,
      listenerAuthEnabled: config.ENABLE_LISTENER_AUTH,
      updatedAt: new Date().toISOString()
    };
  });

  app.get('/api/playlist', async () => {
    return {
      tracks: playlistManager.getPublicPlaylist(),
      total: playlistManager.size(),
      nowPlaying: playlistManager.getNowPlaying()
    };
  });
}
