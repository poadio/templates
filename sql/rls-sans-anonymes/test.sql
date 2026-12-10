select table_has_rls('public.commentaires');
select create_user('alice');
select create_user('visiteur', '{"app_meta": {"provider": "anonymous"}}'::jsonb);

select act_as('alice');
select lives_ok($$insert into public.commentaires (texte) values ('Bonjour')$$, 'un compte complet écrit');

select act_as('visiteur', '{"is_anonymous": true}'::jsonb);
select results_eq('select count(*)::int from public.commentaires', array[1], 'un anonyme lit');
select throws_ok($$insert into public.commentaires (texte) values ('Spam')$$, '42501', null, 'un anonyme n''écrit pas');
