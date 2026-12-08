-- =============================================================================
-- Bloc B19 : livraison.
-- Zone (texte et rayon facultatif), frais, minimum, créneaux, adresse, modalités
-- de remise. Pas de gestion de livreurs en V1 (R17.4).
-- Règles R17.4, R17.15 et R17.16 (docs/BUSINESS_RULES.md).
-- =============================================================================

alter table public.modes_commande
  add column rayon_livraison_km numeric(5, 1) check (rayon_livraison_km between 0.5 and 100),
  add column modalites_remise text check (char_length(modalites_remise) <= 300);
-- Réglables par le restaurant, comme les autres conditions du mode (RLS : parametres.modifier).
grant update (rayon_livraison_km, modalites_remise) on public.modes_commande to authenticated;

alter table public.commandes
  add column adresse_livraison text check (char_length(adresse_livraison) <= 300),
  add column indications_livraison text check (char_length(indications_livraison) <= 300),
  add column latitude_livraison numeric(9, 6),
  add column longitude_livraison numeric(9, 6),
  add column frais_livraison integer not null default 0 check (frais_livraison >= 0),
  add constraint commandes_adresse_livraison check (mode = 'livraison' or adresse_livraison is null);

-- Les frais font partie du total à encaisser ; la TVA reste celle des produits.

-- Fiche publique : rayon et modalités de remise.
create or replace function public.vitrine_restaurant(slug_restaurant text)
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
  select * into r from public.restaurants x where x.slug = slug_restaurant;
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
                                          and p.actif and p.archive_le is null and p.visible_marketplace)),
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
                            and p.visible_marketplace and (c.id is null or c.actif)), '[]'::jsonb));
end;
$$;

