// Jogo "Rota Certa no AMV": Shisa Kanko (apontar e falar) na manobra, para conferir a rota de AMV manual.
// Em cada situação o jogador aponta (toca) a alavanca, a agulha e a linha de destino, olha de perto
// e decide: rota confirmada, inverter o AMV, travar o AMV ou parar e comunicar.
// Sem cronômetro: na manobra o que conta é conferir com calma, não a pressa.
import { supabase } from "./supabase.js";
import { h, fmt, abrirJanela, erroAmigavel } from "./ui.js";
import { COR as ARTE, arred, texto, sombra, semSombra, ladrilhar, texturaGrama, texturaBrita, viaVertical, trilho, trilhoCurvo, arvore, locomotiva, pessoa, capa } from "./jogo-arte.js";

export const JOGO_ID = "rota-certa-amv";
export const JOGO_NOME = "Rota Certa no AMV";

const ACOES = {
  confirmar: { nome: "Rota confirmada", ic: "✔" },
  inverter: { nome: "Inverter o AMV", ic: "⇄" },
  travar: { nome: "Travar o AMV", ic: "🔒" },
  parar: { nome: "Parar e comunicar", ic: "✋" },
};
const PONTOS = { alavanca: "Alavanca", agulha: "Agulha", destino: "Linha de destino" };
const RODADAS = 10;

// Situações: 11 tipos x linha pedida (1 ou 2) x AMV desviando para a direita ou para a esquerda = 44 combinações.
// Cada partida sorteia 10, sempre com algumas rotas certas no meio.
const TIPOS = {
  confirmar: {},
  inverter: { posicao: "outra" },
  inverter_aberto: { posicao: "outra", cadeado: "aberto" },
  travar: { cadeado: "aberto" },
  fresta: { agulha: "fresta" },
  pedra: { agulha: "pedra" },
  objeto: { agulha: "objeto" },
  trincada: { agulha: "trincada" },
  vagao: { destino: "vagao" },
  pessoa: { destino: "pessoa" },
  material: { destino: "material" },
};
export const TOTAL_SITUACOES = Object.keys(TIPOS).length * 2 * 2;

function montarSituacoes() {
  const outros = embaralhar(Object.keys(TIPOS).filter(t => t !== "confirmar")).slice(0, RODADAS - 3);
  const tipos = embaralhar(["confirmar", "confirmar", "confirmar", ...outros]);
  return tipos.map(t => {
    const rota = Math.random() < 0.5 ? 1 : 2, outra = rota === 1 ? 2 : 1, d = TIPOS[t];
    const s = { tipo: t, rota, espelho: Math.random() < 0.5, posicao: d.posicao === "outra" ? outra : rota,
      cadeado: d.cadeado || "fechado", agulha: d.agulha || "encostada", destino: d.destino || "livre" };
    s.acao = s.agulha !== "encostada" || s.destino !== "livre" ? "parar" : s.posicao !== s.rota ? "inverter" : s.cadeado !== "fechado" ? "travar" : "confirmar";
    return s;
  });
}

// O que se fala em voz alta ao apontar cada item (aparece depois da decisão)
const FALA_AGULHA = { encostada: "Agulha encostada, sem fresta!", fresta: "Agulha com fresta!", pedra: "Pedra entre a agulha e o trilho!",
  objeto: "Ferramenta presa na agulha!", trincada: "Agulha trincada!" };
