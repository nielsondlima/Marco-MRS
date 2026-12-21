// Painel da equipe: situação e participação da coordenação (Gestão) ou de todas as sedes (Admin)
import { supabase } from "./supabase.js";
import { S } from "./app.js";
import { h, fmt, quando, hojeBR } from "./ui.js";

const PERIODOS = { mes: "Este mês", semana: "Últimos 7 dias", tudo: "Desde o início" };
let periodo = "mes", coordSel = "";

function inicioPeriodo() {
  if (periodo === "tudo") return null;
  if (periodo === "mes") return new Date(hojeBR().slice(0, 8) + "01T00:00:00-03:00").toISOString();
  return new Date(Date.now() - 7 * 864e5).toISOString();
}

export async function secEquipe(el) {
  const admin = S.perfil.papel === "admin";
  const desde = inicioPeriodo();
  const comData = (qy, col) => desde ? qy.gte(col, desde) : qy;
  const [pes, conc, pts, mis, coords] = await Promise.all([
    supabase.from("perfis").select("id, nome_completo, papel, situacao, coordenacao_id, cargos(nome)"),
    comData(supabase.from("missoes_concluidas").select("id, missao_id, colaborador_id, status, enviada_em"), "enviada_em").limit(5000),
    comData(supabase.from("pontos").select("colaborador_id, quantidade, origem, criado_em"), "criado_em").limit(5000),
    supabase.from("missoes").select("id, titulo"),
    supabase.from("coordenacoes").select("id, nome").order("nome"),
  ]);
  for (const r of [pes, conc, pts, mis, coords]) if (r.error) throw r.error;

  // Admin escolhe a coordenação; Gestão vê só a dela (o banco já garante isso)
  const coordId = admin ? (coordSel ? +coordSel : null) : S.perfil.coordenacao_id;
  const daCoord = p => coordId == null || p.coordenacao_id === coordId;
  const todos = pes.data.filter(daCoord);
  const colabs = todos.filter(p => p.papel === "colaborador" && p.situacao === "ativo");
  const ids = new Set(colabs.map(p => p.id));
  const envios = conc.data.filter(c => ids.has(c.colaborador_id));
  const ganhos = pts.data.filter(p => ids.has(p.colaborador_id) && p.origem !== "resgate");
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
    };
  }).sort((a, b) => b.pontos - a.pontos || b.validadas - a.validadas || a.p.nome_completo.localeCompare(b.p.nome_completo));
  const ativos = linhas.filter(l => l.enviadas > 0).length;
  const parados = linhas.filter(l => l.enviadas === 0);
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
    const at = cl.filter(l => l.enviadas > 0).length;
    return `<div class="row" style="padding:8px 0;border-top:1px solid var(--line)"><div><b>${h(c.nome)}</b><div class="mut">${cl.length} colaboradores · ${at} participaram (${cl.length ? Math.round(at / cl.length * 100) : 0}%) · ${cl.reduce((s, l) => s + l.validadas, 0)} missões validadas</div></div>
      <b class="pts">${fmt(cl.reduce((s, l) => s + l.pontos, 0))}</b></div>`;
  }).join("") : "";

  el.innerHTML = `${admin ? `<label for="eq-coord" style="margin-top:0">Coordenação</label><select id="eq-coord"><option value="">Todas as coordenações</option>${coords.data.map(c => `<option value="${c.id}" ${String(c.id) === coordSel ? "selected" : ""}>${h(c.nome)}</option>`).join("")}</select>` : ""}
    <div class="chips" style="margin-top:12px">${Object.entries(PERIODOS).map(([k, v]) => `<button data-per="${k}" class="${periodo === k ? "on" : ""}">${v}</button>`).join("")}</div>
    <div class="tiles">
      ${kpi(fmt(colabs.length), "Colaboradores ativos", aguardandoCad ? `<div class="mut">+${aguardandoCad} aguardando liberação</div>` : "")}
      ${kpi(pct + "%", "Participaram no período", `<div class="mut">${ativos} de ${colabs.length}</div>`)}
      ${kpi(fmt(envios.filter(c => c.status === "validada").length), "Missões validadas")}
      ${kpi(fmt(envios.filter(c => c.status === "enviada").length), "Aguardando validação")}
      ${kpi(fmt(ganhos.reduce((s, g) => s + g.quantidade, 0)), "Bitolinhas conquistadas")}
      ${kpi(fmt(ganhos.filter(g => g.origem === "boa_pratica").length), "Boas práticas reconhecidas")}
    </div>
    ${porCoord ? `<div class="card"><h3>Por coordenação</h3>${porCoord}</div>` : ""}
    <div class="grid2"><div class="card"><h3>Ranking da equipe</h3><div class="mut">${PERIODOS[periodo]}. Bitolinhas conquistadas em missões e boas práticas.</div>${ranking || '<div class="vazio">Nenhum colaborador ativo.</div>'}</div>
      <div><div class="card"><h3>Sem participação no período (${parados.length})</h3><div class="mut">Boa oportunidade para um convite no DDS.</div>
        ${parados.length ? parados.map(l => `<div style="padding:6px 0;border-top:1px solid var(--line)">${h(l.p.nome_completo)}<span class="mut"> · ${h(l.p.cargos?.nome || "")}</span></div>`).join("") : '<div class="vazio">Todos participaram. 👏</div>'}</div>
      <div class="card"><h3>Missões mais enviadas</h3>${topMissoes.length ? topMissoes.map(([id, n]) => `<div class="row" style="padding:6px 0;border-top:1px solid var(--line)"><span>${h(titulo(+id))}</span><b>${n}</b></div>`).join("") : '<div class="vazio">Nenhum envio no período.</div>'}</div></div></div>`;
  el.querySelector("#eq-coord")?.addEventListener("change", e => { coordSel = e.target.value; secEquipe(el); });
  el.querySelectorAll("[data-per]").forEach(b => b.addEventListener("click", () => { periodo = b.dataset.per; secEquipe(el); }));
}
