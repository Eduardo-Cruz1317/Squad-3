// CAMADA 2 — Negócio / subcamada Aplicação | Squad 2 (Quests)
// Portas para serviços de outras squads. Na Sprint 1 são STUBS: o Squad 2 só invoca, dentro do fluxo,
// e a squad dona troca o corpo (ou a injeção no createQuestService) quando entregar o serviço real.
// Nunca acessar tabelas de outra squad a partir daqui.

/**
 * TODO(Squad 4): creditar Gold pela conclusão. Recebe o MESMO `tx` da conclusão: se lançar erro,
 * a conclusão inteira sofre rollback. Contrato: docs/squad-2-convencoes.md, seção 6.
 */
export async function creditGoldForQuest(_payload, _tx) {
  // sem efeito até o Squad 4 entregar o serviço
}

/** TODO(Squad 6): registrar atividade para a sequência (streak), no mesmo `tx` da conclusão. */
export async function registrarAtividade(_payload, _tx) {
  // sem efeito até o Squad 6 entregar o serviço
}

/**
 * TODO(Squad 3): consultar se o usuário é membro ativo da guilda.
 * Enquanto o serviço não existe, só em NODE_ENV 'development' ou 'test' aceita (para desenvolver e testar); em produção ou sem NODE_ENV NEGA,
 * para ninguém criar quest de guilda falsa com XP triplo.
 */
export async function isActiveMember(_userId, _guildId) {
  // Falha fechado: só libera em desenvolvimento e teste (NODE_ENV indefinido ou desconhecido nega).
  return ['development', 'test'].includes(process.env.NODE_ENV);
}
