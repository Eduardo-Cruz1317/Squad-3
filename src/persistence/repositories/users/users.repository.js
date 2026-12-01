// CAMADA 3 — Persistência | Squad 1 (Domínio de Usuários)
// Leitura dos dados PÚBLICOS de usuários (id e nome) para outros domínios. Nunca expõe
// e-mail nem hash de senha. Os demais squads não consultam `users` diretamente: passam
// pela interface em src/business/application/users/user-directory.service.js.
import { getPool } from '../../postgres/pool.js';

const toPublicProfile = (row) => ({ id: Number(row.id), name: row.name });

/** Perfis públicos dos IDs informados (ordem não garantida). */
export async function findPublicProfilesByIds(ids, db = getPool()) {
  if (ids.length === 0) return [];
  const rows = await db.unsafe(
    'SELECT id, name FROM users WHERE id = ANY($1::bigint[])',
    [ids],
  );
  return rows.map(toPublicProfile);
}

/** Usuários mais recentes, exceto os `excludeIds`, para sugestões de "Pessoas para seguir". */
export async function findRecentPublicProfiles({ excludeIds, limit }, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT id, name FROM users
     WHERE NOT (id = ANY($1::bigint[]))
     ORDER BY created_at DESC, id DESC
     LIMIT $2`,
    [excludeIds, limit],
  );
  return rows.map(toPublicProfile);
}
