import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { resolveResumeTarget } from '../src/services/playbackResume.js';
import { PlaylistManager, type TrackInput } from '../src/services/playlistManager.js';
import { RadioStateStore } from '../src/services/radioStateStore.js';
import { createSilentMp3Frame, NodeStreamEngine } from '../src/services/nodeStreamEngine.js';

function makeTrack(name: string, duration = 120): TrackInput {
  return {
    filename: `${name}.mp3`,
    relativePath: `${name}.mp3`,
    filepath: `/music/${name}.mp3`,
    title: name,
    artist: 'Beyond',
    album: '',
    duration,
    format: 'MPEG'
  };
}

describe('Persistance d’état et reprise après redémarrage', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('sauvegarde et recharge atomiquement l’état de la playlist sur disque', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'beyond-state-'));
    tempDirs.push(tmpDir);
    const stateFile = path.join(tmpDir, 'radio-state.json');

    const store = new RadioStateStore(stateFile);
    expect(await store.load()).toBeNull();

    store.save({ orderedTrackIds: ['a', 'b'], currentTrackId: 'a', startedAt: '2026-01-01T00:00:00.000Z' });
    store.save({ orderedTrackIds: ['b', 'a'], currentTrackId: 'b', startedAt: '2026-01-01T00:02:00.000Z' });
    await store.flush();

    const loaded = await store.load();
    expect(loaded).toMatchObject({
      version: 1,
      orderedTrackIds: ['b', 'a'],
      currentTrackId: 'b',
      startedAt: '2026-01-01T00:02:00.000Z'
    });
  });

  it('ignore proprement un fichier d’état corrompu', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'beyond-state-corrupt-'));
    tempDirs.push(tmpDir);
    const stateFile = path.join(tmpDir, 'radio-state.json');
    await writeFile(stateFile, '{not valid json', 'utf8');

    const store = new RadioStateStore(stateFile);
    expect(await store.load()).toBeNull();
  });

  it('restaure l’ordre Drag & Drop au redémarrage tout en ajoutant les nouveaux fichiers', () => {
    const firstRun = new PlaylistManager();
    firstRun.syncTracks([makeTrack('Alpha'), makeTrack('Beta'), makeTrack('Gamma')]);
    const initial = firstRun.getPublicPlaylist();
    const [alpha, beta, gamma] = initial;
    if (!alpha || !beta || !gamma) {
      throw new Error('Pistes manquantes');
    }

    firstRun.reorder([gamma.id, alpha.id, beta.id]);
    const savedOrder = firstRun.getOrderedTrackIds();

    const secondRun = new PlaylistManager();
    secondRun.setPreferredOrder(savedOrder);
    secondRun.syncTracks([makeTrack('Alpha'), makeTrack('Delta'), makeTrack('Gamma')]);
    expect(secondRun.getPublicPlaylist().map((t) => t.title)).toEqual(['Gamma', 'Alpha', 'Delta']);
  });

  it('calcule la piste et l’offset de reprise au milieu d’un morceau ou après une pause', () => {
    const pm = new PlaylistManager();
    pm.syncTracks([makeTrack('Alpha', 100), makeTrack('Beta', 100), makeTrack('Gamma', 100)]);
    const tracks = pm.getTracks();
    const [first, second] = tracks;
    if (!first || !second) {
      throw new Error('Pistes manquantes');
    }

    const baseMs = Date.parse('2026-01-01T12:00:00.000Z');
    const iso = new Date(baseMs).toISOString();
    const orderedTrackIds = tracks.map((t) => t.id);

    const midTrack = resolveResumeTarget(
      tracks,
      { version: 1, orderedTrackIds, currentTrackId: second.id, startedAt: iso, updatedAt: iso },
      baseMs + 35_000
    );
    expect(midTrack?.track.title).toBe('Beta');
    expect(midTrack?.offsetSeconds).toBe(35);

    const afterIdle = resolveResumeTarget(
      tracks,
      { version: 1, orderedTrackIds, currentTrackId: first.id, startedAt: iso, updatedAt: iso },
      baseMs + 240_000
    );
    expect(afterIdle?.track.title).toBe('Gamma');
    expect(afterIdle?.offsetSeconds).toBe(40);
  });

  it('reprend la bonne piste dans NodeStreamEngine après un redémarrage simulé', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'beyond-resume-'));
    tempDirs.push(tmpDir);

    const frame = createSilentMp3Frame();
    const track1Path = path.join(tmpDir, 'track1.mp3');
    const track2Path = path.join(tmpDir, 'track2.mp3');
    await writeFile(track1Path, Buffer.concat(Array.from({ length: 200 }, () => frame)));
    await writeFile(track2Path, Buffer.concat(Array.from({ length: 200 }, () => frame)));

    const playlist = new PlaylistManager();
    playlist.syncTracks([
      { ...makeTrack('Track 1', 10), filepath: track1Path },
      { ...makeTrack('Track 2', 10), filepath: track2Path }
    ]);
    const second = playlist.getTracks()[1];
    if (!second) {
      throw new Error('Seconde piste manquante');
    }

    const startedAt = new Date(Date.now() - 3_000).toISOString();
    const engine = new NodeStreamEngine(playlist);
    engine.start({
      version: 1,
      orderedTrackIds: playlist.getOrderedTrackIds(),
      currentTrackId: second.id,
      startedAt,
      updatedAt: startedAt
    });

    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(playlist.getNowPlaying()?.trackId).toBe(second.id);
    expect(playlist.getNextTrack()?.title).toBe('Track 1');
    engine.stop();
  });
});
