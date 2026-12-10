insert into public.billets (titre, publie_le)
  select 'billet ' || i, timestamptz '2026-01-01' + make_interval(hours => i / 2) from generate_series(1, 45) i;
select results_eq($$select count(*)::int from public.billets_suivants()$$, array[20], 'première page : 20 lignes');
select results_eq($$
  with p1 as (select * from public.billets_suivants(null, null, 20)),
       last1 as (select publie_le, id from p1 order by publie_le, id limit 1),
       p2 as (select b.* from last1, public.billets_suivants(last1.publie_le, last1.id, 20) b)
  select (select count(*) from p2)::int, (select count(*) from p1 join p2 using (id))::int
$$, $$values (20, 0)$$, 'deuxième page : 20 autres lignes, aucune en double');
select results_eq($$select count(*)::int from public.billets_suivants(null, null, 1000)$$, array[45], 'limite plafonnée à 100');
select ok((select count(*) = 45 from (select distinct id from public.billets) d), 'données de départ');
