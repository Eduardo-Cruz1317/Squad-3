// CAMADA 3 — Persistência | Squad 3 (Domínio Social)
// Feed de atividades: SQL parametrizado e mapeamento linha -> objeto. NÃO decide regras de
// negócio (tamanho do texto, permissão de publicar em guilda): isso chega pronto da Camada 2.
//
// Não consulta a tabela `users` (domínio do Squad 1): devolve apenas `authorId`; os dados
// públicos do autor são completados pela Camada 2 através da interface de usuários.
import { getPool } from '../../postgres/pool.js';
import { ForeignKeyViolationError } from '../../../shared/errors.js';

const FOREIGN_KEY_FIELDS = {
  publications_author_id_fkey: 'authorId',
  publications_guild_id_fkey: 'guildId',
};

function translateDatabaseError(error) {
  if (error?.code === '23503' && FOREIGN_KEY_FIELDS[error.constraint_name]) {
    return new ForeignKeyViolationError(FOREIGN_KEY_FIELDS[error.constraint_name], error);
  }
  return error;
}

// BIGINT chega como string no driver `postgres`
const toPublication = (row) => ({
  id: Number(row.id),
  authorId: Number(row.author_id),
  guild: row.guild_id === null || row.guild_id === undefined
    ? null
    : { id: Number(row.guild_id), name: row.guild_name },
  content: row.content,
  createdAt: row.created_at,
});

/**
 * Publicações que formam o feed de `userId`: as dele, as de quem ele segue (`user_follows`)
 * e as das guildas de que participa (`guild_memberships`), da mais recente para a mais antiga.
 * `since` (Date, opcional) traz só o que foi criado depois desse instante (atualização incremental);
 * `beforeId` (ID, opcional) pagina a partir da posição exata de uma publicação já carregada.
 *
 * O relógio do banco (`NOW()`) volta junto em `serverTime`, para o cliente usar como próximo
 * `since` sem depender do relógio do servidor da aplicação. Por isso a consulta parte de uma
 * linha fixa (`clock`) com LEFT JOIN LATERAL: mesmo sem publicações, sempre há uma linha.
 */
export async function findFeedPublications({ userId, since = null, beforeId = null, limit }, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT clock.server_time, p.id, p.author_id, p.guild_id, p.guild_name, p.content, p.created_at
     FROM (SELECT NOW() AS server_time) clock
     LEFT JOIN LATERAL (
       SELECT pub.id, pub.author_id, pub.guild_id, g.name AS guild_name, pub.content, pub.created_at
       FROM publications pub
       LEFT JOIN guilds g ON g.id = pub.guild_id
       WHERE (
           (pub.guild_id IS NULL AND (
             pub.author_id = $1
             OR pub.author_id IN (SELECT f.followed_id FROM user_follows f WHERE f.follower_id = $1)
           ))
           OR pub.guild_id IN (
             SELECT m.guild_id
             FROM guild_memberships m
             JOIN guilds member_guild ON member_guild.id = m.guild_id
             WHERE m.user_id = $1
               AND m.status = 'ATIVO'
               AND member_guild.active = TRUE
               AND member_guild.closed_at IS NULL
           )
         )
         AND ($2::timestamptz IS NULL OR pub.created_at > $2::timestamptz)
         AND ($3::bigint IS NULL OR (pub.created_at, pub.id) < (
           SELECT boundary.created_at, boundary.id FROM publications boundary WHERE boundary.id = $3
         ))
       ORDER BY pub.created_at DESC, pub.id DESC
       LIMIT $4
     ) p ON TRUE
     ORDER BY p.created_at DESC NULLS LAST, p.id DESC`,
    [userId, since, beforeId, limit],
  );
  const serverTime = rows[0]?.server_time ?? null;
  const publications = rows.filter((row) => row.id !== null && row.id !== undefined).map(toPublication);
  return { publications, serverTime };
}

/** IDs dos usuários que `userId` segue (para não recomendá-los de novo). */
export async function findFollowedUserIds(userId, db = getPool()) {
  const rows = await db.unsafe(
    'SELECT followed_id FROM user_follows WHERE follower_id = $1',
    [userId],
  );
  return rows.map((row) => Number(row.followed_id));
}

/** `true` se `userId` tem vínculo com a guilda `guildId`. */
export async function isGuildMember({ userId, guildId }, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT 1
       FROM guild_memberships m
       JOIN guilds g ON g.id = m.guild_id
      WHERE m.guild_id = $1 AND m.user_id = $2 AND m.status = 'ATIVO'
        AND g.active = TRUE AND g.closed_at IS NULL
      LIMIT 1`,
    [guildId, userId],
  );
  return rows.length > 0;
}

/** Grava a publicação (conteúdo já validado pela Camada 2) e devolve-a com o nome da guilda. */
export async function createPublication({ authorId, content, guildId = null }, db = getPool()) {
  try {
    const rows = await db.unsafe(
      `WITH inserted AS (
         INSERT INTO publications (author_id, guild_id, content)
         VALUES ($1, $2, $3)
         RETURNING id, author_id, guild_id, content, created_at
       )
       SELECT i.id, i.author_id, i.guild_id, g.name AS guild_name, i.content, i.created_at
       FROM inserted i
       LEFT JOIN guilds g ON g.id = i.guild_id`,
      [authorId, guildId, content],
    );
    return toPublication(rows[0]);
  } catch (error) {
    throw translateDatabaseError(error);
  }
}
