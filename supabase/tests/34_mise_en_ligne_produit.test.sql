-- Tests : un produit hors ligne se vend à la caisse et sur la borne, pas sur la marketplace (R5.14).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(14);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;
set local request.jwt.claims = '{}';

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids select c, gen_random_uuid() from unnest(array['enligne', 'borne', 'masque', 't4']) c;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to anon, authenticated;
grant execute on function pg_temp.id(text) to anon, authenticated;

insert into public.produits (id, restaurant_id, nom, prix, visible_marketplace, actif) values
  (pg_temp.id('enligne'), pg_temp.id('awa'), 'Burger', 3000, true, true),
  (pg_temp.id('borne'), pg_temp.id('awa'), 'Plat du jour', 2000, false, true),
  (pg_temp.id('masque'), pg_temp.id('awa'), 'Ancien plat', 2000, false, false);
update public.restaurants set presence_marketplace = 'commande' where id = pg_temp.id('awa');
update public.modes_commande set actif = true
where restaurant_id = pg_temp.id('awa') and mode in ('sur_place', 'click_collect');
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select pg_temp.id('awa'), m, j, '00:00', '23:59'
from generate_series(1, 7) j, unnest(array['sur_place', 'click_collect']::public.mode_commande[]) m;
insert into public.tables_restaurant (id, restaurant_id, nom) values (pg_temp.id('t4'), pg_temp.id('awa'), '4');
create temporary table jetons as select qr_jeton as valeur from public.tables_restaurant;
grant select on jetons to anon, authenticated;
create function pg_temp.panier(cle text, produit text) returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', 'click_collect',
    'client', '{"prenom": "Moussa", "telephone": "77 000 00 01"}'::jsonb,
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id(produit), 'quantite', 1)))
$$;
grant execute on function pg_temp.panier(text, text) to anon, authenticated;

-- Sur la marketplace : seulement le produit en ligne.
set local role anon;
select is(jsonb_path_query_array(public.vitrine_restaurant('chez-awa'), '$.produits[*].nom'), '["Burger"]'::jsonb,
  'La marketplace montre seulement le produit en ligne');
select is(public.produit_vitrine('chez-awa', pg_temp.id('borne')), null, 'Le produit hors ligne n''a pas de fiche');
select is(public.produit_vitrine('chez-awa', pg_temp.id('enligne')) ->> 'nom', 'Burger', 'Le produit en ligne en a une');
select throws_ok($$ select public.commander_en_ligne('chez-awa', pg_temp.panier('web-000001', 'borne')) $$,
  '22023', 'Un produit n''est plus à la carte', 'Il ne se commande pas en ligne');

-- Sur la borne du restaurant : les deux, jamais le produit retiré de la vente.
select is(jsonb_array_length(public.vitrine_sur_place((select valeur from jetons)) -> 'produits'), 2,
  'La borne montre aussi le produit hors ligne, pas le produit indisponible');
select is(public.produit_sur_place((select valeur from jetons), pg_temp.id('borne')) ->> 'nom', 'Plat du jour',
  'Sa fiche s''ouvre sur la borne');
select is(public.produit_sur_place((select valeur from jetons), pg_temp.id('masque')), null,
  'Un produit retiré de la vente reste caché');
select ok(public.commander_par_qr((select valeur from jetons), pg_temp.panier('qr-000001', 'borne')) ->> 'numero'
  is not null, 'Il se commande sur la borne');
select throws_ok($$ select public.commander_par_qr((select valeur from jetons), pg_temp.panier('qr-000002', 'masque')) $$,
  '22023', 'Un produit n''est plus à la carte', 'Un produit retiré de la vente ne se commande pas');
select is(public.vitrine_sur_place('0123456789abcdef0123456789abcdef'), null, 'Un jeton inconnu ne montre rien');
select throws_ok(format('select prive.carte_publique(%L, true)', pg_temp.id('awa')), '42501', null,
  'Un visiteur ne peut pas demander la carte complète sans jeton');
reset role;

-- La copie d'un produit en ligne n'est pas publiée.
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('copie', public.dupliquer_produit(pg_temp.id('enligne')));
reset role;
select is((select visible_marketplace from public.produits where id = pg_temp.id('copie')), false,
  'La copie est hors ligne');

-- Sans Premium, le jeton ne donne plus la carte.
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle'),
  statut = 'actif' where restaurant_id = pg_temp.id('awa');
set local role anon;
select is(public.vitrine_sur_place((select valeur from jetons)), null, 'Sans Premium, pas de carte sur place');
select is(public.produit_sur_place((select valeur from jetons), pg_temp.id('borne')), null, 'Ni de fiche');

select * from finish();
rollback;
