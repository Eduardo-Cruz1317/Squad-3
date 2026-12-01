'use client';

// Squad 2 — fila do monitor: quests aguardando validação. Layout do Figma "Guilda — Validar
// comprovantes" (63:520): cartão por envio, motivo (obrigatório ao recusar), Recusar e Aprovar.
// Só depois de aprovada a quest pode ser concluída pelo estudante.
import { useCallback, useEffect, useState } from 'react';
import Button from '@/components/Button/Button';
import EmptyState from '@/components/EmptyState/EmptyState';
import { ApiError, decideValidation, listPendingValidations } from '@/components/NovaQuest/api';
import { DIFICULDADES } from '@/components/NovaQuest/config';
import styles from './ValidarQuests.module.css';

const FORMATO_PRAZO = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});
const RELATIVO = new Intl.RelativeTimeFormat('pt-BR', { numeric: 'auto' });

function formatarPrazo(iso) {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? '—' : FORMATO_PRAZO.format(data);
}

// "há 2 horas", "ontem"...
function haQuantoTempo(iso) {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return '';
  const minutos = Math.round((data.getTime() - Date.now()) / 60000);
  if (Math.abs(minutos) < 60) return RELATIVO.format(minutos, 'minute');
  const horas = Math.round(minutos / 60);
  if (Math.abs(horas) < 24) return RELATIVO.format(horas, 'hour');
  return RELATIVO.format(Math.round(horas / 24), 'day');
}

function iniciais(nome = '') {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] || '') + (partes.length > 1 ? partes[partes.length - 1][0] : '')).toUpperCase() || '?';
}

const CheckIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
       strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    <path d="m5 12 5 5 9-10" />
  </svg>
);

function CartaoValidacao({ quest, onDecidida }) {
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState('');
  const [erro, setErro] = useState('');
  const [decisao, setDecisao] = useState('');
  const idMotivo = `motivo-${quest.id}`;

  async function decidir(tipo) {
    setErro('');
    if (tipo === 'rejeitada' && !motivo.trim()) {
      setErro('Informe o motivo para recusar.');
      document.getElementById(idMotivo)?.focus();
      return;
    }
    setEnviando(tipo);
    try {
      await decideValidation({ questId: quest.id, decisao: tipo, motivo: motivo.trim() || undefined });
      setDecisao(tipo);
      onDecidida(quest.id);
    } catch (e) {
      setErro(e instanceof ApiError && e.fields ? Object.values(e.fields)[0] : e.message || 'Não foi possível salvar a decisão.');
      // Outro monitor decidiu antes ou o prazo venceu: o cartão sai da fila.
      if (e instanceof ApiError && e.status === 409) onDecidida(quest.id);
    } finally {
      setEnviando('');
    }
  }

  return (
    <li className={styles.card}>
      <div className={styles.cardHead}>
        <span className={styles.avatar} aria-hidden="true">{iniciais(quest.owner?.name)}</span>
        <div className={styles.who}>
          <strong>{quest.owner?.name || 'Estudante'}</strong>
          <span>{quest.title} · {haQuantoTempo(quest.createdAt)}</span>
        </div>
        <span className={`${styles.tag} ${decisao === 'aprovada' ? styles.tagOk : decisao === 'rejeitada' ? styles.tagNo : styles.tagWait}`}>
          {decisao === 'aprovada' ? 'Aprovada' : decisao === 'rejeitada' ? 'Recusada' : 'Aguardando validação'}
        </span>
      </div>

      <div className={styles.chips}>
        <span className={styles.chip}>{quest.category?.name || 'Sem categoria'}</span>
        {quest.isGuild && <span className={styles.chip}>Guilda</span>}
        {quest.difficulty && <span className={styles.chip}>{DIFICULDADES[quest.difficulty] || quest.difficulty}</span>}
        <span className={styles.chip}>+{quest.xp} XP</span>
        {quest.durationHours ? <span className={styles.chip}>{quest.durationHours} h</span> : null}
        <span className={styles.chip}>Prazo: {formatarPrazo(quest.deadline)}</span>
      </div>

      {quest.description && <p className={styles.desc}>{quest.description}</p>}

      {decisao ? (
        <p className={styles.ok} role="status">
          {decisao === 'aprovada'
            ? 'Quest aprovada. O estudante já pode concluí-la.'
            : 'Quest recusada. O estudante verá o motivo.'}
        </p>
      ) : (
        <div className={styles.actions}>
          <label htmlFor={idMotivo} className="visually-hidden">Motivo da decisão sobre {quest.title}</label>
          <input
            id={idMotivo}
            className={styles.reason}
            placeholder="Motivo (obrigatório ao recusar)"
            maxLength={500}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            disabled={Boolean(enviando)}
          />
          <button
            type="button"
            className={styles.reject}
            onClick={() => decidir('rejeitada')}
            disabled={Boolean(enviando)}
          >
            {enviando === 'rejeitada' ? 'Recusando...' : 'Recusar'}
          </button>
          <Button icon={<CheckIcon />} loading={enviando === 'aprovada'} disabled={Boolean(enviando)} onClick={() => decidir('aprovada')}>
            {enviando === 'aprovada' ? 'Aprovando...' : 'Aprovar'}
          </Button>
        </div>
      )}
      {erro && <p className={styles.error} role="alert">{erro}</p>}
    </li>
  );
}

