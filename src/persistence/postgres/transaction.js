// CAMADA 3 — Persistência | gerenciador de transação.
// `reserve()` + BEGIN/COMMIT explícitos evitam o bug do `sql.begin` com o
// Supavisor em transaction mode, que pode deixar a conexão presa no pool.
import { getPool } from './pool.js';

export async function withTransaction(work) {
  const tx = await getPool().reserve();

  try {
    await tx.unsafe('BEGIN');
    const result = await work(tx);
    await tx.unsafe('COMMIT');
    return result;
  } catch (error) {
    try {
      await tx.unsafe('ROLLBACK');
    } catch {
      // Mantém o erro original da transação.
    }
    throw error;
  } finally {
    tx.release();
  }
}
