-- =============================================================================
-- Quartiers de livraison : une liste de quartiers par ville, ceux que le restaurant
-- livre et le prix de livraison de chacun (règle R17.21, docs/BUSINESS_RULES.md).
--
-- Un restaurant peut ajouter un quartier absent de la liste : il lui reste propre.
-- Tant qu'aucun quartier n'est coché, rien ne change : texte libre et frais uniques.
-- Additive : aucune donnée supprimée.
-- =============================================================================

create table public.quartiers (
  id uuid primary key default gen_random_uuid(),
  ville_code text not null references public.villes (code),
  nom text not null check (nom = btrim(nom) and char_length(nom) between 2 and 60),
  -- Nul : quartier de la liste commune. Sinon : ajouté par ce restaurant, pour lui seul.
  restaurant_id uuid references public.restaurants (id) on delete cascade,
  actif boolean not null default true
);
create unique index quartiers_nom_unique on public.quartiers
  (ville_code, prive.texte_recherche(nom), restaurant_id) nulls not distinct;
create index quartiers_restaurant on public.quartiers (restaurant_id) where restaurant_id is not null;

create table public.restaurant_quartiers_livraison (
  restaurant_id uuid not null references public.restaurants (id) on delete cascade,
  quartier_id uuid not null references public.quartiers (id) on delete cascade,
  prix_livraison integer not null check (prix_livraison between 0 and 1000000000),
  primary key (restaurant_id, quartier_id)
);
create index restaurant_quartiers_livraison_quartier on public.restaurant_quartiers_livraison (quartier_id);

-- Lecture et écriture passent par les fonctions ci-dessous.
alter table public.quartiers enable row level security;
alter table public.restaurant_quartiers_livraison enable row level security;
create policy quartiers_lecture on public.quartiers for select to authenticated
  using (restaurant_id is null or restaurant_id in (select prive.restaurants_accessibles()));
create policy restaurant_quartiers_livraison_lecture on public.restaurant_quartiers_livraison
  for select to authenticated using (restaurant_id in (select prive.restaurants_accessibles()));
revoke all on public.quartiers, public.restaurant_quartiers_livraison from anon, authenticated;
grant select on public.quartiers, public.restaurant_quartiers_livraison to authenticated;

