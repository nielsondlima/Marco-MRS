// Relato de quase acidente e condição insegura: quem relata, e Staff, Gestão e Admin acompanham até fechar.
// Tudo passa pelas funções do banco (supabase/006_relatos_reconhecimento.sql), que escondem o nome nos relatos anônimos.
import { supabase } from "./supabase.js";
import { S } from "./app.js";
import { h, fmt, quando, dataCurta, aviso, erroAmigavel, abrirJanela, fecharJanela, reduzirFoto } from "./ui.js";

export const TIPOS_RELATO = {
  quase_acidente: ["⚠️", "Quase acidente", "Algo que quase deu errado: ninguém se feriu, mas poderia."],
  condicao_insegura: ["🚧", "Condição insegura", "Um risco no local ou no equipamento: piso, sinalização, iluminação, EPI, via."],
};
export const RISCOS = { baixo: "Baixo", medio: "Médio", alto: "Alto" };
// Tema do risco: alimenta "Riscos que mais aparecem" nos Indicadores (mesma lista em supabase/009_indicadores.sql)
export const TEMAS = {
  circulacao: "Circulação de trem", amv: "AMV", manobra: "Manobra e engate", queda: "Escorregão ou queda", via: "Via e pátio",
  sinalizacao: "Sinalização e iluminação", equipamento: "Equipamento ou ferramenta", epi: "EPI", comportamento: "Atitude ou procedimento", outro: "Outro",
};
const opcoesTema = atual => Object.entries(TEMAS).map(([k, v]) => `<option value="${k}" ${k === atual ? "selected" : ""}>${v}</option>`).join("");
export const STATUS_RELATO = {
  aberto: ["p", "Recebido"],
  em_tratamento: ["d", "Em tratamento"],
  concluido: ["c", "Resolvido"],
  nao_procede: ["n", "Encerrado"],
};
const tagStatus = s => `<span class="tag ${STATUS_RELATO[s]?.[0] || "n"}">${STATUS_RELATO[s]?.[1] || h(s)}</span>`;
const tagRisco = r => `<span class="tag risco-${h(r)}">Risco ${RISCOS[r] || h(r)}</span>`;
const equipe = () => ["admin", "gestao", "staff"].includes(S.perfil.papel);

export async function listarRelatos(meus) {
  const { data, error } = await supabase.rpc("relatos_lista", { p_meus: meus });
  if (error) throw error;
  return data || [];
}

// Liga a foto privada a um link temporário
function carregarFotos(el) {
  el.querySelectorAll("[data-foto-relato]").forEach(async img => {
    const { data } = await supabase.storage.from("relatos").createSignedUrl(img.dataset.fotoRelato, 3600);
    if (data?.signedUrl) img.src = data.signedUrl;
    else img.replaceWith(Object.assign(document.createElement("div"), { className: "mut", textContent: "Foto indisponível." }));
  });
}

// ---------- Cartão da tela inicial ----------
export async function cardRelatos(el, aoMudar) {
  let meus;
  try { meus = await listarRelatos(true); }
  catch { el.innerHTML = ""; return; }  // banco ainda sem o 006: o cartão não aparece
  const recentes = meus.slice(0, 3);
  el.innerHTML = `<div class="card relatar"><div class="row" style="align-items:flex-start"><div><h3>Viu um risco? Relate.</h3>
      <div class="mut">Quase acidente ou condição insegura. A gestão da sua coordenação acompanha até resolver e te dá retorno.</div></div><div class="ic-relato" aria-hidden="true">⚠️</div></div>
    <button id="novo-relato" style="width:100%;margin-top:12px">Relatar agora</button>
    ${recentes.length ? `<div class="lista" style="margin-top:10px">${recentes.map(r => `<div class="row clicavel" data-relato="${r.id}" role="button" tabindex="0"><div style="min-width:0"><b style="font-size:15px">${TIPOS_RELATO[r.tipo]?.[0] || ""} ${h(r.local)}</b>
        <div class="mut">${quando(r.atualizado_em)}${r.ultimo_comentario ? ` · ${h(r.ultimo_comentario.slice(0, 70))}${r.ultimo_comentario.length > 70 ? "…" : ""}` : ""}</div></div>${tagStatus(r.status)}</div>`).join("")}</div>
      ${meus.length > 3 ? `<button class="sec peq" id="todos-relatos" style="width:100%;margin-top:8px">Ver meus ${fmt(meus.length)} relatos</button>` : ""}` : ""}</div>`;
  el.querySelector("#novo-relato").addEventListener("click", () => abrirNovoRelato(aoMudar));
  el.querySelector("#todos-relatos")?.addEventListener("click", () => abrirMeusRelatos(meus, aoMudar));
  el.querySelectorAll("[data-relato]").forEach(b => {
    const abrir = () => abrirRelato(meus.find(r => r.id == b.dataset.relato), aoMudar);
    b.addEventListener("click", abrir);
    b.addEventListener("keydown", e => { if (e.key === "Enter") abrir(); });
  });
}

