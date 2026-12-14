# Kinora

Site de test pour regarder une vidéo entre amis. Ouvrir [Kinora](https://kawuboo.github.io/Kinora/) après activation de GitHub Pages.

## Premier essai

1. Depuis un ordinateur, choisir une vidéo de test au format MP4 (H.264 et AAC) ou un fichier MKV ou WebM compatible avec les deux navigateurs.
2. Cliquer sur **Inviter**, copier le lien dans une conversation privée et laisser l’onglet ouvert. Le lien d’invitation contient une clé aléatoire. L’adresse de la page d’accueil seule ne permet pas de rejoindre le salon.
3. Depuis un autre navigateur, ouvrir cette invitation, saisir un pseudo et rejoindre la séance. Si le navigateur bloque la lecture automatique, cliquer sur **Activer la lecture**.
4. Vérifier le son, la pause, le déplacement dans la vidéo, le passage à la vidéo suivante et le verrouillage du salon. Seul l’hôte décide de la position commune. Chaque spectateur peut régler son volume et charger localement un fichier SRT ou VTT.

## Vérifier la résolution

Sous le lecteur, **Hôte** affiche les dimensions détectées par le navigateur de la personne qui partage le fichier. **Toi** indique celles du lecteur du spectateur. Les valeurs se mettent à jour au chargement et en cas de changement de dimensions. Cliquer dessus pour voir le détail. Si les deux indiquent une hauteur de 480 pixels, vérifier la copie exacte ouverte par l’hôte. Le transfert envoie les octets du fichier sans réencodage.

L’hôte peut aussi consulter l’état de chaque lecteur dans la liste des spectateurs. « Image chargée » confirme qu’une première image est disponible dans le navigateur. Cela ne garantit pas la compatibilité du son ou des sous-titres. Une alerte de format concerne le fichier en cours.

## Fichiers MKV

Kinora envoie les octets originaux, sans conversion. La lecture dépend des pistes vidéo et audio prises en charge chez chaque participant. Si le fichier reste noir ou muet, essayer une version récente de Chrome ou Edge, puis une copie MP4 H.264/AAC si besoin. Kinora ne propose pas de sélecteur de pistes intégrées. Pour les sous-titres externes, charger un SRT ou un VTT dans chaque lecteur.

## Hébergement et limites

Dans les [réglages Pages](https://github.com/Kawuboo/Kinora/settings/pages), choisir **Deploy from a branch**, puis **main**, **/ (root)** et **Save**. Les fichiers sont prêts à servir en HTTPS sans compilation. Ouvrir directement index.html sur disque permet uniquement de tester le lecteur local.

La découverte des pairs utilise PeerJS Cloud, le client PeerJS 1.5.5 servi par jsDelivr et les serveurs STUN de Google et Cloudflare. Le service worker transmet les requêtes de plages d’octets du lecteur à l’onglet invité. Celui-ci demande les morceaux à l’hôte sur un canal de données WebRTC. Le code ne dépose aucune vidéo sur GitHub. Le débit montant nécessaire augmente avec le nombre de spectateurs. Aucun relais TURN ni transcodage dans cette version. Certains réseaux ou codecs peuvent empêcher la lecture.

Utiliser uniquement des vidéos dont le partage est autorisé et des invitations privées entre personnes de confiance. Les pairs peuvent connaître leur adresse IP respective et un invité peut conserver le fichier. Exclure une personne coupe sa connexion actuelle. Verrouiller le salon empêche les nouvelles entrées. La fermeture de l’onglet hôte termine la séance.

## Vérifications

Avec Node.js 22 ou plus récent, lancer `node tests/transfer.cjs` depuis la racine du dépôt. Le test simule le transport et les lecteurs, vérifie les plages HTTP et les octets reçus et contrôle le rôle de l’hôte. Un essai réel sur deux réseaux reste nécessaire pour valider la connectivité.