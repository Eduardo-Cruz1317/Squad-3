// CAMADA 2 — Negócio / subcamada Aplicação | Squad 1 (Domínio de Usuários)
// Interface pública do domínio de usuários para os outros squads (ex.: feed do Squad 3).
// Entrega só dados públicos (id, nome). Quem consome não conhece a tabela `users`.
import * as defaultRepository from '../../../persistence/repositories/users/users.repository.js';

export const USER_SUGGESTIONS_MAX_LIMIT = 20;

const uniquePositiveIds = (ids) =>
  [...new Set((ids ?? []).filter((id) => Number.isSafeInteger(id) && id > 0))];

/** Fábrica com dependências injetáveis (permite testar sem banco). */
export function createUserDirectory({ repository }) {
  /** Perfis públicos dos IDs pedidos, como Map(id -> { id, name }). */
  async function getPublicProfiles(ids) {
    const unique = uniquePositiveIds(ids);
    if (unique.length === 0) return new Map();
    const profiles = await repository.findPublicProfilesByIds(unique);
    return new Map(profiles.map((profile) => [profile.id, profile]));
  }

  /** Sugestões de pessoas para seguir, sem os IDs de `excludeIds` (o próprio usuário, quem já segue). */
  async function suggestUsers({ excludeIds = [], limit }) {
    const safeLimit = Math.min(Math.max(1, Math.trunc(limit) || 1), USER_SUGGESTIONS_MAX_LIMIT);
    return repository.findRecentPublicProfiles({ excludeIds: uniquePositiveIds(excludeIds), limit: safeLimit });
  }

  return { getPublicProfiles, suggestUsers };
}

const defaultDirectory = createUserDirectory({ repository: defaultRepository });

export const getPublicProfiles = defaultDirectory.getPublicProfiles;
export const suggestUsers = defaultDirectory.suggestUsers;
