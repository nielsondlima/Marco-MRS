// Telas do colaborador: início, missões (com envio de evidência), carteira e perfil
import { supabase } from "./supabase.js";
import { S, irPara, desenhar, sair } from "./app.js";
import { cardDiario } from "./diario.js";
import { h, fmt, quando, dataCurta, hojeBR, periodoAtual, FREQ, PAPEIS, aviso, erroAmigavel, abrirJanela, fecharJanela, reduzirFoto, nivel } from "./ui.js";

// ---------- Dados ----------
export async function meusPontos() {
  const { data, error } = await supabase.from("pontos")
    .select("id, quantidade, origem, motivo, criado_em").eq("colaborador_id", S.user.id)
    .order("criado_em", { ascending: false }).limit(500);
  if (error) throw error;
  const saldo = data.reduce((s, p) => s + p.quantidade, 0);
  const ganho = data.filter(p => p.origem !== "resgate").reduce((s, p) => s + p.quantidade, 0);
  const mes = hojeBR().slice(0, 7);
  const noMes = data.filter(p => p.origem !== "resgate" && new Date(p.criado_em).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).startsWith(mes))
    .reduce((s, p) => s + p.quantidade, 0);
  return { lista: data, saldo, ganho, noMes };
}

async function missoesEConclusoes() {
  const hoje = hojeBR();
  const [m, c] = await Promise.all([
    supabase.from("missoes").select("*").eq("status", "publicada").order("categoria").order("pontos"),
    supabase.from("missoes_concluidas").select("*").eq("colaborador_id", S.user.id).order("enviada_em", { ascending: false }).limit(500),
  ]);
  if (m.error) throw m.error;
  if (c.error) throw c.error;
  const missoes = m.data
    .filter(x => (!x.inicio || x.inicio <= hoje) && (!x.fim || x.fim >= hoje))
    .filter(x => !x.coordenacao_id || x.coordenacao_id === S.perfil.coordenacao_id || S.perfil.papel === "admin");
  for (const x of missoes) {
    const per = periodoAtual(x.frequencia);
    const minhas = c.data.filter(k => k.missao_id === x.id);
    x.ultima = minhas[0] || null;
    // Situação no período atual; "livre" pode ser enviada sempre
    const atual = per === null ? null : minhas.find(k => k.periodo === per && k.status !== "recusada");
    x.situacao = atual ? atual.status : "disponivel";
    x.recusada = !atual && minhas[0]?.status === "recusada" && (per === null || minhas[0].periodo === per) ? minhas[0] : null;
  }
  return { missoes, conclusoes: c.data };
}

const TAG = {
  disponivel: ["d", "Disponível"],
  enviada: ["p", "Enviada para avaliação"],
  validada: ["c", "Concluída"],
  recusada: ["r", "Recusada"],
};
const tag = s => `<span class="tag ${TAG[s][0]}">${TAG[s][1]}</span>`;

const linhaPonto = p => `<div class="row" style="padding:9px 0;border-top:1px solid var(--line)"><div>${h(p.motivo)}<div class="mut">${quando(p.criado_em)}</div></div><b class="${p.quantidade > 0 ? "pos" : "neg"}">${p.quantidade > 0 ? "+" : ""}${fmt(p.quantidade)} Bitolinhas</b></div>`;

// ---------- Início ----------
export async function telaInicio(main) {
  const [{ missoes, conclusoes }, pts] = await Promise.all([missoesEConclusoes(), meusPontos()]);
  const nv = nivel(pts.ganho);
  const disp = missoes.filter(m => m.situacao === "disponivel");
  const doDia = disp.find(m => m.frequencia === "diaria") || disp[0];
  const andamento = conclusoes.filter(c => c.status === "enviada");
  const titulo = id => missoes.find(m => m.id === id)?.titulo || "Missão";
  main.innerHTML = `<div class="card hero"><div class="mut">Olá, ${h(S.perfil.nome_completo.split(" ")[0])}! Vamos fazer um dia mais seguro?</div>
    <div class="bal" style="margin-top:10px">${fmt(pts.saldo)}<small>Bitolinhas</small></div>
    <div class="rail"><i style="width:${nv.pct}%"></i></div>
    <div class="row mut"><span>Nível: ${nv.nome}</span><span>${nv.proximo ? `Faltam ${fmt(nv.falta)}` : "Nível máximo"}</span></div></div>
  <div id="diario"></div>
  <div class="grid2"><div>
    ${doDia ? `<div class="card" style="border-left:6px solid var(--sig)"><div class="mut">Missão do dia</div><h3>${h(doDia.titulo)}</h3><div class="mut">${h(doDia.descricao || "")} Ganhe +${fmt(doDia.pontos)} Bitolinhas.</div><button style="margin-top:10px" data-missao="${doDia.id}">Ver missão</button></div>`
      : `<div class="card" style="border-left:6px solid var(--ok)"><div class="mut">Missões de hoje</div><h3>Tudo enviado por hoje!</h3><div class="mut">Volte amanhã para novas missões.</div></div>`}
    <div class="card"><div class="row"><div><b>${disp.length} ${disp.length === 1 ? "missão disponível" : "missões disponíveis"}</b><div class="mut">${andamento.length} aguardando avaliação</div></div><button class="sec" data-ir="missoes">Abrir</button></div></div>
    <div class="card row"><div><b>Loja MRS</b><div class="mut">Troque suas Bitolinhas por recompensas</div></div><button data-ir="loja">Ir à loja</button></div>
  </div><div>
    <div class="card"><h3>Aguardando avaliação</h3>${andamento.length ? andamento.slice(0, 5).map(c => `<div class="row" style="padding:8px 0"><span>${h(titulo(c.missao_id))}</span>${tag("enviada")}</div>`).join("") : '<div class="vazio">Nenhuma missão aguardando avaliação.</div>'}</div>
    <div class="card"><h3>Bitolinhas recentes</h3>${pts.lista.length ? pts.lista.slice(0, 4).map(linhaPonto).join("") : '<div class="vazio">Você ainda não tem movimentações. Comece por uma missão!</div>'}</div>
  </div></div>`;
  main.querySelectorAll("[data-ir]").forEach(b => b.addEventListener("click", () => irPara(b.dataset.ir)));
  main.querySelectorAll("[data-missao]").forEach(b => b.addEventListener("click", () => abrirMissao(missoes.find(m => m.id == b.dataset.missao))));
  // Check-in, quiz e jogo: ao ganhar Bitolinhas, a tela inicial é redesenhada para atualizar o saldo
  await cardDiario(main.querySelector("#diario"), () => telaInicio(main)).catch(() => {});
}

