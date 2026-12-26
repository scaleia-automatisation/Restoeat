# Modèle de données prévisionnel

Statut : **prévisionnel**, aligné sur le cahier des charges final (§22). Chaque table est créée dans le bloc qui l'utilise (voir `ROADMAP.md`), et ce document est mis à jour à ce moment-là.

---

## 1. Conventions

- Noms de tables et de colonnes en **français**, `snake_case`, **sans accents**. Les tables sont au pluriel.
- Clé primaire `id uuid default gen_random_uuid()`, sauf pour les tables de liaison et les journaux.
- Colonnes standard : `cree_le timestamptz default now()` et `maj_le timestamptz` (mise à jour par un déclencheur).
- Toute donnée d'un restaurant porte `restaurant_id uuid not null`, indexé. Les données d'organisation portent `organisation_id`.
- **Montants en unités minimales entières** (`integer` ou `bigint`) : des centimes pour l'euro, des francs pour le franc CFA, qui n'a pas de décimales. La devise est celle du restaurant (`restaurants.devise`). Pas de nombres à virgule pour l'argent.
- Taux de TVA en **pour dix mille** (`integer`, suffixe `_pdm`) : 550 = 5,5 %, 1000 = 10 %, 1800 = 18 %, 1925 = 19,25 % (Cameroun). Le pour mille ne suffisait pas pour les taux à deux décimales de la zone CFA.
- Les valeurs fixes (statuts, modes) sont des types `enum` PostgreSQL aux noms français.
- Pas de suppression physique des données métier. Le catalogue est archivé (`archive_le`) et les commandes sont annulées (statut). Les encaissements ne sont **jamais** modifiés ni supprimés.
- Schéma `public` : les tables exposées à l'API, toutes avec RLS. Schéma `prive` : les fonctions d'aide à la sécurité, non exposé.
- Migrations SQL horodatées dans `supabase/migrations/`. Une migration appliquée n'est jamais modifiée : une correction passe par une nouvelle migration.

---

## 2. Correspondance avec la liste du cahier des charges

| Table du CDC | Dans le modèle | Remarque |
|---|---|---|
| organisations | `organisations` | |
| restaurants | `restaurants` | |
| utilisateurs | `utilisateurs` | Profil lié au compte Supabase Auth |
| roles, permissions | `roles`, `permissions`, `roles_permissions` | 7 rôles système + rôles personnalisés (Premium) |
| utilisateurs_roles | `utilisateurs_roles` | Rôles **plateforme** et **organisation** |
| employes, permissions_employes | `employes`, `permissions_employes` | Appartenance d'une personne à un restaurant |
| abonnements, plans_tarifaires | `abonnements`, `plans_tarifaires` | |
| fonctionnalites, fonctionnalites_restaurants | `fonctionnalites`, `plans_fonctionnalites`, `fonctionnalites_restaurants` | |
| categories | `categories` | Facultative pour un produit |
| produits, variantes_produits | `produits`, `variantes_produits` | |
| supplements, groupes_options, options_produits | `etapes_composition` (type `supplements`), `choix_composition` | Un seul mécanisme : un groupe de suppléments est une étape de type `supplements` |
| etapes_composition, choix_composition | `etapes_composition`, `choix_composition` | Jusqu'à 15 étapes par produit |
| configurations_produits | `configurations_produits` | Modèles réutilisables, appliqués **par copie** |
| disponibilites_produits | `disponibilites_produits` | Plages horaires de vente |
| ruptures_stock | `ruptures_stock` | Avec motif, durée et historique |
| horaires_restaurants | `horaires_restaurants`, `fermetures_exceptionnelles` | |
| modes_commande | `modes_commande` | Modes activés par restaurant |
| commandes, lignes_commande, options_lignes_commande | identiques | |
| statuts_commandes | type `enum statut_commande` | Liste fixe, pas une table |
| historique_commandes | `historique_commandes` | |
| paiements, encaissements, paiements_commandes | `encaissements`, `paiements_commandes` | Un encaissement = un montant reçu ; `paiements_commandes` le répartit sur une ou plusieurs commandes |
| remboursements | `remboursements` | |
| regroupements_commandes | `regroupements_commandes`, `regroupements_commandes_commandes` | Les commandes d'origine restent intactes |
| clients | `clients` | |
| tables_restaurant, chevalets | identiques | |
| ecrans, postes_preparation, affectations_ecrans | identiques + `produits_postes`, `taches_preparation`, `validations_preparation` | |
| imprimantes, files_impression, historique_impressions | identiques + `regles_impression` | |
| statistiques | `statistiques_journalieres` | Agrégats recalculables, jamais source de vérité |
| journaux_activite | `journaux_activite` | En ajout seul |
| avis_clients | `avis_clients` | **Table prévue, fonction non décrite dans le CDC : à préciser avant développement** |
| notifications | `notifications` | |
| parametres_restaurants | `parametres_restaurants` | |

Tables ajoutées pour la sécurité ou le fonctionnement : `appareils`, `codes_appairage`, `acces_support`, `historique_suspensions`, `evenements_stripe`, `moyens_paiement`, `ingredients`, `ingredients_produits`, `groupes_articles`, `articles_groupes`, `periodes_rush`, `categories_cuisine`, `contenus_marketplace`, `parametres_plateforme`, `compteurs_commandes`, `compteurs_commandes_modes`, `tickets`, `clotures_caisse`, `invitations`, `tentatives_connexion` (limitation des tentatives de connexion, créée au bloc B1).

---

## 3. Vue des domaines

```
PLATEFORME     utilisateurs ─< utilisateurs_roles ; parametres_plateforme ; journaux_activite
               acces_support ; categories_cuisine ; contenus_marketplace ; notifications
ORGANISATION   organisations ─< restaurants ─ parametres_restaurants
                    │              ├─< employes ─< permissions_employes
                    │              ├─< historique_suspensions
                    │              └─< appareils ─< codes_appairage
               roles ─< roles_permissions >─ permissions
ABONNEMENTS    plans_tarifaires ─< plans_fonctionnalites >─ fonctionnalites
               restaurants ─ abonnements ; fonctionnalites_restaurants ; evenements_stripe
CATALOGUE      categories ─< produits ─< variantes_produits
                              ├─< etapes_composition ─< choix_composition
                              ├─< ingredients_produits >─ ingredients
                              ├─< produits_postes >─ postes_preparation
                              └─< disponibilites_produits
               configurations_produits ; ruptures_stock ; horaires_restaurants ; fermetures_exceptionnelles
SALLE          tables_restaurant ; chevalets
COMMANDES      modes_commande ; compteurs_commandes ; clients
               commandes ─< lignes_commande ─< options_lignes_commande
                    │            └─< taches_preparation ─< validations_preparation
                    └─< historique_commandes
CAISSE         moyens_paiement ; encaissements ─< paiements_commandes >─ commandes
               remboursements ; regroupements_commandes ─< regroupements_commandes_commandes
               tickets ; clotures_caisse
CUISINE        ecrans ─< affectations_ecrans ; periodes_rush
IMPRESSION     imprimantes ─< regles_impression ; files_impression ─< historique_impressions
```

