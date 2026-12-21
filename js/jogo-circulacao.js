// Jogo "Olho na Via" (circulação): o trem avança e, a cada situação, o jogador escolhe a ação certa
// diante de sinais, passagens em nível, bandeiras, placas e pessoas na via.
// Sem bônus por velocidade: o tempo é folgado, o que conta é a atenção.
import { supabase } from "./supabase.js";
import { h, fmt, abrirJanela, erroAmigavel } from "./ui.js";
import { arred, texto, sombra, semSombra, ladrilhar, texturaGrama, viaVertical, trilho, paisagemLateral, arvore, locomotiva, pessoa, capa } from "./jogo-arte.js";

export const JOGO_ID = "olho-na-via";
export const JOGO_NOME = "Olho na Via";

const ACOES = {
  seguir: { nome: "Seguir", ic: "▶" },
  reduzir: { nome: "Reduzir", ic: "▼" },
  parar: { nome: "Parar", ic: "■" },
  buzinar: { nome: "Buzinar", ic: "📢" },
};

// Situações (simplificadas, para treinar atenção). Cerca de 40 combinações; cada partida sorteia 10.
const LADOS = { dir: "à direita", esq: "à esquerda" };
const CENAS = [
  ...["dir", "esq"].flatMap(lado => [
    { id: "sinal", cor: "verde", lado, acao: "seguir", chamada: "Sinal verde. Via livre, seguir!", dica: "Sinal verde indica via livre." },
    { id: "sinal", cor: "amarelo", lado, acao: "reduzir", chamada: "Sinal amarelo. Reduzir!", dica: "Amarelo pede atenção: reduza e prepare-se para parar." },
    { id: "sinal", cor: "vermelho", lado, acao: "parar", chamada: "Sinal vermelho. Parar!", dica: "Vermelho é parada obrigatória." },
    { id: "sinal", cor: "apagado", lado, acao: "parar", chamada: "Sinal apagado. Parar!", dica: "Sinal apagado vale como a indicação mais restritiva: pare e comunique." },
    { id: "bandeira", cor: "#E53935", lado, acao: "parar", chamada: "Bandeira vermelha. Parar!", dica: "Sinaleiro com bandeira vermelha: pare." },
    { id: "bandeira", cor: "#FFD60A", lado, acao: "reduzir", chamada: "Bandeira amarela. Reduzir!", dica: "Bandeira amarela: equipe adiante, reduza." },
    { id: "bandeira", cor: "#30D158", lado, acao: "seguir", chamada: "Bandeira verde. Seguir!", dica: "Bandeira verde: pode seguir." },
    { id: "placa_buzina", lado, acao: "buzinar", chamada: "Placa de buzina. Buzinar!", dica: "A placa 'B' pede o toque de buzina." },
    { id: "equipe", lado, acao: "buzinar", chamada: `Equipe ${LADOS[lado]} da via. Buzinar!`, dica: "Avise com a buzina a equipe que trabalha ao lado da via." },
    { id: "pedestre_lado", lado, acao: "buzinar", chamada: "Pessoa perto da via. Buzinar!", dica: "Pessoa andando perto da via: buzine para alertar." },
  ]),
  ...[20, 30, 40].map(v => ({ id: "placa_vel", valor: v, lado: "dir", acao: "reduzir", chamada: `Restrição de ${v} km/h. Reduzir!`, dica: "Placa de restrição: reduza para a velocidade indicada." })),
  { id: "placa_fim", lado: "dir", acao: "seguir", chamada: "Fim da restrição. Seguir!", dica: "A placa de fim de restrição libera a velocidade normal do trecho." },
  { id: "equipe", lado: "ambos", acao: "buzinar", chamada: "Equipe dos dois lados. Buzinar!", dica: "Avise com a buzina as equipes que trabalham perto da via." },
  { id: "pessoa_via", n: 1, acao: "parar", chamada: "Pessoa na via. Parar!", dica: "Pessoa sobre a via: pare o trem e acione a buzina." },
  { id: "pessoa_via", n: 2, acao: "parar", chamada: "Pessoas na via. Parar!", dica: "Pessoas sobre a via: pare o trem e acione a buzina." },
  { id: "pn", veiculo: null, acao: "buzinar", chamada: "Passagem em nível. Buzinar!", dica: "Ao se aproximar de uma passagem em nível, buzine." },
  { id: "pn", veiculo: null, cancela: true, acao: "buzinar", chamada: "Passagem com cancela. Buzinar!", dica: "Mesmo com a cancela fechada, buzine na passagem em nível." },
  { id: "pn", veiculo: "carro", acao: "parar", chamada: "Carro na passagem. Parar!", dica: "Veículo parado na passagem em nível: pare." },
  { id: "pn", veiculo: "caminhao", acao: "parar", chamada: "Caminhão na passagem. Parar!", dica: "Caminhão parado na passagem em nível: pare." },
  { id: "pn", veiculo: "moto", acao: "parar", chamada: "Moto na passagem. Parar!", dica: "Moto atravessando a passagem em nível: pare." },
  { id: "pn", veiculo: "pedestre", acao: "parar", chamada: "Pedestre na passagem. Parar!", dica: "Pedestre atravessando a passagem em nível: pare." },
  { id: "obstaculo", tipo: "pedras", acao: "parar", chamada: "Pedras na via. Parar!", dica: "Pedras sobre a via: pare e comunique." },
  { id: "obstaculo", tipo: "arvore", acao: "parar", chamada: "Árvore caída na via. Parar!", dica: "Árvore sobre a via: pare e comunique." },
  { id: "obstaculo", tipo: "trilho", acao: "parar", chamada: "Trilho quebrado. Parar!", dica: "Trilho quebrado: pare e comunique imediatamente." },
  { id: "auto_linha", acao: "parar", chamada: "Veículo de manutenção na via. Parar!", dica: "Auto de linha parado na via: pare." },
];
const RODADAS = 10;