function chamadas(s) {
  return {
    alavanca: `Alavanca na Linha ${s.posicao}, cadeado ${s.cadeado}!`,
    agulha: FALA_AGULHA[s.agulha],
    destino: { livre: `Linha ${s.rota} livre!`, vagao: `Vagão na Linha ${s.rota}!`, pessoa: `Pessoa na Linha ${s.rota}!`, material: `Material sobre a Linha ${s.rota}!` }[s.destino],
  };
}
const EXPLICA = {
  confirmar: s => `Tudo certo: AMV para a Linha ${s.rota}, agulha encostada, cadeado fechado e linha livre. Rota confirmada!`,
  inverter: s => `A rota pedida é a Linha ${s.rota}, mas a alavanca está na Linha ${s.posicao}. Inverta o AMV, trave e confira tudo de novo.`,
  travar: () => "A posição está certa, mas o cadeado está aberto. Trave o AMV antes de liberar a manobra.",
  parar: s => ({
    fresta: "Agulha com fresta não garante a rota: pare e comunique.",
    pedra: "Pedra entre a agulha e o trilho impede o encosto: pare, comunique e não force a alavanca.",
    objeto: "Ferramenta presa entre a agulha e o trilho: pare e comunique. Não libere a manobra.",
    trincada: "Agulha trincada pode quebrar com o peso do vagão: pare e comunique a manutenção.",
  }[s.agulha] || {
    vagao: "A linha de destino não está livre: há um vagão nela. Pare e comunique.",
    pessoa: "Há uma pessoa na linha de destino: pare e comunique.",
    material: "Há material (dormente) sobre a linha de destino: pare e comunique.",
  }[s.destino]),
};

