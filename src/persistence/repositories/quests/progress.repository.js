// CAMADA 3 — Persistência | Squad 2 (Quests)
// Progresso acumulado do usuário (XP total e nível). Sem regra de negócio:
// o nível é calculado na Camada 2 e só gravado aqui.

const toProgress = (row) => ({ totalXp: Number(row.total_xp), level: Number(row.current_level) });

/** Soma XP (cria a linha na primeira vez) e devolve o total e o nível gravados. */
export async function addXp(tx, { userId, xp }) {
  const rows = await tx.unsafe(
    `INSERT INTO user_progress (user_id, total_xp)
     VALUES ($1, $2)
     ON CONFLICT (user_id) DO UPDATE
       SET total_xp = user_progress.total_xp + EXCLUDED.total_xp, updated_at = NOW()
     RETURNING total_xp, current_level`,
    [userId, xp],
  );
  return toProgress(rows[0]);
}

/** Grava o nível já decidido pela Camada 2. */
export async function setLevel(tx, { userId, level }) {
  await tx.unsafe('UPDATE user_progress SET current_level = $2, updated_at = NOW() WHERE user_id = $1', [userId, level]);
}
