// Telas do colaborador: início, missões (com envio de evidência), carteira e perfil
import { supabase } from "./supabase.js";
import { S, irPara, desenhar, sair } from "./app.js";
import { cardDiario } from "./diario.js";
import { cardRelatos } from "./relatos.js";
import { cardMural } from "./mural.js";
import { cardResgatesPendentes } from "./entregas.js";
import { rolarParaResgates } from "./loja.js";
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
  // Retorno da equipe nas missões avaliadas nos últimos 14 dias
  const limite = new Date(Date.now() - 14 * 864e5).toISOString();
  const retornos = conclusoes.filter(c => c.status !== "enviada" && c.validada_em > limite && (c.comentario || c.motivo_recusa)).slice(0, 3);
  main.innerHTML = `<div class="card hero"><div class="mut">Olá, ${h(S.perfil.nome_completo.split(" ")[0])}! Vamos fazer um dia mais seguro?</div>
    <div class="bal" style="margin-top:10px">${fmt(pts.saldo)}<small>Bitolinhas</small></div>
    <div class="rail"><i style="width:${nv.pct}%"></i></div>
    <div class="row mut"><span>Nível: ${nv.nome}</span><span>${nv.proximo ? `Faltam ${fmt(nv.falta)}` : "Nível máximo"}</span></div></div>
  <div id="diario"></div>
  <div id="resgates-pend"></div>
  <div id="relatos"></div>
  <div class="grid2"><div>
    ${doDia ? `<div class="card" style="border-left:6px solid var(--sig)"><div class="mut">Missão do dia</div><h3>${h(doDia.titulo)}</h3><div class="mut">${h(doDia.descricao || "")} Ganhe +${fmt(doDia.pontos)} Bitolinhas.</div><button style="margin-top:10px" data-missao="${doDia.id}">Ver missão</button></div>`
      : `<div class="card" style="border-left:6px solid var(--ok)"><div class="mut">Missões de hoje</div><h3>Tudo enviado por hoje!</h3><div class="mut">Volte amanhã para novas missões.</div></div>`}
    <div class="card"><div class="row"><div><b>${disp.length} ${disp.length === 1 ? "missão disponível" : "missões disponíveis"}</b><div class="mut">${andamento.length} aguardando avaliação</div></div><button class="sec" data-ir="missoes">Abrir</button></div></div>
    <div class="card row"><div><b>Loja MRS</b><div class="mut">Troque suas Bitolinhas por recompensas</div></div><button data-ir="loja">Ir à loja</button></div>
  </div><div>
    ${retornos.length ? `<div class="card"><h3>Retorno da equipe</h3>${retornos.map(c => `<div style="padding:8px 0;border-top:1px solid var(--line)"><div class="row"><b style="font-size:15px">${h(titulo(c.missao_id))}</b>${tag(c.status)}</div>
      <div>💬 ${h(c.status === "recusada" ? c.motivo_recusa || c.comentario : c.comentario)}</div><div class="mut">${quando(c.validada_em)}</div></div>`).join("")}</div>` : ""}
    <div id="mural"></div>
    <div class="card"><h3>Aguardando avaliação</h3>${andamento.length ? andamento.slice(0, 5).map(c => `<div class="row" style="padding:8px 0"><span>${h(titulo(c.missao_id))}</span>${tag("enviada")}</div>`).join("") : '<div class="vazio">Nenhuma missão aguardando avaliação.</div>'}</div>
    <div class="card"><h3>Bitolinhas recentes</h3>${pts.lista.length ? pts.lista.slice(0, 4).map(linhaPonto).join("") : '<div class="vazio">Você ainda não tem movimentações. Comece por uma missão!</div>'}</div>
  </div></div>`;
  main.querySelectorAll("[data-ir]").forEach(b => b.addEventListener("click", () => irPara(b.dataset.ir)));
  main.querySelectorAll("[data-missao]").forEach(b => b.addEventListener("click", () => abrirMissao(missoes.find(m => m.id == b.dataset.missao))));
  // Check-in, quiz e jogo: ao ganhar Bitolinhas, a tela inicial é redesenhada para atualizar o saldo
  await Promise.all([
    cardDiario(main.querySelector("#diario"), () => telaInicio(main)).catch(() => {}),
    cardRelatos(main.querySelector("#relatos"), () => telaInicio(main)).catch(() => {}),
    cardMural(main.querySelector("#mural")).catch(() => {}),
    cardResgatesPendentes(main.querySelector("#resgates-pend"), () => { rolarParaResgates(); irPara("loja"); }).catch(() => {}),
  ]);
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
      <div class="mut" style="margin-top:6px">📷 Fotografe só o local, o equipamento ou o EPI. Não inclua rostos de colegas, crachás, documentos, placas nem telas de sistemas.</div>
      <label for="desc">Descrição</label><textarea rows="3" id="desc" placeholder="Conte o que foi feito"></textarea>
      <button id="enviar" style="width:100%;margin-top:12px">Enviar missão</button>`;
  } else if (sit === "enviada") {
    corpo = `<div class="toast">Missão enviada! Sua participação está aguardando avaliação.</div>`;
  } else {
    corpo = `<div class="toast">Concluída! +${fmt(m.pontos)} Bitolinhas creditadas.${m.frequencia !== "unica" ? ` Ela fica disponível de novo no próximo período (${FREQ[m.frequencia].toLowerCase()}).` : ""}</div>`;
  }
  // Retorno de quem avaliou o último envio
  if (m.ultima?.comentario && m.ultima.status !== "enviada") {
    corpo += `<div class="compromisso"><div class="mut">Retorno da equipe</div><b>${h(m.ultima.comentario)}</b></div>`;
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
  const [pts, rk, conc, ped] = await Promise.all([
    meusPontos(),
    supabase.rpc("ranking"),
    supabase.from("missoes_concluidas").select("id", { count: "exact", head: true }).eq("colaborador_id", S.user.id).eq("status", "validada"),
    supabase.from("solicitacoes_privacidade").select("*").eq("perfil_id", S.user.id).order("criado_em", { ascending: false }),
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
    ${cardPrivacidade(ped.error ? null : ped.data)}
    <div class="card"><button class="sec" id="sair" style="width:100%">Sair</button></div>
  </div>
  <div class="card"><h3>Ranking de participação</h3><div class="mut">Reconhece engajamento em prevenção, sem incentivar pressa ou omissão.</div>
    ${ranking ? (ranking.length ? ranking.map(r => `<div class="row ${r.sou_eu ? "me" : ""}" style="padding:8px;border-radius:10px"><span>${r.posicao}. ${h(r.nome)}${r.sou_eu ? " (você)" : ""}</span><b>${fmt(r.pontos)}</b></div>`).join("") : '<div class="vazio">Ainda sem participantes.</div>')
      : '<div class="vazio">Ranking indisponível no momento.</div>'}</div></div>`;
  main.querySelector("#sair").addEventListener("click", sair);
  main.querySelector("#meus-dados")?.addEventListener("click", verMeusDados);
  main.querySelectorAll("[data-pedido]").forEach(b => b.addEventListener("click", () => fazerPedido(b.dataset.pedido, main)));
}

