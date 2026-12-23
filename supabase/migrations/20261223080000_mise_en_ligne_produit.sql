-- Un produit enregistré se vend à la caisse et sur la borne du restaurant ; il n'est montré sur la
-- marketplace qu'après « Mettre en ligne » (visible_marketplace). Règle R5.14.
-- La borne du restaurant est l'écran ouvert par le QR code d'une table ou d'un chevalet : son jeton
-- donne la carte complète. Sans jeton, un produit hors ligne reste invisible et ne se commande pas.

-- Carte d'un restaurant : complète sur place, produits en ligne seulement ailleurs.
create or replace function prive.carte_publique(restaurant uuid, sur_place boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  indisponibles uuid[];
begin
  select * into r from public.restaurants x where x.id = restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    return null;
  end if;
  select coalesce(array_agg(e.cible_id), '{}') into indisponibles
  from prive.elements_indisponibles(r.id) e where e.cible_type = 'produit';

  return jsonb_build_object(
    'restaurant', jsonb_build_object(
      'id', r.id, 'slug', r.slug, 'nom', r.nom, 'description', r.description_vitrine,
      'adresse', r.adresse, 'code_postal', r.code_postal, 'ville', r.ville, 'pays', r.pays,
      'telephone', r.telephone, 'latitude', r.latitude, 'longitude', r.longitude,
      'logo', r.logo_chemin, 'couverture', r.couverture_chemin, 'couleur', r.couleur_principale,
      'devise', r.devise, 'fuseau', r.fuseau_horaire, 'presence', r.presence_marketplace,
      'ouvert', prive.ouvert_maintenant(r.id),
      'commandes_fermees_jusqu_au',
        case when r.commandes_en_ligne_fermees_jusqu_au > now() then r.commandes_en_ligne_fermees_jusqu_au end),
    'cuisines', coalesce((select jsonb_agg(jsonb_build_object('nom', k.nom, 'slug', k.slug) order by k.position)
                          from public.restaurants_cuisines rc
                          join public.categories_cuisine k on k.id = rc.categorie_cuisine_id
                          where rc.restaurant_id = r.id and k.actif), '[]'::jsonb),
    'photos', coalesce((select jsonb_agg(jsonb_build_object('chemin', p.chemin, 'legende', p.legende)
                                         order by p.position, p.cree_le)
                        from public.photos_vitrine p where p.restaurant_id = r.id), '[]'::jsonb),
    'horaires', coalesce((select jsonb_agg(jsonb_build_object('mode', h.mode, 'jour', h.jour_semaine,
                                             'ouverture', to_char(h.heure_ouverture, 'HH24:MI'),
                                             'fermeture', to_char(h.heure_fermeture, 'HH24:MI'))
                                           order by h.mode, h.jour_semaine, h.heure_ouverture)
                          from public.horaires_restaurants h where h.restaurant_id = r.id), '[]'::jsonb),
    'modes', coalesce((select jsonb_agg(jsonb_build_object('mode', m.mode,
                                          'delai_minimum', m.delai_minimum_minutes,
                                          'frais_livraison', m.frais_livraison,
                                          'minimum_commande', m.minimum_commande,
                                          'zone_livraison', m.zone_livraison,
                                          'rayon_km', m.rayon_livraison_km,
                                          'modalites_remise', m.modalites_remise,
                                          'ouvert', public.restaurant_ouvert(r.id, m.mode, now()))
                                        order by m.mode)
                       from public.modes_commande m where m.restaurant_id = r.id and m.actif), '[]'::jsonb),
    'moyens_paiement', coalesce((select jsonb_agg(mp.libelle order by mp.position)
                                 from public.moyens_paiement mp
                                 where mp.restaurant_id = r.id and mp.actif and mp.disponible_marketplace), '[]'::jsonb),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'nom', c.nom,
                                               'description', c.description, 'image', c.image_chemin)
                                             order by c.position, c.nom)
                            from public.categories c
                            where c.restaurant_id = r.id and c.actif
                              and exists (select 1 from public.produits p where p.categorie_id = c.id
                                          and p.actif and p.archive_le is null and (sur_place or p.visible_marketplace))),
                           '[]'::jsonb),
    'produits', coalesce((select jsonb_agg(jsonb_build_object(
                                   'id', p.id, 'nom', p.nom, 'description', p.description, 'prix', p.prix,
                                   'image', p.image_chemin, 'categorie_id', p.categorie_id,
                                   'allergenes', to_jsonb(p.allergenes),
                                   'disponible', not (p.id = any (indisponibles)),
                                   'personnalisable',
                                     exists (select 1 from public.variantes_produits v where v.produit_id = p.id and v.actif)
                                     or exists (select 1 from public.etapes_composition e where e.produit_id = p.id))
                                 order by p.position, p.nom)
                          from public.produits p
                          left join public.categories c on c.id = p.categorie_id
                          where p.restaurant_id = r.id and p.actif and p.archive_le is null
                            and (sur_place or p.visible_marketplace) and (c.id is null or c.actif)), '[]'::jsonb));
