# Sécurité

La sécurité est vérifiée à **trois niveaux** : l'interface (pour le confort), le serveur Next.js (pour la validation) et la base de données (pour la garantie). C'est la base de données qui fait foi.

---

## 1. Règles non négociables

1. **RLS est activé sur toutes les tables du schéma `public`**, sans exception. Une table sans politique ne renvoie rien : le refus est la règle par défaut.
2. **Ne jamais faire confiance à une valeur envoyée par le navigateur** (`restaurant_id`, prix, rôle, statut, montant restant). Le serveur relit l'utilisateur depuis la session et la base vérifie l'appartenance et les droits.
3. **Les prix, totaux et soldes sont toujours recalculés côté serveur** à partir du catalogue et des encaissements.
4. **La clé secrète Supabase n'existe que côté serveur** : webhook Stripe, actions Super Admin, appairage des appareils. Elle n'apparaît jamais dans le code client ni dans une variable `NEXT_PUBLIC_`.
5. **Aucune clé dans le dépôt.** Le fichier de clés local est ignoré par git. La production utilise les variables d'environnement de l'hébergeur.
6. **Encaissements, validations de préparation et journaux en ajout seul** : aucune politique de modification ni de suppression.
7. **Les fonctionnalités Premium sont bloquées en base**, pas seulement cachées dans l'interface.

---

## 2. Isolation multi-tenant

Toute donnée d'un restaurant porte `restaurant_id`. Toutes les politiques suivent le même modèle :

```sql
-- Lecture : seulement les restaurants accessibles (et non suspendus)
create policy produits_lecture on produits for select to authenticated
  using (restaurant_id in (select prive.restaurants_accessibles()));

-- Écriture : il faut en plus la permission
create policy produits_modification on produits for update to authenticated
  using      ((select prive.a_permission(restaurant_id, 'catalogue.modifier')))
  with check ((select prive.a_permission(restaurant_id, 'catalogue.modifier')));
```

- Les fonctions du schéma `prive` sont `security definer`, avec un `search_path` fixé. L'API ne les expose pas.
- Elles sont appelées dans `(select ...)` pour que PostgreSQL ne les calcule qu'une fois par requête, ce qui compte pour les performances.
- Les liens entre tables d'un même restaurant sont contrôlés : une ligne de commande ne peut pas pointer vers le produit d'un autre restaurant. Ce contrôle passe par les fonctions et par des clés étrangères composites `(restaurant_id, id)`.
- Les données d'organisation (catalogue central) sont lisibles par les restaurants de l'organisation et modifiables seulement par les rôles d'organisation.
- **Tests obligatoires :** pour chaque table, un test automatique vérifie qu'un utilisateur du restaurant A ne peut ni lire, ni créer, ni modifier, ni supprimer une donnée du restaurant B (voir `TESTS.md`).

---

## 3. Rôles et permissions

### 3.1 Plateforme

| Rôle | Accès |
|---|---|
| `super_admin` | Tout l'espace `/admin` et les actions sensibles : suspendre, réactiver, gérer les plans et les modules |
| `support_plateforme` | Lecture dans `/admin`, plus les accès support temporaires |

