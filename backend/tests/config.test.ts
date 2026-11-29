import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config/env.js';

const VALID_30_CHAR_PASSWORD = 'TestAdminPasswordExactly30Chr!';

describe('Configuration & Validation des variables d’environnement', () => {
  it('accepte une configuration valide avec ADMIN_PASSWORD de 30 caractères', () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      ADMIN_PASSWORD: VALID_30_CHAR_PASSWORD
    });

    expect(config.ADMIN_PASSWORD).toBe(VALID_30_CHAR_PASSWORD);
    expect(config.ADMIN_PASSWORD.length).toBe(30);
    expect(config.PORT).toBe(3000);
    expect(config.ENABLE_LISTENER_AUTH).toBe(false);
    expect(config.MUSIC_DIR).toBe('./music');
  });

  it('rejette un ADMIN_PASSWORD trop court (< 30 caractères)', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'test',
        ADMIN_PASSWORD: 'too-short-password'
      })
    ).toThrow(/exactement 30 caractères/);
  });

  it('rejette un ADMIN_PASSWORD trop long (> 30 caractères)', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'test',
        ADMIN_PASSWORD: `${VALID_30_CHAR_PASSWORD}X`
      })
    ).toThrow(/exactement 30 caractères/);
  });

  it('rejette un ADMIN_PASSWORD manquant', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'test'
      })
    ).toThrow(/ADMIN_PASSWORD/);
  });

  it('active ENABLE_LISTENER_AUTH lorsque défini à "true"', () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      ADMIN_PASSWORD: VALID_30_CHAR_PASSWORD,
      ENABLE_LISTENER_AUTH: 'true'
    });

    expect(config.ENABLE_LISTENER_AUTH).toBe(true);
  });
});