// Sorteia 10 situações, no máximo 2 de cada tipo, para a partida variar bastante
function sortearCenas() {
  const usadas = {}, escolhidas = [];
  for (const c of embaralhar(CENAS)) {
    if ((usadas[c.id] || 0) >= 2) continue;
    usadas[c.id] = (usadas[c.id] || 0) + 1;
    escolhidas.push(c);
    if (escolhidas.length === RODADAS) break;
  }
  return escolhidas;
}

function embaralhar(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function abrirJogo(aoMudar, ganha = true) {
  let valeu = false;
  const el = abrirJanela(`<div class="jogo-intro">
    <div class="row"><span></span><button class="sec peq" data-fechar>Fechar</button></div>
    ${capa("🚦", JOGO_NOME, "Circulação de trem")}
    <p class="mut">Você está no comando do trem. Em cada situação, observe a sinalização e a via e escolha a ação certa: seguir, reduzir, parar ou buzinar.</p>
    <p class="mut">São ${RODADAS} situações sorteadas entre ${CENAS.length} possíveis. Não precisa correr: o que conta é a atenção. ${ganha ? "A 1ª partida do dia vale Bitolinhas." : "Para você é treino: só a operação ganha Bitolinhas."}</p>
    <p class="mut" style="font-size:12px">Situações simplificadas para treinar a atenção. Na operação, siga sempre o regulamento e os procedimentos da MRS.</p>
    <button id="comecar" style="width:100%;margin-top:6px">Começar</button></div>`);
  el.classList.add("sheet-jogo");
  const modal = el.closest(".modal");
  let parar = () => {};
  modal.addEventListener("click", ev => {
    if (ev.target.closest("[data-fechar]") || ev.target === modal) { parar(); if (valeu) aoMudar(); }
  });
  el.querySelector("#comecar").addEventListener("click", () => { parar = iniciar(el, () => { valeu = true; }, ganha); });
}

function iniciar(el, aoRegistrar, ganha) {
  el.innerHTML = `<div class="row"><b id="j-placar">Situação 1 de ${RODADAS}</b><button class="sec peq" data-fechar>Sair</button></div>
    <div class="jogo-tela"><canvas id="j-canvas" aria-label="Trem na via"></canvas><div id="j-chamada" class="chamada" aria-live="polite"></div></div>
    <div class="jogo-acoes">${Object.entries(ACOES).map(([k, a]) => `<button data-acao="${k}"><span>${a.ic}</span>${a.nome}</button>`).join("")}</div>`;
  const cv = el.querySelector("#j-canvas"), ctx = cv.getContext("2d");
  const chamada = el.querySelector("#j-chamada"), placar = el.querySelector("#j-placar");
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  let W = 0, H = 0;
  const medir = () => { W = cv.clientWidth; H = cv.clientHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); };
  medir();
  window.addEventListener("resize", medir);

  const fila = sortearCenas();
  let rodada = 0, acertos = 0, cena = null, y = 0, fase = "vindo", vel = 1, alvoVel = 1, dist = 0, espera = 0, buzina = 0, vivo = true;
  const resultados = [];
  const tempoRodada = () => 5.2 - rodada * 0.12;  // segundos até chegar ao trem (folgado)
  const tremY = () => H - 96;
  const zona = () => tremY() - 40;

  const proxima = () => {
    cena = fila[rodada];
    y = -50; fase = "vindo"; vel = 1; alvoVel = 1;
    chamada.className = "chamada"; chamada.textContent = "";
    placar.textContent = `Situação ${rodada + 1} de ${RODADAS} · ${acertos} ${acertos === 1 ? "acerto" : "acertos"}`;
    el.querySelectorAll("[data-acao]").forEach(b => { b.disabled = false; });
  };

  const responder = acao => {
    if (fase !== "vindo") return;
    fase = "resposta";
    el.querySelectorAll("[data-acao]").forEach(b => { b.disabled = true; });
    const certo = acao === cena.acao;
    if (certo) acertos++;
    resultados.push({ cena, acao, certo });
    if (acao === "buzinar") buzina = 1;
    alvoVel = !certo ? 0 : cena.acao === "parar" ? 0 : cena.acao === "reduzir" ? 0.45 : 1;
    if (!certo) vel = Math.min(vel, 0.3);
    chamada.className = "chamada " + (certo ? "ok" : "erro");
    chamada.innerHTML = certo ? `✔ ${h(cena.chamada)}` : acao ? `✋ ${h(cena.dica)}<br><small>Certo: ${h(ACOES[cena.acao].nome)}</small>` : `⏱ Faltou atenção! ${h(cena.dica)}`;
    placar.textContent = `Situação ${rodada + 1} de ${RODADAS} · ${acertos} ${acertos === 1 ? "acerto" : "acertos"}`;
    espera = certo ? 1.7 : 2.6;
  };
  el.querySelectorAll("[data-acao]").forEach(b => b.addEventListener("click", () => responder(b.dataset.acao)));

  let ult = performance.now();
  const passo = agora => {
    if (!vivo) return;
    const dt = Math.min(0.05, (agora - ult) / 1000); ult = agora;
    vel += (alvoVel - vel) * Math.min(1, dt * 2.5);
    const v = (zona() + 50) / tempoRodada();
    dist += v * vel * dt;
    if (cena) {
      y += v * vel * dt;
      if (fase === "vindo" && y >= zona()) responder(null);
      if (fase === "resposta") { espera -= dt; if (espera <= 0) { rodada++; if (rodada >= RODADAS) return fim(); proxima(); } }
    }
    buzina = Math.max(0, buzina - dt);
    desenhar(ctx, W, H, dist, cena, y, tremY(), buzina, vel);
    requestAnimationFrame(passo);
  };
  proxima();
  requestAnimationFrame(passo);

  const fim = async () => {
    vivo = false;
    window.removeEventListener("resize", medir);
    const erros = resultados.filter(r => !r.certo);
    el.innerHTML = `<div class="checkin-ok"><div class="grande">${acertos >= RODADAS * 0.8 ? "🏆" : acertos >= RODADAS / 2 ? "👍" : "🚦"}</div>
      <h3>${acertos} de ${RODADAS} acertos</h3><div id="j-pts" class="mut">Registrando...</div></div>
      ${erros.length ? `<b>Para lembrar</b><div class="lista">${erros.map(r => `<div><b>${h(ACOES[r.cena.acao].nome)}</b>: ${h(r.cena.dica)}</div>`).join("")}</div>` : '<div class="toast">Atenção total! Nenhum erro.</div>'}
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

  return () => { vivo = false; window.removeEventListener("resize", medir); };
}

// ---------- Desenho ----------
const MARGEM = 110;  // faixa de mato de cada lado com árvores

function desenhar(c, W, H, dist, cena, y, tremY, buzina, vel) {
  const cx = W / 2, g = 32;
  ladrilhar(c, texturaGrama(), 0, 0, W, H, dist);
  paisagemLateral(c, W, H, dist, Math.max(40, cx - g - 50));
  viaVertical(c, cx, H, dist, g);
  if (cena) desenharCena(c, cena, cx, y, g, W);
  locomotiva(c, cx, tremY, 60, 120);
  if (buzina > 0) {
    c.strokeStyle = `rgba(255,239,0,${buzina})`; c.lineWidth = 3; c.lineCap = "round";
    for (let r = 1; r <= 3; r++) { c.beginPath(); c.arc(cx, tremY, 22 + r * 14 + (1 - buzina) * 24, Math.PI * 1.2, Math.PI * 1.8); c.stroke(); }
  }
  velocimetro(c, W, vel);
  // vinheta suave nas bordas
  const v = c.createRadialGradient(cx, H / 2, Math.min(W, H) * 0.35, cx, H / 2, Math.max(W, H) * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(0,0,0,.35)");
  c.fillStyle = v; c.fillRect(0, 0, W, H);
}

function velocimetro(c, W, vel) {
  const x = 46, y = H_VEL, r = 30, kmh = Math.round(vel * 40);
  c.fillStyle = "rgba(0,22,61,.82)"; c.beginPath(); c.arc(x, y, r + 6, 0, 7); c.fill();
  c.strokeStyle = "rgba(255,255,255,.2)"; c.lineWidth = 5; c.beginPath(); c.arc(x, y, r - 4, Math.PI * 0.75, Math.PI * 2.25); c.stroke();
  c.strokeStyle = kmh > 30 ? "#30D158" : kmh > 10 ? "#FFD60A" : "#FF453A";
  c.beginPath(); c.arc(x, y, r - 4, Math.PI * 0.75, Math.PI * (0.75 + 1.5 * Math.min(1, vel))); c.stroke();
  texto(c, String(kmh), x, y - 2, "#fff", 16); texto(c, "km/h", x, y + 13, "#B9C8DE", 9, "600");
}
const H_VEL = 44;

function poste(c, x, y, alt = 36) { c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(x + 1, y + 2, 7, alt); c.fillStyle = "#4A4F57"; c.fillRect(x - 3, y, 6, alt); c.fillStyle = "#2B2F36"; c.fillRect(x - 8, y + alt - 4, 16, 6); }

function sinal(c, x, y, aceso) {
  poste(c, x, y);
  const cores = { vermelho: "#FF3B30", amarelo: "#FFD60A", verde: "#30D158" };
  sombra(c, 10, 5);
  const caixa = c.createLinearGradient(x - 15, 0, x + 15, 0);
  caixa.addColorStop(0, "#1A1A1A"); caixa.addColorStop(0.5, "#333"); caixa.addColorStop(1, "#111");
  c.fillStyle = caixa; arred(c, x - 15, y - 58, 30, 62, 8); c.fill();
  semSombra(c);
  ["vermelho", "amarelo", "verde"].forEach((k, i) => {
    const yy = y - 46 + i * 19;
    if (k === aceso) {
      const halo = c.createRadialGradient(x, yy, 2, x, yy, 26);
      halo.addColorStop(0, cores[k] + "AA"); halo.addColorStop(1, cores[k] + "00");
      c.fillStyle = halo; c.beginPath(); c.arc(x, yy, 26, 0, 7); c.fill();
    }
    c.fillStyle = k === aceso ? cores[k] : "#2E2E2E"; c.beginPath(); c.arc(x, yy, 7, 0, 7); c.fill();
    if (k === aceso) { c.fillStyle = "rgba(255,255,255,.7)"; c.beginPath(); c.arc(x - 2, yy - 2, 2.2, 0, 7); c.fill(); }
    c.fillStyle = "#111"; c.fillRect(x - 10, yy - 10, 20, 3);  // pala
  });
}

function placa(c, x, y, txt, fundo = "#FFFFFF", cor = "#00163D") {
  poste(c, x, y);
  sombra(c, 8, 4);
  c.fillStyle = fundo; arred(c, x - 18, y - 36, 36, 36, 6); c.fill();
  semSombra(c);
  c.strokeStyle = cor; c.lineWidth = 3; arred(c, x - 15, y - 33, 30, 30, 5); c.stroke();
  texto(c, txt, x, y - 18, cor, 16);
}

function carro(c, x, y) {
  sombra(c, 8, 4);
  const g = c.createLinearGradient(x - 34, 0, x + 34, 0); g.addColorStop(0, "#B71C1C"); g.addColorStop(0.5, "#E53935"); g.addColorStop(1, "#B71C1C");
  c.fillStyle = g; arred(c, x - 34, y - 15, 68, 30, 8); c.fill(); semSombra(c);
  c.fillStyle = "#1B2A3A"; arred(c, x - 14, y - 12, 28, 24, 4); c.fill();
  c.fillStyle = "rgba(160,200,255,.6)"; arred(c, x + 12, y - 11, 9, 22, 3); c.fill(); arred(c, x - 22, y - 11, 8, 22, 3); c.fill();
  c.fillStyle = "#FFF6C0"; c.fillRect(x + 31, y - 12, 3, 6); c.fillRect(x + 31, y + 6, 3, 6);
}

function pedras(c, x, y) {
  sombra(c, 6, 4);
  const pedra = (px, py, rx, ry, rot) => { const g = c.createRadialGradient(px - rx * 0.3, py - ry * 0.4, 1, px, py, rx); g.addColorStop(0, "#9A9A9A"); g.addColorStop(1, "#4A4A4A"); c.fillStyle = g; c.beginPath(); c.ellipse(px, py, rx, ry, rot, 0, 7); c.fill(); };
  pedra(x - 8, y, 24, 15, 0.3); pedra(x + 16, y - 8, 13, 10, 0); pedra(x + 2, y + 10, 9, 7, 0.6);
  semSombra(c);
}

function caminhao(c, x, y) {
  sombra(c, 10, 5);
  c.fillStyle = "#1565C0"; arred(c, x + 22, y - 16, 26, 32, 5); c.fill();
  const g = c.createLinearGradient(0, y - 18, 0, y + 18); g.addColorStop(0, "#ECEFF1"); g.addColorStop(1, "#B0BEC5");
  c.fillStyle = g; arred(c, x - 58, y - 18, 78, 36, 4); c.fill(); semSombra(c);
  c.fillStyle = "rgba(160,200,255,.7)"; arred(c, x + 40, y - 13, 6, 26, 2); c.fill();
}
function moto(c, x, y) {
  sombra(c, 6, 3); c.fillStyle = "#222"; arred(c, x - 18, y - 4, 36, 8, 4); c.fill(); semSombra(c);
  c.fillStyle = "#E53935"; arred(c, x - 8, y - 6, 16, 12, 4); c.fill();
  c.fillStyle = "#FFFFFF"; c.beginPath(); c.arc(x - 2, y, 5, 0, 7); c.fill();
}
function cancela(c, x, y, W) {
  c.strokeStyle = "rgba(0,0,0,.3)"; c.lineWidth = 7; c.beginPath(); c.moveTo(W - 14, y + 30); c.lineTo(x + 2, y + 32); c.stroke();
  c.lineWidth = 6;
  for (let k = 0; k < 8; k++) { c.strokeStyle = k % 2 ? "#E53935" : "#FFFFFF"; const a = W - 14 - (W - 14 - x) * k / 8, b = W - 14 - (W - 14 - x) * (k + 1) / 8; c.beginPath(); c.moveTo(a, y + 30); c.lineTo(b, y + 30); c.stroke(); }
  c.fillStyle = "#4A4F57"; c.beginPath(); c.arc(W - 14, y + 30, 6, 0, 7); c.fill();
}
function autoLinha(c, x, y) {
  sombra(c, 10, 5);
  const g = c.createLinearGradient(x - 30, 0, x + 30, 0); g.addColorStop(0, "#E6A100"); g.addColorStop(0.5, "#FFC107"); g.addColorStop(1, "#E6A100");
  c.fillStyle = g; arred(c, x - 30, y - 34, 60, 68, 6); c.fill(); semSombra(c);
  c.fillStyle = "#1B2A3A"; arred(c, x - 22, y - 28, 44, 18, 4); c.fill();
  c.fillStyle = "#333"; c.fillRect(x - 24, y + 2, 48, 3); c.fillRect(x - 24, y + 12, 48, 3);
  c.fillStyle = "#FF7A00"; c.beginPath(); c.arc(x, y - 36, 4, 0, 7); c.fill();
}
function arvoreCaida(c, x, y) {
  sombra(c, 8, 4);
  const g = c.createLinearGradient(0, y - 7, 0, y + 7); g.addColorStop(0, "#8D6E4F"); g.addColorStop(1, "#5D4037");
  c.fillStyle = g; c.save(); c.translate(x, y); c.rotate(-0.25); arred(c, -70, -7, 120, 14, 6); c.fill(); c.restore(); semSombra(c);
  arvore(c, x + 54, y - 14, 22, 5);
}
function trilhoQuebrado(c, cx, y, g) {
  c.fillStyle = COR_FUNDO_TRILHO; c.fillRect(cx + g - 6, y - 6, 12, 12);
  c.strokeStyle = "#1A1A1A"; c.lineWidth = 2; c.beginPath(); c.moveTo(cx + g - 5, y - 5); c.lineTo(cx + g + 1, y); c.lineTo(cx + g - 3, y + 6); c.stroke();
  c.fillStyle = "#E4E8EE"; c.fillRect(cx + g - 1, y - 30, 2, 22); c.fillRect(cx + g - 1, y + 8, 2, 22);
  c.strokeStyle = "rgba(255,70,50,.8)"; c.lineWidth = 3; c.beginPath(); c.arc(cx + g, y, 16, 0, 7); c.stroke();
}
const COR_FUNDO_TRILHO = "#8D9199";

function desenharCena(c, cena, cx, y, g, W) {
  const lado = cena.lado === "esq" ? cx - g - 48 : cx + g + 48;
  switch (cena.id) {
    case "sinal": return sinal(c, lado, y, cena.cor);
    case "bandeira": return pessoa(c, lado, y, cena.cor);
    case "placa_vel": return placa(c, lado, y, String(cena.valor));
    case "placa_fim": { placa(c, lado, y, ""); c.strokeStyle = "#00163D"; c.lineWidth = 4; c.beginPath(); c.moveTo(lado - 12, y - 6); c.lineTo(lado + 12, y - 30); c.stroke(); return; }
    case "placa_buzina": return placa(c, lado, y, "B", "#FFEF00");
    case "equipe":
      if (cena.lado === "ambos") { pessoa(c, cx + g + 48, y); pessoa(c, cx + g + 74, y + 18); pessoa(c, cx - g - 48, y + 8); return pessoa(c, cx - g - 72, y - 14); }
      pessoa(c, lado, y); return pessoa(c, lado + (cena.lado === "esq" ? -26 : 26), y + 18);
    case "pedestre_lado": return pessoa(c, lado + (cena.lado === "esq" ? 10 : -10), y, null, "#6D4C41");
    case "pessoa_via": pessoa(c, cx + 8, y); if (cena.n > 1) pessoa(c, cx - 14, y - 26); return;
    case "obstaculo": return cena.tipo === "pedras" ? pedras(c, cx, y) : cena.tipo === "arvore" ? arvoreCaida(c, cx, y) : trilhoQuebrado(c, cx, y, g);
    case "auto_linha": return autoLinha(c, cx, y);
    case "pn": {
      sombra(c, 6, 3);
      c.fillStyle = "#3C3F44"; c.fillRect(0, y - 26, W, 52); semSombra(c);
      c.fillStyle = "#2F3237"; c.fillRect(0, y - 26, W, 3); c.fillRect(0, y + 23, W, 3);
      c.fillStyle = "#F2F2F2"; for (let x = 0; x < W; x += 30) c.fillRect(x, y - 2, 16, 4);
      c.fillStyle = "#6D6F74"; c.fillRect(cx - g - 12, y - 26, (g + 12) * 2, 52);   // tabuleiro da passagem
      trilho(c, cx - g, y - 26, y + 26); trilho(c, cx + g, y - 26, y + 26);
      // Cruz de Santo André
      const xs = cx + g + 52;
      poste(c, xs, y - 40, 40);
      c.lineCap = "butt"; c.strokeStyle = "#fff"; c.lineWidth = 7;
      c.beginPath(); c.moveTo(xs - 16, y - 58); c.lineTo(xs + 16, y - 38); c.moveTo(xs + 16, y - 58); c.lineTo(xs - 16, y - 38); c.stroke();
      c.strokeStyle = "#E53935"; c.lineWidth = 3; c.stroke();
      if (cena.cancela) cancela(c, cx + g + 16, y, W);
      if (cena.veiculo === "carro") carro(c, cx, y);
      if (cena.veiculo === "caminhao") caminhao(c, cx, y);
      if (cena.veiculo === "moto") moto(c, cx - 4, y + 6);
      if (cena.veiculo === "pedestre") pessoa(c, cx - 6, y + 4, null, "#6D4C41");
    }
  }
}
