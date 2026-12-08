import { walletService } from '../src/business/application/rewards/wallet.service.js';
import { getPool } from '../src/persistence/postgres/pool.js';

function parseArguments(args) {
  const options = {};
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    if (!['--email', '--amount'].includes(key) || !args[index + 1]) {
      throw new Error('Uso: npm run seed:demo-gold -- --email <email> --amount <quantidade>');
    }
    if (options[key]) throw new Error(`Opção repetida: ${key}`);
    options[key] = args[index + 1];
    index += 1;
  }

  const email = options['--email']?.trim().toLowerCase();
  const amount = Number(options['--amount']);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Informe um e-mail de usuário válido com --email.');
  }
  if (!Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error('Informe uma quantidade inteira positiva com --amount.');
  }

  return { email, amount };
}

async function main() {
  const { email, amount } = parseArguments(process.argv.slice(2));
  const pool = getPool();

  try {
    const [user] = await pool.unsafe(
      'SELECT id FROM public.users WHERE lower(email) = $1 LIMIT 1',
      [email],
    );
    if (!user) throw new Error('Usuário não encontrado. Cadastre-se ou entre na conta antes do seed.');

    const userId = Number(user.id);
    if (!Number.isSafeInteger(userId) || userId <= 0) {
      throw new Error('O identificador do usuário não pode ser representado com segurança.');
    }

    const result = await walletService.creditForActivity({
      userId,
      amount,
      sourceEventId: `demo-seed:${userId}:${amount}`,
      description: 'Gold de demonstração',
    });

    console.log(
      result.credited
        ? `Crédito de demonstração registrado. Saldo atual: ${result.balance} Gold.`
        : `Crédito de demonstração já existia. Saldo atual: ${result.balance} Gold.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(`Falha no seed:demo-gold: ${error.message}`);
  process.exitCode = 1;
});
