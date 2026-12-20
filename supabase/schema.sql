-- Marco MRS: estrutura do banco (Supabase / Postgres)
-- Rodar uma vez no SQL Editor do projeto Supabase.
-- Login e senha ficam no Supabase Auth (auth.users); aqui ficam os dados do app.

-- ============ Listas ============
create table public.coordenacoes (
  id   smallint generated always as identity primary key,
  nome text not null unique
);
create table public.cargos (
  id   smallint generated always as identity primary key,
  nome text not null unique
);
insert into public.coordenacoes (nome) values
  ('Coordenação de Operações Brisamar'),
  ('Coordenação de Operações Arará');
insert into public.cargos (nome) values
  ('Manobrador'), ('Maquinista'), ('Operador de Controle Remoto');

-- ============ Perfis ============
create type public.papel as enum ('admin', 'gestao', 'staff', 'colaborador');
create type public.situacao_perfil as enum ('aguardando_liberacao', 'ativo', 'inativo');

create table public.perfis (
  id                 uuid primary key references auth.users (id) on delete cascade,
  nome_completo      text not null,
  data_nascimento    date not null,
  email              text not null unique,
  coordenacao_id     smallint references public.coordenacoes (id),
  cargo_id           smallint references public.cargos (id),
  papel              public.papel not null default 'colaborador',
  situacao           public.situacao_perfil not null default 'aguardando_liberacao',
  liberado_por       uuid references public.perfis (id),
  staff_ve_relatorio boolean not null default false,
  criado_em          timestamptz not null default now()
);

-- Cria o perfil automaticamente no autocadastro, a partir dos dados enviados pela tela.
-- O papel é sempre 'colaborador' e a situação 'aguardando_liberacao', seja qual for o envio.
create function public.criar_perfil_no_cadastro() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, nome_completo, data_nascimento, email, coordenacao_id, cargo_id)
  values (
    new.id,
    new.raw_user_meta_data ->> 'nome_completo',
    (new.raw_user_meta_data ->> 'data_nascimento')::date,
    new.email,
    (new.raw_user_meta_data ->> 'coordenacao_id')::smallint,
    (new.raw_user_meta_data ->> 'cargo_id')::smallint
  );
  return new;
end $$;
create trigger ao_cadastrar after insert on auth.users
  for each row execute function public.criar_perfil_no_cadastro();

-- Funções de apoio para as regras de acesso
create function public.meu_papel() returns public.papel
language sql stable security definer set search_path = public as $$
  select papel from public.perfis where id = auth.uid() and situacao = 'ativo'
$$;
create function public.minha_coordenacao() returns smallint
language sql stable security definer set search_path = public as $$
  select coordenacao_id from public.perfis where id = auth.uid()
$$;

-- ============ Missões ============
create type public.tipo_missao as enum ('pre_liberada', 'manual');
create type public.status_missao as enum ('aguardando_aprovacao', 'publicada', 'recusada', 'encerrada');
create type public.status_conclusao as enum ('enviada', 'validada', 'recusada');

create table public.catalogo_missoes (
  id               bigint generated always as identity primary key,
  titulo           text not null,
  descricao        text,
  pontos           int not null check (pontos > 0),
  exige_evidencia  boolean not null default false,
  dias_semana      smallint[] default '{}',   -- 1 = segunda ... 7 = domingo
  ativo            boolean not null default true,
  criado_por       uuid references public.perfis (id),
  criado_em        timestamptz not null default now()
);

create table public.missoes (
  id               bigint generated always as identity primary key,
  tipo             public.tipo_missao not null,
  catalogo_id      bigint references public.catalogo_missoes (id),
  titulo           text not null,
  descricao        text,
  pontos           int not null check (pontos > 0),
  exige_evidencia  boolean not null default false,
  coordenacao_id   smallint references public.coordenacoes (id),  -- nulo = todas
  status           public.status_missao not null,
  criada_por       uuid not null references public.perfis (id),
  aprovada_por     uuid references public.perfis (id),
  inicio           date,
  fim              date,
  criada_em        timestamptz not null default now(),
  check (tipo = 'manual' or catalogo_id is not null)
);

