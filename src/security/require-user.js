// Segurança transversal | valida a assinatura e as claims do JWT de acesso.
import accessTokenModule from '../../api/_lib/access-token.cjs';
import { UnauthenticatedError } from '../shared/errors.js';

const { extractBearerToken, verifyAccessToken } = accessTokenModule;

/** Fábrica com validador injetável para testes sem segredo de ambiente. */
export function createRequireUser({ verifyToken = verifyAccessToken } = {}) {
  return async function requireUser(headers) {
    const token = extractBearerToken(headers);
    if (!token) throw new UnauthenticatedError();

    const claims = verifyToken(token);
    const userId = Number(claims?.sub);
    if (!claims || !Number.isSafeInteger(userId) || userId <= 0) {
      throw new UnauthenticatedError();
    }
    return userId;
  };
}

export const requireUser = createRequireUser();
