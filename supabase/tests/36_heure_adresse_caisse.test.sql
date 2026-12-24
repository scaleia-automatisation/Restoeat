-- Tests : adresse et heure souhaitée à la caisse (R8.11).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(12);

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

select throws_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000001', 'livraison', '{"livraison": {"adresse": "  "}}')) $$,
  '22023', 'Indiquez l''adresse de livraison', 'Une livraison demande une adresse');
select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000002', 'livraison')) $$,
  'La version du site qui n''envoie pas encore l''adresse continue de fonctionner');
select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000003', 'livraison', jsonb_build_object(
    'livraison', '{"adresse": "12 rue Carnot", "indications": "2e étage"}'::jsonb,
    'heure_souhaitee', now() + interval '1 hour'))) $$, 'Livraison avec adresse et heure');
select results_eq($$ select adresse_livraison, indications_livraison, heure_souhaitee, statut::text
    from public.commandes where cle_idempotence = 'cle-00000003' $$,
  $$ values ('12 rue Carnot'::text, '2e étage'::text, now() + interval '1 hour', 'nouvelle') $$,
  'Adresse et heure enregistrées ; la commande part tout de suite en préparation');
select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000004', 'emporter',
    jsonb_build_object('heure_souhaitee', now() + interval '30 minutes', 'livraison', '{"adresse": "12 rue Carnot"}'::jsonb))) $$,
  'Retrait avec une heure');
select results_eq($$ select adresse_livraison, heure_souhaitee from public.commandes where cle_idempotence = 'cle-00000004' $$,
  $$ values (null::text, now() + interval '30 minutes') $$, 'Pas d''adresse pour une commande à emporter');
select throws_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000005', 'emporter',
    jsonb_build_object('heure_souhaitee', now() - interval '1 hour'))) $$,
  '22023', 'L''heure souhaitée est déjà passée : choisissez-en une autre', 'Une heure passée est refusée');
select throws_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000006', 'emporter',
    jsonb_build_object('heure_souhaitee', now() + interval '2 days'))) $$,
  '22023', 'Heure souhaitée invalide', 'Au-delà de 24 heures, c''est une commande programmée');
select lives_ok($$ select pg_temp.creer(pg_temp.commande('cle-00000007', 'sur_place',
    jsonb_build_object('heure_souhaitee', now() + interval '1 hour'))) $$, 'Sur place');
select is((select heure_souhaitee from public.commandes where cle_idempotence = 'cle-00000007'), null,
  'L''heure est ignorée sur place');

reset role;
select is((select prive.contenu_bon(id, 'ticket_preparation') -> 'livraison' ->> 'adresse'
    from public.commandes where cle_idempotence = 'cle-00000003'), '12 rue Carnot', 'Le bon porte l''adresse');
select is((select (prive.contenu_bon(id, 'ticket_preparation') ->> 'pour_le')::timestamptz
    from public.commandes where cle_idempotence = 'cle-00000003'), now() + interval '1 hour', 'Le bon porte l''heure');

select * from finish();
rollback;
