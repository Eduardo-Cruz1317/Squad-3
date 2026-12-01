'use strict';

const { createHash } = require('node:crypto');
const getDatabase = require('../../_lib/db');

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  return res.end(body);
}

module.exports = async function currentUser(req, res) {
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
    const rows = await sql`
      SELECT users.id, users.name, users.email, users.created_at, users.role
      FROM sessions
      JOIN users ON users.id = sessions.user_id
      WHERE sessions.token_hash = ${tokenHash} AND sessions.expires_at > ${Math.floor(Date.now() / 1000)}
      LIMIT 1
    `;
    if (!rows[0]) return json(res, 401, { message: 'Sessão inválida ou expirada.' });
    const user = rows[0];
    return json(res, 200, {
      id: Number(user.id),
      name: user.name,
      email: user.email,
      createdAt: user.created_at,
      role: user.role,
    });
  } catch (error) {
    const code = error.message?.startsWith('Defina SUPABASE_DB_URL') ? 'MISSING_SUPABASE_DB_URL' : error.code || 'INTERNAL_ERROR';
    console.error('Questify current-user request failed:', { code, error });
    return json(res, code === 'MISSING_SUPABASE_DB_URL' ? 503 : 500, {
      message: code === 'MISSING_SUPABASE_DB_URL' ? 'Configure SUPABASE_DB_URL no ambiente da Vercel.' : 'Erro interno do servidor.',
    });
  }
};
