'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  getRewardCatalog,
  getWalletBalance,
  getWalletMovements,
  getPurchasesHistory,
  redeemReward,
  validateRewardRedemption,
} from '@/services/rewards';
import styles from './RewardStore.module.css';

const CATEGORIES = [
  { id: 'TODAS', label: 'Todas' },
  { id: 'IMPULSOS', label: 'Impulsos' },
  { id: 'PROTECAO_SEQUENCIA', label: 'Sequência' },
  { id: 'PRAZOS', label: 'Prazos' },
  { id: 'DESCANSO', label: 'Descanso' },
];

const CATEGORY_LABELS = Object.fromEntries(
  CATEGORIES.filter(({ id }) => id !== 'TODAS').map(({ id, label }) => [id, label]),
);

function formatGold(value) {
  return new Intl.NumberFormat('pt-BR').format(value);
}

function formatMovementDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Data indisponível';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(date);
}

function formatCountdown(target, now) {
  const targetTime = new Date(target).getTime();
  if (Number.isNaN(targetTime)) return '—';

  const remaining = Math.max(0, targetTime - (now ?? Date.now()));
  if (remaining === 0) return 'agora';

  const totalMinutes = Math.floor(remaining / 60000);
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}min`;
  if (minutes > 0) return `${minutes}min`;
  return 'menos de 1min';
}

function getErrorMessage(error) {
  if (error?.code === 'INSUFFICIENT_GOLD') return 'Seu saldo mudou e não é mais suficiente para este resgate.';
  if (error?.code === 'REWARD_UNAVAILABLE') return 'Esta recompensa acabou de ficar indisponível. Atualize a loja.';
  if (error?.code === 'WEEKLY_LIMIT_REACHED') return 'Você atingiu o limite semanal desta recompensa. Aguarde a renovação.';
  if (error?.code === 'UNAUTHENTICATED' || error?.status === 401) return 'Sua sessão expirou. Entre novamente para consultar o histórico.';
  if (error?.status === 404) return 'O histórico não está disponível. Reinicie a API e atualize a página.';
  if (error?.code === 'UNAUTHENTICATED') return 'Sua sessão expirou. Entre novamente para resgatar recompensas.';
  return error?.message || 'Não foi possível concluir a operação. Tente novamente.';
}

function GoldIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="currentColor" />
      <path d="M12 6.5v11M14.7 8.5c-.6-.7-1.5-1-2.7-1-1.4 0-2.4.7-2.4 1.8 0 2.8 5.1 1.2 5.1 4.1 0 1.2-1.1 2.1-2.7 2.1-1.2 0-2.3-.4-3-1.2" stroke="white" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function SparkleIcon() {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M16 3.5 19.2 12.8 28.5 16l-9.3 3.2L16 28.5l-3.2-9.3L3.5 16l9.3-3.2L16 3.5Z" fill="currentColor" />
      <path d="m25.4 3 .9 2.7L29 6.6l-2.7.9-.9 2.7-.9-2.7-2.7-.9 2.7-.9.9-2.7Z" fill="currentColor" />
    </svg>
  );
}

function RewardCard({ reward, balance, balanceReady, busy, weekly, weeklyLoading, now, onRedeem }) {
  const insufficient = balance !== null && balance < reward.custoGold;
  const weeklyLimit = weekly?.weeklyLimit ?? reward.limiteSemanal;
  const hasWeeklyLimit = weeklyLimit !== null && weeklyLimit !== undefined;
  const showWeeklyCounter = hasWeeklyLimit;
  const limitReached = hasWeeklyLimit && weekly?.weeklyRemaining === 0;
  const disabled = insufficient || !balanceReady || busy || limitReached;
  const buttonLabel = !balanceReady
    ? 'Saldo indisponível'
    : limitReached
      ? 'Limite atingido'
      : insufficient
        ? 'Gold insuficiente'
        : 'Resgatar';

  return (
    <article className={styles.card}>
      <div className={styles.cardTop}>
        <span className={styles.category}>{CATEGORY_LABELS[reward.categoria] || 'Recompensa'}</span>
      </div>
      <div className={styles.rewardIcon}><SparkleIcon /></div>
      <h3 className={styles.rewardName}>{reward.nome}</h3>
      <p className={styles.description}>{reward.descricao}</p>
      {showWeeklyCounter ? (
        <div className={styles.weeklyLimit}>
          <p className={styles.weeklyCount}>
            <strong>{weekly ? weekly.weeklyRemaining : '—'}</strong> de {weeklyLimit} restantes esta semana
          </p>
          <p className={styles.weeklyReset}>
            {weekly
              ? `Renova em ${formatCountdown(weekly.weeklyResetsAt, now)}`
              : weeklyLoading ? 'Carregando contador semanal…' : 'Contador semanal indisponível'}
          </p>
        </div>
      ) : reward.limiteSemanal ? (
        <p className={styles.limit}>Limite: {reward.limiteSemanal} por semana</p>
      ) : null}
      <div className={styles.cardBottom}>
        <span className={styles.price}>
          <GoldIcon className={styles.goldIcon} />
          {formatGold(reward.custoGold)}
          <span>Gold</span>
        </span>
        <button
          type="button"
          className={styles.redeemButton}
          disabled={disabled}
          onClick={() => onRedeem(reward)}
          title={limitReached ? 'Limite semanal atingido' : insufficient ? 'Saldo insuficiente' : undefined}
        >
          {buttonLabel}
        </button>
      </div>
    </article>
  );
}

function ConfirmationDialog({ selection, submitting, onClose, onConfirm }) {
  const confirmRef = useRef(null);

  useEffect(() => {
    confirmRef.current?.focus();
    function onKeyDown(event) {
      if (event.key === 'Escape' && !submitting) onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const isComplete = selection.stage === 'complete';
  return (
    <div
      className={styles.overlay}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="redemption-title"
        aria-describedby="redemption-description"
      >
        <button
          type="button"
          className={styles.closeButton}
          onClick={onClose}
          disabled={submitting}
          aria-label="Fechar confirmação"
        >
          ×
        </button>
        <div className={styles.dialogIcon}><SparkleIcon /></div>
        <p className={styles.dialogEyebrow}>{isComplete ? 'Resgate confirmado' : 'Confirme seu resgate'}</p>
        <h2 id="redemption-title">{isComplete ? 'Recompensa resgatada!' : selection.reward.nome}</h2>
        <p id="redemption-description" className={styles.dialogDescription}>
          {isComplete
            ? 'O custo foi debitado do seu saldo. Sua recompensa já está registrada.'
            : selection.reward.descricao}
        </p>
        <div className={styles.receipt}>
          <div><span>Custo</span><strong><GoldIcon className={styles.goldIcon} /> {formatGold(selection.reward.custoGold)} Gold</strong></div>
          <div><span>Saldo após o resgate</span><strong>{isComplete ? `${formatGold(selection.result.balance)} Gold` : `${formatGold(selection.validation.balance - selection.reward.custoGold)} Gold`}</strong></div>
          {selection.validation?.weeklyLimit !== null && selection.validation?.weeklyLimit !== undefined && (
            <div>
              <span>Limite semanal</span>
              <strong>
                {isComplete
                  ? `${selection.result.weeklyRemaining} de ${selection.result.weeklyLimit} restantes`
                  : `${selection.validation.weeklyRemaining} de ${selection.validation.weeklyLimit} restantes`}
              </strong>
            </div>
          )}
          {isComplete && selection.result.id && <div><span>Resgate</span><strong>#{selection.result.id}</strong></div>}
        </div>
        {selection.error && <p className={styles.dialogError} role="alert">{selection.error}</p>}
        {isComplete ? (
          <button type="button" className={styles.primaryButton} onClick={onClose} ref={confirmRef}>Voltar à loja</button>
        ) : (
          <div className={styles.dialogActions}>
            <button type="button" className={styles.secondaryButton} onClick={onClose} disabled={submitting}>Cancelar</button>
            <button type="button" className={styles.primaryButton} onClick={onConfirm} disabled={submitting} ref={confirmRef}>
              {submitting ? 'Resgatando…' : 'Confirmar resgate'}
            </button>
          </div>
        )}
        {!isComplete && (
          <p className={styles.idempotencyNote}>
            O saldo e o limite semanal serão atualizados juntos após a confirmação.
          </p>
        )}
      </section>
    </div>
  );
}

export default function RewardStore() {
  const [rewards, setRewards] = useState([]);
  const [balance, setBalance] = useState(null);
  const [weeklyLimits, setWeeklyLimits] = useState({});
  const [now, setNow] = useState(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [balanceLoading, setBalanceLoading] = useState(true);
  const [catalogError, setCatalogError] = useState('');
  const [balanceError, setBalanceError] = useState('');
  const [movements, setMovements] = useState([]);
  const [movementsLoading, setMovementsLoading] = useState(true);
  const [movementsError, setMovementsError] = useState('');
  const [purchases, setPurchases] = useState([]);
  const [purchasesLoading, setPurchasesLoading] = useState(true);
  const [purchasesError, setPurchasesError] = useState('');
  const [activeTab, setActiveTab] = useState('catalog');
  const [historyView, setHistoryView] = useState('expenses');
  const [category, setCategory] = useState('TODAS');
  const [search, setSearch] = useState('');
  const [notice, setNotice] = useState('');
  const [selection, setSelection] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadStore = useCallback(async () => {
    setCatalogLoading(true);
    setBalanceLoading(true);
    setMovementsLoading(true);
    setPurchasesLoading(true);
    setCatalogError('');
    setBalanceError('');
    setMovementsError('');
    setPurchasesError('');

    const [catalogResult, balanceResult, movementsResult, purchasesResult] = await Promise.allSettled([
      getRewardCatalog(),
      getWalletBalance(),
      getWalletMovements(),
      getPurchasesHistory(),
    ]);

    if (catalogResult.status === 'fulfilled') {
      setRewards(catalogResult.value);
    } else {
      setRewards([]);
      setCatalogError(getErrorMessage(catalogResult.reason));
    }

    if (balanceResult.status === 'fulfilled') {
      const wallet = balanceResult.value;
      setBalance(Number.isSafeInteger(wallet?.balance) ? wallet.balance : null);
      setWeeklyLimits(Object.fromEntries(
        (wallet?.weeklyLimits ?? []).map((limit) => [limit.rewardId, limit]),
      ));
    } else {
      setBalance(null);
      setWeeklyLimits({});
      setBalanceError(getErrorMessage(balanceResult.reason));
    }

    if (movementsResult.status === 'fulfilled') {
      setMovements(movementsResult.value);
    } else {
      setMovements([]);
      setMovementsError(getErrorMessage(movementsResult.reason));
    }

    if (purchasesResult.status === 'fulfilled') {
      setPurchases(purchasesResult.value);
    } else {
      setPurchases([]);
      setPurchasesError(getErrorMessage(purchasesResult.reason));
    }

    setCatalogLoading(false);
    setBalanceLoading(false);
    setMovementsLoading(false);
    setPurchasesLoading(false);
  }, []);

  useEffect(() => {
    loadStore();
  }, [loadStore]);

  useEffect(() => {
    setNow(Date.now());
    const interval = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(interval);
  }, []);

  const filteredRewards = useMemo(() => rewards.filter((reward) => {
    const matchesCategory = category === 'TODAS' || reward.categoria === category;
    const query = search.trim().toLocaleLowerCase('pt-BR');
    const matchesSearch = !query
      || reward.nome.toLocaleLowerCase('pt-BR').includes(query)
      || reward.descricao.toLocaleLowerCase('pt-BR').includes(query);
    return matchesCategory && matchesSearch;
  }), [category, rewards, search]);
  const loadMovements = useCallback(async () => {
    setMovementsLoading(true);
    setMovementsError('');
    try {
      setMovements(await getWalletMovements());
    } catch (error) {
      setMovements([]);
      setMovementsError(getErrorMessage(error));
    } finally {
      setMovementsLoading(false);
    }
  }, []);

  const loadPurchases = useCallback(async () => {
    setPurchasesLoading(true);
    setPurchasesError('');
    try {
      setPurchases(await getPurchasesHistory());
    } catch (error) {
      setPurchases([]);
      setPurchasesError(getErrorMessage(error));
    } finally {
      setPurchasesLoading(false);
    }
  }, []);

  const closeDialog = useCallback(() => {
    if (!submitting) setSelection(null);
  }, [submitting]);

  async function beginRedemption(reward) {
    setNotice('');
    setSubmitting(true);
    try {
      const validation = await validateRewardRedemption(reward.id);
      if (validation?.weeklyLimit !== undefined) {
        setWeeklyLimits((current) => ({
          ...current,
          [reward.id]: {
            rewardId: reward.id,
            weeklyLimit: validation.weeklyLimit,
            weeklyUsed: validation.weeklyUsed,
            weeklyRemaining: validation.weeklyRemaining,
            weeklyResetsAt: validation.weeklyResetsAt,
          },
        }));
      }
      setSelection({
        reward,
        validation,
        idempotencyKey: window.crypto.randomUUID(),
        stage: 'confirm',
        error: '',
      });
    } catch (error) {
      setNotice(getErrorMessage(error));
      if (
        error?.code === 'INSUFFICIENT_GOLD'
        || error?.code === 'REWARD_UNAVAILABLE'
        || error?.code === 'WEEKLY_LIMIT_REACHED'
      ) loadStore();
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmRedemption() {
    if (!selection || submitting) return;
    setSubmitting(true);
    setSelection((current) => ({ ...current, error: '' }));
    try {
      const result = await redeemReward(selection.reward.id, selection.idempotencyKey);
      setBalance(result.balance);
      if (result.weeklyLimit !== undefined) {
        setWeeklyLimits((current) => ({
          ...current,
          [selection.reward.id]: {
            rewardId: selection.reward.id,
            weeklyLimit: result.weeklyLimit,
            weeklyUsed: result.weeklyUsed,
            weeklyRemaining: result.weeklyRemaining,
            weeklyResetsAt: result.weeklyResetsAt,
          },
        }));
      }
      await Promise.all([loadMovements(), loadPurchases()]);
      setSelection((current) => ({ ...current, result, stage: 'complete' }));
      setNotice(`${selection.reward.nome} resgatada com sucesso.`);
    } catch (error) {
      setSelection((current) => ({ ...current, error: getErrorMessage(error) }));
      if (
        error?.code === 'INSUFFICIENT_GOLD'
        || error?.code === 'REWARD_UNAVAILABLE'
        || error?.code === 'WEEKLY_LIMIT_REACHED'
      ) loadStore();
    } finally {
      setSubmitting(false);
    }
  }

  const receivedMovements = movements.filter((movement) => movement.type === 'CREDIT');

  return (
    <div className={styles.store}>
      <header className={styles.pageHeader}>
        <div>
          <p className={styles.eyebrow}>Use seu Gold</p>
          <h1>Loja de recompensas</h1>
          <p className={styles.subtitle}>Troque suas conquistas por vantagens para sua jornada.</p>
        </div>
        <aside className={styles.balanceCard} aria-label="Seu saldo de Gold">
          <span className={styles.balanceIcon}><GoldIcon className={styles.goldIcon} /></span>
          <span className={styles.balanceCopy}>
            <span>Seu saldo</span>
            <strong aria-live="polite">
              {balanceLoading ? '…' : balance === null ? 'Indisponível' : `${formatGold(balance)} Gold`}
            </strong>
          </span>
          <Link className={styles.earnLink} href="/quests">Ganhar Gold</Link>
        </aside>
      </header>

      {balanceError && (
        <div className={styles.inlineError} role="alert">
          <span>{balanceError}</span>
          <button type="button" onClick={loadStore}>Tentar novamente</button>
        </div>
      )}
      {notice && <p className={styles.notice} role="status">{notice}</p>}

      <nav className={styles.storeTabs} aria-label="Seções da loja">
        <button
          type="button"
          className={`${styles.storeTab} ${activeTab === 'catalog' ? styles.storeTabActive : ''}`}
          aria-pressed={activeTab === 'catalog'}
          onClick={() => setActiveTab('catalog')}
        >
          Loja
        </button>
        <button
          type="button"
          className={`${styles.storeTab} ${activeTab === 'history' ? styles.storeTabActive : ''}`}
          aria-pressed={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
        >
          Histórico
        </button>
      </nav>

      {activeTab === 'catalog' ? (
      <section className={styles.catalog} aria-labelledby="catalog-title">
        <div className={styles.catalogHeading}>
          <div>
            <h2 id="catalog-title">Recompensas disponíveis</h2>
            <p>Escolha um benefício e confirme o resgate.</p>
          </div>
          <label className={styles.search}>
            <span className={styles.visuallyHidden}>Buscar recompensas</span>
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 4.5 4.5" /></svg>
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar recompensa" />
          </label>
        </div>

        <div className={styles.filters} role="group" aria-label="Filtrar por categoria">
          {CATEGORIES.map((item) => (
            <button
              type="button"
              key={item.id}
              className={`${styles.filter} ${category === item.id ? styles.filterActive : ''}`}
              aria-pressed={category === item.id}
              onClick={() => setCategory(item.id)}
            >
              {item.label}
            </button>
          ))}
          {!catalogLoading && <span className={styles.resultCount}>{filteredRewards.length} {filteredRewards.length === 1 ? 'item' : 'itens'}</span>}
        </div>

        {catalogLoading ? (
          <div className={styles.grid} aria-label="Carregando recompensas" aria-busy="true">
            {Array.from({ length: 4 }, (_, index) => <div className={styles.skeleton} key={index} />)}
          </div>
        ) : catalogError ? (
          <div className={styles.emptyState} role="alert">
            <h3>Não foi possível carregar a loja</h3>
            <p>{catalogError}</p>
            <button type="button" className={styles.primaryButton} onClick={loadStore}>Tentar novamente</button>
          </div>
        ) : filteredRewards.length ? (
          <div className={styles.grid}>
            {filteredRewards.map((reward) => (
              <RewardCard
                key={reward.id}
                reward={reward}
                balance={balance}
                balanceReady={!balanceLoading && Number.isSafeInteger(balance)}
                busy={submitting}
                weekly={weeklyLimits[reward.id]}
                weeklyLoading={balanceLoading}
                now={now}
                onRedeem={beginRedemption}
              />
            ))}
          </div>
        ) : (
          <div className={styles.emptyState}>
            <div className={styles.emptyIcon}><SparkleIcon /></div>
            <h3>{rewards.length ? 'Nenhuma recompensa encontrada' : 'A loja está sendo preparada'}</h3>
            <p>{rewards.length ? 'Tente outra busca ou categoria.' : 'As recompensas aparecerão aqui assim que o catálogo for publicado.'}</p>
            {rewards.length > 0 && <button type="button" className={styles.secondaryButton} onClick={() => { setSearch(''); setCategory('TODAS'); }}>Limpar filtros</button>}
          </div>
        )}
      </section>
      ) : (
        <section className={styles.history} aria-labelledby="history-title">
          <div className={styles.historyHeading}>
            <div>
              <h2 id="history-title">Histórico</h2>
              <p>Consulte seus gastos e recebimentos de Gold.</p>
            </div>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={historyView === 'received' ? loadMovements : loadPurchases}
              disabled={historyView === 'received' ? movementsLoading : purchasesLoading}
            >
              {(historyView === 'received' ? movementsLoading : purchasesLoading) ? 'Atualizando…' : 'Atualizar'}
            </button>
          </div>
          <div className={styles.historyTabs} role="group" aria-label="Tipo de histórico">
            <button
              type="button"
              className={historyView === 'expenses' ? styles.historyTabActive : styles.historyTab}
              aria-pressed={historyView === 'expenses'}
              onClick={() => setHistoryView('expenses')}
            >
              Gastos
            </button>
            <button
              type="button"
              className={historyView === 'received' ? styles.historyTabActive : styles.historyTab}
              aria-pressed={historyView === 'received'}
              onClick={() => setHistoryView('received')}
            >
              Recebidos
            </button>
          </div>
          {historyView === 'received' ? (
            movementsLoading ? (
              <p className={styles.historyMessage} aria-live="polite">Carregando recebimentos…</p>
            ) : movementsError ? (
              <div className={styles.historyMessage} role="alert">
                <p>{movementsError}</p>
                <button type="button" className={styles.secondaryButton} onClick={loadMovements}>Tentar novamente</button>
              </div>
            ) : receivedMovements.length ? (
              <ol className={styles.movementList}>
                {receivedMovements.map((movement) => (
                  <li className={styles.movement} key={movement.id}>
                    <div className={styles.movementDetails}>
                      <strong>Gold recebido</strong>
                      <span>{movement.description}</span>
                      <time dateTime={movement.createdAt}>{formatMovementDate(movement.createdAt)}</time>
                    </div>
                    <strong className={styles.creditAmount}>+{formatGold(movement.amount)} Gold</strong>
                  </li>
                ))}
                </ol>
              ) : (
                <p className={styles.historyMessage}>Nenhum recebimento de Gold registrado.</p>
              )
            ) : purchasesLoading ? (
              <p className={styles.historyMessage} aria-live="polite">Carregando gastos…</p>
            ) : purchasesError ? (
              <div className={styles.historyMessage} role="alert">
                <p>{purchasesError}</p>
                <button type="button" className={styles.secondaryButton} onClick={loadPurchases}>Tentar novamente</button>
              </div>
            ) : purchases.length ? (
              <ol className={styles.movementList}>
                {purchases.map((purchase) => (
                  <li className={styles.movement} key={purchase.id}>
                    <div className={styles.movementDetails}>
                      <strong>{purchase.rewardName}</strong>
                      <span>Resgate #{purchase.id}</span>
                      <time dateTime={purchase.createdAt}>{formatMovementDate(purchase.createdAt)}</time>
                    </div>
                    <strong className={styles.debitAmount}>-{formatGold(purchase.pricePaid)} Gold</strong>
                  </li>
                ))}
              </ol>
            ) : (
              <p className={styles.historyMessage}>Nenhum gasto registrado.</p>
            )}
        </section>
      )}

      {selection && (
        <ConfirmationDialog
          selection={selection}
          submitting={submitting}
          onClose={closeDialog}
          onConfirm={confirmRedemption}
        />
      )}
    </div>
  );
}
