-- Une commande à la caisse (2 à 4 lignes), comme un serveur pendant le rush.
\set a random(1, 20)
\set b random(1, 20)
\set q random(1, 3)
begin;
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000001"}';
select public.creer_commande((select restaurant_id from public.charge_produits limit 1),
  jsonb_build_object('cle', gen_random_uuid(), 'mode', 'emporter',
    'lignes', jsonb_build_array(
      jsonb_build_object('produit_id', (select id from public.charge_produits where n = :a), 'quantite', :q),
      jsonb_build_object('produit_id', (select id from public.charge_produits where n = :b), 'quantite', 1))));
commit;
