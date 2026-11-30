import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import type { ServerResponse } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import {
  createSilentMp3Frame,
  NodeStreamEngine,
  stripId3Tags
} from '../src/services/nodeStreamEngine.js';
import { PlaylistManager } from '../src/services/playlistManager.js';

describe('NodeStreamEngine — Diffuseur MP3 autonome 100% Node.js', () => {
  const tempDirs: string[] = [];

  afterEach(async () => {
    for (const dir of tempDirs.splice(0)) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('supprime proprement les tags ID3v2 (pochette) et ID3v1 tout en gardant les trames MP3', () => {
    const id3PayloadSize = 200;
    const id3Header = Buffer.alloc(10 + id3PayloadSize, 0xaa);
    id3Header.write('ID3', 0, 'ascii');
    id3Header[3] = 3; // v2.3
    id3Header[4] = 0;
    id3Header[5] = 0;
    // Taille syncsafe pour 200 (0x00 0x00 0x01 0x48)
    id3Header[6] = 0;
    id3Header[7] = 0;
    id3Header[8] = (id3PayloadSize >> 7) & 0x7f;
    id3Header[9] = id3PayloadSize & 0x7f;

    const audioFrames = Buffer.concat([createSilentMp3Frame(), createSilentMp3Frame()]);

    const id3v1 = Buffer.alloc(128, 0x20);
    id3v1.write('TAG', 0, 'ascii');

    const fullFile = Buffer.concat([id3Header, audioFrames, id3v1]);
    const stripped = stripId3Tags(fullFile);

    expect(stripped.length).toBe(audioFrames.length);
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1] & 0xe0).toBe(0xe0);
  });

  it('diffuse un flux MP3 continu aux clients connectés et supporte playNow / skip', async () => {
    const tmpDir = await mkdtemp(path.join(os.tmpdir(), 'beyond-stream-'));
    tempDirs.push(tmpDir);

    const frame = createSilentMp3Frame();
    const track1Path = path.join(tmpDir, 'track1.mp3');
    const track2Path = path.join(tmpDir, 'track2.mp3');
    await writeFile(track1Path, Buffer.concat(Array.from({ length: 40 }, () => frame)));
    await writeFile(track2Path, Buffer.concat(Array.from({ length: 40 }, () => frame)));

    const playlist = new PlaylistManager();
    playlist.syncTracks([
      {
        filename: 'track1.mp3',
        relativePath: 'track1.mp3',
        filepath: track1Path,
        title: 'First Song',
        artist: 'Artist A',
        album: '',
        duration: 10,
        format: 'MPEG'
      },
      {
        filename: 'track2.mp3',
        relativePath: 'track2.mp3',
        filepath: track2Path,
        title: 'Second Song',
        artist: 'Artist B',
        album: '',
        duration: 10,
        format: 'MPEG'
      }
    ]);

    const engine = new NodeStreamEngine(playlist);
    engine.start();

    // Créer un faux ServerResponse basé sur PassThrough
    const stream = new PassThrough();
    const received: Buffer[] = [];
    let statusCode = 0;
    let headers: Record<string, string> = {};
    stream.on('data', (chunk: Buffer) => received.push(chunk));

    const fakeRes = Object.assign(stream, {
      writeHead(code: number, hdrs: Record<string, string>) {
        statusCode = code;
        headers = hdrs;
        return fakeRes;
      }
    }) as unknown as ServerResponse;

    engine.attachClient(fakeRes);
    expect(statusCode).toBe(200);
    expect(headers['Content-Type']).toBe('audio/mpeg');
    expect(headers['X-Accel-Buffering']).toBe('no');
    expect(engine.getListenerCount()).toBe(1);

    // Attendre quelques ticks pour recevoir des octets MP3
    await new Promise((resolve) => setTimeout(resolve, 260));
    expect(Buffer.concat(received).length).toBeGreaterThan(0);

    // Tester playNow sur la piste 2
    await engine.playNow(track2Path);
    expect(playlist.getNowPlaying()?.title).toBe('Second Song');

    // Tester skip -> revient à la piste 1
    await engine.skip();
    expect(playlist.getNowPlaying()?.title).toBe('First Song');

    // Vérifier qu'une erreur lors de l'écriture initiale ne fait pas planter le serveur
    const brokenStream = new PassThrough();
    const brokenRes = Object.assign(brokenStream, {
      writeHead() {
        throw new Error('EPIPE');
      }
    }) as unknown as ServerResponse;
    expect(() => engine.attachClient(brokenRes)).not.toThrow();
    expect(engine.getListenerCount()).toBe(1);

    engine.stop();
    expect(engine.getListenerCount()).toBe(0);
  });
});
