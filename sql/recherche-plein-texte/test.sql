insert into public.livres (titre, resume) values
  ('Les Misérables', 'Jean Valjean, ancien forçat, cherche la rédemption.'),
  ('Le Comte de Monte-Cristo', 'Edmond Dantès s''évade du château d''If et prépare sa vengeance.'),
  ('Vingt mille lieues sous les mers', 'Le capitaine Nemo et le Nautilus.');
select results_eq($$select titre from public.rechercher_livres('miserable')$$, array['Les Misérables'], 'sans accent ni pluriel');
select results_eq($$select titre from public.rechercher_livres('château évasion OR vengeance')$$, array['Le Comte de Monte-Cristo'], 'syntaxe web (OR)');
select results_eq($$select titre from public.rechercher_livres('"capitaine nemo"')$$, array['Vingt mille lieues sous les mers'], 'expression exacte');
select is_empty($$select * from public.rechercher_livres('dinosaure')$$, 'rien quand rien ne correspond');
