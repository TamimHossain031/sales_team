-- Product catalog with image/video showcase + aliases for AI fuzzy matching
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  aliases text not null default '',
  category text not null default '',
  unit text not null default 'পিস',
  unit_price numeric check (unit_price is null or unit_price >= 0),
  image_url text,
  video_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists products_active_name on public.products (is_active, name);

-- Sales order memos linked to shops (leads)
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles,
  lead_id uuid references public.leads on delete set null,
  shop_name text not null check (length(trim(shop_name)) > 0),
  raw_note text not null default '',
  total_amount numeric not null default 0 check (total_amount >= 0),
  status text not null default 'confirmed' check (status in ('draft', 'confirmed', 'delivered', 'cancelled')),
  created_at timestamptz not null default now()
);
create index if not exists orders_owner_created on public.orders (owner_id, created_at desc);
create index if not exists orders_lead_created on public.orders (lead_id, created_at desc);

-- Individual product lines inside an order memo
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders on delete cascade,
  product_id uuid references public.products on delete set null,
  product_name text not null check (length(trim(product_name)) > 0),
  quantity numeric not null check (quantity > 0),
  unit text not null default 'পিস',
  unit_price numeric check (unit_price is null or unit_price >= 0),
  line_total numeric check (line_total is null or line_total >= 0)
);
create index if not exists order_items_order on public.order_items (order_id);

-- Row Level Security
alter table public.products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

revoke all on public.products, public.orders, public.order_items from anon, authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.orders to authenticated;
grant select, insert, update, delete on public.order_items to authenticated;

-- Products: everyone authenticated can view; only managers can create/edit/delete
drop policy if exists prod_read on public.products;
create policy prod_read on public.products for select to authenticated
  using (true);

drop policy if exists prod_insert on public.products;
create policy prod_insert on public.products for insert to authenticated
  with check (public.is_manager());

drop policy if exists prod_update on public.products;
create policy prod_update on public.products for update to authenticated
  using (public.is_manager())
  with check (public.is_manager());

drop policy if exists prod_delete on public.products;
create policy prod_delete on public.products for delete to authenticated
  using (public.is_manager());

-- Orders: rep sees own orders, manager sees all
drop policy if exists ord_read on public.orders;
create policy ord_read on public.orders for select to authenticated
  using (owner_id = auth.uid() or public.is_manager());

drop policy if exists ord_insert on public.orders;
create policy ord_insert on public.orders for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists ord_update on public.orders;
create policy ord_update on public.orders for update to authenticated
  using (owner_id = auth.uid() or public.is_manager())
  with check (owner_id = auth.uid() or public.is_manager());

drop policy if exists ord_delete on public.orders;
create policy ord_delete on public.orders for delete to authenticated
  using (owner_id = auth.uid() or public.is_manager());

-- Order items: inherit visibility & write access from parent order
drop policy if exists oi_read on public.order_items;
create policy oi_read on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id));

drop policy if exists oi_insert on public.order_items;
create policy oi_insert on public.order_items for insert to authenticated
  with check (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.owner_id = auth.uid() or public.is_manager())
    )
  );

drop policy if exists oi_update on public.order_items;
create policy oi_update on public.order_items for update to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.owner_id = auth.uid() or public.is_manager())
    )
  )
  with check (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.owner_id = auth.uid() or public.is_manager())
    )
  );

drop policy if exists oi_delete on public.order_items;
create policy oi_delete on public.order_items for delete to authenticated
  using (
    exists (
      select 1 from public.orders o
      where o.id = order_id and (o.owner_id = auth.uid() or public.is_manager())
    )
  );

-- Storage bucket for product images and short promo videos (25 MB limit)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-media',
  'product-media',
  true,
  26214400,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do nothing;

drop policy if exists pm_read on storage.objects;
create policy pm_read on storage.objects for select to public
  using (bucket_id = 'product-media');

drop policy if exists pm_insert on storage.objects;
create policy pm_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'product-media' and public.is_manager());

drop policy if exists pm_update on storage.objects;
create policy pm_update on storage.objects for update to authenticated
  using (bucket_id = 'product-media' and public.is_manager());

drop policy if exists pm_delete on storage.objects;
create policy pm_delete on storage.objects for delete to authenticated
  using (bucket_id = 'product-media' and public.is_manager());
