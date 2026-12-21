// Painel de gestão: o que aparece depende do perfil (Admin, Gestão ou Staff)
import { supabase } from "./supabase.js";
import { S, carregarPerfil } from "./app.js";
import { secEquipe } from "./equipe.js";
import { secRelatos } from "./relatos.js";
import { h, fmt, quando, dataCurta, FREQ, PAPEIS, SITUACOES, aviso, erroAmigavel, abrirJanela, fecharJanela } from "./ui.js";

const SECOES = {
  equipe: { nome: "Minha equipe", papeis: ["admin", "gestao", "staff"], tela: secEquipe },
  relatos: { nome: "Relatos", papeis: ["admin", "gestao", "staff"], tela: secRelatos },
  cadastros: { nome: "Cadastros", papeis: ["admin", "gestao", "staff"], tela: secCadastros },
  missoes: { nome: "Missões", papeis: ["admin", "gestao", "staff"], tela: secMissoes },
  validacao: { nome: "Validar missões", papeis: ["admin", "staff"], tela: secValidacao },
  boapratica: { nome: "Boa prática", papeis: ["admin", "gestao"], tela: secBoaPratica },
  quiz: { nome: "Quiz e pontos", papeis: ["admin", "gestao", "staff"], tela: secQuiz },
  loja: { nome: "Loja e resgates", papeis: ["admin"], tela: secLoja },
  listas: { nome: "Coordenações e cargos", papeis: ["admin"], tela: secListas },
  privacidade: { nome: "Privacidade (LGPD)", papeis: ["admin"], tela: secPrivacidade },
};
let secao = null;

const ehAdmin = () => S.perfil.papel === "admin";
const q = (el, s) => el.querySelector(s);
const on = (el, s, ev, fn) => el.querySelectorAll(s).forEach(x => x.addEventListener(ev, fn));

async function listas() {
  const [c, g] = await Promise.all([
    supabase.from("coordenacoes").select("id, nome").order("nome"),
    supabase.from("cargos").select("id, nome").order("nome"),
  ]);
  if (c.error) throw c.error;
  if (g.error) throw g.error;
  return { coordenacoes: c.data, cargos: g.data };
}

async function contadores() {
  const n = async (tabela, filtro) => {
    let qy = supabase.from(tabela).select("id", { count: "exact", head: true });
    for (const [k, v] of Object.entries(filtro)) qy = qy.eq(k, v);
    const { count } = await qy;
    return count || 0;
  };
  const p = S.perfil.papel;
  const [cad, mis, val, res, priv, rel] = await Promise.all([
    n("perfis", { situacao: "aguardando_liberacao" }),
    p === "admin" ? n("missoes", { status: "aguardando_aprovacao" }) : 0,
    p === "admin" || p === "staff" ? n("missoes_concluidas", { status: "enviada" }) : 0,
    p === "admin" ? n("resgates", { status: "solicitado" }) : 0,
    p === "admin" ? n("solicitacoes_privacidade", { status: "aberta" }) : 0,
    supabase.rpc("relatos_abertos").then(r => r.data || 0),
  ]);
  return { cadastros: cad, missoes: mis, validacao: val, loja: res, privacidade: priv, relatos: rel };
}

export async function telaPainel(main) {
  const disp = Object.entries(SECOES).filter(([k, s]) => s.papeis.includes(S.perfil.papel)
    // Staff só vê o painel da equipe se o Admin liberou "Staff pode ver os pontos da coordenação"
    && !(k === "equipe" && S.perfil.papel === "staff" && !S.perfil.staff_ve_relatorio));
  if (!secao || !disp.some(([k]) => k === secao)) secao = disp[0][0];
  const cont = await contadores().catch(() => ({}));
  if (ehAdmin()) SECOES.equipe.nome = "Visão geral";
  main.innerHTML = `<h2>Painel ${h(PAPEIS[S.perfil.papel])}</h2>
    <div class="mut" style="margin-bottom:8px">${ehAdmin() ? "Você vê todas as coordenações." : `Coordenação: ${h(S.perfil.coordenacoes?.nome || "")}`}</div>
    <div class="chips">${disp.map(([k, s]) => `<button data-sec="${k}" class="${secao === k ? "on" : ""}">${s.nome}${cont[k] ? `<span class="contador">${cont[k]}</span>` : ""}</button>`).join("")}</div>
    <div id="secao"><div class="carregando">Carregando...</div></div>`;
  on(main, "[data-sec]", "click", e => { secao = e.currentTarget.dataset.sec; telaPainel(main); });
  const alvo = q(main, "#secao");
  const recarregar = () => telaPainel(main);
  try { await SECOES[secao].tela(alvo, recarregar); }
  catch (e) { alvo.innerHTML = `<div class="card"><b>Não foi possível carregar.</b><div class="mut">${h(erroAmigavel(e))}</div></div>`; }
}

// =============== Cadastros ===============
let filtroCad = "aguardando_liberacao", buscaCad = "";
async function secCadastros(el, recarregar) {
  const [{ data, error }, ls] = await Promise.all([
    supabase.from("perfis").select("*, coordenacoes(nome), cargos(nome)").order("criado_em", { ascending: false }),
    listas(),
  ]);
  if (error) throw error;
  const n = s => data.filter(p => p.situacao === s).length;
  const desenha = () => {
    const termo = buscaCad.trim().toLowerCase();
    const lista = data.filter(p => p.situacao === filtroCad && (!termo || p.nome_completo.toLowerCase().includes(termo) || p.email.toLowerCase().includes(termo)));
    q(el, "#lista-cad").innerHTML = lista.map(p => `<div><div class="row"><div><b>${h(p.nome_completo)}</b>
        <div class="mut">${p.papel === "colaborador" ? h(p.cargos?.nome || "Sem cargo") : "Equipe de gestão"} · ${h(p.coordenacoes?.nome || "Sem coordenação")}</div>
        <div class="mut">${h(p.email)} · nasc. ${dataCurta(p.data_nascimento)} · cadastro ${dataCurta(p.criado_em)}</div></div>
        <span class="tag ${p.papel === "colaborador" ? "n" : "d"}">${PAPEIS[p.papel]}</span></div>
      <div class="acoes">${p.situacao === "aguardando_liberacao" ? `<button class="peq" data-liberar="${p.id}">Liberar acesso</button><button class="peq perigo" data-recusar-cad="${p.id}">Recusar</button>` : ""}
        ${p.id !== S.user.id ? `<button class="peq sec" data-editar="${p.id}">Editar perfil</button>` : '<span class="mut">Este é você</span>'}</div></div>`).join("")
      || '<div class="vazio">Ninguém nesta lista.</div>';
    on(el, "[data-liberar]", "click", async e => {
      const b = e.currentTarget; b.disabled = true;
      const { data: ok, error } = await supabase.from("perfis").update({ situacao: "ativo", liberado_por: S.user.id }).eq("id", b.dataset.liberar).select("id");
      if (error || !ok?.length) { b.disabled = false; return aviso(q(el, "#aviso-cad"), "erro", error ? erroAmigavel(error) : "Você não tem permissão para liberar este cadastro."); }
      recarregar();
    });
    // Recusar: o cadastro vai para "Inativo" e a pessoa não entra no app (dá para liberar depois em Editar perfil)
    on(el, "[data-recusar-cad]", "click", e => {
      const p = data.find(x => x.id === e.currentTarget.dataset.recusarCad);
      const j = abrirJanela(`<h3>Recusar cadastro</h3><div class="mut"><b>${h(p.nome_completo)}</b> · ${h(p.email)}</div>
        <div class="mut" style="margin-top:8px">A pessoa não vai conseguir entrar no app. O cadastro fica na lista "Inativo" e pode ser liberado depois, se for engano.</div>
        <div class="aviso" id="aviso-rcad"></div><button class="perigo" id="ok" style="width:100%;margin-top:12px">Recusar cadastro</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Voltar</button>`);
      q(j, "#ok").addEventListener("click", async ev => {
        ev.target.disabled = true;
        const { data: ok, error } = await supabase.from("perfis").update({ situacao: "inativo" }).eq("id", p.id).select("id");
        if (error || !ok?.length) { ev.target.disabled = false; return aviso(q(j, "#aviso-rcad"), "erro", error ? erroAmigavel(error) : "Você não tem permissão para recusar este cadastro."); }
        fecharJanela(); recarregar();
      });
    });
    on(el, "[data-editar]", "click", e => editarPerfil(data.find(p => p.id === e.currentTarget.dataset.editar), ls, recarregar));
  };
  el.innerHTML = `<div class="card"><div class="chips">${Object.entries(SITUACOES).map(([k, v]) => `<button data-f="${k}" class="${filtroCad === k ? "on" : ""}">${v} (${n(k)})</button>`).join("")}</div>
    <input id="busca-cad" placeholder="Buscar por nome ou e-mail" value="${h(buscaCad)}"><div class="aviso" id="aviso-cad"></div><div class="lista" id="lista-cad" style="margin-top:8px"></div></div>`;
  on(el, "[data-f]", "click", e => { filtroCad = e.currentTarget.dataset.f; secCadastros(el, recarregar); });
  q(el, "#busca-cad").addEventListener("input", e => { buscaCad = e.target.value; desenha(); });
  desenha();
}

