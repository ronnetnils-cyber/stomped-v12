# Spécifications des Contrôles Aériens au Clavier — Jeu de Ski

Ce document définit l'architecture des contrôles aériens (rotations et figures désaxées) inspirée du système de **Riders Republic** au clavier (utilisation des **flèches directionnelles**), adaptée avec une mécanique hybride d'**appui simple (auto-sync)** et de **maintien continu (manuel)**.

---

## 1. Philosophie et Mécanique des Touches (Appui vs Maintien)

Dans ce système, les **flèches directionnelles** gèrent à la fois la préparation de l'impulsion (en fin de tremplin) et le contrôle de la rotation en l'air.

### A. Appui Simple (Tap) — *Rotation Simple Synchronisée*
* **Action joueur :** Le joueur appuie **une seule fois** (pression courte `< 0.20s`) sur la touche ou fait une combinaison rapide, puis relâche.
* **Comportement en jeu :** 
  * Le skieur exécute **1 seule rotation complète** (ex: 1 Backflip, 1 Frontflip, un 360°, ou un simple Cork/Misty/Rodeo).
  * **Auto-Sync Réception :** La vitesse angulaire de la rotation s'ajuste dynamiquement en fonction de la hauteur du saut et du temps de vol restant (raycast vers le sol) pour que le skieur **plaques parfaitement la figure** à l'atterrissage.

