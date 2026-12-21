-- Marco MRS: quem é promovido a Staff, Gestão ou Admin deixa de ter cargo
-- e deixa de contar junto com os colaboradores (ranking).
-- Rodar UMA vez no SQL Editor do Supabase, depois do 002_piloto.sql. Pode rodar de novo sem problema.

-- Ao promover (ou cadastrar já com outro perfil), o cargo é apagado automaticamente
create or replace function public.limpar_cargo_equipe() returns trigger
language plpgsql as $$
begin
  if new.papel <> 'colaborador' then
    new.cargo_id := null;
  end if;
  return new;
end $$;
drop trigger if exists perfil_limpar_cargo on public.perfis;
create trigger perfil_limpar_cargo before insert or update on public.perfis
  for each row execute function public.limpar_cargo_equipe();

-- Quem já foi promovido antes desta mudança
update public.perfis set cargo_id = null where papel <> 'colaborador' and cargo_id is not null;

-- Ranking: só colaboradores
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
  where p.situacao = 'ativo' and p.papel = 'colaborador' and meu_papel() is not null
    and (meu_papel() = 'admin' or p.coordenacao_id = minha_coordenacao())
  group by p.id, p.nome_completo, c.nome
  order by 4 desc, 2
  limit 50
$$;
