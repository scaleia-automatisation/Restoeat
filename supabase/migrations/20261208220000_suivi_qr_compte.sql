-- =============================================================================
-- B20 : e-mail de confirmation, QR codes de table et de chevalet, compte client
-- =============================================================================

-- E-mail facultatif laissé par le client en ligne (confirmation et lien de suivi).
alter table public.commandes add column email_client text
  check (email_client is null or char_length(email_client) <= 254);

-- Historique du compte client : les commandes passées connecté (cree_par) hors caisse.
create index commandes_client_connecte on public.commandes (cree_par, cree_le desc)
  where origine <> 'caisse';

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
  email_saisi text;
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

  -- E-mail facultatif, pour la confirmation et le lien de suivi (B20).
  email_saisi := nullif(lower(btrim(coalesce(client ->> 'email', ''))), '');
  if email_saisi is not null and (char_length(email_saisi) > 254
      or email_saisi !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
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
  update public.commandes set email_client = email_saisi
  where id = resultat.id and email_client is null and email_saisi is not null;
  return jsonb_build_object('numero', resultat.numero, 'code_suivi', resultat.code_suivi,
    'restaurant', r.nom, 'email', email_saisi);
end;
$$;
revoke execute on function public.commander_en_ligne(text, jsonb) from public;
grant execute on function public.commander_en_ligne(text, jsonb) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- QR codes (R13.5) : le jeton imprimé ouvre la carte, table ou chevalet déjà choisi.
-- -----------------------------------------------------------------------------
create or replace function prive.emplacement_qr(jeton text)
returns table (restaurant_id uuid, table_id uuid, chevalet_id uuid, libelle text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.restaurant_id, t.id, null::uuid, 'Table ' || t.nom
  from public.tables_restaurant t
  where jeton ~ '^[0-9a-f]{32}$' and t.qr_jeton = jeton and t.actif
  union all
  select c.restaurant_id, null::uuid, c.id, 'Chevalet ' || c.numero
  from public.chevalets c
  where jeton ~ '^[0-9a-f]{32}$' and c.qr_jeton = jeton and c.actif;
$$;
revoke execute on function prive.emplacement_qr(text) from public;

-- Ce que montre un QR code : restaurant, emplacement, et si l'on peut commander maintenant.
create or replace function public.carte_qr(jeton text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('slug', r.slug, 'restaurant', r.nom, 'emplacement', e.libelle,
    'commande_possible', m.actif is true
      and coalesce(r.commandes_en_ligne_fermees_jusqu_au <= now(), true)
      and public.restaurant_ouvert(r.id, 'sur_place', now()))
  from prive.emplacement_qr(jeton) e
  join public.restaurants r on r.id = e.restaurant_id
  left join public.modes_commande m on m.restaurant_id = r.id and m.mode = 'sur_place'
  where prive.visible_marketplace(r.id) and prive.fonctionnalite_active(r.id, 'tables_chevalets')
  limit 1;
$$;
revoke execute on function public.carte_qr(text) from public;
grant execute on function public.carte_qr(text) to anon, authenticated;

-- Commande passée depuis un QR code : sur place, servie à la table ou au chevalet.
create or replace function public.commander_par_qr(jeton text, contenu jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e record;
  r public.restaurants;
  client jsonb := coalesce(contenu -> 'client', 'null'::jsonb);
  prenom_saisi text;
  telephone_saisi text;
  email_saisi text;
  resultat record;
begin
  select * into e from prive.emplacement_qr(jeton) limit 1;
  select * into r from public.restaurants x where x.id = e.restaurant_id;
  if r.id is null or not prive.visible_marketplace(r.id)
     or not prive.fonctionnalite_active(r.id, 'tables_chevalets') then
    raise exception 'Ce QR code n''est plus valable' using errcode = 'P0002';
  end if;
  if r.commandes_en_ligne_fermees_jusqu_au > now() then
    raise exception 'Les commandes en ligne sont momentanément fermées' using errcode = '22023';
  end if;
  if not exists (select 1 from public.modes_commande m
                 where m.restaurant_id = r.id and m.mode = 'sur_place' and m.actif) then
    raise exception 'Ce mode de commande n''est pas activé' using errcode = '22023';
  end if;
  if not public.restaurant_ouvert(r.id, 'sur_place', now()) then
    raise exception 'Le restaurant est fermé à cette heure-là' using errcode = '22023';
  end if;

  prenom_saisi := nullif(btrim(client ->> 'prenom'), '');
  if prenom_saisi is null or char_length(prenom_saisi) > 60 then
    raise exception 'Indiquez votre prénom' using errcode = '22023';
  end if;
  telephone_saisi := nullif(btrim(regexp_replace(coalesce(client ->> 'telephone', ''), '\s+', ' ', 'g')), '');
  if telephone_saisi is not null and telephone_saisi !~ '^\+?[0-9 ]{6,20}$' then
    raise exception 'Indiquez un numéro de téléphone valide' using errcode = '22023';
  end if;
  email_saisi := nullif(lower(btrim(coalesce(client ->> 'email', ''))), '');
  if email_saisi is not null and (char_length(email_saisi) > 254
      or email_saisi !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
    raise exception 'Adresse e-mail invalide' using errcode = '22023';
  end if;

  -- Pas plus de cinq commandes en cours par emplacement en 10 minutes.
  if (select count(*) from public.commandes c
      where c.restaurant_id = r.id and c.origine = 'qr_code'
        and (c.table_id = e.table_id or c.chevalet_id = e.chevalet_id)
        and c.cree_le > now() - interval '10 minutes'
        and c.statut not in ('servie', 'recuperee', 'annulee')) >= 5 then
    raise exception 'Trop de commandes en cours à cette table : appelez un serveur' using errcode = '22023';
  end if;

  select * into resultat from prive.enregistrer_commande(r.id,
    (contenu - 'livraison' - 'programmee_pour') || jsonb_build_object(
      'mode', 'sur_place', 'table_id', e.table_id, 'chevalet_id', e.chevalet_id,
      'client', jsonb_build_object('prenom', prenom_saisi, 'nom', nullif(btrim(client ->> 'nom'), ''),
                                   'telephone', telephone_saisi)),
    'qr_code');
  update public.commandes set email_client = email_saisi
  where id = resultat.id and email_client is null and email_saisi is not null;
  return jsonb_build_object('numero', resultat.numero, 'code_suivi', resultat.code_suivi,
    'restaurant', r.nom, 'email', email_saisi);
end;
$$;
revoke execute on function public.commander_par_qr(text, jsonb) from public;
grant execute on function public.commander_par_qr(text, jsonb) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Compte client : ses commandes passées en ligne ou par QR code, connecté.
-- -----------------------------------------------------------------------------
create or replace function public.mes_commandes(limite integer default 50)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(x.ligne order by x.cree_le desc), '[]'::jsonb)
  from (
    select c.cree_le, jsonb_build_object('code', c.code_suivi, 'numero', c.numero,
      'restaurant', r.nom, 'slug', r.slug, 'devise', r.devise, 'mode', c.mode,
      'statut', c.statut, 'total', c.total, 'cree_le', c.cree_le, 'emplacement', c.emplacement) as ligne
    from public.commandes c join public.restaurants r on r.id = c.restaurant_id
    where (select auth.uid()) is not null and c.cree_par = (select auth.uid()) and c.origine <> 'caisse'
    order by c.cree_le desc
    limit least(greatest(coalesce(limite, 50), 1), 200)
  ) x;
$$;
revoke execute on function public.mes_commandes(integer) from public, anon;
grant execute on function public.mes_commandes(integer) to authenticated;

-- Le suivi montre aussi la table ou le chevalet (commande par QR code).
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
    'emplacement', c.emplacement,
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
revoke execute on function public.suivi_commande(text) from public;
grant execute on function public.suivi_commande(text) to anon, authenticated;
