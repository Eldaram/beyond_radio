import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';

/**
 * Charge les variables depuis un fichier .env sans écraser les variables
 * déjà injectées par l'environnement (cPanel / Phusion Passenger).
 */
export function loadDotEnvFiles(searchDirs: string[]): string | null {
  for (const dir of searchDirs) {
    const candidate = path.resolve(dir, '.env');
    if (!existsSync(candidate)) continue;

    const raw = readFileSync(candidate, 'utf8');
    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eqIdx = line.indexOf('=');
      if (eqIdx <= 0) continue;

      const key = line.slice(0, eqIdx).trim();
      let value = line.slice(eqIdx + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      if (process.env[key] === undefined) {
        process.env[key] = value;
      }
    }
    return candidate;
  }
  return null;
}

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  RADIO_NAME: z.string().min(1).default('Beyond Radio'),

  // Mot de passe du backoffice /admin : strictement 30 caractères requis
  ADMIN_PASSWORD: z
    .string({ required_error: 'ADMIN_PASSWORD est obligatoire' })
    .length(30, 'ADMIN_PASSWORD doit contenir exactement 30 caractères'),

  // Phase 2 : authentification obligatoire des auditeurs via en-tête reverse proxy
  ENABLE_LISTENER_AUTH: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),

  MUSIC_DIR: z.string().min(1).default('./music'),
  STATE_FILE_PATH: z.string().min(1).default('./tmp/radio-state.json'),
  FRONTEND_DIST_DIR: z.string().optional(),
  STREAM_PUBLIC_URL: z.string().min(1).default('/stream'),
  CORS_ORIGIN: z.string().default('*')
});

export type AppConfig = z.infer<typeof envSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const result = envSchema.safeParse(env);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuration d'environnement invalide :\n${details}`);
  }

  return result.data;
}
