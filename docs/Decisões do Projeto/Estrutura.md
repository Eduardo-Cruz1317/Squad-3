# Questify

Aplicação de login e cadastro com frontend React (Vite), API REST em Node.js e banco PostgreSQL do Supabase, tanto localmente quanto na Vercel.

## Estrutura

- `frontend/`: aplicação React, estilos e configuração do build Vite.
- `backend/server.js`: API de autenticação e servidor dos arquivos do frontend.
- `api/auth/login.js` e `api/auth/register.js`: funções serverless da Vercel.
- `api/health.js`: endpoint simples para confirmar que funções foram publicadas.
- `api/_lib/`: código compartilhado pelas funções e pelo servidor local.
- `supabase/migrations/`: schema versionado das tabelas da aplicação.

## Executar

Requer Node.js 22.13 ou superior e uma connection string PostgreSQL em `SUPABASE_DB_URL` (Supabase) ou `DATABASE_URL`. Instale as dependências, copie `.env.example` para `.env` e substitua os valores de exemplo pela connection string real:

```bash
cp .env.example .env
npm install
npm run build
npm start
```

Edite `.env` com a connection string obtida em Supabase → Connect → Transaction pooler. O comando `npm start` carrega as variáveis desse arquivo, que é local e ignorado pelo Git. Se já usa `DATABASE_URL`, ela também é aceita. Para PostgreSQL local sem TLS, configure `DATABASE_SSL=disable` em `.env`.

Para desenvolvimento do frontend com recarregamento automático, execute `npm start` e `npm run dev` em terminais separados. O Vite encaminha as chamadas `/api` para o servidor local. Para servir a aplicação compilada, execute `npm run build` antes de `npm start`.

Obtenha a URL no painel Supabase em **Connect → Transaction pooler**. Aplique as migrations versionadas antes de iniciar o serviço. A tabela `users` armazena senhas com Argon2id; hashes PBKDF2 legados são atualizados após login válido.

## Publicar na Vercel

1. Importe este repositório como um projeto na Vercel. O build Vite publica `frontend/dist` como site e mantém `api/` como funções Node.js.
2. No projeto Supabase, obtenha a connection string em **Connect → Transaction pooler**. Configure-a como `SUPABASE_DB_URL` nas variáveis do projeto Vercel, para Preview, Production e Development conforme necessário. Mantenha a variável privada e não use prefixo `NEXT_PUBLIC_`.
3. Faça o deploy. Aplique as migrations em `supabase/migrations/` no Supabase antes de habilitar as funções da API.

Em **Settings → Build and Deployment**, deixe **Root Directory** apontando para a raiz deste repositório (não `frontend/`). A Vercel precisa encontrar `api/` na raiz para publicar as funções. O preset `Other` está definido em `vercel.json`.

O arquivo SQLite antigo foi removido do repositório e suas contas não foram migradas. O login do Questify usa tabelas próprias no PostgreSQL do Supabase e não depende do Supabase Auth.

O login emite JWTs de acesso HS256 com expiração de 15 minutos e refresh tokens opacos rotacionados em cookies HttpOnly. As rotas protegidas validam assinatura e claims do JWT; os refresh tokens são persistidos somente como SHA-256 e podem ser revogados pelo logout.

## Rotas

- `POST /api/auth/register` com `{ "name", "email", "password" }`
- `POST /api/auth/login` com `{ "email", "password" }`
- `POST /api/auth/refresh` rotaciona o refresh token recebido no cookie.
- `POST /api/auth/logout` revoga a família de refresh tokens e limpa os cookies de sessão.

As respostas de erro usam status HTTP apropriados, como `401` para credenciais inválidas e `409` para e-mail já cadastrado. As rotas são atendidas por `api/auth.js`.

Após o deploy, `https://SEU-DOMINIO/api/health` verifica também a conexão com o Supabase. A resposta esperada é `{"status":"ok","service":"questify-api","database":"connected"}`. Se retornar `MISSING_SUPABASE_DB_URL`, configure essa variável na Vercel; outros códigos indicam falha de conexão ou configuração do banco.
