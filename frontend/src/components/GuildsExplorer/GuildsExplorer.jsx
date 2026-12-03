'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@/components/Button/Button';
import CreateGuildModal from '@/components/CreateGuildModal/CreateGuildModal';
import EmptyState from '@/components/EmptyState/EmptyState';
import GuildCard, { GuildCardSkeleton } from '@/components/GuildCard/GuildCard';
import PageHeader from '@/components/PageHeader/PageHeader';
import SearchField from '@/components/SearchField/SearchField';
import { AlertCircleIcon, AwardIcon, PlusIcon, RefreshIcon, SearchIcon } from '@/components/icons';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { clearSession } from '@/services/auth';
import { listGuilds, toGuildCard } from '@/services/guilds';
import styles from './GuildsExplorer.module.css';

const SKELETON_COUNT = 6;
const SEARCH_DEBOUNCE_MS = 300;

/** Junta páginas sem repetir guildas (a lista pode mudar entre uma página e outra). */
function appendUnique(current, incoming) {
  const seen = new Set(current.map((guild) => guild.id));
  return [...current, ...incoming.filter((guild) => !seen.has(guild.id))];
}

/**
 * Guildas — Explorar (58:588 desktop / 58:727 mobile) com os estados
 * Carregando (272:149), Busca sem resultado (272:326) e Erro (272:458).
 * Lista real de GET /api/v1/guilds (mais recentes primeiro, 20 por página, com
 * "Carregar mais"); a busca por nome vai ao servidor com debounce.
 * `/guilds?criar=1` abre o modal Criar guilda direto (link do Início).
 */
