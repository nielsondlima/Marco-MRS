-- Marco MRS: Bitolinhas automáticas (check-in diário, quiz de segurança e jogo)
-- Rodar UMA vez no SQL Editor do Supabase, depois do 003_cargo_equipe.sql. Pode rodar de novo sem problema.
-- Nada disso precisa de aprovação: o banco confere as regras e credita na hora,
-- sempre respeitando um teto diário de Bitolinhas automáticas (as missões validadas continuam valendo mais).

-- ============ 1. Novas origens de Bitolinhas ============
alter type public.origem_ponto add value if not exists 'checkin';
alter type public.origem_ponto add value if not exists 'quiz';
alter type public.origem_ponto add value if not exists 'jogo';

-- ============ 2. Regras (o Admin muda pelo painel) ============
create table if not exists public.config_automaticos (
  id                  smallint primary key default 1 check (id = 1),
  teto_diario         int not null default 50 check (teto_diario >= 0),   -- máximo de Bitolinhas automáticas por dia
  checkin_pontos      int not null default 5  check (checkin_pontos >= 0),
  bonus_sequencia     int not null default 20 check (bonus_sequencia >= 0), -- a cada 7 dias seguidos de check-in
  quiz_perguntas_dia  int not null default 3  check (quiz_perguntas_dia between 1 and 10),
  quiz_pontos_acerto  int not null default 5  check (quiz_pontos_acerto >= 0),
  jogo_pontos_max     int not null default 20 check (jogo_pontos_max >= 0),  -- 1ª partida do dia, proporcional aos acertos
  atualizado_em       timestamptz not null default now()
);
insert into public.config_automaticos (id) values (1) on conflict (id) do nothing;

-- ============ 3. Tabelas ============
create table if not exists public.checkins (
  colaborador_id uuid not null references public.perfis (id) on delete cascade,
  dia            date not null,
  sequencia      int not null,
  pontos         int not null default 0,
  criado_em      timestamptz not null default now(),
  primary key (colaborador_id, dia)
);

create table if not exists public.quiz_perguntas (
  id           bigint generated always as identity primary key,
  pergunta     text not null,
  alternativas text[] not null check (array_length(alternativas, 1) between 2 and 5),
  correta      smallint not null,                 -- posição da alternativa certa, começando em 0
  explicacao   text,
  tema         text not null default 'Segurança',
  ativo        boolean not null default true,
  criado_por   uuid references public.perfis (id),
  criado_em    timestamptz not null default now(),
  atualizado_em timestamptz,
  check (correta >= 0 and correta < array_length(alternativas, 1))
);

create table if not exists public.quiz_respostas (
  id             bigint generated always as identity primary key,
  colaborador_id uuid not null references public.perfis (id) on delete cascade,
  pergunta_id    bigint not null references public.quiz_perguntas (id) on delete cascade,
  dia            date not null,
  resposta       smallint not null,
  acertou        boolean not null,
  pontos         int not null default 0,
  criado_em      timestamptz not null default now(),
  unique (colaborador_id, pergunta_id, dia)
);

create table if not exists public.jogo_partidas (
  id             bigint generated always as identity primary key,
  colaborador_id uuid not null references public.perfis (id) on delete cascade,
  jogo           text not null,
  dia            date not null,
  acertos        int not null,
  total          int not null,
  pontos         int not null default 0,
  criado_em      timestamptz not null default now()
);
create index if not exists jogo_partidas_dia on public.jogo_partidas (colaborador_id, dia);

-- ============ 4. Regras de acesso ============
alter table public.config_automaticos enable row level security;
alter table public.checkins           enable row level security;
alter table public.quiz_perguntas     enable row level security;
alter table public.quiz_respostas     enable row level security;
alter table public.jogo_partidas      enable row level security;

