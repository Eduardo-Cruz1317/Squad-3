import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { getPool } from '../src/persistence/postgres/pool.js';

const email = 'demo@questify.test';
const password = 'demo12345';
const name = 'Aluno Demo';
const iterations = 310_000;

function passwordHash(value) {
  const salt = randomBytes(16);
  const digest = pbkdf2Sync(value, salt, iterations, 32, 'sha256');
  return `pbkdf2_sha256$${iterations}$${salt.toString('hex')}$${digest.toString('hex')}`;
}

async function main() {
  const sql = getPool();
  try {
    const rows = await sql.unsafe(
      `INSERT INTO public.users (name, email, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (email) DO UPDATE SET
         name = EXCLUDED.name,
         password_hash = EXCLUDED.password_hash
       RETURNING id, email`,
      [name, email, passwordHash(password)],
    );
    console.log(`Usuário demo pronto: ${rows[0].email} / ${password} (id ${rows[0].id})`);
  } finally {
    await sql.end();
  }
}

main().catch((error) => {
  console.error(`Falha no seed:demo-user: ${error.message}`);
  process.exitCode = 1;
});
