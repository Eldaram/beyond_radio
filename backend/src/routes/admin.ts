import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createAdminAuthHook } from '../middlewares/auth.js';
import type { MusicWatcherLike } from '../services/musicWatcher.js';
import type { StreamControllerLike } from '../services/nodeStreamEngine.js';
import type { PlaylistManager } from '../services/playlistManager.js';

const reorderSchema = z.object({
  orderedIds: z.array(z.string().min(1)).min(0)
});

export interface AdminRoutesDeps {
  adminPassword: string;
  playlistManager: PlaylistManager;
  musicWatcher: MusicWatcherLike;
  streamController: StreamControllerLike;
}

export async function registerAdminRoutes(
  app: FastifyInstance,
  deps: AdminRoutesDeps
): Promise<void> {
  const { adminPassword, playlistManager, musicWatcher, streamController } = deps;
  const requireAdminAuth = createAdminAuthHook(adminPassword);

  app.register(async (adminScope) => {
    adminScope.addHook('preHandler', requireAdminAuth);

    adminScope.post('/api/admin/verify', async () => {
      return {
        authenticated: true
      };
    });

    adminScope.get('/api/admin/playlist', async () => {
      return {
        tracks: playlistManager.getPublicPlaylist(),
        total: playlistManager.size(),
        nowPlaying: playlistManager.getNowPlaying()
      };
    });

    adminScope.put('/api/admin/playlist/reorder', async (request, reply) => {
      const parsed = reorderSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'BadRequest',
          message: 'Payload invalide : orderedIds (tableau de chaînes) attendu.'
        });
      }

      try {
        const tracks = playlistManager.reorder(parsed.data.orderedIds);
        return {
          message: 'Playlist réorganisée avec succès.',
          tracks,
          total: tracks.length
        };
      } catch (err) {
        return reply.code(400).send({
          error: 'ReorderError',
          message: err instanceof Error ? err.message : 'Erreur de réorganisation.'
        });
      }
    });

    adminScope.post<{ Params: { id: string } }>(
      '/api/admin/play/:id',
      async (request, reply) => {
        const track = playlistManager.getTrackById(request.params.id);
        if (!track) {
          return reply.code(404).send({
            error: 'NotFound',
            message: 'Morceau introuvable dans la playlist.'
          });
        }

        try {
          await streamController.playNow(track.filepath);
          const nowPlaying = playlistManager.markPlayingTrack(track);
          return {
            message: `Lecture immédiate lancée : ${track.artist} — ${track.title}`,
            nowPlaying
          };
        } catch (err) {
          request.log.error({ err, trackId: track.id }, 'Échec lecture immédiate du flux audio');
          return reply.code(502).send({
            error: 'StreamUnavailable',
            message:
              err instanceof Error
                ? err.message
                : 'Impossible de piloter le flux audio pour la lecture immédiate.'
          });
        }
      }
    );

    adminScope.post('/api/admin/skip', async (request, reply) => {
      try {
        await streamController.skip();
        return {
          message: 'Passage à la piste suivante effectué.'
        };
      } catch (err) {
        request.log.error({ err }, 'Échec du changement de piste');
        return reply.code(502).send({
          error: 'StreamUnavailable',
          message:
            err instanceof Error
              ? err.message
              : 'Impossible de passer à la piste suivante.'
        });
      }
    });

    adminScope.post('/api/admin/reload', async () => {
      const summary = await musicWatcher.reload();
      return {
        message: 'Dossier musique resynchronisé avec succès.',
        summary,
        tracks: playlistManager.getPublicPlaylist(),
        total: playlistManager.size()
      };
    });
  });
}