export default function ValidarQuests() {
  const [quests, setQuests] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [falha, setFalha] = useState('');
  const [acesso, setAcesso] = useState('ok'); // ok | sem-sessao | sem-permissao

  const carregar = useCallback(() => {
    setCarregando(true);
    setFalha('');
    listPendingValidations()
      .then((fila) => { setQuests(fila); setAcesso('ok'); })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) setAcesso('sem-sessao');
        else if (e instanceof ApiError && e.status === 403) setAcesso('sem-permissao');
        else setFalha('Não foi possível carregar as quests para validar. Tente novamente.');
      })
      .finally(() => setCarregando(false));
  }, []);

  useEffect(() => { carregar(); }, [carregar]);

  // Mantém o cartão um instante para o monitor ver a confirmação.
  const remover = useCallback((id) => {
    setTimeout(() => setQuests((atual) => atual.filter((q) => q.id !== id)), 2500);
  }, []);

  return (
    <div className={styles.content}>
      <div className={styles.header}>
        <div className={styles.pageTitle}>
          <h1>Quests para validar</h1>
          <p>Aprove as quests de guilda dos estudantes para que possam ser concluídas.</p>
        </div>
        {acesso === 'ok' && !carregando && !falha && (
          <span className={`${styles.tag} ${styles.tagWait}`}>
            {quests.length} {quests.length === 1 ? 'pendente' : 'pendentes'}
          </span>
        )}
      </div>

      {acesso === 'sem-sessao' ? (
        <EmptyState title="Sessão expirada" description="Faça login para validar quests."
                    actions={<Button size="lg" href="/login">Ir para o login</Button>} />
      ) : acesso === 'sem-permissao' ? (
        <EmptyState title="Acesso restrito" description="Apenas monitores podem validar quests."
                    actions={<Button size="lg" href="/quests">Voltar para minhas quests</Button>} />
      ) : carregando ? (
        <p className={styles.loading} role="status">Carregando quests...</p>
      ) : falha ? (
        <EmptyState role="alert" title="Algo deu errado" description={falha}
                    actions={<Button size="lg" onClick={carregar}>Tentar novamente</Button>} />
      ) : quests.length === 0 ? (
        <EmptyState title="Nenhuma quest aguardando" description="Quando um estudante criar uma quest de guilda, ela aparece aqui para você validar." />
      ) : (
        <ul className={styles.list}>
          {quests.map((q) => <CartaoValidacao key={q.id} quest={q} onDecidida={remover} />)}
        </ul>
      )}
    </div>
  );
}
