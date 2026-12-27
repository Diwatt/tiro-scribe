# DESIGN.md : aligner l'app sur la maquette V1

Document de passation pour l'agent qui fait les corrections. État du code : branche `perf/llm-execute-async`, commit `113f1b8e` plus les modifications non committées, le 27/12/2026.

**Priorité : la partie 2.** Quatre écrans sont dessinés et déjà codés, mais aucune route ne les ouvre. Un cinquième est dessiné et n'a pas de code.

- Partie 1 : le branchement de **tous** les écrans, un par un.
- Partie 2 : les écrans à brancher.
- Partie 3 : les corrections des écrans déjà branchés.

Les trois défauts les plus graves des écrans déjà en place : les repères de temps du transcript n'arrivent jamais, une séance sans sujet devient inaccessible, et tous les sujets portent le même nom sur l'accueil et la séance (3.1).

## 0. À lire avant de commencer

### La source de vérité

- Canvas : [Tiro Scribe — design V1](https://claude.ai/artifact/UgcLhgJ9aMoScgJqbnnj97), page **« Actuel — état de l'app »**.
- La page « Legacy » et la rangée « Après la V1 » (`SubjectInsights`, `SubjectAsk`, `SessionMetric`) sont **hors périmètre**. N'y prenez rien.
- Si vous n'avez pas accès au canvas, ce document suffit pour la partie 2 : textes, tailles et couleurs y sont recopiés.
- Les noms (« Sujet Lotus »), dates et chiffres des maquettes sont des exemples. Ne les écrivez pas en dur.

### Les limites du travail

- **Ne pas modifier `src/Pipeline/`** pour ces corrections. Quand un écran a besoin d'une donnée absente, le document le dit et propose un affichage sans elle.
- **Aucune commande sans effet.** Un bouton, un interrupteur ou une promesse n'apparaît que s'il fonctionne. Sinon on le masque.
- Pas d'Incognito, pas de sauvegarde serveur, pas de compte en ligne.
- Le rouge est réservé à l'enregistrement.
- `AGENTS.md` s'applique : tests, `Localization/`, `pnpm run naming:check`, et aucun commit sans accord explicite.

### Jetons à utiliser

| Rôle | Valeur | Jeton |
|---|---|---|
| Fond de page | `#FBFAF8` | `PaperInk.PAPER` |
| Carte, feuille | `#FFFFFF` | `PaperInk.CARD` |
| Filet | `#ECE9E5` | `PaperInk.LINE` |
| Bouton principal, texte fort | `#2E3236` | `PaperInk.INK` |
| Texte / texte secondaire | `#2B2E32` / `#62676C` | `TEXT` / `TEXT_MUTED` |
| Terminé, avancement | `#3F7A69` | `PaperInk.PROGRESS` |
| À confirmer, changement | `#A8841F` / `#6B5013` | `OCHRE` / `OCHRE_INK` |
| Enregistrement seulement | `#D93A2B` | `PaperInk.RECORD` |
| Voile derrière une feuille | `rgba(20,18,16,0.42)` | `PaperInk.SCRIM` |

Police : IBM Plex Sans, et Plex Mono pour les chiffres (`fontVariant: ['tabular-nums']`), toujours par le `Text` du Kit. Rayons : carte 20, feuille 34, segment 12. Marge latérale : 16 sur une page, 20 dans une feuille. Zone tactile : 44 au minimum.

Un sujet garde la même couleur partout (`SubjectColor.of(nom)`), à condition que tous les écrans lui passent le même nom (voir 3.1).

## 1. Branchement de tous les écrans

### 1.1 Écrans ouverts par une route

« Branché » veut dire : une route l'ouvre, on y arrive depuis l'app et il reçoit ses données.

| Écran | Route | Verdict | Ce qui manque |
|---|---|---|---|
| Lancement | `app/index.tsx` | Branché | rien ; la barre de progression reste masquée |
| Bienvenue | `app/onboarding.tsx` | Branché | « J'ai un kit de récupération » (maquette) : la restauration n'est pas branchée, ne pas l'afficher |
| Compte, Voix, Kit de récupération | `app/onboarding.tsx` | Branché | rien de bloquant ; pas de retour de Compte vers Bienvenue |
| Déverrouillage | `app/unlock.tsx` | Branché | présentation différente (3.5) |
| Coffre à réinitialiser | `app/recovery.tsx` | Branché | aucune maquette dans « Actuel » |
| Appareil incompatible | `app/incompatible.tsx` | Partiel | critères du téléphone (3.5) |
| Accueil | `app/main/(tabs)/index.tsx` | Partiel | nom du sujet, liste à jour après une séance (3.1) |
| Enregistrement | `app/main/recording.tsx` | Branché | message si le micro est refusé (2.1) |
| Séance enregistrée | `app/main/encounter-saved.tsx` | Branché | durée estimée jamais fournie ; un texte sans durée la remplace |
| À transcrire | `app/main/queue.tsx` | Partiel | temps restant, « Reprendre », ouverture d'une séance (2.3) |
| Séance : Transcription | `app/main/encounter/[id].tsx` | **Partiel** | repères de temps, nom du sujet, Rechercher, Exporter |
| Séance : Voix | idem | Partiel | dernières séances en courbe, moments de la séance (3.3) |
| Séance : Résumé | idem | Branché | présentation (3.1) |
| Sujets | `app/main/(tabs)/patients.tsx` | Partiel | « Trier », étiquette « Nouvelle voix » |
| Fiche sujet | `app/main/patient/[id].tsx` | Partiel | mini-résumé, « … », chargement et erreur |
| Réglages | `app/main/(tabs)/settings.tsx` | Partiel | valeur de « Traitement » ; « À propos » n'ouvre rien |
| Profil | `app/main/settings-profile.tsx` | Partiel | « Modifier » la langue |
| Sécurité | `app/main/settings-security.tsx` | **Partiel** | seule la biométrie fonctionne |
| Stockage | `app/main/settings-storage.tsx` | Partiel | noms et tailles des modèles, rangée Langue |
| Traitement | `app/main/settings-processing.tsx` | Branché | rien |
| Réglages › Voix | `app/main/settings-voice.tsx` | Branché | barre de progression fausse (3.4) ; aucune maquette |

### 1.2 Écrans codés qu'aucune route n'ouvre

`PreEncounterSheet`, `AnalysisScreen`, `ExportSheet`, `ModelsStepScreen` : partie 2. `UnlockScreen` et `IncompatibleScreen` : doublons, voir 3.5.

### 1.3 Les écrans à brancher

| Écran | Maquette | Code | Ce qui manque | Livrable sans toucher au pipeline |
|---|---|---|---|---|
| Avant la séance | `design/PreSession` | `Encounter/Recording/PreEncounterSheet.tsx` | route, état, choix du sujet | Oui, sans « Ne pas déranger » ni « Micro calme » |
| Export | `v1/Export` | `Encounter/Detail/ExportSheet.tsx` | route, état, création du fichier | Oui, sans masquage des noms |
| Suivi de l'analyse | `v1/Analysis` | `Encounter/Detail/AnalysisScreen.tsx` | route, état, points d'entrée | Oui pour le suivi ; la confirmation demande une décision |
| Modèles | `v1/Models` | `Start/ModelsStepScreen.tsx` | route, état, liste des modèles | Oui |
| Sa voix au fil des séances | `prosody/CSubjectVoice` | aucun | composant, route, historique | Non |

Les chemins de code sont relatifs à `src/Screen/`. Les quatre composants ne reçoivent que des propriétés : le travail consiste à créer un `State`, une route dans `app/main/` et les points d'entrée.

**Ordre conseillé :** Export en texte, Avant la séance, Modèles, Suivi de l'analyse (lecture seule), Export en PDF, confirmation du sujet, puis Sa voix au fil des séances.

## 2. Écrans dessinés, pas encore branchés

### 2.1 Avant la séance

**But.** Dire avec qui on enregistre et vérifier que le téléphone est prêt. Aujourd'hui, « Démarrer une séance » lance la capture directement : `src/Screen/HomeScreen.tsx` appelle `homeState.navigateToRecording(true)`.

**Contenu, de haut en bas**

1. Poignée, titre « Prêt à enregistrer » (26, gras), bouton rond « Fermer ».
2. « Avec qui ? », segment à deux choix : « Reconnaître à la voix » et « Choisir le sujet ».
3. Selon le choix :
   - **à la voix** : une phrase d'explication ;
   - **sujet choisi** : carte `PAPER`, filet, rayon 18, avec l'avatar de 36, le nom, « Dernière séance il y a 6 mois · 5 séances », le lien « Changer », puis, sous un filet, « **La dernière fois :** … ».
4. Pastilles de vérification : « Micro calme », « Batterie 64 % », « 41 Go libres ».
5. Interrupteur « Ne pas déranger », « Coupe appels et notifications ».
6. Bouton « Démarrer l'enregistrement », hauteur 60, avec un point rouge de 14 devant le texte.
7. « Posez le téléphone entre vous deux. Chiffré, rien ne sort. »

**Branchement**

- Route `app/main/pre-encounter.tsx`, déclarée dans `app/main/_layout.tsx` en `presentation: 'transparentModal'`. Le composant dessine déjà le voile et la feuille.
- `onRecord` de l'accueil ouvre cette route.
- `onStart` fait un `replace` vers `/main/recording?autoStart=true`, avec `&patientId=…` si un sujet est choisi. Avec un `replace`, fermer l'enregistrement ne ramène pas sur la feuille.
- Nouveau `PreEncounterState` : mode, sujet choisi, vérifications.

**Données**

| Élément | État | Source ou solution |
|---|---|---|
| Liste des sujets | existe | `PatientListState.patients` |
| « La dernière fois » | existe, à lire | `EncounterRepository.findByPatient` puis `findEncounterSummary`. Afficher seulement si `isComplete` ; prendre le premier paragraphe, sur 3 lignes |
| Espace libre | existe | `HomeState.availableDiskBytes`, `EncounterScreenDisplay.getFreeSpaceOf` |
| Batterie | existe | `SystemDeviceStateReader.read().batteryLevel`, entre 0 et 1, ou `null` : dans ce cas, pas de pastille |
| Lier la séance au sujet | à ajouter hors pipeline | `EncounterRecorder.start()` ne prend aucun sujet. Lui passer `patientId` et appeler `encounter.setPatientId()` avant `persist`. `PatientMatcher` respecte déjà un sujet attribué |
| « Micro calme » | n'existe pas | Ne pas l'afficher. `MicrophoneRouteReader` peut servir plus tard à signaler un micro Bluetooth |
| « Ne pas déranger » | n'existe pas | Masquer la ligne : rendre `isDoNotDisturb` et son rappel facultatifs, ligne absente sans rappel |
| Sélecteur de sujet | **pas dessiné** | Proposition : dans la même feuille, `SearchField` puis `GroupedList` avec les rangées de `PatientListScreen`. À faire valider avant de coder |

**À corriger dans le composant**

- Ajouter le point rouge avec la propriété `leading` de `PillButton`.
- Pastilles : texte 13, marges 6/10, rayon 14, icône à 6 du texte. `Tag` est aujourd'hui en 12, 3/8, rayon 8. Il sert ailleurs : ajouter une taille plutôt que changer la valeur commune.
- Carte du sujet : filet `LINE` et 8 de marge au-dessus de « La dernière fois ».
- Un appui sur le voile doit fermer la feuille. Le fond est une simple `View`.
- « Choisir le sujet » sans sujet sélectionné affiche aujourd'hui la phrase de la reconnaissance à la voix. Ouvrir directement le sélecteur.

**Texte à changer.** `preEncounter.autoHint` promet « Vous confirmerez s'il s'agit d'une nouvelle voix ». Aucune confirmation n'existe : `PatientMatcher` crée le sujet tout seul. Tant que 2.3 B n'est pas livré, écrire : « Tiro reconnaîtra le sujet pendant l'analyse. Une nouvelle voix crée un nouveau sujet. »

**États**

- Aucun sujet en base : masquer le segment, garder la phrase.
- Espace ou batterie illisible : pas de pastille. Ne jamais cocher une vérification non faite.
- Modèles en cours de téléchargement : voir 2.4.
- Micro refusé : `AudioRecording.start()` journalise l'erreur sans la remonter, l'écran d'enregistrement s'ouvre donc sans capture. Afficher un message et un lien vers les réglages du téléphone.

**Terminé quand**

- [ ] « Démarrer une séance » ouvre la feuille ; aucune capture ne démarre avant le bouton.
- [ ] Une séance lancée avec un sujet choisi porte son `patientId` dès sa création, et l'analyse ne le change pas.
- [ ] « Fermer », l'appui sur le voile et le retour Android ferment la feuille sans enregistrer.
- [ ] Aucune pastille et aucun interrupteur sans donnée réelle.

### 2.2 Export

**But.** Sortir une séance en fichier. Le bouton Partager est visible dans `EncounterScreen`, mais `app/main/encounter/[id].tsx` ne passe pas `onExport` : il ne fait rien.

**Contenu, de haut en bas**

1. « Exporter la séance » (24, gras), bouton « Fermer ».
2. Segment « PDF » / « Texte ».
3. Groupe `PAPER`, rayon 18, trois **cases à cocher** de 22, vertes une fois cochées, en rangées de 52 : « Transcript complet » (cochée), « Mini-résumé » (cochée), « Métadonnées (modèle, durée) » (non cochée).
4. Interrupteur « Masquer les noms propres », « Personnes et lieux remplacés par [NOM], [LIEU] ».
5. Bouton « Partager… » avec icône, hauteur 56.
6. « Le fichier est créé sur l'appareil, puis remis à l'app de votre choix. »

**Branchement**

- Route `app/main/encounter-export/[id].tsx` en `transparentModal`, ouverte par `onExport`.
- Nouveau `EncounterExportState` : format, cases, création en cours, erreur.
- Nouvelle capacité `EncounterDocumentExporter`, qui lit la séance, écrit le fichier et ouvre le partage. Modèle à suivre : `src/Security/RecoveryKitExporter.ts` (`expo-print` et `expo-sharing`, déjà installés).
- **Ne pas réutiliser** `src/DevConsole/Export/EncounterExport.ts`. C'est un outil de mise au point qui produit du JSON avec des données internes.

**Données**

| Élément | État | Source ou solution |
|---|---|---|
| Transcript | existe | `EncounterScreenDisplay.getLinesOf(speechTurns)` : voix, heure, texte |
| Mini-résumé | existe | `findEncounterSummary`. Case désactivée s'il est absent ou incomplet |
| Durée, date | existe | `Encounter.getTotalDuration()`, `getCreatedAt()` |
| Nom du modèle utilisé | existe | `Transcription.getModelName()` et `getModelVersion()`. Vide sur une ancienne séance : ne pas écrire la ligne |
| Masquage des noms | n'existe pas | **Masquer l'interrupteur.** Un masquage incomplet ferait croire que le document est anonyme |

**À corriger dans le composant**

- Remplacer les trois `SwitchRow` par des cases à cocher. Le Kit n'en a pas : créer `Kit/CheckRow.tsx`. `Components/Form/Checkbox.tsx` suit un autre thème.
- Remplacer « Notes de séance » (`hasNotes`, `onNotesChange`, `exportSheet.notes`) par les métadonnées. Les notes n'existent pas dans l'app.
- Un appui sur le voile ferme la feuille.

**Confidentialité.** Le fichier exporté est en clair. Le créer dans le cache, l'effacer après le partage ou l'annulation, et effacer les restes au démarrage. Aucun contenu ni nom de fichier parlant dans les journaux ; nom proposé : `seance-AAAA-MM-JJ`.

**États**

- Rien de coché : « Partager… » désactivé.
- Création en cours : bouton occupé, pas de double appui.
- Échec ou partage indisponible : `Notice` dans la feuille, choix conservés.
- Séance pas encore transcrite : icône Partager masquée dans l'en-tête.

**Terminé quand**

- [ ] Texte et PDF s'ouvrent dans une autre app avec exactement les parties cochées.
- [ ] Le fichier temporaire n'existe plus après le partage, l'annulation ou une erreur.
- [ ] Le bouton Partager de la séance n'est jamais sans effet.

### 2.3 Suivi de l'analyse

**But.** Montrer où en est une séance et, plus tard, demander à qui appartient une voix inconnue.

**Contenu, de haut en bas**

1. Retour, « Suivi de l'analyse » (28, gras), date et durée.
2. Carte d'étapes : rangées de 52, point de 22, titre 15 demi-gras, détail 13. Point **vert avec coche** = fait ; **ocre avec « ? »** = réponse attendue ; **contour gris** = à venir ; **contour vert** = en cours (présent dans le code, pas dans la maquette, à garder).
3. Carte bordée d'ocre (2) si une réponse est attendue : « Cette voix ne correspond à aucun sujet », « La plus proche est celle du Sujet Saule, sans certitude. Qui est-ce ? », puis « Nouveau sujet », « C'est Saule » et « Autre sujet… ».
4. « La reconnaissance compare l'empreinte vocale, jamais le contenu. Vous pourrez corriger plus tard depuis la séance. »

#### A. Le suivi, en lecture seule (à livrer d'abord)

**Points d'entrée.** La maquette n'en montre pas. Proposition : un appui sur une séance dans « À transcrire », et un appui sur une séance non terminée depuis l'accueil. Une fois l'analyse finie, on ouvre la séance normalement.

**Branchement.** Route `app/main/analysis/[id].tsx` et nouveau `EncounterAnalysisState`, qui lit `QueueItemRepository.findByEncounter` et se rafraîchit sur `PipelineLifecycle.onProcessingFinished`, comme `EncounterScreenState`. L'avancement en direct de la séance en cours est dans `QueueState.snapshot$`.

**Étapes à afficher.** La maquette en montre six, dont une qui n'existe pas dans le traitement. Garder les noms de l'écran « À transcrire » :

| Étape | Source | Détail à afficher |
|---|---|---|
| Voix | groupe « voix » de `QueueDisplay.STAGE_STEPS` | aucun |
| Texte | `StepKey.Asr` | aucun |
| Locuteurs | `StepKey.SpeakerAttribution` | « Vous et une autre voix », seulement si deux voix sont trouvées |
| Audio détruit | règle de `StepGraph.isAudioConsumed` | « Plus aucune trace sonore de la séance » |
| Sujet reconnu | `encounter.getPatientId()` | pseudonyme du sujet |
| Mini-résumé | `StepKey.EncounterSummary` | « À la demande, depuis la séance » si aucun n'est demandé |

- Supprimer « Déchiffrement ». Ne pas afficher « Parakeet v3 » ni « traitées en 6 min ».
- **Attention à « Audio détruit ».** `isAudioConsumed` dit que l'audio n'est plus utile, pas que le fichier est effacé : un échec d'effacement est seulement journalisé. Vérifier que le fichier n'existe plus avant d'afficher la coche.
- La construction des étapes est privée dans `QueueDisplay` : l'extraire pour que les deux écrans partagent la même règle.

#### B. La confirmation du sujet (décision nécessaire)

**Aujourd'hui.** `PatientMatcher` rattache la voix à un sujet connu si la ressemblance atteint 0,96. Sinon il crée un sujet sans rien demander. `EncounterRepository.attachPatient` refuse ensuite de changer le sujet. La carte n'apparaît donc jamais, et la correction promise en bas d'écran est impossible.

**Proposition, sans modifier le pipeline.** Laisser la création automatique et demander confirmation après :

1. Ajouter au sujet une marque « confirmé », enregistrée en base.
2. Un sujet non confirmé qui n'a qu'une séance est à confirmer : point ocre ici, étiquette ocre « Nouvelle voix à confirmer » dans Sujets (`PatientStatus.NewVoice` existe mais n'est jamais attribué, et son texte manque dans `patientList`).
3. « Nouveau sujet » marque le sujet comme confirmé.
4. « C'est Saule » ou « Autre sujet… » déplace la séance vers ce sujet et supprime le sujet provisoire devenu vide. Il faut une méthode de réattribution dans `EncounterRepository`, en une seule transaction.
5. Le sujet le plus proche se calcule sur les empreintes déjà en base, en excluant le sujet provisoire.

**À corriger dans le composant pour B**

- La carte n'apparaît que si `closestPatient` est fourni. Prévoir le cas sans voix proche : « Qui est-ce ? », puis « Nouveau sujet » et « Choisir un sujet… ».
- Corps de la carte en 14/20 et non 13.
- Premier sujet de l'app : ne rien demander.

**Terminé quand**

- [ ] A : l'écran suit une vraie séance de l'attente à la fin, sans le rouvrir.
- [ ] A : échec, pause et attente de charge s'expliquent avec les mots de `QueueStatus`.
- [ ] B : après « C'est Saule », la séance est chez Saule, le sujet provisoire a disparu, et les rangs sont justes.
- [ ] Tant que B n'est pas livré, ni la carte ni la phrase « Vous pourrez corriger plus tard » ne sont affichées.

### 2.4 Modèles

**But.** Montrer ce qui se télécharge, modèle par modèle.

**Décision à prendre.** La maquette en fait l'étape 4 de l'installation. L'app télécharge depuis l'accueil et l'installation compte 3 étapes. **Recommandation :** garder 3 étapes et en faire une page ouverte depuis l'accueil. Le téléchargement continue en arrière-plan, inutile de bloquer l'arrivée dans l'app. Un ancien audit (branche `wip/parallel-17`) proposait de supprimer ce composant : ne pas le faire avant cette décision.

**Contenu, adapté à cette recommandation**

1. Retour, « Installation des modèles » (30, gras), « Une seule fois, en Wi-Fi. Ensuite Tiro fonctionne sans connexion. »
2. Carte de rangées : nom 16 demi-gras, rôle 13, état à droite (« Prêt » vert, « 58 % », « En attente » gris), barre de 4 en dessous.
3. Ligne Wi-Fi : « En Wi-Fi · 412 Mo sur 680 Mo ».
4. Retirer « Étape 4 », la barre d'étapes et « Entrer dans Tiro ».

**Branchement.** Route `app/main/models.tsx`. Point d'entrée : un appui sur `DownloadPanel` à l'accueil. Renommer le composant `ModelsScreen`, dans un dossier autre que `Start/`, avec `ScreenFrame` et `NavigationBar` à la place d'`OnboardingStepFrame`.

**Données**

| Rangée | Capacités (`Installer.CAPABILITIES`) |
|---|---|
| Détection de la voix | `vad`, `pitch` |
| Reconnaissance des voix | `speaker_id` |
| Transcription | `asr` |
| Mini-résumé | `llm` |

- `ModelDownloadProgress` contient déjà tous les téléchargements, mais n'expose que celui en cours. Exposer la liste en lecture seule.
- **Piège d'échelle :** `progress$` va de 0 à 100, alors que `ModelDownload.create` et `ProgressBar` attendent 0 à 1. Diviser par 100.
- Tailles : somme des `sizeBytes` du catalogue. Ne pas écrire de taille en dur ; la maquette contient encore « [TAILLE À CONFIRMER] ».
- Nom du réseau et temps restant ne sont pas disponibles : ne pas les afficher.
- Ces lignes peuvent aussi remplir Réglages › Stockage, vides aujourd'hui (3.4).

**Contradiction à lever.** Le texte dit « Vous pouvez déjà enregistrer ». Or `HomeScreen` passe `isRecordDisabled={isDownloading}`. Recommandation : autoriser l'enregistrement, après avoir vérifié sur téléphone qu'une capture sans modèle installé est bien transcrite ensuite. Sinon, retirer la phrase.

**États.** En attente, en cours, prêt, plus deux que le composant n'a pas : échec avec « Réessayer », et réseau refusé, qui renvoie vers `WifiRequiredModal`.

**Terminé quand**

- [ ] Les quatre rangées avancent avec les vrais téléchargements et survivent à une fermeture de la page.
- [ ] Couper le réseau montre un état clair et la reprise fonctionne.
- [ ] Le texte sur l'enregistrement dit vrai.

### 2.5 Sa voix au fil des séances

**But.** L'évolution de la voix d'un sujet, sans interprétation. Aucun composant, aucune route. **À faire en dernier** : les données ne sont pas prêtes.

**Contenu, de haut en bas**

1. Retour vers le sujet, titre (26, gras), « 14 séances · depuis le 2 sept. »
2. Carte de tête, rayon 22 : « Ces dernières semaines », une phrase de 19/26 demi-gras, une phrase de contexte 14/20.
3. « Séance par séance » : un point de 14 par séance sur un filet. Gris `#C9CCCF` = comme d'habitude ; ocre `#A8841F` = quelque chose change ; contour gris pointillé = mal enregistrée. Première et dernière dates dessous, puis la légende.
4. « Par aspect de la voix » : quatre rangées de 66 (Hauteur de voix, Pauses et débit, Volume, Échanges) avec nom, état, chiffre « 154 → 186 Hz » si changement, petite courbe de 120 × 34 sur une bande grise, chevron vers le détail.
5. « La bande grise montre son habitude. Les séances mal enregistrées ne comptent pas. »

**Points d'entrée.** Un lien en bas de l'onglet Voix (la maquette `CSummary` le montre) et une rangée dans la fiche sujet.

**Ce qui manque**

- `PatientHabitHistoryLoader` compare **une** séance à son passé et ne rend que les séances comparables. Il faut, par sujet, la série complète : date, valeur, bande d'habitude, et raison d'exclusion.
- C'est le point 2 de [prosody-missing.md](prosody-missing.md), qui sert aussi à « Ses dernières séances » (3.3).
- Ce travail est dans `src/Pipeline/Prosody/` : il lui faut son propre accord.

**En attendant :** aucun lien ni bouton vers cet écran.

## 3. Écrans déjà branchés : écarts

**P1** = faux, trompeur ou sans effet. **P2** = visible. **P3** = finition.

### 3.1 Accueil, séance, sujets

| P | Constat | Correction attendue | Où |
|---|---|---|---|
| P1 | **Les repères de temps n'apparaissent jamais** : délai de réponse, silences, paroles superposées, débit, pauses dans le texte. `getLinesOf` passe toujours `TurnTiming.NONE` ; seuls les exemples de Storybook en montrent. Pourtant l'écran affiche la légende « Repères de temps : … » | Calculer délais, silences et superpositions à partir de `startTime` et `endTime` des prises de parole, dans une classe de `Display/`. Débit et pauses dans le texte : plus tard, s'ils sont disponibles par prise de parole. D'ici là, masquer la légende et n'y citer que ce qui est affiché | `EncounterScreenDisplay.getLinesOf`, `EncounterTranscriptTab.tsx` |
| P1 | **Une séance sans sujet devient inaccessible.** L'accueil ne montre que les 5 dernières et l'onglet Sujets seulement celles qui ont un sujet. Une séance sans voix de sujet reconnue disparaît après 5 autres | Ajouter une liste complète des séances, ouverte par « Tout voir » à côté de « Récentes ». Cette liste n'est pas dessinée : reprendre les rangées de l'accueil | `HomeState`, `RecentEncounterPanel.tsx` |
| P1 | L'accueil ne relit ses séances récentes qu'à son premier affichage et à la fin d'un traitement. Une séance qui vient d'être enregistrée peut donc y manquer | Relire à chaque retour sur l'onglet, comme `PatientTabScreen` | `HomeScreen.tsx`, `HomeState` |
| P1 | L'accueil et la séance affichent « Sujet » pour tout le monde, donc la même lettre et la même couleur. L'onglet Sujets affiche « Sujet 3 » | Afficher le pseudonyme du sujet partout, avec `PatientDisplay.getPseudonymOf(rang)`. Ce rang est l'ordre de création du sujet, pas le numéro de séance. Sans sujet attribué, garder le libellé générique | `HomeState`, `EncounterScreenState`, `EncounterScreenDisplay.getPatientName` |
| Fait | La barre « Temps de parole » est de nouveau à l'encre (27/12, non committé) | Rien à corriger ; à regarder sur téléphone | `Encounter/Voice/SpeakerTimelineBar.tsx` |
| P1 | « Rechercher » et « Exporter » sont visibles sans effet | Exporter : voir 2.2. Rechercher : masquer, aucun écran n'est dessiné | `EncounterScreen.tsx` |
| P1 | « Trier » (Sujets) et « … » (fiche) sont sans effet | Masquer | `PatientListScreen.tsx`, `PatientSheetScreen.tsx` |
| P2 | Vos paroles sont alignées à droite | Tout aligner à gauche, comme la maquette | `Kit/TranscriptEntry.tsx` |
| P2 | Le mini-résumé n'apparaît jamais dans la fiche sujet, alors qu'il est enregistré | Remplir `lastSummary` avec `findEncounterSummary` | `PatientSheetState`, `app/main/patient/[id].tsx` |
| P2 | La fiche sujet ignore le chargement et l'erreur : en cas d'échec, elle s'affiche vide | Afficher les deux états, déjà présents dans `PatientSheetSnapshot`, et relire à chaque retour | `app/main/patient/[id].tsx` |
| P2 | En cas d'échec, la séance affiche le message technique brut et aucun bouton de retour | Une phrase traduite, « Réessayer » et le retour | `app/main/encounter/[id].tsx` |
| P2 | « Séances précédentes » affiche un groupe vide quand il n'y en a pas | Masquer la section | `PatientSheetScreen.tsx` |
| P2 | « 1 séances » dans la fiche sujet | Ajouter la forme au singulier | `patientSheet.recognised` |
| P2 | Le résumé est en 14/20 | 16/24, `PaperInk.TEXT` : c'est un texte à lire | `EncounterSummaryTab.tsx` |
| P2 | Résumé en cours sans paragraphe : « en cours » et « aucun résumé » s'affichent ensemble | Garder seulement « en cours » | `EncounterSummaryTab.tsx` |
| P3 | Titre « Mercredi 4 novembre · 10:30 » | « Mercredi 4 nov. · 10:30 » | `encounterScreen.titleFormat` |
| P3 | Le filet d'un repère notable est presque invisible (`OCHRE_SOFT`) | `OCHRE_LINE` | `Kit/CueDivider.tsx` |
| P3 | Carte d'accueil : 4 entre les deux textes | 6 | `Home/RecordHero.tsx` |

### 3.2 « À transcrire »

Aligné le 27/12, non committé : trois étapes Voix, Texte, Locuteurs, et une bannière qui dit pourquoi la file attend. Reste à faire dans `TODO.md` : le temps restant et « Reprendre ».

### 3.3 Onglet Voix

| P | Constat | Correction attendue |
|---|---|---|
| P1 | « Registres de parole » affiche « Hachée / hésitante » ou « Lente / peu modulée ». Ce bloc n'est pas dans la maquette et ces mots jugent la personne | Retirer `VoiceRegistryList` de l'onglet. À défaut, des mots qui décrivent seulement le débit et les pauses |
| P2 | Titre : un changement, puis « et 1 autre changement » | Avec deux changements, les nommer dans une phrase : « Une voix plus aiguë, et plus de longues pauses. » À partir de trois, garder la forme actuelle |
| P2 | Rien ne change : phrase seule | Ajouter la coche verte et « Hauteur, pauses, volume et échanges dans son habitude. » |
| P2 | Détail : « Ses dernières séances » en barrette | Courbe à points de la maquette, quand la série existe (2.5) |
| P3 | « Quand dans la séance » absent | Attend les moments de la séance, point 3 de [prosody-missing.md](prosody-missing.md) |

### 3.4 Réglages

| P | Constat | Correction attendue | Où |
|---|---|---|---|
| P1 | Page Voix : la barre est pleine dès 1 %. `speakerModelProgress` va de 0 à 100, `ProgressBar` attend 0 à 1 | Diviser par 100 dans la barre, garder le texte | `VoicePageScreen.tsx:75` |
| P1 | Sécurité : verrouillage automatique, mot de passe et kit ne font rien | Masquer les rangées jusqu'à leur branchement | `app/main/settings-security.tsx` |
| P1 | Profil : « Modifier » la langue ne fait rien | Masquer | `ProfilePageScreen.tsx` |
| P2 | Stockage : trois rangées de modèles sans nom ni taille | Les remplir avec les données de 2.4, sinon masquer la section | `app/main/settings-storage.tsx` |
| P2 | « Traitement » n'affiche aucune valeur | Afficher le choix enregistré (`processingTiming`) | `SettingsScreen.tsx` |

### 3.5 Démarrage

| P | Constat | Correction attendue | Où |
|---|---|---|---|
| P2 | Déverrouillage : le mot de passe est toujours visible, Face ID est secondaire | Si la biométrie est active : bouton principal « Déverrouiller avec Face ID » et lien « Utiliser le mot de passe maître », qui ouvre le champ. Sinon, le champ directement. Nommer la biométrie selon l'appareil et garder la récupération | `UnlockGateScreen.tsx`, d'après `UnlockScreen.tsx` |
| P2 | Appareil incompatible : texte fixe | Afficher les critères : mémoire, système, processeur, avec la valeur du téléphone. « En savoir plus » seulement s'il ouvre une page | `DeviceIncompatibleScreen.tsx`, d'après `IncompatibleScreen.tsx` |
| P3 | Logo : l'écriture Parisienne n'est pas livrée, une police système la remplace | Ajouter la police | `theme/FontFamily.ts`, `Kit/Wordmark.tsx` |

Après ces reprises, `UnlockScreen.tsx` et `IncompatibleScreen.tsx` ne servent plus et peuvent être supprimés. `IncompatibleScreen.tsx` porte une modification non committée : la regarder avant.

### 3.6 Textes

| Aujourd'hui | Attendu |
|---|---|
| « tu » dans une dizaine de messages (micro, calibration, biométrie, réinitialisation, Wi-Fi) | « vous » partout |
| « Télécharger en cellular » | « Télécharger en données mobiles » |
| « détection dactivité vocale » | « détection d'activité vocale » |

Corriger `fr.ts`, vérifier `en.ts`, et laisser `i18n-types.ts` suivre.

## 4. Décisions à prendre

| Question | Recommandation |
|---|---|
| Modèles : étape d'installation ou page ? | Page ouverte depuis l'accueil (2.4) |
| Peut-on enregistrer pendant le téléchargement ? | Oui, après essai sur téléphone (2.4) |
| Qui confirme une nouvelle voix ? | Création automatique, puis confirmation (2.3 B) |
| Où retrouver toutes les séances ? | « Tout voir » depuis l'accueil ; à dessiner (3.1) |
| À quoi ressemble le choix d'un sujet ? | Recherche et liste dans la même feuille ; à dessiner (2.1) |
| Registres de parole ? | Les retirer (3.3) |

La maquette elle-même est à mettre à jour, côté design : « Étape 3 sur 4 » alors que l'app a trois étapes, « Déchiffrement » et « Parakeet v3 » dans le suivi, « Métadonnées », le sélecteur de sujet, la liste de toutes les séances, et la carte sans voix proche. **Dans ces cas, ce document l'emporte sur le canvas.**

## 5. Vérification

Pour chaque écran :

1. Un test par méthode publique et par branche des nouveaux `State`.
2. Une story par état. Aucune n'existe pour les quatre écrans de la partie 2.
3. `pnpm run type-check`, `pnpm run naming:check`, puis les tests concernés.
4. Un parcours complet sur iOS et Android, avec un petit écran et du texte agrandi : les feuilles 2.1 et 2.2 ne défilent pas aujourd'hui et peuvent dépasser.
5. Une capture comparée à la maquette.

Cette étude vient de la lecture du code et des maquettes. Rien n'a été vérifié sur un téléphone ou un simulateur.
