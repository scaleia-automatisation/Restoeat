-- Tests : codes promo (R9.19) et carte de fidélité (R16.6).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(34);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bob@test.local', '{"prenom":"Bob"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids as select id as awa, slug, gen_random_uuid() as plat from public.restaurants;
insert into public.produits (id, restaurant_id, nom, prix, visible_marketplace, tva_sur_place_pdm, tva_emporter_pdm)
  select plat, awa, 'Yassa', 2505, true, 1000, 1000 from ids;
update public.modes_commande set actif = true, frais_livraison = case when mode = 'livraison' then 1000 else 0 end;
update public.restaurants set presence_marketplace = 'commande';
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
  select awa, 'livraison', j, '00:00', '23:59' from ids, generate_series(1, 7) j;

create function pg_temp.commande(cle text, mode text, extra jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', mode,
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', plat, 'quantite', 1))) || extra from ids
$$;
create function pg_temp.creer(contenu jsonb) returns uuid language sql as $$
  select c.id from ids, public.creer_commande(awa, contenu) c
$$;
create function pg_temp.en_ligne(cle text, mode text, extra jsonb) returns jsonb language sql as $$
  select public.commander_en_ligne(slug, pg_temp.commande(cle, mode,
    '{"client": {"prenom": "Awa", "telephone": "771234567"}, "livraison": {"adresse": "12 rue Carnot"}}'::jsonb || extra)) from ids
$$;
grant select on ids to authenticated, anon;
grant execute on function pg_temp.commande(text, text, jsonb), pg_temp.creer(jsonb), pg_temp.en_ligne(text, text, jsonb)
  to authenticated, anon;
set local role authenticated;

-- Gestion des codes
select lives_ok($$ insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, v.code, v.p, current_date + v.d, current_date + v.f from ids, (values
    ('1234', 10, 0, 7), ('0042', 100, 0, 0), ('1111', 20, -9, -2), ('2222', 20, 3, 9), ('3333', 50, 0, 7)) v(code, p, d, f) $$,
  'Le propriétaire crée des codes');
select throws_ok($$ insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, '12a4', 10, current_date, current_date from ids $$, '23514', null, 'Quatre chiffres exactement');
select throws_ok($$ insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, '1234', 10, current_date, current_date from ids $$, '23505', null, 'Un code ne sert qu''une fois par restaurant');
select throws_ok($$ insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, '5555', 0, current_date, current_date from ids $$, '23514', null, 'Au moins 1 %');
select throws_ok($$ insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, '5555', 10, current_date, current_date - 1 from ids $$, '23514', null, 'La fin suit le début');
update public.codes_promo set actif = false where code = '3333';

-- Caisse
select is((select public.verifier_code_promo(awa, '1234') from ids), '{"pourcentage": 10}', 'Code valable');
select is((select public.verifier_code_promo(awa, '9999') ->> 'erreur' from ids), 'Code promo inconnu', 'Code inconnu');
select is((select public.verifier_code_promo(awa, '1111') ->> 'erreur' from ids), 'Ce code promo n''est plus valable', 'Code expiré');
select is((select public.verifier_code_promo(awa, '2222') ->> 'erreur' from ids), 'Ce code promo n''est pas encore valable', 'Code à venir');
select is((select public.verifier_code_promo(awa, '3333') ->> 'erreur' from ids), 'Ce code promo n''est plus valable', 'Code désactivé');

select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000001', 'sur_place',
  '{"code_promo": "1234", "carte_fidelite": " ab-12   34 "}')) $$, 'Commande avec code promo et carte');
select results_eq($$ select total, remise, code_promo, code_promo_pourcentage::integer, carte_fidelite, statut_paiement::text, corrigee
    from public.commandes where cle_idempotence = 'cle-00000001' $$,
  $$ values (2505, 251, '1234'::text, 10, 'AB-12 34'::text, 'non_payee'::text, false) $$, 'Réduction de 10 % arrondie, carte rangée');
select is((select total_tva from public.commandes where cle_idempotence = 'cle-00000001'), 205, 'TVA calculée sur le prix réduit');
select throws_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000002', 'sur_place', '{"code_promo": "1111"}')) $$,
  '22023', 'Ce code promo n''est plus valable', 'La base refuse un code expiré');
