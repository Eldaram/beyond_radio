<script setup lang="ts">
import { ref, watch } from 'vue';
import draggable from 'vuedraggable';
import {
  GripVertical,
  Music,
  Play,
  RefreshCw,
  SkipForward,
  Sparkles
} from 'lucide-vue-next';
import type { NowPlaying, Track } from '@/types/radio';

const props = defineProps<{
  tracks: Track[];
  nowPlaying: NowPlaying | null;
  isReloading?: boolean;
  isSavingOrder?: boolean;
  busyTrackId?: string | null;
}>();

const emit = defineEmits<{
  (e: 'reorder', orderedIds: string[]): void;
  (e: 'play-now', trackId: string): void;
  (e: 'reload'): void;
  (e: 'skip'): void;
}>();

const localTracks = ref<Track[]>([...props.tracks]);

watch(
  () => props.tracks,
  (next) => {
    localTracks.value = [...next];
  },
  { deep: true }
);

function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return '--:--';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function handleDragEnd(): void {
  emit(
    'reorder',
    localTracks.value.map((track) => track.id)
  );
}

function isCurrentTrack(track: Track): boolean {
  return props.nowPlaying?.trackId === track.id;
}
</script>

<template>
  <div class="rounded-3xl border border-beyond-700/70 bg-beyond-900/80 p-6 shadow-xl shadow-beyond-950/60 backdrop-blur-xl">
    <!-- Barre d'actions du gestionnaire -->
    <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-beyond-700/60">
      <div>
        <h2 class="text-lg font-semibold text-white flex items-center gap-2">
          <Music class="h-5 w-5 text-beyond-400" />
          Gestion de la playlist
          <span class="rounded-full bg-beyond-700/45 px-2.5 py-0.5 text-xs font-medium text-beyond-400">
            {{ localTracks.length }} piste{{ localTracks.length > 1 ? 's' : '' }}
          </span>
        </h2>
        <p class="text-xs text-slate-300/75 mt-1">
          Glissez-déposez les pistes pour réorganiser l’ordre de diffusion ou forcez la lecture immédiate.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-xl border border-beyond-700 bg-beyond-950/60 px-4 py-2 text-sm font-medium text-beyond-100 transition hover:border-beyond-400/60 hover:bg-beyond-700/40"
          data-testid="skip-btn"
          @click="emit('skip')"
        >
          <SkipForward class="h-4 w-4 text-beyond-400" />
          Piste suivante
        </button>

        <button
          type="button"
          :disabled="isReloading"
          class="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-beyond-700 to-beyond-400 px-4 py-2 text-sm font-semibold text-beyond-950 shadow-md shadow-beyond-400/20 transition hover:to-beyond-300 disabled:opacity-60"
          data-testid="reload-btn"
          @click="emit('reload')"
        >
          <RefreshCw class="h-4 w-4" :class="{ 'animate-spin': isReloading }" />
          Recharger
        </button>
      </div>
    </div>

    <!-- Indicateur de sauvegarde d'ordre -->
    <div
      v-if="isSavingOrder"
      class="mt-3 text-xs text-beyond-400 flex items-center gap-2"
    >
      <RefreshCw class="h-3.5 w-3.5 animate-spin" />
      Enregistrement du nouvel ordre...
    </div>

    <!-- État vide -->
    <div
      v-if="localTracks.length === 0"
      class="py-12 text-center text-slate-400"
      data-testid="empty-playlist"
    >
      <Music class="mx-auto h-10 w-10 text-beyond-400/45 mb-3" />
      <p class="text-sm font-medium text-slate-200">Aucun fichier audio détecté dans /music</p>
      <p class="text-xs text-slate-400 mt-1">
        Ajoutez des fichiers MP3, FLAC, OGG ou WAV puis cliquez sur « Recharger ».
      </p>
    </div>

    <!-- Liste réorganisable en Drag & Drop (vuedraggable) -->
    <draggable
      v-else
      v-model="localTracks"
      item-key="id"
      handle=".drag-handle"
      :animation="180"
      ghost-class="opacity-40"
      class="mt-4 space-y-2"
      @end="handleDragEnd"
    >
      <template #item="{ element: track, index }">
        <div
          class="group flex items-center gap-3 rounded-2xl border px-3.5 py-3 transition"
          :class="
            isCurrentTrack(track)
              ? 'border-beyond-400/60 bg-beyond-400/15 shadow-sm shadow-beyond-400/15'
              : 'border-beyond-700/50 bg-beyond-950/60 hover:border-beyond-400/40 hover:bg-beyond-950/85'
          "
          :data-testid="`track-row-${track.id}`"
        >
          <!-- Poignée Drag & Drop -->
          <button
            type="button"
            class="drag-handle cursor-grab active:cursor-grabbing p-1 text-slate-400 hover:text-beyond-400"
            aria-label="Déplacer la piste"
          >
            <GripVertical class="h-4 w-4" />
          </button>

          <!-- Position -->
          <span class="w-6 text-center text-xs font-mono text-slate-400">
            {{ index + 1 }}
          </span>

          <!-- Métadonnées -->
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <p class="truncate text-sm font-semibold text-white">
                {{ track.title }}
              </p>
              <span
                v-if="isCurrentTrack(track)"
                class="inline-flex items-center gap-1 rounded-full bg-beyond-400/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-beyond-100"
              >
                <Sparkles class="h-2.5 w-2.5 text-beyond-400" />
                En cours
              </span>
            </div>
            <p class="truncate text-xs text-slate-300/75">
              {{ track.artist }}
              <span v-if="track.album" class="text-slate-400"> · {{ track.album }}</span>
            </p>
          </div>

          <!-- Durée & format -->
          <div class="hidden sm:flex items-center gap-3 text-xs text-slate-300/80">
            <span class="rounded-md bg-beyond-700/45 px-2 py-0.5 font-mono text-[10px] uppercase text-beyond-400">
              {{ track.format }}
            </span>
            <span class="w-12 text-right tabular-nums">
              {{ formatDuration(track.duration) }}
            </span>
          </div>

          <!-- Action : Forcer lecture immédiate -->
          <button
            type="button"
            :disabled="busyTrackId === track.id"
            class="inline-flex items-center gap-1.5 rounded-xl border border-beyond-400/40 bg-beyond-700/35 px-3 py-1.5 text-xs font-semibold text-beyond-100 transition hover:bg-beyond-400 hover:text-beyond-950 disabled:opacity-50"
            :data-testid="`play-now-${track.id}`"
            @click="emit('play-now', track.id)"
          >
            <Play class="h-3.5 w-3.5 fill-current" />
            <span class="hidden sm:inline">Lire maintenant</span>
          </button>
        </div>
      </template>
    </draggable>
  </div>
</template>

