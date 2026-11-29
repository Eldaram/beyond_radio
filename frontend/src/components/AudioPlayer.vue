<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { Loader2, Pause, Play, RefreshCw } from 'lucide-vue-next';
import VolumeSlider from '@/components/VolumeSlider.vue';
import type { NowPlaying } from '@/types/radio';

const VOLUME_STORAGE_KEY = 'beyond_radio_volume';
const MAX_AUTO_RECONNECTS = 5;

const props = withDefaults(
  defineProps<{
    streamUrl: string;
    nowPlaying: NowPlaying | null;
    online?: boolean;
    autoplay?: boolean;
  }>(),
  {
    online: true,
    autoplay: false
  }
);

const audioRef = ref<HTMLAudioElement | null>(null);
const isPlaying = ref(false);
const isLoading = ref(false);
const errorMessage = ref<string | null>(null);
let shouldStayConnected = false;
let reconnectAttempts = 0;
let reconnectTimer: number | null = null;
let unlockHandler: ((event: Event) => void) | null = null;

function loadInitialVolume(): number {
  try {
    const raw = window.localStorage.getItem(VOLUME_STORAGE_KEY);
    if (raw !== null) {
      const parsed = Number.parseFloat(raw);
      if (!Number.isNaN(parsed) && parsed >= 0 && parsed <= 1) {
        return parsed;
      }
    }
  } catch {
    // Ignorer en environnement restreint
  }
  return 0.8;
}

const volume = ref<number>(loadInitialVolume());

const displayTitle = computed(() => props.nowPlaying?.title || 'Beyond Radio Live');
const displayArtist = computed(
  () => props.nowPlaying?.artist || 'Flux musical en direct'
);
const displayAlbum = computed(() => props.nowPlaying?.album || '');

function detachAutoplayUnlock(): void {
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
    unlockHandler = null;
  }
}

function attachAutoplayUnlock(): void {
  if (unlockHandler) return;
  unlockHandler = (event: Event) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('[data-testid="play-toggle"]')) {
      detachAutoplayUnlock();
      return;
    }
    detachAutoplayUnlock();
    void startStream();
  };
  window.addEventListener('pointerdown', unlockHandler, { once: true });
  window.addEventListener('keydown', unlockHandler, { once: true });
}

watch(volume, (newVal) => {
  if (audioRef.value) {
    audioRef.value.volume = newVal;
  }
  try {
    window.localStorage.setItem(VOLUME_STORAGE_KEY, String(newVal));
  } catch {
    // Ignorer
  }
});

onMounted(() => {
  if (audioRef.value) {
    audioRef.value.volume = volume.value;
  }
  if (props.autoplay) {
    void startStream();
  }
});

onBeforeUnmount(() => {
  detachAutoplayUnlock();
  stopStream();
});

function buildLiveStreamUrl(): string {
  const separator = props.streamUrl.includes('?') ? '&' : '?';
  return `${props.streamUrl}${separator}t=${Date.now()}`;
}

function clearReconnectTimer(): void {
  if (reconnectTimer !== null) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
}

function scheduleReconnect(): void {
  if (!shouldStayConnected) return;
  if (reconnectAttempts >= MAX_AUTO_RECONNECTS) {
    shouldStayConnected = false;
    isPlaying.value = false;
    isLoading.value = false;
    errorMessage.value = 'Le flux audio a été interrompu. Cliquez pour vous reconnecter.';
    return;
  }

  reconnectAttempts += 1;
  isLoading.value = true;
  clearReconnectTimer();
  const delayMs = Math.min(5000, 800 * reconnectAttempts);
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (shouldStayConnected) {
      void startStream(true);
    }
  }, delayMs);
}

async function startStream(isAutoReconnect = false): Promise<void> {
  const audio = audioRef.value;
  if (!audio) return;

  detachAutoplayUnlock();
  clearReconnectTimer();
  shouldStayConnected = true;
  if (!isAutoReconnect) {
    reconnectAttempts = 0;
  }
  errorMessage.value = null;
  isLoading.value = true;

  try {
    audio.src = buildLiveStreamUrl();
    audio.volume = volume.value;
    audio.load();
    await audio.play();
    isPlaying.value = true;
  } catch (err) {
    isPlaying.value = false;
    if (err instanceof Error && err.name === 'NotAllowedError') {
      shouldStayConnected = false;
      errorMessage.value = 'Cliquez sur Lecture pour démarrer l’audio.';
      attachAutoplayUnlock();
    } else if (isAutoReconnect && reconnectAttempts < MAX_AUTO_RECONNECTS) {
      scheduleReconnect();
    } else {
      shouldStayConnected = false;
      errorMessage.value = 'Impossible de se connecter au flux audio temps réel.';
    }
  } finally {
    if (reconnectTimer === null) {
      isLoading.value = false;
    }
  }
}

function stopStream(): void {
  shouldStayConnected = false;
  reconnectAttempts = 0;
  clearReconnectTimer();
  detachAutoplayUnlock();
  const audio = audioRef.value;
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  isPlaying.value = false;
  isLoading.value = false;
}

