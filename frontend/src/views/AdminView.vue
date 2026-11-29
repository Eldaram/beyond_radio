<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { ArrowLeft, CheckCircle2, KeyRound, LogOut, Radio, XCircle } from 'lucide-vue-next';
import PlaylistManager from '@/components/PlaylistManager.vue';
import { ApiError, radioApi } from '@/services/api';
import type { NowPlaying, Track } from '@/types/radio';

const SESSION_KEY = 'beyond_admin_password';

const adminPassword = ref<string>(window.sessionStorage.getItem(SESSION_KEY) ?? '');
const passwordInput = ref('');
const isAuthenticated = ref(false);
const isAuthenticating = ref(false);
const authError = ref<string | null>(null);

const tracks = ref<Track[]>([]);
const nowPlaying = ref<NowPlaying | null>(null);
const isReloading = ref(false);
const isSavingOrder = ref(false);
const busyTrackId = ref<string | null>(null);
const toast = ref<{ type: 'success' | 'error'; text: string } | null>(null);

let toastTimeout: number | null = null;
let pollTimer: number | null = null;

function showToast(type: 'success' | 'error', text: string): void {
  toast.value = { type, text };
  if (toastTimeout !== null) {
    window.clearTimeout(toastTimeout);
  }
  toastTimeout = window.setTimeout(() => {
    toast.value = null;
  }, 4000);
}

async function fetchAdminPlaylist(): Promise<void> {
  if (!adminPassword.value) return;
  try {
    const data = await radioApi.getAdminPlaylist(adminPassword.value);
    tracks.value = data.tracks;
    nowPlaying.value = data.nowPlaying;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      logout();
      authError.value = 'Session expirée ou mot de passe invalide.';
    }
  }
}

async function handleLogin(): Promise<void> {
  authError.value = null;
  const candidate = passwordInput.value.trim();

  if (candidate.length !== 30) {
    authError.value = `Le mot de passe doit contenir exactement 30 caractères (${candidate.length}/30).`;
    return;
  }

  isAuthenticating.value = true;
  try {
    await radioApi.verifyAdmin(candidate);
    adminPassword.value = candidate;
    window.sessionStorage.setItem(SESSION_KEY, candidate);
    isAuthenticated.value = true;
    passwordInput.value = '';
    await fetchAdminPlaylist();
    startPolling();
  } catch (err) {
    authError.value =
      err instanceof Error ? err.message : 'Authentification refusée.';
  } finally {
    isAuthenticating.value = false;
  }
}

function logout(): void {
  stopPolling();
  adminPassword.value = '';
  isAuthenticated.value = false;
  tracks.value = [];
  window.sessionStorage.removeItem(SESSION_KEY);
}

async function handleReorder(orderedIds: string[]): Promise<void> {
  isSavingOrder.value = true;
  try {
    const res = await radioApi.reorderPlaylist(adminPassword.value, orderedIds);
    tracks.value = res.tracks;
    showToast('success', 'Ordre de la playlist mis à jour.');
  } catch (err) {
    showToast('error', err instanceof Error ? err.message : 'Échec de réorganisation.');
    await fetchAdminPlaylist();
  } finally {
    isSavingOrder.value = false;
  }
}

async function handlePlayNow(trackId: string): Promise<void> {
  busyTrackId.value = trackId;
  try {
    const res = await radioApi.playTrackNow(adminPassword.value, trackId);
    nowPlaying.value = res.nowPlaying;
    showToast('success', res.message);
  } catch (err) {
    showToast('error', err instanceof Error ? err.message : 'Impossible de lancer le morceau.');
  } finally {
    busyTrackId.value = null;
  }
}

async function handleSkip(): Promise<void> {
  try {
    const res = await radioApi.skipTrack(adminPassword.value);
    showToast('success', res.message);
    window.setTimeout(() => void fetchAdminPlaylist(), 800);
  } catch (err) {
    showToast('error', err instanceof Error ? err.message : 'Échec du changement de piste.');
  }
}

async function handleReload(): Promise<void> {
  isReloading.value = true;
  try {
    const res = await radioApi.reloadMusic(adminPassword.value);
    tracks.value = res.tracks;
    showToast(
      'success',
      `Resynchronisation terminée : ${res.total} piste(s) (+${res.summary.added} / -${res.summary.removed}).`
    );
  } catch (err) {
    showToast('error', err instanceof Error ? err.message : 'Échec de la resynchronisation.');
  } finally {
    isReloading.value = false;
  }
}

function startPolling(): void {
  stopPolling();
  pollTimer = window.setInterval(() => {
    void fetchAdminPlaylist();
  }, 6000);
}

function stopPolling(): void {
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
}

onMounted(async () => {
  if (adminPassword.value.length === 30) {
    try {
      await radioApi.verifyAdmin(adminPassword.value);
      isAuthenticated.value = true;
      await fetchAdminPlaylist();
      startPolling();
    } catch {
      logout();
    }
  }
});

onBeforeUnmount(() => {
  stopPolling();
  if (toastTimeout !== null) {
    window.clearTimeout(toastTimeout);
  }
});
</script>

