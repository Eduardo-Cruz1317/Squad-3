'use client';

// Base comum das telas de acesso do Figma (Seção 1 · Acesso): Login (3:2), Cadastro (55:2)
// e Recuperar senha (55:175). Navbar branca + cartão branco sobre fundo azul-claro.
import { useState } from 'react';
import Link from 'next/link';
import { Logo } from '@/components/Navbar/Navbar';
import styles from './AuthScreen.module.css';

export { styles };

// Ícones no traço dos ícones do Figma (components/icons: stroke 1.8, cor herdada).
function Icon({ size = 18, children }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
         strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}
export const MailIcon = () => <Icon><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3 7 9 6 9-6" /></Icon>;
export const LockIcon = () => <Icon><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></Icon>;
export const UserIcon = () => <Icon><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></Icon>;
export const CameraIcon = () => (
  <Icon size={20}><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13" r="3.5" /></Icon>
);
export const ArrowLeftIcon = () => <Icon size={16}><path d="M19 12H5" /><path d="m11 6-6 6 6 6" /></Icon>;
export const CheckIcon = () => <Icon size={16}><path d="m5 12 5 5 9-10" /></Icon>;
export const CircleIcon = () => <Icon size={16}><circle cx="12" cy="12" r="7" /></Icon>;
const EyeIcon = () => <Icon><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></Icon>;
const EyeOffIcon = () => (
  <Icon>
    <path d="M3 3l18 18" /><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.4 0 10 7 10 7a17.7 17.7 0 0 1-3.2 4.2" />
    <path d="M6.6 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
  </Icon>
);

/** Página de acesso. `scroll`: o Cadastro é mais alto que a tela e precisa rolar; Login e Recuperar senha não. */
export function AuthShell({ titleId, title, subtitle, scroll = false, children }) {
  return (
    <div className={`${styles.page} ${scroll ? styles.pageScroll : ''}`}>
      <header className={styles.topbar}>
        <Logo />
        <Link href="/sobre" className={styles.topLink}>
          <span className={styles.topLinkLong}>Sobre o projeto</span>
          <span className={styles.topLinkShort} aria-hidden="true">Sobre</span>
        </Link>
      </header>
      <main className={styles.main}>
        <section className={styles.card} aria-labelledby={titleId}>
          <h1 id={titleId} className={styles.title}>{title}</h1>
          <p className={styles.subtitle}>{subtitle}</p>
          {children}
        </section>
      </main>
    </div>
  );
}

/** Campo com rótulo e ícone à esquerda. */
export function TextField({ id, label, icon, ...inputProps }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <div className={styles.inputWrap}>
        <span className={styles.inputIcon}>{icon}</span>
        <input id={id} className={styles.input} {...inputProps} />
      </div>
    </div>
  );
}

/** Campo de senha com o botão de olho (mostrar/ocultar). */
export function PasswordField({ id, label, ...inputProps }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <div className={styles.inputWrap}>
        <span className={styles.inputIcon}><LockIcon /></span>
        <input
          id={id}
          type={visible ? 'text' : 'password'}
          className={`${styles.input} ${styles.inputWithAction}`}
          {...inputProps}
        />
        <button
          type="button"
          className={styles.eyeButton}
          onClick={() => setVisible((atual) => !atual)}
          aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
          aria-pressed={visible}
          aria-controls={id}
        >
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
    </div>
  );
}
