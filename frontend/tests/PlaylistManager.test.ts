import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import PlaylistManager from '@/components/PlaylistManager.vue';
import type { Track } from '@/types/radio';

const SAMPLE_TRACKS: Track[] = [
  {
    id: 'trk-1',
    filename: 'horizon.mp3',
    title: 'Horizon',
    artist: 'Beyond',
    album: 'Blue',
    duration: 205,
    format: 'MP3',
    order: 0
  },
  {
    id: 'trk-2',
    filename: 'pulse.mp3',
    title: 'Midnight Pulse',
    artist: 'Neon',
    album: 'Night',
    duration: 184,
    format: 'FLAC',
    order: 1
  }
];

describe('PlaylistManager.vue', () => {
  it('affiche les pistes et émet les événements play-now, reload et skip', async () => {
    const wrapper = mount(PlaylistManager, {
      props: {
        tracks: SAMPLE_TRACKS,
        nowPlaying: {
          trackId: 'trk-1',
          title: 'Horizon',
          artist: 'Beyond',
          album: 'Blue',
          duration: 205,
          startedAt: new Date().toISOString()
        }
      }
    });

    expect(wrapper.text()).toContain('Horizon');
    expect(wrapper.text()).toContain('Midnight Pulse');
    expect(wrapper.text()).toContain('En cours');

    await wrapper.get('[data-testid="play-now-trk-2"]').trigger('click');
    expect(wrapper.emitted('play-now')?.[0]).toEqual(['trk-2']);

    await wrapper.get('[data-testid="reload-btn"]').trigger('click');
    expect(wrapper.emitted('reload')).toHaveLength(1);

    await wrapper.get('[data-testid="skip-btn"]').trigger('click');
    expect(wrapper.emitted('skip')).toHaveLength(1);
  });

  it('affiche un message dédié lorsque la playlist est vide', () => {
    const wrapper = mount(PlaylistManager, {
      props: {
        tracks: [],
        nowPlaying: null
      }
    });

    expect(wrapper.find('[data-testid="empty-playlist"]').exists()).toBe(true);
  });
});

