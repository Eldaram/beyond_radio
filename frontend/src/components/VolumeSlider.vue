<script setup lang="ts">
import { computed, ref } from 'vue';
import { Volume2, Volume1, VolumeX } from 'lucide-vue-next';

const props = withDefaults(
  defineProps<{
    modelValue: number;
  }>(),
  {
    modelValue: 0.8
  }
);

const emit = defineEmits<{
  (e: 'update:modelValue', value: number): void;
}>();

const previousVolume = ref(props.modelValue > 0 ? props.modelValue : 0.8);

const percentage = computed(() => Math.round(Math.min(1, Math.max(0, props.modelValue)) * 100));

const isMuted = computed(() => props.modelValue <= 0.001);

function onInput(event: Event): void {
  const target = event.target as HTMLInputElement;
  const parsed = Number.parseFloat(target.value);
  if (!Number.isNaN(parsed)) {
    const clamped = Math.min(1, Math.max(0, parsed));
    if (clamped > 0) {
      previousVolume.value = clamped;
    }
    emit('update:modelValue', clamped);
  }
}

function toggleMute(): void {
  if (isMuted.value) {
    emit('update:modelValue', previousVolume.value > 0 ? previousVolume.value : 0.75);
  } else {
    previousVolume.value = props.modelValue;
    emit('update:modelValue', 0);
  }
}
</script>

<template>
  <div class="flex items-center gap-3 w-full">
    <button
      type="button"
      class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-beyond-700/80 bg-beyond-700/25 text-beyond-100 transition hover:border-beyond-400/60 hover:bg-beyond-700/50 hover:text-white focus:outline-none focus:ring-2 focus:ring-beyond-400/60"
      :aria-label="isMuted ? 'Réactiver le son' : 'Couper le son'"
      data-testid="mute-toggle"
      @click="toggleMute"
    >
      <VolumeX v-if="isMuted" class="h-4 w-4 text-beyond-400/80" />
      <Volume1 v-else-if="percentage < 50" class="h-4 w-4" />
      <Volume2 v-else class="h-4 w-4" />
    </button>

    <div class="relative flex-1 flex items-center h-6">
      <div class="w-full h-1.5 rounded-full bg-beyond-950/90 overflow-hidden pointer-events-none">
        <div
          class="h-full rounded-full bg-gradient-to-r from-beyond-700 via-beyond-400 to-beyond-300 transition-[width] duration-75"
          :style="{ width: `${percentage}%` }"
        />
      </div>

      <input
        type="range"
        min="0"
        max="1"
        step="0.01"
        :value="modelValue"
        aria-label="Contrôle du volume"
        data-testid="volume-range"
        class="beyond-slider absolute inset-0 w-full h-full opacity-100"
        @input="onInput"
      />
    </div>

    <span
      class="w-10 text-right text-xs font-medium tabular-nums text-beyond-100/80"
      data-testid="volume-percent"
    >
      {{ percentage }}%
    </span>
  </div>
</template>