end;
$$;
revoke execute on function prive.carte_publique(uuid, boolean) from public;

create or replace function public.vitrine_restaurant(slug_restaurant text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select prive.carte_publique(r.id, false) from public.restaurants r where r.slug = slug_restaurant;
$$;

create or replace function public.vitrine_sur_place(jeton text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select prive.carte_publique(e.restaurant_id, true) from prive.emplacement_qr(jeton) e
  where prive.fonctionnalite_active(e.restaurant_id, 'tables_chevalets')
  limit 1;
$$;
revoke execute on function public.vitrine_sur_place(text) from public;
grant execute on function public.vitrine_sur_place(text) to anon, authenticated;

-- Détail d'un produit, avec la même règle.
create or replace function prive.produit_public(restaurant uuid, produit uuid, sur_place boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  p public.produits;
  indisponibles uuid[];
begin
  select * into r from public.restaurants x where x.id = restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    return null;
  end if;
  select * into p from public.produits x
  where x.id = produit and x.restaurant_id = r.id and x.actif and x.archive_le is null
    and (sur_place or x.visible_marketplace);
  if p.id is null then
    return null;
  end if;
  select coalesce(array_agg(e.cible_id), '{}') into indisponibles from prive.elements_indisponibles(r.id) e;
  return jsonb_build_object(
    'id', p.id, 'nom', p.nom, 'description', p.description,
    'composition', p.composition, 'prix', p.prix, 'image', p.image_chemin,
    'allergenes', to_jsonb(p.allergenes), 'disponible', not (p.id = any (indisponibles)),
    'categorie', (select c.nom from public.categories c where c.id = p.categorie_id),
    'variantes', coalesce((select jsonb_agg(jsonb_build_object('id', v.id, 'nom', v.nom, 'prix', v.prix,
                                              'disponible', not (v.id = any (indisponibles)))
                                            order by v.position, v.nom)
                           from public.variantes_produits v where v.produit_id = p.id and v.actif), '[]'::jsonb),
    'etapes', coalesce((select jsonb_agg(jsonb_build_object(
                                 'id', e.id, 'titre', e.titre, 'description', e.description,
                                 'obligatoire', e.obligatoire, 'choix_min', e.choix_min, 'choix_max', e.choix_max,
                                 'choix', coalesce((select jsonb_agg(jsonb_build_object(
                                                      'id', c.id, 'nom', c.nom, 'prix_supplement', c.prix_supplement,
                                                      'quantite_max', c.quantite_max,
                                                      'quantite_incluse', c.quantite_incluse,
                                                      'prix_quantite_sup', c.prix_quantite_sup,
                                                      'seuil_supplement', c.seuil_supplement,
                                                      'image', prive.image_choix(c.ingredient_id, c.produit_lie_id),
                                                      'disponible', not (c.id = any (indisponibles)))
                                                    order by c.position, c.nom)
                                                    from public.choix_composition c
                                                    where c.etape_id = e.id and c.actif), '[]'::jsonb))
                               order by e.position)
                        from public.etapes_composition e where e.produit_id = p.id), '[]'::jsonb));
end;
$$;
revoke execute on function prive.produit_public(uuid, uuid, boolean) from public;

create or replace function public.produit_vitrine(slug_restaurant text, produit uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select prive.produit_public(r.id, produit, false) from public.restaurants r where r.slug = slug_restaurant;
$$;

create or replace function public.produit_sur_place(jeton text, produit uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select prive.produit_public(e.restaurant_id, produit, true) from prive.emplacement_qr(jeton) e
  where prive.fonctionnalite_active(e.restaurant_id, 'tables_chevalets')
  limit 1;
$$;
revoke execute on function public.produit_sur_place(text, uuid) from public;
grant execute on function public.produit_sur_place(text, uuid) to anon, authenticated;

-- Commande à table (QR code) : tous les produits en vente, comme à la caisse.
create or replace function prive.enregistrer_commande(restaurant uuid, contenu jsonb,
  origine public.origine_commande)
returns table (id uuid, numero integer, code_suivi text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  cle text := btrim(coalesce(contenu ->> 'cle', ''));
  mode_choisi public.mode_commande;
  programmee timestamptz := nullif(contenu ->> 'programmee_pour', '')::timestamptz;
  instant timestamptz;
  table_choisie uuid := nullif(contenu ->> 'table_id', '')::uuid;
  chevalet_choisi uuid := nullif(contenu ->> 'chevalet_id', '')::uuid;
  emplacement_lisible text;
  reglages record;
  client jsonb := coalesce(contenu -> 'client', 'null'::jsonb);
  prenom_saisi text;
  nom_saisi text;
  telephone_saisi text;
  client_trouve uuid;
  ligne jsonb;
  option_choisie jsonb;
  produit record;
  variante_id uuid;
  variante_nom text;
  variante_prix integer;
  choix record;
  etape record;
  indisponibles uuid[];
  quantite integer;
  quantite_option integer;
  montant_option integer;
  prix integer;
  tva integer;
  montant bigint;
  total_commande bigint := 0;
  total_tva_commande bigint := 0;
  vus uuid[];
  rang integer := 0;
  nouvelle_commande uuid;
  nouvelle_ligne uuid;
  attribue record;
  statut_initial public.statut_commande;
begin
  if char_length(cle) not between 8 and 100 then
    raise exception 'Identifiant de validation manquant' using errcode = '22023';
  end if;
  -- Les validations en ligne ont leur propre espace de clés.
  if origine <> 'caisse' then
    cle := 'web:' || cle;
  end if;

  -- Double clic ou renvoi réseau : on rend la commande déjà enregistrée (R8.7).
  return query select c.id, c.numero, c.code_suivi from public.commandes c
    where c.restaurant_id = restaurant and c.cle_idempotence = cle;
  if found then
    return;
  end if;

  begin
    mode_choisi := (contenu ->> 'mode')::public.mode_commande;
  exception when invalid_text_representation then
    raise exception 'Mode de commande inconnu' using errcode = '22023';
  end;
  if mode_choisi is null or not exists (select 1 from public.modes_commande m
      where m.restaurant_id = restaurant and m.mode = mode_choisi and m.actif) then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
  end if;

  select p.politique_preparation, p.commandes_programmees_actives, p.delai_max_programmation_jours
  into reglages from public.parametres_restaurants p where p.restaurant_id = restaurant;

  -- Commande programmée (R8.2).
  if programmee is not null then
    if not coalesce(reglages.commandes_programmees_actives, false) then
      raise exception 'Les commandes programmées ne sont pas activées' using errcode = '22023';
    end if;
    if programmee <= now() or programmee > now() + make_interval(days => reglages.delai_max_programmation_jours) then
      raise exception 'Heure de programmation invalide' using errcode = '22023';
    end if;
  end if;
  instant := coalesce(programmee, now());

  -- Table ou chevalet : sur place seulement (R13.2), en Premium.
  if table_choisie is not null or chevalet_choisi is not null then
    if mode_choisi <> 'sur_place' then
      raise exception 'La table ou le chevalet ne concerne que le sur place' using errcode = '22023';
    end if;
    if not prive.fonctionnalite_active(restaurant, 'tables_chevalets') then
      raise exception 'Les tables et chevalets sont réservés à la formule Premium' using errcode = '42501';
    end if;
  end if;
  if table_choisie is not null then
    select t.nom into emplacement_lisible from public.tables_restaurant t
    where t.id = table_choisie and t.restaurant_id = restaurant and t.actif;
    if emplacement_lisible is null then
      raise exception 'Table inconnue' using errcode = '22023';
    end if;
    emplacement_lisible := 'Table ' || emplacement_lisible;
  end if;
  if chevalet_choisi is not null then
    select coalesce(emplacement_lisible || ' · ', '') || 'Chevalet ' || ch.numero into emplacement_lisible
    from public.chevalets ch where ch.id = chevalet_choisi and ch.restaurant_id = restaurant and ch.actif;
    if not found then
      raise exception 'Chevalet inconnu' using errcode = '22023';
    end if;
  end if;

  -- Client : retrouvé par son téléphone, sinon créé.
  if jsonb_typeof(client) = 'object' then
    prenom_saisi := nullif(btrim(client ->> 'prenom'), '');
    nom_saisi := nullif(btrim(client ->> 'nom'), '');
    telephone_saisi := nullif(regexp_replace(coalesce(client ->> 'telephone', ''), '\s+', ' ', 'g'), '');
    telephone_saisi := btrim(telephone_saisi);
    if telephone_saisi is not null then
      if telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
        raise exception 'Numéro de téléphone invalide' using errcode = '22023';
      end if;
      insert into public.clients as cl (restaurant_id, prenom, nom, telephone)
      values (restaurant, prenom_saisi, nom_saisi, telephone_saisi)
      on conflict (restaurant_id, telephone) where telephone is not null
      do update set prenom = case when origine = 'caisse' then coalesce(excluded.prenom, cl.prenom)
                                  else coalesce(cl.prenom, excluded.prenom) end,
                    nom = case when origine = 'caisse' then coalesce(excluded.nom, cl.nom)
                               else coalesce(cl.nom, excluded.nom) end
      returning cl.id, case when origine = 'caisse' then cl.prenom else prenom_saisi end,
        case when origine = 'caisse' then cl.nom else nom_saisi end
      into client_trouve, prenom_saisi, nom_saisi;
    end if;
  end if;

  if jsonb_typeof(contenu -> 'lignes') <> 'array'
     or jsonb_array_length(contenu -> 'lignes') not between 1 and 100 then
    raise exception 'La commande est vide' using errcode = '22023';
  end if;

  select coalesce(array_agg(e.cible_id), '{}') into indisponibles
  from prive.elements_indisponibles(restaurant, instant) e;

  statut_initial := case
    when programmee is not null then 'en_attente'
    when reglages.politique_preparation = 'immediate' then 'nouvelle'
    else 'en_attente' end;

  begin
    select * into attribue from prive.prochain_numero_commande(restaurant, now());
    insert into public.commandes (restaurant_id, numero, jour_service, mode, origine, programmee_pour, statut,
      client_id, prenom_client, nom_client, telephone_client, table_id, chevalet_id, emplacement,
      total, total_tva, instructions, cle_idempotence, cree_par)
    values (restaurant, attribue.numero, attribue.jour, mode_choisi, origine, programmee, statut_initial,
      client_trouve, prenom_saisi, nom_saisi, telephone_saisi, table_choisie, chevalet_choisi, emplacement_lisible,
      0, 0, nullif(left(btrim(coalesce(contenu ->> 'instructions', '')), 500), ''), cle, auth.uid())
    returning commandes.id into nouvelle_commande;
  exception when unique_violation then
    -- Même validation reçue deux fois en même temps : la première l'emporte.
    return query select c.id, c.numero, c.code_suivi from public.commandes c
      where c.restaurant_id = restaurant and c.cle_idempotence = cle;
    return;
  end;

  for ligne in select value from jsonb_array_elements(contenu -> 'lignes') loop
    rang := rang + 1;
    quantite := coalesce((ligne ->> 'quantite')::integer, 0);
    if quantite not between 1 and 99 then
      raise exception 'Quantité invalide' using errcode = '22023';
    end if;
    select p.id, p.nom, p.prix, p.categorie_id, p.tva_sur_place_pdm, p.tva_emporter_pdm into produit
    from public.produits p
    where p.id = nullif(ligne ->> 'produit_id', '')::uuid and p.restaurant_id = restaurant
      and p.actif and p.archive_le is null and (origine in ('caisse', 'qr_code') or p.visible_marketplace);
    if produit.id is null then
      raise exception 'Un produit n''est plus à la carte' using errcode = '22023';
    end if;
    if produit.id = any(indisponibles) then
      raise exception 'Indisponible : %', produit.nom using errcode = '22023';
    end if;

    variante_id := null;
    variante_nom := null;
    variante_prix := null;
    if nullif(ligne ->> 'variante_id', '') is not null then
      select v.id, v.nom, v.prix into variante_id, variante_nom, variante_prix from public.variantes_produits v
      where v.id = (ligne ->> 'variante_id')::uuid and v.produit_id = produit.id and v.actif;
      if variante_id is null then
        raise exception 'Variante inconnue pour %', produit.nom using errcode = '22023';
      end if;
      if variante_id = any(indisponibles) then
        raise exception 'Indisponible : % (%)', produit.nom, variante_nom using errcode = '22023';
      end if;
    end if;

    prix := coalesce(variante_prix, produit.prix);
    tva := case when mode_choisi = 'sur_place' then produit.tva_sur_place_pdm else produit.tva_emporter_pdm end;

    insert into public.lignes_commande (restaurant_id, commande_id, produit_id, variante_id, categorie_id,
      nom_produit, nom_variante, prix_unitaire, tva_pdm, quantite, instructions, position)
    values (restaurant, nouvelle_commande, produit.id, variante_id, produit.categorie_id,
      produit.nom, variante_nom, prix, tva, quantite,
      nullif(left(btrim(coalesce(ligne ->> 'instructions', '')), 200), ''), rang)
    returning lignes_commande.id into nouvelle_ligne;

    -- Choix de composition : connus, disponibles, quantités et bornes par étape (R5.5, R5.6).
    vus := '{}';
    for option_choisie in select value from jsonb_array_elements(coalesce(ligne -> 'options', '[]'::jsonb)) loop
      quantite_option := coalesce((option_choisie ->> 'quantite')::integer, 1);
      select c.id, c.nom, c.prix_supplement, c.quantite_max, c.produit_lie_id, c.quantite_incluse,
        c.prix_quantite_sup, c.seuil_supplement, e.titre into choix
      from public.choix_composition c join public.etapes_composition e on e.id = c.etape_id
      where c.id = nullif(option_choisie ->> 'choix_id', '')::uuid and e.produit_id = produit.id and c.actif;
      if choix.id is null then
        raise exception 'Un choix n''existe plus pour %', produit.nom using errcode = '22023';
      end if;
      if choix.id = any(vus) then
        raise exception 'Choix en double pour %', produit.nom using errcode = '22023';
      end if;
      vus := vus || choix.id;
      if choix.id = any(indisponibles) then
        raise exception 'Indisponible : % (%)', choix.nom, produit.nom using errcode = '22023';
      end if;
      if quantite_option < choix.quantite_incluse then
        raise exception '« % » : % au minimum', choix.nom, choix.quantite_incluse using errcode = '22023';
      end if;
      if quantite_option > choix.quantite_max then
        raise exception '« % » : % au maximum', choix.nom, choix.quantite_max using errcode = '22023';
      end if;
      montant_option := prive.prix_choix(choix.prix_supplement, choix.prix_quantite_sup, choix.seuil_supplement,
        quantite_option);
      prix := prix + montant_option;
      insert into public.options_lignes_commande (restaurant_id, ligne_id, etape_titre, choix_id, produit_lie_id,
        nom_choix, prix_supplement, quantite, montant)
      values (restaurant, nouvelle_ligne, choix.titre, choix.id, choix.produit_lie_id, choix.nom,
        choix.prix_supplement, quantite_option, montant_option);
    end loop;

    for etape in
      select e.titre, greatest(e.choix_min, case when e.obligatoire then 1 else 0 end) as minimum, e.choix_max,
        coalesce((select sum(case when c.prix_quantite_sup is null then o.quantite else 1 end)
                  from public.options_lignes_commande o
                  join public.choix_composition c on c.id = o.choix_id
                  where o.ligne_id = nouvelle_ligne and c.etape_id = e.id), 0) as total
      from public.etapes_composition e where e.produit_id = produit.id
    loop
      if etape.total < etape.minimum then
        if etape.minimum = 1 then
          raise exception '« % » : faites un choix pour %', etape.titre, produit.nom using errcode = '22023';
        end if;
        raise exception '« % » : % choix au minimum pour %', etape.titre, etape.minimum, produit.nom
          using errcode = '22023';
      end if;
      if etape.choix_max is not null and etape.total > etape.choix_max then
        raise exception '« % » : % choix au maximum', etape.titre, etape.choix_max using errcode = '22023';
      end if;
    end loop;

    update public.lignes_commande set prix_unitaire = prix where lignes_commande.id = nouvelle_ligne;
    montant := prix::bigint * quantite;
    total_commande := total_commande + montant;
    -- Prix TTC : la TVA est comprise dans le prix (R5.4).
    total_tva_commande := total_tva_commande + round(montant * tva / (10000.0 + tva));
  end loop;

  if total_commande > 1000000000000 then
    raise exception 'Montant trop élevé' using errcode = '22023';
  end if;
  update public.commandes set total = total_commande, total_tva = total_tva_commande
  where commandes.id = nouvelle_commande;
  insert into public.historique_commandes (restaurant_id, commande_id, evenement, nouveau)
  values (restaurant, nouvelle_commande, 'creation', statut_initial::text);

  return query select c.id, c.numero, c.code_suivi from public.commandes c where c.id = nouvelle_commande;
end;
$$;

-- La copie d'un produit est hors ligne : elle se publie avec « Mettre en ligne ».
create or replace function public.dupliquer_produit(produit uuid)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  source public.produits%rowtype;
  copie uuid;
begin
  select * into source from public.produits where id = produit and archive_le is null;
  if source.id is null or not prive.a_permission(source.restaurant_id, 'catalogue.modifier') then
    raise exception 'Produit introuvable' using errcode = 'P0002';
  end if;
  insert into public.produits (restaurant_id, categorie_id, nom, description, composition, prix, tva_sur_place_pdm,
    tva_emporter_pdm, image_chemin, temps_preparation_minutes, visible_marketplace, actif,
    imprime_etiquette, allergenes, position)
  values (source.restaurant_id, source.categorie_id, left(source.nom || ' (copie)', 120), source.description,
    source.composition, source.prix, source.tva_sur_place_pdm, source.tva_emporter_pdm, source.image_chemin,
    source.temps_preparation_minutes, false, false, source.imprime_etiquette,
    source.allergenes, source.position)
  returning id into copie;

  insert into public.variantes_produits (restaurant_id, produit_id, nom, prix, position, actif)
  select restaurant_id, copie, nom, prix, position, actif from public.variantes_produits where produit_id = produit;
  insert into public.ingredients_produits (restaurant_id, produit_id, ingredient_id)
  select restaurant_id, copie, ingredient_id from public.ingredients_produits where produit_id = produit;
  perform prive.copier_etapes(prive.contenu_etapes(produit), copie);
  return copie;
end;
$$;
