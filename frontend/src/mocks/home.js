// Fixtures da tela Início com os dados do Figma (frames 4:2 e 5:2).
// O feed ("Atividades recentes") já usa a API real: GET/POST /api/v1/feed (services/feed.js).

export const quests = [
  {
    id: 'q-lista-3',
    title: 'Lista 3 de Cálculo I',
    context: 'Guilda Cálculo I · +120 XP',
    deadline: 'Prazo: sexta, 06 nov',
    status: 'in_progress',
  },
  {
    id: 'q-resumo-cap-6',
    title: 'Resumo do capítulo 6 de Estruturas de Dados',
    context: 'Individual',
    deadline: 'Prazo: quinta, 05 nov',
    status: 'pending',
  },
  {
    id: 'q-estudar-2h',
    title: 'Estudar 2 h de Estruturas de Dados',
    context: 'Individual',
    deadline: 'Prazo: hoje, 18:00',
    status: 'in_progress',
  },
];