---

## 4. Tables

### 4.1 Plateforme

**utilisateurs** : un par compte (lié à `auth.users`)
| colonne | type | note |
|---|---|---|
| id | uuid PK | = `auth.users.id` |
| prenom, nom | text | |
| identifiant | text unique null | connexion par identifiant pour les employés sans e-mail |
| telephone | text | |
| type | enum `personnel`, `client`, `appareil` | |

**utilisateurs_roles** : rôles hors restaurant
| colonne | type | note |
|---|---|---|
| utilisateur_id | uuid | |
| role | enum `super_admin`, `support_plateforme`, `proprietaire_organisation`, `gestionnaire_organisation` | |
| organisation_id | uuid null | obligatoire pour les rôles d'organisation |

**acces_support** : accès temporaire d'un administrateur à un espace restaurant, tracé
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| administrateur_id | uuid | |
| restaurant_id | uuid | |
| motif | text not null | |
| mode | enum `lecture`, `intervention` | |
| debut, fin | timestamptz | durée maximale 2 h (validé le 10 décembre 2026) |
| revoque_le | timestamptz null | |

**parametres_plateforme** : `cle text PK`, `valeur jsonb`. Exemples : message de suspension (nom de l'entreprise, e-mail, téléphone), délai de grâce par défaut.

**categories_cuisine** : types de cuisine de la marketplace, gérés par le Super Admin : `id`, `nom`, `slug`, `icone`, `position`, `actif`. Liaison `restaurants_categories_cuisine`.

**contenus_marketplace** : bannières et mises en avant de la page d'accueil : `id`, `type`, `titre`, `image_chemin`, `lien`, `restaurant_id` null, `debut`, `fin`, `position`.

**notifications** : `id`, `restaurant_id` null, `utilisateur_id` null, `type` (imprimante en erreur, nouvelle commande en ligne, paiement en retard…), `titre`, `contenu`, `lue_le`, `cree_le`.

**journaux_activite** : en ajout seul, sans modification ni suppression
| colonne | type | note |
|---|---|---|
| id | bigint identity PK | |
| restaurant_id, organisation_id | uuid null | |
| acteur_id | uuid null | |
| acteur_type | enum `utilisateur`, `super_admin`, `support`, `appareil`, `systeme` | |
| acces_support_id | uuid null | renseigné quand l'action a lieu pendant un accès support |
| action | text | ex. `restaurant.suspendu`, `encaissement.annule` |
| cible_table, cible_id | text, uuid | |
| details | jsonb | sans donnée sensible |
| adresse_ip | inet | |

### 4.2 Organisations et restaurants

**organisations** : `id`, `nom`, `logo_chemin`, `catalogue_centralise boolean`, `surcharges_locales_autorisees boolean`.

**restaurants**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| organisation_id | uuid → organisations | toujours renseigné : un restaurant indépendant a sa propre organisation |
| nom, slug (unique) | text | |
| statut | enum `actif`, `paiement_en_retard`, `suspendu`, `resilie` | « Réactivé » = retour à `actif`, tracé dans `historique_suspensions` |
| raison_sociale, numero_entreprise, numero_tva | text | mentions des tickets |
| adresse, code_postal, ville, pays | text | |
| latitude, longitude | numeric | position exacte, facultative ; à défaut, le centre de la ville (`villes`) |
| telephone, email_contact | text | |
| devise | text default `XOF` | `XOF`, `XAF` (franc CFA, selon le pays), `EUR`, `MAD` ; choisie par le restaurateur dans ses paramètres |
| fuseau_horaire | text default `Africa/Dakar` | |
| heure_debut_journee | time default `00:00` | bascule de la journée de service |
| logo_chemin, couverture_chemin | text | |
| couleur_principale | text | personnalisation |
| presence_marketplace | enum `aucune`, `vitrine`, `commande` | |
| produit_vedette_id | uuid null | produit de la bannière « à la une », choisi par le restaurant (forcément le sien) |
| commandes_en_ligne_fermees_jusqu_au | timestamptz null | fermeture immédiate sans fermer la vitrine |

**villes** : villes proposées dans les listes, lisibles par tous (coordonnées GeoNames, CC BY 4.0)
| colonne | type | note |
|---|---|---|
| code | text PK | `sn-dakar`, utilisé dans les liens de la marketplace |
| pays, nom | text | unique ensemble ; `restaurants.ville` contient le nom |
| latitude, longitude | numeric | centre de la ville |
| actif | boolean | retire une ville des listes sans la supprimer |

**parametres_restaurants** : un par restaurant, colonnes typées
| colonne | note |
|---|---|
| politique_preparation | enum `immediate`, `apres_paiement_partiel`, `apres_paiement_complet` |
| mode_sortie_commandes | enum `impression`, `affichage`, `impression_et_affichage` |
| temps_preparation_defaut_minutes | |
| afficher_temps_estime_client | boolean |
| commandes_programmees_actives | boolean |
| delai_max_programmation_jours | |
| chevalets_actifs, tables_actives | boolean |

**historique_suspensions** : `id`, `restaurant_id`, `action` enum `retard`, `suspension_auto`, `suspension_manuelle`, `reactivation`, `resiliation`, `motif`, `commentaire_interne`, `par`, `le`.

**roles** : `id`, `restaurant_id` null (null = rôle système), `code`, `nom`, `systeme boolean`. Rôles système : `proprietaire`, `administrateur_restaurant`, `responsable`, `caissier`, `serveur`, `cuisinier`, `gestionnaire_carte`.

**permissions** : `code text PK` (ex. `encaissements.enregistrer`), `libelle`, `module`.

**roles_permissions** : `role_id`, `permission_code`.

**employes** : appartenance d'une personne à un restaurant
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| utilisateur_id | uuid | |
| role_id | uuid → roles | |
| code_pin_hash | text null | changement rapide sur tablette |
| actif | boolean | |
| | unique (restaurant_id, utilisateur_id) | |

**permissions_employes** : ajustements individuels (Premium) : `employe_id`, `permission_code`, `accordee boolean`.

**invitations** : `id`, `restaurant_id`, `email`, `role_id`, `jeton_empreinte` (SHA-256 du jeton, jamais le jeton en clair), `expire_le` (7 jours), `acceptee_le`, `annulee_le`, `invite_par`. Les comptes sans e-mail ont une adresse technique `<identifiant>@employes.restoeat.local`, jamais affichée.

**appareils** : écrans et Print Bridge
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| type | enum `ecran`, `pont_impression` | |
| nom | text | |
| utilisateur_id | uuid | compte technique de l'appareil |
| derniere_activite_le | timestamptz | indicateur de connexion |
| revoque_le | timestamptz null | |

**codes_appairage** : `id`, `restaurant_id`, `appareil_id`, `code_hash`, `expire_le` (10 min), `utilise_le`, `tentatives`.

### 4.3 Abonnements

**plans_tarifaires** : `id`, `code` unique (`essentielle`, `premium`), `nom` (« Essentiel », « Premium » ; codes internes inchangés), prix dans `prix_plans` (24 900 et 39 900 FCFA par mois, euro à la parité fixe), `stripe_price_id`, `actif`, `position`.

**fonctionnalites** : `code text PK` (ex. `postes_preparation`, `fusion_commandes`, `chevalets_tables`), `libelle`, `description`, `module`.

**plans_fonctionnalites** : `plan_id`, `fonctionnalite_code`, `limite integer null` (null = illimité ; ex. `ecrans` → 1 en Essentiel).

**fonctionnalites_restaurants** : modules activés ou désactivés par le Super Admin, dérogations et options payantes : `restaurant_id`, `fonctionnalite_code`, `active`, `limite`, `jusqu_au`.

**abonnements**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid unique | |
| plan_id | uuid | |
| mode_facturation | enum `stripe`, `manuel` | `manuel` = l'administrateur enregistre les règlements |
| statut | enum `essai`, `actif`, `en_retard`, `annule` | |
| stripe_customer_id, stripe_subscription_id | text unique null | |
| periode_fin, prochaine_echeance | timestamptz | |
| delai_grace_jours | integer | configurable |

**evenements_stripe** : `id text PK` (identifiant Stripe), `type`, `recu_le`, `traite_le`, `erreur`. Garantit qu'un événement n'est traité qu'une fois.

### 4.4 Catalogue

**categories** : `id`, `restaurant_id`, `nom`, `description`, `image_chemin`, `icone`, `position`, `actif`, `temps_preparation_minutes` null. Suppression seulement si elle ne contient aucun produit (contrainte).

**produits**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| organisation_id | uuid null | produit du catalogue central de l'organisation (Premium) |
| categorie_id | uuid **null** | catégorie facultative |
| nom, description | text | |
| prix | integer ≥ 0 | 0 autorisé |
| tva_sur_place_pdm, tva_emporter_pdm | integer | pour dix mille |
| image_chemin | text | |
| temps_preparation_minutes | integer null | |
| visible_marketplace | boolean | |
| actif | boolean | |
| imprime_etiquette | boolean | |
| allergenes | text[] | |
| position | integer | |
| archive_le | timestamptz null | |

**variantes_produits** (Premium) : `id`, `produit_id`, `restaurant_id`, `nom` (« Petit », « Grand »), `prix`, `position`, `actif`.

**etapes_composition** : appartiennent à **un seul** produit (pas de partage caché entre produits)
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| produit_id | uuid | |
| restaurant_id | uuid | |
| type | enum `supplements`, `composition` | |
| titre, description | text | |
| obligatoire | boolean | |
| choix_min, choix_max | integer | |
| position | integer 1–15 | contrainte : 15 étapes maximum par produit |

**choix_composition** : `id`, `etape_id`, `restaurant_id`, `nom`, `prix_supplement` (0 = gratuit), `quantite_max` (ex. 3 × bacon), `produit_lie_id` null (le composant d'un menu est un vrai produit qui part vers son propre poste), `ingredient_id` null (l'article), `groupe_id` null (groupe d'où vient l'article), `quantite_incluse` (QTE), `prix_quantite_sup` null (Prix supplément ; null = ancien calcul, prix × quantité), `seuil_supplement` (Qté ajout sup), `position`, `actif`. Le prix est calculé par `prive.prix_choix`.

**configurations_produits** : modèles réutilisables (« Sauces standard », « Composition burger ») : `id`, `restaurant_id`, `nom`, `contenu jsonb`. Appliquer un modèle **copie** les étapes dans le produit : modifier le modèle ne change pas les produits existants.

**ingredients** (Premium), appelés « articles » dans l'interface : `id`, `restaurant_id`, `nom`, `image_chemin`, `actif`. **groupes_articles** : `id`, `restaurant_id`, `nom` ; **articles_groupes** : `groupe_id`, `ingredient_id`, `cree_le` (ordre d'ajout). **ingredients_produits** : `produit_id`, `ingredient_id`. Un ingrédient en rupture rend indisponibles les produits et choix qui en dépendent.

