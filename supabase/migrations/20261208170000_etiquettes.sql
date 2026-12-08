-- =============================================================================
-- Bloc B16 : étiquettes individuelles (R15.6).
-- Une étiquette par unité de produit marqué « imprime étiquette », ou de la catégorie
-- (ou du poste, Premium) choisie dans la règle. Pilotes TSPL, ZPL ou ESC/POS dans le Print Bridge.
-- =============================================================================

alter table public.imprimantes
  add column etiquette_largeur_mm integer not null default 50 check (etiquette_largeur_mm between 20 and 120),
  add column etiquette_hauteur_mm integer not null default 30 check (etiquette_hauteur_mm between 15 and 200);

grant insert (etiquette_largeur_mm, etiquette_hauteur_mm) on public.imprimantes to authenticated;
grant update (etiquette_largeur_mm, etiquette_hauteur_mm) on public.imprimantes to authenticated;

-- Une étiquette part sur une imprimante d'étiquettes, un ticket sur une imprimante de tickets.
create or replace function prive.verifier_regle_impression()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  usage public.usage_imprimante;
begin
  if (new.poste_id is not null or new.categorie_id is not null)
     and not prive.fonctionnalite_active(new.restaurant_id, 'postes_preparation') then
    raise exception 'Les destinations par poste ou par catégorie sont réservées à la formule Premium'
      using errcode = '42501';
  end if;
  select i.usage into usage from public.imprimantes i where i.id = new.imprimante_id;
  if (new.document = 'etiquette') <> (usage = 'etiquette') then
    raise exception 'Les étiquettes vont sur une imprimante d''étiquettes, les tickets sur une imprimante de tickets'
      using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Étiquettes d'une commande : une par unité. Sans filtre, les produits marqués « imprime étiquette » ;
-- avec un poste ou une catégorie, tous les produits concernés. tout = true : toutes les lignes.
create or replace function prive.contenu_etiquettes(commande uuid, poste uuid default null,
  categorie uuid default null, tout boolean default false)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with lignes as (
    select l.id, l.nom_produit, l.nom_variante, l.instructions, l.quantite, l.position,
      coalesce((select jsonb_agg(jsonb_build_object('nom', o.nom_choix, 'quantite', o.quantite)
                order by o.etape_titre, o.nom_choix)
               from public.options_lignes_commande o where o.ligne_id = l.id), '[]'::jsonb) as options
    from public.lignes_commande l
    left join public.produits p on p.id = l.produit_id
    where l.commande_id = commande and l.statut <> 'annulee'
      and (tout
        or (poste is null and categorie is null and coalesce(p.imprime_etiquette, false))
        or (poste is not null and exists (select 1 from public.taches_preparation t
                                          where t.ligne_id = l.id and t.poste_id = poste))
        or (categorie is not null and l.categorie_id = categorie))
  ),
  unites as (
    select lignes.*, n, row_number() over (order by lignes.position, n) as rang
    from lignes cross join generate_series(1, lignes.quantite) n
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'document', 'etiquette',
      'cle', u.id || ':' || u.n,
      'restaurant', r.nom,
      'fuseau', r.fuseau_horaire,
      'numero', c.numero,
      'mode', c.mode,
      'emplacement', c.emplacement,
      'prenom', c.prenom_client,
      'cree_le', c.validee_le,
      'nom', u.nom_produit,
      'variante', u.nom_variante,
      'options', u.options,
      'instructions', u.instructions,
      'rang', u.rang,
      'total', (select count(*) from unites))
    order by u.rang), '[]'::jsonb)
  from unites u
  cross join public.commandes c
  join public.restaurants r on r.id = c.restaurant_id
  where c.id = commande;
$$;

-- Travaux automatiques : tickets (B15) et étiquettes, une tâche par étiquette et par exemplaire.
create or replace function prive.creer_travaux(commande uuid, declencheur public.declencheur_impression)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  regle record;
  contenu jsonb;
  etiquette jsonb;
  crees integer := 0;
  ajoute integer;
begin
  select co.id, co.restaurant_id, co.statut, pr.mode_sortie_commandes into c
  from public.commandes co join public.parametres_restaurants pr on pr.restaurant_id = co.restaurant_id
  where co.id = commande;
  -- Affichage seul : aucune impression automatique.
  if c.id is null or c.statut = 'annulee' or c.mode_sortie_commandes = 'affichage' then
    return 0;
  end if;
  for regle in
    select rg.* from public.regles_impression rg join public.imprimantes i on i.id = rg.imprimante_id
    where rg.restaurant_id = c.restaurant_id and rg.actif and rg.declencheur = creer_travaux.declencheur
      and i.actif and i.impression_auto and prive.imprimante_utilisable(i.id)
      and ((rg.document in ('ticket_client', 'ticket_preparation') and i.usage = 'ticket')
        or (rg.document = 'etiquette' and i.usage = 'etiquette'))
  loop
    if regle.document = 'etiquette' then
      for etiquette in
        select value from jsonb_array_elements(prive.contenu_etiquettes(commande, regle.poste_id, regle.categorie_id))
      loop
        for copie in 1..regle.copies loop
          insert into public.files_impression (restaurant_id, imprimante_id, commande_id, regle_id, document,
            contenu, cle_unicite, cree_par)
          values (c.restaurant_id, regle.imprimante_id, commande, regle.id, 'etiquette', etiquette,
            'auto:' || commande || ':' || regle.id || ':' || (etiquette ->> 'cle') || ':' || copie, null)
          on conflict (cle_unicite) do nothing;
          get diagnostics ajoute = row_count;
          crees := crees + ajoute;
        end loop;
      end loop;
      continue;
    end if;
    contenu := prive.contenu_bon(commande, regle.document, regle.poste_id, regle.categorie_id);
    -- Un poste sans produit dans cette commande n'imprime rien.
    if jsonb_array_length(contenu -> 'lignes') = 0 then
      continue;
    end if;
    for copie in 1..regle.copies loop
      insert into public.files_impression (restaurant_id, imprimante_id, commande_id, regle_id, document,
        contenu, cle_unicite, cree_par)
      values (c.restaurant_id, regle.imprimante_id, commande, regle.id, regle.document, contenu,
        'auto:' || commande || ':' || regle.id || ':' || copie, null)
      on conflict (cle_unicite) do nothing;
      get diagnostics ajoute = row_count;
      crees := crees + ajoute;
    end loop;
  end loop;
  return crees;
