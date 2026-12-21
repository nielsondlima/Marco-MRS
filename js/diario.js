// Bitolinhas automáticas: check-in diário, quiz de segurança e jogos (sem aprovação da gestão)
import { supabase } from "./supabase.js";
import { h, fmt, hojeBR, erroAmigavel, abrirJanela, aviso } from "./ui.js";
import * as circulacao from "./jogo-circulacao.js";
import * as amv from "./jogo-amv.js";
import * as vagoes from "./jogo-vagoes.js";

// Jogos de segurança: cada um vale Bitolinhas na 1ª partida do dia (dentro do teto diário)
const JOGOS = [
  { mod: circulacao, ic: "🚦", tema: "Circulação de trem" },
  { mod: amv, ic: "🔀", tema: "Shisa Kanko na rota de AMV" },
  { mod: vagoes, ic: "🚃", tema: "Conferência de vagões pelo rádio" },
];
// Se o banco ainda não tiver o 008, "jogos_hoje" não vem e vale o "jogo_hoje" antigo (uma partida por dia no total)
const jogouHoje = (d, id) => Array.isArray(d.jogos_hoje) ? d.jogos_hoje.includes(id) : !!d.jogo_hoje;
function blocoJogos(d, ganha) {
  return `<div class="jogos"><div class="row"><b>Jogos de segurança</b><span class="mut">${ganha ? `até +${fmt(d.jogo_pontos_max)} cada, na 1ª partida do dia` : "treino livre"}</span></div>
    <div class="jogos-lista">${JOGOS.map((j, i) => {
      const feito = ganha && jogouHoje(d, j.mod.JOGO_ID);
      return `<button class="jogo-card j${i}" data-jogo="${i}"><span class="jogo-ic">${j.ic}</span><span class="jogo-tx"><b>${j.mod.JOGO_NOME}</b><small>${j.tema}</small></span>
        <span class="jogo-st ${feito ? "feito" : ""}">${!ganha ? "Treinar" : feito ? "✓ Hoje" : "Jogar"}</span></button>`;
    }).join("")}</div></div>`;
}
function ligarJogos(el, aoMudar, ganha) {
  el.querySelectorAll("[data-jogo]").forEach(b => b.addEventListener("click", () => JOGOS[+b.dataset.jogo].mod.abrirJogo(ganha ? aoMudar : () => {}, ganha)));
}

// Compromisso do dia, mostrado no check-in (um por dia, em rodízio)
const COMPROMISSOS = [
  "Hoje eu paro a atividade sempre que perceber um risco.",
  "Hoje eu aponto e falo: confiro a rota do AMV antes de liberar a manobra.",
  "Hoje eu nunca atravesso entre vagões parados.",
  "Hoje eu cuido de mim e dos meus colegas.",
  "Hoje eu confiro o meu EPI antes de começar.",
  "Hoje eu falo se estiver cansado: fadiga também é risco.",
  "Hoje eu confirmo a comunicação antes de qualquer manobra.",
  "Hoje eu fico fora da área de varredura do trem.",
  "Hoje eu registro o que quase deu errado, para não dar errado de verdade.",
];
const diaDoAno = () => { const d = new Date(hojeBR() + "T12:00:00Z"); return Math.floor((d - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5); };
export const compromissoDoDia = () => COMPROMISSOS[diaDoAno() % COMPROMISSOS.length];

// Últimos 7 dias (do mais antigo para hoje), no formato AAAA-MM-DD
function ultimos7() {
  const base = new Date(hojeBR() + "T12:00:00Z");
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(base); d.setUTCDate(d.getUTCDate() - 6 + i); return d.toISOString().slice(0, 10); });
}
const LETRA = ["D", "S", "T", "Q", "Q", "S", "S"];

