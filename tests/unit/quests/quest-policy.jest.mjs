// Squad 2 — regras de domínio da entrada de quests (Jest): criação, listagem e conclusão.
import { describe, test, expect } from '@jest/globals';
import {
  QUEST_MESSAGES,
  normalizeText,
  parseIdempotencyKey,
  parseIsoDateTimeWithZone,
  parseListQuery,
  parsePositiveId,
  parseQuestId,
  validateQuestInput,
} from '../../../src/business/domain/quests/quest-policy.js';

const NOW = new Date('2026-12-01T12:00:00Z');
const valid = { templateId: 3, title: 'Estudar cálculo', description: 'Capítulos 1 a 3', deadline: '2026-12-05T18:00:00-03:00' };
const ZWSP = '​'; // espaço de largura zero (invisível)

describe('validateQuestInput', () => {
  test('entrada válida é normalizada, o prazo vira UTC e só passam os campos permitidos', () => {
    const { value, errors } = validateQuestInput(
      { ...valid, title: '  Estudar   cálculo ', xp: 9999, difficulty: 'facil', category: 'x', categoryId: 4, status: 'concluida', userId: 7 },
      NOW,
    );
    expect(errors).toBeNull();
    expect(value).toEqual({
      templateId: 3, title: 'Estudar cálculo', description: 'Capítulos 1 a 3',
      deadline: '2026-12-05T21:00:00.000Z', guildId: null, durationHours: null,
    });
  });

  test('modelo, título e prazo ausentes -> erro em cada campo', () => {
    const { value, errors } = validateQuestInput({ description: 'só descrição' }, NOW);
    expect(value).toBeNull();
    expect(errors).toEqual({
      templateId: QUEST_MESSAGES.TEMPLATE_REQUIRED,
      title: QUEST_MESSAGES.TITLE_REQUIRED,
      deadline: QUEST_MESSAGES.DEADLINE_REQUIRED,
    });
  });

  test.each([null, undefined, 'texto', [1, 2], 42])('payload que não é objeto (%p) -> todos os obrigatórios faltando', (payload) => {
    expect(Object.keys(validateQuestInput(payload, NOW).errors).sort()).toEqual(['deadline', 'templateId', 'title']);
  });

  test.each([0, -1, 1.5, 'abc', '1; DROP TABLE quests', {}])('templateId inválido (%p) -> erro', (templateId) => {
    expect(validateQuestInput({ ...valid, templateId }, NOW).errors).toEqual({ templateId: QUEST_MESSAGES.TEMPLATE_INVALID });
  });

  test('templateId numérico em texto é aceito', () => {
    expect(validateQuestInput({ ...valid, templateId: '3' }, NOW).value.templateId).toBe(3);
  });

  describe('título', () => {
    test.each([
      ['vazio', ''], ['só espaços', '    '], ['só caracteres invisíveis', ZWSP + ZWSP],
    ])('%s -> obrigatório', (_c, title) => {
      expect(validateQuestInput({ ...valid, title }, NOW).errors.title).toBe(QUEST_MESSAGES.TITLE_REQUIRED);
    });

    test.each([['curto', 'ab'], ['longo', 'a'.repeat(101)]])('%s -> limite', (_c, title) => {
      expect(validateQuestInput({ ...valid, title }, NOW).errors.title).toBe(QUEST_MESSAGES.TITLE_LENGTH);
    });

    test('limites 3 e 100 são válidos', () => {
      expect(validateQuestInput({ ...valid, title: 'abc' }, NOW).errors).toBeNull();
      expect(validateQuestInput({ ...valid, title: 'a'.repeat(100) }, NOW).errors).toBeNull();
    });
  });

  test('descrição é opcional e limitada a 1000 caracteres', () => {
    expect(validateQuestInput({ ...valid, description: undefined }, NOW).value.description).toBeNull();
    expect(validateQuestInput({ ...valid, description: 'a'.repeat(1000) }, NOW).errors).toBeNull();
    expect(validateQuestInput({ ...valid, description: 'a'.repeat(1001) }, NOW).errors.description).toBe(QUEST_MESSAGES.DESCRIPTION_LENGTH);
  });

  describe('prazo (ISO 8601 com fuso, futuro)', () => {
    test.each([
      ['Z', '2026-12-05T18:00:00Z'],
      ['offset', '2026-12-05T18:00:00-03:00'],
      ['sem segundos', '2026-12-05T18:00-03:00'],
      ['com milissegundos', '2026-12-05T18:00:00.500+00:00'],
    ])('%s é aceito', (_c, deadline) => {
      expect(validateQuestInput({ ...valid, deadline }, NOW).errors).toBeNull();
    });

    test.each([
      ['sem fuso', '2026-12-05T18:00:00'],
      ['só data', '2026-12-05'],
      ['dia inexistente', '2026-02-30T10:00:00Z'],
      ['hora 25', '2026-12-05T25:00:00Z'],
      ['texto', 'amanhã'],
      ['espaço no lugar do T', '2026-12-05 18:00:00Z'],
    ])('%s -> inválido', (_c, deadline) => {
      expect(validateQuestInput({ ...valid, deadline }, NOW).errors.deadline).toBe(QUEST_MESSAGES.DEADLINE_INVALID);
    });

    test('passado ou exatamente agora -> não é futuro', () => {
      expect(validateQuestInput({ ...valid, deadline: '2026-12-01T11:59:59Z' }, NOW).errors.deadline).toBe(QUEST_MESSAGES.DEADLINE_PAST);
      expect(validateQuestInput({ ...valid, deadline: '2026-12-01T12:00:00Z' }, NOW).errors.deadline).toBe(QUEST_MESSAGES.DEADLINE_PAST);
      expect(validateQuestInput({ ...valid, deadline: '2026-12-01T12:00:01Z' }, NOW).errors).toBeNull();
    });

    test('o fuso conta: 10:00-03:00 de hoje (13:00Z) ainda é futuro, 08:00-03:00 (11:00Z) não', () => {
      expect(validateQuestInput({ ...valid, deadline: '2026-12-01T10:00:00-03:00' }, NOW).errors).toBeNull();
      expect(validateQuestInput({ ...valid, deadline: '2026-12-01T08:00:00-03:00' }, NOW).errors.deadline).toBe(QUEST_MESSAGES.DEADLINE_PAST);
    });
  });

  test('guildId opcional e positivo', () => {
    expect(validateQuestInput({ ...valid, guildId: 5 }, NOW).value.guildId).toBe(5);
    expect(validateQuestInput({ ...valid, guildId: '5' }, NOW).value.guildId).toBe(5);
    expect(validateQuestInput({ ...valid, guildId: 0 }, NOW).errors.guildId).toBe(QUEST_MESSAGES.GUILD_INVALID);
    expect(validateQuestInput({ ...valid, guildId: 'x' }, NOW).errors.guildId).toBe(QUEST_MESSAGES.GUILD_INVALID);
  });

  describe('durationHours', () => {
    test.each([[1, 1], [2.5, 2.5], ['3.5', 3.5], [0.1, 0.1], [999.9, 999.9]])('%p é aceito', (input, esperado) => {
      expect(validateQuestInput({ ...valid, durationHours: input }, NOW).value.durationHours).toBe(esperado);
    });

    test.each([0, -1, 1.25, 0.05, 1000, 999.95, 'abc', NaN, Infinity])('%p é inválido', (durationHours) => {
      expect(validateQuestInput({ ...valid, durationHours }, NOW).errors.durationHours).toBe(QUEST_MESSAGES.DURATION_INVALID);
    });
  });
});