- Le Super Admin doit être connecté **avec la double authentification par e-mail** : à chaque connexion, un code à 6 chiffres (usage unique, 10 minutes, 5 essais, 5 envois par quart d'heure) est envoyé à l'adresse du compte. La base ne garde que l'empreinte du code (`codes_double_authentification`) ; une fois le code validé, la session de connexion est inscrite dans `sessions_double_authentification` (effacée à la déconnexion). La fonction `prive.est_super_admin()` exige cette session validée (`session_id` du jeton).
- Ses lectures transverses (toutes les cartes, toutes les commandes) passent par l'espace `/admin`, côté serveur. Les données ne sont jamais mélangées entre restaurants dans l'interface.
- **Accès support temporaire :** pour entrer dans l'espace d'un restaurant, l'administrateur crée un `acces_support` avec un motif et une durée limitée. Pendant cette durée, `prive.restaurants_accessibles()` inclut ce restaurant pour lui seul. Un bandeau signale l'accès et chaque action est journalisée avec la référence de l'accès.

### 3.2 Restaurant : rôles système

| Permission | Propr. | Admin resto | Respons. | Caissier | Serveur | Cuisinier | Gest. carte |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| Tableau de bord | ✓ | ✓ | ✓ | | | | |
| Créer une commande | ✓ | ✓ | ✓ | ✓ | ✓ | | |
| Annuler une commande | ✓ | ✓ | ✓ | | | | |
| Enregistrer un encaissement | ✓ | ✓ | ✓ | ✓ | (option) | | |
| Annuler ou corriger un encaissement, rembourser | ✓ | ✓ | ✓ | | | | |
| Regrouper des commandes | ✓ | ✓ | ✓ | ✓ | | | |
| Clôturer la caisse | ✓ | ✓ | ✓ | (option) | | | |
| Changer le statut de préparation | ✓ | ✓ | ✓ | | | ✓ | |
| Corriger une validation de préparation | ✓ | ✓ | ✓ | | | | |
| Modifier produits, compositions, catégories | ✓ | ✓ | ✓ | | | | ✓ |
| Mettre en rupture | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| Horaires | ✓ | ✓ | ✓ | | | | |
| Clients | ✓ | ✓ | ✓ | ✓ | ✓ | | |
| Employés et rôles | ✓ | ✓ | | | | | |
| Écrans, imprimantes | ✓ | ✓ | ✓ | | | | |
| Statistiques | ✓ | ✓ | ✓ | | | | |
| Paramètres, marketplace | ✓ | ✓ | | | | | |
| Abonnement | ✓ | | | | | | |

- Le catalogue des permissions est défini une seule fois, dans la base et dans `packages/shared`.
- Premium : rôles personnalisés et ajustements par employé. Un employé ne peut jamais donner une permission qu'il n'a pas.
- Il y a toujours au moins un propriétaire par restaurant.
- **Organisations :** un `proprietaire_organisation` a les droits de propriétaire sur tous les restaurants de l'organisation. Un `gestionnaire_organisation` gère le catalogue central et consulte les statistiques.

### 3.3 Appareils

Les écrans et le Print Bridge se connectent avec un **compte technique** limité, créé à l'appairage :
- un écran ne lit que les commandes et tâches de son restaurant, **filtrées sur ses postes et catégories**. Un écran de préparation peut valider les tâches de ses postes. Un écran public ne reçoit que le numéro, le prénom, le statut et le temps estimé ;
- un écran n'a accès à aucune donnée de gestion (paramètres, chiffre d'affaires, clients) ;
- un Print Bridge ne lit et ne met à jour que les travaux des imprimantes qui lui sont rattachées ;
- la révocation est immédiate depuis l'espace restaurant.

### 3.4 Clients de la marketplace

Un client connecté ne voit que **ses propres commandes**. Un client invité suit sa commande par un lien secret (`code_suivi`) qui affiche seulement le statut, le numéro et le temps estimé.

---

## 4. Sessions et connexion

- La session est conservée dans des cookies gérés par `@supabase/ssr` (`SameSite=Lax`, `Secure` en production), jamais dans le `localStorage`. Le jeton de session est court (1 heure) et renouvelé automatiquement ; le jeton de renouvellement est à usage unique. Les en-têtes de sécurité (CSP) limitent le risque d'injection de script.
- Le middleware rafraîchit la session. Chaque page protégée revérifie l'utilisateur côté serveur (avec `getUser`, jamais avec le seul cookie) **et le statut du restaurant**.
- Mot de passe oublié : lien de réinitialisation à usage unique et à durée limitée, envoyé par e-mail.
- Les tentatives de connexion sont limitées (Supabase et limiteur applicatif). Un captcha protège l'inscription, la connexion après plusieurs échecs et la commande publique.
- Le code PIN de changement d'employé sur tablette est haché et limité en tentatives. Il identifie l'employé pour la traçabilité.
- Un utilisateur peut déconnecter tous ses appareils depuis son profil.

---

## 5. Suspension d'un restaurant

