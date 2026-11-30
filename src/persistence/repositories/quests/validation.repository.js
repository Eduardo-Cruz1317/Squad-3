// CAMADA 3 — Persistência | Squad 2 (Quests)
// Validação de quests por monitor: papel da conta, fila de quests aguardando e gravação da decisão.
// Só SQL parametrizado; quem pode validar e o que vale como decisão é decidido na Camada 2.
import { getPool } from '../../postgres/pool.js';
import { QUEST_COLUMNS, toQuest } from './quests.repository.js';

/** Papel da conta (users.role) ou null se o usuário não existir. */
export async function findUserRole(userId, db = getPool()) {
  const rows = await db.unsafe('SELECT role FROM users WHERE id = $1', [userId]);
  return rows[0] ? rows[0].role : null;
}

/**
 * Quests pendentes, no prazo e aguardando validação, das mais antigas para as mais novas.
 * Não lista as quests do próprio monitor (nem as de guilda das quais ele participa).
 */
export async function listAwaiting(db = getPool(), { validatorId }) {
  const rows = await db.unsafe(
    `SELECT ${QUEST_COLUMNS}, u.name AS owner_name
       FROM quests q
       JOIN quest_categories c ON c.id = q.category_id
       JOIN users u ON u.id = q.user_id
      WHERE q.validation_status = 'aguardando'
        AND q.status = 'pendente'
        AND q.deadline > NOW()
        AND q.user_id <> $1
        AND NOT EXISTS (SELECT 1 FROM quest_participations p WHERE p.quest_id = q.id AND p.user_id = $1)
      ORDER BY q.created_at ASC, q.id ASC`,
    [validatorId],
  );
  return rows.map((row) => ({ ...toQuest(row), owner: { id: Number(row.user_id), name: row.owner_name } }));
}

/**
 * Grava a decisão só se a quest ainda estiver pendente, no prazo e aguardando validação.
 * Atualização condicional: dois monitores decidindo ao mesmo tempo disputam a mesma linha e só um altera.
 * Devolve a quest atualizada ou null.
 */
export async function recordDecision(db = getPool(), { questId, decision, note, validatorId }) {
  const rows = await db.unsafe(
    `WITH updated AS (
       UPDATE quests
          SET validation_status = $2, validation_note = $3, validated_by = $4, validated_at = NOW()
        WHERE id = $1 AND validation_status = 'aguardando' AND status = 'pendente' AND deadline > NOW()
        RETURNING *
     )
     SELECT ${QUEST_COLUMNS} FROM updated q JOIN quest_categories c ON c.id = q.category_id`,
    [questId, decision, note, validatorId],
  );
  return rows[0] ? toQuest(rows[0]) : null;
}
