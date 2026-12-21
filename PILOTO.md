# Piloto do Marco: passo a passo

## 1. Preparar (uma vez, antes do piloto)

1. **Rodar os ajustes do banco.** No Supabase, abra *SQL Editor*, clique em *New query*, cole todo o conteúdo de
   `supabase/002_piloto.sql` e clique em *Run*. Deve aparecer "Success". Depois faça o mesmo com
   `supabase/003_cargo_equipe.sql`, `supabase/004_pontos_automaticos.sql` (check-in, quiz e jogo) e, por último,
   `supabase/005_privacidade.sql` (aviso de privacidade e pedidos de dados) e
   `supabase/006_relatos_reconhecimento.sql` (relatos de segurança, retorno da gestão e mural) e
   `supabase/007_entrega_resgates.sql` (entrega dos resgates pela Staff e pela Gestão) e
   `supabase/008_jogos.sql` (jogos de segurança) e
   `supabase/009_indicadores.sql` (indicadores da Gestão e tema do risco nos relatos).
   Todos podem rodar de novo sem problema.
2. **Ligar o site.** No GitHub, em *Settings → Pages*, escolha *Deploy from a branch*, branch `main`, pasta `/ (root)`, e salve.
   Em 1 ou 2 minutos o app fica em `https://nielsondlima.github.io/Marco-MRS/` (com letras maiúsculas, igual ao nome do repositório).
3. **Endereço do site no Supabase.** Em *Authentication → URL Configuration*:
   *Site URL* = `https://nielsondlima.github.io/Marco-MRS/` e, em *Redirect URLs*, adicione
   `https://nielsondlima.github.io/Marco-MRS/login.html`.
4. **Confirmação de e-mail (recomendado desligar no piloto).** O envio de e-mails padrão do Supabase só manda poucos
   e-mails por hora, e no dia do piloto muita gente vai se cadastrar ao mesmo tempo. Como a coordenação já libera cada
   cadastro no painel, dá para desligar: *Authentication → Sign In / Providers → Email → Confirm email* desligado.
5. **Primeiro Admin.** Faça o seu cadastro pelo site e rode no SQL Editor (trocando o e-mail):
   `update public.perfis set papel = 'admin', situacao = 'ativo' where email = 'SEU_EMAIL';`
6. **Coordenação da sede.** Entre no app, vá em *Painel → Coordenações e cargos* e confira se a coordenação e os cargos da
   sede do piloto estão na lista (se não, adicione antes de divulgar o cadastro).
7. **Missões e loja.** Em *Painel → Missões* e *Painel → Recompensas*, revise os textos, as Bitolinhas e os custos.
   As 8 missões e os 8 itens do protótipo já vêm cadastrados como ponto de partida.
   Atenção: no protótipo os itens custam de 1.500 a 22.000 Bitolinhas e as missões dão de 20 a 150; num piloto curto,
   ninguém chega à loja. Vale baixar os custos ou usar mais "Boa prática" para o teste.
8. **Staff e Gestão da sede.** Depois que eles se cadastrarem, libere e mude o perfil em *Painel → Cadastros → Editar perfil*,
   escolhendo a coordenação certa: Gestão e Staff só enxergam a coordenação escolhida ali.

9. **Privacidade (LGPD).** Leve ao compliance o aviso de privacidade (`privacidade.html`) e confira com eles os prazos
   de guarda (fotos: 90 dias depois da avaliação; demais dados: até 6 meses depois do fim da participação). Se mudarem,
   ajuste o texto do aviso, `PRAZO_FOTOS_DIAS` em `js/painel.js` e troque `AVISO_VERSAO` em `js/supabase.js`.
   Veja também a região do servidor em *Supabase → Project Settings → General*: se não for São Paulo (`sa-east-1`),
   avise o compliance, porque conta como transferência internacional de dados.
10. **Rotina do Admin.** Uma vez por mês, abra *Painel → Privacidade (LGPD)*: responda os pedidos (prazo de 15 dias)
   e apague as fotos que passaram do prazo.

## 2. Roteiro de teste no dia

