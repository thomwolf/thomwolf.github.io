===============================
	Worms 86 1.4
===============================

Par Thot

L'éditeur de niveaux est à www.ticalc.org/pub/win
	 ___________________________________________________________________________________________
	|* ATTENTION:                                                                               |
	|  Les niveaux livrés avec la version 0.9 de Worms86 ou réalisés avec son éditeur de niveaux|
	|  ne SONT PAS COMPATIBLES avec la version 1.0                                              |
	|___________________________________________________________________________________________|

  _______
* Version: 1.4
  ____
* Date: 9/13/2000
  ___________
* Description: Copie la plus fidèle possible du jeu Worms (I,II,Armageddon) sur PC (compte tenu 1° Des limites de la 
calculatrice 2° Des limites de mes capacitées intellectuelles ;-)
  ____________________
* Contenu de l'archive:
	-Worms.86p		Le programme à envoyer sur la calculatrice
	-WTeamManger.86p	Pour éditer vos propres équipes de worms (à envoyer sur la calculatrice)
	-level.86s		Niveau d'exemple (à envoyer sur la calculatrice)
	-level2.86s		Niveau d'exemple (à envoyer sur la calculatrice)
	-level3.86s		Niveau d'exemple (à envoyer sur la calculatrice)
	-BlackPony.86s		Niveau d'exemple (à envoyer sur la calculatrice)
	-Homer.86s		Niveau d'exemple (à envoyer sur la calculatrice)
	-Level_Editor.zip	L'éditeur de niveaux sous Windows
	-Readme.txt		Vous êtes en train de le lire
  ____________
* Installation:

Envoyer Worms.86p et les niveaux (par exemple level.86s) sur la calculatrice puis taper:
 asm(Worms)
  _______________
* Principe du jeu:

Se joue à 2 joueurs
Chaque joueur à une équipe de Worms
But du jeu: Détruire tous les Worms de l'adversaire
Chaque joueur à tour de rôle prend le contrôle d'un de ses Worms. Ce Worm peut utiliser différentes armes (détaillées après) pour détruire les Worms adverses.

Pour tuer un Worm adverse, il faut :
 Soit amener sa jauge de vie à 0 en lui tirant dessus avec les armes
 Soit le faire tomber dans l'eau (en bas du niveau)
 Soit sortir du niveau à droite ou à gauche

Pour tirer sur un Worm adverse (de préférence ;-) :
 Selectionner l'arme (affichée en bas à droite) avec [X-VAR] et [DEL]
 Choisir l'angle de tir avec [HAUT] et [BAS]
 Tirer en maintenant [ALPHA] enfoncée plus ou moins longtemps pour choisir la puissance de tir.
  Relacher [ALPHA] lorsque la puissance de tir (indiquée par la bar de tir en bas à droite) choisie à été atteinte.

Pour les armes comme la téléportation ou l'attaque aérienne où il faut sélectionner un endroit, déplacez la flêche de sélection avec [HAUT],[BAS],[GAUCHE],[DROITE] et valider l'endroit selectionné avec [ENTER]
  ___________
* Les touches:

Dans les menus:
 Naviguer => [HAUT],[BAS]
 Modifier,Sélectionner => [ENTER]
Pour commandes des armes: cf ci-dessus
Pour diriger le Worm:
 Avancer  => [GAUCHE],[DROITE]
 Sauter   => [2ND]
Pour explorer le niveau:
 Déplacer la caméra dans le niveau  => [4],[8],[2],[6]
 Center la vue sur le Worm	    => [5]
 Carte du niveau		    => [MORE]
Autres touches:
 Menu pause   => [EXIT]
 Contraste    => [+],[-]
  _________
