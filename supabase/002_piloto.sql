-- Marco MRS: ajustes do banco para o piloto
-- Rodar UMA vez no SQL Editor do Supabase, depois do schema.sql.
-- Pode rodar antes ou depois de criar o primeiro Admin.

-- ============ 1. Missões que se repetem ============
-- Antes cada pessoa só podia concluir uma missão uma única vez.
-- Agora cada missão tem uma frequência: unica, diaria, semanal, mensal ou livre (sem limite).
alter table public.missoes add column if not exists frequencia text not null default 'unica'
  check (frequencia in ('unica', 'diaria', 'semanal', 'mensal', 'livre'));
alter table public.missoes add column if not exists categoria text not null default 'Operacionais';
alter table public.missoes alter column criada_por drop not null;  -- nulo = criada pelo sistema (carga inicial)

alter table public.missoes_concluidas drop constraint if exists missoes_concluidas_missao_id_colaborador_id_key;
alter table public.missoes_concluidas add column if not exists periodo date;
alter table public.missoes_concluidas add column if not exists validada_em timestamptz;
alter table public.missoes_concluidas add column if not exists motivo_recusa text;
-- Uma conclusão por pessoa e período; recusadas podem ser reenviadas; "livre" não tem limite
create unique index if not exists conclusao_por_periodo
  on public.missoes_concluidas (missao_id, colaborador_id, periodo) where status <> 'recusada';

-- Admin cria missões já publicadas; Gestão e Staff criam aguardando aprovação do Admin
create or replace function public.status_inicial_missao() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.criada_por := auth.uid();
      new.status := case when public.meu_papel() = 'admin' or new.tipo = 'pre_liberada'
                         then 'publicada' else 'aguardando_aprovacao' end;
    end if;
  end if;
  return new;
end $$;

-- Data de hoje no horário de Brasília (o servidor usa UTC)
create or replace function public.hoje() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;
grant execute on function public.hoje() to authenticated;

-- ============ 2. Envio e validação de missões ============
create or replace function public.preparar_conclusao() returns trigger
language plpgsql security definer set search_path = public as $$
declare m public.missoes;
begin
  select * into m from public.missoes where id = new.missao_id;
  if m.id is null or m.status <> 'publicada' then
    raise exception 'Esta missão não está disponível.';
  end if;
  if (m.inicio is not null and public.hoje() < m.inicio) or (m.fim is not null and public.hoje() > m.fim) then
    raise exception 'Esta missão está fora do período.';
  end if;
  if m.exige_evidencia and coalesce(new.evidencia_url, '') = '' then
    raise exception 'Esta missão precisa de uma foto como evidência.';
  end if;
  new.colaborador_id := auth.uid();
  new.status := 'enviada';
  new.validada_por := null;
  new.validada_em := null;
  new.enviada_em := now();
  new.periodo := case m.frequencia
    when 'unica'   then date '2000-01-01'
    when 'diaria'  then public.hoje()
    when 'semanal' then date_trunc('week', public.hoje())::date
    when 'mensal'  then date_trunc('month', public.hoje())::date
    else null end;
  if exists (select 1 from public.missoes_concluidas c
             where c.missao_id = new.missao_id and c.colaborador_id = new.colaborador_id
               and c.periodo = new.periodo and c.status <> 'recusada') then
    raise exception 'Você já enviou esta missão neste período.';
  end if;
  return new;
end $$;
drop trigger if exists conclusao_preparar on public.missoes_concluidas;
create trigger conclusao_preparar before insert on public.missoes_concluidas
  for each row execute function public.preparar_conclusao();

-- Na validação: só muda a situação, ninguém valida a própria missão, e validada não volta atrás
create or replace function public.validar_conclusao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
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
  new.validada_por := auth.uid();
  new.validada_em := now();
  return new;
end $$;
drop trigger if exists conclusao_validar on public.missoes_concluidas;
create trigger conclusao_validar before update on public.missoes_concluidas
  for each row execute function public.validar_conclusao();

-- Bitolinhas creditadas automaticamente quando a missão é validada
create or replace function public.creditar_conclusao() returns trigger
language plpgsql security definer set search_path = public as $$
declare m public.missoes;
begin
  if new.status = 'validada' and old.status <> 'validada' then
    select * into m from public.missoes where id = new.missao_id;
    insert into public.pontos (colaborador_id, quantidade, origem, motivo, missao_id, concedido_por)
    values (new.colaborador_id, m.pontos, 'missao', 'Missão: ' || m.titulo, m.id, new.validada_por);
  end if;
  return new;
