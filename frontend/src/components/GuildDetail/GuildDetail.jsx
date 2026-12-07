'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Avatar from '@/components/Avatar/Avatar';
import Button from '@/components/Button/Button';
import EmptyState from '@/components/EmptyState/EmptyState';
import Modal from '@/components/Modal/Modal';
import Tag from '@/components/Tag/Tag';
import { AlertCircleIcon, InfoIcon, SearchIcon } from '@/components/icons';
import { clearSession } from '@/services/auth';
import { deleteGuild, getGuildDetails, getGuildMembers, joinGuild, leaveGuild } from '@/services/guilds';
import { initialsFromName } from '@/services/user';
import { useSession } from '@/components/session/SessionProvider';
import styles from './GuildDetail.module.css';

const MOBILE_QUERY = '(max-width: 767px)';

const TABS = [
  { id: 'details', label: 'Detalhes', mobileOnly: true },
  { id: 'chat', label: 'Chat' },
  { id: 'materials', label: 'Materiais' },
];

function countLabel(count, singular, plural) {
  const formattedCount = new Intl.NumberFormat('pt-BR').format(count);
  return `${formattedCount} ${count === 1 ? singular : plural}`;
}

function formatCreatedAt(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }).format(date);
}

function useIsMobile() {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const query = window.matchMedia(MOBILE_QUERY);
    const update = () => setIsMobile(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return isMobile;
}

function getGuildIdFromLocation() {
  const queryGuildId = new URLSearchParams(window.location.search).get('guildId');
  if (queryGuildId !== null) return queryGuildId;

  try {
    return decodeURIComponent(window.location.pathname.split('/').filter(Boolean).pop() ?? '');
  } catch {
    return '';
  }
}

export default function GuildDetail({ guildId: requestedGuildId }) {
  const router = useRouter();
  const { user } = useSession();
  const isMobile = useIsMobile();
  const [guildId, setGuildId] = useState('');
  const [guild, setGuild] = useState(null);
  const [members, setMembers] = useState([]);
  const [status, setStatus] = useState('loading');
  const [activeTab, setActiveTab] = useState('details');
  const [dialog, setDialog] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [newAdminId, setNewAdminId] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [joinError, setJoinError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const id = requestedGuildId ?? getGuildIdFromLocation();
    setGuildId(id);
    if (!/^[1-9]\d*$/.test(id)) {
      setStatus('not-found');
      return undefined;
    }

    let active = true;
    setStatus('loading');
    Promise.all([getGuildDetails(id), getGuildMembers(id)])
      .then(([details, guildMembers]) => {
        if (!active) return;
        setGuild(details);
        setMembers(guildMembers);
        setStatus('ready');
      })
      .catch((error) => {
        if (!active) return;
        if (error.status === 401) {
          clearSession();
          router.replace('/login');
          return;
        }
        setStatus(error.status === 404 ? 'not-found' : 'error');
      });

    return () => {
      active = false;
    };
  }, [requestedGuildId, retry, router]);

  const admin = useMemo(() => members.find((member) => member.role === 'admin'), [members]);
  const isAdmin = guild?.canEdit === true;
  // "Detalhes" só existe no mobile; no desktop a barra lateral fica sempre visível.
  const currentTab = !isMobile && activeTab === 'details' ? 'chat' : activeTab;
  const visibleTabs = TABS.filter((tab) => isMobile || !tab.mobileOnly);
  const currentMemberId = isAdmin ? admin?.id : user?.id;
  const otherMembers = useMemo(
    () => members.filter((member) => String(member.id) !== String(currentMemberId)),
    [members, currentMemberId],
  );
  const filteredMembers = useMemo(() => {
    const query = memberSearch.trim().toLocaleLowerCase('pt-BR');
    if (!query) return members;
    return members.filter((member) => member.name.toLocaleLowerCase('pt-BR').includes(query));
  }, [members, memberSearch]);

  function handleUnauthorized(error) {
    if (error.status !== 401) return false;
    clearSession();
    router.replace('/login');
    return true;
  }

  async function handleJoin() {
    setActionLoading(true);
    setJoinError('');
    try {
      await joinGuild(guildId);
      const [details, guildMembers] = await Promise.all([getGuildDetails(guildId), getGuildMembers(guildId)]);
      setGuild(details);
      setMembers(guildMembers);
    } catch (error) {
      if (handleUnauthorized(error)) return;
      setJoinError(error.message || 'Não foi possível entrar na guilda. Tente novamente.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleLeave(event) {
    event.preventDefault();
    setActionLoading(true);
    setActionError('');
    try {
      await leaveGuild(guildId, isAdmin ? newAdminId : undefined);
      router.replace('/guilds');
    } catch (error) {
      if (handleUnauthorized(error)) return;
      setActionError(error.message || 'Não foi possível sair da guilda. Tente novamente.');
    } finally {
      setActionLoading(false);
    }
  }

  async function handleDelete(event) {
    event.preventDefault();
    setActionLoading(true);
    setActionError('');
    try {
      await deleteGuild(guildId);
      router.replace('/guilds');
    } catch (error) {
      if (handleUnauthorized(error)) return;
      setActionError(error.message || 'Não foi possível excluir a guilda. Tente novamente.');
    } finally {
      setActionLoading(false);
    }
  }

  function openDialog(name) {
    setActionError('');
    setDialog(name);
  }

  function openMembersDialog() {
    setMemberSearch('');
    setDialog('members');
  }

  if (status === 'loading') {
    return (
      <p className={styles.loading} role="status" aria-busy="true">
        Carregando detalhes da guilda...
      </p>
    );
  }

  if (status === 'not-found') {
    return (
      <EmptyState
        role="alert"
        icon={<AlertCircleIcon />}
        title="Guilda não encontrada ou encerrada"
        description="Ela pode ter sido encerrada ou o link não é mais válido."
        actions={<Button size="lg" href="/guilds">Voltar para Guildas</Button>}
      />
    );
  }

  if (status === 'error') {
    return (
      <EmptyState
        role="alert"
        icon={<AlertCircleIcon />}
        title="Não foi possível carregar esta guilda"
        description="Verifique sua conexão e tente novamente."
        actions={(
          <>
            <Button size="lg" variant="secondary" href="/guilds">Voltar para Guildas</Button>
            <Button size="lg" onClick={() => setRetry((value) => value + 1)}>Tentar novamente</Button>
          </>
        )}
      />
    );
  }

  return (
    <div className={styles.page}>
      <nav className={styles.breadcrumb} aria-label="Navegação estrutural">
        <Button href="/guilds" variant="secondary" className={styles.back}>Guildas</Button>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{guild.name}</span>
      </nav>

      <header className={styles.hero}>
        <div className={styles.heroText}>
          <h1 className={styles.title}>{guild.name}</h1>
          <div className={styles.heroMeta}>
            {guild.categoryName && <Tag className={styles.heroTag}>{guild.categoryName}</Tag>}
            <span>
              {countLabel(guild.memberCount, 'membro', 'membros')}
              {' | '}
              {countLabel(guild.monitorCount ?? 0, 'monitor', 'monitores')}
            </span>
            {formatCreatedAt(guild.createdAt) && (
              <span>
                Criada em: <time dateTime={guild.createdAt}>{formatCreatedAt(guild.createdAt)}</time>
              </span>
            )}
          </div>
        </div>
        {guild.isMember ? (
          <Button variant="secondary" className={styles.heroAction} onClick={() => openDialog('leave')}>
            Sair da guilda
          </Button>
        ) : (
          <Button className={styles.heroAction} loading={actionLoading} onClick={handleJoin}>
            {actionLoading ? 'Entrando...' : 'Entrar na guilda'}
          </Button>
        )}
      </header>

      {joinError && <p className={styles.actionError} role="alert">{joinError}</p>}

      <div className={styles.layout}>
        <div className={styles.tabs} role="tablist" aria-label="Conteúdo da guilda">
          {visibleTabs.map((tab) => (
            <button
              key={tab.id}
              id={`guild-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={currentTab === tab.id}
              aria-controls={`guild-tabpanel-${tab.id}`}
              className={currentTab === tab.id ? styles.activeTab : styles.tab}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {(!isMobile || currentTab === 'details') && (
          <aside
            id="guild-tabpanel-details"
            className={styles.sidebar}
            role={isMobile ? 'tabpanel' : undefined}
            aria-labelledby={isMobile ? 'guild-tab-details' : undefined}
          >
            <section className={styles.panel} aria-labelledby="guild-members-title">
              <div className={styles.panelHeader}>
                <h2 id="guild-members-title" className={styles.panelTitle}>Integrantes</h2>
                <div className={styles.memberPanelActions}>
                  <span className={styles.memberTotal}>{guild.memberCount}</span>
                  {members.length > 4 && (
                    <button type="button" className={styles.viewAllButton} onClick={openMembersDialog}>
                      Ver todos
                    </button>
                  )}
                </div>
              </div>
              {members.length === 0 ? (
                <p className={styles.muted}>Ainda não há integrantes.</p>
              ) : (
                <ul className={styles.memberList}>
                  {members.slice(0, 4).map((member, index) => {
                    const isSelf = String(member.id) === String(user?.id);
                    return (
                      <li key={member.id} className={styles.member}>
                        <Avatar
                          initials={initialsFromName(member.name)}
                          size="sm"
                          tone={index % 2 === 0 ? 'primary' : 'success'}
                          label={member.name}
                        />
                        <span className={styles.memberName}>
                          {member.name}{isSelf ? ' (você)' : ''}
                        </span>
                        {member.role === 'admin' && <Tag tone="info">Admin</Tag>}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {isAdmin && (
              <section className={styles.panel} aria-labelledby="guild-admin-title">
                <h2 id="guild-admin-title" className={styles.panelTitle}>Administração da guilda</h2>
                <p className={styles.muted}>
                  Ao sair, transfira a administração para outro integrante. Você também pode encerrar a guilda.
                </p>
                <Button
                  variant="secondary"
                  block
                  className={styles.dangerButton}
                  onClick={() => openDialog('delete')}
                >
                  Excluir guilda
                </Button>
              </section>
            )}
          </aside>
        )}

        {currentTab !== 'details' && (
          <div
            id={`guild-tabpanel-${currentTab}`}
            role="tabpanel"
            aria-labelledby={`guild-tab-${currentTab}`}
            className={styles.content}
          >
            <EmptyState
              icon={<InfoIcon />}
              title="Em breve"
              description="Esta seção ainda está em construção."
              className={styles.comingSoon}
            />
          </div>
        )}
      </div>

      <Modal
        open={dialog === 'members'}
        onClose={() => setDialog('')}
        title={`Integrantes (${members.length})`}
        titleId="guild-members-dialog-title"
      >
        <div className={styles.membersDialog}>
          <p className={styles.membersDialogSubtitle}>{guild.name}</p>
          <label className={styles.memberSearch}>
            <SearchIcon className={styles.memberSearchIcon} />
            <input
              type="search"
              value={memberSearch}
              onChange={(event) => setMemberSearch(event.target.value)}
              placeholder="Buscar integrante"
              aria-label="Buscar integrante"
            />
          </label>
          {filteredMembers.length === 0 ? (
            <p className={styles.noMembersFound} role="status">Nenhum integrante encontrado.</p>
          ) : (
            <ul className={styles.dialogMemberList} aria-label="Integrantes da guilda">
              {filteredMembers.map((member, index) => {
                const isSelf = String(member.id) === String(user?.id);
                const isMemberAdmin = member.role === 'admin';
                return (
                  <li key={member.id} className={styles.dialogMember}>
                    <Avatar
                      initials={initialsFromName(member.name)}
                      size="sm"
                      tone={index % 2 === 0 ? 'primary' : 'success'}
                      label={member.name}
                    />
                    <div className={styles.dialogMemberInfo}>
                      <span className={styles.dialogMemberName}>
                        {member.name}{isSelf ? ' (você)' : ''}
                      </span>
                      <Tag
                        tone={isMemberAdmin ? 'gold' : 'sky'}
                        className={styles.dialogMemberRole}
                      >
                        {isMemberAdmin ? 'Administrador' : 'Integrante'}
                      </Tag>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </Modal>

      <Modal
        open={dialog === 'leave'}
        onClose={() => setDialog('')}
        title={isAdmin ? 'Sair e transferir administração' : 'Sair da guilda'}
        titleId="leave-guild-title"
        closable={!actionLoading}
      >
        <form className={styles.dialogForm} onSubmit={handleLeave}>
          {isAdmin ? (
            otherMembers.length > 0 ? (
              <>
                <p className={styles.dialogText}>
                  Escolha quem será o novo administrador antes de sair da guilda.
                </p>
                <label className={styles.fieldLabel} htmlFor="novo-administrador">Novo administrador</label>
                <select
                  id="novo-administrador"
                  className={styles.select}
                  value={newAdminId}
                  onChange={(event) => setNewAdminId(event.target.value)}
                  required
                  disabled={actionLoading}
                >
                  <option value="">Selecione um integrante</option>
                  {otherMembers.map((member) => (
                    <option key={member.id} value={member.id}>{member.name}</option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <p className={styles.dialogText}>
                  Você é o único integrante. Para sair, primeiro é necessário excluir a guilda.
                </p>
                <Button
                  variant="secondary"
                  className={styles.dangerButton}
                  onClick={() => openDialog('delete')}
                >
                  Excluir guilda
                </Button>
              </>
            )
          ) : (
            <p className={styles.dialogText}>Tem certeza de que deseja sair desta guilda?</p>
          )}
          {actionError && <p className={styles.actionError} role="alert">{actionError}</p>}
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={() => setDialog('')} disabled={actionLoading}>
              Cancelar
            </Button>
            {(!isAdmin || otherMembers.length > 0) && (
              <Button type="submit" loading={actionLoading}>
                {actionLoading ? 'Saindo...' : isAdmin ? 'Transferir e sair' : 'Sair da guilda'}
              </Button>
            )}
          </div>
        </form>
      </Modal>

      <Modal
        open={dialog === 'delete'}
        onClose={() => setDialog('')}
        title="Excluir guilda"
        titleId="delete-guild-title"
        closable={!actionLoading}
      >
        <form className={styles.dialogForm} onSubmit={handleDelete}>
          <p className={styles.dialogText}>
            A guilda será encerrada e os integrantes perderão o vínculo. Essa ação não pode ser desfeita.
          </p>
          {actionError && <p className={styles.actionError} role="alert">{actionError}</p>}
          <div className={styles.dialogActions}>
            <Button variant="secondary" onClick={() => setDialog('')} disabled={actionLoading}>
              Cancelar
            </Button>
            <Button
              type="submit"
              loading={actionLoading}
              className={`${styles.dangerButton} ${styles.confirmDeleteButton}`}
            >
              {actionLoading ? 'Excluindo...' : 'Confirmar exclusão'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
