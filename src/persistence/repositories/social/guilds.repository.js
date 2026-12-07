// CAMADA 3 — Persistência | Squad 3 (Domínio Social)
// Somente SQL parametrizado e mapeamento linha -> objeto. NÃO decide regras de negócio:
// papéis, status, validações e mensagens chegam prontos da Camada 2.
import { getPool } from '../../postgres/pool.js';
import { ForeignKeyViolationError, UniqueViolationError } from '../../../shared/errors.js';

// constraint do PostgreSQL -> nome lógico do campo (detalhe de persistência que não vaza para o negócio)
const UNIQUE_FIELDS = {
  guilds_name_unique_ci: 'name',
  guild_memberships_pkey: 'membership',
};
const FOREIGN_KEY_FIELDS = {
  guilds_category_id_fkey: 'categoryId',
  guild_memberships_user_id_fkey: 'userId',
  guild_memberships_guild_id_fkey: 'guildId',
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
  description: row.description ?? '',
  createdAt: row.created_at,
});

const toGuildState = (row) => ({
  id: Number(row.id),
  name: row.name,
  active: row.active,
  closedAt: row.closed_at,
  maxMembers: Number(row.max_members),
});

const toMembership = (row) => ({
  guildId: Number(row.guild_id),
  userId: Number(row.user_id),
  role: row.role,
  status: row.status,
  joinedAt: row.joined_at,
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
  isMember: row.is_member,
  createdAt: row.created_at,
});

/**
 * Guildas "disponíveis" (ativas e públicas) para a tela de descoberta.
 * `search` (opcional) filtra por nome, sem diferenciar maiúsculas/minúsculas.
 * Pede `limit + 1` linhas para descobrir `hasMore` sem um segundo COUNT.
 * O total de membros conta só vínculos ATIVOS (coluna `status` da 005_guild_join.sql).
 *
 * Ordem de prioridade (estável, feita no SQL para valer entre as páginas):
 *   1. guildas de que o usuário participa — mais recentes primeiro (`created_at DESC`);
 *   2. guildas de que o usuário já participou e saiu (período encerrado em
 *      `guild_membership_history` ou vínculo INATIVO) — mais recentes primeiro;
 *   3. guildas de que nunca participou — mais membros primeiro (empate: mais recentes).
 * `id DESC` desempata no fim.
 */
