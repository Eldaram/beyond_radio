import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import AudioPlayer from '@/components/AudioPlayer.vue';

describe('AudioPlayer.vue', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('affiche le titre et l’artiste en cours de diffusion sans compteur d’auditeurs', () => {
    const wrapper = mount(AudioPlayer, {
      props: {
        streamUrl: '/stream',
        online: true,
        nowPlaying: {
          trackId: 'track-1',
          title: 'Ocean Horizon',
          artist: 'Beyond Collective',
          album: 'Deep Blue',
          duration: 210,
          startedAt: new Date().toISOString()
        }
      }
    });

    expect(wrapper.get('[data-testid="track-title"]').text()).toBe('Ocean Horizon');
    expect(wrapper.get('[data-testid="track-artist"]').text()).toBe('Beyond Collective');
    expect(wrapper.text()).toContain('En direct');
    expect(wrapper.text()).not.toContain('auditeur');
  });

  it('déclenche la lecture et la mise en pause sur le flux audio', async () => {
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    const pauseSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'pause')
      .mockImplementation(() => {});
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

    const wrapper = mount(AudioPlayer, {
      props: {
        streamUrl: '/stream',
        nowPlaying: null
      }
    });

    const toggle = wrapper.get('[data-testid="play-toggle"]');
    await toggle.trigger('click');
    expect(playSpy).toHaveBeenCalledTimes(1);

    await toggle.trigger('click');
    expect(pauseSpy).toHaveBeenCalledTimes(1);
  });

  it('lance automatiquement la lecture au montage quand autoplay est activé', async () => {
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, 'play')
      .mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

    mount(AudioPlayer, {
      props: {
        streamUrl: '/stream',
        nowPlaying: null,
        autoplay: true
      }
    });

    await flushPromises();
    expect(playSpy).toHaveBeenCalledTimes(1);
  });

  it('se reconnecte automatiquement si le flux HTTP se coupe (ex: timeout proxy o2switch)', async () => {
    vi.useFakeTimers();
    try {
      const playSpy = vi
        .spyOn(HTMLMediaElement.prototype, 'play')
        .mockResolvedValue(undefined);
      vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});

      const wrapper = mount(AudioPlayer, {
        props: {
          streamUrl: '/stream',
          nowPlaying: null,
          autoplay: true
        }
      });

      await flushPromises();
      expect(playSpy).toHaveBeenCalledTimes(1);

      // Simuler une coupure propre du flux par le proxy (événement ended)
      await wrapper.get('audio').trigger('ended');
      await vi.advanceTimersByTimeAsync(900);
      await flushPromises();

      expect(playSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});
