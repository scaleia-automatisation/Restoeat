-- Tests : les choix suivent l'ordre des étapes du produit sur tous les documents (R5.17).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(9);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids select c, gen_random_uuid()
from unnest(array['burger', 'base', 'viande', 'boisson', 'pain', 'poulet', 'boeuf', 'jus']) c;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger maison', 4500);
-- Par ordre alphabétique, la boisson passerait avant la viande, et « Boeuf » avant « Poulet ».
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, obligatoire, choix_min, position) values
  (pg_temp.id('boisson'), pg_temp.id('awa'), pg_temp.id('burger'), 'composition', 'CHOISIS TA BOISSON', false, 0, 3),
  (pg_temp.id('base'), pg_temp.id('awa'), pg_temp.id('burger'), 'composition', 'CHOISIS LA BASE', false, 0, 1),
  (pg_temp.id('viande'), pg_temp.id('awa'), pg_temp.id('burger'), 'composition', 'CHOISIS TA VIANDE', false, 0, 2);
insert into public.choix_composition (id, restaurant_id, etape_id, nom, position) values
  (pg_temp.id('jus'), pg_temp.id('awa'), pg_temp.id('boisson'), 'Jus de mangue', 1),
  (pg_temp.id('boeuf'), pg_temp.id('awa'), pg_temp.id('viande'), 'Boeuf mariné', 2),
  (pg_temp.id('poulet'), pg_temp.id('awa'), pg_temp.id('viande'), 'Poulet', 1),
  (pg_temp.id('pain'), pg_temp.id('awa'), pg_temp.id('base'), 'Pain rouge', 1);

-- Le client a touché les choix dans le désordre (retour en arrière).
create function pg_temp.commander(cle text, premier uuid) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 1,
      'options', jsonb_build_array(
        jsonb_build_object('choix_id', premier, 'quantite', 1),
        jsonb_build_object('choix_id', pg_temp.id('boeuf'), 'quantite', 1),
        jsonb_build_object('choix_id', pg_temp.id('pain'), 'quantite', 1),
        jsonb_build_object('choix_id', pg_temp.id('poulet'), 'quantite', 1))))))
$$;
create function pg_temp.noms(options jsonb) returns text language sql immutable as $$
  select string_agg(coalesce(o ->> 'nom', o #>> '{}'), ', ' order by rang)
  from jsonb_array_elements(options) with ordinality as x (o, rang) $$;
grant execute on function pg_temp.commander(text, uuid), pg_temp.noms(jsonb) to authenticated;

set local role authenticated;
insert into ids values ('commande', pg_temp.commander('cle-commande-1', pg_temp.id('jus')));
select throws_ok($$ select pg_temp.commander('cle-commande-2', gen_random_uuid()) $$, '22023',
  'Un choix n''existe plus pour Burger maison', 'Un choix inconnu est toujours refusé');
select throws_ok($$ select pg_temp.commander('cle-commande-3', pg_temp.id('pain')) $$, '22023',
  'Choix en double pour Burger maison', 'Un choix en double est toujours refusé');
insert into ids select 'ticket', public.emettre_ticket(pg_temp.id('commande'));
reset role;

select is((select string_agg(nom_choix, ', ' order by ordre) from public.options_lignes_commande),
  'Pain rouge, Poulet, Boeuf mariné, Jus de mangue', 'Rangés par étape puis par position à l''enregistrement');
select is(pg_temp.noms(prive.contenu_bon(pg_temp.id('commande'), 'ticket_client') #> '{lignes,0,options}'),
  'Pain rouge, Poulet, Boeuf mariné, Jus de mangue', 'Bon du client');
select is(pg_temp.noms(prive.contenu_bon(pg_temp.id('commande'), 'ticket_preparation') #> '{lignes,0,options}'),
  'Pain rouge, Poulet, Boeuf mariné, Jus de mangue', 'Bon de préparation');
select is(pg_temp.noms(prive.contenu_etiquettes(pg_temp.id('commande'), tout => true) #> '{0,options}'),
  'Pain rouge, Poulet, Boeuf mariné, Jus de mangue', 'Étiquette');
select is((select pg_temp.noms(contenu #> '{lignes,0,options}') from public.tickets where id = pg_temp.id('ticket')),
  'Pain rouge, Poulet, Boeuf mariné, Jus de mangue', 'Ticket de caisse');
select is((select pg_temp.noms(public.suivi_commande(code_suivi) #> '{lignes,0,options}') from public.commandes),
  'Pain rouge, Poulet, Boeuf mariné, Jus de mangue', 'Suivi du client');

-- Le restaurateur change l'ordre de ses étapes : la commande déjà prise garde le sien.
update public.etapes_composition set position = position + 5;
update public.etapes_composition set position = 1 where id = pg_temp.id('boisson');
select is(pg_temp.noms(prive.contenu_bon(pg_temp.id('commande'), 'ticket_client') #> '{lignes,0,options}'),
  'Pain rouge, Poulet, Boeuf mariné, Jus de mangue', 'L''ordre est figé à la commande');

select * from finish();
rollback;
