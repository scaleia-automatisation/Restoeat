-- Tests : articles, groupes, prix par ligne d'étape (R5.10 à R5.12).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(28);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Awa';
insert into ids select 'bruno', id from public.restaurants where nom = 'Chez Bruno';
insert into ids select c, gen_random_uuid() from unnest(array['burger', 'noir', 'rouge', 'poulet', 'pains', 'intrus']) c;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.produits (id, restaurant_id, nom, prix) values (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000);
insert into public.ingredients (id, restaurant_id, nom) values (pg_temp.id('intrus'), pg_temp.id('bruno'), 'Pain de Bruno');
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('bruno');
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- Articles et groupes
insert into public.ingredients (id, restaurant_id, nom, image_chemin) values
  (pg_temp.id('noir'), pg_temp.id('awa'), 'Pain noir', pg_temp.id('awa') || '/articles/noir.webp'),
  (pg_temp.id('rouge'), pg_temp.id('awa'), 'Pain rouge', null),
  (pg_temp.id('poulet'), pg_temp.id('awa'), 'Poulet', null);
select throws_ok($$ update public.ingredients set image_chemin = 'ailleurs/photo.webp' where id = pg_temp.id('noir') $$,
  '23514', null, 'La photo reste dans le dossier du restaurant');
select lives_ok($$ insert into public.groupes_articles (id, restaurant_id, nom)
  values (pg_temp.id('pains'), pg_temp.id('awa'), 'Base pain burger') $$, 'Un groupe « Base pain burger »');
select throws_ok($$ insert into public.groupes_articles (restaurant_id, nom)
  values (pg_temp.id('awa'), 'base PAIN burger') $$, '23505', null, 'Deux groupes ne portent pas le même nom');
select lives_ok($$ insert into public.articles_groupes (restaurant_id, groupe_id, ingredient_id) values
  (pg_temp.id('awa'), pg_temp.id('pains'), pg_temp.id('noir')),
  (pg_temp.id('awa'), pg_temp.id('pains'), pg_temp.id('rouge')) $$, 'qui contient pain noir et pain rouge');
select throws_ok($$ insert into public.articles_groupes (restaurant_id, groupe_id, ingredient_id)
  values (pg_temp.id('awa'), pg_temp.id('pains'), pg_temp.id('intrus')) $$, '23503', null,
  'mais pas l''article d''un autre restaurant');

