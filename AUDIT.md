# AUDIT — Tiro Scribe (11/11/2026)

> Périmètre : `TODO.md` d'abord, puis état global du dépôt (branche `dev`, HEAD `d435cce` + arbre de travail non commité).
> Chaque constat est marqué **[VÉRIFIÉ]** (commande ou lecture faite pendant l'audit), **[DOC]** (repris d'un document du dépôt, non rejoué) ou **[NON VÉRIFIÉ]**.
> Rien n'a été modifié en dehors de ce fichier.
>
> **Suite donnée le 11/11 :** `TODO.md` a été réécrit. Les numéros de ligne cités ci-dessous renvoient à l'ancienne version, conservée dans `docs/archive/TODO-2026-11-11.md`. Les quatre contradictions du §3.3 sont arbitrées (voir `TODO.md` §2).

## 1. Verdict

Le socle technique est sain : type-check à 0 erreur, 908 tests verts en 8 s, chiffrement audio en enveloppe, base SQLCipher, boot protégé par mot de passe, décisions prises sur mesures.

Trois problèmes dominent tout le reste :

1. **Le `TODO.md` ne décrit plus le projet.** Il présente Parakeet comme l'ASR retenu alors que `docs/app_design_architecture.md` le disqualifie depuis le 10/11 au profit de Whisper large-v3-turbo. Le chantier turbo, en cours aujourd'hui, n'a aucune entrée dans le TODO.
2. **Le chemin produit n'existe pas de bout en bout.** Un utilisateur réel peut enregistrer, mais rien ne consomme l'enregistrement : pas de file créée, pas de transcription persistée, écrans branchés sur des données d'exemple. Toute la chaîne ne tourne que depuis la DevConsole.
3. **Deux hypothèses fondatrices ne sont ni validées ni planifiées** : le traitement différé en arrière-plan (aucun code, aucune dépendance) et la durabilité des écritures en base (bug critique documenté, absent du TODO, non corrigé dans `src/Database/`).

Recommandation : geler les chantiers d'exploration (témoin OS, Gemma, embeddings, prosodie « Habitude ») jusqu'à ce qu'une séance réelle traverse l'app sans DevConsole.

## 2. Mesures de l'audit

| Vérification | Résultat |
|---|---|
| `pnpm run type-check` | **0 erreur** [VÉRIFIÉ] |
| `pnpm jest` | **908 verts / 914**, 6 skipped, 106 suites sur 107, 8 s [VÉRIFIÉ] |
| Arbre de travail | **234 chemins non commités** : 144 modifiés, 26 supprimés, 64 non suivis ; diff suivi = 170 fichiers, +3 235 / −4 338 [VÉRIFIÉ] |
| Historique récent | 4 derniers commits intitulés `wip` [VÉRIFIÉ] |
| CI (`ci.yml`) | n'exécute que `pnpm test` : ni type-check, ni Biome [VÉRIFIÉ] |
| Tests natifs Kotlin / Swift, Biome, builds | non exécutés (build lourd, émulateur déjà lancé ; Biome interdit par `AGENTS.md`) [NON VÉRIFIÉ] |
| Taille du `TODO.md` | 408 lignes, 133 Ko, ≈ 62 000 tokens ; ligne 174 = 11 937 caractères [VÉRIFIÉ] |

## 3. `TODO.md` — erreurs et affirmations périmées

### 3.1 Erreur majeure : l'ASR

| Ce que dit le TODO | Réalité |
|---|---|
| Parakeet-TDT est le chemin ASR, « gate P3 franchi » (l.127-129, 150-151, 174) | **Parakeet disqualifié le 10/11** : bascule FR→EN même sur audio propre, 57,6 % de WER en fp32 officiel sur les fenêtres corrigées, 89,6 % en int8 déployé (`docs/app_design_architecture.md` l.129, l.224) [DOC] |
| « Whisper large » écarté (§4, l.390) | Cible actuelle = **Whisper large-v3-turbo** en `.pte` custom [DOC] |
| Aucune entrée pour turbo | Le chantier n'apparaît que par ricochet (l.178 « après l'intégration de Whisper turbo ») [VÉRIFIÉ] |
| Extrapolations « 4 h de séance ≈ 2 h 05 », RTF 0,09-0,16, fenêtre 28 s, réattribution par `frameIndexes` (l.174) | Toutes mesurées avec Parakeet : à refaire avec turbo (fenêtre 30 s, timestamps Whisper) |
| Catalogue mock « 100 % Parakeet » (l.127) | Toujours vrai dans `src/Api/mocks/inference-models.json` et `db.json` ; aucun code Whisper dans `src/` [VÉRIFIÉ] |