export default function GuildsExplorer() {
  const router = useRouter();
  const searchRef = useRef(null);
  // Cada carregamento da primeira página ganha um id; respostas antigas são ignoradas.
  const requestRef = useRef(0);
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim(), SEARCH_DEBOUNCE_MS);
  const [status, setStatus] = useState('loading');
  const [guilds, setGuilds] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState('');
  const [createdName, setCreatedName] = useState('');
  const [modalOpen, setModalOpen] = useState(false);

  const handleUnauthorized = useCallback(() => {
    clearSession();
    router.replace('/login');
  }, [router]);

  const handleJoined = useCallback((guildId, membership) => {
    setGuilds((current) => current.map((guild) => (
      guild.id === guildId
        ? { ...guild, isMember: true, memberCount: membership.memberCount ?? guild.memberCount + 1 }
        : guild
    )));
  }, []);

  const loadFirstPage = useCallback(async () => {
    const requestId = ++requestRef.current;
    setStatus('loading');
    setLoadingMore(false);
    setLoadMoreError('');
    try {
      const page = await listGuilds({ search });
      if (requestId !== requestRef.current) return;
      setGuilds(page.guilds);
      setHasMore(page.hasMore);
      setStatus('ready');
    } catch (error) {
      if (requestId !== requestRef.current) return;
      if (error.status === 401) {
        handleUnauthorized();
        return;
      }
      setStatus('error');
    }
  }, [search, handleUnauthorized]);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  async function loadMore() {
    const requestId = requestRef.current;
    setLoadingMore(true);
    setLoadMoreError('');
    try {
      const page = await listGuilds({ search, offset: guilds.length });
      if (requestId !== requestRef.current) return;
      setGuilds((current) => appendUnique(current, page.guilds));
      setHasMore(page.hasMore);
    } catch (error) {
      if (requestId !== requestRef.current) return;
      if (error.status === 401) {
        handleUnauthorized();
        return;
      }
      setLoadMoreError('Não foi possível carregar mais guildas. Tente novamente.');
    } finally {
      if (requestId === requestRef.current) setLoadingMore(false);
    }
  }

  // Lido no navegador (export estático): abre o modal e limpa o parâmetro da URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('criar') === '1') {
      setModalOpen(true);
      params.delete('criar');
      const rest = params.toString();
      router.replace(rest ? `/guilds?${rest}` : '/guilds', { scroll: false });
    }
  }, [router]);

  function clearSearch() {
    setQuery('');
    searchRef.current?.focus();
  }

  /**
   * Guilda recém-criada: sem busca ativa, entra no topo da lista na hora (a API também
   * a devolve primeiro, então o offset do "Carregar mais" continua certo). Com busca
   * ativa, a busca é limpa e a lista recarrega (pelo debounce) já com a guilda no topo.
   * Se a lista estava com erro ou carregando, recarrega direto da API.
   */
  function handleCreated(guild) {
    setModalOpen(false);
    setCreatedName(guild.name);
    setQuery('');
    if (search) return;
    if (status !== 'ready') {
      loadFirstPage();
      return;
    }
    setGuilds((current) => [toGuildCard(guild), ...current.filter((item) => item.id !== guild.id)]);
  }

  const openModal = () => setModalOpen(true);

  return (
    <>
      <PageHeader
        title="Guildas"
        actions={(
          <Button size="lg" icon={<PlusIcon />} onClick={openModal} className={styles.createButton}>
            Criar guilda
          </Button>
        )}
      />

      <div className={styles.content}>
        <SearchField
          ref={searchRef}
          id="busca-guildas"
          label="Buscar guildas por nome"
          placeholder="Buscar por nome"
          value={query}
          onChange={setQuery}
          aria-controls="lista-guildas"
        />

        {createdName && (
          <p className={styles.notice} role="status">
            <AwardIcon className={styles.noticeIcon} />
            <span>
              Guilda <strong>{createdName}</strong> criada! Você é o administrador.
            </span>
          </p>
        )}

        {status === 'loading' && (
          <div className={styles.loading}>
            <p className={styles.loadingText} role="status">Carregando guildas...</p>
            <ul className={styles.grid} role="list" aria-hidden="true">
              {Array.from({ length: SKELETON_COUNT }, (_, index) => (
                <li key={index} className={styles.cell}><GuildCardSkeleton /></li>
              ))}
            </ul>
          </div>
        )}

        {status === 'error' && (
          <EmptyState
            role="alert"
            icon={<AlertCircleIcon />}
            title="Não foi possível carregar as guildas"
            description="Verifique sua conexão e tente novamente."
            actions={<Button size="lg" icon={<RefreshIcon />} onClick={loadFirstPage}>Tentar novamente</Button>}
          />
        )}

        {status === 'ready' && guilds.length === 0 && (
          <EmptyState
            icon={<SearchIcon />}
            title="Nenhuma guilda encontrada"
            description={
              search
                ? `Não encontramos guildas para "${search}". Tente outro termo ou limpe a busca.`
                : 'Ainda não há guildas para mostrar. Que tal criar a primeira?'
            }
            actions={(
              <>
                {search && <Button variant="secondary" onClick={clearSearch}>Limpar busca</Button>}
                <Button onClick={openModal}>Criar guilda</Button>
              </>
            )}
          />
        )}

        {status === 'ready' && guilds.length > 0 && (
          <>
            <ul
              id="lista-guildas"
              className={styles.grid}
              role="list"
              aria-label="Guildas"
              aria-busy={loadingMore || undefined}
            >
              {guilds.map((guild) => (
                <li key={guild.id} className={styles.cell}>
                  <GuildCard guild={guild} onJoined={handleJoined} onUnauthorized={handleUnauthorized} />
                </li>
              ))}
            </ul>

            {(hasMore || loadMoreError) && (
              <div className={styles.more}>
                {loadMoreError && <p className={styles.moreError} role="alert">{loadMoreError}</p>}
                <Button variant="secondary" size="lg" loading={loadingMore} onClick={loadMore}>
                  {loadingMore ? 'Carregando...' : 'Carregar mais guildas'}
                </Button>
              </div>
            )}

            {search && (
              <p className="visually-hidden" role="status">
                {guilds.length} {guilds.length === 1 ? 'guilda encontrada' : 'guildas encontradas'}
              </p>
            )}
          </>
        )}
      </div>

      <CreateGuildModal open={modalOpen} onClose={() => setModalOpen(false)} onCreated={handleCreated} />
    </>
  );
}
