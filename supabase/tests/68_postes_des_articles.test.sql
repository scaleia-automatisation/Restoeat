-- Tests : postes de préparation des articles (R5.24, R11.1).
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = extensions, public;

select plan(19);

insert into auth.users (id, email, raw_user_meta_data) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'awa@test.local', '{"prenom":"Awa"}'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bruno@test.local', '{"prenom":"Bruno"}'),
  ('cccccccc-0000-0000-0000-000000000003', 'kofi@test.local', '{"prenom":"Kofi"}');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
select * from public.creer_restaurant('Chez Awa', 'Dakar', 'SN', 'XOF', 'Africa/Dakar');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select * from public.creer_restaurant('Chez Bruno', 'Douala', 'CM', 'XAF', 'Africa/Douala');
reset role;

create temporary table ids (cle text primary key, valeur uuid);
insert into ids select 'awa', id from public.restaurants where nom = 'Chez Awa';
insert into ids select 'bruno', id from public.restaurants where nom = 'Chez Bruno';
insert into ids select c, gen_random_uuid() from unnest(array['burger', 'wrap', 'soda', 'etape_burger', 'etape_wrap',
  'grill', 'bar', 'friteuse', 'frites', 'mayo', 'cb_frites', 'cb_mayo', 'cb_soda', 'cw_frites', 'ecran']) c;
create function pg_temp.id(cle_cherchee text) returns uuid language sql stable
  as $$ select valeur from ids where cle = cle_cherchee $$;
insert into public.employes (restaurant_id, utilisateur_id, role_id)
select pg_temp.id('awa'), 'cccccccc-0000-0000-0000-000000000003', id from public.roles where code = 'cuisinier' and systeme;
insert into public.produits (id, restaurant_id, nom, prix) values
  (pg_temp.id('burger'), pg_temp.id('awa'), 'Burger', 3000),
  (pg_temp.id('wrap'), pg_temp.id('awa'), 'Wrap', 2500),
  (pg_temp.id('soda'), pg_temp.id('awa'), 'Soda', 500);
insert into public.postes_preparation (id, restaurant_id, nom, position) values
  (pg_temp.id('grill'), pg_temp.id('awa'), 'Grill', 1),
  (pg_temp.id('friteuse'), pg_temp.id('awa'), 'Friteuse', 2),
  (pg_temp.id('bar'), pg_temp.id('awa'), 'Bar', 3);
insert into public.produits_postes (restaurant_id, produit_id, poste_id) values
  (pg_temp.id('awa'), pg_temp.id('burger'), pg_temp.id('grill')),
  (pg_temp.id('awa'), pg_temp.id('soda'), pg_temp.id('bar'));
insert into public.ingredients (id, restaurant_id, nom) values
  (pg_temp.id('frites'), pg_temp.id('awa'), 'Frites'), (pg_temp.id('mayo'), pg_temp.id('awa'), 'Mayo');
insert into public.etapes_composition (id, restaurant_id, produit_id, type, titre, obligatoire, choix_min, choix_max, position)
values (pg_temp.id('etape_burger'), pg_temp.id('awa'), pg_temp.id('burger'), 'composition', 'Avec', false, 0, 5, 1),
  (pg_temp.id('etape_wrap'), pg_temp.id('awa'), pg_temp.id('wrap'), 'composition', 'Avec', false, 0, 5, 1);
insert into public.choix_composition (id, restaurant_id, etape_id, nom, ingredient_id, produit_lie_id) values
  (pg_temp.id('cb_frites'), pg_temp.id('awa'), pg_temp.id('etape_burger'), 'Frites', pg_temp.id('frites'), null),
  (pg_temp.id('cb_mayo'), pg_temp.id('awa'), pg_temp.id('etape_burger'), 'Mayo', pg_temp.id('mayo'), null),
  (pg_temp.id('cb_soda'), pg_temp.id('awa'), pg_temp.id('etape_burger'), 'Soda', null, pg_temp.id('soda')),
  (pg_temp.id('cw_frites'), pg_temp.id('awa'), pg_temp.id('etape_wrap'), 'Frites', pg_temp.id('frites'), null);
