import type { Track } from '../types/track.js';
import type { PersistedRadioState } from './radioStateStore.js';

export interface ResumeTarget {
  track: Track;
  offsetSeconds: number;
  startedAt: string;
}

function computeTotalKnownDuration(tracks: readonly Track[]): number | null {
  let total = 0;
  for (const track of tracks) {
    if (track.duration === null || track.duration <= 0) {
      return null;
    }
    total += track.duration;
  }
  return total > 0 ? total : null;
}

interface TimelineContext {
  startIndex: number;
  elapsedSec: number;
  nowMs: number;
}

function makeZeroOffsetTarget(track: Track | undefined, nowMs: number): ResumeTarget | null {
  if (!track) {
    return null;
  }
  return { track, offsetSeconds: 0, startedAt: new Date(nowMs).toISOString() };
}

function resolveUnknownDurationTrack(
  tracks: readonly Track[],
  fallbackIndex: number,
  nowMs: number
): ResumeTarget | null {
  const nextTrack = tracks[fallbackIndex % tracks.length];
  return makeZeroOffsetTarget(nextTrack, nowMs);
}

function parseElapsedSeconds(startedAt: string | null, nowMs: number): number | null {
  if (!startedAt) {
    return null;
  }
  const startedAtMs = Date.parse(startedAt);
  if (!Number.isFinite(startedAtMs) || nowMs <= startedAtMs) {
    return null;
  }
  return (nowMs - startedAtMs) / 1000;
}

function advanceTimeline(tracks: readonly Track[], ctx: TimelineContext): ResumeTarget | null {
  const totalDuration = computeTotalKnownDuration(tracks);
  let remaining = totalDuration !== null ? ctx.elapsedSec % totalDuration : ctx.elapsedSec;

  for (let step = 0; step < tracks.length; step++) {
    const track = tracks[(ctx.startIndex + step) % tracks.length];
    if (!track) {
      return null;
    }

    const duration = track.duration ?? 0;
    if (duration <= 0) {
      return resolveUnknownDurationTrack(tracks, ctx.startIndex + Math.max(step, 1), ctx.nowMs);
    }

    if (remaining < duration) {
      const startedAt = new Date(ctx.nowMs - Math.round(remaining * 1000)).toISOString();
      return { track, offsetSeconds: remaining, startedAt };
    }

    remaining -= duration;
  }

  return null;
}

export function resolveResumeTarget(
  tracks: readonly Track[],
  state: PersistedRadioState | null,
  nowMs: number = Date.now()
): ResumeTarget | null {
  const currentId = state?.currentTrackId;
  if (!currentId || tracks.length === 0) {
    return null;
  }

  const startIndex = tracks.findIndex((track) => track.id === currentId);
  if (startIndex < 0) {
    return null;
  }

  const elapsedSec = parseElapsedSeconds(state.startedAt, nowMs);
  if (elapsedSec === null) {
    return makeZeroOffsetTarget(tracks[startIndex], nowMs);
  }

  return advanceTimeline(tracks, { startIndex, elapsedSec, nowMs });
}
