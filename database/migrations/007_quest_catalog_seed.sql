-- =====================================================================
-- CAMADA 4 — DADOS | Squad 2 (Quests) | Supabase (PostgreSQL)
-- 007_quest_catalog_seed.sql: catálogo inicial de categorias e modelos de quest.
-- Idempotente (ON CONFLICT DO NOTHING): reaplicar não duplica nem sobrescreve.
--
-- VALORES PROVISÓRIOS: títulos, dificuldades e XP são sugestões até o PO validar.
-- Para alterar depois, use uma NOVA migration (UPDATE quest_templates ... WHERE code = '...').
-- Fonte original em database/migrations; espelhado em
-- supabase/migrations/20261130000100_quest_catalog_seed.sql.
-- =====================================================================

INSERT INTO public.quest_categories (name) VALUES
  ('Prova'),
  ('Lista'),
  ('Seminário'),
  ('Apresentação'),
  ('Evento'),
  ('Horas Complementares'),
  ('Hábito')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.quest_templates (code, title, description, category_id, difficulty, default_xp)
SELECT v.code, v.title, v.description, c.id, v.difficulty, v.default_xp
FROM (VALUES
  ('PROVA_ESTUDO',                   'Estudar para prova',             'Organize e conclua os estudos para uma prova.',                       'Prova',                'dificil', 50),
  ('LISTA_EXERC',                    'Resolver lista de exercícios',   'Resolva uma lista de exercícios da disciplina.',                      'Lista',                'media',   25),
  ('SEMINARIO_PREPARAR',             'Preparar seminário',             'Pesquise e prepare o material de um seminário.',                      'Seminário',            'dificil', 40),
  ('APRESENTACAO_ENSAIAR',           'Ensaiar apresentação',           'Ensaie uma apresentação antes da data marcada.',                      'Apresentação',         'media',   30),
  ('EVENTO_PARTICIPAR',              'Participar de evento acadêmico', 'Participe de um evento acadêmico (palestra, semana, oficina).',      'Evento',               'facil',   15),
  ('HORAS_COMPLEMENTARES_REGISTRAR', 'Registrar horas complementares', 'Registre atividades que contam como horas complementares.',          'Horas Complementares', 'media',   20),
  ('HABITO_ESTUDO_DIARIO',           'Estudar 1 hora por dia',         'Mantenha o hábito de estudar uma hora por dia.',                      'Hábito',               'facil',   10)
) AS v (code, title, description, category_name, difficulty, default_xp)
JOIN public.quest_categories c ON c.name = v.category_name
ON CONFLICT (code) DO NOTHING;
