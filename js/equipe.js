// Painel da equipe: situação e participação da coordenação (Gestão) ou de todas as sedes (Admin)
import { supabase } from "./supabase.js";
import { S } from "./app.js";
import { h, fmt, quando, hojeBR, PAPEIS } from "./ui.js";
import { baixarXlsx } from "./xlsx.js";

const PERIODOS = { mes: "Este mês", semana: "Últimos 7 dias", tudo: "Desde o início" };
const ORIGENS = { missao: "Missão", boa_pratica: "Boa prática", resgate: "Resgate na loja", checkin: "Check-in", quiz: "Quiz", jogo: "Jogo" };
const STATUS = { enviada: "Aguardando validação", validada: "Validada", recusada: "Recusada" };
let periodo = "mes", coordSel = "";

function inicioPeriodo() {
  if (periodo === "tudo") return null;
  if (periodo === "mes") return new Date(hojeBR().slice(0, 8) + "01T00:00:00-03:00").toISOString();
  return new Date(Date.now() - 7 * 864e5).toISOString();
}
const pessoas = n => n === 1 ? "1 pessoa" : `${n} pessoas`;
const diaBR = iso => new Date(iso).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// O Supabase entrega no máximo 1.000 linhas por pedido: busca em páginas até acabar.
async function tudo(montar) {
  const linhas = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar().range(de, de + 999);
    if (error) return { data: null, error };
    linhas.push(...data);
    if (data.length < 1000) return { data: linhas, error: null };
  }
}

