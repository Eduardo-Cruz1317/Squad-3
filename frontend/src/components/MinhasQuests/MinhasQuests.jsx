'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Button from '@/components/Button/Button';
import EmptyState from '@/components/EmptyState/EmptyState';
import {
  ApiError, completeQuest, listPendingValidations, listQuestTemplates, listQuests,
} from '@/components/NovaQuest/api';
import { DIFICULDADES, MODO_DEMONSTRACAO } from '@/components/NovaQuest/config';
import { useOptionalSession } from '@/components/session/SessionProvider';
import styles from './MinhasQuests.module.css';

// Squad 2 — "Minhas quests": lista as quests pendentes no prazo, filtra por categoria
// (?categoria=<id> na URL) e conclui com Idempotency-Key nova a cada clique.

const FORMATO_PRAZO = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo',
});

function formatarPrazo(iso) {
  const data = new Date(iso);
  return Number.isNaN(data.getTime()) ? '—' : FORMATO_PRAZO.format(data);
}

// Quest de guilda precisa ser aprovada por um monitor antes de poder ser concluída.
function dicaDeValidacao(quest) {
  if (quest.validationStatus === 'aguardando') return 'Aguardando a validação de um monitor para poder concluir.';
  if (quest.validationStatus === 'rejeitada') {
    return quest.validationNote
      ? `Recusada pelo monitor: ${quest.validationNote}`
      : 'Recusada pelo monitor; esta quest não pode ser concluída.';
  }
  return '';
}

const TAG_VALIDACAO = {
  aguardando: ['Aguardando validação', 'tagWait'],
  aprovada: ['Validada', 'tagApproved'],
  rejeitada: ['Recusada', 'tagRejected'],
};

function mensagemDeErro(erro) {
  if (erro instanceof ApiError) {
    if (erro.status === 401) return 'Sua sessão expirou. Faça login novamente.';
    if (erro.status === 409 || erro.status === 403 || erro.status === 404) return erro.message;
  }
  return 'Não foi possível concluir a quest. Tente novamente.';
}

function CartaoQuest({ quest, onConcluida }) {
  // XP/nível do menu da conta atualizados na hora ao concluir (sem recarregar a página).
  const session = useOptionalSession();
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState('');
  // Rótulo final do botão quando o servidor diz que a quest não pode mais ser concluída
  // (ex.: concluída em outra aba ou prazo vencido): o botão trava e o card sai da lista.
  const [encerrada, setEncerrada] = useState('');

  const dica = dicaDeValidacao(quest);
  const tagValidacao = TAG_VALIDACAO[quest.validationStatus];
  const concluida = Boolean(resultado);

  async function concluir() {
    setErro('');
    if (MODO_DEMONSTRACAO) {
      setResultado({ demo: true });
      return;
    }
    setEnviando(true);
    try {
      const dados = await completeQuest(quest.id);
      setResultado(dados);
      session?.updateProgress({ xp: dados.totalXp, level: dados.level });
      onConcluida(quest.id);
    } catch (e) {
      setErro(mensagemDeErro(e));
      const rotuloFinal = e instanceof ApiError
        && { QUEST_ALREADY_COMPLETED: 'Concluída', QUEST_EXPIRED: 'Prazo vencido', VALIDATION_PENDING: 'Aguardando validação' }[e.code];
      if (rotuloFinal) {
        setEncerrada(rotuloFinal);
        if (e.code !== 'VALIDATION_PENDING') onConcluida(quest.id);
      }
    } finally {
      setEnviando(false);
    }
  }

  return (
    <li className={styles.card}>
      <div className={styles.cardHead}>
        <h2 className={styles.cardTitle}>{quest.title}</h2>
        <div className={styles.tags}>
          {quest.isGuild && <span className={`${styles.tag} ${styles.tagGuild}`}>Guilda</span>}
          {tagValidacao && <span className={`${styles.tag} ${styles[tagValidacao[1]]}`}>{tagValidacao[0]}</span>}
        </div>
      </div>
      {quest.description && <p className={styles.cardDesc}>{quest.description}</p>}
      <dl className={styles.meta}>
        <div><dt>Categoria</dt><dd>{quest.category?.name || '—'}</dd></div>
        <div><dt>Dificuldade</dt><dd>{DIFICULDADES[quest.difficulty] || '—'}</dd></div>
        <div><dt>Recompensa</dt><dd>{quest.xp} XP</dd></div>
        <div><dt>Prazo</dt><dd>{formatarPrazo(quest.deadline)}</dd></div>
      </dl>
      <div className={styles.cardFoot}>
        <Button
          size="md"
          loading={enviando}
          disabled={Boolean(dica) || concluida || Boolean(encerrada)}
          aria-describedby={dica ? `dica-${quest.id}` : undefined}
          onClick={concluir}
        >
          {concluida ? 'Concluída' : encerrada || 'Concluir'}
        </Button>
        {dica && <span id={`dica-${quest.id}`} className={styles.hint}>{dica}</span>}
        {erro && <span className={styles.cardError} role="alert">{erro}</span>}
        {resultado && (
          <span className={styles.cardOk} role="status">
            {resultado.demo
              ? `Modo demonstração: a quest seria concluída com +${quest.xp} XP. Nada foi salvo.`
              : `+${resultado.xpAwarded} XP · +${resultado.goldAwarded ?? 0} Gold · Nível ${resultado.level}`}
          </span>
        )}
      </div>
    </li>
  );
}