**ruptures_stock** : historique et état des ruptures
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| cible_type | enum `produit`, `variante`, `choix`, `ingredient` | |
| cible_id | uuid | |
| motif | text | affiché |
| debut | timestamptz | |
| fin | timestamptz null | null = jusqu'à réactivation manuelle |
| levee_le, levee_par | timestamptz, uuid | réactivation manuelle |
| cree_par | uuid | |

Une rupture est active si `debut ≤ maintenant < fin` et `levee_le` est null. La réactivation automatique ne demande aucune tâche planifiée : c'est le calcul de disponibilité qui l'applique. Un message temps réel est envoyé à l'échéance pour rafraîchir les écrans.

**disponibilites_produits** : `id`, `restaurant_id`, `produit_id` ou `categorie_id`, `jours_semaine int[]`, `heure_debut`, `heure_fin`.

**horaires_restaurants** : `id`, `restaurant_id`, `mode` enum `sur_place`, `emporter`, `click_collect`, `livraison`, `jour_semaine`, `heure_ouverture`, `heure_fermeture`. Plusieurs plages par jour.

**fermetures_exceptionnelles** : `id`, `restaurant_id`, `type` enum `exceptionnelle`, `ferie`, `vacances`, `debut`, `fin`, `motif`.

### 4.5 Salle

