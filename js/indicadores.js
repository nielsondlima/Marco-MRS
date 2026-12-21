// Painel de indicadores (Gestão e Admin): adesão por coordenação, relatos abertos e fechados, riscos e tempo até fechar.
// Os números vêm prontos do banco (supabase/009_indicadores.sql), sem nomes: a Gestão recebe só a própria coordenação.
import { supabase } from "./supabase.js";
import { S } from "./app.js";
import { h, fmt, dataCurta } from "./ui.js";
import { RISCOS, TEMAS } from "./relatos.js";

const PERIODOS = { 7: "7 dias", 30: "30 dias", 90: "90 dias", tudo: "Desde o início" };
const ATIVIDADES = [["checkin", "Check-in"], ["missao", "Missões"], ["quiz", "Quiz"], ["jogo", "Jogos"]];
let periodo = "30", coordSel = "";

const pct = (n, total) => total ? Math.round(n / total * 100) : 0;
const plural = (n, um, varios) => `${fmt(n)} ${n === 1 ? um : varios}`;
// Tempo até fechar: o banco manda em dias, com uma casa
const tempo = d => d == null ? "–" : d < 1 ? "< 1 dia" : `${Number(d).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} ${Number(d) === 1 ? "dia" : "dias"}`;

// Barra horizontal com nome à esquerda e valor à direita (largura de 0 a 100)
const barra = (rotulo, largura, valor, detalhe) => `<div class="ind-barra" title="${h(detalhe)}"><span>${h(rotulo)}</span><div class="ind-trilho" aria-hidden="true"><i style="width:${largura}%"></i></div><b>${valor}</b></div>`;

