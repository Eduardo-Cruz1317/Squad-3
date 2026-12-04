import test from 'node:test';
import assert from 'node:assert/strict';
import progressPolicy from '../../../src/business/domain/learning/progress-policy.js';

const { filterCompletedQuests } = progressPolicy;

const quest = (id, completedAt) => ({ id, completedAt });
const fixedNow = new Date('2026-12-04T15:30:00'); // sexta-feira
const quests = [
  quest('hoje', '2026-12-04T08:00:00'),
  quest('ontem', '2026-12-03T23:59:59'),
  quest('segunda', '2026-11-30T00:00:00'),
  quest('mes-anterior', '2026-11-29T23:59:59'),
];

test('período todos preserva a lista completa', () => {
  assert.equal(filterCompletedQuests(quests, 'todos', fixedNow), quests);
});

test('período diário inclui apenas conclusões de hoje, desde a meia-noite', () => {
  assert.deepEqual(filterCompletedQuests(quests, 'diario', fixedNow).map(({ id }) => id), ['hoje']);
});

test('período semanal começa na segunda-feira', () => {
  assert.deepEqual(filterCompletedQuests(quests, 'semanal', fixedNow).map(({ id }) => id), ['hoje', 'ontem', 'segunda']);
});

test('período mensal começa no primeiro dia do mês', () => {
  assert.deepEqual(filterCompletedQuests(quests, 'mensal', fixedNow).map(({ id }) => id), ['hoje', 'ontem']);
});
