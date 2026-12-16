-- Atelier post-it : les éléments d'un tableau blanc collaboratif (composant « Tableau blanc » des applications).
-- Une ligne = un élément (post-it, forme, texte, flèche, trait, image, cadre, nœud de carte mentale) ; `board` range
-- plusieurs tableaux dans la même table. Tout le monde connecté lit ; les lecteurs (table board_readers) ne
-- modifient rien. `clock` date chaque champ : à deux sur le même élément, le dernier qui écrit gagne CHAMP PAR CHAMP
-- (le déclencheur board_items_merge garde la valeur la plus récente, même si les écritures arrivent dans le désordre).
create table public.board_items (
  id uuid primary key default gen_random_uuid(),
  board text not null default 'atelier' check (length(board) between 1 and 80),
  kind text not null default 'note' check (kind in ('note', 'rect', 'ellipse', 'diamond', 'text', 'arrow', 'draw', 'image', 'frame', 'mind')),
  x double precision not null default 0,
  y double precision not null default 0,
  width double precision not null default 200 check (width >= 0),
  height double precision not null default 200 check (height >= 0),
  label text check (length(label) <= 4000),
  color text,
  source uuid,
  target uuid,
  points jsonb,
  parent uuid,
  image text,
  locked boolean not null default false,
  z double precision not null default 0,
  clock jsonb not null default '{}',
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index board_items_board_idx on public.board_items (board);

-- Les lecteurs : ils voient les tableaux, n'y écrivent pas (gérés par un administrateur, hors API).
create table public.board_readers (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create schema if not exists private;
create function private.board_can_write()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
     and not exists (select 1 from public.board_readers where user_id = (select auth.uid()))
$$;
revoke all on function private.board_can_write() from public;
grant usage on schema private to authenticated;
grant execute on function private.board_can_write() to authenticated;

alter table public.board_items enable row level security;
alter table public.board_readers enable row level security;

create policy "board_items : lecture par les connectés" on public.board_items
  for select to authenticated using (true);
create policy "board_items : création par les éditeurs" on public.board_items
  for insert to authenticated with check ((select private.board_can_write()));
create policy "board_items : modification par les éditeurs" on public.board_items
  for update to authenticated using ((select private.board_can_write())) with check ((select private.board_can_write()));
create policy "board_items : suppression par les éditeurs" on public.board_items
  for delete to authenticated using ((select private.board_can_write()));
create policy "board_readers : chacun voit s'il est lecteur" on public.board_readers
  for select to authenticated using (user_id = (select auth.uid()));

-- Fusion champ par champ : pour chaque champ, l'horloge la plus récente gagne. Une écriture sans horloge pour un
-- champ changé (SQL, agent, import) est acceptée et datée par le serveur.
create function private.board_items_merge()
returns trigger language plpgsql set search_path = '' as $$
declare
  f record;
  merged jsonb := coalesce(old.clock, '{}');
  oc text;
  nc text;
  stamp text := lpad((floor(extract(epoch from clock_timestamp()) * 1000))::bigint::text, 15, '0') || '-0000-server';
  n jsonb := to_jsonb(new);
  o jsonb := to_jsonb(old);
begin
  for f in select * from (values ('kind', 'kind'), ('x', 'x'), ('y', 'y'), ('w', 'width'), ('h', 'height'), ('text', 'label'),
    ('color', 'color'), ('from', 'source'), ('to', 'target'), ('points', 'points'), ('parent', 'parent'), ('src', 'image'),
    ('locked', 'locked'), ('z', 'z')) as t(field, col) loop
    oc := old.clock ->> f.field;
    nc := new.clock ->> f.field;
    if (n -> f.col) is distinct from (o -> f.col) then
      if nc is null or nc = oc then
        merged := merged || jsonb_build_object(f.field, greatest(stamp, coalesce(oc, '')));
      elsif oc is not null and nc < oc then
        n := jsonb_set(n, array[f.col], o -> f.col);
      else
        merged := merged || jsonb_build_object(f.field, nc);
      end if;
    elsif nc is not null and (oc is null or nc > oc) then
      merged := merged || jsonb_build_object(f.field, nc);
    end if;
  end loop;
  n := jsonb_set(n, '{clock}', merged);
  n := jsonb_set(n, '{updated_at}', to_jsonb(now()));
  new := jsonb_populate_record(new, n);
  return new;
end
$$;
create trigger board_items_merge before update on public.board_items
  for each row execute function private.board_items_merge();

-- Temps réel : les changements des autres arrivent sans recharger (la console le ferait aussi en liant le store)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'poad_realtime')
     and not exists (select 1 from pg_publication_tables where pubname = 'poad_realtime' and schemaname = 'public' and tablename = 'board_items') then
    alter publication poad_realtime add table public.board_items;
  end if;
end
$$;
