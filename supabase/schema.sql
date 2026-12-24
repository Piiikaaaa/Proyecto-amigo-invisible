-- ============================================================
-- Amigo Invisible · esquema de base de datos (Supabase / Postgres)
--
-- Cómo usarlo: Supabase → SQL Editor → New query → pega TODO este
-- fichero → Run. Se puede ejecutar más de una vez sin romper nada.
-- ============================================================

create table if not exists public.games (
  id          text primary key,
  admin_token text        not null,
  owner_id    text,                                 -- cuenta del organizador (id de Supabase Auth)
  owner_email text,
  title       text        not null,
  mode        text        not null check (mode in ('SIMPLE', 'THEMED')),
  budget_min  numeric(10, 2),
  budget_max  numeric(10, 2),
  budget      text,                                 -- texto legible: «Entre 10 € y 20 €»
  themes      jsonb       not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  constraint budget_range check (budget_min is null or budget_max is null or budget_min <= budget_max)
);

create table if not exists public.participants (
  game_id   text        not null references public.games (id) on delete cascade,
  id        text        not null,                   -- p0, p1, p2…
  position  integer     not null,                   -- orden en que se escribieron los nombres
  name      text        not null,
  target_id text        not null,                   -- a quién regala (SECRETO)
  theme     text,
  token     text,                                   -- no nulo = ya abrió su regalo
  drawn_at  timestamptz,
  primary key (game_id, id)
);

-- Si la tabla ya existía de antes (sin cuentas), añade las columnas nuevas.
alter table public.games add column if not exists owner_id    text;
alter table public.games add column if not exists owner_email text;

create index if not exists games_created_at_idx on public.games (created_at);
create index if not exists games_owner_idx      on public.games (owner_id);

-- ------------------------------------------------------------
-- SEGURIDAD
-- Los datos solo los toca el backend con la clave SECRETA, que se salta RLS.
-- Se activa RLS SIN políticas y se retiran los permisos a los roles públicos:
-- así la clave pública (publishable / anon) no puede leer ni escribir nada,
-- y nadie puede ver quién regala a quién desde el navegador.
-- ------------------------------------------------------------
alter table public.games        enable row level security;
alter table public.participants enable row level security;

revoke all on public.games        from anon, authenticated;
revoke all on public.participants from anon, authenticated;

-- Permisos explícitos para el backend (rol service_role, el de la clave secreta).
-- Supabase no los concede por defecto en las tablas nuevas.
grant usage on schema public to service_role;
grant all on public.games        to service_role;
grant all on public.participants to service_role;

-- ============================================================
-- FOTOS DE PERFIL (Storage)
-- Bucket público «avatars»: cualquiera puede VER una foto (hace falta para mostrarla),
-- pero cada persona solo puede subir, cambiar o borrar la SUYA (carpeta con su id).
-- Límite 512 KB y solo JPG/PNG/WebP. La web ya las reduce a ~30 KB antes de subirlas.
-- ============================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 524288, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 524288, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "avatars_ver_propia"    on storage.objects;
drop policy if exists "avatars_subir_propia"  on storage.objects;
drop policy if exists "avatars_cambiar_propia" on storage.objects;
drop policy if exists "avatars_borrar_propia" on storage.objects;

-- Subir encima de una foto anterior (upsert) y borrar exigen también poder «verla» (SELECT).
-- Solo su propia carpeta: nadie puede listar las fotos de los demás. Ver una foto ya publicada
-- no necesita política: el bucket es público.
create policy "avatars_ver_propia" on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars_subir_propia" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars_cambiar_propia" on storage.objects for update to authenticated
  using      (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "avatars_borrar_propia" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
