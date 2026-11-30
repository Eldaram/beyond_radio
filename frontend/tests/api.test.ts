import { afterEach, describe, expect, it, vi } from 'vitest';
import { radioApi } from '@/services/api';

const ADMIN_PASS = 'TestAdminPasswordExactly30Chr!';

describe('radioApi — En-têtes des requêtes administrateur', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  function mockFetchJson(payload: unknown) {
    return vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' }
      })
    );
  }

  it('n’envoie pas Content-Type: application/json sur les POST sans corps', async () => {
    const fetchMock = mockFetchJson({ authenticated: true });

    await radioApi.verifyAdmin(ADMIN_PASS);
    await radioApi.playTrackNow(ADMIN_PASS, 'track-1');
    await radioApi.skipTrack(ADMIN_PASS);
    await radioApi.reloadMusic(ADMIN_PASS);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    for (const [, init] of fetchMock.mock.calls) {
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe(`Bearer ${ADMIN_PASS}`);
      expect(headers['Content-Type']).toBeUndefined();
      expect(init?.body).toBeUndefined();
    }
  });

  it('envoie Content-Type: application/json pour reorderPlaylist avec corps JSON', async () => {
    const fetchMock = mockFetchJson({ message: 'ok', tracks: [], total: 0 });

    await radioApi.reorderPlaylist(ADMIN_PASS, ['a', 'b']);

    const firstCall = fetchMock.mock.calls[0];
    expect(firstCall).toBeDefined();
    const init = firstCall?.[1];
    const headers = init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${ADMIN_PASS}`);
    expect(headers['Content-Type']).toBe('application/json');
    expect(init?.body).toBe(JSON.stringify({ orderedIds: ['a', 'b'] }));
  });
});
