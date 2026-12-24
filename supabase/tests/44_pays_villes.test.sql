-- Tests des pays et villes : liste des villes, lieux de la marketplace, filtres et proximité.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(23);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Dakar Exact', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
select * from public.creer_restaurant('Thies Centre', 'Thiès', 'SN', 'XOF', 'Africa/Dakar');
select * from public.creer_restaurant('Abidjan Une', 'Abidjan', 'CI', 'XOF', 'Africa/Abidjan');
select * from public.creer_restaurant('Man Centre', 'Man', 'CI', 'XOF', 'Africa/Abidjan');
select * from public.creer_restaurant('Village Inconnu', 'Mankono Village', 'CI', 'XOF', 'Africa/Abidjan');
select * from public.creer_restaurant('Lome Invisible', 'Lomé', 'TG', 'XOF', 'Africa/Lome');
reset role;
update public.restaurants set presence_marketplace = 'vitrine'
where slug in ('dakar-exact', 'thies-centre', 'abidjan-une', 'man-centre', 'village-inconnu');
update public.restaurants set latitude = 14.7167, longitude = -17.4677 where slug = 'dakar-exact';
insert into public.mises_en_avant (restaurant_id) select id from public.restaurants where slug = 'abidjan-une';

-- ---------------------------------------------------------------------------
-- Liste des villes
-- ---------------------------------------------------------------------------
select is((select count(distinct pays)::int from public.villes), 16, 'Les 16 pays des fuseaux horaires ont des villes');
select ok((select min(n) from (select count(*) as n from public.villes group by pays) x) >= 10,
  'Au moins dix villes par pays');
select is((select count(*)::int from public.villes a join public.villes b on b.pays = a.pays and b.code > a.code
           and prive.texte_recherche(a.nom) = prive.texte_recherche(b.nom)), 0, 'Pas de ville en double dans un pays');
select is((select latitude from public.villes where code = 'sn-dakar'), 14.694, 'Coordonnées de Dakar');

set local role anon;
select ok((select count(*) from public.villes) > 400, 'Les visiteurs lisent la liste des villes');
select throws_ok($$ insert into public.villes values ('sn-x', 'SN', 'X', 0, 0) $$, '42501', null,
  'Les visiteurs n''ajoutent pas de ville');
set local role authenticated;
select throws_ok($$ update public.villes set nom = 'X' where code = 'sn-dakar' $$, '42501', null,
  'Un restaurateur ne modifie pas la liste');

-- ---------------------------------------------------------------------------
-- Pays et villes présents sur la marketplace
-- ---------------------------------------------------------------------------
set local role anon;
select results_eq($$ select pays, ville, restaurants from public.marketplace_lieux() where pays = 'SN' order by ville $$,
  $$ values ('SN', 'Dakar', 1), ('SN', 'Thiès', 1) $$, 'Villes du Sénégal avec un restaurant visible');
select is((select count(*)::int from public.marketplace_lieux() where pays = 'TG'), 0,
  'Un pays sans restaurant visible n''est pas proposé');

-- ---------------------------------------------------------------------------
-- Filtres
-- ---------------------------------------------------------------------------
select is((select array_agg(slug order by slug) from public.marketplace_restaurants(pays_cherche => 'SN')),
  array['dakar-exact', 'thies-centre'], 'Filtre par pays');
select is((select array_agg(slug) from public.marketplace_restaurants(pays_cherche => 'CI', ville_cherchee => 'Man')),
  array['man-centre'], 'Filtre par pays et ville : nom exact');
select is((select count(*)::int from public.marketplace_restaurants(ville_cherchee => 'Man')), 2,
  'Sans pays, la recherche de ville reste souple (anciens liens)');
select is((select count(*)::int from public.marketplace_restaurants(pays_cherche => 'SN', ville_cherchee => 'Man')), 0,
  'Une ville d''un autre pays ne donne rien');
select is((select pays from public.marketplace_restaurants() where slug = 'man-centre'), 'CI', 'Le pays est renvoyé');

-- ---------------------------------------------------------------------------
-- Proximité
-- ---------------------------------------------------------------------------
select is((select array_agg(slug) from public.marketplace_restaurants(
    latitude_client => 14.789, longitude_client => -16.926, plus_proches => true)),
  array['thies-centre', 'dakar-exact', 'man-centre', 'abidjan-une', 'village-inconnu'],
  'Depuis Thiès : du plus proche au plus loin, sans position connue en dernier');
select is((select slug from public.marketplace_restaurants(latitude_client => 14.789, longitude_client => -16.926) limit 1),
  'abidjan-une', 'Sans l''option, le restaurant à la une reste en premier');
select is((select slug from public.marketplace_restaurants(plus_proches => true) limit 1), 'abidjan-une',
  'Sans position, l''ordre habituel est gardé');
select is((select distance_km from public.marketplace_restaurants(latitude_client => 14.789, longitude_client => -16.926)
           where slug = 'thies-centre'), 0.0, 'Sans position exacte : distance depuis le centre de la ville');
select is((select position_exacte from public.marketplace_restaurants() where slug = 'thies-centre'), false,
  'Position approximative signalée');
select is((select position_exacte from public.marketplace_restaurants() where slug = 'dakar-exact'), true,
  'Position exacte signalée');
select is((select distance_km from public.marketplace_restaurants(latitude_client => 14.7167, longitude_client => -17.4677)
           where slug = 'dakar-exact'), 0.0, 'La position exacte du restaurant passe avant celle de la ville');
select is((select distance_km from public.marketplace_restaurants(latitude_client => 0, longitude_client => 0)
           where slug = 'village-inconnu'), null, 'Ville hors liste et sans position : pas de distance');
select is((select array_agg(slug) from public.marketplace_restaurants(pays_cherche => 'CI',
    latitude_client => 14.789, longitude_client => -16.926, plus_proches => true)),
  array['man-centre', 'abidjan-une', 'village-inconnu'], 'Le pays et la proximité se combinent');

select * from finish();
rollback;
