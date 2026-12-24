-- Tests : retrait ou livraison un autre jour à la caisse (R8.11).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(7);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;

create temporary table ids as select id as awa, gen_random_uuid() as plat from public.restaurants;
insert into public.produits (id, restaurant_id, nom, prix) select plat, awa, 'Yassa', 3000 from ids;
update public.modes_commande set actif = true;
create function pg_temp.commande(cle text, mode text, extra jsonb default '{}') returns jsonb language sql stable as $$
  select jsonb_build_object('cle', cle, 'mode', mode,
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', plat, 'quantite', 1))) || extra from ids
$$;
create function pg_temp.creer(contenu jsonb) returns uuid language sql as $$
  select c.id from ids, public.creer_commande(awa, contenu) c
$$;
grant select on ids to authenticated;
grant execute on function pg_temp.commande(text, text, jsonb), pg_temp.creer(jsonb) to authenticated;
set local role authenticated;

select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000001', 'emporter', jsonb_build_object(
    'programmee_pour', now() + interval '2 days',
    'client', '{"prenom": "Awa", "nom": "Diop", "telephone": "77 123 45 67"}'::jsonb))) $$,
  'Retrait dans deux jours, sans activer les commandes programmées');
select results_eq($$ select statut::text, programmee_pour, heure_souhaitee from public.commandes
    where cle_idempotence = 'cle-00000001' $$,
  $$ values ('en_attente'::text, now() + interval '2 days', null::timestamptz) $$,
  'La commande attend son lancement');
select throws_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000002', 'emporter',
    jsonb_build_object('programmee_pour', now() + interval '8 days'))) $$,
  '22023', 'Heure de programmation invalide', 'Pas au-delà du délai du restaurant');
select throws_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000003', 'sur_place',
    jsonb_build_object('programmee_pour', now() + interval '2 days'))) $$,
  '22023', 'Les commandes programmées ne sont pas activées', 'Sur place : selon le réglage du restaurant');
select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000004', 'sur_place',
    '{"client": {"prenom": "Awa", "telephone": "77 123 45 67"}}')) $$, 'Sur place avec un client');

reset role;
select results_eq($$ select b ->> 'prenom', b ->> 'nom', b ->> 'telephone' from public.commandes c,
    prive.contenu_bon(c.id, 'ticket_preparation') b where c.cle_idempotence = 'cle-00000001' $$,
  $$ values ('Awa'::text, 'Diop'::text, '77 123 45 67'::text) $$, 'Le bon porte le nom et le téléphone');
select is((select prive.contenu_bon(id, 'ticket_preparation') ->> 'telephone' from public.commandes
    where cle_idempotence = 'cle-00000004'), null, 'Pas de téléphone sur un bon sur place');

select * from finish();
rollback;