export default function MinhasQuests() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const categoria = searchParams.get('categoria') || '';

  const [quests, setQuests] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [falha, setFalha] = useState('');
  const [semSessao, setSemSessao] = useState(false);
  // Monitor: mostra o atalho para a fila de validação (a API responde 403 para quem não é monitor).
  const [pendentesMonitor, setPendentesMonitor] = useState(null);

  useEffect(() => {
    if (MODO_DEMONSTRACAO) return;
    listPendingValidations()
      .then((fila) => setPendentesMonitor(fila.length))
      .catch(() => setPendentesMonitor(null));
  }, []);

  const tratarErro = useCallback((erro, texto) => {
    if (erro instanceof ApiError && erro.status === 401) setSemSessao(true);
    else setFalha(texto);
  }, []);

  // Categorias do filtro: derivadas dos modelos do catálogo.
  useEffect(() => {
    listQuestTemplates()
      .then((modelos) => {
        const porId = new Map();
        modelos.forEach((m) => porId.set(m.category.id, m.category));
        setCategorias([...porId.values()]);
      })
      .catch(() => setCategorias([]));
  }, []);

  const carregar = useCallback(() => {
    setCarregando(true);
    setFalha('');
    listQuests(categoria)
      .then(setQuests)
      .catch((erro) => tratarErro(erro, 'Não foi possível carregar suas quests. Tente novamente.'))
      .finally(() => setCarregando(false));
  }, [categoria, tratarErro]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  function filtrar(valor) {
    const query = valor ? `?categoria=${encodeURIComponent(valor)}` : '';
    router.replace(`${pathname}${query}`);
  }

  // Tira o card da lista um instante depois, para o aluno ler "+N XP · Nível X".
  const remover = useCallback((id) => {
    setTimeout(() => setQuests((atual) => atual.filter((q) => q.id !== id)), 2500);
  }, []);

  const opcoes = useMemo(() => categorias.map((c) => <option key={c.id} value={c.id}>{c.name}</option>), [categorias]);

  return (
    <div className={styles.content}>
      <div className={styles.header}>
        <div className={styles.pageTitle}>
          {MODO_DEMONSTRACAO && <span className={styles.demoBadge}>Modo demonstração · nada é salvo</span>}
          <h1>Minhas quests</h1>
          <p>Quests pendentes, por ordem de prazo. Quests de guilda precisam da validação de um monitor antes de serem concluídas.</p>
        </div>
        <div className={styles.headerActions}>
          {pendentesMonitor !== null && (
            <Button variant="secondary" href="/validacoes">
              Validar quests{pendentesMonitor ? ` (${pendentesMonitor})` : ''}
            </Button>
          )}
          <Button href="/quests/nova">Nova quest</Button>
        </div>
      </div>

      {semSessao ? (
        <div className={`${styles.notice}`}>
          <p>Faça login para ver suas quests.</p>
          <Button href="/login">Ir para o login</Button>
        </div>
      ) : (
        <>
          <div className={styles.filter}>
            <label htmlFor="filtro-categoria">Categoria</label>
            <select id="filtro-categoria" value={categoria} onChange={(e) => filtrar(e.target.value)}>
              <option value="">Todas as categorias</option>
              {opcoes}
            </select>
          </div>

          {carregando ? (
            <p className={styles.loading} role="status">Carregando quests...</p>
          ) : falha ? (
            <EmptyState
              role="alert"
              title="Algo deu errado"
              description={falha}
              actions={<Button size="lg" onClick={carregar}>Tentar novamente</Button>}
            />
          ) : quests.length === 0 ? (
            <EmptyState
              title="Nenhuma quest pendente"
              description={categoria ? 'Não há quests pendentes nesta categoria.' : 'Crie sua primeira quest para começar a ganhar XP.'}
              actions={<Button size="lg" href="/quests/nova">Criar quest</Button>}
            />
          ) : (
            <ul className={styles.list}>
              {quests.map((q) => <CartaoQuest key={q.id} quest={q} onConcluida={remover} />)}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
