select table_has_rls('public.notes');
select policies_are('public', 'notes', array[
  'notes : lecture par le propriétaire', 'notes : création par le propriétaire',
  'notes : modification par le propriétaire', 'notes : suppression par le propriétaire']);

select create_user('alice');
select create_user('bob');

select act_as('alice');
insert into public.notes (body) values ('note d''Alice');
select act_as('bob');
insert into public.notes (body) values ('note de Bob');

select act_as('alice');
select results_eq('select body from public.notes', array['note d''Alice'], 'Alice ne voit que sa note');
select throws_ok(format('insert into public.notes (owner_id, body) values (%L, %L)', user_id('bob'), 'au nom de Bob'),
  '42501', null, 'Alice ne peut pas écrire au nom de Bob');
update public.notes set body = 'modifiée' where body = 'note de Bob';
select act_as('bob');
select results_eq('select body from public.notes', array['note de Bob'], 'la note de Bob est intacte');

select act_as_anon();
select is_empty('select 1 from public.notes', 'un visiteur anonyme ne voit rien');
