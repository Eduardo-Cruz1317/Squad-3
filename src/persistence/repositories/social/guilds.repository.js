// CAMADA 3 — Persistência | Squad 3 (Domínio Social)
// Somente SQL parametrizado e mapeamento linha -> objeto. NÃO decide regras de negócio:
// papéis, validações e mensagens chegam prontos da Camada 2.
import { getPool } from '../../postgres/pool.js';
import { ForeignKeyViolationError, UniqueViolationError } from '../../../shared/errors.js';

// constraint do PostgreSQL -> nome lógico do campo (detalhe de persistência que não vaza para o negócio)
const UNIQUE_FIELDS = { guilds_name_unique_ci: 'name' };
const FOREIGN_KEY_FIELDS = {
  guilds_category_id_fkey: 'categoryId',
  guild_memberships_user_id_fkey: 'userId',
};

function translateDatabaseError(error) {
  if (error?.code === '23505' && UNIQUE_FIELDS[error.constraint_name]) {
    return new UniqueViolationError(UNIQUE_FIELDS[error.constraint_name], error);
  }
  if (error?.code === '23503' && FOREIGN_KEY_FIELDS[error.constraint_name]) {
    return new ForeignKeyViolationError(FOREIGN_KEY_FIELDS[error.constraint_name], error);
  }
  return error;
}

// BIGINT chega como string no driver `postgres`
const toGuild = (row) => ({
  id: Number(row.id),
  name: row.name,
  categoryId: Number(row.category_id),
  createdAt: row.created_at,
});

const toCategory = (row) => ({ id: Number(row.id), name: row.name });

/** Busca guilda pelo nome (sem diferenciar maiúsculas/minúsculas, igual ao índice único). */
export async function findByName(name, db = getPool()) {
  const rows = await db.unsafe(
    'SELECT id, name, category_id, created_at FROM guilds WHERE LOWER(name) = LOWER($1) LIMIT 1',
    [name],
  );
  return rows[0] ? toGuild(rows[0]) : null;
}

/** Consulta da categoria selecionada. */
export async function findCategoryById(categoryId, db = getPool()) {
  const rows = await db.unsafe('SELECT id, name FROM categories WHERE id = $1', [categoryId]);
  return rows[0] ? toCategory(rows[0]) : null;
}

/** Categorias disponíveis para seleção na UI. */
export async function listCategories(db = getPool()) {
  const rows = await db.unsafe('SELECT id, name FROM categories ORDER BY name');
  return rows.map(toCategory);
}

const toAvailableGuild = (row) => ({
  id: Number(row.id),
  name: row.name,
  categoryId: Number(row.category_id),
  categoryName: row.category_name,
  memberCount: Number(row.member_count),
  createdAt: row.created_at,
});

/**
 * Guildas "disponíveis" (ativas e públicas) para a tela de descoberta.
 * `search` (opcional) filtra por nome, sem diferenciar maiúsculas/minúsculas.
 * Pede `limit + 1` linhas para descobrir `hasMore` sem um segundo COUNT.
 * Ordena por `created_at DESC, id DESC` (mais recentes primeiro, estável) — mesmo par do
 * índice parcial da migration, percorrido de trás para frente.
 */