drop policy if exists "config leitura" on public.config_automaticos;
create policy "config leitura" on public.config_automaticos for select using (meu_papel() is not null);
drop policy if exists "config admin" on public.config_automaticos;
create policy "config admin" on public.config_automaticos for update
  using (meu_papel() = 'admin') with check (meu_papel() = 'admin');

-- Check-ins, respostas e partidas: cada pessoa vê os seus; Admin, Gestão e Staff veem a coordenação.
-- Gravar só pelas funções abaixo (que conferem as regras e creditam).
drop policy if exists "ver checkins" on public.checkins;
create policy "ver checkins" on public.checkins for select using (
  colaborador_id = auth.uid() or meu_papel() = 'admin'
  or (meu_papel() in ('gestao', 'staff') and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao())));
drop policy if exists "ver respostas" on public.quiz_respostas;
create policy "ver respostas" on public.quiz_respostas for select using (
  colaborador_id = auth.uid() or meu_papel() = 'admin'
  or (meu_papel() in ('gestao', 'staff') and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao())));
drop policy if exists "ver partidas" on public.jogo_partidas;
create policy "ver partidas" on public.jogo_partidas for select using (
  colaborador_id = auth.uid() or meu_papel() = 'admin'
  or (meu_papel() in ('gestao', 'staff') and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao())));

-- Perguntas do quiz: Staff, Gestão e Admin criam e editam. O colaborador recebe as perguntas
-- pela função quiz_do_dia(), que não mostra a resposta certa antes de ele responder.
drop policy if exists "quiz equipe" on public.quiz_perguntas;
create policy "quiz equipe" on public.quiz_perguntas for all
  using (meu_papel() in ('admin', 'gestao', 'staff'))
  with check (meu_papel() in ('admin', 'gestao', 'staff'));

create or replace function public.quiz_autor() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then new.criado_por := auth.uid(); new.criado_em := now();
  else new.criado_por := old.criado_por; new.criado_em := old.criado_em; new.atualizado_em := now(); end if;
  return new;
end $$;
drop trigger if exists quiz_autor on public.quiz_perguntas;
create trigger quiz_autor before insert or update on public.quiz_perguntas
  for each row execute function public.quiz_autor();

-- ============ 5. Crédito com teto diário ============
-- Credita até o teto do dia e devolve quanto foi creditado de fato.
create or replace function public.creditar_automatico(p_qtd int, p_origem text, p_motivo text) returns int
language plpgsql security definer set search_path = public as $$
declare v_teto int; v_hoje int; v_cred int;
begin
  if p_qtd <= 0 then return 0; end if;
  perform 1 from public.perfis where id = auth.uid() for update;  -- evita dois créditos ao mesmo tempo
  select teto_diario into v_teto from public.config_automaticos where id = 1;
  select coalesce(sum(quantidade), 0) into v_hoje from public.pontos
   where colaborador_id = auth.uid() and origem::text in ('checkin', 'quiz', 'jogo')
     and (criado_em at time zone 'America/Sao_Paulo')::date = public.hoje();
  v_cred := greatest(0, least(p_qtd, coalesce(v_teto, 0) - v_hoje));
  if v_cred > 0 then
    insert into public.pontos (colaborador_id, quantidade, origem, motivo)
    values (auth.uid(), v_cred, p_origem::public.origem_ponto, p_motivo);
  end if;
  return v_cred;
end $$;
revoke execute on function public.creditar_automatico(int, text, text) from public, anon, authenticated;

