// Squad 2 — repositórios de quests (Camada 3) com um banco falso (Jest). Não acessa banco real.
import { describe, test, expect, jest } from '@jest/globals';
import * as quests from '../../src/persistence/repositories/quests/quests.repository.js';
import * as templates from '../../src/persistence/repositories/quests/modelos.repository.js';
import * as progress from '../../src/persistence/repositories/quests/progress.repository.js';
import { ForeignKeyViolationError, UniqueViolationError } from '../../src/shared/errors.js';

const QUEST = {
  userId: 1, templateId: 3, categoryId: 3, title: 'Resumo', description: null, deadline: '2026-12-20T21:00:00.000Z',
  difficulty: 'media', xp: 25, guildId: null, isGuild: false, durationHours: null, status: 'pendente', validationStatus: 'nao_requerida',
};

// O driver `postgres` devolve BIGINT/NUMERIC como string e TIMESTAMPTZ como Date.
const QUEST_ROW = {
  id: '10', user_id: '1', template_id: '3', category_id: '3', category_name: 'Lista', title: 'Resumo', description: null,
  deadline: new Date('2026-12-20T21:00:00Z'), difficulty: 'media', xp: 25, guild_id: null, is_guild: false,
  duration_hours: null, status: 'pendente', validation_status: 'nao_requerida', created_at: new Date(),
};

const fakeDb = (rows) => ({ unsafe: jest.fn(async () => rows) });
const dbError = (code, constraint_name) => Object.assign(new Error('db'), { code, constraint_name });

describe('quests.repository', () => {
  test('listCategories converte linhas e aceita dificuldade/XP nulos (legado)', async () => {
    const db = fakeDb([{ id: '1', name: 'Prova', difficulty: null, base_xp: null }, { id: '2', name: 'Resumo', difficulty: 'facil', base_xp: '30' }]);
    await expect(quests.listCategories(db)).resolves.toEqual([
      { id: 1, name: 'Prova', difficulty: null, baseXp: null },
      { id: 2, name: 'Resumo', difficulty: 'facil', baseXp: 30 },
    ]);
  });

  test('categoryExists usa parâmetro ($1)', async () => {
    const db = fakeDb([]);
    await expect(quests.categoryExists('3; DROP TABLE quests', db)).resolves.toBe(false);
    const [sql, params] = db.unsafe.mock.calls[0];
    expect(sql).toContain('WHERE id = $1');
    expect(sql).not.toContain('DROP');
    expect(params).toEqual(['3; DROP TABLE quests']);
  });

  test('insertQuest grava com 13 parâmetros e devolve a quest convertida', async () => {
    const tx = fakeDb([QUEST_ROW]);
    const saved = await quests.insertQuest(tx, QUEST);
    const [sql, params] = tx.unsafe.mock.calls[0];
    expect(sql).toMatch(/VALUES \(\$1, \$2, \$3, \$4, \$5, \$6, \$7, \$8, \$9, \$10, \$11, \$12, \$13\)/);
    expect(params).toEqual([1, 3, 3, 'Resumo', null, '2026-12-20T21:00:00.000Z', 'media', 25, null, false, null, 'pendente', 'nao_requerida']);
    expect(saved).toMatchObject({
      id: 10, userId: 1, templateId: 3, categoryId: 3, deadline: '2026-12-20T21:00:00.000Z', xp: 25,
      status: 'pendente', validationStatus: 'nao_requerida', guildId: null, durationHours: null,
    });
    expect(saved.category).toEqual({ id: 3, name: 'Lista' });
  });

  test('converte guild_id e duration_hours (string do driver) em número', async () => {
    const tx = fakeDb([{ ...QUEST_ROW, guild_id: '5', is_guild: true, duration_hours: '2.5' }]);
    expect(await quests.insertQuest(tx, QUEST)).toMatchObject({ guildId: 5, isGuild: true, durationHours: 2.5 });
  });

  test('insertQuest exige userId e status (vindos do serviço)', async () => {
    const tx = fakeDb([QUEST_ROW]);
    await expect(quests.insertQuest(tx, { ...QUEST, userId: undefined })).rejects.toThrow(TypeError);
    await expect(quests.insertQuest(tx, { ...QUEST, status: '' })).rejects.toThrow(TypeError);
    expect(tx.unsafe).not.toHaveBeenCalled();
  });

  test.each([
    ['quests_category_id_fkey', 'categoryId'],
    ['quests_user_id_fkey', 'userId'],
    ['quests_template_id_fkey', 'templateId'],
  ])('violação de FK %s vira ForeignKeyViolationError(%s)', async (constraint, field) => {
    const tx = { unsafe: jest.fn(async () => { throw dbError('23503', constraint); }) };
    await expect(quests.insertQuest(tx, QUEST)).rejects.toMatchObject({ field });
    await expect(quests.insertQuest(tx, QUEST)).rejects.toBeInstanceOf(ForeignKeyViolationError);
  });

  test('outros erros do banco passam adiante sem tradução', async () => {
    const original = dbError('57014');
    const tx = { unsafe: jest.fn(async () => { throw original; }) };
    await expect(quests.insertQuest(tx, QUEST)).rejects.toBe(original);
  });

  test('insertParticipation e findById/isParticipant usam parâmetros', async () => {
    const tx = fakeDb([]);
    await quests.insertParticipation(tx, { questId: 10, userId: 1, guildId: 5 });
    expect(tx.unsafe.mock.calls[0][1]).toEqual([10, 1, 5]);
    expect(await quests.findById(99, fakeDb([]))).toBeNull();
    expect(await quests.findById(10, fakeDb([QUEST_ROW]))).toMatchObject({ id: 10 });
    expect(await quests.isParticipant(10, 1, fakeDb([{ '?column?': 1 }]))).toBe(true);
    expect(await quests.isParticipant(10, 1, fakeDb([]))).toBe(false);
  });

  test('listActive filtra por pendente, prazo (NOW) e dono/participação; ordena por prazo e id', async () => {
    const db = fakeDb([QUEST_ROW]);
    const result = await quests.listActive(db, { userId: 1, categoryId: 3 });
    const [sql, params] = db.unsafe.mock.calls[0];
    expect(sql).toContain("q.status = 'pendente'");
    expect(sql).toContain('q.deadline > NOW()');
    expect(sql).toContain('quest_participations');
    expect(sql).toMatch(/ORDER BY q\.deadline ASC, q\.id ASC/);
    expect(params).toEqual([1, 3]);
    expect(result).toHaveLength(1);
    await quests.listActive(db, { userId: 1 });
    expect(db.unsafe.mock.calls[1][1]).toEqual([1, null]);
  });

  test('markCompleted é UPDATE condicional (status e prazo) e devolve true/false', async () => {
    const tx = fakeDb([{ id: '10' }]);
    expect(await quests.markCompleted(tx, { questId: 10, statuses: ['pendente'], blockedValidation: ['aguardando', 'rejeitada'] })).toBe(true);
    const [sql, params] = tx.unsafe.mock.calls[0];
    expect(sql).toContain('status = ANY($2::text[])');
    expect(sql).toContain('deadline > NOW()');
    expect(sql).toContain('validation_status <> ALL($3::text[])');
    expect(params).toEqual([10, ['pendente'], ['aguardando', 'rejeitada']]);
    expect(await quests.markCompleted(fakeDb([]), { questId: 10, statuses: ['pendente'], blockedValidation: [] })).toBe(false);
  });

  test.each([
    ['quest_completions_quest_user_key', 'quest'],
    ['quest_completions_user_idempotency_key', 'idempotencyKey'],
  ])('insertCompletion: UNIQUE %s vira UniqueViolationError(%s)', async (constraint, field) => {
    const tx = { unsafe: jest.fn(async () => { throw dbError('23505', constraint); }) };
    await expect(quests.insertCompletion(tx, { questId: 1, userId: 1, idempotencyKey: 'k', xpAwarded: 5 })).rejects.toMatchObject({ field });
    await expect(quests.insertCompletion(tx, { questId: 1, userId: 1, idempotencyKey: 'k', xpAwarded: 5 })).rejects.toBeInstanceOf(UniqueViolationError);
  });

  test('insertCompletion devolve id numérico e usa 4 parâmetros', async () => {
    const tx = fakeDb([{ id: '7', completed_at: new Date() }]);
    const completion = await quests.insertCompletion(tx, { questId: 10, userId: 1, idempotencyKey: 'chave-0001', xpAwarded: 25 });
    expect(completion.id).toBe(7);
    expect(tx.unsafe.mock.calls[0][1]).toEqual([10, 1, 'chave-0001', 25]);
  });

  test('insertCompletion: FK de quest vira ForeignKeyViolationError', async () => {
    const tx = { unsafe: jest.fn(async () => { throw dbError('23503', 'quest_completions_quest_id_fkey'); }) };
    await expect(quests.insertCompletion(tx, { questId: 1, userId: 1, idempotencyKey: 'k', xpAwarded: 5 })).rejects.toMatchObject({ field: 'questId' });
  });
});