**tables_restaurant** : `id`, `restaurant_id`, `nom` (unique sans tenir compte de la casse), `places`, `zone`, `actif`, `qr_jeton` (aléatoire, 32 caractères). Création réservée à la formule Premium. `public.etat_tables(restaurant)` donne le plan libre ou occupé ; `public.liberer_table(table, commandes_vues)` termine les commandes en cours d'une table (R13.6).

**chevalets** : `id`, `restaurant_id`, `numero`, `actif`, `qr_jeton`.

### 4.6 Préparation et écrans

**postes_preparation** : `id`, `restaurant_id`, `nom` (« Grill », « Bar »), `couleur`, `temps_preparation_minutes`, `position`.

**produits_postes** : un produit peut aller vers **plusieurs** postes : `produit_id`, `poste_id`, `ordre`.

**ecrans**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| nom | text | |
| type | enum `toutes_commandes`, `preparation`, `comptoir`, `statut_client` | |
| orientation | enum `auto`, `paysage`, `portrait` | |
| affichage | enum `par_commande`, `par_produit` | |
| parametres | jsonb | validation individuelle, par quantité, confirmation, son, chronomètre, retards, historique, taille des cartes, statuts visibles, couleurs, logo, durée d'affichage des commandes prêtes (validé par schéma Zod) |
| actif | boolean | |
| appareil_id | uuid null | |

**affectations_ecrans** : `ecran_id`, `poste_id` null, `categorie_id` null. Ce que montre l'écran : des postes, des catégories, ou rien, ce qui veut dire tout.

Livré au bloc B13 (migration `20261208140000_preparation.sql`) :
- `affectations_ecrans` vise un poste **ou** une catégorie ; un écran de préparation sans affectation montre tout.
- `taches_preparation` garde aussi `categorie_id` (filtre des écrans) et `maj_le` (signal temps réel quand la commande change). Une tâche par ligne et par poste (`unique (ligne_id, poste_id) nulls not distinct`). Les tâches naissent quand la commande part en cuisine (statut « nouvelle », à la création ou au paiement selon la politique), par un déclencheur sur `historique_commandes`. Le poste d'un produit choisi dans un menu (`options_lignes_commande.produit_lie_id`) reçoit aussi la tâche (R5.7). Sans la formule Premium, toutes les tâches vont sans poste.
- `validations_preparation` : ajout seul (`quantite`, `employe_id` ou `appareil_id`, `correction`, `justification`).
- `codes_appairage` : `ecran_id`, `code_hash` (SHA-256), 10 minutes, usage unique ; `echecs_appairage` limite à 10 essais ratés par origine et par quart d'heure.
- Fonctions : `public.flux_ecran`, `public.mon_ecran`, `public.demarrer_tache`, `public.valider_tache` (par quantité), `public.corriger_tache` (permission `preparation.corriger`, justification), `public.reaffecter_tache`, `public.creer_code_appairage`, `public.utiliser_code_appairage` et `public.lier_compte_appareil` (clé secrète seulement), `public.revoquer_appareil`. La commande passe « En préparation » à la première tâche démarrée et « Prête » quand toutes les tâches sont prêtes.
- Temps réel : `taches_preparation` est dans la publication `supabase_realtime` ; l'appareil n'y voit que les tâches couvertes par son écran (RLS).

**periodes_rush** : `id`, `restaurant_id`, `debut`, `fin`, `majoration_minutes` ou `majoration_pourcent`, `categories uuid[]` null (null = tout).