-- Pré-liberada nasce publicada; manual nasce aguardando aprovação do Admin.
create function public.status_inicial_missao() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.status := case when new.tipo = 'pre_liberada' then 'publicada' else 'aguardando_aprovacao' end;
    new.criada_por := auth.uid();
  end if;
  return new;
end $$;
create trigger missao_status_inicial before insert on public.missoes
  for each row execute function public.status_inicial_missao();

create table public.missoes_concluidas (
  id             bigint generated always as identity primary key,
  missao_id      bigint not null references public.missoes (id),
  colaborador_id uuid not null references public.perfis (id),
  evidencia_url  text,
  evidencia_texto text,
  status         public.status_conclusao not null default 'enviada',
  validada_por   uuid references public.perfis (id),
  enviada_em     timestamptz not null default now(),
  unique (missao_id, colaborador_id)
);

-- ============ Pontos e recompensas ============
create type public.origem_ponto as enum ('missao', 'boa_pratica', 'resgate');

create table public.pontos (
  id             bigint generated always as identity primary key,
  colaborador_id uuid not null references public.perfis (id),
  quantidade     int not null,
  origem         public.origem_ponto not null,
  motivo         text not null,
  missao_id      bigint references public.missoes (id),
  concedido_por  uuid references public.perfis (id),
  criado_em      timestamptz not null default now()
);

create table public.recompensas (
  id             bigint generated always as identity primary key,
  nome           text not null,
  custo_pontos   int not null check (custo_pontos > 0),
  estoque        int,
  ativo          boolean not null default true
);

create table public.resgates (
  id             bigint generated always as identity primary key,
  colaborador_id uuid not null references public.perfis (id),
  recompensa_id  bigint not null references public.recompensas (id),
  status         text not null default 'solicitado',
  criado_em      timestamptz not null default now()
);

create view public.saldo_pontos with (security_invoker = true) as
  select colaborador_id, sum(quantidade) as saldo from public.pontos group by colaborador_id;

-- ============ Regras de acesso (RLS) ============
alter table public.coordenacoes       enable row level security;
alter table public.cargos             enable row level security;
alter table public.perfis             enable row level security;
alter table public.catalogo_missoes   enable row level security;
alter table public.missoes            enable row level security;
alter table public.missoes_concluidas enable row level security;
alter table public.pontos             enable row level security;
alter table public.recompensas        enable row level security;
alter table public.resgates           enable row level security;

-- Listas: qualquer pessoa lê (a tela de cadastro precisa), só Admin altera
create policy "listas leitura" on public.coordenacoes for select using (true);
create policy "listas leitura" on public.cargos       for select using (true);
create policy "listas admin"   on public.coordenacoes for all using (meu_papel() = 'admin') with check (meu_papel() = 'admin');
create policy "listas admin"   on public.cargos       for all using (meu_papel() = 'admin') with check (meu_papel() = 'admin');

-- Perfis
create policy "ver o proprio perfil" on public.perfis for select using (id = auth.uid());
create policy "admin ve todos" on public.perfis for select using (meu_papel() = 'admin');
create policy "gestao e staff veem a coordenacao" on public.perfis for select
  using (meu_papel() in ('gestao', 'staff') and coordenacao_id = minha_coordenacao());
create policy "admin altera todos" on public.perfis for update
  using (meu_papel() = 'admin') with check (meu_papel() = 'admin');
-- Gestão e Staff liberam colaboradores da própria coordenação; Gestão também promove a Staff
create policy "gestao e staff liberam colaboradores" on public.perfis for update
  using (meu_papel() in ('gestao', 'staff') and coordenacao_id = minha_coordenacao() and papel in ('colaborador', 'staff'))
  with check (coordenacao_id = minha_coordenacao()
              and (papel = 'colaborador' or (papel = 'staff' and meu_papel() = 'gestao')));

