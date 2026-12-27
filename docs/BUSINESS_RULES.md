# Règles métier

Ce document est aligné sur le cahier des charges final. Toutes les règles ont été tranchées par le fondateur (10 décembre 2026). Chaque module verra ses règles complétées **avant** son développement.

---

## 1. Restaurants et organisations

- R1.1 Un restaurant = un établissement physique = un abonnement.
- R1.2 Tout restaurant appartient à une organisation. Un indépendant a une organisation à un seul restaurant, invisible pour lui. Une chaîne en a plusieurs.
- R1.3 Statuts : `actif` → `paiement_en_retard` (alerte, accès maintenu pendant le délai de grâce) → `suspendu` → `actif` (réactivé) ; `resilie` en fin de contrat. Chaque changement est inscrit dans `historique_suspensions` et le journal.
- R1.4 Toutes les heures sont dans le fuseau horaire du restaurant : celui de son pays à la création, modifiable dans ses paramètres (pays proposés et France). La journée de service commence à `heure_debut_journee`, minuit par défaut : une commande passée à 0 h 19 est une commande du nouveau jour. Un restaurant qui ferme tard peut retarder cette heure dans ses paramètres ; les commandes passées avant comptent alors pour la veille (numéros, « Commandes du jour », écrans, caisse, clôtures, statistiques).
- R1.5 Chaque restaurant a sa monnaie, choisie par le restaurateur dans ses paramètres : franc CFA par défaut (XOF ou XAF selon le pays), euro ou dirham marocain. Les montants sont affichés avec le bon format : 5 000 FCFA, 12,50 € ou 45,50 DH. Changer de monnaie n'est plus possible après le premier encaissement (verrou ajouté au bloc B11).
- R1.6 Présence sur la marketplace : **aucune**, **vitrine seule** (carte visible, pas de panier) ou **commande**. En mode commande, le restaurant active « À emporter », la livraison, ou les deux.
- R1.7 Le restaurant peut fermer immédiatement les commandes en ligne sans fermer sa vitrine.
- R1.8 **Pays, ville et position** : dans les informations du restaurant, le pays et la ville se choisissent dans des listes. Les pays sont ceux des fuseaux horaires proposés (pays de la création et France) ; les villes viennent de la table `villes`. Changer de pays propose ses villes et son fuseau, qui reste modifiable. Une ville saisie à la main autrefois et absente de la liste est conservée. La position exacte (latitude et longitude) est facultative ; elle est refusée à plus de 100 km de la ville choisie.

## 2. Formules et fonctionnalités

