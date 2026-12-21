// Jogo "Olho na Via": inspirado no Shisa Kanko (apontar e falar) das ferrovias japonesas.
// O trem avança; a cada situação o jogador escolhe a ação certa e "fala" a chamada em voz alta.
// Sem bônus por velocidade: o tempo é folgado, o que conta é a atenção.
import { supabase } from "./supabase.js";
import { h, fmt, abrirJanela, erroAmigavel } from "./ui.js";

const ACOES = {
  seguir: { nome: "Seguir", ic: "▶" },
  reduzir: { nome: "Reduzir", ic: "▼" },
  parar: { nome: "Parar", ic: "■" },
  buzinar: { nome: "Buzinar", ic: "📢" },
};

// Situações (simplificadas, para treinar atenção)
const CENAS = [
  { id: "sinal_verde", acao: "seguir", chamada: "Sinal verde. Via livre, seguir!", dica: "Sinal verde indica via livre." },
  { id: "sinal_amarelo", acao: "reduzir", chamada: "Sinal amarelo. Reduzir!", dica: "Amarelo pede atenção: reduza e prepare-se para parar." },
  { id: "sinal_vermelho", acao: "parar", chamada: "Sinal vermelho. Parar!", dica: "Vermelho é parada obrigatória." },
  { id: "pessoa_via", acao: "parar", chamada: "Pessoa na via. Parar!", dica: "Pessoa sobre a via: pare o trem e acione a buzina." },
  { id: "pn_carro", acao: "parar", chamada: "Veículo na passagem. Parar!", dica: "Veículo parado na passagem em nível: pare." },
  { id: "pn_livre", acao: "buzinar", chamada: "Passagem em nível. Buzinar!", dica: "Ao se aproximar de uma passagem em nível, buzine." },
  { id: "placa_vel", acao: "reduzir", chamada: "Restrição de velocidade. Reduzir!", dica: "Placa de restrição: respeite a velocidade indicada." },
  { id: "bandeira_vermelha", acao: "parar", chamada: "Bandeira vermelha. Parar!", dica: "Sinaleiro com bandeira vermelha: pare." },
  { id: "bandeira_amarela", acao: "reduzir", chamada: "Bandeira amarela. Reduzir!", dica: "Bandeira amarela: equipe adiante, reduza." },
  { id: "obstaculo", acao: "parar", chamada: "Obstáculo na via. Parar!", dica: "Pedra ou árvore na via: pare." },
  { id: "equipe_lado", acao: "buzinar", chamada: "Equipe ao lado da via. Buzinar!", dica: "Avise a equipe que trabalha ao lado da via." },
  { id: "placa_buzina", acao: "buzinar", chamada: "Placa de buzina. Buzinar!", dica: "A placa 'B' pede o toque de buzina." },
  { id: "bandeira_verde", acao: "seguir", chamada: "Bandeira verde. Seguir!", dica: "Bandeira verde: pode seguir." },
];
const RODADAS = 12;