function abrirMeusRelatos(meus, aoMudar) {
  const j = abrirJanela(`<h3>Meus relatos</h3><div class="lista">${meus.map(r => `<div class="row clicavel" data-relato="${r.id}" role="button" tabindex="0"><div><b style="font-size:15px">${TIPOS_RELATO[r.tipo]?.[0] || ""} ${h(r.local)}</b>
      <div class="mut">${TIPOS_RELATO[r.tipo]?.[1] || ""} · ${dataCurta(r.criado_em)}${r.anonimo ? " · anônimo" : ""}</div></div>${tagStatus(r.status)}</div>`).join("")}</div>
    <button class="sec" data-fechar style="width:100%;margin-top:12px">Fechar</button>`);
  j.querySelectorAll("[data-relato]").forEach(b => b.addEventListener("click", () => abrirRelato(meus.find(r => r.id == b.dataset.relato), aoMudar)));
}

// ---------- Novo relato ----------
export function abrirNovoRelato(aoSalvar) {
  const operacao = S.perfil.papel === "colaborador";
  let tipo = "quase_acidente", risco = "medio";
  const el = abrirJanela(`<h3>Novo relato</h3>
    <div class="aviso info" style="display:block;font-weight:500">🛑 Se o risco é imediato, <b>pare, proteja o local e avise a liderança pelo rádio ou telefone</b>. O relato no app não substitui o aviso na hora.</div>
    <label>O que aconteceu?</label>
    <div class="escolha" id="r-tipo">${Object.entries(TIPOS_RELATO).map(([k, [ic, nome, ajuda]]) => `<button type="button" data-v="${k}" class="${k === tipo ? "on" : ""}" aria-pressed="${k === tipo}"><span class="ic">${ic}</span><b>${nome}</b><small>${ajuda}</small></button>`).join("")}</div>
    <label for="r-local">Onde?</label><input id="r-local" maxlength="120" placeholder="Ex.: Pátio, linha 3, perto do AMV 12" autocomplete="off">
    <label for="r-desc">Conte o que você viu</label><textarea id="r-desc" rows="4" maxlength="1500" placeholder="O que aconteceu ou qual é o risco? O que poderia acontecer?"></textarea>
    <label>Qual o risco, na sua opinião?</label>
    <div class="chips" id="r-risco">${Object.entries(RISCOS).map(([k, v]) => `<button type="button" data-v="${k}" class="${k === risco ? "on" : ""}" aria-pressed="${k === risco}">${v}</button>`).join("")}</div>
    <label for="r-tema">Tema do risco (opcional)</label><select id="r-tema"><option value="">Escolha...</option>${opcoesTema()}</select>
    <label for="r-foto">Foto (opcional)</label><input id="r-foto" type="file" accept="image/*" capture="environment">
    <div class="mut" style="margin-top:6px">📷 Fotografe só o local ou o equipamento. Não inclua rostos, crachás, placas de veículos nem telas de sistemas.</div>
    <label class="chk"><input type="checkbox" id="r-anon"> Não mostrar o meu nome</label>
    <div class="mut" id="r-anon-ajuda">${operacao ? "Se marcar, a gestão vê o relato sem o seu nome. Relatos anônimos não geram Bitolinhas, para que ninguém descubra quem relatou." : "Se marcar, a gestão vê o relato sem o seu nome."}</div>
    <div class="aviso" id="aviso-relato" role="status"></div>
    <button id="enviar-relato" style="width:100%;margin-top:12px">Enviar relato</button>
    <button class="sec" data-fechar style="width:100%;margin-top:8px">Cancelar</button>`);
  const escolher = (grupo, fn) => el.querySelectorAll(`${grupo} [data-v]`).forEach(b => b.addEventListener("click", () => {
    el.querySelectorAll(`${grupo} [data-v]`).forEach(x => { x.classList.toggle("on", x === b); x.setAttribute("aria-pressed", x === b); });
    fn(b.dataset.v);
  }));
  escolher("#r-tipo", v => { tipo = v; });
  escolher("#r-risco", v => { risco = v; });
  el.querySelector("#enviar-relato").addEventListener("click", async e => {
    const av = el.querySelector("#aviso-relato"), btn = e.currentTarget;
    const local = el.querySelector("#r-local").value.trim();
    const descricao = el.querySelector("#r-desc").value.trim();
    const arquivo = el.querySelector("#r-foto").files[0];
    const anonimo = el.querySelector("#r-anon").checked;
    if (local.length < 2) return aviso(av, "erro", "Diga onde foi (por exemplo, o pátio e a linha).");
    if (descricao.length < 5) return aviso(av, "erro", "Conte um pouco mais sobre o que você viu.");
    btn.disabled = true; btn.textContent = "Enviando...";
    try {
      let foto = null;
      if (arquivo) {
        const blob = await reduzirFoto(arquivo);
        // Nome aleatório: a foto não fica na pasta da pessoa, para não revelar quem relatou
        foto = `${crypto.randomUUID()}.jpg`;
        const up = await supabase.storage.from("relatos").upload(foto, blob, { contentType: "image/jpeg" });
        if (up.error) throw up.error;
      }
      const { data: novoId, error } = await supabase.rpc("criar_relato", { p_tipo: tipo, p_risco: risco, p_local: local, p_descricao: descricao, p_foto: foto, p_anonimo: anonimo });
      if (error) throw error;
      // O tema é um complemento: se não gravar (banco ainda sem o 009), o relato já foi enviado e a equipe pode classificar
      const tema = el.querySelector("#r-tema").value;
      if (tema) await supabase.rpc("classificar_relato", { p_relato: novoId, p_tema: tema });
      el.innerHTML = `<div class="checkin-ok"><div class="grande">🙌</div><h3>Relato enviado. Obrigado!</h3>
        <div class="mut" style="margin-top:6px">A equipe da sua coordenação vai analisar e você acompanha cada retorno em <b>Início → Viu um risco? Relate.</b></div>
        ${operacao && !anonimo ? '<div class="mut" style="margin-top:6px">Quando o relato for aceito, você ganha Bitolinhas.</div>' : ""}</div>
        <button data-fechar style="width:100%;margin-top:14px">Fechar</button>`;
      el.closest(".modal").addEventListener("click", ev => { if (ev.target.closest("[data-fechar]") || ev.target === el.closest(".modal")) aoSalvar?.(); });
    } catch (err) {
      btn.disabled = false; btn.textContent = "Enviar relato";
      aviso(av, "erro", erroAmigavel(err));
    }
  });
}

