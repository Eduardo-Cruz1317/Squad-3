import { test, expect } from '@jest/globals';
import {
  QUEST_CREDIT_KEY_PREFIX,
  buildQuestCreditKey,
  normalizeCompletionDate,
  parsePositiveId,
} from '../../../src/business/domain/rewards/quest-credit-key.js';

test('normaliza data ISO com timezone', () => {
  expect(
    normalizeCompletionDate('2026-11-18T12:00:00Z'),
  ).toBe('2026-11-18T12:00:00.000Z');
});

test('converte offset de fuso para UTC', () => {
  expect(
    normalizeCompletionDate('2026-11-18T09:00:00-03:00'),
  ).toBe('2026-11-18T12:00:00.000Z');
});

test('trata data sem timezone como UTC', () => {
  expect(
    normalizeCompletionDate('2026-11-18 12:00:00'),
  ).toBe('2026-11-18T12:00:00.000Z');

  expect(
    normalizeCompletionDate('2026-11-18T12:00:00'),
  ).toBe('2026-11-18T12:00:00.000Z');
});

test('aceita data sem horário como início do dia UTC', () => {
  expect(
    normalizeCompletionDate('2026-11-18'),
  ).toBe('2026-11-18T00:00:00.000Z');
});

test('aceita Date e timestamp', () => {
  expect(
    normalizeCompletionDate(new Date('2026-11-18T12:00:00Z')),
  ).toBe('2026-11-18T12:00:00.000Z');

  expect(
    normalizeCompletionDate(Date.UTC(2026, 10, 18, 12, 0, 0)),
  ).toBe('2026-11-18T12:00:00.000Z');
});

test('rejeita data inválida', () => {
  for (const value of ['', '   ', 'not-a-date', '2026-13-01', null, undefined, NaN, {}, true]) {
    expect(
      () => normalizeCompletionDate(value),
    ).toThrow(expect.objectContaining({
      code: 'INVALID_COMPLETION_DATE',
    }));
  }
});

test('normaliza identificadores positivos', () => {
  expect(parsePositiveId(7)).toBe(7);
  expect(parsePositiveId('7')).toBe(7);
  expect(parsePositiveId(' 7 ')).toBe(7);
  expect(parsePositiveId('0007')).toBe(7);
});

test('rejeita identificadores inválidos', () => {
  for (const value of [0, -1, 1.5, '1.5', '', 'abc', null, undefined, true, {}, '1234567890123456']) {
    expect(parsePositiveId(value)).toBeNull();
  }
});

test('monta a chave composta canônica', () => {
  expect(
    buildQuestCreditKey({
      userId: 7,
      questId: 42,
      completedAt: '2026-11-18T12:00:00Z',
    }),
  ).toBe(`${QUEST_CREDIT_KEY_PREFIX}:7:42:2026-11-18T12:00:00.000Z`);
});

test('aceita identificadores como string numérica', () => {
  expect(
    buildQuestCreditKey({
      userId: '7',
      questId: '42',
      completedAt: '2026-11-18 12:00:00',
    }),
  ).toBe(`${QUEST_CREDIT_KEY_PREFIX}:7:42:2026-11-18T12:00:00.000Z`);
});

test('a chave é determinística e muda com data ou quest', () => {
  const input = { userId: 7, questId: 42, completedAt: '2026-11-18T12:00:00Z' };
  const first = buildQuestCreditKey(input);

  expect(buildQuestCreditKey(input)).toBe(first);

  expect(
    buildQuestCreditKey({ ...input, completedAt: '2026-11-19T12:00:00Z' }),
  ).not.toBe(first);

  expect(
    buildQuestCreditKey({ ...input, questId: 43 }),
  ).not.toBe(first);
});

test('rejeita usuário, quest ou data inválidos', () => {
  expect(
    () => buildQuestCreditKey({ userId: 0, questId: 42, completedAt: '2026-11-18T12:00:00Z' }),
  ).toThrow(expect.objectContaining({ code: 'INVALID_USER_ID' }));

  expect(
    () => buildQuestCreditKey({ userId: 7, questId: 0, completedAt: '2026-11-18T12:00:00Z' }),
  ).toThrow(expect.objectContaining({ code: 'INVALID_QUEST_ID' }));

  expect(
    () => buildQuestCreditKey({ userId: 7, questId: 42, completedAt: 'invalid' }),
  ).toThrow(expect.objectContaining({ code: 'INVALID_COMPLETION_DATE' }));

  expect(
    () => buildQuestCreditKey(),
  ).toThrow(expect.objectContaining({ code: 'INVALID_USER_ID' }));

  expect(
    () => buildQuestCreditKey(null),
  ).toThrow(expect.objectContaining({ code: 'INVALID_USER_ID' }));
});