function editarPerfil(p, ls, recarregar) {
  const meu = S.perfil.papel;
  const papeis = meu === "admin" ? ["colaborador", "staff", "gestao", "admin"] : meu === "gestao" ? ["colaborador", "staff"] : ["colaborador"];
  if (!papeis.includes(p.papel)) papeis.unshift(p.papel);
  const opt = (lista, atual) => lista.map(([v, t]) => `<option value="${h(v)}" ${String(v) === String(atual) ? "selected" : ""}>${h(t)}</option>`).join("");
  const el = abrirJanela(`<h3>${h(p.nome_completo)}</h3><div class="mut">${h(p.email)}</div>
    <label for="e-papel">Perfil</label><select id="e-papel">${opt(papeis.map(x => [x, PAPEIS[x]]), p.papel)}</select>
    <div class="mut" style="margin-top:6px">Ao virar Staff, Gestão ou Admin, o cargo é retirado e a pessoa sai do ranking dos colaboradores. Colaborador faz missões · Staff valida missões e libera cadastros · Gestão libera, promove a Staff e dá pontos por boa prática · Admin controla tudo.</div>
    <label for="e-sit">Situação</label><select id="e-sit">${opt(Object.entries(SITUACOES), p.situacao)}</select>
    ${meu === "admin" ? `<label for="e-coord">Coordenação</label><select id="e-coord">${opt(ls.coordenacoes.map(c => [c.id, c.nome]), p.coordenacao_id)}</select><div class="mut" style="margin-top:6px">Gestão e Staff só enxergam a coordenação escolhida aqui.</div>
      <div id="bloco-cargo"><label for="e-cargo">Cargo</label><select id="e-cargo"><option value="">Escolha...</option>${opt(ls.cargos.map(c => [c.id, c.nome]), p.cargo_id)}</select></div>
      <label class="chk"><input type="checkbox" id="e-rel" ${p.staff_ve_relatorio ? "checked" : ""}> Staff pode ver os pontos da coordenação</label>` : ""}
    <div class="aviso" id="aviso-ed"></div>
    <button id="salvar" style="width:100%;margin-top:14px">Salvar</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Cancelar</button>`);
  // Staff, Gestão e Admin não têm cargo: não contam junto com os colaboradores
  const cargoVisivel = () => {
    const bloco = q(el, "#bloco-cargo");
    if (bloco) bloco.style.display = q(el, "#e-papel").value === "colaborador" ? "" : "none";
  };
  q(el, "#e-papel").addEventListener("change", cargoVisivel);
  cargoVisivel();
  q(el, "#salvar").addEventListener("click", async e => {
    const mud = { papel: q(el, "#e-papel").value, situacao: q(el, "#e-sit").value };
    if (mud.papel !== "colaborador") mud.cargo_id = null;
    else if (meu === "admin" && !q(el, "#e-cargo").value) return aviso(q(el, "#aviso-ed"), "erro", "Escolha o cargo do colaborador.");
    if (mud.situacao === "ativo" && p.situacao !== "ativo") mud.liberado_por = S.user.id;
    if (meu === "admin") Object.assign(mud, { coordenacao_id: +q(el, "#e-coord").value, cargo_id: mud.papel === "colaborador" ? +q(el, "#e-cargo").value : null, staff_ve_relatorio: q(el, "#e-rel").checked });
    e.target.disabled = true;
    const { data, error } = await supabase.from("perfis").update(mud).eq("id", p.id).select("id");
    if (error || !data?.length) { e.target.disabled = false; return aviso(q(el, "#aviso-ed"), "erro", error ? erroAmigavel(error) : "Você não tem permissão para esta mudança."); }
    fecharJanela(); recarregar();
  });
}

// =============== Missões ===============
const STATUS_M = { aguardando_aprovacao: ["p", "Aguardando aprovação"], publicada: ["c", "Publicada"], encerrada: ["n", "Encerrada"], recusada: ["r", "Recusada"] };
let filtroMis = "publicada";
async function secMissoes(el, recarregar) {
  const [{ data, error }, ls] = await Promise.all([
    supabase.from("missoes").select("*").order("categoria").order("titulo"),
    listas(),
  ]);
  if (error) throw error;
  const nomeCoord = id => id ? (ls.coordenacoes.find(c => c.id === id)?.nome || "—") : "Todas as coordenações";
  const lista = data.filter(m => m.status === filtroMis);
  const admin = ehAdmin();
  el.innerHTML = `<div class="card"><div class="row"><div class="mut">${admin ? "Crie, edite, publique e encerre as missões do app." : "Proponha missões para a sua coordenação. O Admin aprova antes de publicar."}</div>
      <button id="nova">${admin ? "Nova missão" : "Propor missão"}</button></div>
    <div class="chips" style="margin-top:12px">${Object.entries(STATUS_M).map(([k, v]) => `<button data-f="${k}" class="${filtroMis === k ? "on" : ""}">${v[1]} (${data.filter(m => m.status === k).length})</button>`).join("")}</div>
    <div class="aviso" id="aviso-mis"></div>
    <div class="lista">${lista.map(m => `<div><div class="row"><div><b>${h(m.titulo)}</b><div class="mut">${h(m.categoria)} · ${FREQ[m.frequencia]}${m.exige_evidencia ? " · exige foto" : ""} · ${h(nomeCoord(m.coordenacao_id))}</div>
        ${m.inicio || m.fim ? `<div class="mut">Período: ${m.inicio ? dataCurta(m.inicio) : "…"} até ${m.fim ? dataCurta(m.fim) : "…"}</div>` : ""}</div><span class="pts">+${fmt(m.pontos)}</span></div>
        ${m.descricao ? `<div class="mut">${h(m.descricao)}</div>` : ""}
        ${admin ? `<div class="acoes"><button class="peq sec" data-editar="${m.id}">Editar</button>
          ${m.status === "aguardando_aprovacao" ? `<button class="peq" data-st="publicada" data-id="${m.id}">Aprovar e publicar</button><button class="peq perigo" data-st="recusada" data-id="${m.id}">Recusar</button>` : ""}
          ${m.status === "publicada" ? `<button class="peq perigo" data-st="encerrada" data-id="${m.id}">Encerrar</button>` : ""}
          ${m.status === "encerrada" || m.status === "recusada" ? `<button class="peq" data-st="publicada" data-id="${m.id}">Publicar de novo</button>` : ""}</div>` : ""}</div>`).join("")
      || '<div class="vazio">Nenhuma missão nesta lista.</div>'}</div></div>`;
  on(el, "[data-f]", "click", e => { filtroMis = e.currentTarget.dataset.f; secMissoes(el, recarregar); });
  q(el, "#nova").addEventListener("click", () => editarMissao(null, ls, data, recarregar));
  on(el, "[data-editar]", "click", e => editarMissao(data.find(m => m.id == e.currentTarget.dataset.editar), ls, data, recarregar));
  on(el, "[data-st]", "click", async e => {
    const b = e.currentTarget; b.disabled = true;
    const mud = { status: b.dataset.st };
    if (b.dataset.st === "publicada") mud.aprovada_por = S.user.id;
    const { error } = await supabase.from("missoes").update(mud).eq("id", b.dataset.id);
    if (error) { b.disabled = false; return aviso(q(el, "#aviso-mis"), "erro", erroAmigavel(error)); }
    recarregar();
  });
}

