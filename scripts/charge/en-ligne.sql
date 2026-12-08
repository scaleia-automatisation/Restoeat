-- Une commande en ligne (click & collect) par un visiteur, téléphone différent à chaque fois.
\set a random(1, 20)
\set t random(100000, 999999)
begin;
set local role anon;
set local request.jwt.claims = '{}';
select public.commander_en_ligne('midi-charge', jsonb_build_object('cle', gen_random_uuid(),
  'mode', 'click_collect', 'client', jsonb_build_object('prenom', 'Client', 'telephone', '77 ' || :t),
  'lignes', jsonb_build_array(jsonb_build_object('produit_id',
    (select id from public.charge_produits where n = :a), 'quantite', 1))));
commit;