end $$;
drop trigger if exists conclusao_creditar on public.missoes_concluidas;
create trigger conclusao_creditar after update on public.missoes_concluidas
  for each row execute function public.creditar_conclusao();

-- Qualquer pessoa ativa pode enviar missões (inclusive Staff e Gestão)
drop policy if exists "colaborador envia" on public.missoes_concluidas;
create policy "colaborador envia" on public.missoes_concluidas for insert
  with check (meu_papel() is not null);

-- Pontos: o crédito de missão agora é automático; Gestão concede só valores positivos
drop policy if exists "conceder pontos" on public.pontos;
create policy "conceder pontos" on public.pontos for insert with check (
  concedido_por = auth.uid() and colaborador_id <> auth.uid() and (
    meu_papel() = 'admin'
    or (meu_papel() = 'gestao' and origem = 'boa_pratica' and quantidade > 0
        and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()))
  )
);

-- ============ 3. Loja: resgate desconta o saldo ============
alter table public.recompensas add column if not exists descricao text;
alter table public.recompensas add column if not exists categoria text not null default 'Produtos';
alter table public.recompensas add column if not exists icone text not null default '🎁';
alter table public.resgates add column if not exists atualizado_em timestamptz;
alter table public.resgates add column if not exists atualizado_por uuid references public.perfis (id);

create or replace function public.pedir_resgate(p_recompensa bigint) returns bigint
language plpgsql security definer set search_path = public as $$
declare r public.recompensas; v_saldo bigint; v_id bigint;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  perform 1 from public.perfis where id = auth.uid() for update;  -- evita dois resgates ao mesmo tempo
  select * into r from public.recompensas where id = p_recompensa and ativo for update;
  if r.id is null then raise exception 'Recompensa indisponível.'; end if;
  if r.estoque is not null and r.estoque <= 0 then raise exception 'Recompensa esgotada.'; end if;
  select coalesce(sum(quantidade), 0) into v_saldo from public.pontos where colaborador_id = auth.uid();
  if v_saldo < r.custo_pontos then raise exception 'Saldo insuficiente.'; end if;
  insert into public.resgates (colaborador_id, recompensa_id) values (auth.uid(), r.id) returning id into v_id;
  insert into public.pontos (colaborador_id, quantidade, origem, motivo)
  values (auth.uid(), -r.custo_pontos, 'resgate', 'Resgate: ' || r.nome);
  if r.estoque is not null then update public.recompensas set estoque = estoque - 1 where id = r.id; end if;
  return v_id;
end $$;
grant execute on function public.pedir_resgate(bigint) to authenticated;

-- Resgate só pela função acima (que confere o saldo)
drop policy if exists "pedir resgate" on public.resgates;

-- Admin marca como entregue ou cancela; cancelar devolve as Bitolinhas e o estoque
create or replace function public.atualizar_resgate() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.recompensas;
begin
  if new.status not in ('solicitado', 'entregue', 'cancelado') then raise exception 'Situação inválida.'; end if;
  if old.status = 'cancelado' then raise exception 'Este resgate já foi cancelado.'; end if;
  new.colaborador_id := old.colaborador_id; new.recompensa_id := old.recompensa_id; new.criado_em := old.criado_em;
  new.atualizado_em := now(); new.atualizado_por := auth.uid();
  if new.status = 'cancelado' then
    select * into r from public.recompensas where id = old.recompensa_id;
    insert into public.pontos (colaborador_id, quantidade, origem, motivo, concedido_por)
    values (old.colaborador_id, r.custo_pontos, 'resgate', 'Resgate cancelado: ' || r.nome, auth.uid());
    if r.estoque is not null then update public.recompensas set estoque = estoque + 1 where id = r.id; end if;
  end if;
  return new;
end $$;
drop trigger if exists resgate_atualizar on public.resgates;
create trigger resgate_atualizar before update on public.resgates
  for each row execute function public.atualizar_resgate();