Livré au bloc B14 (migration `20261208150000_comptoir_temps.sql`) :
- `periodes_rush` : un seul rush actif à la fois (`demarrer_rush` arrête le précédent, `arreter_rush`), permission `preparation.corriger`, formule Premium.
- `modes_commande.temps_preparation_minutes` ajouté. Temps d'une tâche (`prive.temps_tache`) : produit > catégorie > poste > mode de commande > temps global ; en Essentiel, temps global seulement.
- `commandes.temps_estime_minutes` (minutes depuis la validation) est recalculé à chaque changement de tâche : produit le plus long + attente due aux tâches déjà en cours sur le même poste + majoration rush.
- `public.moyennes_preparation` (30 jours, hors commandes test et corrections), `public.remettre_commande` (comptoir : « Servie » sur place, « Récupérée » sinon).
- `public.flux_ecran` renvoie aussi `commandes` pour les écrans comptoir et public : numéro, prénom, statut, heure estimée (si `afficher_temps_estime_client`), jamais le nom, le téléphone ni le montant. Sur l'écran public, une commande prête disparaît après `parametres.dureePrete` minutes (10 par défaut).
- Migration `20261223090000_ecran_cuisine.sql` : `options_lignes_commande.ordre` (rang d'enregistrement = ordre de clic) ; `flux_ecran` ajoute `statut_paiement`, `origine`, `options[].etape` et `peut_supprimer` ; un changement de `commandes.statut_paiement` touche `taches_preparation.maj_le` pour prévenir les écrans.
- `public.contenu_commande_ecran(commande, ecran)` (migration `20261223030000`) : lecture seule du contenu d'une commande en cours depuis un écran comptoir, avec les mêmes accès que `flux_ecran`, sans nom, téléphone ni montant.

### 4.7 Clients et commandes

**clients** : propres à chaque restaurant : `id`, `restaurant_id`, `utilisateur_id` null (compte marketplace), `prenom`, `nom`, `telephone`, `email`, `preferences`, `consentement_marketing`, `consentement_le`. Les totaux (nombre de commandes, montant dépensé, dernière commande) sont calculés, pas stockés.

**modes_commande** : `restaurant_id`, `mode` enum `mode_commande` (`sur_place`, `emporter`, `click_collect`, `livraison`, partagé avec les horaires), `actif`, `delai_minimum_minutes`. Pour la livraison : `zone_livraison` text (quartiers ou distance, affichés au client), `frais_livraison`, `minimum_commande`. Activer la livraison demande la formule Premium.

**compteurs_commandes** : `restaurant_id`, `jour_service`, `dernier_numero`. Incrémenté sous verrou de ligne par `prive.prochain_numero_commande` ; la journée de service est donnée par `public.jour_service(restaurant, instant)`.

**compteurs_commandes_modes** : `restaurant_id`, `jour_service`, `lettre` (`L`, `E`, `S`), `dernier_rang`. Incrémenté sous verrou de ligne par le déclencheur `commandes_numero_affiche`, qui remplit `commandes.numero_affiche` (« L12 », unique par restaurant et par journée). C'est ce numéro qui s'affiche partout ; `commandes.numero` est le rang interne dans la journée, tous modes confondus, et sert au tri. Les réponses JSON rendent les deux ; l'application lit le bon avec `numeroCommande()` (`@restoeat/shared`). Toute nouvelle version d'une de ces fonctions doit garder `numero_affiche`.

**commandes**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| numero | integer | numéro du jour, affiché |
| jour_service | date | |
| mode | enum `sur_place`, `emporter`, `click_collect`, `livraison` | |
| origine | enum `caisse`, `marketplace`, `qr_code` | |
| programmee_pour | timestamptz null | commande programmée |
| heure_souhaitee | timestamptz null | heure de retrait ou de livraison demandée à la caisse (R8.11) |
| statut | enum `nouvelle`, `en_attente`, `en_preparation`, `prete`, `servie`, `recuperee`, `annulee` | |
| statut_paiement | enum `non_payee`, `partiellement_payee`, `payee`, `remboursee` | séparé du statut opérationnel |
| client_id | uuid null | |
| prenom_client, nom_client, telephone_client | text | copie, affichage écran public (prénom seul) |
| table_id, chevalet_id | uuid null | |
| emplacement | text | copie lisible (« Table T1 · Chevalet 4 »), gardée si la table est supprimée |
| test | boolean | commande de test de la mise en service, exclue des statistiques |
| total, total_tva | integer | recalculés par le serveur |
| remise | integer | |
| montant_paye | integer | maintenu par les fonctions d'encaissement |
| temps_estime_minutes | integer | |
| instructions | text | |
| adresse_livraison | jsonb null | |
| code_suivi | text unique | jeton aléatoire pour le suivi public |
| cle_idempotence | text unique | empêche la double validation |
| cree_par | uuid null | |
| validee_le, prete_le, terminee_le, annulee_le | timestamptz | |
| motif_annulation | text | |

**lignes_commande**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| commande_id, restaurant_id | uuid | |
| produit_id, variante_id | uuid null | |
| nom_produit, nom_variante | text | **copies** |
| categorie_id | uuid null | copie, pour le filtrage des écrans |
| prix_unitaire, tva_pdm | integer | **copies** |
| quantite | integer > 0 | |
| instructions | text | « sans oignon » |
| statut | enum `en_attente`, `en_preparation`, `prete`, `annulee` | calculé à partir des tâches |

**options_lignes_commande** : `id`, `ligne_id`, `restaurant_id`, `etape_titre`, `choix_id`, `produit_lie_id`, `nom_choix`, `prix_supplement`, `quantite`, `montant` (total de l'option, suppléments compris ; toutes copiées). Les composants d'un menu sont des options liées à un produit (`produit_lie_id`), pas des lignes enfants.

Les commandes s'écrivent uniquement par `public.creer_commande(restaurant, contenu jsonb)`, `public.changer_statut_commande` et `public.annuler_commande` : le serveur recalcule les prix, vérifie la disponibilité au moment de la commande (ou de l'heure programmée) et les bornes de chaque étape. Statut initial : « nouvelle » si la politique de préparation est immédiate, sinon « en_attente » (attente du paiement, ou commande programmée).

**taches_preparation** : une ligne × un poste
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id, commande_id, ligne_id | uuid | |
| poste_id | uuid null | null = pas de poste (écran « toutes commandes ») |
| quantite, quantite_prete | integer | validation par quantité |
| statut | enum `en_attente`, `en_preparation`, `prete`, `annulee` | |
| recue_le, debut_le, prete_le | timestamptz | calcul des temps moyens |

**validations_preparation** : historique de chaque validation : `id`, `tache_id`, `restaurant_id`, `quantite`, `statut_precedent`, `nouveau_statut`, `employe_id` ou `appareil_id`, `poste_id`, `le`, `correction boolean`, `justification`.

**historique_commandes** : `id`, `commande_id`, `restaurant_id`, `evenement` (statut, paiement, regroupement, réaffectation…), `ancien`, `nouveau`, `par`, `le`.

### 4.8 Caisse et encaissements

**moyens_paiement** : configurés par restaurant
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| code | enum `especes`, `orange_money`, `wave`, `carte_bancaire`, `cheque`, `ticket_restaurant`, `autre` | |
| libelle | text | modifiable |
| actif | boolean | |
| position | integer | ordre d'affichage |
| rendu_monnaie | boolean | vrai seulement pour les espèces |
| disponible_marketplace | boolean | moyens acceptés au retrait ou à la livraison |

**encaissements** : un montant reçu, en ajout seul
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| moyen_paiement_id | uuid | |
| montant | integer | négatif pour une annulation |
| montant_recu, rendu | integer null | espèces |
| payeur | text null | « Personne 1 » |
| regroupement_id | uuid null | encaissement groupé |
| annule_encaissement_id | uuid null | contre-passation : on ne modifie jamais un encaissement |
| motif | text null | obligatoire pour une annulation ou une correction |
| reference_externe | text null | ex. référence de transaction Wave saisie à la main |
| enregistre_par | uuid | |
| enregistre_le | timestamptz | |
| cle_idempotence | text unique | protège contre le double clic et les renvois réseau |
| empreinte, empreinte_precedente | text | chaînage (inaltérabilité) |

**paiements_commandes** : répartition d'un encaissement sur les commandes : `encaissement_id`, `commande_id`, `montant`. Pour un encaissement simple, une seule ligne. Pour un paiement groupé, une ligne par commande d'origine.

**remboursements** : `id`, `restaurant_id`, `commande_id`, `moyen_paiement_id`, `montant`, `motif`, `enregistre_par`, `le`, `empreinte`.

**regroupements_commandes** : `id`, `restaurant_id`, `total`, `cree_par`, `cree_le`, `statut` enum `ouvert`, `solde`, `annule`.
**regroupements_commandes_commandes** : `regroupement_id`, `commande_id`. Les commandes d'origine ne sont ni modifiées ni fusionnées physiquement.

**tickets** : `id`, `restaurant_id`, `commande_id`, `numero` (séquence continue), `type` enum `ticket`, `duplicata`, `contenu jsonb` (figé), `empreinte`, `empreinte_precedente`.

**compteurs_caisse** : une ligne par restaurant, verrouillée à chaque écriture de caisse : dernier numéro de ticket, numéro d'ordre et dernière empreinte de chaque chaîne (encaissements, remboursements, tickets). Les tables de caisse refusent toute modification ou suppression (déclencheur), et `public.verifier_chaine_encaissements(restaurant)` recalcule la chaîne.

**commandes** (ajouts B11) : `montant_rembourse`, `motif_remise`, `corrigee` (badge « Corrigé » après une annulation d'encaissement, un remboursement ou une remise). Reste à payer = `total − remise − (montant_paye − montant_rembourse)`.

**codes_promo** (R9.19) : `restaurant_id`, `code` (4 chiffres, unique par restaurant), `pourcentage`, `debut_le`, `fin_le`, `actif`. Lecture et écriture réservées à la permission `parametres.modifier`. `verifier_code_promo(restaurant, code)` rend le pourcentage ou la raison du refus ; `essais_codes_promo` compte les codes erronés saisis en ligne.

**commandes** (codes promo et fidélité) : `code_promo_id`, `code_promo` et `code_promo_pourcentage` (copies), `carte_fidelite`. La réduction est dans `remise` ; `total` reste le montant avant remise.
**Points de fidélité** (R16.7) : `mouvements_fidelite` (`client_id`, `commande_id`, `type` gain ou utilisation, `points`) ; le solde d'un client est la somme de ses mouvements. `parametres_restaurants.fidelite_depuis` (null : désactivée), `clients.carte_fidelite` (unique par restaurant), `commandes.points_utilises` et `remise_points` (part de `remise`). Le trigger `commandes_points_fidelite` accorde les points à l'état de la commande. `chercher_clients` (caisse), `mes_points_fidelite` (client connecté) et `points_commande` (fiche) rendent les points. Les montants par devise sont dans `prive.montant_fidelite` et `MONTANTS_FIDELITE` (packages/shared).

**clotures_caisse** : `id`, `restaurant_id`, `type` enum `journaliere`, `mensuelle`, `annuelle`, `periode_debut`, `periode_fin`, `totaux jsonb` (par moyen de paiement et par taux de TVA), `empreinte`, `empreinte_precedente`, `cree_par`.

**regroupements_commandes** (B12, Premium) : `id`, `restaurant_id`, `statut` (`ouvert`, `solde`, `annule`), `total`, `montant_paye`, `cree_par`. Liaison `regroupements_commandes_commandes` (une commande dans un seul regroupement ouvert). `encaissements.regroupement_id` : un paiement groupé est réparti de la commande la plus ancienne à la plus récente et chaîné une seule fois.

Clôtures (B12) : chaîne d'empreintes propre (`compteurs_caisse.sequence_clotures`, `empreinte_clotures`), une seule clôture par jour, jours passés seulement ; la clôture du dernier jour du mois produit la clôture mensuelle, celle de décembre la clôture annuelle. Fonctions `public.creer_regroupement`, `public.encaisser_regroupement`, `public.cloturer_journee`.

**Caisses et sessions (B16b)** :
- `employes.code_pin_empreinte` : empreinte du code employé, unique par restaurant (`public.attribuer_code_employe`, `prive.signer` qui renvoie l'employé ou null et compte l'essai).
- **caisses** : `id`, `restaurant_id`, `nom` (unique), `fond_defaut`, `actif`.
- **sessions_caisse** : `id`, `restaurant_id`, `caisse_id`, `employe_id`, `jour`, `fond_initial`, `ouverte_le`, `fermee_le`, `fermee_par`, `etat jsonb` (figé à la clôture : attendu, compté, écart par moyen), `ecart_total`, `commentaire`. Une seule session ouverte par caisse et par employé.
- `encaissements.session_id`, `remboursements.session_id` : posés par le déclencheur `prive.rattacher_session` (refus si une caisse est active et qu'aucune session n'est ouverte).
- Fonctions : `public.ouvrir_session_caisse`, `public.cloturer_session_caisse`, `public.etat_session_caisse`, `public.caisse_globale(restaurant, jour)`, `public.cloturer_commande_impayee`, `public.chiffre_affaires(restaurant, granularite, debut, fin)`.
- **responsables** : `prenom`, `nom`, `email`, `whatsapp` (format international `+221…`), au moins un des deux. **envois_rapports** : trace de chaque envoi (canal, destinataire, jour, portée, auteur, date).

### 4.9 Impression

**imprimantes**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id | uuid | |
| nom | text | |
| usage | enum `ticket`, `etiquette` | |
| connexion | enum `reseau`, `usb`, `epos` | `epos` = Epson ePOS |
| adresse_ip, port | text, integer | |
| nom_systeme | text | USB |
| largeur_mm | integer | 80 ou 58 |
| langage | enum `escpos`, `tspl`, `zpl` | |
| pont_id | uuid → appareils | Bridge qui la pilote |
| impression_auto | boolean | |
| actif | boolean | |

**regles_impression** : `id`, `restaurant_id`, `imprimante_id`, `document` enum `ticket_client`, `ticket_preparation`, `etiquette`, `declencheur` enum `commande_validee`, `commande_payee`, `manuel`, `poste_id` null, `categorie_id` null, `produit_id` null, `copies`.

**files_impression** : un travail d'impression
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| restaurant_id, imprimante_id | uuid | |
| commande_id | uuid null | |
| document | enum | |
| contenu | jsonb | |
| cle_unicite | text unique | identifiant unique de tâche : aucun doublon |
| statut | enum `en_attente`, `reserve`, `imprime`, `erreur`, `a_verifier`, `annule` | |
| tentatives | integer | |
| reserve_par, reserve_le, imprime_le | | |
| duplicata | boolean | |

**historique_impressions** : chaque tentative : `id`, `file_id`, `restaurant_id`, `resultat`, `message`, `le`.

Livré au bloc B15 (migration `20261208160000_impression.sql`) :
- `imprimantes` : limite de la formule (Essentiel : 1 active), `derniere_erreur` et `derniere_erreur_le` pour l'alerte ; au-delà de la limite après un passage en formule inférieure, l'imprimante est mise de côté (`prive.imprimante_utilisable`).
- `regles_impression` : `document` `ticket_client` ou `ticket_preparation` (les étiquettes arrivent au B16), déclencheur `commande_validee` ou `commande_payee`, destination par poste ou catégorie réservée à Premium, 1 à 5 exemplaires. Pas de `produit_id` pour l'instant.
- `files_impression` : `cle_unicite` = `auto:{commande}:{regle}:{exemplaire}` pour les travaux automatiques (jamais deux fois le même), `regle_id`, `derniere_erreur`, `cree_par`, `maj_le`. Les tentatives sont comptées sur la ligne (`tentatives`, `derniere_erreur`) : la table `historique_impressions` n'est pas créée.
- Travaux automatiques : déclencheur `historique_commandes_suite_impression` (après celui de la préparation), rien quand `mode_sortie_commandes` = `affichage`, rien pour un poste sans produit dans la commande. Contenu figé par `prive.contenu_bon`, rendu en texte par `packages/shared/src/impression`.
- Print Bridge (appareil `pont_impression`) : `pont_demarrage` (travaux réservés non confirmés → `a_verifier`), `pont_travaux` (aussi signe de vie ; erreurs réessayées 5 fois, 30 s d'écart), `reserver_travail` (atomique), `terminer_travail`.
- À la demande : `imprimer_test`, `imprimer_document` (DUPLICATA si déjà imprimé), `imprimer_ticket_caisse` (une seule fois par ticket figé), `reimprimer_travail` (toujours DUPLICATA), `resoudre_travail`.
- Appairage : `codes_appairage.type` et `ecran_id` facultatif ; `creer_code_appairage_pont` ; `utiliser_code_appairage(code, origine, type_attendu)`.

Livré au bloc B16 (migration `20261208170000_etiquettes.sql`) :
- `imprimantes.etiquette_largeur_mm` (20 à 120) et `etiquette_hauteur_mm` (15 à 200) ; `langage` `tspl` ou `zpl` pour les imprimantes d'étiquettes.
- Règle `etiquette` : seulement sur une imprimante d'étiquettes (et les tickets seulement sur une imprimante de tickets, vérifié aussi à chaque travail). Sans destination : une étiquette par unité de produit marqué `imprime_etiquette` ; avec un poste ou une catégorie (Premium) : tous les produits concernés (R15.6).
- `prive.contenu_etiquettes` : une entrée par unité (numéro, prénom, produit, variante, options, instructions, rang / total) ; clé de travail `auto:{commande}:{regle}:{ligne}:{unité}:{exemplaire}`.
- `public.imprimer_etiquettes(commande, imprimante)` : toutes les unités de la commande, DUPLICATA si déjà imprimées. `pont_travaux` transmet le format des étiquettes.

### 4.9 bis Marketplace (B17)

- **categories_cuisine** : `nom`, `slug` (unique), `position`, `actif`. Lecture publique des catégories actives ; écriture Super Admin.
- **restaurants_cuisines** : `restaurant_id`, `categorie_cuisine_id` (trois au plus, via `public.definir_cuisines_restaurant`).
- `restaurants.description_vitrine` ; `presence_marketplace` et la description sont modifiables avec « parametres.modifier ».
- **photos_vitrine** : `chemin` (dossier du restaurant), `legende`, `position` ; huit au plus.
- **mises_en_avant** : `restaurant_id`, `titre`, `position`, `debut`, `fin`, `produit_id` (produit vedette de la bannière, forcément du même restaurant ; facultatif, utilisé seulement si le restaurant n'a pas choisi le sien dans `restaurants.produit_vedette_id`) (Super Admin).
- Lecture publique (rôle `anon`) : `public.marketplace_accueil()`, `public.marketplace_restaurants(recherche, cuisine, ville, latitude, longitude, ouverts_seulement, limite, pays, plus_proches)` (recherche sans accents, distance en km, à la une en premier sauf avec `plus_proches`), `public.marketplace_lieux()` (pays et villes présents), `public.vitrine_restaurant(slug)`, `public.produit_vitrine(slug, produit)`. Avec le jeton d'un QR code, `public.vitrine_sur_place(jeton)` et `public.produit_sur_place(jeton, produit)` montrent aussi les produits hors ligne (R5.14). Visibles : restaurants `actif` avec une présence autre que `aucune`.
- `prive.categories_fermees` et `prive.changement_carte_dans` : catégories fermées par leurs horaires, et secondes avant le prochain changement (créneau ou fin de rupture). `public.etat_carte` les donne à la caisse ; `public.definir_horaires_categorie` remplace les créneaux d'une catégorie.
- `prive.elements_indisponibles` : même calcul que `public.elements_indisponibles`, sans filtre d'accès, réservé à ces fonctions.

Commandes en ligne (B18) : `prive.enregistrer_commande(restaurant, contenu, origine)` porte toute la création d'une commande ; `public.creer_commande` (caisse, permission « commandes.creer ») et `public.commander_en_ligne(slug, contenu)` (visiteur, contrôles R17.13, clés d'idempotence préfixées « web: ») l'appellent. `public.creneaux_commande(slug, mode)` propose les créneaux ; `public.suivi_commande(code)` lit une commande par son `code_suivi`.

Livraison (B19) : `modes_commande.rayon_livraison_km` et `modalites_remise` ; `commandes.adresse_livraison`, `indications_livraison`, `latitude_livraison`, `longitude_livraison`, `frais_livraison`. `commander_en_ligne` contrôle l'adresse, le rayon (distance à vol d'oiseau) et le minimum, puis ajoute les frais au total.

Quartiers de livraison (R17.21) : `quartiers` (`ville_code`, `nom`, `restaurant_id` nul pour la liste commune) et `restaurant_quartiers_livraison` (`restaurant_id`, `quartier_id`, `prix_livraison`). Lecture par `public.quartiers_restaurant(restaurant)`, écriture par `public.definir_quartiers_livraison(restaurant, quartiers)` ; `prive.quartier_choisi` contrôle le quartier d'une commande. Pour compléter la liste d'une ville : des lignes dans `quartiers` sans `restaurant_id`.

Suivi, QR codes et compte client (B20) : `commandes.email_client` (confirmation). `public.carte_qr(jeton)` et `public.commander_par_qr(jeton, contenu)` (origine `qr_code`, sur place, table ou chevalet du jeton) s'appuient sur `prive.emplacement_qr`. `public.mes_commandes(limite)` liste les commandes hors caisse dont `cree_par` est l'utilisateur connecté.

Clients et statistiques (B21) : `clients.anonymise_le`. Fonctions `fichier_clients`, `fiche_client`, `modifier_client`, `anonymiser_client` (permission « clients.gerer »), `statistiques_restaurant` et `export_commandes` (« statistiques.voir », indicateurs avancés et export si `statistiques_avancees`), `admin_statistiques_periode` (Super Admin en double authentification).

Organisations (B22) : table `produits_organisation` (carte commune) ; `produits.produit_organisation_id` et `prix_specifique`. Fonctions `mon_organisation`, `regler_organisation`, `rattacher_restaurant`, `enregistrer_produit_organisation`, `deployer_produit_organisation`, `definir_prix_restaurant`, `comparaison_organisation` (responsable de l'organisation, formule Premium). Le déclencheur `produits_proteger_commun` refuse les modifications locales quand l'organisation ne les autorise pas.

Mise en service (B23) : `parametres_restaurants.mise_en_service_le` et `etapes_passees`. Fonctions `etat_mise_en_service`, `passer_etape_mise_en_service`, `creer_commande_test`, `terminer_mise_en_service` (« parametres.modifier »). Le déclencheur `paiements_commandes_pas_de_test` refuse l'encaissement d'une commande de test ; les statistiques des blocs B21 et B22 excluent `commandes.test`.

Historique des commandes : `historique_periode(restaurant, debut, fin)` (« commandes.creer ») renvoie les totaux (dont payé, non payé, remboursé), les jours et la tranche de 2 heures la plus chargée d'une période ; montants réservés à « tableau_de_bord.voir » ou « statistiques.voir ».

`contenu_commande_comptoir(commande, ecran)` (migration `20261224310000`) ouvre aussi les commandes pas encore lancées ou remises hier et aujourd'hui ; le comptoir l'utilise à la place de `contenu_commande_ecran`.

Écran comptoir par jour : `jours_comptoir(ecran)` complète `flux_ecran` avec les commandes en cours d'hier et les commandes déjà remises des deux jours les commandes à une heure demandée, l'état du paiement de chacune (sans montant) et le droit d'encaisser du compte (mêmes accès que l'écran).

### 4.10 Statistiques et avis

**statistiques_journalieres** : `restaurant_id`, `jour_service`, `indicateurs jsonb`. Calculée à partir des commandes et encaissements après la clôture, ou recalculée à la demande.

**avis_clients** : `id`, `restaurant_id`, `commande_id`, `client_id`, `note`, `commentaire`, `publie`. **À préciser : le CDC liste la table mais ne décrit pas la fonction.**

---

## 5. Fonctions PostgreSQL prévues

| Fonction | Rôle |
|---|---|
| `prive.est_super_admin()` | Super Admin **et** session validée par le code envoyé par e-mail (`sessions_double_authentification`) |
| `prive.restaurants_accessibles()` | Restaurants accessibles à l'utilisateur, hors restaurants suspendus ; inclut un accès support actif |
| `prive.a_permission(restaurant_id, permission)` | Rôle + ajustements + fonctionnalité du plan |
| `prive.fonctionnalite_active(restaurant_id, code)` | Plan + modules activés par le Super Admin |
| `prive.est_disponible(cible_type, cible_id, moment)` | Ruptures, plages, ingrédients |
| `creer_commande(...)` | Contrôle des disponibilités, recalcul des prix, numéro, lignes, tâches par poste |
| `valider_tache(tache_id, quantite)` | Validation par quantité ; passe la commande `prete` quand toutes les tâches sont prêtes |
| `corriger_validation(validation_id, justification)` | Correction par un responsable |
| `reaffecter_tache(tache_id, poste_id)` | Changement de poste |
| `enregistrer_encaissement(...)` | Contrôle du solde, rendu, répartition, chaînage, statut de paiement |
| `annuler_encaissement(id, motif)` | Contre-passation |
| `modifier_encaissement(id, moyen, montant, motif, cle)` | Contre-passation puis nouvel encaissement, dans la même transaction |
| `enregistrer_remboursement(...)` | |
| `creer_regroupement(commande_ids)` / `encaisser_regroupement(...)` | Paiement groupé avec répartition |
| `cloturer_journee(...)` | Clôture scellée |
| `reserver_travail_impression(pont_id)` | Réservation atomique (`for update skip locked`) |
| `suspendre_restaurant(...)` / `reactiver_restaurant(...)` | Statut, historique, journal |

---

## 6. Index principaux

- `restaurant_id` sur toutes les tables métier.
- `commandes (restaurant_id, jour_service, statut)`.
- `taches_preparation (restaurant_id, poste_id, statut, recue_le)` pour les écrans.
- `ruptures_stock (restaurant_id, cible_type, cible_id) where levee_le is null`.
- `files_impression (imprimante_id, statut)`.
- `encaissements (restaurant_id, enregistre_le)`.
- `restaurants (ville)`, index géographique sur (latitude, longitude) pour la marketplace.

- `demandes_rgpd (statut, cree_le)` et `(email, cree_le)` pour la limite de 3 demandes par jour (B25).

### Pages légales et RGPD (B25)

- `utilisateurs` gagne `cgu_version`, `cgu_acceptees_le` (remplis à l'inscription depuis `cgu_version` des métadonnées) et `supprime_le`.
- `demandes_rgpd` : demandes d'accès, rectification, effacement, opposition, portabilité. Lecture de ses demandes, toutes pour le Super Admin ; écritures par fonctions seulement.
- Paramètre de plateforme `informations_legales` (éditeur, siège, registre, hébergeurs), lisible par tous via `informations_legales()`.
- Fonctions : `accepter_cgu`, `deposer_demande_rgpd` (visiteurs compris), `admin_traiter_demande_rgpd`, `mes_donnees` (export JSON), `supprimer_mon_compte` (anonymisation), `admin_purger_donnees` (durées de conservation).

### Borne de commande (R17.23)

- `origine_commande` gagne `borne` ; `commandes.paiement_prevu` (`comptoir` ou `carte`) dit comment le client compte payer.
- `bornes` : une ligne par restaurant, `jeton` (clé d'activation de l'appareil) et `imprimante_id` (facultative : sinon l'imprimante qui sort déjà les bons des clients).
- `parametres_restaurants.langues_borne` : codes des langues proposées à la borne (R17.24), null tant que rien n'est réglé ; `reglages_borne` les rend. Les textes sont dans `apps/web/src/lib/langues` : une langue de plus se déclare là, sans migration.
- Fonctions publiques : `borne_restaurant(jeton)`, `reglages_borne(slug, jeton)`, `commander_a_la_borne(slug, jeton, contenu)`. Cette dernière crée la commande et met le ticket en file d'impression dans la même transaction.

---

## 7. Données de démonstration

`supabase/seed.sql` crée une organisation fictive, 2 restaurants (un fast-food et un traditionnel), des comptes de test pour chaque rôle et un catalogue d'exemple. Ce fichier n'est exécuté **qu'en local et sur le projet de test**, jamais en production.
