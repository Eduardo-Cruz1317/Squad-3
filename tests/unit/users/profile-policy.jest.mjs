// Meu perfil — regras puras da edição (nome, e-mail, foto, senha) (Jest).
import { describe, test, expect } from '@jest/globals';
import {
  IMAGE_MAX_LENGTH, PROFILE_MESSAGES, isStrongPassword, parseProfileUpdate,
} from '../../../src/business/domain/users/profile-policy.js';

const FOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

describe('parseProfileUpdate', () => {
  test('só os campos enviados mudam; nome normalizado e e-mail em minúsculas', () => {
    expect(parseProfileUpdate({ name: '  Ana   Souza​ ' })).toEqual({ value: { name: 'Ana Souza' } });
    expect(parseProfileUpdate({ email: '  Ana@UFRB.edu.br ' })).toEqual({ value: { email: 'ana@ufrb.edu.br' } });
  });

  test('nada enviado (ou corpo inválido) -> erro de formulário', () => {
    for (const body of [{}, null, [], 'x', { foo: 1 }]) {
      expect(parseProfileUpdate(body)).toEqual({ errors: { form: PROFILE_MESSAGES.NOTHING } });
    }
  });

  test.each([[''], ['   '], [123], ['x'.repeat(121)]])('nome inválido (%p)', (name) => {
    expect(parseProfileUpdate({ name }).errors.name).toBe(PROFILE_MESSAGES.NAME);
  });

  test.each([['sem-arroba'], ['a@b'], [''], [null], [`${'a'.repeat(250)}@x.com`]])('e-mail inválido (%p)', (email) => {
    expect(parseProfileUpdate({ email }).errors.email).toBe(PROFILE_MESSAGES.EMAIL);
  });

  test('foto: data URL PNG/JPG/WEBP aceita; null remove', () => {
    expect(parseProfileUpdate({ image: FOTO }).value.image).toBe(FOTO);
    expect(parseProfileUpdate({ image: 'data:image/png;base64,iVBORw0KGgo=' }).value.image).toMatch(/^data:image\/png/);
    expect(parseProfileUpdate({ image: null })).toEqual({ value: { image: null } });
  });

  test.each([
    ['https://site.com/foto.jpg'],
    ['data:image/gif;base64,R0lGOD=='],
    ['data:image/svg+xml;base64,PHN2Zz4='],
    ['data:image/jpeg;base64,<script>'],
    [123],
  ])('foto recusada: %p', (image) => {
    expect(parseProfileUpdate({ image }).errors.image).toBe(PROFILE_MESSAGES.IMAGE_TYPE);
  });

  test('foto grande demais é recusada', () => {
    const grande = `data:image/jpeg;base64,${'A'.repeat(IMAGE_MAX_LENGTH)}`;
    expect(parseProfileUpdate({ image: grande }).errors.image).toBe(PROFILE_MESSAGES.IMAGE_SIZE);
  });

  test('senha: exige a atual e uma nova forte e diferente', () => {
    expect(parseProfileUpdate({ currentPassword: 'Antiga@123', newPassword: 'NovaSenha@1' }))
      .toEqual({ value: { currentPassword: 'Antiga@123', newPassword: 'NovaSenha@1' } });
    expect(parseProfileUpdate({ newPassword: 'NovaSenha@1' }).errors.currentPassword).toBe(PROFILE_MESSAGES.CURRENT_PASSWORD);
    expect(parseProfileUpdate({ currentPassword: 'x', newPassword: 'fraca' }).errors.newPassword).toBe(PROFILE_MESSAGES.NEW_PASSWORD);
    expect(parseProfileUpdate({ currentPassword: 'Igual@123', newPassword: 'Igual@123' }).errors.newPassword).toBe(PROFILE_MESSAGES.SAME_PASSWORD);
    expect(parseProfileUpdate({ currentPassword: 'Antiga@123' }).errors.newPassword).toBe(PROFILE_MESSAGES.NEW_PASSWORD);
  });

  test('vários erros de uma vez, por campo', () => {
    const { errors } = parseProfileUpdate({ name: '', email: 'x', image: 'y' });
    expect(Object.keys(errors).sort()).toEqual(['email', 'image', 'name']);
  });
});

describe('isStrongPassword (mesmos requisitos do cadastro)', () => {
  test.each([
    ['Senha@123', true], ['senha@123', false], ['SENHA@123', false], ['Senha@abc', false],
    ['Senha1234', false], ['S@1a', false], [`Aa1@${'x'.repeat(260)}`, false], [null, false],
  ])('%p -> %p', (password, expected) => {
    expect(isStrongPassword(password)).toBe(expected);
  });
});
