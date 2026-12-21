// Entrega dos resgates da loja: Staff e Gestão da coordenação registram; o colaborador acompanha.
import { supabase } from "./supabase.js";
import { S } from "./app.js";
import { h, fmt, quando, aviso, erroAmigavel, abrirJanela, fecharJanela } from "./ui.js";

export const SIT_RESGATE = {
  solicitado: ["p", "Aguardando entrega"],
  pronto: ["d", "Pronto para retirar"],
  entregue: ["c", "Entregue"],
  cancelado: ["n", "Cancelado"],
};
export const tagResgate = s => `<span class="tag ${SIT_RESGATE[s]?.[0] || "n"}">${SIT_RESGATE[s]?.[1] || h(s)}</span>`;

// Linha do tempo do resgate, para o colaborador
export function passosResgate(r) {
  if (r.status === "cancelado") return `<div class="mut">Cancelado${r.atualizado_em ? ` em ${quando(r.atualizado_em)}` : ""}. As Bitolinhas voltaram para a sua carteira.</div>`;
  const n = r.status === "entregue" ? 2 : r.status === "pronto" ? 1 : 0;
  return `<div class="steps">${["Solicitado", "Pronto para retirar", "Entregue"].map((p, i) => `<div class="${i <= n ? "on" : ""}">${p}</div>`).join("")}</div>`;
}

export function detalheResgate(r) {
  return `${passosResgate(r)}
    <div class="mut">Pedido ${quando(r.criado_em)} · ${fmt(r.recompensas?.custo_pontos)} Bitolinhas</div>
    ${r.status === "pronto" ? `<div class="mut">Pronto desde ${quando(r.pronto_em || r.atualizado_em)}</div>` : ""}
    ${r.status === "entregue" ? `<div class="mut">Entregue ${quando(r.entregue_em || r.atualizado_em)}</div>` : ""}
    ${r.observacao ? `<div class="compromisso" style="margin-top:8px"><div class="mut">Recado da coordenação</div><b>${h(r.observacao)}</b></div>` : ""}`;
}

// Cartão da tela inicial: resgates que ainda não chegaram
export async function cardResgatesPendentes(el, irLoja) {
  const { data, error } = await supabase.from("resgates").select("*, recompensas(nome, icone, custo_pontos)")
    .eq("colaborador_id", S.user.id).in("status", ["solicitado", "pronto"]).order("criado_em", { ascending: false });
  if (error || !data?.length) { el.innerHTML = ""; return; }
  el.innerHTML = `<div class="card" style="border-left:6px solid var(--blue)"><div class="row"><h3>🎁 ${data.length === 1 ? "Resgate a receber" : `${data.length} resgates a receber`}</h3><button class="peq sec" id="ver-resgates">Ver</button></div>
    ${data.slice(0, 3).map(r => `<div style="padding:8px 0;border-top:1px solid var(--line);margin-top:8px"><div class="row"><b style="font-size:15px">${h(r.recompensas?.icone)} ${h(r.recompensas?.nome)}</b>${tagResgate(r.status)}</div>
      ${r.observacao ? `<div class="mut">💬 ${h(r.observacao)}</div>` : `<div class="mut">Pedido ${quando(r.criado_em)}</div>`}</div>`).join("")}</div>`;
  el.querySelector("#ver-resgates").addEventListener("click", irLoja);
}

// ---------- Painel → Entregas ----------
let filtroEnt = "pendentes";
const GRUPOS = {
  pendentes: ["Aguardando entrega", r => r.status === "solicitado"],
  prontos: ["Prontos para retirar", r => r.status === "pronto"],
  entregues: ["Entregues", r => r.status === "entregue"],
  cancelados: ["Cancelados", r => r.status === "cancelado"],
};
export async function contarEntregas() {
  const { count } = await supabase.from("resgates").select("id", { count: "exact", head: true }).in("status", ["solicitado", "pronto"]);
  return count || 0;
}

