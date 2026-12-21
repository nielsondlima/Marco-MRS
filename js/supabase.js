// Conexão com o Supabase. A URL e a chave publicável podem ficar no navegador;
// quem protege os dados são as regras de acesso (RLS) do banco.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

export const supabase = createClient(
  "https://xkvvskhtrywidwlhlhzq.supabase.co",
  "sb_publishable_Zjz2m_z57ddp2o1YuDjDxQ_5ojnZmsB"
);

// Versão do aviso de privacidade (privacidade.html). Ao mudar o texto do aviso, troque a versão:
// todos verão o aviso de novo no próximo acesso.
export const AVISO_VERSAO = "2026-12.2";

// Mesma regra de senha configurada no Supabase Auth
export const REGRAS_SENHA = [
  { id: "tamanho", texto: "No mínimo 8 caracteres", teste: s => s.length >= 8 },
  { id: "maiuscula", texto: "Uma letra maiúscula", teste: s => /[A-Z]/.test(s) },
  { id: "minuscula", texto: "Uma letra minúscula", teste: s => /[a-z]/.test(s) },
  { id: "numero", texto: "Um número", teste: s => /[0-9]/.test(s) },
  { id: "especial", texto: "Um caractere especial (ex.: ! @ # $ %)", teste: s => /[^A-Za-z0-9]/.test(s) },
];

export function montarRegras(lista) {
  lista.replaceChildren(...REGRAS_SENHA.map(r => {
    const li = document.createElement("li");
    li.dataset.regra = r.id;
    li.textContent = r.texto;
    return li;
  }));
}

export function atualizarRegras(lista, senha) {
  let todas = true;
  for (const r of REGRAS_SENHA) {
    const ok = r.teste(senha);
    lista.querySelector(`[data-regra="${r.id}"]`).classList.toggle("ok", ok);
    todas &&= ok;
  }
  return todas;
}

export function mostrarAviso(el, tipo, texto) {
  el.className = `aviso ${tipo}`;
  el.textContent = texto;
}
