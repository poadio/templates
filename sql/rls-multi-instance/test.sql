select tables_have_rls('public');
select function_exposed('public.evenements_instance', 'authenticated');
select function_not_exposed('private.mes_instances');

select create_user('alice');
select create_user('bob');
insert into public.instances (id, code, nom) values (9101, 'lyon', 'Agence de Lyon'), (9102, 'nantes', 'Agence de Nantes');
insert into public.inscriptions values (9101, user_id('alice')), (9102, user_id('bob'));
insert into public.evenements (instance_id, titre, le) values (9101, 'Réunion Lyon', '2026-01-10'), (9102, 'Réunion Nantes', '2026-01-11');

select act_as('alice');
select results_eq($$select titre from public.evenements_instance('lyon')$$, array['Réunion Lyon'], 'Alice lit son instance');
select is_empty($$select * from public.evenements_instance('nantes')$$, 'et rien de Nantes');
select throws_ok($$insert into public.evenements (instance_id, titre, le) values (9102, 'Intrus', '2026-02-01')$$, '42501', null, 'ni n''y écrit');
select throws_ok($$insert into public.inscriptions values (9102, auth.uid())$$, '42501', null, 'ni ne s''y inscrit');