describe('parseIsoDateTimeWithZone', () => {
  test('devolve Date para ISO válido e null para o resto', () => {
    expect(parseIsoDateTimeWithZone('2026-12-05T18:00:00-03:00').toISOString()).toBe('2026-12-05T21:00:00.000Z');
    expect(parseIsoDateTimeWithZone('2026-12-05T18:00:00')).toBeNull();
    expect(parseIsoDateTimeWithZone(20261205)).toBeNull();
    expect(parseIsoDateTimeWithZone('2026-13-05T18:00:00Z')).toBeNull();
  });
});

describe('parseListQuery', () => {
  test('sem categoria -> sem filtro', () => {
    expect(parseListQuery({})).toEqual({ value: { categoryId: null }, errors: null });
    expect(parseListQuery(undefined).value.categoryId).toBeNull();
  });

  test('categoria válida vira número', () => {
    expect(parseListQuery({ categoria: '7' }).value).toEqual({ categoryId: 7 });
  });

  test.each(['abc', '0', '-2', '1.5', '1e3', '7; DROP'])('categoria %p -> 400', (categoria) => {
    expect(parseListQuery({ categoria }).errors).toEqual({ categoria: QUEST_MESSAGES.CATEGORY_INVALID });
  });
});

describe('parseIdempotencyKey', () => {
  test.each(['chave-123', 'A1b2C3d4', 'a_b-c_d-e_f', 'a'.repeat(100), '8caracte'])('%p é aceita', (key) => {
    expect(parseIdempotencyKey(key)).toEqual({ value: key, errors: null });
  });

  test('aparas nas pontas são removidas', () => {
    expect(parseIdempotencyKey('  chave-123  ').value).toBe('chave-123');
  });

  test.each([undefined, null, '', '   ', 42])('ausente (%p) -> obrigatória', (key) => {
    expect(parseIdempotencyKey(key).errors).toEqual({ idempotencyKey: QUEST_MESSAGES.IDEMPOTENCY_REQUIRED });
  });

  test.each(['curta', 'a'.repeat(101), 'com espaço aqui', 'acentuação-ç', 'chave;drop', 'chave/../x'])('%p -> inválida', (key) => {
    expect(parseIdempotencyKey(key).errors).toEqual({ idempotencyKey: QUEST_MESSAGES.IDEMPOTENCY_INVALID });
  });
});

describe('parseQuestId / parsePositiveId / normalizeText', () => {
  test('id de quest', () => {
    expect(parseQuestId('15')).toEqual({ value: 15, errors: null });
    for (const bad of ['abc', '0', '-1', '1.2', '', undefined]) {
      expect(parseQuestId(bad).errors).toEqual({ id: QUEST_MESSAGES.QUEST_ID_INVALID });
    }
  });

  test('parsePositiveId rejeita o que não é inteiro positivo seguro', () => {
    expect(parsePositiveId(5)).toBe(5);
    expect(parsePositiveId(' 5 ')).toBe(5);
    for (const bad of [0, -1, 1.5, NaN, '1234567890123456', null, {}, true]) expect(parsePositiveId(bad)).toBeNull();
  });

  test('normalizeText colapsa espaços e remove invisíveis', () => {
    expect(normalizeText(`  a${ZWSP}   b\t\nc `)).toBe('a b c');
    expect(normalizeText(42)).toBe('');
  });
});
