# Setup local 100% Docker (Squad 4)

Guia para rodar o Questify localmente com **aplicação (Next.js + API) e PostgreSQL dentro do Docker**.
Nada é enviado ao GitHub: o fluxo abaixo altera apenas a sua máquina.

## Pré-requisitos

- Docker Desktop instalado e aberto
- Opcional: Node.js 22 para rodar os scripts de orquestração (`npm run setup:local`)
- Git

## Primeira execução

1. Clone o repositório e entre na branch:

```powershell
git clone git@github.com:questifygcet-1010/Projeto-Questify-Alunos.git
cd Projeto-Questify-Alunos
git checkout feature/Squad-4
```

2. Suba o banco, aplique as migrations, crie os dados de demonstração e inicie a aplicação:

```powershell
npm run setup:local
```

Também é possível fazer manualmente:

```powershell
docker compose up -d --build db
docker compose build app
docker compose run --rm app node scripts/db-migrate.js
docker compose run --rm app node scripts/seed-rewards.js
docker compose run --rm app node scripts/seed-demo-user.js
docker compose run --rm app node scripts/seed-demo-gold.js --email demo@questify.test --amount 1000
docker compose up -d --build app
```

3. Abra `http://localhost:3000`.

- Frontend Next.js: `http://localhost:3000`
- Loja: `http://localhost:3000/loja`
- API local: `http://localhost:8000/api/health`
- PostgreSQL: `localhost:5432`

4. Login de demonstração:

```text
E-mail: demo@questify.test
Senha:  demo12345
```

## O que o `setup:local` faz

- cria o `.env.local` (se não existir) para uso opcional fora do Docker;
- sobe o container `questify-db` e espera o healthcheck;
- constrói a imagem da aplicação (`Dockerfile`);
- roda as migrations dentro do container `app`;
- cria as roles `anon` e `authenticated`;
- sincroniza o catálogo de recompensas;
- cria o usuário demo;
- credita 1000 Gold;
- sobe o container `questify-app` com API (8000) + Next.js (3000).

## Comandos úteis

| Comando | O que faz |
| --- | --- |
| `npm run docker:up` | Sobe app + banco em Docker |
| `npm run docker:down` | Para app + banco (mantém os dados) |
| `npm run docker:reset` | Apaga os volumes e recria tudo |
| `npm run docker:logs` | Mostra os logs de app + banco |
| `npm run docker:setup` | Banco + build + migrations + seeds + app |
| `npm run db:up` | Sobe só o PostgreSQL |
| `npm run db:down` | Para só o PostgreSQL |
| `npm run db:logs` | Mostra os logs do PostgreSQL |
| `npm run db:reset` | Apaga o volume e recria o banco vazio |
| `npm run db:migrate` | Aplica migrations no PostgreSQL local (fora do Docker) |

Depois de `npm run docker:reset`, rode `npm run docker:setup` para recriar tudo.

## Testes de integração do Squad 4

Com o banco Docker no ar, rode o teste transacional/concorrência apontando para o PostgreSQL local:

```powershell
$env:REWARDS_TEST_DATABASE_URL='postgresql://questify:questify@localhost:5432/questify'
$env:DATABASE_SSL='disable'
node --test tests/integration/rewards/redemption.integration.test.js
```

`npm test` executa a suíte completa; o teste de integração só roda quando `REWARDS_TEST_DATABASE_URL` está definida.

## Importante

- O container `app` usa `DATABASE_URL=postgresql://questify:questify@db:5432/questify` e `DATABASE_SSL=disable`, definidos na configuração do Docker.
- Para executar os serviços diretamente no host, use `.env.local`, criado a partir de `.env.example`; esse arquivo é ignorado pelo Git.
- O antigo `.env` versionado foi removido desta branch. Como ele continha uma credencial real do Supabase, a equipe deve coordenar a rotação da senha.
- Nada neste fluxo faz commit ou push; o repositório remoto permanece intocado.

## Problemas comuns

- **Porta 5432 ocupada:** pare o Postgres local ou outro container (`docker rm -f questify-db`).
- **Porta 3000 ou 8000 ocupada:** pare o processo antigo no host ou use `docker compose down`.
- **Docker não está rodando:** abra o Docker Desktop e aguarde o ícone ficar verde.
- **Banco vazio ou schema antigo:** rode `npm run docker:reset` e depois `npm run docker:setup`.
- **Quero ver as tabelas:** `docker exec -it questify-db psql -U questify -d questify -c "\dt"`.
- **Hot reload lento no Windows:** os volumes já usam polling (`WATCHPACK_POLLING`/`CHOKIDAR_USEPOLLING`).

## Estrutura criada

- `Dockerfile`
- `.dockerignore`
- `docker-compose.yml` (serviços `db` e `app`)
- `database/local/000_roles.sql`
- `scripts/db-migrate.js`
- `scripts/seed-demo-user.js`
- `scripts/setup-local.js`
- `.env.local` (gerado automaticamente, ignorado pelo Git)
