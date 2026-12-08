# Modèle de données prévisionnel

Statut : **prévisionnel**. Chaque table sera créée dans le bloc qui l'utilise (voir `ROADMAP.md`) et ce document sera mis à jour à ce moment-là.

---

## 1. Conventions

- Noms de tables et de colonnes en **français**, `snake_case`, **sans accents**, tables au pluriel.
- Clé primaire `id uuid default gen_random_uuid()` (sauf tables de liaison et journal).
- Colonnes standard : `cree_le timestamptz default now()`, `maj_le timestamptz` (mise à jour par déclencheur).
- Toute table métier porte `etablissement_id uuid not null` + index.
- **Montants en centimes** (`integer`), jamais en nombres à virgule : `prix_centimes`, `montant_centimes`.
- Taux de TVA en **pour mille** (`integer`) : 55 = 5,5 %, 100 = 10 %, 200 = 20 %.
- Valeurs fixes (statuts, rôles) : types `enum` PostgreSQL, noms en français.
- Pas de suppression physique des données métier : colonne `archive_le` (catalogue) ou statut `annulee` (commandes). Les paiements ne sont **jamais** modifiés ni supprimés.
- Schéma `public` : tables exposées à l'API (toutes avec RLS). Schéma `prive` : fonctions d'aide à la sécurité, non exposé.
- Migrations SQL horodatées dans `supabase/migrations/`, jamais modifiées une fois appliquées : une correction = une nouvelle migration.

---

## 2. Vue des domaines

```
PLATEFORME          profils ─ super_admins ─ parametres_plateforme ─ journal_activite
ÉTABLISSEMENTS      groupes ─< etablissements ─< membres ─< permissions_membres
                                   │          └─< membres_groupe (via groupes)
                                   └─< appareils ─< codes_appairage
ABONNEMENTS         offres ─< offres_fonctionnalites >─ fonctionnalites
                    etablissements ─ abonnements ; fonctionnalites_etablissement ; evenements_stripe
CATALOGUE           categories ─< produits ─< produits_groupes_options >─ groupes_options ─< options
                    plages_disponibilite ; horaires_etablissement ; fermetures_exceptionnelles
SALLE               salles ─< tables
CUISINE             postes_preparation ; ecrans ─< ecrans_postes
CLIENTS             clients
COMMANDES           commandes ─< lignes_commande ─< lignes_commande_options
                    compteurs_commandes ; historique_statuts_commande
CAISSE              paiements ─< paiements_lignes ; tickets ; clotures_caisse
IMPRESSION          imprimantes ─< regles_impression ; travaux_impression
```

---

## 3. Tables

### 3.1 Plateforme

**profils** — un par utilisateur (lié à `auth.users`)
| colonne | type | note |
|---|---|---|
| id | uuid PK | = `auth.users.id` |
| prenom, nom | text | |
| telephone | text | facultatif |
| cree_le, maj_le | timestamptz | |

**super_admins** — personnes ayant accès à l'espace Super Admin
| colonne | type | note |
|---|---|---|
| utilisateur_id | uuid PK → profils | |
| role_plateforme | enum `proprietaire`, `support` | `support` = lecture seule |
| cree_le | timestamptz | |

**parametres_plateforme** — `cle text PK`, `valeur jsonb`, `maj_le`, `maj_par`.

**journal_activite** — journal en ajout seul (aucune modification ni suppression autorisée)
| colonne | type | note |
|---|---|---|
| id | bigint identity PK | |
| etablissement_id | uuid null | null = action plateforme |
| acteur_id | uuid null | utilisateur ou appareil |
| acteur_type | enum `utilisateur`, `super_admin`, `appareil`, `systeme` | |
| action | text | ex. `etablissement.suspendu`, `paiement.annule` |
| cible_table, cible_id | text, uuid | |
| details | jsonb | sans données sensibles |
| adresse_ip | inet | |
| cree_le | timestamptz | |

### 3.2 Établissements et équipes

**groupes** — chaînes / groupes de restaurants : `id`, `nom`, `cree_le`.