export async function findAvailableGuilds({ search, limit, offset, userId }, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT *
     FROM (
       SELECT g.id, g.name, g.category_id, c.name AS category_name, g.created_at,
              COUNT(m.user_id)::int AS member_count,
              EXISTS (
                SELECT 1 FROM guild_memberships me
                 WHERE me.guild_id = g.id AND me.user_id = $4 AND me.status = 'ATIVO'
              ) AS is_member,
              (
                EXISTS (
                  SELECT 1 FROM guild_membership_history h
                   WHERE h.guild_id = g.id AND h.user_id = $4 AND h.ended_at IS NOT NULL
                )
                OR EXISTS (
                  SELECT 1 FROM guild_memberships mi
                   WHERE mi.guild_id = g.id AND mi.user_id = $4 AND mi.status <> 'ATIVO'
                )
              ) AS was_member
       FROM guilds g
       JOIN categories c ON c.id = g.category_id
       LEFT JOIN guild_memberships m ON m.guild_id = g.id AND m.status = 'ATIVO'
       WHERE g.active = TRUE AND g.is_public = TRUE AND g.closed_at IS NULL
         AND ($1::text IS NULL OR g.name ILIKE '%' || $1 || '%')
       GROUP BY g.id, c.name
     ) AS available
     ORDER BY
       CASE WHEN is_member THEN 0 WHEN was_member THEN 1 ELSE 2 END,
       CASE WHEN NOT is_member AND NOT was_member THEN member_count END DESC NULLS LAST,
       created_at DESC,
       id DESC
     LIMIT $2 OFFSET $3`,
    [search ?? null, limit + 1, offset, userId],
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
            (SELECT COUNT(*)::int FROM guild_memberships m
              WHERE m.guild_id = g.id AND m.status = 'ATIVO') AS member_count
     FROM guilds g
     JOIN categories c ON c.id = g.category_id
     WHERE g.active = TRUE AND g.is_public = TRUE AND g.closed_at IS NULL
       AND ($2::bigint IS NULL OR NOT EXISTS (
         SELECT 1 FROM guild_memberships me
          WHERE me.guild_id = g.id AND me.user_id = $2 AND me.status = 'ATIVO'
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
            (SELECT COUNT(*)::int FROM guild_memberships m
              WHERE m.guild_id = g.id AND m.status = 'ATIVO') AS member_count,
            ARRAY(
              SELECT u.name
              FROM guild_memberships m
              JOIN users u ON u.id = m.user_id
              WHERE m.guild_id = g.id AND m.status = 'ATIVO'
              ORDER BY m.joined_at, m.user_id
              LIMIT $5
            ) AS member_names
     FROM guild_memberships me
     JOIN guilds g ON g.id = me.guild_id
     JOIN categories c ON c.id = g.category_id
     WHERE me.user_id = $1 AND me.status = 'ATIVO'
       AND g.active = TRUE AND g.closed_at IS NULL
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
 * O vínculo nasce com o DEFAULT 'ATIVO' da coluna `status`.
 */
export async function createGuildWithAdmin(tx, guildData, userId) {
  const { name, categoryId, description = '', adminRole } = guildData;
  if (!adminRole) throw new TypeError('guildData.adminRole é obrigatório.');

  try {
    const rows = await tx.unsafe(
      'INSERT INTO guilds (name, category_id, description) VALUES ($1, $2, $3) RETURNING id, name, category_id, description, created_at',
      [name, categoryId, description],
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

// ---------------------------------------------------------------------------
// Ingressar / sair da guilda
// ---------------------------------------------------------------------------

/** Estado da guilda (existência, ativa, limite de membros). null se não existir. */
export async function findGuildById(guildId, db = getPool()) {
  const rows = await db.unsafe(
    'SELECT id, name, active, closed_at, max_members FROM guilds WHERE id = $1',
    [guildId],
  );
  return rows[0] ? toGuildState(rows[0]) : null;
}

/**
 * Igual a findGuildById, mas bloqueia a linha até o fim da transação (`tx` obrigatório).
 * Serializa ingressos/saídas concorrentes na mesma guilda.
 */
export async function lockGuildForUpdate(guildId, tx) {
  const rows = await tx.unsafe(
    'SELECT id, name, active, closed_at, max_members FROM guilds WHERE id = $1 FOR UPDATE',
    [guildId],
  );
  return rows[0] ? toGuildState(rows[0]) : null;
}

/** Dados públicos da guilda e total de membros ATIVOS. */
export async function findGuildDetails(guildId, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT g.id, g.name, g.description, g.category_id, c.name AS category_name,
            g.active, g.closed_at, g.created_at,
            (SELECT COUNT(*)::int FROM guild_memberships m
              WHERE m.guild_id = g.id AND m.status = 'ATIVO') AS member_count
       FROM guilds g
       JOIN categories c ON c.id = g.category_id
      WHERE g.id = $1`,
    [guildId],
  );
  const row = rows[0];
  return row
    ? {
        id: Number(row.id),
        name: row.name,
        description: row.description,
        categoryId: Number(row.category_id),
        categoryName: row.category_name,
        active: row.active,
        closedAt: row.closed_at,
        createdAt: row.created_at,
        memberCount: Number(row.member_count),
      }
    : null;
}