function editarMissao(m, ls, todas, recarregar) {
  const admin = ehAdmin();
  const v = m || { titulo: "", descricao: "", pontos: 50, frequencia: "livre", categoria: "Operacionais", exige_evidencia: false, coordenacao_id: admin ? null : S.perfil.coordenacao_id, inicio: "", fim: "" };
  const cats = [...new Set(["Diárias", "Operacionais", ...todas.map(x => x.categoria)])];
  const coords = admin ? [["", "Todas as coordenações"], ...ls.coordenacoes.map(c => [c.id, c.nome])] : [[S.perfil.coordenacao_id, S.perfil.coordenacoes?.nome || "Minha coordenação"]];
  const opt = (lista, atual) => lista.map(([k, t]) => `<option value="${h(k)}" ${String(k) === String(atual ?? "") ? "selected" : ""}>${h(t)}</option>`).join("");
  const el = abrirJanela(`<h3>${m ? "Editar missão" : admin ? "Nova missão" : "Propor missão"}</h3>
    <label for="m-tit">Título</label><input id="m-tit" maxlength="80" value="${h(v.titulo)}">
    <label for="m-desc">Descrição (o que a pessoa precisa fazer)</label><textarea id="m-desc" rows="3">${h(v.descricao || "")}</textarea>
    <div class="form2"><div><label for="m-pts">Bitolinhas</label><input id="m-pts" type="number" min="1" step="1" inputmode="numeric" value="${h(v.pontos)}"></div>
      <div><label for="m-freq">Frequência</label><select id="m-freq">${opt(Object.entries(FREQ), v.frequencia)}</select></div></div>
    <label for="m-cat">Categoria</label><input id="m-cat" list="m-cats" value="${h(v.categoria)}"><datalist id="m-cats">${cats.map(c => `<option value="${h(c)}">`).join("")}</datalist>
    <label for="m-coord">Para quem</label><select id="m-coord" ${admin ? "" : "disabled"}>${opt(coords, v.coordenacao_id)}</select>
    <div class="form2"><div><label for="m-ini">Começa em (opcional)</label><input id="m-ini" type="date" value="${h(v.inicio || "")}"></div>
      <div><label for="m-fim">Termina em (opcional)</label><input id="m-fim" type="date" value="${h(v.fim || "")}"></div></div>
    <label class="chk"><input type="checkbox" id="m-foto" ${v.exige_evidencia ? "checked" : ""}> Exigir foto como evidência</label>
    <div class="mut">Frequência: "Diária" pode ser feita uma vez por dia, "Sempre aberta" quantas vezes a pessoa quiser (cada envio é avaliado).</div>
    <div class="aviso" id="aviso-m"></div>
    <button id="salvar" style="width:100%;margin-top:14px">${m ? "Salvar alterações" : admin ? "Criar e publicar" : "Enviar para aprovação"}</button>
    <button class="sec" data-fechar style="width:100%;margin-top:8px">Cancelar</button>`);
  q(el, "#salvar").addEventListener("click", async e => {
    const dados = {
      titulo: q(el, "#m-tit").value.trim(),
      descricao: q(el, "#m-desc").value.trim() || null,
      pontos: parseInt(q(el, "#m-pts").value, 10),
      frequencia: q(el, "#m-freq").value,
      categoria: q(el, "#m-cat").value.trim() || "Operacionais",
      coordenacao_id: q(el, "#m-coord").value ? +q(el, "#m-coord").value : null,
      inicio: q(el, "#m-ini").value || null,
      fim: q(el, "#m-fim").value || null,
      exige_evidencia: q(el, "#m-foto").checked,
    };
    const av = q(el, "#aviso-m");
    if (!dados.titulo) return aviso(av, "erro", "Informe o título.");
    if (!(dados.pontos > 0)) return aviso(av, "erro", "As Bitolinhas precisam ser um número maior que zero.");
    if (dados.inicio && dados.fim && dados.fim < dados.inicio) return aviso(av, "erro", "A data de término é antes do início.");
    e.target.disabled = true;
    const r = m
      ? await supabase.from("missoes").update(dados).eq("id", m.id).select("id")
      : await supabase.from("missoes").insert({ ...dados, tipo: "manual", status: "aguardando_aprovacao" }).select("id");
    if (r.error || !r.data?.length) { e.target.disabled = false; return aviso(av, "erro", r.error ? erroAmigavel(r.error) : "Você não tem permissão para esta mudança."); }
    fecharJanela(); recarregar();
  });
}