// ---------- Missões ----------
let categoria = "Todas";
export async function telaMissoes(main) {
  const { missoes } = await missoesEConclusoes();
  const cats = ["Todas", ...new Set(missoes.map(m => m.categoria))];
  if (!cats.includes(categoria)) categoria = "Todas";
  const lista = missoes.filter(m => categoria === "Todas" || m.categoria === categoria);
  main.innerHTML = `<h2>Missões</h2><div class="mut" style="margin-bottom:8px">Envie a sua participação. A equipe avalia antes de creditar as Bitolinhas.</div>
    <div class="chips">${cats.map(c => `<button class="${categoria === c ? "on" : ""}" data-cat="${h(c)}">${h(c)}</button>`).join("")}</div>
    <div class="grid2">${lista.map(m => `<div class="card"><div class="row"><h3>${h(m.titulo)}</h3><span class="pts">+${fmt(m.pontos)}</span></div><div class="mut">${h(m.descricao || "")}</div>
      <div class="row" style="margin-top:10px">${tag(m.recusada ? "recusada" : m.situacao)}<span class="mut">${FREQ[m.frequencia]}${m.exige_evidencia ? " · com foto" : ""}</span><button data-missao="${m.id}">Ver missão</button></div></div>`).join("")
      || '<div class="card vazio">Nenhuma missão publicada no momento.</div>'}</div>`;
  main.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => { categoria = b.dataset.cat; telaMissoes(main); }));
  main.querySelectorAll("[data-missao]").forEach(b => b.addEventListener("click", () => abrirMissao(missoes.find(m => m.id == b.dataset.missao))));
}

function abrirMissao(m) {
  if (!m) return;
  const sit = m.situacao;
  const passos = ["Disponível", "Enviada", "Avaliada", "Creditada"];
  const nPasso = sit === "disponivel" ? 0 : sit === "enviada" ? 1 : 3;
  let corpo;
  if (S.perfil.papel !== "colaborador") {
    corpo = `<div class="aviso info" style="display:block">Só a operação (perfil Colaborador) envia missões e ganha Bitolinhas.</div>`;
  } else if (sit === "disponivel") {
    corpo = `${m.recusada ? `<div class="aviso erro" style="display:block">Seu último envio foi recusado${m.recusada.motivo_recusa ? `: ${h(m.recusada.motivo_recusa)}` : "."} Você pode enviar de novo.</div>` : ""}
      <label for="foto">Foto da evidência${m.exige_evidencia ? " (obrigatória)" : " (opcional)"}</label>
      <input id="foto" type="file" accept="image/*" capture="environment">
      <label for="desc">Descrição</label><textarea rows="3" id="desc" placeholder="Conte o que foi feito"></textarea>
      <button id="enviar" style="width:100%;margin-top:12px">Enviar missão</button>`;
  } else if (sit === "enviada") {
    corpo = `<div class="toast">Missão enviada! Sua participação está aguardando avaliação.</div>`;
  } else {
    corpo = `<div class="toast">Concluída! +${fmt(m.pontos)} Bitolinhas creditadas.${m.frequencia !== "unica" ? ` Ela fica disponível de novo no próximo período (${FREQ[m.frequencia].toLowerCase()}).` : ""}</div>`;
  }
  const el = abrirJanela(`<div class="row"><h3>${h(m.titulo)}</h3><span class="pts">+${fmt(m.pontos)}</span></div>
    <div class="steps">${passos.map((p, i) => `<div class="${i <= nPasso ? "on" : ""}">${p}</div>`).join("")}</div>
    <b>Objetivo</b><div class="mut">${h(m.descricao || "")}</div>
    <b>Como participar</b><div class="mut">${m.exige_evidencia ? "Anexe uma foto como evidência e descreva" : "Descreva"} brevemente o que foi feito. A equipe avalia antes do crédito. ${FREQ[m.frequencia]}.</div>
    ${corpo}<div class="aviso" id="aviso-missao" role="status"></div>
    <button class="sec" data-fechar style="width:100%;margin-top:8px">Fechar</button>`);
  el.querySelector("#enviar")?.addEventListener("click", () => enviarMissao(m, el));
}

