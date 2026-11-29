import { describe, expect, it } from 'vitest';
import { PlaylistManager, type TrackInput } from '../src/services/playlistManager.js';

function makeTrack(name: string, artist = 'Artist'): TrackInput {
  return {
    filename: `${name}.mp3`,
    relativePath: `${name}.mp3`,
    filepath: `/music/${name}.mp3`,
    title: name,
    artist,
    album: 'Beyond Sessions',
    duration: 180,
    format: 'MPEG'
  };
}

describe('PlaylistManager', () => {
  it('synchronise les pistes et boucle avec getNextTrack()', () => {
    const pm = new PlaylistManager();
    const res = pm.syncTracks([makeTrack('Alpha'), makeTrack('Beta'), makeTrack('Gamma')]);

    expect(res).toEqual({ total: 3, added: 3, removed: 0 });
    expect(pm.getNextTrack()?.title).toBe('Alpha');
    expect(pm.getNextTrack()?.title).toBe('Beta');
    expect(pm.getNextTrack()?.title).toBe('Gamma');
    // Boucle infinie
    expect(pm.getNextTrack()?.title).toBe('Alpha');
  });

  it('réorganise la playlist (Drag & Drop) et préserve cet ordre lors d’un reload', () => {
    const pm = new PlaylistManager();
    pm.syncTracks([makeTrack('Track A'), makeTrack('Track B'), makeTrack('Track C')]);

    const initial = pm.getPublicPlaylist();
    const reordered = pm.reorder([initial[2].id, initial[0].id, initial[1].id]);
    expect(reordered.map((t) => t.title)).toEqual(['Track C', 'Track A', 'Track B']);

    // Resynchronisation avec ajout d'une nouvelle piste et suppression de Track A
    const summary = pm.syncTracks([
      makeTrack('Track B'),
      makeTrack('Track C'),
      makeTrack('Track D')
    ]);

    expect(summary).toEqual({ total: 3, added: 1, removed: 1 });
    expect(pm.getPublicPlaylist().map((t) => t.title)).toEqual([
      'Track C',
      'Track B',
      'Track D'
    ]);
  });

  it('rejette une réorganisation contenant des doublons ou des IDs inconnus', () => {
    const pm = new PlaylistManager();
    pm.syncTracks([makeTrack('One'), makeTrack('Two')]);
    const tracks = pm.getPublicPlaylist();

    expect(() => pm.reorder([tracks[0].id, tracks[0].id])).toThrow(/double/);
    expect(() => pm.reorder(['unknown-id'])).toThrow(/introuvable/);
  });

  it('met à jour nowPlaying et positionne le curseur sur la piste suivante lors de markPlayingTrack', () => {
    const pm = new PlaylistManager();
    pm.syncTracks([makeTrack('First'), makeTrack('Second'), makeTrack('Third')]);
    const tracks = pm.getTracks();

    const now = pm.markPlayingTrack(tracks[1]);
    expect(now.title).toBe('Second');
    expect(pm.getNextTrack()?.title).toBe('Third');
  });
});

