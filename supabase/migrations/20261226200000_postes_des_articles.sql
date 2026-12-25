-- =============================================================================
-- Postes de préparation des articles (R5.24, R11.1).
-- Un article (frites, sauce, pain…) peut aller vers un ou plusieurs postes, comme un produit. Quand il est
-- choisi dans une commande, chacun de ses postes reçoit une tâche, et l'écran dit quel choix le concerne.
-- Tout est additif : un article sans poste garde le comportement d'avant.
-- =============================================================================

create table public.articles_postes (
  restaurant_id uuid not null,
  ingredient_id uuid not null,
  poste_id uuid not null,
  cree_le timestamptz not null default now(),
  primary key (ingredient_id, poste_id),
  foreign key (restaurant_id, ingredient_id) references public.ingredients (restaurant_id, id) on delete cascade,
  foreign key (restaurant_id, poste_id) references public.postes_preparation (restaurant_id, id) on delete cascade
);
create index articles_postes_poste on public.articles_postes (poste_id);

alter table public.articles_postes enable row level security;
create policy articles_postes_lecture on public.articles_postes for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));
create policy articles_postes_ajout on public.articles_postes for insert to authenticated
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));
create policy articles_postes_suppression on public.articles_postes for delete to authenticated
  using ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));
revoke all on public.articles_postes from anon, authenticated;
grant select, insert, delete on public.articles_postes to authenticated;
grant select, insert, update, delete on public.articles_postes to service_role;

-- -----------------------------------------------------------------------------
-- La commande retient l'article de chaque choix, comme elle retient déjà le produit d'un menu : une
-- commande programmée garde ses postes même si les étapes du produit sont refaites entre-temps.
-- -----------------------------------------------------------------------------
alter table public.options_lignes_commande
  add column ingredient_id uuid references public.ingredients (id) on delete set null;
create index options_lignes_ingredient on public.options_lignes_commande (ingredient_id)
  where ingredient_id is not null;
update public.options_lignes_commande o set ingredient_id = c.ingredient_id
from public.choix_composition c where c.id = o.choix_id and c.ingredient_id is not null;

create or replace function prive.article_de_l_option()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.ingredient_id := (select c.ingredient_id from public.choix_composition c where c.id = new.choix_id);
  return new;
end;
$$;
revoke execute on function prive.article_de_l_option() from public;
create trigger options_lignes_article before insert on public.options_lignes_commande
  for each row when (new.choix_id is not null and new.ingredient_id is null)
  execute function prive.article_de_l_option();

-- -----------------------------------------------------------------------------
-- Envoi en cuisine : une tâche par poste concerné (R11.1, R5.7, R5.24)
-- -----------------------------------------------------------------------------
create or replace function prive.envoyer_en_cuisine(commande uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  avec_postes boolean;
begin
  select co.id, co.restaurant_id, co.statut into c from public.commandes co where co.id = commande;
  if c.id is null or c.statut not in ('nouvelle', 'en_preparation') then
    return;
  end if;
  if exists (select 1 from public.taches_preparation t where t.commande_id = commande) then
    return;
  end if;
  -- Sans la formule Premium, tout va vers l'écran « toutes commandes ».
  avec_postes := prive.fonctionnalite_active(c.restaurant_id, 'postes_preparation');

  insert into public.taches_preparation (restaurant_id, commande_id, ligne_id, poste_id, categorie_id, quantite)
  with lignes as (
    select l.id, l.produit_id, l.categorie_id, l.quantite
    from public.lignes_commande l
    where l.commande_id = commande and l.statut <> 'annulee'
  ),
  postes as (
    -- Postes du produit et des produits choisis dans un menu (ex. la boisson du menu).
    select distinct li.id as ligne_id, pp.poste_id
    from lignes li
    join public.produits_postes pp on pp.produit_id = li.produit_id
      or pp.produit_id in (select o.produit_lie_id from public.options_lignes_commande o
                           where o.ligne_id = li.id and o.produit_lie_id is not null)
    join public.postes_preparation po on po.id = pp.poste_id and po.actif
    where avec_postes
  ),
  taches as (
    -- Un produit sans poste garde sa tâche sans poste, même si un de ses articles en a un : sinon le poste
    -- de la sauce terminerait à lui seul tout le burger.
    select li.id as ligne_id, po.poste_id
    from lignes li left join postes po on po.ligne_id = li.id
    union
    -- Postes des articles choisis dans les étapes. L'union évite le doublon avec le poste du produit.
    select li.id, ap.poste_id
    from lignes li
    join public.options_lignes_commande o on o.ligne_id = li.id
    join public.articles_postes ap on ap.ingredient_id = o.ingredient_id
    join public.postes_preparation po on po.id = ap.poste_id and po.actif
    where avec_postes
  )
  select c.restaurant_id, commande, li.id, t.poste_id, li.categorie_id, li.quantite
  from lignes li
  join taches t on t.ligne_id = li.id
  on conflict do nothing;
end;
$$;

-- -----------------------------------------------------------------------------
-- Écran : « a_preparer » marque les choix qui ont envoyé la tâche à ce poste (article ou produit d'un menu).
-- Quand le poste est déjà celui du produit, il prépare tout : rien n'est marqué.
-- Seul l'ajout est appliqué, sur la version en place ; la migration s'arrête si le texte attendu n'y est pas.
-- -----------------------------------------------------------------------------
do $migration$
declare
  definition text := pg_get_functiondef('public.flux_ecran(uuid)'::regprocedure);
  avant text := '''quantite'', o.quantite) order by o.ordre)';
begin
  if position(avant in definition) = 0 then
    raise exception 'Choix introuvables dans public.flux_ecran';
  end if;
  execute replace(definition, avant, '''quantite'', o.quantite,
                              ''a_preparer'', t.poste_id is not null
                                and not exists (select 1 from public.produits_postes pp
                                  where pp.produit_id = l.produit_id and pp.poste_id = t.poste_id)
                                and (exists (select 1 from public.articles_postes ap
                                    where ap.ingredient_id = o.ingredient_id and ap.poste_id = t.poste_id)
                                  or exists (select 1 from public.produits_postes pp
                                    where pp.produit_id = o.produit_lie_id and pp.poste_id = t.poste_id)))
                              order by o.ordre)');
end;
$migration$;