* Les Armes:

 - Bazooka        : Le bazooka est un lance-roquette qui tire un missile. Explose au premier choc.
 - Grenade        : La grenade explose au bout d'un certain temps. Elle rebondit tant quelle n'a pas explosé.
 - Dynamite       : La dynamite se dépose juste devant le worms. Elle explose au bout d'un certain temps.
	            Le Worm peut se déplacer tant qu'elle n'a pas explosé.
 - Attaque        : Cette arme fait tomber 3 missiles verticalement depuis le ciel à un endroit choisi.
   aérienne
 - Fusil          : Le fusil tire comme un fusil normal.Le Worm tire 2 fois et peut se déplacer entre les 2 tirs.
 - Téléportation  : Le Worm se téléporte à un endroit choisi
 - Passer le tour : Le Worm passe son tour
 - Abandonner	  : Le joueur abandonne le match
  __________
* Bug connus:

- Le programme ne reconnais pas encore le match nul.
- Les rebonds des grenades sont souvent fantaisistes.
- Si un worm se tue après avoir posé une dynamite, la dynamite n'explose pas
Pour signaler un bug, me donner des améliorations possibles de Worms 86 ou simplement me dire ce que vous pensez du jeu envoyer un E-Mail à Truditek@wanadoo.fr
  ____________________________________
* Améliorations prévues et non prévues:

- Réduire la taille du programme
- Nouvelles armes
(- Jeu réseau)
- Version sur TI-83(en cours) TI-82 (peut-être) TI-89,TI-92+ (Si quelqu'un sait bien programmer sur TI89 et aurait envie de  réaliser une version de Worms sur 89, envoyer un E-Mail)
- Niveaux de gris (Aie ! Ce sera dure (manque de place))
- ... (A vous de me dire :-)
  __________
* Historique:

Version 1.4:
 - Le menu principal a été retiré pour gagner de la place et parce qu'il ne servais à rien
 - Beaucoup de changements en profondeur:
 - Les Worms ne sont plus traversés par les balles et les missiles
 - On peut maintenant sauter sur les worms
 - Un worm a quelques secondes pour se déplacer après avoir tiré
 - Dynamite et Shotgun améliorés

Version 1.0:
 - Nouveau système de niveau plus simple et avec des niveaux réduits de moitié en taille (incompatible avec 0.9)
 - Nouvel éditeur de niveaux
 - Nouvel éditeur de team
 - Attaque aérienne finie
 - Carte du niveau enfin utilisable ! (Affichage de la position des worms + Représentation du niveau améliorée)
 - Déboguage général
 - Nouveaux niveaux

Version 0.9:
 - Première version du jeu (Niveaux incompatibles)

===========================================
	    Le Team Manager
===========================================
  ____________
* Installation:
Envoyez WTeamManager.86p sur la calculatrice puis tapez
 asm(WTM

ATTENTION: Vous devez avoir Worms 86 sur la calculatrice
  ___________
* Utilisation:

Touches:
  [ENTER] => Modifier, Editer
  [UP],[DOWN],[LEFT],[RIGHT] => Naviguer
  [EXIT] => Quitte le programme SANS sauvegarder

Pour entrer un nom:
 Utilisez la touche [ALPHA] comme normalement (dans le TI-OS):
  Presser 1 fois [ALPHA] pour écrire une lettre
  Presser 2 fois [ALPHA] pour passer en mode Alpha-Lock (pour écrire plusieurs caracteres)
  Taper encors une fois sur ALPHA pour revenir en mode numérique
  [2nd] + [ALPHA] => caractères minuscules

"NEXT TEAM" passe au team suivant
"SAVE" sauvegarde les modifications effectuées sur TOUS les teams
Le reste est facile à comprendre

Vous avez 8 teams à votre disposition ce qui devrais être suffisant

===============================
	Remerciements:
===============================

 Asso pour la traduction en anglais !
 Jimmy Mardell pour le code source de Sqrxz et ses routines diverses
 David Phillips pour PIC2RLE
 Jeremy Goetsch pour AsmStudio 86
 Rusty Wagner pour Virtual TI
 ...


===============================
      Pour me contacter
===============================
	Thot:

E-Mail:   Truditek@wanadoo.fr
	  Thot@Skymail.fr