// ---------- Privacidade (LGPD) ----------
const TIPOS_PEDIDO = {
  acesso: ["Pedir informações sobre os meus dados", "Conte o que você quer saber (por exemplo, quem viu os seus dados ou uma cópia completa)."],
  correcao: ["Corrigir os meus dados", "Diga qual dado está errado e qual é o certo."],
  exclusao: ["Excluir os meus dados", "Ao excluir, o seu acesso é encerrado e as suas fotos, textos e dados de cadastro são apagados. As Bitolinhas não utilizadas são perdidas."],
};

function cardPrivacidade(pedidos) {
  const lista = (pedidos || []).map(p => `<div class="row" style="margin-top:8px;align-items:flex-start"><div><b style="font-size:15px">${h(TIPOS_PEDIDO[p.tipo]?.[0] || p.tipo)}</b>
      <div class="mut">${dataCurta(p.criado_em)}${p.resposta ? ` · ${h(p.resposta)}` : ""}</div></div>
      <span class="tag ${p.status === "concluida" ? "c" : "p"}">${p.status === "concluida" ? "Concluído" : "Em análise"}</span></div>`).join("");
  return `<div class="card"><h3>Privacidade</h3>
    <div class="mut">Veja quais dados o Marco tem sobre você e peça correção ou exclusão quando quiser.</div>
    <div class="acoes"><a href="privacidade.html" target="_blank" rel="noopener" style="color:var(--blue);align-self:center;font-weight:600">Aviso de privacidade</a></div>
    <div class="acoes"><button class="peq sec" id="meus-dados">Ver e baixar meus dados</button>
      <button class="peq sec" data-pedido="correcao">Corrigir dados</button>
      <button class="peq sec" data-pedido="acesso">Tirar dúvida</button>
      <button class="peq perigo" data-pedido="exclusao">Excluir meus dados</button></div>
    ${lista ? `<div style="margin-top:10px"><b style="font-size:14px">Meus pedidos</b>${lista}</div>` : ""}</div>`;
}

