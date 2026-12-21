-- Marco MRS: privacidade e LGPD
-- Rodar UMA vez no SQL Editor do Supabase, depois do 004_pontos_automaticos.sql. Pode rodar de novo sem problema.
-- 1. Registra quem leu o aviso de privacidade (versão e data).
-- 2. Pedidos de acesso, correção e exclusão de dados feitos pelo próprio app.
-- 3. Exclusão (anonimização) dos dados de uma pessoa, feita pelo Admin.
-- 4. Limpeza das fotos de evidência depois do prazo de guarda.

-- ============ 1. Ciência do aviso de privacidade ============
alter table public.perfis add column if not exists aviso_privacidade_versao text;
alter table public.perfis add column if not exists aviso_privacidade_em timestamptz;
-- A data de nascimento some quando os dados de alguém são excluídos
alter table public.perfis alter column data_nascimento drop not null;

-- O cadastro passa a gravar a versão do aviso que a pessoa marcou como lida
create or replace function public.criar_perfil_no_cadastro() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_aviso text := nullif(new.raw_user_meta_data ->> 'aviso_privacidade_versao', '');
begin
  insert into public.perfis (id, nome_completo, data_nascimento, email, coordenacao_id, cargo_id,
                             aviso_privacidade_versao, aviso_privacidade_em)
  values (
    new.id,
    new.raw_user_meta_data ->> 'nome_completo',
    (new.raw_user_meta_data ->> 'data_nascimento')::date,
    new.email,
    (new.raw_user_meta_data ->> 'coordenacao_id')::smallint,
    (new.raw_user_meta_data ->> 'cargo_id')::smallint,
    v_aviso,
    case when v_aviso is not null then now() end
  );
  return new;
end $$;

-- Ninguém altera a própria ciência por fora da função acima (o Admin também não)
create or replace function public.proteger_aviso_privacidade() returns trigger
language plpgsql as $$
begin
  if current_setting('marco.registro_aviso', true) is distinct from 'sim' then
    new.aviso_privacidade_versao := old.aviso_privacidade_versao;
    new.aviso_privacidade_em := old.aviso_privacidade_em;
  end if;
  return new;
end $$;
drop trigger if exists perfil_proteger_aviso on public.perfis;
create trigger perfil_proteger_aviso before update on public.perfis
  for each row execute function public.proteger_aviso_privacidade();

-- Quem já tinha cadastro confirma a leitura no próximo acesso
create or replace function public.registrar_aviso_privacidade(p_versao text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or coalesce(p_versao, '') = '' then raise exception 'Versão do aviso inválida.'; end if;
  perform set_config('marco.registro_aviso', 'sim', true);
  update public.perfis set aviso_privacidade_versao = p_versao, aviso_privacidade_em = now() where id = auth.uid();
  perform set_config('marco.registro_aviso', '', true);
end $$;
grant execute on function public.registrar_aviso_privacidade(text) to authenticated;

-- ============ 2. Pedidos sobre os dados (direitos do titular) ============
create table if not exists public.solicitacoes_privacidade (
  id            bigint generated always as identity primary key,
  perfil_id     uuid not null references public.perfis (id),
  tipo          text not null check (tipo in ('acesso', 'correcao', 'exclusao')),
  mensagem      text,
  status        text not null default 'aberta' check (status in ('aberta', 'concluida')),
  resposta      text,
  criado_em     timestamptz not null default now(),
  concluida_em  timestamptz,
  concluida_por uuid references public.perfis (id)
);
alter table public.solicitacoes_privacidade enable row level security;

-- Qualquer pessoa com login (mesmo aguardando liberação ou inativa) pode pedir e acompanhar os próprios pedidos
drop policy if exists "pedidos proprios" on public.solicitacoes_privacidade;
create policy "pedidos proprios" on public.solicitacoes_privacidade for select
  using (perfil_id = auth.uid() or meu_papel() = 'admin');
drop policy if exists "fazer pedido" on public.solicitacoes_privacidade;
create policy "fazer pedido" on public.solicitacoes_privacidade for insert
  with check (perfil_id = auth.uid() and status = 'aberta');
drop policy if exists "admin responde pedido" on public.solicitacoes_privacidade;
create policy "admin responde pedido" on public.solicitacoes_privacidade for update
  using (meu_papel() = 'admin') with check (meu_papel() = 'admin');

-- Ao concluir, grava quem e quando
create or replace function public.concluir_solicitacao() returns trigger
language plpgsql as $$
begin
  new.perfil_id := old.perfil_id; new.tipo := old.tipo; new.criado_em := old.criado_em;
  if current_setting('marco.limpeza', true) is distinct from 'sim' then new.mensagem := old.mensagem; end if;
  if new.status = 'concluida' and old.status <> 'concluida' then
    new.concluida_em := now(); new.concluida_por := auth.uid();
  end if;
  return new;
end $$;
drop trigger if exists solicitacao_concluir on public.solicitacoes_privacidade;
create trigger solicitacao_concluir before update on public.solicitacoes_privacidade
  for each row execute function public.concluir_solicitacao();

grant select, insert, update on public.solicitacoes_privacidade to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- A validação de missões impede mudar uma missão já avaliada; a exclusão e a limpeza de fotos podem
create or replace function public.validar_conclusao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('marco.limpeza', true) = 'sim' then
    -- Só apaga a evidência; o resto continua igual
    new := old;
    new.evidencia_url := null;
    new.evidencia_texto := case when current_setting('marco.limpeza_texto', true) = 'sim' then null else old.evidencia_texto end;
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
  new.validada_por := auth.uid();
  new.validada_em := now();
  return new;
end $$;

-- ============ 3. Excluir os dados de uma pessoa (só Admin) ============
-- Os lançamentos de Bitolinhas e o histórico de missões ficam, para os totais da coordenação não mudarem,
-- mas deixam de identificar a pessoa: nome, e-mail, nascimento, textos e fotos saem; o login é desativado.
-- As fotos são apagadas antes pelo painel (o banco não apaga arquivos do Storage).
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

  -- Login: troca o e-mail, apaga a senha e as sessões e bloqueia
  update auth.users
     set email = v_email, encrypted_password = '', raw_user_meta_data = '{}'::jsonb,
         phone = null, banned_until = 'infinity'
   where id = p_perfil;
  delete from auth.identities where user_id = p_perfil;
  delete from auth.sessions where user_id = p_perfil;
end $$;

revoke execute on function public.excluir_dados_pessoais(uuid) from public, anon;
grant execute on function public.excluir_dados_pessoais(uuid) to authenticated;

-- ============ 4. Prazo de guarda das fotos ============
-- Depois que o Admin apaga os arquivos pelo painel, a função tira a referência da missão (o histórico fica).
create or replace function public.limpar_evidencias(p_ids bigint[]) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if meu_papel() is distinct from 'admin' then raise exception 'Só o Admin pode apagar fotos.'; end if;
  perform set_config('marco.limpeza', 'sim', true);
  update public.missoes_concluidas set evidencia_url = null
   where id = any(p_ids) and status <> 'enviada' and evidencia_url is not null;
  get diagnostics n = row_count;
  perform set_config('marco.limpeza', '', true);
  return n;
end $$;
revoke execute on function public.limpar_evidencias(bigint[]) from public, anon;
grant execute on function public.limpar_evidencias(bigint[]) to authenticated;

-- O Admin pode apagar arquivos da pasta de evidências (prazo de guarda e exclusão de dados)
drop policy if exists "evidencia apaga" on storage.objects;
create policy "evidencia apaga" on storage.objects for delete to authenticated
  using (bucket_id = 'evidencias' and public.meu_papel() = 'admin');
