// CAMADA 3 — Persistência | Squad 2 (Quests)
// Somente SQL parametrizado e mapeamento linha -> objeto. NÃO decide regras de negócio:
// XP, status e validações chegam prontos da Camada 2.
import { getPool } from '../../postgres/pool.js';
import { ForeignKeyViolationError, UniqueViolationError } from '../../../shared/errors.js';

// constraint do PostgreSQL -> nome lógico do campo (detalhe de persistência que não vaza para o negócio)
const FOREIGN_KEY_FIELDS = {
  quests_category_id_fkey: 'categoryId',
  quests_user_id_fkey: 'userId',
  quests_template_id_fkey: 'templateId',
  quest_completions_quest_id_fkey: 'questId',
  quest_completions_user_id_fkey: 'userId',
  quest_participations_quest_id_fkey: 'questId',
  quest_participations_user_id_fkey: 'userId',
};

const UNIQUE_FIELDS = {
  quest_completions_quest_user_key: 'quest',
  quest_completions_user_idempotency_key: 'idempotencyKey',
  quest_participations_pkey: 'participation',
};

function translateDatabaseError(error) {
  if (error?.code === '23503' && FOREIGN_KEY_FIELDS[error.constraint_name]) {
    return new ForeignKeyViolationError(FOREIGN_KEY_FIELDS[error.constraint_name], error);
  }
  if (error?.code === '23505' && UNIQUE_FIELDS[error.constraint_name]) {
    return new UniqueViolationError(UNIQUE_FIELDS[error.constraint_name], error);
  }
  return error;
}

const isNil = (value) => value === null || value === undefined;

// BIGINT e NUMERIC chegam como string no driver `postgres`; TIMESTAMPTZ chega como Date.
const toIsoDateTime = (value) => (value instanceof Date ? value.toISOString() : new Date(value).toISOString());

const toCategory = (row) => ({
  id: Number(row.id),
  name: row.name,
  difficulty: row.difficulty ?? null,
  baseXp: isNil(row.base_xp) ? null : Number(row.base_xp),
});

export const toQuest = (row) => ({
  id: Number(row.id),
  userId: Number(row.user_id),
  templateId: isNil(row.template_id) ? null : Number(row.template_id),
  categoryId: Number(row.category_id),
  category: { id: Number(row.category_id), name: row.category_name },
  title: row.title,
  description: row.description,
  deadline: toIsoDateTime(row.deadline),
  difficulty: row.difficulty ?? null,
  xp: Number(row.xp),
  guildId: isNil(row.guild_id) ? null : Number(row.guild_id),
  isGuild: row.is_guild,
  durationHours: isNil(row.duration_hours) ? null : Number(row.duration_hours),
  status: row.status,
  validationStatus: row.validation_status,
  validationNote: row.validation_note ?? null,
  validatedAt: isNil(row.validated_at) ? null : toIsoDateTime(row.validated_at),
  createdAt: row.created_at,
});

export const QUEST_COLUMNS = `q.id, q.user_id, q.template_id, q.category_id, c.name AS category_name, q.title, q.description,
  q.deadline, q.difficulty, q.xp, q.guild_id, q.is_guild, q.duration_hours, q.status, q.validation_status,
  q.validation_note, q.validated_at, q.created_at`;

/** Categorias de quest (referência). */
export async function listCategories(db = getPool()) {
  const rows = await db.unsafe('SELECT id, name, difficulty, base_xp FROM quest_categories ORDER BY name');
  return rows.map(toCategory);
}

export async function categoryExists(categoryId, db = getPool()) {
  const rows = await db.unsafe('SELECT 1 FROM quest_categories WHERE id = $1', [categoryId]);
  return rows.length > 0;
}

/** Insere a quest com os valores já decididos pela Camada 2 (usuário, XP, status e validação inclusos). */
export async function insertQuest(tx, quest) {
  const {
    userId, templateId, categoryId, title, description, deadline, difficulty, xp,
    guildId, isGuild, durationHours, status, validationStatus,
  } = quest;
  if (!userId || !status) throw new TypeError('quest.userId e quest.status são obrigatórios.');

  try {
    const rows = await tx.unsafe(
      `WITH inserted AS (
         INSERT INTO quests (user_id, template_id, category_id, title, description, deadline, difficulty, xp,
                             guild_id, is_guild, duration_hours, status, validation_status)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
         RETURNING *
       )
       SELECT ${QUEST_COLUMNS} FROM inserted q JOIN quest_categories c ON c.id = q.category_id`,
      [userId, templateId, categoryId, title, description, deadline, difficulty, xp,
        guildId, isGuild, durationHours, status, validationStatus],
    );
    return toQuest(rows[0]);
  } catch (error) {
    throw translateDatabaseError(error);
  }
}