| Fonctionnalité                                                              |        Essentiel 24 900 FCFA         |          Premium 39 900 FCFA          |
| --------------------------------------------------------------------------- | :----------------------------------: | :-----------------------------------: |
| Espace sécurisé, tableau de bord, statistiques essentielles                 |                  ✓                   |                   ✓                   |
| Catalogue, catégories, prix et TVA                                          |                  ✓                   |                   ✓                   |
| Suppléments simples (groupes de suppléments)                                |                  ✓                   |                   ✓                   |
| Étapes de composition (jusqu'à 15 par produit), suppléments avancés         |                  🔒                  |                   ✓                   |
| Variantes, sous-produits et ingrédients                                     |                  🔒                  |                   ✓                   |
| Duplication avancée (copier une configuration vers d'autres produits)       |                  🔒                  |                   ✓                   |
| Commandes, statuts, prise de commande sur tablette                          |                  ✓                   |                   ✓                   |
| Encaissements manuels, moyens de paiement, paiements partagés               |                  ✓                   |                   ✓                   |
| Regroupement de commandes et paiement groupé                                |                  🔒                  |                   ✓                   |
| Horaires, disponibilités, ruptures simples                                  |                  ✓                   |                   ✓                   |
| Ruptures avancées (ingrédients, variantes, durées personnalisées)           |                  🔒                  |                   ✓                   |
| Imprimantes                                                                 |                  1                   | illimité, avec destinations par poste |
| Écrans                                                                      | 1 écran cuisine « toutes commandes » |               illimité                |
| Postes de préparation, écrans par catégorie ou poste                        |                  🔒                  |                   ✓                   |
| Écran comptoir, écran public des commandes prêtes                           |                  🔒                  |                   ✓                   |
| Tables, chevalets, QR codes de commande                                     |                  🔒                  |                   ✓                   |
| Temps de préparation avancés, mode rush, commandes programmées avancées     |                  🔒                  |                   ✓                   |
| Clients                                                                     |                  ✓                   |                   ✓                   |
| Employés avec rôles de base                                                 |                  ✓                   |                   ✓                   |
| Permissions personnalisées                                                  |                  🔒                  |                   ✓                   |
| Marketplace : vitrine et commande à emporter                                |                  ✓                   |                   ✓                   |
| Livraison                                                                   |                  ✓                   |                   ✓                   |
| Statistiques avancées, export CSV                                           |                  🔒                  |                   ✓                   |
| Plusieurs établissements, cartes centralisées, paramètres par établissement |                  🔒                  |                   ✓                   |
| Historique avancé des opérations                                            |                  🔒                  |                   ✓                   |

🔒 = visible avec un cadenas et une invitation à passer en Premium, **jamais utilisable** sans la formule. Le blocage est vérifié côté serveur et en base, pas seulement dans l'interface.

- R2.1 Une fonctionnalité est active si la formule la contient, ou si le Super Admin l'a activée pour ce restaurant (dérogation ou option payante). Le Super Admin peut aussi désactiver un module.
- R2.2 Atteindre une limite bloque la création, avec un message clair. Rien de ce qui existe n'est supprimé.
- R2.3 Passage en formule inférieure : ce qui dépasse est conservé mais désactivé (écrans, imprimantes, étapes de composition au-delà des suppléments simples).
- R2.4 Facturation mensuelle par restaurant. Deux modes : **Stripe**, avec carte et renouvellement automatique, ou **manuel**, où l'administrateur enregistre le règlement reçu (virement, Wave…).
- R2.5 Délai de grâce configurable par le Super Admin, 7 jours par défaut (validé par le fondateur le 10 décembre 2026). Pendant ce délai, statut `paiement_en_retard` et bandeau d'alerte. Ensuite, suspension automatique.
- R2.6 La réactivation n'a lieu qu'après une confirmation du paiement par Stripe (facture payée) ou par l'administrateur. Une simple déclaration du restaurant ne suffit jamais.
- R2.7 Essai gratuit : 7 jours, en Essentiel ou en Premium au choix à la création du restaurant (Premium présélectionné), sans carte, avant de s'abonner (durée tranchée par le fondateur le 10 décembre 2026, Essentiel ajouté le 22 décembre 2026).

## 3. Suspension

Dès la suspension, automatique ou manuelle :

- R3.1 Toutes les sessions des employés et des appareils du restaurant sont fermées.
- R3.2 L'espace restaurant, la caisse, les écrans et le Print Bridge sont bloqués. Aucune commande ne peut être prise ni validée. Les impressions automatiques sont arrêtées.
- R3.3 La vitrine publique reste visible, mais les commandes y sont désactivées.
- R3.4 À la connexion, une fenêtre bloquante affiche « Service temporairement suspendu », le motif et les coordonnées de l'entreprise : nom, e-mail et téléphone, personnalisables par le Super Admin. Le bouton « Fermer » ferme seulement la fenêtre et ramène à l'écran de connexion.
- R3.5 Aucune donnée n'est supprimée.
- R3.6 Un employé qui travaille aussi pour un autre restaurant, non suspendu, garde l'accès à cet autre restaurant.

## 4. Employés, rôles et permissions

- R4.1 Rôles système : Propriétaire, Administrateur restaurant, Responsable, Caissier, Serveur, Cuisinier, Gestionnaire de carte (détail dans `SECURITY.md`).
- R4.2 Connexion par e-mail ou par identifiant, avec mot de passe. Un code PIN permet de changer rapidement d'employé sur une tablette partagée.
- R4.3 Il y a toujours au moins un propriétaire actif. Un rôle ne peut pas attribuer de droits supérieurs aux siens.
- R4.4 Retirer un employé coupe son accès tout de suite. Son historique reste attribué à son nom.
- R4.5 Premium : rôles personnalisés et ajustement des permissions par employé.

## 5. Catalogue

- R5.1 Catégories proposées à la création : Entrées, Plats, Burgers, Pizzas, Sandwichs, Accompagnements, Frites, Boissons, Desserts, Menus, Sauces, Suppléments, Autres. Elles sont modifiables, réordonnables et désactivables. Chacune peut avoir une image, affichée dans « Nouvelle commande » ; sans image, une icône la remplace (ou de simples boutons si aucune catégorie n'en a).
- R5.2 **La catégorie est facultative.** On ne peut supprimer une catégorie que si elle ne contient plus de produits.
- R5.3 **Catégorie commerciale ≠ poste de préparation.** La catégorie classe et filtre les produits. Le poste désigne qui les prépare. Un produit peut être affecté à **plusieurs postes** quand sa préparation demande plusieurs interventions.
- R5.4 Un produit peut coûter 0. Les prix sont TTC. En quittant un champ de prix, les centimes de la devise se complètent (en euro : « 1 » devient « 1,00 », « 1.1 » devient « 1,10 »). Chaque produit a un taux de TVA sur place et un taux à emporter, configurables. **Les taux sont à confirmer par le comptable du restaurant selon son pays.** Restoeat propose des valeurs par défaut par pays, sans décider de la fiscalité.
- R5.5 Étapes de composition : jusqu'à 15 par produit. Chaque étape a un titre, une description, des choix avec prix (gratuits ou payants), un caractère obligatoire ou facultatif, un minimum et un maximum de choix, et un ordre. Un choix peut avoir une quantité maximale (ex. bacon × 3).
- R5.6 Prix final = prix du produit (ou de la variante) + somme des prix des choix (R5.11). Il est toujours recalculé côté serveur.
- R5.7 Menus : un choix peut correspondre à un vrai produit (ex. la boisson du menu). Il devient alors une ligne enfant qui part vers son propre poste.
- R5.8 **Duplication** : dupliquer un produit copie toutes ses étapes, choix, variantes et paramètres. Appliquer une configuration à d'autres produits la **copie** aussi. Aucune duplication ne crée de lien caché : modifier la copie ne touche jamais l'original.
- R5.9 Un produit désactivé ou archivé disparaît des interfaces de commande. Il reste dans l'historique.
- R5.10 **Articles et groupes** (Premium) : un article (« Pain noir », « Poulet ») a un nom et une photo ; un groupe (« Viandes ») réunit des articles. Articles et groupes sont communs à toute la carte et ont chacun leur onglet dans le catalogue, comme les variantes. On les ajoute à une étape d'un produit, un par un ou par groupe entier. Ajouter un groupe **copie** ses articles dans l'étape : modifier le groupe ensuite ne change pas les étapes déjà remplies. Un article en rupture rend indisponible le choix partout. **Tout choix d'une étape est un article** : un choix saisi par son nom (« Saignant », « Bacon ») devient l'article du même nom, créé s'il n'existe pas. Seuls restent à part les produits du menu (R5.7) et la liste de suppléments simple de la formule Essentiel, qui n'a pas d'articles.
- R5.11 **Prix d'un article dans une étape** : Prix de base (pour la quantité servie), QTE (quantité servie, toujours 1 : elle n'est plus demandée à l'écran), Nbre sup maxi (nombre de suppléments autorisés), Prix supplément (prix de chaque supplément) et Qté ajout sup (quantité à partir de laquelle ce prix s'applique ; vide, 0 ou 1 : dès le premier article). Pour n unités : Prix de base + Prix supplément × max(0, n − Qté ajout sup + 1). QTE + Nbre sup maxi ne dépasse pas 20. Les suppléments ne comptent pas dans le minimum et le maximum de l'étape. Ces réglages valent pour ce produit seulement et s'enregistrent dès que l'on quitte le champ.
- R5.12 **Images** : 3 Mo au plus, formats JPEG, PNG, WebP, AVIF, GIF, TIFF et HEIC. Toutes les images et tous les logos sont convertis et stockés en WebP.
- R5.15 **Allergènes** : 14 cases à cocher, celles de la liste réglementaire européenne (gluten, crustacés, œufs, poissons, arachides, soja, lait, fruits à coque, céleri, moutarde, sésame, sulfites, lupin, mollusques). Une ancienne saisie en texte est cochée automatiquement ; un nom hors liste est gardé.
- R5.14 **Mise en ligne d'un produit** : « Enregistrer » garde le produit pour la caisse et la borne du restaurant (écran ouvert par le QR code d'une table ou d'un chevalet). « Mettre en ligne » l'enregistre, le remet en vente et le montre aussi sur la marketplace ; le bouton reste affiché pour publier les changements suivants, et « Retirer de la marketplace » dépublie. Un nouveau produit et une copie sont hors ligne. Un produit hors ligne ne se voit pas et ne se commande pas sans QR code.
- R5.16 **Affichage d'un produit personnalisé** à l'écran (paniers, borne, caisse, fiche, suivi) : le nom du produit en grand, puis une ligne par étape, en gras, avec tous ses choix (« Tomates, Oignons rouges »), sans le titre de l'étape.
- R5.13 **Duplication des réglages** : toujours une action de la personne, jamais automatique. Un article peut donner ses quatre réglages à tous les articles de son groupe (avec « Annuler »). Une étape se copie à la fin d'un ou plusieurs autres produits, avec ses articles, groupes et réglages ; un produit qui a déjà 15 étapes est signalé et laissé tel quel. Un groupe se copie d'une étape à une autre, du même produit ou non, avec ses réglages ; un article déjà présent à l'arrivée n'est pas doublé, il prend les réglages copiés. Les copies sont indépendantes.

## 6. Ruptures et disponibilités

- R6.1 On peut mettre en rupture un produit, une variante, un choix de composition ou un ingrédient.
- R6.2 Durées proposées : 1 h, 3 h, durée personnalisée, jusqu'à la fin du service, jusqu'à demain matin, plusieurs jours, jusqu'à réactivation manuelle.
- R6.3 La réactivation est automatique à l'échéance. Une réactivation manuelle reste possible à tout moment.
- R6.4 Pendant une rupture, l'élément reste visible dans le catalogue de gestion, avec sa raison et la durée restante. Il reste visible mais impossible à choisir sur la caisse, la marketplace et la borne, sous un voile transparent « Bientôt de retour » (produit, variante ou article d'une étape).
- R6.5 Un ingrédient en rupture rend indisponibles tous les produits et choix qui en dépendent. Un menu dont une étape obligatoire n'a plus aucun choix disponible devient indisponible.
- R6.6 Les commandes déjà validées ne sont jamais modifiées par une rupture, et les écrans cuisine ne perdent jamais une commande.
- R6.7 Plages de disponibilité : un produit ou une catégorie peut n'être vendu qu'à certaines heures, dans le fuseau du restaurant.
  - **Horaires d'une catégorie** : dans le catalogue, « Horaires » choisit un ou plusieurs créneaux (jours, ouverture, fermeture). La catégorie s'ouvre et se ferme toute seule ; sans créneau, elle est toujours ouverte. Une fermeture plus tôt que l'ouverture vaut « après minuit » ; de 00:00 à 00:00, toute la journée.
  - Fermée, elle reste visible sous le voile « Bientôt de retour » et ses produits ne peuvent être ajoutés ni en ligne, ni sur la borne, ni à la caisse ; la base refuse aussi la commande. Les plages propres à un produit s'ajoutent à celles de sa catégorie : il faut que les deux soient ouvertes.
  - Un écran resté ouvert se met à jour tout seul au moment de l'ouverture ou de la fermeture, sans perdre le panier.
- R6.8 **Heures sur 24 h** : toutes les heures s'affichent et se saisissent sur 24 h, même si l'appareil est réglé en AM/PM. On peut taper « 9 », « 930 » ou « 14h » : le champ se complète.

## 7. Horaires

- R7.1 Plusieurs plages par jour, séparément pour le sur place, à emporter et la livraison. Gestion des jours de fermeture, jours fériés, vacances et fermetures exceptionnelles.
- R7.2 Restaurant fermé : affichage de « Fermé actuellement » et des prochains horaires. Les commandes immédiates sont désactivées. Les commandes programmées restent possibles si le restaurant les a activées.
- R7.3 Hors horaires, la caisse reste utilisable par le personnel, avec un avertissement (validé le 10 décembre 2026).

## 8. Commandes

- R8.1 Numéro unique affiché : une **lettre selon le mode** puis un rang. **L** livraison, **E** à emporter (en ligne ou non), **S** sur place : L1, E1, S1, puis L2… Le rang repart à 1 par restaurant, par lettre et par journée de service ; deux commandes d'une même journée n'ont jamais le même numéro, même validées au même instant (attribution par la base). Une commande d'un jour précédent encore à préparer (prise d'avance, ou juste avant le changement de journée) garde son numéro, qui est alors sauté. La voix prononce la lettre : « numéro elle 12 ». Les commandes d'avant le 24 décembre 2026 gardent leur numéro, précédé de la lettre. Un identifiant technique unique existe en plus.
- R8.2 Modes : sur place, à emporter, livraison. « À emporter » est un seul mode pour tout le monde, à la caisse comme en ligne : un seul réglage et les mêmes horaires (en base, les commandes en ligne à retirer gardent la valeur `click_collect`). Une commande de n'importe quel mode peut être programmée (date et heure).
- R8.11 **Informations du client à la caisse** : en livraison et à emporter, un bloc « Instructions du client » propose prénom, nom, téléphone, jour, heure et instructions ; en livraison s'ajoutent l'adresse (seul champ obligatoire) et un repère. Jour et heure : tous les quarts d'heure, « Aujourd'hui, dès que possible » par défaut, jusqu'au délai maximum de programmation du restaurant (7 jours). Pour aujourd'hui, ou dans les 4 heures, l'heure est une information pour l'équipe (fiche, liste, écrans, bons imprimés, suivi) : la commande part en préparation normalement. Pour un autre jour, la commande est programmée : elle attend d'être lancée et reste dans « Commandes du jour » tant qu'elle n'est pas terminée ; à la caisse, c'est possible même si les commandes programmées en ligne ne sont pas activées. Les bons portent le nom et le téléphone du client.
- R8.3 Statuts opérationnels : Nouvelle → En attente → En préparation → Prête → Servie (sur place) ou Récupérée (à emporter, livraison). Annulée est possible avant la fin, avec un motif et la permission requise.
- R8.4 Les statuts de paiement sont **séparés** : Non payée, Partiellement payée, Payée, Remboursée. Une commande qui a eu des annulations ou des corrections porte en plus un badge « Corrigé ».
- R8.5 À la validation, les noms, prix et taux de TVA sont **copiés** dans la commande. Modifier le catalogue ensuite ne change jamais une commande passée.
- R8.6 L'envoi en préparation suit la politique du restaurant : immédiat, après un paiement partiel, ou après le paiement complet.
- R8.7 Protection contre la double validation : chaque validation porte un identifiant unique. Un double clic ou un renvoi réseau ne crée pas de deuxième commande.
- R8.8 La fiche d'une commande affiche : numéro, client (prénom, nom, téléphone), date et heure, produits, quantités, suppléments, instructions, total, montant payé, reste à payer, moyens de paiement utilisés, mode, table ou chevalet, temps écoulé, temps estimé, statut de paiement et statut de préparation.
- R8.9 Une perte de connexion n'affiche **jamais** une confirmation qui n'a pas été enregistrée en base. L'interface indique clairement « non envoyé » et propose de réessayer.
- R8.10 Dans la liste des commandes, toute la ligne ouvre la fiche, que la commande soit payée ou non. Tant qu'il reste à payer, une personne autorisée à encaisser y trouve aussi un bouton « Encaisser » qui mène au formulaire d'encaissement.
- R8.12 Historique des commandes : « Commandes » montre la journée de service en cours et, après le changement de journée, les commandes de moins de 3 heures pas encore terminées, avec leur date (la caisse garde 12 heures celles qui restent à payer, marquées « hier »), « Historique » (bouton de la page Commandes et onglet de Gestion) toutes les autres (aujourd'hui, hier, avant-hier, une date, une semaine, un mois, ou d'une date à une autre, 400 jours au plus), dans toutes les formules. En haut : chiffre d'affaires (remises déduites) avec le détail payé, non payé et, s'il y en a, remboursé, nombre de commandes, panier moyen (commandes annulées et de test exclues) et la tranche de 2 heures où il y a le plus de commandes, à l'heure du restaurant. « Commandes » affiche sous « Nouvelle commande » le montant total des commandes de la liste (en cours ou toutes), sans les annulées. Ce total, le chiffre d'affaires et le panier moyen ne sont montrés qu'à qui peut voir le tableau de bord ou les statistiques.