// =============== Validação ===============
async function secValidacao(el, recarregar) {
  const sel = "*, missoes(titulo, pontos), perfis!missoes_concluidas_colaborador_id_fkey(nome_completo, coordenacoes(nome))";
  const [pend, feitas] = await Promise.all([
    supabase.from("missoes_concluidas").select(sel).eq("status", "enviada").order("enviada_em"),
    supabase.from("missoes_concluidas").select(sel).neq("status", "enviada").order("validada_em", { ascending: false }).limit(15),
  ]);
  if (pend.error) throw pend.error;
  const cartao = (c, acoes) => `<div><div class="row"><div><b>${h(c.missoes?.titulo)}</b><div class="mut">${h(c.perfis?.nome_completo)}${ehAdmin() ? ` · ${h(c.perfis?.coordenacoes?.nome || "")}` : ""} · ${quando(c.enviada_em)}</div></div><span class="pts">+${fmt(c.missoes?.pontos)}</span></div>
    ${c.evidencia_texto ? `<div style="margin-top:6px">${h(c.evidencia_texto)}</div>` : ""}
    ${!acoes && c.comentario ? `<div class="mut" style="margin-top:4px">💬 ${h(c.comentario)}</div>` : ""}
    ${c.evidencia_url ? `<img class="foto" alt="Foto da evidência" data-foto="${h(c.evidencia_url)}">` : '<div class="mut">Sem foto.</div>'}
    ${acoes ? `<div class="acoes"><button class="peq" data-validar="${c.id}">Validar e creditar</button><button class="peq perigo" data-recusar="${c.id}">Recusar</button></div>`
      : `<div class="mut">${c.status === "validada" ? "✓ Validada" : "✗ Recusada"}${c.motivo_recusa ? `: ${h(c.motivo_recusa)}` : ""} · ${quando(c.validada_em)}</div>`}</div>`;
  el.innerHTML = `<div class="card"><h3>Aguardando validação (${pend.data.length})</h3><div class="mut">Ao validar, as Bitolinhas são creditadas na hora. Você não pode validar uma missão sua.</div>
      <div class="aviso" id="aviso-val"></div><div class="lista">${pend.data.map(c => cartao(c, c.colaborador_id !== S.user.id)).join("") || '<div class="vazio">Nada para validar agora.</div>'}</div></div>
    <div class="card"><h3>Avaliadas recentemente</h3><div class="lista">${(feitas.data || []).map(c => cartao(c, false)).join("") || '<div class="vazio">Nenhuma ainda.</div>'}</div></div>`;
  // Fotos privadas: gera um link temporário para cada uma
  el.querySelectorAll("[data-foto]").forEach(async img => {
    const { data } = await supabase.storage.from("evidencias").createSignedUrl(img.dataset.foto, 3600);
    if (data?.signedUrl) img.src = data.signedUrl; else img.replaceWith(Object.assign(document.createElement("div"), { className: "mut", textContent: "Foto indisponível." }));
  });
  // Validar: pode deixar um retorno para a pessoa e reconhecer no mural da coordenação
  on(el, "[data-validar]", "click", e => {
    const c = pend.data.find(x => x.id == e.currentTarget.dataset.validar);
    const nome = c.perfis?.nome_completo?.split(" ")[0] || "";
    const j = abrirJanela(`<h3>Validar missão</h3><div class="mut"><b>${h(c.missoes?.titulo)}</b> · ${h(c.perfis?.nome_completo)} · +${fmt(c.missoes?.pontos)} Bitolinhas</div>
      <label for="v-coment">Retorno para ${h(nome || "a pessoa")} (opcional)</label><textarea id="v-coment" rows="3" maxlength="500" placeholder="Ex.: Ótima evidência, obrigado por abrir o CRP!"></textarea>
      <label class="chk"><input type="checkbox" id="v-mural"> Reconhecer no mural da coordenação</label>
      <div class="mut">O mural mostra o primeiro nome e a inicial do sobrenome, com o seu retorno (ou o nome da missão), para toda a coordenação.</div>
      <div class="aviso" id="aviso-v"></div><button id="ok" style="width:100%;margin-top:12px">Validar e creditar</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Voltar</button>`);
    q(j, "#ok").addEventListener("click", async ev => {
      const b = ev.currentTarget, comentario = q(j, "#v-coment").value.trim();
      b.disabled = true;
      const mud = { status: "validada" };
      if (comentario) mud.comentario = comentario;
      const { error } = await supabase.from("missoes_concluidas").update(mud).eq("id", c.id);
      if (error) { b.disabled = false; return aviso(q(j, "#aviso-v"), "erro", /comentario/.test(error.message) ? "Rode o supabase/006_relatos_reconhecimento.sql para guardar o retorno." : erroAmigavel(error)); }
      if (q(j, "#v-mural").checked) {
        const m = await supabase.rpc("reconhecer", { p_origem: "missao", p_ref: c.id, p_texto: comentario || `Missão "${c.missoes?.titulo}" concluída.` });
        if (m.error) { b.textContent = "Validada"; return aviso(q(j, "#aviso-v"), "erro", "A missão foi validada, mas o mural não: " + erroAmigavel(m.error)); }
      }
      fecharJanela(); recarregar();
    });
  });
  on(el, "[data-recusar]", "click", e => {
    const id = e.currentTarget.dataset.recusar;
    const j = abrirJanela(`<h3>Recusar envio</h3><label for="motivo">Motivo (a pessoa vai ver)</label><textarea id="motivo" rows="3" maxlength="500" placeholder="Ex.: a foto não mostra o CRP. Tire outra mostrando o número."></textarea>
      <div class="aviso" id="aviso-rec"></div><button id="ok" style="width:100%;margin-top:12px">Recusar envio</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Voltar</button>`);
    q(j, "#ok").addEventListener("click", async ev => {
      ev.target.disabled = true;
      const { error } = await supabase.from("missoes_concluidas").update({ status: "recusada", motivo_recusa: q(j, "#motivo").value.trim() || null }).eq("id", id);
      if (error) { ev.target.disabled = false; return aviso(q(j, "#aviso-rec"), "erro", erroAmigavel(error)); }
      fecharJanela(); recarregar();
    });
  });
}

// =============== Boa prática ===============
async function secBoaPratica(el, recarregar) {
  const [pes, rec] = await Promise.all([
    supabase.from("perfis").select("id, nome_completo, coordenacoes(nome)").eq("situacao", "ativo").eq("papel", "colaborador").neq("id", S.user.id).order("nome_completo"),
    supabase.from("pontos").select("*, perfis!pontos_colaborador_id_fkey(nome_completo)").eq("origem", "boa_pratica").order("criado_em", { ascending: false }).limit(15),
  ]);
  if (pes.error) throw pes.error;
  el.innerHTML = `<div class="card"><h3>Reconhecer uma boa prática</h3><div class="mut">Credite Bitolinhas por uma atitude de segurança observada no dia a dia. Só a operação (perfil Colaborador) recebe Bitolinhas.</div>
      <label for="bp-pessoa">Pessoa</label><select id="bp-pessoa"><option value="">Escolha...</option>${pes.data.map(p => `<option value="${p.id}">${h(p.nome_completo)}${ehAdmin() ? ` (${h(p.coordenacoes?.nome || "")})` : ""}</option>`).join("")}</select>
      <div class="form2"><div><label for="bp-qtd">Bitolinhas</label><input id="bp-qtd" type="number" min="1" step="1" value="50" inputmode="numeric"></div><div></div></div>
      <label for="bp-motivo">Motivo (a pessoa vai ver)</label><input id="bp-motivo" maxlength="140" placeholder="Ex.: Parou a atividade ao perceber um risco">
      <label class="chk"><input type="checkbox" id="bp-mural" checked> Reconhecer no mural da coordenação</label>
      <div class="mut">O mural mostra o primeiro nome, a inicial do sobrenome e o motivo para toda a coordenação.</div>
      <div class="aviso" id="aviso-bp"></div><button id="bp-ok" style="margin-top:14px">Creditar Bitolinhas</button></div>
    <div class="card"><h3>Reconhecimentos recentes</h3><div class="lista">${(rec.data || []).map(p => `<div class="row"><div>${h(p.perfis?.nome_completo)}<div class="mut">${h(p.motivo)} · ${quando(p.criado_em)}</div></div><b class="pos">+${fmt(p.quantidade)}</b></div>`).join("") || '<div class="vazio">Nenhum ainda.</div>'}</div></div>`;
  q(el, "#bp-ok").addEventListener("click", async e => {
    const av = q(el, "#aviso-bp");
    const dados = { colaborador_id: q(el, "#bp-pessoa").value, quantidade: parseInt(q(el, "#bp-qtd").value, 10), motivo: q(el, "#bp-motivo").value.trim(), origem: "boa_pratica", concedido_por: S.user.id };
    if (!dados.colaborador_id) return aviso(av, "erro", "Escolha a pessoa.");
    if (!(dados.quantidade > 0)) return aviso(av, "erro", "Informe as Bitolinhas.");
    if (!dados.motivo) return aviso(av, "erro", "Informe o motivo.");
    dados.motivo = "Boa prática: " + dados.motivo;
    e.target.disabled = true;
    const { data: novo, error } = await supabase.from("pontos").insert(dados).select("id").single();
    if (error) { e.target.disabled = false; return aviso(av, "erro", erroAmigavel(error)); }
    if (q(el, "#bp-mural").checked) {
      const m = await supabase.rpc("reconhecer", { p_origem: "boa_pratica", p_ref: novo.id, p_texto: dados.motivo.replace(/^Boa prática: /, "") });
      if (m.error && !/Could not find|does not exist/i.test(m.error.message)) return aviso(av, "erro", "As Bitolinhas foram creditadas, mas o mural não: " + erroAmigavel(m.error));
    }
    recarregar();
  });
}

