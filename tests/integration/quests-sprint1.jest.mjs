// Squad 2 — integração com banco REAL de teste (Sprint 1): constraints, conclusão, XP/nível, rollback e concorrência.
//
// Só roda se existir DATABASE_URL_TEST apontando para um PostgreSQL LOCAL já migrado (auth + 002 + 006 + 007 + 008),
// por exemplo o PGlite em memória (porta 5434):
//   DATABASE_URL_TEST=postgres://postgres@127.0.0.1:5434/postgres npm run test:jest -- tests/integration
// Nunca usa POSTGRES_URL/SUPABASE_DB_URL/DATABASE_URL: são removidas/trocadas pela URL de teste antes de importar o pool.
import { describe, test, expect, beforeAll, afterAll } from '@jest/globals';

const TEST_URL = process.env.DATABASE_URL_TEST;
if (TEST_URL && !/@(127\.0\.0\.1|localhost|\[::1\])(:|\/)/.test(TEST_URL)) {
  throw new Error('DATABASE_URL_TEST precisa apontar para um banco local (127.0.0.1/localhost): recusado.');
}

const suite = TEST_URL ? describe : describe.skip;

let pool;
let service;
let validationService;
let validationRepository;
let monitorId;
let templatesRepository;
let quests;
let templatesByCode;
const userIds = [];

if (TEST_URL) {
  // Antes de importar o pool: a conexão é decidida na primeira chamada de getPool().
  delete process.env.DATABASE_URL;
  delete process.env.POSTGRES_URL; // a da integração da Vercel teria prioridade sobre a de teste
  process.env.SUPABASE_DB_URL = TEST_URL;
  process.env.DATABASE_SSL = 'disable';
  // PGlite atende todas as conexões na mesma sessão: com 1 conexão as transações não se misturam.
  process.env.DATABASE_POOL_MAX = '1';
  ({ getPool: pool } = await import('../../src/persistence/postgres/pool.js'));
  service = await import('../../src/business/application/quests/quest.service.js');
  validationService = await import('../../src/business/application/quests/validation.service.js');
  validationRepository = await import('../../src/persistence/repositories/quests/validation.repository.js');
  quests = await import('../../src/persistence/repositories/quests/quests.repository.js');
  templatesRepository = await import('../../src/persistence/repositories/quests/modelos.repository.js');
}

const inDays = (days) => new Date(Date.now() + days * 86_400_000).toISOString();

async function newUser(label) {
  const email = `${label}-${Date.now()}-${Math.random().toString(36).slice(2)}@integracao.local`;
  const rows = await pool().unsafe('INSERT INTO users (name, email, password_hash) VALUES ($1, $2, $3) RETURNING id', [label, email, 'x']);
  const id = Number(rows[0].id);
  userIds.push(id);
  return id;
}

const createFromTemplate = (userId, code, extra = {}) =>
  service.createQuest({ templateId: templatesByCode[code].id, title: `Quest ${code}`, deadline: inDays(5), ...extra }, userId);

// Quest de guilda nasce aguardando: para testar a conclusão, o monitor de teste aprova antes (fluxo real).
// Quest comum não precisa de validação e volta como foi criada.
async function createApproved(userId, code, extra = {}) {
  const quest = await createFromTemplate(userId, code, extra);
  if (quest.validationStatus !== 'aguardando') return quest;
  await validationService.decideValidation(monitorId, { questId: quest.id, decisao: 'aprovada' });
  return { ...quest, validationStatus: 'aprovada' };
}

async function newMonitor(label = 'monitor') {
  const id = await newUser(label);
  await pool().unsafe("UPDATE users SET role = 'monitor' WHERE id = $1", [id]);
  return id;
}

const progressOf = async (userId) => (await pool().unsafe('SELECT total_xp, current_level FROM user_progress WHERE user_id = $1', [userId]))[0];
const completionsOf = async (questId) => pool().unsafe('SELECT * FROM quest_completions WHERE quest_id = $1', [questId]);
const statusOf = async (questId) => (await pool().unsafe('SELECT status FROM quests WHERE id = $1', [questId]))[0].status;

