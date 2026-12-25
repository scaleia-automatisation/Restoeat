-- Suppression définitive d'un produit (R5.22), archivage et restauration d'un article (R5.23).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(43);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'chloe@test.local', '{"prenom":"Chloé"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select case nom when 'Chez Awa' then 'awa' else 'bruno' end, id from public.restaurants;
insert into ids select cle, gen_random_uuid()
  from unnest(array['burger', 'soda', 'menu', 'archive', 'grand', 'etape', 'choix', 'bacon', 'salade', 'wrap', 'garniture']) cle;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', id from public.roles where code = 'serveur' and systeme;

insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500, 1800),
  (pg_temp.id('menu'), pg_temp.id('awa'), 'Menu midi', 3500, 1800);
insert into public.produits (id, restaurant_id, nom, prix, actif, archive_le) values
  (pg_temp.id('archive'), pg_temp.id('awa'), 'Ancien plat', 2000, false, now());
insert into public.variantes_produits (id, restaurant_id, produit_id, nom, prix) values
  (pg_temp.id('grand'), pg_temp.id('awa'), pg_temp.id('burger'), 'Grand', 4000);
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, position) values
  (pg_temp.id('etape'), pg_temp.id('awa'), pg_temp.id('menu'), 'composition', 'Boisson', 1);
insert into public.choix_composition (id, restaurant_id, etape_id, nom, produit_lie_id) values
  (pg_temp.id('choix'), pg_temp.id('awa'), pg_temp.id('etape'), 'Soda', pg_temp.id('soda'));

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids select 'commande', id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object(
  'cle', 'commande-01', 'mode', 'sur_place', 'lignes', jsonb_build_array(jsonb_build_object(
    'produit_id', pg_temp.id('burger'), 'variante_id', pg_temp.id('grand'), 'quantite', 2))));

reset role;
insert into public.ruptures_stock (restaurant_id, cible_type, cible_id, motif) values
  (pg_temp.id('awa'), 'produit', pg_temp.id('archive'), 'Fini'),
  (pg_temp.id('awa'), 'variante', pg_temp.id('grand'), 'Fini'),
  (pg_temp.id('awa'), 'produit', pg_temp.id('menu'), 'Fini');
set local role authenticated;

-- Droits
select throws_ok($$ delete from public.produits where id = pg_temp.id('burger') $$, '42501', null,
  'La table reste fermée à la suppression directe');
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ select public.supprimer_produit(pg_temp.id('archive')) $$, 'P0002', null,
  'La serveuse ne supprime pas de produit');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.supprimer_produit(pg_temp.id('archive')) $$, 'P0002', null,
  'Bruno ne supprime rien chez Awa');
reset role;
select ok(not has_function_privilege('anon', 'public.supprimer_produit(uuid)', 'execute'),
  'Un visiteur ne peut pas appeler la fonction');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- Refus
select throws_like($$ select public.supprimer_produit(pg_temp.id('burger')) $$, '%commande en cours%',
  'Un produit d''une commande en cours est gardé');
select throws_like($$ select public.supprimer_produit(pg_temp.id('soda')) $$, '%« Menu midi »%',
  'Un produit proposé dans un menu est gardé, et le menu est nommé');
select is((select count(*)::int from public.produits where restaurant_id = pg_temp.id('awa')), 4, 'Rien n''a été supprimé');

-- Une commande programmée plus tard bloque aussi, même prise il y a longtemps ; une commande oubliée, non.
reset role;
update public.commandes set jour_service = current_date - 5, programmee_pour = now() + interval '2 days'
where id = pg_temp.id('commande');
set local role authenticated;
select throws_like($$ select public.supprimer_produit(pg_temp.id('burger')) $$, '%commande en cours%',
  'Une commande programmée garde ses produits');
reset role;
update public.commandes set programmee_pour = null where id = pg_temp.id('commande');
savepoint avant_oubli;
set local role authenticated;
select lives_ok($$ select public.supprimer_produit(pg_temp.id('burger')) $$, 'Une commande oubliée ne bloque pas');
reset role;
rollback to savepoint avant_oubli;

