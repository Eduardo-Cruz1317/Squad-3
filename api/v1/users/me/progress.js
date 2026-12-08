'use strict';

const getDatabase = require('../../../_lib/db');
const { extractBearerToken, verifyAccessToken } = require('../../../_lib/access-token.cjs');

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
  const token = extractBearerToken(req.headers);
  const claims = token ? verifyAccessToken(token) : null;
  if (!claims) return json(res, 401, { message: 'Autenticação necessária.' });

  try {
    const sql = getDatabase();
    const rows = await sql`
      SELECT total_xp, current_level FROM user_progress WHERE user_id = ${claims.sub} LIMIT 1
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