export async function findAvailableGuilds({ search, limit, offset }, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT g.id, g.name, g.category_id, c.name AS category_name, g.created_at,
            COUNT(m.user_id)::int AS member_count
     FROM guilds g
     JOIN categories c ON c.id = g.category_id
     LEFT JOIN guild_memberships m ON m.guild_id = g.id
     WHERE g.active = TRUE AND g.is_public = TRUE
       AND ($1::text IS NULL OR g.name ILIKE '%' || $1 || '%')
     GROUP BY g.id, c.name
     ORDER BY g.created_at DESC, g.id DESC
     LIMIT $2 OFFSET $3`,
    [search ?? null, limit + 1, offset],
  );
  const hasMore = rows.length > limit;
  return { guilds: rows.slice(0, limit).map(toAvailableGuild), hasMore };
}

/**
 * Guildas sugeridas no feed vazio ("Guildas em alta"). Não inventa ranking de popularidade:
 * lista as guildas disponíveis (mesmo filtro `active`/`is_public` da descoberta, colunas de
 * 004_guild_discovery.sql) da mais recente para a mais antiga, com o total de membros.
 * `excludeMemberId` (opcional) tira as guildas de que esse usuário já participa.
 */
export async function findSuggestedGuilds(limit, { excludeMemberId = null } = {}, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT g.id, g.name, g.category_id, c.name AS category_name, g.created_at,
            (SELECT COUNT(*)::int FROM guild_memberships m WHERE m.guild_id = g.id) AS member_count
     FROM guilds g
     JOIN categories c ON c.id = g.category_id
     WHERE g.active = TRUE AND g.is_public = TRUE
       AND ($2::bigint IS NULL OR NOT EXISTS (
         SELECT 1 FROM guild_memberships me WHERE me.guild_id = g.id AND me.user_id = $2
       ))
     ORDER BY g.created_at DESC, g.id DESC
     LIMIT $1`,
    [limit, excludeMemberId],
  );
  return rows.map(toAvailableGuild);
}

const toMemberGuild = (row) => ({
  id: Number(row.id),
  name: row.name,
  categoryId: Number(row.category_id),
  categoryName: row.category_name,
  memberCount: Number(row.member_count),
  role: row.role,
  joinedAt: row.joined_at,
  createdAt: row.created_at,
  members: (row.member_names ?? []).map((name) => ({ name })),
});

/**
 * Guildas ativas das quais `userId` é membro (públicas ou não), da entrada mais recente
 * para a mais antiga (`joined_at DESC, id DESC`). `members` traz os nomes dos primeiros
 * `membersPreviewLimit` membros (ordem de entrada), para os avatares do card.
 * Usa o índice `guild_memberships_user_id_idx`. Pede `limit + 1` linhas para `hasMore`.
 */
export async function findMemberGuilds({ userId, search, limit, offset, membersPreviewLimit }, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT g.id, g.name, g.category_id, c.name AS category_name, g.created_at,
            me.role, me.joined_at,
            (SELECT COUNT(*)::int FROM guild_memberships m WHERE m.guild_id = g.id) AS member_count,
            ARRAY(
              SELECT u.name
              FROM guild_memberships m
              JOIN users u ON u.id = m.user_id
              WHERE m.guild_id = g.id
              ORDER BY m.joined_at, m.user_id
              LIMIT $5
            ) AS member_names
     FROM guild_memberships me
     JOIN guilds g ON g.id = me.guild_id
     JOIN categories c ON c.id = g.category_id
     WHERE me.user_id = $1 AND g.active = TRUE
       AND ($2::text IS NULL OR g.name ILIKE '%' || $2 || '%')
     ORDER BY me.joined_at DESC, g.id DESC
     LIMIT $3 OFFSET $4`,
    [userId, search ?? null, limit + 1, offset, membersPreviewLimit],
  );
  const hasMore = rows.length > limit;
  return { guilds: rows.slice(0, limit).map(toMemberGuild), hasMore };
}

/**
 * Insere a guilda e o vínculo do criador na MESMA transação (o `tx` recebido).
 * `guildData.adminRole` é definido pela Camada 2; aqui apenas é gravado.
 */
export async function createGuildWithAdmin(tx, guildData, userId) {
  const { name, categoryId, adminRole } = guildData;
  if (!adminRole) throw new TypeError('guildData.adminRole é obrigatório.');

  try {
    const rows = await tx.unsafe(
      'INSERT INTO guilds (name, category_id) VALUES ($1, $2) RETURNING id, name, category_id, created_at',
      [name, categoryId],
    );
    const guild = rows[0];
    await tx.unsafe(
      'INSERT INTO guild_memberships (guild_id, user_id, role) VALUES ($1, $2, $3)',
      [guild.id, userId, adminRole],
    );
    return toGuild(guild);
  } catch (error) {
    throw translateDatabaseError(error);
  }
}