// =============== Loja (Admin) ===============
async function secLoja(el, recarregar) {
  const [rec, res] = await Promise.all([
    supabase.from("recompensas").select("*").order("custo_pontos"),
    supabase.from("resgates").select("*, recompensas(nome, icone, custo_pontos), perfis!resgates_colaborador_id_fkey(nome_completo, coordenacoes(nome))").order("criado_em", { ascending: false }).limit(100),
  ]);
  if (rec.error) throw rec.error;
  if (res.error) throw res.error;
  const SIT = { solicitado: ["p", "Solicitado"], entregue: ["c", "Entregue"], cancelado: ["n", "Cancelado"] };
  el.innerHTML = `<div class="card"><h3>Resgates</h3><div class="mut">Marque como entregue quando a pessoa receber. Cancelar devolve as Bitolinhas.</div><div class="aviso" id="aviso-res"></div>
      <div class="lista">${res.data.map(r => `<div><div class="row"><div>${h(r.recompensas?.icone)} <b>${h(r.recompensas?.nome)}</b><div class="mut">${h(r.perfis?.nome_completo)} · ${h(r.perfis?.coordenacoes?.nome || "")} · ${quando(r.criado_em)}</div></div><span class="tag ${SIT[r.status]?.[0] || "n"}">${SIT[r.status]?.[1] || h(r.status)}</span></div>
        ${r.status === "solicitado" ? `<div class="acoes"><button class="peq" data-res="entregue" data-id="${r.id}">Marcar como entregue</button><button class="peq perigo" data-res="cancelado" data-id="${r.id}">Cancelar e devolver</button></div>` : ""}</div>`).join("") || '<div class="vazio">Nenhum resgate ainda.</div>'}</div></div>
    <div class="card"><div class="row"><h3>Recompensas</h3><button class="peq" id="nova-rec">Nova recompensa</button></div>
      <div class="lista">${rec.data.map(i => `<div class="row"><div>${h(i.icone)} <b>${h(i.nome)}</b><div class="mut">${h(i.categoria)} · ${fmt(i.custo_pontos)} Bitolinhas · ${i.estoque == null ? "estoque livre" : `estoque ${fmt(i.estoque)}`}${i.ativo ? "" : " · oculta"}</div></div><button class="peq sec" data-rec="${i.id}">Editar</button></div>`).join("") || '<div class="vazio">Nenhuma recompensa.</div>'}</div></div>`;
  on(el, "[data-res]", "click", async e => {
    const b = e.currentTarget; b.disabled = true;
    const { error } = await supabase.from("resgates").update({ status: b.dataset.res }).eq("id", b.dataset.id);
    if (error) { b.disabled = false; return aviso(q(el, "#aviso-res"), "erro", erroAmigavel(error)); }
    recarregar();
  });
  const editar = i => {
    const v = i || { nome: "", icone: "🎁", categoria: "Produtos", custo_pontos: 1000, estoque: null, descricao: "", ativo: true };
    const j = abrirJanela(`<h3>${i ? "Editar recompensa" : "Nova recompensa"}</h3>
      <div class="form2"><div><label for="r-nome">Nome</label><input id="r-nome" value="${h(v.nome)}"></div><div><label for="r-ico">Ícone (emoji)</label><input id="r-ico" maxlength="4" value="${h(v.icone)}"></div></div>
      <label for="r-desc">Descrição (opcional)</label><input id="r-desc" value="${h(v.descricao || "")}">
      <div class="form2"><div><label for="r-cat">Categoria</label><input id="r-cat" value="${h(v.categoria)}"></div><div><label for="r-custo">Custo em Bitolinhas</label><input id="r-custo" type="number" min="1" value="${h(v.custo_pontos)}"></div></div>
      <label for="r-est">Estoque (vazio = sem limite)</label><input id="r-est" type="number" min="0" value="${v.estoque ?? ""}">
      <label class="chk"><input type="checkbox" id="r-ativo" ${v.ativo ? "checked" : ""}> Mostrar na loja</label>
      <div class="aviso" id="aviso-r"></div><button id="ok" style="width:100%;margin-top:12px">Salvar</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Cancelar</button>`);
    q(j, "#ok").addEventListener("click", async ev => {
      const est = q(j, "#r-est").value;
      const d = { nome: q(j, "#r-nome").value.trim(), icone: q(j, "#r-ico").value.trim() || "🎁", descricao: q(j, "#r-desc").value.trim() || null, categoria: q(j, "#r-cat").value.trim() || "Produtos", custo_pontos: parseInt(q(j, "#r-custo").value, 10), estoque: est === "" ? null : parseInt(est, 10), ativo: q(j, "#r-ativo").checked };
      if (!d.nome || !(d.custo_pontos > 0)) return aviso(q(j, "#aviso-r"), "erro", "Informe o nome e um custo maior que zero.");
      ev.target.disabled = true;
      const r = i ? await supabase.from("recompensas").update(d).eq("id", i.id) : await supabase.from("recompensas").insert(d);
      if (r.error) { ev.target.disabled = false; return aviso(q(j, "#aviso-r"), "erro", erroAmigavel(r.error)); }
      fecharJanela(); recarregar();
    });
  };
  q(el, "#nova-rec").addEventListener("click", () => editar(null));
  on(el, "[data-rec]", "click", e => editar(rec.data.find(i => i.id == e.currentTarget.dataset.rec)));
}

