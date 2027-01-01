# DESIGN.md : aligner l'app sur la maquette V1

Document de passation, à jour le 31/12/2026. Il commence par ce qui reste à faire ; la suite est la référence de ce qui est en place. Les numéros des sections 2 et 3 ne changent pas : le code et la feuille de route les citent.

## À faire

Les écrans de la maquette sont codés. Les deux écrans Voix (2.5 et 3.3) l'ont été le 01/01/2027 et n'ont **pas encore été vus sur appareil**. Les écrans principaux ont été vus sur Pixel et iPad le 01/01/2027. Restent à voir : la file d'attente, l'enregistrement, et la voix qui change.

**1. Vérifier dans l'app**

| Quoi | Ce qui bloque | Où |
|---|---|---|
| Tous les écrans, comparés à la maquette | un simulateur, un émulateur ou un appareil | 1 |
| Onglet Voix et « Sa voix au fil des séances » : les voir sur Pixel et iPad, avec et sans assez de séances | une nouvelle version installée | 2.5, 3.3 |
| Voix : quand la séance lue est mal enregistrée, le calcul ne renvoie aucune habitude, même après 14 séances. L'écran dit alors « Cette séance n'est pas comparée. » Proposition : calculer l'habitude sur la dernière séance qui compte | `VoiceHistoryLoader`, `PatientHabitHistoryLoader` | 2.5 |
| Recherche : position de défilement au retour d'une séance | — | 2.8 |
| Cercle de voix : seuils, deux voix, autonomie | un iPhone ou iPad et un Android | 2.7 |
| Réouverture avec le kit | — | 2.10 |

**2. Remplacer les exemples par de vraies données**

Ces écrans existent, mais leur contenu est inventé en tout ou partie. Ils ne s'affichent **que dans les versions de développement** (`SampleContent.isShown()`), avec l'étiquette « Exemple ». Une version livrée ne les montre pas. Chaque fichier cité porte un bloc `TODO(data)` qui dit ce qui manque et comment brancher.

| Écran | Ce qui est vrai | Ce qui est inventé | Il manque | Fichier |
|---|---|---|---|---|
| F7 Comparer | les lignes des notes, les citations, les horodatages | les rapprochements et les thèmes | le moteur de comparaison, **l'avis MDR** | `ComparisonSample` |
| G7 Synthèse | la base annoncée, les sources, la réponse écrite sur le téléphone | rien | **l'avis MDR** (affiché en développement seulement) | `Synthesis/SynthesisState` |
| G7 Thèmes | le nombre de séances et les mois | les noms et les barres | les thèmes par séance, **l'avis MDR** | `ThemeFormatter` |

**L'avis MDR reste obligatoire avant toute diffusion** de F7 et de G7. Les écrans d'exemple n'y changent rien.

**3. Données absentes, rien n'est affiché**

| Quoi | Ce qui bloque | Où |
|---|---|---|
| Durée restante (suivi) et « Reprendre » (en attente) | aucune estimation ni relance côté pipeline | 3.2 |
| « Ne pas déranger » avant la séance | aucune capacité native | 2.1 |
| Masquer les noms propres à l'export | aucun masquage fiable | 2.2 |
| Pauses à l'intérieur d'un tour, repère de débit (F1) | pauses non enregistrées ; débit enregistré mais pas chargé | 3.1 |
| « 3 hors habitude » sur une séance de l'accueil | le résultat n'est pas chargé par la liste | 3.1 |
| Mention « audio déjà détruit » (E3) | l'état de l'audio n'est pas chargé | 2.6 |
| « Prévenir quand c'est prêt » (H5) | aucun réglage enregistré | 3.4 |
| Liste d'appareils recommandés (A2) | aucune liste tenue à jour | 3.5 |

**4. À décider**

Le code garde le choix de la première colonne tant que rien n'est tranché.

| Dans l'app | Sur la maquette | Où |
|---|---|---|
| E2 : boutons l'un sous l'autre, et « Identifier et nommer » en plus | deux boutons côte à côte | 2.3 |
| F1 : pourcentages dans la ligne d'avancement | absents | 2.11 |
| E3 : retour « Retour » | « Séances » | 2.6 |
| A6 : case pour la biométrie | absente | 3.5 |
| A7 : titre en 30 | 34 sur un cadre, 30 sur l'autre | 2.4 |
| C1 : une seule taille de titre et de carte d'enregistrement | les cadres diffèrent entre eux | 3.1 |
| Pastilles de sujet à deux lettres | une lettre sur certains cadres | 3.1 |

## Livré

