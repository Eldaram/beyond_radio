import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import VolumeSlider from '@/components/VolumeSlider.vue';

describe('VolumeSlider.vue', () => {
  it('affiche le pourcentage de volume et émet update:modelValue lors du glissement', async () => {
    const wrapper = mount(VolumeSlider, {
      props: { modelValue: 0.65 }
    });

    expect(wrapper.get('[data-testid="volume-percent"]').text()).toBe('65%');

    const slider = wrapper.get('[data-testid="volume-range"]');
    await slider.setValue('0.42');

    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([0.42]);
  });

  it('coupe et restaure le son au clic sur le bouton muet', async () => {
    const wrapper = mount(VolumeSlider, {
      props: { modelValue: 0.8 }
    });

    await wrapper.get('[data-testid="mute-toggle"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')?.[0]).toEqual([0]);

    await wrapper.setProps({ modelValue: 0 });
    await wrapper.get('[data-testid="mute-toggle"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')?.[1]).toEqual([0.8]);
  });
});

