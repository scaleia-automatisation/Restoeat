-- Tests : remises à la caisse, profils et repas employé (R9.21).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(41);

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}', now()),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bob@test.local', '{"prenom":"Bob"}', now()),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'eve@test.local', '{"prenom":"Eve"}', now()),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'zoe@test.local', '{"prenom":"Zoe"}', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000004"}';
select * from public.creer_restaurant('Chez Zoe', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids as select r.id as awa, r.slug, gen_random_uuid() as plat, gen_random_uuid() as bob, gen_random_uuid() as eve
  from public.restaurants r where r.nom = 'Chez Awa';
insert into public.produits (id, restaurant_id, nom, prix, visible_marketplace, tva_sur_place_pdm, tva_emporter_pdm)
  select plat, awa, 'Yassa', 1000, true, 1000, 1000 from ids;
insert into public.employes (id, restaurant_id, utilisateur_id, role_id)
  select bob, awa, 'aaaaaaaa-0000-0000-0000-000000000002'::uuid, (select id from public.roles where code = 'caissier' and restaurant_id is null) from ids
  union all
  select eve, awa, 'aaaaaaaa-0000-0000-0000-000000000003'::uuid, (select id from public.roles where code = 'serveur' and restaurant_id is null) from ids;
update public.modes_commande set actif = true;
update public.restaurants set presence_marketplace = 'commande';
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
  select awa, 'click_collect', j, '00:00', '23:59' from ids, generate_series(1, 7) j;

create function pg_temp.profil(quel text) returns uuid language sql security definer as $$
  select p.id from public.profils_remise p, ids where p.restaurant_id = awa and p.nom = quel
$$;
create function pg_temp.motif() returns uuid language sql security definer as $$
  select m.id from public.motifs_remise m, ids where m.restaurant_id = awa and m.libelle = 'Geste commercial'
$$;
create function pg_temp.contenu(cle text, quantite integer, extra jsonb) returns jsonb language sql as $$
  select jsonb_build_object('cle', cle, 'mode', 'emporter',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', plat, 'quantite', quantite))) || extra from ids
$$;
create function pg_temp.vendre(cle text, quantite integer, remise jsonb, extra jsonb default '{}') returns uuid language sql as $$
  select c.id from ids, public.creer_commande(awa, pg_temp.contenu(cle, quantite, jsonb_build_object('remise', remise) || extra)) c
$$;
create function pg_temp.repas(qui uuid) returns jsonb language sql as $$
  select jsonb_build_object('profil_id', pg_temp.profil('Employé'), 'employe_id', qui)
$$;
create function pg_temp.commande(cle text) returns public.commandes language sql security definer as $$
  select c from public.commandes c where c.cle_idempotence in (cle, 'web:' || cle)
$$;
grant select on ids to authenticated, anon;

-- Réglages par défaut
select is((select count(*)::integer from public.motifs_remise, ids where restaurant_id = awa), 5, 'Cinq motifs proposés au départ');
select results_eq($$ select nom, valeur, employe from public.profils_remise, ids where restaurant_id = awa order by cree_le $$,
  $$ values ('Famille'::text, 0, false), ('Pro', 0, false), ('Fidèle', 0, false), ('Ambassadeur', 0, false), ('Employé', 0, true) $$,
  'Cinq profils, aucune remise tant que le propriétaire n''a rien réglé');

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select throws_ok($$ select pg_temp.vendre('cle-zero-0001', 10, jsonb_build_object('profil_id', pg_temp.profil('Famille'))) $$,
  '22023', 'Ce profil de remise n''est plus disponible', 'Un profil sans montant ne sert pas');
update public.profils_remise set valeur = 20 where nom = 'Famille';
update public.profils_remise set type = 'montant', valeur = 3000 where nom = 'Pro';
update public.profils_remise set valeur = 50 where nom = 'Employé';
select throws_ok($$ update public.profils_remise set valeur = 101 where nom = 'Famille' $$, '23514', null, 'Pas plus de 100 %');
select throws_ok($$ insert into public.profils_remise (restaurant_id, nom) select awa, 'famille' from ids $$, '23505', null, 'Pas deux profils du même nom');
delete from public.profils_remise where nom = 'Employé';
select isnt(pg_temp.profil('Employé'), null, 'Le profil employé ne se supprime pas');

insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, '1234', 10, current_date - 1, current_date + 7 from ids;

-- Le caissier accorde, il ne règle pas
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
update public.profils_remise set valeur = 90 where nom = 'Famille';
select is((select valeur from public.profils_remise where nom = 'Famille'), 20, 'Le caissier ne change pas les montants');
select throws_ok($$ insert into public.motifs_remise (restaurant_id, libelle) select awa, 'Copain' from ids $$, '42501', null, 'Ni les motifs');
select lives_ok($$ select pg_temp.vendre('cle-pour-0001', 10, jsonb_build_object('pourcentage', 15, 'motif_id', pg_temp.motif())) $$, 'Remise de 15 %');
select results_eq($$ select total, remise, motif_remise, remise_libelle, total_tva from pg_temp.commande('cle-pour-0001') $$,
  $$ values (10000, 1500, 'Geste commercial (15 %)'::text, 'Remise (-15 %)'::text, 773) $$, 'Montant, motif, libellé et TVA');
select is((select nouveau from public.historique_commandes h where h.commande_id = (pg_temp.commande('cle-pour-0001')).id and h.evenement = 'remise'),
  '1500 · Geste commercial (15 %)', 'La remise est dans l''historique');
select throws_ok($$ select pg_temp.vendre('cle-pour-0002', 10, jsonb_build_object('pourcentage', 50, 'motif_id', pg_temp.motif())) $$,
  '22023', 'Choisissez une remise de 5, 10, 15 ou 20 %', 'Seulement 5, 10, 15 ou 20 %');
select throws_ok($$ select pg_temp.vendre('cle-pour-0003', 10, '{"pourcentage": 10}') $$,
  '22023', 'Choisissez le motif de la remise', 'Motif obligatoire');
select throws_ok($$ select pg_temp.vendre('cle-pour-0004', 10, jsonb_build_object('pourcentage', 10, 'motif_id', (select pg_temp.motif())), '{"code_promo": "1234"}') $$,
  '22023', 'Code promo ou remise : une seule réduction par commande', 'Pas de cumul avec un code promo');

-- Profils
select pg_temp.vendre('cle-prof-0001', 10, jsonb_build_object('profil_id', pg_temp.profil('Famille')));
select results_eq($$ select remise, motif_remise, remise_libelle from pg_temp.commande('cle-prof-0001') $$,
  $$ values (2000, 'Profil Famille (20 %)'::text, 'Remise Famille (-20 %)'::text) $$, 'Remise du profil en pourcentage');
select pg_temp.vendre('cle-prof-0002', 10, jsonb_build_object('profil_id', pg_temp.profil('Pro')));
select results_eq($$ select remise, remise_libelle from pg_temp.commande('cle-prof-0002') $$,
  $$ values (3000, 'Remise Pro'::text) $$, 'Remise du profil en montant');
select pg_temp.vendre('cle-prof-0003', 2, jsonb_build_object('profil_id', pg_temp.profil('Pro')));
select results_eq($$ select total, remise, statut_paiement::text from pg_temp.commande('cle-prof-0003') $$,
  $$ values (2000, 2000, 'payee'::text) $$, 'Jamais plus que le prix ; plus rien à payer');
select is((public.suivi_commande((pg_temp.commande('cle-prof-0001')).code_suivi)) ->> 'remise_libelle', 'Remise Famille (-20 %)', 'Le suivi du client montre la remise');
select ok((public.suivi_commande((pg_temp.commande('cle-pour-0001')).code_suivi))::text not like '%Geste commercial%', 'Le motif reste interne');
select public.emettre_ticket((pg_temp.commande('cle-prof-0001')).id);
select is((select t.contenu ->> 'remise_libelle' from public.tickets t where t.commande_id = (pg_temp.commande('cle-prof-0001')).id),
  'Remise Famille (-20 %)', 'Le ticket aussi');

-- Un repas par employé et par jour
select throws_ok($$ select pg_temp.vendre('cle-empl-0001', 4, pg_temp.repas(null)) $$,
  '22023', 'Choisissez l''employé qui prend ce repas', 'Il faut dire quel employé');
select lives_ok($$ select pg_temp.vendre('cle-empl-0002', 4, pg_temp.repas((select bob from ids))) $$, 'Premier repas de Bob');
select results_eq($$ select remise, motif_remise, remise_libelle from pg_temp.commande('cle-empl-0002') $$,
  $$ values (2000, 'Profil Employé (50 %) · Bob'::text, 'Remise Employé (-50 %)'::text) $$, 'Remise employé, nom gardé en interne');
select throws_ok($$ select pg_temp.vendre('cle-empl-0003', 4, pg_temp.repas((select bob from ids))) $$,
  '22023', 'Bob a déjà eu son repas employé aujourd''hui : un seul par jour', 'Second repas refusé');
select is((pg_temp.commande('cle-empl-0003')).id, null, 'La commande refusée n''est pas enregistrée');
select results_eq($$ select nom, repas_pris from ids, public.employes_remise(awa) $$,
  $$ values ('Awa'::text, false), ('Bob', true), ('Eve', false) $$, 'La liste montre qui a déjà mangé');
select lives_ok($$ select pg_temp.vendre('cle-empl-0004', 4, pg_temp.repas((select eve from ids))) $$, 'Un autre employé peut prendre le sien');
reset role;
update public.commandes set jour_service = jour_service - 1, numero = 900, numero_affiche = 'E900' where cle_idempotence = 'cle-empl-0004';
set local role authenticated;
select lives_ok($$ select pg_temp.vendre('cle-empl-0005', 4, pg_temp.repas((select eve from ids))) $$, 'Le repas d''hier ne compte pas');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.annuler_commande((pg_temp.commande('cle-empl-0002')).id, 'Erreur');
select lives_ok($$ select pg_temp.vendre('cle-empl-0006', 4, pg_temp.repas((select bob from ids))) $$, 'Commande annulée : le repas est rendu');

-- Commande déjà enregistrée (comptoir, fiche)
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select pg_temp.vendre('cle-apres-001', 10, null);
select is(public.accorder_remise((pg_temp.commande('cle-apres-001')).id, jsonb_build_object('pourcentage', 10, 'motif_id', pg_temp.motif())), 1000, 'Remise après coup');
select throws_ok($$ select public.accorder_remise((pg_temp.commande('cle-apres-001')).id, pg_temp.repas((select bob from ids))) $$,
  '22023', 'Bob a déjà eu son repas employé aujourd''hui : un seul par jour', 'La règle vaut aussi après coup');
select lives_ok($$ select public.accorder_remise((pg_temp.commande('cle-empl-0006')).id, pg_temp.repas((select bob from ids))) $$, 'Même commande : pas un second repas');
select is(public.accorder_remise((pg_temp.commande('cle-empl-0006')).id, null), 0, 'La remise se retire');
select lives_ok($$ select public.accorder_remise((pg_temp.commande('cle-apres-001')).id, pg_temp.repas((select bob from ids))) $$, 'et le repas redevient disponible');
select throws_ok($$ select public.appliquer_remise((pg_temp.commande('cle-apres-001')).id, 'montant', 5000, 'Geste') $$,
  '42501', 'Vous n''avez pas le droit d''accorder une remise', 'La remise libre reste au responsable');

-- Serveur, autre restaurant, commande en ligne
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000003"}';
select throws_ok($$ select pg_temp.vendre('cle-serv-0001', 10, jsonb_build_object('profil_id', pg_temp.profil('Famille'))) $$,
  '42501', 'Vous n''avez pas le droit d''accorder une remise', 'Le serveur n''accorde pas de remise');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000004"}';
select is((select count(*)::integer from public.profils_remise, ids where restaurant_id = awa), 0, 'Un autre restaurant ne voit rien');
select throws_ok($$ select * from ids, public.employes_remise(awa) $$, '42501', 'Accès refusé', 'ni l''équipe');
select public.commander_en_ligne(slug, pg_temp.contenu('cle-ligne-001', 10, jsonb_build_object('mode', 'click_collect',
  'client', '{"prenom": "Zoe", "telephone": "700000000"}'::jsonb, 'remise', jsonb_build_object('profil_id', pg_temp.profil('Famille'))))) from ids;
select is((pg_temp.commande('cle-ligne-001')).remise, 0, 'En ligne, personne ne s''accorde une remise');

-- Profil sur la fiche client
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select public.definir_profil_client((select id from public.clients where telephone = '700000000'), pg_temp.profil('Famille'));
select is((select profil_remise_id from ids, public.chercher_clients(awa, '700000000')), pg_temp.profil('Famille'), 'La caisse retrouve le profil du client');
select throws_ok($$ select public.definir_profil_client((select id from public.clients where telephone = '700000000'), pg_temp.profil('Employé')) $$,
  '22023', 'Profil inconnu', 'Le profil employé ne va pas sur une fiche client');

select * from finish();
rollback;