Leçon à consigner dans le TODO : le WER FLEURS (6,13 %, l.121) a validé le harnais, pas le modèle sur notre domaine. La quantification int4 a été acceptée sur 10 clips. **Tout choix de modèle doit passer par les fixtures du domaine (podcast corrigé, entretien clinique, far-field) avant tout travail d'export ou d'intégration.**

État turbo d'après les notes de passation (agentmemory, 11/11) [DOC] : encodeur fp32 ≈ 2,55 Go, WER `.pte` 33,2 % contre 17,7 % pour le pipeline HF sur les 5 fenêtres corrigées (écart non expliqué), quantification int8 sans gain de taille. Ces trois points sont des risques de faisabilité sur un téléphone de 6 Go ; ils méritent des seuils go/no-go écrits (voir §7, jalon M1).

### 3.2 Autres affirmations fausses ou périmées

| Ligne | Affirmation | Constat |
|---|---|---|
| 15-34 | « État de départ » : ASR stub, sessions ONNX, 628 tests, 45 erreurs tsc, ORT 1.24.3 dans la stack | Photographie du 27/10, fausse sur chaque point aujourd'hui [VÉRIFIÉ] |
| 11 | « Implémenter phase par phase, dans l'ordre » | Non suivi : P3, P4, P5 et P6 avancent en parallèle |
| 59 (R1) | Patch pnpm `@react-native/babel-preset@0.85.3` « toujours en place » | Aucun patch babel dans `patches/` ni `pnpm-workspace.yaml` ; le preset est en 0.88.0 [VÉRIFIÉ] |
| 65 (R9) | Patchs MikroORM 7.2.5 | Patchs en **7.2.7** ; un troisième patch, `react-native-blob-util@0.25.1`, n'est documenté nulle part [VÉRIFIÉ] |
| 69, 331 (R8) | 16 KB : « AAR Microsoft non alignés » | La cause citée (ORT) a disparu. Le problème reste réel : `AGENTS.md` signale le dialogue de compatibilité 16 KB au lancement |
| 80-84 | Recette « Re-validation plugin ORT » | Obsolète (ORT retiré le 03/11) |
| 296, 330 | L4 « pods ORT, dépend de L2 » ; « vérifier … ORT sur build release » | Obsolètes |
| 107 | « Sourcer + convertir les extraits TV » non coché | Fait de facto (Gloria, `psycho_tcc`, `entretien_clinique_lea`, far-field) |
| 50, 390 | « TTS écarté » pour les fixtures | Les fixtures TTS (`speech_thomas_16k.wav`) servent de golden partout dans P3 |
| 166, 408 | « `Runtime` reste single-session » | Contredit par l.174 (« note obsolète ») |
| 245 | Diarisation non cochée | Passe 2 implémentée ; les noms cités (`SessionDiarizer`, `SessionTranscribe`, `SpeakerEmbedder`) ont été renommés ou supprimés dans l'arbre de travail (`EncounterDiarizer`, `EncounterTranscribe`, `SpeakerVectorExtractor`) [VÉRIFIÉ] |
| 281 | SQLCipher : « clé 256 bits → Keychain/Keystore », `DatabaseKeyVault` | Remplacé le jour même par le keyfile (l.268) ; `DatabaseKeyVault` supprimé |
| 284 | Liste des dépendances sans import | Majoritairement déjà retirées. Restent sans aucun import : `@react-native-async-storage/async-storage`, `@react-native-community/datetimepicker`, `expo-audio`, `msw`, `@react-native-vector-icons/material-design-icons` (à confirmer : dépendance possible de Paper). `js-yaml` est désormais utilisé (3 fichiers) [VÉRIFIÉ] |
| 285 | `tiro-scribe.sqlite` « toujours suivie » | Plus suivie au HEAD, mais présente dans 3 commits (`993eed9`, `cce9dda`, `cb94f6d`) et toujours sur disque à la racine. `repomix-output.xml` (1,2 Mo) est encore suivi. `expo-main/` n'est pas vide (46 entrées) et est ignoré [VÉRIFIÉ] |
| 288 | Code mort `Util/AsyncQueue.ts` | Déjà supprimé ; `src/Util/` contient `ErrorMessage`, `EventLoop`, `Timer` [VÉRIFIÉ] |
| 289 | « 23 fichiers d'exceptions » | 31 fichiers : 11 `*Error`, 18 `*Exception`, plus `EncounterNotFound` sans suffixe et `TranscriptionNotImplementedError` encore présent [VÉRIFIÉ] |
| 297-314 | Table des bumps | Presque tous faits (zod 4.6.7, kysely 0.29.8, rhf 7.91, biome 2.6.5, react 19.3.1…). Restent lucide 0.575 et uuid 13 [VÉRIFIÉ] |
| 366-367 | 3 erreurs tsc restantes (`ServicesContext`, `AsyncButton`) | 0 erreur aujourd'hui [VÉRIFIÉ] |
| 373 | « À régler avec le bump RNTL 14 » | `@testing-library/react-native` n'est plus dans `package.json` [VÉRIFIÉ] |