-- Quartiers et communes usuels des grandes villes. Pour en ajouter : une ligne dans public.quartiers.
insert into public.quartiers (ville_code, nom)
select liste.ville, btrim(n)
from (values
  ('sn-dakar', 'Almadies|Amitié|Bel-Air|Biscuiterie|Bopp|Cambérène|Castors|Cité Keur Gorgui|Colobane|Derklé|Dieuppeul|Fann|Fann Hock|Fass|Gibraltar|Golf Sud|Gorée|Grand Dakar|Grand Yoff|Guédiawaye|Gueule Tapée|Hann|Hann Maristes|HLM|HLM Grand Yoff|Karack|Keur Massar|Liberté 1|Liberté 2|Liberté 3|Liberté 4|Liberté 5|Liberté 6|Malika|Mamelles|Mbao|Médina|Mermoz|Ngor|Nord Foire|Ouakam|Ouest Foire|Parcelles Assainies|Patte d''Oie|Pikine|Plateau|Point E|Rufisque|Sacré-Cœur 1|Sacré-Cœur 2|Sacré-Cœur 3|Sicap Baobabs|Sicap Foire|Scat Urbam|Sud Foire|Thiaroye|Virage|Yeumbeul|Yoff|Zone B|Zone de Captage'),
  ('sn-pikine', 'Dalifort|Diamaguène|Djidah Thiaroye Kao|Guinaw Rail|Icotaf|Mbao|Pikine Est|Pikine Nord|Pikine Ouest|Sicap Mbao|Thiaroye Gare|Thiaroye-sur-Mer|Yeumbeul'),
  ('sn-guediawaye', 'Golf Sud|Hamo|Médina Gounass|Ndiarème Limamoulaye|Sahm Notaire|Wakhinane Nimzatt'),
  ('sn-rufisque', 'Arafat|Bargny|Colobane|Diokoul|Gouye Mouride|Keury Kao|Keury Souf|Mérina|Rufisque Est|Rufisque Nord|Rufisque Ouest|Santhiaba|Thiawlène'),
  ('sn-thies', 'Cité Lamy|Cité Malick Sy|Diakhao|Dixième|Escale|Grand Standing|Grand Thiès|Hersent|Keur Mame El Hadji|Médina Fall|Mbour 1|Mbour 2|Mbour 3|Nguinth|Parcelles Assainies|Randoulène|Sampathé|Som|Takhikao|Thialy'),
  ('sn-saint-louis', 'Balacoss|Bango|Boudiouck|Corniche|Darou|Diaminar|Goxu Mbacc|Guet Ndar|Hydrobase|Île Nord|Île Sud|Khor|Léona|Ndar Toute|Ndiolofène|Ngallèle|Pikine|Sanar|Sor'),
  ('sn-mbour', '11 Novembre|Château d''Eau|Darou Salam|Diamaguène|Escale|Golf|Grand Mbour|Liberté|Médine|Mbour Sérère|Mbour Toucouleur|Oncad|Santessou|Téfess|Thiocé Est|Thiocé Ouest|Tripano|Zone Résidentielle|Zone Sonatel'),
  ('sn-saly', 'Saly Carrefour|Saly Coulang|Saly Niakh Niakhal|Saly Portudal|Saly Station|Saly Tapée|Saly Vélingara'),
  ('sn-kaolack', 'Bongré|Boustane|Dialègne|Kasnack|Kasaville|Léona|Médina Baye|Médina Mbaba|Ndangane|Ndorong|Sam|Sara|Thioffack|Touba Kaolack'),
  ('sn-ziguinchor', 'Belfort|Boucotte|Boudody|Colobane|Diabir|Escale|Goumel|Grand Dakar|Kandé|Kandialang|Lyndiane|Néma|Peyrissac|Santhiaba|Tilène|Tiefène'),
  ('sn-touba', 'Darou Khoudoss|Darou Marnane|Darou Minam|Dianatoul Mahwa|Gare Bou Ndaw|Guédé|Keur Niang|Madiyana|Ndamatou|Touba Mosquée'),
  ('ci-abidjan', 'Abobo|Abobo Baoulé|Abobo Gare|Adjamé|Adjamé 220 Logements|Adjamé Williamsville|Angré|Anyama|Attécoubé|Biétry|Bingerville|Cocody|Cocody Ambassades|Cocody Blockhaus|Cocody Centre|Cocody Danga|Cocody Saint-Jean|Deux Plateaux|Deux Plateaux Vallon|Faya|Gonzagueville|Koumassi|Koumassi Remblais|Locodjro|M''Badon|M''Pouto|Marcory|Marcory Résidentiel|Palmeraie|Plateau|Port-Bouët|Riviera 1|Riviera 2|Riviera 3|Riviera 4|Riviera Bonoumin|Riviera Golf|Songon|Treichville|Vridi|Yopougon|Yopougon Maroc|Yopougon Niangon|Yopougon Selmer|Yopougon Siporex|Yopougon Toits Rouges|Zone 3|Zone 4'),
  ('ci-bouake', 'Ahougnansou|Air France|Belleville|Broukro|Commerce|Dar Es Salam|Djébonoua|Gonfreville|Kennedy|Koko|N''Gattakro|Nimbo|Sokoura|Tolla Kouadiokro|Zone Industrielle'),
  ('ci-yamoussoukro', '220 Logements|Assabou|Dioulabougou|Habitat|Kokrenou|Millionnaire|Morofé|N''Zuessy|Résidentiel'),
  ('ci-san-pedro', 'Balmer|Bardot|Cité|Lac|Poro|Séwéké|Zone Industrielle'),
  ('ml-bamako', 'ACI 2000|Badalabougou|Baco-Djicoroni|Bagadadji|Banankabougou|Banconi|Bolibana|Boulkassoumbougou|Bozola|Centre Commercial|Daoudabougou|Darsalam|Djélibougou|Djicoroni Para|Doumanzana|Dravéla|Faladié|Garantiguibougou|Hamdallaye|Hippodrome|Kalaban Coro|Kalaban Coura|Korofina|Lafiabougou|Magnambougou|Médina Coura|Missabougou|Missira|N''Golonina|N''Tomikorobougou|Niamakoro|Niaréla|Point G|Quartier du Fleuve|Quartier Mali|Quinzambougou|Sabalibougou|Sébénikoro|Senou|Sikoroni|Sirakoro|Sogoniko|Sokorodji|Sotuba|Torokorobougou|Yirimadio'),
  ('bf-ouagadougou', '1200 Logements|Balkuy|Bendogo|Bilbalogho|Bogodogo|Cissin|Cité An II|Cité An III|Dapoya|Dassasgho|Gounghin|Hamdalaye|Kalgondin|Kamsonghin|Karpala|Kilwin|Kossodo|Koulouba|Kouritenga|Larlé|Nagrin|Nioko|Ouaga 2000|Ouidi|Paspanga|Patte d''Oie|Pissy|Rimkieta|Saaba|Samandin|Sanyiri|Sig-Noghin|Somgandé|Tampouy|Tanghin|Wayalghin|Wemtenga|Yagma|Zogona|Zogbedo|Zone du Bois'),
  ('bf-bobo-dioulasso', 'Accart-Ville|Belleville|Bindougousso|Bolomakoté|Colma|Diarradougou|Dioulassoba|Dogona|Farakan|Hamdalaye|Koko|Lafiabougou|Ouezzin-Ville|Sarfalao|Secteur 25|Sikasso-Cira|Tounouma|Yéguéré'),
  ('bj-cotonou', 'Agla|Agontikon|Ahouansori|Aïbatin|Aïdjèdo|Akpakpa|Akpakpa Dodomè|Avotrou|Ayélawadjè|Cadjèhoun|Dantokpa|Dédokpo|Fidjrossè|Fifadji|Ganhi|Gbèdjromédé|Gbégamey|Guinkomey|Haie Vive|Houéyiho|Jéricho|Jonquet|Kouhounou|Ménontin|Missèbo|Saint-Jean|Saint-Michel|Sainte-Rita|Sènadé|Sikècodji|Vêdoko|Vodjè|Wologuèdè|Xwlacodji|Zogbo|Zongo'),
  ('bj-abomey-calavi', 'Agori|Akassato|Arconville|Bidossessi|Calavi Centre|Godomey|Hêvié|Kpota|Ouèdo|Tankpè|Togba|Tokan|Zogbadjè|Zoundja'),
  ('bj-porto-novo', 'Adjarra|Agbokou|Attakè|Avakpa|Djassin|Djègan-Daho|Djègan-Kpèvi|Dowa|Foun-Foun|Hounsa|Houèzounmè|Ouando|Tokpota'),
  ('bj-parakou', 'Albarika|Alaga|Banikanni|Dépôt|Gah|Guéma|Kpébié|Ladjifarani|Madina|Okédama|Titirou|Tourou|Wansirou|Zongo'),
  ('tg-lome', 'Adakpamé|Adawlato|Adéwi|Adidogomé|Adidoadin|Agbalépédogan|Agoè|Agoè Assiyéyé|Aflao Gakli|Akodésséwa|Amoutivé|Assigamé|Assivito|Attiégou|Avédji|Baguida|Bè|Bè Kpota|Cacavéli|Casablanca|Dékon|Djidjolé|Forever|Gbadago|Gbényédji|Gbossimé|Hanoukopé|Hédzranawoé|Kagomé|Kanyikopé|Kégué|Klikamé|Kodjoviakopé|Kpéhénou|Nukafu|Nyékonakpoé|Octaviano Nétimé|Résidence du Bénin|Sagbado|Soviépé|Tokoin|Tokoin Hôpital|Tokoin Wuiti|Totsi|Zanguéra'),
  ('ne-niamey', 'Aéroport|Banifandou|Banizoumbou|Boukoki|Bobiel|Cité Caisse|Cité Chinoise|Cité Fayçal|Couronne Nord|Dan Gao|Dar Es Salam|Francophonie|Gamkallé|Gawèye|Goudel|Grand Marché|Harobanda|Kalley|Karadjé|Kouara Kano|Koira Tégui|Koubia|Lacouroussou|Lazaret|Maourey|Niamey 2000|Nouveau Marché|Plateau|Poudrière|Recasement|Route Filingué|Saga|Talladjé|Terminus|Wadata|Yantala|Zongo'),
  ('cm-douala', 'Akwa|Akwa Nord|Bali|Bépanda|Bessengué|Bonabéri|Bonadibong|Bonamouang|Bonamoussadi|Bonanjo|Bonantoné|Bonapriso|Cité des Palmiers|Cité SIC|Deïdo|Denver|Japoma|Kotto|Koumassi|Logbaba|Logbessou|Logpom|Makepe|Mboppi|Ndogbong|Ndogpassi|Ndokoti|New Bell|New Deïdo|Nkongmondo|Nyalla|PK 8|PK 10|PK 12|PK 14|Santa Barbara|Village|Yassa|Youpwé'),
  ('cm-yaounde', 'Ahala|Anguissa|Bastos|Biyem-Assi|Briqueterie|Centre-ville|Cité Verte|Djoungolo|Efoulan|Ekounou|Ekoudou|Elig-Edzoa|Elig-Essono|Emana|Emombo|Essos|Étoa-Meki|Étoudi|Golf|Kondengui|Madagascar|Melen|Mendong|Messa|Messassi|Mimboman|Mokolo|Mvan|Mvog-Ada|Mvog-Atangana-Mballa|Mvog-Betsi|Mvog-Mbi|Mvolyé|Ngoa-Ekellé|Ngousso|Nkolbisson|Nkol-Eton|Nkoldongo|Nkolmesseng|Nkomo|Nlongkak|Nsam|Nsimeyong|Obili|Obobogo|Odza|Olembé|Omnisports|Oyom-Abang|Santa Barbara|Simbock|Tsinga'),
  ('ga-libreville', 'Akanda|Akébé|Alibandeng|Ancienne Sobraga|Angondjé|Atong-Abè|Avéa|Avorbam|Batavéa|Batterie IV|Belle-Vue|Bikélé|Charbonnages|Cocotiers|Derrière la Prison|Dragons|Glass|Gros-Bouquet|Kinguélé|La Sablière|Lalala|London|Louis|Mindoubé|Mont-Bouët|Montagne Sainte|Nkembo|Nombakélé|Nzeng-Ayong|Okala|Oloumi|Owendo|Petit-Paris|PK 5|PK 8|PK 12|Plaine Niger|Plaine Orety|Quaben|Rio|Sotéga|Venez-Voir'),
  ('cg-brazzaville', 'Bacongo|Batignolles|Centre-ville|Château d''Eau|Diata|Djiri|Kinsoundi|Kintélé|Kombo|La Glacière|Madibou|Makélékélé|Mansimou|Massengo|Massina|Mfilou|Mikalou|Moukondo|Moungali|Mpila|Mpissa|Ngamakosso|Nkombo|OCH|Ouenzé|Plateau des 15 Ans|Plateau Ville|Poto-Poto|Talangaï|Texaco'),
  ('cg-pointe-noire', 'Centre-ville|Côte Sauvage|Loandjili|Lumumba|Mongo-Mpoukou|Mpaka|Mpita|Mvou-Mvou|Ngoyo|OCH|Siafoumou|Tié-Tié|Tchimbamba|Vindoulou|Wharf'),
  ('td-n-djamena', 'Amriguébé|Ardep-Djoumal|Bololo|Chagoua|Dembé|Diguel|Djambal-Barh|Farcha|Gassi|Goudji|Klémat|Kabalaye|Madjorio|Mardjan-Daffack|Moursal|N''Djari|Paris-Congo|Ridina|Sabangali|Walia'),
  ('cf-bangui', 'Bimbo|Boy-Rabe|Castors|Centre-ville|Combattant|Fatima|Fouh|Gobongo|Km 5|Lakouanga|Miskine|Ouango|Pétévo|PK 10|PK 12|Sica'),
  ('gw-bissau', 'Antula|Bairro Militar|Bandim|Belém|Bissau Velho|Bôr|Chão de Papel|Cuntum|Cupelom|Mindará|Missira|Pluba|Praça|Quelélé|Santa Luzia')
) liste (ville, noms), unnest(string_to_array(liste.noms, '|')) n;