describe('modelos.repository', () => {
  const ROW = { id: '1', code: 'PROVA_ESTUDO', title: 'Estudar para prova', description: 'd', difficulty: 'dificil', default_xp: 50, active: true, category_id: '1', category_name: 'Prova' };

  test('listActive filtra ativos e converte', async () => {
    const db = fakeDb([ROW]);
    expect(await templates.listActive(db)).toEqual([{
      id: 1, code: 'PROVA_ESTUDO', title: 'Estudar para prova', description: 'd', difficulty: 'dificil',
      defaultXp: 50, active: true, category: { id: 1, name: 'Prova' },
    }]);
    expect(db.unsafe.mock.calls[0][0]).toContain('WHERE t.active');
  });

  test('findById usa parâmetro e devolve null quando não existe', async () => {
    const db = fakeDb([]);
    expect(await templates.findById(9, db)).toBeNull();
    expect(db.unsafe.mock.calls[0][1]).toEqual([9]);
  });
});

describe('progress.repository', () => {
  test('addXp faz upsert somando e devolve total e nível', async () => {
    const tx = fakeDb([{ total_xp: 125, current_level: 2 }]);
    expect(await progress.addXp(tx, { userId: 1, xp: 25 })).toEqual({ totalXp: 125, level: 2 });
    const [sql, params] = tx.unsafe.mock.calls[0];
    expect(sql).toContain('ON CONFLICT (user_id) DO UPDATE');
    expect(sql).toContain('user_progress.total_xp + EXCLUDED.total_xp');
    expect(params).toEqual([1, 25]);
  });

  test('setLevel atualiza o nível do usuário', async () => {
    const tx = fakeDb([]);
    await progress.setLevel(tx, { userId: 1, level: 3 });
    expect(tx.unsafe.mock.calls[0][1]).toEqual([1, 3]);
  });
});
