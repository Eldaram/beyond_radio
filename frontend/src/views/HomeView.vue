<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import AudioPlayer from '@/components/AudioPlayer.vue';
import { radioApi } from '@/services/api';
import type { RadioStatus } from '@/types/radio';

const status = ref<RadioStatus>({
  online: true,
  streamUrl: '/stream',
  nowPlaying: null,
  totalTracks: 0,
  listeners: null,
  listenerAuthEnabled: false,
  updatedAt: ''
});

let pollTimer: number | null = null;

async function refreshData(): Promise<void> {
  try {
    status.value = await radioApi.getStatus();
  } catch {
    // Conserver le dernier état connu en cas de micro-coupure réseau
  }
}

onMounted(() => {
  void refreshData();
  pollTimer = window.setInterval(() => {
    void refreshData();
  }, 5000);
});

onBeforeUnmount(() => {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
  }
});
</script>

<template>
  <div class="flex flex-1 flex-col">
    <!-- Header minimaliste avec logo Beyond -->
    <header class="w-full max-w-4xl mx-auto px-6 pt-8 pb-4 flex items-center justify-center">
      <RouterLink to="/" class="inline-flex items-center gap-3.5 focus:outline-none">
        <img
          src="/beyond_logo.png"
          alt="Logo Beyond Radio"
          class="h-12 w-12 shrink-0 object-contain brightness-0 invert drop-shadow-[0_0_12px_rgba(91,192,190,0.45)] select-none"
        />
        <div class="leading-tight select-none">
          <span class="block text-2xl font-bold tracking-wider text-beyond-100">BEYOND</span>
          <span class="block text-[10px] font-semibold tracking-[0.28em] text-beyond-400">
            RADIO LIVE
          </span>
        </div>
      </RouterLink>
    </header>

    <!-- Contenu central -->
    <main class="flex-1 flex flex-col justify-center w-full max-w-3xl mx-auto px-6 py-8">
      <div class="text-center mb-8">
        <h1 class="text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Toute la musique que vous aimez, <span class="text-beyond-400">en temps réel</span>
        </h1>
        <p class="mt-2 text-sm sm:text-base text-slate-300/80">
          Le meilleur du label Beyond, en continue, en écoute gratuite.
        </p>
      </div>

      <AudioPlayer
        :stream-url="status.streamUrl"
        :now-playing="status.nowPlaying"
        :online="status.online"
        autoplay
      />
    </main>

    <!-- Pied de page -->
    <footer class="py-6 text-center text-xs text-slate-400/70">
      Beyond Radio · 2047
    </footer>
  </div>
</template>