insert into public.ecrans (id, restaurant_id, nom, type) values
  (pg_temp.id('ecran'), pg_temp.id('awa'), 'Friteuse', 'preparation');
insert into public.affectations_ecrans (restaurant_id, ecran_id, poste_id)
values (pg_temp.id('awa'), pg_temp.id('ecran'), pg_temp.id('friteuse'));
grant select, insert on ids to authenticated;
grant execute on function pg_temp.id(text) to authenticated;

create function pg_temp.commander(cle text, produit text, choix text[], quantite integer default 1
  ) returns uuid language sql volatile as $$
  select id from public.creer_commande(pg_temp.id('awa'), jsonb_build_object('cle', cle, 'mode', 'emporter',
    'lignes', jsonb_build_array(jsonb_build_object('produit_id', pg_temp.id(produit), 'quantite', quantite,
      'options', (select coalesce(jsonb_agg(jsonb_build_object('choix_id', pg_temp.id(x), 'quantite', 1)), '[]')
                  from unnest(choix) x)))))
$$;
create function pg_temp.postes(commande text) returns text[] language sql stable as $$
  select array_agg(coalesce(po.nom, '(sans poste)') order by po.position nulls first)
  from public.taches_preparation t left join public.postes_preparation po on po.id = t.poste_id
  where t.commande_id = pg_temp.id(commande)
$$;
grant execute on function pg_temp.commander(text, text, text[], integer), pg_temp.postes(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Droits
-- ---------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"cccccccc-0000-0000-0000-000000000003"}';
select throws_ok($$ insert into public.articles_postes (restaurant_id, ingredient_id, poste_id)
  values (pg_temp.id('awa'), pg_temp.id('frites'), pg_temp.id('friteuse')) $$, '42501', null,
  'Un cuisinier ne choisit pas les postes des articles');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select throws_ok($$ insert into public.articles_postes (restaurant_id, ingredient_id, poste_id)
  values (pg_temp.id('awa'), pg_temp.id('frites'), pg_temp.id('friteuse')) $$, '42501', null,
  'Bruno n''écrit pas chez Awa');
select throws_ok($$ insert into public.articles_postes (restaurant_id, ingredient_id, poste_id)
  values (pg_temp.id('bruno'), pg_temp.id('frites'), pg_temp.id('friteuse')) $$, '23503', null,
  'ni un article d''Awa sous son propre restaurant');

-- ---------------------------------------------------------------------------
-- Envoi en cuisine
-- ---------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('c0', pg_temp.commander('commande-00', 'burger', array['cb_frites', 'cb_mayo']));
select is(pg_temp.postes('c0'), array['Grill'], 'Des articles sans poste ne changent rien');
select lives_ok($$ insert into public.articles_postes (restaurant_id, ingredient_id, poste_id) values
  (pg_temp.id('awa'), pg_temp.id('frites'), pg_temp.id('friteuse')),
  (pg_temp.id('awa'), pg_temp.id('frites'), pg_temp.id('grill')) $$, 'Un article va vers plusieurs postes');
set local request.jwt.claims = '{"sub":"bbbbbbbb-0000-0000-0000-000000000002"}';
select is((select count(*)::int from public.articles_postes), 0, 'Bruno ne lit pas les postes d''Awa');

set local request.jwt.claims = '{"sub":"aaaaaaaa-0000-0000-0000-000000000001"}';
insert into ids values ('c1', pg_temp.commander('commande-01', 'burger', array['cb_frites', 'cb_mayo', 'cb_soda'], 2));
select is(pg_temp.postes('c1'), array['Grill', 'Friteuse', 'Bar'],
  'Le poste de l''article s''ajoute, sans doublon au grill');
select is((select t.quantite from public.taches_preparation t where t.commande_id = pg_temp.id('c1')
  and t.poste_id = pg_temp.id('friteuse')), 2, 'avec la quantité de la ligne');
