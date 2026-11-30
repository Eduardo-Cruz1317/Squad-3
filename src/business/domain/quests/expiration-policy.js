// CAMADA 2 — Negócio / subcamada Domínio | Squad 2 (Quests)
// Estados em que uma quest pode ser concluída ou expirar. Sem I/O.

/** Só quest pendente pode ser concluída (o prazo é conferido pelo banco, com now()). */
export const COMPLETABLE_STATUSES = Object.freeze(['pendente']);

/** Só quest pendente passa a expirada quando o prazo vence. */
export const EXPIRABLE_STATUSES = Object.freeze(['pendente']);
