'use client';

// Tela "Cadastro" do Figma (frames 55:2 Desktop e 55:89 Mobile).
// Mesmo comportamento do cadastro anterior (AuthCard): POST /api/auth/register com nome,
// e-mail e senha forte; ao criar, volta para o Login.
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Button from '@/components/Button/Button';
import { register } from '@/services/auth';
import {
  AuthShell, CameraIcon, CheckIcon, CircleIcon, MailIcon, PasswordField, TextField, UserIcon, styles,
} from './AuthShell';
import Recaptcha from './Recaptcha';

const FOTO_TIPOS = ['image/png', 'image/jpeg'];

export function passwordRequirements(password) {
  return [
    [password.length >= 8, 'Mínimo de 8 caracteres'],
    [/[a-z]/.test(password) && /[A-Z]/.test(password), 'Letras maiúsculas e minúsculas'],
    [/\d/.test(password), 'Pelo menos um número'],
    [/[^A-Za-z0-9\s]/.test(password), 'Pelo menos um caractere especial'],
  ];
}

export default function RegisterScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoNote, setPhotoNote] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const redirectTimerRef = useRef(null);

  const requirements = passwordRequirements(password);

  // Libera a prévia da foto ao trocar ou sair da tela.
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);
  useEffect(() => () => {
    if (redirectTimerRef.current) window.clearTimeout(redirectTimerRef.current);
  }, []);

  function handlePhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!FOTO_TIPOS.includes(file.type)) {
      setPhotoNote('Escolha uma imagem PNG ou JPG.');
      event.target.value = '';
      return;
    }
    setPhotoUrl(URL.createObjectURL(file));
    // A API de cadastro não recebe foto: ela é salva depois, em Meu perfil.
    setPhotoNote('Depois de entrar, salve a foto em Meu perfil.');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setSuccess('');

    if (!requirements.every(([ok]) => ok)) {
      setError('A senha deve cumprir todos os requisitos de segurança indicados.');
      return;
    }
    if (password !== confirm) {
      setError('As senhas não coincidem.');
      return;
    }
    if (!captchaToken) {
      setError('Confirme que você não é um robô.');
      return;
    }

    setSubmitting(true);
    try {
      await register({ name, email, password, captchaToken });
      setSuccess('Conta criada com sucesso! Redirecionando...');
      redirectTimerRef.current = window.setTimeout(() => { router.push('/login'); }, 1000);
    } catch (submitError) {
      setError(submitError.message || 'Erro ao conectar com o servidor.');
      setCaptchaToken('');
      setCaptchaResetKey((value) => value + 1);
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      titleId="cadastro-titulo"
      title="Criar conta"
      subtitle="Cadastre-se para transformar suas tarefas em quests."
      scroll
    >
      <form className={styles.form} method="post" onSubmit={handleSubmit}>
        <div className={styles.photoRow}>
          <span className={styles.photoCircle}>
            {/* eslint-disable-next-line @next/next/no-img-element -- prévia local (blob:) */}
            {photoUrl ? <img src={photoUrl} alt="Prévia da foto de perfil" /> : <CameraIcon />}
          </span>
          <span className={styles.photoText}>
            <strong>Foto de perfil</strong>
            <span>{photoNote || 'Opcional · PNG ou JPG'}</span>
          </span>
          <label className={styles.textLink}>
            Escolher
            <input type="file" accept="image/png,image/jpeg" className="visually-hidden" onChange={handlePhoto} />
          </label>
        </div>

        <TextField
          id="name"
          label="Nome completo"
          icon={<UserIcon />}
          type="text"
          autoComplete="name"
          required
          maxLength={120}
          placeholder="Como você quer ser chamado"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          id="email"
          label="E-mail"
          icon={<MailIcon />}
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="seu.email@exemplo.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <PasswordField
          id="password"
          label="Senha"
          autoComplete="new-password"
          required
          maxLength={256}
          placeholder="Crie uma senha forte"
          aria-describedby="requisitos-senha"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        <PasswordField
          id="confirm-password"
          label="Confirmar senha"
          autoComplete="new-password"
          required
          maxLength={256}
          placeholder="Repita a senha"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
        />

        <div id="requisitos-senha" className={styles.rules}>
          <p className={styles.rulesTitle}>Sua senha deve ter:</p>
          <ul className={styles.rulesList}>
            {requirements.map(([ok, label]) => (
              <li key={label} className={ok ? styles.ruleOk : styles.rulePending}>
                {ok ? <CheckIcon /> : <CircleIcon />}
                <span>{label}<span className="visually-hidden">{ok ? ' (atendido)' : ' (pendente)'}</span></span>
              </li>
            ))}
          </ul>
        </div>

        <Recaptcha onToken={setCaptchaToken} resetKey={captchaResetKey} />

        {error && <div className={styles.error} role="alert">{error}</div>}
        {success && <div className={styles.success} role="status">{success}</div>}

        <Button type="submit" size="lg" block loading={submitting} disabled={Boolean(success)}>
          {submitting ? 'Criando conta...' : 'Criar conta'}
        </Button>
      </form>

      <hr className={styles.divider} />

      <p className={styles.footer}>
        Já tem conta? <Link href="/login" className={styles.footerLink}>Entrar</Link>
      </p>
    </AuthShell>
  );
}
