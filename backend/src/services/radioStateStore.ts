import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FastifyBaseLogger } from 'fastify';
import { z } from 'zod';

const persistedRadioStateSchema = z.object({
  version: z.literal(1),
  orderedTrackIds: z.array(z.string().min(1)),
  currentTrackId: z.string().min(1).nullable(),
  startedAt: z.string().nullable(),
  updatedAt: z.string()
});

export type PersistedRadioState = z.infer<typeof persistedRadioStateSchema>;

export interface RadioStateSnapshot {
  orderedTrackIds: string[];
  currentTrackId: string | null;
  startedAt: string | null;
}

function isFileNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

export class RadioStateStore {
  private pendingState: PersistedRadioState | null = null;
  private activeWrite: Promise<void> | null = null;

  constructor(
    private readonly filePath: string,
    private readonly logger?: FastifyBaseLogger
  ) {}

  public async load(): Promise<PersistedRadioState | null> {
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed: unknown = JSON.parse(raw);
      const result = persistedRadioStateSchema.safeParse(parsed);
      if (!result.success) {
        this.logger?.warn({ filePath: this.filePath }, 'État radio sauvegardé invalide, ignoré');
        return null;
      }
      return result.data;
    } catch (error: unknown) {
      if (isFileNotFound(error)) {
        return null;
      }
      this.logger?.warn({ err: error, filePath: this.filePath }, 'Lecture de l’état radio échouée');
      return null;
    }
  }

  public save(snapshot: RadioStateSnapshot): void {
    this.pendingState = {
      version: 1,
      orderedTrackIds: [...snapshot.orderedTrackIds],
      currentTrackId: snapshot.currentTrackId,
      startedAt: snapshot.startedAt,
      updatedAt: new Date().toISOString()
    };

    if (this.activeWrite === null) {
      this.activeWrite = this.drainQueue();
    }
  }

  public async flush(): Promise<void> {
    while (this.activeWrite !== null) {
      await this.activeWrite;
    }
  }

  private async drainQueue(): Promise<void> {
    try {
      while (this.pendingState !== null) {
        const nextState = this.pendingState;
        this.pendingState = null;
        await this.writeAtomic(nextState);
      }
    } finally {
      this.activeWrite = null;
    }
  }

  private async writeAtomic(state: PersistedRadioState): Promise<void> {
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    try {
      await mkdir(path.dirname(this.filePath), { recursive: true });
      await writeFile(tempPath, JSON.stringify(state, null, 2), 'utf8');
      await rename(tempPath, this.filePath);
    } catch (error: unknown) {
      this.logger?.warn(
        { err: error, filePath: this.filePath },
        'Sauvegarde de l’état radio échouée'
      );
      await this.cleanupTempFile(tempPath);
    }
  }

  private async cleanupTempFile(tempPath: string): Promise<void> {
    try {
      await unlink(tempPath);
    } catch {
      // Le fichier temporaire n'existe plus ou n'a pas été créé
    }
  }
}