function embaralhar(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function abrirJogo(aoMudar, ganha = true) {
  let valeu = false;
  const el = abrirJanela(`<div class="jogo-intro">
    <div class="row"><span></span><button class="sec peq" data-fechar>Fechar</button></div>
    ${capa("🔀", JOGO_NOME, "Shisa Kanko na manobra")}
    <p class="mut">Você está na manobra e recebe pelo rádio a rota pedida. Antes de liberar o movimento, confira o AMV manual com o <b>Shisa Kanko</b>: aponte e fale cada item.</p>
    <div class="compromisso"><div class="mut">Como jogar</div>
      <b>1. Aponte:</b> toque na alavanca, na agulha e na linha de destino para olhar de perto.<br>
      <b>2. Fale:</b> diga em voz alta o que está vendo.<br>
      <b>3. Decida:</b> rota confirmada, inverter o AMV, travar o AMV ou parar e comunicar.</div>
    <p class="mut">São ${RODADAS} situações sorteadas entre ${TOTAL_SITUACOES} possíveis, sem cronômetro: o que conta é conferir com atenção. ${ganha ? "A 1ª partida do dia vale Bitolinhas." : "Para você é treino: só a operação ganha Bitolinhas."}</p>
    <p class="mut" style="font-size:12px">Situações simplificadas para treinar a atenção. Na operação, siga sempre o regulamento e os procedimentos da MRS.</p>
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
    const vistos = new Set();
    el.innerHTML = `<div class="row"><b>Situação ${rodada + 1} de ${RODADAS} · ${acertos} ${acertos === 1 ? "acerto" : "acertos"}</b><button class="sec peq" data-fechar>Sair</button></div>
      <div class="radio"><span class="mut">📻 Rádio</span><span>Manobra para a <b>Linha ${s.rota}</b></span></div>
      <div class="jogo-tela"><canvas id="j-canvas" aria-label="AMV manual visto de cima. Toque na alavanca, na agulha e na linha de destino."></canvas></div>
      <div class="pontos-ver">${Object.entries(PONTOS).map(([k, n]) => `<button class="sec peq" data-ver="${k}">👉 ${n}</button>`).join("")}</div>
      <div class="lupa"><canvas id="j-zoom" aria-hidden="true"></canvas><div class="mut" id="j-lupa-tx">Aponte os três itens para olhar de perto.</div></div>
      <div class="jogo-acoes">${Object.entries(ACOES).map(([k, a]) => `<button data-acao="${k}" disabled><span>${a.ic}</span>${a.nome}</button>`).join("")}</div>
      <div id="j-retorno"></div>`;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const preparar = cv => { const w = cv.clientWidth, hh = cv.clientHeight; cv.width = w * dpr; cv.height = hh * dpr; const c = cv.getContext("2d"); c.setTransform(dpr, 0, 0, dpr, 0, 0); return [c, w, hh]; };
    const cv = el.querySelector("#j-canvas");
    const [ctx, W, H] = preparar(cv);
    const [zctx, zw, zh] = preparar(el.querySelector("#j-zoom"));
    ladrilhar(zctx, texturaBrita(), 0, 0, zw, zh, 0); zctx.fillStyle = "rgba(0,22,61,.55)"; zctx.fillRect(0, 0, zw, zh);
    texto(zctx, "👉 Aponte um item para olhar de perto", zw / 2, zh / 2, "#fff", 14);
    const alvos = desenharAMV(ctx, W, H, s, vistos);

    const ver = k => {
      if (el.querySelector(`[data-ver="${k}"]`).disabled) return;
      vistos.add(k);
      el.querySelector(`[data-ver="${k}"]`).classList.add("on");
      desenharAMV(ctx, W, H, s, vistos, k);
      desenharZoom(zctx, zw, zh, k, s);
      const falta = Object.keys(PONTOS).filter(x => !vistos.has(x));
      el.querySelector("#j-lupa-tx").innerHTML = `<b>${PONTOS[k]}</b>: fale em voz alta o que você vê.${falta.length ? ` Falta apontar: ${falta.map(x => PONTOS[x].toLowerCase()).join(" e ")}.` : " Agora decida."}`;
      if (!falta.length) el.querySelectorAll("[data-acao]").forEach(b => { b.disabled = false; });
    };
    el.querySelectorAll("[data-ver]").forEach(b => b.addEventListener("click", () => ver(b.dataset.ver)));
    cv.addEventListener("click", ev => {
      const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
      const alvo = Object.entries(alvos).find(([, a]) => Math.hypot(a.x - x, a.y - y) < 36);
      if (alvo) ver(alvo[0]);
    });

    el.querySelectorAll("[data-acao]").forEach(b => b.addEventListener("click", () => {
      const acao = b.dataset.acao, certo = acao === s.acao;
      if (certo) acertos++;
      resultados.push({ s, acao, certo });
      el.querySelectorAll("[data-acao], [data-ver]").forEach(x => { x.disabled = true; });
      const ch = chamadas(s);
      el.querySelector("#j-retorno").innerHTML = `<div class="aviso ${certo ? "ok" : "erro"}" style="display:block">${certo ? "Certo!" : `Não foi dessa vez. O certo era: ${h(ACOES[s.acao].nome)}.`}</div>
        <div class="compromisso"><div class="mut">Apontar e falar</div>👉 ${h(ch.alavanca)}<br>👉 ${h(ch.agulha)}<br>👉 ${h(ch.destino)}<br><b>${h(EXPLICA[s.acao](s))}</b></div>
        <button id="j-prox" style="width:100%;margin-top:12px">${rodada + 1 < RODADAS ? "Próxima situação" : "Ver resultado"}</button>`;
      el.querySelector("#j-prox").addEventListener("click", () => { rodada++; if (rodada < RODADAS) mostrar(); else fim(); });
      el.querySelector("#j-prox").scrollIntoView({ block: "nearest", behavior: "smooth" });
    }));
  };

  const fim = async () => {
    const erros = resultados.filter(r => !r.certo);
    el.innerHTML = `<div class="checkin-ok"><div class="grande">${acertos >= RODADAS * 0.8 ? "🏆" : acertos >= RODADAS / 2 ? "👍" : "🔀"}</div>
      <h3>${acertos} de ${RODADAS} acertos</h3><div id="j-pts" class="mut">Registrando...</div></div>
      ${erros.length ? `<b>Para lembrar</b><div class="lista">${erros.map(r => `<div><b>${h(ACOES[r.s.acao].nome)}</b>: ${h(EXPLICA[r.s.acao](r.s))}</div>`).join("")}</div>` : '<div class="toast">Conferência perfeita! Nenhum erro.</div>'}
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

// ---------- Desenho ----------
const COR = { ...ARTE, rota: "rgba(255,239,0,.45)" };
function linha(c, pts) { c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); }
const padrao = (c, tex) => c.createPattern(tex, "repeat");

// Vista de cima do AMV: entrada embaixo; Linha 1 segue reta, Linha 2 desvia para a direita.
// Devolve a posição dos três pontos que o jogador deve apontar.
function desenharAMV(c, W, H, s, vistos, ativo) {
  const g = 15;
  const xr = W * 0.38, ys = H * 0.64, x2 = W * 0.82, yTopo = 26;
  const curva = t => ({ x: xr + (x2 - xr) * t * t, y: ys - (ys - yTopo) * t });
  const angulo = t => Math.atan2(2 * (x2 - xr) * t, ys - yTopo);
  const desvio = (d, t0 = 0, t1 = 1.001) => { const pts = []; for (let t = t0; t <= t1; t += 0.03) { const p = curva(t), a = angulo(t); pts.push({ x: p.x + d * Math.cos(a), y: p.y + d * Math.sin(a) }); } return pts; };
  // AMV que desvia para a esquerda: desenha espelhado; os textos entram depois, sem espelhar
  const rotulos = [];
  const rotulo = (t, x, y, cor = "#fff", tam = 13) => rotulos.push([t, x, y, cor, tam]);
  c.save(); if (s.espelho) { c.translate(W, 0); c.scale(-1, 1); }
  // terreno
  ladrilhar(c, texturaGrama(), 0, 0, W, H, 0);
  arvore(c, W * 0.08, H * 0.18, 22, 1); arvore(c, W * 0.12, H * 0.92, 18, 2); arvore(c, W * 0.95, H * 0.62, 24, 3); arvore(c, W * 0.62, H * 0.9, 16, 4);
  // brita
  c.lineCap = "round"; c.strokeStyle = padrao(c, texturaBrita()); c.lineWidth = g * 2 + 30;
  linha(c, [{ x: xr, y: H + 30 }, { x: xr, y: -30 }]); linha(c, desvio(0));
  // dormentes
  const dorm = (x, y, a) => { c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(-g - 11, 3, (g + 11) * 2, 7); c.fillStyle = "#A9A39A"; c.fillRect(-g - 11, 0, (g + 11) * 2, 7); c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(-g - 11, 0, (g + 11) * 2, 2); c.restore(); };
  for (let y = H; y > -10; y -= 17) dorm(xr, y, 0);
  for (let t = 0.22; t <= 1; t += 0.065) { const p = curva(t); dorm(p.x, p.y, angulo(t) * 0.9); }
  // rota alinhada pela alavanca (faixa amarela suave)
  c.strokeStyle = COR.rota; c.lineWidth = 14; c.lineCap = "round";
  linha(c, [{ x: xr, y: H }, { x: xr, y: ys }, ...(s.posicao === 1 ? [{ x: xr, y: 0 }] : desvio(0))]);
  // trilhos fixos
  trilho(c, xr - g, -10, H + 10);
  trilhoCurvo(c, [{ x: xr + g, y: H + 10 }, { x: xr + g, y: ys }, ...desvio(g, 0.03)]);
  trilho(c, xr + g, -10, ys - 70);
  trilhoCurvo(c, desvio(-g, 0.42));
  // agulhas: uma encosta no trilho de encosto, a outra fica aberta
  const ab = s.agulha === "encostada" ? 0 : 6;
  const lamina = (x1, y1, x2_, y2) => { c.lineCap = "round"; c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 6; linha(c, [{ x: x1 + 1, y: y1 + 2 }, { x: x2_ + 1, y: y2 + 2 }]); c.strokeStyle = "#F4F6F9"; c.lineWidth = 4; linha(c, [{ x: x1, y: y1 }, { x: x2_, y: y2 }]); };
  if (s.posicao === 1) { lamina(xr + g - 1 - ab, ys, xr + g - 2, ys - 62); lamina(xr - g + 9, ys, xr - g + 12, ys - 62); }
  else { lamina(xr - g + 1 + ab, ys, xr - g + 2, ys - 62); lamina(xr + g - 9, ys, xr + g - 4, ys - 62); }
  const xAg = s.posicao === 1 ? xr + g - 3 : xr - g + 3;
  if (s.agulha === "pedra") { c.fillStyle = "#4E4E4E"; c.beginPath(); c.arc(xAg, ys - 6, 4, 0, 7); c.fill(); }
  if (s.agulha === "objeto") { c.fillStyle = "#C62828"; c.fillRect(xAg - 9, ys - 12, 18, 4); c.fillStyle = "#555"; c.fillRect(xAg - 2, ys - 13, 4, 6); }
  // placas das linhas
  for (const [x, t] of [[xr, "L1"], [x2, "L2"]]) { sombra(c, 6, 3); arred(c, x - 22, 4, 44, 22, 6); c.fillStyle = COR.marinho; c.fill(); semSombra(c); rotulo(t, x, 15, COR.amarelo); }
  // ocupação da linha de destino
  const dest = s.rota === 1 ? { x: xr, y: yTopo + 52 } : curva(0.8);
  if (s.destino === "vagao") vagaoTopo(c, dest.x, dest.y, s.rota === 1 ? 0 : angulo(0.8));
  if (s.destino === "pessoa") pessoa(c, dest.x + 4, dest.y);
  if (s.destino === "material") dormenteSolto(c, dest.x, dest.y, s.rota === 1 ? 0 : angulo(0.8));
  // alavanca do AMV manual, ao lado da via
  const al = { x: xr - g - 48, y: ys - 26 };
  sombra(c, 6, 3);
  const base = c.createLinearGradient(al.x - 16, 0, al.x + 16, 0); base.addColorStop(0, "#3A3D42"); base.addColorStop(0.5, "#5E636B"); base.addColorStop(1, "#33363B");
  c.fillStyle = base; arred(c, al.x - 16, al.y - 10, 32, 20, 4); c.fill(); semSombra(c);
  c.strokeStyle = "#3A3D42"; c.lineWidth = 3; linha(c, [{ x: al.x + 16, y: al.y }, { x: xr - g - 4, y: ys - 4 }]);  // haste até a agulha
  c.strokeStyle = COR.amarelo; c.lineWidth = 6; c.lineCap = "round";
  linha(c, [al, { x: al.x + (s.posicao === 1 ? -14 : 14), y: al.y - 20 }]);
  c.fillStyle = "#C62828"; c.beginPath(); c.arc(al.x + (s.posicao === 1 ? -14 : 14), al.y - 20, 4, 0, 7); c.fill();
  // locomotiva esperando a liberação
  locomotiva(c, xr, H - 58, 46, 100, false);
  // pontos para apontar
  const alvos = { alavanca: al, agulha: { x: xr, y: ys - 30 }, destino: dest };
  for (const [k, a] of Object.entries(alvos)) {
    const r = k === "destino" ? 32 : 27, ok = vistos.has(k);
    c.fillStyle = ok ? "rgba(48,209,88,.18)" : "rgba(255,255,255,.12)"; c.beginPath(); c.arc(a.x, a.y, r, 0, 7); c.fill();
    c.lineWidth = 3; c.strokeStyle = ok ? "#30D158" : "#FFFFFF"; c.setLineDash(ok ? [] : [6, 5]);
    c.beginPath(); c.arc(a.x, a.y, r, 0, 7); c.stroke(); c.setLineDash([]);
    if (ok) { c.fillStyle = "#30D158"; c.beginPath(); c.arc(a.x + r * 0.7, a.y - r * 0.7, 8, 0, 7); c.fill(); rotulo("✓", a.x + r * 0.7, a.y - r * 0.7, "#fff", 11); }
  }
  c.restore();
  const mx = x => (s.espelho ? W - x : x);
  for (const [t, x, y, cor, tam] of rotulos) texto(c, t, mx(x), y, cor, tam);
  if (ativo) { const a = alvos[ativo], r = ativo === "destino" ? 32 : 27; texto(c, "👉", mx(a.x) - r - 10, a.y + 10, "#fff", 24); }
  return Object.fromEntries(Object.entries(alvos).map(([k, a]) => [k, { x: mx(a.x), y: a.y }]));
}

function dormenteSolto(c, x, y, a = 0) {
  c.save(); c.translate(x, y); c.rotate(a + 0.35);
  sombra(c, 6, 3); c.fillStyle = "#6B4A2B"; c.fillRect(-30, -6, 60, 12); semSombra(c);
  c.fillStyle = "rgba(0,0,0,.2)"; c.fillRect(-30, 2, 60, 3);
  c.restore();
}

function vagaoTopo(c, x, y, a = 0) {
  c.save(); c.translate(x, y); c.rotate(a);
  sombra(c, 8, 4);
  const g = c.createLinearGradient(-20, 0, 20, 0); g.addColorStop(0, "#5A3216"); g.addColorStop(0.5, "#8A5230"); g.addColorStop(1, "#5A3216");
  c.fillStyle = g; arred(c, -20, -32, 40, 64, 4); c.fill(); semSombra(c);
  c.strokeStyle = "rgba(0,0,0,.25)"; c.lineWidth = 2; for (let yy = -26; yy < 30; yy += 8) { c.beginPath(); c.moveTo(-17, yy); c.lineTo(17, yy); c.stroke(); }
  c.restore();
}

// Visão de perto do item apontado
function desenharZoom(c, W, H, k, s) {
  const m = W / 2;
  if (k === "alavanca") {
    ladrilhar(c, texturaBrita(), 0, 0, W, H, 0);
    c.fillStyle = "rgba(0,0,0,.15)"; c.fillRect(0, 0, W, H);
    sombra(c, 10, 5);
    const base = c.createLinearGradient(0, H - 46, 0, H - 14); base.addColorStop(0, "#5E636B"); base.addColorStop(1, "#2E3135");
    c.fillStyle = base; arred(c, m - 96, H - 46, 192, 32, 9); c.fill(); semSombra(c);
    for (const [d, t] of [[-70, "L1"], [70, "L2"]]) { arred(c, m + d - 18, H - 40, 36, 20, 5); c.fillStyle = COR.marinho; c.fill(); texto(c, t, m + d, H - 30, COR.amarelo, 13); }
    const px = m + (s.posicao === 1 ? -58 : 58), py = H - 110;
    c.lineCap = "round"; c.strokeStyle = "rgba(0,0,0,.35)"; c.lineWidth = 13; linha(c, [{ x: m + 3, y: H - 36 }, { x: px + 3, y: py + 4 }]);
    const al = c.createLinearGradient(m - 10, 0, m + 10, 0); al.addColorStop(0, "#E6D400"); al.addColorStop(0.5, "#FFF36B"); al.addColorStop(1, "#D9C800");
    c.strokeStyle = al; c.lineWidth = 11; linha(c, [{ x: m, y: H - 40 }, { x: px, y: py }]);
    c.fillStyle = "#C62828"; c.beginPath(); c.arc(px, py, 8, 0, 7); c.fill();
    c.fillStyle = "#3A3D42"; c.beginPath(); c.arc(m, H - 40, 9, 0, 7); c.fill();
    // cadeado na trava, do lado da posição
    const cx = m + (s.posicao === 1 ? -28 : 28), cy = H - 62;
    c.strokeStyle = "#D7DBE0"; c.lineWidth = 5; c.lineCap = "butt"; c.beginPath();
    if (s.cadeado === "fechado") c.arc(cx, cy - 8, 9, Math.PI, 0); else c.arc(cx + 10, cy - 20, 9, Math.PI * 1.05, 0.15);
    c.stroke();
    sombra(c, 6, 3);
    const lk = c.createLinearGradient(cx - 13, cy - 8, cx + 13, cy + 14); lk.addColorStop(0, "#F2C94C"); lk.addColorStop(1, "#B8860B");
    c.fillStyle = lk; arred(c, cx - 13, cy - 8, 26, 22, 4); c.fill(); semSombra(c);
    c.fillStyle = "#5A3E00"; c.beginPath(); c.arc(cx, cy + 2, 2.5, 0, 7); c.fill(); c.fillRect(cx - 1, cy + 2, 2, 6);
  } else if (k === "agulha") {
    ladrilhar(c, texturaBrita(), 0, 0, W, H, 0);
    for (let x = 8; x < W; x += 48) { c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(x + 3, 0, 24, H); c.fillStyle = "#A9A39A"; c.fillRect(x, 0, 24, H); }
    const yb = H / 2 - 34;
    const tr = c.createLinearGradient(0, yb, 0, yb + 18); tr.addColorStop(0, "#F0F3F7"); tr.addColorStop(0.4, "#B9C0C9"); tr.addColorStop(1, "#6E757E");
    sombra(c, 6, 4); c.fillStyle = tr; c.fillRect(0, yb, W, 18); semSombra(c);   // trilho de encosto
    const gap = s.agulha === "encostada" ? 0 : s.agulha === "fresta" ? 10 : 24;
    const ag = c.createLinearGradient(0, H / 2 - 16, 0, H / 2 + 8); ag.addColorStop(0, "#FFFFFF"); ag.addColorStop(1, "#8E959E");
    sombra(c, 6, 4); c.fillStyle = ag;
    c.beginPath(); c.moveTo(14, H / 2 - 16 + gap); c.lineTo(W, H / 2 - 16 + gap * 0.2); c.lineTo(W, H / 2 + 6 + gap * 0.2); c.lineTo(14, H / 2 - 8 + gap); c.closePath(); c.fill(); semSombra(c);
    if (s.agulha === "objeto") { sombra(c, 4, 2); c.fillStyle = "#C62828"; arred(c, 40, H / 2 - 26, 70, 10, 3); c.fill(); c.fillStyle = "#4A4F57"; c.fillRect(100, H / 2 - 30, 24, 18); semSombra(c); }
    if (s.agulha === "trincada") { c.strokeStyle = "#111"; c.lineWidth = 3.5; c.lineJoin = "miter"; c.beginPath(); c.moveTo(W * 0.5, H / 2 - 17); c.lineTo(W * 0.53, H / 2 - 10); c.lineTo(W * 0.505, H / 2 - 4); c.lineTo(W * 0.54, H / 2 + 2); c.lineTo(W * 0.52, H / 2 + 8); c.stroke(); }
    if (s.agulha === "pedra") { const p = c.createRadialGradient(58, H / 2 - 10, 2, 64, H / 2 - 6, 16); p.addColorStop(0, "#9A9A9A"); p.addColorStop(1, "#3E3E3E"); c.fillStyle = p; c.beginPath(); c.ellipse(64, H / 2 - 6, 16, 11, 0.3, 0, 7); c.fill(); }
    etiqueta(c, "trilho de encosto", W - 78, yb - 12); etiqueta(c, "agulha", W - 42, H / 2 + 26);
  } else {
    ladrilhar(c, texturaGrama(), 0, 0, W, H, 0);
    viaVertical(c, m, H, 0, 40);
    if (s.destino === "vagao") { c.save(); c.translate(m, H / 2); c.scale(1.9, 1.9); vagaoTopo(c, 0, 0, 0); c.restore(); }
    if (s.destino === "pessoa") { c.save(); c.translate(m, H / 2); c.scale(1.8, 1.8); pessoa(c, 0, 0); c.restore(); }
    if (s.destino === "material") { c.save(); c.translate(m, H / 2); c.scale(2, 2); dormenteSolto(c, 0, 0, 0); c.restore(); }
    sombra(c, 6, 3); arred(c, 8, 8, 74, 24, 6); c.fillStyle = COR.marinho; c.fill(); semSombra(c); texto(c, `Linha ${s.rota}`, 45, 20, COR.amarelo, 12);
  }
}
function etiqueta(c, t, x, y) { c.font = 'bold 11px "Wix Madefor Text", Arial'; const w = c.measureText(t).width + 12; c.fillStyle = "rgba(0,22,61,.8)"; arred(c, x - w / 2, y - 9, w, 18, 9); c.fill(); texto(c, t, x, y, "#fff", 11); }
