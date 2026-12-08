# Règles métier

Ce document fixe les règles de fonctionnement. Les règles marquées **(à valider)** sont des propositions qui attendent l'accord du fondateur. Chaque module verra ses règles détaillées complétées **avant** son développement.

---

## 1. Établissements

- R1.1 Un établissement = un restaurant physique = un abonnement.
- R1.2 Le `slug` (adresse web) est unique et modifiable par le Super Admin uniquement.
- R1.3 Statuts : `essai` → `actif` → `suspendu` ↔ `actif` → `resilie`. Un établissement résilié reste consultable par le Super Admin, ses données sont conservées (obligations légales).
- R1.4 Un restaurant peut fonctionner sans vente en ligne (`vente_en_ligne_active = false`) : il n'apparaît alors pas sur la marketplace.
- R1.5 Toutes les heures s'entendent dans le fuseau horaire de l'établissement.
- R1.6 La **journée de service** commence à `heure_debut_journee` (04:00 par défaut) : une commande passée à 1 h du matin appartient à la journée de la veille.

## 2. Offres et fonctionnalités **(à valider)**

| Fonctionnalité | ESSENTIAL 49,90 € | PREMIUM 99,90 € |
|---|:-:|:-:|
| Caisse, commandes, catalogue, suppléments, formules | ✓ | ✓ |
| Tables, chevalets, numéros de commande | ✓ | ✓ |
| Paiements multiples et partagés, fusion | ✓ | ✓ |
| Employés | 5 | illimité |
| Postes de préparation | 2 | illimité |
| Écrans (cuisine, comptoir, statut) | 2 | illimité |
| Imprimantes de tickets | 2 | illimité |
| Étiquettes individuelles | | ✓ |
| Marketplace (click & collect) | ✓ | ✓ |
| Livraison | | ✓ |
| Statistiques | essentielles (jour/semaine) | avancées (produits, heures, employés, export) |
| Vue groupe multi-restaurants | | ✓ |

- R2.1 Une fonctionnalité est active si l'offre la contient **ou** si le Super Admin l'a accordée en dérogation.
- R2.2 Une limite atteinte bloque la création (message clair + proposition de passer en PREMIUM), elle ne supprime jamais l'existant.
- R2.3 Passage à une offre inférieure : les éléments au-delà de la limite sont conservés mais désactivés ; le restaurant choisit lesquels garder actifs.
- R2.4 Essai gratuit **(à valider)** : 14 jours sans carte bancaire, toutes fonctionnalités PREMIUM.
- R2.5 Impayé : Stripe relance automatiquement. Délai de grâce de 7 jours **(à valider)** avec bandeau d'avertissement, puis suspension automatique. Le Super Admin peut suspendre ou réactiver manuellement à tout moment.

## 3. Utilisateurs et équipe

- R3.1 Un utilisateur peut appartenir à plusieurs établissements, avec un rôle différent dans chacun.
- R3.2 Ajout d'un employé par invitation e-mail (lien valable 7 jours) ou création directe d'un compte avec PIN pour les employés sans e-mail **(à valider)**.
- R3.3 Toujours au moins un propriétaire actif. Un gérant ne peut pas retirer ou modifier un propriétaire.
- R3.4 Retirer un employé désactive son accès immédiatement ; son historique (commandes, encaissements) reste attribué à son nom.

## 4. Catalogue

- R4.1 **Catégorie commerciale ≠ poste de préparation.** La catégorie organise le menu affiché ; le poste dit où le produit est préparé. Un produit « Frites » peut être dans la catégorie « Accompagnements » et préparé au poste « Friteuse ».
- R4.2 Poste d'un produit : celui du produit, sinon celui de sa catégorie, sinon aucun (le produit n'apparaît que sur les écrans « toutes les commandes »).
- R4.3 Un produit archivé disparaît de la caisse et de la vitrine mais reste dans l'historique.
- R4.4 Les prix sont TTC, en centimes. Chaque produit a un taux de TVA sur place et un taux à emporter. Valeurs proposées par défaut : 10 % pour la restauration, 20 % pour les boissons alcoolisées, 5,5 % pour certains produits à emporter. **Les taux doivent être confirmés par l'expert-comptable de chaque restaurant** ; Restoeat ne décide pas de la fiscalité.
- R4.5 Groupes d'options : `choix_min` et `choix_max` contrôlés à la commande (ex. « Choisissez 1 sauce », « 0 à 3 suppléments »).
- R4.6 **Formules / compositions** : une formule est un produit dont certains groupes d'options pointent vers de vrais produits (`produit_lie_id`). Chaque composant devient une ligne enfant qui part vers son propre poste et peut être validée séparément.
- R4.7 Allergènes : les 14 allergènes réglementaires sont saisissables et affichés sur la vitrine.