### B. Maintien (Hold) — *Rotations Multiples Continues*
* **Action joueur :** Le joueur **maintient la touche enfoncée** (pression longue `>= 0.20s`).
* **Comportement en jeu :**
  * Tant que la touche est maintenue, le skieur continue de tourner à vitesse maximale (Double, Triple, Quadruple...).
  * **Relâchement :** Dès que le joueur **relâche la touche**, la rotation décélère et déclenche une **assistance de stabilisation** (si l'angle est proche de la pente, le skieur se redresse pour plaquer ; s'il relâche trop tard, c'est la chute).

---

## 2. Les Rotations de Base (1 Flèche)

Ces figures s'exécutent avec une seule flèche directionnelle dès que le skieur quitte le sol (ou en préparation juste avant le saut).

| Touche | Figure Assignée | Comportement **Appui Simple (Tap)** | Comportement **Maintien (Hold)** |
| :--- | :--- | :--- | :--- |
| **`Flèche Bas` ($\downarrow$)** | **Backflip** *(Salto arrière)* | Exécute **1 Backflip** exact. La vitesse s'adapte pour se synchroniser parfaitement avec la réception. | Enchaîne les Backflips (**Double, Triple, Quad...**) tant que `Flèche Bas` reste enfoncée. S'arrête au relâchement. |
| **`Flèche Haut` ($\uparrow$)** | **Frontflip** *(Salto avant)* | Exécute **1 Frontflip** exact, synchronisé avec le sol. | Enchaîne les Frontflips (**Double, Triple...**) jusqu'au relâchement de la touche. |
| **`Flèche Gauche` ($\leftarrow$)** | **Left Spin** *(Rotation horizontale gauche)* | Exécute un **360° Gauche** propre et synchronisé avec l'axe de la piste. | Continue de tourner à plat (**540°, 720°, 900°, 1080°+**) jusqu'au relâchement. |
| **`Flèche Droite` ($\rightarrow$)** | **Right Spin** *(Rotation horizontale droite)* | Exécute un **360° Droit** propre et synchronisé avec l'axe de la piste. | Continue de tourner à plat (**540°, 720°, 900°, 1080°+**) jusqu'au relâchement. |

---

## 3. Les Figures Désaxées — Combinaisons de Flèches (Style *Riders Republic*)

Dans *Riders Republic*, les figures désaxées (**Rodeo, Misty, Cork, Bio**) s'obtiennent en combinant **deux directions** (impulsion + direction de rotation, ou pression simultanée/enchaînée de deux flèches).

Pour un gameplay fluide au clavier, la combinaison fonctionne en **enchaînement rapide (`Touche 1` $\rightarrow$ `Touche 2`)** ou **appui simultané (`Touche 1` + `Touche 2`)** :
* Si la **2ème flèche est tapée** : le skieur fait **1 rotation désaxée** synchronisée avec la réception.
* Si la **2ème flèche est maintenue** : le skieur multiplie les rotations désaxées (Double Cork, Triple Rodeo, etc.) jusqu'au relâchement.

### Tableau des Combinaisons de Flèches

| Combinaison de Flèches | Figure Assignée (Ski) | Axe de rotation | Appui Simple (Tap) | Maintien (Hold) |
| :--- | :--- | :--- | :--- | :--- |
| **`Haut` ($\uparrow$) + `Gauche` ($\leftarrow$)** | **Left Rodeo** | Salto arrière désaxé vers la gauche | **Rodeo 540°** (1 rotation complète + demi-tour) synchro réception | Enchaîne **Rodeo 720°, 900°, 1080°...** jusqu'au relâchement |
| **`Haut` ($\uparrow$) + `Droite` ($\rightarrow$)** | **Right Rodeo** | Salto arrière désaxé vers la droite | **Rodeo 540°** (1 rotation complète + demi-tour) synchro réception | Enchaîne **Rodeo 720°, 900°, 1080°...** jusqu'au relâchement |
| **`Bas` ($\downarrow$) + `Gauche` ($\leftarrow$)** | **Left Misty** | Salto avant désaxé vers la gauche | **Misty 540°** synchro réception | Enchaîne **Misty 720°, 900°, 1080°...** jusqu'au relâchement |
| **`Bas` ($\downarrow$) + `Droite` ($\rightarrow$)** | **Right Misty** | Salto avant désaxé vers la droite | **Misty 540°** synchro réception | Enchaîne **Misty 720°, 900°, 1080°...** jusqu'au relâchement |
| **`Gauche` ($\leftarrow$) + `Haut` ($\uparrow$)** | **Right Cork** | Spin gauche avec tête inclinée vers l'arrière | **Cork 720°** synchro réception | Enchaîne **Cork 1080°, 1260°, 1440°...** jusqu'au relâchement |
| **`Droite` ($\rightarrow$) + `Haut` ($\uparrow$)** | **Left Cork** | Spin droit avec tête inclinée vers l'arrière | **Cork 720°** synchro réception | Enchaîne **Cork 1080°, 1260°, 1440°...** jusqu'au relâchement |
| **`Gauche` ($\leftarrow$) + `Bas` ($\downarrow$)** | **Left Bio** | Spin gauche avec tête plongeante vers l'avant | **Bio 720°** synchro réception | Enchaîne **Bio 1080°, 1260°, 1440°...** jusqu'au relâchement |
| **`Droite` ($\rightarrow$) + `Bas` ($\downarrow$)** | **Right Bio** | Spin droit avec tête plongeante vers l'avant | **Bio 720°** synchro réception | Enchaîne **Bio 1080°, 1260°, 1440°...** jusqu'au relâchement |

---

## 4. Résumé Logique pour l'Implémentation (Pseudo-code / Prompt Claude)

Voici les règles exactes à transmettre à Claude pour coder le contrôleur aérien :

1. **Détection de l'état aérien (`isGrounded == false`) :**
   * Les flèches directionnelles basculent du contrôle de direction au sol vers le **contrôle de rotation aérienne**.
2. **Buffer de combinaison (`0.15s`) :**
   * Lorsqu'une première flèche est pressée en l'air (ou juste au moment du saut), attendre jusqu'à `150ms` pour vérifier si une deuxième flèche orthogonale est pressée (ex: `Haut` puis `Droite` = `Right Rodeo`).
   * Si aucune 2ème flèche n'est pressée, lancer la rotation simple (`Backflip`, `Frontflip`, `Spin`).
3. **Gestion Tap vs Hold (`holdThreshold = 0.20s`) :**
   * **Si relâché avant `0.20s` (Mode Tap / Auto-Sync) :**
     * Calculer le temps de vol restant estimé ($t_{air}$) via un Raycast vers la pente en dessous.
     * Calculer la vitesse angulaire requise : $\omega = \frac{\theta_{cible}}{t_{air}}$ (où $\theta_{cible}$ est $360^\circ$ pour un flip/spin, $540^\circ$ pour un Rodeo/Misty, $720^\circ$ pour un Cork/Bio).
     * Verrouiller la figure jusqu'à l'atterrissage (sauf si le joueur réappuie sur une touche pour forcer une suite).
   * **Si maintenu après `0.20s` (Mode Hold / Manuel) :**
     * Appliquer la vitesse de rotation maximale constante ($\omega_{max}$).
     * Au moment de l'événement `OnKeyUp` (relâchement de la touche), activer l'**aimantation de réception** (Landing Assist) sur une fenêtre de $\pm 45^\circ$ par rapport à l'angle de la pente pour stabiliser les skis.

---

## 5. Ajouts V9 — Chutes, difficulté aérienne, butter (étape 1)

* **Réception à risque :** un écart trop grand à l'impact (inclinaison ou travers) fait chuter. Les limites dépendent du réglage **CONTRÔLE AÉRIEN** du menu (mémorisé) :
  * **SIMPLE** : grand cône d'auto-redressement (≈ 62° / 75°), chute seulement au-delà de ≈ 82° ; une touche gardée jusqu'au sol s'arrête seule au dernier tour complet.
  * **NORMAL** : cône ≈ 36° / 46°, chute au-delà de ≈ 55° ; relâcher trop tard fait chuter.
  * **DIFFICILE** : cône ≈ 16° / 24°, chute au-delà de ≈ 34° ; il faut contrôler l'angle jusqu'au bout.
* **Redressement automatique :** touches relâchées + écart dans le cône = le corps se redresse dans les 0,5 dernières secondes.
* **Backseat et `↑` en fin de vol :** dans la dernière seconde, un léger « backseat » apparaît (plus fort en Difficile). **`↑` tenue** ramène l'assiette vers l'avant (≈ 90°/s) ; trop de `↑` = spatules plantées. En début de vol `↑` lance toujours le Frontflip.
* **Figure simple (appui court)** : la vitesse s'adapte au temps de vol (jusqu'à 30 % de la vitesse max) pour finir ≈ 0,17 s avant le sol, même sur un très long saut.
* **Nose butter (au sol) :** maintenir **`↑`** = poids sur les spatules, impossible de tourner tant qu'on est en butter (léger freinage, points qui montent). Depuis un butter, **Espace** au lip = *Butter Pop* sans lancer de frontflip ; relâcher `↑` puis taper une flèche au lip lance la figure voulue.
* **Rails :** plus longs (19 à 28 m), plus bas, gros tubes noirs ; accroche seulement si la trajectoire passe sur le rail (plus d'aimant à distance) ; le rail est un volume solide (choc doux = on bute, choc violent = chute) ; friction progressive sur le rail.

---

## 6. Ajouts V9 — Décors Blender (étape 2)

* **Tables à rails (Snowpark) :** de grands plateaux (35 à 50 m de long, 1,3 à 2,1 m de haut) avec 2 à 3 rails posés sur le plat (boîtes, gros tubes noirs). On monte par une rampe douce, on pop sur un rail, puis on redescend vers un **gros kicker enchaîné** juste derrière. Entre les tables, les sections rails / kicks de l'étape 1 continuent.
* **Dameuses :** modèle Blender détaillé (chenilles à crampons, lame courbe, fraise et finisseur, cabine vitrée, rampe lumineuse avec gyrophares clignotants), garées en biais au bord de la piste, inclinées suivant la pente.
* **Canons à neige :** canon à ventilateur sur mât (anneau de buses, armoire, tuyau d'eau). Le jet est un nuage dense de brume + flocons brillants qui scintillent ; **très visible la nuit** (ambiance Nocturne). Aucun coût processeur (calculé dans le shader).
* **Freeride refait :** zone skiable ±58 m (au lieu de ±38), relief organique (crêtes, ravines, replats), **vraies barres rocheuses** en bloc (rampe de neige, replat, falaise stratifiée jusqu'à 13 m, éboulis, **couloirs skiables** entre les pans), **arêtes rocheuses** à contourner, **forêts denses** avec 2–3 laies qui serpentent, rochers, souches et **arbres couchés** (à sauter avec un pop).
* **Parois = murs :** rouler dans une paroi trop raide (> 66°), un rocher, une souche, un tronc couché ou un sapin fait chuter (messages dédiés). Un pop au bord d'une barre donne le **Cliff Drop**.

---

## 7. Ajouts V9 — Équipement, sponsors, casque, masque, skis (étape 3)

* **Veste et pantalon fidèles aux photos** (menu *Personnaliser la tenue* → « Modèle (photos de référence) ») :
  * **Compétition** : veste verte, dossard rouge n° 26 devant et derrière, pantalon rouge à damier blanc, bonnet à damier ;
  * **Freestyle zip** : veste gris clair ou blanc cassé à grandes fermetures noires, pantalon noir ou blanc cassé ;
  * **Freeride blocs** : capuche et épaules charbon, corps olive, blocs moutarde, sangles et sac noir, pantalon moutarde / olive / charbon ;
  * **Yard chevrons** : doudoune blanche à dégradé de chevrons, pantalon blanc « YARD ».
  * Chaque modèle propose ses propres couleurs ; tout reste modifiable.
* **Sponsor** (STOMPED, YARD, RED BULL) : le logo choisi est posé sur la poitrine, le dos, la manche et la cuisse. Red Bull utilise le vrai logo (PNG extrait de la photo par `tools\make_logos.py`).
* **Casque Red Bull** (casque → « Red Bull ») : argent devant, bleu derrière, taureau rouge sur soleil jaune de chaque côté, aérations, texte « Red Bull » ; préréglages **YARD WHITE** et **RED BULL**.
* **Masque** plus petit et plus fin (cadre ≈ 5 cm de haut, balayage 108° au lieu de 160°, élastique mince).
* **Skis** : relevé de spatule et de talon réduit (≈ 8 cm au lieu de 13 cm sur le Park), rocker progressif, cambre plus marqué. **Flex dynamique** : plus ample à la réception d'un gros saut ; sur un rail le ski repose en son milieu (spatule et talon plongent) et vibre quand il frotte.
* **Arche gonflable Red Bull** au départ du Snowpark et du Big Air (tube bleu, logo officiel, texte sur les montants).

---

## 8. Ajouts V9 — Éclairage et affichage des figures (étape 4)

* **Lampadaires fixes** (Snowpark et Big Air) : un poteau tous les 36 m, en alternance gauche / droite, toujours à la même place (plus de poteaux qui sautent d'un côté à l'autre ni d'écarts irréguliers). Les poteaux sont réutilisés sans jamais bouger quand tu avances.
* **Heure de la journée** (bouton *Ambiance* du menu, touche **T**, bouton soleil / lune en jeu) : **JOUR** → **SOIR** → **NUIT** (fixes) → **CYCLE ACCÉLÉRÉ**. Le cycle fait une journée en 3 minutes : jour, coucher de soleil, nuit, aube. Les lampadaires, canons à neige et reflets suivent l'heure ; l'icône de l'en-tête montre un anneau qui avance avec le cycle. Le choix est mémorisé.
* **Panneau des figures** (quart supérieur droit, sous les boutons) : petit panneau en **verre dépoli gris** (le décor derrière est flouté). Il montre la figure en cours (noms enchaînés), les points, le multiplicateur ×N et les 3 dernières figures ; en rouge « COMBO PERDU » après une chute. Il disparaît quand il n'y a plus de combo.

---

## 9. Changements V10 — phase 1 (physique, figures, rails, butter, vêtements)

* **Vitesse de rotation plafonnée** : une figure ne tourne jamais plus vite que 122 % de sa vitesse normale (≈ 5,4 rad/s pour un backflip). 1, 2, 3 ou 4 appuis donnent la même vitesse ; relâcher une touche tenue ne « claque » plus la rotation (avant : jusqu'à 21 rad/s).
* **Plus de figure « pile poil » automatique** : un appui court = UNE figure à vitesse naturelle (seul le premier tour peut accélérer un peu pour finir avant le sol). Retaper la touche ajoute un tour (2 de plus au maximum) **sans** caler la vitesse sur le temps de vol : un double backflip demande un saut assez long (≈ 3,6 s) ou un appui long relâché au bon moment, sinon on sous-tourne.
* **Élan = joueur** : avant un kick, la vitesse varie de −0,7 à +1,0 m/s autour de la vitesse de conception selon ton freinage / ta position vitesse ; la longueur et le temps de vol changent (la forme des kicks n'a pas bougé).
* **Difficulté aérienne** : SIMPLE / NORMAL / DIFFICILE ne règlent plus que l'**aide au redressement** (cône 62° / 36° / 14°, force 9 / 5,5 / 2,4). Les limites de chute (62° d'inclinaison, 68° de travers) et le backseat sont identiques dans les trois modes. SIMPLE : une touche gardée s'arrête seule au dernier tour complet.
* **Réception trop violente** : au-delà de ≈ 14,6 m/s de vitesse perpendiculaire à la pente (trop haut, trop loin, sur le plat), chute « Réception trop violente » (+ 4 m/s de tolérance en poudreuse).
* **Chutes proportionnelles** : la rotation, le rebond et la projection des skis suivent la vitesse et la violence de l'impact ; à basse vitesse le corps ne bondit presque plus.
* **Amorti de réception** : plus profond (hanches −0,62 m), plus lent et avec un léger rebond.
* **Rails** : on ne pivote plus sur place. Pour changer de sens : **Espace** (petit pop au-dessus du rail), **← / →** en l'air (spin), puis tu replaques (≈ 0,5 s plus tard) ; sur le rail, ← / → ne servent plus qu'à l'équilibre.
* **Butter** : maintenir **↑** ≥ 0,18 s ; **← / →** (ou Q / D) fait pivoter à plat sur place (points « Butter 180 / 360… ») mais ne fait pas tourner la trajectoire. Un simple tap sur ↑ n'engage plus le butter (il lance un frontflip au lip). Le pop depuis un butter repart d'une pose propre (pivot, inclinaison et hauteur résorbés en douceur).
* **Vêtements** : veste et pantalon sont repoussés hors des skis (capsules) en position groupée et en grab.

---

## 10. Changements V10 — phase 2 (collisions, arbres, temps mobile)

* **Collisions solides, au sol ET en l'air** : sapins (tronc), souches, rochers (en dôme : on les saute si on est assez haut), arbres couchés, poteaux du portique de départ et pieds de l'arche Red Bull. Le test balaie le trajet entre deux images : aucune vitesse (jusqu'à 60 m/s dans le test) ne permet de traverser. Avant, seul le sol était testé.
* **Branches de sapin** (freeride) : en frôlant ou en traversant le feuillage, les branches se secouent (oscillation amortie sur ≈ 2 s) et une pluie de neige tombe (grains, mottes, brume). Un sapin ne réagit qu'une fois toutes les 1,6 s ; les branches freinent très légèrement (−3,5 % au maximum). Le tronc, lui, reste solide.
* **Temps mobile** (Ambiance → 4ᵉ option, touche T) : une journée complète dure **10 minutes** (jour 0–0,30 · soir à 0,44 · nuit 0,58–0,80 · lever à 0,92). Le soleil se déplace en continu (lever à l'est, midi haut, coucher à l'ouest), le ciel, le brouillard, la lumière, les lampadaires et les canons suivent. L'éclairage d'ambiance (reflets) n'est recalculé que par paliers et au plus toutes les 8 s pour éviter les à-coups.


---

## 11. Changements V10 — phase 3 (freeride en vraies falaises, neige uniforme, massif HD)

* **Falaises intégrées au relief** (freeride seulement) : les gros blocs isolés ont disparu. À la place, des **barres rocheuses** continues (bandes de falaise de 4 à 25 m) traversent la pente, avec épaule enneigée au-dessus, parois en colonnes irrégulières, éboulis (talus) en bas et petits rochers posés. Elles sont réparties au hasard, mais toujours avec des **couloirs** pour passer, des lignes engagées et des sauts de falaise (plus de 30 chutes de plus de 6 m mesurées en essai aléatoire).
* **Neige uniforme en freeride** : toute neige y laisse des traces nettes (poudreuse, bords de falaise, talus). Seule la **roche nue** ne se déforme pas. La neige du park n'a pas bougé (seules les lignes « poudreuse » de `snow.js` changent).
* **Montagnes HD** : les anneaux de montagnes flous sont remplacés par un massif sculpté dans Blender (`tools/build_massif.py` → `assets_v10/massif_pack.glb`) : sommets nommés et arêtes vives, limites de forêt irrégulières, parois rocheuses stratifiées, couloirs de neige, glaciers. Deux couronnes (1,25–2,3 km et 2,3–3,5 km) ; le sol du massif suit la pente pour ne jamais laisser de trou de ciel derrière.
* **Contrôles inchangés** (rien d'ajouté ici).


---

## 12. Changements V10 — phase 4 (map 4 « STEEP · 4 KM »)

* **4ᵉ piste dans le menu** (touche **M** : elle fait maintenant le tour des 4 pistes). Une descente de **4 000 m** (dénivelé ≈ 1 480 m, pentes de 10 à 56 %), **ligne d'arrivée en bas** : arche rouge « ARRIVÉE · FINISH », ligne damier. Le compteur affiche « distance / 4 000 m » ; à l'arrivée : bonus 3 000 pts + bonus de temps (jusqu'à 420 s), écran « ARRIVÉE ! » avec ton temps.
* **Un nom de secteur apparaît à l'écran** à chaque changement : DÉPART · DESCENTE LIBRE · EMBRANCHEMENT · ROAD GAP 1 · CLAIRIÈRE · KICKERS · COULOIR RAIDE · RAILS LIBRES · FORÊT · EMBRANCHEMENT 2 · ROAD GAP 2 · CLAIRIÈRE 2 · KICKERS XXL · PENTE FINALE · ROAD GAP 3 · ARRIVÉE · AIRE D'ARRIVÉE.
* **Descente organique, avec embranchements** : poudreuse, forêts, barres rocheuses (comme le freeride). Dans les 2 EMBRANCHEMENTS une **crête rocheuse** (jusqu'à 10 m) sépare un couloir gauche et un couloir droit : l'un est en forêt, l'autre mène à une **barre rocheuse** (Cliff Drop de 9 à 11 m). Les deux se rejoignent plus bas.
* **Secteurs KICKERS** (large piste damée, ±50 m) : **seulement des sauts**, plusieurs lignes côte à côte : rangées de 5 × S, 4 × M, 3 × L, puis 3 × table M et 2 × L. L'élan est tenu par les zones d'élan, comme au snowpark (géométrie des sauts inchangée).
* **Secteur RAILS LIBRES** : **seulement des rails**, 6 rangées de 4–5 rails répartis sur toute la largeur : tu choisis ta ligne librement (vitesse limitée comme dans les sections de rails du park).
* **ROAD GAPS** (×3) : une **route de montagne** (plate, taillée en travers de toute la piste, tunnel de chaque côté) passe dans le creux d'une table : tu sautes **par-dessus la route**. Tables L (route de 6,3 m), XL (11 m) puis XL ×2 juste avant l'arrivée. Si tu retombes court, tu atterris sur la route : **les voitures te renversent** (« Une voiture t'a renversé… »). Une réception réussie passe au-dessus (testé : 8 sauts sur 8).
* **Voitures** (Blender 5.3, `tools/build_cars.py`) : berline, compacte, SUV, fourgon, pick-up ; ~9 000 triangles chacun, peinture teintée au hasard, roues à jantes 5 branches, phares et feux, rétroviseurs, calandre. 4 à 6 voitures roulent dans les deux sens (9 à 16 m/s) et 2 sont garées sur la route large.
* **Contrôles inchangés.**


---

## 13. Changements V11 — étape 1.1 (vitesse réduite)

* **Nouvelle base `v11-3d`** (copie de la v10, qui reste intacte : sauvegarde `v10-3d.final-v10-1206`). Lanceur : `LANCER_STOMPED_V11.bat` (port 8773). Les modèles restent dans `assets_v10/`.
* **Vitesse au sol réduite d'environ 20 %** (plafonds debout / position vitesse, en m/s) : Snowpark 20,4 / 22,8 → **16,4 / 18,4** ; Big Air 25,8 / 28,4 → **21,0 / 23,2** ; Freeride 21,8 / 24,4 → **17,6 / 19,8** ; Steep 23,4 / 26,6 → **18,8 / 21,4**. Vitesse plancher (pente douce) : 10,2 → 8,2 (Big Air 14,5 → 12). Mesuré en jeu sur Steep : ≈ 19 m/s au lieu de ≈ 23.
* **Rails nettement plus lents** : plafond dans les sections de rails 15,5 → **11,5 m/s** ; sur un rail la vitesse reste entre 5,6 et **11,5 m/s** (avant : 9 à 23) ; à la montée sur un rail 6,8 à 11,5 (avant : 10 à 22,5) ; à la sortie d'un rail, vitesse d'envol au moins 7,5 (avant : 10,5). Le **canon** garde ses valeurs. Mesuré en jeu : ≈ 12-13 m/s sur un rail au lieu de 15-23.
* **Les sauts ne changent pas** : les zones d'élan avant chaque kicker/table tiennent toujours la vitesse de conception (13,5 à 23,5 m/s). Seule la vitesse « libre » baisse ; tous les sauts retombent (tests jumps, steep, decks OK).
* Après une réception, la vitesse plancher passe de 10,5 à 8,5 m/s.
* **Transitions de vitesse plus fluides (rails ↔ kicks)** : avant un kick, la vitesse monte **progressivement** (4,2 m/s² au plus, « juste à temps » sur les 90 derniers mètres, y compris en sortie de zone de rails) au lieu d'être rattrapée d'un coup sur la rampe. En entrant sur un rail trop vite (arrivée d'un kick), l'excès se perd en ~1,5 s au lieu d'être coupé net ; le freinage vers le plafond de la zone de rails est aussi plus doux. Mesuré (snowpark, rail → kick L) : 12,5 → 19 m/s répartis sur ≈ 13 m, sans à-coup.


---

## 14. Changements V11 — étape 1.2 (rotation automatique sur les rails)

* **Plus besoin d'Espace pour tourner sur un rail.** Sur un rail, une flèche **← / →** lance un **petit saut visuel** (≈ 30 cm) au-dessus du rail avec un pivot du skieur ; il se replaque tout seul sur le rail.
* **1 appui = 90°** (le sens de la flèche = le sens du pivot ; ex. depuis un Lipslide, → donne un 50-50 ; encore un appui, un Boardslide de l'autre côté…). **2 appuis dans le même sens pendant le saut = 360°**, 3 = 540°, 4 = 720° (maximum). Le nom du style suit la position finale : Boardslide, Lipslide, 50-50, Switch 50-50. Chaque pivot rapporte des points (« Rail Pivot 90 », « Rail Spin 360 / 540 / 720 »).
* **Verrou anti-spam** : vitesse de pivot plafonnée (≈ 690°/s) et lissée, donc aucun « snap » même en martelant la touche ; un appui de sens contraire pendant un pivot est ignoré. Une flèche déjà tenue au moment où tu arrives sur le rail ne déclenche rien.
* **Espace** sert toujours à quitter le rail (pop). **Murs (wallride)** : pas de pivot. ↑ / ↓ (press) et Q / D (équilibre) inchangés.
* Mesuré en jeu (snowpark) : 90° en ≈ 0,3 s, 360° en ≈ 0,9 s, 720° en ≈ 1,5 s ; 8 appuis en 0,4 s → un seul 720° propre.


---

## 15. Changements V11 — étape 1.3 (figures : anti-téléportation, élan conservé, frein)

* **Cause du « snap » trouvée et corrigée** : un test de spam (4 500 sauts, toutes difficultés) mesurait des rotations visibles jusqu'à **63 rad/s** (≈ 3 600°/s) : la plongée du corps (rodeo / misty / cork / bio) se changeait d'un coup, l'aide à la réception « claquait » le dernier tour, le backseat sautait. Maintenant **aucune composante ne dépasse un plafond** : plongée ≤ 11 rad/s (et moins quand le skieur tourne déjà vite), backseat ≤ 2,4 rad/s, aide à la réception ≤ 3,4 rad/s, fondu du redressement ≤ 3/s. Pire cas mesuré après correction : **11-12 rad/s** pour une figure propre à ≈ 8,5 rad/s. L'axe de plongée ne change jamais tant que la précédente n'est pas résorbée.
* **Appui simple** inchangé : une figure calibrée (backflip, 360, rodeo…), qui se pose proprement. Retaper la même touche ajoute un tour (2 de plus au maximum).
* **Appui maintenu = contrôle libre** : le skieur tourne tant que la touche est tenue. **Au relâchement la rotation garde son élan** et s'amortit progressivement (≈ 10 rad/s², environ 0,5 s) jusqu'au tour valide le plus proche : elle ne ré-accélère plus (avant : pic de 6,7 rad/s juste après le relâchement, maintenant ≤ vitesse de la figure) et ne s'arrête jamais net. S'il ne reste pas assez de temps de vol, elle finit le tour au plus vite (sans dépasser le plafond) ou revient doucement sur le tour précédent.
* **Frein** : appuyer sur la **flèche opposée** pendant une rotation (← pendant →, ↓ pendant ↑, etc. ; en fin de vol ↑ reste le redressement du backseat) fait freiner la figure (15 rad/s²) jusqu'au tour valide le plus proche, sans jamais repartir en arrière. Mesuré : arrêt en ≈ 0,65 s après un freinage à 1 s de vol, posé à 360°.
* Tests : `tests/test_tricks.mjs` n°15 (spam, vitesse angulaire réelle ≤ 13,5 rad/s) et n°16 (frein).


---

## 16. Changements V11 — étape 1.4 (réceptions fluides, déséquilibre naturel)

* **Fin de l'« aimant »** : avant, l'écart de posture à l'impact (skieur un peu penché ou de travers) était effacé en ≈ 0,3 s par un fondu qui le remettait droit « comme un piquet ». Maintenant l'écart (tangage, roulis, travers) est **conservé à l'impact** puis se résorbe par **oscillations amorties** : le buste et les skis font quelques petites corrections d'appui (≈ 1 s) avant de se stabiliser. Après une réception sur piste (kick, table, sortie de rail qui retombe au sol).
* **Un léger déséquilibre naturel même sur une réception parfaite** : un petit élan aléatoire de roulis / travers proportionnel à la violence de l'impact (≈ 4° à 13° d'oscillation au début, selon l'impact).
* **Le travers des skis fait légèrement zigzaguer la trajectoire** (≈ 0,2 rad/s au plus) : tu peux corriger avec Q / D. La limite de chute (62° / 68°) et le verdict de réception sont **inchangés** : seul ce qui se passe APRÈS la réception change.
* **Sur un rail** : la pose glisse toujours vers la position de slide en ≈ 0,3 s (inchangé) ; l'oscillation ne s'applique qu'au sol.
* Mesuré en navigateur (difficulté DIFFICILE, 40 essais aléatoires kick + rails) : 36 réceptions, 0 NaN, 0 erreur ; la rotation visible du skieur ne dépasse pas ≈ 1,2 rad/s par image-seconde au moment de l'impact.


---

## 17. Changements V11 — étape 2 (HUD des figures, refonte des knuckles)

### 2.1 — HUD des figures
* **Plus aucun texte flottant** autour du skieur ni au centre de l'écran : « STOMPED ! », « PERFECT ! », « CLEAN ! », « +1 234 », « POP ! », « PERFECT POP ! », « BOOST ! », « NOSE BUTTER ! », « CLIFF DROP ! », « KNUCKLE HUCK ! », « CANNON ! », « BONK ! », noms de rails, « n ON ! », noms de style…
* **Tout passe par le panneau en verre dépoli en haut à droite** : pendant la figure, « Figure en cours » (noms enchaînés, points, multiplicateur, 3 dernières figures). À la réception, le panneau reste ≈ 2 s en **« Combo validé »** (vert, avec « réception parfaite » ou « réception sale » le cas échéant) avec les noms et le total gagné ; en rouge « Combo perdu » après une chute. Le score général reste en haut à gauche.
* **Conservés** (ils ne sont pas sur le skieur) : le nom du secteur (Steep), « ARRIVÉE ! », « WIPEOUT ! », les astuces de début de partie, la jauge du bas (angle du skieur en l'air, style du rail). L'alerte « EN ARRIÈRE ! ↑ » (backseat) est maintenant **dans la jauge du bas**, plus au-dessus du skieur.

### 2.2 — Knuckles / tables (sans fichier .fbx de référence : aucun n'a été fourni)
* **Knuckle net** : avant, le haut de la réception s'arrondissait sur 22 % de sa longueur (3 à 10 m de « boule » molle) ; maintenant la cassure est une **courbe courte de rayon réel** (1,3 à 2,8 m selon le module S / M / L / XL) puis la pente de réception démarre juste derrière. Pour une table L, la neige est à 4,43 m de haut 2 m après le knuckle (avant : 4,50) et 3,97 m à 4 m (avant 4,21) : la réception « tombe » plus franchement. La largeur, la hauteur de table et les pentes de réception (24° à 31°) sont inchangées.
* **Poches des tables bornées** : table M 5 m, table L 11,5 m, table XL 17,5 m (les 2 premiers choix du solveur étaient 3 m et 6 m, trop courts pour la route des road gaps de Steep). Les temps de vol deviennent : TM 2,07 s, TL 2,70 s, TXL 3,13 s.
* **Les modules sont recalculés par le solveur** (`tools/build_jumps.py`, Blender 5.3) pour retomber au même endroit visé (sans pop 30 %, avec pop 52 %, parfait 66 % de la réception) ; les kicks S / M / L / XL ont aussi le knuckle net. `jumps_pack.glb` et `jumps_meta.json` sont régénérés.
* **Si tu fournis le `.fbx` de référence**, il remplacera ces proportions (le solveur sert alors à caler la vitesse d'élan et la réception sur ton modèle).


---

## 18. Changements V11 — étape 3 (map 4 « SLOPESTYLE CUP », style Cork 7)

* **La 4ᵉ piste du menu est refaite** : « SLOPESTYLE CUP » remplace la descente libre « Steep 4 km ». Une vraie piste de slopestyle : **damée, plus étroite** (terrain ±17,6 m, clôtures à ±19,8 m, contre ±21,4 / ±23,4 m au snowpark), **fluide** (pente régulière de 27 %, jamais de nature ni d'arbre) et **symétrique**. ≈ 1 436 m jusqu'à l'**arche d'arrivée** (« ARRIVÉE · FINISH », bonus 2 000 pts + bonus de temps, jusqu'à 200 s). Le compteur affiche « distance / 1 436 m » et le nom de la section apparaît à chaque changement. L'ancienne Steep reste dans le code, hors menu (`?map=4`), pour réemploi.
* **11 sections** : RAILS · ENTRÉE → TABLES JUMELÉES · GROS À GAUCHE → KICKER → RAIL · S → RAILS · TECHNIQUE → TABLES JUMELÉES · GROS À DROITE → TABLE À RAILS (table 3 rails + table L) → KICKER → RAIL · M → RAILS · FINALE → GROS KICKS JUMELÉS → FINALE XL (table XL) → ARRIVÉE.
* **Tables jumelées** : un **petit kicker à droite** et un **gros kicker à gauche**, côte à côte, avec le **même knuckle** (même abscisse) ; le suivant est inversé (gros à droite) puis le troisième ensemble repasse gros à gauche : l'ensemble alterne et reste symétrique. Chaque ligne a sa propre **zone d'élan** : tu arrives à la vitesse prévue pour le kicker de TA ligne (nouveauté : les zones d'élan peuvent ne concerner qu'une ligne, `xLo / xHi`).
* **Kicker → rail** : un petit kicker (S ou M) mène directement à un **rail posé sur sa réception, juste après le knuckle** (tube fat, box kink, tube XL, rail fin « down »). Le rail suit la surface de la réception (physique et rendu, pieds compris). Mesuré : les 8 essais (avec et sans pop, sur les 4 lignes) accrochent le rail.
* **Sections rails** : trois rangées de rails **symétriques** (la même chose à gauche et à droite du centre) qui mélangent **très gros rails** (box plate, tube XL, tube fat, box step, box kink : largeur 0,3 à 0,6 m) et **rails fins et longs** (round down, flat down, rainbow, square kink, double kink : 21 à 24 m, largeur 0,07 à 0,09 m).
* **Vitesse** : mêmes réglages que le snowpark ; les rails restent à 9,8 m/s au plus (V11), les kickers gardent leur vitesse d'élan.
* Tests : `tests/test_slope.mjs` (plan, symétrie, knuckles alignés, kicker → rail, réception de chaque saut avec la zone d'élan de sa ligne). Aperçu en navigateur : tables jumelées, rail sur une réception et arche d'arrivée vérifiés à l'image ; 17 000 images de tirs aléatoires sans erreur.


---

## 19. Changements V11 — étape 4 (map « FALAISE EXTRÊME » + voile de speed riding)

### 4.1 — Map 5 du menu : FALAISE EXTRÊME (≈ 3 210 m, ≈ 1 500 m de dénivelé)
* **Freeride engagé** : poudreuse, pente de 22 % au départ puis 52 à **82 %** dans les couloirs, 13 secteurs : CRÊTE DE DÉPART → GRANDE FACE (barres procédurales jusqu'à ≈ 27 m) → COULOIR (encaissé entre deux crêtes rocheuses) → REPLAT → BARRE ROCHEUSE · 1 → BANC D'ATTERRISSAGE · 1 → FACE EN LAMES → COULOIR ÉTROIT → BARRE ROCHEUSE · 2 → BANC D'ATTERRISSAGE · 2 → GRANDE FALAISE → ARRIVÉE → aire d'arrivée. Arche d'arrivée à 3 210 m (bonus 3 500 pts + temps), compteur « distance / 3 210 m ».
* **Barres rocheuses** mesurées sur le relief : 19 m (barre 1, côté droit), 26 m (barre 2, côté gauche), **37 m** (grande falaise, des deux côtés ; seul le couloir central reste skiable). Chaque barre a toujours une **ligne skiable à côté** (testé) ; on peut aussi sauter : jusqu'à ≈ 16 m de chute on survit dans la poudreuse, au-delà il faut la **voile**.
* **Bancs d'atterrissage** (pente 10 à 12 %) juste après chaque barre, avec des forêts de chaque côté.
* **Envol de falaise corrigé** : en bord de paroi le skieur gardait la direction de la paroi et tombait collé à elle ; il part maintenant dans la direction de la pente d'approche (vaut aussi pour le freeride).
* L'ancienne « Steep 4 km » reste dans le code, hors menu (`?map=4`).

### 4.2 — Voile de speed riding (v1)
* **Ouvrir / fermer la voile** : **L** ou **Entrée**, en l'air (utilisable partout, pensée pour la piste 5). Impossible pendant une figure en cours ou si tu es trop de travers (> 38°). Avec la voile : **← / →** virer (jusqu'à ≈ 30° d'inclinaison), **↑** accélérateur (22,5 m/s, descend plus vite), **↓** freins (12 m/s, plane plus longtemps), neutre ≈ 17,5 m/s (63 km/h). Fermer la voile en vol = chute libre.
* **Physique** (`js/wing.js`, arcade) : finesse 3,2 neutre, 2,4 accélérateur, 3,8 freins ; l'aile se gonfle en 0,9 s (on chute encore un peu, puis la vitesse se raccorde en ≈ 1 s) ; un virage serré coûte de la hauteur ; **arrondi automatique** sous 5 m : la chute et la vitesse diminuent juste avant le toucher des skis. La voile se plie toute seule à l'atterrissage (impact tolérant : jusqu'à ≈ 17,6 m/s de vitesse normale, comme en poudreuse).
* **Points** : « Speed Riding » (+160, +80/s de vol, + bonus au toucher), validés à la réception dans le panneau. Pas de figures sous voile. Contre un sapin : chute.
* **Modèle Blender 5.3** (`tools/build_wing.py` → `assets_v10/wing_pack.glb`, ≈ 8 600 triangles) : aile de 5,4 m × 2,4 m, voûte, caissons gonflés, panneaux orange et blanc, intrados gris ; sellette (ceinture, cuissardes, bretelles, dosseret, élévateurs orange, mousquetons) ; 14 suspentes calculées à chaque image entre l'aile et les élévateurs. Pose du skieur : mains en l'air sur les élévateurs. Aperçus : `NOTES/archives/apercus-wing/`.
* **Jauge du bas** pendant le vol : vitesse, hauteur au-dessus du sol, réglage (VOL NORMAL / ACCÉLÉRATEUR / FREINS) et curseur.
* Mesuré (Node, `tests/test_cliff.mjs`) : depuis les 4 lèvres, voile neutre ou accélérée, le skieur se pose sur un banc d'atterrissage (toucher 1,3 à 5,8 m/s) ; freins à fond : il peut planer longtemps (à toi de choisir). Navigateur : vol, virage, accélération, atterrissage et arrivée vérifiés ; 24 parcours aléatoires (19 844 images, 11 vols sous voile) sans erreur.
* **Limites de la v1** : décollage depuis le sol (aile gonflée au sol) absent ; l'aile ne heurte rien (seul le corps touche les arbres) ; pas de vent ni de thermiques ; pas de sons dédiés.

* **Mise à jour (retour de Nîls) — la voile est directement sur le skieur dans la piste 5** : dès le départ la voile est **gonflée au-dessus de lui, reliée par ses suspentes à la sellette**, et elle suit son cap, la pente et ses virages (lissée, sans à-coup). **Elle s'ouvre toute seule en vol** dès qu'il est à plus de 3,5 m du sol, plus de 0,3 s après le décollage et sans figure en cours (typiquement un saut de falaise) ; plus besoin d'appuyer sur L. **L / Entrée** la coupe (chute libre, jusqu'à l'atterrissage) puis la rouvre. À l'atterrissage elle reste sur son dos, repliée en position « au-dessus de la tête ». Sur les autres pistes elle n'apparaît pas (L l'ouvre toujours en l'air). Vérifié : voile visible au sol, ouverture automatique à la barre 1, atterrissage sur le banc, coupure avec L, 20 parcours aléatoires (≈ 36 000 images) sans erreur.

---

## 20. Changements V12 — étape 1 (Speedriding Draco + Physique aérodynamique + Map LiDAR Chamonix)

* **Nouvelle base `v12-3d`** (`LANCER_STOMPED_V12.bat`, port local `8774`). La `v11-3d` reste 100 % intacte (sauvegarde `NOTES/archives/sauvegardes-avant/v11-3d.final-v11-1206`).
* **1.1 Voile & Sellette Draco** (`tools/build_wing.py` → `assets_v10/wing_canopy.glb` 27 Ko, `wing_harness.glb` 47 Ko, `wing_pack.glb` 74 Ko, compression binaire `KHR_draco_mesh_compression` décodée par `DRACOLoader`) :
  * **Voile 18 caissons shark-nose** (5,6 m × 2,35 m, ≈ 10,5 m²) : vraies bouches d'entrée d'air ouvertes en 3D avec fond interne sombre, cloisons de caissons, mini-ribs au bord de fuite, stabilos/winglets, 36 pattes d'attache et **suspentage ramifié complet** (60 brins sur 3 étages : galerie haute → fourches → élévateurs A/B/C + pattes d'oie de frein reliées aux poignées).
  * **Sellette split-legs détaillée** : cuissardes indépendantes moussées, coque dorsale airbag multi-panneaux, ceinture à boucle alu Cobra, bretelles néoprène, mousquetons anodisés, élévateurs 3 branches A/B/C avec trims, maillons inox et poignées de frein qui suivent les mains du skieur.
* **1.2 Physique aérodynamique** (`js/wing.js`, gravité `G_AIR = 9.81` et contrôles inchangés) :
  * Polaire parabolique réelle ($C_D = C_{D0} + k_i C_L^2$) : finesse 3,16 à trim (17,9 m/s), 2,46 accélérateur (22,1 m/s), 3,73 aux freins (12,7 m/s).
  * Pendule amorti en **tangage et roulis** : **ressource** franche au tirage des freins (cabré pendulaire, pic > 2,4 G convertissant la vitesse en portance), **abattée** en piqué au relâchement / accélérateur et en virage incliné (jusqu'à 45°), effet de sol et arrondi progressif sous 5,2 m.
* **1.3 Map 5 « CHAMONIX · SPEEDRIDING »** (`tools/fetch_chamonix_lidar.py` → `chamonix_lidar.bin` 961 Ko + `chamonix_meta.json`) :
  * Données réelles **IGN Géoplateforme LiDAR HD MNT** (`IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93` + patch micro-relief UHD **20 cm** sur La Para) : descente de **3 360 m** depuis le **Glacier des Pélerins / Plan de l'Aiguille (2 629 m NGF)** jusqu'à la **Vallée de Chamonix — Les Pélerins** (dénivelé 1 316 m, flancs ±600 m), 3 grandes barres de lancement (26 à 33 m) avec couloir skiable latéral et bancs d'atterrissage.
