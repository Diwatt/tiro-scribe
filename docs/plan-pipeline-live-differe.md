# Plan du pipeline live/différé (livrable 1)

Document de conception. Aucun code dans ce livrable. Conventions : **[SOURCÉ]** = doc
officielle citée ; **[VÉRIFIÉ]** = mesuré chez nous ou vérifié dans le code ; **[À TESTER]**
= hypothèse à confirmer par mesure. Dates de référence : runs du 16-18/11.

## 0. Faits de conception (mesurés) et décisions gelées

| Fait | Valeur | Conséquence de conception |
|---|---|---|
| Encodeur = rafale courte, limité par le calcul | 8,5 s (froid) → 13,7 s (chaud, +60 %) par fenêtre ; ×2 plus lent à 1 thread | C'est lui qu'on dose et qu'on accélère en premier |
| Décodeur = effort long, limité par la mémoire | pas 64 ms (4 thr) → 67-71 ms (1 thr) : le nombre de threads ne change presque rien | Pas la peine de moduler ses threads ; il n'attend que des pauses |
| Déchiffrement | 0,25-0,3 % du total | Lecteur séquentiel conservé, pas d'optimisation |
| Remplissage des fenêtres | −19 % de temps total (L2, seuil de traversée 2 s : 27 → 22 fenêtres) | Accélération la plus rentable, derrière validation WER |
| Resize du threadpool | ×2 et ×3 corrompent l'encodeur en silence (cos 0,007 ; ×3 = NaN) | Interdit en production |

**Décisions gelées** : pas de `ThreadpoolControl` en production — le pool reste à sa taille
origine ; la régulation se fait par **pauses entre unités de travail** (duty cycle) ;
le patch threads et l'instrumentation de capture sont archivés sur la branche
`archive/bench-threadpool` (jamais fusionnée). Le diagnostic ×2 et le run mixte P2 sont
**abandonnés** (remplacés par le dosage par pauses) ; L3 est **en pause** (lot h).
Pas de nouveau run device pour ce livrable.

