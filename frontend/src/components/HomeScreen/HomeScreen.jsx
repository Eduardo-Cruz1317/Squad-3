'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import ActivityFeed from '@/components/ActivityFeed/ActivityFeed';
import Button from '@/components/Button/Button';
import EmptyState from '@/components/EmptyState/EmptyState';
import FolderCard from '@/components/FolderCard/FolderCard';
import GuildSidebar from '@/components/GuildSidebar/GuildSidebar';
import PostComposer from '@/components/PostComposer/PostComposer';
import QuestList from '@/components/QuestList/QuestList';
import Skeleton from '@/components/Skeleton/Skeleton';
import XpProgress from '@/components/XpProgress/XpProgress';
import { AlertCircleIcon, RefreshIcon } from '@/components/icons';
import { useSession } from '@/components/session/SessionProvider';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { usePullToRefresh } from '@/lib/usePullToRefresh';
import { getFeed, mergeNewItems, publishPost } from '@/services/feed';
import { listMyGuilds } from '@/services/guilds';
import { listQuests } from '@/services/quests';
import { getProgress } from '@/services/user';
import { applyQuestCompletion, prependActivity, replaceActivity } from '@/lib/dashboard-state.mjs';
import styles from './HomeScreen.module.css';

const replaceById = (list, updated) => list.map((item) => (item.id === updated.id ? updated : item));

const INITIAL_FEED = { status: 'loading', items: [], recommendations: null, serverTime: null, hasMore: false };

function newPostsNotice(count) {
  if (count === 0) return 'Nenhuma publicação nova.';
  return count === 1 ? '1 nova publicação.' : `${count} novas publicações.`;
}

function FeedSkeleton() {
  return (
    <div className={styles.skeletonCard} aria-hidden="true">
      <Skeleton width={200} height={22} />
      <Skeleton height={120} />
    </div>
  );
}

/** Indicador do gesto de puxar para atualizar (só aparece durante o gesto ou a atualização). */
function PullIndicator({ pull, ready, refreshing }) {
  if (!refreshing && pull === 0) return null;
  let label = 'Puxe para atualizar';
  if (refreshing) label = 'Atualizando...';
  else if (ready) label = 'Solte para atualizar';
  return (
    <div className={styles.pull} style={refreshing ? undefined : { height: pull }} aria-hidden="true">
      <RefreshIcon className={refreshing ? styles.pullSpin : undefined} />
      <span>{label}</span>
    </div>
  );
}

function HomeSkeleton() {
  return (
    <div className={styles.grid} aria-hidden="true">
      <div className={`${styles.progress} ${styles.skeletonCard}`}>
        <Skeleton width={120} height={24} />
        <Skeleton height={8} />
      </div>
      <div className={styles.guilds}>
        <Skeleton width={140} height={22} />
        <div className={styles.skeletonGuilds}>
          {[0, 1, 2].map((key) => (
            <FolderCard key={key} className={styles.skeletonGuild}>
              <Skeleton width="70%" height={18} />
              <Skeleton width="50%" height={16} />
              <Skeleton width="40%" height={16} />
            </FolderCard>
          ))}
        </div>
      </div>
      <div className={`${styles.quests} ${styles.skeletonCard}`}>
        <Skeleton width={160} height={22} />
        {[0, 1, 2].map((key) => <Skeleton key={key} height={42} />)}
      </div>
      <div className={`${styles.composer} ${styles.skeletonCard}`}>
        <Skeleton height={44} />
      </div>
      <div className={`${styles.feed} ${styles.skeletonCard}`}>
        <Skeleton width={200} height={22} />
        <Skeleton height={120} />
      </div>
    </div>
  );
}

/**
 * Início (frames 4:2 desktop e 5:2 mobile).
 * Abaixo de 1200px: coluna única na ordem do mobile (progresso → guildas em
 * carrossel → quests → publicar → atividades). A partir de 1200px: progresso no
 * topo, feed à esquerda e "Suas guildas" na coluna lateral de 380px.
 */
