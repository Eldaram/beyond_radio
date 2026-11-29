import { afterEach, describe, expect, it, vi } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';
import { PlaylistManager } from '../src/services/playlistManager.js';
import type { StreamControllerLike } from '../src/services/nodeStreamEngine.js';
import type { MusicWatcherLike } from '../src/services/musicWatcher.js';

const ADMIN_PASS = 'TestAdminPasswordExactly30Chr!';

describe('API Fastify — Intégration Routes Publiques & Admin', () => {
  let app: FastifyInstance | null = null;

  afterEach(async () => {
    if (app) {
      await app.close();
      app = null;
    }
  });

  async function createTestServer(overrides?: { enableListenerAuth?: boolean }) {
    const config = loadConfig({
      NODE_ENV: 'test',
      ADMIN_PASSWORD: ADMIN_PASS,
      ENABLE_LISTENER_AUTH: overrides?.enableListenerAuth ? 'true' : 'false'
    });

    const playlistManager = new PlaylistManager();
    playlistManager.syncTracks([
      {
        filename: '01-horizon.mp3',
        relativePath: '01-horizon.mp3',
        filepath: '/music/01-horizon.mp3',
        title: 'Horizon',
        artist: 'Beyond Collective',
        album: 'Blue Wave',
        duration: 215,
        format: 'MPEG'
      },
      {
        filename: '02-midnight.mp3',
        relativePath: '02-midnight.mp3',
        filepath: '/music/02-midnight.mp3',
        title: 'Midnight Drift',
        artist: 'Neon Pulse',
        album: 'Blue Wave',
        duration: 198,
        format: 'MPEG'
      }
    ]);

    const streamController: StreamControllerLike = {
      playNow: vi.fn().mockResolvedValue(undefined),
      skip: vi.fn().mockResolvedValue(undefined),
      ping: vi.fn().mockResolvedValue(true)
    };

    const musicWatcher: MusicWatcherLike = {
      start: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
      reload: vi.fn().mockResolvedValue({ total: 2, added: 0, removed: 0 })
    };

    const built = await buildApp({
      config,
      playlistManager,
      streamController,
      musicWatcher,
      logger: false
    });

    app = built.app;
    return { app: built.app, playlistManager, streamController, musicWatcher };
  }

  it('expose /api/health, /api/status et /api/playlist sans authentification en Phase 1', async () => {
    const { app: server } = await createTestServer();

    const health = await server.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json().status).toBe('ok');

    const status = await server.inject({ method: 'GET', url: '/api/status' });
    expect(status.statusCode).toBe(200);
    expect(status.json()).toMatchObject({
      online: true,
      streamUrl: '/stream',
      totalTracks: 2,
      listenerAuthEnabled: false
    });

    const playlist = await server.inject({ method: 'GET', url: '/api/playlist' });
    expect(playlist.statusCode).toBe(200);
    expect(playlist.json().tracks).toHaveLength(2);
    expect(playlist.json().tracks[0]).not.toHaveProperty('filepath');
  });

  it('bloque /api/admin/* sans mot de passe valide et autorise avec le mot de passe 30 chars', async () => {
    const { app: server } = await createTestServer();

    const unauth = await server.inject({ method: 'POST', url: '/api/admin/verify' });
    expect(unauth.statusCode).toBe(401);

    const wrong = await server.inject({
      method: 'POST',
      url: '/api/admin/verify',
      headers: { authorization: 'Bearer wrong-password-value' }
    });
    expect(wrong.statusCode).toBe(401);

    const valid = await server.inject({
      method: 'POST',
      url: '/api/admin/verify',
      headers: { authorization: `Bearer ${ADMIN_PASS}` }
    });
    expect(valid.statusCode).toBe(200);
    expect(valid.json()).toEqual({ authenticated: true });
  });

  it('permet de réorganiser la playlist, forcer la lecture, sauter et recharger la musique', async () => {
    const { app: server, playlistManager, streamController, musicWatcher } =
      await createTestServer();

    const tracks = playlistManager.getPublicPlaylist();
    const reversedIds = [tracks[1].id, tracks[0].id];

    // 1. Reorder
    const reorderRes = await server.inject({
      method: 'PUT',
      url: '/api/admin/playlist/reorder',
      headers: { authorization: `Bearer ${ADMIN_PASS}` },
      payload: { orderedIds: reversedIds }
    });
    expect(reorderRes.statusCode).toBe(200);
    expect(reorderRes.json().tracks.map((t: { title: string }) => t.title)).toEqual([
      'Midnight Drift',
      'Horizon'
    ]);

    // 2. Force immediate play
    const playRes = await server.inject({
      method: 'POST',
      url: `/api/admin/play/${tracks[0].id}`,
      headers: { authorization: `Bearer ${ADMIN_PASS}` }
    });
    expect(playRes.statusCode).toBe(200);
    expect(streamController.playNow).toHaveBeenCalledWith('/music/01-horizon.mp3');
    expect(playRes.json().nowPlaying.title).toBe('Horizon');

    // 3. Skip track
    const skipRes = await server.inject({
      method: 'POST',
      url: '/api/admin/skip',
      headers: { authorization: `Bearer ${ADMIN_PASS}` }
    });
    expect(skipRes.statusCode).toBe(200);
    expect(streamController.skip).toHaveBeenCalledTimes(1);

    // 4. Manual reload
    const reloadRes = await server.inject({
      method: 'POST',
      url: '/api/admin/reload',
      headers: { authorization: `Bearer ${ADMIN_PASS}` }
    });
    expect(reloadRes.statusCode).toBe(200);
    expect(musicWatcher.reload).toHaveBeenCalledTimes(1);
    expect(reloadRes.json().total).toBe(2);
  });

  it('applique le hook Phase 2 lorsque ENABLE_LISTENER_AUTH=true', async () => {
    const { app: server } = await createTestServer({ enableListenerAuth: true });

    const denied = await server.inject({ method: 'GET', url: '/api/status' });
    expect(denied.statusCode).toBe(401);

    const allowed = await server.inject({
      method: 'GET',
      url: '/api/status',
      headers: { 'remote-user': 'auditeur@beyond.fm' }
    });
    expect(allowed.statusCode).toBe(200);

    const health = await server.inject({ method: 'GET', url: '/api/health' });
    expect(health.statusCode).toBe(200);
  });
});