### 3.3 Contradictions avec des décisions actées

Ces points demandent un arbitrage explicite de ta part ; je ne tranche pas.

| Sujet | Dans le TODO | Décision enregistrée |
|---|---|---|
| Conservation de l'audio | l.221 (10/11) : l'audio sert à la prosodie et aux retraitements, « seul le mode Incognito prévoit sa destruction » | 05/11 : audio détruit dès la transcription, dans tous les modes ; Incognito ne se définit pas par la suppression de l'audio |
| Incognito | l.271-272 : switch et flow zero-knowledge en P5 | 05/11 : Incognito hors V1, définition non terminée |
| Serveur | l.272 « le serveur ne reçoit qu'un blob », l.277 « Remote RAG » | 05/11 : aucun serveur en V1 |
| Modèle économique | §4 : 49-69 €/mois, seuil 200-300 abonnés | 06/11 : gratuit par conception, payant seulement là où un coût récurrent l'impose |

Sur l'audio, une contrainte technique s'ajoute : le design en deux passes (l.243-245) relit le `.dat` pour la diarisation et la prosodie. L'audio doit donc vivre au moins jusqu'à la fin de la passe 2. La règle à écrire est probablement « détruit à la fin du traitement complet », pas « dès la transcription ».

## 4. `TODO.md` — ce qui manque

Classé par gravité.

1. **Bug de durabilité de la base (critique).** `docs/handoff-asr-langue-anglaise.md` §5 : toutes les écritures sont visibles en session puis annulées à la mort du processus (commit kysely-expo perdu), le thérapeute disparaît à chaque démarrage à froid. Correctif identifié, volontairement non appliqué [DOC]. `src/Database/Database.ts` n'a pas de contournement ; une sonde (`DatabaseSurvivalProbe`) et un test (`KyselyExpoDurability.test.ts`) existent, non suivis par git [VÉRIFIÉ]. Aucune ligne dans le TODO. Je n'ai pas reproduit le bug.
2. **Chantier Whisper turbo** (voir §3.1).
3. **Exécution en arrière-plan.** La promesse « enregistrer maintenant, traiter plus tard sur chargeur » n'a aucun support : pas de `BGProcessingTask`, pas de `WorkManager`, pas de dépendance de tâche de fond [VÉRIFIÉ]. L'inférence tourne dans Hermes, donc dans une app vivante. La clé de base n'existe qu'en RAM après saisie du mot de passe (l.175, point ii). Le sujet n'apparaît que comme « question ouverte » d'un chantier différé (l.229). C'est l'hypothèse la plus structurante du produit : elle mérite un spike en tête de liste. Sans réponse, l'usage V1 réel est « laisser l'app ouverte, téléphone branché ».
4. **Raccord enregistrement → pipeline.** `EncounterRecorder` passe l'encounter en `ToProcess`, mais aucun `QueueItem` n'est créé hors fixtures DevConsole et rien ne les consomme [VÉRIFIÉ]. `HomeScreen` et `TranscriptDetailScreen` lisent `EncounterSample` [VÉRIFIÉ]. Le TODO le couvre en P4, mais noyé entre prosodie et embeddings.
5. **Destruction de l'audio.** Aucun appel de shred côté TS [VÉRIFIÉ] ; mentionné seulement au milieu de la ligne 174.
6. **Dépendance à un backend.** `EXPO_PUBLIC_API_BASE_URL` est obligatoire et le catalogue de modèles vient de `/inference-models`, servi par le mock local sur le port 3000 [VÉRIFIÉ]. Un build de release n'a pas de serveur, et la vision est « pas d'infra ». `docs/bench.md` décrit déjà un catalogue embarqué (`ModelCatalog`) : à promouvoir en décision produit.
7. **iOS en retard.** Toutes les mesures de performance viennent du Pixel 10a ou de l'émulateur ; iOS n'a que des builds simulateur (28/10, 05/11). Aucun ASR n'a tourné sur un iPhone physique. Les limites mémoire d'iOS sont plus strictes pour un modèle de plusieurs Go [DOC].
8. **Robustesse d'un enregistrement réel.** Séance d'une heure écran verrouillé, appel entrant, perte du focus audio, disque plein : aucun item. Comportement actuel [NON VÉRIFIÉ].
9. **Fuite mémoire native suspectée.** Gels de l'émulateur sur 3 runs longs sur 4 (`app_design_architecture.md` l.266) : à instrumenter, absent du TODO [DOC].
10. **Cadre juridique au-delà du MDR.** Consentement du patient à l'enregistrement, données de santé et empreinte vocale (données biométriques au sens du RGPD), analyse d'impact. À faire valider par le juriste déjà prévu pour le MDR. Au passage : un biocode projeté reste une donnée biométrique **pseudonymisée** ; le terme « anonymisation » (`AGENTS.md`, section Biocode) est à corriger.
11. **CI.** Ajouter `type-check` : il est à 0, c'est le moment de le verrouiller.

