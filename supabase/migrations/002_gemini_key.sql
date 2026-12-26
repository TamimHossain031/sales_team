-- Manager-managed secrets store (never directly readable by clients)
create table if not exists public.app_secrets (
  key text primary key,
  value text not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null
);

alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;

-- Manager-only RPC to set/update the Gemini API key
create or replace function public.set_gemini_api_key(p_api_key text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_trimmed text := trim(coalesce(p_api_key, ''));
begin
  if not public.is_manager() then
    raise exception 'only managers can update API keys';
  end if;
  if length(v_trimmed) < 10 then
    raise exception 'invalid API key';
  end if;

  insert into public.app_secrets (key, value, updated_at, updated_by)
  values ('gemini_api_key', v_trimmed, now(), auth.uid())
  on conflict (key) do update
    set value = excluded.value,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;
end $$;

-- Manager-only RPC to clear the Gemini API key
create or replace function public.clear_gemini_api_key()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_manager() then
    raise exception 'only managers can clear API keys';
  end if;

  delete from public.app_secrets where key = 'gemini_api_key';
end $$;

-- Manager-only RPC returning masked status only (never the raw key)
create or replace function public.get_gemini_key_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_val text;
  v_updated timestamptz;
begin
  if not public.is_manager() then
    raise exception 'only managers can view API key status';
  end if;

  select value, updated_at into v_val, v_updated
  from public.app_secrets
  where key = 'gemini_api_key';

  if not found then
    return jsonb_build_object(
      'configured', false,
      'last4', null,
      'updated_at', null
    );
  end if;

  return jsonb_build_object(
    'configured', true,
    'last4', right(v_val, 4),
    'updated_at', v_updated
  );
end $$;

revoke all on function public.set_gemini_api_key(text) from public, anon;
revoke all on function public.clear_gemini_api_key() from public, anon;
revoke all on function public.get_gemini_key_status() from public, anon;

grant execute on function public.set_gemini_api_key(text) to authenticated;
grant execute on function public.clear_gemini_api_key() to authenticated;
grant execute on function public.get_gemini_key_status() to authenticated;
