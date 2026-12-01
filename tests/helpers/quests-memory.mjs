// Apoio dos testes da Squad 2: repositórios EM MEMÓRIA com a mesma interface dos reais e uma
// transação falsa que desfaz (rollback) o estado quando o trabalho lança erro.
// Não é teste (não termina em .jest.mjs): é importado pelos testes.
import { ForeignKeyViolationError, UniqueViolationError } from '../../src/shared/errors.js';

export const CATEGORIES = [
  { id: 1, name: 'Prova' },
  { id: 2, name: 'Lista' },
  { id: 6, name: 'Horas Complementares' },
  { id: 7, name: 'Hábito' },
];

export const TEMPLATES = [
  { id: 1, code: 'PROVA_ESTUDO', title: 'Estudar para prova', description: null, difficulty: 'dificil', defaultXp: 50, active: true, category: CATEGORIES[0] },
  { id: 2, code: 'LISTA_EXERC', title: 'Resolver lista de exercícios', description: null, difficulty: 'media', defaultXp: 25, active: true, category: CATEGORIES[1] },
  { id: 6, code: 'HORAS_COMPLEMENTARES_REGISTRAR', title: 'Registrar horas complementares', description: null, difficulty: 'media', defaultXp: 20, active: true, category: CATEGORIES[2] },
  { id: 7, code: 'HABITO_ESTUDO_DIARIO', title: 'Estudar 1 hora por dia', description: null, difficulty: 'facil', defaultXp: 10, active: true, category: CATEGORIES[3] },
  { id: 9, code: 'DESATIVADO', title: 'Modelo desativado', description: null, difficulty: 'facil', defaultXp: 5, active: false, category: CATEGORIES[3] },
];

/** Monitor padrão dos testes (users.role = 'monitor'). */
export const MONITOR_ID = 99;

/** `clock.now` é mutável: os testes avançam o tempo para vencer prazos. */
export function createMemoryStack({ now = new Date('2026-12-01T12:00:00Z') } = {}) {
  const clock = { now };
  // Papel de cada conta (users.role); quem não está aqui é 'aluno'.
  const roles = new Map([[MONITOR_ID, 'monitor']]);
  const state = { quests: [], participations: [], completions: [], progress: new Map() };
  let nextQuestId = 1;
  let nextCompletionId = 1;
  const log = { rollbacks: 0, commits: 0 };

  const snapshot = () => structuredClone({ ...state, progress: [...state.progress] });
  const restore = (saved) => {
    state.quests = saved.quests;
    state.participations = saved.participations;
    state.completions = saved.completions;
    state.progress = new Map(saved.progress);
  };

  const withTransaction = async (work) => {
    const saved = snapshot();
    try {
      const result = await work('TX');
      log.commits += 1;
      return result;
    } catch (error) {
      restore(saved);
      log.rollbacks += 1;
      throw error;
    }
  };

  const withCategory = (quest) => ({ ...quest, category: CATEGORIES.find((c) => c.id === quest.categoryId) });

  const repository = {
    listCategories: async () => CATEGORIES.map((c) => ({ ...c, difficulty: null, baseXp: null })),
    categoryExists: async (id) => CATEGORIES.some((c) => c.id === id),
    insertQuest: async (tx, quest) => {
      if (tx !== 'TX') throw new Error('insertQuest precisa usar a transação');
      if (!TEMPLATES.some((t) => t.id === quest.templateId)) throw new ForeignKeyViolationError('templateId');
      const saved = { id: nextQuestId++, createdAt: new Date(clock.now), ...quest };
      state.quests.push(saved);
      return withCategory(saved);
    },
    insertParticipation: async (tx, { questId, userId, guildId }) => {
      if (tx !== 'TX') throw new Error('insertParticipation precisa usar a transação');
      state.participations.push({ questId, userId, guildId });
    },
    findById: async (id) => {
      const quest = state.quests.find((q) => q.id === id);
      return quest ? withCategory(quest) : null;
    },
    isParticipant: async (questId, userId) => state.participations.some((p) => p.questId === questId && p.userId === userId),
    listActive: async (_db, { userId, categoryId = null }) =>
      state.quests
        .filter((q) => q.status === 'pendente' && new Date(q.deadline) > clock.now)
        .filter((q) => q.userId === userId || state.participations.some((p) => p.questId === q.id && p.userId === userId))
        .filter((q) => categoryId === null || q.categoryId === categoryId)
        .sort((a, b) => new Date(a.deadline) - new Date(b.deadline) || a.id - b.id)
        .map(withCategory),
    markCompleted: async (tx, { questId, statuses, blockedValidation = [] }) => {
      const quest = state.quests.find((q) => q.id === questId);
      if (!quest || !statuses.includes(quest.status) || new Date(quest.deadline) <= clock.now
        || blockedValidation.includes(quest.validationStatus)) return false;
      quest.status = 'concluida';
      return true;
    },
    insertCompletion: async (tx, { questId, userId, idempotencyKey, xpAwarded }) => {
      if (state.completions.some((c) => c.questId === questId && c.userId === userId)) throw new UniqueViolationError('quest');
      if (state.completions.some((c) => c.userId === userId && c.idempotencyKey === idempotencyKey)) {
        throw new UniqueViolationError('idempotencyKey');
      }
      const completion = { id: nextCompletionId++, questId, userId, idempotencyKey, xpAwarded };
      state.completions.push(completion);
      return { id: completion.id, completedAt: new Date(clock.now) };
    },
  };

  const templates = {
    listActive: async () => TEMPLATES.filter((t) => t.active),
    findById: async (id) => TEMPLATES.find((t) => t.id === id) ?? null,
  };

  const progress = {
    addXp: async (tx, { userId, xp }) => {
      const current = state.progress.get(userId) ?? { totalXp: 0, level: 1 };
      const next = { ...current, totalXp: current.totalXp + xp };
      state.progress.set(userId, next);
      return { ...next };
    },
    setLevel: async (tx, { userId, level }) => {
      state.progress.set(userId, { ...state.progress.get(userId), level });
    },
  };

  // Validação por monitor: mesma interface de validation.repository.js.
  const validation = {
    findUserRole: async (userId) => roles.get(userId) ?? 'aluno',
    listAwaiting: async (_db, { validatorId }) =>
      state.quests
        .filter((q) => q.validationStatus === 'aguardando' && q.status === 'pendente' && new Date(q.deadline) > clock.now)
        .filter((q) => q.userId !== validatorId
          && !state.participations.some((p) => p.questId === q.id && p.userId === validatorId))
        .sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt) || a.id - b.id)
        .map((q) => ({ ...withCategory(q), owner: { id: q.userId, name: `Aluno ${q.userId}` } })),
    recordDecision: async (_db, { questId, decision, note, validatorId }) => {
      const quest = state.quests.find((q) => q.id === questId);
      if (!quest || quest.validationStatus !== 'aguardando' || quest.status !== 'pendente'
        || new Date(quest.deadline) <= clock.now) return null;
      Object.assign(quest, { validationStatus: decision, validationNote: note, validatedBy: validatorId, validatedAt: new Date(clock.now) });
      return withCategory(quest);
    },
  };

  return { clock, state, log, roles, repository, templates, progress, validation, withTransaction };
}
