import Button from '@/components/Button/Button';
import FolderCard from '@/components/FolderCard/FolderCard';
import Skeleton from '@/components/Skeleton/Skeleton';
import Tag from '@/components/Tag/Tag';
import styles from './GuildCard.module.css';

function memberLabel(count) {
  return `${count} ${count === 1 ? 'membro' : 'membros'}`;
}

/**
 * Card de guilda em Explorar (58:653): nome, categoria, membros e "Abrir guilda".
 * TODO(api): mostrar "Entrar na guilda" quando a listagem informar `isMember` e
 * existir POST /api/v1/guilds/:id/members. O administrador só aparece se vier da API.
 */
export default function GuildCard({ guild }) {
  const titleId = `guilda-${guild.id}-nome`;

  return (
    <FolderCard className={styles.card} role="group" aria-labelledby={titleId}>
      <h2 id={titleId} className={styles.name}>{guild.name}</h2>
      <div className={styles.meta}>
        {guild.category && <Tag tone="info">{guild.category}</Tag>}
        <span>{memberLabel(guild.memberCount)}</span>
      </div>
      {guild.admin && <p className={styles.admin}>Administrador: {guild.admin}</p>}
      <Button href={`/guilds/${encodeURIComponent(guild.id)}`} variant="secondary" block aria-label={`Abrir guilda ${guild.name}`}>
        Abrir guilda
      </Button>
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
