// Desenhos compartilhados pelos jogos: grama, brita, trilhos, árvores, locomotiva e pessoas.
// Texturas são geradas uma vez (com sorteio fixo) e reaproveitadas a cada quadro.

export const COR = {
  marinho: "#00245E", marinhoEsc: "#00163D", azul: "#004EBD", amarelo: "#FFEF00",
  grama: "#3F7D3A", gramaClara: "#5A9A4C", gramaEsc: "#2F6530",
  brita: "#8D9199", dormente: "#6B4A2B", trilho: "#C9CED6",
};

// Sorteio com semente, para o cenário não "piscar" entre quadros
export function aleatorio(semente) {
  let s = semente >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; };
}
const hash = n => { let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); x ^= x >>> 13; x = Math.imul(x, 0xc2b2ae35); return ((x ^ (x >>> 16)) >>> 0) / 4294967296; };

export function arred(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
export function texto(c, t, x, y, cor = "#fff", tam = 13, peso = "bold") { c.fillStyle = cor; c.font = `${peso} ${tam}px "Wix Madefor Text", Arial, sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(t, x, y); }
export function sombra(c, desfoque = 8, dy = 4, cor = "rgba(0,0,0,.35)") { c.shadowColor = cor; c.shadowBlur = desfoque; c.shadowOffsetX = 0; c.shadowOffsetY = dy; }
export function semSombra(c) { c.shadowColor = "transparent"; c.shadowBlur = 0; c.shadowOffsetY = 0; }

// Textura de grama (ladrilho 256 x 256)
let _grama = null;
export function texturaGrama() {
  if (_grama) return _grama;
  const t = document.createElement("canvas"); t.width = t.height = 256;
  const c = t.getContext("2d"), r = aleatorio(7);
  c.fillStyle = COR.grama; c.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) {
    c.fillStyle = r() < 0.5 ? "rgba(90,154,76,.55)" : "rgba(40,90,40,.45)";
    const x = r() * 256, y = r() * 256, s = 1 + r() * 2.5;
    c.fillRect(x, y, s, s * 2.2);
  }
  for (let i = 0; i < 14; i++) { c.fillStyle = "rgba(255,255,255,.08)"; c.beginPath(); c.arc(r() * 256, r() * 256, 8 + r() * 18, 0, 7); c.fill(); }
  _grama = t; return t;
}
// Textura de brita (ladrilho 128 x 128)
let _brita = null;
export function texturaBrita() {
  if (_brita) return _brita;
  const t = document.createElement("canvas"); t.width = t.height = 128;
  const c = t.getContext("2d"), r = aleatorio(11);
  c.fillStyle = COR.brita; c.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 700; i++) {
    const v = 95 + Math.floor(r() * 90);
    c.fillStyle = `rgb(${v},${v + 2},${v + 8})`;
    c.beginPath(); c.ellipse(r() * 128, r() * 128, 1 + r() * 2.2, 0.8 + r() * 1.6, r() * 3, 0, 7); c.fill();
  }
  _brita = t; return t;
}
// Preenche um retângulo com uma textura deslocada verticalmente (dá a sensação de movimento)
export function ladrilhar(c, tex, x, y, w, h, desloc = 0) {
  c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip();
  const th = tex.height, tw = tex.width, oy = ((desloc % th) + th) % th;
  for (let yy = y - th + oy; yy < y + h; yy += th) for (let xx = x; xx < x + w; xx += tw) c.drawImage(tex, xx, yy);
  c.restore();
}

// Via reta vertical vista de cima, centrada em cx
export function viaVertical(c, cx, H, desloc, g = 32) {
  ladrilhar(c, texturaBrita(), cx - g - 26, 0, (g + 26) * 2, H, desloc);
  // bordas da brita
  const gr = c.createLinearGradient(cx - g - 30, 0, cx - g - 18, 0);
  gr.addColorStop(0, "rgba(0,0,0,.25)"); gr.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = gr; c.fillRect(cx - g - 30, 0, 12, H);
  const gr2 = c.createLinearGradient(cx + g + 30, 0, cx + g + 18, 0);
  gr2.addColorStop(0, "rgba(0,0,0,.25)"); gr2.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = gr2; c.fillRect(cx + g + 18, 0, 12, H);
  // dormentes de concreto com sombra
  const passo = 22, oy = ((desloc % passo) + passo) % passo;
  for (let y = -passo + oy; y < H + passo; y += passo) {
    c.fillStyle = "rgba(0,0,0,.25)"; c.fillRect(cx - g - 14, y + 3, (g + 14) * 2, 9);
    c.fillStyle = "#A9A39A"; c.fillRect(cx - g - 14, y, (g + 14) * 2, 9);
    c.fillStyle = "rgba(255,255,255,.18)"; c.fillRect(cx - g - 14, y, (g + 14) * 2, 2);
  }
  trilho(c, cx - g, 0, H); trilho(c, cx + g, 0, H);
}
// Um trilho (perfil visto de cima, com brilho no boleto)
export function trilho(c, x, y0, y1) {
  c.fillStyle = "rgba(0,0,0,.3)"; c.fillRect(x - 3, y0, 7, y1 - y0);
  c.fillStyle = "#7D838C"; c.fillRect(x - 3, y0, 6, y1 - y0);
  c.fillStyle = "#E4E8EE"; c.fillRect(x - 1, y0, 2, y1 - y0);
}
// Trilho seguindo uma lista de pontos
export function trilhoCurvo(c, pts) {
  const passa = (cor, w) => { c.strokeStyle = cor; c.lineWidth = w; c.beginPath(); pts.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); c.stroke(); };
  c.lineCap = "butt"; passa("rgba(0,0,0,.3)", 8); passa("#7D838C", 6); passa("#E4E8EE", 2);
}

// Árvore vista de cima
export function arvore(c, x, y, r, semente = 1) {
  const rnd = aleatorio(semente * 97 + 3);
  c.fillStyle = "rgba(0,0,0,.25)"; c.beginPath(); c.ellipse(x + r * 0.35, y + r * 0.4, r, r * 0.9, 0, 0, 7); c.fill();
  for (let i = 0; i < 6; i++) {
    const a = rnd() * 6.28, d = rnd() * r * 0.45;
    const g = c.createRadialGradient(x + Math.cos(a) * d - r * 0.2, y + Math.sin(a) * d - r * 0.2, 1, x + Math.cos(a) * d, y + Math.sin(a) * d, r * 0.7);
    g.addColorStop(0, "#6FB35A"); g.addColorStop(1, "#2C5E2A");
    c.fillStyle = g; c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, r * (0.5 + rnd() * 0.25), 0, 7); c.fill();
  }
}
// Arbustos e árvores nas laterais, rolando junto com o trem (posições fixas pela distância percorrida)
export function paisagemLateral(c, W, H, dist, margem) {
  const passo = 70, base = Math.floor(dist / passo);
  for (let k = -2; k < H / passo + 2; k++) {
    const i = base - k, y = (dist % passo) + k * passo;
    const r1 = hash(i * 3 + 1), r2 = hash(i * 3 + 2), r3 = hash(i * 3 + 3);
    if (r1 < 0.55) arvore(c, 8 + r2 * (margem - 30), y, 14 + r3 * 12, i);
    if (r2 < 0.5) arvore(c, W - 8 - r3 * (margem - 30), y + 30, 12 + r1 * 12, i + 999);
  }
}

// Locomotiva vista de cima (frente para cima), nas cores da MRS
export function locomotiva(c, cx, y, w = 58, h = 120, farol = true) {
  if (farol) {
    const g = c.createRadialGradient(cx, y, 4, cx, y - 70, 90);
    g.addColorStop(0, "rgba(255,250,200,.55)"); g.addColorStop(1, "rgba(255,250,200,0)");
    c.fillStyle = g; c.beginPath(); c.moveTo(cx - 18, y); c.lineTo(cx - 60, y - 140); c.lineTo(cx + 60, y - 140); c.lineTo(cx + 18, y); c.closePath(); c.fill();
  }
  sombra(c, 12, 6);
  const corpo = c.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
  corpo.addColorStop(0, "#001A47"); corpo.addColorStop(0.5, "#0A3A86"); corpo.addColorStop(1, "#001A47");
  c.fillStyle = corpo; arred(c, cx - w / 2, y, w, h, 12); c.fill();
  semSombra(c);
  // nariz amarelo com faixas
  c.save(); arred(c, cx - w / 2, y, w, h, 12); c.clip();
  c.fillStyle = COR.amarelo; c.fillRect(cx - w / 2, y, w, 20);
  c.fillStyle = COR.marinhoEsc; for (let i = -3; i < 6; i++) { c.beginPath(); c.moveTo(cx - w / 2 + i * 14, y + 20); c.lineTo(cx - w / 2 + i * 14 + 7, y + 20); c.lineTo(cx - w / 2 + i * 14 + 17, y); c.lineTo(cx - w / 2 + i * 14 + 10, y); c.fill(); }
  c.restore();
  // para-brisa e cabine
  c.fillStyle = "#8EC5FF"; arred(c, cx - w / 2 + 8, y + 24, w - 16, 14, 4); c.fill();
  c.fillStyle = "rgba(255,255,255,.5)"; c.fillRect(cx - w / 2 + 10, y + 26, (w - 20) * 0.4, 3);
  // grades e ventiladores do teto
  c.fillStyle = "rgba(255,255,255,.12)"; for (let yy = y + 48; yy < y + h - 40; yy += 6) c.fillRect(cx - w / 2 + 10, yy, w - 20, 2);
  for (const yy of [y + h - 30, y + h - 14]) { c.fillStyle = "#061A3D"; c.beginPath(); c.arc(cx, yy, 9, 0, 7); c.fill(); c.strokeStyle = "rgba(255,255,255,.35)"; c.lineWidth = 1.5; for (let a = 0; a < 6.28; a += 1.05) { c.beginPath(); c.moveTo(cx, yy); c.lineTo(cx + Math.cos(a) * 8, yy + Math.sin(a) * 8); c.stroke(); } }
  // faróis
  for (const d of [-w / 2 + 9, w / 2 - 9]) { c.fillStyle = "#FFFBE0"; c.beginPath(); c.arc(cx + d, y + 4, 3.5, 0, 7); c.fill(); }
}

// Pessoa vista de cima: capacete branco, colete laranja com faixas refletivas
export function pessoa(c, x, y, bandeira = null, colete = "#FF7A00") {
  c.fillStyle = "rgba(0,0,0,.28)"; c.beginPath(); c.ellipse(x + 4, y + 5, 13, 10, 0, 0, 7); c.fill();
  c.fillStyle = colete; c.beginPath(); c.ellipse(x, y, 13, 9, 0, 0, 7); c.fill();
  c.fillStyle = "#E8F0F8"; c.fillRect(x - 13, y - 1.5, 26, 3);
  const cap = c.createRadialGradient(x - 2, y - 2, 1, x, y, 7);
  cap.addColorStop(0, "#FFFFFF"); cap.addColorStop(1, "#C8CDD5");
  c.fillStyle = cap; c.beginPath(); c.arc(x, y, 6.5, 0, 7); c.fill();
  if (bandeira) {
    c.strokeStyle = "#3A3A3A"; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 11, y); c.lineTo(x + 24, y - 22); c.stroke();
    sombra(c, 4, 2); c.fillStyle = bandeira;
    c.beginPath(); c.moveTo(x + 24, y - 22); c.quadraticCurveTo(x + 34, y - 30, x + 44, y - 24); c.lineTo(x + 42, y - 12); c.quadraticCurveTo(x + 33, y - 17, x + 24, y - 10); c.closePath(); c.fill();
    semSombra(c);
  }
}

// Faixa de cabeçalho dos jogos (tela de abertura)
export function capa(icone, titulo, subtitulo) {
  return `<div class="jogo-capa"><div class="jogo-capa-ic">${icone}</div><div><div class="jogo-capa-sub">${subtitulo}</div><h3>${titulo}</h3></div></div>`;
}
