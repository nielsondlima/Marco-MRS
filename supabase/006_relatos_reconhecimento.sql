-- Marco MRS: relato de quase acidente e condição insegura, e retorno e reconhecimento da gestão
-- Rodar UMA vez no SQL Editor do Supabase, depois do 005_privacidade.sql. Pode rodar de novo sem problema.
-- 1. Relatos: qualquer pessoa relata (com foto e local, e pode ficar anônima); Staff e Gestão da coordenação
--    acompanham até fechar, e cada mudança tem um retorno que a pessoa vê.
-- 2. Retorno na validação: quem valida ou recusa uma missão pode deixar um comentário para a pessoa.
-- 3. Mural de reconhecimentos da coordenação, com aplausos.

-- ============ 1. Novas regras e origem de Bitolinhas ============
alter type public.origem_ponto add value if not exists 'relato';
-- Bitolinhas para quem relata, creditadas quando Staff ou Gestão aceitam o relato (relato anônimo não ganha)
alter table public.config_automaticos add column if not exists relato_pontos int not null default 30 check (relato_pontos >= 0);

-- ============ 2. Relatos ============
create table if not exists public.relatos (
  id              bigint generated always as identity primary key,
  autor_id        uuid not null references public.perfis (id),
  coordenacao_id  smallint references public.coordenacoes (id),
  tipo            text not null check (tipo in ('quase_acidente', 'condicao_insegura')),
  risco           text not null default 'medio' check (risco in ('baixo', 'medio', 'alto')),
  local           text not null check (char_length(local) between 2 and 120),
  descricao       text not null check (char_length(descricao) between 5 and 1500),
  foto_url        text,
  anonimo         boolean not null default false,
  status          text not null default 'aberto' check (status in ('aberto', 'em_tratamento', 'concluido', 'nao_procede')),
  acao            text,                 -- o que foi feito (ou será feito) para tratar o risco
  pontos          int not null default 0,
  tratado_por     uuid references public.perfis (id),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  concluido_em    timestamptz
);
create index if not exists relatos_coord on public.relatos (coordenacao_id, status);
create index if not exists relatos_autor on public.relatos (autor_id);

-- Histórico do relato: cada mudança de situação e cada comentário (da gestão ou de quem relatou)
create table if not exists public.relato_eventos (
  id          bigint generated always as identity primary key,
  relato_id   bigint not null references public.relatos (id) on delete cascade,
  autor_id    uuid references public.perfis (id),
  status      text,                     -- nova situação (nulo = só comentário)
  comentario  text,
  criado_em   timestamptz not null default now()
);
create index if not exists relato_eventos_relato on public.relato_eventos (relato_id, criado_em);

-- Sem acesso direto às tabelas: tudo passa pelas funções abaixo, que escondem quem relatou quando o relato é anônimo
alter table public.relatos        enable row level security;
alter table public.relato_eventos enable row level security;
revoke all on public.relatos, public.relato_eventos from anon, authenticated;

-- Quem pode tratar um relato: Admin (todos) e Staff e Gestão da coordenação do relato
create or replace function public.pode_tratar_relato(p_coord smallint) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(meu_papel() = 'admin' or (meu_papel() in ('gestao', 'staff') and p_coord = minha_coordenacao()), false)
$$;

-- Lista de relatos: os meus (p_meus) ou os que eu trato
create or replace function public.relatos_lista(p_meus boolean default false) returns table (
  id bigint, tipo text, risco text, local text, descricao text, foto_url text, anonimo boolean, status text, acao text,
  pontos int, autor_nome text, sou_autor boolean, coordenacao text, tratado_por_nome text,
  criado_em timestamptz, atualizado_em timestamptz, concluido_em timestamptz, ultimo_comentario text, n_eventos bigint)
language sql stable security definer set search_path = public as $$
  select r.id, r.tipo, r.risco, r.local, r.descricao, r.foto_url, r.anonimo, r.status, r.acao, r.pontos,
         case when r.anonimo and r.autor_id <> auth.uid() then null else pa.nome_completo end,
         r.autor_id = auth.uid(), c.nome, pt.nome_completo,
         r.criado_em, r.atualizado_em, r.concluido_em,
         (select e.comentario from public.relato_eventos e
           where e.relato_id = r.id and e.comentario is not null order by e.criado_em desc, e.id desc limit 1),
         (select count(*) from public.relato_eventos e where e.relato_id = r.id)
  from public.relatos r
  join public.perfis pa on pa.id = r.autor_id
  left join public.coordenacoes c on c.id = r.coordenacao_id
  left join public.perfis pt on pt.id = r.tratado_por
  where meu_papel() is not null
    and (case when p_meus then r.autor_id = auth.uid() else public.pode_tratar_relato(r.coordenacao_id) end)
  order by (r.status in ('aberto', 'em_tratamento')) desc,
           case r.risco when 'alto' then 0 when 'medio' then 1 else 2 end, r.criado_em desc
  limit 300