-- Ville du restaurant dans la liste des villes (nul : ville saisie à la main ou absente).
create or replace function prive.ville_restaurant(restaurant uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select v.code from public.restaurants r join public.villes v on v.pays = r.pays and v.nom = r.ville
  where r.id = restaurant;
$$;
revoke execute on function prive.ville_restaurant(uuid) from public;

-- Quartiers livrés, dans la ville actuelle du restaurant.
create or replace function prive.quartiers_desservis(restaurant uuid)
returns table (id uuid, nom text, prix integer)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.nom, l.prix_livraison
  from public.restaurant_quartiers_livraison l join public.quartiers q on q.id = l.quartier_id
  where l.restaurant_id = restaurant and q.actif and q.ville_code = prive.ville_restaurant(restaurant);
$$;
revoke execute on function prive.quartiers_desservis(uuid) from public;

-- Quartier demandé par une commande. Aucune ligne si le restaurant n'a coché aucun quartier.
create or replace function prive.quartier_choisi(restaurant uuid, livraison jsonb)
returns table (nom text, prix integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  demande text := nullif(livraison ->> 'quartier_id', '');
begin
  if not exists (select 1 from prive.quartiers_desservis(restaurant)) then
    return;
  end if;
  if demande is null then
    raise exception 'Choisissez le quartier de livraison' using errcode = '22023';
  end if;
  return query select d.nom, d.prix from prive.quartiers_desservis(restaurant) d where d.id::text = demande;
  if not found then
    raise exception 'Ce restaurant ne livre pas dans ce quartier' using errcode = '22023';
  end if;
end;
$$;
revoke execute on function prive.quartier_choisi(uuid, jsonb) from public;

-- Paramètres et caisse : quartiers de la ville, avec le prix de ceux qui sont livrés.
create or replace function public.quartiers_restaurant(restaurant uuid)
returns table (id uuid, nom text, propre boolean, prix integer)
language sql
stable
security definer
set search_path = ''
as $$
  select q.id, q.nom, q.restaurant_id is not null, l.prix_livraison
  from public.quartiers q
  left join public.restaurant_quartiers_livraison l on l.quartier_id = q.id and l.restaurant_id = restaurant
  where restaurant in (select prive.restaurants_accessibles())
    and q.actif and q.ville_code = prive.ville_restaurant(restaurant)
    and (q.restaurant_id is null or q.restaurant_id = restaurant)
  order by q.nom;
$$;
revoke execute on function public.quartiers_restaurant(uuid) from public, anon;
grant execute on function public.quartiers_restaurant(uuid) to authenticated;

-- Remplace la liste des quartiers livrés : [{"id", "prix"}], ou [{"nom", "prix"}] pour un quartier à
-- ajouter. Un quartier ajouté par le restaurant puis décoché disparaît de sa liste.
create or replace function public.definir_quartiers_livraison(restaurant uuid, quartiers jsonb)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  ville text;
  element jsonb;
  nom_saisi text;
  quartier uuid;
  montant integer;
  choisis uuid[] := '{}';
begin
  if not prive.a_permission(restaurant, 'parametres.modifier') then
    raise exception 'Accès refusé' using errcode = '42501';
  end if;
  if quartiers is null or jsonb_typeof(quartiers) <> 'array' or jsonb_array_length(quartiers) > 300 then
    raise exception 'Quartiers invalides' using errcode = '22023';
  end if;
  ville := prive.ville_restaurant(restaurant);
  if ville is null and jsonb_array_length(quartiers) > 0 then
    raise exception 'Choisissez d''abord la ville du restaurant' using errcode = '22023';
  end if;

  delete from public.restaurant_quartiers_livraison l where l.restaurant_id = restaurant;
  for element in select value from jsonb_array_elements(quartiers) loop
    begin
      montant := (element ->> 'prix')::integer;
    exception when others then
      montant := null;
    end;
    if montant is null or montant not between 0 and 1000000000 then
      raise exception 'Prix de livraison invalide' using errcode = '22023';
    end if;
    nom_saisi := btrim(regexp_replace(coalesce(element ->> 'nom', ''), '\s+', ' ', 'g'));
    select q.id into quartier from public.quartiers q
    where q.ville_code = ville and q.actif and (q.restaurant_id is null or q.restaurant_id = restaurant)
      and case when element ? 'id' then q.id::text = element ->> 'id'
               else prive.texte_recherche(q.nom) = prive.texte_recherche(nom_saisi) end
    order by q.restaurant_id nulls first limit 1;
    if quartier is null then
      if element ? 'id' or char_length(nom_saisi) not between 2 and 60 then
        raise exception 'Quartier inconnu' using errcode = '22023';
      end if;
      insert into public.quartiers (ville_code, nom, restaurant_id) values (ville, nom_saisi, restaurant)
      returning id into quartier;
    end if;
    insert into public.restaurant_quartiers_livraison (restaurant_id, quartier_id, prix_livraison)
    values (restaurant, quartier, montant)
    on conflict (restaurant_id, quartier_id) do update set prix_livraison = excluded.prix_livraison;
    choisis := choisis || quartier;
  end loop;
  delete from public.quartiers q
  where q.restaurant_id = restaurant and q.ville_code = ville and q.id <> all (choisis);
end;
$$;
revoke execute on function public.definir_quartiers_livraison(uuid, jsonb) from public, anon;
grant execute on function public.definir_quartiers_livraison(uuid, jsonb) to authenticated;

-- Commandes et carte publique : les fonctions en place reçoivent le quartier et son prix.
--  · carte publique : quartiers livrés, avec leur prix ;
--  · caisse et commande en ligne : quartier obligatoire dès que le restaurant en a coché, noté devant
--    l'adresse (il figure ainsi sur les bons, les écrans et le suivi), prix ajouté au total après les
--    réductions, qui ne portent que sur les produits (R9.19).
do $migration$
declare
  ajout record;
  definition text;
begin
  for ajout in select * from (values
    ('prive.carte_publique(uuid, boolean)',
'                                          ''zone_livraison'', m.zone_livraison,
',
'                                          ''zone_livraison'', m.zone_livraison,
                                          ''quartiers'', case when m.mode = ''livraison'' then coalesce(
                                            (select jsonb_agg(jsonb_build_object(''id'', d.id, ''nom'', d.nom, ''prix'', d.prix)
                                                              order by d.nom)
                                             from prive.quartiers_desservis(r.id) d), ''[]''::jsonb) end,
'),
    ('prive.enregistrer_commande(uuid, jsonb, public.origine_commande)',
'  heure timestamptz;
begin',
'  heure timestamptz;
  nom_quartier text;
  frais_quartier integer;
begin'),
    ('prive.enregistrer_commande(uuid, jsonb, public.origine_commande)',
'        raise exception ''Indiquez l''''adresse de livraison'' using errcode = ''22023'';
      end if;
',
'        raise exception ''Indiquez l''''adresse de livraison'' using errcode = ''22023'';
      end if;
      -- Le quartier fixe le prix de la livraison et ouvre l''adresse : il figure ainsi sur les bons (R17.21).
      select q.nom, q.prix into nom_quartier, frais_quartier
      from prive.quartier_choisi(restaurant, livraison) q;
      adresse_saisie := left(concat_ws('' · '', nom_quartier, adresse_saisie), 300);
'),
    ('prive.enregistrer_commande(uuid, jsonb, public.origine_commande)',
'  perform prive.appliquer_avantages(nouvelle_commande, contenu);
',
'  perform prive.appliquer_avantages(nouvelle_commande, contenu);
  -- Après les réductions : elles portent sur les produits, jamais sur la livraison (R9.19).
  if frais_quartier > 0 then
    update public.commandes set frais_livraison = frais_quartier, total = total + frais_quartier
    where commandes.id = nouvelle_commande;
  end if;
'),
    ('public.commander_en_ligne(text, jsonb)',
'  refus text;
begin',
'  refus text;
  quartier record;
  frais integer;
begin'),
    ('public.commander_en_ligne(text, jsonb)',
'    begin
      latitude_client := nullif',
'    -- Le quartier choisi fixe le prix ; sans quartier coché par le restaurant, les frais uniques (R17.21).
    select q.nom, q.prix into quartier from prive.quartier_choisi(r.id, livraison) q;
    frais := coalesce(quartier.prix, reglage.frais_livraison);
    adresse_saisie := left(concat_ws('' · '', quartier.nom, adresse_saisie), 300);
    begin
      latitude_client := nullif'),
    ('public.commander_en_ligne(text, jsonb)',
'frais_livraison = reglage.frais_livraison, total = total + reglage.frais_livraison',
'frais_livraison = frais, total = total + frais')
    ) as a (fonction, avant, apres)
  loop
    definition := pg_get_functiondef(ajout.fonction::regprocedure);
    if position(ajout.avant in definition) = 0 then
      raise exception 'Texte introuvable dans %', ajout.fonction;
    end if;
    execute replace(definition, ajout.avant, ajout.apres);
  end loop;
end;
$migration$;
