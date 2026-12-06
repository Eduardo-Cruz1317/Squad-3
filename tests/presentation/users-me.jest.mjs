// Meu perfil — rota /api/v1/users/me (GET e PATCH) com banco falso (Jest). Sem PostgreSQL.
import { describe, test, expect, jest, beforeEach } from '@jest/globals';
import { createRequire } from 'node:module';

const { createCurrentUserHandler } = createRequire(import.meta.url)('../../api/v1/users/me.js');

const TOKEN = 'A'.repeat(43);
const AUTH = { authorization: `Bearer ${TOKEN}`, host: 'questify.app' };
const FOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

/** Banco falso: entende o SELECT da sessão, o UPDATE (com sql(objeto)) e o DELETE de sessões. */
function fakeDatabase(initial = {}) {
  const user = {
    id: '7', name: 'Ana Souza', email: 'ana@ufrb.edu.br', created_at: '2026-11-30T12:00:00.000Z', role: 'aluno',
    image: null, password_hash: 'hash:Antiga@123', ...initial,
  };
  const log = [];
  const sql = (first, ...values) => {
    if (!Array.isArray(first)) return { __set: first }; // sql(objeto) do UPDATE ... SET
    const text = first.join('?');
    log.push({ text, values });
    if (text.includes('FROM sessions')) {
      if (sql.noSession) return Promise.resolve([]);
      return Promise.resolve([{ ...user, has_password: user.password_hash !== null }]);
    }
    if (text.startsWith('\n          UPDATE users')) {
      const changes = values[0].__set;
      if (sql.failWith) return Promise.reject(sql.failWith);
      Object.assign(user, changes);
      return Promise.resolve([{ ...user, has_password: user.password_hash !== null }]);
    }
    if (text.includes('DELETE FROM sessions')) return Promise.resolve([]);
    return Promise.reject(new Error(`consulta inesperada: ${text}`));
  };
  sql.user = user;
  sql.log = log;
  return sql;
}

function fakeResponse() {
  const res = { headers: {}, statusCode: 0, body: undefined };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.end = (payload) => { res.body = JSON.parse(payload); return res; };
  return res;
}

function wire(initial) {
  const db = fakeDatabase(initial);
  const handler = createCurrentUserHandler({
    getDatabase: () => db,
    passwordHash: (p) => `hash:${p}`,
    verifyPassword: (p, stored) => stored === `hash:${p}`,
    now: () => Date.parse('2026-12-06T12:00:00Z'),
  });
  const call = async (method, { headers = AUTH, body } = {}) => {
    const res = fakeResponse();
    await handler({ method, headers, body }, res);
    return res;
  };
  return { db, call };
}