**Objectif affirmé par F. : transcrire pendant la séance est l'objectif, pas une option.**
Le profil par défaut fait donc démarrer l'ASR **pendant l'enregistrement** (fenêtres
émises au fil de l'eau, régime doux dosé) ; entre deux séances ensuite ; la nuit est le
pire cas, pas le plan A.

## 1. Graphe d'étapes par séance — chaque étape persistée

Ordre des dépendances : `record → vad → (prosody ∥ windowing) → asr → diarize → speakers`.
Tout est persisté au fur et à mesure ; l'audio `.dat` chiffré est la seule chose sur disque
non SQL ; tout le reste va en SQLCipher, jamais en clair sur disque.

| Étape | Entrées | Sortie persistée | Curseur de reprise | Version de modèle | Idempotence |
|---|---|---|---|---|---|
| `record` | micro | audio `.dat` chiffré + manifeste de chunks ; fichier marqué `interrupted` si crash (recovery v2 **[VÉRIFIÉ]** `DecryptedChunk.recovery`) | compteur d'échantillons écrit (chunk le plus haut) | — (natif) | chunks append-only numérotés |
| `vad` | tampon PCM **ou** `openDecryptedStream` | carte des phrases (`SpokenPhrase`, bornes ms de flux) en SQLCipher | ms de flux traités | Silero v5 (`modelName/modelVersion`) | upsert par plage de flux — rejouer ne duplique pas |
| `prosody` | même source que `vad` | VoiceFrames en SQLCipher | ms de flux traités | modèle de hauteur à choisir (CREPE remis en cause, SwiftF0 évalué) | idem, par fenêtre de mesure |
| `windowing` | carte des phrases | fenêtres ASR planifiées (bornes ms de flux, remplissage) en SQLCipher | **progressif** : une fenêtre émise dès que ses bornes sont fixées (pause > seuil franchie ou 30 s de parole atteinte), sans attendre la fin de l'enregistrement ; replanification complète à la carte fermée | — (règles) | clé (séance, n° de fenêtre) |
| `asr` | fenêtre déchiffrée → découpe → pad | SpeechTurn(s) en SQLCipher, par fenêtre | index de fenêtre (nbWindowsDone) | Whisper turbo + MD5 des `.pte` | une fenêtre = un lot de SpeechTurns clé (séance, fenêtre) ; rejouer remplace |
| `diarize` | carte des phrases → sous-découpe ≤ 5 s **dérivée de la carte**, sans refaire le VAD (**[VÉRIFIÉ]** `AudioCutterPolicy.forDiarization` : max 5 s / min 1,5 s, calibrage CAM++ 0,4) | label haut-parleur par sous-clip | index de sous-clip | CAM++ | idem, par sous-clip |
| `speakers` | SpeechTurns + labels + VoiceFrames | transcript final (Entité Transcription) | complète à la fin de `asr` | — (règles) | recalculable, clé (séance) |

## 2. Même code en direct et en différé

- Une étape est indépendante de sa source : elle consomme soit le **tampon PCM en direct**
  (avant chiffrement, « dual stream » du § 2 de l'architecture), soit le flux relu par
  `openDecryptedStream`. Même implémentation de l'étape, deux implémentations de la source.
- **Compteur d'échantillons unique** depuis le début de l'enregistrement = référence commune
  de la carte, de la prosodie et du re-lecture. **Test exigé** (lot e) : VAD en direct
  contre VAD relu depuis le fichier → **même carte**, échantillon près.
- Le direct ne bloque jamais l'écriture chiffrée : **file bornée** ; en retard, on marque
  le trou (plage de ms non analysée) et l'écriture continue.
- Le différé reprend au curseur laissé par le direct : les trous sont recalculés depuis le
  flux, jamais de doublon (les clés d'idempotence du § 1).
- Crash en séance : fichier `interrupted`, carte partielle — le différé recalcule seulement
  la partie manquante (à partir du curseur de la carte).
- **Décision maintenue** : audio complet chiffré, silences compris — jamais de chiffrement
  après le VAD (une erreur de VAD deviendrait irréversible ; les pauses sont cliniques).

## 3. Mode d'exécution par étape (configurable)

Modes : `live` (pendant l'enregistrement) / `background` (dosé par pauses, sous budget) /
`onCharge` (seulement branché) / `now` (pleine puissance, à la demande).

Profils exemples :

| Profil | vad | prosody | windowing | asr | diarize | speakers |
|---|---|---|---|---|---|---|
| **Défaut** | live | live | live | background | background | à la fin de asr |
| **Vieux téléphone** (RAM faible ou réglage) | onCharge | onCharge | onCharge | onCharge | onCharge | onCharge (ou `now` à la demande) |
| **« Transcrire maintenant »** | — (utilise ce qui existe) | — | now | now | now | now |

Ce qui choisit le profil : le **réglage utilisateur** (préférence explicite), les
**capacités de l'appareil** (RAM disponible — VmHWM 2,6-2,7 Go **[VÉRIFIÉ]** fixe le
plancher d'entrée de gamme), et l'**action ponctuelle** (« transcrire maintenant » passe
tout en `now` pour cette séance). Le mode vit sur le QueueItem de chaque étape (§ 6).
Implémenté : l'étape déclare `isOnChargeOnly` dans son `StepNeeds`, la file enregistre
l'item `onCharge`, et le budget difère (`Deferred - ChargingRequired`, réessai périodique
de 30 s) une étape `onChargeOnly` tant que le téléphone n'est pas branché — le worker ne
lit jamais le mode, seul le budget décide.
Le profil par défaut fait démarrer l'ASR **pendant la séance** : les fenêtres émises
progressivement par `windowing` (§ 1) sont traitées en `background` dosé, pas seulement
après l'enregistrement.

**Le profil par défaut est la cible.** Jusqu'au lot (e), le `vad` tourne en **différé**
(pull actuel) : le profil par défaut s'applique avec cette seule différence, le reste
du graphe inchangé.

## 4. Ordonnanceur et dosage par pauses

- L'ordonnanceur choisit la prochaine unité de travail : dépendances satisfaites ∧ mode de
  l'étape ∧ état du téléphone. Unité ASR = **une fenêtre**.
- Signaux : thermique (Android `PowerManager.getCurrentThermalStatus` /
  `getThermalHeadroom` ; iOS `ProcessInfo.thermalState`), **niveau de batterie**
  (expo-battery `getBatteryLevelAsync`, 0-1, inconnu = `-1` → null), charge,
  mode économie d'énergie, enregistrement en cours, app au premier plan, utilisateur actif.
- **Régimes = pauses entre unités, proportionnelles au travail** (duty cycle, décisions du
  19/11) : la pause après une unité est la durée de cette unité × facteur du régime
  (Gentle × 1,0 soit 50 % d'activité ; Normal × 0,1), plafonnée à 30 s — jamais un délai
  fixe. La table de décision complète (arrêt → enregistrement / now / thermique → pause
  due → besoins de l'unité → Granted/Deferred/Refused) vit dans
  `plan-compute-budget.md` (§ 2), avec les règles « now n'est pas un bypass » et la
  mémoire avant tout chargement de modèle. Règle qui ne change pas :

| État du téléphone | Traitement |
|---|---|
| SERIOUS+ / économie d'énergie | refusé (pas d'unité) |
| **enregistrement en cours** | refusé — **valeur initiale prudente** ; cible = régime doux pendant la séance (thermique nominal uniquement, **arrêt immédiat si l'écriture chiffrée prend du retard**) ; sur batterie < 50 % → refusé quelle que soit l'option (`BatteryReservedForRecording` — la séance doit tenir), branché → règle thermique seule |
| sur batterie < 20 % hors enregistrement | régime Paused (`BatteryLow`) ; « maintenant » refuse sous 10 % — une demande ne doit pas tuer le téléphone |

**Critère d'activation du régime doux pendant l'enregistrement** [À TESTER, télémétrie
fournie par le lot e] : sur une séance complète enregistrée en régime doux, **zéro trou
marqué et zéro retard d'écriture** (latence d'écriture de chunk sous un seuil défini au
lot e) **et thermique nominal du début à la fin**. Tant que ce critère n'est pas mesuré
sur une vraie séance, le refus reste la règle pendant l'enregistrement.
(facteurs initiaux **[À TESTER]**, à caler sur la chauffe mesurée : +60 % d'encodeur
vers w13 sans pause.)

- Encode et décode d'une fenêtre restent enchaînés **en mémoire seulement** : les encodings
  contiennent la parole, jamais persistés. En cas de kill, on ré-encode la fenêtre
  (~10 s perdues au pire) — pas de checkpoint intra-fenêtre.
- Les SpeechTurns d'une fenêtre sont persistés dès la fin de la fenêtre, **puis** le curseur
  (index de fenêtre) avance. C'est le checkpoint.

## 5. Cycle de vie du modèle (chargement/déchargement de Whisper)

Whisper turbo ≈ **2,7 Go en RAM** (VmHWM mesuré 2,6-2,7 Go **[VÉRIFIÉ]**) pour
**~3 s de chargement** [VÉRIFIÉ]. Ces deux chiffres décident de tout le reste :

- **Charger/décharger par fenêtre est exclu** : 3 s × N fenêtres et un churn mémoire
  pour rien. Une charge = un créneau de traitement (à la réservation de la première unité
  `asr`), un déchargement = fin du créneau ou inactivité (aucune fenêtre depuis X min,
  valeur initiale 5 min [À TESTER]).
- **Pendant une séance** (profil par défaut) : Whisper reste chargé tant que l'ASR
  avance en régime doux pendant l'enregistrement — possible seulement si la RAM le
  permet, sinon le profil bascule le différé après la séance.
- **Téléphone à RAM limitée** (profil « vieux téléphone ») : charger Whisper pendant
  l'enregistrement peut tuer l'app → interdit ; ASR seulement en `onCharge`/`now`, le
  modèle est chargé à l'ouverture du créneau et déchargé à la fin.
- **Le budget porte le cycle de vie** (`LoadedModelStore` : charge au premier besoin,
  ne décharge jamais un modèle emprunté, évicte les non-empruntés sur pression mémoire)
  — jamais les étapes elles-mêmes ; contrat détaillé dans `plan-compute-budget.md` (§ 6).
- **[À TESTER]** : coût résiduel après déchargement (fuites natives), temps de
  re-charge à chaud, VmHWM réel sur un téléphone < 4 Go de RAM libre. Suivi VmRSS
  pendant tout le lot d (le chiffre d'entrée de gamme).

## 6. QueueItem = une par (séance, étape)

**[VÉRIFIÉ]** l'entité existe (`src/Entity/QueueItem.ts`) : `uuid`, `encounterId`,
`encryptedAudioPath`, `errorMessage`, `maxRetries`, `metadata` (json), `pipelineStage`
(enum `PipelineStage` à 4 valeurs : Waiting/Transcribing/Anonymizing/ToSync), `priority`,
`processingOffset`, `progressPercent`, `nbRetries`, `status` — et n'est branchée à rien.

Changements de schéma (réalisés au lot (a)) :

- **`pipelineStage` déprécié** : il décrit la synchronisation/anonymisation, pas notre graphe.
  Colonne conservée (les bases existantes migrent sans reconstruction) mais **plus aucun usage
  nouveau** — champ et accesseurs `@deprecated`. **Anonymisation et synchronisation deviendront
  des étapes du graphe** (`StepKey` s'étendra quand leur lot arrive).
- **`step` en texte libre** — jamais une colonne enum : `p.enum` génère sous SQLite un CHECK qui
  figerait la liste (ajouter une clé imposerait une reconstruction de table que
  `schema.update()` ne fait pas). L'énumération TS `StepKey` reste la liste des clés connues
  côté code (record/vad/prosody/windowing/asr/diarize/speakers). Même règle pour `cursorUnit`
  (`ms`/`windowIndex`) et `executionMode` (live/background/onCharge/now).
- **Ajoutés** : `step` (texte), `modelVersion` (texte, ex. `whisper-large-v3-turbo-int8@8da8w-v2`),
  `executionMode` (texte), et un **index unique (encounterId, step)**.
- **Curseur** : `processingOffset` réutilisé, l'unité déclarée par `cursorUnit`.
- **Sort des QueueItem existants** : purge one-shot par la migration versionnée 1 (§ 7.1) — les
  lignes pré-pipeline n'étaient branchées à aucun traitement (seule source : `FixtureLoader`).
- **Séances déjà transcrites (backfill)** : l'ancienne chaîne `EncounterTranscribe` a produit une
  transcription complète — l'étape le déclare (`isCoveredByExistingTranscription`) et la file crée ses items
  **Completed**, `modelVersion` = `Transcription.modelName@modelVersion` (ou `unknown@unknown`).
  Ces séances **ne retranscrivent jamais au backfill** : les turns pré-pipeline (sans `windowIndex`)
  ne se mélangent jamais aux nouveaux. Une retranscription passe uniquement par l'invalidation
  (§ 7), qui remplace toute la transcription.
- **Schéma additif suffisant ?** Oui pour les colonnes et les tables nouvelles — mais PAS pour
  l'index unique sur une base peuplée (la colonne `step` en défaut ferait des doublons) : d'où la
  purge versionnée AVANT le sync additif (§ 7.1).

## 7. Invalidation (version de modèle) et migrations versionnées

Chaque sortie porte la `modelVersion` qui l'a produit (SpeechTurn, carte, VoiceFrames). Le
rembobinage est **calculé depuis le graphe déclaré** (`StepGraph.computeStepsToReset` : l'étape
et tous ses descendants), pas écrit dans une table : changer une version remet à zéro toute la
chaîne aval. Le rewind remonte aussi les **ancêtres qui n'ont rien produit** (`hasPersistedOutput` par
séance) — une chaîne sans sortie (backfill Completed, sorties absentes) est reconstruite depuis la
source de vérité, une chaîne produite garde son amont. Chaque étape touchée efface sa table
typée (`clearOutput`), chaque item repasse Pending/curseur 0 sans consommer de retry, un seul
flush. Cas types (le calcul couvre ces cas, la table est une illustration) :

| Modèle changé | Refaire | Conserver |
|---|---|---|
| Whisper (asr) | asr, speakers | record, vad, prosody, windowing, diarize |
| Silero (vad) | vad, windowing, asr, diarize, speakers | record, prosody |
| Modèle de hauteur (prosody) | prosody, speakers (speakers consomme les VoiceFrames) | tout le reste |
| CAM++ (diarize) | diarize, speakers | record, vad, prosody, windowing, asr |

### 7.1 Migrations versionnées (mécanisme maison)

Le Migrator MikroORM n'est pas installé (`@mikro-orm/migrations` absent) et suppose des fichiers
de migrations embarqués dans le bundle — mécanisme maison minimal, documenté ici et dans la
référence d'architecture (§ 4) :

- la version du schéma vit dans **`PRAGMA user_version`** ;
- une migration = une classe idempotente implémentant `SchemaMigration` (`version`,
  `description`, `run`), listée dans `Database.initialize` ;
- `SchemaMigrator` exécute les migrations de version supérieure à la version stockée, chacune
dans **une transaction qui incrément aussi `user_version`** — un boot tué garde soit la
migration et sa version, soit l'ancien état ; rejouer une base à jour n'applique rien ;
- puis `schema.update({ safe: true })` reste le chemin **additif** (colonnes, tables,
index) — jamais de reconstruction ;
- migration 1 = `PrePipelineQueueItemsPurge` : si `queue_items` n'a pas la colonne `step`, purge des
lignes pré-pipeline (jamais de conversion), pour que l'index unique se crée sans conflit.

Registre des étapes : chaque `Step` est auto-décrit (`key`, `dependsOn`, `cursorUnit`,
`modelVersion`, `isCoveredByExistingTranscription`, `hasPersistedOutput`, `isUnitReady`, `run`, `clearOutput`) et le
`StepGraph` valide le graphe au démarrage (doublon, dépendance inconnue, cycle) et fournit
l'ordre et la closure d'invalidation. Le scheduler et la file ne connaissent aucune étape par
son nom — un test d'architecture (`StepGraphNeutrality`) l'interdit — et
`ensureQueueForEveryEncounter` backfill idempotemment les étapes ajoutées après coup.

## 8. Outillage : ordonnanceur maison, réveils externes

- **Pas de bibliothèque de file externe** : react-native-job-queue et équivalents ont leur
  propre SQLite non chiffrée, ne gèrent ni dépendances entre étapes ni budget de dosage
  **[SOURCÉ : docs du projet]**. L'ordonnanceur s'écrit en TypeScript sur QueueItem +
  SQLCipher + MikroORM : `nextUnitOfWork()` (dépendances ∧ mode ∧ signaux), réservation,
  checkpoint par unité, reprise au curseur.
- Les briques externes servent seulement de **réveil** :
  - **expo-background-task** (à ajouter, SDK 58) **[SOURCÉ]** : `TaskManager.defineTask` +
    `registerTaskAsync` ; `minimumInterval` en minutes (min 15, défaut 12 h), le système
    décide du créneau (iOS : souvent la nuit). iOS : `BGProcessingTaskRequest` avec
    `requiresNetworkConnectivity = true` **codé en dur** dans le module → le créneau OS
    n'arrive qu'avec du réseau ; s'aligne avec le régime « nuit au cabinet ». Android :
    WorkManager. Config plugin : ajoute `UIBackgroundModes: processing` +
    `BGTaskSchedulerPermittedIdentifiers`.
  - **Service de premier plan Android** (notification « transcription en cours ») pour
    `now` **[SOURCÉ : doc Android, à re-constater au lot c]** : type obligatoire +
    permission associée depuis Android 14 ; `dataSync` plafonné 6 h/jour depuis Android 15
    (le type `mediaProcessing`, API 35, vise exactement le traitement de média) — à
    choisir au moment du code.
  - **BGContinuedProcessingTask (iOS 26)** pour « transcrire maintenant » **[SOURCÉ :
    doc Apple]** : démarre au premier plan en réponse à une action utilisateur, continue
    en arrière-plan ; progression affichée en Live Activity, **progression obligatoire**
    (les tâches sans progression sont tuées en priorité sous contrainte), annulable par
    l'utilisateur ; fermer l'app via l'app switcher annule sans notification.
- Chaque réveil ouvre un **créneau** : l'ordonnanceur traite des unités jusqu'au budget ou
  à l'expiration, checkpoint par unité, retour propre.

## 9. Contraintes d'arrière-plan iOS / Android

- **[SOURCÉ]** iOS 26 : le GPU **en arrière-plan est possible** pour une continued
  processing task — `requiredResources = .gpu`, capability « Background GPU Access »
  (entitlement), après vérification `BGTaskScheduler.supportedResources.contains(.gpu)`;
  la doc cite explicitement « Core ML processing » parmi les cas. Sur iOS < 26 : aucun
  mécanisme documenté → CPU seulement.
- **[SOURCÉ : Apple Developer Forums, threads 816774 et 807957]** des développeurs
  rapportent `supportedResources` **sans `.gpu`** sur iPhone 15 Pro et 16 Pro ; à ce
  jour la capability n'apparaît que sur certains iPad **[À TESTER]** sur notre iPhone
  cible. **Conséquence : sur iPhone, l'accélérateur tourne au premier plan seulement**
  — en arrière-plan (`background`/`onCharge`), CPU ; sur iPad, `.gpu` à vérifier avant
  de compter dessus.
- **[SOURCÉ]** Apple : fermeture via l'app switcher annule les tâches en cours sans
  notification ; les tâches sans progression sont tuées en priorité.
- **[À TESTER]** « un modèle CoreML tourne 4-5× plus lent en arrière-plan » — claim de
  forums, aucune doc officielle Apple ; à mesurer chez nous (L3) avant d'organiser
  quoi que ce soit autour.
- **[À TESTER]** Android : effet du statut thermique sur le scheduling des jobs
  (WorkManager throttling) avec notre charge GPU/NPU.
- **Conséquence de conception** : en `background`, tout tourne **CPU** (XNNPACK, le
  chemin actuel) ; GPU/CoreML réservés au premier plan (`onCharge` app ouverte) ou à
  `now` via continued task iOS 26+ **sur iPad uniquement**, si `supportedResources`
  contient `.gpu` ; sur iPhone, accélérateur au premier plan seulement. Le modèle
  d'étape doit donc pouvoir porter plusieurs **implémentations** (cpu / accélérateur)
  choisies selon le mode et le contexte.

## 10. Remplissage des fenêtres

Derrière un réglage, **désactivé** tant que le WER n'est pas validé sur la référence
continue (144 phrases, attendue de F.). Implémentation au moment du `windowing` (étape 4) :
traversée des pauses ≤ 2 s (L2 : −18,7 % de temps total), coupe énergie pour les phrases
> 30 s, invariant zéro-perte vérifié. Réactivé après validation WER — il compte comme une
accélération du lot (h).

## 11. Découpage en lots

**(a) Socle** — modèle d'étape + QueueItem par étape (schéma § 6) + persistance + reprise +
ordonnanceur minimal. Démonstration avec deux étapes existantes : VAD différé + ASR par
fenêtre, sur le pull actuel (pas de nouveau run device).
Tests : idempotence (rejouer une fenêtre → 0 doublon) ; **reprise après kill au milieu de
la fenêtre 2/27** → reprise à la fenêtre 2, transcript final identique au run non
interrompu (tokens). *Fini quand* : le transcript du run interrompu est identique.

**(b) Dosage par pauses et modes** — signaux du téléphone, régimes, profils.
Tests : pause réellement respectée (mesurée) ; séance traitée en arrière-plan sans
dégrader l'UI ; écriture chiffrée intacte pendant un traitement simultané. *Fini quand* :
température de fin de run sous un seuil défini, UI fluide, enregistrement intact (aucun
trou, aucun retard d'écriture), débit (fenêtres/heure) mesuré pour chaque régime.

**(c) Réveils en arrière-plan** — expo-background-task + service premier plan Android
(+ BGContinuedProcessingTask pour « now » iOS 26). Tests : créneau nuit déclenché ;
kill pendant créneau → reprise au curseur. *Fini quand* : séance traitée du soir au
matin sans action utilisateur.

**(d) Worklet P6** — l'interface ne gèle pas quand le travail tourne, app ouverte.
Tests : FPS pendant transcription à l'écran. *Fini quand* : dégradation UI sous seuil.
Suivi VmRSS/VmHWM pendant tout le lot (le chiffre d'entrée de gamme).

**(e) Direct** — VAD + carte des phrases pendant l'enregistrement (dual stream, file
bornée, trous marqués). Tests : VAD direct == VAD relu (même carte, échantillon près) ;
crash en séance → carte partielle + fichier `interrupted`, différé complète la partie
manquante. *Fini quand* : la carte est complète et exacte dans tous les cas de crash.

**(f) Remplissage des fenêtres** — derrière réglage (§ 10). Tests : WER sur référence
continue. *Fini quand* : WER validé + gain mesuré sur un run propre.

**(g) Prosodie** — VoiceFrames en direct. Après le choix du modèle de hauteur. Tests :
créneau live sans retard d'écriture. *Fini quand* : VoiceFrames d'une séance réelle
persistés, jamais de trou bloquant.

**(h) Accélérations** — branchées une par une dans le pipeline, **sans en changer la
structure**, chacune avec **0 diff de tokens sur les 27 fenêtres** (protocole thermique) :
V3 module C++ du choix du token depuis `archive/next-token-picker` (~9 %, code prêt,
risque faible) ; L3 encodeur accélérateur (Vulkan Android, CoreML iOS — faisabilité
d'abord, implémentation par contexte § 9) ; remplissage (lot f). Le modèle d'étape porte
plusieurs implémentations, choisies selon le mode et le contexte.
