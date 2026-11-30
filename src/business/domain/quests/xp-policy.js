// CAMADA 2 — Negócio / subcamada Domínio | Squad 2 (Quests)
// Regra de recompensa: o XP vem do modelo da quest; quest de guilda vale 3x. Sem I/O.

export const GUILD_XP_MULTIPLIER = 3;

/** XP gravado na quest na criação: o do modelo, multiplicado em quest de guilda. */
export function computeQuestXp({ defaultXp, isGuild = false }) {
  if (!Number.isSafeInteger(defaultXp) || defaultXp <= 0) {
    throw new TypeError('defaultXp deve ser um inteiro positivo.');
  }
  return isGuild ? defaultXp * GUILD_XP_MULTIPLIER : defaultXp;
}
