-- Marco MRS: painel de indicadores da Gestão e do Admin
-- Rodar UMA vez no SQL Editor do Supabase, depois do 008_jogos.sql. Pode rodar de novo sem problema.
-- 1. Relatos ganham um "tema do risco" (opcional), para mostrar quais riscos mais aparecem.
-- 2. Função com os indicadores: adesão por coordenação, relatos abertos e fechados, riscos e tempo até fechar.
--    Só devolve números: nenhum nome, texto ou identificador de relato sai daqui (os anônimos continuam anônimos).

-- ============ 1. Tema do risco ============
alter table public.relatos add column if not exists tema text;
alter table public.relatos drop constraint if exists relatos_tema_check;
alter table public.relatos add constraint relatos_tema_check check (tema is null or tema in (
  'circulacao', 'amv', 'manobra', 'queda', 'via', 'sinalizacao', 'equipamento', 'epi', 'comportamento', 'outro'));

-- Quem relatou escolhe o tema ao enviar; Staff, Gestão (da coordenação) e Admin podem escolher ou corrigir depois.
create or replace function public.classificar_relato(p_relato bigint, p_tema text) returns void
language plpgsql security definer set search_path = public as $$
declare r public.relatos;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  -- Confere antes de gravar: o erro da própria tabela mostraria a linha inteira, inclusive quem fez um relato anônimo
  if nullif(p_tema, '') is not null and p_tema not in (
    'circulacao', 'amv', 'manobra', 'queda', 'via', 'sinalizacao', 'equipamento', 'epi', 'comportamento', 'outro') then
    raise exception 'Tema inválido.';
  end if;
  select * into r from public.relatos where id = p_relato for update;
  if r.id is null or not (public.pode_tratar_relato(r.coordenacao_id) or (r.autor_id = auth.uid() and r.tema is null)) then
    raise exception 'Você não tem permissão para este relato.';
  end if;
  update public.relatos set tema = nullif(p_tema, '') where id = r.id;
end $$;

-- Tema de um relato, para quem relatou e para quem trata
create or replace function public.relato_tema(p_relato bigint) returns text
language sql stable security definer set search_path = public as $$
  select r.tema from public.relatos r
  where r.id = p_relato and meu_papel() is not null
    and (r.autor_id = auth.uid() or public.pode_tratar_relato(r.coordenacao_id))
$$;

-- ============ 2. Indicadores ============
-- p_dias: tamanho do período (nulo = desde o início). p_coord: só o Admin escolhe; a Gestão recebe sempre a própria.
create or replace function public.indicadores_gestao(p_dias int default 30, p_coord smallint default null) returns json
language plpgsql stable security definer set search_path = public as $$
declare v_papel public.papel := meu_papel(); v_todas boolean; v_coord smallint; v_de date; v_ant date; v_hoje date := public.hoje();
        v_adesao json; v_coords json; v_relatos json; v_temas json; v_tempo json; v_anterior json;