select is((select count(*)::integer from public.commandes where cle_idempotence = 'cle-00000002'), 0, 'Et n''enregistre rien');
select throws_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000003', 'sur_place', '{"carte_fidelite": "é!"}')) $$,
  '22023', 'Code de carte de fidélité invalide', 'Carte invalide');
select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000001', 'sur_place', '{"code_promo": "0042"}')) $$, 'Double envoi');
select is((select remise from public.commandes where cle_idempotence = 'cle-00000001'), 251, 'Le double envoi ne change pas la réduction');
select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000004', 'sur_place', '{"code_promo": "0042"}')) $$, 'Commande offerte');
select is((select statut_paiement::text from public.commandes where cle_idempotence = 'cle-00000004'), 'payee',
  'Rien à payer : la commande est payée');
select is((select chiffre_affaires from ids, public.resume_journee(awa)), 2254::bigint, 'Le chiffre d''affaires déduit les réductions');

-- Ticket et remise à la main
select lives_ok($$ select public.emettre_ticket(id) from public.commandes where cle_idempotence = 'cle-00000001' $$,
  'Ticket émis');
select is((select t.contenu ->> 'code_promo' from public.tickets t join public.commandes c on c.id = t.commande_id
    where c.cle_idempotence = 'cle-00000001'),
  '1234', 'Le ticket porte le code promo');
select lives_ok($$ select public.appliquer_remise(id, 'montant', 500, 'Geste') from public.commandes
  where cle_idempotence = 'cle-00000001' $$, 'Remise à la main');
select results_eq($$ select remise, code_promo from public.commandes where cle_idempotence = 'cle-00000001' $$,
  $$ values (500, null::text) $$, 'Elle remplace le code promo');

-- Un autre utilisateur ne voit ni ne crée de code
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select is((select count(*)::integer from public.codes_promo), 0, 'Codes invisibles hors du restaurant');
select throws_ok($$ insert into public.codes_promo (restaurant_id, code, pourcentage, debut_le, fin_le)
  select awa, '7777', 10, current_date, current_date from ids $$, '42501', null, 'Création refusée hors du restaurant');

-- En ligne
set local role anon;
set local request.jwt.claims = '{}';
select is(pg_temp.en_ligne('cle-00000010', 'livraison', '{"code_promo": "9999"}') ->> 'erreur', 'Code promo inconnu',
  'En ligne, un mauvais code n''enregistre rien');
select ok(pg_temp.en_ligne('cle-00000011', 'livraison', '{"code_promo": "1234", "carte_fidelite": "FID-7"}') ? 'code_suivi',
  'En ligne, un bon code passe');
reset role;
select results_eq($$ select total, remise, frais_livraison, carte_fidelite, statut::text from public.commandes
    where cle_idempotence = 'web:cle-00000011' $$,
  $$ values (3505, 251, 1000, 'FID-7'::text, 'en_attente'::text) $$, 'La réduction ne touche pas les frais de livraison');
select is((select b ->> 'remise' || ' ' || (b ->> 'total') || ' ' || (b ->> 'code_promo') from public.commandes c,
    prive.contenu_bon(c.id, 'ticket_client') b where c.cle_idempotence = 'web:cle-00000011'), '251 3254 1234',
  'Le bon du client montre la réduction');
select is((select public.suivi_commande(code_suivi) ->> 'code_promo' from public.commandes
    where cle_idempotence = 'web:cle-00000011'), '1234', 'Le suivi montre le code promo');

insert into public.essais_codes_promo (restaurant_id) select awa from ids, generate_series(1, 30);
set local role anon;
select is((select public.verifier_code_promo(awa, '1234') ->> 'erreur' from ids),
  'Trop de codes essayés : réessayez dans quelques minutes', 'Les essais en ligne sont limités');
reset role;
select public.anonymiser_client(client_id) from (select set_config('request.jwt.claims',
  '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}', true)) j, public.commandes where cle_idempotence = 'web:cle-00000011';
select is((select carte_fidelite from public.commandes where cle_idempotence = 'web:cle-00000011'), null,
  'La carte disparaît avec les coordonnées du client');

select * from finish();
rollback;