## 5. Ruptures et disponibilités

- R5.1 Un produit ou une option peut être mis en rupture en un geste par tout membre ayant `catalogue.rupture` (y compris depuis l'écran de cuisine).
- R5.2 Rupture « jusqu'à la fin du service » (retour automatique à l'heure de début de journée suivante) ou « jusqu'à réactivation ».
- R5.3 Un produit en rupture reste visible, grisé, et ne peut pas être ajouté. Une formule dont un composant obligatoire n'a plus aucun choix disponible devient indisponible.
- R5.4 Horaires par canal (sur place, à emporter, livraison) et fermetures exceptionnelles. Hors horaires : la caisse reste utilisable (avec avertissement), la marketplace n'accepte que les commandes programmées **(à valider)**.
- R5.5 Plages de disponibilité : un produit ou une catégorie peut n'être proposé qu'à certaines heures (ex. petit-déjeuner).

## 6. Commandes

- R6.1 Numéro de commande : séquence par établissement et par journée de service, commençant à 1. Attribué à la validation, jamais réutilisé.
- R6.2 Cycle de vie : `brouillon` → `validee` → `en_preparation` → `prete` → `remise`. `annulee` possible avant `remise`, avec motif et permission.
- R6.3 À la validation : les prix, noms et taux de TVA sont **copiés** dans les lignes. Modifier le catalogue ensuite ne change jamais une commande passée.
- R6.4 Une commande passe `en_preparation` dès qu'une ligne est commencée, et **`prete` uniquement quand toutes les lignes nécessitant une préparation sont terminées**. Les lignes sans poste (ex. une canette) sont considérées terminées à la validation.
- R6.5 Une ligne terminée peut être rouverte par erreur (annulation dans les 30 secondes **(à valider)**, puis par un gérant).
- R6.6 Ajout de produits sur une commande déjà validée (table qui recommande) : nouvelles lignes, nouveaux tickets pour les postes concernés uniquement.
- R6.7 Commande sur table : une table a au plus une commande ouverte ; une nouvelle commande sur une table occupée propose d'ajouter à la commande existante.
- R6.8 Chevalet : en fast-food, le client prend un chevalet numéroté ; son numéro est saisi sur la commande pour le service en salle.

## 7. Encaissements