## 5. `TODO.md` — problèmes de structure

- **Quatre documents en un** : plan, journal de bord, registre de décisions, catalogue de pièges. 47 cases cochées et leurs comptes rendus cohabitent avec 71 cases ouvertes.
- **Illisible par les agents** : `AGENTS.md` impose sa lecture, or il dépasse la limite de lecture en une passe (≈ 62 000 tokens contre 25 000). Un agent le lit donc partiellement, d'où le risque de travailler sur une décision périmée.
- **Lignes-fleuves** : 6 lignes dépassent 3 000 caractères. La ligne 174 contient cinq renommages successifs du même objet et une décision inversée (« push acté » l.106, puis « pull itératif » l.174) sans que la première soit barrée.
- **Phases vidées de sens** : P3 « ASR » contient le chiffrement KEK/DEK, `HardwareGuard`, la traçabilité et le témoin OS.
- **Numérotation** : R1, R1b, R2-R5, R9, R10, R6, R7, R8 ; « R8 » désigne à la fois la règle 16 KB et le minifieur Android (l.330-331).
- **Dérive de périmètre** : le témoin OS et l'arbitrage Gemma occupent 58 lignes (l.178-235), les embeddings une ligne de 3 495 caractères, alors que la V1 est définie comme une bêta centrée sur la qualité de transcription.

### Proposition de découpage

| Fichier | Contenu | Règle |
|---|---|---|
| `TODO.md` | Items ouverts uniquement, une ligne chacun, avec critère de sortie | ≤ 150 lignes ; un item terminé est supprimé |
| `docs/PROGRESS.md` | Jalons datés (quoi, pourquoi, reste) | Déjà prescrit par `AGENTS.md`, fichier inexistant |
| `docs/DECISIONS.md` | Une décision par entrée, datée ; une décision remplacée est marquée « remplacée par … » | Jamais réécrite en place |
| `docs/PITFALLS.md` | Règles R et pièges device / build | Renuméroter, retirer les ✅ |
| `docs/inference-stack-executorch.md` | Chiffres de bench et recettes d'export | Existe déjà |
| `docs/CONTEXT.md` | But, architecture, conventions | Prescrit par `AGENTS.md`, fichier inexistant |

## 6. État global — autres constats

