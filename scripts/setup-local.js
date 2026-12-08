import { existsSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const envLocal = resolve(root, '.env.local');
const envTemplate = [
  'DATABASE_URL=postgresql://questify:questify@127.0.0.1:5432/questify',
  'DATABASE_SSL=disable',
  '',
].join('\n');

function run(commandLine) {
  console.log(`\n> ${commandLine}`);
  const result = spawnSync(commandLine, {
    cwd: root,
    stdio: 'inherit',
    shell: true,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Comando falhou (código ${result.status}): ${commandLine}`);
  }
}

async function main() {
  if (!existsSync(envLocal)) {
    writeFileSync(envLocal, envTemplate, 'utf8');
    console.log('Criado .env.local com a conexão do PostgreSQL local.');
  } else {
    console.log('.env.local já existe; mantendo o conteúdo atual.');
  }

  run('docker compose up -d --build db');
  run('docker compose build app');
  run('docker compose run --rm app node scripts/db-migrate.js');
  run('docker compose run --rm app node scripts/seed-rewards.js');
  run('docker compose run --rm app node scripts/seed-demo-user.js');
  run('docker compose run --rm app node scripts/seed-demo-gold.js --email demo@questify.test --amount 1000');
  run('docker compose up -d --build app');

  console.log('\nAmbiente local pronto (Docker: app + PostgreSQL).');
  console.log('Login: demo@questify.test / demo12345');
  console.log('Loja:  http://localhost:3000/loja');
  console.log('API:   http://localhost:8000/api/health');
  console.log('Logs:  npm run docker:logs');
}

main().catch((error) => {
  console.error(`\nFalha no setup local: ${error.message}`);
  process.exitCode = 1;
});
