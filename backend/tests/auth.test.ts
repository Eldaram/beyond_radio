import { describe, expect, it } from 'vitest';
import { safeCompareSecret } from '../src/middlewares/auth.js';

const SECRET = 'BeyondRadioAdminSecretKey2026!';

describe('Sécurité & timingSafeEqual (auth middleware)', () => {
  it('valide deux secrets strictement identiques', () => {
    expect(safeCompareSecret(SECRET, SECRET)).toBe(true);
  });

  it('rejette un secret différent de même longueur', () => {
    expect(safeCompareSecret('BeyondRadioAdminSecretKey2026?', SECRET)).toBe(false);
  });

  it('rejette un secret de longueur différente sans lever d’exception', () => {
    expect(safeCompareSecret('short', SECRET)).toBe(false);
    expect(safeCompareSecret(`${SECRET}extra`, SECRET)).toBe(false);
  });

  it('rejette les chaînes vides', () => {
    expect(safeCompareSecret('', SECRET)).toBe(false);
    expect(safeCompareSecret(SECRET, '')).toBe(false);
  });
});