end;
$$;

-- Étiquettes à la demande : toutes les unités de la commande ; DUPLICATA si déjà imprimées.
create or replace function public.imprimer_etiquettes(commande uuid, imprimante uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  restaurant uuid;
  deja boolean;
  n integer;
begin
  select c.restaurant_id into restaurant from public.commandes c where c.id = commande;
  if restaurant is null or not prive.a_permission(restaurant, 'commandes.creer') then
    raise exception 'Commande introuvable' using errcode = 'P0002';
  end if;
  perform prive.verifier_imprimante_manuelle(imprimante, restaurant);
  if not exists (select 1 from public.imprimantes i where i.id = imprimante and i.usage = 'etiquette') then
    raise exception 'Choisissez une imprimante d''étiquettes' using errcode = '22023';
  end if;
  deja := exists (select 1 from public.files_impression f
                  where f.commande_id = imprimer_etiquettes.commande and f.document = 'etiquette'
                    and f.statut in ('imprime', 'reserve', 'en_attente', 'a_verifier'));
  insert into public.files_impression (restaurant_id, imprimante_id, commande_id, document, contenu,
    cle_unicite, duplicata)
  select restaurant, imprimante, commande, 'etiquette', e.value, 'manuel:' || gen_random_uuid(), deja
  from jsonb_array_elements(prive.contenu_etiquettes(commande, null, null, true)) e;
  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'Aucun produit à étiqueter dans cette commande' using errcode = '22023';
  end if;
  return n;
end;
$$;

-- Les tickets ne partent pas sur une imprimante d'étiquettes, ni l'inverse.
create or replace function prive.verifier_usage_travail()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.document <> 'test' and ((new.document = 'etiquette') <> exists (
      select 1 from public.imprimantes i where i.id = new.imprimante_id and i.usage = 'etiquette')) then
    raise exception 'Ce document ne peut pas sortir sur cette imprimante' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger files_impression_usage before insert on public.files_impression
  for each row execute function prive.verifier_usage_travail();

-- Le Bridge reçoit aussi le format des étiquettes.
create or replace function public.pont_travaux()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pont uuid := prive.pont_courant();
  restaurant uuid;
begin
  if pont is null then
    raise exception 'Print Bridge non appairé ou révoqué' using errcode = '42501';
  end if;
  select a.restaurant_id into restaurant from public.appareils a where a.id = pont;
  update public.appareils set derniere_activite_le = now()
  where id = pont and (derniere_activite_le is null or derniere_activite_le < now() - interval '20 seconds');
  return jsonb_build_object(
    'imprimantes', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'nom', i.nom, 'usage', i.usage,
        'connexion', i.connexion, 'adresse_ip', i.adresse_ip, 'port', i.port, 'nom_systeme', i.nom_systeme,
        'largeur_mm', i.largeur_mm, 'langage', i.langage, 'etiquette_largeur_mm', i.etiquette_largeur_mm,
        'etiquette_hauteur_mm', i.etiquette_hauteur_mm) order by i.nom)
      from public.imprimantes i
      where i.restaurant_id = restaurant and i.actif and (i.pont_id is null or i.pont_id = pont)
        and prive.imprimante_utilisable(i.id)), '[]'::jsonb),
    'travaux', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'imprimante_id', f.imprimante_id,
        'document', f.document, 'tentatives', f.tentatives) order by f.cree_le, f.cle_unicite)
      from public.files_impression f join public.imprimantes i on i.id = f.imprimante_id
      where f.restaurant_id = restaurant and (i.pont_id is null or i.pont_id = pont)
        and i.actif and prive.imprimante_utilisable(i.id)
        and (f.statut = 'en_attente'
          -- Nouvel essai après une coupure, au plus 5 fois, espacés de 30 secondes (R15.5).
          or (f.statut = 'erreur' and f.tentatives < 5 and f.maj_le < now() - interval '30 seconds'))), '[]'::jsonb));
end;
$$;

revoke execute on function prive.contenu_etiquettes(uuid, uuid, uuid, boolean) from public;
revoke execute on function prive.verifier_usage_travail() from public;
revoke execute on function public.imprimer_etiquettes(uuid, uuid) from public, anon;
grant execute on function public.imprimer_etiquettes(uuid, uuid) to authenticated;
