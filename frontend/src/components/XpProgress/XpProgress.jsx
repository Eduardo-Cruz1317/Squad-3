import styles from './XpProgress.module.css';

/**
 * Cartão com o nível e o XP acumulado retornados para a pessoa autenticada.
 */
export default function XpProgress({ progress }) {
  const { level, xp } = progress;

  return (
    <section className={styles.card} aria-labelledby="progresso-titulo">
      <div className={styles.level}>
        <h2 id="progresso-titulo" className={styles.levelTitle}>Nível {level}</h2>
        <p className={styles.levelHint}>Seu nível atual</p>
      </div>

      <div className={styles.bar}>
        <div className={styles.labels}>
          <span className={styles.label} id="xp-rotulo">XP acumulado</span>
          <span className={styles.value}>{xp} XP</span>
        </div>
      </div>
    </section>
  );
}
