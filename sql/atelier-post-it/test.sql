select tables_have_rls('public');
select function_not_exposed('private.board_can_write');

select create_user('alice');
select create_user('bob');
select create_user('lea');
insert into public.board_readers values (user_id('lea'));

select act_as('alice');
select lives_ok($$insert into public.board_items (id, kind, label, x, y) values ('00000000-0000-4000-8000-000000000001', 'note', 'Idée', 10, 20)$$, 'Alice pose un post-it');

select act_as('bob');
select results_eq($$select label from public.board_items$$, array['Idée'], 'Bob le voit');
-- Bob déplace (horloge récente), puis une écriture en retard d'Alice (horloge ancienne) sur x et le texte
update public.board_items set x = 300, clock = '{"x": "000001800000000000-0001-bob"}' where id = '00000000-0000-4000-8000-000000000001';
update public.board_items set x = 50, label = 'Idée 2', clock = '{"x": "000001700000000000-0001-alice", "text": "000001700000000000-0002-alice"}' where id = '00000000-0000-4000-8000-000000000001';
select results_eq($$select x from public.board_items$$, array[300::double precision], 'x : la plus récente horloge gagne (Bob)');
select results_eq($$select label from public.board_items$$, array['Idée 2'], 'le texte, plus récent de son côté, passe (Alice)');
select results_eq($$select clock ->> 'x' from public.board_items$$, array['000001800000000000-0001-bob'], 'l’horloge de x reste celle de Bob');
-- Une écriture sans horloge (SQL, agent) est datée par le serveur
update public.board_items set color = 'pink' where id = '00000000-0000-4000-8000-000000000001';
select ok((select clock ->> 'color' like '%-server' from public.board_items), 'écriture sans horloge : datée par le serveur');

select act_as('lea');
select results_eq($$select count(*)::int from public.board_items$$, array[1], 'Léa (lectrice) voit le tableau');
select throws_ok($$insert into public.board_items (kind, label) values ('note', 'Intrus')$$, '42501', null, 'Léa ne pose rien');
update public.board_items set label = 'Changé' where id = '00000000-0000-4000-8000-000000000001';
select act_as('bob');
select results_eq($$select label from public.board_items$$, array['Idée 2'], 'la modification de Léa ne passe pas');
