'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import Button from '@/components/Button/Button';
import FieldError from '@/components/FieldError/FieldError';
import { ApiError, createQuest, getToken, listQuestTemplates } from './api';
import { DIFICULDADES, HORAS_COMPLEMENTARES, MODELOS_EXEMPLO, MODO_DEMONSTRACAO } from './config';
import styles from './NovaQuest.module.css';

// Squad 2 — tela "Nova quest": a quest nasce de um modelo do catálogo.
// A validação aqui é só de conveniência: a regra vale no servidor.
// Pendência: quest de guilda (a API aceita guildId) fica fora da tela nesta sprint.

const VAZIO = { templateId: '', title: '', description: '', deadline: '', durationHours: '' };

function doisDigitos(n) {
  return String(n).padStart(2, '0');
}

// Valor mínimo do datetime-local: agora, no horário local do navegador.
function agoraLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${doisDigitos(d.getMonth() + 1)}-${doisDigitos(d.getDate())}T${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`;
}

function validar({ templateId, title, deadline, durationHours }, ehHoras) {
  const erros = {};
  if (!templateId) erros.templateId = 'Selecione um modelo.';
  if (!title.trim()) erros.title = 'Informe o título da quest.';
  // datetime-local fica vazio enquanto data OU hora estiver incompleta.
  if (!deadline) erros.deadline = 'Informe a data e a hora do prazo.';
  else if (new Date(deadline).getTime() <= Date.now()) erros.deadline = 'O prazo deve ser no futuro.';
  if (ehHoras && !(Number(durationHours) > 0)) erros.durationHours = 'Informe a duração em horas (maior que zero).';
  return erros;
}

function Icone({ d, tamanho = 20 }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="none" stroke="currentColor"
         strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d.map((path) => <path key={path} d={path} />)}
    </svg>
  );
}

const ICONES = {
  calendario: ['M8 2v4', 'M16 2v4', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M3 10h18'],
  cadeado: ['M7 11V7a5 5 0 0 1 10 0v4', 'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z'],
};

function Campo({ id, rotulo, erro, children }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{rotulo}</label>
      {children}
      <FieldError id={`${id}-erro`}>{erro}</FieldError>
    </div>
  );
}

/**
 * Campo que o aluno NÃO edita: o valor vem do modelo escolhido (categoria, dificuldade e XP).
 * Visual de "somente leitura" (fundo cinza, cadeado, selo) para não parecer um campo editável.
 */
function CampoDoModelo({ id, rotulo, valor }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.lockedLabel}>
        {rotulo}
        <span className={styles.lockedBadge}>Definido pelo modelo</span>
      </label>
      <span className={styles.locked}>
        <input
          id={id}
          type="text"
          readOnly
          tabIndex={-1}
          aria-readonly="true"
          aria-describedby="campos-do-modelo"
          placeholder="Escolha um modelo"
          value={valor}
        />
        <Icone d={ICONES.cadeado} tamanho={16} />
      </span>
    </div>
  );
}

export default function NovaQuest() {
  const router = useRouter();
  const [modelos, setModelos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [semSessao, setSemSessao] = useState(!MODO_DEMONSTRACAO && !getToken());
  const [falhaCarga, setFalhaCarga] = useState('');
  const [usandoExemplo, setUsandoExemplo] = useState(false);
  const [dados, setDados] = useState(VAZIO);
  const [erros, setErros] = useState({});
  const [mensagem, setMensagem] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [criada, setCriada] = useState(false);

  useEffect(() => {
    if (semSessao) {
      setCarregando(false);
      return;
    }
    listQuestTemplates()
      .then(setModelos)
      .catch((erro) => {
        if (MODO_DEMONSTRACAO) {
          setModelos(MODELOS_EXEMPLO);
          setUsandoExemplo(true);
        } else if (erro instanceof ApiError && erro.status === 401) setSemSessao(true);
        else setFalhaCarga('Não foi possível carregar os modelos. Tente novamente.');
      })
      .finally(() => setCarregando(false));
  }, [semSessao]);

  const modelo = modelos.find((m) => String(m.id) === String(dados.templateId)) || null;
  const bloqueado = !modelo; // campos liberados após escolher o modelo
  const ehHoras = modelo?.category?.name === HORAS_COMPLEMENTARES;

  function alterar(campo, valor) {
    setDados((atual) => ({ ...atual, [campo]: valor }));
    setErros((atual) => ({ ...atual, [campo]: undefined }));
    setMensagem(null);
    setCriada(false);
  }

  function escolherModelo(id) {
    const escolhido = modelos.find((m) => String(m.id) === String(id));
    setDados((atual) => ({ ...atual, templateId: id, title: escolhido ? escolhido.title : atual.title, durationHours: '' }));
    setErros((atual) => ({ ...atual, templateId: undefined, title: undefined, durationHours: undefined }));
    setMensagem(null);
    setCriada(false);
  }

  function limpar() {
    setDados(VAZIO);
    setErros({});
    setMensagem(null);
    setCriada(false);
  }

  async function enviar(evento) {
    evento.preventDefault();
    const encontrados = validar(dados, ehHoras);
    setErros(encontrados);
    const camposComErro = Object.keys(encontrados);
    if (camposComErro.length > 0) {
      // Em telas estreitas o erro pode ficar fora da vista: leva o foco ao primeiro campo com problema.
      const ordem = ['templateId', 'title', 'description', 'deadline', 'durationHours'];
      const primeiro = ordem.find((campo) => camposComErro.includes(campo));
      const elemento = primeiro && document.getElementById(primeiro);
      if (elemento) {
        elemento.scrollIntoView({ behavior: 'smooth', block: 'center' });
        elemento.focus({ preventScroll: true });
      }
      setMensagem({ tipo: 'erro', texto: 'Corrija os campos destacados.' });
      return;
    }

    if (MODO_DEMONSTRACAO) {
      // Não chama a API: mostra o que o servidor gravaria.
      const titulo = dados.title.trim();
      setDados(VAZIO);
      setMensagem({
        tipo: 'sucesso',
        texto: `Modo demonstração: a quest "${titulo}" seria criada como pendente, com +${modelo.xp} XP. Nada foi salvo.`,
      });
      return;
    }

    setEnviando(true);
    try {
      const corpo = {
        templateId: Number(dados.templateId),
        title: dados.title.trim(),
        deadline: new Date(dados.deadline).toISOString(),
      };
      if (dados.description.trim()) corpo.description = dados.description.trim();
      if (ehHoras) corpo.durationHours = Number(dados.durationHours);
      const quest = await createQuest(corpo);
      setDados(VAZIO);
      setCriada(true);
      // Só quest de guilda espera o monitor; a comum já pode ser concluída.
      const aguardaMonitor = quest.validationStatus === 'aguardando';
      setMensagem({
        tipo: 'sucesso',
        texto: aguardaMonitor
          ? `Quest "${quest.title}" criada. Por ser de guilda, ela aguarda a validação de um monitor; depois de aprovada, conclua para ganhar +${quest.xp} XP. Voltando para o início...`
          : `Quest "${quest.title}" criada como pendente. Ao concluir: +${quest.xp} XP. Voltando para o início...`,
      });
      // A quest nova aparece em "Minhas quests" na tela Início.
      setTimeout(() => router.push('/'), 1500);
    } catch (erro) {
      if (erro instanceof ApiError && erro.status === 401) setSemSessao(true);
      else if (erro instanceof ApiError && erro.fields) setErros(erro.fields);
      else setMensagem({ tipo: 'erro', texto: erro.message || 'Não foi possível criar a quest.' });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className={styles.content}>
        <div className={styles.pageTitle}>
          {MODO_DEMONSTRACAO && <span className={styles.demoBadge}>Modo demonstração · nada é salvo</span>}
          <h1>Nova quest</h1>
          <p>Crie uma quest a partir de um modelo.</p>
        </div>

        {semSessao ? (
          <div className={`${styles.card} ${styles.notice}`}>
            <p>Faça login para criar suas quests.</p>
            <Button href="/login">Ir para o login</Button>
          </div>
        ) : (
          <div className={styles.columns}>
            <form className={`${styles.card} ${styles.form}`} onSubmit={enviar} noValidate>
              <h2>Dados da quest</h2>

              {usandoExemplo && (
                <div className={`${styles.message} ${styles.aviso}`} role="status">
                  Não foi possível carregar os modelos do servidor. Mostrando modelos de exemplo.
                </div>
              )}
              <Campo id="templateId" rotulo="Modelo" erro={erros.templateId}>
                <select
                  id="templateId"
                  required
                  disabled={carregando}
                  value={dados.templateId}
                  aria-invalid={Boolean(erros.templateId)}
                  aria-describedby={erros.templateId ? 'templateId-erro' : undefined}
                  onChange={(e) => escolherModelo(e.target.value)}
                >
                  <option value="" disabled>{carregando ? 'Carregando modelos...' : 'Selecione um modelo'}</option>
                  {modelos.map((m) => (
                    <option key={m.id} value={m.id}>{m.title}</option>
                  ))}
                </select>
              </Campo>
              {falhaCarga && <div className={`${styles.message} ${styles.erro}`} role="alert">{falhaCarga}</div>}

              <p id="campos-do-modelo" className={styles.lockedNote}>
                Categoria, dificuldade e recompensa vêm do modelo escolhido e não podem ser alteradas.
              </p>
              <div className={styles.fieldPair}>
                <CampoDoModelo id="category" rotulo="Categoria" valor={modelo ? modelo.category.name : ''} />
                <CampoDoModelo
                  id="difficulty"
                  rotulo="Dificuldade"
                  valor={modelo ? DIFICULDADES[modelo.difficulty] || modelo.difficulty : ''}
                />
              </div>

              <CampoDoModelo id="xp" rotulo="Recompensa (XP)" valor={modelo ? `${modelo.xp} XP` : ''} />

              <Campo id="title" rotulo="Título" erro={erros.title}>
                <input
                  id="title"
                  type="text"
                  maxLength={100}
                  placeholder="Ex.: Resumo do capítulo 6"
                  disabled={bloqueado}
                  value={dados.title}
                  aria-invalid={Boolean(erros.title)}
                  aria-describedby={erros.title ? 'title-erro' : undefined}
                  onChange={(e) => alterar('title', e.target.value)}
                />
              </Campo>

              <Campo id="description" rotulo="Descrição" erro={erros.description}>
                <textarea
                  id="description"
                  maxLength={1000}
                  placeholder="Descreva o que precisa ser feito"
                  disabled={bloqueado}
                  value={dados.description}
                  aria-invalid={Boolean(erros.description)}
                  aria-describedby={erros.description ? 'description-erro' : undefined}
                  onChange={(e) => alterar('description', e.target.value)}
                />
              </Campo>

              <div className={styles.fieldPair}>
                <Campo id="deadline" rotulo="Prazo (data e hora)" erro={erros.deadline}>
                  <span className={styles.date}>
                    <Icone d={ICONES.calendario} tamanho={18} />
                    <input
                      id="deadline"
                      type="datetime-local"
                      required
                      min={agoraLocal()}
                      disabled={bloqueado}
                      value={dados.deadline}
                      aria-invalid={Boolean(erros.deadline)}
                      aria-describedby={erros.deadline ? 'deadline-erro' : undefined}
                      onChange={(e) => alterar('deadline', e.target.value)}
                    />
                  </span>
                </Campo>
                {ehHoras && (
                  <Campo id="durationHours" rotulo="Duração (horas)" erro={erros.durationHours}>
                    <input
                      id="durationHours"
                      type="number"
                      inputMode="decimal"
                      min="0.5"
                      step="0.5"
                      required
                      value={dados.durationHours}
                      aria-invalid={Boolean(erros.durationHours)}
                      aria-describedby={erros.durationHours ? 'durationHours-erro' : undefined}
                      onChange={(e) => alterar('durationHours', e.target.value)}
                    />
                  </Campo>
                )}
              </div>

              {mensagem && (
                <div className={`${styles.message} ${styles[mensagem.tipo]}`} role={mensagem.tipo === 'erro' ? 'alert' : 'status'}>
                  {mensagem.texto}
                  {criada && <> <Link className={styles.link} href="/quests">Ver minhas quests</Link></>}
                </div>
              )}

              <div className={styles.actions}>
                <Button variant="secondary" onClick={limpar}>Cancelar</Button>
                <Button type="submit" loading={enviando} disabled={carregando}>
                  {enviando ? 'Criando...' : 'Criar quest'}
                </Button>
              </div>
            </form>

            <aside className={`${styles.card} ${styles.summary}`} aria-label="Resumo da quest">
              <h2>Resumo</h2>
              <hr />
              <div className={styles.summaryLine}><span>Modelo</span><strong>{modelo ? modelo.title : '—'}</strong></div>
              <hr />
              <div className={styles.summaryLine}><span>Categoria</span><strong>{modelo ? modelo.category.name : '—'}</strong></div>
              <hr />
              <div className={styles.summaryLine}>
                <span>Dificuldade</span>
                {modelo ? <span className={styles.tag}>{DIFICULDADES[modelo.difficulty] || modelo.difficulty}</span> : <strong>—</strong>}
              </div>
              <hr />
              <div className={styles.summaryLine}><span>Recompensa</span><strong>{modelo ? `${modelo.xp} XP` : '—'}</strong></div>
              <hr />
              <div className={styles.summaryLine}><span>Status inicial</span><span className={styles.tag}>Pendente</span></div>
              <hr />
              {/* Esta tela cria quest individual: só quest de guilda espera o monitor. */}
              <div className={styles.summaryLine}><span>Validação</span><strong>Não precisa</strong></div>
            </aside>
          </div>
        )}
    </div>
  );
}
