// Squad 2 — configuração da tela de quests.

// Modo demonstração: a tela funciona sem login e NÃO grava a quest no banco
// (só mostra o resultado). Para ligar ao login e gravar de verdade, troque para false.
export const MODO_DEMONSTRACAO = false;

export const HORAS_COMPLEMENTARES = 'Horas Complementares';

// Usados só no modo demonstração quando a API de modelos não responde (ex.: prévia sem banco).
// Valores provisórios do catálogo (database/migrations/007_quest_catalog_seed.sql).
export const MODELOS_EXEMPLO = [
  { id: 1, code: 'PROVA_ESTUDO', title: 'Estudar para prova', description: '', category: { id: 1, name: 'Prova' }, difficulty: 'dificil', xp: 50 },
  { id: 2, code: 'LISTA_EXERC', title: 'Fazer lista de exercícios', description: '', category: { id: 2, name: 'Lista' }, difficulty: 'media', xp: 25 },
  { id: 3, code: 'SEMINARIO_PREPARAR', title: 'Preparar seminário', description: '', category: { id: 3, name: 'Seminário' }, difficulty: 'dificil', xp: 40 },
  { id: 4, code: 'APRESENTACAO_ENSAIAR', title: 'Ensaiar apresentação', description: '', category: { id: 4, name: 'Apresentação' }, difficulty: 'media', xp: 30 },
  { id: 5, code: 'EVENTO_PARTICIPAR', title: 'Participar de evento', description: '', category: { id: 5, name: 'Evento' }, difficulty: 'facil', xp: 15 },
  { id: 6, code: 'HORAS_COMPLEMENTARES_REGISTRAR', title: 'Registrar horas complementares', description: '', category: { id: 6, name: 'Horas Complementares' }, difficulty: 'media', xp: 20 },
  { id: 7, code: 'HABITO_ESTUDO_DIARIO', title: 'Hábito de estudo diário', description: '', category: { id: 7, name: 'Hábito' }, difficulty: 'facil', xp: 10 },
];

export const DIFICULDADES = { facil: 'Fácil', media: 'Média', dificil: 'Difícil' };