export default function HomeScreen() {
  const { user, updateProgress } = useSession();
  const [status, setStatus] = useState('loading');
  const [data, setData] = useState(null);
  const [feed, setFeed] = useState(INITIAL_FEED);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);
  const [feedNotice, setFeedNotice] = useState('');
  const feedRef = useRef(feed);
  const refreshingRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const isTouch = useMediaQuery('(pointer: coarse)', false);

  useEffect(() => {
    feedRef.current = feed;
  }, [feed]);

  // O feed carrega à parte: se ele falhar, o resto do Início continua utilizável.
  const loadFeed = useCallback(async () => {
    setFeed((current) => ({ ...current, status: 'loading' }));
    setFeedNotice('');
    try {
      const result = await getFeed();
      setFeed({ status: 'ready', ...result });
      setData((current) => (current ? { ...current, activities: result.items } : current));
    } catch {
      setFeed((current) => ({ ...current, status: 'error' }));
    }
  }, []);

  const load = useCallback(async () => {
    setStatus('loading');
    loadFeed();
    try {
      const [progress, quests, guilds] = await Promise.all([
        getProgress(),
        listQuests(),
        listMyGuilds(),
      ]);
      setData({ progress, quests, guilds, activities: [] });
      setStatus('ready');
    } catch {
      setStatus('error');
    }
  }, [loadFeed]);

  useEffect(() => {
    load();
  }, [load]);

  /** Busca só as publicações feitas desde a última atualização e as coloca no topo. */
  const refreshFeed = useCallback(async () => {
    if (refreshingRef.current || feedRef.current.status !== 'ready') return;
    refreshingRef.current = true;
    setRefreshing(true);
    setFeedNotice('');
    try {
      const since = feedRef.current.serverTime;
      const result = await getFeed(since ? { since } : {});
      // O updater do setState pode rodar depois; a contagem para o aviso usa o estado atual.
      const { added } = mergeNewItems(feedRef.current.items, result.items);
      setFeed((current) => ({
        ...current,
        items: mergeNewItems(current.items, result.items).items,
        serverTime: result.serverTime ?? current.serverTime,
        recommendations: result.recommendations ?? current.recommendations,
      }));
      setFeedNotice(newPostsNotice(added));
    } catch {
      setFeedNotice('Não foi possível atualizar as atividades. Tente novamente.');
    } finally {
      refreshingRef.current = false;
      setRefreshing(false);
    }
  }, []);

  const loadMoreFeed = useCallback(async () => {
    const current = feedRef.current;
    if (loadingMoreRef.current || current.status !== 'ready' || !current.hasMore || current.items.length === 0) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError(false);
    try {
      const result = await getFeed({ beforeId: current.items[current.items.length - 1].id });
      setFeed((latest) => {
        const known = new Set(latest.items.map((item) => item.id));
        const olderItems = result.items.filter((item) => !known.has(item.id));
        return {
          ...latest,
          items: [...latest.items, ...olderItems],
          hasMore: result.hasMore,
        };
      });
      setData((latest) => latest
        ? { ...latest, activities: [...latest.activities, ...result.items] }
        : latest);
    } catch {
      setLoadMoreError(true);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }, []);

  const pullState = usePullToRefresh(refreshFeed, { enabled: isTouch && feed.status === 'ready' });

  async function handlePublish(text) {
    const author = { name: user?.name ?? 'Você', initials: user?.initials ?? '', tone: 'primary' };
    const post = await publishPost({ text, author });
    setFeed((current) => ({ ...current, items: mergeNewItems(current.items, [post]).items }));
    setData((current) => prependActivity(current, post));
  }

  const updateQuest = (quest, result) => {
    setData((current) => applyQuestCompletion(current, quest, result));
    // O menu da conta (Nível · XP) também muda na hora.
    updateProgress({ xp: result?.totalXp, level: result?.level });
  };
  const updateActivity = (item) => {
    setFeed((current) => ({ ...current, items: replaceById(current.items, item) }));
    setData((current) => replaceActivity(current, item));
  };

  return (
    <>
      <h1 className="visually-hidden">Início</h1>

      {status === 'loading' && (
        <>
          <p className="visually-hidden" role="status">Carregando o Início...</p>
          <HomeSkeleton />
        </>
      )}

      {status === 'error' && (
        <EmptyState
          role="alert"
          icon={<AlertCircleIcon />}
          title="Não foi possível carregar o Início"
          description="Verifique sua conexão e tente novamente."
          actions={(
            <Button size="lg" icon={<RefreshIcon />} onClick={load}>Tentar novamente</Button>
          )}
        />
      )}

      {status === 'ready' && data && (
        <div className={styles.grid}>
          <div className={styles.progress}>
            <XpProgress progress={data.progress} />
          </div>
          <div className={styles.guilds}>
            <GuildSidebar guilds={data.guilds} />
          </div>
          <div className={styles.quests}>
            <QuestList quests={data.quests} onQuestChange={updateQuest} />
          </div>
          <div className={styles.composer}>
            <PostComposer user={user} onPublish={handlePublish} />
          </div>
          <div className={styles.feed} aria-busy={feed.status === 'loading' || refreshing}>
            <PullIndicator pull={pullState.pull} ready={pullState.ready} refreshing={refreshing} />
            {feed.status === 'loading' && (
              <>
                <p className="visually-hidden" role="status">Carregando atividades...</p>
                <FeedSkeleton />
              </>
            )}
            {feed.status === 'error' && (
              <EmptyState
                role="alert"
                titleAs="h2"
                icon={<AlertCircleIcon />}
                title="Não foi possível carregar as atividades"
                description="Verifique sua conexão e tente novamente."
                actions={(
                  <Button icon={<RefreshIcon />} onClick={loadFeed}>Tentar novamente</Button>
                )}
              />
            )}
            {feed.status === 'ready' && (
              <ActivityFeed
                items={feed.items}
                recommendations={feed.recommendations}
                onItemChange={updateActivity}
                onRefresh={refreshFeed}
                refreshing={refreshing}
                notice={feedNotice}
                hasMore={feed.hasMore}
                loadingMore={loadingMore}
                loadMoreError={loadMoreError}
                onLoadMore={loadMoreFeed}
              />
            )}
          </div>
        </div>
      )}
    </>
  );
}
