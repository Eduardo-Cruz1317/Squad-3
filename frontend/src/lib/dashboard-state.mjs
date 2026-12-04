export function replaceById(list, updated) {
  return list.map((item) => (item.id === updated.id ? updated : item));
}

/** Mantém o progresso atual se a resposta de conclusão não trouxer totais válidos. */
export function applyQuestCompletion(data, quest, result) {
  return {
    ...data,
    quests: replaceById(data.quests, quest),
    ...(Number.isFinite(result?.totalXp) && Number.isFinite(result?.level)
      ? { progress: { xp: result.totalXp, level: result.level } }
      : {}),
  };
}

export function prependActivity(data, post) {
  return { ...data, activities: [post, ...data.activities] };
}

export function replaceActivity(data, item) {
  return { ...data, activities: replaceById(data.activities, item) };
}
