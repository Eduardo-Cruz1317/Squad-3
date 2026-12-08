import { test, expect } from '@jest/globals';
import {
  GOLD_FROM_XP_PERCENT,
  GOLD_FROM_XP_RATE,
  xpToGold,
} from '../../../src/business/domain/rewards/xp-to-gold-policy.js';

test('converte 70% do XP em Gold arredondando para baixo', () => {
  expect(GOLD_FROM_XP_PERCENT).toBe(70);
  expect(GOLD_FROM_XP_RATE).toBe(0.7);
  expect(xpToGold(7)).toBe(4);
  expect(xpToGold(10)).toBe(7);
  expect(xpToGold(100)).toBe(70);
  expect(xpToGold(150)).toBe(105);
});

test('não gera Gold para XP inválido ou menor que 1 Gold', () => {
  expect(xpToGold(0)).toBe(0);
  expect(xpToGold(-5)).toBe(0);
  expect(xpToGold(1)).toBe(0);
  expect(xpToGold(1.5)).toBe(0);
  expect(xpToGold('10')).toBe(0);
  expect(xpToGold(undefined)).toBe(0);
});
