'use strict';

const { createHash } = require('node:crypto');
const getDatabase = require('../../../_lib/db');

function json(res, status, payload) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(JSON.stringify(payload));
}

module.exports = async function currentUserProgress(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return json(res, 405, { message: 'Método não permitido.' });
  }
  const raw = req.headers?.authorization ?? req.headers?.Authorization;
  const match = typeof raw === 'string' && /^Bearer\s+([A-Za-z0-9_-]{20,200})$/i.exec(raw.trim());
  if (!match) return json(res, 401, { message: 'Autenticação necessária.' });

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
      SELECT total_xp, current_level FROM user_progress WHERE user_id = ${sessions[0].user_id} LIMIT 1
    `;
    const totalXp = rows[0] ? Number(rows[0].total_xp) : 0;
    const level = rows[0] ? Number(rows[0].current_level) : 1;
    return json(res, 200, { totalXp, level });
  } catch (error) {
    const code = error.message?.startsWith('Defina SUPABASE_DB_URL') ? 'MISSING_SUPABASE_DB_URL' : error.code || 'INTERNAL_ERROR';
    console.error('Questify user-progress request failed:', { code, error });
    return json(res, code === 'MISSING_SUPABASE_DB_URL' ? 503 : 500, {
      message: code === 'MISSING_SUPABASE_DB_URL' ? 'Configure SUPABASE_DB_URL no ambiente da Vercel.' : 'Erro interno do servidor.',
    });
  }
};