let errorSpy;
beforeEach(() => {
  errorSpy?.mockRestore();
  errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /users/me', () => {
  test('devolve os dados com foto e se a conta tem senha (sem expor o hash)', async () => {
    const { call } = wire({ image: FOTO });
    const res = await call('GET');
    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({
      id: 7, name: 'Ana Souza', email: 'ana@ufrb.edu.br', createdAt: '2026-11-30T12:00:00.000Z',
      role: 'aluno', image: FOTO, hasPassword: true,
    });
    expect(JSON.stringify(res.body)).not.toContain('hash');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  test('conta do Google (sem senha) -> hasPassword false', async () => {
    const { call } = wire({ password_hash: null });
    expect((await call('GET')).body.hasPassword).toBe(false);
  });

  test('sem token -> 401; sessão vencida -> 401; método errado -> 405', async () => {
    const { db, call } = wire();
    expect((await call('GET', { headers: {} })).statusCode).toBe(401);
    db.noSession = true;
    expect((await call('GET')).statusCode).toBe(401);
    const res = await call('DELETE');
    expect(res.statusCode).toBe(405);
    expect(res.headers.allow).toBe('GET, PATCH');
  });
});

describe('PATCH /users/me', () => {
  test('edita nome e e-mail e devolve o usuário atualizado', async () => {
    const { db, call } = wire();
    const res = await call('PATCH', { body: { name: 'Ana  Clara', email: 'ANA.CLARA@ufrb.edu.br' } });
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({ name: 'Ana Clara', email: 'ana.clara@ufrb.edu.br' });
    expect(db.user.name).toBe('Ana Clara');
  });

  test('salva e remove a foto', async () => {
    const { db, call } = wire();
    expect((await call('PATCH', { body: { image: FOTO } })).body.image).toBe(FOTO);
    expect((await call('PATCH', { body: { image: null } })).body.image).toBeNull();
    expect(db.user.image).toBeNull();
  });

  test('corpo pode chegar como texto JSON (servidor local)', async () => {
    const { call } = wire();
    expect((await call('PATCH', { body: JSON.stringify({ name: 'Bia' }) })).body.name).toBe('Bia');
    expect((await call('PATCH', { body: '{x' })).body.code).toBe('INVALID_JSON');
  });

  test('dados inválidos -> 400 com fields, e nada é gravado', async () => {
    const { db, call } = wire();
    const res = await call('PATCH', { body: { name: '', image: 'https://x/y.png' } });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.body.fields).sort()).toEqual(['image', 'name']);
    expect(db.log.some((q) => q.text.includes('UPDATE'))).toBe(false);
  });

  test('e-mail já usado por outra conta -> 409 no campo e-mail', async () => {
    const { db, call } = wire();
    db.failWith = Object.assign(new Error('duplicate'), { code: '23505' });
    const res = await call('PATCH', { body: { email: 'outra@ufrb.edu.br' } });
    expect(res.statusCode).toBe(409);
    expect(res.body.fields).toEqual({ email: 'Este e-mail já está em uso.' });
  });

  test('troca a senha com a atual correta e encerra as outras sessões', async () => {
    const { db, call } = wire();
    const res = await call('PATCH', { body: { currentPassword: 'Antiga@123', newPassword: 'NovaSenha@1' } });
    expect(res.statusCode).toBe(200);
    expect(db.user.password_hash).toBe('hash:NovaSenha@1');
    expect(db.log.some((q) => q.text.includes('DELETE FROM sessions'))).toBe(true);
  });

  test('senha atual errada -> 400 e a senha não muda', async () => {
    const { db, call } = wire();
    const res = await call('PATCH', { body: { currentPassword: 'Errada@123', newPassword: 'NovaSenha@1' } });
    expect(res.statusCode).toBe(400);
    expect(res.body.fields).toEqual({ currentPassword: 'Senha atual incorreta.' });
    expect(db.user.password_hash).toBe('hash:Antiga@123');
  });

  test('conta do Google não troca senha -> 409 NO_PASSWORD', async () => {
    const { call } = wire({ password_hash: null });
    const res = await call('PATCH', { body: { currentPassword: 'x', newPassword: 'NovaSenha@1' } });
    expect(res.statusCode).toBe(409);
    expect(res.body.code).toBe('NO_PASSWORD');
  });

  test('banco sem a coluna image -> 503 explicando a migração pendente', async () => {
    const { db, call } = wire();
    db.failWith = Object.assign(new Error('column "image" does not exist'), { code: '42703' });
    const res = await call('PATCH', { body: { image: FOTO } });
    expect(res.statusCode).toBe(503);
    expect(res.body.code).toBe('PROFILE_IMAGE_UNAVAILABLE');
  });

  test('outra origem -> 403; sem token -> 401; corpo grande -> 413', async () => {
    const { call } = wire();
    expect((await call('PATCH', { headers: { ...AUTH, origin: 'https://malicioso.com' }, body: { name: 'X' } })).statusCode).toBe(403);
    expect((await call('PATCH', { headers: {}, body: { name: 'X' } })).statusCode).toBe(401);
    const big = { image: `data:image/jpeg;base64,${'A'.repeat(500_000)}` };
    expect((await call('PATCH', { body: big })).statusCode).toBe(413);
  });
});
