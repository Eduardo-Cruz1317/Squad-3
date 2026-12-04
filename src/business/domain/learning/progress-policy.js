/** Retorna as quests concluídas dentro do período selecionado. */
function filterCompletedQuests(quests, periodo, now = new Date()) {
  if (periodo === 'todos') return quests;

  const inicioPeriodo = new Date(now);
  inicioPeriodo.setHours(0, 0, 0, 0);
  if (periodo === 'semanal') {
    inicioPeriodo.setDate(inicioPeriodo.getDate() - ((inicioPeriodo.getDay() + 6) % 7));
  } else if (periodo === 'mensal') {
    inicioPeriodo.setDate(1);
  }

  return quests.filter((quest) => new Date(quest.completedAt) >= inicioPeriodo);
}

module.exports = { filterCompletedQuests };
