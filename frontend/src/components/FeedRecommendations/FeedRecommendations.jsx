import Link from 'next/link';
import Avatar from '@/components/Avatar/Avatar';
import Button from '@/components/Button/Button';
import styles from './FeedRecommendations.module.css';

function memberLabel(count) {
  return `${count} ${count === 1 ? 'membro' : 'membros'}`;
}

/**
 * Feed vazio (usuário novo, Cenário 2): sugestões de "Pessoas para seguir" e "Guildas em alta".
 * O botão de seguir fica para a entrega do fluxo de seguir/deixar de seguir.
 */
export default function FeedRecommendations({ recommendations }) {
  const { users = [], guilds = [] } = recommendations ?? {};

  return (
    <div className={styles.wrapper}>
      <p className={styles.intro}>
        Seu feed ainda está vazio. Publique seu progresso, encontre colegas ou entre em uma guilda
        para acompanhar as novidades por aqui.
      </p>

      <section className={styles.card} aria-labelledby="pessoas-para-seguir-titulo">
        <h3 id="pessoas-para-seguir-titulo" className={styles.title}>Pessoas para seguir</h3>
        {users.length === 0 ? (
          <p className={styles.empty}>Nenhuma sugestão de pessoa no momento.</p>
        ) : (
          <ul className={styles.list} role="list">
            {users.map((user) => (
              <li key={user.id} className={styles.row}>
                <Avatar initials={user.initials} tone={user.tone} size="md" />
                <span className={styles.name}>{user.name}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={styles.card} aria-labelledby="guildas-em-alta-titulo">
        <h3 id="guildas-em-alta-titulo" className={styles.title}>Guildas em alta</h3>
        {guilds.length === 0 ? (
          <p className={styles.empty}>Nenhuma guilda disponível no momento.</p>
        ) : (
          <ul className={styles.list} role="list">
            {guilds.map((guild) => (
              <li key={guild.id}>
                <Link href={`/guilds?guildId=${encodeURIComponent(guild.id)}`} className={styles.guildLink}>
                  <span className={styles.name}>{guild.name}</span>
                  <span className={styles.meta}>
                    {[guild.category, memberLabel(guild.memberCount)].filter(Boolean).join(' · ')}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Button href="/guilds" variant="secondary" className={styles.action}>Explorar guildas</Button>
      </section>
    </div>
  );
}
