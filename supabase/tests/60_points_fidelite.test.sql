-- Tests : points de fidélité (R16.7).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(38);

insert into auth.users (id, email, raw_user_meta_data, email_confirmed_at) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}', now()),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bob@test.local', '{"prenom":"Bob"}', now()),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'eve@test.local', '{"prenom":"Eve"}', now());
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids as select id as awa, slug, gen_random_uuid() as plat from public.restaurants;
insert into public.produits (id, restaurant_id, nom, prix, visible_marketplace, tva_sur_place_pdm, tva_emporter_pdm)
  select plat, awa, 'Yassa', 1000, true, 1000, 1000 from ids;
update public.modes_commande set actif = true, frais_livraison = case when mode = 'livraison' then 6500 else 0 end;
update public.restaurants set presence_marketplace = 'commande';
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
  select awa, 'livraison', j, '00:00', '23:59' from ids, generate_series(1, 7) j;

create function pg_temp.contenu(cle text, quantite integer, extra jsonb) returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', 'sur_place',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', plat, 'quantite', quantite))) || extra from ids
$$;
-- Commande à la caisse, payée en entier si demandé.
create function pg_temp.vendre(cle text, quantite integer, extra jsonb, payer boolean default true) returns uuid
language plpgsql as $$
declare
  nouvelle uuid;
begin
  select c.id into nouvelle from ids, public.creer_commande(awa, pg_temp.contenu(cle, quantite, extra)) c;
  if payer then
    perform public.enregistrer_encaissement(nouvelle, (select m.id from public.moyens_paiement m where m.rendu_monnaie limit 1),
      (select total - remise from public.commandes where id = nouvelle), cle || '-paiement');
  end if;
  return nouvelle;
