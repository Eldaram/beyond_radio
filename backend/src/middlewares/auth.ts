import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Compare deux secrets en temps constant grâce à crypto.timingSafeEqual
 * appliqué sur leurs empreintes SHA-256 (évite tout oracle sur la longueur).
 */
export function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) {
    return false;
  }
  const providedDigest = createHash('sha256').update(provided, 'utf8').digest();
  const expectedDigest = createHash('sha256').update(expected, 'utf8').digest();
  return timingSafeEqual(providedDigest, expectedDigest);
}

function extractAdminSecret(request: FastifyRequest): string | null {
  const authHeader = request.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice('Bearer '.length).trim();
  }

  const customHeader = request.headers['x-admin-password'];
  if (typeof customHeader === 'string') {
    return customHeader.trim();
  }

  return null;
}

/**
 * Middleware de protection des routes /api/admin/* via mot de passe 30 caractères.
 */
export function createAdminAuthHook(expectedPassword: string) {
  return async function requireAdminAuth(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const provided = extractAdminSecret(request);
    if (!provided || !safeCompareSecret(provided, expectedPassword)) {
      return reply.code(401).send({
        error: 'Unauthorized',
        message: 'Mot de passe administrateur manquant ou invalide.'
      });
    }
  };
}

/**
 * Hook optionnel pour la Phase 2 (authentification obligatoire des auditeurs).
 * Lorsque ENABLE_LISTENER_AUTH=true, vérifie la présence d'une identité propagée
 * (Remote-User / X-Auth-User) sur les routes publiques d'écoute.
 */
export function createListenerAuthHook(enabled: boolean) {
  return async function listenerAuthHook(
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    if (!enabled) {
      return;
    }

    const url = request.url;
    if (url.startsWith('/api/health') || url.startsWith('/api/admin')) {
      return;
    }

    const remoteUser = request.headers['remote-user'] ?? request.headers['x-auth-user'];
    if (typeof remoteUser !== 'string' || remoteUser.trim().length === 0) {
      return reply.code(401).send({
        error: 'ListenerAuthRequired',
        message: 'Authentification auditeur requise (Phase 2).'
      });
    }
  };
}
