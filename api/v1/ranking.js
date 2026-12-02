'use strict';

const { createHash } = require('node:crypto');
const getDatabase = require('../_lib/db');

function json(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(payload));
}

module.exports = async function ranking(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return json(res, 405, { message: 'Método não permitido.' });
  }
  const raw = req.headers?.authorization ?? req.headers?.Authorization;
  const match = typeof raw === 'string' && /^Bearer\s+([A-Za-z0-9_-]{20,200})$/i.exec(raw.trim());
  if (!match) return json(res, 401, { message: 'Autenticação necessária.' });
  const periodo = typeof req.query?.periodo === 'string' ? req.query.periodo : 'mensal';
  if (!['diario', 'semanal', 'mensal'].includes(periodo)) {
    return json(res, 400, { message: 'Período inválido. Use diario, semanal ou mensal.' });
  }

  try {
    const sql = getDatabase();
    const tokenHash = createHash('sha256').update(match[1]).digest('hex');
    const sessions = await sql`
      SELECT user_id FROM sessions
      WHERE token_hash = ${tokenHash} AND expires_at > ${Math.floor(Date.now() / 1000)}
      LIMIT 1
    `;
    if (!sessions[0]) return json(res, 401, { message: 'Sessão inválida ou expirada.' });

    const rows = await sql`
      SELECT users.id, users.name,
             COALESCE(period_xp.total_xp, 0) AS total_xp,
             COALESCE(user_progress.current_level, 1) AS current_level
      FROM users
      LEFT JOIN user_progress ON user_progress.user_id = users.id
      LEFT JOIN (
        SELECT qc.user_id, SUM(qc.xp_awarded) AS total_xp
        FROM quest_completions qc
        WHERE qc.completed_at >= CASE ${periodo}
          WHEN 'diario' THEN date_trunc('day', NOW())
          WHEN 'semanal' THEN date_trunc('week', NOW())
          ELSE date_trunc('month', NOW())
        END
        GROUP BY qc.user_id
      ) period_xp ON period_xp.user_id = users.id
      ORDER BY total_xp DESC, users.name ASC, users.id ASC
    `;
    return json(res, 200, {
      ranking: rows.map((row) => ({
        id: Number(row.id),
        name: row.name,
        totalXp: Number(row.total_xp),
        level: Number(row.current_level),
      })),
    });
  } catch (error) {
    const code = error.message?.startsWith('Defina SUPABASE_DB_URL') ? 'MISSING_SUPABASE_DB_URL' : error.code || 'INTERNAL_ERROR';
    console.error('Questify ranking request failed:', { code, error });
    return json(res, code === 'MISSING_SUPABASE_DB_URL' ? 503 : 500, {
      message: code === 'MISSING_SUPABASE_DB_URL' ? 'Configure SUPABASE_DB_URL no ambiente da Vercel.' : 'Erro interno do servidor.',
    });
  }
};