**etablissements**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| groupe_id | uuid null → groupes | |
| nom | text | |
| slug | text unique | utilisé dans les URL |
| statut | enum `essai`, `actif`, `suspendu`, `resilie` | |
| motif_suspension | text null | affiché dans le message bloquant |
| suspendu_le, suspendu_par | timestamptz, uuid | |
| raison_sociale, siret, numero_tva | text | mentions légales des tickets |
| adresse_ligne1, code_postal, ville, pays | text | |
| latitude, longitude | numeric | marketplace |
| telephone, email_contact | text | |
| fuseau_horaire | text default `Europe/Paris` | |
| heure_debut_journee | time default `04:00` | bascule de la journée de service |
| logo_chemin | text | Storage |
| vente_en_ligne_active | boolean default false | |
| emporter_actif, livraison_active | boolean | |
| delai_preparation_minutes | integer | |
| minimum_commande_centimes, frais_livraison_centimes | integer | |
| rayon_livraison_metres | integer null | |
| cree_le, maj_le | timestamptz | |

**membres** — appartenance d'un utilisateur à un établissement
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid → etablissements | |
| utilisateur_id | uuid → profils | |
| role | enum `proprietaire`, `gerant`, `caissier`, `serveur`, `cuisine` | |
| code_pin_hash | text null | changement rapide d'utilisateur sur la caisse |
| actif | boolean | |
| invite_le, rejoint_le | timestamptz | |
| | unique (etablissement_id, utilisateur_id) | |

**permissions_membres** — ajustements par rapport au rôle : `membre_id`, `permission text`, `accordee boolean`, PK (membre_id, permission).

**membres_groupe** — `groupe_id`, `utilisateur_id`, `role` enum `proprietaire_groupe`, `gestionnaire_groupe`. Accès à tous les établissements du groupe.

**invitations** — `id`, `etablissement_id`, `email`, `role`, `jeton_hash`, `expire_le`, `acceptee_le`, `invite_par`.

**appareils** — écrans, Print Bridge, caisses partagées
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid | |
| type | enum `ecran`, `pont_impression` | |
| nom | text | |
| utilisateur_id | uuid → auth.users | compte technique de l'appareil |
| derniere_activite_le | timestamptz | supervision |
| revoque_le | timestamptz null | |

**codes_appairage** — `id`, `etablissement_id`, `appareil_id`, `code_hash`, `expire_le` (10 min), `utilise_le`, `tentatives`.

### 3.3 Abonnements

**offres** — `id`, `code` unique (`essential`, `premium`), `nom`, `prix_mensuel_centimes` (4990, 9990), `stripe_price_id`, `actif`, `position`.

**fonctionnalites** — `code text PK` (ex. `marketplace`, `etiquettes`, `ecrans_illimites`), `libelle`, `description`.

**offres_fonctionnalites** — `offre_id`, `fonctionnalite_code`, `limite integer null` (null = illimité). PK (offre_id, fonctionnalite_code).

**fonctionnalites_etablissement** — dérogations décidées par le Super Admin ou options payantes : `etablissement_id`, `fonctionnalite_code`, `active`, `limite`, `jusqu_au`.

**abonnements**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid unique | |
| offre_id | uuid → offres | |
| statut | enum `essai`, `actif`, `impaye`, `annule` | miroir du statut Stripe |
| stripe_customer_id, stripe_subscription_id | text unique | |
| periode_fin, essai_fin | timestamptz | |
| annulation_fin_periode | boolean | |

