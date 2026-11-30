'use client';

import PageHeader from '@/components/PageHeader/PageHeader';
import { useSession } from '@/components/session/SessionProvider';

// Stub: pertence a outro squad. Mantém a navegação funcionando.
export default function Page() {
  const { user } = useSession();
  return (
    <>
      <PageHeader title="Meu perfil" />
      {!user ? <p aria-busy="true">Carregando seus dados…</p> : (
        <section aria-label="Dados da conta">
          <h2>{user.name}</h2>
          <dl>
            <div><dt>Nome</dt><dd>{user.name}</dd></div>
            <div><dt>E-mail</dt><dd>{user.email}</dd></div>
            {user.createdAt && <div><dt>Conta criada</dt><dd>{new Date(user.createdAt).toLocaleDateString('pt-BR')}</dd></div>}
          </dl>
        </section>
      )}
    </>
  );
}
