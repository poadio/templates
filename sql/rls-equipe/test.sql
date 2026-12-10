select tables_have_rls('public');
select function_not_exposed('private.mes_equipes');

select create_user('alice');
select create_user('bob');
select create_user('chloe');
insert into public.equipes (id, nom) values (9001, 'Rédaction'), (9002, 'Compta');
insert into public.membres_equipe values (9001, user_id('alice'), 'admin'), (9001, user_id('bob'), 'membre'), (9002, user_id('chloe'), 'admin');
insert into public.documents (equipe_id, titre) values (9001, 'Plan éditorial'), (9002, 'Budget');

select act_as('bob');
select results_eq('select titre from public.documents', array['Plan éditorial'], 'Bob voit les documents de son équipe seulement');
select lives_ok($$insert into public.documents (equipe_id, titre) values (9001, 'Brouillon')$$, 'Bob écrit dans son équipe');
select throws_ok($$insert into public.documents (equipe_id, titre) values (9002, 'Intrus')$$, '42501', null, 'Bob n''écrit pas chez la compta');
delete from public.documents where titre = 'Brouillon';
select act_as('alice');
select results_eq($$select count(*)::int from public.documents where titre = 'Brouillon'$$, array[1], 'un membre ne supprime pas');
delete from public.documents where titre = 'Brouillon';
select results_eq($$select count(*)::int from public.documents where titre = 'Brouillon'$$, array[0], 'une admin supprime');

select act_as('chloe');
select results_eq('select titre from public.documents', array['Budget'], 'Chloé ne voit que la compta');
select is_empty('select 1 from public.membres_equipe where equipe_id = 9001', 'ni les membres d''une autre équipe');
