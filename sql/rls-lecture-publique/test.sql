select table_has_rls('public.articles');
select create_user('alice');
select act_as('alice');
insert into public.articles (titre, publie) values ('Publié', true), ('Brouillon', false);

select act_as_anon();
select results_eq('select titre from public.articles', array['Publié'], 'un visiteur lit les articles publiés');
select throws_ok($$insert into public.articles (auteur_id, titre) values (gen_random_uuid(), 'Spam')$$, '42501', null, 'un visiteur n''écrit pas');

select act_as('alice');
select set_eq('select titre from public.articles', array['Publié', 'Brouillon'], 'l''autrice voit aussi ses brouillons');
select act_as_admin();
select create_user('bob');
select act_as('bob');
update public.articles set titre = 'Piraté';
select act_as('alice');
select set_eq('select titre from public.articles', array['Publié', 'Brouillon'], 'Bob ne modifie pas les articles d''Alice');
