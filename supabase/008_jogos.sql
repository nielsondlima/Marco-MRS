-- Marco MRS: três jogos de segurança (circulação, Shisa Kanko na rota de AMV e conferência de vagões)
-- Rodar UMA vez no SQL Editor do Supabase, depois do 004_pontos_automaticos.sql. Pode rodar de novo sem problema.
-- Cada jogo vale Bitolinhas na 1ª partida do dia. O teto diário de Bitolinhas automáticas continua valendo.

create or replace function public.registrar_jogo(p_jogo text, p_acertos int, p_total int) returns json
language plpgsql security definer set search_path = public as $$
declare c public.config_automaticos; v_nome text; v_primeira boolean; v_qtd int := 0; v_cred int := 0;
begin
  if meu_papel() is null then raise exception 'Acesso não liberado.'; end if;
  v_nome := case p_jogo when 'olho-na-via' then 'Olho na Via'
                        when 'rota-certa-amv' then 'Rota Certa no AMV'
                        when 'confere-vagao' then 'Confere Vagão' end;
  if v_nome is null then raise exception 'Jogo desconhecido.'; end if;
  if p_total not between 1 and 40 or p_acertos not between 0 and p_total then raise exception 'Resultado inválido.'; end if;
  perform 1 from public.perfis where id = auth.uid() for update;
  select * into c from public.config_automaticos where id = 1;
  v_primeira := not exists (select 1 from public.jogo_partidas
                            where colaborador_id = auth.uid() and dia = public.hoje() and jogo = p_jogo);
  if v_primeira then
    v_qtd := round(c.jogo_pontos_max * p_acertos::numeric / p_total);
    v_cred := public.creditar_automatico(v_qtd, 'jogo', 'Jogo ' || v_nome || ': ' || p_acertos || ' de ' || p_total);
  end if;
  insert into public.jogo_partidas (colaborador_id, jogo, dia, acertos, total, pontos)
  values (auth.uid(), p_jogo, public.hoje(), p_acertos, p_total, v_cred);
  return json_build_object('pontos', v_cred, 'valeu', v_primeira, 'teto_atingido', v_cred < v_qtd);
end $$;

-- Resumo do dia: agora diz quais jogos a pessoa já jogou hoje
create or replace function public.meu_dia() returns json
language plpgsql stable security definer set search_path = public as $$
declare c public.config_automaticos; v_seq int; v_auto int; v_quiz int; v_jogos json; v_hoje_ck boolean; v_semana json;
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
  select coalesce(json_agg(distinct j.jogo), '[]') into v_jogos from public.jogo_partidas j
   where j.colaborador_id = auth.uid() and j.dia = public.hoje();
  select coalesce(json_agg(d.dia order by d.dia), '[]') into v_semana from public.checkins d
   where d.colaborador_id = auth.uid() and d.dia > public.hoje() - 7;
  return json_build_object(
    'ganha', meu_papel() = 'colaborador',
    'checkin_hoje', v_hoje_ck, 'sequencia', coalesce(v_seq, 0), 'dias_checkin', v_semana,
    'auto_hoje', v_auto, 'teto', c.teto_diario,
    'quiz_respondidas', v_quiz, 'quiz_total', least(c.quiz_perguntas_dia, (select count(*) from public.quiz_perguntas where ativo)),
    'jogo_hoje', json_array_length(v_jogos) > 0, 'jogos_hoje', v_jogos,
    'checkin_pontos', c.checkin_pontos, 'bonus_sequencia', c.bonus_sequencia,
    'quiz_pontos_acerto', c.quiz_pontos_acerto, 'jogo_pontos_max', c.jogo_pontos_max);
end $$;

grant execute on function public.registrar_jogo(text, int, int), public.meu_dia() to authenticated;

-- Pergunta do quiz sobre o uso do Shisa Kanko na MRS
insert into public.quiz_perguntas (pergunta, alternativas, correta, explicacao, tema)
select 'Na manobra, em que momento usamos o Shisa Kanko (apontar e falar)?',
       array['Só quando o supervisor está olhando', 'Para conferir a rota de AMV manual antes de liberar o movimento', 'Apenas no fim do turno', 'Somente em AMV elétrico'],
       1,
       'Antes de liberar o movimento, aponte e fale: alavanca na linha certa e travada, agulha encostada sem fresta e linha de destino livre.',
       'Shisa Kanko'
where not exists (select 1 from public.quiz_perguntas where pergunta = 'Na manobra, em que momento usamos o Shisa Kanko (apontar e falar)?');
