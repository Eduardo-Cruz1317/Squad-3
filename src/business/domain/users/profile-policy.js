// CAMADA 2 — Negócio / subcamada Domínio | Meu perfil
// Regras puras da edição de perfil (nome, e-mail, foto e senha). Sem I/O.
//
// A foto é uma imagem pequena já reduzida no navegador (256×256) e guardada como data URL
// em users.image — a mesma coluna que o login com Google usa para a foto da conta.

export const NAME_MAX_LENGTH = 120;
export const EMAIL_MAX_LENGTH = 254;
export const PASSWORD_MAX_LENGTH = 256;
/** ~300 KB de texto: uma foto 256×256 em JPEG fica perto de 30 KB. */
export const IMAGE_MAX_LENGTH = 300_000;

export const PROFILE_MESSAGES = Object.freeze({
  NOTHING: 'Nenhuma alteração enviada.',
  NAME: `Informe seu nome (até ${NAME_MAX_LENGTH} caracteres).`,
  EMAIL: 'Informe um e-mail válido.',
  IMAGE_TYPE: 'A foto deve ser uma imagem PNG, JPG ou WEBP.',
  IMAGE_SIZE: 'A foto é grande demais. Escolha outra imagem.',
  CURRENT_PASSWORD: 'Informe sua senha atual.',
  NEW_PASSWORD: 'A nova senha deve ter 8 caracteres ou mais, letras maiúsculas e minúsculas, um número e um caractere especial.',
  SAME_PASSWORD: 'A nova senha deve ser diferente da atual.',
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IMAGE_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** NFC, sem caracteres de controle/invisíveis, espaços colapsados. */
export function normalizeName(raw) {
  if (typeof raw !== 'string') return '';
  return raw.normalize('NFC').replace(/[\p{Cf}\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Mesmos requisitos da tela de cadastro. */
export function isStrongPassword(password) {
  return typeof password === 'string'
    && password.length >= 8
    && password.length <= PASSWORD_MAX_LENGTH
    && /[a-z]/.test(password)
    && /[A-Z]/.test(password)
    && /\d/.test(password)
    && /[^A-Za-z0-9\s]/.test(password);
}

const has = (source, key) => Object.prototype.hasOwnProperty.call(source, key);

/**
 * Entrada: { name?, email?, image? (data URL ou null para remover), currentPassword?, newPassword? }.
 * Só os campos enviados mudam. Devolve { value } ou { errors } (por campo).
 */
export function parseProfileUpdate(payload) {
  const source = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  const errors = {};
  const value = {};

  if (has(source, 'name')) {
    const name = normalizeName(source.name);
    if (!name || Array.from(name).length > NAME_MAX_LENGTH) errors.name = PROFILE_MESSAGES.NAME;
    else value.name = name;
  }

  if (has(source, 'email')) {
    const email = typeof source.email === 'string' ? source.email.trim().toLowerCase() : '';
    if (!EMAIL_PATTERN.test(email) || email.length > EMAIL_MAX_LENGTH) errors.email = PROFILE_MESSAGES.EMAIL;
    else value.email = email;
  }

  if (has(source, 'image')) {
    if (source.image === null) value.image = null;
    else if (typeof source.image !== 'string' || !IMAGE_PATTERN.test(source.image)) errors.image = PROFILE_MESSAGES.IMAGE_TYPE;
    else if (source.image.length > IMAGE_MAX_LENGTH) errors.image = PROFILE_MESSAGES.IMAGE_SIZE;
    else value.image = source.image;
  }

  if (has(source, 'newPassword') || has(source, 'currentPassword')) {
    const { currentPassword, newPassword } = source;
    if (typeof currentPassword !== 'string' || !currentPassword || currentPassword.length > PASSWORD_MAX_LENGTH) {
      errors.currentPassword = PROFILE_MESSAGES.CURRENT_PASSWORD;
    }
    if (!isStrongPassword(newPassword)) errors.newPassword = PROFILE_MESSAGES.NEW_PASSWORD;
    else if (newPassword === currentPassword) errors.newPassword = PROFILE_MESSAGES.SAME_PASSWORD;
    if (!errors.currentPassword && !errors.newPassword) {
      value.currentPassword = currentPassword;
      value.newPassword = newPassword;
    }
  }

  if (Object.keys(errors).length) return { errors };
  if (!Object.keys(value).length) return { errors: { form: PROFILE_MESSAGES.NOTHING } };
  return { value };
}