// Cartão "Bitolinhas do dia" na tela inicial. Se o banco ainda não tiver o 004, o cartão não aparece.
export async function cardDiario(el, aoMudar) {
  const { data: d, error } = await supabase.rpc("meu_dia");
  if (error || !d) { el.innerHTML = ""; return; }
  const dias = new Set(d.dias_checkin || []);
  const bolinhas = ultimos7().map(x => `<span class="dia ${dias.has(x) ? "on" : ""}" title="${x}">${LETRA[new Date(x + "T12:00:00Z").getUTCDay()]}</span>`).join("");
  const faltam7 = 7 - (d.sequencia % 7);
  const bonusHoje = d.checkin_hoje && d.sequencia > 0 && d.sequencia % 7 === 0;
  const pct = d.teto ? Math.min(100, Math.round((d.auto_hoje / d.teto) * 100)) : 0;
  const quizFeito = d.quiz_total > 0 && d.quiz_respondidas >= d.quiz_total;
  if (d.ganha === false) {
    // Staff, Gestão e Admin não ganham Bitolinhas: podem conhecer o quiz e o jogo como treino
    el.innerHTML = `<div class="card diario"><h3>Quiz e jogos da operação</h3>
      <div class="mut">Só a operação (perfil Colaborador) ganha Bitolinhas. Você pode responder o quiz e jogar os jogos para conhecer, como treino.</div>
      <div class="tarefas">
        <div class="tarefa"><div class="ic">🧠</div><div class="tx"><b>Quiz de segurança</b><div class="mut">${d.quiz_total ? `${d.quiz_respondidas} de ${d.quiz_total} respondidas hoje` : "Sem perguntas cadastradas ainda."}</div></div>
          ${d.quiz_total ? `<button class="peq sec" id="btn-quiz">${quizFeito ? "Ver respostas" : "Responder"}</button>` : ""}</div>
      </div>${blocoJogos(d, false)}</div>`;
    el.querySelector("#btn-quiz")?.addEventListener("click", () => abrirQuiz(aoMudar, false));
    ligarJogos(el, aoMudar, false);
    return;
  }
  el.innerHTML = `<div class="card diario">
    <div class="row"><h3>Bitolinhas do dia</h3><span class="mut">${fmt(d.auto_hoje)} de ${fmt(d.teto)} hoje</span></div>
    <div class="light"><div class="rail"><i style="width:${pct}%"></i></div></div>
    <div class="mut">Ganhe na hora, sem esperar aprovação. As missões validadas continuam valendo mais.</div>
    <div class="tarefas">
      <div class="tarefa"><div class="ic">✅</div><div class="tx"><b>Check-in diário</b>
          <div class="mut">${d.checkin_hoje ? `Feito! Sequência de ${d.sequencia} ${d.sequencia === 1 ? "dia" : "dias"}.` : `+${fmt(d.checkin_pontos)} · ${d.sequencia ? `sequência de ${d.sequencia} ${d.sequencia === 1 ? "dia" : "dias"}` : "comece a sua sequência"}`}</div>
          <div class="dias">${bolinhas}</div>
          ${d.bonus_sequencia ? `<div class="mut">${bonusHoje ? "🔥 Bônus de sequência conquistado hoje!" : `${faltam7 === 1 ? "Falta 1 dia" : `Faltam ${faltam7} dias seguidos`} para o bônus de +${fmt(d.bonus_sequencia)}`}</div>` : ""}</div>
        ${d.checkin_hoje ? '<span class="tag c">Feito</span>' : '<button class="peq" id="btn-checkin">Fazer check-in</button>'}</div>
      <div class="tarefa"><div class="ic">🧠</div><div class="tx"><b>Quiz de segurança</b>
          <div class="mut">${d.quiz_total ? `${d.quiz_respondidas} de ${d.quiz_total} respondidas · +${fmt(d.quiz_pontos_acerto)} por acerto` : "Sem perguntas cadastradas ainda."}</div></div>
        ${d.quiz_total ? (quizFeito ? '<button class="peq sec" id="btn-quiz">Ver respostas</button>' : '<button class="peq" id="btn-quiz">Responder</button>') : ""}</div>
    </div>${blocoJogos(d, true)}</div>`;
  el.querySelector("#btn-checkin")?.addEventListener("click", e => fazerCheckin(e.currentTarget, d, aoMudar));
  el.querySelector("#btn-quiz")?.addEventListener("click", () => abrirQuiz(aoMudar));
  ligarJogos(el, aoMudar, true);
}

async function fazerCheckin(btn, d, aoMudar) {
  btn.disabled = true;
  btn.textContent = "Registrando...";
  const { data, error } = await supabase.rpc("fazer_checkin");
  if (error) {
    btn.disabled = false;
    btn.textContent = "Fazer check-in";
    abrirJanela(`<h3>Check-in</h3><div class="aviso erro" style="display:block">${h(erroAmigavel(error))}</div><button class="sec" data-fechar style="width:100%;margin-top:12px">Fechar</button>`);
    return;
  }
  const j = abrirJanela(`<div class="checkin-ok"><div class="grande">✅</div><h3>Check-in feito!</h3>
      <div class="pts" style="margin:8px 0">${data.pontos ? `+${fmt(data.pontos)} Bitolinhas` : "Teto diário atingido"}</div>
      <div class="mut">${data.bonus ? `🔥 ${data.sequencia} dias seguidos! Você ganhou o bônus de sequência.` : `Sequência: ${data.sequencia} ${data.sequencia === 1 ? "dia" : "dias"}. Volte amanhã para continuar.`}</div>
      ${data.teto_atingido && data.pontos ? '<div class="mut">Parte do valor não entrou porque você chegou ao teto diário.</div>' : ""}
      <div class="compromisso"><div class="mut">Meu compromisso de hoje</div><b>${h(compromissoDoDia())}</b></div></div>
    <button data-fechar style="width:100%;margin-top:14px">Combinado!</button>`);
  j.closest(".modal").addEventListener("click", ev => { if (ev.target.closest("[data-fechar]") || ev.target === j.closest(".modal")) aoMudar(); });
}

