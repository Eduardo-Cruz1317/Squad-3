// Squad 2 — políticas de domínio: XP, nível, expiração e validação (Jest, funções puras).
import { describe, test, expect } from '@jest/globals';
import { GUILD_XP_MULTIPLIER, computeQuestXp } from '../../../src/business/domain/quests/xp-policy.js';
import { LEVEL_THRESHOLDS, resolveLevel, xpForNextLevel } from '../../../src/business/domain/quests/level-policy.js';
import { COMPLETABLE_STATUSES, EXPIRABLE_STATUSES } from '../../../src/business/domain/quests/expiration-policy.js';
import {
  COMPLETION_BLOCKED_VALIDATION,
  initialValidationStatus,
} from '../../../src/business/domain/quests/validation-policy.js';

describe('xp-policy', () => {
  test('quest individual vale o XP do modelo; de guilda vale 3x', () => {
    expect(GUILD_XP_MULTIPLIER).toBe(3);
    expect(computeQuestXp({ defaultXp: 50, isGuild: false })).toBe(50);
    expect(computeQuestXp({ defaultXp: 50 })).toBe(50);
    expect(computeQuestXp({ defaultXp: 50, isGuild: true })).toBe(150);
  });

  test.each([0, -5, 1.5, NaN, '10', null, undefined])('XP base inválido (%p) lança TypeError', (defaultXp) => {
    expect(() => computeQuestXp({ defaultXp, isGuild: false })).toThrow(TypeError);
  });
});

describe('level-policy', () => {
  test('limiares provisórios [0, 100, 250, 500, 1000]', () => {
    expect(LEVEL_THRESHOLDS).toEqual([0, 100, 250, 500, 1000]);
  });

  test.each([
    [0, 1], [99, 1], [100, 2], [249, 2], [250, 3], [499, 3], [500, 4], [999, 4], [1000, 5], [999999, 5],
  ])('%p XP -> nível %p', (xp, level) => {
    expect(resolveLevel(xp)).toBe(level);
  });

  test('XP inválido ou negativo vale nível 1', () => {
    for (const xp of [-10, NaN, undefined, null]) expect(resolveLevel(xp)).toBe(1);
  });

  test('xpForNextLevel devolve o limiar do próximo nível e null no máximo', () => {
    expect(xpForNextLevel(1)).toBe(100);
    expect(xpForNextLevel(4)).toBe(1000);
    expect(xpForNextLevel(5)).toBeNull();
  });
});

describe('expiration-policy', () => {
  test('só quest pendente pode ser concluída ou expirar', () => {
    expect(COMPLETABLE_STATUSES).toEqual(['pendente']);
    expect(EXPIRABLE_STATUSES).toEqual(['pendente']);
  });
});

describe('validation-policy', () => {
  test.each([
    [{ isGuild: false, categoryName: 'Prova' }, 'nao_requerida'],
    [{ isGuild: true, categoryName: 'Prova' }, 'aguardando'],
    [{ isGuild: false, categoryName: 'Horas Complementares' }, 'aguardando'],
    [{ isGuild: true, categoryName: 'Horas Complementares' }, 'aguardando'],
  ])('%p -> %s', (input, expected) => {
    expect(initialValidationStatus(input)).toBe(expected);
  });

  test('aguardando e rejeitada bloqueiam a conclusão; aprovada e não requerida não', () => {
    expect(COMPLETION_BLOCKED_VALIDATION).toEqual(['aguardando', 'rejeitada']);
  });
});