-- ============ 4. Ranking ============
-- Soma das Bitolinhas conquistadas em missões e boas práticas (resgates não contam). Mostra só o primeiro nome e a inicial.
-- Admin vê todas as coordenações; os demais, a própria.
create or replace function public.ranking() returns table (posicao bigint, nome text, coordenacao text, pontos bigint, sou_eu boolean)
language sql stable security definer set search_path = public as $$
  select rank() over (order by coalesce(sum(pt.quantidade) filter (where pt.origem <> 'resgate'), 0) desc),
         split_part(p.nome_completo, ' ', 1) ||
           case when split_part(p.nome_completo, ' ', 2) <> ''
                then ' ' || left(split_part(p.nome_completo, ' ', array_length(string_to_array(p.nome_completo, ' '), 1)), 1) || '.'
                else '' end,
         c.nome,
         coalesce(sum(pt.quantidade) filter (where pt.origem <> 'resgate'), 0),
         p.id = auth.uid()
  from public.perfis p
  left join public.coordenacoes c on c.id = p.coordenacao_id
  left join public.pontos pt on pt.colaborador_id = p.id
  where p.situacao = 'ativo' and p.papel <> 'admin' and meu_papel() is not null
    and (meu_papel() = 'admin' or p.coordenacao_id = minha_coordenacao())
  group by p.id, p.nome_completo, c.nome
  order by 4 desc, 2
  limit 50
$$;
grant execute on function public.ranking() to authenticated;

-- ============ 5. Fotos de evidência ============
-- Pasta privada; cada pessoa grava na pasta com o próprio id.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('evidencias', 'evidencias', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "evidencia envia" on storage.objects;
create policy "evidencia envia" on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and (storage.foldername(name))[1] = auth.uid()::text
              and public.meu_papel() is not null);
drop policy if exists "evidencia ve" on storage.objects;
create policy "evidencia ve" on storage.objects for select to authenticated using (
  bucket_id = 'evidencias' and (
    (storage.foldername(name))[1] = auth.uid()::text
    or public.meu_papel() = 'admin'
    or (public.meu_papel() in ('gestao', 'staff') and exists (
          select 1 from public.perfis p
          where p.id::text = (storage.foldername(name))[1] and p.coordenacao_id = public.minha_coordenacao()))
  )
);

-- ============ 6. Carga inicial: missões e loja do protótipo ============
-- Valores de demonstração; o Admin pode editar tudo pelo painel.
insert into public.missoes (tipo, titulo, descricao, pontos, exige_evidencia, status, frequencia, categoria)
select 'manual', t, d, p, e, 'publicada', f, c from (values
  ('Participação no DDS', 'Confirme presença no Diálogo Diário de Segurança.', 20, false, 'diaria', 'Diárias'),
  ('Divulgação de segurança', 'Compartilhe uma campanha ou conteúdo de segurança.', 30, false, 'diaria', 'Diárias'),
  ('Abertura de CRP', 'Envie a evidência de abertura de um CRP.', 60, true, 'livre', 'Operacionais'),
  ('Resolução de CRP', 'Envie a evidência de resolução de um CRP.', 80, true, 'livre', 'Operacionais'),
  ('Ideia de segurança em ação', 'Cadastre uma ideia para tornar a operação mais segura.', 150, false, 'mensal', 'Operacionais'),
  ('Percepção de risco iminente', 'Registre um risco percebido antes que vire ocorrência.', 100, false, 'livre', 'Operacionais'),
  ('Cuidado mútuo', 'Registre uma atitude de cuidado com um colega.', 50, false, 'livre', 'Operacionais'),
  ('Regras pela Vida', 'Participe de uma iniciativa das Regras pela Vida.', 70, false, 'mensal', 'Operacionais')
) as v(t, d, p, e, f, c)
where not exists (select 1 from public.missoes);

insert into public.recompensas (nome, custo_pontos, categoria, icone)
select n, c, cat, i from (values
  ('Chaveiro Bitolinha', 1500, 'Acessórios', '🔑'),
  ('Boné MRS', 3500, 'Acessórios', '🧢'),
  ('Garrafa térmica', 4000, 'Produtos', '🧴'),
  ('Camiseta Marco', 6000, 'Produtos', '👕'),
  ('Mochila ferroviária', 9000, 'Produtos', '🎒'),
  ('Kit Destaque do mês', 11000, 'Destaques', '⭐'),
  ('Visita ao Centro de Controle', 15000, 'Experiências', '🚉'),
  ('Passeio de trem turístico', 22000, 'Experiências', '🚂')
) as v(n, c, cat, i)
where not exists (select 1 from public.recompensas);

-- Permissões para as colunas e funções novas
grant select, insert, update, delete on all tables in schema public to authenticated;
