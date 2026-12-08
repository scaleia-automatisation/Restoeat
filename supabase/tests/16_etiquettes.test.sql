-- Tests du bloc B16 : étiquettes individuelles (R15.6).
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

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants;
insert into ids values ('jus', gen_random_uuid()), ('burger', gen_random_uuid()), ('salade', gen_random_uuid()),
  ('froid', gen_random_uuid());
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.categories (id, restaurant_id, nom, position) values (pg_temp.id('froid'), pg_temp.id('awa'), 'Froid', 99);
insert into public.produits (id, restaurant_id, nom, prix, tva_sur_place_pdm, imprime_etiquette, categorie_id) values
  (pg_temp.id('jus'), pg_temp.id('awa'), 'Jus de bissap', 1000, 1800, true, null),
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000, 1800, false, null),
  (pg_temp.id('salade'), pg_temp.id('awa'), 'Salade', 2000, 1800, false, pg_temp.id('froid'));
update public.parametres_restaurants set mode_sortie_commandes = 'impression_et_affichage'
where restaurant_id = pg_temp.id('awa');
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'premium')
where restaurant_id = pg_temp.id('awa');
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

create function pg_temp.commande(cle text, lignes jsonb) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'emporter',
    'client', jsonb_build_object('prenom', 'Moussa'), 'lignes', lignes))
$$;
grant execute on function pg_temp.commande(text, jsonb) to authenticated;
create function pg_temp.etiquettes(commande text) returns setof jsonb language sql stable as $$
  select contenu from public.files_impression
  where commande_id = pg_temp.id(commande) and document = 'etiquette' order by (contenu ->> 'rang')::int
$$;
grant execute on function pg_temp.etiquettes(text) to authenticated;

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into public.imprimantes (restaurant_id, nom, adresse_ip, usage, langage, etiquette_largeur_mm, etiquette_hauteur_mm)
values (pg_temp.id('awa'), 'Étiquettes', '192.168.1.60', 'etiquette', 'tspl', 58, 40);
insert into public.imprimantes (restaurant_id, nom, adresse_ip) values (pg_temp.id('awa'), 'Caisse', '192.168.1.50');
insert into ids select case usage when 'etiquette' then 'imp_etiq' else 'imp_caisse' end, id from public.imprimantes;

-- ---------------------------------------------------------------------------
-- Règles
-- ---------------------------------------------------------------------------
select throws_ok($$ insert into public.regles_impression (restaurant_id, imprimante_id, document)
  values (pg_temp.id('awa'), pg_temp.id('imp_caisse'), 'etiquette') $$, '22023',
  'Les étiquettes vont sur une imprimante d''étiquettes, les tickets sur une imprimante de tickets',
  'Pas d''étiquettes sur l''imprimante de tickets');
select throws_ok($$ insert into public.regles_impression (restaurant_id, imprimante_id, document)
  values (pg_temp.id('awa'), pg_temp.id('imp_etiq'), 'ticket_client') $$, '22023', null,
  'Pas de ticket sur l''imprimante d''étiquettes');
select lives_ok($$ insert into public.regles_impression (restaurant_id, imprimante_id, document)
  values (pg_temp.id('awa'), pg_temp.id('imp_etiq'), 'etiquette') $$, 'Étiquettes des produits marqués');

-- ---------------------------------------------------------------------------
-- Une étiquette par unité de produit marqué (R15.6)
-- ---------------------------------------------------------------------------
insert into ids values ('c1', pg_temp.commande('commande-01', jsonb_build_array(
  jsonb_build_object('produit_id', pg_temp.id('jus'), 'quantite', 2),
  jsonb_build_object('produit_id', pg_temp.id('burger'), 'quantite', 1))));
select is((select count(*)::int from pg_temp.etiquettes('c1')), 2, 'Deux jus : deux étiquettes, rien pour le burger');
select results_eq($$ select contenu ->> 'nom', (contenu ->> 'rang')::int, (contenu ->> 'total')::int, contenu ->> 'prenom'
    from pg_temp.etiquettes('c1') c(contenu) $$,
  $$ values ('Jus de bissap'::text, 1, 2, 'Moussa'::text), ('Jus de bissap'::text, 2, 2, 'Moussa'::text) $$,
  'Chaque étiquette porte le produit, son rang et le prénom');
reset role;
select is(prive.creer_travaux(pg_temp.id('c1'), 'commande_validee'), 0, 'Jamais deux fois la même étiquette');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';

-- Règle par catégorie (Premium) : tous les produits de la catégorie, marqués ou non.
delete from public.regles_impression;
insert into public.regles_impression (restaurant_id, imprimante_id, document, categorie_id, copies)
values (pg_temp.id('awa'), pg_temp.id('imp_etiq'), 'etiquette', pg_temp.id('froid'), 2);
insert into ids values ('c2', pg_temp.commande('commande-02', jsonb_build_array(
  jsonb_build_object('produit_id', pg_temp.id('salade'), 'quantite', 1),
  jsonb_build_object('produit_id', pg_temp.id('jus'), 'quantite', 1))));
select is((select count(*)::int from pg_temp.etiquettes('c2')), 2, 'La salade de la catégorie, en 2 exemplaires');
select is((select count(*)::int from pg_temp.etiquettes('c2') e where e ->> 'nom' = 'Salade'), 2,
  'Seulement la catégorie choisie');

-- ---------------------------------------------------------------------------
-- À la demande
-- ---------------------------------------------------------------------------
select is(public.imprimer_etiquettes(pg_temp.id('c1'), pg_temp.id('imp_etiq')), 3,
  'Toutes les unités de la commande à la demande');
select is((select count(*)::int from public.files_impression where commande_id = pg_temp.id('c1')
  and document = 'etiquette' and duplicata), 3, 'Déjà imprimées : DUPLICATA');
select throws_ok($$ select public.imprimer_etiquettes(pg_temp.id('c1'), pg_temp.id('imp_caisse')) $$, '22023',
  'Choisissez une imprimante d''étiquettes', 'Imprimante d''étiquettes obligatoire');
select throws_ok($$ select public.imprimer_document(pg_temp.id('c1'), pg_temp.id('imp_etiq'), 'ticket_client') $$,
  '22023', 'Ce document ne peut pas sortir sur cette imprimante', 'Pas de ticket sur l''imprimante d''étiquettes');
select lives_ok($$ select public.imprimer_test(pg_temp.id('imp_etiq')) $$, 'Test possible sur l''imprimante d''étiquettes');

-- Format transmis au Bridge
reset role;
insert into auth.users (id, email) values ('dddddddd-0000-0000-0000-000000000004', 'pont@appareils.restoeat.local');
insert into public.appareils (restaurant_id, type, nom, utilisateur_id)
values (pg_temp.id('awa'), 'pont_impression', 'Print Bridge', 'dddddddd-0000-0000-0000-000000000004');
set local role authenticated;
set local request.jwt.claims = '{"sub":"dddddddd-0000-0000-0000-000000000004"}';
select results_eq($$ select i ->> 'langage', (i ->> 'etiquette_largeur_mm')::int, (i ->> 'etiquette_hauteur_mm')::int
    from jsonb_array_elements(public.pont_travaux() -> 'imprimantes') i where i ->> 'usage' = 'etiquette' $$,
  $$ values ('tspl'::text, 58, 40) $$, 'Le Bridge reçoit le langage et le format des étiquettes');

select * from finish();
rollback;
