// CAMADA 2 — Negócio / subcamada Domínio | Squad 2 (Quests)
// Nível como função pura do XP total acumulado. Sem I/O.

/**
 * XP total mínimo de cada nível (índice 0 = nível 1).
 * PROVISÓRIO: os limiares serão confirmados pelo PO.
 */
export const LEVEL_THRESHOLDS = Object.freeze([0, 100, 250, 500, 1000]);

/** Nível (1 a N) de quem tem `totalXp`. XP inválido ou negativo vale nível 1. */
export function resolveLevel(totalXp) {
  if (!Number.isFinite(totalXp)) return 1;
  let level = 1;
  for (let index = 1; index < LEVEL_THRESHOLDS.length; index += 1) {
    if (totalXp >= LEVEL_THRESHOLDS[index]) level = index + 1;
  }
  return level;
}

/** XP total necessário para alcançar o próximo nível, ou null no nível máximo. */
export function xpForNextLevel(level) {
  return LEVEL_THRESHOLDS[level] ?? null;
}
