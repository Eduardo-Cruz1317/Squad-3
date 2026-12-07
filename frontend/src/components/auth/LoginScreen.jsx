'use client';

// Tela "Login" do Figma (frames 3:2 Desktop, 63:876 Tablet e 3:47 Mobile).
// Mesmo comportamento do login anterior (services/auth.js): guarda os tokens e
// faz uma navegação completa para a Início.
import { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/Button/Button';
import { login } from '@/services/auth';
import { authClient } from '@/services/better-auth';
import { AuthShell, MailIcon, PasswordField, TextField, styles } from './AuthShell';
import Recaptcha from './Recaptcha';

export default function LoginScreen() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetKey, setCaptchaResetKey] = useState(0);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');

    if (!captchaToken) {
      setError('Confirme que você não é um robô.');
      return;
    }

    setSubmitting(true);
    try {
      await login({ email, password, captchaToken });
      // A Home é exportação estática: navegação completa evita a busca de payload RSC.
      window.location.assign('/');
    } catch (submitError) {
      setError(submitError.message || 'Erro ao conectar com o servidor.');
      setCaptchaToken('');
      setCaptchaResetKey((value) => value + 1);
      setSubmitting(false);
    }
  }

  async function handleGoogleSignIn() {
    setError('');
    setGoogleSubmitting(true);
    try {
      const { error: signInError } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: '/auth/callback',
      });
      if (signInError) throw new Error(signInError.message || 'Não foi possível entrar com Google.');
    } catch (signInError) {
      setError(signInError.message || 'Não foi possível entrar com Google.');
      setGoogleSubmitting(false);
    }
  }

  return (
    <AuthShell
      titleId="login-titulo"
      title="Entrar no Questify"
      subtitle="Acesse sua conta para acompanhar suas quests e guildas."
    >
      <form className={styles.form} method="post" onSubmit={handleSubmit}>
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
          autoComplete="current-password"
          required
          maxLength={256}
          placeholder="Digite sua senha"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />

        <div className={styles.forgotRow}>
          <Link href="/esqueci-senha" className={styles.textLink}>Esqueci minha senha</Link>
        </div>

        <Recaptcha onToken={setCaptchaToken} resetKey={captchaResetKey} />

        {error && <div className={styles.error} role="alert">{error}</div>}

        <Button type="submit" size="lg" block loading={submitting} disabled={googleSubmitting}>
          {submitting ? 'Entrando...' : 'Entrar'}
        </Button>
      </form>

      <hr className={styles.divider} />

      <Button
        type="button"
        size="lg"
        variant="secondary"
        block
        loading={googleSubmitting}
        disabled={submitting}
        onClick={handleGoogleSignIn}
      >
        Entrar com Google
      </Button>

      <p className={styles.footer}>
        Ainda não tem conta? <Link href="/register" className={styles.footerLink}>Criar conta</Link>
      </p>
    </AuthShell>
  );
}
