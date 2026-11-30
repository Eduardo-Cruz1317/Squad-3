// CAMADA 2 — Negócio / subcamada Aplicação | Squad 2 (Quests)
// Catálogo de modelos de quest (somente leitura).
import * as defaultTemplates from '../../../persistence/repositories/quests/modelos.repository.js';

export function createModeloService({ templates = defaultTemplates } = {}) {
  /** Modelos ativos para o estudante escolher ao criar uma quest. */
  async function listActiveModels() {
    return templates.listActive();
  }
  return { listActiveModels };
}

export const listActiveModels = createModeloService().listActiveModels;
