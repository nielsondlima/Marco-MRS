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
- `supabase/002_piloto.sql`, `supabase/003_cargo_equipe.sql`, `supabase/004_pontos_automaticos.sql` e
  `supabase/005_privacidade.sql`: ajustes (rodar uma vez cada, nessa ordem).
- `privacidade.html`: aviso de privacidade (LGPD). Ao mudar o texto, troque `AVISO_VERSAO` em `js/supabase.js`.
- `js/app.js`: abertura do app e navegação; `js/colaborador.js`: início, missões, carteira e perfil;
  `js/loja.js`: loja; `js/painel.js`: painel de gestão; `js/diario.js`: check-in e quiz do dia;
  `js/jogo.js`: jogo Olho na Via.
- `PILOTO.md`: passo a passo para colocar no ar e roteiro de teste.

## Bitolinhas automáticas (sem aprovação)

- **Check-in diário:** um toque por dia, com bônus a cada 7 dias seguidos e um "compromisso do dia".
- **Quiz de segurança:** perguntas sorteadas por pessoa e por dia; a resposta certa só aparece depois de responder.
  Staff, Gestão e Admin criam e editam as perguntas em *Painel → Quiz e pontos*.
- **Jogo Olho na Via:** inspirado no Shisa Kanko (apontar e falar) das ferrovias japonesas. A 1ª partida do dia vale Bitolinhas; as outras são treino.
- **Teto diário:** a soma de check-in, quiz e jogo tem um limite por dia. O Admin ajusta os valores no mesmo painel.

## Privacidade (LGPD)

- **Aviso de privacidade** (`privacidade.html`): quais dados, para quê, quem vê, prazo de guarda e direitos.
  No cadastro a pessoa marca que leu; quem já tinha cadastro confirma no próximo acesso. O banco guarda a versão e a data.
- **Perfil → Privacidade:** a pessoa vê e baixa os próprios dados e pede correção, informação ou exclusão.
- **Painel → Privacidade (LGPD)** (Admin): responde os pedidos, exclui os dados de quem pediu (nome, e-mail, nascimento,
  textos e fotos saem; as Bitolinhas ficam sem identificação) e apaga as fotos 90 dias depois da avaliação.
- **Fotos:** a tela de envio orienta a fotografar só o local, o equipamento ou o EPI. O app redesenha a foto antes de enviar,
  o que tira a localização do GPS e os outros dados escondidos do arquivo.