export async function secIndicadores(el) {
  const admin = S.perfil.papel === "admin";
  const [ind, coords] = await Promise.all([
    supabase.rpc("indicadores_gestao", { p_dias: periodo === "tudo" ? null : +periodo, p_coord: admin && coordSel ? +coordSel : null }),
    admin ? supabase.from("coordenacoes").select("id, nome").order("nome") : { data: [] },
  ]);
  if (ind.error) {
    if (/indicadores_gestao|schema cache|Could not find/i.test(ind.error.message || "")) {
      el.innerHTML = '<div class="card"><b>Falta um ajuste no banco.</b><div class="mut">Rode o arquivo supabase/009_indicadores.sql no SQL Editor do Supabase para ligar os indicadores.</div></div>';
      return;
    }
    throw ind.error;
  }
  if (coords.error) throw coords.error;
  const { desde, adesao: a, anterior, coordenacoes, relatos: r, temas, tempo: porRisco } = ind.data;

  const geral = pct(a.participaram, a.colaboradores);
  const dif = anterior?.colaboradores ? geral - pct(anterior.participaram, anterior.colaboradores) : null;
  const comparacao = dif == null ? "" : `<div class="mut">${dif === 0 ? "Igual aos" : `${dif > 0 ? "▲" : "▼"} ${plural(Math.abs(dif), "ponto", "pontos")} em relação aos`} ${periodo} dias anteriores</div>`;
  const emAberto = r.aberto + r.em_tratamento;
  const kpi = (valor, rotulo, extra = "") => `<div class="card tile"><div class="bal" style="font-size:32px">${valor}</div><div class="mut" style="font-weight:700">${rotulo}</div>${extra}</div>`;

  const adesao = coordenacoes.map(c => `<div class="ind-coord"><div class="row"><b>${h(c.nome)}</b><b class="pts">${c.colaboradores ? pct(c.participaram, c.colaboradores) + "%" : "–"}</b></div>
      <div class="mut">${c.colaboradores ? `${fmt(c.participaram)} de ${plural(c.colaboradores, "colaborador participou", "colaboradores participaram")}` : "Nenhum colaborador ativo"}</div>
      ${c.colaboradores ? ATIVIDADES.map(([k, nome]) => barra(nome, pct(c[k], c.colaboradores), pct(c[k], c.colaboradores) + "%", `${nome}: ${c[k]} de ${c.colaboradores} colaboradores`)).join("") : ""}</div>`).join("");

  const maxTema = Math.max(1, ...temas.map(t => t.n));
  const riscos = temas.map(t => barra(TEMAS[t.tema] || "Sem tema informado", t.n / maxTema * 100, fmt(t.n), `${plural(t.n, "relato", "relatos")}, ${t.alto} de risco alto`)
    + (t.alto ? `<div class="mut ind-nota">${fmt(t.alto)} de risco alto</div>` : "")).join("");

  const linha = (nome, valor) => `<div class="row ind-linha"><span>${nome}</span><b>${valor}</b></div>`;
  const tempos = ["alto", "medio", "baixo"].map(k => {
    const t = porRisco.find(x => x.risco === k);
    return linha(`Risco ${RISCOS[k].toLowerCase()}${t ? ` <span class="mut">(${plural(t.n, "relato", "relatos")})</span>` : ""}`, tempo(t?.dias));
  }).join("");

  el.innerHTML = `${admin ? `<label for="ind-coord" style="margin-top:0">Coordenação</label><select id="ind-coord"><option value="">Todas as coordenações</option>${coords.data.map(c => `<option value="${c.id}" ${String(c.id) === coordSel ? "selected" : ""}>${h(c.nome)}</option>`).join("")}</select>` : ""}
    <div class="chips" style="margin-top:12px">${["7", "30", "90", "tudo"].map(k => `<button data-per="${k}" class="${periodo === k ? "on" : ""}" aria-pressed="${periodo === k}">${PERIODOS[k]}</button>`).join("")}</div>
    <div class="mut" style="margin-bottom:10px">${desde ? `De ${dataCurta(desde)} até hoje` : "Desde o início do app"}. Só números, sem nomes.</div>
    <div class="tiles ind-tiles">
      ${kpi(a.colaboradores ? geral + "%" : "–", "Adesão", `<div class="mut">${fmt(a.participaram)} de ${plural(a.colaboradores, "colaborador", "colaboradores")}</div>${comparacao}`)}
      ${kpi(fmt(emAberto), "Relatos em aberto hoje", `<div class="mut">${r.alto_em_aberto ? `⚠️ ${fmt(r.alto_em_aberto)} de risco alto` : "Nenhum de risco alto"}</div>`)}
      ${kpi(fmt(r.resolvidos + r.encerrados), "Relatos fechados", `<div class="mut">${plural(r.recebidos, "recebido", "recebidos")} no período</div>`)}
      ${kpi(tempo(r.dias), "Tempo médio até fechar", `<div class="mut">Do envio ao fechamento</div>`)}
    </div>
    <div class="card"><h3>Adesão por coordenação</h3><div class="mut">Colaboradores ativos que fizeram cada atividade pelo menos uma vez no período.</div><div class="ind-coords">${adesao}</div></div>
    <div class="grid2">
      <div><div class="card"><h3>Riscos que mais aparecem</h3><div class="mut">Relatos recebidos no período, sem os que não procedem.</div>${riscos || '<div class="vazio">Nenhum relato no período.</div>'}</div>
        <div class="card"><h3>Tempo médio até fechar</h3><div class="mut">Por nível de risco, relatos fechados no período.</div>${tempos}</div></div>
      <div><div class="card"><h3>Relatos de segurança</h3>
          <div class="mut" style="margin:8px 0 2px">Em aberto hoje</div>
          ${linha("Aguardando retorno", fmt(r.aberto))}${linha("Em tratamento", fmt(r.em_tratamento))}
          ${emAberto ? linha("Mais antigo em aberto", r.mais_antigo_dias ? `há ${plural(r.mais_antigo_dias, "dia", "dias")}` : "de hoje") : ""}
          <div class="mut" style="margin:14px 0 2px">No período</div>
          ${linha("Quase acidentes recebidos", fmt(r.quase_acidente))}${linha("Condições inseguras recebidas", fmt(r.condicao_insegura))}
          ${linha("Resolvidos", fmt(r.resolvidos))}${linha("Encerrados sem ação", fmt(r.encerrados))}</div></div>
    </div>
    ${coordenacoes.length > 1 ? `<div class="card"><h3>Relatos por coordenação</h3><div class="ind-rolagem"><table class="ind-tabela"><thead><tr><th>Coordenação</th><th>Em aberto</th><th>Fechados</th><th>Tempo médio</th></tr></thead>
      <tbody>${coordenacoes.map(c => `<tr><td>${h(c.nome)}</td><td>${fmt(c.em_aberto)}</td><td>${fmt(c.fechados)}</td><td>${tempo(c.dias)}</td></tr>`).join("")}</tbody></table></div></div>` : ""}`;
  el.querySelector("#ind-coord")?.addEventListener("change", e => { coordSel = e.target.value; secIndicadores(el); });
  el.querySelectorAll("[data-per]").forEach(b => b.addEventListener("click", () => { periodo = b.dataset.per; secIndicadores(el); }));
}
