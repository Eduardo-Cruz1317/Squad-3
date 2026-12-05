import { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/Button/Button';
import FolderCard from '@/components/FolderCard/FolderCard';
import Skeleton from '@/components/Skeleton/Skeleton';
import Tag from '@/components/Tag/Tag';
import { joinGuild } from '@/services/guilds';
import styles from './GuildCard.module.css';

function memberLabel(count) {
  return `${count} ${count === 1 ? 'membro' : 'membros'}`;
}

/**
 * Card de guilda em Explorar: membros ativos e ação de acordo com o vínculo atual.
 */
export default function GuildCard({ guild, onJoined, onUnauthorized }) {
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const titleId = `guilda-${guild.id}-nome`;

  async function handleJoin() {
    setJoining(true);
    setJoinError('');
    try {
      const membership = await joinGuild(guild.id);
      onJoined(guild.id, membership);
    } catch (error) {
      if (error.status === 401) {
        onUnauthorized();
        return;
      }
      setJoinError(error.message || 'Não foi possível entrar na guilda.');
    } finally {
      setJoining(false);
    }
  }

  return (
    <FolderCard className={styles.card} role="group" aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.name}>
        <Link href={`/guilds?guildId=${encodeURIComponent(guild.id)}`} className={styles.detailsLink}>
          {guild.name}
        </Link>
      </h2>
      <div className={styles.meta}>
        {guild.category && <Tag tone="info">{guild.category}</Tag>}
        <span>{memberLabel(guild.memberCount)}</span>
      </div>
      {guild.admin && <p className={styles.admin}>Administrador: {guild.admin}</p>}
      {guild.isMember ? (
        <Button href={`/guilds?guildId=${encodeURIComponent(guild.id)}`} variant="secondary" block aria-label={`Abrir guilda ${guild.name}`}>
          Abrir guilda
        </Button>
      ) : (
        <Button
          variant="primary"
          block
          loading={joining}
          onClick={handleJoin}
          aria-label={`Entrar na guilda ${guild.name}`}
        >
          {joining ? 'Entrando...' : 'Entrar na guilda'}
        </Button>
      )}
      {joinError && <p className={styles.joinError} role="alert">{joinError}</p>}
    </FolderCard>
  );
}

/** Card-esqueleto com a mesma grade e aba (frame 272:149). */
export function GuildCardSkeleton() {
  return (
    <FolderCard className={styles.card} aria-hidden="true">
      <Skeleton width="55%" height={20} />
      <div className={styles.meta}>
        <Skeleton width={56} height={22} />
        <Skeleton width={72} height={22} />
      </div>
      <Skeleton width="45%" height={14} />
      <Skeleton height={40} />
    </FolderCard>
  );
}
