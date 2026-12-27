# DESIGN.md : aligner l'app sur la maquette V1

Document de passation. État du code : branche `dev`, commit `516a84da`, le 27/12/2026.

**Statut au 27/12/2026 : les parties 1, 2 (§2.1 à §2.6) et 3 sont livrées** (PR #4 à #12 pour §2.1–§2.5 et §3, vérifiées sur iPad Pro le 27/12 ; §2.6 et les derniers correctifs P1 sur la branche `feat/voice-identification`). Ce document reste la spécification de référence de ce qui est en place.

- Partie 1 : le branchement de **tous** les écrans, un par un — livrée.
- Partie 2 : les écrans à brancher — §2.1 à §2.6 livrés (2.6 : Bloc Accueil « Nouveau sujet à identifier » et nommage symbolique).
- Partie 3 : les corrections des écrans déjà branchés — livrée ; les deux P1 restants (date des listes §3.1, coffre §3.5) sont corrigés.

Les trois défauts les plus graves relevés avant ces lots — les repères de temps du transcript n'arrivaient jamais, une séance sans sujet devenait inaccessible, tous les sujets portaient le même nom sur l'accueil et la séance — sont corrigés (3.1).

**Encore ouverts** :

- le cercle de voix sur l'écran d'enregistrement, dessiné mais pas codé (2.7) ;
- la durée restante et le bouton « Reprendre » sur `QueueScreen` (3.2) ;
- le masquage des noms propres dans `ExportSheet` (2.2) ;
- « Quand dans la séance » (3.3) ;
- la contradiction enregistrement / téléchargement (2.4).

| Partie | État | Restes |
|---|---|---|
| §1.1–§1.3 branchement | Livré (PR #4 à #8) | — |
| §2.1 Avant la séance | Livré — `app/main/(recording)/pre-encounter.tsx`, `PreEncounterState` | — |
| §2.2 Export | Livré — `app/main/(encounters)/encounter-export/[id].tsx`, `EncounterExportState`, `EncounterDocumentExporter` | masquage des noms propres |
| §2.3 Suivi de l'analyse | Livré — `app/main/(encounters)/analysis/[id].tsx`, `EncounterAnalysisState` ; A lecture seule et B confirmation du sujet | — |
| §2.4 Modèles | Livré — `app/main/(settings)/models.tsx`, `ModelsScreenState` | contradiction enregistrement / téléchargement (2.4) |
| §2.5 Sa voix au fil des séances | Livré (PR #12) — `VoiceHistoryLoader`, `app/main/(encounters)/voice-history/[id].tsx` | — |
| §2.6 Identification et nommage | Livré — `app/main/(encounters)/identify/[encounterId].tsx`, `VoiceIdentificationState`, `HomeSubjectPromptLoader`, `PseudonymSuggester` | — |
| §2.7 Cercle de voix (enregistrement) | **À coder** — dessin retenu le 28/12/2026 | tout, dont le niveau du micro côté natif |
| §3 Écarts | Livré (PR #4 à #11), P1 dates et coffre sur `feat/voice-identification` | 3.2, « Quand dans la séance » (3.3) |

## 0. À lire avant de commencer

### La source de vérité

- Canvas : [Tiro Scribe — design V1](https://claude.ai/artifact/UgcLhgJ9aMoScgJqbnnj97), page **« Actuel — état de l'app »**.
- La page « Legacy » et la rangée « Après la V1 » (`SubjectInsights`, `SubjectAsk`, `SessionMetric`) sont **hors périmètre**. N'y prenez rien.
- Si vous n'avez pas accès au canvas, ce document suffit pour la partie 2 : textes, tailles et couleurs y sont recopiés.
- Les cadres « À coder » du canvas pour 2.6 et 3.5 sont désormais dans l'app. Celui de 2.7 (`record/CircleTry`) reste à coder.
- Les noms (« Sujet Lotus »), dates et chiffres des maquettes sont des exemples. Ne les écrivez pas en dur.

### Les limites du travail

- **Ne pas modifier `src/Pipeline/`** pour ces corrections. Quand un écran a besoin d'une donnée absente, le document le dit et propose un affichage sans elle. Seule exception : §2.6 ajoute un champ à `Patient` (`memorableLabel`) et une proposition de noms par le LLM local, sans toucher au graphe des steps.
- **Aucune commande sans effet.** Un bouton, un interrupteur ou une promesse n'apparaît que s'il fonctionne. Sinon on le masque.
- Pas d'Incognito, pas de sauvegarde serveur, pas de compte en ligne.
- Le rouge est réservé à l'enregistrement. Exception déjà en place : les encarts d'erreur (`Tone.Danger`), et l'effacement définitif du coffre (3.5).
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

Un sujet garde la même couleur partout, avant et après son nommage : la couleur vient d'une clé stable du sujet, jamais du libellé affiché. Le code actuel dérive encore `SubjectColor.of` du libellé affiché ; §2.6 le fait passer sur la clé stable.

## 1. Branchement de tous les écrans

**Statut (27/12/2026) : livré.** Tous les écrans de la V1 ont une route et sont branchés (PR #4 à #12). Les colonnes « Verdict » et « Ce qui manque » décrivent l'état d'origine (27/12 au matin) ; ces manques sont comblés.

### 1.1 Écrans ouverts par une route

« Branché » veut dire : une route l'ouvre, on y arrive depuis l'app et il reçoit ses données.

| Écran | Route | Verdict | Ce qui manque |
|---|---|---|---|
| Lancement | `app/index.tsx` | Branché | rien ; la barre de progression reste masquée |
| Bienvenue | `app/(boot)/onboarding.tsx` | Branché | « J'ai un kit de récupération » (maquette) : la restauration n'est pas branchée, ne pas l'afficher |
| Compte, Voix, Kit de récupération | `app/(boot)/onboarding.tsx` | Branché | rien de bloquant ; pas de retour de Compte vers Bienvenue |
| Déverrouillage | `app/(boot)/unlock.tsx` | Branché | présentation différente (3.5) |
| Coffre à réinitialiser | `app/(boot)/recovery.tsx` | Branché | texte trompeur si le coffre est complet, message technique en anglais (3.5). Maquettes : `app/VaultReset`, `app/VaultResetConfirm` |
| Appareil incompatible | `app/(boot)/incompatible.tsx` | Partiel | critères du téléphone (3.5) |
| Accueil | `app/main/(tabs)/index.tsx` | Partiel | nom du sujet, liste à jour après une séance (3.1) |
| Enregistrement | `app/main/(recording)/recording.tsx` | Branché | message si le micro est refusé (2.1) |
| Séance enregistrée | `app/main/(recording)/encounter-saved.tsx` | Branché | durée estimée jamais fournie ; un texte sans durée la remplace |
| À transcrire | `app/main/(encounters)/queue.tsx` | Partiel | temps restant, « Reprendre », ouverture d'une séance (2.3) |
| Séance : Transcription | `app/main/(encounters)/encounter/[id].tsx` | **Partiel** | repères de temps, nom du sujet, Rechercher, Exporter |
| Séance : Voix | idem | Partiel | dernières séances en courbe, moments de la séance (3.3) |
| Séance : Résumé | idem | Branché | présentation (3.1) |
| Sujets | `app/main/(tabs)/patients.tsx` | Partiel | « Trier », étiquette « Nouvelle voix » |
| Fiche sujet | `app/main/(subjects)/patient/[id].tsx` | Partiel | mini-résumé, « … », chargement et erreur |
| Réglages | `app/main/(tabs)/settings.tsx` | Partiel | valeur de « Traitement » ; « À propos » n'ouvre rien |
| Profil | `app/main/(settings)/settings-profile.tsx` | Partiel | « Modifier » la langue |
| Sécurité | `app/main/(settings)/settings-security.tsx` | **Partiel** | seule la biométrie fonctionne |
| Stockage | `app/main/(settings)/settings-storage.tsx` | Partiel | noms et tailles des modèles, rangée Langue |
| Traitement | `app/main/(settings)/settings-processing.tsx` | Branché | rien |
| Réglages › Voix | `app/main/(settings)/settings-voice.tsx` | Branché | barre de progression fausse (3.4). Maquette : `app/SettingsVoice` |

### 1.2 Écrans codés qu'aucune route n'ouvre

**Aucun au 27/12/2026.** `PreEncounterSheet`, `AnalysisScreen`, `ExportSheet` et `ModelsScreen` sont ouverts par leurs routes (partie 2) ; `UnlockScreen` et `IncompatibleScreen` ont été supprimés (3.5).

### 1.3 Les écrans à brancher

**Tous branchés au 27/12/2026** — historique :

| Écran | Maquette | Code livré | Route livrée |
|---|---|---|---|
| Avant la séance | `design/PreSession` | `Encounter/Recording/PreEncounterSheet.tsx`, `PreEncounterState` | `app/main/(recording)/pre-encounter.tsx` |
| Export | `v1/Export` | `Encounter/Detail/ExportSheet.tsx`, `EncounterExportState` | `app/main/(encounters)/encounter-export/[id].tsx` |
| Suivi de l'analyse | `v1/Analysis` | `Encounter/Detail/AnalysisScreen.tsx`, `EncounterAnalysisState` | `app/main/(encounters)/analysis/[id].tsx` |
| Modèles | `v1/Models` | `ModelsScreen.tsx`, `ModelsScreenState` | `app/main/(settings)/models.tsx` |
| Sa voix au fil des séances | `prosody/CSubjectVoice` | écran `VoiceHistory`, `VoiceHistoryLoader` (PR #12) | `app/main/(encounters)/voice-history/[id].tsx` |

## 2. Écrans dessinés et branchés

**Statut (27/12/2026) : §2.1 à §2.5 livrés** (PR #4 à #12) ; §2.6 livré sur `feat/voice-identification` ; **§2.7 à faire**.

### 2.1 Avant la séance

**Statut (27/12/2026) : livré** — `app/main/(recording)/pre-encounter.tsx` (`transparentModal`), `PreEncounterState`, sélecteur de sujet, `EncounterRecorder.start(patientId)`, message de micro refusé. Le texte ci-dessous est la spécification livrée.

**But.** Dire avec qui on enregistre et vérifier que le téléphone est prêt. Avant ce lot, « Démarrer une séance » lançait la capture directement.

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

- Route `app/main/(recording)/pre-encounter.tsx`, déclarée dans `app/main/_layout.tsx` en `presentation: 'transparentModal'`. Le composant dessine déjà le voile et la feuille.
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
| Lier la séance au sujet | livré | `EncounterRecorder.start(patientId)` pose `patientId` sur la séance avant `persist` ; `PatientMatcher` respecte un sujet attribué |
| « Micro calme » | n'existe pas | Ne pas l'afficher. `MicrophoneRouteReader` peut servir plus tard à signaler un micro Bluetooth |
| « Ne pas déranger » | n'existe pas | Masquer la ligne : rendre `isDoNotDisturb` et son rappel facultatifs, ligne absente sans rappel |
| Sélecteur de sujet | livré | Dans la même feuille : `SearchField` puis `GroupedList` avec les rangées de `PatientListScreen` |

**À corriger dans le composant**

- Ajouter le point rouge avec la propriété `leading` de `PillButton`.
- Pastilles : texte 13, marges 6/10, rayon 14, icône à 6 du texte ; `Tag` a reçu une taille (`TagSize.Large`) plutôt qu'un changement de sa valeur commune (12, 3/8, rayon 8).
- Carte du sujet : filet `LINE` et 8 de marge au-dessus de « La dernière fois ».
- Un appui sur le voile doit fermer la feuille. Le fond est une simple `View`.
- « Choisir le sujet » sans sujet sélectionné ouvre directement le sélecteur, jamais la phrase de la reconnaissance à la voix.

**Texte.** `preEncounter.autoHint` affiche le texte atténué livré : « Tiro reconnaîtra le sujet pendant l'analyse. Une nouvelle voix crée un nouveau sujet. » La confirmation (2.3 B) est désormais livrée ; la phrase ne la mentionne pas encore.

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

**Statut (27/12/2026) : livré** — `app/main/(encounters)/encounter-export/[id].tsx` (`transparentModal`), `EncounterExportState`, `EncounterDocumentExporter` (PDF et texte, fichier temporaire effacé après partage ou annulation). **Reste ouvert** : le masquage des noms propres — l'interrupteur reste masqué, aucune capacité de masquage n'existe.

**But.** Sortir une séance en fichier. Avant ce lot, le bouton Partager était visible sans effet.

**Contenu, de haut en bas**

1. « Exporter la séance » (24, gras), bouton « Fermer ».
2. Segment « PDF » / « Texte ».
3. Groupe `PAPER`, rayon 18, trois **cases à cocher** de 22, vertes une fois cochées, en rangées de 52 : « Transcript complet » (cochée), « Mini-résumé » (cochée), « Métadonnées (modèle, durée) » (non cochée).
4. Interrupteur « Masquer les noms propres », « Personnes et lieux remplacés par [NOM], [LIEU] ».
5. Bouton « Partager… » avec icône, hauteur 56.
6. « Le fichier est créé sur l'appareil, puis remis à l'app de votre choix. »

**Branchement**

- Route `app/main/(encounters)/encounter-export/[id].tsx` en `transparentModal`, ouverte par `onExport`.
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

- Remplacer les trois `SwitchRow` par des cases à cocher. Le Kit n'en a pas : créer `Controls/CheckRow.tsx`. `Components/Form/Checkbox.tsx` suit un autre thème.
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

**Statut (27/12/2026) : livré** — route `app/main/(encounters)/analysis/[id].tsx`, `EncounterAnalysisState` ; A (lecture seule) et B (confirmation du sujet, `PatientMatcher` aux seuils calibrés, `confirmProvisionalPatient`, `reassignPatientAndPruneProvisional`). **Reste ouvert** : le retour après réattribution d'un provisoire et le point d'entrée d'une séance terminée (2.6).

**But.** Montrer où en est une séance et demander à qui appartient une voix inconnue.

**Contenu, de haut en bas**

1. Retour, « Suivi de l'analyse » (28, gras), date et durée.
2. Carte d'étapes : rangées de 52, point de 22, titre 15 demi-gras, détail 13. Point **vert avec coche** = fait ; **ocre avec « ? »** = réponse attendue ; **contour gris** = à venir ; **contour vert** = en cours (présent dans le code, pas dans la maquette, à garder).
3. Carte bordée d'ocre (2) si une réponse est attendue : « Cette voix ne correspond à aucun sujet », « La plus proche est celle du Sujet Saule, sans certitude. Qui est-ce ? », puis « Nouveau sujet », « C'est Saule » et « Autre sujet… ».
4. « La reconnaissance compare l'empreinte vocale, jamais le contenu. Vous pourrez corriger plus tard depuis la séance. »

#### A. Le suivi, en lecture seule (livré d'abord)

**Points d'entrée.** La maquette n'en montre pas. Proposition : un appui sur une séance dans « À transcrire », et un appui sur une séance non terminée depuis l'accueil. Une fois l'analyse finie, on ouvre la séance normalement.

**Branchement.** Route `app/main/(encounters)/analysis/[id].tsx` et nouveau `EncounterAnalysisState`, qui lit `QueueItemRepository.findByEncounter` et se rafraîchit sur `PipelineLifecycle.onProcessingFinished`, comme `EncounterScreenState`. L'avancement en direct de la séance en cours est dans `QueueState.snapshot$`.

**Étapes à afficher.** Six étapes, comme dans la maquette. Garder les noms de l'écran « À transcrire » :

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

#### B. La confirmation du sujet (livrée)

**Avant ce lot.** `PatientMatcher` rattachait la voix à un sujet connu si la ressemblance atteignait 0,96, sinon créait un sujet sans rien demander ; `EncounterRepository.attachPatient` refusait ensuite de changer le sujet. **Livré** : `PatientMatcher` v2 (CAM++ 250f, `speaker-campp@1.2.0`) attache silencieusement au-dessus de `AUTO_ATTACH_THRESHOLD` (0,82) et `AUTO_ATTACH_MIN_MARGIN` (0,15), propose le candidat unique au-dessus de `CANDIDATE_FLOOR` (0,55) et `CANDIDATE_MIN_MARGIN` (0,05), sinon crée un sujet provisoire (`isConfirmed = false`).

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

**Statut (27/12/2026) : livré** — page `app/main/(settings)/models.tsx` (`ModelsScreen`, `ModelsScreenState`), ouverte depuis `DownloadPanel` ; Réglages › Stockage rempli ; trois étapes d'installation conservées.

**But.** Montrer ce qui se télécharge, modèle par modèle.

**Décision tranchée.** Page ouverte depuis l'accueil, trois étapes d'installation conservées ; le téléchargement continue en arrière-plan.

**Contenu, adapté à cette recommandation**

1. Retour, « Installation des modèles » (30, gras), « Une seule fois, en Wi-Fi. Ensuite Tiro fonctionne sans connexion. »
2. Carte de rangées : nom 16 demi-gras, rôle 13, état à droite (« Prêt » vert, « 58 % », « En attente » gris), barre de 4 en dessous.
3. Ligne Wi-Fi : « En Wi-Fi · 412 Mo sur 680 Mo ».
4. Retirer « Étape 4 », la barre d'étapes et « Entrer dans Tiro ».

**Branchement.** Route `app/main/(settings)/models.tsx`. Point d'entrée : un appui sur `DownloadPanel` à l'accueil. Renommer le composant `ModelsScreen`, dans un dossier autre que `Start/`, avec `ScreenFrame` et `NavigationBar` à la place d'`OnboardingStepFrame`.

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
- Ces lignes remplissent aussi Réglages › Stockage (livré, 3.4).

**Contradiction encore ouverte.** Le texte dit « Vous pouvez déjà enregistrer » ; `HomeScreen` passe toujours `isRecordDisabled={isDownloading}`. Recommandation : autoriser l'enregistrement après vérification sur téléphone, sinon retirer la phrase.

**États.** En attente, en cours, prêt, plus deux que le composant n'a pas : échec avec « Réessayer », et réseau refusé, qui renvoie vers `WifiRequiredModal`.

**Terminé quand**

- [ ] Les quatre rangées avancent avec les vrais téléchargements et survivent à une fermeture de la page.
- [ ] Couper le réseau montre un état clair et la reprise fonctionne.
- [ ] Le texte sur l'enregistrement dit vrai.

### 2.5 Sa voix au fil des séances

**Statut (27/12/2026) : livré (PR #12)** — `VoiceHistoryLoader` (`src/Pipeline/Prosody/Habit/`) expose, par sujet, la série complète (date, valeur, bande d'habitude, raison d'exclusion) ; écran `app/main/(encounters)/voice-history/[id].tsx`, lien dans l'onglet Voix (`VoiceHistoryLink`) et rangée dans la fiche sujet, sélecteur de mesure, courbes SVG, séances écartées avec leur raison. Vérifié sur iPad Pro le 27/12.

**But.** L'évolution de la voix d'un sujet, sans interprétation.

**Contenu, de haut en bas**

1. Retour vers le sujet, titre (26, gras), « 14 séances · depuis le 2 sept. »
2. Carte de tête, rayon 22 : « Ces dernières semaines », une phrase de 19/26 demi-gras, une phrase de contexte 14/20.
3. « Séance par séance » : un point de 14 par séance sur un filet. Gris `#C9CCCF` = comme d'habitude ; ocre `#A8841F` = quelque chose change ; contour gris pointillé = mal enregistrée. Première et dernière dates dessous, puis la légende.
4. « Par aspect de la voix » : quatre rangées de 66 (Hauteur de voix, Pauses et débit, Volume, Échanges) avec nom, état, chiffre « 154 → 186 Hz » si changement, petite courbe de 120 × 34 sur une bande grise, chevron vers le détail.
5. « La bande grise montre son habitude. Les séances mal enregistrées ne comptent pas. »

**Points d'entrée.** Un lien en bas de l'onglet Voix (la maquette `CSummary` le montre) et une rangée dans la fiche sujet.

**Ce qui manquait, et qui est comblé**

- `PatientHabitHistoryLoader` compare **une** séance à son passé et ne rend que les séances comparables ; `VoiceHistoryLoader` ajoute la série complète (date, valeur, bande d'habitude, raison d'exclusion).
- C'est le point 2 de [prosody-missing.md](prosody-missing.md), soldé par `32bd4f91` ; « Ses dernières séances » (3.3) lit la même série.

### 2.6 Bloc Accueil « Nouveau sujet à identifier » et nommage symbolique (*« L'homme aux loups »*)

**Statut (27/12/2026) : livré** (branche `feat/voice-identification`) — `SubjectPromptPanel`, `HomeSubjectPromptLoader`, `VoiceIdentificationScreen`, `VoiceIdentificationState`, `PseudonymSuggester` / `PseudonymPrompt`, `Patient.memorableLabel`.

**But.** Un sujet provisoire (`Patient.isConfirmed = false`) ne se confirme que depuis l'écran d'analyse (`/main/analysis/[id]`), qui n'est ouvert que par la file ou par une séance encore en attente. Une séance terminée au sujet provisoire est donc définitive sans confirmation, et la phrase « Vous pourrez corriger plus tard depuis la séance » ne mène nulle part. Côté nom, un sujet n'a que son pseudonyme numéroté (« Sujet 1 ») : rien pour le reconnaître dans la liste. On rend la confirmation visible depuis l'accueil et on donne au sujet un nom symbolique choisi par le thérapeute, jamais une identité.

**Principe.** Aucun nom réel n'est demandé ni stocké. Le nom proposé est un **motif narratif** de 2 à 4 mots (« L'homme aux loups »), produit par le LLM local à partir du premier résumé de la séance : jamais un nom propre, un lieu, une profession, un âge ni un identifiant. Le thérapeute garde la proposition ou la réécrit. Le nom s'affiche partout à la place du pseudonyme si `Patient.memorableLabel` est renseigné ; sinon le pseudonyme reste (`PatientDisplay.getPseudonymOf(rang)`). La couleur du sujet ne dépend pas du libellé (clé stable du sujet, jamais le nom affiché) et le `displayRank` ne bouge jamais au nommage.

**Maquettes** (rangée « À coder » du canvas) :

| Cadre | Contenu |
|---|---|
| `identify/HomeIdentify` | Accueil, bloc ocre |
| `identify/HomeName` | Accueil, variante douce |
| `identify/IdentifyVoice` | Rappel de la séance et association |
| `identify/IdentifyName` | Nommer un nouveau sujet |
| `identify/IdentifyStates` | Aucune voix proche, noms en préparation, pas de proposition, association échouée |

Précisions apportées par les maquettes :

- « C'est [Sujet] », « Choisir un autre sujet… » et « Aucune de ces voix » sont trois rangées de même poids, sans bouton principal : la ressemblance est « sans certitude » et une mauvaise association mélange deux voix.
- Un nom se sélectionne puis se valide avec « Utiliser « [nom] » ». La sélection seule n'enregistre rien.

#### A. Bloc Accueil « Nouveau sujet à identifier »

**Contenu, de haut en bas**

1. Carte bordée d'ocre (2) au-dessus de « Récentes », une seule à la fois (la plus récente) dès qu'au moins un sujet provisoire attend sa confirmation. Couleur `OCHRE` / `OCHRE_INK`, filet `OCHRE_LINE` — jamais le rouge, réservé à l'enregistrement.
2. Date de la séance (format des rangées de l'accueil) et titre 15 demi-gras « Nouveau sujet à identifier ».
3. La **1ʳᵉ ligne du mini-résumé** : première ligne de `EncounterSummary.text` (`EncounterSummaryDisplay.paragraphs`) quand le résumé est complet ; sinon l'extrait du transcript (premier tour, même règle que `EncounterPreviewLoader`). Deux lignes au plus.
4. « La plus proche est celle du Sujet Saule, sans certitude. » seulement si `Encounter.suggestedPatientId` est renseigné (candidat unique au-dessus de `CANDIDATE_FLOOR` / `CANDIDATE_MIN_MARGIN`) ; sinon rien, sans mention de proximité.
5. Bouton « Identifier » (principal) et appui sur la carte → `/main/identify/[encounterId]`.
6. **Variante douce** pour le premier sujet de l'app (créé confirmé par `PatientMatcher`, sans confirmation à demander) : dès que son premier résumé existe, le même bloc prend la forme douce (filet `LINE`, sans ocre, sans point d'attention) — « Donner un nom à ce sujet » et un bouton « Nommer » qui ouvre le même écran sur le chemin « Nouveau sujet » seul.
7. Le bloc disparaît dès que le sujet est confirmé et porte un nom, ou après « Garder Sujet N ».

**Branchement**

- `HomeState` lit les sujets provisoires et le premier sujet sans nom (`PatientRepository.findAllInCreationOrder`, `EncounterRepository.findByPatient`) via `HomeSubjectPromptLoader`, rechargé sur `onProcessingFinished` et à chaque retour sur l'onglet, comme les séances récentes.
- Nouvelle route `app/main/(encounters)/identify/[encounterId].tsx` dans `app/main/_layout.tsx` ; nouveau `HomeSubjectPrompt` (valeur) porté par `HomeState` ; `HomeState.IDENTIFY_PATH_PREFIX = '/main/identify/'`.
- Rendu : `SubjectPromptPanel` au-dessus de « Récentes » (`EncountersHomeScreen`), deux formes selon `HomeSubjectPromptKind` (`NewVoice` / `FirstName`).
- Si plusieurs sujets provisoires coexistent : le bloc montre le plus récent ; l'onglet Sujets porte l'étiquette « Nouvelle voix à confirmer » des autres.

**Données**

| Élément | État | Source ou solution |
|---|---|---|
| Date, sujet provisoire | existe | `Encounter.getCreatedAt()`, `Encounter.getPatientId()`, `Patient.getIsConfirmed()` |
| 1ʳᵉ ligne du résumé | existe, à lire | `EncounterRepository.findEncounterSummary(encounter)` si `isComplete` ; sinon extrait de `EncounterPreviewLoader` |
| Candidat proche | existe | `Encounter.getSuggestedPatientId()` → `PatientDisplay.getPseudonymOf(rang)` |
| Nom symbolique | livré | `Patient.memorableLabel` (texte nullable, borné à 60 caractères ; colonne nullable ajoutée par la synchronisation additive du schéma, lignes legacy lues `null`) ; `Patient.setMemorableLabel` lève `InvalidMemorableLabelException` au-delà de 60 | 
| Premier sujet sans nom | existe | premier patient confirmé, `memorableLabel` vide, premier résumé complet |

**États**

- Résumé absent ou incomplet : l'extrait du transcript prend la place, sans « Résumé en cours ».
- Aucun candidat proche : le bloc s'arrête au résumé (titre + date + bouton).
- Aucun provisoire et aucun sujet sans nom : rien.
- LLM indisponible : le bloc n'en dépend pas (il ne lit que le résumé persisté).

**Terminé quand**

- [x] Une séance au sujet provisoire, terminée, fait apparaître le bloc sur l'accueil sans passer par l'onglet Sujets.
- [x] « Identifier » ouvre l'écran sur la bonne séance ; le retour revient à l'accueil.
- [x] Le bloc disparaît après attribution, confirmation ou nommage.
- [x] Le premier sujet sans nom reçoit la variante douce, jamais le bloc ocre.

#### B. Écran `VoiceIdentificationScreen` (`/main/identify/[encounterId]`)

**Contenu, de haut en bas : trois zones**

1. **Rappel de la séance.** Retour, titre « Identifier la voix » (28, gras), date et durée de la séance ; le résumé complet (ou ses premiers paragraphes) sert de contexte : ce qui a été dit, sans jamais de lecture audio (détruit).
2. **Association.** « C'est [Sujet] » quand `suggestedPatientId` existe, puis « Choisir un autre sujet… » (même sélecteur `SearchField` + `GroupedList` que l'écran d'analyse) et « Aucune de ces voix » qui déroule la zone 3. Un choix appelle `EncounterRepository.reassignPatientAndPruneProvisional(encounterId, targetPatientId)` : la séance passe au sujet cible, le biocode provisoire est fusionné au biocode cumulé du cible (poids), le sujet provisoire est supprimé s'il n'a plus de séance. **Retour propre** : `replace` vers la fiche du sujet cible (`/main/patient/[id]`), jamais `back()` vers une fiche supprimée — défaut observé le 27/12 : `PatientSheetState load failed` (« Patient not found ») quand la fiche du provisoire était dans la pile.
3. **Nouveau sujet.** Confirme le sujet provisoire (`confirmProvisionalPatient`) ou, pour le premier sujet, ne confirme rien. Trois noms symboliques proposés **dès la première séance** par le LLM local (2–4 mots, motif narratif non identifiant, construits sur le premier résumé), bouton « Proposer d'autres noms » (régénération), champ libre, puis « Garder Sujet N ». Le nom retenu (choisi ou libre) est écrit dans `Patient.memorableLabel` ; « Garder Sujet N » laisse le pseudonyme et n'écrit rien ; la couleur et le `displayRank` restent inchangés.

**Branchement**

- Route `app/main/(encounters)/identify/[encounterId].tsx`, nouveau `VoiceIdentificationState` calqué sur `EncounterAnalysisState` (séance, résumé, candidat, sujets confirmés, sélecteur).
- Points d'entrée : bloc Accueil (2.6 A), carte de confirmation de l'écran d'analyse (lien « Identifier et nommer »), rangée « Nommer ce sujet » de la fiche sujet quand `memorableLabel` est vide. Pour un premier sujet confirmé sans nom, la zone « Nouveau sujet » s'ouvre directement et les noms sont demandés au chargement.
- Le nommage passe par un appel LLM hors file, hors graphe des steps : `PseudonymSuggester` (capability `llm` seule, `ModelCache.freeExcept([llm])` puis réservation libérée en fin d'appel) et `PseudonymPrompt` versionné, réponse JSON stricte validée Zod (`{ names: [3 × 2–4 mots] }`), rejet des chiffres et des mots capitalisés après le premier. Aucune écriture de transcript, aucune sortie réseau. Toute dégradation (modèle absent, budget refusé, réponse invalide) rend une liste vide.

**Données**

| Élément | État | Source ou solution |
|---|---|---|
| Séance, sujet, candidat | existe | `Encounter`, `Patient`, `Encounter.getSuggestedPatientId()` |
| Résumé | existe | `EncounterRepository.findEncounterSummary` ; « Mini-résumé à la demande » s'il est absent |
| Réassignation | existe | `EncounterRepository.reassignPatientAndPruneProvisional` |
| Confirmation | existe | `EncounterRepository.confirmProvisionalPatient` |
| Trois noms proposés | livré | `PseudonymSuggester` (LLM local, catalogue `llm`), prompt dédié `PseudonymPrompt` ; texte 2–4 mots, jamais d'identité |
| Champ libre et nom retenu | livré | `Patient.memorableLabel` + `PatientDisplay.getDisplayNameOf` (libellé s'il existe, pseudonyme sinon) ; `PatientRepository.setMemorableLabel` |
| Couleur stable | livré | `SubjectColor.of` prend une clé stable du sujet (`patientId`, porté par `EncounterPreview.patientKey`), jamais le libellé affiché |

**États**

- Séance introuvable ou déjà réglée : retour à l'accueil, sans écran vide.
- Génération en cours : trois rangées d'attente, le reste de l'écran reste utilisable.
- Modèle LLM absent, budget refusé ou réponse invalide : aucune proposition, champ libre et « Garder Sujet N » seuls ; jamais d'écran bloqué.
- Réassignation en échec : `Notice` dans l'écran, aucune navigation.
- Cible provisoire (refusée par le repository) : seul un sujet confirmé est proposé dans le sélecteur.

**Terminé quand**

- [x] Le retour depuis « C'est [Sujet] » ou « Choisir un autre sujet… » arrive sur la fiche du sujet cible ou l'accueil, jamais sur une fiche supprimée.
- [x] Trois noms proposés dès la première séance, 2–4 mots, sans nom propre, lieu, profession, âge ni identifiant ; « Proposer d'autres noms » en donne trois nouveaux.
- [x] Un nom choisi ou libre se retrouve partout (accueil, séance, sujets, fiche, onglet Voix, historique) ; couleur et rang inchangés.
- [x] « Garder Sujet N » laisse le pseudonyme et n'écrit pas de `memorableLabel`.
- [x] Sans LLM, l'écran reste complet : association, champ libre, « Garder Sujet N ».
- [x] Le bloc Accueil et la confirmation de l'écran d'analyse mènent au même écran.

### 2.7 Enregistrement : cercle de voix et niveau du micro

**Statut (28/12/2026) : dessin retenu, à coder.** Les autres pistes (`record/Voice…`, `record/Option…`) sont écartées et rangées dans la page « Legacy » : n'y prenez rien.

**But.** Voir d'un coup d'œil que le micro entend la voix, et si elle est **un peu faible**. Aujourd'hui, les trois cercles de `RecordingStage` sont fixes : rien ne montre le niveau.

**Principe.** Un seul cercle plein, derrière le chrono. Sa **taille** suit la voix : il grossit quand on parle, rétrécit entre les mots et se repose dans les silences. Sa **couleur** suit le niveau. Rien d'autre : pas d'onde, pas de rond qui s'élargit, pas de pointillé, de repère, de dégradé ni de flou.

**Ton : indicatif, jamais directif.** Le niveau idéal est un repère, pas un minimum : en dehors, la séance s'enregistre et se transcrit quand même. Pas d'impératif, pas de « trop », pas de flèche ni de signe d'alerte. Pour une voix un peu faible ou un peu forte, le texte commence par « L'enregistrement continue. »

**Maquette :** `record/CircleTry` (rangée « Accueil, enregistrement, file » du canvas). Démo animée, en boucle de 24 s : niveau idéal, silence, voix un peu faible, voix un peu forte.

**Les quatre niveaux**

| Niveau (RMS) | Couleur | Titre | Texte |
|---|---|---|---|
| Silence, sous −50 dBFS | gris `#ABA6A1` | « À l'écoute » | « Personne ne parle pour l'instant. » |
| Un peu faible, de −50 à −38 | ocre `#E8BE54` | « Voix un peu faible » | « L'enregistrement continue. Rapprocher le téléphone peut aider. » |
| Idéal, de −38 à −8 | vert `#8FCDB2` | « Niveau idéal » | texte actuel (`recording.hint`) |
| Un peu forte, à partir de −8 | corail `#F6845C` | « Voix un peu forte » | « L'enregistrement continue. Éloigner un peu le téléphone peut aider. » |

- **−38 dBFS** vient du code : `AsrInputNormalizer` vise −20 dBFS (`TARGET_RMS_DBFS`) avec 18 dB de gain au plus (`MAX_GAIN_DB`). En dessous, la voix n'atteint plus ce niveau, mais elle est quand même amplifiée et transcrite. Dériver le seuil de ces deux constantes, ne pas recopier « −38 ».
- **−50 dBFS** est `AsrInputNormalizer.SILENCE_FLOOR_DBFS`.
- **−8 dBFS** est une estimation, à régler sur appareil.
- Entre deux niveaux, la couleur passe progressivement de l'une à l'autre. Dans la maquette, le gris du cercle au repos est un peu plus sombre (`#7E7A75`) que celui du titre.
- La couleur ne porte jamais l'information seule : le titre, son icône (tiret pour le silence, coche pour le niveau idéal, simple point pour les deux autres) et la taille du cercle la disent aussi. Ces couleurs manquent dans `PaperInk` : les y ajouter.

**Géométrie et mouvement** (cadre de 390 de large)

- Cercle centré sur le chrono. Remplissage à 30 % d'opacité, contour de 2,5 en couleur pleine.
- **Taille : niveau instantané.** Rayon = `92 + 88 × ((dBFS + 55) / 51)`, la fraction étant bornée entre 0 et 1. Au repos 92, donc jamais plus petit que le chrono ; 180 au plus, donc jamais sur le message.
- Le cercle grossit vite (environ 60 ms) et rétrécit plus lentement (environ 160 ms).
- **Couleur : niveau général de la voix**, et non chaque syllabe, sinon elle clignote. Point de départ : la moyenne de la parole sur la dernière seconde, avec un fondu d'environ 350 ms. Le creux entre deux syllabes ne doit pas faire passer le cercle au gris ; seul un vrai silence le fait.
- Ces durées viennent d'une voix simulée : à régler sur appareil, avec de vraies voix.
- Ce cercle remplace les trois cercles rouges actuels. Le rouge reste au point du badge « Enregistrement chiffré ».

**Règles du message**

- Un silence ne déclenche jamais de message : en séance, il est normal.
- « Voix un peu faible » apparaît après **5 s cumulées** de voix faible. Un silence ne remet pas ce compte à zéro, une voix au niveau idéal si. Le message disparaît dès que la voix repasse au niveau idéal.
- Avant ces 5 s, le cercle est déjà ocre, mais le titre ne change pas.

**Branchement**

- **Niveau du micro : absent aujourd'hui.** `secure-recorder` n'émet que `onRecordingStatusChanged`. Ajouter un événement de niveau (RMS en dBFS, environ 20 fois par seconde, pour que la taille suive les syllabes) calculé dans la boucle de capture, à l'identique sur iOS et Android, avec les tests des deux côtés. Seul le nombre sort du module : jamais d'échantillons, rien sur disque, rien dans les logs.
- Ne pas passer par `startLivePcmStream` : ce flux sert déjà à `LivePcmPump`.
- La décision (niveau, couleur, 5 s, message) vit dans une classe d'état testée, pas dans l'écran. `RecordingStage` reçoit le résultat et dessine.
- Dessin avec `react-native-svg` et `react-native-reanimated`, déjà installés. Pas de nouvelle dépendance.
- Textes dans `Localization/`, en français et en anglais.

**États**

- En pause : cercle gris au repos, titre « En pause », texte « Rien n'est enregistré. ».
- Écran éteint ou app en arrière-plan : ni animation ni événement de niveau ; l'enregistrement continue.
- « Réduire les animations » activé : le cercle garde une taille fixe ; seuls sa couleur, le titre et le texte changent.
- Niveau indisponible : cercle gris au repos et texte actuel, jamais « Voix un peu faible » par défaut.
- Micro refusé : inchangé (2.1).

**À décider.** Un cercle qui bouge pendant toute la séance peut distraire la personne en face. Proposition : le calmer après 30 s au niveau idéal et le réveiller si la voix devient un peu faible. Pas encore dessiné : ne pas le coder avant accord.

**Terminé quand**

- [ ] À voix normale, téléphone posé sur la table, le cercle est vert, grossit quand on parle et se repose dans les silences.
- [ ] Téléphone éloigné ou micro couvert : le cercle passe à l'ocre et bouge peu, puis le message vient après 5 s.
- [ ] La couleur ne clignote pas pendant une phrase.
- [ ] Une minute de silence ne déclenche aucun message.
- [ ] Les seuils ont été vérifiés sur un iPhone ou iPad et sur un Android.
- [ ] Chaque niveau, chaque seuil et la règle des 5 s ont leur test.
- [ ] L'autonomie sur une séance d'une heure, écran allumé, a été comparée avant et après.

## 3. Écrans déjà branchés : écarts

**Statut (27/12/2026) : livré** — les écarts ci-dessous sont corrigés (PR #4 à #11, plus la date des listes §3.1 et le coffre §3.5 sur `feat/voice-identification`), sauf les points signalés dans §3.2 et §3.3, et le suivi `docs/prosody-missing.md` (points 3 à 8).

**P1** = faux, trompeur ou sans effet. **P2** = visible. **P3** = finition.

### 3.1 Accueil, séance, sujets

| P | Constat | Correction attendue | Où |
|---|---|---|---|
| P1 | **Les repères de temps n'apparaissent jamais** : délai de réponse, silences, paroles superposées, débit, pauses dans le texte. `getLinesOf` passe toujours `TurnTiming.NONE` ; seuls les exemples de Storybook en montrent. Pourtant l'écran affiche la légende « Repères de temps : … » | Calculer délais, silences et superpositions à partir de `startTime` et `endTime` des prises de parole, dans une classe de `ViewData/`. Débit et pauses dans le texte : plus tard, s'ils sont disponibles par prise de parole. D'ici là, masquer la légende et n'y citer que ce qui est affiché | `EncounterScreenDisplay.getLinesOf`, `EncounterTranscriptTab.tsx` |
| P1 | **Une séance sans sujet devient inaccessible.** L'accueil ne montre que les 5 dernières et l'onglet Sujets seulement celles qui ont un sujet. Une séance sans voix de sujet reconnue disparaît après 5 autres | Ajouter une liste complète des séances, ouverte par « Tout voir » à côté de « Récentes ». Maquette : `app/EncounterList`, avec les rangées de l'accueil | `HomeState`, `RecentEncounterPanel.tsx` |
| P1 | L'accueil ne relit ses séances récentes qu'à son premier affichage et à la fin d'un traitement. Une séance qui vient d'être enregistrée peut donc y manquer | Relire à chaque retour sur l'onglet, comme `PatientTabScreen` | `HomeScreen.tsx`, `HomeState` |
| P1 | L'accueil et la séance affichent « Sujet » pour tout le monde, donc la même lettre et la même couleur. L'onglet Sujets affiche « Sujet 3 » | Afficher le pseudonyme du sujet partout, avec `PatientDisplay.getPseudonymOf(rang)`. Ce rang est l'ordre de création du sujet, pas le numéro de séance. Sans sujet attribué, garder le libellé générique | `HomeState`, `EncounterScreenState`, `EncounterScreenDisplay.getPatientName` |
| Fait | La barre « Temps de parole » est à l'encre (`56ce01c4`) | Rien à corriger | `Encounter/Voice/SpeakerTimelineBar.tsx` |
| P1 | « Rechercher » et « Exporter » sont visibles sans effet | Exporter : voir 2.2. Rechercher : masquer, aucun écran n'est dessiné | `EncounterScreen.tsx` |
| P1 | « Trier » (Sujets) et « … » (fiche) sont sans effet | Masquer | `PatientListScreen.tsx`, `PatientSheetScreen.tsx` |
| P2 | Vos paroles sont alignées à droite | Tout aligner à gauche, comme la maquette | `DataDisplay/TranscriptEntry.tsx` |
| P2 | Le mini-résumé n'apparaît jamais dans la fiche sujet, alors qu'il est enregistré | Remplir `lastSummary` avec `findEncounterSummary` | `PatientSheetState`, `app/main/(subjects)/patient/[id].tsx` |
| P2 | La fiche sujet ignore le chargement et l'erreur : en cas d'échec, elle s'affiche vide | Afficher les deux états, déjà présents dans `PatientSheetSnapshot`, et relire à chaque retour | `app/main/(subjects)/patient/[id].tsx` |
| P2 | En cas d'échec, la séance affiche le message technique brut et aucun bouton de retour | Une phrase traduite, « Réessayer » et le retour | `app/main/(encounters)/encounter/[id].tsx` |
| P2 | « Séances précédentes » affiche un groupe vide quand il n'y en a pas | Masquer la section | `PatientSheetScreen.tsx` |
| P2 | « 1 séances » dans la fiche sujet | Ajouter la forme au singulier | `patientSheet.recognised` |
| P2 | Le résumé est en 14/20 | 16/24, `PaperInk.TEXT` : c'est un texte à lire | `EncounterSummaryTab.tsx` |
| P2 | Résumé en cours sans paragraphe : « en cours » et « aucun résumé » s'affichent ensemble | Garder seulement « en cours » | `EncounterSummaryTab.tsx` |
| P3 | Titre « Mercredi 4 novembre · 10:30 » | « Mercredi 4 nov. · 10:30 » | `encounterScreen.titleFormat` |
| P3 | Le filet d'un repère notable est presque invisible (`OCHRE_SOFT`) | `OCHRE_LINE` | `Layout/CueDivider.tsx` |
| P3 | Carte d'accueil : 4 entre les deux textes | 6 | `Home/RecordHero.tsx` |
| **P1, corrigé** | « Toutes les séances » et « Récentes » affichaient « mercredi · 17:00 » sans la date : deux mercredis sont impossibles à distinguer | Jour et mois, « 4 nov. · 17:00 » (`D MMM · HH:mm`), et l'année si ce n'est pas l'année en cours. Corrigé : `EncounterScreenDisplay.getPreviewDateOf`, `homeScreen.recentDateFormat` / `recentDateFormatOtherYear` | `homeScreen.recentDateFormat` (`fr.ts`, `en.ts`), `EncounterScreenDisplay.getPreviewDateOf` |

### 3.2 « À transcrire »

**Livré** : trois étapes Voix, Texte, Locuteurs, une bannière qui explique pourquoi la file attend (`QueueStatusBanner`, PR #10) et la tuile de l'accueil qui dit « En pause » quand la file attend (PR #11).

**Reste ouvert** : la durée restante (`remainingMinutes`, aucune estimation côté pipeline) et « Reprendre » (`onResume`, aucune relance à la demande d'une séance interrompue). Les deux props existent sur `QueueScreen` ; la route `app/main/(encounters)/queue.tsx` ne les passe pas.

### 3.3 Onglet Voix

**Livré** : registres de parole retirés (`b8ad904b`), phrase des deux changements et coche verte (`6bafa9a3`), courbes « Ses dernières séances » (PR #12). **Reste ouvert** : « Quand dans la séance » (point 3 de [prosody-missing.md](prosody-missing.md)).

| P | Constat | Correction attendue |
|---|---|---|
| P1 | « Registres de parole » affiche « Hachée / hésitante » ou « Lente / peu modulée ». Ce bloc n'est pas dans la maquette et ces mots jugent la personne | Retirer `VoiceRegistryList` de l'onglet. À défaut, des mots qui décrivent seulement le débit et les pauses |
| P2 | Titre : un changement, puis « et 1 autre changement » | Avec deux changements, les nommer dans une phrase : « Une voix plus aiguë, et plus de longues pauses. » À partir de trois, garder la forme actuelle |
| P2 | Rien ne change : phrase seule | Ajouter la coche verte et « Hauteur, pauses, volume et échanges dans son habitude. » |
| P2 | Détail : « Ses dernières séances » en barrette | Courbe à points de la maquette, quand la série existe (2.5) |
| P3 | « Quand dans la séance » absent | Attend les moments de la séance, point 3 de [prosody-missing.md](prosody-missing.md) |

### 3.4 Réglages

**Livré** (`35e75177`, `b8ad904b`, `c117db99`) : barre Voix à l'échelle, rangées inertes masquées (Sécurité, Profil), Stockage rempli, valeur de Traitement affichée.

| P | Constat | Correction attendue | Où |
|---|---|---|---|
| P1 | Page Voix : la barre est pleine dès 1 %. `speakerModelProgress` va de 0 à 100, `ProgressBar` attend 0 à 1 | Diviser par 100 dans la barre, garder le texte | `VoicePageScreen.tsx:75` |
| P1 | Sécurité : verrouillage automatique, mot de passe et kit ne font rien | Masquer les rangées jusqu'à leur branchement | `app/main/(settings)/settings-security.tsx` |
| P1 | Profil : « Modifier » la langue ne fait rien | Masquer | `ProfilePageScreen.tsx` |
| P2 | Stockage : trois rangées de modèles sans nom ni taille | Les remplir avec les données de 2.4, sinon masquer la section | `app/main/(settings)/settings-storage.tsx` |
| P2 | « Traitement » n'affiche aucune valeur | Afficher le choix enregistré (`processingTiming`) | `SettingsScreen.tsx` |

### 3.5 Démarrage

**Livré** : déverrouillage biométrie-first (`8712f588`), critères réels de l'appareil, police Parisienne (`15470096`).

| P | Constat | Correction attendue | Où |
|---|---|---|---|
| P2 | Déverrouillage : le mot de passe est toujours visible, Face ID est secondaire | Si la biométrie est active : bouton principal « Déverrouiller avec Face ID » et lien « Utiliser le mot de passe maître », qui ouvre le champ. Sinon, le champ directement. Nommer la biométrie selon l'appareil et garder la récupération | `UnlockGateScreen.tsx`, d'après `UnlockScreen.tsx` |
| P2 | Appareil incompatible : texte fixe | Afficher les critères : mémoire, système, processeur, avec la valeur du téléphone. « En savoir plus » seulement s'il ouvre une page | `DeviceIncompatibleScreen.tsx`, d'après `IncompatibleScreen.tsx` |
| P3 | Logo : l'écriture Parisienne n'est pas livrée, une police système la remplace | Ajouter la police | `theme/FontFamily.ts`, `Brand/Wordmark.tsx` |
| **P1, corrigé** | **Coffre à réinitialiser : le texte pouvait être faux au moment d'effacer.** L'écran s'ouvre aussi après un échec de démarrage ou de déverrouillage d'un coffre complet (`markBootAsFailed`). Il annonçait une configuration « jamais aboutie » et des « données locales inachevées », alors que `resetVaultFiles` supprime toute la base, donc toutes les séances | Deux textes selon la cause (`VaultRecoveryCause` : `InterruptedSetup` / `WontOpen`). Configuration interrompue : texte actuel. Coffre qui ne s'ouvre pas : « Le coffre ne s'ouvre pas », « Tiro n'arrive pas à ouvrir vos séances. Réessayez d'abord : rien n'a été effacé. », avec « Réessayer » en bouton principal et la réinitialisation en second. Confirmation : « Effacer toutes vos séances ? », encart « Transcriptions, résumés, sujets et mesures de voix seront perdus. Tiro n'en garde aucune copie ailleurs. », « Garder mes séances » en principal, « Tout effacer définitivement » en second, contour `DANGER` et texte `DANGER_INK` (`ButtonKind.DangerOutline`). Corrigé : `VaultRecoveryScreen`, `OrphanVaultResetState.cause` / `retry()` | `VaultRecoveryScreen.tsx`, `OrphanVaultResetState`, `vaultRecovery` (`fr.ts`, `en.ts`) |
| **P2, corrigé** | Le même écran affichait un message technique brut en anglais, par exemple « setup interrupted: the database exists without its keyfile » | Détail gardé dans les journaux uniquement (`ORPHAN_DETAILS`), plus rien à l'écran | `VaultRecoveryScreen.tsx`, `OrphanVaultResetState.ORPHAN_DETAILS` |

`UnlockScreen.tsx` et `IncompatibleScreen.tsx` ont été supprimés après ces reprises.

### 3.6 Textes

**Livré** (`c117db99`) : vouvoiement et textes FR corrigés, `en.ts` vérifié, `i18n-types.ts` à jour.

| Avant | Attendu |
|---|---|
| « tu » dans une dizaine de messages (micro, calibration, biométrie, réinitialisation, Wi-Fi) | « vous » partout |
| « Télécharger en cellular » | « Télécharger en données mobiles » |
| « détection dactivité vocale » | « détection d'activité vocale » |

## 4. Décisions prises

| Question | Décision (27/12/2026) |
|---|---|
| Modèles : étape d'installation ou page ? | Page ouverte depuis l'accueil, trois étapes d'installation conservées (2.4) |
| Peut-on enregistrer pendant le téléchargement ? | **Contradiction encore ouverte** : toujours bloqué (`isRecordDisabled={isDownloading}`), à trancher (2.4) |
| Qui confirme une nouvelle voix ? | Création automatique puis confirmation (`isConfirmed`, `suggestedPatientId`) — 2.3 B livré |
| Où retrouver toutes les séances ? | « Tout voir » → `/main/encounters` — 3.1 livré |
| À quoi ressemble le choix d'un sujet ? | Recherche et liste dans la même feuille — 2.1 et 2.3 livrés |
| Registres de parole ? | Retirés — 3.3 livré |
| Nom d'un sujet | Pseudonyme numéroté + `memorableLabel` symbolique optionnel, proposé par le LLM local — 2.6 |

La maquette a été mise à jour le 27/12/2026 : trois étapes d'installation, étapes du suivi, page Modèles, sélecteur de sujet (`app/SubjectPickerBefore`, `app/SubjectPickerAnalysis`), liste de toutes les séances (`app/EncounterList`) et carte sans voix proche (`app/NewVoiceNoMatch`).

Deux options restent dessinées mais masquées dans l'app, car elles ne fonctionnent pas encore : « Ne pas déranger » (2.1) et « Masquer les noms propres » (2.2). **En cas d'écart, ce document l'emporte sur le canvas.**

## 5. Vérification

Pour chaque écran :

1. Un test par méthode publique et par branche des nouveaux `State`.
2. Une story par état.
3. `pnpm run type-check`, `pnpm run naming:check`, puis les tests concernés.
4. Un parcours complet sur iOS et Android, avec un petit écran et du texte agrandi : les feuilles 2.1 et 2.2 défilent.
5. Une capture comparée à la maquette.

Les écrans §2.1 à §2.5 et §3 sont livrés et ont été vérifiés sur iPad Pro le 27/12 (passe 2). §2.6 suit les mêmes règles : tests, stories, `naming:check`, parcours sur appareil.