-- Resumo do dia para a tela inicial
create or replace function public.meu_dia() returns json
language plpgsql stable security definer set search_path = public as $$
declare c public.config_automaticos; v_seq int; v_auto int; v_quiz int; v_jogo boolean; v_hoje_ck boolean; v_semana json;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  select * into c from public.config_automaticos where id = 1;
  select exists (select 1 from public.checkins where colaborador_id = auth.uid() and dia = public.hoje()) into v_hoje_ck;
  select sequencia into v_seq from public.checkins
   where colaborador_id = auth.uid() and dia in (public.hoje(), public.hoje() - 1) order by dia desc limit 1;
  select coalesce(sum(quantidade), 0) into v_auto from public.pontos
   where colaborador_id = auth.uid() and origem::text in ('checkin', 'quiz', 'jogo')
     and (criado_em at time zone 'America/Sao_Paulo')::date = public.hoje();
  select count(*) into v_quiz from public.quiz_respostas where colaborador_id = auth.uid() and dia = public.hoje();
  select exists (select 1 from public.jogo_partidas where colaborador_id = auth.uid() and dia = public.hoje()) into v_jogo;
  select coalesce(json_agg(d.dia order by d.dia), '[]') into v_semana from public.checkins d
   where d.colaborador_id = auth.uid() and d.dia > public.hoje() - 7;
  return json_build_object(
    'checkin_hoje', v_hoje_ck, 'sequencia', coalesce(v_seq, 0), 'dias_checkin', v_semana,
    'auto_hoje', v_auto, 'teto', c.teto_diario,
    'quiz_respondidas', v_quiz, 'quiz_total', least(c.quiz_perguntas_dia, (select count(*) from public.quiz_perguntas where ativo)),
    'jogo_hoje', v_jogo,
    'checkin_pontos', c.checkin_pontos, 'bonus_sequencia', c.bonus_sequencia,
    'quiz_pontos_acerto', c.quiz_pontos_acerto, 'jogo_pontos_max', c.jogo_pontos_max);
end $$;

-- ============ 6. Check-in diário ============
create or replace function public.fazer_checkin() returns json
language plpgsql security definer set search_path = public as $$
declare c public.config_automaticos; v_seq int; v_qtd int; v_cred int; v_bonus boolean;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  perform 1 from public.perfis where id = auth.uid() for update;
  if exists (select 1 from public.checkins where colaborador_id = auth.uid() and dia = public.hoje()) then
    raise exception 'Você já fez o check-in hoje. Volte amanhã!';
  end if;
  select * into c from public.config_automaticos where id = 1;
  select coalesce((select sequencia from public.checkins where colaborador_id = auth.uid() and dia = public.hoje() - 1), 0) + 1 into v_seq;
  v_bonus := v_seq % 7 = 0;
  v_qtd := c.checkin_pontos + case when v_bonus then c.bonus_sequencia else 0 end;
  v_cred := public.creditar_automatico(v_qtd, 'checkin',
    case when v_bonus then 'Check-in diário + bônus de ' || v_seq || ' dias seguidos' else 'Check-in diário' end);
  insert into public.checkins (colaborador_id, dia, sequencia, pontos) values (auth.uid(), public.hoje(), v_seq, v_cred);
  return json_build_object('sequencia', v_seq, 'pontos', v_cred, 'bonus', v_bonus, 'teto_atingido', v_cred < v_qtd);
end $$;

-- ============ 7. Quiz do dia ============
-- Cada pessoa recebe as suas perguntas do dia (sorteio fixo por pessoa e dia), evitando as que ela respondeu nos últimos 30 dias.
create or replace function public.quiz_do_dia() returns table (
  id bigint, pergunta text, alternativas text[], tema text,
  resposta smallint, acertou boolean, correta smallint, explicacao text)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare n int;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  select quiz_perguntas_dia into n from public.config_automaticos where config_automaticos.id = 1;
  return query
  with hoje as (select r.pergunta_id, r.resposta, r.acertou, r.criado_em from public.quiz_respostas r
                where r.colaborador_id = auth.uid() and r.dia = public.hoje()),
  recentes as (select distinct r.pergunta_id from public.quiz_respostas r
               where r.colaborador_id = auth.uid() and r.dia between public.hoje() - 30 and public.hoje() - 1),
  sorteadas as (select q.id from public.quiz_perguntas q
                where q.ativo and q.id not in (select pergunta_id from hoje)
                order by (q.id in (select pergunta_id from recentes)), md5(auth.uid()::text || public.hoje()::text || q.id::text)
                limit greatest(0, n - (select count(*) from hoje)))
  select q.id, q.pergunta, q.alternativas, q.tema, h.resposta, h.acertou,
         case when h.pergunta_id is not null then q.correta end,
         case when h.pergunta_id is not null then q.explicacao end
  from public.quiz_perguntas q
  left join hoje h on h.pergunta_id = q.id
  where q.id in (select pergunta_id from hoje) or q.id in (select sorteadas.id from sorteadas)
  order by h.criado_em nulls last, md5(auth.uid()::text || public.hoje()::text || q.id::text);