## 9. Encaissements

- R9.1 Les encaissements sont **manuels** : le vendeur reçoit l'argent (en main propre ou par un service externe), puis déclare le montant et le moyen de paiement. Un encaissement manuel **n'est pas une confirmation bancaire**. L'interface et les statistiques le présentent comme un « encaissement déclaré ».
- R9.2 Moyens de paiement : Espèces, Orange Money, Wave, Carte bancaire, Chèque, Ticket restaurant. Chacun peut être activé ou désactivé, et l'ordre d'affichage est réglable. Une référence de transaction peut être saisie (ex. Wave).
- R9.3 Paiement simple : un encaissement égal au total fait passer la commande à « Payée ».
- R9.4 Plusieurs moyens et plusieurs personnes : autant d'encaissements que nécessaire, avec des montants libres. Chaque encaissement peut porter un nom de payeur (« Personne 1 »). Le reste à payer est recalculé immédiatement après chaque encaissement.
- R9.5 **Interdiction d'encaisser plus que le reste à payer.** Seule exception : les espèces, où le montant reçu peut dépasser le solde, et l'excédent devient le rendu monnaie, affiché et enregistré.
- R9.6 L'écran d'encaissement affiche : total, déjà payé, reste à payer, et la liste des encaissements avec moyen, montant, date et heure, vendeur.
- R9.7 Un encaissement n'est **jamais supprimé ni modifié**. Pour annuler une ligne, on crée une contre-passation (montant négatif liée à l'original) avec un motif obligatoire, la permission requise et le nom de l'employé. Une correction se fait par une annulation suivie d'un nouvel encaissement. Tout est historisé. À l'écran, « Supprimer » fait la contre-passation (la commande redevient non payée ou partiellement payée) et « Modifier » enchaîne la contre-passation et le nouvel encaissement (moyen, montant) en une seule opération. Un paiement groupé se corrige depuis l'écran du groupe, qui se rouvre s'il reste à payer. Un encaissement déjà remboursé ne se corrige plus.
- R9.8 Remboursement manuel : enregistré avec son moyen, son montant et son motif. La commande passe « Remboursée » si le remboursement est total.
- R9.9 Ticket : numéro continu par restaurant, mentions légales du restaurant et détail de la TVA par taux. Une réimpression porte la mention « DUPLICATA ».
- R9.10 Clôture journalière (total par moyen de paiement et par taux de TVA) ; clôtures mensuelle et annuelle automatiques. Une clôture ne peut plus être modifiée.
- R9.11 Remises : en montant ou en pourcentage, avec la permission requise et un motif.
- R9.12 **Code employé** : à la création d'un employé (ou plus tard), le responsable lui attribue un code de 4 à 6 chiffres, unique dans le restaurant. Il n'est jamais réaffiché (seule son empreinte est gardée). Il signe les actions sensibles (ouverture et clôture de caisse, commande impayée) : on sait toujours qui a fait quoi. Les essais ratés sont comptés comme ceux du code PIN.
- R9.13 **Caisses nommées** : le restaurant peut configurer plusieurs caisses (« Comptoir », « Terrasse »…), chacune avec un fond habituel. Dès qu'une caisse est active, encaisser ou rembourser exige une session de caisse ouverte par l'employé connecté (« Ouvrez votre caisse avant d'encaisser »). Sans caisse configurée, l'encaissement reste libre (comportement B11).
- R9.14 **Session de caisse** : chaque employé, connecté avec son identifiant et son mot de passe créés par le propriétaire, ouvre sa propre session sur une caisse libre avec un fond de caisse et son code employé. Une caisse n'a qu'une session ouverte, un employé aussi. Ses encaissements et remboursements y sont rattachés automatiquement. Quand il part, il clôture sa session ; l'employé suivant ouvre la sienne avec ses propres accès.
- R9.15 **Clôture d'une session** : l'état des ventes par moyen de paiement montre l'attendu (encaissé − remboursé, plus le fond pour les espèces) et, en bas, le total de tous les moyens avec la part du fond de caisse. L'employé saisit le montant compté pour chaque moyen (case vide = 0), son prénom (facultatif) et son code. L'écart (compté − attendu) est figé et ne peut plus être modifié.
- R9.16 **Commande non payée** : une commande que le client n'a finalement pas payée (rien d'encaissé) est terminée à la main : elle passe « Annulée » avec le motif « Non payée : commentaire », la signature du code employé et la permission d'annuler. Elle sort du chiffre d'affaires.
- R9.17 **Caisse globale et responsables** : la caisse globale du jour réunit toutes les sessions (total par moyen, écarts, commandes impayées). L'onglet Responsables liste prénom, nom, e-mail et WhatsApp. Le chiffre du jour s'envoie par e-mail (Resend) ou par WhatsApp (message prérempli ouvert dans WhatsApp ; l'envoi entièrement automatique demandera un compte WhatsApp Business). L'historique des ventes garde chaque encaissement avec date, heure, numéro de ticket et code d'encaissement (`E-000123`) ; le chiffre d'affaires se consulte par jour, semaine et mois.
- R9.18 **Valider ou encaisser depuis le panier de la caisse** : dès qu'un produit est dans le panier, deux boutons. « Valider la commande » l'enregistre non payée, pour encaisser plus tard. « Encaisser la commande » demande le moyen et, en espèces, la somme reçue (monnaie à rendre calculée) ; une fois encaissée, la commande est validée automatiquement et marquée « Payée ». Ce paiement couvre toujours le total ; un paiement en plusieurs fois se fait depuis la fiche de la commande (R9.4). « Encaisser » demande la permission d'encaisser et une caisse ouverte (R9.13).
- R9.19 **Codes promo** : dans les paramètres, le propriétaire (permission « Modifier les paramètres ») crée des codes à **4 chiffres**, choisis ou générés, avec un pourcentage (1 à 100) et des jours de validité inclus, dans le fuseau du restaurant. Un code peut être désactivé ou supprimé ; les commandes passées gardent leur réduction. Le code se saisit dans le panier (caisse, menu en ligne, borne, QR code) et se vérifie au quatrième chiffre ; la base revérifie à la validation. La réduction porte sur les produits, pas sur les frais de livraison, et s'enregistre comme une remise : elle figure sur le panier, la fiche, le bon du client, le ticket et le suivi. Une remise accordée ensuite à la main la remplace. Un seul code par commande. En ligne, 30 codes erronés par restaurant en 10 minutes bloquent la saisie quelques minutes.
- R9.20 Chaque commande montre comment elle a été payée : moyen, montant, heure, monnaie rendue et prénom de l'employé qui a encaissé. En plusieurs fois, les paiements sont notés « Acompte » puis « Solde ». Un encaissement annulé n'y figure pas ; un remboursement oui. Visible dans « Commandes », l'historique du jour, la fiche et « Voir » au comptoir, pour les comptes qui ont accès à la caisse, jamais sur un appareil appairé. Une commande non payée porte un badge « Non payée » blanc sur fond rouge dans la liste et sur la fiche.

## 10. Regroupement et paiement groupé (Premium)

- R10.1 Le vendeur sélectionne deux commandes ou plus du même restaurant, non annulées et pas entièrement payées. Le système affiche les produits de chaque commande et le total global.
- R10.2 Les commandes d'origine **ne sont ni modifiées ni fusionnées physiquement**. Elles gardent leur numéro, leurs produits et leur historique. Le regroupement est un lien.
- R10.3 Le paiement global peut utiliser plusieurs encaissements et plusieurs moyens.
- R10.4 **Répartition :** chaque encaissement est réparti sur les commandes d'origine, de la plus ancienne à la plus récente, chacune jusqu'à son reste à payer (validé le 10 décembre 2026). Le vendeur peut aussi choisir la répartition à la main. Le solde et le statut de paiement de chaque commande sont mis à jour dans la même transaction.
- R10.5 Écrans et caisse sont actualisés en temps réel. Une commande prise, préparée, payée ou annulée sur un appareil met à jour les autres caisses (commandes, caisse, tables, tableau de bord), la cuisine, le bar et le comptoir sans recharger la page. Sans signal temps réel, chaque page se met à jour seule : toutes les 15 secondes sur un écran, toutes les 30 secondes sur une caisse.
- R10.6 Séparation : une commande peut être réglée en plusieurs paiements (R9.4) sans dupliquer ni les produits ni les encaissements. Des sous-commandes séparées (diviser les produits en plusieurs tickets) sont une évolution prévue après la V1, parce que le partage par montant couvre déjà le besoin (validé le 10 décembre 2026).

## 11. Préparation et écrans

- R11.1 À la validation, chaque ligne de commande génère une **tâche par poste** concerné. Une ligne sans poste va vers les écrans « toutes commandes ».
- R11.2 Une commande passe « En préparation » quand une tâche démarre. Elle passe « Prête » **uniquement quand toutes les tâches nécessaires sont prêtes**. Elle garde son numéro sur tous les écrans.
- R11.3 Validation individuelle : chaque produit a un bouton ✓. Une confirmation affiche le produit et le numéro et demande « Confirmer que ce produit est prêt ? » avec les boutons « Annuler » et « Confirmer ». Cette confirmation peut être désactivée.
- R11.4 Validation par quantité : pour 3 burgers identiques, on peut en valider 1, puis 2. Le produit n'est prêt que quand toutes les unités sont validées.
- R11.5 Chaque validation est historisée : produit, numéro de commande, quantité, employé ou écran, poste, heure, statut précédent et nouveau statut.
- R11.6 Un responsable peut corriger une validation erronée, avec une justification historisée.
- R11.7 Une tâche peut être réaffectée à un autre poste.
- R11.8 Ordre d'affichage : chronologique par heure de réception. Une commande programmée apparaît à son heure de lancement. Une commande prioritaire est mise en avant sans perdre l'ordre des autres.
- R11.9 Types d'écran : toutes commandes, préparation (par catégories et/ou postes), comptoir, statut client. Affichage par commande complète ou par produit individuel (carte : numéro, produit, quantité, suppléments, instructions, heure, temps écoulé, temps estimé).
- R11.10 Paramètres de chaque écran : nom, type, postes, catégories, statuts visibles, taille des cartes, son, chronomètre, affichage des retards, historique des produits terminés, plein écran, orientation (auto, paysage, portrait).
- R11.11 Code couleur selon le temps d'attente, avec des seuils réglables.
- R11.12 Sur l'écran comptoir, toucher une commande (en cuisine ou à remettre) ouvre son contenu : produits, quantités, variantes, suppléments, notes, mode, emplacement, heure et adresse de livraison. Jamais le nom, le téléphone ni les montants. L'écran public n'ouvre rien.
- R11.13 Chaque commande d'un écran de préparation porte de grandes icônes : mode (table et deux chaises, sachet kraft, scooter), paiement (billet vert « Payé », billet rouge barré « Non payé » ou « Payé en partie », mis à jour en direct) et, pour une commande de la marketplace, un caddie marqué d'un M. Chaque icône est dans un cercle noir, son nom dessous sur fond noir en blanc ou orange (orange : marketplace et commande pas entièrement payée). La carte a un fond rosé ; l'attente se lit au fond orangé (alerte), puis à la bordure et au temps écoulé en rouge (retard). Jamais de montant.
- R11.14 Les produits suivent l'ordre de la commande ; les étapes et les choix suivent l'ordre dans lequel ils ont été touchés. Le nom du produit est en grand ; les articles choisis sont en gras, une ligne par étape (« Tomates, Oignons rouges »), sans le titre de l'étape.
- R11.15 L'écran montre les commandes sur 2 rangées, la plus ancienne en premier : 4 blocs par rangée sur ordinateur, 3 ou 2 sur tablette selon la largeur. Sur téléphone, 1 ou 2 blocs par rangée, et la page défile. Tous les blocs ont la même taille ; le numéro, les repères (mode, paiement, marketplace) et les boutons restent visibles et le contenu défile de haut en bas dans son bloc, au doigt, à la molette ou avec deux boutons (haut et bas) qui apparaissent quand tout ne tient pas. Des flèches à gauche et à droite changent de page et indiquent combien de commandes attendent de chaque côté.
- R11.16 Une croix supprime la commande après confirmation. C'est une annulation (historique conservé), réservée aux comptes qui ont la permission `commandes.annuler` ; un appareil appairé ne la voit pas.
- R11.17 Une commande jamais terminée quitte l'écran au changement de journée de service, ou 3 heures après son arrivée si elle était récente. Elle reste dans « Commandes ». Les écrans cuisine et comptoir affichent le temps écoulé depuis l'enregistrement.
- R11.18 L'heure demandée par le client (« Livraison à 19:30 », « Retrait à 19:30 ») s'affiche en cuisine, au bar et au comptoir, dans le fuseau du restaurant. L'adresse de livraison s'affiche au comptoir seulement.
- R11.19 Entre le numéro et la croix, un bouton agrandit la commande sur la place des 2 rangées, en gros caractères. Le nombre d'autres commandes en attente reste affiché. Dans cette vue, la croix « Fermer » revient à l'écran précédent, à la même page ; elle ne supprime jamais.
- R11.20 L'écran comptoir a trois onglets, « Aujourd'hui » (affiché par défaut), « Hier » et « Programmées », avec le nombre de commandes pas encore remises. « Aujourd'hui » et « Hier » montrent les commandes à remettre, en cuisine et déjà remises de leur journée de service. Une commande prise hier pour aujourd'hui est dans « Aujourd'hui », comme une commande de moins de 3 heures pas encore remise au changement de journée.
- R11.21 L'onglet « Programmées » liste les commandes à une heure demandée (retrait, livraison ou service), pas encore remises, d'aujourd'hui et des jours suivants, la plus proche en premier. L'heure est dans le fuseau du restaurant ; « Heure passée » signale un retard. Une commande déjà lancée en cuisine reste aussi dans « Aujourd'hui ».
- R11.22 À droite de chaque commande du comptoir : le paiement (« Payé » en vert, « Non payé » ou « Payé en partie » en rouge), « Voir » (contenu, même après la remise) et « Encaisser » tant qu'il reste à payer. L'encaissement se fait dans une fenêtre : moyen de paiement, somme reçue, monnaie à rendre. Si la somme ne couvre pas tout, la fenêtre reste ouverte : le montant est déduit, le nouveau reste à payer s'affiche avec ce qui est déjà payé, et le moyen peut changer, jusqu'au paiement complet. « Encaisser » n'apparaît que pour un compte qui a la permission `encaissements.enregistrer`, jamais sur un appareil appairé, qui ne voit aucun montant.
- R11.23 Au comptoir, chaque commande porte son état : « En préparation » (dès son arrivée en cuisine), « Prête » ou « Remise ». Une commande programmée pas encore lancée est « En attente ». Dans « Voir », le paiement est en petit, en haut à droite.
- R11.24 Au comptoir, une commande pas encore remise montre une horloge et le temps écoulé depuis son arrivée (« 0 MN » à l'enregistrement, « 12 MN », « 4h31 » ; même texte à l'écran cuisine). Au-delà de 20 minutes, il passe en rouge avec une bordure rouge.

## 12. Écran public des commandes

- R12.1 Deux colonnes. **En préparation** : numéro, prénom, temps estimé. **Prêtes** : numéro, prénom, « À récupérer ». Une commande oubliée la veille n'y apparaît plus.
- R12.2 Seuls le numéro et le **prénom** apparaissent, jamais le nom, le téléphone, le montant, l'heure demandée ni l'adresse.
- R12.3 Un signal sonore retentit et la commande est mise en évidence quand elle devient prête. Elle disparaît automatiquement après une durée réglable.
- R12.4 Couleurs et logo personnalisables, plein écran, adapté aux grands écrans.
- R12.5 **Aperçu d'un écran** : le bouton « Aperçu » du bandeau de chaque écran (cuisine, préparation, comptoir, public) et de chaque ligne de « Réglages des écrans » ouvre dans une fenêtre ce que l'écran affiche en ce moment, comme sur son appareil, tenu à jour. Lecture seule et sans son. La borne de commande a aussi son aperçu dans « Réglages des écrans » quand la commande est possible. Une tablette ou une télévision appairée ne montre pas le bouton.

## 13. Tables, chevalets et QR codes (Premium)

- R13.1 Le restaurant crée ses tables (avec un nombre de places) et ses chevalets numérotés, et peut les activer ou les désactiver.
- R13.2 Le choix du chevalet ou de la table n'est proposé que pour le **sur place**.
- R13.3 Le numéro apparaît sur la commande, le ticket cuisine, la tablette du serveur et les écrans de préparation.
- R13.4 Vue des tables libres et occupées : une table est occupée tant qu'elle a une commande non terminée.
- R13.5 QR code : chaque table ou chevalet actif a un QR code (page « QR codes à imprimer »). Le scan ouvre la vitrine du restaurant avec l'emplacement retenu quatre heures ; le client commande en **sur place**, servi à la table, et paie au comptoir ou à table (aucun paiement en ligne). Conditions : formule Premium, restaurant visible sur la marketplace (vitrine seule suffit), sur place activé et ouvert. Prénom obligatoire, téléphone facultatif ; cinq commandes en cours au plus par emplacement en dix minutes. Seuls les produits « visibles sur la marketplace » sont proposés.
- R13.6 Libérer une table : sur le plan des tables, chaque table occupée a un bouton « Libérer la table ». Après confirmation, ses commandes en cours passent à « Servie » : elles quittent la cuisine et le comptoir, et restent dans l'historique avec leur table. Le paiement ne change pas, une commande non payée reste à encaisser. Une commande « En attente » doit d'abord être acceptée ou annulée. Réservé aux personnes qui ont accès à la rubrique Tables et chevalets.
- R13.7 Libération automatique après paiement : réglage par restaurant (Paramètres), désactivé par défaut, pour les restaurants où le client paie après avoir mangé. Dès qu'une commande sur place avec table est payée en totalité, elle passe à « Servie » ; la table est libre quand toutes ses commandes sont terminées. Exceptions : une commande encaissée dès la prise de commande ou encore « En attente » garde sa table.

## 14. Temps de préparation et mode rush

- R14.1 Temps configurables : global, par catégorie, par produit, par mode de commande et par poste. Le plus précis l'emporte (produit > catégorie > poste > global).
- R14.2 Les moyennes réelles sont calculées à partir des tâches terminées. Le restaurateur peut les appliquer ou garder ses valeurs.
- R14.3 Temps estimé d'une commande = temps du produit le plus long + attente due aux tâches déjà en cours sur le même poste + majoration rush. Il est recalculé à chaque changement.
- R14.4 Mode rush : majoration temporaire (en minutes ou en pourcentage), sur tout ou sur certaines catégories, avec une heure de fin.
- R14.5 Le restaurant choisit d'afficher ou non le temps estimé au client.

## 15. Impression

- R15.1 Le restaurant choisit : impression seule, affichage seul, ou les deux.
- R15.2 Imprimantes : nom, adresse IP, type de connexion (réseau, USB, Epson ePOS), affectation à un poste, impression automatique ou manuelle, test d'impression, historique, réimpression.
- R15.3 Destinations : exemple, burgers vers l'imprimante cuisine, boissons vers l'imprimante bar, tickets clients vers l'imprimante caisse.
- R15.4 Chaque tâche d'impression a un identifiant unique. Une même commande ne produit jamais deux fois le même document automatiquement. Une réimpression manuelle est marquée « DUPLICATA ».
- R15.5 En cas de coupure, les tickets restent en file et sont réessayés. Une imprimante en erreur ne bloque jamais la commande : une alerte s'affiche.
- R15.6 Étiquettes individuelles : une par unité de produit marqué « imprime étiquette » ou appartenant à une catégorie choisie.

## 16. Clients

- R16.1 Le fichier client est propre à chaque restaurant. Le client d'un restaurant A n'est jamais visible par un restaurant B.
- R16.2 Fiche : nom, prénom, téléphone, e-mail, historique, nombre de commandes, total dépensé, dernière commande, préférences. Recherche rapide par nom ou téléphone.
- R16.3 Consentement marketing explicite et daté. Un client peut demander l'export ou la suppression (anonymisation) de ses données, sans toucher aux données comptables obligatoires.
- R16.4 Un client connecté sur la marketplace ne voit que ses propres commandes.
- R16.5 Anonymisation : prénom, nom, téléphone, e-mail, préférences et adresse de livraison sont effacés de la fiche et des commandes du client ; montants, encaissements et tickets restent. L'action est confirmée, définitive et journalisée. L'export des données d'un client se télécharge depuis sa fiche.
- R16.6 **Carte de fidélité** : le code de la carte (3 à 30 lettres, chiffres, espaces ou tirets) se saisit avec les instructions du client, à la caisse comme en ligne. Il est gardé sur la commande et visible sur la fiche, le ticket et le suivi, puis effacé avec les coordonnées (R16.5). À la caisse, la carte désigne le client : elle est rattachée à sa fiche, ou ouvre une nouvelle fiche si aucun téléphone n'est donné.
- R16.7 **Points de fidélité** : chaque tranche entière de 10 € (6 500 FCFA, 100 DH) payée donne 10 points au client. 100 points donnent 10 € (6 500 FCFA, 100 DH) de réduction sur une commande suivante, une fois par commande, si les produits atteignent ce montant. Le calcul porte sur les produits, remises déduites, sans les frais de livraison. Les points arrivent quand la commande est payée ; ils sont repris si le paiement est annulé ou remboursé, et les points utilisés sont rendus si la commande est annulée, remboursée, ou si une remise à la main les remplace. Ils s'ajoutent à un code promo, appliqué en premier.
  - À la caisse, le client se cherche par nom, téléphone ou carte, ou se reconnaît tout seul quand son numéro est saisi en entier. Ses points s'affichent dès qu'il est choisi, et un bouton utilise les 100 points. Un même numéro écrit avec ou sans espaces désigne le même client.
  - En ligne, seul un client connecté voit et utilise ses points, car un téléphone saisi ne prouve pas l'identité. Sa fiche est reconnue après sa première commande en ligne payée si elle n'a servi qu'à lui, ou si l'équipe y a noté l'e-mail confirmé de son compte.
  - Le propriétaire active ou arrête la fidélité dans les paramètres (active par défaut). Les commandes antérieures à l'activation ne donnent pas de points. À l'arrêt, les soldes sont gardés.

## 17. Marketplace

- R17.1 Seuls les restaurants `actif` avec une présence `vitrine` ou `commande` apparaissent.
- R17.2 Recherche par nom, catégorie de cuisine, pays puis ville (parmi ceux où un restaurant est visible) et localisation. Filtre « ouvert maintenant ».
- R17.3 À emporter : choix des produits, personnalisation, créneau de retrait, coordonnées.
- R17.4 Livraison : adresse et coordonnées. Le restaurant définit les quartiers livrés (R17.21), les frais, le minimum de commande, les créneaux et les modalités de remise. Pas de gestion de livreurs en V1.
- R17.5 **Paiement en V1 : au restaurant ou à la livraison**, selon les moyens activés par le restaurant. **Aucun paiement en ligne simulé** (ni carte, ni Wave, ni Orange Money).
- R17.6 Une commande est impossible hors horaires (sauf commande programmée), sur un produit en rupture, ou quand les commandes en ligne sont fermées.
- R17.7 Identification du client (validé le 10 décembre 2026) : deux façons de commander.
  - **En invité** : prénom et téléphone saisis à la commande, sans compte. Suivi par un lien unique.
  - **Avec un compte client** : inscription avec prénom, nom, numéro de téléphone (indicatif du pays et numéro sur la même ligne, pays d'Afrique de l'Ouest et centrale en tête de liste) et adresse e-mail. Un code de confirmation à 6 chiffres est envoyé par e-mail (valable 10 minutes, 5 essais, un nouveau code au plus toutes les 30 secondes). Une fois le code saisi, le compte est créé avec l'adresse confirmée et le client arrive sur « Choisis ton mot de passe ». Après l'avoir choisi, il arrive connecté sur l'accueil des restaurants. Ses commandes passées connecté apparaissent dans « Mes commandes » (R17.18). Si l'adresse a déjà un compte, l'e-mail le signale et propose la connexion, sans que la page révèle quelles adresses sont inscrites.
- R17.8 **Acceptation manuelle** (tranché le 10 décembre 2026) : une commande en ligne ou par QR code arrive « En attente ». Elle ne part ni en cuisine ni à l'impression tant que le restaurant ne l'a pas acceptée (bouton « Accepter la commande », qui la passe en « Nouvelle »). Refuser revient à l'annuler avec un motif, que le client voit sur son suivi. L'alerte de nouvelle commande (R22.1) prévient l'équipe dès l'arrivée.
- R17.9 **Vitrine** : le restaurant choisit sa présence (invisible, vitrine seule, vitrine et commande en ligne), écrit sa présentation, choisit au plus trois cuisines parmi celles de la plateforme, ajoute son logo, sa couverture et jusqu'à huit photos. Le logo (carré, marges permises) et la couverture (deux fois plus large que haute) se recadrent au choix du fichier, puis à tout moment avec « Recadrer » ; l'image est réduite dans le navigateur et l'envoi reste limité à 2 Mo. Seuls les produits actifs « visibles sur la marketplace » sont publiés.
- R17.10 **Lecture publique** : un visiteur non connecté voit la liste, la fiche (infos, horaires, modes, moyens de paiement acceptés, carte avec produits indisponibles signalés) et le détail d'un produit (variantes, étapes et choix). Il ne lit jamais les tables du restaurant : uniquement des fonctions dédiées qui ne renvoient que ces informations publiques.
- R17.11 **Super Admin** : il gère les catégories de cuisine (ajout, désactivation) et met des restaurants « à la une » pour une durée donnée ; ils passent en tête de l'accueil et des résultats. La bannière « Les plats à la une » de la marketplace montre, pour chaque restaurant à la une, un **produit vedette** (photo, nom, prix dans la devise du restaurant) qui mène à sa fiche. Le **restaurant le choisit lui-même** dans Marketplace > Produit vedette, parmi ses produits en vente en ligne ; sinon le produit que le Super Admin a indiqué en le mettant à la une ; sinon le premier produit en ligne avec photo, dans l'ordre de la carte. Un produit retiré de la vente en ligne est ignoré et le suivant prend le relais. Chaque action est journalisée.
- R17.12 **Panier et créneau** : le panier est gardé sur l'appareil du client, un par restaurant. Le client choisit « dès que possible » (si le retrait est ouvert, délai minimum affiché) ou un créneau de 15 minutes dans les horaires du mode, sur deux jours au plus, quand les commandes programmées sont actives.
- R17.13 **Validation en ligne** : prénom et téléphone obligatoires. La base revérifie tout (présence « commande », commandes en ligne ouvertes, mode actif, horaires, produits visibles et disponibles, choix obligatoires) et recalcule les prix. Une commande en ligne ne renomme jamais une fiche client existante. Trois commandes en cours au plus par téléphone en 30 minutes. La commande arrive comme une commande de caisse (origine « marketplace ») : caisse, cuisine, impression.
- R17.14 **Suivi** : après validation, le client reçoit un lien unique (code de 32 caractères) qui montre l'avancement, le détail et le reste à payer, actualisé automatiquement.
- R17.15 **Livraison** : le client indique son adresse (et peut partager sa position). Si le restaurant a fixé un rayon et que la position est connue, une adresse hors zone est refusée. Les frais de livraison s'ajoutent au total et le minimum de commande (hors frais) doit être atteint.
- R17.16 **Modalités de remise** : le restaurant décrit comment la commande est remise (paiement à la livraison, appel à l'arrivée…). L'adresse, les indications et le téléphone figurent sur les bons ; les frais seulement sur le ticket client.
- R17.17 **E-mail de confirmation** : le client peut laisser son e-mail (facultatif) ; il reçoit la confirmation avec le lien de suivi. Un échec d'envoi n'annule pas la commande.
- R17.18 **Compte client** : une commande passée en étant connecté (en ligne ou par QR code) apparaît dans « Mes commandes », avec son statut et son lien de suivi. Le suivi se met à jour toutes les dix secondes et dès que le client revient sur la page.
- R17.19 **Commande comme sur une borne** : depuis la vitrine, « Commencer ma commande » ouvre un écran plein écran avec les rubriques, les produits en grandes vignettes et le total toujours visible. Un produit personnalisable se compose un écran par étape, avec retour possible et récapitulatif avant l'ajout : tous les choix à la suite, en gras, sans le titre des étapes. Un produit simple s'ajoute en un geste. La validation passe par le panier habituel (R17.12, R17.13). L'écran n'est proposé que si la commande est possible (en ligne ou à table par QR code). Tant que la commande est vide, rien n'est à valider ; dès le premier ajout, le total, « Ma commande » et « Valider la commande » restent visibles pendant que le client ajoute d'autres produits. La caisse suit la même règle (R9.18).
  - **Onglet « Borne »** : « Nouvelle commande » a deux onglets, « Caisse » et « Borne ». « Borne » montre l'écran du client et se touche comme lui (tout le parcours R17.23), avec un panier d'essai à part ; payer n'envoie rien et n'imprime rien. Il marche même si les commandes en ligne sont fermées, avec les produits en ligne. Le panier montre la photo de chaque produit, sur la borne comme à la caisse.
- R17.20 **Les plus proches** : le visiteur trie les restaurants du plus proche au plus loin, depuis sa position exacte (autorisation demandée par le navigateur, position non enregistrée) ou depuis une ville de la liste, même sans restaurant. Les filtres sont conservés et la distance passe avant « à la une ». Sans position exacte, un restaurant est situé au centre de sa ville et sa distance est annoncée « environ » ; sans ville connue, il vient en dernier.
- R17.21 **Quartiers de livraison** : dans les paramètres du mode « Livraison », le restaurant coche les quartiers de sa ville où il livre et donne un prix à chacun (0 : gratuit). Un quartier absent de la liste s'ajoute sur le même écran et reste propre au restaurant ; décoché, il disparaît. Dès qu'un quartier est coché, le client en ligne et l'employé à la caisse choisissent d'abord le quartier dans une liste déroulante, chaque quartier avec son prix : son prix s'ajoute au total (hors codes promo et points), un quartier non livré est refusé par la base, et le quartier est noté devant l'adresse sur les bons, les écrans et le suivi. La vitrine montre les quartiers et leurs prix. Tant qu'aucun quartier n'est coché, l'ancien texte de zone et les frais uniques restent en place (à la caisse, sans frais). Si le restaurant change de ville, il coche les quartiers de la nouvelle ville.
- R17.22 **Pas de livraison à la borne** : sur la borne du restaurant, le client est sur place. Seuls « Sur place » et « À emporter » sont proposés, même si le restaurant active la livraison en ligne et à la caisse, et la base refuse tout autre mode. « Quitter » vide la commande et revient à l'accueil pour le client suivant. Le menu en ligne garde la livraison.
- R17.23 **Parcours de la borne** : un écran par décision, toujours en portrait et centré, quelle que soit la taille de l'écran.
  - **Accueil** : logo, « Bienvenue », puis deux grandes images, « Sur place » et « À emporter ». Un mode hors de ses horaires est grisé (« Fermé »).
  - **Identifiez-vous** : téléphone (format du pays du restaurant, 9 chiffres au Sénégal, au pavé de l'écran) ou e-mail ; « Ne pas s'identifier », plus petit, mène aussi au menu.
  - **Menu** : rubriques en images avec une flèche de chaque côté pour passer à la précédente ou à la suivante, puis deux grandes photos par ligne. Chaque produit est une carte blanche au contour net : photo, « + » en haut à droite, nom en gras centré sur une ligne, description sur un fond, prix. Pendant la personnalisation, le prix est écrit une seule fois, sous le nom du produit ; « Un de plus » est un bouton.
  - **Carte de fidélité** : demandée une fois avant le panier, si le programme est actif. La carte désigne le client qui gagne les points ; une carte inconnue crée sa fiche. Elle ne donne pas accès aux points à dépenser. « Continuer sans carte » est toujours possible.
  - **Ma commande** : modifier, enlever, changer la quantité, ajouter un produit, code promo, puis « Payer la commande ».
  - **Paiement** : « Au comptoir » (espèces, ticket resto, mobile money, selon les moyens actifs) ou « Carte bancaire » (si activée). Dans les deux cas le client paie au comptoir : le ticket sort aussitôt, avec « À payer au comptoir », et l'écran affiche 10 secondes le numéro et « Présentez-vous au comptoir pour payer », puis revient à l'accueil. Sans imprimante joignable, l'écran dit « Retenez votre numéro ».
  - **Préparation** : la commande arrive « En attente » (origine « Borne ») et part en préparation dès qu'elle est entièrement payée, sans second ticket ; le restaurant peut aussi l'accepter avant.
  - **Client parti** : après 90 secondes sans geste, la borne demande s'il est là, puis efface tout 20 secondes plus tard.
  - **Activation** : « Réglages des écrans » › « Ouvrir la borne » active l'appareil pour un an, même sans employé connecté. Un appareil non activé ne peut pas commander par ce parcours. L'imprimante de la borne se choisit au même endroit.
- R17.24 **Langues de la borne** : dans Paramètres › « Langue », le restaurant coche les langues proposées (français, anglais, wolof ; au moins une). Tant qu'il n'a rien réglé : français et anglais, avec le wolof au Sénégal. L'accueil de la borne montre un bouton par langue (code court et drapeau) ; avec une seule langue, aucun bouton. Tout le parcours suit la langue choisie, y compris les messages d'erreur. Les noms des produits, des rubriques et des étapes restent ceux du restaurant, et le ticket reste en français. Chaque client recommence dans la première langue cochée (le français s'il est proposé).

## 18. Organisations (Premium)

- R18.1 Une organisation peut centraliser ses cartes : des produits communs, déployés sur plusieurs restaurants.
- R18.2 Prix communs ou spécifiques par restaurant. Une surcharge locale n'est permise que si l'organisation l'autorise.
- R18.3 Chaque restaurant garde ses propres commandes, encaissements, clients, employés, horaires, ruptures, équipements et statistiques.
- R18.4 Le responsable du groupe compare les résultats et consulte les statistiques globales.
- R18.5 Regroupement : le propriétaire rattache ses autres restaurants (même monnaie) à son organisation depuis la page « Organisation » ; l'ancienne organisation vide disparaît. Un produit commun déployé est créé dans chaque restaurant choisi (catégorie créée au besoin) ; retiré, il est archivé. Sans autorisation des surcharges locales, nom, description et prix d'un produit commun ne se modifient qu'au niveau du groupe.

## 19. Statistiques

- R19.1 Périodes : aujourd'hui, hier, cette semaine, ce mois, période personnalisée, par journée de service.
- R19.2 Indicateurs : chiffre d'affaires, nombre de commandes, panier moyen, produits les plus et les moins vendus, modes de commande, moyens de paiement, paiements partiels, montants restant à encaisser, temps moyen de préparation, commandes annulées, performances par établissement.
- R19.3 Les encaissements sont présentés comme **déclarés par le personnel**, pas comme des transactions bancaires vérifiées.
- R19.4 Export CSV (Premium).
- R19.5 Essentielles (toutes formules) : chiffre d'affaires, commandes, panier moyen, produits les plus vendus, modes et origines, sur aujourd'hui, hier, cette semaine ou ce mois. Avancées (Premium) : période personnalisée (400 jours au plus), produits les moins vendus, moyens de paiement, paiements partiels, reste à encaisser, temps moyen de préparation, annulations, détail jour par jour, export CSV des commandes. Le chiffre d'affaires compte les commandes non annulées, par journée de service.
- R19.6 Le Super Admin voit les statistiques de la plateforme : restaurants actifs et nouveaux, volume par monnaie, origine des commandes, restaurants les plus actifs.
- R19.7 Chiffre d'affaires, panier moyen et totaux des clients comptent ce que le client paie : remises et codes promo déduits.

## 20. Super Admin

- R20.1 Tableau de bord général, restaurants, organisations, abonnements et suspensions, utilisateurs, cartes et produits (consultation), commandes, marketplace (catégories de cuisine, contenus mis en avant), statistiques, paramètres globaux, journal.
- R20.2 Accès temporaire au support : l'administrateur ouvre l'espace d'un restaurant avec un motif obligatoire, pour une durée limitée. Un bandeau visible signale l'accès, et chaque action est journalisée avec la référence de l'accès.
- R20.3 Toute modification faite par l'administrateur dans un restaurant est journalisée.

## 21. Mise en service guidée

Assistant en 10 étapes, que l'on peut passer et reprendre : création du restaurant, choix de la formule, ajout des produits, horaires, moyens de paiement, imprimantes, écrans, activation des fonctionnalités, commande de test, mise en service. La commande de test est marquée « test » et exclue des statistiques et des clôtures.

- R21.1 Une étape est « faite » quand la base le constate (un produit actif, des horaires, une imprimante…) ; sinon elle peut être passée puis reprise. La page « Mise en service » et le tableau de bord montrent l'avancement.
- R21.2 La commande de test reprend le premier produit actif, en sur place (ou à emporter), avec la mention « COMMANDE DE TEST » : elle passe en cuisine et à l'impression mais ne s'encaisse pas. La mise en service annule les commandes de test encore ouvertes et est journalisée.

## 22. Alertes et exploitation

- R22.1 Toute personne qui peut prendre des commandes est prévenue d'une nouvelle commande en ligne ou par QR code dans les 20 secondes : bannière, son au choix sur chaque appareil (bip, voix qui annonce « Nouvelle commande numéro S12, sur place », ou aucun), et notification du navigateur si elle l'a activée. Les commandes de caisse et de test ne déclenchent pas d'alerte.
- R22.2 Les erreurs techniques sont suivies sans aucune donnée personnelle des clients ni de l'équipe.

## 23. Pages légales et données personnelles

- R23.1 L'inscription exige d'accepter les CGU et la politique de confidentialité ; la version et la date sont gardées sur le profil.
- R23.2 Les mentions légales, CGU, CGV, confidentialité et cookies sont publiques et liées depuis le pied de page ; les informations de l'éditeur manquantes apparaissent « à compléter ».
- R23.3 Durées de conservation : coordonnées des clients 3 ans, écritures de caisse et journal 6 ans, tentatives de connexion 90 jours, demandes clôturées 3 ans. La purge est lancée par le Super Admin.
- R23.4 Toute personne, même sans compte, peut déposer une demande sur ses données (3 par jour au plus). Réponse sous un mois, notée par le Super Admin et visible dans le compte.
- R23.5 Un utilisateur peut télécharger ses données et supprimer son compte. La suppression anonymise le profil et les coordonnées de client, garde les montants, coupe les accès et bloque la connexion. Un propriétaire doit d'abord résilier ses restaurants.
