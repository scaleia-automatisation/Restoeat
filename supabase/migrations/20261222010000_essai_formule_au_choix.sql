-- =============================================================================
-- Essai gratuit de 7 jours en Basic comme en Pro (R2.7, décision du fondateur du 22 décembre 2026)
-- -----------------------------------------------------------------------------
-- - La formule se choisit à la création du restaurant ; l'essai dure 7 jours dans les deux cas.
-- - Sans formule précisée, l'essai reste en Pro : les appels existants ne changent pas.
-- - Les abonnements et essais en cours ne sont pas modifiés.
-- =============================================================================

-- La signature change : l'ancienne fonction est retirée pour éviter deux versions ambiguës.
drop function public.creer_restaurant(text, text, text, text, text);

create or replace function public.creer_restaurant(
  nom_restaurant text,
  ville_restaurant text,
  pays_restaurant text,
  devise_restaurant text,
  fuseau_restaurant text,
  code_formule text default 'premium'
)
returns table (id_restaurant uuid, slug_restaurant text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  utilisateur uuid := (select auth.uid());
  nouvelle_organisation uuid;
  nouveau_restaurant uuid;
  base_slug text;
  slug_final text;
  role_proprietaire uuid;
  formule uuid;
begin
  if utilisateur is null then
    raise exception 'Connexion requise' using errcode = '42501';
  end if;
  if (select type from public.utilisateurs where id = utilisateur) <> 'personnel' then
    raise exception 'Seul un compte professionnel peut créer un restaurant' using errcode = '42501';
  end if;
  -- Limite de sécurité contre les créations en masse (une organisation peut en avoir plus via le Super Admin).
  if (select count(*) from public.restaurants where cree_par = utilisateur) >= 10 then
    raise exception 'Nombre maximal de restaurants atteint' using errcode = 'P0001';
  end if;

  nom_restaurant := btrim(nom_restaurant);
  if char_length(nom_restaurant) not between 1 and 120 then
    raise exception 'Nom de restaurant invalide' using errcode = '22023';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = fuseau_restaurant) then
    raise exception 'Fuseau horaire inconnu' using errcode = '22023';
  end if;
  select id into formule from public.plans_tarifaires where code = code_formule and actif;
  if formule is null then
    raise exception 'Formule inconnue' using errcode = '22023';
  end if;

  base_slug := btrim(regexp_replace(lower(extensions.unaccent(nom_restaurant)), '[^a-z0-9]+', '-', 'g'), '-');
  if base_slug = '' then base_slug := 'restaurant'; end if;
  slug_final := prive.slug_disponible(left(base_slug, 70));

  insert into public.organisations (nom) values (nom_restaurant) returning id into nouvelle_organisation;

  insert into public.restaurants (organisation_id, nom, slug, ville, pays, devise, fuseau_horaire, cree_par)
  values (nouvelle_organisation, nom_restaurant, slug_final, nullif(btrim(ville_restaurant), ''),
          upper(pays_restaurant), upper(devise_restaurant), fuseau_restaurant, utilisateur)
  returning id into nouveau_restaurant;

  -- Le déclencheur vient d'ouvrir l'essai de 7 jours : on y applique la formule choisie.
  update public.abonnements set plan_id = formule where restaurant_id = nouveau_restaurant;

  insert into public.parametres_restaurants (restaurant_id) values (nouveau_restaurant);

  insert into public.utilisateurs_roles (utilisateur_id, role, organisation_id)
  values (utilisateur, 'proprietaire_organisation', nouvelle_organisation);

  select id into role_proprietaire from public.roles where code = 'proprietaire' and restaurant_id is null;
  insert into public.employes (restaurant_id, utilisateur_id, role_id)
  values (nouveau_restaurant, utilisateur, role_proprietaire);

  insert into public.journaux_activite (restaurant_id, organisation_id, acteur_id, acteur_type, action, cible_table, cible_id, details)
  values (nouveau_restaurant, nouvelle_organisation, utilisateur, 'utilisateur', 'restaurant.cree', 'restaurants', nouveau_restaurant,
          jsonb_build_object('formule', code_formule));

  return query select nouveau_restaurant, slug_final;
end;
$$;

revoke execute on function public.creer_restaurant(text, text, text, text, text, text) from public, anon;
grant execute on function public.creer_restaurant(text, text, text, text, text, text) to authenticated;

notify pgrst, 'reload schema';
