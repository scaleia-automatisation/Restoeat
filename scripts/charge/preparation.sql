-- Données du test de charge « service du midi » : 1 restaurant, 20 produits, moyens de paiement.
insert into auth.users (id, email, raw_user_meta_data) values
  ('cccccccc-0000-0000-0000-000000000001', 'charge@test.local', '{"prenom":"Charge"}');
set role authenticated;
set request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Midi Charge', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
reset role;
insert into public.produits (restaurant_id, nom, prix)
select r.id, 'Plat ' || g, 1000 + g * 100 from public.restaurants r, generate_series(1, 20) g
where r.slug = 'midi-charge';
update public.restaurants set presence_marketplace = 'commande' where slug = 'midi-charge';
update public.modes_commande set actif = true
where restaurant_id = (select id from public.restaurants where slug = 'midi-charge') and mode = 'click_collect';
insert into public.horaires_restaurants (restaurant_id, mode, jour_semaine, heure_ouverture, heure_fermeture)
select r.id, m, j, '00:00', '23:59' from public.restaurants r, generate_series(1, 7) j,
  unnest(array['click_collect', 'sur_place', 'emporter']::public.mode_commande[]) m
where r.slug = 'midi-charge';
create table if not exists public.charge_produits as
  select row_number() over (order by p.id) as n, p.id, p.restaurant_id from public.produits p
  join public.restaurants r on r.id = p.restaurant_id where r.slug = 'midi-charge';
alter table public.charge_produits enable row level security;
create policy charge_lecture on public.charge_produits for select using (true);
grant select on public.charge_produits to authenticated, anon;
