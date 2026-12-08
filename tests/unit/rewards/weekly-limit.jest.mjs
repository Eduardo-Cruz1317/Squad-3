import { test, expect } from '@jest/globals';
import {
  computeWeeklyLimitState,
  getWeeklyWindow,
} from '../../../src/business/domain/rewards/weekly-limit.js';

test('a semana começa na segunda 00:00 de America/Sao_Paulo', () => {
  const { weekStart, nextResetAt } = getWeeklyWindow(new Date('2026-12-01T12:00:00.000Z'));

  expect(weekStart.toISOString()).toBe('2026-11-30T03:00:00.000Z');
  expect(nextResetAt.toISOString()).toBe('2026-12-07T03:00:00.000Z');
});

test('domingo à noite ainda pertence à semana que começou na segunda anterior', () => {
  const { weekStart, nextResetAt } = getWeeklyWindow(new Date('2026-11-30T02:00:00.000Z'));

  expect(weekStart.toISOString()).toBe('2026-11-23T03:00:00.000Z');
  expect(nextResetAt.toISOString()).toBe('2026-11-30T03:00:00.000Z');
});

test('calcula restante do limite semanal e instante de renovação', () => {
  const nextResetAt = new Date('2026-12-07T03:00:00.000Z');

  expect(
    computeWeeklyLimitState({ limit: 3, used: 1, nextResetAt }),
  ).toEqual({
    weeklyLimit: 3,
    weeklyUsed: 1,
    weeklyRemaining: 2,
    weeklyResetsAt: '2026-12-07T03:00:00.000Z',
  });
});

test('nunca deixa o restante negativo e trata recompensa sem limite', () => {
  const nextResetAt = new Date('2026-12-07T03:00:00.000Z');

  expect(
    computeWeeklyLimitState({ limit: 2, used: 5, nextResetAt }).weeklyRemaining,
  ).toBe(0);

  expect(
    computeWeeklyLimitState({ limit: null, used: 5, nextResetAt }),
  ).toEqual({
    weeklyLimit: null,
    weeklyUsed: 5,
    weeklyRemaining: null,
    weeklyResetsAt: null,
  });
});