async function enviarMissao(m, el) {
  const av = el.querySelector("#aviso-missao");
  const btn = el.querySelector("#enviar");
  const arquivo = el.querySelector("#foto").files[0];
  const texto = el.querySelector("#desc").value.trim();
  if (m.exige_evidencia && !arquivo) return aviso(av, "erro", "Esta missão precisa de uma foto.");
  if (!arquivo && !texto) return aviso(av, "erro", "Descreva o que foi feito ou anexe uma foto.");
  btn.disabled = true;
  btn.textContent = "Enviando...";
  try {
    let caminho = null;
    if (arquivo) {
      const foto = await reduzirFoto(arquivo);
      caminho = `${S.user.id}/${m.id}-${Date.now()}.jpg`;
      const up = await supabase.storage.from("evidencias").upload(caminho, foto, { contentType: "image/jpeg" });
      if (up.error) throw up.error;
    }
    const { error } = await supabase.from("missoes_concluidas").insert({ missao_id: m.id, evidencia_url: caminho, evidencia_texto: texto || null });
    if (error) throw error;
    fecharJanela();
    desenhar();
  } catch (e) {
    aviso(av, "erro", erroAmigavel(e));
    btn.disabled = false;
    btn.textContent = "Enviar missão";
  }
}

// ---------- Carteira ----------
export async function telaCarteira(main) {
  const pts = await meusPontos();
  main.innerHTML = `<h2>Carteira de Bitolinhas</h2>
    <div class="card hero" style="margin-top:12px"><div class="mut">Saldo atual</div><div class="bal">${fmt(pts.saldo)}<small>Bitolinhas</small></div><div class="mut" style="margin-top:6px">Conquistadas no mês: +${fmt(pts.noMes)} · Total conquistado: ${fmt(pts.ganho)}</div></div>
    <div class="card"><h3>Movimentações</h3>${pts.lista.length ? pts.lista.map(linhaPonto).join("") : '<div class="vazio">Nenhuma movimentação ainda.</div>'}</div>`;
}

// ---------- Perfil ----------
export async function telaPerfil(main) {
  const [pts, rk, conc] = await Promise.all([
    meusPontos(),
    supabase.rpc("ranking"),
    supabase.from("missoes_concluidas").select("id", { count: "exact", head: true }).eq("colaborador_id", S.user.id).eq("status", "validada"),
  ]);
  const p = S.perfil, nv = nivel(pts.ganho);
  const ini = p.nome_completo.split(" ").filter(Boolean);
  const sigla = (ini[0]?.[0] || "") + (ini.length > 1 ? ini[ini.length - 1][0] : "");
  const ranking = rk.error ? null : rk.data;
  main.innerHTML = `<div class="card row"><div class="logo" style="margin:0;background:var(--sig);color:#00163D;font:700 24px 'Wix Madefor Display',Arial,sans-serif">${h(sigla.toUpperCase())}</div>
    <div style="flex:1"><h3>${h(p.nome_completo)}</h3><div class="mut">${p.papel === "colaborador" ? h(p.cargos?.nome || "") : "Equipe de gestão"} · ${h(p.coordenacoes?.nome || "")}</div><div class="mut">Perfil: ${PAPEIS[p.papel]}</div></div></div>
  <div class="grid2"><div>
    <div class="card"><b>${nv.nome}</b><div class="light"><div class="rail"><i style="width:${nv.pct}%"></i></div></div>
      <div class="mut">${fmt(pts.ganho)} Bitolinhas conquistadas · ${fmt(conc.count || 0)} missões concluídas</div>
      ${nv.proximo ? `<div class="mut">Faltam ${fmt(nv.falta)} para ${nv.proximo}</div>` : ""}</div>
    <div class="card"><button class="sec" id="sair" style="width:100%">Sair</button></div>
  </div>
  <div class="card"><h3>Ranking de participação</h3><div class="mut">Reconhece engajamento em prevenção, sem incentivar pressa ou omissão.</div>
    ${ranking ? (ranking.length ? ranking.map(r => `<div class="row ${r.sou_eu ? "me" : ""}" style="padding:8px;border-radius:10px"><span>${r.posicao}. ${h(r.nome)}${r.sou_eu ? " (você)" : ""}</span><b>${fmt(r.pontos)}</b></div>`).join("") : '<div class="vazio">Ainda sem participantes.</div>')
      : '<div class="vazio">Ranking indisponível no momento.</div>'}</div></div>`;
  main.querySelector("#sair").addEventListener("click", sair);
}

export { dataCurta };