<template>
  <div class="flex flex-1 flex-col">
    <!-- Barre de navigation Admin -->
    <header class="w-full max-w-5xl mx-auto px-6 pt-8 pb-4 flex items-center justify-between gap-4">
      <div class="flex items-center gap-4">
        <RouterLink to="/" class="inline-flex items-center gap-3 focus:outline-none">
          <img
            src="/beyond_logo.png"
            alt="Beyond Radio"
            class="h-10 w-10 shrink-0 object-contain brightness-0 invert drop-shadow-[0_0_10px_rgba(91,192,190,0.4)] select-none"
          />
          <div class="leading-tight select-none">
            <span class="block text-lg font-bold tracking-wider text-beyond-100">BEYOND</span>
            <span class="block text-[10px] font-semibold tracking-[0.26em] text-beyond-400">
              RADIO LIVE
            </span>
          </div>
        </RouterLink>
        <span class="hidden sm:inline-flex rounded-lg border border-beyond-700 bg-beyond-700/30 px-2.5 py-1 text-xs font-semibold text-beyond-400">
          Backoffice
        </span>
      </div>

      <div class="flex items-center gap-2.5">
        <RouterLink
          to="/"
          class="inline-flex items-center gap-1.5 rounded-xl border border-beyond-700/80 bg-beyond-900/70 px-3.5 py-2 text-xs font-medium text-beyond-100 transition hover:border-beyond-400/50 hover:bg-beyond-700/40"
        >
          <ArrowLeft class="h-3.5 w-3.5" />
          Lecteur public
        </RouterLink>

        <button
          v-if="isAuthenticated"
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3.5 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-500/20"
          @click="logout"
        >
          <LogOut class="h-3.5 w-3.5" />
          Déconnexion
        </button>
      </div>
    </header>

    <main class="flex-1 w-full max-w-5xl mx-auto px-6 py-8">
      <!-- Écran de connexion (ADMIN_PASSWORD 30 caractères) -->
      <section
        v-if="!isAuthenticated"
        class="mx-auto mt-10 max-w-md rounded-3xl border border-beyond-700/70 bg-beyond-900/80 p-8 shadow-2xl shadow-beyond-950/80 backdrop-blur-xl"
      >
        <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-beyond-700/40 text-beyond-400 mb-5">
          <KeyRound class="h-6 w-6" />
        </div>

        <h1 class="text-xl font-bold text-white">Accès Backoffice MJ - Cette zone est purement hors jeu.</h1>
        <p class="mt-1.5 text-sm text-slate-300/80">
          Saisissez le mot de passe administrateur de 30 caractères défini dans votre configuration serveur.
        </p>

        <form class="mt-6 space-y-4" @submit.prevent="handleLogin">
          <div>
            <label for="admin-password" class="block text-xs font-medium text-beyond-100/80 mb-1.5">
              Mot de passe administrateur ({{ passwordInput.length }}/30)
            </label>
            <input
              id="admin-password"
              v-model="passwordInput"
              type="password"
              autocomplete="current-password"
              maxlength="30"
              placeholder="••••••••••••••••••••••••••••••"
              class="w-full rounded-xl border border-beyond-700/80 bg-beyond-950/85 px-4 py-3 text-sm text-white placeholder-slate-500 focus:border-beyond-400 focus:outline-none focus:ring-2 focus:ring-beyond-400/30"
              required
            />
          </div>

          <p
            v-if="authError"
            class="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            {{ authError }}
          </p>

          <button
            type="submit"
            :disabled="isAuthenticating"
            class="w-full rounded-xl bg-gradient-to-r from-beyond-700 to-beyond-400 py-3 text-sm font-semibold text-beyond-950 shadow-lg shadow-beyond-400/20 transition hover:from-beyond-700 hover:to-beyond-300 disabled:opacity-60"
          >
            {{ isAuthenticating ? 'Vérification...' : 'Se connecter' }}
          </button>
        </form>
      </section>

      <!-- Tableau de bord Backoffice authentifié -->
      <div v-else class="space-y-6">
        <!-- Notification Toast -->
        <div
          v-if="toast"
          class="flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-sm shadow-lg"
          :class="
            toast.type === 'success'
              ? 'border-beyond-400/40 bg-beyond-400/15 text-beyond-100'
              : 'border-rose-400/30 bg-rose-500/10 text-rose-200'
          "
        >
          <CheckCircle2 v-if="toast.type === 'success'" class="h-4 w-4 shrink-0 text-beyond-400" />
          <XCircle v-else class="h-4 w-4 shrink-0" />
          <span>{{ toast.text }}</span>
        </div>

        <!-- Bandeau piste en cours -->
        <div class="rounded-2xl border border-beyond-700/70 bg-beyond-900/75 px-5 py-4 flex flex-wrap items-center justify-between gap-4 backdrop-blur-md">
          <div class="flex items-center gap-3 min-w-0">
            <div class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-beyond-700/40 text-beyond-400">
              <Radio class="h-5 w-5" />
            </div>
            <div class="min-w-0">
              <p class="text-[11px] font-semibold uppercase tracking-wider text-beyond-400/90">
                Diffusion en cours
              </p>
              <p class="truncate text-sm font-semibold text-white">
                {{ nowPlaying ? `${nowPlaying.artist} — ${nowPlaying.title}` : 'En attente de diffusion' }}
              </p>
            </div>
          </div>
        </div>

        <!-- Gestionnaire Drag & Drop + Lecture forcée + Rechargement -->
        <PlaylistManager
          :tracks="tracks"
          :now-playing="nowPlaying"
          :is-reloading="isReloading"
          :is-saving-order="isSavingOrder"
          :busy-track-id="busyTrackId"
          @reorder="handleReorder"
          @play-now="handlePlayNow"
          @reload="handleReload"
          @skip="handleSkip"
        />
      </div>
    </main>
  </div>
</template>

