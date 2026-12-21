// Marco MRS: app principal (só abre com login e acesso liberado)
import { supabase, AVISO_VERSAO } from "./supabase.js";
import { $, h, PAPEIS } from "./ui.js";
import { telaInicio, telaMissoes, telaCarteira, telaPerfil } from "./colaborador.js";
import { telaLoja } from "./loja.js";
import { telaPainel } from "./painel.js";

export const S = { user: null, perfil: null, tab: "inicio" };

const ico = {
  inicio: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>',
  missoes: '<path d="M4 4v17M4 4h13l-2 4 2 4H4"/>',
  carteira: '<circle cx="12" cy="12" r="9"/><path d="M9 9h5a2 2 0 010 3H9m0 0h5a2 2 0 010 3H9M12 6v12"/>',
  loja: '<path d="M5 8h14l-1 12H6zM9 8a3 3 0 016 0"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0116 0"/>',
  painel: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
};
const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ico[k]}</svg>`;
const logo = `<img class="mrs mrs-cla" src="img/logo-mrs.svg" alt="MRS"><img class="mrs mrs-esc" src="img/logo-mrs-negativo.svg" alt="MRS">`;
const marco = `<img class="mrs mrs-cla mk" src="img/logo-marco.svg" alt="Marco"><img class="mrs mrs-esc mk" src="img/logo-marco-negativo.svg" alt="Marco">`;

const TELAS = {
  inicio: ["Início", telaInicio],
  missoes: ["Missões", telaMissoes],
  carteira: ["Bitolinhas", telaCarteira],
  loja: ["Loja", telaLoja],
  painel: ["Painel", telaPainel],
  perfil: ["Perfil", telaPerfil],
};

function abas() {
  const lista = ["inicio", "missoes", "carteira", "loja"];
  if (S.perfil.papel !== "colaborador") lista.push("painel");
  lista.push("perfil");
  return lista;
}

export function irPara(tab) {
  S.tab = tab;
  history.replaceState(null, "", "#" + tab);
  scrollTo(0, 0);
  desenhar();
}

export async function desenhar() {
  const tabs = abas();
  if (!tabs.includes(S.tab)) S.tab = "inicio";
  const nav = tabs.map(t => `<button data-tab="${t}" class="${S.tab === t ? "on" : ""}" aria-current="${S.tab === t ? "page" : "false"}">${svg(t)}${TELAS[t][0]}</button>`).join("");
  $("#root").innerHTML = `<div class="app"><nav><div class="brand">${logo}<span class="sep" style="width:1px;height:26px;background:var(--line)"></span>${marco}</div>${nav}</nav>
    <div><header class="topbar">${logo}<span class="sep"></span>${marco}</header><main class="main" id="main"><div class="carregando">Carregando...</div></main></div></div>`;
  document.querySelectorAll("nav [data-tab]").forEach(b => b.addEventListener("click", () => irPara(b.dataset.tab)));
  const main = $("#main");
  try {
    await TELAS[S.tab][1](main);
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="card"><h3>Não foi possível carregar</h3><p class="mut">${h(e.message || e)}</p><button data-recarregar>Tentar de novo</button></div>`;
    main.querySelector("[data-recarregar]").addEventListener("click", desenhar);
  }
}

export async function sair() {
  await supabase.auth.signOut();
  location.href = "login.html";
}

function bloqueio(titulo, texto) {
  $("#root").innerHTML = `<div class="bloqueio"><div class="card"><div style="display:flex;justify-content:center;gap:12px;align-items:center;margin-bottom:14px">${logo}<span class="sep" style="width:1px;height:26px;background:var(--line)"></span>${marco}</div><h3>${h(titulo)}</h3><p class="mut">${h(texto)}</p><button class="sec" id="sair" style="width:100%">Sair</button></div></div>`;
  $("#sair").addEventListener("click", sair);
}

// Quem se cadastrou antes do aviso (ou quando o aviso muda) confirma a leitura antes de entrar
function pedirCienciaAviso(perfil) {
  return new Promise(resolve => {
    $("#root").innerHTML = `<div class="bloqueio"><div class="card" style="text-align:left"><div style="display:flex;justify-content:center;gap:12px;align-items:center;margin-bottom:14px">${logo}<span class="sep" style="width:1px;height:26px;background:var(--line)"></span>${marco}</div>
      <h3>${perfil.aviso_privacidade_versao ? "O aviso de privacidade mudou" : "Aviso de privacidade"}</h3>
      <p class="mut">O Marco usa o seu nome, e-mail, data de nascimento, coordenação e cargo para o seu acesso, e as suas missões, fotos e Bitolinhas para o programa de segurança.
        No ranking da coordenação aparecem só o seu primeiro nome e a inicial do sobrenome. Você pode pedir correção ou exclusão dos dados em Perfil → Privacidade.</p>
      <p><a href="privacidade.html" target="_blank" rel="noopener" style="color:var(--blue)">Ler o aviso completo</a></p>
      <label class="chk"><input type="checkbox" id="ciente"> Li o aviso e entendi como os meus dados são usados.</label>
      <div class="aviso" id="aviso-ciente"></div>
      <button id="aceitar" style="width:100%;margin-top:12px">Continuar</button>
      <button class="sec" id="sair" style="width:100%;margin-top:8px">Sair</button></div></div>`;
    $("#sair").addEventListener("click", () => { resolve(false); sair(); });
    $("#aceitar").addEventListener("click", async e => {
      const av = $("#aviso-ciente");
      if (!$("#ciente").checked) { av.className = "aviso erro"; av.textContent = "Marque que leu o aviso para continuar."; return; }
      e.target.disabled = true;
      const { error } = await supabase.rpc("registrar_aviso_privacidade", { p_versao: AVISO_VERSAO });
      if (error) { e.target.disabled = false; av.className = "aviso erro"; av.textContent = "Não foi possível registrar: " + error.message; return; }
      perfil.aviso_privacidade_versao = AVISO_VERSAO;
      resolve(true);
    });
  });
}

export async function carregarPerfil() {
  const { data, error } = await supabase.from("perfis")
    .select("*, coordenacoes(nome), cargos(nome)").eq("id", S.user.id).single();
  if (error) throw error;
  S.perfil = data;
  return data;
}

async function iniciar() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.href = "login.html"; return; }
  S.user = session.user;
  let perfil;
  try { perfil = await carregarPerfil(); }
  catch { return bloqueio("Perfil não encontrado", "Não encontramos o seu cadastro. Fale com a sua coordenação."); }
  // (a coluna só existe depois de rodar supabase/005_privacidade.sql)
  if ("aviso_privacidade_versao" in perfil && perfil.aviso_privacidade_versao !== AVISO_VERSAO) {
    const ok = await pedirCienciaAviso(perfil);
    if (!ok) return;
  }
  if (perfil.situacao === "aguardando_liberacao")
    return bloqueio(`Olá, ${perfil.nome_completo.split(" ")[0]}!`, "Seu cadastro foi recebido e está aguardando a liberação da sua coordenação. Assim que for liberado, é só entrar de novo.");
  if (perfil.situacao === "inativo")
    return bloqueio("Acesso inativo", "Seu acesso está inativo. Fale com a sua coordenação.");
  const t = location.hash.slice(1);
  if (TELAS[t]) S.tab = t;
  desenhar();
}

supabase.auth.onAuthStateChange(ev => { if (ev === "SIGNED_OUT") location.href = "login.html"; });
iniciar();

export { PAPEIS };
