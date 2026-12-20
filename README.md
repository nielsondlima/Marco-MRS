# Marco MRS

Aplicativo para interação da gestão com os colaboradores, fortalecendo a cultura de segurança e a gestão na MRS Logística.

## Como funciona

- **Front-end:** páginas estáticas no GitHub Pages (`index.html`, `login.html`, `cadastro.html`).
- **Dados:** Supabase (login, banco e fotos de evidência). As regras de acesso ficam no banco.
- **Perfis:** Colaborador (faz missões e resgata na loja), Staff (valida missões e libera cadastros da coordenação),
  Gestão (libera cadastros, promove a Staff e reconhece boas práticas) e Admin (controla tudo: cadastros, perfis,
  missões, loja e listas).
- **Moeda:** Bitolinhas.

## Arquivos

- `supabase/schema.sql`: estrutura do banco (rodar uma vez).
- `supabase/002_piloto.sql` e `supabase/003_cargo_equipe.sql`: ajustes para o piloto (rodar uma vez cada, nessa ordem).
- `js/app.js`: abertura do app e navegação; `js/colaborador.js`: início, missões, carteira e perfil;
  `js/loja.js`: loja; `js/painel.js`: painel de gestão.
- `PILOTO.md`: passo a passo para colocar no ar e roteiro de teste.