insert into ids values ('c2', pg_temp.commander('commande-02', 'burger', array['cb_mayo']));
select is(pg_temp.postes('c2'), array['Grill'], 'Article non choisi : son poste ne reçoit rien');
insert into ids values ('c3', pg_temp.commander('commande-03', 'wrap', array['cw_frites']));
select is(pg_temp.postes('c3'), array['(sans poste)', 'Grill', 'Friteuse'],
  'Un produit sans poste garde sa propre tâche');

-- ---------------------------------------------------------------------------
-- Écran du poste
-- ---------------------------------------------------------------------------
select is((select array_agg(o ->> 'nom') from jsonb_array_elements(public.flux_ecran(pg_temp.id('ecran')) -> 'taches') t,
    jsonb_array_elements(t -> 'options') o
    where t ->> 'commande_id' = pg_temp.id('c1')::text and (o ->> 'a_preparer')::boolean), array['Frites'],
  'L''écran de la friteuse ne marque que les frites');
select is((select jsonb_array_length(t -> 'options')
    from jsonb_array_elements(public.flux_ecran(pg_temp.id('ecran')) -> 'taches') t
    where t ->> 'commande_id' = pg_temp.id('c1')::text), 3, 'et garde tous les choix du produit');
reset role;
update public.affectations_ecrans set poste_id = pg_temp.id('bar') where ecran_id = pg_temp.id('ecran');
set local role authenticated;
select is((select array_agg(o ->> 'nom') from jsonb_array_elements(public.flux_ecran(pg_temp.id('ecran')) -> 'taches') t,
    jsonb_array_elements(t -> 'options') o where (o ->> 'a_preparer')::boolean), array['Soda'],
  'Au bar, la boisson du menu est marquée');
reset role;
update public.affectations_ecrans set poste_id = pg_temp.id('grill') where ecran_id = pg_temp.id('ecran');
set local role authenticated;
select is((select count(*)::int from jsonb_array_elements(public.flux_ecran(pg_temp.id('ecran')) -> 'taches') t,
    jsonb_array_elements(t -> 'options') o
    where t ->> 'commande_id' = pg_temp.id('c1')::text and (o ->> 'a_preparer')::boolean), 0,
  'Le poste du produit prépare tout : rien n''est marqué');

-- La commande est prête quand tous les postes ont fini.
select public.valider_tache(t.id) from public.taches_preparation t
where t.commande_id = pg_temp.id('c1') and t.poste_id <> pg_temp.id('friteuse');
select is((select statut::text from public.commandes where id = pg_temp.id('c1')), 'en_preparation',
  'La commande attend la friteuse');
select public.valider_tache(t.id) from public.taches_preparation t
where t.commande_id = pg_temp.id('c1') and t.poste_id = pg_temp.id('friteuse');
select is((select statut::text from public.commandes where id = pg_temp.id('c1')), 'prete', 'puis elle est prête');

-- La commande retient l'article même si l'étape est refaite.
delete from public.choix_composition where id = pg_temp.id('cb_frites');
select is((select ingredient_id from public.options_lignes_commande o join public.lignes_commande l on l.id = o.ligne_id
  where l.commande_id = pg_temp.id('c1') and o.nom_choix = 'Frites'), pg_temp.id('frites'),
  'L''article reste connu de la commande');

-- Poste désactivé, puis formule sans postes.
update public.postes_preparation set actif = false where id = pg_temp.id('friteuse');
insert into ids values ('c4', pg_temp.commander('commande-04', 'wrap', array['cw_frites']));
select is(pg_temp.postes('c4'), array['(sans poste)', 'Grill'], 'Un poste désactivé ne reçoit rien');
reset role;
update public.abonnements set plan_id = (select id from public.plans_tarifaires where code = 'essentielle')
where restaurant_id = pg_temp.id('awa');
set local role authenticated;
insert into ids values ('c5', pg_temp.commander('commande-05', 'wrap', array['cw_frites']));
select is(pg_temp.postes('c5'), array['(sans poste)'], 'Sans la formule Premium, tout va à l''écran « toutes commandes »');

select * from finish();
rollback;