**evenements_stripe** — `id text PK` (identifiant d'événement Stripe), `type`, `recu_le`, `traite_le`, `erreur`. Garantit qu'un événement n'est traité qu'une fois.

### 3.4 Catalogue

**categories** — `id`, `etablissement_id`, `nom`, `description`, `position`, `poste_preparation_id` (poste par défaut des produits), `visible_en_ligne`, `archive_le`.

**produits**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid | |
| categorie_id | uuid → categories | catégorie **commerciale** |
| nom, description | text | |
| prix_centimes | integer ≥ 0 | |
| tva_sur_place_pm, tva_emporter_pm | integer | pour mille |
| image_chemin | text | Storage |
| poste_preparation_id | uuid null | sinon celui de la catégorie |
| imprime_etiquette | boolean | déclenche une étiquette individuelle |
| en_rupture | boolean | |
| rupture_jusqu_au | timestamptz null | retour automatique |
| visible_en_ligne, visible_caisse | boolean | |
| allergenes | text[] | 14 allergènes réglementaires |
| position | integer | |
| archive_le | timestamptz null | |

**groupes_options** — suppléments et compositions : `id`, `etablissement_id`, `nom` (ex. « Sauce », « Boisson du menu »), `type` enum `supplement`, `composition`, `choix_min`, `choix_max`, `position`.

**options** — `id`, `groupe_option_id`, `etablissement_id`, `nom`, `prix_centimes` (supplément, peut être 0), `produit_lie_id` null (pour une formule : l'option est un vrai produit, qui part vers son propre poste), `en_rupture`, `position`.

**produits_groupes_options** — `produit_id`, `groupe_option_id`, `position`. Un groupe peut être réutilisé sur plusieurs produits.

**horaires_etablissement** — `id`, `etablissement_id`, `canal` enum `sur_place`, `emporter`, `livraison`, `jour_semaine` (1–7), `heure_ouverture`, `heure_fermeture` (une fermeture après minuit est autorisée).

**fermetures_exceptionnelles** — `id`, `etablissement_id`, `debut`, `fin`, `motif`.

**plages_disponibilite** — produits ou catégories disponibles seulement à certains moments (ex. petit-déjeuner) : `id`, `etablissement_id`, `categorie_id` ou `produit_id`, `jours_semaine int[]`, `heure_debut`, `heure_fin`.

### 3.5 Salle, cuisine, écrans

**salles** — `id`, `etablissement_id`, `nom`, `position`.

**tables** — `id`, `etablissement_id`, `salle_id`, `nom` (ex. « T12 »), `capacite`, `actif`.

**postes_preparation** — `id`, `etablissement_id`, `nom` (« Grill », « Froid », « Bar »), `couleur`, `position`. Distinct des catégories commerciales.

**ecrans**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid | |
| nom | text | |
| type | enum `preparation`, `comptoir`, `statut_public` | |
| orientation | enum `paysage`, `portrait` | |
| parametres | jsonb | taille texte, sons, délais d'alerte (validé par schéma Zod) |
| appareil_id | uuid null → appareils | |

**ecrans_postes** — `ecran_id`, `poste_preparation_id`. Un écran « toutes les commandes » n'a pas de filtre.

### 3.6 Clients

**clients** — propres à chaque établissement : `id`, `etablissement_id`, `utilisateur_id` null (compte marketplace), `nom`, `telephone`, `email`, `notes`, `consentement_marketing`, `cree_le`.

### 3.7 Commandes

**compteurs_commandes** — `etablissement_id`, `jour_service date`, `dernier_numero`. PK (etablissement_id, jour_service). Incrémenté dans une transaction verrouillée.

**commandes**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid | |
| numero | integer | numéro du jour, affiché aux clients |
| jour_service | date | |
| canal | enum `sur_place`, `emporter`, `livraison` | |
| origine | enum `caisse`, `marketplace` | |
| statut | enum `brouillon`, `validee`, `en_preparation`, `prete`, `remise`, `annulee` | |
| statut_paiement | enum `non_payee`, `partielle`, `payee` | |
| table_id | uuid null | |
| numero_chevalet | text null | |
| client_id | uuid null | |
| nombre_couverts | integer null | |
| total_ht_centimes, total_tva_centimes, total_ttc_centimes | integer | recalculés par le serveur |
| remise_centimes | integer | |
| note | text | |
| adresse_livraison | jsonb null | |
| heure_souhaitee | timestamptz null | |
| code_suivi | text unique | jeton aléatoire pour le suivi public |
| fusionnee_dans_id | uuid null → commandes | fusion |
| cree_par | uuid null | |
| validee_le, prete_le, remise_le, annulee_le | timestamptz | |
| motif_annulation | text | |

**lignes_commande**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| commande_id | uuid | |
| etablissement_id | uuid | |
| produit_id | uuid null | |
| ligne_parent_id | uuid null | composant d'une formule |
| nom_produit | text | **copie** au moment de la commande |
| prix_unitaire_centimes | integer | **copie** |
| tva_pm | integer | **copie** |
| quantite | integer > 0 | |
| poste_preparation_id | uuid null | figé à la validation |
| statut_preparation | enum `en_attente`, `en_cours`, `terminee`, `annulee` | |
| terminee_le, terminee_par | timestamptz, uuid | |
| note | text | « sans oignon » |

**lignes_commande_options** — `id`, `ligne_id`, `etablissement_id`, `option_id`, `nom_option` (copie), `prix_centimes` (copie), `quantite`.

**historique_statuts_commande** — `id`, `commande_id`, `etablissement_id`, `ancien_statut`, `nouveau_statut`, `par`, `le`.

### 3.8 Caisse

**paiements** — en ajout seul
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid | |
| commande_id | uuid | |
| mode | enum `especes`, `carte`, `titre_restaurant`, `cheque`, `autre` | |
| montant_centimes | integer | négatif pour une annulation |
| montant_recu_centimes, rendu_centimes | integer | espèces |
| libelle_part | text null | « Convive 2 » en paiement partagé |
| annule_paiement_id | uuid null | contre-passation (jamais de modification) |
| encaisse_par | uuid | |
| encaisse_le | timestamptz | |
| empreinte, empreinte_precedente | text | chaînage cryptographique (inaltérabilité) |

**paiements_lignes** — paiement « par article » : `paiement_id`, `ligne_id`, `quantite`.

**tickets** — `id`, `etablissement_id`, `commande_id`, `numero` (séquence continue par établissement), `type` enum `ticket`, `duplicata`, `note`, `contenu jsonb` (figé), `empreinte`, `empreinte_precedente`, `cree_le`.

**clotures_caisse** — `id`, `etablissement_id`, `type` enum `journaliere`, `mensuelle`, `annuelle`, `periode_debut`, `periode_fin`, `totaux jsonb` (par mode, par taux de TVA), `empreinte`, `empreinte_precedente`, `cree_par`, `cree_le`.

### 3.9 Impression

**imprimantes**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid | |
| nom | text | « Cuisine chaude » |
| usage | enum `ticket`, `etiquette` | |
| connexion | enum `reseau`, `usb` | |
| adresse_ip, port | text, integer | réseau (port 9100 par défaut) |
| nom_systeme | text | USB : nom dans Windows |
| largeur_mm | integer | 80 ou 58 |
| langage | enum `escpos`, `tspl`, `zpl` | |
| pont_id | uuid → appareils | Bridge qui la pilote |
| actif | boolean | |

**regles_impression** — `id`, `etablissement_id`, `imprimante_id`, `document` enum `ticket_client`, `ticket_preparation`, `etiquette`, `declencheur` enum `commande_validee`, `commande_payee`, `poste_preparation_id` null, `categorie_id` null, `produit_id` null, `copies`.

**travaux_impression**
| colonne | type | note |
|---|---|---|
| id | uuid PK | |
| etablissement_id | uuid | |
| imprimante_id | uuid | |
| commande_id | uuid null | |
| document | enum | |
| contenu | jsonb | données à imprimer (le Bridge met en forme) |
| cle_unicite | text unique | ex. `commande:<id>:poste:<id>:v1` → aucun doublon |
| statut | enum `en_attente`, `reserve`, `imprime`, `erreur`, `a_verifier`, `annule` | |
| tentatives | integer | |
| reserve_par, reserve_le, imprime_le | uuid, timestamptz | |
| erreur | text | |

---

## 4. Fonctions PostgreSQL prévues

| Fonction | Rôle |
|---|---|
| `prive.est_super_admin()` | Vrai si l'utilisateur est Super Admin **et** connecté avec double authentification |
| `prive.etablissements_accessibles()` | Liste des établissements accessibles, en excluant les établissements suspendus |
| `prive.a_permission(etablissement_id, permission)` | Rôle + ajustements |
| `prive.fonctionnalite_active(etablissement_id, code)` | Offre + dérogations |
| `creer_commande(...)` | Valide les produits, recalcule tous les prix, attribue le numéro, crée les lignes |
| `valider_commande(id)` | Fige les postes, crée les travaux d'impression |
| `terminer_ligne(id)` | Marque une ligne terminée ; passe la commande à `prete` si tout est terminé |
| `enregistrer_paiement(...)` | Contrôle des montants, chaînage, mise à jour du statut de paiement |
| `annuler_paiement(id, motif)` | Contre-passation |
| `fusionner_commandes(source_ids, cible_id)` | Fusion avec trace |
| `cloturer_journee(...)` | Clôture et totaux scellés |
| `reserver_travail_impression(pont_id)` | Réservation atomique (`for update skip locked`) |

---

## 5. Index principaux

- `etablissement_id` sur toutes les tables métier.
- `commandes (etablissement_id, jour_service, statut)` — écrans et caisse.
- `lignes_commande (etablissement_id, poste_preparation_id, statut_preparation)` — écrans de poste.
- `travaux_impression (imprimante_id, statut)`.
- `produits (etablissement_id, categorie_id, position)`.
- `paiements (etablissement_id, encaisse_le)` — clôtures et statistiques.

---

## 6. Données de démonstration

`supabase/seed.sql` crée un groupe fictif, 2 restaurants (un fast-food, un traditionnel), des comptes de test pour chaque rôle et un catalogue d'exemple. Ce fichier n'est exécuté **qu'en local et sur le projet de test**, jamais en production.