async function togglePlayback(): Promise<void> {
  if (isPlaying.value || isLoading.value || shouldStayConnected) {
    stopStream();
  } else {
    await startStream();
  }
}

function handleAudioError(): void {
  if (!shouldStayConnected) return;
  scheduleReconnect();
}

function handleAudioEnded(): void {
  if (!shouldStayConnected) return;
  scheduleReconnect();
}

function handleWaiting(): void {
  if (isPlaying.value) {
    isLoading.value = true;
  }
}

function handlePlaying(): void {
  reconnectAttempts = 0;
  clearReconnectTimer();
  isLoading.value = false;
  isPlaying.value = true;
  errorMessage.value = null;
}
</script>

<template>
  <section
    class="relative overflow-hidden rounded-3xl border border-beyond-700/75 bg-beyond-900/80 p-6 sm:p-8 shadow-2xl shadow-beyond-950/80 backdrop-blur-xl"
  >
    <!-- Halo lumineux décoratif -->
    <div
      class="pointer-events-none absolute -top-24 -right-24 h-56 w-56 rounded-full bg-beyond-400/15 blur-3xl"
    />

    <!-- En-tête Live -->
    <div class="flex flex-wrap items-center justify-between gap-3 mb-6">
      <div
        class="inline-flex items-center gap-2 rounded-full border border-beyond-700 bg-beyond-950/60 px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-beyond-100"
      >
        <span
          class="h-2 w-2 rounded-full"
          :class="
            online
              ? 'bg-beyond-400 shadow-[0_0_8px_#5BC0BE] animate-pulse'
              : 'bg-slate-500'
          "
        />
        <span>{{ online ? 'En direct' : 'Hors ligne' }}</span>
      </div>
    </div>

    <!-- Corps principal : Bouton lecture + Infos piste -->
    <div class="flex flex-col sm:flex-row items-center gap-6">
      <button
        type="button"
        class="group relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-beyond-400 via-beyond-400 to-beyond-700 text-beyond-950 shadow-lg shadow-beyond-400/30 transition hover:scale-105 hover:shadow-beyond-400/45 focus:outline-none focus:ring-2 focus:ring-beyond-400 active:scale-95"
        :aria-label="isPlaying ? 'Mettre en pause le flux' : 'Écouter le flux en direct'"
        data-testid="play-toggle"
        @click="togglePlayback"
      >
        <Loader2 v-if="isLoading" class="h-8 w-8 animate-spin" />
        <Pause v-else-if="isPlaying" class="h-8 w-8 fill-current" />
        <Play v-else class="h-8 w-8 translate-x-0.5 fill-current" />
      </button>

      <div class="flex-1 min-w-0 text-center sm:text-left">
        <p class="text-xs font-medium uppercase tracking-widest text-beyond-400/90 mb-1">
          À l’écoute actuellement
        </p>
        <h2
          class="truncate text-2xl sm:text-3xl font-bold tracking-tight text-white"
          data-testid="track-title"
          :title="displayTitle"
        >
          {{ displayTitle }}
        </h2>
        <p
          class="truncate text-base font-medium text-beyond-100/85 mt-1"
          data-testid="track-artist"
          :title="displayArtist"
        >
          {{ displayArtist }}
        </p>
        <p v-if="displayAlbum" class="truncate text-xs text-slate-300/70 mt-0.5">
          {{ displayAlbum }}
        </p>
      </div>

      <!-- Égaliseur visuel subtil -->
      <div
        class="hidden sm:flex items-end gap-1 h-10 px-2"
        aria-hidden="true"
      >
        <span
          v-for="(delay, idx) in ['0s', '0.2s', '0.4s', '0.15s']"
          :key="idx"
          class="w-1.5 rounded-full bg-gradient-to-t from-beyond-700 to-beyond-400 transition-all duration-300"
          :class="isPlaying ? 'eq-bar h-full opacity-95' : 'h-2 opacity-30'"
          :style="isPlaying ? { animationDelay: delay } : undefined"
        />
      </div>
    </div>

    <!-- Alerte d'erreur reconnexion -->
    <div
      v-if="errorMessage"
      class="mt-5 flex items-center justify-between gap-3 rounded-xl border border-beyond-400/35 bg-beyond-950/60 px-4 py-2.5 text-xs text-beyond-100"
    >
      <span>{{ errorMessage }}</span>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg bg-beyond-700/60 px-2.5 py-1 font-medium text-beyond-100 transition hover:bg-beyond-400 hover:text-beyond-950"
        @click="startStream()"
      >
        <RefreshCw class="h-3 w-3" />
        Reconnecter
      </button>
    </div>

    <!-- Contrôle du volume fluide -->
    <div class="mt-7 pt-5 border-t border-beyond-700/60">
      <VolumeSlider v-model="volume" />
    </div>

    <!-- Élément HTML5 Audio connecté au flux temps réel -->
    <audio
      ref="audioRef"
      preload="none"
      crossorigin="anonymous"
      @error="handleAudioError"
      @ended="handleAudioEnded"
      @waiting="handleWaiting"
      @playing="handlePlaying"
    />
  </section>
</template>