-- Commande terminée : le produit part, la commande garde tout.
update public.commandes set jour_service = current_date, statut = 'servie' where id = pg_temp.id('commande');
create temporary table avant as select public.statistiques_restaurant(pg_temp.id('awa'), current_date - 2, current_date + 2) as s
  where false;
grant select, insert on avant to authenticated;
set local role authenticated;
insert into avant select public.statistiques_restaurant(pg_temp.id('awa'), current_date - 2, current_date + 2);
select lives_ok($$ select public.supprimer_produit(pg_temp.id('burger')) $$, 'Awa supprime le burger');
select is((select count(*)::int from public.produits where id = pg_temp.id('burger')), 0, 'Il n''existe plus');
select results_eq($$ select nom_produit, nom_variante, prix_unitaire, quantite, produit_id, variante_id
    from public.lignes_commande where commande_id = pg_temp.id('commande') $$,
  $$ values ('Burger'::text, 'Grand'::text, 4000, 2, null::uuid, null::uuid) $$,
  'La commande garde le nom, la variante, le prix et la quantité');
select is((select total from public.commandes where id = pg_temp.id('commande')), 8000, 'et son total');
select is(public.statistiques_restaurant(pg_temp.id('awa'), current_date - 2, current_date + 2), (select s from avant),
  'Les statistiques ne changent pas');

-- Menu puis boisson, produit archivé
select lives_ok($$ select public.supprimer_produit(pg_temp.id('menu')) $$, 'Le menu se supprime avec ses étapes');
select is((select count(*)::int from public.choix_composition where id = pg_temp.id('choix')), 0, 'Ses choix partent aussi');
select lives_ok($$ select public.supprimer_produit(pg_temp.id('soda')) $$, 'La boisson n''est plus retenue par le menu');
select lives_ok($$ select public.supprimer_produit(pg_temp.id('archive')) $$, 'Un produit archivé se supprime');
select throws_ok($$ select public.supprimer_produit(pg_temp.id('archive')) $$, 'P0002', null, 'mais pas deux fois');
reset role;
select is((select count(*)::int from public.ruptures_stock where restaurant_id = pg_temp.id('awa')), 0,
  'Aucune rupture orpheline ne reste');
select is((select count(*)::int from public.journaux_activite where action = 'produit.supprime'
    and restaurant_id = pg_temp.id('awa') and details ->> 'nom' is not null), 4, 'Chaque suppression est notée au journal');

-- ---------------------------------------------------------------------------
-- Articles : « Bacon » est dans un groupe et dans l'étape obligatoire du wrap
-- ---------------------------------------------------------------------------
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('wrap'), pg_temp.id('awa'), 'Wrap', 2500);
insert into public.ingredients (id, restaurant_id, nom) values
  (pg_temp.id('bacon'), pg_temp.id('awa'), 'Bacon'), (pg_temp.id('salade'), pg_temp.id('awa'), 'Salade');
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, position, obligatoire, choix_min) values
  (pg_temp.id('garniture'), pg_temp.id('awa'), pg_temp.id('wrap'), 'composition', 'Garniture', 1, true, 1);
insert into public.choix_composition (restaurant_id, etape_id, nom, ingredient_id, prix_supplement) values
  (pg_temp.id('awa'), pg_temp.id('garniture'), 'Bacon', pg_temp.id('bacon'), 300);
insert into public.choix_composition (restaurant_id, etape_id, nom, ingredient_id, actif) values
  (pg_temp.id('awa'), pg_temp.id('garniture'), 'Bacon', pg_temp.id('bacon'), false);
insert into public.ruptures_stock (restaurant_id, cible_type, cible_id, motif) values
  (pg_temp.id('awa'), 'ingredient', pg_temp.id('bacon'), 'Fini');
create function pg_temp.actifs(article text) returns text language sql stable as $$
  select string_agg(actif::text || '/' || retire_par_archive::text, ' ' order by prix_supplement desc)
  from public.choix_composition where ingredient_id = pg_temp.id(article) and etape_id = pg_temp.id('garniture') $$;
