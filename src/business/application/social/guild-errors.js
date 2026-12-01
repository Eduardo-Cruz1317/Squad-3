// Erros de guilda que não existem em src/shared/errors.js (arquivo compartilhado entre squads).
// Como os demais, carregam só `code`; a Camada 1 traduz código -> status HTTP.
import { AppError } from '../../../shared/errors.js';
import { GUILD_ERROR_CODES, GUILD_MESSAGES } from '../../domain/social/guild-policy.js';

/** Guilda inexistente ou inativa (404). */
export class GuildNotFoundError extends AppError {
  constructor(message = GUILD_MESSAGES.GUILD_NOT_FOUND) {
    super(GUILD_ERROR_CODES.GUILD_NOT_FOUND, message);
  }
}

/** Usuário autenticado, mas sem vínculo ativo com a guilda (403). */
export class GuildForbiddenError extends AppError {
  constructor(message = GUILD_MESSAGES.NOT_GUILD_MEMBER) {
    super(GUILD_ERROR_CODES.NOT_GUILD_MEMBER, message);
  }
}