- R7.1 Modes : espèces, carte (terminal de paiement externe), titre-restaurant, chèque, autre. **Restoeat ne pilote pas le terminal de paiement en V1** : le caissier saisit le montant encaissé.
- R7.2 **Paiements multiples** : une commande peut être réglée en plusieurs paiements de modes différents.
- R7.3 **Paiement partagé** : par montant libre, par parts égales (le dernier paiement absorbe l'arrondi), ou par articles (chaque convive paie ses lignes).
- R7.4 Le total encaissé ne peut pas dépasser le reste à payer, sauf en espèces où l'excédent devient le rendu monnaie.
- R7.5 Titre-restaurant : pas de rendu monnaie **(à valider)**.
- R7.6 Un paiement n'est **jamais modifié ni supprimé**. Une erreur se corrige par une contre-passation (paiement négatif lié), avec motif et permission, journalisée.
- R7.7 Ticket : numéro continu par établissement, mentions légales (raison sociale, adresse, SIRET, n° TVA, détail TVA par taux, date/heure, numéro). Un ticket réimprimé porte « DUPLICATA ».
- R7.8 Clôture journalière obligatoire (Z de caisse) ; mensuelle et annuelle automatiques. Une clôture ne peut plus être modifiée.
- R7.9 Remises : montant ou pourcentage, sur ligne ou commande, avec permission et motif.

## 8. Fusion et regroupement

- R8.1 Fusion de commandes : uniquement des commandes du même établissement, non annulées, non clôturées. Les lignes rejoignent la commande cible ; les commandes source passent `annulee` avec `fusionnee_dans_id` renseigné.
- R8.2 Les paiements déjà enregistrés sur une commande source sont rattachés à la commande cible (sans modification du paiement : le lien est fait par la fusion).
- R8.3 Les lignes déjà en préparation gardent leur statut ; aucun nouveau ticket de préparation n'est imprimé pour elles.
- R8.4 Transfert de table : déplacer une commande ouverte vers une autre table libre.

## 9. Écrans

- R9.1 Types : **préparation** (filtré sur un ou plusieurs postes, ou toutes les commandes), **comptoir** (assemblage et remise), **statut public** (numéros en préparation / prêts, pour la salle).
- R9.2 Un écran de préparation affiche uniquement les lignes de ses postes, regroupées par commande, de la plus ancienne à la plus récente.
- R9.3 Chaque ligne se valide d'un toucher ; une commande dont toutes les lignes du poste sont terminées disparaît de l'écran du poste.
- R9.4 Code couleur de temps d'attente (ex. vert < 5 min, orange < 10 min, rouge au-delà), seuils réglables.
- R9.5 L'écran statut public n'affiche que des numéros (jamais de nom de client) ; un numéro prêt reste affiché N minutes après remise.
- R9.6 Un écran suspendu ou révoqué affiche un message bloquant.

## 10. Impression

- R10.1 Documents : ticket client, ticket de préparation par poste, étiquette individuelle par produit.
- R10.2 Les règles d'impression décident quelle imprimante reçoit quel document, éventuellement filtré par poste, catégorie ou produit.
- R10.3 Étiquettes : une étiquette par unité de produit marqué `imprime_etiquette` (ou appartenant à une catégorie choisie). Contenu : numéro de commande, nom du produit, options, note.
- R10.4 Une même commande ne génère jamais deux fois le même document automatiquement (clé d'unicité). Seule une réimpression manuelle crée un nouveau travail, marqué « DUPLICATA ».
- R10.5 Si une imprimante est en erreur, la commande n'est pas bloquée : le travail reste en file, une alerte s'affiche dans l'espace restaurant et sur la caisse.

## 11. Clients

- R11.1 Les fiches clients appartiennent à l'établissement. Un client du restaurant A n'est pas visible par le restaurant B, même s'il s'agit de la même personne sur la marketplace.
- R11.2 Fiche créée automatiquement pour une commande en ligne ou en livraison ; facultative en caisse.

## 12. Marketplace

- R12.1 Seuls les établissements `actif` avec vente en ligne activée apparaissent.
- R12.2 Modes : à emporter (click & collect) et livraison, selon les réglages et l'offre du restaurant.
- R12.3 Paiement **(à valider, décision D2)** : en V1, paiement au retrait ou à la livraison ; le paiement en ligne viendra ensuite avec Stripe Connect.
- R12.4 Une commande en ligne arrive en statut `validee` **ou** en attente d'acceptation par le restaurant **(à valider)**.
- R12.5 Livraison : assurée par le restaurant lui-même (pas de livreurs Restoeat) ; zone par rayon ou codes postaux, minimum de commande, frais fixes.
- R12.6 Le client suit sa commande via un lien (statut et numéro uniquement).

## 13. Statistiques

- R13.1 Chiffres basés uniquement sur les commandes validées et les paiements réels, par journée de service.
- R13.2 Indicateurs : chiffre d'affaires TTC/HT, nombre de commandes, panier moyen, ventes par produit/catégorie/heure/canal/mode de paiement, temps moyen de préparation.
- R13.3 Le Super Admin voit des statistiques globales agrégées (nombre de restaurants, commandes, revenus d'abonnements), sans détail nominatif des clients des restaurants.