// =============== Coordenações e cargos (Admin) ===============
async function secListas(el, recarregar) {
  const ls = await listas();
  const bloco = (tabela, titulo, itens) => `<div class="card"><h3>${titulo}</h3><div class="lista">${itens.map(i => `<div class="row"><span>${h(i.nome)}</span><button class="peq sec" data-ren="${tabela}" data-id="${i.id}" data-nome="${h(i.nome)}">Renomear</button></div>`).join("")}</div>
    <div class="row" style="margin-top:10px"><input id="novo-${tabela}" placeholder="Nova opção"><button class="peq" data-add="${tabela}">Adicionar</button></div></div>`;
  el.innerHTML = `<div class="aviso" id="aviso-ls"></div><div class="grid2">${bloco("coordenacoes", "Coordenações", ls.coordenacoes)}${bloco("cargos", "Cargos", ls.cargos)}</div>`;
  const av = q(el, "#aviso-ls");
  on(el, "[data-add]", "click", async e => {
    const t = e.currentTarget.dataset.add, nome = q(el, `#novo-${t}`).value.trim();
    if (!nome) return;
    const { error } = await supabase.from(t).insert({ nome });
    if (error) return aviso(av, "erro", erroAmigavel(error));
    recarregar();
  });
  on(el, "[data-ren]", "click", e => {
    const b = e.currentTarget;
    const j = abrirJanela(`<h3>Renomear</h3><input id="nome" value="${h(b.dataset.nome)}"><div class="aviso" id="aviso-ren"></div><button id="ok" style="width:100%;margin-top:12px">Salvar</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Cancelar</button>`);
    q(j, "#ok").addEventListener("click", async () => {
      const { error } = await supabase.from(b.dataset.ren).update({ nome: q(j, "#nome").value.trim() }).eq("id", b.dataset.id);
      if (error) return aviso(q(j, "#aviso-ren"), "erro", erroAmigavel(error));
      fecharJanela(); recarregar();
    });
  });
}

// =============== Quiz e Bitolinhas automáticas ===============
// Staff, Gestão e Admin criam e editam as perguntas; só o Admin muda os valores e o teto diário.
let filtroQuiz = "ativas";
async function secQuiz(el, recarregar) {
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const [pq, cfg, ck, rp] = await Promise.all([
    supabase.from("quiz_perguntas").select("*").order("tema").order("id"),
    supabase.from("config_automaticos").select("*").eq("id", 1).maybeSingle(),
    supabase.from("checkins").select("colaborador_id", { count: "exact", head: true }).eq("dia", hoje),
    supabase.from("quiz_respostas").select("acertou").eq("dia", hoje).limit(5000),
  ]);
  if (pq.error) {
    if (/quiz_perguntas|does not exist|schema cache/i.test(pq.error.message)) {
      el.innerHTML = '<div class="card"><b>Falta um ajuste no banco.</b><div class="mut">Rode o arquivo supabase/004_pontos_automaticos.sql no SQL Editor do Supabase para ligar o check-in, o quiz e o jogo.</div></div>';
      return;
    }
    throw pq.error;
  }
  const todas = pq.data, c = cfg.data;
  const lista = todas.filter(p => filtroQuiz === "ativas" ? p.ativo : !p.ativo);
  const resp = rp.data || [];
  const acertoPct = resp.length ? Math.round(resp.filter(r => r.acertou).length / resp.length * 100) : null;
  el.innerHTML = `<div class="card"><h3>Hoje${ehAdmin() ? "" : " na coordenação"}</h3>
      <div class="mut">${fmt(ck.count || 0)} check-ins · ${fmt(resp.length)} respostas no quiz${acertoPct != null ? ` · ${acertoPct}% de acerto` : ""}</div></div>
    ${c ? `<div class="card"><h3>Bitolinhas automáticas</h3><div class="mut">Creditadas na hora, sem aprovação. O teto diário vale para a soma de check-in, quiz e jogo.</div>
      ${ehAdmin() ? `<div class="form2">
        <div><label for="c-teto">Teto por dia</label><input id="c-teto" type="number" min="0" value="${c.teto_diario}"></div>
        <div><label for="c-ck">Check-in</label><input id="c-ck" type="number" min="0" value="${c.checkin_pontos}"></div>
        <div><label for="c-bonus">Bônus 7 dias seguidos</label><input id="c-bonus" type="number" min="0" value="${c.bonus_sequencia}"></div>
        <div><label for="c-qn">Perguntas por dia</label><input id="c-qn" type="number" min="1" max="10" value="${c.quiz_perguntas_dia}"></div>
        <div><label for="c-qp">Por acerto no quiz</label><input id="c-qp" type="number" min="0" value="${c.quiz_pontos_acerto}"></div>
        <div><label for="c-jogo">Jogo (máximo/dia)</label><input id="c-jogo" type="number" min="0" value="${c.jogo_pontos_max}"></div>
        ${"relato_pontos" in c ? `<div><label for="c-rel">Relato aceito</label><input id="c-rel" type="number" min="0" value="${c.relato_pontos}"></div>` : ""}</div>
        ${"relato_pontos" in c ? '<div class="mut" style="margin-top:6px">Relato aceito: creditado quando Staff ou Gestão aceitam um relato de segurança (fora do teto diário; relato anônimo não ganha).</div>' : ""}
        <div class="aviso" id="aviso-cfg"></div><button id="c-salvar" style="margin-top:12px">Salvar valores</button>`
      : `<div class="mut" style="margin-top:6px">Teto por dia: ${fmt(c.teto_diario)} · Check-in: ${fmt(c.checkin_pontos)} (+${fmt(c.bonus_sequencia)} a cada 7 dias seguidos) · Quiz: ${c.quiz_perguntas_dia} perguntas, ${fmt(c.quiz_pontos_acerto)} por acerto · Jogo: até ${fmt(c.jogo_pontos_max)} na 1ª partida do dia.${"relato_pontos" in c ? ` Relato aceito: ${fmt(c.relato_pontos)}.` : ""} Só o Admin muda esses valores.</div>`}</div>` : ""}
    <div class="card"><div class="row"><div><h3>Perguntas do quiz</h3><div class="mut">Cada pessoa recebe ${c?.quiz_perguntas_dia || 3} perguntas sorteadas por dia entre as ativas.</div></div><button class="peq" id="q-nova">Nova pergunta</button></div>
      <div class="chips" style="margin-top:12px"><button data-fq="ativas" class="${filtroQuiz === "ativas" ? "on" : ""}">Ativas (${todas.filter(p => p.ativo).length})</button><button data-fq="inativas" class="${filtroQuiz === "inativas" ? "on" : ""}">Desativadas (${todas.filter(p => !p.ativo).length})</button></div>
      <div class="aviso" id="aviso-q"></div>
      <div class="lista">${lista.map(p => `<div><div class="row"><div><b>${h(p.pergunta)}</b><div class="mut">${h(p.tema)} · Certa: ${h(p.alternativas[p.correta])}</div></div></div>
        <div class="acoes"><button class="peq sec" data-qed="${p.id}">Editar</button><button class="peq ${p.ativo ? "perigo" : ""}" data-qat="${p.id}" data-v="${p.ativo ? "0" : "1"}">${p.ativo ? "Desativar" : "Ativar"}</button></div></div>`).join("")
        || '<div class="vazio">Nenhuma pergunta nesta lista.</div>'}</div></div>`;
  on(el, "[data-fq]", "click", e => { filtroQuiz = e.currentTarget.dataset.fq; secQuiz(el, recarregar); });
  q(el, "#q-nova").addEventListener("click", () => editarPergunta(null, todas, recarregar));
  on(el, "[data-qed]", "click", e => editarPergunta(todas.find(p => p.id == e.currentTarget.dataset.qed), todas, recarregar));
  on(el, "[data-qat]", "click", async e => {
    const b = e.currentTarget; b.disabled = true;
    const { error } = await supabase.from("quiz_perguntas").update({ ativo: b.dataset.v === "1" }).eq("id", b.dataset.qat);
    if (error) { b.disabled = false; return aviso(q(el, "#aviso-q"), "erro", erroAmigavel(error)); }
    recarregar();
  });
  q(el, "#c-salvar")?.addEventListener("click", async e => {
    const n = id => parseInt(q(el, id).value, 10);
    const d = { teto_diario: n("#c-teto"), checkin_pontos: n("#c-ck"), bonus_sequencia: n("#c-bonus"), quiz_perguntas_dia: n("#c-qn"), quiz_pontos_acerto: n("#c-qp"), jogo_pontos_max: n("#c-jogo"), atualizado_em: new Date().toISOString() };
    if (q(el, "#c-rel")) d.relato_pontos = n("#c-rel");
    if (Object.values(d).some(v => typeof v === "number" && !(v >= 0))) return aviso(q(el, "#aviso-cfg"), "erro", "Use números inteiros, zero ou maiores.");
    if (d.quiz_perguntas_dia < 1 || d.quiz_perguntas_dia > 10) return aviso(q(el, "#aviso-cfg"), "erro", "Perguntas por dia: de 1 a 10.");
    e.target.disabled = true;
    const { data, error } = await supabase.from("config_automaticos").update(d).eq("id", 1).select("id");
    e.target.disabled = false;
    if (error || !data?.length) return aviso(q(el, "#aviso-cfg"), "erro", error ? erroAmigavel(error) : "Você não tem permissão para esta mudança.");
    aviso(q(el, "#aviso-cfg"), "ok", "Valores salvos. Já valem para as próximas Bitolinhas.");
  });
}

