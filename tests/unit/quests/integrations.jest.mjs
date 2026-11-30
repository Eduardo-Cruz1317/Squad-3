// Squad 2 — stub de guilda falha fechado: só libera em development e test (Jest).
import { describe, test, expect, afterEach } from '@jest/globals';
import { isActiveMember } from '../../../src/business/application/quests/integrations.js';

const original = process.env.NODE_ENV;
afterEach(() => {
  if (original === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = original;
});

describe('isActiveMember (stub da Squad 3)', () => {
  test.each([
    ['production', false],
    [undefined, false],
    ['staging', false],
    ['development', true],
    ['test', true],
  ])('NODE_ENV=%p -> %p', async (env, expected) => {
    if (env === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = env;
    expect(await isActiveMember(1, 5)).toBe(expected);
  });
});
