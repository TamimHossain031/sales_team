create type public.lead_status as enum ('open','won','lost');

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text not null default '',
  role text not null default 'rep' check (role in ('rep','manager'))
);

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles,
  name text not null check (length(trim(name)) > 0),
  phone text not null check (phone ~ '^\+?[0-9]{8,15}$'),
  note text not null default '',
  budget numeric check (budget >= 0),
  buy_by date,
  status public.lead_status not null default 'open',
  next_followup_at timestamptz,
  created_at timestamptz not null default now(),
  constraint open_lead_needs_date check (status <> 'open' or next_followup_at is not null)
);
create index leads_due on public.leads (owner_id, next_followup_at) where status = 'open';

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles,
  note text not null,
  due_at timestamptz,          -- the date that was due when this was logged
  created_at timestamptz not null default now()
);
create index activities_lead on public.activities (lead_id, created_at desc);

create function public.is_manager() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'manager')
$$;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', ''));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.leads enable row level security;
alter table public.activities enable row level security;

revoke all on public.profiles, public.leads, public.activities from anon, authenticated;
grant select, update (full_name) on public.profiles to authenticated;
grant select, insert, update on public.leads to authenticated;
grant select, insert on public.activities to authenticated;

create policy p_read on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_manager());
create policy p_update on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy l_read on public.leads for select to authenticated
  using (owner_id = auth.uid() or public.is_manager());
create policy l_insert on public.leads for insert to authenticated
  with check (owner_id = auth.uid());
create policy l_update on public.leads for update to authenticated
  using (owner_id = auth.uid() or public.is_manager())
  with check (owner_id = auth.uid() or public.is_manager());

create policy a_read on public.activities for select to authenticated
  using (exists (select 1 from public.leads l where l.id = lead_id));
create policy a_insert on public.activities for insert to authenticated
  with check (author_id = auth.uid() and exists (select 1 from public.leads l where l.id = lead_id));

-- log a follow-up and set the next step in one transaction
create function public.log_followup(
  p_lead uuid, p_note text,
  p_next timestamptz default null,
  p_status public.lead_status default 'open'
) returns void language plpgsql security invoker set search_path = '' as $$
declare v_due timestamptz;
begin
  select next_followup_at into v_due from public.leads where id = p_lead for update;
  if not found then raise exception 'lead not found'; end if;
  insert into public.activities (lead_id, note, due_at) values (p_lead, p_note, v_due);
  update public.leads
     set status = p_status,
         next_followup_at = case when p_status = 'open' then p_next end
   where id = p_lead;
end $$;