function editarPergunta(p, todas, recarregar) {
  const v = p || { pergunta: "", alternativas: ["", "", "", ""], correta: 0, explicacao: "", tema: "Segurança", ativo: true };
  const alts = [...v.alternativas]; while (alts.length < 5) alts.push("");
  const temas = [...new Set(["Segurança", "Atitude segura", "EPI", "Manobra", "Shisa Kanko", ...todas.map(x => x.tema)])];
  const el = abrirJanela(`<h3>${p ? "Editar pergunta" : "Nova pergunta"}</h3>
    <label for="q-perg">Pergunta</label><textarea id="q-perg" rows="3">${h(v.pergunta)}</textarea>
    <label>Alternativas (marque a certa; deixe em branco as que não usar)</label>
    ${alts.map((a, i) => `<div class="alt-ed"><input type="radio" name="q-certa" value="${i}" ${i === v.correta ? "checked" : ""} aria-label="Alternativa ${i + 1} é a certa"><input id="q-alt-${i}" maxlength="200" placeholder="Alternativa ${i + 1}" value="${h(a)}"></div>`).join("")}
    <label for="q-exp">Explicação (aparece depois da resposta)</label><textarea id="q-exp" rows="3">${h(v.explicacao || "")}</textarea>
    <label for="q-tema">Tema</label><input id="q-tema" list="q-temas" value="${h(v.tema)}"><datalist id="q-temas">${temas.map(t => `<option value="${h(t)}">`).join("")}</datalist>
    <label class="chk"><input type="checkbox" id="q-ativo" ${v.ativo ? "checked" : ""}> Ativa (entra no sorteio do quiz)</label>
    <div class="aviso" id="aviso-qe"></div>
    <button id="salvar" style="width:100%;margin-top:14px">Salvar</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Cancelar</button>`);
  q(el, "#salvar").addEventListener("click", async e => {
    const av = q(el, "#aviso-qe");
    const marcada = +(el.querySelector('input[name="q-certa"]:checked')?.value ?? -1);
    const usadas = alts.map((_, i) => ({ i, t: q(el, `#q-alt-${i}`).value.trim() })).filter(x => x.t);
    const correta = usadas.findIndex(x => x.i === marcada);
    const dados = { pergunta: q(el, "#q-perg").value.trim(), alternativas: usadas.map(x => x.t), correta, explicacao: q(el, "#q-exp").value.trim() || null, tema: q(el, "#q-tema").value.trim() || "Segurança", ativo: q(el, "#q-ativo").checked };
    if (!dados.pergunta) return aviso(av, "erro", "Escreva a pergunta.");
    if (usadas.length < 2) return aviso(av, "erro", "Preencha pelo menos 2 alternativas.");
    if (correta < 0) return aviso(av, "erro", "Marque qual alternativa é a certa (ela precisa estar preenchida).");
    e.target.disabled = true;
    const r = p ? await supabase.from("quiz_perguntas").update(dados).eq("id", p.id).select("id") : await supabase.from("quiz_perguntas").insert(dados).select("id");
    if (r.error || !r.data?.length) { e.target.disabled = false; return aviso(av, "erro", r.error ? erroAmigavel(r.error) : "Você não tem permissão para esta mudança."); }
    fecharJanela(); recarregar();
  });
}

export { carregarPerfil };

// =============== Privacidade (LGPD) ===============
const PEDIDOS = { acesso: "Informações sobre os dados", correcao: "Correção de dados", exclusao: "Exclusão de dados" };
const PRAZO_FOTOS_DIAS = 90;  // prazo de guarda das fotos (o mesmo do aviso de privacidade)

// Apaga arquivos do Storage em lotes
async function apagarArquivos(caminhos, pasta = "evidencias") {
  for (let i = 0; i < caminhos.length; i += 100) {
    const { error } = await supabase.storage.from(pasta).remove(caminhos.slice(i, i + 100));
    if (error) throw error;
  }
}

