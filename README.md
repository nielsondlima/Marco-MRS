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
- `supabase/002_piloto.sql`, `supabase/003_cargo_equipe.sql`, `supabase/004_pontos_automaticos.sql`,
  `supabase/005_privacidade.sql`, `supabase/006_relatos_reconhecimento.sql`, `supabase/007_entrega_resgates.sql`, `supabase/008_jogos.sql` e `supabase/009_indicadores.sql`: ajustes (rodar uma vez cada, nessa ordem).
- `privacidade.html`: aviso de privacidade (LGPD). Ao mudar o texto, troque `AVISO_VERSAO` em `js/supabase.js`.
- `js/app.js`: abertura do app e navegação; `js/colaborador.js`: início, missões, carteira e perfil;
  `js/loja.js`: loja; `js/painel.js`: painel de gestão; `js/diario.js`: check-in e quiz do dia;
  `js/jogo-circulacao.js` e `js/jogo-amv.js`: jogos (desenhos em `js/jogo-arte.js`; `js/jogo-vagoes.js` está fora do menu por enquanto); `js/relatos.js`: relatos de segurança; `js/indicadores.js`: indicadores da Gestão; `js/mural.js`: mural de reconhecimentos.
- `PILOTO.md`: passo a passo para colocar no ar e roteiro de teste.

## Bitolinhas automáticas (sem aprovação)

- **Check-in diário:** um toque por dia, com bônus a cada 7 dias seguidos e um "compromisso do dia".
- **Quiz de segurança:** perguntas sorteadas por pessoa e por dia; a resposta certa só aparece depois de responder.
  Staff, Gestão e Admin criam e editam as perguntas em *Painel → Quiz e pontos*.
- **Jogos de segurança:** *Olho na Via* (circulação de trem) e *Rota Certa no AMV* (Shisa Kanko na manobra: apontar a alavanca, a agulha
  e a linha de destino para conferir a rota do AMV manual). A 1ª partida do dia de cada jogo vale Bitolinhas; as outras são treino.
- **Teto diário:** a soma de check-in, quiz e jogo tem um limite por dia. O Admin ajusta os valores no mesmo painel.

## Relatos de segurança e reconhecimento

- **Relato de quase acidente ou condição insegura** (*Início → Viu um risco? Relate.*): qualquer pessoa relata o tipo, o local
  (escrito, sem GPS), o que viu, o risco percebido e uma foto opcional. Pode marcar "Não mostrar o meu nome".
- **Acompanhamento** (*Painel → Relatos*): Staff, Gestão (da coordenação) e Admin (todas) mudam a situação (Recebido, Em tratamento,
  Resolvido, Encerrado), registram o que foi feito e dão retorno. Quem relatou vê cada passo e pode comentar.
  Fechar exige um retorno, e "Resolvido" exige a ação tomada.
- **Bitolinhas por relato:** creditadas uma vez quando o relato é aceito (Em tratamento ou Resolvido), só para a operação.
  Relato anônimo não ganha, para que ninguém descubra quem relatou. O Admin muda o valor em *Painel → Quiz e pontos*.
- **Retorno na validação:** ao validar uma missão, a Staff pode deixar um comentário que a pessoa vê em *Início → Retorno da equipe*.
- **Mural de reconhecimentos** (*Início*): a Staff (ao validar), a Gestão (na boa prática) e quem trata um relato podem destacar a pessoa
  no mural da coordenação, com primeiro nome e inicial. Os colegas aplaudem.

## Indicadores da Gestão

- *Painel → Indicadores* (Gestão e Admin): adesão por coordenação (check-in, missões, quiz e jogos), relatos em aberto e fechados,
  riscos que mais aparecem e tempo médio até fechar, em 7, 30 ou 90 dias ou desde o início.
- A Gestão recebe só a própria coordenação; o Admin vê todas e pode filtrar. O banco confere isso e devolve só números, sem nomes.
- **Tema do risco:** quem relata pode escolher (AMV, queda, sinalização...) e quem trata o relato pode corrigir. É a base dos riscos que mais aparecem.
  A lista fica em `TEMAS` (`js/relatos.js`) e em `supabase/009_indicadores.sql`.

## Loja: entrega dos resgates

- O colaborador resgata e acompanha em *Loja → Meus resgates* (e num cartão no *Início* enquanto não receber):
  Solicitado → Pronto para retirar → Entregue, com o recado da coordenação.
- *Painel → Entregas da loja*: Staff e Gestão veem os resgates da própria coordenação, avisam quando o item está pronto
  (onde e com quem retirar) e registram a entrega. O Admin vê todas as coordenações e é o único que cancela (devolve as Bitolinhas).

## Privacidade (LGPD)

- **Aviso de privacidade** (`privacidade.html`): quais dados, para quê, quem vê, prazo de guarda e direitos.
  No cadastro a pessoa marca que leu; quem já tinha cadastro confirma no próximo acesso. O banco guarda a versão e a data.
- **Perfil → Privacidade:** a pessoa vê e baixa os próprios dados e pede correção, informação ou exclusão.
- **Painel → Privacidade (LGPD)** (Admin): responde os pedidos, exclui os dados de quem pediu (nome, e-mail, nascimento,
  textos e fotos saem; as Bitolinhas ficam sem identificação) e apaga as fotos 90 dias depois da avaliação.
- **Fotos:** a tela de envio orienta a fotografar só o local, o equipamento ou o EPI. O app redesenha a foto antes de enviar,
  o que tira a localização do GPS e os outros dados escondidos do arquivo.
