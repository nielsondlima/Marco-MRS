-- Marco MRS: entrega dos resgates da loja pela Staff e pela Gestão da coordenação
-- Rodar UMA vez no SQL Editor do Supabase, depois do 006_relatos_reconhecimento.sql. Pode rodar de novo sem problema.
-- Fluxo: Solicitado → Pronto para retirar (opcional, com onde e com quem retirar) → Entregue.
-- Staff e Gestão veem os resgates da própria coordenação e registram a entrega; o Admin vê todos.
-- Cancelar (devolve as Bitolinhas e o estoque) continua só com o Admin.

-- ============ 1. Novos dados do resgate ============
alter table public.resgates add column if not exists observacao   text;          -- ex.: "Retirar com a Sara na sala da coordenação"
alter table public.resgates add column if not exists pronto_em    timestamptz;
alter table public.resgates add column if not exists entregue_em  timestamptz;
alter table public.resgates add column if not exists entregue_por uuid references public.perfis (id);

-- ============ 2. Quem vê e quem atualiza ============
drop policy if exists "equipe ve resgates da coordenacao" on public.resgates;
create policy "equipe ve resgates da coordenacao" on public.resgates for select using (
  meu_papel() in ('gestao', 'staff')
  and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao())
);
drop policy if exists "equipe entrega resgates" on public.resgates;
create policy "equipe entrega resgates" on public.resgates for update
  using (meu_papel() in ('gestao', 'staff')
         and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()))
  with check (meu_papel() in ('gestao', 'staff')
              and exists (select 1 from public.perfis p where p.id = colaborador_id and p.coordenacao_id = minha_coordenacao()));

-- ============ 3. Regras de cada passo ============
create or replace function public.atualizar_resgate() returns trigger
language plpgsql security definer set search_path = public as $$
declare r public.recompensas; v_admin boolean := public.meu_papel() = 'admin';
begin
  if new.status not in ('solicitado', 'pronto', 'entregue', 'cancelado') then raise exception 'Situação inválida.'; end if;
  if old.status = 'cancelado' then raise exception 'Este resgate já foi cancelado.'; end if;
  if old.status = 'entregue' and new.status <> 'entregue' and not v_admin then raise exception 'Este resgate já foi entregue.'; end if;
  if old.status = 'entregue' and new.status = 'entregue' then raise exception 'Este resgate já foi entregue.'; end if;
  if new.status = 'cancelado' and not v_admin then raise exception 'Só o Admin cancela um resgate.'; end if;
  if old.colaborador_id = auth.uid() then raise exception 'Você não pode registrar a entrega do seu próprio resgate.'; end if;

  new.id := old.id; new.colaborador_id := old.colaborador_id; new.recompensa_id := old.recompensa_id; new.criado_em := old.criado_em;
  new.observacao := left(nullif(trim(coalesce(new.observacao, '')), ''), 300);
  new.atualizado_em := now(); new.atualizado_por := auth.uid();
  new.pronto_em := case when new.status = 'pronto' and old.status <> 'pronto' then now() else old.pronto_em end;
  if new.status = 'entregue' then
    new.entregue_em := now(); new.entregue_por := auth.uid();
  else
    new.entregue_em := null; new.entregue_por := null;
  end if;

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

grant select, update on public.resgates to authenticated;
