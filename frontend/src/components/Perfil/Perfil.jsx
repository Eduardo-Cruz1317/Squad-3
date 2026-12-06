'use client';

// "Meu perfil": foto, dados do cadastro (nome e e-mail) e troca de senha.
// Tudo salva em PATCH /api/v1/users/me; os menus da conta atualizam na hora (SessionProvider.updateUser).
import { useEffect, useMemo, useRef, useState } from 'react';
import Button from '@/components/Button/Button';
import PageHeader from '@/components/PageHeader/PageHeader';
import { passwordRequirements } from '@/components/auth/RegisterScreen';
import { formatLevelSummary, useSession } from '@/components/session/SessionProvider';
import { photoFileError, resizePhoto } from '@/lib/profile-photo';
import { initialsFromName, updateProfile } from '@/services/user';
import styles from './Perfil.module.css';

const ROLE_LABEL = { monitor: 'Monitor', admin: 'Administrador' };

function formatDate(iso) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function Feedback({ state }) {
  if (!state?.text) return null;
  return (
    <p className={state.ok ? styles.ok : styles.error} role={state.ok ? 'status' : 'alert'}>
      {state.text}
    </p>
  );
}

function Field({ id, label, error, hint, children }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children}
      {hint && !error && <p className={styles.hint}>{hint}</p>}
      {error && <p id={`${id}-erro`} className={styles.fieldError}>{error}</p>}
    </div>
  );
}