async function meusDadosCompletos() {
  const eu = S.user.id;
  const busca = (tabela, sel = "*") => supabase.from(tabela).select(sel).eq("colaborador_id", eu).then(r => r.data || []);
  const [missoes, pontos, checkins, quiz, jogo, resgates, pedidos, relatos, mural] = await Promise.all([
    busca("missoes_concluidas", "*, missoes(titulo)"),
    busca("pontos", "criado_em, quantidade, origem, motivo"),
    busca("checkins", "dia, sequencia, pontos"),
    busca("quiz_respostas", "dia, acertou, pontos"),
    busca("jogo_partidas", "dia, acertos, total, pontos"),
    busca("resgates", "criado_em, status, recompensas(nome)"),
    supabase.from("solicitacoes_privacidade").select("criado_em, tipo, mensagem, status, resposta").eq("perfil_id", eu).then(r => r.data || []),
    supabase.rpc("relatos_lista", { p_meus: true }).then(r => r.data || []),
    supabase.rpc("mural", { p_limite: 100 }).then(r => (r.data || []).filter(m => m.sou_eu)),
  ]);
  const p = S.perfil;
  return {
    gerado_em: new Date().toISOString(),
    cadastro: {
      nome_completo: p.nome_completo, email: p.email, data_nascimento: p.data_nascimento,
      coordenacao: p.coordenacoes?.nome || null, cargo: p.cargos?.nome || null, perfil: PAPEIS[p.papel], situacao: p.situacao,
      cadastrado_em: p.criado_em, aviso_privacidade_versao: p.aviso_privacidade_versao || null, aviso_privacidade_lido_em: p.aviso_privacidade_em || null,
    },
    missoes_enviadas: missoes.map(m => ({ enviada_em: m.enviada_em, missao: m.missoes?.titulo, status: m.status, descricao: m.evidencia_texto, foto: m.evidencia_url ? "sim" : "não",
      avaliada_em: m.validada_em, motivo_recusa: m.motivo_recusa, retorno_da_equipe: m.comentario || null })),
    relatos_de_seguranca: relatos.map(r => ({ criado_em: r.criado_em, tipo: r.tipo, risco: r.risco, local: r.local, descricao: r.descricao, foto: r.foto_url ? "sim" : "não",
      anonimo: r.anonimo, situacao: r.status, acao: r.acao, bitolinhas: r.pontos })),
    reconhecimentos_no_mural: mural.map(m => ({ criado_em: m.criado_em, texto: m.texto, por: m.por, aplausos: m.aplausos })),
    bitolinhas: pontos, checkins, quiz, jogo,
    resgates: resgates.map(r => ({ ...r, recompensa: r.recompensas?.nome, recompensas: undefined })),
    pedidos_de_privacidade: pedidos,
  };
}