-- Ajout à une étape, par le groupe et par les articles
insert into ids values ('base', public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Choisis ta base', '', true, 1, 1));
insert into ids values ('viande', public.ajouter_etape(pg_temp.id('burger'), 'composition', 'Choisis ta viande', '', true, 1, null));
select is(public.ajouter_articles_etape(pg_temp.id('base'), null, pg_temp.id('pains')), 2, 'Le groupe ajoute ses deux articles');
select is(public.ajouter_articles_etape(pg_temp.id('base'), null, pg_temp.id('pains')), 0, 'Une seule fois');
select is(public.ajouter_articles_etape(pg_temp.id('viande'), array[pg_temp.id('poulet'), pg_temp.id('poulet')]), 1,
  'Un article s''ajoute directement, sans doublon');
select is(public.ajouter_articles_etape(pg_temp.id('viande'), array[pg_temp.id('intrus')]), 0,
  'L''article d''un autre restaurant est ignoré');
insert into ids select 'c_noir', id from public.choix_composition where nom = 'Pain noir';
insert into ids select 'c_poulet', id from public.choix_composition where nom = 'Poulet';

-- Prix 200, QTE 1, NBRE SUP 3, Prix Sup 500, QTE SUP 3
select lives_ok($$ select public.configurer_etape(pg_temp.id('viande'), jsonb_build_array(jsonb_build_object(
  'id', pg_temp.id('c_poulet'), 'prix', 200, 'quantite', 1, 'nombre_sup', 3, 'prix_sup', 500, 'quantite_sup', 3))) $$,
  'Les cinq champs s''enregistrent');
select is((select array[prix_supplement, quantite_incluse, quantite_max, prix_quantite_sup, seuil_supplement]
  from public.choix_composition where id = pg_temp.id('c_poulet')), array[200, 1, 4, 500, 3], 'avec le maximum calculé');
select throws_ok($$ select public.configurer_etape(pg_temp.id('viande'), jsonb_build_array(jsonb_build_object(
  'id', pg_temp.id('c_poulet'), 'prix', 200, 'quantite', 3, 'nombre_sup', 3, 'prix_sup', 500, 'quantite_sup', 2))) $$,
  '23514', null, 'QTE SUP ne commence pas avant QTE');
select throws_ok($$ select public.configurer_etape(pg_temp.id('viande'), jsonb_build_array(jsonb_build_object(
  'id', pg_temp.id('c_noir'), 'prix', 0, 'quantite', 1, 'nombre_sup', 0, 'prix_sup', 0, 'quantite_sup', 2))) $$,
  'P0002', null, 'Une ligne d''une autre étape est refusée');

-- Commande : le serveur calcule le prix
reset role;
create function pg_temp.commander(cle text, poulets integer) returns integer language plpgsql as $$
declare
  nouvelle uuid;
begin
  select c.id into nouvelle from public.creer_commande(pg_temp.id('awa'), jsonb_build_object(
    'cle', cle, 'mode', 'sur_place', 'lignes', jsonb_build_array(jsonb_build_object(
      'produit_id', pg_temp.id('burger'), 'quantite', 1, 'options',
      jsonb_build_array(jsonb_build_object('choix_id', pg_temp.id('c_noir'), 'quantite', 1),
        jsonb_build_object('choix_id', pg_temp.id('c_poulet'), 'quantite', poulets)))))) c;
  return (select l.prix_unitaire from public.lignes_commande l where l.commande_id = nouvelle);
end;
$$;
grant execute on function pg_temp.commander(text, integer) to authenticated;
set local role authenticated;
select is(pg_temp.commander('commande-1', 1), 3200, '1 poulet : 3000 + 200');
select is(pg_temp.commander('commande-2', 2), 3200, '2 poulets : le 2e est offert');
select is(pg_temp.commander('commande-3', 4), 4200, '4 poulets : + 2 × 500 à partir du 3e');
select is((select max(montant) from public.options_lignes_commande where nom_choix = 'Poulet'), 1200,
  'Le montant du choix est gardé dans la commande');
select throws_ok($$ select pg_temp.commander('commande-4', 5) $$, '22023', null, 'Pas plus que QTE + NBRE SUP');
select public.configurer_etape(pg_temp.id('viande'), jsonb_build_array(jsonb_build_object(
  'id', pg_temp.id('c_poulet'), 'prix', 0, 'quantite', 1, 'nombre_sup', 0, 'prix_sup', 500, 'quantite_sup', 1)));
select is(pg_temp.commander('commande-premier', 1), 3500, 'QTE SUP à 1 : le premier est facturé');
select public.configurer_etape(pg_temp.id('viande'), jsonb_build_array(jsonb_build_object(
  'id', pg_temp.id('c_poulet'), 'prix', 200, 'quantite', 2, 'nombre_sup', 2, 'prix_sup', 500, 'quantite_sup', 3)));
select throws_ok($$ select pg_temp.commander('commande-5', 1) $$, '22023', null, 'Pas moins que QTE');
update public.etapes_composition set choix_min = 2 where id = pg_temp.id('viande');
select throws_ok($$ select pg_temp.commander('commande-6', 4) $$, '22023', null,
  'Les suppléments ne comptent pas dans le minimum d''articles');

-- Duplication, renommage et suppression
insert into ids values ('copie', public.dupliquer_produit(pg_temp.id('burger')));
select is((select array[c.prix_supplement, c.quantite_incluse, c.quantite_max, c.prix_quantite_sup, c.seuil_supplement]
  from public.choix_composition c join public.etapes_composition e on e.id = c.etape_id
  where e.produit_id = pg_temp.id('copie') and c.nom = 'Poulet'), array[200, 2, 4, 500, 3], 'La copie garde les prix par ligne');
update public.ingredients set nom = 'Poulet braisé' where id = pg_temp.id('poulet');
select is((select count(*)::int from public.choix_composition where nom = 'Poulet braisé'), 2,
  'Renommer un article le renomme dans les étapes');
delete from public.groupes_articles where id = pg_temp.id('pains');
select is((select count(*)::int from public.choix_composition where nom = 'Pain noir' and groupe_id is null), 2,
  'Supprimer un groupe garde ses articles dans les étapes');
select lives_ok($$ select public.supprimer_article(pg_temp.id('poulet')) $$, 'Un article se supprime');
select is((select count(*)::int from public.choix_composition where nom = 'Poulet braisé'), 0, 'et quitte les étapes');

-- Isolation et formule
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from public.groupes_articles) + (select count(*)::int from public.articles_groupes), 0,
  'Bruno ne voit rien de chez Awa');
select throws_ok($$ insert into public.groupes_articles (restaurant_id, nom) values (pg_temp.id('bruno'), 'Viandes') $$,
  'P0001', null, 'En Essentiel, pas de groupes');

select * from finish();
rollback;