// ---------- Quiz ----------
const LETRAS = ["A", "B", "C", "D", "E"];
async function abrirQuiz(aoMudar, ganha = true) {
  let mudou = false;
  const el = abrirJanela(`<div class="carregando">Carregando o quiz...</div>`);
  el.closest(".modal").addEventListener("click", ev => { if (mudou && (ev.target.closest("[data-fechar]") || ev.target === el.closest(".modal"))) aoMudar(); });
  const { data, error } = await supabase.rpc("quiz_do_dia");
  if (error) { el.innerHTML = `<h3>Quiz de segurança</h3><div class="aviso erro" style="display:block">${h(erroAmigavel(error))}</div><button class="sec" data-fechar style="width:100%;margin-top:12px">Fechar</button>`; return; }
  const perguntas = data || [];
  if (!perguntas.length) { el.innerHTML = `<h3>Quiz de segurança</h3><div class="vazio">Ainda não há perguntas. A equipe cadastra no painel.</div><button class="sec" data-fechar style="width:100%;margin-top:12px">Fechar</button>`; return; }

  const resumo = () => {
    const acertos = perguntas.filter(p => p.acertou).length;
    el.innerHTML = `<h3>Quiz de hoje concluído</h3><div class="pts" style="margin:8px 0">${acertos} de ${perguntas.length} acertos</div>
      <div class="lista">${perguntas.map(p => `<div><b>${p.acertou ? "✅" : "❌"} ${h(p.pergunta)}</b>
        <div class="mut">Resposta certa: ${h(p.alternativas[p.correta])}</div>${p.explicacao ? `<div class="mut">${h(p.explicacao)}</div>` : ""}</div>`).join("")}</div>
      <div class="mut" style="margin-top:8px">Amanhã tem perguntas novas.</div>
      <button data-fechar style="width:100%;margin-top:14px">Fechar</button>`;
  };

  const mostrar = i => {
    const p = perguntas[i];
    if (!p) return resumo();
    el.innerHTML = `<div class="row"><span class="mut">Pergunta ${i + 1} de ${perguntas.length} · ${h(p.tema)}</span><button class="sec peq" data-fechar>Fechar</button></div>
      <h3 style="margin:10px 0 12px">${h(p.pergunta)}</h3>
      <div class="alternativas">${p.alternativas.map((a, k) => `<button class="alt" data-k="${k}"><span>${LETRAS[k]}</span>${h(a)}</button>`).join("")}</div>
      <div id="retorno"></div>`;
    el.querySelectorAll(".alt").forEach(b => b.addEventListener("click", async () => {
      const k = +b.dataset.k;
      el.querySelectorAll(".alt").forEach(x => { x.disabled = true; });
      b.classList.add("escolhida");
      const { data: r, error } = await supabase.rpc("responder_quiz", { p_pergunta: p.id, p_resposta: k });
      const ret = el.querySelector("#retorno");
      if (error) {
        el.querySelectorAll(".alt").forEach(x => { x.disabled = false; });
        b.classList.remove("escolhida");
        return aviso(ret, "erro", erroAmigavel(error));
      }
      mudou = true;
      Object.assign(p, { resposta: k, acertou: r.acertou, correta: r.correta, explicacao: r.explicacao });
      el.querySelectorAll(".alt").forEach(x => {
        if (+x.dataset.k === r.correta) x.classList.add("certa");
        else if (+x.dataset.k === k) x.classList.add("errada");
      });
      ret.className = "";
      ret.innerHTML = `<div class="aviso ${r.acertou ? "ok" : "erro"}" style="display:block">${r.acertou ? `Acertou! ${!ganha ? "" : r.pontos ? `+${fmt(r.pontos)} Bitolinhas` : "(teto diário atingido)"}` : "Não foi dessa vez."}</div>
        ${r.explicacao ? `<div class="mut" style="margin-top:8px">${h(r.explicacao)}</div>` : ""}
        <button id="prox" style="width:100%;margin-top:14px">${i + 1 < perguntas.length ? "Próxima pergunta" : "Ver resultado"}</button>`;
      ret.querySelector("#prox").addEventListener("click", () => mostrar(proxima()));
    }));
  };
  const proxima = () => { const i = perguntas.findIndex(p => p.resposta == null); return i === -1 ? perguntas.length : i; };
  mostrar(proxima());
}