$$;

-- Histórico de um relato
create or replace function public.relato_historico(p_relato bigint) returns table (
  status text, comentario text, autor_nome text, da_equipe boolean, sou_eu boolean, criado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select e.status, e.comentario,
         case when e.autor_id = r.autor_id then
                case when r.anonimo and r.autor_id <> auth.uid() then 'Quem relatou (anônimo)' else pa.nome_completo end
              else coalesce(pe.nome_completo, 'Equipe') end,
         e.autor_id is distinct from r.autor_id,
         e.autor_id = auth.uid(),
         e.criado_em
  from public.relato_eventos e
  join public.relatos r on r.id = e.relato_id
  join public.perfis pa on pa.id = r.autor_id
  left join public.perfis pe on pe.id = e.autor_id
  where e.relato_id = p_relato and meu_papel() is not null
    and (r.autor_id = auth.uid() or public.pode_tratar_relato(r.coordenacao_id))
  order by e.criado_em, e.id
$$;

-- Registrar um relato (qualquer pessoa ativa)
create or replace function public.criar_relato(p_tipo text, p_risco text, p_local text, p_descricao text,
                                               p_foto text default null, p_anonimo boolean default false) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  if p_foto is not null and p_foto !~ '^[0-9a-f-]{36}\.jpg$' then raise exception 'Foto inválida.'; end if;
  insert into public.relatos (autor_id, coordenacao_id, tipo, risco, local, descricao, foto_url, anonimo)
  values (auth.uid(), minha_coordenacao(), p_tipo, coalesce(p_risco, 'medio'), trim(p_local), trim(p_descricao),
          p_foto, coalesce(p_anonimo, false))
  returning id into v_id;
  insert into public.relato_eventos (relato_id, autor_id, status) values (v_id, auth.uid(), 'aberto');
  return v_id;
end $$;

-- Tratar o relato (Staff, Gestão e Admin): muda a situação e deixa um retorno para quem relatou.
-- Quem relatou pode comentar (p_status nulo), por exemplo para responder uma pergunta da equipe.
-- Ao aceitar o relato (em tratamento ou concluído), quem relatou ganha as Bitolinhas uma vez, se não for anônimo.
create or replace function public.atualizar_relato(p_relato bigint, p_status text default null,
                                                   p_comentario text default null, p_acao text default null) returns json
language plpgsql security definer set search_path = public as $$
declare r public.relatos; v_trata boolean; v_coment text := nullif(trim(coalesce(p_comentario, '')), '');
        v_acao text := nullif(trim(coalesce(p_acao, '')), ''); v_pts int := 0; v_cfg int;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  select * into r from public.relatos where id = p_relato for update;
  if r.id is null then raise exception 'Relato não encontrado.'; end if;
  v_trata := public.pode_tratar_relato(r.coordenacao_id);
  if not v_trata and r.autor_id <> auth.uid() then raise exception 'Você não tem permissão para este relato.'; end if;
  if char_length(coalesce(v_coment, '')) > 1000 then raise exception 'O comentário pode ter até 1.000 caracteres.'; end if;

  if p_status is null then
    if v_coment is null then raise exception 'Escreva o comentário.'; end if;
    insert into public.relato_eventos (relato_id, autor_id, comentario) values (r.id, auth.uid(), v_coment);
    update public.relatos set atualizado_em = now() where id = r.id;
    return json_build_object('pontos', 0);
  end if;

  if not v_trata then raise exception 'Só Staff, Gestão e Admin mudam a situação do relato.'; end if;
  if p_status not in ('aberto', 'em_tratamento', 'concluido', 'nao_procede') then raise exception 'Situação inválida.'; end if;
  if p_status in ('concluido', 'nao_procede') and v_coment is null then
    raise exception 'Deixe um retorno para quem relatou antes de fechar.';
  end if;
  if p_status = 'concluido' and coalesce(v_acao, r.acao) is null then
    raise exception 'Conte o que foi feito para tratar o risco.';
  end if;

  -- Bitolinhas: uma vez por relato, quando ele é aceito, e só para a operação
  if p_status in ('em_tratamento', 'concluido') and r.pontos = 0 and not r.anonimo and r.autor_id <> auth.uid()
     and exists (select 1 from public.perfis where id = r.autor_id and papel = 'colaborador') then
    select relato_pontos into v_cfg from public.config_automaticos where id = 1;
    v_pts := coalesce(v_cfg, 0);
    if v_pts > 0 then
      insert into public.pontos (colaborador_id, quantidade, origem, motivo, concedido_por)
      values (r.autor_id, v_pts, 'relato', 'Relato de segurança: ' || left(r.local, 60), auth.uid());
    end if;
  end if;

  update public.relatos
     set status = p_status, acao = coalesce(v_acao, acao), tratado_por = auth.uid(), atualizado_em = now(),
         pontos = pontos + v_pts,
         concluido_em = case when p_status in ('concluido', 'nao_procede') then now() else null end
   where id = r.id;
  insert into public.relato_eventos (relato_id, autor_id, status, comentario) values (r.id, auth.uid(), p_status, v_coment);
  return json_build_object('pontos', v_pts);
end $$;

-- Contador do painel
create or replace function public.relatos_abertos() returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.relatos r where r.status = 'aberto' and public.pode_tratar_relato(r.coordenacao_id)
$$;

-- ============ 3. Fotos dos relatos ============
-- Pasta privada separada, com nomes aleatórios: a foto não revela quem relatou.
-- Quem enviou vê a própria foto; Staff e Gestão veem a foto dos relatos que tratam.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('relatos', 'relatos', false, 10485760, array['image/jpeg'])
on conflict (id) do nothing;

create or replace function public.pode_ver_foto_relato(p_nome text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.relatos r where r.foto_url = p_nome
                 and (r.autor_id = auth.uid() or public.pode_tratar_relato(r.coordenacao_id)))
$$;

drop policy if exists "relato foto envia" on storage.objects;
create policy "relato foto envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'relatos' and public.meu_papel() is not null and name ~ '^[0-9a-f-]{36}\.jpg$');
drop policy if exists "relato foto ve" on storage.objects;
create policy "relato foto ve" on storage.objects for select to authenticated
  using (bucket_id = 'relatos' and (owner_id = auth.uid()::text or public.pode_ver_foto_relato(name)));
drop policy if exists "relato foto apaga" on storage.objects;
create policy "relato foto apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'relatos' and public.meu_papel() = 'admin');

-- Prazo de guarda (Admin): fotos de relatos fechados há mais de p_dias, ou as de uma pessoa (exclusão de dados)
create or replace function public.fotos_relatos_para_apagar(p_dias int default 90, p_perfil uuid default null)
returns table (id bigint, foto_url text)
language plpgsql stable security definer set search_path = public as $$
begin
  if meu_papel() is distinct from 'admin' then raise exception 'Só o Admin pode apagar fotos.'; end if;
  return query select r.id, r.foto_url from public.relatos r
   where r.foto_url is not null
     and (case when p_perfil is not null then r.autor_id = p_perfil
               else r.status in ('concluido', 'nao_procede') and r.concluido_em < now() - make_interval(days => p_dias) end);
end $$;

create or replace function public.limpar_fotos_relatos(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if meu_papel() is distinct from 'admin' then raise exception 'Só o Admin pode apagar fotos.'; end if;
  update public.relatos set foto_url = null where id = any(p_ids) and foto_url is not null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ============ 4. Retorno na validação de missões ============
alter table public.missoes_concluidas add column if not exists comentario text;  -- retorno de quem avaliou (a pessoa vê)

create or replace function public.validar_conclusao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('marco.limpeza', true) = 'sim' then
    -- Só apaga a evidência; o resto continua igual
    new := old;
    new.evidencia_url := null;
    if current_setting('marco.limpeza_texto', true) = 'sim' then
      new.evidencia_texto := null; new.comentario := null; new.motivo_recusa := null;
    end if;
    return new;
  end if;
  if old.status <> 'enviada' then
    raise exception 'Esta missão já foi avaliada.';
  end if;
  if new.status not in ('validada', 'recusada') then
    raise exception 'Situação inválida.';
  end if;
  if old.colaborador_id = auth.uid() then
    raise exception 'Você não pode avaliar a sua própria missão.';
  end if;
  new.id := old.id; new.missao_id := old.missao_id; new.colaborador_id := old.colaborador_id;
  new.evidencia_url := old.evidencia_url; new.evidencia_texto := old.evidencia_texto;
  new.enviada_em := old.enviada_em; new.periodo := old.periodo;
  new.comentario := left(nullif(trim(coalesce(new.comentario, '')), ''), 500);
  new.validada_por := auth.uid();
  new.validada_em := now();
  return new;
end $$;

-- ============ 5. Mural de reconhecimentos ============
create table if not exists public.reconhecimentos (
  id              bigint generated always as identity primary key,
  colaborador_id  uuid not null references public.perfis (id),
  coordenacao_id  smallint references public.coordenacoes (id),
  origem          text not null check (origem in ('missao', 'boa_pratica', 'relato')),
  ref_id          bigint not null,
  texto           text not null check (char_length(texto) between 3 and 280),
  criado_por      uuid references public.perfis (id),
  criado_em       timestamptz not null default now(),
  unique (origem, ref_id)
);
create table if not exists public.reconhecimento_aplausos (
  reconhecimento_id bigint not null references public.reconhecimentos (id) on delete cascade,
  perfil_id         uuid not null references public.perfis (id) on delete cascade,
  criado_em         timestamptz not null default now(),
  primary key (reconhecimento_id, perfil_id)
);
alter table public.reconhecimentos         enable row level security;
alter table public.reconhecimento_aplausos enable row level security;
revoke all on public.reconhecimentos, public.reconhecimento_aplausos from anon, authenticated;

-- Nome curto (primeiro nome e inicial do último sobrenome), igual ao ranking
create or replace function public.nome_curto(p text) returns text
language sql immutable as $$
  select split_part(p, ' ', 1) ||
         case when split_part(p, ' ', 2) <> ''
              then ' ' || left(split_part(p, ' ', array_length(string_to_array(p, ' '), 1)), 1) || '.' else '' end
$$;

-- Publicar no mural. Só quem validou a missão, quem deu a boa prática ou quem tratou o relato (não anônimo).
create or replace function public.reconhecer(p_origem text, p_ref bigint, p_texto text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_pessoa uuid; v_id bigint; v_texto text := trim(coalesce(p_texto, ''));
begin
  if meu_papel() not in ('admin', 'gestao', 'staff') then raise exception 'Só Staff, Gestão e Admin reconhecem no mural.'; end if;
  if char_length(v_texto) < 3 then raise exception 'Escreva a mensagem do reconhecimento.'; end if;
  if p_origem = 'missao' then
    select c.colaborador_id into v_pessoa from public.missoes_concluidas c
     where c.id = p_ref and c.status = 'validada' and c.validada_por = auth.uid();
  elsif p_origem = 'boa_pratica' then
    select p.colaborador_id into v_pessoa from public.pontos p
     where p.id = p_ref and p.origem = 'boa_pratica' and p.concedido_por = auth.uid();
  elsif p_origem = 'relato' then
    select r.autor_id into v_pessoa from public.relatos r
     where r.id = p_ref and not r.anonimo and r.status in ('em_tratamento', 'concluido')
       and r.autor_id <> auth.uid() and public.pode_tratar_relato(r.coordenacao_id);
  end if;
  if v_pessoa is null then raise exception 'Não dá para reconhecer este item no mural.'; end if;
  insert into public.reconhecimentos (colaborador_id, coordenacao_id, origem, ref_id, texto, criado_por)
  values (v_pessoa, (select coordenacao_id from public.perfis where id = v_pessoa), p_origem, p_ref, left(v_texto, 280), auth.uid())
  on conflict (origem, ref_id) do update set texto = excluded.texto
  returning id into v_id;
  return v_id;
end $$;

-- Mural da coordenação (Admin vê todas)
create or replace function public.mural(p_limite int default 20) returns table (
  id bigint, nome text, coordenacao text, origem text, texto text, por text, criado_em timestamptz,
  aplausos bigint, aplaudi boolean, sou_eu boolean, posso_remover boolean)
language sql stable security definer set search_path = public as $$
  select m.id, public.nome_curto(p.nome_completo), c.nome, m.origem, m.texto, public.nome_curto(pc.nome_completo), m.criado_em,
         (select count(*) from public.reconhecimento_aplausos a where a.reconhecimento_id = m.id),
         exists (select 1 from public.reconhecimento_aplausos a where a.reconhecimento_id = m.id and a.perfil_id = auth.uid()),
         m.colaborador_id = auth.uid(),
         meu_papel() = 'admin' or m.criado_por = auth.uid()
  from public.reconhecimentos m
  join public.perfis p on p.id = m.colaborador_id
  left join public.perfis pc on pc.id = m.criado_por
  left join public.coordenacoes c on c.id = m.coordenacao_id
  where meu_papel() is not null and p.situacao = 'ativo'
    and (meu_papel() = 'admin' or m.coordenacao_id = minha_coordenacao())
  order by m.criado_em desc
  limit least(greatest(coalesce(p_limite, 20), 1), 100)
$$;

-- Aplaudir (ou tirar o aplauso)
create or replace function public.aplaudir(p_reconhecimento bigint) returns json
language plpgsql security definer set search_path = public as $$
declare v_on boolean;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  if not exists (select 1 from public.reconhecimentos m where m.id = p_reconhecimento
                 and (meu_papel() = 'admin' or m.coordenacao_id = minha_coordenacao())) then
    raise exception 'Reconhecimento não encontrado.';
  end if;
  delete from public.reconhecimento_aplausos where reconhecimento_id = p_reconhecimento and perfil_id = auth.uid();
  v_on := not found;
  if v_on then insert into public.reconhecimento_aplausos (reconhecimento_id, perfil_id) values (p_reconhecimento, auth.uid()); end if;
  return json_build_object('aplaudi', v_on,
    'aplausos', (select count(*) from public.reconhecimento_aplausos where reconhecimento_id = p_reconhecimento));
end $$;

create or replace function public.remover_reconhecimento(p_reconhecimento bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.reconhecimentos where id = p_reconhecimento and (meu_papel() = 'admin' or criado_por = auth.uid());
  if not found then raise exception 'Você não pode remover este reconhecimento.'; end if;
end $$;

-- ============ 6. Exclusão de dados (LGPD): inclui relatos e reconhecimentos ============
-- O relato continua no histórico de segurança da coordenação, sem a foto e sem os comentários da pessoa.
create or replace function public.excluir_dados_pessoais(p_perfil uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_email text := p_perfil::text || '@excluido.invalid';
begin
  if meu_papel() is distinct from 'admin' then raise exception 'Só o Admin pode excluir dados.'; end if;
  if p_perfil = auth.uid() then raise exception 'Peça a outro Admin para excluir os seus dados.'; end if;

  update public.perfis
     set nome_completo = 'Cadastro excluído', email = v_email, data_nascimento = null,
         situacao = 'inativo', staff_ve_relatorio = false
   where id = p_perfil;
  if not found then raise exception 'Cadastro não encontrado.'; end if;

  perform set_config('marco.limpeza', 'sim', true);
  perform set_config('marco.limpeza_texto', 'sim', true);
  update public.missoes_concluidas set evidencia_url = null where colaborador_id = p_perfil;
  update public.solicitacoes_privacidade set mensagem = null where perfil_id = p_perfil;
  perform set_config('marco.limpeza', '', true);
  perform set_config('marco.limpeza_texto', '', true);

  update public.relatos set foto_url = null where autor_id = p_perfil;
  update public.relato_eventos set comentario = null where autor_id = p_perfil;
  delete from public.reconhecimentos where colaborador_id = p_perfil;
  delete from public.reconhecimento_aplausos where perfil_id = p_perfil;

  -- Login: troca o e-mail, apaga a senha e as sessões e bloqueia
  update auth.users
     set email = v_email, encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
         phone = null, banned_until = 'infinity'
   where id = p_perfil;
  delete from auth.identities where user_id = p_perfil;
  delete from auth.sessions where user_id = p_perfil;
end $$;

-- ============ 7. Permissões ============
revoke execute on function public.pode_tratar_relato(smallint), public.relatos_lista(boolean), public.relato_historico(bigint),
  public.criar_relato(text, text, text, text, text, boolean), public.atualizar_relato(bigint, text, text, text),
  public.relatos_abertos(), public.pode_ver_foto_relato(text), public.fotos_relatos_para_apagar(int, uuid),
  public.limpar_fotos_relatos(bigint[]), public.reconhecer(text, bigint, text), public.mural(int),
  public.aplaudir(bigint), public.remover_reconhecimento(bigint), public.excluir_dados_pessoais(uuid) from public, anon;
grant execute on function public.pode_tratar_relato(smallint), public.relatos_lista(boolean), public.relato_historico(bigint),
  public.criar_relato(text, text, text, text, text, boolean), public.atualizar_relato(bigint, text, text, text),
  public.relatos_abertos(), public.pode_ver_foto_relato(text), public.fotos_relatos_para_apagar(int, uuid),
  public.limpar_fotos_relatos(bigint[]), public.reconhecer(text, bigint, text), public.mural(int),
  public.aplaudir(bigint), public.remover_reconhecimento(bigint), public.excluir_dados_pessoais(uuid) to authenticated;
grant usage, select on all sequences in schema public to authenticated;