// ---------- Detalhe do relato (quem relatou e quem trata) ----------
export async function abrirRelato(r, aoMudar) {
  if (!r) return;
  const trata = equipe() && (!r.sou_autor || S.perfil.papel === "admin");
  const el = abrirJanela(`<div class="carregando">Carregando...</div>`);
  const [{ data: hist, error }, { data: temaAtual, error: semTema }] = await Promise.all([
    supabase.rpc("relato_historico", { p_relato: r.id }),
    supabase.rpc("relato_tema", { p_relato: r.id }),  // só existe depois do 009
  ]);
  if (error) { el.innerHTML = `<h3>Relato</h3><div class="aviso erro" style="display:block">${h(erroAmigavel(error))}</div><button class="sec" data-fechar style="width:100%;margin-top:12px">Fechar</button>`; return; }
  const [ic, nomeTipo] = TIPOS_RELATO[r.tipo] || ["", r.tipo];
  const quem = r.sou_autor ? "Você" + (r.anonimo ? " (anônimo para a gestão)" : "") : r.anonimo ? "Anônimo" : h(r.autor_nome);
  const evento = e => `<div><b style="font-size:14px">${h(e.autor_nome)}${e.status ? ` · ${STATUS_RELATO[e.status]?.[1] || h(e.status)}` : ""}</b>
      <div class="mut">${quando(e.criado_em)}</div>${e.comentario ? `<div style="margin-top:2px">${h(e.comentario)}</div>` : ""}</div>`;
  const podeMarcarMural = !r.anonimo && !r.sou_autor;
  el.innerHTML = `<div class="row" style="align-items:flex-start"><h3>${ic} ${h(nomeTipo)}</h3>${tagStatus(r.status)}</div>
    <div class="mut" style="margin-top:4px">${quem} · ${quando(r.criado_em)}${trata && S.perfil.papel === "admin" ? ` · ${h(r.coordenacao || "")}` : ""}</div>
    <div class="acoes" style="margin-top:8px">${tagRisco(r.risco)}${TEMAS[temaAtual] ? `<span class="tag n">${TEMAS[temaAtual]}</span>` : ""}${r.pontos ? `<span class="tag c">+${fmt(r.pontos)} Bitolinhas</span>` : ""}</div>
    <b style="display:block;margin-top:12px">Onde</b><div>${h(r.local)}</div>
    <b style="display:block;margin-top:10px">O que foi visto</b><div style="white-space:pre-wrap">${h(r.descricao)}</div>
    ${r.foto_url ? `<img class="foto" alt="Foto do relato" data-foto-relato="${h(r.foto_url)}">` : ""}
    ${r.acao ? `<div class="compromisso"><div class="mut">O que foi feito</div><b>${h(r.acao)}</b></div>` : ""}
    <b style="display:block;margin-top:14px">Acompanhamento</b>
    <div class="tl" style="margin-top:8px">${(hist || []).map(evento).join("")}</div>
    ${trata ? `<div class="card" style="margin:6px 0 0;background:var(--bg)"><b>Atualizar o relato</b>
        <label for="t-status">Situação</label><select id="t-status">${Object.entries(STATUS_RELATO).map(([k, v]) => `<option value="${k}" ${k === r.status ? "selected" : ""}>${v[1]}</option>`).join("")}</select>
        ${semTema ? "" : `<label for="t-tema">Tema do risco</label><select id="t-tema"><option value="">Sem tema informado</option>${opcoesTema(temaAtual)}</select>`}
        <div id="t-acao-bloco"><label for="t-acao">O que foi (ou será) feito</label><textarea id="t-acao" rows="2" maxlength="500" placeholder="Ex.: grade fixada e área sinalizada">${h(r.acao || "")}</textarea></div>
        <label for="t-coment">Retorno para quem relatou</label><textarea id="t-coment" rows="2" maxlength="1000" placeholder="Ex.: Obrigado pelo relato! A manutenção já foi acionada."></textarea>
        ${podeMarcarMural ? `<label class="chk"><input type="checkbox" id="t-mural"> Reconhecer no mural da coordenação</label>` : ""}
        <div class="mut" style="margin-top:6px">${r.anonimo ? "Relato anônimo: não gera Bitolinhas e não vai para o mural." : r.pontos ? "As Bitolinhas deste relato já foram creditadas." : "Ao aceitar (Em tratamento ou Resolvido), quem relatou ganha Bitolinhas, se for da operação."}</div>
        <div class="aviso" id="aviso-trata"></div>
        <button id="t-salvar" style="width:100%;margin-top:10px">Salvar e avisar</button></div>`
      : `<label for="t-coment">Comentar</label><textarea id="t-coment" rows="2" maxlength="1000" placeholder="${r.sou_autor ? "Quer acrescentar algo ou responder a equipe?" : "Comentário"}"></textarea>
        <div class="aviso" id="aviso-trata"></div><button class="sec" id="t-comentar" style="width:100%;margin-top:10px">Enviar comentário</button>`}
    <button class="sec" data-fechar style="width:100%;margin-top:8px">Fechar</button>`;
  carregarFotos(el);
  const q = s => el.querySelector(s);
  let mudou = false;
  el.closest(".modal").addEventListener("click", ev => { if (mudou && (ev.target.closest("[data-fechar]") || ev.target === el.closest(".modal"))) aoMudar?.(); });

  q("#t-comentar")?.addEventListener("click", async e => {
    const comentario = q("#t-coment").value.trim();
    if (!comentario) return aviso(q("#aviso-trata"), "erro", "Escreva o comentário.");
    e.currentTarget.disabled = true;
    const { error } = await supabase.rpc("atualizar_relato", { p_relato: r.id, p_status: null, p_comentario: comentario, p_acao: null });
    if (error) { e.currentTarget.disabled = false; return aviso(q("#aviso-trata"), "erro", erroAmigavel(error)); }
    fecharJanela();
    aoMudar?.();
  });

  q("#t-salvar")?.addEventListener("click", async e => {
    const btn = e.currentTarget, av = q("#aviso-trata");
    const status = q("#t-status").value, acao = q("#t-acao").value.trim(), comentario = q("#t-coment").value.trim();
    const mural = q("#t-mural")?.checked;
    const tema = q("#t-tema")?.value ?? "", mudouTema = !semTema && tema !== (temaAtual || "");
    const soTema = mudouTema && status === r.status && !comentario && acao === (r.acao || "");
    if ((!mudouTema || mural) && status === r.status && !comentario && acao === (r.acao || "")) return aviso(av, "erro", "Mude a situação ou escreva um retorno.");
    if (!soTema && ["concluido", "nao_procede"].includes(status) && !comentario) return aviso(av, "erro", "Deixe um retorno para quem relatou antes de fechar.");
    if (status === "concluido" && !acao) return aviso(av, "erro", "Conte o que foi feito para tratar o risco.");
    if (mural && !["em_tratamento", "concluido"].includes(status)) return aviso(av, "erro", "Para ir ao mural, o relato precisa estar Em tratamento ou Resolvido.");
    btn.disabled = true; btn.textContent = "Salvando...";
    if (mudouTema) {
      const t = await supabase.rpc("classificar_relato", { p_relato: r.id, p_tema: tema });
      if (t.error) { btn.disabled = false; btn.textContent = "Salvar e avisar"; return aviso(av, "erro", erroAmigavel(t.error)); }
      if (soTema) { fecharJanela(); aoMudar?.(); return; }
    }
    // Só comentário, sem mudar a situação nem a ação
    const soComentario = status === r.status && acao === (r.acao || "");
    const { data, error } = await supabase.rpc("atualizar_relato", soComentario
      ? { p_relato: r.id, p_status: null, p_comentario: comentario, p_acao: null }
      : { p_relato: r.id, p_status: status, p_comentario: comentario || null, p_acao: acao || null });
    if (error) { btn.disabled = false; btn.textContent = "Salvar e avisar"; return aviso(av, "erro", erroAmigavel(error)); }
    if (mural) {
      const texto = `Relatou ${r.tipo === "quase_acidente" ? "um quase acidente" : "uma condição insegura"} em ${r.local}${acao ? `. Resultado: ${acao}` : ""}`.slice(0, 280);
      const m = await supabase.rpc("reconhecer", { p_origem: "relato", p_ref: r.id, p_texto: texto });
      if (m.error) { aviso(av, "erro", "O relato foi salvo, mas o mural não: " + erroAmigavel(m.error)); btn.textContent = "Salvo"; mudou = true; return; }
    }
    fecharJanela();
    aoMudar?.();
    if (data?.pontos) abrirJanela(`<div class="checkin-ok"><div class="grande">✅</div><h3>Relato atualizado</h3><div class="mut" style="margin-top:6px">Quem relatou ganhou +${fmt(data.pontos)} Bitolinhas.</div></div><button data-fechar style="width:100%;margin-top:14px">Fechar</button>`);
  });
}

