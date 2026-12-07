import { describe, test, expect } from '@jest/globals';
import {
  FEED_MESSAGES,
  POST_CONTENT_MAX_LENGTH,
  normalizePostContent,
  parseSince,
  validatePostContent,
} from '../../../src/business/domain/social/feed-policy.js';

describe('Política do feed', () => {
  describe('parseSince', () => {
    test.each([undefined, null, ''])('trata parâmetro ausente (%p) como sem cursor', (raw) => {
      expect(parseSince(raw)).toEqual({ value: null, error: null });
    });

    test('normaliza para UTC timestamps que incluem fuso horário', () => {
      expect(parseSince(' 2026-11-30T09:00:00-03:00 ')).toEqual({
        value: '2026-11-30T12:00:00.000Z',
        error: null,
      });
    });

    test.each([
      '2026-11-30',
      '2026-11-30T12:00:00',
      '2026-13-40T99:00:00Z',
      1764504000000,
    ])('rejeita timestamp sem formato/fuso válido (%p)', (raw) => {
      expect(parseSince(raw)).toEqual({ value: null, error: FEED_MESSAGES.SINCE_INVALID });
    });
  });

  describe('conteúdo da publicação', () => {
    test('normaliza Unicode em NFC, remove espaços externos e mantém quebras internas', () => {
      expect(normalizePostContent('  cafe\u0301\ncom leite  ')).toBe('café\ncom leite');
    });

    test('exige conteúdo após trim e conta code points no limite', () => {
      expect(validatePostContent('   ')).toBe(FEED_MESSAGES.CONTENT_REQUIRED);
      expect(validatePostContent('📚'.repeat(POST_CONTENT_MAX_LENGTH))).toBeNull();
      expect(validatePostContent('📚'.repeat(POST_CONTENT_MAX_LENGTH + 1))).toBe(FEED_MESSAGES.CONTENT_TOO_LONG);
    });

    test('rejeita conteúdo que não é texto', () => {
      expect(normalizePostContent(42)).toBe('');
      expect(validatePostContent(42)).toBe(FEED_MESSAGES.CONTENT_REQUIRED);
    });
  });
});
