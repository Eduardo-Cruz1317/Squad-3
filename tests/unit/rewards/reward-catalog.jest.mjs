import { test, expect } from '@jest/globals';

import { REWARD_CATALOG } from '../../../src/business/domain/rewards/reward-catalog.js';
import { Categoria, TipoBeneficio } from '../../../src/business/domain/rewards/reward-types.js';

test('catálogo possui códigos únicos e configurações válidas', () => {
  const codigos = REWARD_CATALOG.map((reward) => reward.codigo);

  expect(new Set(codigos).size).toBe(codigos.length);

  for (const reward of REWARD_CATALOG) {
    expect(Number.isSafeInteger(reward.custoGold)).toBe(true);
    expect(reward.custoGold > 0).toBe(true);
    expect(Object.values(Categoria).includes(reward.categoria)).toBe(true);
    expect(Object.values(TipoBeneficio).includes(reward.tipoBeneficio)).toBe(true);

    if (reward.limiteSemanal != null) {
      expect(Number.isSafeInteger(reward.limiteSemanal)).toBe(true);
      expect(reward.limiteSemanal > 0).toBe(true);
    }
  }
});

test('dia de folga possui preço, categoria e limite corretos', () => {
  const reward = REWARD_CATALOG.find(
    (item) => item.codigo === 'dia-de-folga'
  );

  expect(reward).toBeTruthy();
  expect(reward.custoGold).toBe(500);
  expect(reward.categoria).toBe(Categoria.DESCANSO);
  expect(reward.tipoBeneficio).toBe(TipoBeneficio.DIA_DE_FOLGA);
  expect(reward.limiteSemanal).toBe(1);
});

test('hora livre possui preço, categoria e limite corretos', () => {
  const reward = REWARD_CATALOG.find(
    (item) => item.codigo === 'hora-livre'
  );

  expect(reward).toBeTruthy();
  expect(reward.custoGold).toBe(350);
  expect(reward.categoria).toBe(Categoria.DESCANSO);
  expect(reward.tipoBeneficio).toBe(TipoBeneficio.HORA_LIVRE);
  expect(reward.limiteSemanal).toBe(1);
});