// ---------- Painel: relatos da coordenação ----------
let filtroRel = "abertos";
const GRUPOS = {
  abertos: ["Recebidos", r => r.status === "aberto"],
  tratamento: ["Em tratamento", r => r.status === "em_tratamento"],
  fechados: ["Fechados", r => ["concluido", "nao_procede"].includes(r.status)],
};
export async function secRelatos(el, recarregar) {
  let todos;
  try { todos = await listarRelatos(false); }
  catch (e) {
    if (/relatos_lista|does not exist|schema cache|Could not find/i.test(e.message || "")) {
      el.innerHTML = '<div class="card"><b>Falta um ajuste no banco.</b><div class="mut">Rode o arquivo supabase/006_relatos_reconhecimento.sql no SQL Editor do Supabase para ligar os relatos.</div></div>';
      return;
    }
    throw e;
  }
  const lista = todos.filter(GRUPOS[filtroRel][1]);
  const admin = S.perfil.papel === "admin";
  const fechados30 = todos.filter(r => r.concluido_em && new Date(r.concluido_em) > new Date(Date.now() - 30 * 864e5));
  const altos = todos.filter(r => r.risco === "alto" && ["aberto", "em_tratamento"].includes(r.status)).length;
  el.innerHTML = `<div class="card"><h3>Relatos de segurança</h3>
      <div class="mut">Quase acidentes e condições inseguras relatados${admin ? " em todas as coordenações" : " na sua coordenação"}. Dê retorno a cada relato: é isso que faz as pessoas continuarem relatando.</div>
      <div class="kpis"><div><b>${fmt(todos.filter(GRUPOS.abertos[1]).length)}</b><span>sem resposta</span></div><div><b>${fmt(altos)}</b><span>risco alto em aberto</span></div><div><b>${fmt(fechados30.length)}</b><span>fechados em 30 dias</span></div></div>
      <div class="chips" style="margin-top:12px">${Object.entries(GRUPOS).map(([k, [nome, f]]) => `<button data-fr="${k}" class="${filtroRel === k ? "on" : ""}">${nome} (${todos.filter(f).length})</button>`).join("")}</div>
      <div class="lista">${lista.map(r => `<div class="clicavel" data-relato="${r.id}" role="button" tabindex="0"><div class="row" style="align-items:flex-start"><div style="min-width:0"><b>${TIPOS_RELATO[r.tipo]?.[0] || ""} ${h(r.local)}</b>
          <div class="mut">${TIPOS_RELATO[r.tipo]?.[1] || ""} · ${r.anonimo ? "Anônimo" : h(r.autor_nome)}${admin ? ` · ${h(r.coordenacao || "")}` : ""} · ${quando(r.criado_em)}</div></div>${tagRisco(r.risco)}</div>
        <div class="mut" style="margin-top:4px">${h(r.descricao.slice(0, 140))}${r.descricao.length > 140 ? "…" : ""}</div>
        <div class="row" style="margin-top:6px">${tagStatus(r.status)}<span class="mut">${r.foto_url ? "📷 com foto · " : ""}${r.tratado_por_nome ? `por ${h(r.tratado_por_nome)}` : "aguardando retorno"}</span></div></div>`).join("")
        || '<div class="vazio">Nenhum relato nesta lista.</div>'}</div></div>`;
  el.querySelectorAll("[data-fr]").forEach(b => b.addEventListener("click", () => { filtroRel = b.dataset.fr; secRelatos(el, recarregar); }));
  el.querySelectorAll("[data-relato]").forEach(b => {
    const abrir = () => abrirRelato(todos.find(r => r.id == b.dataset.relato), recarregar);
    b.addEventListener("click", abrir);
    b.addEventListener("keydown", e => { if (e.key === "Enter") abrir(); });
  });
}