export async function secEquipe(el) {
  const admin = S.perfil.papel === "admin";
  const desde = inicioPeriodo(), desdeDia = desde && diaBR(desde);
  const comData = (qy, col) => desde ? qy.gte(col, desde) : qy;
  const comDia = qy => desdeDia ? qy.gte("dia", desdeDia) : qy;
  const [pes, conc, pts, mis, coords, cks, qrs, jgs] = await Promise.all([
    tudo(() => supabase.from("perfis").select("id, nome_completo, papel, situacao, coordenacao_id, cargos(nome)").order("nome_completo")),
    tudo(() => comData(supabase.from("missoes_concluidas").select("id, missao_id, colaborador_id, status, enviada_em, validada_em, motivo_recusa"), "enviada_em").order("enviada_em")),
    tudo(() => comData(supabase.from("pontos").select("id, colaborador_id, quantidade, origem, motivo, criado_em"), "criado_em").order("criado_em")),
    supabase.from("missoes").select("id, titulo"),
    supabase.from("coordenacoes").select("id, nome").order("nome"),
    // Check-in, quiz e jogo (arquivo 004). Se ainda não rodou no banco, o painel segue sem eles.
    tudo(() => comDia(supabase.from("checkins").select("colaborador_id, dia, sequencia, pontos")).order("dia")),
    tudo(() => comDia(supabase.from("quiz_respostas").select("id, colaborador_id, dia, acertou, pontos, quiz_perguntas(pergunta, tema)")).order("id")),
    tudo(() => comDia(supabase.from("jogo_partidas").select("id, colaborador_id, jogo, dia, acertos, total, pontos")).order("id")),
  ]);
  for (const r of [pes, conc, pts, mis, coords]) if (r.error) throw r.error;
  const tem004 = !cks.error && !qrs.error && !jgs.error;

  // Admin escolhe a coordenação; Gestão vê só a dela (o banco já garante isso)
  const coordId = admin ? (coordSel ? +coordSel : null) : S.perfil.coordenacao_id;
  const daCoord = p => coordId == null || p.coordenacao_id === coordId;
  const todos = pes.data.filter(daCoord);
  const colabs = todos.filter(p => p.papel === "colaborador" && p.situacao === "ativo");
  const ids = new Set(colabs.map(p => p.id));
  const envios = conc.data.filter(c => ids.has(c.colaborador_id));
  const ganhos = pts.data.filter(p => ids.has(p.colaborador_id) && p.origem !== "resgate");
  const checkins = tem004 ? cks.data.filter(c => ids.has(c.colaborador_id)) : [];
  const respostas = tem004 ? qrs.data.filter(c => ids.has(c.colaborador_id)) : [];
  const partidas = tem004 ? jgs.data.filter(c => ids.has(c.colaborador_id)) : [];
  const titulo = id => mis.data.find(m => m.id === id)?.titulo || "Missão";
  const nomeCoord = id => coords.data.find(c => c.id === id)?.nome || "Sem coordenação";

  // Linha de cada colaborador
  const linhas = colabs.map(p => {
    const meus = envios.filter(c => c.colaborador_id === p.id);
    return {
      p,
      pontos: ganhos.filter(g => g.colaborador_id === p.id).reduce((s, g) => s + g.quantidade, 0),
      validadas: meus.filter(c => c.status === "validada").length,
      enviadas: meus.length,
      ultimo: meus.map(c => c.enviada_em).sort().pop() || null,
      recusadas: meus.filter(c => c.status === "recusada").length,
      aguardando: meus.filter(c => c.status === "enviada").length,
      checkins: checkins.filter(c => c.colaborador_id === p.id).length,
      respostas: respostas.filter(c => c.colaborador_id === p.id).length,
      acertos: respostas.filter(c => c.colaborador_id === p.id && c.acertou).length,
      partidas: partidas.filter(c => c.colaborador_id === p.id).length,
    };
  }).sort((a, b) => b.pontos - a.pontos || b.validadas - a.validadas || a.p.nome_completo.localeCompare(b.p.nome_completo));
  const participou = l => l.enviadas + l.checkins + l.respostas + l.partidas > 0;
  const ativos = linhas.filter(participou).length;
  const parados = linhas.filter(l => !participou(l));
  const pct = colabs.length ? Math.round((ativos / colabs.length) * 100) : 0;
  const aguardandoCad = todos.filter(p => p.situacao === "aguardando_liberacao").length;

  // Missões mais enviadas
  const porMissao = {};
  for (const c of envios) porMissao[c.missao_id] = (porMissao[c.missao_id] || 0) + 1;
  const topMissoes = Object.entries(porMissao).sort((a, b) => b[1] - a[1]).slice(0, 5);

  const kpi = (valor, rotulo, extra = "") => `<div class="card tile"><div class="bal" style="font-size:32px">${valor}</div><div class="mut">${rotulo}</div>${extra}</div>`;
  let posicao = 0, anterior = null;
  const ranking = linhas.map((l, i) => {
    if (l.pontos !== anterior) { posicao = i + 1; anterior = l.pontos; }
    return `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><div><b>${posicao}. ${h(l.p.nome_completo)}</b>
      <div class="mut">${h(l.p.cargos?.nome || "")}${coordId == null ? ` · ${h(nomeCoord(l.p.coordenacao_id))}` : ""} · ${l.validadas} ${l.validadas === 1 ? "missão validada" : "missões validadas"} · ${l.ultimo ? "último envio " + quando(l.ultimo).toLowerCase() : "sem envios"}</div></div>
      <b class="pts">${fmt(l.pontos)}</b></div>`;
  }).join("");

  // Resumo por coordenação (Admin vendo todas)
  const porCoord = admin && coordId == null ? coords.data.map(c => {
    const cl = linhas.filter(l => l.p.coordenacao_id === c.id);
    const at = cl.filter(participou).length;
    return `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><div><b>${h(c.nome)}</b><div class="mut">${cl.length} colaboradores · ${at} participaram (${cl.length ? Math.round(at / cl.length * 100) : 0}%) · ${cl.reduce((s, l) => s + l.validadas, 0)} missões validadas</div></div>
      <b class="pts">${fmt(cl.reduce((s, l) => s + l.pontos, 0))}</b></div>`;
  }).join("") : "";

  el.innerHTML = `${admin ? `<label for="eq-coord" style="margin-top:0">Coordenação</label><select id="eq-coord"><option value="">Todas as coordenações</option>${coords.data.map(c => `<option value="${c.id}" ${String(c.id) === coordSel ? "selected" : ""}>${h(c.nome)}</option>`).join("")}</select>` : ""}
    <div class="chips" style="margin-top:12px">${Object.entries(PERIODOS).map(([k, v]) => `<button data-per="${k}" class="${periodo === k ? "on" : ""}">${v}</button>`).join("")}</div>
    <div class="card row" style="margin-top:12px"><div><b>Exportar para Excel</b><div class="mut">${h(coordId == null ? "Todas as coordenações" : nomeCoord(coordId))} · ${PERIODOS[periodo]}. Resumo, ranking, missões, Bitolinhas${tem004 ? ", check-in, quiz e jogo" : ""}.</div></div><button class="peq" id="eq-excel">Baixar planilha</button></div>
    <div class="tiles">
      ${kpi(fmt(colabs.length), "Colaboradores ativos", aguardandoCad ? `<div class="mut">+${aguardandoCad} aguardando liberação</div>` : "")}
      ${kpi(pct + "%", "Participaram no período", `<div class="mut">${ativos} de ${colabs.length}</div>`)}
      ${kpi(fmt(envios.filter(c => c.status === "validada").length), "Missões validadas")}
      ${kpi(fmt(envios.filter(c => c.status === "enviada").length), "Aguardando validação")}
      ${kpi(fmt(ganhos.reduce((s, g) => s + g.quantidade, 0)), "Bitolinhas conquistadas")}
      ${kpi(fmt(ganhos.filter(g => g.origem === "boa_pratica").length), "Boas práticas reconhecidas")}
      ${tem004 ? `${kpi(fmt(checkins.length), "Check-ins diários", `<div class="mut">${pessoas(linhas.filter(l => l.checkins).length)}</div>`)}
      ${kpi(respostas.length ? Math.round(respostas.filter(r => r.acertou).length / respostas.length * 100) + "%" : "–", "Acerto no quiz", `<div class="mut">${fmt(respostas.length)} respostas</div>`)}
      ${kpi(fmt(partidas.length), "Partidas do jogo", `<div class="mut">${pessoas(linhas.filter(l => l.partidas).length)}</div>`)}` : ""}
    </div>
    ${porCoord ? `<div class="card"><h3>Por coordenação</h3>${porCoord}</div>` : ""}
    <div class="grid2"><div class="card"><h3>Ranking da equipe</h3><div class="mut">${PERIODOS[periodo]}. Bitolinhas conquistadas em missões, boas práticas${tem004 ? ", check-in, quiz e jogo" : ""}.</div>${ranking || '<div class="vazio">Nenhum colaborador ativo.</div>'}</div>
      <div><div class="card"><h3>Sem participação no período (${parados.length})</h3><div class="mut">Nenhuma missão${tem004 ? ", check-in, quiz ou jogo" : ""} no período. Boa oportunidade para um convite no DDS.</div>
        ${parados.length ? parados.map(l => `<div style="padding:6px 0;border-top:1px solid var(--line)">${h(l.p.nome_completo)}<span class="mut"> · ${h(l.p.cargos?.nome || "")}</span></div>`).join("") : '<div class="vazio">Todos participaram. 👏</div>'}</div>
      <div class="card"><h3>Missões mais enviadas</h3>${topMissoes.length ? topMissoes.map(([id, n]) => `<div class="row" style="padding:6px 0;border-top:1px solid var(--line)"><span>${h(titulo(+id))}</span><b>${n}</b></div>`).join("") : '<div class="vazio">Nenhum envio no período.</div>'}</div></div></div>`;
  el.querySelector("#eq-excel").addEventListener("click", () => {
    const pessoa = id => todos.find(p => p.id === id) || pes.data.find(p => p.id === id);
    const quem = id => { const p = pessoa(id); return [p?.nome_completo || "", p?.cargos?.nome || "", nomeCoord(p?.coordenacao_id)]; };
    const dh = iso => iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "";
    const dia = d => d ? d.split("-").reverse().join("/") : "";
    const recorte = coordId == null ? "Todas as coordenações" : nomeCoord(coordId);
    let pos = 0, ant = null;
    const abas = [
      { nome: "Resumo", linhas: [
        ["Indicador", "Valor"],
        ["Coordenação", recorte], ["Período", PERIODOS[periodo] + (desdeDia ? ` (desde ${dia(desdeDia)})` : "")],
        ["Gerado em", dh(new Date().toISOString())], ["Gerado por", `${S.perfil.nome_completo} (${PAPEIS[S.perfil.papel]})`],
        ["Colaboradores ativos", colabs.length], ["Aguardando liberação", aguardandoCad],
        ["Participaram no período", ativos], ["Participação (%)", pct],
        ["Missões enviadas", envios.length], ["Missões validadas", envios.filter(c => c.status === "validada").length],
        ["Missões recusadas", envios.filter(c => c.status === "recusada").length], ["Aguardando validação", envios.filter(c => c.status === "enviada").length],
        ["Bitolinhas conquistadas", ganhos.reduce((s, g) => s + g.quantidade, 0)],
        ["Bitolinhas usadas na loja", -pts.data.filter(p => ids.has(p.colaborador_id) && p.origem === "resgate").reduce((s, g) => s + g.quantidade, 0)],
        ["Boas práticas reconhecidas", ganhos.filter(g => g.origem === "boa_pratica").length],
        ...(tem004 ? [["Check-ins", checkins.length], ["Respostas no quiz", respostas.length], ["Acertos no quiz", respostas.filter(r => r.acertou).length],
          ["Acerto no quiz (%)", respostas.length ? Math.round(respostas.filter(r => r.acertou).length / respostas.length * 100) : 0], ["Partidas do jogo", partidas.length]] : []),
      ] },
      { nome: "Ranking", linhas: [
        ["Posição", "Nome", "Cargo", "Coordenação", "Bitolinhas conquistadas", "Missões enviadas", "Validadas", "Recusadas", "Aguardando",
          ...(tem004 ? ["Check-ins", "Respostas no quiz", "Acertos no quiz", "Partidas do jogo"] : []), "Participou", "Último envio de missão"],
        ...linhas.map((l, i) => {
          if (l.pontos !== ant) { pos = i + 1; ant = l.pontos; }
          return [pos, l.p.nome_completo, l.p.cargos?.nome || "", nomeCoord(l.p.coordenacao_id), l.pontos, l.enviadas, l.validadas, l.recusadas, l.aguardando,
            ...(tem004 ? [l.checkins, l.respostas, l.acertos, l.partidas] : []), participou(l), dh(l.ultimo)];
        }),
      ] },
      ...(admin && coordId == null ? [{ nome: "Por coordenação", linhas: [
        ["Coordenação", "Colaboradores", "Participaram", "Participação (%)", "Missões validadas", "Bitolinhas conquistadas", ...(tem004 ? ["Check-ins", "Respostas no quiz", "Partidas do jogo"] : [])],
        ...coords.data.map(c => {
          const cl = linhas.filter(l => l.p.coordenacao_id === c.id), at = cl.filter(participou).length, soma = k => cl.reduce((s, l) => s + l[k], 0);
          return [c.nome, cl.length, at, cl.length ? Math.round(at / cl.length * 100) : 0, soma("validadas"), soma("pontos"), ...(tem004 ? [soma("checkins"), soma("respostas"), soma("partidas")] : [])];
        }),
      ] }] : []),
      { nome: "Missões enviadas", linhas: [
        ["Enviada em", "Nome", "Cargo", "Coordenação", "Missão", "Situação", "Validada em", "Motivo da recusa"],
        ...envios.map(c => [dh(c.enviada_em), ...quem(c.colaborador_id), titulo(c.missao_id), STATUS[c.status] || c.status, dh(c.validada_em), c.motivo_recusa || ""]),
      ] },
      { nome: "Bitolinhas", linhas: [
        ["Data", "Nome", "Cargo", "Coordenação", "Origem", "Quantidade", "Motivo"],
        ...pts.data.filter(p => ids.has(p.colaborador_id)).map(p => [dh(p.criado_em), ...quem(p.colaborador_id), ORIGENS[p.origem] || p.origem, p.quantidade, p.motivo || ""]),
      ] },
      ...(tem004 ? [
        { nome: "Check-in", linhas: [["Dia", "Nome", "Cargo", "Coordenação", "Dias seguidos", "Bitolinhas"],
          ...checkins.map(c => [dia(c.dia), ...quem(c.colaborador_id), c.sequencia, c.pontos])] },
        { nome: "Quiz", linhas: [["Dia", "Nome", "Cargo", "Coordenação", "Tema", "Pergunta", "Acertou", "Bitolinhas"],
          ...respostas.map(r => [dia(r.dia), ...quem(r.colaborador_id), r.quiz_perguntas?.tema || "", r.quiz_perguntas?.pergunta || "", r.acertou, r.pontos])] },
        { nome: "Jogo", linhas: [["Dia", "Nome", "Cargo", "Coordenação", "Jogo", "Acertos", "Total", "Bitolinhas"],
          ...partidas.map(j => [dia(j.dia), ...quem(j.colaborador_id), ({ "olho-na-via": "Olho na Via", "rota-certa-amv": "Rota Certa no AMV", "confere-vagao": "Confere Vagão" }[j.jogo] || j.jogo), j.acertos, j.total, j.pontos])] },
      ] : []),
    ];
    const slug = recorte.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "");
    baixarXlsx(`Marco_${slug}_${periodo}_${hojeBR()}.xlsx`, abas);
  });
  el.querySelector("#eq-coord")?.addEventListener("change", e => { coordSel = e.target.value; secEquipe(el); });
  el.querySelectorAll("[data-per]").forEach(b => b.addEventListener("click", () => { periodo = b.dataset.per; secEquipe(el); }));
}
