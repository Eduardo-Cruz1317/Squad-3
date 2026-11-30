'use client';

import { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/Button/Button';
import Tag from '@/components/Tag/Tag';
import { ClockSmallIcon, PlusIcon } from '@/components/icons';
import { completeQuest } from '@/services/quests';
import styles from './QuestList.module.css';

// Estados das quests da Squad 2 (docs/squad-2-convencoes.md): pendente, aguardando validação do monitor,
// recusada pelo monitor e concluída. Só a pendente (já validada) tem o botão Concluir.
const STATUS = {
  pending: { label: 'Pendente', tone: 'info', action: 'Concluir' },
  awaiting: { label: 'Aguardando validação', tone: 'gold', action: null },
  rejected: { label: 'Recusada', tone: 'error', action: null },
  completed: { label: 'Concluída', tone: 'sky', action: null },
};

function QuestRow({ quest, onChange }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const status = STATUS[quest.status] ?? STATUS.pending;

  async function handleAction() {
    setBusy(true);
    setMessage('');
    try {
      const result = await completeQuest(quest.id);
      onChange({ ...quest, status: result.status }, result);
      setMessage(result.demo ? 'Modo demonstração: nada foi salvo.' : `+${result.xpAwarded} XP · Nível ${result.level}`);
    } catch (error) {
      // 409 (já concluída ou prazo vencido), 403 (validação pendente) ou falha de rede.
      setMessage(error.message || 'Não foi possível concluir a quest.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={styles.row}>
      <div className={styles.data}>
        <h3 className={styles.questTitle}>{quest.title}</h3>
        <p className={styles.info}>
          <span>{quest.context}</span>
          <span className={styles.deadline}>
            <ClockSmallIcon />
            {quest.deadline}
          </span>
        </p>
      </div>
      <Tag tone={status.tone} className={styles.status}>{status.label}</Tag>
      {status.action && (
        <button
          type="button"
          className={styles.action}
          onClick={handleAction}
          disabled={busy}
          aria-label={`${status.action}: ${quest.title}`}
        >
          {status.action}
        </button>
      )}
      {message && <span className={styles.info} role="status">{message}</span>}
    </li>
  );
}

/** "Minhas quests" (54:2 desktop / 54:54 mobile). */
export default function QuestList({ quests, onQuestChange }) {
  return (
    <section className={styles.card} aria-labelledby="minhas-quests-titulo">
      <div className={styles.header}>
        <h2 id="minhas-quests-titulo" className={styles.title}>Minhas quests</h2>
        <div className={styles.headerActions}>
          <Link href="/quests" className={styles.seeAll}>
            Ver todas<span className="visually-hidden"> as quests</span>
          </Link>
          <Button href="/quests/nova" icon={<PlusIcon />}>Nova quest</Button>
        </div>
      </div>
      {quests.length === 0 ? (
        <p className={styles.empty} role="status">Você não tem quests pendentes.</p>
      ) : (
        <ul className={styles.list} role="list">
          {quests.map((quest) => (
            <QuestRow key={quest.id} quest={quest} onChange={onQuestChange} />
          ))}
        </ul>
      )}
    </section>
  );
}
