# DESIGN.md : aligner l'app sur la maquette V1

Document de passation. État du code : branche `dev`, commit `516a84da`, le 27/12/2026.

**Statut au 27/12/2026 : les parties 1, 2 (§2.1 à §2.6) et 3 sont livrées** (PR #4 à #12 pour §2.1–§2.5 et §3, vérifiées sur iPad Pro le 27/12 ; §2.6 et les derniers correctifs P1 sur la branche `feat/voice-identification`). Ce document reste la spécification de référence de ce qui est en place.

**Au 28/12/2026, §2.8 est livré pour son périmètre pré-MDR (champ de question, passages, évolution) ; il reste à coder : §2.9.** Liste de tous les cadres et ordre conseillé : 1.4.

- Partie 1 : le branchement de **tous** les écrans, un par un — livrée.
- Partie 2 : les écrans à brancher — §2.1 à §2.8 et §2.10 livrés (2.6 : Bloc Accueil « Nouveau sujet à identifier » et nommage symbolique ; 2.7 : cercle de voix et niveau du micro ; 2.8 : interrogations des séances, pré-MDR ; 2.10 : rouvrir le coffre avec le kit).
- Partie 3 : les corrections des écrans déjà branchés — livrée ; les deux P1 restants (date des listes §3.1, coffre §3.5) sont corrigés.

Les trois défauts les plus graves relevés avant ces lots — les repères de temps du transcript n'arrivaient jamais, une séance sans sujet devenait inaccessible, tous les sujets portaient le même nom sur l'accueil et la séance — sont corrigés (3.1).

**Encore ouverts** :

- les notes comparées à la séance (2.9), dessinées mais pas codées ; les thèmes automatiques de G4 (2.8) restent en attente d'avis MDR ;
- la durée restante et le bouton « Reprendre » sur `QueueScreen` (3.2) ;
- le masquage des noms propres dans `ExportSheet` (2.2) ;
- « Quand dans la séance » (3.3) ;
- « Ne pas déranger » avant la séance (2.1).

| Partie | État | Restes |
|---|---|---|
| §1.1–§1.3 branchement | Livré (PR #4 à #8) | — |
| §2.1 Avant la séance | Livré — `app/main/(recording)/pre-encounter.tsx`, `PreEncounterState` | — |
| §2.2 Export | Livré — `app/main/(encounters)/encounter-export/[id].tsx`, `EncounterExportState`, `EncounterDocumentExporter` | masquage des noms propres |
| §2.3 Suivi de l'analyse | Livré — `app/main/(encounters)/analysis/[id].tsx`, `EncounterAnalysisState` ; A lecture seule et B confirmation du sujet | — |
| §2.4 Modèles | Livré — `app/main/(settings)/models.tsx`, `ModelsScreenState` ; blocage de l'enregistrement et textes d'installation (28/12) | — |
| §2.5 Sa voix au fil des séances | Livré (PR #12) — `VoiceHistoryLoader`, `app/main/(encounters)/voice-history/[id].tsx` | — |
| §2.6 Identification et nommage | Livré — `app/main/(encounters)/identify/[encounterId].tsx`, `VoiceIdentificationState`, `HomeSubjectPromptLoader`, `PseudonymSuggester` | — |
| §2.7 Cercle de voix (enregistrement) | Livré — `RecordingStage`, `VoiceLevelTracker`, `VoiceLevelCircle`, événement `onVoiceLevelChanged` natif | vérifications sur appareil (seuils, autonomie, deux voix) |
| §2.8 Interroger les séances d'un sujet | Livré (pré-MDR) — `app/main/(subjects)/subject-search/[id].tsx`, `SubjectSearchState`, `SubjectAskFormatter`, `SubjectPassageFormatter`, `SubjectEvolutionFormatter`, `SubjectNoticeFormatter`, `EmbeddingIndexPreparer` | thèmes de G4 en attente d'avis MDR (champ seul livré) |
| §2.9 Notes et comparaison | **À coder** — dessiné le 28/12/2026 | tout, dépend de J6 |
| §2.10 Rouvrir avec le kit | Livré — `app/(boot)/kit-code.tsx`, `app/(boot)/kit-new-password.tsx`, `app/(boot)/kit-missing.tsx`, `KitRecoveryState` | — |
| §3 Écarts | Livré (PR #4 à #11), P1 dates et coffre sur `feat/voice-identification` | 3.2, « Quand dans la séance » (3.3) |

## 0. À lire avant de commencer

### La source de vérité

- Canvas : [Tiro Scribe — design V1](https://claude.ai/artifact/UgcLhgJ9aMoScgJqbnnj97), page **« App V1 »**. Une lettre par parcours : A premier lancement, B ouvrir le coffre, C accueil, D enregistrer, E transcrire et reconnaître, F lire une séance, G sujets, H réglages. Même numéro = même écran dans un autre état.
- La recherche sémantique (2.8, cadres G4 à G6) et les notes comparées (2.9, cadres F6 et F7) **font partie de la V1** : jalon J6, spécifié dans [EMBEDDINGS.md](EMBEDDINGS.md).
- Si vous n'avez pas accès au canvas, ce document suffit pour la partie 2 : les textes y sont recopiés. Pour 2.8 à 2.10, tailles et couleurs suivent les jetons ci-dessous et les écrans voisins.
- Les cadres à coder portent « À CODER » dans leur titre. La liste complète, avec l'état de chaque écran, est en 1.4.
- Les noms (« Sujet Lotus »), dates et chiffres des maquettes sont des exemples. Ne les écrivez pas en dur.

### Les limites du travail

- **Ne pas modifier `src/Pipeline/`** pour ces corrections. Quand un écran a besoin d'une donnée absente, le document le dit et propose un affichage sans elle. Seule exception : §2.6 ajoute un champ à `Patient` (`memorableLabel`) et une proposition de noms par le LLM local, sans toucher au graphe des steps.
- **Aucune commande sans effet.** Un bouton, un interrupteur ou une promesse n'apparaît que s'il fonctionne. Sinon on le masque.
- Pas d'Incognito, pas de sauvegarde serveur, pas de compte en ligne.
- Le rouge est réservé à l'enregistrement. Exception déjà en place : les encarts d'erreur (`Tone.Danger`), et l'effacement définitif du coffre (3.5).
- Tests, `Localization/`, `pnpm run naming:check` restent obligatoires, et aucun commit sans accord explicite.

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
| Bienvenue | `app/(boot)/onboarding.tsx` | Branché | rien ; pas de « J'ai un kit de récupération » ici : le kit s'utilise depuis le déverrouillage (2.10) |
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

### 1.4 Tous les cadres de la maquette

Relevé du 28/12/2026. « Intégré » reprend les statuts de ce document, sans nouvelle vérification dans l'app.

**Ordre conseillé pour ce qui reste**

1. Recherche sémantique (2.8), puis notes et comparaison (2.9) : avec J6, après l'avis MDR pour les thèmes et la comparaison.

| N° | Écran | Cadre | État | Section |
|---|---|---|---|---|
| A1 | Lancement | `v1/Launch` | Intégré | — |
| A2 | Appareil incompatible | `v1/Incompatible` | Intégré | — |
| A3 | Bienvenue | `v1/Welcome` | Intégré | — |
| A4 | Créer le coffre | `v1/Account` | Intégré | — |
| A5 | Calibrer sa voix | `design/Voice` | Intégré | — |
| A6 | Kit de récupération | `v1/RecoveryKit` | Intégré | — |
| A7 | Installation des modèles | `v1/Models` | Intégré | 2.4 |
| B1 | Déverrouillage | `v1/Unlock` | Intégré | — |
| B1 | Déverrouillage — mot de passe | `app/UnlockPassword` | Intégré | — |
| B2 | Configuration inachevée | `app/VaultReset` | Intégré | — |
| B2 | Configuration inachevée — confirmation | `app/VaultResetConfirm` | Intégré | — |
| B3 | Le coffre ne s’ouvre pas | `app/VaultWontOpen` | Intégré | — |
| B3 | Le coffre ne s’ouvre pas — confirmation | `app/VaultWontOpenConfirm` | Intégré | — |
| B4 | Rouvrir avec le kit | `app/KitCode` | Intégré | — |
| B4 | Rouvrir avec le kit — nouveau mot de passe | `app/KitNewPassword` | Intégré | — |
| B4 | Rouvrir avec le kit — sans le kit | `app/KitMissing` | Intégré | — |
| B4 | Rouvrir avec le kit — autres cas | `app/KitStates` | Intégré | — |
| C1 | Accueil — aucune séance | `design/HomeEmpty` | Intégré | — |
| C1 | Accueil — installation des modèles | `design/HomeInstalling` | Intégré | 2.4 |
| C1 | Accueil — installation des modèles, autres cas | `design/HomeInstallStates` | Intégré | 2.4 |
| C1 | Accueil | `design/Home` | Intégré | — |
| C1 | Accueil — nouveau sujet à identifier | `identify/HomeIdentify` | Intégré | — |
| C1 | Accueil — premier sujet à nommer | `identify/HomeName` | Intégré | — |
| C2 | Toutes les séances | `app/EncounterList` | Intégré | — |
| D1 | Avant la séance | `design/PreSession` | Intégré, reste : « Ne pas déranger », pas dessiné | 2.1 |
| D1 | Avant la séance — choisir le sujet | `app/SubjectPickerBefore` | Intégré | — |
| D2 | Enregistrement | `record/CircleTry` | Intégré | 2.7 |
| D3 | Séance enregistrée | `v1/SessionSaved` | Intégré | — |
| E1 | À transcrire — en attente de la charge | `app/QueueWaiting` | Intégré | — |
| E1 | À transcrire — en cours | `design/Queue` | Intégré, reste : durée restante et « Reprendre », pas dessinés | 3.2 |
| E2 | Suivi de l’analyse — voix proche d’un sujet | `v1/Analysis` | Intégré | — |
| E2 | Suivi de l’analyse — aucune voix proche | `app/NewVoiceNoMatch` | Intégré | — |
| E2 | Suivi de l’analyse — choisir le sujet | `app/SubjectPickerAnalysis` | Intégré | — |
| E3 | Identifier la voix | `identify/IdentifyVoice` | Intégré | — |
| E3 | Identifier la voix — nommer le sujet | `identify/IdentifyName` | Intégré | — |
| E3 | Identifier la voix — autres cas | `identify/IdentifyStates` | Intégré | — |
| F1 | Transcription | `app/EncounterTranscript` | Intégré | — |
| F2 | Voix | `prosody/CSummary` | Intégré | — |
| F2 | Voix — autres cas | `prosody/CStates` | Intégré | — |
| F3 | Détail d’un changement | `prosody/CDetail` | Intégré, reste : « Quand dans la séance » | 3.3 |
| F4 | Résumé | `app/EncounterSummary` | Intégré, reste : rangée « Vos notes » | 2.9 |
| F5 | Exporter | `v1/Export` | Intégré, reste : masquage des noms propres, pas dessiné | 2.2 |
| F6 | Vos notes | `notes/EncounterNotes` | **À coder** | 2.9 |
| F7 | Vos notes et la séance | `notes/NotesCompared` | **À coder** | 2.9 |
| F7 | Vos notes et la séance — autres cas | `notes/NotesStates` | **À coder** | 2.9 |
| G1 | Sujets | `v1/Subjects` | Intégré | — |
| G2 | Fiche d’un sujet | `v1/Subject` | Intégré, rangée « Interroger ses séances » livrée | — |
| G3 | Sa voix au fil des séances | `prosody/CSubjectVoice` | Intégré | — |
| G4 | Interroger ses séances | `search/SubjectInsights` | Livré (pré-MDR : champ seul) | thèmes en attente MDR |
| G4 | Interroger ses séances — autres cas | `search/SearchStates` | Livré | — |
| G5 | Réponse à une question | `search/SubjectAsk` | Livré | — |
| G6 | Évolution d’un thème | `search/SubjectEvolution` | Livré | — |
| H1 | Réglages | `v1/Settings` | Intégré | — |
| H2 | Votre profil | `v1/SettingsProfile` | Intégré | — |
| H3 | Sécurité | `v1/Security` | Intégré | — |
| H4 | Modèles et stockage | `v1/Storage` | Intégré | — |
| H5 | Traitement | `v1/Processing` | Intégré | — |
| H6 | Recalibrer ma voix | `app/SettingsVoice` | Intégré | — |

`palette/PaperInk` et `palette/Logo` décrivent l'identité, pas des écrans.

## 2. Écrans dessinés, branchés ou à coder

**Statut (28/12/2026) : §2.1 à §2.8 et §2.10 livrés** (PR #4 à #12, `feat/voice-identification`, `feat/unlock-recovery-kit`, J6) ; **§2.9 à faire**, thèmes automatiques de §2.8 en attente d'avis MDR.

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
| Espace libre | existe | `HomeState.availableDiskBytes`, `HomeFormatter.getFreeSpace` |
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
| Transcript | existe | `EncounterScreenFormatter.getLines(speechTurns)` : voix, heure, texte |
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
| Voix | groupe « voix » de `QueueFormatter.STAGE_STEPS` | aucun |
| Texte | `StepKey.Asr` | aucun |
| Locuteurs | `StepKey.SpeakerAttribution` | « Vous et une autre voix », seulement si deux voix sont trouvées |
| Audio détruit | règle de `StepGraph.isAudioConsumed` | « Plus aucune trace sonore de la séance » |
| Sujet reconnu | `encounter.getPatientId()` | pseudonyme du sujet |
| Mini-résumé | `StepKey.EncounterSummary` | « À la demande, depuis la séance » si aucun n'est demandé |

- Supprimer « Déchiffrement ». Ne pas afficher « Parakeet v3 » ni « traitées en 6 min ».
- **Attention à « Audio détruit ».** `isAudioConsumed` dit que l'audio n'est plus utile, pas que le fichier est effacé : un échec d'effacement est seulement journalisé. Vérifier que le fichier n'existe plus avant d'afficher la coche.
- La construction des étapes est privée dans `QueueFormatter` : l'extraire pour que les deux écrans partagent la même règle.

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

**Statut (28/12/2026) : livré** — page `app/main/(settings)/models.tsx` (`ModelsScreen`, `ModelsScreenState`), ouverte depuis `DownloadPanel` ; Réglages › Stockage rempli ; trois étapes d'installation conservées ; l'enregistrement reste bloqué tant qu'un modèle manque (`HomeState`, `ModelInstallSummary`, `HomeFormatter`), avec les quatre états de l'accueil et la phrase sous la ligne Wi-Fi.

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

**Décidé le 28/12/2026 : on n'enregistre pas tant que les modèles ne sont pas tous installés**, que le téléchargement soit en cours, en pause, en échec ou pas commencé. `isRecordDisabled={isDownloading}` ne couvre que le premier cas : à élargir. Il manque aussi l'explication à l'écran : le bouton est grisé, mais dit toujours « Démarrer une séance · Micro prêt ». À corriger :

- **Accueil** (maquette `design/HomeInstalling`) : la carte devient claire (`#F1EFEC`), le point gris, sans rouge ni simple opacité. Titre « Bientôt prêt à enregistrer », détail « Dès que l'installation est terminée. » Rien ne s'ouvre à l'appui.
- **Panneau de téléchargement** : « Installation des modèles », « 673 Mo sur 4,4 Go », barre de l'ensemble et non du modèle en cours, qui repartirait à zéro à chaque modèle. Un appui ouvre la page Modèles.
- **Page Modèles** (maquette `v1/Models`), sous la ligne Wi-Fi : « Vous pourrez enregistrer dès que l'installation est terminée. Elle continue si vous quittez cette page. »
- À la fin, la carte redevient active d'elle-même, sans message.

**Les autres cas** (maquette `design/HomeInstallStates`) : la carte reste claire, le panneau au-dessus porte l'action.

| Cas | Panneau | Carte |
|---|---|---|
| Pas encore installés | « Les modèles ne sont pas installés », « 4,4 Go à télécharger, une seule fois, en Wi-Fi. », bouton « Installer » | « Pas encore prêt à enregistrer », « Installez d'abord les modèles. » |
| Connexion perdue | « Installation en pause », « 673 Mo sur 4,4 Go. Elle reprendra au retour du réseau. » | « Bientôt prêt à enregistrer », « Dès que l'installation est terminée. » |
| Échec | « L'installation n'a pas abouti », « Ce qui est déjà téléchargé est gardé. », bouton « Réessayer » | « Pas encore prêt à enregistrer », « Relancez l'installation. » |

- Les tailles viennent du catalogue, jamais écrites en dur.
- Les séances déjà enregistrées restent consultables.

- [x] Dans chacun de ces cas, aucun chemin ne mène à l'enregistrement, et le bouton redevient actif dès la fin de l'installation.

**États.** En attente, en cours, prêt, plus deux que le composant n'a pas : échec avec « Réessayer », et réseau refusé, qui renvoie vers `WifiRequiredModal`.

**Terminé quand**

- [x] Les quatre rangées avancent avec les vrais téléchargements et survivent à une fermeture de la page.
- [x] Couper le réseau montre un état clair et la reprise fonctionne.
- [x] Le texte sur l'enregistrement dit vrai.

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
- Ce point est soldé par `32bd4f91` ; « Ses dernières séances » (3.3) lit la même série.

### 2.6 Bloc Accueil « Nouveau sujet à identifier » et nommage symbolique (*« L'homme aux loups »*)

**Statut (27/12/2026) : livré** (branche `feat/voice-identification`) — `SubjectPromptPanel`, `HomeSubjectPromptLoader`, `VoiceIdentificationScreen`, `VoiceIdentificationState`, `PseudonymSuggester` / `PseudonymPrompt`, `Patient.memorableLabel`.

**But.** Un sujet provisoire (`Patient.isConfirmed = false`) ne se confirme que depuis l'écran d'analyse (`/main/analysis/[id]`), qui n'est ouvert que par la file ou par une séance encore en attente. Une séance terminée au sujet provisoire est donc définitive sans confirmation, et la phrase « Vous pourrez corriger plus tard depuis la séance » ne mène nulle part. Côté nom, un sujet n'a que son pseudonyme numéroté (« Sujet 1 ») : rien pour le reconnaître dans la liste. On rend la confirmation visible depuis l'accueil et on donne au sujet un nom symbolique choisi par le thérapeute, jamais une identité.

**Principe.** Aucun nom réel n'est demandé ni stocké. Le nom proposé est un **motif narratif** de 2 à 4 mots (« L'homme aux loups »), produit par le LLM local à partir du premier résumé de la séance : jamais un nom propre, un lieu, une profession, un âge ni un identifiant. Le thérapeute garde la proposition ou la réécrit. Le nom s'affiche partout à la place du pseudonyme si `Patient.memorableLabel` est renseigné ; sinon le pseudonyme reste (`PatientFormatter.getPseudonym(rang)`). La couleur du sujet ne dépend pas du libellé (clé stable du sujet, jamais le nom affiché) et le `displayRank` ne bouge jamais au nommage.

**Maquettes** (rangées C et E du canvas) :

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
3. La **1ʳᵉ ligne du mini-résumé** : première ligne de `EncounterSummary.text` (`EncounterSummaryFormatter.paragraphs`) quand le résumé est complet ; sinon l'extrait du transcript (premier tour, même règle que `EncounterPreviewLoader`). Deux lignes au plus.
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
| Candidat proche | existe | `Encounter.getSuggestedPatientId()` → `PatientFormatter.getPseudonym(rang)` |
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
| Champ libre et nom retenu | livré | `Patient.memorableLabel` + `PatientFormatter.getDisplayName` (libellé s'il existe, pseudonyme sinon) ; `PatientRepository.setMemorableLabel` |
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

**Statut (28/12/2026) : livré** — événement natif `onVoiceLevelChanged` (`VoiceLevelMeter` Kotlin/Swift), `VoiceLevelTracker`, `VoiceLevelFormatter`, `VoiceLevelCircle`, `VoiceLevelScaleRing`, `VoiceLevelIndicator`, `RecordingStage`. Restent à vérifier sur appareil : seuils, tenue à deux voix et autonomie.

**But.** Voir d'un coup d'œil que le micro entend la voix, et si elle est **un peu faible**. Aujourd'hui, les trois cercles de `RecordingStage` sont fixes : rien ne montre le niveau.

**Principe : séparer la lecture du mouvement.** Une mesure qui bouge sans arrêt est illisible.

1. **La lecture, stable.** Trois cercles pointillés fixes, « faible », « idéal » et « fort », servent de réglette. Celui du niveau actuel devient un **trait plein coloré**, et son nom passe en blanc gras. C'est lui qui répond à « le téléphone est-il assez près ? ». Il ne change que si le niveau change durablement, et il tient pendant les silences.
2. **La voix, en fond.** Un disque plein, sans contour et très transparent, grossit et rétrécit avec la voix. Il montre seulement que le micro entend ; il ne sert pas à lire le niveau.

Pas d'onde, pas de rond qui s'élargit, pas de dégradé ni de flou. L'ensemble reste **discret** : il ne doit pas attirer l'œil pendant la séance.

**Ton : indicatif, jamais directif.** Le niveau idéal est un repère, pas un minimum : en dehors, la séance s'enregistre et se transcrit quand même. Pas d'impératif, pas de « trop », pas de flèche ni de signe d'alerte. Pour une voix un peu faible ou un peu forte, le texte commence par « L'enregistrement continue. »

**Maquette :** `record/CircleTry` (cadre D2 du canvas). Démo animée, en boucle de 26 s : niveau idéal, silence (la lecture tient), voix un peu faible, voix un peu forte.

**Les quatre niveaux**

| Niveau (RMS) | Couleur | Titre | Texte |
|---|---|---|---|
| Silence, sous −50 dBFS | gris `#706C68` | « À l'écoute » | « Personne ne parle pour l'instant. » |
| Un peu faible, de −50 à −38 | ocre éteint `#B09B66` | « Voix un peu faible » | « L'enregistrement continue. Rapprocher le téléphone peut aider. » |
| Idéal, de −38 à −8 | vert éteint `#7FA393` | « Niveau idéal » | texte actuel (`recording.hint`) |
| Un peu forte, à partir de −8 | corail éteint `#B8826F` | « Voix un peu forte » | « L'enregistrement continue. Éloigner un peu le téléphone peut aider. » |

- **−38 dBFS** vient du code : `AsrInputNormalizer` vise −20 dBFS (`TARGET_RMS_DBFS`) avec 18 dB de gain au plus (`MAX_GAIN_DB`). En dessous, la voix n'atteint plus ce niveau, mais elle est quand même amplifiée et transcrite. Dériver le seuil de ces deux constantes, ne pas recopier « −38 ».
- **−50 dBFS** est `AsrInputNormalizer.SILENCE_FLOOR_DBFS`.
- **−8 dBFS** est une estimation, à régler sur appareil.
- Le titre reste gris clair (`#E2DFDB`) à tous les niveaux : seuls le cercle actif, le disque et la petite icône du titre prennent la couleur.
- La couleur ne porte jamais l'information seule : le titre, son icône (tiret pour le silence, coche pour le niveau idéal, simple point pour les deux autres) et la position du cercle actif la disent aussi. Ces couleurs manquent dans `PaperInk` : les y ajouter.

**Géométrie et mouvement** (cadre de 390 de large)

- Disque de la voix centré sur le chrono, sans contour, à 13 % d'opacité.
- **Trois cercles pointillés**, même centre : « faible » au rayon 111 (voix à −44 dBFS), « idéal » à 142 (−26 dBFS), « fort » à 176 (−6 dBFS). Trait 1,5, tirets `2 7`, `#F2F0EE` à 26 %. Fixes, dessinés par-dessus le disque.
- **Cercle actif** : même rayon, trait plein de 3, couleur du niveau, posé sur son pointillé. Passage d'un cercle à l'autre en fondu de 500 ms, sans changement de taille.
- **Leurs noms** : en 13, centrés en haut, juste au-dessus de leur pointillé. `#96918C`, et blanc demi-gras pour le niveau actif. Ignorés par le lecteur d'écran, qui lit le titre. Pas d'autre réglette.
- **Taille du disque : deux mouvements superposés**, pour qu'il vive comme une voix et non comme un métronome.
  - Le **souffle de la phrase** : le niveau lissé (montée environ 120 ms, descente environ 280 ms). Il porte à peu près un tiers de l'amplitude.
  - L'**accent des syllabes** : le niveau instantané, posé par-dessus, pour le reste.
- La valeur obtenue n'est jamais appliquée directement : elle est la **cible d'un ressort**. En montée : vif, avec un léger dépassement (pulsation 34 rad/s, amortissement 0,7). En descente : plus lent, presque sans rebond (20 rad/s, 0,9). Jamais d'interpolation linéaire. Le retard du cercle sur la voix est d'environ 50 ms dans la maquette ; viser moins de 100 ms sur appareil, micro compris.
- Rayon visé pour une voix soutenue : `92 + 88 × ((dBFS + 55) / 51)`, la fraction étant bornée entre 0 et 1. Au repos 92, donc jamais plus petit que le chrono ; borner à 186, rebond compris, donc jamais sur le message.
- **Couleur** : le cercle actif et le disque prennent la couleur de la lecture stable, jamais celle du niveau instantané.
- Ces durées viennent d'une voix simulée : à régler sur appareil, avec de vraies voix.
- Ce cercle remplace les trois cercles rouges actuels. Le rouge reste au point du badge « Enregistrement chiffré ».

**Règles de la lecture**

- Le cercle actif, le titre et le texte changent **ensemble**, jamais séparément.
- La lecture change après **2 s de parole** à un autre niveau (1 s pour la toute première). Un silence ne compte pas et ne remet rien à zéro.
- Un silence ne change rien : la dernière lecture reste affichée. « À l'écoute », sans cercle actif, n'apparaît qu'avant la première voix et après 20 s sans parole.
- Sur appareil, partir du niveau médian de la parole récente (environ 5 s), avec une marge de 2 à 3 dB autour des seuils, pour ne pas osciller entre deux cercles.
- **À vérifier : deux voix à des distances différentes.** Si une personne est près du téléphone et l'autre loin, la lecture peut alterner. À tester à deux ; si c'est le cas, afficher le niveau de la voix la plus faible.

**Branchement**

- **Niveau du micro : absent aujourd'hui.** `secure-recorder` n'émet que `onRecordingStatusChanged`. Ajouter un événement de niveau (RMS en dBFS, environ 30 fois par seconde, pour que la taille suive les syllabes) calculé dans la boucle de capture, à l'identique sur iOS et Android, avec les tests des deux côtés. Seul le nombre sort du module : jamais d'échantillons, rien sur disque, rien dans les logs.
- Ne pas passer par `startLivePcmStream` : ce flux sert déjà à `LivePcmPump`.
- La décision (lecture stable, 2 s, silences, message) vit dans une classe d'état testée, pas dans l'écran. `RecordingStage` reçoit le résultat et dessine.
- Dessin avec `react-native-svg` et `react-native-reanimated`, déjà installés. Pas de nouvelle dépendance.
- Textes dans `Localization/`, en français et en anglais.

**États**

- En pause : disque gris au repos, aucun cercle actif, titre « En pause », texte « Rien n'est enregistré. ».
- Écran éteint ou app en arrière-plan : ni animation ni événement de niveau ; l'enregistrement continue.
- « Réduire les animations » activé : le disque ne bouge plus ; le cercle actif, le titre et le texte suffisent.
- Niveau indisponible : disque gris au repos, aucun cercle actif et texte actuel, jamais « Voix un peu faible » par défaut.
- Micro refusé : inchangé (2.1).

**À décider.** Un cercle qui bouge pendant toute la séance peut distraire la personne en face. Proposition : le calmer après 30 s au niveau idéal et le réveiller si la voix devient un peu faible. Pas encore dessiné : ne pas le coder avant accord.

**Terminé quand**

- [ ] À voix normale, téléphone posé sur la table, le cercle « idéal » est actif, et le disque suit la voix.
- [ ] Téléphone éloigné ou micro couvert : le cercle « faible » devient actif après 2 s de parole, avec son message.
- [ ] Sans rien bouger, la lecture reste la même pendant une minute de conversation, silences compris.
- [ ] À deux personnes, à des distances différentes, la lecture n'alterne pas.
- [ ] Une minute de silence ne déclenche aucun message.
- [ ] Les seuils ont été vérifiés sur un iPhone ou iPad et sur un Android.
- [x] Chaque niveau, chaque seuil et la règle des 2 s ont leur test.
- [ ] L'autonomie sur une séance d'une heure, écran allumé, a été comparée avant et après.

### 2.8 Interroger les séances d'un sujet

**Statut (28/12/2026) : livré pour le périmètre pré-MDR** — `app/main/(subjects)/subject-search/[id].tsx`, `SubjectSearchState`, `SubjectAskFormatter`, `SubjectPassageFormatter`, `SubjectEvolutionFormatter`, `SubjectNoticeFormatter`, `EmbeddingIndexPreparer` ; recherche hybride `TranscriptSearch` ([EMBEDDINGS.md](EMBEDDINGS.md) § 7). Les thèmes automatiques de G4 restent en attente d'avis MDR : le champ de question libre est livré seul.

| Cadre | Maquette | Rôle |
|---|---|---|
| G2 | `v1/Subject` | Carte de deux rangées sous les chiffres : « Interroger ses séances », « Sa voix au fil des séances » |
| G4 | `search/SubjectInsights` | Poser une question, voir les thèmes qui reviennent |
| G4, autres cas | `search/SearchStates` | Préparation, rien trouvé, une seule séance, échec |
| G5 | `search/SubjectAsk` | Réponse ponctuelle (`searchTopK`) |
| G6 | `search/SubjectEvolution` | Évolution d'un thème (`searchEvolution`) |

**Règle commune.** Tiro montre ce qui a été dit et quand ; il n'en tire aucune conclusion. Pas de « en hausse » ni de « en baisse », pas de jugement, pas de phrase sans passage daté derrière. Les comptes et les dates sont calculés par le code, pas par le LLM.

- **G4.** Champ de question, deux exemples appuyables, puis les thèmes. Une barre par séance, de la plus ancienne à la plus récente ; un trait clair quand le thème est absent. Sous le nom : « 5 séances sur 12 ». Un appui sur un thème ouvre G6.
- **G5.** La question en bulle, « 7 passages dans 5 séances », les trois passages les plus proches, puis « Voir les 4 autres passages ». Étiquette « Mot exact » (trouvé par FTS5, mot surligné) ou « Sens proche » (trouvé par les vecteurs, **sans surlignage** : on ne sait pas quel mot a compté). « Voir l'évolution, séance par séance » ouvre G6.
- **G6.** Ordre chronologique. Point plein : thème présent, avec son passage le plus proche. Point creux : thème absent ; les absences qui se suivent tiennent en une ligne. Une séance à plusieurs passages propose « Voir les 2 passages ».
- « Ouvrir dans la séance » ouvre la transcription à l'horodatage du passage.
- Une question reste sur l'écran, jamais dans les logs.
- Séances pas encore indexées : la recherche fonctionne déjà sur les autres, et l'écran le dit.

**Textes** (les nombres, dates et thèmes sont des exemples)

| Écran | Textes |
|---|---|
| G4 | « Interroger ses séances », « 12 séances · depuis le 27 mai ». Champ : « Quand a-t-il parlé de sa sœur ? ». Exemples : « Comment a évolué son sommeil ? », « De quoi a-t-il parlé la dernière fois ? ». « Thèmes qui reviennent », « de mai à novembre ». Pied : « Une barre par séance : plus elle est haute, plus le thème y revient. Calculé sur ce téléphone, rien n'est envoyé. » |
| G5 | « 7 passages dans 5 séances », « Voici les plus proches de votre question. » Pied : « Recherche par le sens, sur ce téléphone. Rien n'est envoyé. » |
| G6 | « Sa sœur · 5 séances sur 12 », « Première mention le 24 juin, dernière le 4 novembre. », « Séance par séance ». Absences : « 21 octobre · thème absent », « Du 8 juillet au 26 août · absent de 4 séances ». Pied : « Tiro montre ce qui a été dit, et quand. Il n'en tire aucune conclusion. » |
| Séances en préparation | « 9 séances sur 12 sont prêtes », « Les 3 autres seront ajoutées pendant la charge. Vous pouvez déjà poser une question. » |
| Rien trouvé | « Aucun passage proche », « Rien ne correspond dans ses 12 séances. Essayez avec d'autres mots. » |
| Une seule séance | « L'évolution se lit à partir de deux séances », « Vous pouvez déjà retrouver un passage de la première. » |
| Échec | « La recherche n'a pas abouti », « Vos séances sont intactes. », « Réessayer » |

« il », « sa » : le genre du sujet n'est pas connu. Les questions d'exemple livrées doivent rester neutres, par exemple « Quand a-t-on parlé du travail ? ».

**À décider avant de coder.** D'où viennent les thèmes de G4 : des résumés persistés (synthèse longitudinale) ou d'une liste choisie par le thérapeute. Proposition : les résumés persistés. Cette synthèse demande un avis MDR avant livraison ; sans lui, livrer G4 avec le champ seul (fait : champ libre et deux exemples appuyables, barres de thèmes non livrées).

**Terminé quand**

- [x] Une question ponctuelle et une question d'évolution donnent chacune leur écran.
- [x] Chaque passage s'ouvre au bon endroit de la transcription.
- [x] Une séance sans le thème apparaît comme absente, jamais masquée.
- [x] Les quatre autres cas ont leur story et leur test.

### 2.9 Vos notes et la séance

**Statut (28/12/2026) : dessiné, à coder avec J6** ([EMBEDDINGS.md](EMBEDDINGS.md) § 8, résumé comparé).

| Cadre | Maquette | Rôle |
|---|---|---|
| F4 | `app/EncounterSummary` | Rangée « Vos notes » sous le résumé |
| F6 | `notes/EncounterNotes` | Écrire ses notes |
| F7 | `notes/NotesCompared` | Les différences entre les notes et la transcription |
| F7, autres cas | `notes/NotesStates` | Pas encore transcrite, en cours, aucune différence, échec |

- **F6.** Texte libre, une note par séance (jamais une note par sujet). Enregistrement automatique, « Enregistré » en haut à droite. On peut écrire avant la fin de la transcription. « Comparer avec la séance » est inactif si la note est vide.
- **F7.** Trois groupes, dans cet ordre : « Dit en séance, pas dans vos notes », « Dans vos notes, pas dans le texte », « Dans les deux ». Chaque élément dit en séance porte sa citation et son horodatage, vérifiés par le code.
- « Ajouter à mes notes » ajoute une ligne à la fin, à la demande seulement. Tiro ne modifie jamais les notes de lui-même.
- **Ton.** « Des différences, pas des oublis ». Jamais « oublié », « manqué » ni « important », et aucun classement par importance : l'ordre est celui de la séance.
- Notes chiffrées dans la base, effacées avec la séance, jamais dans les logs.
- Quand F6 est livré, l'accueil vide peut de nouveau annoncer « vos notes ».

**Textes**

| Écran | Textes |
|---|---|
| F4 | « Vos notes », « Les écrire, puis les comparer à la séance » |
| F6 | « Vos notes », « Sujet Lotus · mercredi 4 nov. · 10:30 », « Enregistré », « Comparer avec la séance ». Pied : « Enregistrées au fur et à mesure, chiffrées sur ce téléphone. Tiro ne les modifie jamais. » |
| F7 | « Vos notes et la séance ». Actions : « Ouvrir dans la séance », « Ajouter à mes notes ». Sous le deuxième groupe : « Une observation ou une idée à vous n'apparaît pas dans la transcription. » Pied : « Des différences, pas des oublis : à vous de juger ce qui compte. » |
| Pas encore transcrite | « La comparaison attend la transcription », « Vos notes sont enregistrées. Branchez le téléphone pour lancer la transcription. » |
| En cours | « Comparaison en cours… », « Vous pouvez quitter cet écran. » |
| Aucune différence | « Tout se retrouve des deux côtés », « Aucune différence entre vos notes et la transcription. » |
| Échec | « La comparaison n'a pas abouti », « Vos notes et la séance sont intactes. », « Réessayer » |

**À décider avant de coder.** La comparaison demande un avis MDR avant diffusion. F6 peut être livré seul : dans ce cas, masquer « Comparer avec la séance » et écrire « Les écrire et les garder avec la séance » sous « Vos notes » en F4.

**Terminé quand**

- [ ] Une note survit à la fermeture de l'app et reste liée à sa séance.
- [ ] Chaque citation de F7 existe dans la transcription, au bon horodatage.
- [ ] Une séance sans différence le dit simplement.
- [ ] Les quatre autres cas ont leur story et leur test.

### 2.10 Rouvrir le coffre avec le kit

**Statut (28/12/2026) : livré** — `app/(boot)/unlock.tsx` (lien « Mot de passe oublié ? »), `app/(boot)/kit-code.tsx`, `app/(boot)/kit-new-password.tsx`, `app/(boot)/kit-missing.tsx`, `KitRecoveryState`, `PasswordStrengthFormatter`.

| Cadre | Maquette | Rôle |
|---|---|---|
| B1, mot de passe | `app/UnlockPassword` | Champ, erreur « Mot de passe maître incorrect. », lien « Mot de passe oublié ? » |
| B4 | `app/KitCode` | Saisir le code |
| B4, nouveau mot de passe | `app/KitNewPassword` | Remplacer le mot de passe oublié |
| B4, sans le kit | `app/KitMissing` | Où chercher le kit, puis la réinitialisation en dernier recours |
| B4, autres cas | `app/KitStates` | Code refusé, vérification, mot de passe non enregistré, fichier illisible |

**Parcours.** Mot de passe oublié → code → nouveau mot de passe → accueil.

- **« Mot de passe oublié ? »** est visible dès que le champ de mot de passe l'est, sans attendre une erreur.
- **Code.** 3 groupes de 4 caractères, le format de `RecoveryCode`. À l'écran, trois cases ; dessous, un seul champ, pour que le collage fonctionne. Minuscules, espaces et tirets acceptés (`canonicalize` avant de déchiffrer). « Continuer » s'active à 12 caractères valides. Clavier de texte, sans correction automatique ni suggestion.
- **Nouveau mot de passe : étape obligatoire.** Mêmes règles et même jauge qu'à la création (A4). Si l'app est fermée avant l'enregistrement, l'ancien mot de passe reste en place et le code est redemandé.
- **Le kit garde le même code** : `changePassword` ne touche pas à la copie chiffrée par le code. L'écran le dit.
- **Sans le kit.** Tiro ne peut rien rouvrir et l'écran le dit nettement. « Réinitialiser le coffre… » mène à la confirmation de B3, seul endroit où l'effacement se confirme.
- **Le kit ne sert que sur ce téléphone**, tant que son coffre existe. Pas de « J'ai un kit » sur Bienvenue : sur un nouveau téléphone, il n'y a rien à rouvrir.
- **B3 (« Le coffre ne s'ouvre pas ») ne propose pas le kit** : la clé y est déjà bonne, c'est la base qui ne s'ouvre pas.
- Le code et les mots de passe ne vont jamais dans les logs et sont vidés de l'état en quittant le parcours.

**Textes**

| Écran | Textes |
|---|---|
| Code | « Rouvrir avec votre kit », « Saisissez le code de récupération inscrit sur votre kit. », « 12 caractères, sans I, O, 0 ni 1. Majuscules et tirets n'ont pas d'importance. », « Continuer », « Je n'ai pas mon kit ». Pied : « Le code est vérifié sur ce téléphone. Rien n'est envoyé. » |
| Nouveau mot de passe | « Choisissez un nouveau mot de passe », « Il remplace celui que vous avez oublié. », encart vert « Code accepté. Vos séances sont intactes. », « Nouveau mot de passe maître », « Confirmation », « Enregistrer et ouvrir », « Votre kit reste valable, avec le même code. Remettez-le en lieu sûr. » |
| Sans le kit | « Vous n'avez pas votre kit ? », « Sans mot de passe ni kit, personne ne peut rouvrir vos séances. Tiro non plus. », « Où le chercher » : « Une feuille imprimée », « Un PDF, sur un ordinateur ou en ligne », « Un code copié dans un gestionnaire de mots de passe ». « Saisir le code », « Réessayer un mot de passe », « En dernier recours, vous pouvez repartir d'un coffre vide. Vos séances seront effacées. », « Réinitialiser le coffre… » |
| Code refusé | « Ce code n'ouvre pas ce coffre », « Relisez chaque groupe. Le kit d'un autre téléphone, ou d'un coffre réinitialisé, ne fonctionne pas ici. » |
| Vérification | « Vérification du code… », « Quelques secondes. » |
| Mot de passe non enregistré | « Le mot de passe n'a pas été enregistré », « Vos séances sont intactes et votre code reste valable. », « Réessayer » |
| Fichier de sécurité illisible | « Ce téléphone ne peut pas vérifier le code », « Le problème vient du téléphone, pas de votre code. Rien n'a été effacé. », « Réessayer » |

**Terminé quand**

- [ ] Mot de passe oublié, code du kit, nouveau mot de passe : les séances sont là.
- [ ] Ensuite, l'ancien mot de passe est refusé, le nouveau et le même code sont acceptés.
- [ ] La biométrie, si elle était active, fonctionne encore.
- [ ] Un code collé en minuscules ou sans tirets est accepté.
- [ ] Un code refusé n'efface et ne bloque rien.
- [ ] Les quatre autres cas ont leur story et leur test.

## 3. Écrans déjà branchés : écarts

**Statut (27/12/2026) : livré** — les écarts ci-dessous sont corrigés (PR #4 à #11, plus la date des listes §3.1 et le coffre §3.5 sur `feat/voice-identification`), sauf les points signalés dans §3.2 et §3.3, et le suivi des points 3 à 8.

**P1** = faux, trompeur ou sans effet. **P2** = visible. **P3** = finition.

### 3.1 Accueil, séance, sujets

| P | Constat | Correction attendue | Où |
|---|---|---|---|
| P1 | **Les repères de temps n'apparaissent jamais** : délai de réponse, silences, paroles superposées, débit, pauses dans le texte. `getLines` passe toujours `TurnTiming.NONE` ; seuls les exemples de Storybook en montrent. Pourtant l'écran affiche la légende « Repères de temps : … » | Calculer délais, silences et superpositions à partir de `startTime` et `endTime` des prises de parole, dans une classe de `ViewData/`. Débit et pauses dans le texte : plus tard, s'ils sont disponibles par prise de parole. D'ici là, masquer la légende et n'y citer que ce qui est affiché | `EncounterScreenFormatter.getLines`, `EncounterTranscriptTab.tsx` |
| P1 | **Une séance sans sujet devient inaccessible.** L'accueil ne montre que les 5 dernières et l'onglet Sujets seulement celles qui ont un sujet. Une séance sans voix de sujet reconnue disparaît après 5 autres | Ajouter une liste complète des séances, ouverte par « Tout voir » à côté de « Récentes ». Maquette : `app/EncounterList`, avec les rangées de l'accueil | `HomeState`, `RecentEncounterPanel.tsx` |
| P1 | L'accueil ne relit ses séances récentes qu'à son premier affichage et à la fin d'un traitement. Une séance qui vient d'être enregistrée peut donc y manquer | Relire à chaque retour sur l'onglet, comme `PatientTabScreen` | `HomeScreen.tsx`, `HomeState` |
| P1 | L'accueil et la séance affichent « Sujet » pour tout le monde, donc la même lettre et la même couleur. L'onglet Sujets affiche « Sujet 3 » | Afficher le pseudonyme du sujet partout, avec `PatientFormatter.getPseudonym(rang)`. Ce rang est l'ordre de création du sujet, pas le numéro de séance. Sans sujet attribué, garder le libellé générique | `HomeState`, `EncounterScreenState`, `PatientFormatter.getDisplayName` |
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
| **P1, corrigé** | « Toutes les séances » et « Récentes » affichaient « mercredi · 17:00 » sans la date : deux mercredis sont impossibles à distinguer | Jour et mois, « 4 nov. · 17:00 » (`D MMM · HH:mm`), et l'année si ce n'est pas l'année en cours. Corrigé : `EncounterPreviewFormatter.getPreviewDate`, `homeScreen.recentDateFormat` / `recentDateFormatOtherYear` | `homeScreen.recentDateFormat` (`fr.ts`, `en.ts`), `EncounterPreviewFormatter.getPreviewDate` |

### 3.2 « À transcrire »

**Livré** : trois étapes Voix, Texte, Locuteurs, une bannière qui explique pourquoi la file attend (`QueueStatusBanner`, PR #10) et la tuile de l'accueil qui dit « En pause » quand la file attend (PR #11).

**Reste ouvert** : la durée restante (`remainingMinutes`, aucune estimation côté pipeline) et « Reprendre » (`onResume`, aucune relance à la demande d'une séance interrompue). Les deux props existent sur `QueueScreen` ; la route `app/main/(encounters)/queue.tsx` ne les passe pas.

### 3.3 Onglet Voix

**Livré** : registres de parole retirés (`b8ad904b`), phrase des deux changements et coche verte (`6bafa9a3`), courbes « Ses dernières séances » (PR #12). **Reste ouvert** : « Quand dans la séance » (point 3).

| P | Constat | Correction attendue |
|---|---|---|
| P1 | « Registres de parole » affiche « Hachée / hésitante » ou « Lente / peu modulée ». Ce bloc n'est pas dans la maquette et ces mots jugent la personne | Retirer `VoiceRegistryList` de l'onglet. À défaut, des mots qui décrivent seulement le débit et les pauses |
| P2 | Titre : un changement, puis « et 1 autre changement » | Avec deux changements, les nommer dans une phrase : « Une voix plus aiguë, et plus de longues pauses. » À partir de trois, garder la forme actuelle |
| P2 | Rien ne change : phrase seule | Ajouter la coche verte et « Hauteur, pauses, volume et échanges dans son habitude. » |
| P2 | Détail : « Ses dernières séances » en barrette | Courbe à points de la maquette, quand la série existe (2.5) |
| P3 | « Quand dans la séance » absent | Attend les moments de la séance (point 3) |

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
| Peut-on enregistrer sans tous les modèles ? | **Non** (28/12/2026) : bloqué tant qu'ils ne sont pas installés, et l'écran dit pourquoi — 2.4 |
| Qui confirme une nouvelle voix ? | Création automatique puis confirmation (`isConfirmed`, `suggestedPatientId`) — 2.3 B livré |
| Où retrouver toutes les séances ? | « Tout voir » → `/main/encounters` — 3.1 livré |
| À quoi ressemble le choix d'un sujet ? | Recherche et liste dans la même feuille — 2.1 et 2.3 livrés |
| Registres de parole ? | Retirés — 3.3 livré |
| Nom d'un sujet | Pseudonyme numéroté + `memorableLabel` symbolique optionnel, proposé par le LLM local — 2.6 |

La maquette a été mise à jour le 27/12/2026 : trois étapes d'installation, étapes du suivi, page Modèles, sélecteur de sujet (`app/SubjectPickerBefore`, `app/SubjectPickerAnalysis`), liste de toutes les séances (`app/EncounterList`) et carte sans voix proche (`app/NewVoiceNoMatch`).

Le 28/12/2026, la maquette a été rangée par parcours et ses cadres ne montrent plus ce que l'app n'affiche pas : « J'ai un kit de récupération » (Bienvenue), « Modifier » (profil), verrouillage automatique, mot de passe et kit (Sécurité), langue (Stockage), « À propos », « Trier », notes et menu « … » (sujets), durée estimée (séance enregistrée). Les modèles affichés sont ceux du catalogue.

Deux options prévues ne sont plus dessinées tant qu'elles ne fonctionnent pas : « Ne pas déranger » (2.1) et « Masquer les noms propres » (2.2). Leur description dans ce document reste valable. **En cas d'écart, ce document l'emporte sur le canvas.**

## 5. Vérification

Pour chaque écran :

1. Un test par méthode publique et par branche des nouveaux `State`.
2. Une story par état.
3. `pnpm run type-check`, `pnpm run naming:check`, puis les tests concernés.
4. Un parcours complet sur iOS et Android, avec un petit écran et du texte agrandi : les feuilles 2.1 et 2.2 défilent.
5. Une capture comparée à la maquette.

Les écrans §2.1 à §2.5 et §3 sont livrés et ont été vérifiés sur iPad Pro le 27/12 (passe 2). §2.6 suit les mêmes règles : tests, stories, `naming:check`, parcours sur appareil.