/** Participação em quest de guilda (o criador também participa). */
export async function insertParticipation(tx, { questId, userId, guildId }) {
  try {
    await tx.unsafe(
      'INSERT INTO quest_participations (quest_id, user_id, guild_id) VALUES ($1, $2, $3)',
      [questId, userId, guildId],
    );
  } catch (error) {
    throw translateDatabaseError(error);
  }
}

export async function findById(id, db = getPool()) {
  const rows = await db.unsafe(
    `SELECT ${QUEST_COLUMNS} FROM quests q JOIN quest_categories c ON c.id = q.category_id WHERE q.id = $1`,
    [id],
  );
  return rows[0] ? toQuest(rows[0]) : null;
}

export async function isParticipant(questId, userId, db = getPool()) {
  const rows = await db.unsafe('SELECT 1 FROM quest_participations WHERE quest_id = $1 AND user_id = $2', [questId, userId]);
  return rows.length > 0;
}

/** Quests pendentes e no prazo do usuário (próprias ou com participação), mais urgentes primeiro. */
export async function listActive(db = getPool(), { userId, categoryId = null }) {
  const rows = await db.unsafe(
    `SELECT ${QUEST_COLUMNS}
       FROM quests q
       JOIN quest_categories c ON c.id = q.category_id
      WHERE q.status = 'pendente'
        AND q.deadline > NOW()
        AND (q.user_id = $1
             OR EXISTS (SELECT 1 FROM quest_participations p WHERE p.quest_id = q.id AND p.user_id = $1))
        AND ($2::bigint IS NULL OR q.category_id = $2::bigint)
      ORDER BY q.deadline ASC, q.id ASC`,
    [userId, categoryId],
  );
  return rows.map(toQuest);
}

/** Quests concluídas pelo usuário, incluindo data e XP registrados na conclusão. */
export async function listCompleted(db = getPool(), { userId }) {
  const rows = await db.unsafe(
    `SELECT ${QUEST_COLUMNS}, qc.completed_at, qc.xp_awarded
       FROM quest_completions qc
       JOIN quests q ON q.id = qc.quest_id
       JOIN quest_categories c ON c.id = q.category_id
      WHERE qc.user_id = $1
      ORDER BY qc.completed_at DESC, q.id DESC`,
    [userId],
  );
  return rows.map((row) => ({ ...toQuest(row), completedAt: toIsoDateTime(row.completed_at), xpAwarded: Number(row.xp_awarded) }));
}

/**
 * Marca como concluída só se ainda estiver em um status concluível e dentro do prazo (comparado com NOW() do banco)
 * e sem validação bloqueante (fecha a corrida entre a leitura da quest e o UPDATE).
 * Atualização condicional: duas conclusões simultâneas disputam a mesma linha e só uma altera. Devolve true/false.
 */
export async function markCompleted(tx, { questId, statuses, blockedValidation }) {
  const rows = await tx.unsafe(
    `UPDATE quests SET status = 'concluida'
      WHERE id = $1 AND status = ANY($2::text[]) AND deadline > NOW()
        AND validation_status <> ALL($3::text[])
      RETURNING id`,
    [questId, statuses, blockedValidation],
  );
  return rows.length > 0;
}

/** Registra a conclusão. UNIQUE (quest, usuário) e (usuário, chave) viram UniqueViolationError. */
export async function insertCompletion(tx, { questId, userId, idempotencyKey, xpAwarded }) {
  try {
    const rows = await tx.unsafe(
      `INSERT INTO quest_completions (quest_id, user_id, idempotency_key, xp_awarded)
       VALUES ($1, $2, $3, $4)
       RETURNING id, completed_at`,
      [questId, userId, idempotencyKey, xpAwarded],
    );
    return { id: Number(rows[0].id), completedAt: rows[0].completed_at };
  } catch (error) {
    throw translateDatabaseError(error);
  }
}