/** Foto: escolher, ver a prévia, salvar ou remover. */
function PhotoCard({ user, onSaved, progress }) {
  const inputRef = useRef(null);
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState(null);
  const shown = preview || user.image;

  async function choose(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const error = photoFileError(file);
    if (error) {
      setState({ ok: false, text: error });
      return;
    }
    try {
      setState(null);
      setPreview(await resizePhoto(file));
    } catch (e) {
      setState({ ok: false, text: e.message });
    }
  }

  async function save(image) {
    setBusy(true);
    setState(null);
    try {
      onSaved(await updateProfile({ image }));
      setPreview('');
      setState({ ok: true, text: image ? 'Foto atualizada.' : 'Foto removida.' });
    } catch (e) {
      setState({ ok: false, text: e.fields?.image || e.message || 'Não foi possível salvar a foto.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`${styles.card} ${styles.identity}`} aria-labelledby="perfil-identidade">
      <div className={styles.photo}>
        {shown
          // eslint-disable-next-line @next/next/no-img-element -- data URL local/da API
          ? <img src={shown} alt={preview ? 'Prévia da nova foto' : `Foto de ${user.name}`} />
          : <span className={styles.initials} aria-hidden="true">{user.initials || initialsFromName(user.name)}</span>}
      </div>
      <h2 id="perfil-identidade" className={styles.name}>{user.name}</h2>
      <p className={styles.email}>{user.email}</p>
      <div className={styles.chips}>
        {progress && <span className={styles.chip}>{formatLevelSummary(progress)}</span>}
        {ROLE_LABEL[user.role] && <span className={`${styles.chip} ${styles.chipRole}`}>{ROLE_LABEL[user.role]}</span>}
      </div>
      {user.createdAt && <p className={styles.since}>Membro desde {formatDate(user.createdAt)}</p>}

      <div className={styles.photoActions}>
        {preview ? (
          <>
            <Button size="md" loading={busy} onClick={() => save(preview)}>Salvar foto</Button>
            <Button size="md" variant="secondary" disabled={busy} onClick={() => { setPreview(''); setState(null); }}>Cancelar</Button>
          </>
        ) : (
          <>
            <Button size="md" variant="secondary" disabled={busy} onClick={() => inputRef.current?.click()}>
              {user.image ? 'Trocar foto' : 'Adicionar foto'}
            </Button>
            {user.image && (
              <button type="button" className={styles.linkDanger} disabled={busy} onClick={() => save(null)}>Remover foto</button>
            )}
          </>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          onChange={choose}
        />
      </div>
      <p className={styles.hint}>PNG, JPG ou WEBP. A foto é cortada em quadrado.</p>
      <Feedback state={state} />
    </section>
  );
}

/** Dados do cadastro: nome e e-mail. */
function DataCard({ user, onSaved }) {
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState(null);

  // Atualiza o formulário quando os dados salvos mudam (ex.: depois de salvar).
  useEffect(() => { setName(user.name); setEmail(user.email); }, [user.name, user.email]);

  const changes = useMemo(() => {
    const next = {};
    if (name.trim() !== user.name) next.name = name;
    if (email.trim().toLowerCase() !== user.email) next.email = email;
    return next;
  }, [name, email, user.name, user.email]);
  const dirty = Object.keys(changes).length > 0;

  async function submit(event) {
    event.preventDefault();
    if (!dirty) return;
    setBusy(true);
    setErrors({});
    setState(null);
    try {
      onSaved(await updateProfile(changes));
      setState({ ok: true, text: 'Dados atualizados.' });
    } catch (e) {
      if (e.fields) setErrors(e.fields);
      setState({ ok: false, text: e.fields ? 'Corrija os campos destacados.' : e.message || 'Não foi possível salvar.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card} aria-labelledby="perfil-dados">
      <div className={styles.cardHead}>
        <h2 id="perfil-dados" className={styles.cardTitle}>Dados da conta</h2>
        <p className={styles.cardSub}>As informações que você colocou no cadastro.</p>
      </div>
      <form className={styles.form} onSubmit={submit} noValidate>
        <Field id="perfil-nome" label="Nome completo" error={errors.name}>
          <input
            id="perfil-nome"
            type="text"
            autoComplete="name"
            maxLength={120}
            value={name}
            aria-invalid={Boolean(errors.name)}
            aria-describedby={errors.name ? 'perfil-nome-erro' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field id="perfil-email" label="E-mail" error={errors.email} hint="Você usa este e-mail para entrar.">
          <input
            id="perfil-email"
            type="email"
            autoComplete="email"
            maxLength={254}
            value={email}
            aria-invalid={Boolean(errors.email)}
            aria-describedby={errors.email ? 'perfil-email-erro' : undefined}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Feedback state={state} />
        <div className={styles.actions}>
          <Button type="submit" size="md" loading={busy} disabled={!dirty}>Salvar alterações</Button>
          {dirty && (
            <Button size="md" variant="secondary" disabled={busy} onClick={() => { setName(user.name); setEmail(user.email); setErrors({}); setState(null); }}>
              Desfazer
            </Button>
          )}
        </div>
      </form>
    </section>
  );
}

/** Troca de senha (só para contas com senha; quem entra com o Google não tem). */
function PasswordCard({ user, onSaved }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState({});
  const [state, setState] = useState(null);
  const requirements = passwordRequirements(next);

  async function submit(event) {
    event.preventDefault();
    setErrors({});
    setState(null);
    const local = {};
    if (!current) local.currentPassword = 'Informe sua senha atual.';
    if (!requirements.every(([ok]) => ok)) local.newPassword = 'A nova senha não cumpre os requisitos.';
    else if (next !== confirm) local.confirm = 'As senhas não coincidem.';
    if (Object.keys(local).length) {
      setErrors(local);
      return;
    }
    setBusy(true);
    try {
      onSaved(await updateProfile({ currentPassword: current, newPassword: next }));
      setCurrent('');
      setNext('');
      setConfirm('');
      setState({ ok: true, text: 'Senha alterada. Os outros aparelhos conectados precisarão entrar de novo.' });
    } catch (e) {
      if (e.fields) setErrors(e.fields);
      setState({ ok: false, text: e.fields ? 'Corrija os campos destacados.' : e.message || 'Não foi possível alterar a senha.' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.card} aria-labelledby="perfil-senha">
      <div className={styles.cardHead}>
        <h2 id="perfil-senha" className={styles.cardTitle}>Senha</h2>
        <p className={styles.cardSub}>
          {user.hasPassword ? 'Troque a senha que você usa para entrar.' : 'Você entra com o Google, então não há senha para alterar aqui.'}
        </p>
      </div>
      {user.hasPassword && (
        <form className={styles.form} onSubmit={submit} noValidate>
          <Field id="senha-atual" label="Senha atual" error={errors.currentPassword}>
            <input id="senha-atual" type="password" autoComplete="current-password" maxLength={256} value={current}
                   aria-invalid={Boolean(errors.currentPassword)} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <div className={styles.pair}>
            <Field id="senha-nova" label="Nova senha" error={errors.newPassword}>
              <input id="senha-nova" type="password" autoComplete="new-password" maxLength={256} value={next}
                     aria-invalid={Boolean(errors.newPassword)} aria-describedby="senha-requisitos" onChange={(e) => setNext(e.target.value)} />
            </Field>
            <Field id="senha-confirmar" label="Confirmar nova senha" error={errors.confirm}>
              <input id="senha-confirmar" type="password" autoComplete="new-password" maxLength={256} value={confirm}
                     aria-invalid={Boolean(errors.confirm)} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
          </div>
          <ul id="senha-requisitos" className={styles.rules}>
            {requirements.map(([ok, label]) => (
              <li key={label} className={ok ? styles.ruleOk : undefined}>
                <span aria-hidden="true">{ok ? '✓' : '○'}</span> {label}
                <span className="visually-hidden">{ok ? ' (atendido)' : ' (pendente)'}</span>
              </li>
            ))}
          </ul>
          <Feedback state={state} />
          <div className={styles.actions}>
            <Button type="submit" size="md" loading={busy}>Alterar senha</Button>
          </div>
        </form>
      )}
    </section>
  );
}

export default function Perfil() {
  const { user, progress, updateUser } = useSession();

  return (
    <div className={styles.page}>
      <PageHeader title="Meu perfil" />
      {!user ? (
        <p className={styles.loading} aria-busy="true">Carregando seus dados…</p>
      ) : (
        <div className={styles.grid}>
          <PhotoCard user={user} progress={progress} onSaved={updateUser} />
          <div className={styles.column}>
            <DataCard user={user} onSaved={updateUser} />
            <PasswordCard user={user} onSaved={updateUser} />
          </div>
        </div>
      )}
    </div>
  );
}
