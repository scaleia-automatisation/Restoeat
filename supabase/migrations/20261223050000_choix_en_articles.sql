-- =============================================================================
-- Un seul concept : tout choix d'une étape est un article (R5.10).
-- « Saignant », « Bacon » ou « Cheddar » saisis à la main deviennent des articles comme « Pain noir » :
-- photo, groupes, rupture et renommage valent partout. Seuls restent à part les produits du menu
-- (produit_lie_id) et la liste de suppléments simple de la formule Essentiel, qui n'a pas d'articles.
-- Les prix, quantités et ruptures des choix existants ne changent pas.
-- =============================================================================

-- Article du restaurant portant ce nom (sans tenir compte des majuscules), créé s'il n'existe pas.
create or replace function prive.article_nomme(restaurant uuid, nom_article text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  article uuid;
begin
  insert into public.ingredients (restaurant_id, nom) values (restaurant, btrim(nom_article))
  on conflict (restaurant_id, lower(nom)) do nothing
  returning id into article;
  if article is null then
    select i.id into article from public.ingredients i
    where i.restaurant_id = restaurant and lower(i.nom) = lower(btrim(nom_article));
  end if;
  return article;
end;
$$;
revoke execute on function prive.article_nomme(uuid, text) from public;

-- À l'ajout (saisie, modèle, duplication), un choix sans article en reçoit un. Le droit d'écrire dans
-- cette étape est vérifié ensuite par la sécurité de la table : un refus annule aussi l'article.
create or replace function prive.choix_devient_article()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if prive.fonctionnalite_active(new.restaurant_id, 'variantes_ingredients') then
    new.ingredient_id := prive.article_nomme(new.restaurant_id, new.nom);
  end if;
  return new;
end;
$$;
create trigger choix_article before insert on public.choix_composition
  for each row when (new.ingredient_id is null and new.produit_lie_id is null)
  execute function prive.choix_devient_article();

-- Choix déjà enregistrés des restaurants qui ont les articles.
update public.choix_composition c set ingredient_id = prive.article_nomme(c.restaurant_id, c.nom)
where c.ingredient_id is null and c.produit_lie_id is null
  and prive.fonctionnalite_active(c.restaurant_id, 'variantes_ingredients');