### Dépôt
- **234 chemins non commités, dont du code de sécurité** : `DekEnvelope.kt` / `.swift` et leurs tests ne sont pas suivis. Un seul disque porte le format de chiffrement actuel. Découper en lots thématiques (crypto, renommage Session→Encounter, écrans, diarisation, docs) et les commiter est la mesure la moins chère de cet audit.
- `repomix-output.xml` suivi (instantané du code de mai). `tiro-scribe.sqlite` dans l'historique : vérifier son contenu avant de décider d'une réécriture d'historique ; si ce ne sont que des données de dev, l'accepter et le noter.
- `docs/handoff-asr-langue-anglaise.md` (non suivi) contient le mot de passe de déverrouillage de dev : le retirer avant tout commit.
- Fichiers parasites à la racine : `nohup.out`, `tmp-screen.png`, `db.json`, `coverage/`.
- Branche `spike/executorch` : fusionnée de fait, à supprimer.

### Écarts entre `AGENTS.md` et le code
Comptages par grep, non jugés un par un [VÉRIFIÉ] :
- `src/Util/` existe (règle « NO Utils folders »).
- 121 constantes de module en `SCREAMING_CASE` (46 dans `Components`, 33 dans `Screen`, 14 dans `theme`), dont `CHUNK_SIZE`, `MAX_RETRY_COUNT`, `SESSION_PREFIX`, `DEFAULT_MATRIX`.
- 80 `export interface` / `export type` hors code généré.
- 27 `useState` / `useEffect` dans les écrans et composants (à trier : état d'UI légitime ou logique métier).

### Incohérences internes d'`AGENTS.md`
- Renvoie à `docs/CONTEXT.md` et `docs/PROGRESS.md`, inexistants.
- « ASR : Whisper Medium », « Anonymisation : BERT » : périmés.
- `src/Navigation/` « legacy » : le dossier n'existe plus.
- Format de fichier audio décrit sans l'en-tête ni l'AAD du format v2.
- « NO module-level constants » contre « Use `const INITIAL_STATE` » et « Constants … ALLOWED in the same file ».
- Suffixe `Manager` interdit, mais `KeyManager`, `PermissionManager`, `StreamDecryptionManager` imposés.
- Suffixe `Exception` imposé, mais `SecureRecorderError` et 11 classes `*Error`.

Tant que les règles se contredisent, les agents ne peuvent pas les appliquer de façon fiable. Trancher chaque paire, puis corriger le code ou la règle.

## 7. Ordre de travail proposé

Jalons orientés « une séance réelle traverse l'app », pas phases thématiques.

| Jalon | Contenu | Critère de sortie |
|---|---|---|
| **M0 — Stabiliser** | Commiter l'arbre de travail par lots · corriger la durabilité de la base · `type-check` en CI · trancher les 4 contradictions du §3.3 · restructurer le TODO | Un redémarrage à froid conserve le thérapeute ; arbre propre |
| **M1 — Décision ASR** | Turbo : expliquer l'écart 33 % / 17,7 % · quantification · mesure sur Pixel 10a et sur un iPhone physique | Seuils écrits **avant** mesure : taille téléchargée, pic RSS, WER sur fixtures du domaine, RTF. Échec ⇒ plan B whisper-small, sans prolonger le spike |
| **M2 — Tranche verticale** | `stop()` → `QueueItem` → transcription → `Transcription` persistée → destruction de l'audio → écrans sur données réelles · catalogue de modèles embarqué | Une séance enregistrée au micro s'affiche transcrite, sans DevConsole ni serveur |
| **M3 — Traitement différé** | Spike arrière-plan iOS et Android · reprise après kill (checkpoint) · clé de base indisponible hors session | Comportement documenté et assumé dans l'UX, même si la réponse est « app ouverte, branchée » |
| **M4 — Locuteurs** | Diarisation persistée · création et matching de patient | Critères de la l.262 |
| **M5 — Bêta distribuable** | 16 KB · build release · DevConsole et Storybook hors bundle · robustesse d'enregistrement | Build installable par un testeur |
| **Après V1** | Prosodie et « Habitude », embeddings et Gemma, témoin OS, Incognito, backup | — |

## 8. Limites de cet audit

- Aucun build natif, aucun test Kotlin / Swift, aucune interaction device.
- Le bug de durabilité et les chiffres turbo sont repris des documents et notes de passation, non rejoués.
- Les écarts de conventions du §6 sont des comptages bruts.
- `docs/EMBEDDINGS.md`, `AUTH_GATED_BOOT.md`, `BACKUP_RESTORE.md`, `inference-stack-executorch.md` et le code natif n'ont pas été relus en détail : candidats pour la suite de l'audit.