export async function secEntregas(el, recarregar) {
  const { data, error } = await supabase.from("resgates")
    .select("*, recompensas(nome, icone, custo_pontos), perfis!resgates_colaborador_id_fkey(nome_completo, coordenacoes(nome))")
    .order("criado_em", { ascending: false }).limit(300);
  if (error) throw error;
  const admin = S.perfil.papel === "admin";
  const lista = data.filter(GRUPOS[filtroEnt][1]);
  const antigos = data.filter(r => r.status === "solicitado" && new Date(r.criado_em) < new Date(Date.now() - 7 * 864e5)).length;
  el.innerHTML = `<div class="card"><h3>Entregas da loja</h3>
      <div class="mut">Resgates ${admin ? "de todas as coordenações" : "das pessoas da sua coordenação"}. Separe o item, avise que está pronto e registre a entrega: a pessoa acompanha cada passo no app.${admin ? "" : " Para cancelar e devolver as Bitolinhas, fale com o Admin."}</div>
      <div class="kpis"><div><b>${fmt(data.filter(GRUPOS.pendentes[1]).length)}</b><span>aguardando</span></div><div><b>${fmt(data.filter(GRUPOS.prontos[1]).length)}</b><span>prontos para retirar</span></div><div><b>${fmt(antigos)}</b><span>esperando há mais de 7 dias</span></div></div>
      <div class="chips" style="margin-top:12px">${Object.entries(GRUPOS).map(([k, [nome, f]]) => `<button data-fe="${k}" class="${filtroEnt === k ? "on" : ""}">${nome} (${data.filter(f).length})</button>`).join("")}</div>
      <div class="aviso" id="aviso-ent"></div>
      <div class="lista">${lista.map(r => `<div><div class="row" style="align-items:flex-start"><div style="min-width:0"><b>${h(r.recompensas?.icone)} ${h(r.recompensas?.nome)}</b>
          <div class="mut">${h(r.perfis?.nome_completo)}${admin ? ` · ${h(r.perfis?.coordenacoes?.nome || "")}` : ""} · pedido ${quando(r.criado_em)}</div>
          ${r.status === "entregue" ? `<div class="mut">Entregue ${quando(r.entregue_em || r.atualizado_em)}</div>` : ""}</div>${tagResgate(r.status)}</div>
        ${r.observacao ? `<div class="mut" style="margin-top:4px">💬 ${h(r.observacao)}</div>` : ""}
        ${["solicitado", "pronto"].includes(r.status) && r.colaborador_id !== S.user.id ? `<div class="acoes">
          ${r.status === "solicitado" ? `<button class="peq sec" data-pronto="${r.id}">Avisar que está pronto</button>` : ""}
          <button class="peq" data-entregar="${r.id}">Registrar entrega</button>
          ${admin ? `<button class="peq perigo" data-cancelar="${r.id}">Cancelar e devolver</button>` : ""}</div>` : ""}</div>`).join("")
        || '<div class="vazio">Nenhum resgate nesta lista.</div>'}</div></div>`;
  el.querySelectorAll("[data-fe]").forEach(b => b.addEventListener("click", () => { filtroEnt = b.dataset.fe; secEntregas(el, recarregar); }));
  const achar = id => data.find(r => r.id == id);
  const janela = (r, status) => {
    const T = {
      pronto: ["Avisar que está pronto", "Onde e com quem retirar (a pessoa vai ver)", "Ex.: Retire com a Sara na sala da coordenação, das 7h às 15h", "Avisar a pessoa", ""],
      entregue: ["Registrar entrega", "Observação (opcional, a pessoa vai ver)", "Ex.: Entregue no DDS da manhã", "Confirmar entrega", ""],
      cancelado: ["Cancelar resgate", "Motivo (a pessoa vai ver)", "Ex.: item sem estoque no momento", "Cancelar e devolver", "perigo"],
    }[status];
    const j = abrirJanela(`<h3>${T[0]}</h3><div class="mut"><b>${h(r.recompensas?.icone)} ${h(r.recompensas?.nome)}</b> · ${h(r.perfis?.nome_completo)}</div>
      ${status === "entregue" ? '<div class="mut" style="margin-top:8px">Confirme que o item foi entregue em mãos para a pessoa.</div>' : ""}
      ${status === "cancelado" ? `<div class="mut" style="margin-top:8px">As ${fmt(r.recompensas?.custo_pontos)} Bitolinhas voltam para a pessoa e o item volta ao estoque.</div>` : ""}
      <label for="e-obs">${T[1]}</label><textarea id="e-obs" rows="2" maxlength="300" placeholder="${T[2]}">${status === "entregue" ? "" : h(r.observacao || "")}</textarea>
      <div class="aviso" id="aviso-e"></div><button id="ok" class="${T[4]}" style="width:100%;margin-top:12px">${T[3]}</button><button class="sec" data-fechar style="width:100%;margin-top:8px">Voltar</button>`);
    j.querySelector("#ok").addEventListener("click", async ev => {
      const obs = j.querySelector("#e-obs").value.trim();
      if (status !== "entregue" && !obs) return aviso(j.querySelector("#aviso-e"), "erro", status === "pronto" ? "Diga onde e com quem retirar." : "Informe o motivo.");
      ev.currentTarget.disabled = true;
      const mud = { status, observacao: obs || (status === "entregue" ? null : r.observacao) || null };
      const { data: ok, error } = await supabase.from("resgates").update(mud).eq("id", r.id).select("id");
      if (error || !ok?.length) { ev.currentTarget.disabled = false; return aviso(j.querySelector("#aviso-e"), "erro", error ? erroAmigavel(error) : "Você não tem permissão. Rode o supabase/007_entrega_resgates.sql."); }
      fecharJanela(); recarregar();
    });
  };
  el.querySelectorAll("[data-pronto]").forEach(b => b.addEventListener("click", () => janela(achar(b.dataset.pronto), "pronto")));
  el.querySelectorAll("[data-entregar]").forEach(b => b.addEventListener("click", () => janela(achar(b.dataset.entregar), "entregue")));
  el.querySelectorAll("[data-cancelar]").forEach(b => b.addEventListener("click", () => janela(achar(b.dataset.cancelar), "cancelado")));
}