| Quem | O que fazer | O que deve acontecer |
|---|---|---|
| Colaborador | Abrir o site no celular e criar cadastro | Mensagem "aguarde a liberação" |
| Staff ou Gestão | *Painel → Cadastros* → *Liberar acesso* | Colaborador passa a entrar no app |
| Staff ou Gestão | *Painel → Cadastros* → *Recusar* em um cadastro aguardando | Cadastro vai para *Inativo* e a pessoa não entra no app |
| Colaborador | *Missões* → "Participação no DDS" → descrição (e foto) → *Enviar* | Missão fica "Enviada para avaliação" |
| Staff | *Painel → Validar missões* → *Validar e creditar* | Bitolinhas aparecem na carteira do colaborador |
| Staff | Recusar um envio com motivo | Colaborador vê "Recusada" e o motivo, e pode reenviar |
| Colaborador | Tentar enviar o DDS de novo no mesmo dia | Aviso "Você já enviou esta missão neste período" |
| Gestão | *Painel → Boa prática* → escolher pessoa, valor e motivo | Crédito aparece na carteira da pessoa |
| Colaborador | *Loja* → escolher item → *Resgatar* | Saldo desconta e o pedido aparece em "Meus resgates" |
| Staff ou Gestão | *Painel → Entregas da loja* → *Avisar que está pronto* (onde e com quem retirar) | Colaborador vê "Pronto para retirar" e o recado em *Loja → Meus resgates* e no *Início* |
| Staff ou Gestão | *Painel → Entregas da loja* → *Registrar entrega* | Pedido fica "Entregue", com data, e some do *Início* do colaborador |
| Admin | *Painel → Entregas da loja* → *Cancelar e devolver* | Bitolinhas e estoque voltam |
| Admin | *Painel → Missões* → *Editar* / *Nova missão* / *Encerrar* | Mudança aparece na hora para os colaboradores |
| Colaborador | *Início → Fazer check-in* | +Bitolinhas na hora; tentar de novo no mesmo dia mostra "já fez o check-in" |
| Colaborador | *Início → Quiz → Responder* | Acerto credita na hora e mostra a explicação |
| Colaborador | *Início → Jogos de segurança* (Olho na Via e Rota Certa no AMV) | 1ª partida do dia de cada jogo credita; as seguintes são treino |
| Staff | *Painel → Quiz e pontos → Nova pergunta* | Pergunta entra no sorteio do quiz |
| Colaborador | *Início → Relatar agora* → tipo, local, descrição (e foto) → *Enviar relato* | Relato aparece em "Viu um risco? Relate." como *Recebido* |
| Colaborador | Enviar outro relato marcando "Não mostrar o meu nome" | Na gestão o relato aparece como *Anônimo* |
| Staff ou Gestão | *Painel → Relatos* → abrir → *Em tratamento* + retorno → *Salvar e avisar* | Quem relatou vê o retorno e ganha Bitolinhas (o anônimo não) |
| Staff ou Gestão | Fechar como *Resolvido* com a ação tomada e marcar o mural | Relato fecha e aparece no *Mural de reconhecimentos* |
| Staff | *Validar missões* → *Validar e creditar* com retorno e mural marcados | Pessoa vê o retorno em *Início* e o destaque no mural |
| Colegas | *Início → Mural* → 👏 | O número de aplausos sobe |
| Gestão | *Painel → Indicadores* → trocar o período | Adesão, relatos, riscos e tempo até fechar só da própria coordenação, sem nomes |
| Admin | *Painel → Indicadores* → escolher a coordenação | Os números mudam para a coordenação escolhida |
| Todos | *Perfil* | Nível, missões concluídas e ranking da coordenação |

## 3. O que cada perfil pode fazer

- **Colaborador:** missões, check-in, quiz, jogos, carteira, loja, perfil e ranking. Só a operação (perfil Colaborador) ganha Bitolinhas.
- **Staff:** não ganha Bitolinhas (pode conhecer o quiz e os jogos como treino); libera cadastros da coordenação, valida missões e propõe missões (o Admin aprova).
- **Gestão:** só enxerga a própria coordenação. Não ganha Bitolinhas. Painel *Minha equipe* (participação, ranking da equipe,
  quem ainda não participou, missões mais enviadas), liberar cadastros, promover a Staff, dar Bitolinhas por boa prática e propor missões.
- **Admin:** tudo, em todas as coordenações: painel *Visão geral* com filtro por coordenação, cadastros e perfis, criar/editar/publicar/encerrar missões, aprovar missões
  propostas, validar, loja e resgates, coordenações e cargos.

## 4. Ainda não tem (próximos passos)

- "Esqueci minha senha" pela tela de login.
- Notificações (aviso quando a missão é validada).
