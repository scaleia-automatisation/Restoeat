-- Tests de l'historique des commandes : totaux, jours, tranche de 2 heures, droits.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(15);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'serge@test.local', '{"prenom":"Serge"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Abidjan', 'CI', 'XOF', 'Africa/Lagos');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where slug = 'chez-awa';
grant select on ids to authenticated;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
  select (select valeur from ids), 'aaaaaaaa-0000-0000-0000-000000000003', id
  from public.roles where code = 'serveur' and restaurant_id is null;

-- Lagos = UTC+1 : 11 h 30 UTC est 12 h 30 au restaurant.
insert into public.commandes (restaurant_id, numero, jour_service, mode, statut, total, remise, total_tva,
    cle_idempotence, cree_le, annulee_le, test)
select (select valeur from ids), n, jour::date, 'emporter', statut::public.statut_commande, total, remise, 0,
  'histo-' || jour || '-' || n, cree::timestamptz,
  case when statut = 'annulee' then now() end, essai
from (values
  (1, '2026-03-02', 'recuperee', 2500, 500, '2026-03-02 11:30+00', false),
  (2, '2026-03-02', 'recuperee', 3000, 0, '2026-03-02 12:10+00', false),
  (3, '2026-03-02', 'annulee', 9000, 0, '2026-03-02 18:00+00', false),
  (4, '2026-03-02', 'recuperee', 7000, 0, '2026-03-02 18:00+00', true),
  (1, '2026-03-03', 'nouvelle', 4000, 0, '2026-03-03 12:59+00', false),
  (2, '2026-03-03', 'recuperee', 1000, 0, '2026-03-03 18:15+00', false),
  (1, '2026-03-09', 'recuperee', 5000, 0, '2026-03-09 18:15+00', false)
) v(n, jour, statut, total, remise, cree, essai);

-- Payée 2 000 ; payée 3 000 puis remboursée ; acompte de 1 500 sur 4 000 ; 1 000 non payée.
update public.commandes set montant_paye = 2000, statut_paiement = 'payee'
  where cle_idempotence = 'histo-2026-03-02-1';
update public.commandes set montant_paye = 3000, montant_rembourse = 3000, statut_paiement = 'remboursee'
  where cle_idempotence = 'histo-2026-03-02-2';
update public.commandes set montant_paye = 1500, statut_paiement = 'partiellement_payee'
  where cle_idempotence = 'histo-2026-03-03-1';

set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
create temporary table r as select public.historique_periode((select valeur from ids), '2026-03-02', '2026-03-03') j;
select is((select j ->> 'chiffre_affaires' from r), '10000', 'Total moins remises, sans annulée, test ni autre jour');
select is((select j ->> 'paye' from r), '3500', 'Payé : paiements complets et acomptes');
select is((select j ->> 'non_paye' from r), '3500', 'Non payé : ce qui reste dû');
select is((select j ->> 'rembourse' from r), '3000', 'Une commande remboursée n''est pas « non payée »');
select is((select j ->> 'commandes' from r), '4', 'Nombre de commandes');
select is((select j ->> 'annulees' from r), '1', 'Annulées à part');
select is((select j ->> 'panier_moyen' from r), '2500', 'Panier moyen');
select is((select j -> 'tranche' from r), '{"heure":12,"commandes":3}'::jsonb,
  'Tranche de 12 h à 14 h, à l''heure du restaurant');
select is((select j -> 'jours' -> 0 ->> 'jour' from r), '2026-03-03', 'Le jour le plus récent d''abord');
select is((select j -> 'jours' -> 1 ->> 'chiffre_affaires' from r), '5000', 'Total du 2 mars');
select is(public.historique_periode((select valeur from ids), '2026-01-01', '2026-01-02') -> 'tranche',
  'null'::jsonb, 'Aucune tranche sans commande');
select throws_ok($$ select public.historique_periode((select valeur from ids), '2026-03-03', '2026-03-02') $$,
  '22023', 'Période invalide', 'Dates inversées refusées');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000003"}';
select is(public.historique_periode((select valeur from ids), '2026-03-02', '2026-03-03') ->> 'commandes', '4',
  'Un serveur voit le nombre de commandes');
select is(public.historique_periode((select valeur from ids), '2026-03-02', '2026-03-03') ->> 'chiffre_affaires',
  null, 'Mais pas le chiffre d''affaires');
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000002"}';
select throws_ok($$ select public.historique_periode((select valeur from ids), '2026-03-02', '2026-03-03') $$,
  '42501', 'Accès refusé', 'Bruno n''y a pas accès');

select * from finish();
rollback;
