// Squad 3 — regras puras de ingresso e saída de guilda (Jest).
import { describe, test, expect } from '@jest/globals';
import {
  ADMIN_LEAVE_DECISION,
  GUILD_JOINER_ROLE,
  GUILD_MEMBERSHIP_STATUS,
  GUILD_MESSAGES,
  decideAdminLeave,
  isGuildFull,
  parseGuildId,
  validateLeaveGuildInput,
} from '../../../src/business/domain/social/guild-policy.js';

describe('constantes do ingresso', () => {
  test('quem ingressa vira member e o status ativo é ATIVO', () => {
    expect(GUILD_JOINER_ROLE).toBe('member');
    expect(GUILD_MEMBERSHIP_STATUS).toEqual({ ACTIVE: 'ATIVO', INACTIVE: 'INATIVO' });
  });
});

describe('isGuildFull', () => {
  test.each([
    [0, 20, false], [19, 20, false], [20, 20, true], [21, 20, true], [1, 1, true],
  ])('%p membros ativos, limite %p -> lotada: %p', (count, max, expected) => {
    expect(isGuildFull(count, max)).toBe(expected);
  });
});

describe('parseGuildId', () => {
  test('aceita inteiro positivo e rejeita o resto com erro no campo id', () => {
    expect(parseGuildId('15')).toEqual({ value: 15, errors: null });
    for (const bad of ['abc', '0', '-1', '1.5', '', undefined, null]) {
      expect(parseGuildId(bad)).toEqual({ value: null, errors: { id: GUILD_MESSAGES.GUILD_ID_INVALID } });
    }
  });
});

describe('validateLeaveGuildInput', () => {
  test('sem newAdminId é válido', () => {
    expect(validateLeaveGuildInput({ guildId: '5' }, 1)).toEqual({ value: { guildId: 5, newAdminId: null }, errors: null });
  });

  test('newAdminId numérico em texto é normalizado', () => {
    expect(validateLeaveGuildInput({ guildId: 5, newAdminId: '42' }, 1).value).toEqual({ guildId: 5, newAdminId: 42 });
  });

  test('guildId inválido -> erro em id', () => {
    expect(validateLeaveGuildInput({ guildId: 'x' }, 1).errors).toEqual({ id: GUILD_MESSAGES.GUILD_ID_INVALID });
  });

  test.each(['abc', 0, -3, 1.5, {}])('newAdminId inválido (%p) -> erro em newAdminId', (newAdminId) => {
    expect(validateLeaveGuildInput({ guildId: 5, newAdminId }, 1).errors).toEqual({
      newAdminId: GUILD_MESSAGES.NEW_ADMIN_INVALID,
    });
  });

  test('newAdminId igual ao próprio usuário -> erro', () => {
    expect(validateLeaveGuildInput({ guildId: 5, newAdminId: 7 }, 7).errors).toEqual({
      newAdminId: GUILD_MESSAGES.NEW_ADMIN_SELF,
    });
  });

  test('payload ausente não quebra', () => {
    expect(validateLeaveGuildInput(undefined, 1).errors).toEqual({ id: GUILD_MESSAGES.GUILD_ID_INVALID });
  });
});

describe('decideAdminLeave', () => {
  test('sem outros membros -> bloqueia (admin único), mesmo com newAdminId', () => {
    expect(decideAdminLeave({ otherMemberIds: [], newAdminId: null })).toBe(ADMIN_LEAVE_DECISION.BLOCK_SOLE_ADMIN);
    expect(decideAdminLeave({ otherMemberIds: [], newAdminId: 9 })).toBe(ADMIN_LEAVE_DECISION.BLOCK_SOLE_ADMIN);
  });

  test('com outros membros e sem newAdminId -> exige escolha', () => {
    expect(decideAdminLeave({ otherMemberIds: [2, 3], newAdminId: null })).toBe(ADMIN_LEAVE_DECISION.REQUIRE_NEW_ADMIN);
    expect(decideAdminLeave({ otherMemberIds: [2, 3], newAdminId: undefined })).toBe(ADMIN_LEAVE_DECISION.REQUIRE_NEW_ADMIN);
  });

  test('newAdminId fora da guilda -> inválido', () => {
    expect(decideAdminLeave({ otherMemberIds: [2, 3], newAdminId: 99 })).toBe(ADMIN_LEAVE_DECISION.INVALID_NEW_ADMIN);
  });

  test('newAdminId entre os demais membros -> transferência', () => {
    expect(decideAdminLeave({ otherMemberIds: [2, 3], newAdminId: 3 })).toBe(ADMIN_LEAVE_DECISION.TRANSFER);
  });
});
