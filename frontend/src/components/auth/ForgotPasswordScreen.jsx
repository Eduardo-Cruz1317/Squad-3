'use client';

// Tela "Recuperar senha" do Figma (frames 55:175 Desktop e 55:209 Mobile).
// Ainda NÃO existe API de recuperação de senha (cadastro/login são do Squad 1): a tela
// está pronta, mas o envio só avisa que o serviço ainda não está disponível.
import { useState } from 'react';
import Link from 'next/link';
import Button from '@/components/Button/Button';
import { ArrowLeftIcon, AuthShell, MailIcon, TextField, styles } from './AuthShell';

export default function ForgotPasswordScreen() {
  const [email, setEmail] = useState('');
  const [info, setInfo] = useState('');

  function handleSubmit(event) {
    event.preventDefault();
    // Quando a API existir: POST do e-mail e mensagem neutra ("se o e-mail estiver cadastrado...").
    setInfo('A recuperação de senha ainda não está disponível. Fale com a coordenação do projeto para redefinir sua senha.');
  }

  return (
    <AuthShell
      titleId="recuperar-titulo"
      title="Recuperar senha"
      subtitle="Informe o e-mail alternativo cadastrado na sua conta. Enviaremos um link para você criar uma nova senha."
    >
      <form className={styles.form} method="post" onSubmit={handleSubmit}>
        <TextField
          id="email-alternativo"
          label="E-mail alternativo"
          icon={<MailIcon />}
          type="email"
          autoComplete="email"
          required
          maxLength={254}
          placeholder="seu.email@exemplo.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />

        {info && <div className={styles.info} role="status">{info}</div>}

        <Button type="submit" size="lg" block>Enviar link de recuperação</Button>
      </form>

      <hr className={styles.divider} />

      <p className={styles.footer}>
        <Link href="/login" className={`${styles.footerLink} ${styles.backLink}`}>
          <ArrowLeftIcon /> Voltar ao login
        </Link>
      </p>
    </AuthShell>
  );
}
