import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fastifyStatic from '@fastify/static';
import { loadConfig, loadDotEnvFiles, type AppConfig } from './config/env.js';
import { createListenerAuthHook } from './middlewares/auth.js';
import { registerAdminRoutes } from './routes/admin.js';
import { registerPublicRoutes } from './routes/public.js';
import { MusicWatcher, type MusicWatcherLike } from './services/musicWatcher.js';
import {
  NodeStreamEngine,
  type StreamControllerLike
} from './services/nodeStreamEngine.js';
import { PlaylistManager } from './services/playlistManager.js';
import { RadioStateStore } from './services/radioStateStore.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(MODULE_DIR, '../..');

function resolveFrontendDistDir(config: AppConfig): string | null {
  if (config.FRONTEND_DIST_DIR) {
    const explicit = path.resolve(PROJECT_ROOT, config.FRONTEND_DIST_DIR);
    return existsSync(path.join(explicit, 'index.html')) ? explicit : null;
  }

  if (config.NODE_ENV === 'test') {
    return null;
  }

  const candidates = [
    path.resolve(PROJECT_ROOT, 'frontend/dist'),
    path.resolve(PROJECT_ROOT, 'public')
  ];

  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }

  return null;
}

export interface BuildAppOptions {
  config?: AppConfig;
  playlistManager?: PlaylistManager;
  musicWatcher?: MusicWatcherLike;
  streamController?: StreamControllerLike;
  nodeStreamEngine?: NodeStreamEngine;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions = {}): Promise<{
  app: FastifyInstance;
  config: AppConfig;
  playlistManager: PlaylistManager;
  musicWatcher: MusicWatcherLike;
  nodeStreamEngine: NodeStreamEngine | null;
}> {
  const config = options.config ?? loadConfig();

  const app = Fastify({
    logger:
      options.logger ??
      (config.NODE_ENV === 'test'
        ? false
        : {
            level: config.NODE_ENV === 'production' ? 'info' : 'debug'
          })
  });

  await app.register(helmet, {
    contentSecurityPolicy: false
  });

  await app.register(cors, {
    origin: config.CORS_ORIGIN === '*' ? true : config.CORS_ORIGIN.split(',').map((s) => s.trim()),
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Password']
  });

  // Hook optionnel Phase 2 : authentification auditeur via en-tête reverse proxy
  app.addHook('onRequest', createListenerAuthHook(config.ENABLE_LISTENER_AUTH));

  const resolvedMusicDir = path.isAbsolute(config.MUSIC_DIR)
    ? config.MUSIC_DIR
    : path.resolve(PROJECT_ROOT, config.MUSIC_DIR);

  const playlistManager = options.playlistManager ?? new PlaylistManager();
  const musicWatcher =
    options.musicWatcher ?? new MusicWatcher(resolvedMusicDir, playlistManager, app.log);

  const nodeStreamEngine =
    options.nodeStreamEngine ??
    (!options.streamController
      ? new NodeStreamEngine(playlistManager, {
          radioName: config.RADIO_NAME,
          logger: app.log
        })
      : null);

  const streamController: StreamControllerLike =
    options.streamController ?? (nodeStreamEngine as NodeStreamEngine);

  await registerPublicRoutes(app, {
    config,
    playlistManager,
    nodeStreamEngine: nodeStreamEngine ?? undefined
  });

  await registerAdminRoutes(app, {
    adminPassword: config.ADMIN_PASSWORD,
    playlistManager,
    musicWatcher,
    streamController
  });

  // Service des fichiers statiques du frontend Vue 3 (SPA)
  const frontendDistDir = resolveFrontendDistDir(config);
  if (frontendDistDir) {
    await app.register(fastifyStatic, {
      root: frontendDistDir,
      prefix: '/',
      wildcard: false
    });

    app.setNotFoundHandler(async (request, reply) => {
      if (
        request.method === 'GET' &&
        !request.url.startsWith('/api/') &&
        !request.url.startsWith('/stream')
      ) {
        return reply.sendFile('index.html');
      }
      return reply.code(404).send({
        error: 'NotFound',
        message: 'Ressource introuvable.'
      });
    });

    app.log.info({ frontendDistDir }, 'Frontend statique SPA servi par Fastify');
  }

  return { app, config, playlistManager, musicWatcher, nodeStreamEngine };
}

export async function startServer(): Promise<void> {
  loadDotEnvFiles([process.cwd(), PROJECT_ROOT]);

  const { app, config, playlistManager, musicWatcher, nodeStreamEngine } = await buildApp();

  const resolvedMusicDir = path.isAbsolute(config.MUSIC_DIR)
    ? config.MUSIC_DIR
    : path.resolve(PROJECT_ROOT, config.MUSIC_DIR);
  const resolvedStateFile = path.isAbsolute(config.STATE_FILE_PATH)
    ? config.STATE_FILE_PATH
    : path.resolve(PROJECT_ROOT, config.STATE_FILE_PATH);

  await mkdir(resolvedMusicDir, { recursive: true });

  const stateStore = new RadioStateStore(resolvedStateFile, app.log);
  const savedState = await stateStore.load();
  if (savedState && savedState.orderedTrackIds.length > 0) {
    playlistManager.setPreferredOrder(savedState.orderedTrackIds);
    app.log.info(
      { savedTrackCount: savedState.orderedTrackIds.length, currentTrackId: savedState.currentTrackId },
      'État sauvegardé de la playlist chargé depuis le disque'
    );
  }

  await musicWatcher.start();

  playlistManager.setOnChange(() => {
    const nowPlaying = playlistManager.getNowPlaying();
    stateStore.save({
      orderedTrackIds: playlistManager.getOrderedTrackIds(),
      currentTrackId: nowPlaying?.trackId ?? null,
      startedAt: nowPlaying?.startedAt ?? null
    });
  });

  nodeStreamEngine?.start(savedState);

  let isShuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;
    app.log.info({ signal, pid: process.pid }, 'Arrêt gracieux de Beyond Radio...');
    nodeStreamEngine?.stop();
    await musicWatcher.stop();
    await stateStore.flush();
    await app.close();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('uncaughtException', (err) => {
    app.log.fatal({ err, pid: process.pid }, 'Exception non capturée, arrêt du processus');
    void shutdown('uncaughtException');
  });
  process.on('unhandledRejection', (reason) => {
    app.log.error({ err: reason, pid: process.pid }, 'Promesse rejetée non gérée');
  });

  await app.listen({
    host: config.HOST,
    port: config.PORT
  });

  app.log.info(
    { pid: process.pid, musicDir: resolvedMusicDir, stateFile: resolvedStateFile },
    `Beyond Radio opérationnel sur http://${config.HOST}:${config.PORT}`
  );
}

const isDirectExecution =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  startServer().catch((err) => {
    console.error('Erreur fatale au démarrage de Beyond Radio :', err);
    process.exit(1);
  });
}