1. `restaurants.statut = 'suspendu'`, avec une entrée dans l'historique des suspensions et le journal.
2. **Effet immédiat en base :** `prive.restaurants_accessibles()` exclut le restaurant. Toutes les lectures et écritures des employés et des appareils sont refusées ou renvoient un résultat vide, même avec une session encore valide.
3. **Invalidation des sessions :** les sessions Supabase des appareils et des employés qui n'ont accès à aucun autre restaurant actif sont supprimées. Un employé qui travaille aussi ailleurs garde l'accès à l'autre restaurant.
4. Le middleware redirige toute page de l'espace restaurant et tout écran vers la fenêtre bloquante. Le bouton « Fermer » ramène à l'écran de connexion.
5. Le Print Bridge reçoit un refus et arrête les impressions automatiques.
6. La vitrine reste visible, mais la création de commande est refusée en base.
7. **Aucune donnée n'est supprimée.**
8. La réactivation passe uniquement par une confirmation de paiement par Stripe (webhook signé) ou par une action de l'administrateur.

---

## 6. Marketplace publique

- La lecture publique passe par des **vues dédiées** (`vue_public_restaurants`, `vue_public_produits`) qui n'exposent que les champs nécessaires des restaurants visibles.
- Une commande publique ne peut être créée que par une route serveur : captcha, limitation de débit par adresse IP et par téléphone, recalcul des prix, contrôle des horaires, des ruptures et de la zone de livraison.
- Le code de suivi est aléatoire et ne peut pas être deviné.

---

## 7. Stripe

- Le webhook est vérifié par signature. Tout événement non signé est refusé.
- Idempotence : chaque identifiant d'événement est enregistré avant traitement.
- Aucune donnée de carte ne transite par Restoeat : Checkout et portail client sont hébergés par Stripe.

---

## 8. Stockage de fichiers

- Bucket `images` : lecture publique (images de cartes, logos). L'écriture est limitée au chemin `<restaurant_id>/...` pour les rôles qui ont la permission correspondante.
- Formats acceptés : JPEG, PNG et WebP, 5 Mo maximum.

---

## 9. Protection web