| Section | Code |
|---|---|
| 2.11 Lire une séance pendant l'analyse | `EncounterReadiness`, `EncounterSheetState`, `EncounterProgressBanner`, `EncounterSummaryView`, `QueueFormatter`, `AnalysisScreen` |
| 2.12 Onglet Résumé | `EncounterSummaryView`, `EncounterSummaryTab`, `EncounterScreenFormatter.getSummaryReading` |
| 3.1 Temps de parole sur une ligne | `SpeakerTalkTime` |
| 2.1 Avant la séance | `app/main/(recording)/pre-encounter.tsx`, `PreEncounterState` |
| 2.2 Export | `encounter-export/[id].tsx`, `ExportState`, `DocumentExporter` |
| 2.3 Suivi de l'analyse et confirmation du sujet | `analysis/[id].tsx`, `AnalysisState` |
| 2.4 Modèles, blocage de l'enregistrement | `app/main/(settings)/models.tsx`, `ModelCatalogState` |
| 2.5 Sa voix au fil des séances : codé, à vérifier dans l'app | `voice-history/[id].tsx`, `VoiceHistoryPresenter`, `EarlierValueComparator`, `VoiceHistoryScreen` |
| 2.6 Identification et nommage | `identify/[encounterId].tsx`, `PatientIdentificationState`, `HomePatientCardLoader`, `PseudonymSuggester` |
| 2.7 Cercle de voix | `RecordingLayout`, `VoiceLevelTracker`, `VoiceLevelCircle` |
| 2.8 Recherche, lot A | `patient-search/[id].tsx`, `PatientSearchState` |
| 2.8 Synthèse (réelle, développement seulement) | `Synthesis/SynthesisState`, `SynthesisSection` |
| 2.8 Thèmes (**exemples**, développement seulement) | `ThemeFormatter`, `PatientThemeList` |
| 2.9 Vos notes | `encounter-note/[id].tsx`, `NoteState`, `NoteStore`, `EncounterNote`, `EncounterNoteRepository` |
| 2.9 Comparaison (**exemple**, développement seulement) | `note-comparison/[id].tsx`, `ComparisonState` |
| 2.10 Rouvrir avec le kit | `kit-code.tsx`, `kit-new-password.tsx`, `kit-missing.tsx`, `KitRecoveryState` |
| 3.3 Onglet Voix sans courbes (codé, à vérifier dans l'app) | `VoiceTabPresenter`, `VoiceEarlierOverview`, `VoiceLearningCard`, `EarlierValueComparator`, `EarlierEncounterFormatter` |
| 3 Corrections des écrans déjà branchés | accueil, séance, sujets, réglages, démarrage, textes |

« Livré » reprend les statuts donnés à la livraison. La relecture du 31/12 a comparé tous les cadres au code ; les écarts corrigés ce jour-là ne sont ni commités ni vus dans l'app.

## 0. À lire avant de commencer

### La source de vérité

- Canvas : [Tiro Scribe — design V1](https://claude.ai/artifact/UgcLhgJ9aMoScgJqbnnj97), page **« App V1 »**. Une lettre par parcours : A premier lancement, B ouvrir le coffre, C accueil, D enregistrer, E transcrire et reconnaître, F lire une séance, G sujets, H réglages. Même numéro = même écran dans un autre état.
- La recherche sémantique (2.8, cadres G4 à G7) et les notes comparées (2.9, cadres F6 et F7) **font partie de la V1** : jalon J6, spécifié dans [EMBEDDINGS.md](EMBEDDINGS.md).
- Si vous n'avez pas accès au canvas, ce document suffit : les textes y sont recopiés. Pour 2.8 à 2.12, tailles et couleurs suivent les jetons ci-dessous et les écrans voisins.
- Certains titres de cadre du canvas disent encore « À CODER » : c'est l'état donné en 1 qui compte. La liste complète, avec l'état de chaque écran, est en 1.
- Les noms (« Sujet Lotus »), dates et chiffres des maquettes sont des exemples. Ne les écrivez pas en dur.

### Les limites du travail

- **Ne pas modifier `src/Pipeline/`** pour ces écrans. Quand un écran a besoin d'une donnée absente, le document le dit et propose un affichage sans elle. Seule exception : §2.6 ajoute un champ à `Patient` (`memorableLabel`) et une proposition de noms par le LLM local, sans toucher au graphe des steps.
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

Un sujet garde la même couleur partout, avant et après son nommage : la couleur vient d'une clé stable du sujet, jamais du libellé affiché.

## 1. Tous les cadres de la maquette

Relevé du 31/12/2026. « Exemple » : écran codé, contenu inventé en tout ou partie, visible en développement seulement.

| N° | Écran | Cadre | État | Section |
|---|---|---|---|---|
| A1 | Lancement | `v1/Launch` | Livré | — |
| A2 | Appareil incompatible | `v1/Incompatible` | Livré | — |
| A3 | Bienvenue | `v1/Welcome` | Livré | — |
| A4 | Créer le coffre | `v1/Account` | Livré | — |
| A5 | Calibrer sa voix | `design/Voice` | Livré | — |
| A6 | Kit de récupération | `v1/RecoveryKit` | Livré | — |
| A7 | Installation des modèles | `v1/Models` | Livré | 2.4 |
| B1 | Déverrouillage | `v1/Unlock` | Livré | — |
| B1 | Déverrouillage — mot de passe | `app/UnlockPassword` | Livré | 2.10 |
| B2 | Configuration inachevée | `app/VaultReset` | Livré | — |
| B2 | Configuration inachevée — confirmation | `app/VaultResetConfirm` | Livré | — |
| B3 | Le coffre ne s’ouvre pas | `app/VaultWontOpen` | Livré | — |
| B3 | Le coffre ne s’ouvre pas — confirmation | `app/VaultWontOpenConfirm` | Livré | — |
| B4 | Rouvrir avec le kit | `app/KitCode` | Livré | 2.10 |
| B4 | Rouvrir avec le kit — nouveau mot de passe | `app/KitNewPassword` | Livré | 2.10 |
| B4 | Rouvrir avec le kit — sans le kit | `app/KitMissing` | Livré | 2.10 |
| B4 | Rouvrir avec le kit — autres cas | `app/KitStates` | Livré | 2.10 |
| C1 | Accueil — aucune séance | `design/HomeEmpty` | Livré | — |
| C1 | Accueil — installation des modèles | `design/HomeInstalling` | Livré | 2.4 |
| C1 | Accueil — installation des modèles, autres cas | `design/HomeInstallStates` | Livré | 2.4 |
| C1 | Accueil | `design/Home` | Livré | 2.11 |
| C1 | Accueil — nouveau sujet à identifier | `identify/HomeIdentify` | Livré | 2.6 |
| C1 | Accueil — premier sujet à nommer | `identify/HomeName` | Livré | 2.6 |
| C2 | Toutes les séances | `app/EncounterList` | Livré | 2.11 |
| D1 | Avant la séance | `design/PreSession` | Livré, reste : « Ne pas déranger », pas dessiné | 2.1 |
| D1 | Avant la séance — choisir le sujet | `app/SubjectPickerBefore` | Livré | 2.1 |
| D2 | Enregistrement | `record/CircleTry` | Livré, reste : vérifications sur appareil | 2.7 |
| D3 | Séance enregistrée | `v1/SessionSaved` | Livré | — |
| E1 | En attente — de la charge | `app/QueueWaiting` | Codé (31/12), à vérifier dans l'app | 3.2 |
| E1 | En attente — séance déjà lisible | `app/QueueReadable` | Codé (31/12), à vérifier dans l'app | 2.11, 3.2 |
| E2 | Suivi de l’analyse — séance déjà lisible | `app/AnalysisReadable` | Livré | 2.11 |
| E2 | Suivi de l’analyse — voix proche d’un sujet | `v1/Analysis` | Livré | 2.3, 2.11 |
| E2 | Suivi de l’analyse — aucune voix proche | `app/NewVoiceNoMatch` | Livré | 2.3, 2.11 |
| E2 | Suivi de l’analyse — choisir le sujet | `app/SubjectPickerAnalysis` | Livré | 2.3 |
| E3 | Identifier la voix | `identify/IdentifyVoice` | Livré | 2.6 |
| E3 | Identifier la voix — nommer le sujet | `identify/IdentifyName` | Livré | 2.6 |
| E3 | Identifier la voix — autres cas | `identify/IdentifyStates` | Livré | 2.6 |
| F1 | Transcription | `app/EncounterTranscript` | Livré | 3.1 |
| F1 | Transcription — analyse en cours | `app/EncounterInProgress` | Livré | 2.11 |
| F1 | Transcription — la ligne d’avancement | `app/EncounterProgressStates` | Livré | 2.11 |
| F2 | Voix | `prosody/CSummary` | Codé, à vérifier dans l’app | 3.3 |
| F2 | Voix — pas encore assez de séances | `prosody/VoiceLearning` | Codé, à vérifier dans l’app | 3.3 |
| F2 | Voix — autres cas | `prosody/CStates` | Codé, à vérifier dans l’app | 3.3 |
| F3 | Détail d’un changement | `prosody/CDetail` | Livré | 3.3 |
| F4 | Résumé | `app/EncounterSummary` | Livré | 2.9 |
| F4 | Résumé — autres cas | `app/SummaryStates` | Livré | 2.12 |
| F5 | Exporter | `v1/Export` | Livré, reste : masquage des noms propres, pas dessiné | 2.2 |
| F6 | Vos notes | `notes/EncounterNotes` | Livré | 2.9 |
| F7 | Vos notes et la séance | `notes/NotesCompared` | Exemple | 2.9 |
| F7 | Vos notes et la séance — autres cas | `notes/NotesStates` | Exemple | 2.9 |
| G1 | Sujets | `v1/Subjects` | Livré | — |
| G2 | Fiche d’un sujet | `v1/Subject` | Livré ; nouveau libellé et icônes codés, à vérifier dans l’app | 2.8 |
| G3 | Sa voix au fil des séances | `prosody/CSubjectVoice` | Codé, à vérifier dans l’app | 2.5 |
| G3 | Sa voix au fil des séances — pas encore assez de séances | `prosody/VoiceHistoryLearning` | Codé, à vérifier dans l’app | 2.5 |
| G4 | Chercher dans ses séances | `search/SubjectInsights` | Codé, à vérifier dans l’app | 2.8 |
| G4 | Chercher — autres cas | `search/SearchStates` | Codé, à vérifier dans l’app | 2.8 |
| G5 | Résultats : passages | `search/SubjectAsk` | Codé, à vérifier dans l’app | 2.8 |
| G6 | Résultats : au fil des séances | `search/SubjectEvolution` | Codé, à vérifier dans l’app | 2.8 |
| G7 | Synthèse : au départ, et thèmes | `search/SynthesisStart` | Exemple, avis MDR requis | 2.8 |
| G7 | Synthèse : depuis les passages | `search/SynthesisPassages` | Exemple, avis MDR requis | 2.8 |
| G7 | Synthèse : en cours | `search/SynthesisRunning` | Exemple, avis MDR requis | 2.8 |
| G7 | Synthèse : prête | `search/SynthesisAnswer` | Exemple, avis MDR requis | 2.8 |
| G7 | Synthèse : autres cas | `search/SynthesisStates` | Exemple, avis MDR requis ; ces cas n’apparaissent pas encore dans l’app | 2.8 |
| H1 | Réglages | `v1/Settings` | Livré | — |
| H2 | Votre profil | `v1/SettingsProfile` | Livré | — |
| H3 | Sécurité | `v1/Security` | Livré | — |
| H4 | Modèles et stockage | `v1/Storage` | Livré | — |
| H5 | Traitement | `v1/Processing` | Livré | — |
| H6 | Recalibrer ma voix | `app/SettingsVoice` | Livré | — |

`palette/PaperInk` et `palette/Logo` décrivent l'identité, pas des écrans.

## 2. Spécifications par écran

À coder : rien. Seule la comparaison de 2.9 reste un exemple, en attente de l'avis MDR.

### 2.11 Lire une séance pendant l'analyse

**Statut (30/12/2026) : livré.**

**But.** Dès que le texte et les locuteurs sont prêts, la séance s'ouvre et se lit. Ce qui manque encore (voix, résumé) se signale dans la séance, sans bloquer la lecture.

| Cadre | Maquette | Rôle |
|---|---|---|
| F1, analyse en cours | `app/EncounterInProgress` | La transcription se lit, une ligne dit ce qui reste |
| F1, la ligne d'avancement | `app/EncounterProgressStates` | Ses cinq cas |
| F2, autres cas | `prosody/CStates` | Onglet Voix, « Analyse en cours » |
| C1 | `design/Home` | Étiquette « analyse en cours » dans « Récentes » |
| E1 | `app/QueueReadable` | Séance déjà lisible dans la file |
| E2 | `app/AnalysisReadable`, `v1/Analysis`, `app/NewVoiceNoMatch` | Bouton « Lire la transcription » |

**Ce que fait l'app aujourd'hui**

- `HomeScreen` calcule `isPending` dès que la séance est dans la file, quelle que soit l'étape restante, et `HomeState.openEncounter` ouvre alors `/main/analysis/`. Pourtant « Récentes » ne liste que des séances dont les locuteurs sont attribués (`EncounterPreviewLoader`) : elles sont **toutes** lisibles.
- `queue.tsx` et `patient/[id].tsx` peuvent aussi ouvrir l'analyse d'une séance lisible.
- `AnalysisScreen` n'a aucun bouton vers la séance, même à cinq étapes sur six.
- `EncounterScreen` affiche toujours « transcrit sur l'appareil · audio détruit », même quand c'est faux : l'audio sert encore à la mesure de la voix.

**La règle d'ouverture**

- **Lisible** = `StepKey.Asr` et `StepKey.SpeakerAttribution` terminées. Une seule méthode le dit, partagée par tous les écrans.
- Séance lisible : on ouvre `/main/encounter/`, depuis l'accueil, la file, la fiche sujet et toutes les listes.
- Séance pas encore lisible : on ouvre `/main/analysis/`. Quand elle devient lisible pendant qu'on regarde, « Lire la transcription » apparaît ; on ne change pas d'écran tout seul.
- La présence d'une transcription en base ne suffit pas : elle s'écrit morceau par morceau.

**Dans la séance**

1. **La ligne d'avancement**, sous le titre, à la place de « 2 changements de la voix » : hauteur 44, rayon 18, texte 13. Une seule ligne à la fois. Un appui ouvre le suivi (2.3), sauf « À qui est cette voix ? », qui ouvre l'identification (2.6).

| Priorité | Cas | Texte | Fond / texte |
|---|---|---|---|
| 1 | Voix à confirmer | « **À qui est cette voix ?** » | `OCHRE_SOFT` / `OCHRE_INK` |
| 2 | En cours | « **Analyse en cours** · restent la voix et le résumé », puis « · reste le résumé » | `#DDEBE5` / `#2D5D50` |
| 2 | Attente de la charge | « **Reprend en charge** · reste le résumé » | `#DDE7F2` / `#2E4D70` |
| 2 | Trop chaud, ou nouvel essai prévu | « **Analyse en pause** · reprise automatique » | `#F1EFEC` / `#464A4F` |
| 3 | Tout est prêt | aucune ligne ; « 2 changements de la voix » s'il y en a | — |

2. **L'étiquette** dit « transcrit sur l'appareil ». « · audio détruit » s'ajoute seulement quand c'est vérifié, avec la règle de 2.3.
3. **Les onglets** Voix et Résumé portent un petit anneau de 13 tant qu'ils ne sont pas prêts. Ils restent ouvrables. Lecteur d'écran : « pas encore prêt ».
4. **Onglet Voix** : « Sa voix est en cours de mesure. », « Elle apparaîtra ici. La transcription se lit déjà. »
5. **Onglet Résumé** : 2.12.
6. **Exporter** est disponible dès que la séance est lisible. La case du mini-résumé reste désactivée s'il n'est pas prêt.
7. Débit et pauses dans le texte viennent de la mesure de la voix : avant, ne pas les afficher ni les citer dans la légende.

L'index de recherche (`EmbeddingIndex`) n'est jamais annoncé : s'il ne reste que lui, il n'y a pas de ligne.

**Ailleurs**

- **Accueil et « Toutes les séances »** : étiquette verte « analyse en cours », à la place de « hors habitude », sous l'extrait.
- **Séance en cours** : elle s'ouvre sur son suivi, plus dans la file (3.2). **En attente** : point vert, « 55 min · lisible, reste le résumé » ; un appui ouvre la séance.
- **Suivi** : « Lire la transcription » sous le titre. Bouton principal, sauf si une confirmation est attendue : il passe alors en contour. Nouvelle étape « Mesure de la voix » entre Locuteurs et Audio détruit ; « Dès que la voix est mesurée » sous « Audio détruit » en attendant.
- **Pied de la file** : « L'audio chiffré est détruit dès que l'analyse n'en a plus besoin. Il n'en reste aucune copie. » Le texte actuel dit « dès que la transcription est terminée », ce qui est faux.

**Mise à jour en direct.** Aujourd'hui, `EncounterSheetState` ne relit qu'à la fin d'une passe entière (`onProcessingFinished`). Il doit suivre `QueueState.queue$`, comme `AnalysisState`, et relire quand une étape se termine. La position de lecture et l'onglet ouvert ne bougent pas.

**Terminé quand**

- [x] Une séance dont il ne reste que le résumé s'ouvre sur sa transcription, depuis l'accueil, la file et la fiche sujet.
- [x] La ligne passe de « restent la voix et le résumé » à « reste le résumé », puis disparaît, sans rouvrir la séance ni déplacer la lecture.
- [x] « Audio détruit » n'apparaît jamais tant que le fichier existe.
- [x] Une voix à confirmer se règle depuis la séance.
- [x] Une séance pas encore lisible ouvre le suivi, puis propose « Lire la transcription ».
- [x] Chaque cas de la ligne a son test et sa story.

### 2.12 Onglet Résumé

**Statut (30/12/2026) : livré.** Maquettes : `app/EncounterSummary`, `app/SummaryStates`.

**Écarts entre l'app et la maquette** (`EncounterSummaryTab`)

| Aujourd'hui dans l'app | Attendu |
|---|---|
| Sans résumé : une phrase grise de 13, centrée dans une feuille vide | Une carte avec un titre de 17, une phrase de 14 et une action |
| « Générer le résumé maintenant » reste proposé alors que le résumé est déjà dans la file | « En préparation » ou « En attente » selon la file |
| « Résumé en cours — 3 blocs traités » dans un encart ocre | « Résumé en préparation » ; pas de « blocs », pas d'ocre |
| Les textes intermédiaires s'affichent, puis sont remplacés | Le résumé s'affiche une fois complet (`isComplete`) |
| Rien ne dit pourquoi il manque, ni quand il viendra | Un cas par situation, ci-dessous |
| Un échec ressemble à une absence de résumé | « Le résumé n'a pas abouti », « Réessayer » |
| Rien ne dit d'où vient le texte | Une phrase d'origine sous le résumé |
| Pas de rangée « Vos notes » | Avec 2.9 seulement ; avant, ne pas l'afficher |

**Les cas**

| Cas | Condition | Textes | Action |
|---|---|---|---|
| Prêt | `isComplete`, avec du texte | Paragraphes 16/24, `PaperInk.TEXT`, écart de 14. Dessous, en 13 : « Écrit par Tiro sur ce téléphone, à partir de la transcription. Il peut contenir des erreurs. » | — |
| En préparation | étape en cours, ou prochaine à tourner | « Résumé en préparation », « Il apparaîtra ici en entier. La transcription se lit déjà. » | — |
| En attente | étape dans la file, charge attendue | « Résumé au prochain branchement », « Tiro le prépare quand le téléphone est en charge. » | « Le préparer maintenant » (contour) |
| À la demande | aucune étape dans la file | « Pas encore de résumé », « Tiro peut l'écrire sur ce téléphone, à partir de la transcription. » | « Préparer le résumé » (principal) |
| Échec | étape en échec, plus d'essai automatique | « Le résumé n'a pas abouti », « La transcription est intacte. » | « Réessayer » (contour) |
| Rien à résumer | aucune parole, ou résumé complet mais vide | « Pas de résumé pour cette séance », « Aucune parole n'a été détectée. » (seulement si c'est la raison) | — |

- `EncounterSheetState.requestSummaryNow` sert déjà les trois actions. Après l'appui, passer tout de suite en « En préparation » ; si le téléphone refuse encore (trop chaud, batterie trop basse), dire « En attente ».
- Si le résumé dépend encore de la mesure de la voix, rester en « En préparation ».

**Terminé quand**

- [x] Chaque cas a sa story et son test, et aucun n'affiche deux messages à la fois.
- [x] Le mot « bloc » n'apparaît plus à l'écran, en français comme en anglais.
- [x] Le résumé apparaît sans rouvrir la séance.

### 2.1 Avant la séance

**Statut (27/12/2026) : livré** — `app/main/(recording)/pre-encounter.tsx` (`transparentModal`), `PreEncounterState`, sélecteur de sujet, `EncounterRecorder.start(patientId)`, message de micro refusé. **Reste ouvert** : un interrupteur « Ne pas déranger », « Coupe appels et notifications », absent tant qu'il ne fonctionne pas.

**But.** Dire avec qui on enregistre et vérifier que le téléphone est prêt.

**Contenu, de haut en bas**

1. Poignée, titre « Prêt à enregistrer » (26, gras), bouton rond « Fermer ».
2. « Avec qui ? », segment à deux choix : « Reconnaître à la voix » et « Choisir le sujet ».
3. Selon le choix :
   - **à la voix** : « Tiro reconnaîtra le sujet pendant l'analyse. Une nouvelle voix crée un nouveau sujet. » ;
   - **sujet choisi** : carte `PAPER`, filet, rayon 18, avec l'avatar de 36, le nom, « Dernière séance il y a 6 mois · 5 séances », le lien « Changer », puis, sous un filet, « **La dernière fois :** … ».
4. Pastilles de vérification : « Batterie 64 % », « 41 Go libres ». « Micro calme » n'existe pas : ne pas l'afficher.
5. Bouton « Démarrer l'enregistrement », hauteur 60, avec un point rouge de 14 devant le texte.
6. « Posez le téléphone entre vous deux. Chiffré, rien ne sort. »

**États**

- Aucun sujet en base : masquer le segment, garder la phrase.
- Espace ou batterie illisible : pas de pastille. Ne jamais cocher une vérification non faite.
- Modèles en cours de téléchargement : voir 2.4.
- Micro refusé : un message et un lien vers les réglages du téléphone.

### 2.2 Export

**Statut (27/12/2026) : livré** — `app/main/(encounters)/encounter-export/[id].tsx` (`transparentModal`), `ExportState`, `DocumentExporter` (PDF et texte, fichier temporaire effacé après partage ou annulation). **Reste ouvert** : le masquage des noms propres — l'interrupteur reste masqué, aucune capacité de masquage n'existe.

**But.** Sortir une séance en fichier.

**Contenu, de haut en bas**

1. « Exporter la séance » (24, gras), bouton « Fermer ».
2. Segment « PDF » / « Texte ».
3. Groupe `PAPER`, rayon 18, trois **cases à cocher** de 22, vertes une fois cochées, en rangées de 52 : « Transcript complet » (cochée), « Mini-résumé » (cochée), « Métadonnées (modèle, durée) » (non cochée).
4. Bouton « Partager… » avec icône, hauteur 56.
5. « Le fichier est créé sur l'appareil, puis remis à l'app de votre choix. »

**Confidentialité.** Le fichier exporté est en clair. Le créer dans le cache, l'effacer après le partage ou l'annulation, et effacer les restes au démarrage. Aucun contenu ni nom de fichier parlant dans les journaux ; nom proposé : `seance-AAAA-MM-JJ`.

**États**

- Rien de coché : « Partager… » désactivé.
- Création en cours : bouton occupé, pas de double appui.
- Échec ou partage indisponible : `Notice` dans la feuille, choix conservés.
- Mini-résumé absent ou incomplet : sa case est désactivée.
- Nom du modèle inconnu (ancienne séance) : ne pas écrire la ligne.
- Séance pas encore lisible : icône Partager masquée dans l'en-tête. À étendre avec 2.11 : elle apparaît dès que la séance est lisible.

### 2.3 Suivi de l'analyse

**Statut (27/12/2026) : livré** — route `app/main/(encounters)/analysis/[id].tsx`, `AnalysisState`, `AnalysisStageBuilder` ; lecture seule et confirmation du sujet. Complété par 2.11 (30/12) : bouton « Lire la transcription », étape « Mesure de la voix » et points d'entrée.

**But.** Montrer où en est une séance et demander à qui appartient une voix inconnue.

**Contenu, de haut en bas**

1. Retour, « Suivi de l'analyse » (28, gras), date et durée.
2. Carte d'étapes : rangées de 52, point de 22, titre 15 demi-gras, détail 13. Point **vert avec coche** = fait ; **ocre avec « ? »** = réponse attendue ; **contour vert** = en cours ; **contour gris** = à venir.
3. Carte bordée d'ocre (2) si une réponse est attendue : « Cette voix ne correspond à aucun sujet », « La plus proche est celle du Sujet Saule, sans certitude. Qui est-ce ? », puis « Nouveau sujet », « C'est Saule » et « Autre sujet… ». Sans voix proche : « Qui est-ce ? », « Nouveau sujet » et « Choisir un sujet… ».
4. « La reconnaissance compare l'empreinte vocale, jamais le contenu. Vous pourrez corriger plus tard depuis la séance. »

| Étape | Source | Détail à afficher |
|---|---|---|
| Voix | `AnalysisStageBuilder.VOICE_STEPS` | aucun |
| Texte | `StepKey.Asr` | aucun |
| Locuteurs | `StepKey.SpeakerAttribution` | « Vous et une autre voix », seulement si deux voix sont trouvées |
| Mesure de la voix (**à ajouter**, 2.11) | `StepKey.Prosody` | « En cours » pendant la mesure |
| Audio détruit | `StepGraph.isAudioConsumed` **et** fichier absent du disque | « Plus aucune trace sonore de la séance » |
| Sujet reconnu | `encounter.getPatientId()` | nom affiché du sujet, ou « Votre confirmation est nécessaire » |
| Mini-résumé | `StepKey.EncounterSummary` | « À la demande, depuis la séance » si aucun n'est demandé |

**Règles**

- Échec, pause et attente de charge s'expliquent avec les mots de `QueueStatus`.
- Premier sujet de l'app : ne rien demander.
- Rattachement silencieux d'une voix : `PatientMatcher` v2, au-dessus de `AUTO_ATTACH_THRESHOLD` et `AUTO_ATTACH_MIN_MARGIN`. Candidat proposé au-dessus de `CANDIDATE_FLOOR` et `CANDIDATE_MIN_MARGIN`. Sinon, sujet provisoire (`isConfirmed = false`).

### 2.4 Modèles

**Statut (28/12/2026) : livré** — page `app/main/(settings)/models.tsx` (`ModelCatalogScreen`, `ModelCatalogState`), ouverte depuis `DownloadPanel` ; Réglages › Stockage rempli ; trois étapes d'installation conservées ; l'enregistrement reste bloqué tant qu'un modèle manque (`HomeState`, `ModelInstallSummary`, `HomeFormatter`), avec les quatre états de l'accueil et la phrase sous la ligne Wi-Fi.

**But.** Montrer ce qui se télécharge, modèle par modèle.

**Décision tranchée.** Page ouverte depuis l'accueil, trois étapes d'installation conservées ; le téléchargement continue en arrière-plan.

**Contenu**

1. Retour, « Installation des modèles » (30, gras), « Une seule fois, en Wi-Fi. Ensuite Tiro fonctionne sans connexion. »
2. Carte de rangées : nom 16 demi-gras, rôle 13, état à droite (« Prêt » vert, « 58 % », « En attente » gris), barre de 4 en dessous.
3. Ligne Wi-Fi : « En Wi-Fi · 412 Mo sur 680 Mo ».

**On n'enregistre pas tant que les modèles ne sont pas tous installés**, que le téléchargement soit en cours, en pause, en échec ou pas commencé.

- **Accueil** (`design/HomeInstalling`) : carte claire (`#F1EFEC`), point gris, « Bientôt prêt à enregistrer », « Dès que l'installation est terminée. » Rien ne s'ouvre à l'appui.
- **Panneau de téléchargement** : « Installation des modèles », « 673 Mo sur 4,4 Go », barre de l'ensemble, pas du modèle en cours. Un appui ouvre la page Modèles.
- **Page Modèles** (`v1/Models`) : « Vous pourrez enregistrer dès que l'installation est terminée. Elle continue si vous quittez cette page. »
- À la fin, la carte redevient active d'elle-même, sans message.

**Les autres cas** (maquette `design/HomeInstallStates`) : la carte reste claire, le panneau au-dessus porte l'action.

| Cas | Panneau | Carte |
|---|---|---|
| Pas encore installés | « Les modèles ne sont pas installés », « 4,4 Go à télécharger, une seule fois, en Wi-Fi. », bouton « Installer » | « Pas encore prêt à enregistrer », « Installez d'abord les modèles. » |
| Connexion perdue | « Installation en pause », « 673 Mo sur 4,4 Go. Elle reprendra au retour du réseau. » | « Bientôt prêt à enregistrer », « Dès que l'installation est terminée. » |
| Échec | « L'installation n'a pas abouti », « Ce qui est déjà téléchargé est gardé. », bouton « Réessayer » | « Pas encore prêt à enregistrer », « Relancez l'installation. » |

- Les tailles viennent du catalogue, jamais écrites en dur.
- Les séances déjà enregistrées restent consultables.

**États.** En attente, en cours, prêt, échec avec « Réessayer », et réseau refusé, qui renvoie vers `WifiRequiredModal`.

### 2.5 Sa voix au fil des séances

**Statut (01/01/2027) : codé, à vérifier sur appareil.** La frise et les rangées par aspect remplacent le nuage de points et le sélecteur de mesure.

**Déjà en place (27/12/2026, PR #12)** — `VoiceHistoryLoader` (`src/Pipeline/Prosody/Habit/`) expose, par sujet, la série complète (date, valeur, bande d'habitude, raison d'exclusion) ; écran `app/main/(encounters)/voice-history/[id].tsx`, lien dans l'onglet Voix (`VoiceHistoryLink`) et rangée dans la fiche sujet, courbes SVG, séances écartées avec leur raison.

**But.** L'évolution de la voix d'un sujet, sans interprétation.

**Contenu, de haut en bas**

1. Retour vers le sujet, titre (26, gras), « 14 séances · depuis le 2 sept. »
2. Carte de tête, rayon 22 : « À sa dernière séance » (ou « À la séance du 12 oct. » si on vient d'une séance), une phrase de 19/26 demi-gras (« Voix plus aiguë depuis 3 séances, et plus de longues pauses depuis 2 séances. »), puis « Le reste ressemble à d'habitude. » Rien d'autre : l'app ne calcule pas ce qui se passait avant.
3. « Séance par séance » : un point de 14 par séance sur un filet. Gris `#C9CCCF` = comme d'habitude ; ocre `#A8841F` = quelque chose change ; contour gris pointillé = mal enregistrée. Première et dernière dates dessous, puis la légende.
4. « Par aspect de la voix » : quatre rangées de 66 (Hauteur de voix, Débit de parole, Longues pauses, Qualité de la voix) avec nom, état, chiffre « 154 → 186 Hz » si changement, petite courbe de 120 × 34 sur une bande grise, chevron vers le détail.
5. « La bande grise montre son habitude. Les séances mal enregistrées ne comptent pas. »

**Pas encore assez de séances** (`prosody/VoiceHistoryLearning`) : le même écran, jamais un écran vide.

- Carte : « À sa dernière séance », « Une voix plus aiguë que dans ses 4 séances d'avant. », « Le reste ressemble à ses séances d'avant. », puis les cinq segments et « Encore 1 séance pour connaître son habitude ».
- Frise : gris = « proches entre elles », encre = « diffère, à confirmer », pointillé = « mal enregistrée ». Jamais « comme d'habitude » ni d'ocre avant d'avoir une habitude.
- Quatre rangées : Hauteur de voix, Débit de parole, Longues pauses, Qualité de la voix. Petite courbe sans bande grise, dernier point plus foncé.
- Note de bas d'écran : la bande s'ajoutera après 5 séances ; la séance écartée y est nommée avec sa raison.
- Mêmes règles de choix que l'onglet Voix (3.3, points 2 et 3).
- Les dates prennent l'année dès que les séances couvrent plus d'une année civile.

**Un aspect ouvert** : l'explication de chaque mesure, sa courbe, puis sa valeur séance par séance, la plus récente en haut. Une séance écartée montre sa raison, sans chiffre. Le même écran s'ouvre depuis l'onglet Voix tant que l'habitude n'existe pas.

**Séance lue mal enregistrée** : « Cette séance n'est pas comparée. » et sa raison, sans segments ni comparaison.

**Points d'entrée.** Un lien en bas de l'onglet Voix (la maquette `CSummary` le montre) et une rangée dans la fiche sujet.

### 2.6 Bloc Accueil « Nouveau sujet à identifier » et nommage symbolique (*« L'homme aux loups »*)

**Statut (27/12/2026) : livré** (branche `feat/voice-identification`) — `PatientCardPanel`, `HomePatientCardLoader`, `PatientIdentificationScreen`, `PatientIdentificationState`, `PseudonymSuggester` / `PseudonymPrompt`, `Patient.memorableLabel`.

**But.** Rendre la confirmation d'une nouvelle voix visible depuis l'accueil, et donner au sujet un nom symbolique choisi par le thérapeute, jamais une identité.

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
3. La **1ʳᵉ ligne du mini-résumé** : première ligne de `EncounterSummary.text` (`SummaryFormatter.paragraphs`) quand le résumé est complet ; sinon l'extrait du transcript (premier tour, même règle que `EncounterPreviewLoader`). Deux lignes au plus.
4. « La plus proche est celle du Sujet Saule, sans certitude. » seulement si `Encounter.suggestedPatientId` est renseigné (candidat unique au-dessus de `CANDIDATE_FLOOR` / `CANDIDATE_MIN_MARGIN`) ; sinon rien, sans mention de proximité.
5. Bouton « Identifier » (principal) et appui sur la carte → `/main/identify/[encounterId]`.
6. **Variante douce** pour le premier sujet de l'app (créé confirmé par `PatientMatcher`, sans confirmation à demander) : dès que son premier résumé existe, le même bloc prend la forme douce (filet `LINE`, sans ocre, sans point d'attention) — « Donner un nom à ce sujet » et un bouton « Nommer » qui ouvre le même écran sur le chemin « Nouveau sujet » seul.
7. Le bloc disparaît dès que le sujet est confirmé et porte un nom, ou après « Garder Sujet N ».

**États**

- Résumé absent ou incomplet : l'extrait du transcript prend la place, sans « Résumé en cours ».
- Aucun candidat proche : le bloc s'arrête au résumé (titre + date + bouton).
- Aucun provisoire et aucun sujet sans nom : rien.
- LLM indisponible : le bloc n'en dépend pas (il ne lit que le résumé persisté).

#### B. Écran `PatientIdentificationScreen` (`/main/identify/[encounterId]`)

**Contenu, de haut en bas : trois zones**

1. **Rappel de la séance.** Retour, titre « Identifier la voix » (28, gras), date et durée de la séance ; le résumé complet (ou ses premiers paragraphes) sert de contexte : ce qui a été dit, sans jamais de lecture audio (détruit).
2. **Association.** « C'est [Sujet] » quand `suggestedPatientId` existe, puis « Choisir un autre sujet… » (même sélecteur `SearchField` + `GroupedList` que l'écran d'analyse) et « Aucune de ces voix » qui déroule la zone 3. Un choix appelle `EncounterRepository.reassignPatientAndPruneProvisional(encounterId, targetPatientId)` : la séance passe au sujet cible, le biocode provisoire est fusionné au biocode cumulé du cible (poids), le sujet provisoire est supprimé s'il n'a plus de séance. **Retour propre** : `replace` vers la fiche du sujet cible (`/main/patient/[id]`), jamais `back()` vers une fiche supprimée.
3. **Nouveau sujet.** Confirme le sujet provisoire (`confirmProvisionalPatient`) ou, pour le premier sujet, ne confirme rien. Trois noms symboliques proposés **dès la première séance** par le LLM local (2–4 mots, motif narratif non identifiant, construits sur le premier résumé), bouton « Proposer d'autres noms » (régénération), champ libre, puis « Garder Sujet N ». Le nom retenu (choisi ou libre) est écrit dans `Patient.memorableLabel` ; « Garder Sujet N » laisse le pseudonyme et n'écrit rien ; la couleur et le `displayRank` restent inchangés.

**États**

- Séance introuvable ou déjà réglée : retour à l'accueil, sans écran vide.
- Génération en cours : trois rangées d'attente, le reste de l'écran reste utilisable.
- Modèle LLM absent, budget refusé ou réponse invalide : aucune proposition, champ libre et « Garder Sujet N » seuls ; jamais d'écran bloqué.
- Réassignation en échec : `Notice` dans l'écran, aucune navigation.
- Cible provisoire (refusée par le repository) : seul un sujet confirmé est proposé dans le sélecteur.

### 2.7 Enregistrement : cercle de voix et niveau du micro

**Statut (28/12/2026) : livré** — événement natif `onVoiceLevelChanged` (`VoiceLevelMeter` Kotlin/Swift), `VoiceLevelTracker`, `VoiceLevelFormatter`, `VoiceLevelCircle`, `VoiceLevelScaleRing`, `VoiceLevelIndicator`, `RecordingLayout`. Restent à vérifier sur appareil : seuils, tenue à deux voix et autonomie.

**But.** Voir d'un coup d'œil que le micro entend la voix, et si elle est **un peu faible**.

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
- La couleur ne porte jamais l'information seule : le titre, son icône (tiret pour le silence, coche pour le niveau idéal, simple point pour les deux autres) et la position du cercle actif la disent aussi.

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
- Le rouge reste au point du badge « Enregistrement chiffré ».

**Règles de la lecture**

- Le cercle actif, le titre et le texte changent **ensemble**, jamais séparément.
- La lecture change après **2 s de parole** à un autre niveau (1 s pour la toute première). Un silence ne compte pas et ne remet rien à zéro.
- Un silence ne change rien : la dernière lecture reste affichée. « À l'écoute », sans cercle actif, n'apparaît qu'avant la première voix et après 20 s sans parole.
- Sur appareil, partir du niveau médian de la parole récente (environ 5 s), avec une marge de 2 à 3 dB autour des seuils, pour ne pas osciller entre deux cercles.
- **À vérifier : deux voix à des distances différentes.** Si une personne est près du téléphone et l'autre loin, la lecture peut alterner. À tester à deux ; si c'est le cas, afficher le niveau de la voix la plus faible.

**États**

- En pause : disque gris au repos, aucun cercle actif, titre « En pause », texte « Rien n'est enregistré. ».
- Écran éteint ou app en arrière-plan : ni animation ni événement de niveau ; l'enregistrement continue.
- « Réduire les animations » activé : le disque ne bouge plus ; le cercle actif, le titre et le texte suffisent.
- Niveau indisponible : disque gris au repos, aucun cercle actif et texte actuel, jamais « Voix un peu faible » par défaut.
- Micro refusé : inchangé (2.1).

**À décider.** Un cercle qui bouge pendant toute la séance peut distraire la personne en face. Proposition : le calmer après 30 s au niveau idéal et le réveiller si la voix devient un peu faible. Pas encore dessiné : ne pas le coder avant accord.

**À vérifier sur appareil**

- [ ] À voix normale, téléphone posé sur la table, le cercle « idéal » est actif, et le disque suit la voix.
- [ ] Téléphone éloigné ou micro couvert : le cercle « faible » devient actif après 2 s de parole, avec son message.
- [ ] Sans rien bouger, la lecture reste la même pendant une minute de conversation, silences compris.
- [ ] À deux personnes, à des distances différentes, la lecture n'alterne pas.
- [ ] Une minute de silence ne déclenche aucun message.
- [ ] Les seuils ont été vérifiés sur un iPhone ou iPad et sur un Android.
- [ ] L'autonomie sur une séance d'une heure, écran allumé, a été comparée avant et après.

### 2.8 Chercher dans les séances d'un sujet

**Statut (01/01/2027) : lot A livré, à vérifier dans l'app** (dont la position de défilement au retour d'une séance). **Lot B : la synthèse écrit sur le téléphone** (`AnswerWriter`, `AnswerPrompt`, `AnswerParser`), affichée en développement seulement ; les thèmes restent des exemples. Avis MDR requis avant livraison ([EMBEDDINGS.md](EMBEDDINGS.md), étape 8) ; d'ici là, aucune trace dans une version livrée. Fichiers : `app/main/(patients)/patient-search/[id].tsx`, `PatientSearchState`, `PatientSearchPresenter`, `EmbeddingIndexPreparer`, `TranscriptSearch`.

**Cadres.** G2, G4, G5 et G6 montrent le lot A. G7 montre le lot B et les barres de thèmes. En cas d'écart, cette section fait foi.

**But.** Retrouver ce qui a été dit, et quand. La recherche est immédiate et montre des citations. La synthèse s'écrit ensuite en arrière-plan, d'elle-même quand la recherche a trouvé des passages ; elle ne bloque jamais l'écran, et son échec laisse les passages intacts.

**Règle commune.** Tiro ne tire aucune conclusion : ni diagnostic, ni interprétation, ni « en hausse », ni « en baisse ». Les comptes et les dates viennent du code, jamais du LLM. Aucun code de messagerie : pas de bulle, pas de « Interroger ». Une recherche reste à l'écran, jamais dans les logs.

#### Lot A : la recherche

1. **Un seul écran**, ouvert depuis la fiche sujet. Champ toujours en haut, avec effacer ; l'effacer ramène au départ. Au départ : trois suggestions neutres. Avec des résultats : deux onglets, « Passages » et « Au fil des séances ». Retour ramène à la fiche sujet ; au retour d'une séance, résultats, onglet et position sont conservés.
2. **Passages.** « 7 passages dans 4 séances », plage de dates, année affichée si les séances couvrent plusieurs années. Au plafond (`TranscriptSearchRequest.DEFAULT_TOP_K`) : « Les 12 passages les plus proches », car le total n'est pas connu. Trois cartes, puis « Voir les 4 autres passages ».
3. **Carte.** Date, locuteur, « Mot exact » en étiquette ou « Sens proche » en texte secondaire, citation de 4 lignes au plus avec « Lire la suite », « Ouvrir à 12:40 ». Un passage à deux voix nomme chaque voix. Pas de surlignage tant que `TranscriptSearchHit` ne donne pas les mots trouvés.
4. **Au fil des séances.** Ordre chronologique. Point plein : au moins un passage. Point creux : « aucun passage proche » ; les absences qui se suivent tiennent en une ligne. Une séance qui a un passage dans l'autre onglet n'est jamais dite absente. Une séance pas encore indexée (`EncounterThemePresence.isIndexed`) est « pas encore prête », jamais absente.
5. **Préparation.** Une ligne sous le champ, saisie possible ; la recherche part dès que l'index est prêt. Ensuite : « Recherche dans 9 séances sur 12 ». Ne pas promettre d'ajout « pendant la charge » : la préparation se fait à l'ouverture de l'écran.
6. **Autres cas**, dans la page, sous le champ : aucun résultat (raison et piste ; la phrase sur les résumés n'apparaît qu'avec le lot B), une seule séance (pas d'onglet chronologique), modèle absent (champ désactivé, accès aux modèles), échec (« Réessayer »).

#### Lot B : la synthèse après la recherche

**Branché (01/01/2027)** : la réponse s'écrit sur le téléphone (`AnswerWriter` : LLM réservé, prompt dans `Pipeline/Synthesis/AnswerPrompt`, réponse lue par `AnswerParser`), depuis les passages ou depuis les séances qui ont un résumé (`SummarySourceLoader`). Après une recherche qui a trouvé des passages, la synthèse part seule : MiniLM est libéré avant que Gemma ne se charge, les deux modèles ne tiennent jamais ensemble en RAM, et la recherche suivante recharge MiniLM après la libération de Gemma. Les obstacles se déclenchent : pas de résumé, modèle absent, analyse en cours, échec, « Plus long que prévu » ; « Annuler » coupe le runner. **Reste** : l'arrêt sur un enregistrement, la vérification sur appareil et **l'avis MDR**.

1. **La base est dite avant de lancer.** Depuis des résultats : ces passages, 4 au plus, coupés à 320 caractères chacun pour un prefill court, dans une carte placée après les trois premiers ; cette carte reste l'entrée du lancement quand la synthèse ne peut pas partir seule. Au départ ou sans résultat : les résumés de ses 5 dernières séances résumées. L'app ne devine pas le type de question ; « Partir plutôt de ses résumés » change de base. Champ vide : « Sujets abordés récemment ». Une seule séance : pas de synthèse, un lien vers son résumé.
2. **Durée.** « environ une minute », à ajuster après mesure sur appareil, chargement compris.
3. **En cours.** La carte passe au-dessus des passages, qui restent lisibles : « Préparation du modèle… », puis « Rédaction sur ce téléphone… ». Pas de pourcentage. « Annuler » agit tout de suite à l'écran, même pendant le chargement, et ramène à la carte de départ sans message d'erreur. Une nouvelle recherche ou un enregistrement arrête la synthèse, et la recherche suivante recharge MiniLM.
4. **Réponse.** Deux ou trois phrases, affichées d'un bloc, sur fond `ACCENT_SOFT`, titrées « Synthèse écrite par Tiro ». Les citations restent sur fond `CARD`. Jamais de guillemets de citation, jamais d'affirmation de fréquence.
5. **Sources.** Chaque phrase porte le numéro d'une source fournie au modèle, contrôlé par le code. Une phrase sans source valide est retirée ; s'il n'en reste aucune : « Pas de réponse appuyée sur ses séances. » Ce contrôle prouve que la source existe, pas que la phrase lui est fidèle : la mention « Peut contenir des erreurs » reste toujours visible. Une source ouvre le passage à son horodatage, ou l'onglet Résumé de la séance.
6. **Non enregistrée**, non exportée : elle disparaît à la recherche suivante ou en quittant l'écran. Ouvrir une source puis revenir la conserve.
7. **Indisponible.** Modèle absent, séance en cours d'analyse ou aucun résumé : une phrase remplace le bouton, la recherche reste entière. Téléphone sans modèle compatible : rien n'est affiché.

#### Composants

| Besoin | Composant | Travail |
|---|---|---|
| Barre de recherche | `SearchField` | Ajouter le bouton effacer |
| Deux lectures | `SegmentedControl` | Tel quel |
| Suggestions | `PillButton` compact, contour | Tel quel |
| Carte de passage | `SearchResultCard` | « Sens proche » en texte, 4 lignes, « Lire la suite » |
| Chronologie | `PatientEvolutionEntry` | Ajouter « pas encore prête » |
| Préparation | `PatientPreparationNotice` | Réduire à une ligne |
| Autres cas | `Panel` | Dans la page, à la place de `PatientNoticeScreen` |
| Écran | `PatientSearchScreen` | Réunit départ, passages et chronologie |
| Synthèse (lot B) | `src/Screen/PatientSearch/Synthesis/`, réuni par `SynthesisSection` | Codé |
| Thèmes | `PatientThemeList` | Codé, exemples |

#### Textes

Les nombres et les dates sont des exemples. L'interface n'emploie ni « IA », ni nom de modèle, ni « question » dans le lot A.

| Usage | FR | EN |
|---|---|---|
| Titre, entrée | Chercher dans ses séances | Search their sessions |
| Sous-titre de l'entrée | Retrouver ce qui a été dit, et quand | Find what was said, and when |
| Champ | Un mot, un nom, un thème | A word, a name, a theme |
| Effacer (lecteur d'écran) | Effacer la recherche | Clear search |
| Suggestions | sommeil · travail · famille | sleep · work · family |
| Onglets | Passages · Au fil des séances | Passages · Over time |
| Plafond atteint | Les 12 passages les plus proches | The 12 closest passages |
| Badges | Mot exact · Sens proche | Exact word · Close meaning |
| Citation longue | Lire la suite | Read more |
| Action d'une carte | Ouvrir à 12:40 | Open at 12:40 |
| Absence | aucun passage proche | no close passage |
| Pas indexée | Séance pas encore prête | Session not ready yet |
| Préparation | Préparation de la recherche… | Preparing search… |
| Préparation partielle | Recherche dans 9 séances sur 12 | Searching 9 of 12 sessions |
| Aucun résultat, titre | Aucun passage proche | No close passage |
| Aucun résultat, lot A | Essayez un mot plus court ou un nom. | Try a shorter word or a name. |
| Aucun résultat, lot B en plus | Pour une question d'ensemble, partez de ses résumés. | For a broader question, start from their summaries. |
| Confidentialité | Tout se passe sur ce téléphone. | Everything stays on this phone. |
| Synthèse, section | Synthèse à la demande | Summary on request |
| Bilan, titre | Sujets abordés récemment | Recently discussed topics |
| Base : passages | Résumer ce que disent ces passages sur « Marc Aurèle ». | Summarise what these passages say about “Marcus Aurelius”. |
| Base : résumés | À partir des résumés de ses 5 dernières séances. | Based on the summaries of their last 5 sessions. |
| Bouton · durée | Synthétiser · environ une minute | Summarise · about a minute |
| Autre base | Partir plutôt de ses résumés | Use their summaries instead |
| Attente | Préparation du modèle… · Rédaction sur ce téléphone… | Preparing the model… · Writing on this phone… |
| Plus d'une minute | Plus long que prévu. Vous pouvez continuer à lire. | Taking longer than expected. You can keep reading. |
| Pendant l'attente | Une nouvelle recherche arrête la synthèse. | A new search stops the summary. |
| Réponse | Synthèse écrite par Tiro | Summary written by Tiro |
| Mention | Peut contenir des erreurs : vérifiez avec les sources. Non enregistrée. | May contain errors: check the sources. Not saved. |
| Analyse en cours | Une séance est en cours d'analyse. La synthèse sera possible ensuite. | A session is being analysed. The summary will be available afterwards. |
| Modèle de synthèse absent | Le modèle de synthèse n'est pas installé. La recherche fonctionne sans lui. | The summary model is not installed. Search works without it. |
| Aucun résumé | Ses séances n'ont pas encore de résumé. | Their sessions have no summary yet. |
| Échec | La synthèse n'a pas abouti. Vos séances sont intactes. | The summary did not complete. Your sessions are intact. |
| Sans appui | Pas de réponse appuyée sur ses séances. | No answer supported by their sessions. |

**Reste à mesurer.** Durée réelle des deux bases, chargement compris ; seuil de proximité sur appareil ; fidélité des synthèses sur des séances fictives.

### 2.9 Vos notes et la séance

**Statut (01/01/2027) : notes livrées ; la comparaison reste un exemple, en développement seulement** ([EMBEDDINGS.md](EMBEDDINGS.md) § 8, résumé comparé).

- **Notes** (`EncounterNote`, `EncounterNoteRepository`, `NoteStore`) : une ligne chiffrée par séance, dans la même base que le reste, effacée avec la séance par la cascade. Chaque frappe est écrite à la suite des autres ; une note vidée perd sa ligne. « Enregistré » et le pied de la maquette disent vrai, et F6 s'ouvre dans toutes les versions.
- **Comparaison** (`ComparisonSample`) : citations et horodatages viennent de la transcription ; les rapprochements et les thèmes sont inventés. « Ouvrir dans la séance » et « Ajouter à mes notes » fonctionnent ; la ligne ajoutée rejoint la note enregistrée. F7, faute d'avis MDR, reste réservé aux versions de développement.
- Écart voulu avec la maquette : un indicateur d'attente au lieu d'une barre à 40 %, faute d'avancement réel.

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
- F6 est livré : l'accueil vide peut de nouveau annoncer « vos notes ».

**Textes**

| Écran | Textes |
|---|---|
| F4 | « Vos notes », « Les écrire et les garder avec la séance » |
| F6 | « Vos notes », « Sujet Lotus · mercredi 4 nov. · 10:30 », « Enregistré », « Comparer avec la séance » (versions de développement seulement). Pied : « Enregistrées au fur et à mesure, chiffrées sur ce téléphone. Tiro ne les modifie jamais. » |
| F7 | « Vos notes et la séance ». Actions : « Ouvrir dans la séance », « Ajouter à mes notes ». Sous le deuxième groupe : « Une observation ou une idée à vous n'apparaît pas dans la transcription. » Pied : « Des différences, pas des oublis : à vous de juger ce qui compte. » |
| Pas encore transcrite | « La comparaison attend la transcription », « Vos notes sont enregistrées. Branchez le téléphone pour lancer la transcription. » |
| En cours | « Comparaison en cours… », « Vous pouvez quitter cet écran. » |
| Aucune différence | « Tout se retrouve des deux côtés », « Aucune différence entre vos notes et la transcription. » |
| Échec | « La comparaison n'a pas abouti », « Vos notes et la séance sont intactes. », « Réessayer » |

**Avant de livrer.** La comparaison demande un avis MDR avant diffusion. Les notes sont livrées seules : « Comparer avec la séance » n'apparaît qu'en développement, et la rangée « Vos notes » de F4 dit « Les écrire et les garder avec la séance ».

**Terminé quand**

- [x] Une note survit à la fermeture de l'app et reste liée à sa séance.
- [ ] Chaque citation de F7 existe dans la transcription, au bon horodatage.
- [ ] Une séance sans différence le dit simplement.
- [x] Les quatre autres cas ont leur story et leur test.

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

**À vérifier sur appareil**

- [ ] Mot de passe oublié, code du kit, nouveau mot de passe : les séances sont là.
- [ ] Ensuite, l'ancien mot de passe est refusé, le nouveau et le même code sont acceptés.
- [ ] La biométrie, si elle était active, fonctionne encore.
- [ ] Un code collé en minuscules ou sans tirets est accepté.
- [ ] Un code refusé n'efface et ne bloque rien.

## 3. Écrans déjà branchés

Les écarts relevés le 27/12 sont corrigés. Il reste les points ci-dessous, et les règles à garder.

### 3.1 Accueil, séance, sujets

**Livré (30/12)** : « Temps de parole » sur une ligne, en Plex Sans 13 : « **Sujet** 36 min · 74 tours · 71 % ».

**Règles en place**

- Le nom affiché vient de `PatientFormatter.getDisplayName` partout ; le rang est l'ordre de création du sujet, pas le numéro de séance.
- Les listes se relisent à chaque retour sur l'onglet. Date : « 4 nov. · 17:00 », avec l'année si ce n'est pas l'année en cours.
- « Tout voir », à côté de « Récentes », ouvre toutes les séances, y compris celles qui n'ont pas de sujet.
- Transcription : le sujet à gauche, **« Vous » à droite** (en-tête et texte), sans bulle. Décision de Florian (06/11) : ne pas la défaire pour suivre un cadre.
- « Rechercher » dans une séance, « Trier » et « … » restent masqués : aucun n'a d'effet.
- La légende des repères de temps ne cite que ce qui est affiché.

### 3.2 « À transcrire »

**Revu (31/12), à vérifier dans l'app.** Les deux blocs de l'accueil et « Tout voir » menaient au même écran, qui mélangeait la séance en cours et celles qui attendent. Chaque bloc a maintenant le sien. Les cadres C1, E1 et E2 (`app/AnalysisReadable`) montrent ce parcours.

| Bloc de l'accueil | Ouvre | On y voit |
|---|---|---|
| Vert, « En cours · 58 % » | le suivi de cette séance (E2, `/main/analysis/`) | ses étapes, l'étape en cours et son pourcentage, « Lire la transcription » dès que possible |
| Bleu, « 2 en attente » | « En attente » (`/main/queue`) | seulement les séances qui attendent, et pourquoi |

- Pas de « Tout voir » à côté de « À transcrire ». Celui de « Récentes » reste : c'est le seul accès aux séances plus anciennes sans sujet.
- Le bloc vert ouvre toujours le suivi, même si la séance est déjà lisible.
- Bandeau de « En attente » : la raison (charge, chaleur, nouvel essai). Si une autre séance avance : « Après la séance en cours », « La transcription démarre automatiquement. »
- Si la dernière séance en attente démarre pendant qu'on regarde : « Aucune séance en attente. »

**Reste** : la durée restante, dans le suivi, et « Reprendre » (`onResume`), dans « En attente ». Aucune donnée ne les alimente.

### 3.3 Onglet Voix

**Statut (01/01/2027)** — `prosody/CSummary` et `prosody/CStates` : codés. `prosody/VoiceLearning` : codé le 01/01, à vérifier sur appareil. L'ancienne version (trois lignes de points) ne se comprenait pas sans connaître la prosodie.

**But.** Comprendre l'onglet sans connaître les mesures. Les trois courbes brutes (hauteur, débit, volume), sans rien à quoi les comparer, ont été retirées.

1. **Pas de courbe brute** dans l'onglet, dans aucun cas.
2. **Pas encore assez de séances** (`VoiceLearning`) : le même écran que `CSummary`, en plus prudent. De haut en bas :
   - Carte : « Par rapport à ses 4 séances d'avant », la phrase (« Une voix plus aiguë. », sans « un peu » : l'app ne juge pas encore la taille de l'écart), « Le reste ressemble à ses séances d'avant. » Dessous, cinq petits segments et « Encore 1 séance pour connaître son habitude » ; la rangée ouvre « Sa voix au fil des séances ».
   - « Ce qui diffère » : la carte de `CSummary` en gris (`#F6F5F3`), avec « 107 → 119 Hz » et « à confirmer ». Pas d'ocre, pas de léger, net ou fort, pas de pastille sur l'onglet.
   - « Comme avant » : les autres aspects, avec leur coche.
   - « Voir les chiffres de cette séance », « Sa voix au fil des séances », puis la note, qui nomme la séance écartée et sa raison.
   - Rien ne diffère : « Sa voix ressemble à ses séances d'avant. », sans « Ce qui diffère ».
3. **Ce qui diffère** : une mesure y entre seulement si sa valeur sort de toutes celles des séances d'avant qui comptent. Le premier chiffre est leur médiane. La comparaison se fait sur les chiffres affichés, jamais « 0,0 → 0,0 ». Cette règle est dans `EarlierValueComparator`, côté affichage ; elle peut rejoindre `Pipeline/Prosody/Habit`. C'est un constat, pas un changement : « à confirmer » reste toujours visible. Les lignes de points et leurs échelles fixes sont retirées, avec leur `TODO(calibration)`.
4. **Moins de 3 séances d'avant qui comptent** : les segments et « Il faut 5 séances bien enregistrées avant celle qu'on lit. Rien à comparer pour l'instant. » La séance écartée reste nommée s'il y en a.
5. **Séance mal enregistrée** : la carte et sa raison, sans comparaison.
6. **Les chiffres, une fois ouverts** : « Hauteur de voix » et non « Hauteur médiane », « Débit de parole » avec « sans compter les pauses », « Longues pauses » avec « plus de 2 secondes ». Pas de « méd. », « articulation » ni « relatif » dans l'onglet.
7. **Rien ne change** : « Hauteur, débit, pauses et qualité de la voix dans son habitude. » Volume et échanges ne sont pas comparés, le texte ne les cite plus.

**« Quand dans la séance »** (`prosody/CDetail`) : les longues pauses du patient sont recalculées à chaque lecture depuis les intervalles de voix enregistrés par l'analyse (`voiceActivityIntervals`), avec le filtre du taux affiché (patient seulement, plus de 2 s et jusqu'à 30 s). Chaque trait est le milieu d'une pause ; le bouton ouvre la transcription sur la première. Les séances analysées avant l'enregistrement des intervalles n'ont pas de moments.

**Règles en place** : pas de registre de parole ni de mot qui juge la personne. Deux changements se nomment dans une phrase ; à partir de trois, « et 2 autres changements ». Rien ne change : coche verte et une phrase.

### 3.4 Réglages

**Reste** : « Prévenir quand c'est prêt » (H5). Les rangées sans effet (verrouillage automatique, mot de passe, kit, langue) restent masquées jusqu'à leur branchement.

### 3.5 Démarrage

Rien ne reste. Règles en place :

- Biométrie active : elle est le bouton principal, le mot de passe est en lien. Sinon, le champ directement.
- Le coffre qui ne s'ouvre pas et la configuration inachevée ont deux textes différents (`BrokenVaultCause`). « Réessayer » passe avant l'effacement, et l'effacement se confirme.
- Aucun message technique à l'écran : il va dans les journaux.

### 3.6 Textes

Vouvoiement partout, français et anglais à jour ensemble.

## 4. Décisions prises

| Question | Décision |
|---|---|
| Modèles : étape d'installation ou page ? | Page ouverte depuis l'accueil, trois étapes d'installation conservées (2.4) |
| Peut-on enregistrer sans tous les modèles ? | **Non** (28/12/2026) : bloqué tant qu'ils ne sont pas installés, et l'écran dit pourquoi — 2.4 |
| Qui confirme une nouvelle voix ? | Création automatique puis confirmation (`isConfirmed`, `suggestedPatientId`) — 2.3 |
| Où retrouver toutes les séances ? | « Tout voir » → `/main/encounters` — 3.1 |
| À quoi ressemble le choix d'un sujet ? | Recherche et liste dans la même feuille — 2.1, 2.3 |
| Registres de parole ? | Retirés — 3.3 |
| Nom d'un sujet | Pseudonyme numéroté + `memorableLabel` symbolique optionnel, proposé par le LLM local — 2.6 |
| Où mènent les deux blocs « À transcrire » ? | En cours → le suivi de la séance ; en attente → la liste d'attente seule (31/12/2026) — 3.2 |
| Quand peut-on ouvrir une séance ? | Dès que le texte et les locuteurs sont prêts, sans attendre la voix ni le résumé (30/12/2026) — 2.11 |
| Que montrer quand la donnée n'existe pas encore ? | Un exemple étiqueté, en développement seulement ; rien dans une version livrée (31/12/2026) |

**En cas d'écart, ce document l'emporte sur la maquette.** Une option qui ne fonctionne pas encore n'y est pas dessinée : « Ne pas déranger » (2.1), « Masquer les noms propres » (2.2), durée restante et « Reprendre » (3.2).

## 5. Vérification

Pour chaque écran :

1. Un test par méthode publique et par branche des nouveaux `State`.
2. Une story par état.
3. `pnpm run type-check`, `pnpm run naming:check`, puis les tests concernés.
4. Un parcours complet sur iOS et Android, avec un petit écran et du texte agrandi : les feuilles 2.1 et 2.2 défilent.
5. Une capture comparée à la maquette.