grant execute on function pg_temp.actifs(text) to authenticated;
select ok(not has_function_privilege('anon', 'public.archiver_article(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.restaurer_article(uuid)', 'execute'), 'Un visiteur n''archive rien');

set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ select public.archiver_article(pg_temp.id('bacon')) $$, 'P0002', null,
  'La serveuse n''archive pas d''article');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.archiver_article(pg_temp.id('bacon')) $$, 'P0002', null,
  'Bruno n''archive rien chez Awa');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ update public.ingredients set archive_le = now() where id = pg_temp.id('bacon') $$, '42501', null,
  'L''archivage passe uniquement par la fonction');
select lives_ok($$ select public.archiver_article(pg_temp.id('bacon')) $$, 'Awa archive le bacon');
select lives_ok($$ select public.archiver_article(pg_temp.id('bacon')) $$, 'Un double clic ne change rien');
select is(pg_temp.actifs('bacon'), 'false/true false/false', 'Ses choix ne se commandent plus');
select is((select count(*)::int from public.ruptures_stock where cible_id = pg_temp.id('bacon') and levee_le is null), 0,
  'Sa rupture est levée');
select ok(exists (select 1 from public.elements_indisponibles(pg_temp.id('awa')) e where e.cible_id = pg_temp.id('wrap')),
  'Sans aucun choix obligatoire, le wrap n''est plus vendu');

-- Copies faites pendant l'archivage
insert into ids values ('copie', public.dupliquer_produit(pg_temp.id('wrap')));
select is((select count(*)::int from public.choix_composition c join public.etapes_composition e on e.id = c.etape_id
  where e.produit_id = pg_temp.id('copie') and c.retire_par_archive and not c.actif), 2,
  'Dans une copie du produit, le choix attend aussi la restauration');
select is((select contenu -> 0 -> 'choix' -> 0 ->> 'actif' from (
    select prive.contenu_etapes(pg_temp.id('wrap')) as contenu) x), 'true', 'Un modèle garde le choix comme actif');

select is(public.ajouter_articles_etape(pg_temp.id('garniture'), array[pg_temp.id('bacon'), pg_temp.id('salade')]), 1,
  'Un article archivé ne s''ajoute pas à une étape');

-- Le nom est libre
select lives_ok($$ insert into public.choix_composition (restaurant_id, etape_id, nom)
  values (pg_temp.id('awa'), pg_temp.id('garniture'), 'bacon') $$, 'Un choix « bacon » se saisit de nouveau');
select is((select count(*)::int from public.ingredients where lower(nom) = 'bacon'), 2, 'avec un nouvel article');
select ok((select bool_and(actif) from public.choix_composition where nom = 'bacon'), 'qui est en vente');
select throws_ok($$ select public.restaurer_article(pg_temp.id('bacon')) $$, '23505', null,
  'Deux articles en service ne portent pas le même nom');
select public.supprimer_article((select id from public.ingredients where nom = 'bacon'));

-- Restauration
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.restaurer_article(pg_temp.id('bacon')) $$, 'P0002', null, 'Bruno ne restaure rien chez Awa');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select lives_ok($$ select public.restaurer_article(pg_temp.id('bacon')) $$, 'Awa restaure le bacon');
select is(pg_temp.actifs('bacon'), 'true/false false/false', 'Seuls les choix retirés par l''archivage reviennent');
select is((select prix_supplement from public.choix_composition where ingredient_id = pg_temp.id('bacon')
  and etape_id = pg_temp.id('garniture') and actif), 300, 'avec leur prix');
select throws_ok($$ select public.restaurer_article(pg_temp.id('bacon')) $$, 'P0002', null,
  'Un article en service n''est pas à restaurer');
select public.archiver_article(pg_temp.id('salade'));
select public.supprimer_article(pg_temp.id('salade'));
select is((select count(*)::int from public.ingredients where id = pg_temp.id('salade')), 0, 'Un article archivé se supprime');

select * from finish();
rollback;
