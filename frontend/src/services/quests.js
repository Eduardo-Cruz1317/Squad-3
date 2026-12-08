// Quests da tela Início ("Minhas quests"), servidas pela API da Squad 2.
// Contrato: docs/squad-2-convencoes.md. As telas completas ficam em /quests e /quests/nova.
import { completeQuest as completeQuestApi } from '@/components/NovaQuest/api';
import { MODO_DEMONSTRACAO } from '@/components/NovaQuest/config';
import { apiGet } from './http';
import { mockResponse } from './mock-utils';

const LIMITE_INICIO = 5;
// Quest de guilda precisa da aprovação de um monitor antes de ser concluída.
const STATUS_POR_VALIDACAO = { aguardando: 'awaiting', rejeitada: 'rejected' };

const FORMATO_PRAZO = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  timeZone: 'America/Sao_Paulo',
});

function formatarPrazo(iso) {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? 'Prazo: —' : `Prazo: ${FORMATO_PRAZO.format(data).replace('.', '')}`;
}

// Quest da API -> formato da linha da Início.
function paraLinha(quest) {
  const partes = [quest.category?.name, `+${quest.xp} XP`];
  if (quest.isGuild) partes.push('Guilda');
  return {
    id: quest.id,
    title: quest.title,
    context: partes.filter(Boolean).join(' · '),
    deadline: formatarPrazo(quest.deadline),
    status: STATUS_POR_VALIDACAO[quest.validationStatus] ?? 'pending',
  };
}

/** Quests pendentes do usuário, por prazo (as mais próximas primeiro). */
export async function listQuests() {
  try {
    const { quests } = await apiGet('/api/v1/quests');
    return quests.slice(0, LIMITE_INICIO).map(paraLinha);
  } catch {
    // Sem sessão ou API fora do ar: a Início continua carregando as outras seções.
    return [];
  }
}

/** Conclui a quest (no modo demonstração, só simula). */
export async function completeQuest(id) {
  if (MODO_DEMONSTRACAO) return mockResponse({ id, status: 'completed', demo: true }, 300);
  const resultado = await completeQuestApi(id);
  return {
    id,
    status: 'completed',
    xpAwarded: resultado.xpAwarded,
    goldAwarded: resultado.goldAwarded,
    level: resultado.level,
  };
  // totalXp + level: a Início e o menu da conta atualizam o XP na hora, sem recarregar a página.
  return { id, status: 'completed', xpAwarded: resultado.xpAwarded, totalXp: resultado.totalXp, level: resultado.level };
}
