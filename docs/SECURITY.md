# Sécurité

La sécurité est vérifiée à **trois niveaux** : l'interface (confort), le serveur Next.js (validation) et la base de données (garantie). Le niveau qui fait foi est la base de données.

---

## 1. Règles non négociables

1. **RLS activé sur toutes les tables du schéma `public`**, sans exception. Une table sans politique ne renvoie rien (refus par défaut).
2. **Ne jamais faire confiance à un identifiant envoyé par le navigateur** (`etablissement_id`, prix, rôle, statut). Le serveur relit l'utilisateur depuis la session et la base vérifie l'appartenance.
3. **Les prix et totaux sont toujours recalculés côté serveur** à partir du catalogue. Un prix envoyé par le navigateur est ignoré.
4. **La clé secrète Supabase n'existe que côté serveur** (webhook Stripe, Super Admin, appairage). Jamais dans le code client, jamais dans un préfixe `NEXT_PUBLIC_`.
5. **Aucune clé dans le dépôt.** Le fichier de clés local est ignoré par git ; la production utilise les variables d'environnement de l'hébergeur.
6. **Paiements et journal en ajout seul** : aucune politique de modification ni de suppression.

---

## 2. Isolation multi-tenant

Chaque table métier a une colonne `etablissement_id`. Toutes les politiques suivent le même modèle :

```sql
-- Lecture : seulement les établissements accessibles (et non suspendus)
create policy produits_lecture on produits for select to authenticated
  using (etablissement_id in (select prive.etablissements_accessibles()));

-- Écriture : en plus, la permission nécessaire
create policy produits_modification on produits for update to authenticated
  using  (prive.a_permission(etablissement_id, 'catalogue.modifier'))
  with check (prive.a_permission(etablissement_id, 'catalogue.modifier'));
```

- Les fonctions du schéma `prive` sont `security definer`, avec `search_path` fixé, et ne sont pas exposées par l'API.
- Les appels sont encapsulés dans `(select ...)` pour que PostgreSQL les calcule une seule fois par requête (performance).
- Les clés étrangères entre tables d'un même restaurant sont contrôlées : une ligne de commande ne peut pas pointer vers le produit d'un autre établissement (contrôle dans les fonctions et par contraintes composites `(etablissement_id, id)`).
- **Tests obligatoires** : pour chaque table, un test automatique vérifie qu'un utilisateur du restaurant A ne peut ni lire, ni créer, ni modifier, ni supprimer une donnée du restaurant B (voir `TESTS.md`).

---

## 3. Rôles et permissions

### 3.1 Plateforme

| Rôle | Accès |
|---|---|
| Super Admin `proprietaire` | Tout l'espace `/admin`, actions sensibles (suspendre, réactiver, offres) |
| Super Admin `support` | Lecture seule dans `/admin` |

Le Super Admin doit être connecté **avec double authentification (TOTP)** : la fonction `prive.est_super_admin()` vérifie le niveau d'authentification `aal2` dans le jeton. Toutes ses actions sont journalisées. Il ne voit les données d'un restaurant que via l'espace `/admin`, en lecture, et chaque consultation est journalisée.

### 3.2 Établissement

| Permission | Propriétaire | Gérant | Caissier | Serveur | Cuisine |
|---|:-:|:-:|:-:|:-:|:-:|
| `tableau_de_bord.voir` | ✓ | ✓ | | | |
| `commandes.creer` | ✓ | ✓ | ✓ | ✓ | |
| `commandes.annuler` | ✓ | ✓ | | | |
| `paiements.encaisser` | ✓ | ✓ | ✓ | (option) | |
| `paiements.annuler` | ✓ | ✓ | | | |
| `caisse.cloturer` | ✓ | ✓ | (option) | | |
| `preparation.valider` | ✓ | ✓ | | | ✓ |
| `catalogue.modifier` | ✓ | ✓ | | | |
| `catalogue.rupture` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `equipe.gerer` | ✓ | ✓ (sauf propriétaires) | | | |
| `materiel.gerer` (écrans, imprimantes) | ✓ | ✓ | | | |
| `statistiques.voir` | ✓ | ✓ | | | |
| `abonnement.gerer` | ✓ | | | | |
| `parametres.modifier` | ✓ | ✓ | | | |

- Le catalogue des permissions est défini une seule fois dans `packages/shared` et dans la base.
- Le propriétaire peut accorder ou retirer une permission à un membre (`permissions_membres`).
- Il y a toujours au moins un propriétaire par établissement.
- **Groupes** : un `proprietaire_groupe` a les droits propriétaire sur tous les établissements du groupe.

### 3.3 Appareils

