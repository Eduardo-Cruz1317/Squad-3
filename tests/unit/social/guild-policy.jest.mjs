import { describe, test, expect } from '@jest/globals';
import {
  GUILD_NAME_MIN_LENGTH,
  GUILD_NAME_MAX_LENGTH,
  GUILD_CREATOR_ROLE,
  GUILD_MESSAGES,
  normalizeGuildName,
  validateGuildName,
  parsePositiveId,
  validateGuildInput,
  validateListAvailableGuildsInput,
  validateListMyGuildsInput,
} from '../../../src/business/domain/social/guild-policy.js';

describe('Domínio de Guildas (guild-policy)', () => {
  test('criador da guilda deve receber papel de admin', () => {
    expect(GUILD_CREATOR_ROLE).toBe('admin');
  });

  test('normalizeGuildName remove espaços extras nas bordas e colapsa espaços internos', () => {
    expect(normalizeGuildName('  Física   Básica  ')).toBe('Física Básica');
    expect(normalizeGuildName(123)).toBe('');
  });

  test('validateGuildName valida limites mínimo (3) e máximo (30) de caracteres', () => {
    expect(validateGuildName('AB')).toBe(GUILD_MESSAGES.NAME_LENGTH);
    expect(validateGuildName('A'.repeat(GUILD_NAME_MIN_LENGTH))).toBeNull();
    expect(validateGuildName('A'.repeat(GUILD_NAME_MAX_LENGTH))).toBeNull();
    expect(validateGuildName('A'.repeat(GUILD_NAME_MAX_LENGTH + 1))).toBe(GUILD_MESSAGES.NAME_LENGTH);
  });

  test('parsePositiveId aceita apenas inteiros positivos válidos', () => {
    expect(parsePositiveId(5)).toBe(5);
    expect(parsePositiveId(' 42 ')).toBe(42);
    expect(parsePositiveId(0)).toBeNull();
    expect(parsePositiveId(-10)).toBeNull();
    expect(parsePositiveId('abc')).toBeNull();
  });

  test('validateGuildInput normaliza dados válidos e retorna erros estruturados quando inválidos', () => {
    const valid = validateGuildInput({ name: '  Clube   de   Algoritmos ', categoryId: '3' });
    expect(valid).toEqual({
      value: { name: 'Clube de Algoritmos', categoryId: 3, description: '' },
      errors: null,
    });

    const invalid = validateGuildInput({ name: 'Oi', categoryId: 0 });
    expect(invalid.value).toBeNull();
    expect(invalid.errors).toEqual({
      name: GUILD_MESSAGES.NAME_LENGTH,
      categoryId: GUILD_MESSAGES.CATEGORY_REQUIRED,
    });

    expect(validateGuildInput({
      name: 'Clube válido',
      categoryId: 3,
      description: 'x'.repeat(201),
    }).errors.description).toBe(GUILD_MESSAGES.DESCRIPTION_INVALID);
  });

  test('validateListAvailableGuildsInput aplica padrões e normaliza a busca', () => {
    expect(validateListAvailableGuildsInput({})).toEqual({
      value: { search: null, limit: 20, offset: 0 },
      errors: null,
    });
    expect(validateListAvailableGuildsInput({
      search: '  Matemática   Discreta ',
      limit: '5',
      offset: '20',
    })).toEqual({
      value: { search: 'Matemática Discreta', limit: 5, offset: 20 },
      errors: null,
    });
  });

  test.each([
    [{ limit: '0' }, { limit: GUILD_MESSAGES.LIMIT_INVALID }],
    [{ limit: '21' }, { limit: GUILD_MESSAGES.LIMIT_INVALID }],
    [{ limit: '1.5' }, { limit: GUILD_MESSAGES.LIMIT_INVALID }],
    [{ offset: '-1' }, { offset: GUILD_MESSAGES.OFFSET_INVALID }],
    [{ offset: '1.5' }, { offset: GUILD_MESSAGES.OFFSET_INVALID }],
  ])('validateListAvailableGuildsInput rejeita paginação inválida (%p)', (input, errors) => {
    expect(validateListAvailableGuildsInput(input)).toEqual({ value: null, errors });
  });

  test('validateListMyGuildsInput exige member=me e reutiliza a validação de paginação', () => {
    expect(validateListMyGuildsInput({ member: 'me', search: '  Física  ', limit: '3' })).toEqual({
      value: { search: 'Física', limit: 3, offset: 0 },
      errors: null,
    });
    expect(validateListMyGuildsInput({ member: 'all', limit: '21' })).toEqual({
      value: null,
      errors: {
        limit: GUILD_MESSAGES.LIMIT_INVALID,
        member: GUILD_MESSAGES.MEMBER_INVALID,
      },
    });
  });
});