end;
$$;
create function pg_temp.en_ligne(cle text, quantite integer, extra jsonb default '{}') returns jsonb language sql as $$
  select public.commander_en_ligne(slug, pg_temp.contenu(cle, quantite, '{"mode": "livraison",
    "client": {"prenom": "Bob", "telephone": "700000000"}, "livraison": {"adresse": "12 rue Carnot"}}'::jsonb || extra)) from ids
$$;
create function pg_temp.solde(qui text) returns integer language sql as $$
  select points from ids, public.chercher_clients(awa, qui)
$$;
grant select on ids to authenticated, anon;
set local role authenticated;

-- Gain
select lives_ok($$ select pg_temp.vendre('cle-gain-0001', 20, '{"client": {"prenom": "Moussa", "telephone": "77 123 45 67"}}', false) $$,
  'Commande de 20 000 F, pas encore payée');
select is(pg_temp.solde('771234567'), 0, 'Aucun point avant le paiement');
select public.enregistrer_encaissement(c.id, (select m.id from public.moyens_paiement m where m.rendu_monnaie limit 1), 20000, 'cle-gain-paie')
  from public.commandes c where c.cle_idempotence = 'cle-gain-0001';
select is(pg_temp.solde('771234567'), 30, 'Trois tranches entières de 6 500 F : 30 points');
select is(pg_temp.solde('mous'), 30, 'Client retrouvé par son nom');
select is(pg_temp.solde('123 45'), 30, 'Client retrouvé par un bout de téléphone');
select is((select count(*)::integer from ids, public.chercher_clients(awa, 'm')), 0, 'Une seule lettre ne cherche rien');
select lives_ok($$ select pg_temp.vendre('cle-gain-0002', 6, '{"client": {"telephone": "771234567"}}') $$, 'Achat de 6 000 F');
select is(pg_temp.solde('mous'), 30, 'Moins d''une tranche : aucun point');
select is((select count(*)::integer from public.clients), 1, 'Même numéro écrit autrement : même client');

-- Utilisation
select throws_ok($$ select pg_temp.vendre('cle-trop-0001', 10, '{"client": {"telephone": "771234567"}, "utiliser_points": true}') $$,
  '22023', 'Il faut 100 points pour la réduction (solde : 30)', 'Pas assez de points');
select lives_ok($$ select pg_temp.vendre('cle-gain-0003', 52, '{"client": {"telephone": "771234567"}}') $$, 'Achat de 52 000 F');
select is(pg_temp.solde('mous'), 110, 'Les points se cumulent');
select throws_ok($$ select pg_temp.vendre('cle-petite-01', 6, '{"client": {"telephone": "771234567"}, "utiliser_points": true}') $$,
  '22023', 'La commande est trop petite pour utiliser 100 points', 'Commande plus petite que la réduction');
select throws_ok($$ select pg_temp.vendre('cle-sans-001', 10, '{"utiliser_points": true}') $$,
  '22023', 'Choisissez le client pour utiliser ses points', 'Il faut un client');
select lives_ok($$ select pg_temp.vendre('cle-util-0001', 10, '{"client": {"telephone": "771234567"}, "utiliser_points": true}', false) $$,
  'Commande avec 100 points');
select results_eq($$ select total, remise, remise_points, points_utilises, motif_remise, total_tva from public.commandes
  where cle_idempotence = 'cle-util-0001' $$, $$ values (10000, 6500, 6500, 100, '100 points de fidélité'::text, 318) $$,
  '6 500 F de réduction, TVA sur le prix réduit');
select is(pg_temp.solde('mous'), 10, 'Les 100 points sont retirés tout de suite');
select lives_ok($$ select pg_temp.vendre('cle-util-0001', 10, '{"client": {"telephone": "771234567"}, "utiliser_points": true}', false) $$, 'Double envoi');
select is(pg_temp.solde('mous'), 10, 'Le double envoi ne retire rien de plus');
select public.annuler_commande(id, 'Client parti') from public.commandes where cle_idempotence = 'cle-util-0001';
select is(pg_temp.solde('mous'), 110, 'Commande annulée : points rendus');

-- Remise à la main, code promo, remboursement
insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, '1234', 10, current_date - 1, current_date + 7 from ids;
select pg_temp.vendre('cle-promo-001', 20, '{"client": {"telephone": "771234567"}, "utiliser_points": true, "code_promo": "1234"}', false);
select results_eq($$ select remise, remise_points, motif_remise from public.commandes where cle_idempotence = 'cle-promo-001' $$,
  $$ values (8500, 6500, 'Code promo 1234 (10 %) + 100 points de fidélité'::text) $$, 'Code promo et points s''additionnent');
select public.appliquer_remise(id, 'montant', 500, 'Geste commercial') from public.commandes where cle_idempotence = 'cle-promo-001';
select is(pg_temp.solde('mous'), 110, 'Une remise à la main remplace les points et les rend');
select pg_temp.vendre('cle-remb-0001', 13, '{"client": {"telephone": "771234567"}}');
select is(pg_temp.solde('mous'), 130, '13 000 F payés : 20 points');
select public.annuler_encaissement(pc.encaissement_id, 'Erreur de saisie') from public.paiements_commandes pc
  join public.commandes c on c.id = pc.commande_id where c.cle_idempotence = 'cle-remb-0001';
select is(pg_temp.solde('mous'), 110, 'Paiement annulé : points repris');

-- Carte de fidélité
select pg_temp.vendre('cle-carte-001', 7, '{"client": {"telephone": "771234567"}, "carte_fidelite": "fid 01"}');
select is((select carte_fidelite from ids, public.chercher_clients(awa, 'fid 01')), 'FID 01', 'La carte est rattachée au client');
select pg_temp.vendre('cle-carte-002', 7, '{"carte_fidelite": "FID 01"}');
select is(pg_temp.solde('fid 01'), 130, 'La carte seule suffit pour cumuler');
select pg_temp.vendre('cle-carte-003', 7, '{"carte_fidelite": "NEUVE-1"}');
select is(pg_temp.solde('neuve-1'), 10, 'Carte inconnue : nouvelle fiche avec ses points');

-- En ligne : un téléphone ne suffit pas pour dépenser les points d'un autre
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000003"}';
select throws_ok($$ select pg_temp.en_ligne('cle-vol-0001', 20, '{"client": {"prenom": "Eve", "telephone": "771234567"}, "utiliser_points": true}') $$,
  '22023', 'Connectez-vous pour utiliser vos points', 'Le téléphone d''un autre ne donne pas ses points');
select is((select public.mes_points_fidelite(awa) from ids), '{"points": null}'::jsonb, 'Compte sans fiche reconnue');
select throws_ok($$ select * from ids, public.chercher_clients(awa, 'mous') $$, '42501', 'Accès refusé', 'Le fichier clients reste fermé');
select is((select count(*)::integer from public.mouvements_fidelite), 0, 'Les mouvements aussi');

-- Compte reconnu après une première commande payée ; les frais de livraison ne comptent pas
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select pg_temp.en_ligne('cle-bob-00001', 65);
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select public.enregistrer_encaissement(c.id, (select m.id from public.moyens_paiement m where m.rendu_monnaie limit 1), 71500, 'cle-bob-paie')
  from public.commandes c where c.cle_idempotence = 'web:cle-bob-00001';
select is(pg_temp.solde('700000000'), 100, 'Produits 65 000 F, livraison 6 500 F : 100 points');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select is((select public.mes_points_fidelite(awa) from ids), '{"points": 100}'::jsonb, 'Bob voit ses points');
select lives_ok($$ select pg_temp.en_ligne('cle-bob-00002', 10, '{"client": {"prenom": "Bob", "telephone": "709999999"}, "utiliser_points": true}') $$,
  'Bob utilise ses points, même avec un autre téléphone');
reset role;
select results_eq($$ select total, remise, frais_livraison from public.commandes where cle_idempotence = 'web:cle-bob-00002' $$,
  $$ values (16500, 6500, 6500) $$, 'Réduction sur les produits, livraison en plus');

-- Réglage et effacement
update public.parametres_restaurants set fidelite_depuis = null;
set local role authenticated;
select is((select public.mes_points_fidelite(awa) from ids), null, 'Fidélité désactivée : rien en ligne');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select pg_temp.vendre('cle-arret-001', 65, '{"client": {"telephone": "771234567"}}');
select is(pg_temp.solde('mous'), 130, 'Fidélité désactivée : plus de nouveaux points, solde gardé');
select public.anonymiser_client(id) from public.clients where carte_fidelite = 'FID 01';
select is((select count(*)::integer from public.clients where carte_fidelite = 'FID 01'), 0, 'La carte s''efface avec les coordonnées');

select * from finish();
rollback;
