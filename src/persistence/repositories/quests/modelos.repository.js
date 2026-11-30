// CAMADA 3 — Persistência | Squad 2 (Quests)
// Modelos de quest (catálogo). Somente SQL parametrizado e mapeamento linha -> objeto.
import { getPool } from '../../postgres/pool.js';

const SELECT_TEMPLATE = `
  SELECT t.id, t.code, t.title, t.description, t.difficulty, t.default_xp, t.active,
         t.category_id, c.name AS category_name
    FROM quest_templates t
    JOIN quest_categories c ON c.id = t.category_id`;

const toTemplate = (row) => ({
  id: Number(row.id),
  code: row.code,
  title: row.title,
  description: row.description,
  difficulty: row.difficulty,
  defaultXp: Number(row.default_xp),
  active: row.active,
  category: { id: Number(row.category_id), name: row.category_name },
});

/** Modelos ativos para o catálogo, na ordem do cadastro. */
export async function listActive(db = getPool()) {
  const rows = await db.unsafe(`${SELECT_TEMPLATE} WHERE t.active ORDER BY t.id`);
  return rows.map(toTemplate);
}

/** Modelo por id (ativo ou não; quem decide é o serviço). */
export async function findById(id, db = getPool()) {
  const rows = await db.unsafe(`${SELECT_TEMPLATE} WHERE t.id = $1`, [id]);
  return rows[0] ? toTemplate(rows[0]) : null;
}
