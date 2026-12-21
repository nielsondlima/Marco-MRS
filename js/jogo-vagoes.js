// Jogo "Confere Vagão": conferência de numeração de vagões pelo rádio entre a manobra e a estação.
// A estação lê o que está no sistema; o jogador olha o vagão no físico e responde:
// confere, não confere (divergente) ou ilegível. Sem cronômetro: o que conta é ler com atenção.
import { supabase } from "./supabase.js";
import { h, fmt, abrirJanela, erroAmigavel } from "./ui.js";
import { arred, sombra, semSombra, ladrilhar, texturaBrita, capa } from "./jogo-arte.js";

export const JOGO_ID = "confere-vagao";
export const JOGO_NOME = "Confere Vagão";

const ACOES = {
  confere: { nome: "Confere", ic: "✔" },
  diverge: { nome: "Não confere", ic: "✖" },
  ilegivel: { nome: "Ilegível", ic: "?" },
};
const RODADAS = 12;
const SERIES = ["GDT", "GDU", "HFE", "HAT", "PMD", "FHD", "TCQ", "GFE"];
const CORES = { G: "#7A3E22", H: "#5B6470", P: "#3D5A3A", F: "#2F4A7A", T: "#6A6A2E" };

const sorteio = n => Math.floor(Math.random() * n);
function embaralhar(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = sorteio(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const formatar = v => `${v.serie} ${v.num.slice(0, 3)}.${v.num.slice(3)}-${v.dv}`;

function novoVagao() {
  return { serie: SERIES[sorteio(SERIES.length)], num: String(sorteio(1e6)).padStart(6, "0"), dv: String(sorteio(10)) };
}
// Diferença pequena entre o sistema e o físico, do tipo que passa despercebida numa leitura apressada
function divergir(v) {
  const f = { ...v };
  const tipo = sorteio(4);
  if (tipo === 0) { const i = sorteio(6), d = (+f.num[i] + 1 + sorteio(8)) % 10; f.num = f.num.slice(0, i) + d + f.num.slice(i + 1); }
  else if (tipo === 1) {
    let i = sorteio(5); for (let k = 0; k < 5 && f.num[i] === f.num[i + 1]; k++) i = (i + 1) % 5;
    if (f.num[i] === f.num[i + 1]) f.num = f.num.slice(0, i) + ((+f.num[i] + 3) % 10) + f.num.slice(i + 1);
    else f.num = f.num.slice(0, i) + f.num[i + 1] + f.num[i] + f.num.slice(i + 2);
  }
  else if (tipo === 2) f.dv = String((+f.dv + 1 + sorteio(8)) % 10);
  else { const outras = SERIES.filter(s => s !== f.serie && s[0] === f.serie[0]); f.serie = outras.length ? outras[sorteio(outras.length)] : SERIES.find(s => s !== f.serie); }
  return f;
}

function montarSituacoes() {
  const tipos = embaralhar([..."cccccc", "d", "d", "d", "d", "i", "i"]).slice(0, RODADAS);
  return tipos.map((t, i) => {
    const sistema = novoVagao();
    const fisico = t === "d" ? divergir(sistema) : { ...sistema };
    return { posicao: i + 1, sistema, fisico, ilegivel: t === "i", acao: t === "c" ? "confere" : t === "d" ? "diverge" : "ilegivel" };
  });
}

// Mostra o número com os caracteres diferentes destacados
function comparar(a, b) {
  const x = formatar(a), y = formatar(b);
  return [...y].map((ch, i) => ch !== x[i] ? `<b class="dif">${h(ch)}</b>` : h(ch)).join("");
}

export function abrirJogo(aoMudar, ganha = true) {
  let valeu = false;
  const el = abrirJanela(`<div class="jogo-intro">
    <div class="row"><span></span><button class="sec peq" data-fechar>Fechar</button></div>
    ${capa("🚃", JOGO_NOME, "Conferência de vagões pelo rádio")}
    <p class="mut">Você está na manobra conferindo a composição com a estação. A estação lê pelo rádio o vagão que está no <b>sistema</b>; você confere o número no <b>físico</b>.</p>
    <div class="compromisso"><div class="mut">Como jogar</div>
      <b>1. Escute:</b> a estação fala a posição e o número do vagão.<br>
      <b>2. Leia o físico:</b> confira série, número e dígito, caractere por caractere.<br>
      <b>3. Responda:</b> confere, não confere ou ilegível.</div>
    <p class="mut">São ${RODADAS} vagões, sem cronômetro. ${ganha ? "A 1ª partida do dia vale Bitolinhas." : "Para você é treino: só a operação ganha Bitolinhas."}</p>
    <p class="mut" style="font-size:12px">Numeração fictícia, para treinar a atenção. Na operação, siga sempre o procedimento de conferência da MRS.</p>
    <button id="comecar" style="width:100%;margin-top:6px">Começar</button></div>`);
  el.classList.add("sheet-jogo");
  const modal = el.closest(".modal");
  modal.addEventListener("click", ev => {
    if ((ev.target.closest("[data-fechar]") || ev.target === modal) && valeu) aoMudar();
  });
  el.querySelector("#comecar").addEventListener("click", () => iniciar(el, () => { valeu = true; }, ganha));
}

function iniciar(el, aoRegistrar, ganha) {
  const fila = montarSituacoes();
  let rodada = 0, acertos = 0;
  const resultados = [];

  const mostrar = () => {
    const s = fila[rodada];
    el.innerHTML = `<div class="row"><b>Vagão ${rodada + 1} de ${RODADAS} · ${acertos} ${acertos === 1 ? "acerto" : "acertos"}</b><button class="sec peq" data-fechar>Sair</button></div>
      <div class="radio"><span class="mut">📻 Estação (sistema)</span><span><b>Posição ${s.posicao}</b>, vagão <span class="num">${h(formatar(s.sistema))}</span></span></div>
      <div class="jogo-tela baixa"><canvas id="j-canvas" aria-label="Vagão visto de lado, com a numeração pintada"></canvas></div>
      <div class="mut" style="margin-bottom:8px">Físico: leia o número pintado no vagão e compare com o que a estação falou.</div>
      <div class="jogo-acoes tres">${Object.entries(ACOES).map(([k, a]) => `<button data-acao="${k}"><span>${a.ic}</span>${a.nome}</button>`).join("")}</div>
      <div id="j-retorno"></div>`;
    const cv = el.querySelector("#j-canvas");
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    desenharVagao(c, W, H, s);

    el.querySelectorAll("[data-acao]").forEach(b => b.addEventListener("click", () => {
      const acao = b.dataset.acao, certo = acao === s.acao;
      if (certo) acertos++;
      resultados.push({ s, acao, certo });
      el.querySelectorAll("[data-acao]").forEach(x => { x.disabled = true; });
      const fala = s.acao === "confere" ? `Posição ${s.posicao}, ${formatar(s.fisico)}: confere!`
        : s.acao === "diverge" ? `Posição ${s.posicao}: não confere! No físico está ${formatar(s.fisico)}.`
        : `Posição ${s.posicao}: número ilegível, vou conferir de perto e informar.`;
      el.querySelector("#j-retorno").innerHTML = `<div class="aviso ${certo ? "ok" : "erro"}" style="display:block">${certo ? "Certo!" : `Não foi dessa vez. O certo era: ${h(ACOES[s.acao].nome)}.`}</div>
        <div class="compromisso"><div class="mut">Sistema</div><span class="num">${h(formatar(s.sistema))}</span>
          <div class="mut" style="margin-top:6px">Físico</div><span class="num">${s.ilegivel ? "ilegível" : comparar(s.sistema, s.fisico)}</span>
          <div style="margin-top:8px">📻 <b>${h(fala)}</b></div>
          ${s.acao === "diverge" ? '<div class="mut">Divergência entre sistema e físico: comunique a estação para corrigir antes de seguir.</div>' : ""}
          ${s.acao === "ilegivel" ? '<div class="mut">Nunca confirme um número que você não conseguiu ler. Confira de perto ou peça apoio.</div>' : ""}</div>
        <button id="j-prox" style="width:100%;margin-top:12px">${rodada + 1 < RODADAS ? "Próximo vagão" : "Ver resultado"}</button>`;
      el.querySelector("#j-prox").addEventListener("click", () => { rodada++; if (rodada < RODADAS) mostrar(); else fim(); });
      el.querySelector("#j-prox").scrollIntoView({ block: "nearest", behavior: "smooth" });
    }));
  };

  const fim = async () => {
    const erros = resultados.filter(r => !r.certo);
    el.innerHTML = `<div class="checkin-ok"><div class="grande">${acertos >= RODADAS * 0.8 ? "🏆" : acertos >= RODADAS / 2 ? "👍" : "🚃"}</div>
      <h3>${acertos} de ${RODADAS} acertos</h3><div id="j-pts" class="mut">Registrando...</div></div>
      ${erros.length ? `<b>Para lembrar</b><div class="lista">${erros.map(r => `<div>Posição ${r.s.posicao}: <b>${h(ACOES[r.s.acao].nome)}</b>
        <div class="mut">Sistema <span class="num">${h(formatar(r.s.sistema))}</span> · Físico <span class="num">${r.s.ilegivel ? "ilegível" : comparar(r.s.sistema, r.s.fisico)}</span></div></div>`).join("")}</div>`
        : '<div class="toast">Conferência perfeita! Nenhum erro.</div>'}
      <button id="j-de-novo" class="sec" style="width:100%;margin-top:14px">Jogar de novo (treino)</button>
      <button data-fechar style="width:100%;margin-top:8px">Fechar</button>`;
    el.querySelector("#j-de-novo").addEventListener("click", () => iniciar(el, aoRegistrar, ganha));
    const { data, error } = await supabase.rpc("registrar_jogo", { p_jogo: JOGO_ID, p_acertos: acertos, p_total: RODADAS });
    const pts = el.querySelector("#j-pts");
    if (!pts) return;
    if (error) { pts.textContent = erroAmigavel(error); return; }
    aoRegistrar();
    pts.innerHTML = !ganha ? "Partida de treino." : data.valeu
      ? (data.pontos ? `<span class="pts">+${fmt(data.pontos)} Bitolinhas</span>${data.teto_atingido ? "<br>Parte do valor não entrou: teto diário atingido." : ""}` : "Teto diário de Bitolinhas atingido.")
      : "Partida de treino. Amanhã a 1ª partida vale Bitolinhas de novo.";
  };

  mostrar();
}

// ---------- Desenho: vagão visto de lado ----------
function desenharVagao(c, W, H, s) {
  const v = s.fisico;
  // céu e morros ao fundo
  const ceu = c.createLinearGradient(0, 0, 0, H * 0.6); ceu.addColorStop(0, "#7FB3E6"); ceu.addColorStop(1, "#D8E9F7");
  c.fillStyle = ceu; c.fillRect(0, 0, W, H);
  c.fillStyle = "#9FB7A4"; c.beginPath(); c.moveTo(0, H * 0.5); for (let x = 0; x <= W; x += 20) c.lineTo(x, H * 0.42 + Math.sin(x / 60) * 10 + Math.sin(x / 23) * 4); c.lineTo(W, H); c.lineTo(0, H); c.fill();
  c.fillStyle = "#6E9A6A"; c.beginPath(); c.moveTo(0, H * 0.58); for (let x = 0; x <= W; x += 20) c.lineTo(x, H * 0.54 + Math.sin(x / 45 + 2) * 7); c.lineTo(W, H); c.lineTo(0, H); c.fill();
  // poste de iluminação do pátio
  c.fillStyle = "#4A4F57"; c.fillRect(W * 0.86, H * 0.12, 4, H * 0.5); c.fillRect(W * 0.86 - 16, H * 0.12, 20, 4);
  c.fillStyle = "#FFF6C0"; c.fillRect(W * 0.86 - 18, H * 0.12 + 4, 10, 4);
  // brita e via
  ladrilhar(c, texturaBrita(), 0, H - 46, W, 46, 0);
  c.fillStyle = "#A9A39A"; for (let x = 0; x < W; x += 26) c.fillRect(x, H - 30, 16, 6);
  const tr = c.createLinearGradient(0, H - 38, 0, H - 31); tr.addColorStop(0, "#EEF1F5"); tr.addColorStop(1, "#6E757E");
  c.fillStyle = tr; c.fillRect(0, H - 38, W, 7);
  // vagões vizinhos cortados nas bordas
  const yTopo = H * 0.14, yBase = H - 62;
  for (const x of [-46, W - 10]) { c.fillStyle = "#4A4F57"; c.fillRect(x, yTopo + 8, 56, yBase - yTopo - 8); c.fillStyle = "rgba(255,255,255,.08)"; c.fillRect(x, yTopo + 8, 56, 4); }
  // caixa do vagão
  const x0 = 30, x1 = W - 30;
  const base = CORES[v.serie[0]] || "#5B6470";
  sombra(c, 14, 6);
  const corpo = c.createLinearGradient(0, yTopo, 0, yBase); corpo.addColorStop(0, clarear(base, 30)); corpo.addColorStop(0.5, base); corpo.addColorStop(1, clarear(base, -25));
  c.fillStyle = corpo; c.fillRect(x0, yTopo, x1 - x0, yBase - yTopo); semSombra(c);
  // nervuras verticais com luz e sombra
  for (let x = x0 + 24; x < x1 - 10; x += 30) { c.fillStyle = "rgba(0,0,0,.22)"; c.fillRect(x + 2, yTopo + 3, 3, yBase - yTopo - 6); c.fillStyle = "rgba(255,255,255,.14)"; c.fillRect(x, yTopo + 3, 2, yBase - yTopo - 6); }
  // borda superior, ferrugem e sujeira
  c.fillStyle = clarear(base, -35); c.fillRect(x0 - 2, yTopo - 4, x1 - x0 + 4, 6);
  const sujo = c.createLinearGradient(0, yBase - 30, 0, yBase); sujo.addColorStop(0, "rgba(70,45,25,0)"); sujo.addColorStop(1, "rgba(70,45,25,.45)");
  c.fillStyle = sujo; c.fillRect(x0, yBase - 30, x1 - x0, 30);
  // faixa da MRS
  c.fillStyle = "#FFEF00"; c.fillRect(x0, yTopo + 10, 46, 6); c.fillStyle = "#00245E"; c.fillRect(x0 + 46, yTopo + 10, 30, 6);
  // longarina, truques e rodas
  c.fillStyle = "#24262A"; c.fillRect(x0 - 8, yBase, x1 - x0 + 16, 9);
  for (const xc of [x0 + 56, x1 - 56]) {
    c.fillStyle = "#1E1F22"; arred(c, xc - 42, yBase + 6, 84, 14, 4); c.fill();
    for (const d of [-24, 24]) {
      const rd = c.createRadialGradient(xc + d - 3, H - 47, 2, xc + d, H - 44, 14); rd.addColorStop(0, "#6B6F76"); rd.addColorStop(1, "#141518");
      c.fillStyle = rd; c.beginPath(); c.arc(xc + d, H - 44, 14, 0, 7); c.fill();
      c.fillStyle = "#9AA0A8"; c.beginPath(); c.arc(xc + d, H - 44, 3, 0, 7); c.fill();
    }
  }
  c.fillStyle = "#1E1F22"; c.fillRect(x0 - 26, yBase - 4, 22, 8); c.fillRect(x1 + 4, yBase - 4, 22, 8);
  // numeração pintada (estêncil)
  const px = (x0 + x1) / 2, py = yTopo + (yBase - yTopo) * 0.58;
  const tam = Math.min(30, Math.max(18, (x1 - x0) / 11.5));
  c.fillStyle = "rgba(0,0,0,.38)"; arred(c, px - tam * 5.5, py - tam * 0.95, tam * 11, tam * 1.9, 6); c.fill();
  c.font = `bold ${tam}px "Courier New", monospace`; c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = "rgba(0,0,0,.35)"; c.fillText(formatar(v), px + 1, py + 2);
  c.fillStyle = "#F4F4F0"; c.fillText(formatar(v), px, py);
  c.font = `bold 10px Arial`; c.fillStyle = "rgba(255,255,255,.75)"; c.fillText("TARA 21,0 t · LOTAÇÃO 100,0 t", px, py + tam * 1.35);
  if (s.ilegivel) {
    // barro e ferrugem cobrindo parte do número
    const alvo = px - tam * 2 + sorteio(Math.round(tam * 4));
    for (let k = 0; k < 8; k++) {
      const g = c.createRadialGradient(alvo + (k - 3.5) * tam * 0.42, py, 2, alvo + (k - 3.5) * tam * 0.42, py, tam * 0.9);
      g.addColorStop(0, "rgba(96,64,38,.98)"); g.addColorStop(1, "rgba(96,64,38,0)");
      c.fillStyle = g; c.beginPath(); c.ellipse(alvo + (k - 3.5) * tam * 0.42, py + (k % 2 ? 4 : -4), tam * 0.85, tam * 0.75, k, 0, 7); c.fill();
    }
  }
}
function clarear(hex, n) {
  const v = parseInt(hex.slice(1), 16), f = x => Math.max(0, Math.min(255, x + n));
  return `rgb(${f(v >> 16)},${f((v >> 8) & 255)},${f(v & 255)})`;
}