async function verMeusDados() {
  const p = S.perfil;
  const linha = (rot, val) => `<div class="row" style="padding:6px 0;border-top:1px solid var(--line)"><span class="mut">${rot}</span><b style="text-align:right">${h(val || "—")}</b></div>`;
  const el = abrirJanela(`<h3>Meus dados</h3><div class="mut" style="margin-bottom:8px">É isto que o Marco guarda no seu cadastro. As missões, relatos, reconhecimentos, Bitolinhas, check-ins, quiz, jogo e resgates vão no arquivo para baixar.</div>
    ${linha("Nome", p.nome_completo)}${linha("E-mail", p.email)}${linha("Nascimento", p.data_nascimento ? dataCurta(p.data_nascimento) : "")}
    ${linha("Coordenação", p.coordenacoes?.nome)}${linha("Cargo", p.cargos?.nome)}${linha("Perfil", PAPEIS[p.papel])}
    ${linha("Cadastro em", dataCurta(p.criado_em))}${linha("Aviso de privacidade lido em", p.aviso_privacidade_em ? dataCurta(p.aviso_privacidade_em) : "")}
    <div class="aviso" id="aviso-dados"></div>
    <button id="baixar" style="width:100%;margin-top:14px">Baixar todos os meus dados</button>
    <button class="sec" data-fechar style="width:100%;margin-top:8px">Fechar</button>`);
  el.querySelector("#baixar").addEventListener("click", async e => {
    e.target.disabled = true;
    try {
      const dados = await meusDadosCompletos();
      const url = URL.createObjectURL(new Blob([JSON.stringify(dados, null, 2)], { type: "application/json" }));
      Object.assign(document.createElement("a"), { href: url, download: `meus-dados-marco-${hojeBR()}.json` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (err) { aviso(el.querySelector("#aviso-dados"), "erro", erroAmigavel(err)); }
    e.target.disabled = false;
  });
}

function fazerPedido(tipo, main) {
  const [titulo, ajuda] = TIPOS_PEDIDO[tipo];
  const el = abrirJanela(`<h3>${titulo}</h3><div class="mut">${ajuda}</div>
    <label for="msg-pedido">${tipo === "exclusao" ? "Motivo (opcional)" : "Mensagem"}</label><textarea id="msg-pedido" rows="3"></textarea>
    ${tipo === "exclusao" ? '<label class="chk"><input type="checkbox" id="conf-exclusao"> Entendi que vou perder o acesso ao Marco.</label>' : ""}
    <div class="mut" style="margin-top:6px">O pedido vai para a administração do programa e é respondido em até 15 dias. Você acompanha a resposta aqui no Perfil.</div>
    <div class="aviso" id="aviso-pedido"></div>
    <button id="enviar-pedido" class="${tipo === "exclusao" ? "perigo" : ""}" style="width:100%;margin-top:12px">Enviar pedido</button>
    <button class="sec" data-fechar style="width:100%;margin-top:8px">Voltar</button>`);
  el.querySelector("#enviar-pedido").addEventListener("click", async e => {
    const av = el.querySelector("#aviso-pedido");
    const mensagem = el.querySelector("#msg-pedido").value.trim();
    if (tipo !== "exclusao" && !mensagem) return aviso(av, "erro", "Escreva a sua mensagem.");
    if (tipo === "exclusao" && !el.querySelector("#conf-exclusao").checked) return aviso(av, "erro", "Confirme que entendeu que vai perder o acesso.");
    e.target.disabled = true;
    const { error } = await supabase.from("solicitacoes_privacidade").insert({ perfil_id: S.user.id, tipo, mensagem: mensagem || null });
    if (error) { e.target.disabled = false; return aviso(av, "erro", erroAmigavel(error)); }
    fecharJanela();
    telaPerfil(main);
  });
}

export { dataCurta };
