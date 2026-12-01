'use client';

import { useEffect, useState } from 'react';
import EmptyState from '@/components/EmptyState/EmptyState';
import PageHeader from '@/components/PageHeader/PageHeader';
import { getRanking } from '@/services/ranking';
import styles from './page.module.css';

export default function Page() {
  const [ranking, setRanking] = useState([]);
  const [status, setStatus] = useState('loading');

  useEffect(() => {
    let active = true;
    getRanking()
      .then((rows) => {
        if (!active) return;
        setRanking(rows);
        setStatus('ready');
      })
      .catch(() => {
        if (active) setStatus('error');
      });
    return () => { active = false; };
  }, []);

  return (
    <>
      <PageHeader title="Ranking" />
      <p className={styles.intro}>Classificação de todos os usuários pelo total de XP acumulado.</p>
      {status === 'loading' && (
        <div className={styles.loading} role="status" aria-label="Carregando classificação">
          <span className={styles.spinner} aria-hidden="true" />
          <span>Carregando classificação…</span>
        </div>
      )}
      {status === 'error' && (
        <EmptyState role="alert" title="Não foi possível carregar o ranking" description="Verifique sua conexão e tente novamente mais tarde." />
      )}
      {status === 'ready' && ranking.length === 0 && (
        <EmptyState title="Ainda não há usuários no ranking" description="Quando houver usuários, a classificação aparecerá aqui." />
      )}
      {status === 'ready' && ranking.length > 0 && (
        <section className={styles.card} aria-label="Classificação por XP">
          <ol className={styles.list}>
            {ranking.map((user, index) => (
              <li className={styles.row} key={user.id}>
                <span className={styles.position} aria-label={`${index + 1}º lugar`}>{index + 1}</span>
                <span className={styles.name}>{user.name}</span>
                <span className={styles.level}>Nível {user.level}</span>
                <strong className={styles.xp}>{user.totalXp.toLocaleString('pt-BR')} XP</strong>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  );
}