-- Commande en ligne : retrait ou livraison.
create or replace function public.commander_en_ligne(slug_restaurant text, contenu jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r public.restaurants;
  mode_choisi public.mode_commande;
  reglage public.modes_commande;
  programmee timestamptz;
  client jsonb := coalesce(contenu -> 'client', 'null'::jsonb);
  prenom_saisi text;
  telephone_saisi text;
  resultat record;
  livraison jsonb := coalesce(contenu -> 'livraison', 'null'::jsonb);
  adresse_saisie text;
  indications_saisies text;
  latitude_client numeric;
  longitude_client numeric;
  distance numeric;
  sous_total integer;
begin
  select * into r from public.restaurants x where x.slug = slug_restaurant;
  if r.id is null or not prive.visible_marketplace(r.id) then
    raise exception 'Restaurant introuvable' using errcode = 'P0002';
  end if;
  if r.presence_marketplace <> 'commande' then
    raise exception 'Ce restaurant ne prend pas de commande en ligne' using errcode = '22023';
  end if;
  if r.commandes_en_ligne_fermees_jusqu_au > now() then
    raise exception 'Les commandes en ligne sont momentanément fermées' using errcode = '22023';
  end if;

  begin
    mode_choisi := (contenu ->> 'mode')::public.mode_commande;
  exception when invalid_text_representation then
    raise exception 'Mode de commande inconnu' using errcode = '22023';
  end;
  if mode_choisi is null or mode_choisi not in ('click_collect', 'livraison') then
    raise exception 'Choisissez le retrait ou la livraison' using errcode = '22023';
  end if;
  select * into reglage from public.modes_commande m
  where m.restaurant_id = r.id and m.mode = mode_choisi and m.actif;
  if not found then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
  end if;

  -- Livraison : adresse obligatoire, dans la zone quand le rayon et la position sont connus (R17.15).
  if mode_choisi = 'livraison' then
    adresse_saisie := nullif(btrim(livraison ->> 'adresse'), '');
    indications_saisies := nullif(left(btrim(coalesce(livraison ->> 'indications', '')), 300), '');
    if adresse_saisie is null or char_length(adresse_saisie) not between 5 and 300 then
      raise exception 'Indiquez l''adresse de livraison' using errcode = '22023';
    end if;
    begin
      latitude_client := nullif(livraison ->> 'latitude', '')::numeric;
      longitude_client := nullif(livraison ->> 'longitude', '')::numeric;
    exception when others then
      latitude_client := null;
      longitude_client := null;
    end;
    if latitude_client is not null and longitude_client is not null
       and abs(latitude_client) <= 90 and abs(longitude_client) <= 180
       and reglage.rayon_livraison_km is not null and r.latitude is not null and r.longitude is not null then
      distance := 6371 * 2 * asin(sqrt(
        power(sin(radians((r.latitude - latitude_client) / 2)), 2)
        + cos(radians(latitude_client)) * cos(radians(r.latitude))
          * power(sin(radians((r.longitude - longitude_client) / 2)), 2)));
      if distance > reglage.rayon_livraison_km then
        raise exception 'Cette adresse est hors de la zone de livraison' using errcode = '22023';
      end if;
    else
      latitude_client := null;
      longitude_client := null;
    end if;
  end if;

  -- Coordonnées obligatoires : prénom et téléphone (R17.7).
  prenom_saisi := nullif(btrim(client ->> 'prenom'), '');
  telephone_saisi := btrim(regexp_replace(coalesce(client ->> 'telephone', ''), '\s+', ' ', 'g'));
  if prenom_saisi is null or char_length(prenom_saisi) > 60 then
    raise exception 'Indiquez votre prénom' using errcode = '22023';
  end if;
  if telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
    raise exception 'Indiquez un numéro de téléphone valide' using errcode = '22023';
  end if;

  -- Créneau : dès que possible ou programmé, toujours dans les horaires du mode (R17.6).
  begin
    programmee := nullif(contenu ->> 'programmee_pour', '')::timestamptz;
  exception when others then
    raise exception 'Créneau invalide' using errcode = '22023';
  end;
  if programmee is not null and programmee < now() + make_interval(mins => reglage.delai_minimum_minutes) then
    raise exception 'Ce créneau est trop proche : choisissez-en un autre' using errcode = '22023';
  end if;
  if not public.restaurant_ouvert(r.id, mode_choisi, coalesce(programmee, now())) then
    raise exception 'Le restaurant est fermé à cette heure-là' using errcode = '22023';
  end if;

  -- Pas plus de trois commandes en cours par téléphone en 30 minutes (R17.13).
  if (select count(*) from public.commandes c
      where c.restaurant_id = r.id and c.origine = 'marketplace' and c.telephone_client = telephone_saisi
        and c.cree_le > now() - interval '30 minutes'
        and c.statut not in ('servie', 'recuperee', 'annulee')) >= 3 then
    raise exception 'Trop de commandes en cours avec ce numéro : appelez le restaurant' using errcode = '22023';
  end if;

  select * into resultat from prive.enregistrer_commande(r.id,
    (contenu - 'table_id' - 'chevalet_id') || jsonb_build_object('client', jsonb_build_object(
      'prenom', prenom_saisi, 'nom', nullif(btrim(client ->> 'nom'), ''), 'telephone', telephone_saisi)),
    'marketplace');
  if mode_choisi = 'livraison' then
    -- Une validation déjà enregistrée (double envoi) n'est pas modifiée une seconde fois.
    select c.total into sous_total from public.commandes c
    where c.id = resultat.id and c.adresse_livraison is null;
    if found then
      if sous_total < reglage.minimum_commande then
        raise exception 'Le minimum de commande pour la livraison n''est pas atteint' using errcode = '22023';
      end if;
      update public.commandes set adresse_livraison = adresse_saisie,
        indications_livraison = indications_saisies,
        latitude_livraison = latitude_client, longitude_livraison = longitude_client,
        frais_livraison = reglage.frais_livraison, total = total + reglage.frais_livraison
      where id = resultat.id;
    end if;
  end if;
  return jsonb_build_object('numero', resultat.numero, 'code_suivi', resultat.code_suivi);
end;
$$;

-- Suivi : adresse et frais.
create or replace function public.suivi_commande(code text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'restaurant', jsonb_build_object('nom', r.nom, 'slug', r.slug, 'telephone', r.telephone,
                                     'adresse', concat_ws(', ', r.adresse, r.ville), 'devise', r.devise,
                                     'fuseau', r.fuseau_horaire),
    'numero', c.numero, 'mode', c.mode, 'origine', c.origine, 'statut', c.statut,
    'statut_paiement', c.statut_paiement, 'prenom', c.prenom_client,
    'programmee_pour', c.programmee_pour, 'cree_le', c.cree_le, 'prete_le', c.prete_le,
    'temps_estime_minutes', c.temps_estime_minutes, 'motif_annulation', c.motif_annulation,
    'total', c.total, 'remise', c.remise, 'montant_paye', c.montant_paye,
    'instructions', c.instructions,
    'adresse_livraison', c.adresse_livraison, 'frais_livraison', c.frais_livraison,
    'lignes', coalesce((select jsonb_agg(jsonb_build_object(
                 'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
                 'prix', l.prix_unitaire * l.quantite, 'annulee', l.statut = 'annulee',
                 'options', coalesce((select jsonb_agg(o.nom_choix order by o.etape_titre, o.nom_choix)
                                      from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
               order by l.position)
               from public.lignes_commande l where l.commande_id = c.id), '[]'::jsonb))
  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
  where code ~ '^[0-9a-f]{32}$' and c.code_suivi = code;
$$;

-- Bons imprimés : adresse de livraison.
create or replace function prive.contenu_bon(commande uuid, document public.document_impression,
  poste uuid default null, categorie uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'document', document,
    'restaurant', r.nom,
    'fuseau', r.fuseau_horaire,
    'devise', r.devise,
    'numero', c.numero,
    'mode', c.mode,
    'emplacement', c.emplacement,
    'prenom', c.prenom_client,
    'instructions', c.instructions,
    'livraison', case when c.mode = 'livraison' then jsonb_build_object(
      'adresse', c.adresse_livraison, 'indications', c.indications_livraison,
      'telephone', c.telephone_client,
      'frais', case when document = 'ticket_client' then c.frais_livraison end) end,
    'cree_le', c.validee_le,
    'poste', (select p.nom from public.postes_preparation p where p.id = poste),
    'total', case when document = 'ticket_client' then c.total - c.remise end,
    'lignes', coalesce((
      select jsonb_agg(jsonb_build_object(
          'quantite', l.quantite, 'nom', l.nom_produit, 'variante', l.nom_variante,
          'instructions', l.instructions,
          'prix', case when document = 'ticket_client' then l.prix_unitaire * l.quantite end,
          'options', coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                                order by o.etape_titre, o.nom_choix)
                               from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb))
        order by l.position)
      from public.lignes_commande l
      where l.commande_id = c.id and l.statut <> 'annulee'
        and (poste is null or exists (select 1 from public.taches_preparation t
                                      where t.ligne_id = l.id and t.poste_id = poste))
        and (categorie is null or l.categorie_id = categorie)), '[]'::jsonb))
  from public.commandes c join public.restaurants r on r.id = c.restaurant_id
  where c.id = commande;
$$;

revoke execute on function public.commander_en_ligne(text, jsonb) from public;
grant execute on function public.commander_en_ligne(text, jsonb) to anon, authenticated;
revoke execute on function public.suivi_commande(text) from public;
grant execute on function public.suivi_commande(text) to anon, authenticated;
revoke execute on function public.vitrine_restaurant(text) from public;
grant execute on function public.vitrine_restaurant(text) to anon, authenticated;
revoke execute on function prive.contenu_bon(uuid, public.document_impression, uuid, uuid) from public;
