'use client';

import { useEffect, useState } from 'react';
import Button from '@/components/Button/Button';
import EmptyState from '@/components/EmptyState/EmptyState';
import { ApiError, listCompletedQuests } from '@/components/NovaQuest/api';

const FORMATO_DATA = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});

export default function Page() {
  const [quests, setQuests] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState('');
  const [periodo, setPeriodo] = useState('todos');
  const [perfil, setPerfil] = useState(null);
  const [perfilCarregado, setPerfilCarregado] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const usuario = params.get('usuario');
    if (usuario && /^\d+$/.test(usuario) && Number(usuario) > 0) {
      setPerfil({ id: usuario, nome: params.get('nome') || 'Usuário' });
    }
    setPerfilCarregado(true);
  }, []);

  const agora = new Date();
  const inicioPeriodo = new Date(agora);
  inicioPeriodo.setHours(0, 0, 0, 0);
  if (periodo === 'semanal') {
    inicioPeriodo.setDate(inicioPeriodo.getDate() - ((inicioPeriodo.getDay() + 6) % 7));
  } else if (periodo === 'mensal') {
    inicioPeriodo.setDate(1);
  }
  const questsFiltradas = periodo === 'todos' ? quests : quests.filter((quest) => new Date(quest.completedAt) >= inicioPeriodo);

  useEffect(() => {
    if (!perfilCarregado) return;
    listCompletedQuests(perfil?.id)
      .then(setQuests)
      .catch((error) => setErro(error instanceof ApiError && error.status === 401
        ? 'Sua sessão expirou. Faça login novamente.'
        : 'Não foi possível carregar suas quests concluídas. Tente novamente.'))
      .finally(() => setCarregando(false));
  }, [perfil, perfilCarregado]);

  return (
    <section style={{ maxWidth: 960, margin: '0 auto', padding: '32px 24px' }}>
      <header style={{ marginBottom: 24 }}>
        <h1>{perfil ? `Progresso de ${perfil.nome}` : 'Meu Progresso'}</h1>
        <p>{perfil ? 'Quests concluídas por este usuário, da mais recente para a mais antiga.' : 'Quests concluídas por você, da mais recente para a mais antiga.'}</p>
        <label htmlFor="progresso-periodo">Período</label>{' '}
        <select id="progresso-periodo" value={periodo} onChange={(event) => setPeriodo(event.target.value)}>
          <option value="todos">Todo o período</option>
          <option value="diario">Hoje</option>
          <option value="semanal">Esta semana</option>
          <option value="mensal">Este mês</option>
        </select>
      </header>
      {carregando ? (
        <div role="status" aria-label="Carregando suas quests" style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--color-muted, #666)' }}>
          <style>{'@keyframes progresso-spinner-spin { to { transform: rotate(360deg); } }'}</style>
          <span aria-hidden="true" style={{ width: 20, height: 20, border: '3px solid var(--color-line, #ddd)', borderTopColor: 'var(--color-primary, #555)', borderRadius: '50%', animation: 'progresso-spinner-spin 0.8s linear infinite' }} />

          <span>Carregando quests...</span>
        </div>
      ) : null}
      {!carregando && erro ? (
        <div role="alert"><p>{erro}</p><Button href="/login">Ir para o login</Button></div>
      ) : null}
      {!carregando && !erro && questsFiltradas.length === 0 ? (
        <EmptyState
          title={quests.length === 0 ? 'Nenhuma quest concluída ainda' : 'Nenhuma quest neste período'}
          description={quests.length === 0 ? (perfil ? 'Este usuário ainda não concluiu quests.' : 'As quests que você concluir aparecerão aqui.') : 'Escolha outro período para consultar o progresso.'}
        />
      ) : null}
      {!carregando && !erro && questsFiltradas.length > 0 ? (
        <ul style={{ display: 'grid', gap: 12, listStyle: 'none', margin: 0, padding: 0 }}>
          {questsFiltradas.map((quest) => (
            <li key={quest.id} style={{ border: '1px solid var(--border, #ddd)', borderRadius: 12, padding: 18 }}>
              <h2 style={{ margin: '0 0 8px' }}>{quest.title}</h2>
              <p style={{ margin: 0, color: 'var(--muted, #666)' }}>
                {quest.category?.name || 'Sem categoria'} · {quest.xpAwarded} XP
                {quest.isGuild ? ' · Guilda' : ''}
              </p>
              <p style={{ margin: '8px 0 0', fontSize: 14 }}>
                Concluída em {FORMATO_DATA.format(new Date(quest.completedAt))}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