end $$;

create or replace function public.responder_quiz(p_pergunta bigint, p_resposta smallint) returns json
language plpgsql security definer set search_path = public as $$
declare c public.config_automaticos; q public.quiz_perguntas; v_ok boolean; v_cred int := 0;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  perform 1 from public.perfis where id = auth.uid() for update;
  select * into c from public.config_automaticos where id = 1;
  if not exists (select 1 from public.quiz_do_dia() d where d.id = p_pergunta and d.resposta is null) then
    raise exception 'Esta pergunta não está no seu quiz de hoje ou já foi respondida.';
  end if;
  select * into q from public.quiz_perguntas where id = p_pergunta;
  v_ok := p_resposta = q.correta;
  if v_ok then
    v_cred := public.creditar_automatico(c.quiz_pontos_acerto, 'quiz', 'Quiz de segurança: acerto');
  end if;
  insert into public.quiz_respostas (colaborador_id, pergunta_id, dia, resposta, acertou, pontos)
  values (auth.uid(), p_pergunta, public.hoje(), p_resposta, v_ok, v_cred);
  return json_build_object('acertou', v_ok, 'correta', q.correta, 'explicacao', q.explicacao, 'pontos', v_cred,
                           'teto_atingido', v_ok and v_cred < c.quiz_pontos_acerto);
end $$;

-- ============ 8. Jogo ============
-- A 1ª partida do dia vale Bitolinhas (proporcional aos acertos); as outras são treino.
create or replace function public.registrar_jogo(p_jogo text, p_acertos int, p_total int) returns json
language plpgsql security definer set search_path = public as $$
declare c public.config_automaticos; v_primeira boolean; v_qtd int := 0; v_cred int := 0;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  if p_total not between 1 and 40 or p_acertos not between 0 and p_total then raise exception 'Resultado inválido.'; end if;
  perform 1 from public.perfis where id = auth.uid() for update;
  select * into c from public.config_automaticos where id = 1;
  v_primeira := not exists (select 1 from public.jogo_partidas where colaborador_id = auth.uid() and dia = public.hoje());
  if v_primeira then
    v_qtd := round(c.jogo_pontos_max * p_acertos::numeric / p_total);
    v_cred := public.creditar_automatico(v_qtd, 'jogo', 'Jogo Olho na Via: ' || p_acertos || ' de ' || p_total);
  end if;
  insert into public.jogo_partidas (colaborador_id, jogo, dia, acertos, total, pontos)
  values (auth.uid(), left(p_jogo, 40), public.hoje(), p_acertos, p_total, v_cred);
  return json_build_object('pontos', v_cred, 'valeu', v_primeira, 'teto_atingido', v_cred < v_qtd);
end $$;

grant select, insert, update, delete on public.config_automaticos, public.checkins, public.quiz_perguntas,
  public.quiz_respostas, public.jogo_partidas to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.meu_dia(), public.fazer_checkin(), public.quiz_do_dia(),
  public.responder_quiz(bigint, smallint), public.registrar_jogo(text, int, int) to authenticated;

