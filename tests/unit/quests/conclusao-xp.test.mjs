// Squad 2 — o XP da Início muda na hora ao concluir uma quest (sem recarregar a página).
// Regressão: services/quests.js devolvia só { xpAwarded, level } e a Início ignorava o resultado
// por faltar o total; agora devolve também totalXp, no mesmo formato abaixo.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyQuestCompletion } from '../../../frontend/src/lib/dashboard-state.mjs';

const inicio = { progress: { xp: 40, level: 1 }, quests: [{ id: 7, status: 'pending' }], activities: [] };

test('resultado da conclusão (formato de services/quests.js) atualiza o cartão de XP', () => {
  const resultado = { id: 7, status: 'completed', xpAwarded: 50, totalXp: 90, level: 1 };
  const depois = applyQuestCompletion(inicio, { id: 7, status: 'completed' }, resultado);
  assert.deepEqual(depois.progress, { xp: 90, level: 1 });
  assert.equal(depois.quests[0].status, 'completed');
});

test('subir de nível aparece na hora', () => {
  const depois = applyQuestCompletion(inicio, { id: 7, status: 'completed' }, { totalXp: 110, level: 2, xpAwarded: 70 });
  assert.deepEqual(depois.progress, { xp: 110, level: 2 });
});

test('o formato antigo (sem totalXp) não atualizava: é o bug que foi corrigido', () => {
  const depois = applyQuestCompletion(inicio, { id: 7, status: 'completed' }, { xpAwarded: 50, level: 1 });
  assert.deepEqual(depois.progress, inicio.progress);
});
