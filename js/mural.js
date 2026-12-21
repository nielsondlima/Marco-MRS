// Mural de reconhecimentos da coordenação: boas práticas, missões e relatos que a gestão destacou.
import { supabase } from "./supabase.js";
import { h, fmt, quando, erroAmigavel, abrirJanela } from "./ui.js";

const ORIGEM = { missao: ["🏅", "Missão"], boa_pratica: ["⭐", "Boa prática"], relato: ["⚠️", "Relato de segurança"] };

const item = m => `<div class="mural-item" data-id="${m.id}">
    <div class="row" style="align-items:flex-start"><div style="min-width:0"><b>${ORIGEM[m.origem]?.[0] || "⭐"} ${h(m.nome)}${m.sou_eu ? " (você)" : ""}</b>
      <div class="mut">${ORIGEM[m.origem]?.[1] || ""} · ${quando(m.criado_em)}${m.por ? ` · por ${h(m.por)}` : ""}${m.coordenacao ? ` · ${h(m.coordenacao)}` : ""}</div></div>
      <button class="aplauso ${m.aplaudi ? "on" : ""}" data-aplaudir="${m.id}" aria-pressed="${m.aplaudi}" aria-label="Aplaudir">👏 <span>${fmt(m.aplausos)}</span></button></div>
    <div style="margin-top:4px">${h(m.texto)}</div>
    ${m.posso_remover ? `<button class="peq sec" data-remover="${m.id}" style="margin-top:6px">Tirar do mural</button>` : ""}</div>`;

function ligar(el, lista, aoMudar) {
  el.querySelectorAll("[data-aplaudir]").forEach(b => b.addEventListener("click", async () => {
    b.disabled = true;
    const { data, error } = await supabase.rpc("aplaudir", { p_reconhecimento: +b.dataset.aplaudir });
    b.disabled = false;
    if (error) return;
    b.classList.toggle("on", data.aplaudi);
    b.setAttribute("aria-pressed", data.aplaudi);
    b.querySelector("span").textContent = fmt(data.aplausos);
    const m = lista.find(x => x.id == b.dataset.aplaudir);
    if (m) Object.assign(m, { aplaudi: data.aplaudi, aplausos: data.aplausos });
  }));
  el.querySelectorAll("[data-remover]").forEach(b => b.addEventListener("click", async () => {
    b.disabled = true;
    const { error } = await supabase.rpc("remover_reconhecimento", { p_reconhecimento: +b.dataset.remover });
    if (error) { b.disabled = false; b.textContent = erroAmigavel(error); return; }
    b.closest(".mural-item").remove();
    aoMudar?.();
  }));
}

// Cartão da tela inicial (some se o banco ainda não tiver o 006)
export async function cardMural(el) {
  const { data, error } = await supabase.rpc("mural", { p_limite: 50 });
  if (error) { el.innerHTML = ""; return; }
  const lista = data || [];
  el.innerHTML = `<div class="card"><div class="row"><h3>Mural de reconhecimentos</h3>${lista.length > 3 ? '<button class="peq sec" id="mural-todos">Ver todos</button>' : ""}</div>
    <div class="mut">Atitudes de segurança que a gestão destacou na sua coordenação. Aplauda os colegas!</div>
    <div class="mural">${lista.slice(0, 3).map(item).join("") || '<div class="vazio">Ainda sem reconhecimentos. Quando a gestão destacar uma boa prática, ela aparece aqui.</div>'}</div></div>`;
  ligar(el, lista, () => cardMural(el));
  el.querySelector("#mural-todos")?.addEventListener("click", () => {
    const j = abrirJanela(`<h3>Mural de reconhecimentos</h3><div class="mural">${lista.map(item).join("")}</div>
      <button class="sec" data-fechar style="width:100%;margin-top:12px">Fechar</button>`);
    ligar(j, lista, () => cardMural(el));
    j.closest(".modal").addEventListener("click", ev => { if (ev.target.closest("[data-fechar]") || ev.target === j.closest(".modal")) cardMural(el); });
  });
}