function embaralhar(a) { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function abrirJogo(aoMudar, ganha = true) {
  let valeu = false;
  const el = abrirJanela(`<div class="jogo-intro">
    <div class="row"><h3>🚦 Olho na Via</h3><button class="sec peq" data-fechar>Fechar</button></div>
    <p class="mut">Você está no comando do trem. Em cada situação, <b>aponte e fale</b> o que está vendo e escolha a ação certa: seguir, reduzir, parar ou buzinar.</p>
    <div class="compromisso"><div class="mut">Prática das ferrovias japonesas</div><b>Shisa Kanko (apontar e falar)</b><div class="mut">Maquinistas japoneses apontam para cada sinal e falam em voz alta o que veem. O gesto e a fala tiram o cérebro do "piloto automático" e reduzem muito os erros.</div></div>
    <p class="mut">São ${RODADAS} situações. Não precisa correr: o que conta é a atenção. ${ganha ? "A 1ª partida do dia vale Bitolinhas." : "Para você é treino: só a operação ganha Bitolinhas."}</p>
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

  const fila = embaralhar(CENAS).slice(0, RODADAS);
  let rodada = 0, acertos = 0, cena = null, y = 0, fase = "vindo", vel = 1, alvoVel = 1, trilho = 0, espera = 0, buzina = 0, vivo = true;
  const resultados = [];
  const tempoRodada = () => 5.2 - rodada * 0.12;  // segundos até chegar ao trem (folgado)
  const tremY = () => H - 70;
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
    chamada.innerHTML = certo ? `👉 ${h(cena.chamada)}` : acao ? `✋ ${h(cena.dica)}<br><small>Certo: ${h(ACOES[cena.acao].nome)}</small>` : `⏱ Faltou atenção! ${h(cena.dica)}`;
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
    trilho = (trilho + v * vel * dt) % 40;
    if (cena) {
      y += v * vel * dt;
      if (fase === "vindo" && y >= zona()) responder(null);
      if (fase === "resposta") { espera -= dt; if (espera <= 0) { rodada++; if (rodada >= RODADAS) return fim(); proxima(); } }
    }
    buzina = Math.max(0, buzina - dt);
    desenhar(ctx, W, H, trilho, cena, y, tremY(), buzina);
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
    const { data, error } = await supabase.rpc("registrar_jogo", { p_jogo: "olho-na-via", p_acertos: acertos, p_total: RODADAS });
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
const COR = { brita: "#8A8F98", dormente: "#6B4A2B", trilho: "#C9CED6", marinho: "#00245E", amarelo: "#FFEF00", mato: "#3E7A3A", mato2: "#4C8A45" };

function desenhar(c, W, H, off, cena, y, tremY, buzina) {
  const cx = W / 2, larg = 70;
  c.fillStyle = COR.mato; c.fillRect(0, 0, W, H);
  c.fillStyle = COR.mato2;
  for (let i = -1; i < H / 40 + 1; i++) { const yy = i * 40 + off; c.fillRect(18, yy, 6, 6); c.fillRect(W - 30, yy + 20, 6, 6); }
  c.fillStyle = COR.brita; c.fillRect(cx - larg / 2 - 18, 0, larg + 36, H);
  c.fillStyle = COR.dormente;
  for (let i = -1; i < H / 20 + 1; i++) c.fillRect(cx - larg / 2 - 10, i * 20 + (off % 20), larg + 20, 8);
  c.fillStyle = COR.trilho; c.fillRect(cx - larg / 2, 0, 5, H); c.fillRect(cx + larg / 2 - 5, 0, 5, H);

  if (cena) desenharCena(c, cena.id, cx, y, larg, W);

  // Trem (vista de cima)
  c.fillStyle = COR.marinho; arred(c, cx - 30, tremY, 60, 90, 10); c.fill();
  c.fillStyle = COR.amarelo; c.fillRect(cx - 30, tremY + 6, 60, 10);
  c.fillStyle = "#9FC3FF"; arred(c, cx - 20, tremY + 22, 40, 14, 4); c.fill();
  c.fillStyle = "#fff"; c.beginPath(); c.arc(cx - 20, tremY + 4, 4, 0, 7); c.arc(cx + 20, tremY + 4, 4, 0, 7); c.fill();
  if (buzina > 0) {
    c.strokeStyle = `rgba(255,239,0,${buzina})`; c.lineWidth = 3;
    for (let r = 1; r <= 3; r++) { c.beginPath(); c.arc(cx, tremY, 20 + r * 14 + (1 - buzina) * 20, Math.PI * 1.15, Math.PI * 1.85); c.stroke(); }
  }
}

function arred(c, x, y, w, hh, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + hh, r); c.arcTo(x + w, y + hh, x, y + hh, r); c.arcTo(x, y + hh, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

function poste(c, x, y) { c.fillStyle = "#333"; c.fillRect(x - 3, y, 6, 34); }

function sinal(c, x, y, aceso) {
  poste(c, x, y);
  c.fillStyle = "#111"; arred(c, x - 13, y - 52, 26, 56, 6); c.fill();
  const cores = { vermelho: "#FF3B30", amarelo: "#FFD60A", verde: "#30D158" };
  ["vermelho", "amarelo", "verde"].forEach((k, i) => {
    c.fillStyle = k === aceso ? cores[k] : "#3a3a3a";
    c.beginPath(); c.arc(x, y - 42 + i * 17, 6.5, 0, 7); c.fill();
    if (k === aceso) { c.fillStyle = cores[k] + "55"; c.beginPath(); c.arc(x, y - 42 + i * 17, 12, 0, 7); c.fill(); }
  });
}

function pessoa(c, x, y, colete = "#FF8A00", bandeira = null) {
  c.fillStyle = colete; c.beginPath(); c.arc(x, y, 11, 0, 7); c.fill();        // ombros/colete (vista de cima)
  c.fillStyle = "#FFFFFF"; c.beginPath(); c.arc(x, y, 6, 0, 7); c.fill();         // capacete
  if (bandeira) {
    c.strokeStyle = "#333"; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 10, y); c.lineTo(x + 22, y - 22); c.stroke();
    c.fillStyle = bandeira; c.fillRect(x + 22, y - 30, 18, 12);
  }
}

function placa(c, x, y, texto, fundo = "#FFFFFF", cor = "#00163D") {
  poste(c, x, y);
  c.fillStyle = fundo; c.strokeStyle = cor; c.lineWidth = 2;
  arred(c, x - 16, y - 32, 32, 32, 5); c.fill(); c.stroke();
  c.fillStyle = cor; c.font = "bold 15px Arial"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(texto, x, y - 16);
}

function desenharCena(c, id, cx, y, larg, W) {
  const lado = cx + larg / 2 + 34;
  switch (id) {
    case "sinal_verde": return sinal(c, lado, y, "verde");
    case "sinal_amarelo": return sinal(c, lado, y, "amarelo");
    case "sinal_vermelho": return sinal(c, lado, y, "vermelho");
    case "pessoa_via": return pessoa(c, cx + 8, y, "#FF8A00");
    case "bandeira_vermelha": return pessoa(c, lado, y, "#FF8A00", "#E53935");
    case "bandeira_amarela": pessoa(c, lado, y, "#FF8A00", "#FFD60A"); return pessoa(c, lado + 26, y + 30, "#FF8A00");
    case "bandeira_verde": return pessoa(c, lado, y, "#FF8A00", "#30D158");
    case "equipe_lado": pessoa(c, lado, y); pessoa(c, lado + 24, y + 16); return pessoa(c, cx - larg / 2 - 34, y + 8);
    case "placa_vel": return placa(c, lado, y, "30");
    case "placa_buzina": return placa(c, lado, y, "B", "#FFEF00");
    case "obstaculo": {
      c.fillStyle = "#5E5E5E"; c.beginPath(); c.ellipse(cx - 6, y, 22, 14, 0.3, 0, 7); c.fill();
      c.fillStyle = "#777"; c.beginPath(); c.ellipse(cx + 14, y - 6, 12, 9, 0, 0, 7); c.fill(); return;
    }
    case "pn_livre": case "pn_carro": {
      c.fillStyle = "#4A4A4A"; c.fillRect(0, y - 22, W, 44);
      c.fillStyle = "#EDEDED"; for (let x = 0; x < W; x += 28) c.fillRect(x, y - 2, 14, 4);
      c.fillStyle = COR.trilho; c.fillRect(cx - larg / 2, y - 22, 5, 44); c.fillRect(cx + larg / 2 - 5, y - 22, 5, 44);
      // Cruz de Santo André
      const xs = cx + larg / 2 + 40;
      c.strokeStyle = "#fff"; c.lineWidth = 5; c.beginPath(); c.moveTo(xs - 12, y - 46); c.lineTo(xs + 12, y - 30); c.moveTo(xs + 12, y - 46); c.lineTo(xs - 12, y - 30); c.stroke();
      c.strokeStyle = "#E53935"; c.lineWidth = 2; c.stroke();
      if (id === "pn_carro") { c.fillStyle = "#E53935"; arred(c, cx - 30, y - 14, 60, 28, 6); c.fill(); c.fillStyle = "#9FC3FF"; c.fillRect(cx + 4, y - 10, 14, 20); }
    }
  }
}
