// Funções de apoio das telas do app
export const $ = s => document.querySelector(s);

// Escapa textos vindos do banco antes de colocar no HTML
export function h(v) {
  return String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

export const fmt = n => Number(n || 0).toLocaleString("pt-BR");

export function dataCurta(iso) {
  if (!iso) return "";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00" : iso);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "America/Sao_Paulo" });
}

export function quando(iso) {
  const d = new Date(iso), agora = new Date();
  const dia = x => x.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const ontem = new Date(agora - 864e5);
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  if (dia(d) === dia(agora)) return "Hoje, " + hora;
  if (dia(d) === dia(ontem)) return "Ontem, " + hora;
  return dataCurta(iso);
}

// Data de hoje no horário de Brasília, no formato AAAA-MM-DD (igual à função hoje() do banco)
export function hojeBR() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
}

// Período em que uma missão conta, igual ao banco (unica, diaria, semanal, mensal, livre)
export function periodoAtual(freq) {
  const hoje = hojeBR();
  if (freq === "unica") return "2000-01-01";
  if (freq === "diaria") return hoje;
  if (freq === "mensal") return hoje.slice(0, 8) + "01";
  if (freq === "semanal") {
    const d = new Date(hoje + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
  }
  return null;
}

export const FREQ = { unica: "Uma vez", diaria: "Diária", semanal: "Semanal", mensal: "Mensal", livre: "Sempre aberta" };
export const PAPEIS = { admin: "Admin", gestao: "Gestão", staff: "Staff", colaborador: "Colaborador" };
export const SITUACOES = { aguardando_liberacao: "Aguardando liberação", ativo: "Ativo", inativo: "Inativo" };

export function aviso(el, tipo, texto) {
  if (!el) return;
  el.className = "aviso " + tipo;
  el.textContent = texto;
}

// Traduz os erros mais comuns do banco para português simples
export function erroAmigavel(error) {
  const m = error?.message || String(error);
  if (/row-level security|permission denied/i.test(m)) return "Você não tem permissão para fazer isso.";
  if (/duplicate key|conclusao_por_periodo/i.test(m)) return "Você já enviou esta missão neste período.";
  if (/Failed to fetch|NetworkError/i.test(m)) return "Sem conexão. Verifique a internet e tente de novo.";
  return m;
}

// Janela por cima da tela (bottom sheet no celular)
export function abrirJanela(html) {
  fecharJanela();
  const m = document.createElement("div");
  m.className = "modal";
  m.id = "janela";
  m.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  m.addEventListener("click", e => { if (e.target === m || e.target.closest("[data-fechar]")) fecharJanela(); });
  document.body.appendChild(m);
  return m.querySelector(".sheet");
}
export function fecharJanela() { document.getElementById("janela")?.remove(); }

// Reduz a foto do celular antes de enviar (máx. 1600 px, JPEG).
// Redesenhar a foto também tira os dados escondidos do arquivo (EXIF), como a localização do GPS.
// Por isso a foto original nunca é enviada: se não der para ler, a pessoa tira outra.
const ERRO_FOTO = "Não foi possível ler esta foto. Tire outra pela câmera ou escolha uma foto em JPG ou PNG.";
export async function reduzirFoto(arquivo) {
  const img = await createImageBitmap(arquivo).catch(() => null);
  if (!img) throw new Error(ERRO_FOTO);
  const escala = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * escala);
  c.height = Math.round(img.height * escala);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.8));
  if (!blob) throw new Error(ERRO_FOTO);
  return blob;
}

// Nível pelo total de Bitolinhas conquistadas
const NIVEIS = [[0, "Iniciante da Segurança"], [200, "Olhar Atento"], [600, "Guardião da Segurança"], [1500, "Referência em Segurança"]];
export function nivel(total) {
  let i = 0;
  while (i + 1 < NIVEIS.length && total >= NIVEIS[i + 1][0]) i++;
  const prox = NIVEIS[i + 1];
  const pct = prox ? Math.round(((total - NIVEIS[i][0]) / (prox[0] - NIVEIS[i][0])) * 100) : 100;
  return { nome: NIVEIS[i][1], pct, falta: prox ? prox[0] - total : 0, proximo: prox?.[1] };
}
