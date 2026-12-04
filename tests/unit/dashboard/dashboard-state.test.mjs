import test from 'node:test';
import assert from 'node:assert/strict';
import { applyQuestCompletion, prependActivity, replaceActivity } from '../../../frontend/src/lib/dashboard-state.mjs';

const initial = {
  progress: { xp: 80, level: 1 },
  quests: [{ id: 1, title: 'Quest antiga' }, { id: 2, title: 'Outra quest' }],
  activities: [{ id: 'a', text: 'Atividade antiga' }],
};

test('conclusão atualiza a quest correspondente e os totais retornados', () => {
  const quest = { id: 1, title: 'Quest concluída' };
  const next = applyQuestCompletion(initial, quest, { totalXp: 125, level: 2 });
  assert.deepEqual(next.quests, [quest, initial.quests[1]]);
  assert.deepEqual(next.progress, { xp: 125, level: 2 });
  assert.equal(initial.quests[0].title, 'Quest antiga');
});

test('ignora totais incompletos e mantém o progresso atual', () => {
  const next = applyQuestCompletion(initial, { id: 2, title: 'Atualizada' }, { totalXp: 120 });
  assert.deepEqual(next.progress, initial.progress);
});

test('publicação coloca nova atividade no início da lista', () => {
  const post = { id: 'b', text: 'Nova publicação' };
  assert.deepEqual(prependActivity(initial, post).activities, [post, ...initial.activities]);
});

test('edição substitui apenas a atividade com o mesmo id', () => {
  const edited = { id: 'a', text: 'Atividade editada' };
  assert.deepEqual(replaceActivity(initial, edited).activities, [edited]);
  assert.equal(initial.activities[0].text, 'Atividade antiga');
});
