// Loja MRS: troca de Bitolinhas por recompensas
import { supabase } from "./supabase.js";
import { S } from "./app.js";
import { meusPontos } from "./colaborador.js";
import { h, fmt, quando, aviso, erroAmigavel, abrirJanela } from "./ui.js";
import { tagResgate, detalheResgate } from "./entregas.js";

let categoria = "Todos";
let rolar = false;
// Abre a loja já em "Meus resgates" (usado pelo cartão da tela inicial)
export const rolarParaResgates = () => { rolar = true; };

export async function telaLoja(main) {
  const [rec, res, pts] = await Promise.all([
    supabase.from("recompensas").select("*").eq("ativo", true).order("custo_pontos"),
    supabase.from("resgates").select("*, recompensas(nome, icone, custo_pontos)").eq("colaborador_id", S.user.id).order("criado_em", { ascending: false }).limit(20),
    meusPontos(),
  ]);
  if (rec.error) throw rec.error;
  const itens = rec.data;
  const cats = ["Todos", ...new Set(itens.map(i => i.categoria))];
  if (!cats.includes(categoria)) categoria = "Todos";
  main.innerHTML = `<div class="row"><h2>Loja MRS</h2><b class="pts">${fmt(pts.saldo)}</b></div>
    <div class="mut" style="margin-bottom:8px">Recompensas sujeitas à disponibilidade. A entrega é combinada com a sua coordenação.</div>
    <div class="chips">${cats.map(c => `<button class="${categoria === c ? "on" : ""}" data-cat="${h(c)}">${h(c)}</button>`).join("")}</div>
    <div class="tiles">${itens.filter(i => categoria === "Todos" || i.categoria === categoria).map(i => `<div class="card tile"><div class="ph">${h(i.icone)}</div><b>${h(i.nome)}</b><div class="pts">${fmt(i.custo_pontos)}</div>
      ${i.estoque === 0 ? '<div class="mut">Esgotado</div>' : ""}<button class="sec" style="width:100%;margin-top:6px" data-item="${i.id}">Ver recompensa</button></div>`).join("")
      || '<div class="card vazio">Nenhuma recompensa disponível no momento.</div>'}</div>
    ${res.data?.length ? `<div class="card" style="margin-top:12px" id="meus-resgates"><h3>Meus resgates</h3><div class="mut">A Staff da sua coordenação separa o item, avisa aqui quando estiver pronto e registra a entrega.</div>
      <div class="lista">${res.data.map(r => `<div><div class="row"><b>${h(r.recompensas?.icone)} ${h(r.recompensas?.nome)}</b>${tagResgate(r.status)}</div>${detalheResgate(r)}</div>`).join("")}</div></div>` : ""}`;
  main.querySelectorAll("[data-cat]").forEach(b => b.addEventListener("click", () => { categoria = b.dataset.cat; telaLoja(main); }));
  if (rolar) { rolar = false; main.querySelector("#meus-resgates")?.scrollIntoView({ block: "start" }); }
  main.querySelectorAll("[data-item]").forEach(b => b.addEventListener("click", () => abrirItem(itens.find(i => i.id == b.dataset.item), pts.saldo, main)));
}

function abrirItem(i, saldo, main) {
  const pode = saldo >= i.custo_pontos && i.estoque !== 0;
  const el = abrirJanela(`<div class="ph" style="height:130px">${h(i.icone)}</div><h3>${h(i.nome)}</h3><div class="pts">${fmt(i.custo_pontos)} Bitolinhas</div>
    ${i.descricao ? `<p class="mut">${h(i.descricao)}</p>` : ""}${i.estoque != null ? `<p class="mut">Estoque: ${fmt(i.estoque)}</p>` : ""}
    ${pode ? `<button id="resgatar" style="width:100%;margin-top:12px">Resgatar por ${fmt(i.custo_pontos)} Bitolinhas</button>`
      : `<div class="mut" style="margin-top:12px">${i.estoque === 0 ? "Recompensa esgotada." : `Saldo insuficiente. Faltam ${fmt(i.custo_pontos - saldo)} Bitolinhas.`}</div>`}
    <div class="aviso" id="aviso-loja" role="status"></div>
    <button class="sec" data-fechar style="width:100%;margin-top:8px">Fechar</button>`);
  const btn = el.querySelector("#resgatar");
  btn?.addEventListener("click", async () => {
    btn.disabled = true;
    const { error } = await supabase.rpc("pedir_resgate", { p_recompensa: i.id });
    if (error) { btn.disabled = false; return aviso(el.querySelector("#aviso-loja"), "erro", erroAmigavel(error)); }
    btn.remove();
    aviso(el.querySelector("#aviso-loja"), "ok", "Resgate solicitado! As Bitolinhas foram descontadas. Acompanhe a entrega em Meus resgates, logo abaixo da loja.");
    telaLoja(main);
  });
}
