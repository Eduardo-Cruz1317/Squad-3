// Erros específicos da Squad 2 (Quests). Ficam aqui, e não em src/shared/errors.js, para não
// colidir com as classes que outras squads acrescentam no arquivo compartilhado.
// Como os demais, carregam só `code`; a Camada 1 traduz código -> status HTTP.
import { AppError } from '../../../shared/errors.js';

/** Usuário autenticado, mas sem permissão para a operação (403). */
export class QuestForbiddenError extends AppError {
  constructor(message = 'Você não tem permissão para esta operação.', code = 'FORBIDDEN') {
    super(code, message);
  }
}

/** Quest ou modelo inexistente (404). */
export class QuestNotFoundError extends AppError {
  constructor(message = 'Recurso não encontrado.', code = 'NOT_FOUND') {
    super(code, message);
  }
}