async function secPrivacidade(el, recarregar) {
  const limite = new Date(Date.now() - PRAZO_FOTOS_DIAS * 864e5).toISOString();
  const [ped, fotos, semAviso, fotosRel] = await Promise.all([
    supabase.from("solicitacoes_privacidade").select("*, perfis!solicitacoes_privacidade_perfil_id_fkey(nome_completo, email, situacao, coordenacoes(nome))").order("criado_em", { ascending: false }).limit(100),
    supabase.from("missoes_concluidas").select("id, evidencia_url").not("evidencia_url", "is", null).neq("status", "enviada").lt("validada_em", limite),
    supabase.from("perfis").select("id", { count: "exact", head: true }).eq("situacao", "ativo").is("aviso_privacidade_em", null),
    supabase.rpc("fotos_relatos_para_apagar", { p_dias: PRAZO_FOTOS_DIAS }),
  ]);
  const relVencidas = fotosRel.data || [];
  if (ped.error) throw ped.error;
  const abertos = ped.data.filter(p => p.status === "aberta"), feitos = ped.data.filter(p => p.status !== "aberta");
  const cartao = p => `<div><div class="row"><div><b>${h(PEDIDOS[p.tipo])}</b>
      <div class="mut">${h(p.perfis?.nome_completo)} · ${h(p.perfis?.email)}${p.perfis?.coordenacoes?.nome ? ` · ${h(p.perfis.coordenacoes.nome)}` : ""}</div>
      <div class="mut">Pedido em ${dataCurta(p.criado_em)}${p.status === "aberta" ? ` · responder até ${dataCurta(new Date(new Date(p.criado_em).getTime() + 15 * 864e5).toISOString())}` : ` · concluído em ${dataCurta(p.concluida_em)}`}</div></div>
      <span class="tag ${p.status === "aberta" ? "p" : "c"}">${p.status === "aberta" ? "Aberto" : "Concluído"}</span></div>
    ${p.mensagem ? `<div style="margin-top:6px">${h(p.mensagem)}</div>` : ""}
    ${p.resposta ? `<div class="mut" style="margin-top:6px">Resposta: ${h(p.resposta)}</div>` : ""}
    ${p.status === "aberta" ? `<div class="acoes">${p.tipo === "exclusao" && p.perfil_id !== S.user.id ? `<button class="peq perigo" data-excluir="${p.id}">Excluir os dados desta pessoa</button>` : ""}
      <button class="peq sec" data-responder="${p.id}">Responder e concluir</button></div>` : ""}</div>`;
  const nFotos = (fotos.data?.length || 0) + relVencidas.length;
  el.innerHTML = `<div class="card"><h3>Pedidos sobre dados pessoais (${abertos.length})</h3>
      <div class="mut">Pedidos de acesso, correção e exclusão feitos pelo app. O prazo de resposta é de 15 dias. Correções de coordenação e cargo são feitas em Cadastros → Editar perfil; correções de nome, e-mail ou nascimento, no Supabase.</div>
      <div class="aviso" id="aviso-priv"></div><div class="lista">${abertos.map(cartao).join("") || '<div class="vazio">Nenhum pedido aberto.</div>'}</div></div>
    <div class="card"><h3>Prazo de guarda das fotos</h3>
      <div class="mut">As fotos de evidência são apagadas ${PRAZO_FOTOS_DIAS} dias depois da avaliação, e as dos relatos, ${PRAZO_FOTOS_DIAS} dias depois que o relato é fechado, como diz o aviso de privacidade. A missão, o relato e as Bitolinhas continuam no histórico.</div>
      <div style="margin-top:8px"><b>${fmt(nFotos)}</b> ${nFotos === 1 ? "foto passou" : "fotos passaram"} do prazo.</div>
      <div class="aviso" id="aviso-fotos"></div>
      ${nFotos ? `<button class="peq" id="limpar-fotos" style="margin-top:10px">Apagar ${fmt(nFotos)} ${nFotos === 1 ? "foto" : "fotos"} agora</button>` : ""}</div>
    <div class="card"><h3>Aviso de privacidade</h3>
      <div class="mut">${semAviso.count ? `${fmt(semAviso.count)} ${semAviso.count === 1 ? "pessoa ativa ainda não confirmou" : "pessoas ativas ainda não confirmaram"} a leitura. Elas confirmam no próximo acesso.` : "Todas as pessoas ativas já confirmaram a leitura do aviso."}</div>
      <div class="acoes"><a href="privacidade.html" target="_blank" rel="noopener" style="color:var(--blue);font-weight:600">Abrir o aviso de privacidade</a></div></div>
    ${feitos.length ? `<div class="card"><h3>Pedidos concluídos</h3><div class="lista">${feitos.map(cartao).join("")}</div></div>` : ""}`;

  on(el, "[data-responder]", "click", e => {
    const p = ped.data.find(x => x.id == e.currentTarget.dataset.responder);
    const j = abrirJanela(`<h3>Responder pedido</h3><div class="mut">${h(PEDIDOS[p.tipo])} · ${h(p.perfis?.nome_completo)}</div>
      <label for="resp">Resposta (a pessoa vai ver no Perfil)</label><textarea id="resp" rows="3" placeholder="Ex.: dado corrigido conforme pedido."></textarea>
      <div class="aviso" id="aviso-resp"></div><button id="ok" style="width:100%;margin-top:12px">Concluir pedido</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Voltar</button>`);
    q(j, "#ok").addEventListener("click", async ev => {
      const resposta = q(j, "#resp").value.trim();
      if (!resposta) return aviso(q(j, "#aviso-resp"), "erro", "Escreva a resposta.");
      ev.target.disabled = true;
      const { error } = await supabase.from("solicitacoes_privacidade").update({ status: "concluida", resposta }).eq("id", p.id);
      if (error) { ev.target.disabled = false; return aviso(q(j, "#aviso-resp"), "erro", erroAmigavel(error)); }
      fecharJanela(); recarregar();
    });
  });

  on(el, "[data-excluir]", "click", e => {
    const p = ped.data.find(x => x.id == e.currentTarget.dataset.excluir);
    const j = abrirJanela(`<h3>Excluir os dados de ${h(p.perfis?.nome_completo)}</h3>
      <div class="mut">Apaga nome, e-mail, data de nascimento, descrições e fotos das missões, fotos e comentários dos relatos e os reconhecimentos do mural, e encerra o acesso. Os relatos continuam no histórico de segurança, sem identificação. As Bitolinhas e o histórico ficam sem identificação, para os totais da coordenação não mudarem. Não dá para desfazer.</div>
      <label for="conf">Para confirmar, digite EXCLUIR</label><input id="conf" autocomplete="off">
      <div class="aviso" id="aviso-exc"></div><button id="ok" class="perigo" style="width:100%;margin-top:12px">Excluir dados</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Voltar</button>`);
    q(j, "#ok").addEventListener("click", async ev => {
      const av = q(j, "#aviso-exc");
      if (q(j, "#conf").value.trim().toUpperCase() !== "EXCLUIR") return aviso(av, "erro", "Digite EXCLUIR para confirmar.");
      ev.target.disabled = true; ev.target.textContent = "Excluindo...";
      try {
        // 1. Fotos: as ligadas às missões e qualquer outra na pasta da pessoa
        const [{ data: env }, { data: pasta }] = await Promise.all([
          supabase.from("missoes_concluidas").select("evidencia_url").eq("colaborador_id", p.perfil_id).not("evidencia_url", "is", null),
          supabase.storage.from("evidencias").list(p.perfil_id, { limit: 1000 }),
        ]);
        const caminhos = [...new Set([...(env || []).map(x => x.evidencia_url), ...(pasta || []).map(f => `${p.perfil_id}/${f.name}`)])];
        if (caminhos.length) await apagarArquivos(caminhos);
        // Fotos dos relatos da pessoa (ficam em outra pasta, com nomes aleatórios)
        const rel = await supabase.rpc("fotos_relatos_para_apagar", { p_dias: PRAZO_FOTOS_DIAS, p_perfil: p.perfil_id });
        if (rel.data?.length) await apagarArquivos(rel.data.map(f => f.foto_url), "relatos");
        // 2. Cadastro, textos e login
        const { error } = await supabase.rpc("excluir_dados_pessoais", { p_perfil: p.perfil_id });
        if (error) throw error;
        await supabase.from("solicitacoes_privacidade").update({ status: "concluida", resposta: "Dados excluídos." }).eq("id", p.id);
        fecharJanela(); recarregar();
      } catch (err) {
        ev.target.disabled = false; ev.target.textContent = "Excluir dados";
        aviso(av, "erro", erroAmigavel(err));
      }
    });
  });

  q(el, "#limpar-fotos")?.addEventListener("click", async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = "Apagando...";
    try {
      if (fotos.data?.length) {
        await apagarArquivos(fotos.data.map(f => f.evidencia_url));
        const { error } = await supabase.rpc("limpar_evidencias", { p_ids: fotos.data.map(f => f.id) });
        if (error) throw error;
      }
      if (relVencidas.length) {
        await apagarArquivos(relVencidas.map(f => f.foto_url), "relatos");
        const { error } = await supabase.rpc("limpar_fotos_relatos", { p_ids: relVencidas.map(f => f.id) });
        if (error) throw error;
      }
      recarregar();
    } catch (err) {
      b.disabled = false; b.textContent = "Tentar de novo";
      aviso(q(el, "#aviso-fotos"), "erro", erroAmigavel(err));
    }
  });
}
