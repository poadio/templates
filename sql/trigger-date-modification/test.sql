select has_trigger('public', 'taches', 'taches_updated_at', 'le trigger est posé');
select function_not_exposed('public.poser_updated_at');
insert into public.taches (titre, updated_at) values ('Arroser', '2000-01-01');
update public.taches set fait = true where titre = 'Arroser';
select ok((select updated_at > '2000-01-02' from public.taches where titre = 'Arroser'), 'updated_at avance à la modification');
