import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostgresJsAdapter } from '../../api/_lib/postgres-js-adapter.mjs';

const now = new Date('2026-11-30T00:00:00.000Z');
const userRow = {
  id: 42,
  name: 'Teste',
  email: 'teste@example.com',
  email_verified: false,
  image: null,
  created_at: now,
  updated_at: now,
  role: 'aluno',
};

function makeAdapter(returnRows = [userRow]) {
  const statements = [];
  const client = {
    async unsafe(query, values) {
      statements.push({ query, values });
      return returnRows;
    },
  };
  const options = {
    advanced: { database: { generateId: 'serial' } },
    user: {
      modelName: 'users',
      fields: {
        createdAt: 'created_at',
        emailVerified: 'email_verified',
        updatedAt: 'updated_at',
      },
      additionalFields: {
        role: { type: 'string', defaultValue: 'aluno', required: false, input: false },
      },
    },
    account: {
      fields: {
        accountId: 'account_id',
        providerId: 'provider_id',
        userId: 'user_id',
        accessToken: 'access_token',
        refreshToken: 'refresh_token',
        idToken: 'id_token',
        accessTokenExpiresAt: 'access_token_expires_at',
        refreshTokenExpiresAt: 'refresh_token_expires_at',
        createdAt: 'created_at',
        updatedAt: 'updated_at',
      },
    },
  };
  return { adapter: createPostgresJsAdapter(client, options), statements };
}

test('maps existing users fields and keeps serial IDs with the default role', async () => {
  const { adapter, statements } = makeAdapter();
  const user = await adapter.create({
    model: 'users',
    data: { name: 'Teste', email: 'teste@example.com' },
  });

  assert.match(statements[0].query, /^INSERT INTO "users"/);
  assert.match(statements[0].query, /"email_verified"/);
  assert.match(statements[0].query, /"created_at"/);
  assert.equal(statements[0].values.includes('aluno'), true);
  assert.equal(user.id, '42');
  assert.equal(user.role, 'aluno');
});

test('uses case-insensitive matching only when requested and refuses unfiltered deletes', async () => {
  const { adapter, statements } = makeAdapter();
  await adapter.findOne({
    model: 'users',
    where: [{ field: 'email', value: 'TESTE@example.com', mode: 'insensitive' }],
  });

  assert.match(statements[0].query, /LOWER\("email"\) = LOWER\(\$1\)/);
  assert.deepEqual(statements[0].values, ['TESTE@example.com']);

  await assert.rejects(adapter.deleteMany({ model: 'users' }), /without a filter/);
  assert.equal(statements.length, 1);
});

test('maps account user IDs to the existing bigint foreign-key column', async () => {
  const { adapter, statements } = makeAdapter([{
    id: 8,
    account_id: 'google-subject',
    provider_id: 'google',
    user_id: 42,
  }]);

  const account = await adapter.create({
    model: 'account',
    data: { accountId: 'google-subject', providerId: 'google', userId: '42' },
  });

  assert.match(statements[0].query, /^INSERT INTO "account"/);
  assert.match(statements[0].query, /"user_id"/);
  assert.equal(statements[0].values.includes(42), true);
  assert.equal(account.userId, '42');
});