- En-têtes : Content-Security-Policy, `X-Frame-Options: DENY` (`SAMEORIGIN` pour les seules pages montrées dans la fenêtre « Aperçu » ou l'onglet « Borne » : `/ecran/[id]/apercu` et la borne), `Referrer-Policy`, HSTS.
- Les Server Actions bénéficient de la protection CSRF de Next.js (vérification de l'origine).
- React échappe automatiquement les contenus. Aucun HTML brut n'est injecté.
- Dépendances surveillées par Dependabot. Les avis de sécurité Next.js et Supabase sont suivis et appliqués rapidement.

---

## 10. Journalisation

Actions journalisées :
- connexion Super Admin et accès support ;
- création, modification, suspension, réactivation et résiliation d'un restaurant ;
- changement de plan ou de module ;
- invitation, retrait ou changement de rôle d'un employé ;
- annulation de commande ;
- encaissement, annulation, correction, remboursement, regroupement et clôture ;
- modification de prix ;
- correction d'une validation de préparation ;
- appairage et révocation d'un appareil ;
- réimpression.

Le journal ne contient jamais de mot de passe, de jeton ou de donnée de carte.

---

## 11. Données personnelles (RGPD)

- Hébergement dans l'Union européenne : Supabase en région UE, fonctions Vercel à Paris.
- Les données clients sont limitées au nécessaire. Le consentement marketing est explicite et daté.
- Les demandes d'export et de suppression des données d'un client sont traitées par anonymisation, sans toucher aux données comptables obligatoires. La procédure de suppression de compte est documentée.
- Pages publiques (B25) : mentions légales, CGU, CGV, confidentialité (avec durées de conservation), cookies, formulaire de demande. Les informations de l'éditeur se règlent dans Administration › Paramètres.
- L'acceptation des CGU est enregistrée à l'inscription (version et date) ; une nouvelle version est proposée dans Mon compte › Mes données.
- Export de ses données en JSON et suppression de son compte par l'utilisateur lui-même. Les écritures de caisse étant inaltérables, le compte n'est pas effacé de la base : le profil et les coordonnées de client sont anonymisés, les accès coupés, puis la connexion neutralisée (e-mail remplacé, mot de passe aléatoire, compte bloqué). Refusé au propriétaire de restaurants encore actifs et à l'équipe Restoeat.
- Demandes RGPD (accès, rectification, effacement, opposition, portabilité) : 3 par jour et par e-mail au plus, traitées et journalisées par le Super Admin.
- Purge manuelle (Administration › Données personnelles), journalisée : tentatives de connexion 90 jours, codes d'appairage expirés 30 jours, fiches clients sans commande et coordonnées des commandes 3 ans, demandes clôturées 3 ans.
- Pas de bandeau de consentement tant que seuls des cookies nécessaires sont utilisés ; si les rapports d'erreurs du navigateur sont activés, ils ne partent qu'après accord (bandeau ou page Cookies).
- Les textes légaux sont des modèles à faire relire par un juriste avant l'ouverture au public.

---

## 12. Conformité caisse et fiscalité

Restoeat vise l'Afrique de l'Ouest et l'Afrique centrale (décision D1), en franc CFA. La certification française NF525 ne s'applique donc pas. Chaque pays a ses propres règles (factures normalisées, TVA, archivage, parfois des dispositifs de facturation électronique) : elles seront vérifiées pays par pays avant le bloc B11. Si un jour la France est visée, la certification NF525 ou LNE y est obligatoire depuis le 1er septembre 2026.

La conception garde dès le départ les bonnes pratiques d'inaltérabilité, de sécurisation, de conservation et d'archivage :
- Encaissements et tickets en ajout seul, corrections par contre-passation.
- Chaînage d'empreintes SHA-256 entre encaissements, tickets et clôtures.
- Clôtures journalières, mensuelles et annuelles scellées.
- Conservation pendant 6 ans et export d'archives signées.

**Restoeat ne se présentera jamais comme certifié** tant que la certification n'est pas obtenue (décision D1 dans `ROADMAP.md`).

## 13. Durcissement (bloc B24)

**Audit automatique** (`supabase/tests/25_securite.test.sql`, rejoué à chaque PR) :
- la RLS est activée sur toutes les tables du schéma `public` ;
- toute fonction `security definer` fixe son `search_path` ;
- le rôle anonyme n'a aucun droit sur le schéma `prive` ;
- le rôle anonyme ne peut appeler que la liste fermée des fonctions publiques (vitrine, carte, commande en ligne et par QR code, créneaux, suivi) : toute nouvelle fonction exposée fait échouer le test ;
- la borne ne commande qu'avec la clé du restaurant (cookie `httpOnly` posé par `/borne/<jeton>`) ou pour un employé connecté autorisé ; la clé n'est lisible que par ceux qui gèrent le matériel ;
- le rôle anonyme ne peut écrire dans aucune table et ne lit que les tables de référence.

**Suivi des erreurs (Sentry)** : activé seulement si `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` sont renseignées. Aucune donnée personnelle n'est envoyée : ni utilisateur, ni cookies, ni en-têtes, ni paramètres d'adresse, ni corps de requête, ni données SQL, ni variables locales (`src/lib/sentry.ts`).

**Sauvegardes** :
- Supabase fait une sauvegarde automatique quotidienne (à vérifier dans le tableau de bord, formule Pro recommandée en production pour la restauration à un instant donné).
- `scripts/sauvegarde.sh` fait une copie supplémentaire hors de Supabase : il lit `SUPABASE_DB_URL` dans `restoeat.env` sans l'afficher, écrit un export compressé dans `sauvegardes/` (ignoré par git, droits 600), vérifie qu'il se relit, et supprime les exports de plus de 30 jours.
- Restauration : `pg_restore --dbname=<base> --no-owner --clean <fichier>` sur une base vide, à tester une fois par trimestre.

**Test de charge « service du midi »** (`scripts/charge-midi.sh`, base locale jetable) : 20 caisses et 20 visiteurs en ligne en même temps pendant 30 s ont enregistré 2 762 commandes (environ 91 par seconde), sans aucun échec ni numéro de commande en double. Temps moyen d'une commande : environ 0,4 s, dû au compteur de numéros partagé par restaurant. Un vrai restaurant reçoit au plus quelques commandes par minute : la marge est très large.

**Alertes de nouvelles commandes** : l'espace restaurant vérifie toutes les 20 secondes les nouvelles commandes en ligne et par QR code (lecture soumise à la RLS), affiche une bannière, joue un bip et envoie une notification du navigateur si l'équipe l'a autorisée.
