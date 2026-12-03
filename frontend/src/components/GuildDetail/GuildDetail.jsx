'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Avatar from '@/components/Avatar/Avatar';
import Button from '@/components/Button/Button';
import EmptyState from '@/components/EmptyState/EmptyState';
import Tag from '@/components/Tag/Tag';
import { AlertCircleIcon } from '@/components/icons';
import { formatRelativeTime } from '@/lib/relativeTime';
import { clearSession } from '@/services/auth';
import { getGuildDetails, joinGuild } from '@/services/guilds';
import { initialsFromName } from '@/services/user';
import styles from './GuildDetail.module.css';

function memberLabel(count) {
  const formattedCount = new Intl.NumberFormat('pt-BR').format(count);
  return `${formattedCount} ${count === 1 ? 'membro' : 'membros'}`;
}

function getGuildIdFromLocation() {
  const queryGuildId = new URLSearchParams(window.location.search).get('guildId');
  if (queryGuildId !== null) return queryGuildId;

  try {
    return decodeURIComponent(window.location.pathname.split('/').filter(Boolean).pop() ?? '');
  } catch {
    return '';
  }
}

export default function GuildDetail({ guildId: requestedGuildId }) {
  const router = useRouter();
  const [guildId, setGuildId] = useState('');
  const [guild, setGuild] = useState(null);
  const [status, setStatus] = useState('loading');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const id = requestedGuildId ?? getGuildIdFromLocation();
    setGuildId(id);
    if (!/^[1-9]\d*$/.test(id)) {
      setStatus('not-found');
      return undefined;
    }

    let active = true;
    setStatus('loading');
    getGuildDetails(id)
      .then((details) => {
        if (!active) return;
        setGuild(details);
        setStatus('ready');
      })
      .catch((error) => {
        if (!active) return;
        if (error.status === 401) {
          clearSession();
          router.replace('/login');
          return;
        }
        setStatus(error.status === 404 ? 'not-found' : 'error');
      });

    return () => {
      active = false;
    };
  }, [requestedGuildId, retry, router]);

  async function handleJoin() {
    setJoining(true);
    setJoinError('');
    try {
      await joinGuild(guildId);
      setGuild(await getGuildDetails(guildId));
    } catch (error) {
      if (error.status === 401) {
        clearSession();
        router.replace('/login');
      } else if (error.status === 404) {
        setStatus('not-found');
      } else {
        setJoinError(error.message || 'Não foi possível entrar na guilda. Tente novamente.');
      }
    } finally {
      setJoining(false);
    }
  }

  if (status === 'loading') {
    return (
      <p className={styles.loading} role="status" aria-busy="true">
        Carregando detalhes da guilda...
      </p>
    );
  }

  if (status === 'not-found') {
    return (
      <EmptyState
        role="alert"
        icon={<AlertCircleIcon />}
        title="Guilda não encontrada ou encerrada"
        description="Ela pode ter sido encerrada ou o link não é mais válido."
        actions={<Button size="lg" href="/guilds">Voltar para Guildas</Button>}
      />
    );
  }

  if (status === 'error') {
    return (
      <EmptyState
        role="alert"
        icon={<AlertCircleIcon />}
        title="Não foi possível carregar esta guilda"
        description="Verifique sua conexão e tente novamente."
        actions={(
          <>
            <Button size="lg" variant="secondary" href="/guilds">Voltar para Guildas</Button>
            <Button size="lg" onClick={() => setRetry((value) => value + 1)}>Tentar novamente</Button>
          </>
        )}
      />
    );
  }

  return (
    <div className={styles.page}>
      <Button href="/guilds" variant="secondary" className={styles.back}>
        Voltar para Guildas
      </Button>

      <section className={styles.hero} aria-labelledby="guild-detail-title">
        <div className={styles.categoryRow}>
          <p className={styles.eyebrow}>Guilda de estudos</p>
          {guild.categoryName && <Tag tone="info">{guild.categoryName}</Tag>}
        </div>
        <h1 id="guild-detail-title" className={styles.title}>{guild.name}</h1>
        <p className={styles.description}>
          {guild.description || 'Esta guilda ainda não tem uma descrição.'}
        </p>
        <div className={styles.memberCount} aria-label={`Total de ${memberLabel(guild.memberCount)}`}>
          <span className={styles.memberNumber}>{new Intl.NumberFormat('pt-BR').format(guild.memberCount)}</span>
          <span>{guild.memberCount === 1 ? 'membro' : 'membros'}</span>
        </div>
      </section>

      <section className={styles.publications} aria-labelledby="guild-publications-title">
        <div className={styles.publicationsHeader}>
          <div>
            <p className={styles.eyebrow}>Comunidade</p>
            <h2 id="guild-publications-title" className={styles.sectionTitle}>Publicações</h2>
          </div>
          {guild.isMember && <Tag tone="success">Você participa</Tag>}
        </div>

        {guild.isMember ? (
          guild.publications.length === 0 ? (
            <p className={styles.emptyPublications} role="status">
              Ainda não há publicações nesta guilda.
            </p>
          ) : (
            <ul className={styles.postList} aria-label="Publicações da guilda">
              {guild.publications.map((publication) => (
                <li key={publication.id}>
                  <article className={styles.post}>
                    <header className={styles.postHeader}>
                      <Avatar
                        initials={initialsFromName(publication.author.name)}
                        size="md"
                        tone="primary"
                        label={publication.author.name}
                      />
                      <div className={styles.author}>
                        <p className={styles.authorName}>{publication.author.name}</p>
                        <time className={styles.postTime} dateTime={publication.createdAt}>
                          {formatRelativeTime(publication.createdAt)}
                        </time>
                      </div>
                    </header>
                    <p className={styles.postContent}>{publication.content}</p>
                  </article>
                </li>
              ))}
            </ul>
          )
        ) : (
          <div className={styles.locked} role="status">
            <svg className={styles.lockIcon} viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <rect x="4" y="10" width="16" height="11" rx="2" />
              <path d="M8 10V7a4 4 0 0 1 8 0v3" />
            </svg>
            <h3 className={styles.lockedTitle}>Entre no grupo para ver</h3>
            <p className={styles.lockedDescription}>
              As publicações são exclusivas para quem participa desta guilda.
            </p>
            {joinError && <p className={styles.joinError} role="alert">{joinError}</p>}
            <Button loading={joining} onClick={handleJoin}>
              {joining ? 'Entrando...' : 'Entrar na guilda'}
            </Button>
          </div>
        )}
      </section>
    </div>
  );
}