suite('Quests Sprint 1 — banco real', () => {
  beforeAll(async () => {
    const templates = await templatesRepository.listActive();
    templatesByCode = Object.fromEntries(templates.map((t) => [t.code, t]));
    monitorId = await newMonitor();
  });

  afterAll(async () => {
    await pool().end({ timeout: 2 });
  });

  test('catálogo: 7 modelos ativos, um por categoria, com XP e dificuldade do seed', async () => {
    expect(Object.keys(templatesByCode)).toEqual(expect.arrayContaining([
      'PROVA_ESTUDO', 'LISTA_EXERC', 'SEMINARIO_PREPARAR', 'APRESENTACAO_ENSAIAR', 'EVENTO_PARTICIPAR',
      'HORAS_COMPLEMENTARES_REGISTRAR', 'HABITO_ESTUDO_DIARIO',
    ]));
    expect(templatesByCode.PROVA_ESTUDO).toMatchObject({ defaultXp: 50, difficulty: 'dificil', category: { name: 'Prova' } });
    expect(templatesByCode.HABITO_ESTUDO_DIARIO).toMatchObject({ defaultXp: 10, difficulty: 'facil', category: { name: 'Hábito' } });
  });

  describe('constraints do banco', () => {
    const insert = (userId, overrides = {}) => {
      const row = {
        status: 'pendente', xp: 10, is_guild: false, guild_id: null, validation_status: 'nao_requerida', duration_hours: null, ...overrides,
      };
      return pool().unsafe(
        `INSERT INTO quests (user_id, category_id, title, deadline, xp, status, is_guild, guild_id, validation_status, duration_hours)
         VALUES ($1, $2, 'Teste', NOW() + INTERVAL '1 day', $3, $4, $5, $6, $7, $8)`,
        [userId, templatesByCode.PROVA_ESTUDO.category.id, row.xp, row.status, row.is_guild, row.guild_id, row.validation_status, row.duration_hours],
      );
    };

    test.each([
      ['status inválido', { status: 'em_andamento' }],
      ['xp = 0', { xp: 0 }],
      ['xp negativo', { xp: -5 }],
      ['is_guild sem guild_id', { is_guild: true }],
      ['guild_id sem is_guild', { guild_id: 3 }],
      ['validation_status inválido', { validation_status: 'talvez' }],
      ['duração zero', { duration_hours: 0 }],
    ])('%s falha com violação de CHECK', async (_caso, overrides) => {
      const userId = await newUser('constraint');
      await expect(insert(userId, overrides)).rejects.toMatchObject({ code: '23514' });
    });

    test('uma linha válida e o status "expirada" são aceitos', async () => {
      const userId = await newUser('constraint-ok');
      await expect(insert(userId)).resolves.toBeDefined();
      await expect(insert(userId, { status: 'expirada' })).resolves.toBeDefined();
    });
  });

  describe('criar quest', () => {
    test('individual: pendente, sem validação, XP do modelo, dono da sessão', async () => {
      const userId = await newUser('criar');
      const quest = await createFromTemplate(userId, 'LISTA_EXERC');
      expect(quest).toMatchObject({ userId, status: 'pendente', xp: 25, difficulty: 'media', isGuild: false, guildId: null, validationStatus: 'nao_requerida' });
      expect(quest.category.name).toBe('Lista');
    });

    test('guilda: XP x3, aguardando validação e participação do criador na mesma transação', async () => {
      const userId = await newUser('guilda');
      const quest = await createFromTemplate(userId, 'LISTA_EXERC', { guildId: 77 });
      expect(quest).toMatchObject({ xp: 75, isGuild: true, guildId: 77, validationStatus: 'aguardando' });
      const rows = await pool().unsafe('SELECT user_id, guild_id FROM quest_participations WHERE quest_id = $1', [quest.id]);
      expect(rows.map((r) => [Number(r.user_id), Number(r.guild_id)])).toEqual([[userId, 77]]);
    });

    test('Horas Complementares exige duração; individual não precisa de validação', async () => {
      const userId = await newUser('hc');
      await expect(createFromTemplate(userId, 'HORAS_COMPLEMENTARES_REGISTRAR')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      const quest = await createFromTemplate(userId, 'HORAS_COMPLEMENTARES_REGISTRAR', { durationHours: 2.5 });
      expect(quest).toMatchObject({ durationHours: 2.5, validationStatus: 'nao_requerida' });
    });

    test('modelo inexistente -> NOT_FOUND', async () => {
      const userId = await newUser('semmodelo');
      await expect(service.createQuest({ templateId: 999999, title: 'Teste', deadline: inDays(1) }, userId)).rejects.toMatchObject({ code: 'TEMPLATE_NOT_FOUND' });
    });

    test('modelo desativado -> 409 (e volta ao normal depois)', async () => {
      const userId = await newUser('desativado');
      const id = templatesByCode.EVENTO_PARTICIPAR.id;
      await pool().unsafe('UPDATE quest_templates SET active = false WHERE id = $1', [id]);
      try {
        await expect(createFromTemplate(userId, 'EVENTO_PARTICIPAR')).rejects.toMatchObject({ code: 'TEMPLATE_INACTIVE' });
      } finally {
        await pool().unsafe('UPDATE quest_templates SET active = true WHERE id = $1', [id]);
      }
    });
  });

  describe('listar quests', () => {
    test('ordena por prazo, isola por usuário, filtra por categoria e inclui participação', async () => {
      const owner = await newUser('lista-dono');
      const other = await newUser('lista-outro');
      const late = await createFromTemplate(owner, 'PROVA_ESTUDO', { title: 'Tarde', deadline: inDays(9) });
      const soon = await createFromTemplate(owner, 'LISTA_EXERC', { title: 'Cedo', deadline: inDays(2) });
      const tieA = await createFromTemplate(owner, 'LISTA_EXERC', { title: 'Empate A', deadline: inDays(5) });
      const tieB = await createFromTemplate(owner, 'LISTA_EXERC', { title: 'Empate B', deadline: inDays(5) });
      await pool().unsafe('UPDATE quests SET deadline = (SELECT deadline FROM quests WHERE id = $1) WHERE id = $2', [tieB.id, tieA.id]);
      const expired = await createFromTemplate(owner, 'LISTA_EXERC', { title: 'Vencida', deadline: inDays(3) });
      await pool().unsafe("UPDATE quests SET deadline = NOW() - INTERVAL '1 hour' WHERE id = $1", [expired.id]);
      const done = await createFromTemplate(owner, 'LISTA_EXERC', { title: 'Feita', deadline: inDays(4) });
      await pool().unsafe("UPDATE quests SET status = 'concluida' WHERE id = $1", [done.id]);

      const titles = (await service.listQuests(owner)).map((q) => q.title);
      expect(titles).toEqual(['Cedo', 'Empate A', 'Empate B', 'Tarde']);
      expect(await service.listQuests(other)).toEqual([]);

      const onlyLists = await service.listQuests(owner, { categoryId: soon.category.id });
      expect(onlyLists.map((q) => q.title)).toEqual(['Cedo', 'Empate A', 'Empate B']);
      await expect(service.listQuests(owner, { categoryId: 999999 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });

      await pool().unsafe('INSERT INTO quest_participations (quest_id, user_id, guild_id) VALUES ($1, $2, 1)', [late.id, other]);
      expect((await service.listQuests(other)).map((q) => q.title)).toEqual(['Tarde']);
    });
  });

  describe('concluir quest', () => {
    test('conclui de verdade: grava conclusão, XP e nível (acumulando até subir de nível)', async () => {
      const userId = await newUser('concluir');
      const first = await createApproved(userId, 'PROVA_ESTUDO'); // 50
      const second = await createApproved(userId, 'PROVA_ESTUDO'); // 50

      const one = await service.completeQuest(userId, first.id, `chave-${first.id}-aaaa`);
      expect(one).toMatchObject({ questId: first.id, status: 'concluida', xpAwarded: 50, totalXp: 50, level: 1 });
      expect(await statusOf(first.id)).toBe('concluida');
      expect(await completionsOf(first.id)).toHaveLength(1);
      expect(await progressOf(userId)).toMatchObject({ total_xp: 50, current_level: 1 });

      const two = await service.completeQuest(userId, second.id, `chave-${second.id}-bbbb`);
      expect(two).toMatchObject({ totalXp: 100, level: 2 });
      expect(await progressOf(userId)).toMatchObject({ total_xp: 100, current_level: 2 });
    });

    test('segunda conclusão da mesma quest -> 409 e o XP não muda', async () => {
      const userId = await newUser('duplicada');
      const quest = await createApproved(userId, 'LISTA_EXERC');
      await service.completeQuest(userId, quest.id, 'chave-duplicada-1');
      await expect(service.completeQuest(userId, quest.id, 'chave-duplicada-2')).rejects.toMatchObject({
        code: 'QUEST_ALREADY_COMPLETED', message: 'Quest já concluída',
      });
      expect(await progressOf(userId)).toMatchObject({ total_xp: 25 });
      expect(await completionsOf(quest.id)).toHaveLength(1);
    });

    test('mesma Idempotency-Key em outra quest -> 409 e a segunda não é concluída', async () => {
      const userId = await newUser('chave-repetida');
      const a = await createApproved(userId, 'LISTA_EXERC');
      const b = await createApproved(userId, 'LISTA_EXERC');
      await service.completeQuest(userId, a.id, 'chave-repetida-1');
      await expect(service.completeQuest(userId, b.id, 'chave-repetida-1')).rejects.toMatchObject({ code: 'IDEMPOTENCY_KEY_REUSED' });
      expect(await statusOf(b.id)).toBe('pendente');
      expect(await progressOf(userId)).toMatchObject({ total_xp: 25 });
    });

    test('prazo vencido -> 409 e nada é concedido', async () => {
      const userId = await newUser('vencida');
      const quest = await createApproved(userId, 'LISTA_EXERC');
      await pool().unsafe("UPDATE quests SET deadline = NOW() - INTERVAL '1 minute' WHERE id = $1", [quest.id]);
      await expect(service.completeQuest(userId, quest.id, 'chave-vencida-01')).rejects.toMatchObject({
        code: 'QUEST_EXPIRED', message: 'O prazo desta quest expirou',
      });
      expect(await statusOf(quest.id)).toBe('pendente');
      expect(await completionsOf(quest.id)).toHaveLength(0);
      expect(await progressOf(userId)).toBeUndefined();
    });

    test('quest inexistente -> 404; terceiro -> 403; validação aguardando -> 403', async () => {
      const owner = await newUser('dono-403');
      const stranger = await newUser('terceiro-403');
      const quest = await createApproved(owner, 'LISTA_EXERC');
      await expect(service.completeQuest(owner, 999999, 'chave-inexiste-1')).rejects.toMatchObject({ code: 'QUEST_NOT_FOUND' });
      await expect(service.completeQuest(stranger, quest.id, 'chave-terceiro-1')).rejects.toMatchObject({ code: 'FORBIDDEN' });
      const guild = await createFromTemplate(owner, 'LISTA_EXERC', { guildId: 9 });
      await expect(service.completeQuest(owner, guild.id, 'chave-guilda-0001')).rejects.toMatchObject({ code: 'VALIDATION_PENDING' });
      expect(await progressOf(owner)).toBeUndefined();
    });

    test('corrida de validação: markCompleted não conclui quest aguardando/rejeitada e o serviço responde 403', async () => {
      const userId = await newUser('corrida-validacao');
      const quest = await createApproved(userId, 'LISTA_EXERC');
      for (const validation of ['aguardando', 'rejeitada']) {
        await pool().unsafe('UPDATE quests SET validation_status = $2 WHERE id = $1', [quest.id, validation]);
        const updated = await pool().begin((tx) => quests.markCompleted(tx, {
          questId: quest.id, statuses: ['pendente'], blockedValidation: ['aguardando', 'rejeitada'],
        }));
        expect(updated).toBe(false);
        expect(await statusOf(quest.id)).toBe('pendente');
      }
      await expect(service.completeQuest(userId, quest.id, 'chave-corrida-val1')).rejects.toMatchObject({ code: 'VALIDATION_PENDING' });
    });

    test('rollback total quando o crédito de Gold lança erro', async () => {
      const failing = service.createQuestService({
        integrations: {
          creditGoldForQuest: async () => { throw new Error('Squad 4 fora do ar'); },
          registrarAtividade: async () => {},
          isActiveMember: async () => true,
        },
      });
      const userId = await newUser('rollback');
      const quest = await createApproved(userId, 'PROVA_ESTUDO');
      await expect(failing.completeQuest(userId, quest.id, 'chave-rollback-01')).rejects.toThrow('Squad 4 fora do ar');
      expect(await statusOf(quest.id)).toBe('pendente');
      expect(await completionsOf(quest.id)).toHaveLength(0);
      expect(await progressOf(userId)).toBeUndefined();
      // e depois o fluxo normal funciona (a chave não foi "gasta")
      await expect(service.completeQuest(userId, quest.id, 'chave-rollback-01')).resolves.toMatchObject({ totalXp: 50 });
    });

    test('duas conclusões simultâneas da mesma quest -> só uma passa', async () => {
      const userId = await newUser('simultaneas');
      const quest = await createApproved(userId, 'PROVA_ESTUDO');
      const results = await Promise.allSettled([
        service.completeQuest(userId, quest.id, 'chave-simultanea-a'),
        service.completeQuest(userId, quest.id, 'chave-simultanea-b'),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const rejected = results.find((r) => r.status === 'rejected');
      expect(rejected.reason).toMatchObject({ code: 'QUEST_ALREADY_COMPLETED' });
      expect(await completionsOf(quest.id)).toHaveLength(1);
      expect(await progressOf(userId)).toMatchObject({ total_xp: 50 });
    });
  });

  describe('validação por monitor (008)', () => {
    test('users.role nasce "aluno" e só aceita aluno/monitor/admin', async () => {
      const userId = await newUser('papel');
      expect(await validationRepository.findUserRole(userId)).toBe('aluno');
      await expect(pool().unsafe("UPDATE users SET role = 'professor' WHERE id = $1", [userId])).rejects.toMatchObject({ code: '23514' });
      expect(await validationRepository.findUserRole(999999999)).toBeNull();
    });

    test('aprovar grava quem, quando e libera a conclusão; aluno não aprova', async () => {
      const owner = await newUser('val-dono');
      const quest = await createFromTemplate(owner, 'LISTA_EXERC', { guildId: 3 });
      await expect(service.completeQuest(owner, quest.id, 'chave-val-antes-1')).rejects.toMatchObject({ code: 'VALIDATION_PENDING' });
      await expect(validationService.decideValidation(owner, { questId: quest.id, decisao: 'aprovada' })).rejects.toMatchObject({ code: 'NOT_MONITOR' });

      const approved = await validationService.decideValidation(monitorId, { questId: quest.id, decisao: 'aprovada' });
      expect(approved).toMatchObject({ id: quest.id, validationStatus: 'aprovada', validationNote: null });
      const [row] = await pool().unsafe('SELECT validated_by, validated_at FROM quests WHERE id = $1', [quest.id]);
      expect(Number(row.validated_by)).toBe(monitorId);
      expect(row.validated_at).toBeTruthy();

      await expect(service.completeQuest(owner, quest.id, 'chave-val-depois-1')).resolves.toMatchObject({ xpAwarded: 75 }); // guilda: XP x3
    });

    test('recusar grava o motivo, mantém bloqueada e o aluno vê o motivo na lista', async () => {
      const owner = await newUser('val-recusa');
      const quest = await createFromTemplate(owner, 'PROVA_ESTUDO', { guildId: 3 });
      await validationService.decideValidation(monitorId, { questId: quest.id, decisao: 'rejeitada', motivo: 'Faltou o comprovante' });
      await expect(service.completeQuest(owner, quest.id, 'chave-val-recusa1')).rejects.toMatchObject({ code: 'VALIDATION_PENDING' });
      const [listed] = await service.listQuests(owner);
      expect(listed).toMatchObject({ validationStatus: 'rejeitada', validationNote: 'Faltou o comprovante' });
      await expect(pool().unsafe("UPDATE quests SET validation_note = repeat('x', 501) WHERE id = $1", [quest.id]))
        .rejects.toMatchObject({ code: '23514' });
    });

    test('fila: só aguardando, no prazo, sem as do próprio monitor; nome do aluno incluso', async () => {
      const owner = await newUser('Fila Dono');
      const mine = await createFromTemplate(monitorId, 'LISTA_EXERC', { guildId: 3 });
      const waiting = await createFromTemplate(owner, 'LISTA_EXERC', { title: 'Na fila', guildId: 3 });
      const expired = await createFromTemplate(owner, 'LISTA_EXERC', { title: 'Vencida', guildId: 3 });
      await pool().unsafe("UPDATE quests SET deadline = NOW() - INTERVAL '1 minute' WHERE id = $1", [expired.id]);

      const queue = await validationService.listPendingValidations(monitorId);
      const ids = queue.map((q) => q.id);
      expect(ids).toContain(waiting.id);
      expect(ids).not.toContain(mine.id);
      expect(ids).not.toContain(expired.id);
      expect(queue.find((q) => q.id === waiting.id).owner).toEqual({ id: owner, name: 'Fila Dono' });
      await expect(validationService.decideValidation(monitorId, { questId: mine.id, decisao: 'aprovada' })).rejects.toMatchObject({ code: 'OWN_QUEST' });
    });

    test('dois monitores ao mesmo tempo: só uma decisão vale', async () => {
      const owner = await newUser('val-corrida');
      const otherMonitor = await newMonitor('monitor-2');
      const quest = await createFromTemplate(owner, 'LISTA_EXERC', { guildId: 3 });
      const results = await Promise.allSettled([
        validationService.decideValidation(monitorId, { questId: quest.id, decisao: 'aprovada' }),
        validationService.decideValidation(otherMonitor, { questId: quest.id, decisao: 'rejeitada', motivo: 'Não' }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(results.find((r) => r.status === 'rejected').reason).toMatchObject({ code: 'VALIDATION_ALREADY_DECIDED' });
    });

    test('quest comum não entra na fila e conclui sem monitor', async () => {
      const owner = await newUser('val-comum');
      const quest = await createFromTemplate(owner, 'LISTA_EXERC');
      expect(quest.validationStatus).toBe('nao_requerida');
      expect((await validationService.listPendingValidations(monitorId)).map((q) => q.id)).not.toContain(quest.id);
      await expect(validationService.decideValidation(monitorId, { questId: quest.id, decisao: 'aprovada' }))
        .rejects.toMatchObject({ code: 'VALIDATION_NOT_AWAITING' });
      await expect(service.completeQuest(owner, quest.id, 'chave-val-comum-01')).resolves.toMatchObject({ xpAwarded: 25 });
    });

    test('a migração 008 é idempotente e não altera quests antigas', async () => {
      const owner = await newUser('val-antiga');
      const [old] = await pool().unsafe(
        `INSERT INTO quests (user_id, category_id, title, deadline, xp, status, is_guild, validation_status)
         VALUES ($1, $2, 'Antiga', NOW() + INTERVAL '1 day', 10, 'pendente', false, 'nao_requerida') RETURNING id`,
        [owner, templatesByCode.LISTA_EXERC.category.id],
      );
      const { readFileSync } = await import('node:fs');
      await pool().unsafe(readFileSync(new URL('../../database/migrations/008_quest_validation.sql', import.meta.url), 'utf8'));
      const [row] = await pool().unsafe('SELECT validation_status FROM quests WHERE id = $1', [old.id]);
      expect(row.validation_status).toBe('nao_requerida');
      expect(await validationRepository.findUserRole(monitorId)).toBe('monitor');
    });
  });
});
