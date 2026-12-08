export const GOLD_FROM_XP_PERCENT = 70;
export const GOLD_FROM_XP_RATE = GOLD_FROM_XP_PERCENT / 100;

/**
 * Converte o XP ganho na conclusão de uma quest em Gold.
 * A regra do Squad 4 é creditar 70% do XP, sempre arredondando para baixo
 * (7 XP -> 4 Gold; 10 XP -> 7 Gold) e nunca gerando Gold para XP inválido.
 */
export function xpToGold(xp) {
  if (!Number.isSafeInteger(xp) || xp <= 0) return 0;
  return Math.floor((xp * GOLD_FROM_XP_PERCENT) / 100);
}