begin
  if v_papel is null or v_papel not in ('admin', 'gestao') then
    raise exception 'Só a Gestão e o Admin veem os indicadores.';
  end if;
  if p_dias is not null and p_dias not between 1 and 366 then raise exception 'Período inválido.'; end if;
  v_coord := case when v_papel = 'admin' then p_coord else minha_coordenacao() end;
  v_todas := v_papel = 'admin' and p_coord is null;
  if not v_todas and v_coord is null then raise exception 'Seu perfil está sem coordenação. Fale com o Admin.'; end if;
  v_de  := case when p_dias is null then date '2000-01-01' else v_hoje - p_dias + 1 end;  -- inclui hoje
  v_ant := v_de - p_dias;  -- começo do período anterior, do mesmo tamanho (nulo = sem comparação)

  -- Adesão: colaboradores ativos que fizeram pelo menos uma atividade no período
  with pessoas as (
    select p.id, p.coordenacao_id,
      (select count(*) from public.checkins k where k.colaborador_id = p.id and k.dia >= v_de) as ck,
      (select count(*) from public.missoes_concluidas m where m.colaborador_id = p.id
         and (m.enviada_em at time zone 'America/Sao_Paulo')::date >= v_de) as mi,
      (select count(*) from public.quiz_respostas z where z.colaborador_id = p.id and z.dia >= v_de) as qz,
      (select count(*) from public.jogo_partidas j where j.colaborador_id = p.id and j.dia >= v_de) as jg
    from public.perfis p
    where p.papel = 'colaborador' and p.situacao = 'ativo' and (v_todas or p.coordenacao_id = v_coord)
  ), por_coord as (
    select grouping(coordenacao_id) = 1 as total, coordenacao_id,
      count(*) as colaboradores, count(*) filter (where ck + mi + qz + jg > 0) as participaram,
      count(*) filter (where ck > 0) as checkin, count(*) filter (where mi > 0) as missao,
      count(*) filter (where qz > 0) as quiz, count(*) filter (where jg > 0) as jogo,
      coalesce(sum(ck), 0) as n_checkin, coalesce(sum(mi), 0) as n_missao,
      coalesce(sum(qz), 0) as n_quiz, coalesce(sum(jg), 0) as n_jogo
    from pessoas group by grouping sets ((coordenacao_id), ())
  ), rel as (
    select r.coordenacao_id,
      count(*) filter (where r.status in ('aberto', 'em_tratamento')) as em_aberto,
      count(*) filter (where (r.concluido_em at time zone 'America/Sao_Paulo')::date >= v_de) as fechados,
      avg(extract(epoch from r.concluido_em - r.criado_em) / 86400)
        filter (where (r.concluido_em at time zone 'America/Sao_Paulo')::date >= v_de) as dias
    from public.relatos r where v_todas or r.coordenacao_id = v_coord group by 1
  ), chaves as (  -- inclui quem estiver sem coordenação, para a soma fechar com o total
    select c.id, c.nome from public.coordenacoes c where v_todas or c.id = v_coord
    union all
    select null, 'Sem coordenação' where v_todas
      and (exists (select 1 from pessoas where coordenacao_id is null) or exists (select 1 from rel where coordenacao_id is null))
  )
  select (select row_to_json(t) from por_coord t where t.total),
         (select coalesce(json_agg(x order by x.nome), '[]') from (
            select k.nome, coalesce(a.colaboradores, 0) as colaboradores, coalesce(a.participaram, 0) as participaram,
                   coalesce(a.checkin, 0) as checkin, coalesce(a.missao, 0) as missao,
                   coalesce(a.quiz, 0) as quiz, coalesce(a.jogo, 0) as jogo,
                   coalesce(e.em_aberto, 0) as em_aberto, coalesce(e.fechados, 0) as fechados, round(e.dias::numeric, 1) as dias
            from chaves k
            left join por_coord a on not a.total and a.coordenacao_id is not distinct from k.id
            left join rel e on e.coordenacao_id is not distinct from k.id) x)
    into v_adesao, v_coords;

  -- Mesmo cálculo no período anterior, só com quem já tinha cadastro naquela época
  if v_ant is not null then
    select json_build_object('colaboradores', count(*), 'participaram', count(*) filter (where
        exists (select 1 from public.checkins k where k.colaborador_id = p.id and k.dia >= v_ant and k.dia < v_de)
        or exists (select 1 from public.missoes_concluidas m where m.colaborador_id = p.id
             and (m.enviada_em at time zone 'America/Sao_Paulo')::date >= v_ant
             and (m.enviada_em at time zone 'America/Sao_Paulo')::date < v_de)
        or exists (select 1 from public.quiz_respostas z where z.colaborador_id = p.id and z.dia >= v_ant and z.dia < v_de)
        or exists (select 1 from public.jogo_partidas j where j.colaborador_id = p.id and j.dia >= v_ant and j.dia < v_de)))
      into v_anterior
      from public.perfis p
     where p.papel = 'colaborador' and p.situacao = 'ativo' and (v_todas or p.coordenacao_id = v_coord)
       and (p.criado_em at time zone 'America/Sao_Paulo')::date < v_de;
  end if;

  -- Relatos: a situação de hoje e o que entrou e fechou no período
  with r as (
    select *, (criado_em at time zone 'America/Sao_Paulo')::date >= v_de as entrou,
              coalesce((concluido_em at time zone 'America/Sao_Paulo')::date >= v_de, false) as fechou,
              extract(epoch from concluido_em - criado_em) / 86400 as dias
    from public.relatos where v_todas or coordenacao_id = v_coord
  )
  select json_build_object(
      'aberto', count(*) filter (where status = 'aberto'),
      'em_tratamento', count(*) filter (where status = 'em_tratamento'),
      'alto_em_aberto', count(*) filter (where status in ('aberto', 'em_tratamento') and risco = 'alto'),
      'mais_antigo_dias', v_hoje - min((criado_em at time zone 'America/Sao_Paulo')::date) filter (where status in ('aberto', 'em_tratamento')),
      'recebidos', count(*) filter (where entrou),
      'quase_acidente', count(*) filter (where entrou and tipo = 'quase_acidente'),
      'condicao_insegura', count(*) filter (where entrou and tipo = 'condicao_insegura'),
      'resolvidos', count(*) filter (where fechou and status = 'concluido'),
      'encerrados', count(*) filter (where fechou and status = 'nao_procede'),
      'dias', round((avg(dias) filter (where fechou))::numeric, 1)),
    -- Riscos: relatos recebidos no período, sem os que foram encerrados por não proceder
    (select coalesce(json_agg(t order by t.n desc, t.alto desc, t.tema), '[]') from (
       select tema, count(*) as n, count(*) filter (where risco = 'alto') as alto
       from r where entrou and status <> 'nao_procede' group by tema) t),
    (select coalesce(json_agg(t), '[]') from (
       select risco, count(*) as n, round(avg(dias)::numeric, 1) as dias from r where fechou group by risco) t)
    into v_relatos, v_temas, v_tempo
    from r;

  return json_build_object('desde', case when p_dias is not null then v_de end, 'adesao', v_adesao, 'anterior', v_anterior,
                           'coordenacoes', v_coords, 'relatos', v_relatos, 'temas', v_temas, 'tempo', v_tempo);
end $$;

-- ============ Permissões ============
revoke execute on function public.classificar_relato(bigint, text), public.relato_tema(bigint),
  public.indicadores_gestao(int, smallint) from public, anon;
grant execute on function public.classificar_relato(bigint, text), public.relato_tema(bigint),
  public.indicadores_gestao(int, smallint) to authenticated;