-- ============ 9. Perguntas iniciais do quiz ============
-- Ponto de partida: a Staff edita, desativa ou cria novas em Painel → Quiz e pontos.
-- Inclui boas práticas de ferrovias de outros países (Japão, EUA, Reino Unido, Austrália).
insert into public.quiz_perguntas (pergunta, alternativas, correta, explicacao, tema)
select p, a, c, e, t from (values
  ('Nas ferrovias do Japão, maquinistas apontam para o sinal e falam em voz alta o que estão vendo. Como se chama essa prática?',
   array['Shisa Kanko (apontar e falar)', 'Kaizen', 'Just in time', 'Poka-yoke'], 0,
   'O Shisa Kanko junta olhar, gesto e fala. Estudos no Japão mostraram que ele reduz bastante os erros de atenção em tarefas repetitivas.', 'Boas práticas do mundo'),
  ('Por que apontar e falar em voz alta ajuda a evitar erros?',
   array['Porque deixa a tarefa mais rápida', 'Porque obriga o cérebro a confirmar o que os olhos viram, quebrando o "piloto automático"', 'Porque substitui o rádio', 'Porque é exigido só em treinamento'], 1,
   'Ao envolver olhos, mão e voz, a pessoa confirma conscientemente a informação. É uma defesa contra a distração em tarefas que a gente faz todo dia.', 'Boas práticas do mundo'),
  ('Nos EUA, a "proteção de bandeira azul" (blue signal) indica o quê?',
   array['Trem liberado para partir', 'Via em manutenção leve, pode passar devagar', 'Há pessoas trabalhando no equipamento: ele não pode ser movimentado nem acoplado', 'Área de abastecimento'], 2,
   'Pela regra americana (FRA), a bandeira ou luz azul protege quem trabalha em cima, embaixo ou entre vagões. Só quem colocou a proteção pode retirá-la.', 'Boas práticas do mundo'),
  ('Ao subir ou descer de uma locomotiva ou vagão, qual é a regra dos "3 pontos de contato"?',
   array['Ter sempre duas mãos e um pé, ou dois pés e uma mão, apoiados', 'Olhar para três lados antes de descer', 'Descer de costas pulando o último degrau', 'Segurar o corrimão só com uma mão'], 0,
   'Manter 3 pontos de apoio o tempo todo evita quedas, uma das lesões mais comuns na ferrovia. Nunca desça pulando nem com o equipamento em movimento.', 'Boas práticas do mundo'),
  ('Uma frase usada em campanhas de segurança ferroviária nos EUA e Canadá (Operation Lifesaver) é "qualquer hora é hora de trem". O que ela ensina?',
   array['Que os trens sempre atrasam', 'Que você nunca deve supor que a via está livre: um trem pode vir a qualquer momento, em qualquer sentido', 'Que o horário dos trens é fixo', 'Que só é preciso atenção à noite'], 1,
   'Trens não seguem horário fixo e podem vir nos dois sentidos. Antes de cruzar ou entrar na via, pare, olhe para os dois lados e escute.', 'Boas práticas do mundo'),
  ('No Reino Unido, o sistema "Close Call" da Network Rail serve para quê?',
   array['Pedir férias', 'Registrar quase-acidentes e condições inseguras antes que virem acidentes', 'Chamar o trem de socorro', 'Avaliar fornecedores'], 1,
   'Relatar quase-acidentes é uma das práticas mais fortes de cultura de segurança. Na MRS, a percepção de risco e o CRP fazem esse papel.', 'Boas práticas do mundo'),
  ('Na Austrália, muitas empresas usam o "Take 5" antes de começar uma tarefa. O que é?',
   array['Uma pausa de 5 minutos para o café', 'Parar e pensar, olhar os riscos, avaliar, controlar e só então fazer', 'Uma equipe de 5 pessoas', 'Um checklist do trem'], 1,
   'O Take 5 é uma análise de risco rápida feita pela própria pessoa: parar, olhar, avaliar, controlar e seguir. Parecido com a percepção de risco antes da atividade.', 'Boas práticas do mundo'),
  ('No Reino Unido, trabalhar em "zona verde" na via significa o quê?',
   array['Trabalhar com a via bloqueada para a circulação de trens', 'Trabalhar com trens passando ao lado', 'Trabalhar só de dia', 'Trabalhar na área de jardinagem'], 0,
   'Sempre que possível, o trabalho na via deve ser feito com a circulação bloqueada. Trabalhar com trens circulando (zona vermelha) exige proteção extra e vigia.', 'Boas práticas do mundo'),
  ('O que fazer ao perceber uma condição de risco que pode causar um acidente?',
   array['Continuar a atividade e avisar no fim do turno', 'Parar a atividade, proteger o local e comunicar', 'Resolver sozinho sem avisar ninguém', 'Esperar alguém da gestão passar'], 1,
   'Todo mundo tem o direito e o dever de parar quando percebe um risco. Parar e comunicar salva vidas.', 'Atitude segura'),
  ('Antes de atravessar a via a pé, o que você deve fazer?',
   array['Atravessar correndo', 'Atravessar entre vagões parados', 'Parar, olhar para os dois lados, escutar e só atravessar em local permitido', 'Confiar que o maquinista vai buzinar'], 2,
   'Nunca atravesse entre vagões parados nem por baixo deles: eles podem se mover sem aviso.', 'Atitude segura'),
  ('Qual é a distância mais segura para ficar de um trem em movimento?',
   array['Qualquer distância, desde que fora do trilho', 'Afastado pelo menos o mínimo definido no procedimento, fora da área de varredura do trem', 'Encostado no vagão para ver melhor', 'Só importa à noite'], 1,
   'A carga e partes do vagão podem ultrapassar a largura do trilho. Fique sempre fora da área de varredura e respeite a distância do procedimento.', 'Atitude segura'),
  ('O EPI está danificado no início do turno. O que fazer?',
   array['Usar assim mesmo até o fim do dia', 'Trocar antes de começar a atividade', 'Trabalhar sem o EPI', 'Emprestar o de um colega que já foi embora sem avisar'], 1,
   'EPI danificado não protege. Peça a troca antes de começar.', 'EPI'),
  ('Para que serve o DDS (Diálogo Diário de Segurança)?',
   array['Para cumprir tabela', 'Para alinhar os riscos do dia e reforçar cuidados antes da atividade', 'Para avaliar o desempenho individual', 'Só para novos funcionários'], 1,
   'O DDS é o momento de falar dos riscos daquele dia e ouvir quem está na ponta.', 'Atitude segura'),
  ('Você está cansado ou com sono antes de assumir uma atividade crítica. Qual é a atitude certa?',
   array['Tomar um café e seguir sem falar nada', 'Comunicar à liderança: fadiga é um risco real', 'Pedir para um colega fazer sem avisar', 'Fazer mais rápido para terminar logo'], 1,
   'Ferrovias do mundo todo tratam a fadiga como risco de segurança. Falar sobre ela é cuidar de você e da equipe.', 'Atitude segura'),
  ('Na manobra, antes de engatar ou desengatar vagões, o que é essencial?',
   array['Comunicação clara com o maquinista e confirmação de que a composição está parada', 'Gritar bem alto', 'Agir rápido para não atrasar', 'Fazer por gestos sem confirmação'], 0,
   'Nunca entre entre vagões sem a confirmação de parada e a comunicação acertada com quem está no comando.', 'Manobra'),
  ('O que é cuidado mútuo?',
   array['Cada um cuida só de si', 'Cuidar de mim e dos colegas: alertar, ajudar e aceitar ser alertado', 'Fiscalizar para punir', 'Responsabilidade só da liderança'], 1,
   'Uma cultura forte de segurança é aquela em que todos se sentem à vontade para alertar e ser alertados.', 'Atitude segura')
) as v(p, a, c, e, t)
where not exists (select 1 from public.quiz_perguntas);