Les écrans et le Print Bridge se connectent avec un **compte technique** limité, créé à l'appairage :
- Un écran lit uniquement les commandes et lignes de son établissement, et peut marquer une ligne terminée (si l'écran est de type préparation).
- Un Print Bridge lit et met à jour uniquement les travaux d'impression des imprimantes qui lui sont rattachées.
- Révocation immédiate depuis l'espace restaurant.

---

## 4. Sessions

- Cookies `HttpOnly`, `Secure`, `SameSite=Lax`, gérés par `@supabase/ssr`. Aucun jeton dans `localStorage` côté web.
- Le middleware rafraîchit la session ; chaque page protégée revérifie l'utilisateur côté serveur (`getUser`, jamais seulement le cookie).
- Déconnexion de tous les appareils possible depuis le profil.
- Changement rapide d'employé sur la caisse par code PIN : le PIN identifie l'employé pour la traçabilité, mais la session reste celle du poste ouvert par un gérant. Les PIN sont hachés et limités en tentatives.
- Limitation des tentatives de connexion (Supabase) + captcha sur l'inscription et la commande publique.

---

## 5. Suspension d'un établissement

Quand le Super Admin suspend (ou quand Stripe signale un impayé non régularisé, après le délai de grâce) :

1. `etablissements.statut = 'suspendu'` + motif + journal.
2. **Effet immédiat dans la base** : `prive.etablissements_accessibles()` exclut l'établissement, donc toutes les lectures et écritures des membres et appareils renvoient vide ou sont refusées, même avec une session encore valide.
3. **Invalidation des sessions** : suppression des sessions Supabase de tous les membres (qui n'appartiennent qu'à cet établissement) et de tous les appareils.
4. Le middleware redirige toute page de l'espace restaurant et tout écran vers `/suspendu`, qui affiche le message bloquant. Le seul bouton disponible ferme le message (retour à l'écran de connexion).
5. La vitrine publique affiche « Restaurant momentanément indisponible » ; aucune commande ne peut être créée.
6. **Aucune donnée n'est supprimée.**

Réactivation : après confirmation du paiement (webhook Stripe `invoice.paid`) ou action manuelle du Super Admin → statut `actif`, journal, les utilisateurs se reconnectent normalement.

---

## 6. Marketplace publique

- Lecture publique limitée à des **vues dédiées** (`vue_public_etablissements`, `vue_public_produits`) qui n'exposent que les champs nécessaires, pour les restaurants `actif` avec vente en ligne activée.
- Création de commande publique uniquement via une route serveur : captcha, limitation de débit, recalcul des prix, vérification horaires/ruptures/zone de livraison.
- Suivi de commande par `code_suivi` aléatoire non devinable ; affiche uniquement le statut et le numéro.

---

## 7. Stripe

- Webhook vérifié par signature (`STRIPE_WEBHOOK_SECRET`), refus de tout événement non signé.
- Idempotence : chaque identifiant d'événement est enregistré dans `evenements_stripe` avant traitement.
- Aucune donnée de carte ne transite par Restoeat (Checkout et portail Stripe).

---

## 8. Stockage de fichiers

- Bucket `images` : lecture publique (images de menus), écriture limitée au chemin `<etablissement_id>/...` pour les membres ayant `catalogue.modifier`.
- Types autorisés : JPEG, PNG, WebP ; taille max 5 Mo ; redimensionnement à l'affichage.

---

## 9. Protection web

- En-têtes : Content-Security-Policy, `X-Frame-Options: DENY` (sauf écrans si besoin), `Referrer-Policy`, HSTS.
- Server Actions : protection CSRF intégrée de Next.js (vérification de l'origine).
- Échappement automatique React ; aucun HTML brut injecté.
- Dépendances : audit automatique (Dependabot) et mises à jour de sécurité Next.js suivies.

---

## 10. Journalisation

Actions journalisées : connexion Super Admin, création/suspension/réactivation d'établissement, changement d'offre, invitation/retrait/changement de rôle, annulation de commande, paiement et annulation de paiement, clôture, modification de prix, appairage/révocation d'appareil, réimpression.

Le journal ne contient ni mot de passe, ni jeton, ni donnée de carte.

---

## 11. Données personnelles (RGPD)

- Hébergement en Union européenne (Supabase UE, Vercel région Paris pour les fonctions).
- Données clients limitées au nécessaire ; consentement marketing explicite.
- Export et suppression (anonymisation) des données d'un client sur demande, sans toucher aux données comptables obligatoires.
- Registre des traitements et contrat de sous-traitance (restaurant ↔ Restoeat) au bloc 23.

---

## 12. Conformité caisse (loi anti-fraude TVA)

Restoeat enregistre des encaissements : c'est un **logiciel de caisse** au sens de l'article 286 du CGI. Depuis le 1er septembre 2026, un certificat délivré par un organisme accrédité (NF525 / LNE) est obligatoire ; un restaurant utilisant un logiciel non certifié risque 7 500 € d'amende.

La conception intègre dès le départ les quatre exigences (inaltérabilité, sécurisation, conservation, archivage) :
- paiements et tickets en ajout seul, corrections par contre-passation ;
- chaînage d'empreintes (SHA-256) entre paiements, tickets et clôtures ;
- clôtures journalières, mensuelles, annuelles scellées ;
- conservation 6 ans et export d'archives signées.

La certification elle-même est une démarche administrative et payante à mener avant la commercialisation du module caisse (décision D1 dans `ROADMAP.md`).