-- Catálogo: todos os ativos leem, só Admin escreve
create policy "catalogo leitura" on public.catalogo_missoes for select using (meu_papel() is not null);
create policy "catalogo admin" on public.catalogo_missoes for all
  using (meu_papel() = 'admin') with check (meu_papel() = 'admin');

-- Missões
create policy "missoes leitura" on public.missoes for select using (
  meu_papel() = 'admin'
  or (meu_papel() in ('gestao', 'staff') and (coordenacao_id is null or coordenacao_id = minha_coordenacao()))
  or (meu_papel() = 'colaborador' and status = 'publicada'
      and (coordenacao_id is null or coordenacao_id = minha_coordenacao()))
);
create policy "criar missoes" on public.missoes for insert with check (
  meu_papel() = 'admin'
  or (meu_papel() in ('gestao', 'staff') and coordenacao_id = minha_coordenacao())
);
create policy "admin aprova e edita" on public.missoes for update
  using (meu_papel() = 'admin') with check (meu_papel() = 'admin');

-- Conclusões: colaborador envia; Staff (e Admin) validam
create policy "colaborador envia" on public.missoes_concluidas for insert
  with check (colaborador_id = auth.uid() and meu_papel() = 'colaborador');
create policy "ver conclusoes" on public.missoes_concluidas for select using (
  colaborador_id = auth.uid()
  or meu_papel() = 'admin'
  or (meu_papel() in ('gestao', 'staff')
      and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()))
);
create policy "staff valida" on public.missoes_concluidas for update using (
  meu_papel() = 'admin'
  or (meu_papel() = 'staff'
      and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()))
);

-- Pontos: colaborador vê o próprio extrato; Admin e Gestão concedem por boa prática;
-- Staff lança pontos de missão validada
create policy "ver pontos" on public.pontos for select using (
  colaborador_id = auth.uid()
  or meu_papel() = 'admin'
  or (meu_papel() = 'gestao'
      and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()))
  or (meu_papel() = 'staff'
      and (select staff_ve_relatorio from public.perfis where id = auth.uid())
      and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()))
);
create policy "conceder pontos" on public.pontos for insert with check (
  concedido_por = auth.uid() and (
    meu_papel() = 'admin'
    or (meu_papel() = 'gestao' and origem = 'boa_pratica'
        and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()))
    or (meu_papel() = 'staff' and origem = 'missao'
        and exists (select 1 from public.missoes_concluidas c
                    where c.missao_id = pontos.missao_id and c.colaborador_id = pontos.colaborador_id
                      and c.status = 'validada'))
  )
);

-- Recompensas e resgates
create policy "recompensas leitura" on public.recompensas for select using (meu_papel() is not null);
create policy "recompensas admin" on public.recompensas for all
  using (meu_papel() = 'admin') with check (meu_papel() = 'admin');
create policy "resgates proprios" on public.resgates for select using (colaborador_id = auth.uid() or meu_papel() = 'admin');
create policy "pedir resgate" on public.resgates for insert with check (colaborador_id = auth.uid());
create policy "admin gerencia resgates" on public.resgates for update using (meu_papel() = 'admin');

-- ============ Permissões da API ============
-- Projetos novos do Supabase não liberam as tabelas para a API sozinhos.
-- As regras de acesso (RLS) acima continuam decidindo quais linhas cada pessoa vê.
grant usage on schema public to anon, authenticated;
grant select on public.coordenacoes, public.cargos to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on function public.meu_papel(), public.minha_coordenacao() to anon, authenticated;

-- ============ Primeiros Admins ============
-- Depois que cada Admin fizer o próprio cadastro pela tela, rode (trocando o e-mail):
--   update public.perfis set papel = 'admin', situacao = 'ativo' where email = 'EMAIL_DO_ADMIN';
-- Os e-mails não ficam neste arquivo porque o repositório é público.
