# Installation du matériel au restaurant

Restoeat fonctionne dans un navigateur récent (Chrome, Edge, Safari, Firefox) : rien à installer sur les tablettes et les écrans. Seul l'ordinateur relié aux imprimantes reçoit un petit programme, le Print Bridge.

## 1. Matériel conseillé

| Poste | Matériel | Remarques |
| --- | --- | --- |
| Caisse | Tablette 10 pouces ou ordinateur | Connexion Wi-Fi stable, chargeur branché |
| Cuisine / bar | Écran ou tablette, fixé au mur | Un écran par poste de préparation |
| Comptoir (appel des clients) | Télévision avec un navigateur, ou mini-PC | Affiche les numéros « en préparation » et « prêts » |
| Impression | Imprimante thermique ESC/POS 80 mm (réseau de préférence) | Voir le [guide des imprimantes](IMPRIMANTES.md) |
| Print Bridge | L'ordinateur de la caisse (Windows), allumé pendant le service | Sur le même réseau que les imprimantes |

Internet : une box avec un secours 4G est recommandée. Si la connexion coupe, les commandes en cours restent affichées ; les nouvelles repartent dès le retour du réseau.

## 2. Tablette de caisse

1. Ouvrir l'adresse de Restoeat et se connecter avec le compte du caissier (ou du responsable).
2. Ajouter la page à l'écran d'accueil (menu du navigateur > « Ajouter à l'écran d'accueil ») pour l'ouvrir en plein écran.
3. Si la tablette est partagée, chaque employé définit son code PIN dans Mon compte.

## 3. Écrans de cuisine et de comptoir

Les écrans n'utilisent pas de compte personnel : ils sont « appairés » au restaurant avec un code à usage unique.

1. Dans l'espace restaurant, menu **Réglages des écrans** : « Nouvel écran » (cuisine, bar, comptoir…), puis ouvrir l'écran et choisir les postes qu'il affiche.
2. Cliquer sur « Créer un code d'appairage » : un code s'affiche pendant 10 minutes.
3. Sur l'appareil de l'écran, ouvrir `https://<adresse de Restoeat>/appareil` et saisir le code.
4. L'écran s'ouvre et reste connecté. Pour le retirer, cliquer sur « Révoquer l'appareil » dans la page de l'écran : il se déconnecte aussitôt.

Conseils : désactiver la mise en veille de l'appareil, régler la luminosité au maximum, fixer l'écran hors des projections (eau, graisse).

## 4. QR codes de table

1. Menu **Tables et chevalets** : créer les tables (et les chevalets numérotés pour le comptoir).
2. « QR codes à imprimer » : imprimer la page, plastifier, coller sur chaque table.
3. Un QR code se désactive en désactivant la table ; en cas de copie abusive, recréer la table pour obtenir un nouveau code.

## 5. Vérifier avant le premier service

- [ ] Une commande de test passe de la caisse à l'écran de cuisine, puis à l'écran du comptoir.
- [ ] Le bon de préparation et le ticket client sortent sur les bonnes imprimantes.
- [ ] Un QR code scanné avec un téléphone ouvre la carte de la bonne table.
- [ ] L'alerte de nouvelle commande sonne sur la tablette de caisse (autoriser les notifications).