/** Publicações vinculadas à guilda, ordenadas por data e id. */
export async function listGuildPublications(guildId, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT id, author_id, content, created_at
       FROM publications
      WHERE guild_id = $1
      ORDER BY created_at DESC, id DESC`,
    [guildId],
  );
  return rows.map((row) => ({
    id: Number(row.id),
    authorId: Number(row.author_id),
    content: row.content,
    createdAt: row.created_at,
  }));
}

/** Mantém a associação ativa estável enquanto uma leitura privada termina. */
export async function lockActiveMembershipForRead(guildId, userId, tx) {
  const rows = await tx.unsafe(
    `SELECT guild_id, user_id, role, status, joined_at
       FROM guild_memberships
      WHERE guild_id = $1 AND user_id = $2 AND status = 'ATIVO'
      FOR SHARE`,
    [guildId, userId],
  );
  return rows[0] ? toMembership(rows[0]) : null;
}

/** Vínculo do usuário com a guilda (qualquer status). null se nunca participou. */
export async function findMembership(guildId, userId, db = getPool()) {
  const rows = await db.unsafe(
    'SELECT guild_id, user_id, role, status, joined_at FROM guild_memberships WHERE guild_id = $1 AND user_id = $2',
    [guildId, userId],
  );
  return rows[0] ? toMembership(rows[0]) : null;
}

/** Quantidade de membros com status 'ATIVO'. */
export async function countActiveMembers(guildId, db = getPool()) {
  const rows = await db.unsafe(
    "SELECT COUNT(*)::int AS total FROM guild_memberships WHERE guild_id = $1 AND status = 'ATIVO'",
    [guildId],
  );
  return Number(rows[0].total);
}

/**
 * Cria o vínculo ou reativa um existente (reingresso). Usa o `tx` do caso de uso.
 * Papel e status chegam prontos da Camada 2.
 */
export async function upsertActiveMembership(tx, { guildId, userId, role, status }) {
  if (!role || !status) throw new TypeError('role e status são obrigatórios.');
  try {
    const rows = await tx.unsafe(
      `INSERT INTO guild_memberships (guild_id, user_id, role, status)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (guild_id, user_id)
       DO UPDATE SET status = EXCLUDED.status, role = EXCLUDED.role
       RETURNING guild_id, user_id, role, status, joined_at`,
      [guildId, userId, role, status],
    );
    return toMembership(rows[0]);
  } catch (error) {
    throw translateDatabaseError(error);
  }
}

/** Demais membros ATIVOS da guilda (todos, menos `userId`). */
export async function listOtherMembers(guildId, userId, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT user_id, role FROM guild_memberships
      WHERE guild_id = $1 AND user_id <> $2 AND status = 'ATIVO'
      ORDER BY joined_at ASC, user_id ASC`,
    [guildId, userId],
  );
  return rows.map((row) => ({ userId: Number(row.user_id), role: row.role }));
}

/** Todos os membros ATIVOS da guilda, ordenados pela entrada. */
export async function listActiveMembers(guildId, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT user_id, role, joined_at
       FROM guild_memberships
      WHERE guild_id = $1 AND status = 'ATIVO'
      ORDER BY joined_at ASC, user_id ASC`,
    [guildId],
  );
  return rows.map((row) => ({
    userId: Number(row.user_id),
    role: row.role,
    joinedAt: row.joined_at,
  }));
}

/** Remove o vínculo (DELETE). Devolve true se havia vínculo. */
export async function removeMembership(tx, { guildId, userId }) {
  const rows = await tx.unsafe(
    'DELETE FROM guild_memberships WHERE guild_id = $1 AND user_id = $2 RETURNING user_id',
    [guildId, userId],
  );
  return rows.length > 0;
}

/** Altera o papel de um membro ATIVO. Devolve true se algum vínculo foi atualizado. */
export async function updateMemberRole(tx, { guildId, userId, role }) {
  const rows = await tx.unsafe(
    "UPDATE guild_memberships SET role = $3 WHERE guild_id = $1 AND user_id = $2 AND status = 'ATIVO' RETURNING user_id",
    [guildId, userId, role],
  );
  return rows.length > 0;
}

// ---------------------------------------------------------------------------
// Apagar guilda (encerramento lógico via `closed_at`) — todas usam o `tx` do caso de uso
// ---------------------------------------------------------------------------

/**
 * Busca a guilda e BLOQUEIA a linha (FOR UPDATE) até o fim da transação, devolvendo
 * `closedAt` para a Camada 2 distinguir ativa de encerrada. null se não existir.
 */
export async function lockGuildForClosure(guildId, tx) {
  const rows = await tx.unsafe('SELECT id, name, closed_at FROM guilds WHERE id = $1 FOR UPDATE', [guildId]);
  return rows[0] ? { id: Number(rows[0].id), name: rows[0].name, closedAt: rows[0].closed_at } : null;
}

/** Encerramento lógico: preenche `closed_at`; a linha de `guilds` (e as publicações) é preservada. */
export async function closeGuild(guildId, tx) {
  await tx.unsafe('UPDATE guilds SET closed_at = NOW() WHERE id = $1 AND closed_at IS NULL', [guildId]);
}

/** Desvincula todos os participantes da guilda (o trigger de histórico fecha os períodos abertos). */
export async function deleteMembershipsByGuild(guildId, tx) {
  await tx.unsafe('DELETE FROM guild_memberships WHERE guild_id = $1', [guildId]);
}
