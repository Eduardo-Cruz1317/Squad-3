'use client';

import { useState } from 'react';
import Avatar from '@/components/Avatar/Avatar';
import Button from '@/components/Button/Button';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { POST_MAX_LENGTH } from '@/services/feed';
import styles from './PostComposer.module.css';

const MAX_LENGTH = POST_MAX_LENGTH;
// O contador só aparece perto do limite, para não poluir o campo.
const COUNTER_FROM = MAX_LENGTH - 50;

/** Conta como a API (feed-policy): code points do texto em NFC, sem espaços nas pontas. */
function countChars(value) {
  return Array.from(value.normalize('NFC').trim()).length;
}

/** Mensagem da API quando ela explica o problema (400 texto inválido, 403 guilda sem vínculo). */
function publishErrorMessage(error) {
  if (error?.status === 400 || error?.status === 403) {
    return error.fields?.content ?? error.message ?? 'Não foi possível publicar. Tente novamente.';
  }
  return 'Não foi possível publicar. Tente novamente.';
}

/**
 * "Compor publicação" (4:60 desktop / 5:96 mobile). Publicar grava o post pela API
 * (POST /api/v1/feed/posts) e o coloca no topo do feed. No mobile o frame não mostra
 * o botão: ele aparece quando há texto digitado.
 */
export default function PostComposer({ user, onPublish }) {
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const isDesktop = useMediaQuery('(min-width: 768px)', true);
  const trimmed = text.trim();
  const length = countChars(text);
  const excess = length - MAX_LENGTH;
  const tooLong = excess > 0;
  const showCounter = length >= COUNTER_FROM;

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting || tooLong) return;
    if (!trimmed) {
      event.currentTarget.querySelector('input')?.focus();
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await onPublish(trimmed);
      setText('');
    } catch (publishError) {
      setError(publishErrorMessage(publishError));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className={styles.card} onSubmit={handleSubmit} data-has-text={trimmed ? 'true' : undefined}>
      <Avatar initials={user?.initials ?? ''} size="lg" className={styles.avatar} />
      <label htmlFor="nova-publicacao" className="visually-hidden">Escreva uma publicação para a turma</label>
      <input
        id="nova-publicacao"
        className={styles.field}
        type="text"
        value={text}
        autoComplete="off"
        placeholder={isDesktop ? 'Compartilhe seu progresso com a turma' : 'Compartilhe seu progresso'}
        onChange={(event) => setText(event.target.value)}
        disabled={submitting}
        aria-invalid={error || tooLong ? true : undefined}
        aria-describedby={[error && 'nova-publicacao-erro', showCounter && 'nova-publicacao-contador']
          .filter(Boolean).join(' ') || undefined}
      />
      {showCounter && (
        <p
          id="nova-publicacao-contador"
          className={tooLong ? `${styles.counter} ${styles.counterExceeded}` : styles.counter}
          aria-live="polite"
        >
          {tooLong
            ? `${length}/${MAX_LENGTH} — apague ${excess} ${excess === 1 ? 'caractere' : 'caracteres'} para publicar`
            : `${length}/${MAX_LENGTH} caracteres`}
        </p>
      )}
      <Button type="submit" className={styles.publish} loading={submitting} disabled={tooLong}>
        Publicar
      </Button>
      {error && (
        <p id="nova-publicacao-erro" className={styles.error} role="alert">{error}</p>
      )}
    </form>
  );
}
