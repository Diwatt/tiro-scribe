# Pile d'exécution de la transcription Whisper sur le téléphone

Ce document décrit, sans jargon inutile, ce qui se passe **à l'intérieur du téléphone** quand une
fenêtre de 30 secondes devient du texte : quel code s'exécute, sur quel fil, ce qui bloque
l'interface, quelles données traversent la frontière JavaScript ↔ natif, et combien coûte chaque
étape.

Sources des mesures :
- Bench **free decode (T1)** du 16/11 sur Pixel 10a : run complet de 27 fenêtres (RTF 1,52),
  puis un second run avec un chronométrage **temporaire** du pas de décodage (instrumentation
  retirée après coup, fichiers restaurés à l'identique). Les timings de pas viennent des 8
  dernières fenêtres de ce second run (régime thermique stabilisé, comparable au run complet).
- Bench **teacher-forcing (3.4)** du 12/11 : mesure de `decode_step` nu sur 296 échantillons.
- Lecture du code réel : `src/InferenceModel/Asr/Whisper/`, `src/InferenceModel/ExecuTorch/`,
  le fork `react-native-executorch` (JS `src/core/`, C++ `cpp/core/`).

Convention : **[VÉRIFIÉ]** = lu dans le code ou mesuré. **[DÉDUIT]** = inféré d'une mesure ou du
code, non mesuré directement. **[NON VÉRIFIÉ]** = vraisemblable mais non vérifié.

---

## Glossaire des couches

| Couche | C'est quoi, en une phrase |
|---|---|
| **Fil JavaScript** (thread JS) | Le fil unique où tourne tout le code de l'app (Hermes). S'il est occupé, l'interface ne répond plus. |
| **Hermes** | Le moteur JavaScript de React Native : exécute le bundle de l'app. |
| **JSI** | La porte basse entre JavaScript et le C++ : permet à du C++ d'exposer des fonctions/objets appelables directement depuis JS, sans sérialisation. |
| **Host object** | Un objet C++ « déguisé » en objet JavaScript via JSI. Ses méthodes s'exécutent en C++, sur le fil qui les appelle. |
| **react-native-executorch (RNE)** | La bibliothèque qui encapsule le runtime ExecuTorch pour React Native : chargement des modèles, création des tenseurs, exécution. Notre fork est patché (cache mémoire partagé entre méthodes). |
| **`.pte`** | Le fichier contenant un réseau de neurones compilé pour ExecuTorch (ici : l'encodeur, et le programme d'état avec deux méthodes). |
| **InferenceModelRegistry ExecuTorch** | Le moteur C++ d'ExecuTorch qui exécute un `.pte` méthode par méthode. |
| **XNNPACK** | La bibliothèque de calcul (kernels) qu'ExecuTorch utilise sur CPU : elle parallélise les multiplications de matrices sur plusieurs cœurs via un pool de fils. |
| **Pool de fils XNNPACK** | Les fils de calcul créés par XNNPACK. Pendant `execute`, le fil appelant coordonne et le pool calcule. |
| **Tenseur** | Un tableau multidimensionnel en mémoire native C++. Ici : l'audio, les encodings, les masques, les scores. |
| **Worklet** | Un second fil JavaScript (fourni par react-native-worklets) où RNE peut déporter les appels lourds avec `wrapAsync` — notre code ne l'utilise pas encore. |

Tailles des données échangées (lues dans les dumps du bench et le code) **[VÉRIFIÉ]** :

| Donnée | Taille | Octets |
|---|---|---|
| Audio d'une fenêtre (480 000 échantillons float32) | 480 000 | 1,92 Mo |
| Encodings de l'encodeur (1500 × 1280 float32) | 1 920 000 | 7,68 Mo |
| Masques d'écriture/activité de la mémoire | 3 648 | 14,6 Ko chacun |
| Scores d'un pas (vocabulaire complet) | 51 866 | 206,6 Ko |
| Token + position d'un pas (int64) | 1 + 1 | 16 B |
| Cache KV résident dans le programme d'état | — | ~200 Mo |

---

## 1. Le chemin d'une fenêtre, du clic au texte

Tout le chemin de transcription vit sur **un seul fil : le fil JavaScript**. Les seuls fils qui
s'y ajoutent sont les fils du pool XNNPACK, actifs *pendant* un appel `execute` — et dès que
`execute` rend la main, ils sont inactifs **[VÉRIFIÉ]** (architecture du code ; les fils
natifs ne vivent que dans la host function).

### a. Diagramme de séquence

```mermaid
sequenceDiagram
    participant B as Bench (DevConsole)<br/>WhisperFreeDecodeBenchmark
    participant E as WhisperEngine
    participant T as WhisperTranscriber
    participant M as WhisperModel
    participant J as Pont JS (RNE)<br/>tensor / execute
    participant C as C++ RNE<br/>(host objects JSI)
    participant X as ExecuTorch +<br/>pool XNNPACK

    Note over B: fil JavaScript — tout ce qui suit y vit
    B->>B: lit les 27 wav (expo-file-system, async)
    B->>E: initialize() (async, attend)
    E->>M: load(encoder, state)
    M->>J: loadModel(path) ×2
    J->>C: host fn loadModel (sync)
    C->>X: Module mmap + compilation
    C-->>J: Model (host object)

    rect rgb(235, 240, 255)
    Note over B,T: UNE fenêtre (dans le fil JS, bloquant)
    B->>E: transcribe(audio 30 s, 'fr')
    E->>T: transcribe(audio paddé 480 000, 'fr')
    T->>M: encode(waveform)
    M->>J: tensor×3 (audio 1,92 Mo copié, seek, sorties 7,68 Mo)
    M->>J: execute('forward')
    J->>C: host fn execute (sync, bloque le fil JS)
    C->>X: exécution encodeur ~9-14 s
    X-->>C: encodings dans le tenseur sortie
    C-->>J: memcpy sorties vers placeholders
    M->>M: getData → copie 7,68 Mo vers JS
    M->>J: dispose ×3
    T->>M: memorizeAudio(encodings)
    M->>J: tensor×1 (7,68 Mo copié) + execute('fill_cross_kv')
    J->>C: host fn execute (sync)
    C->>X: écrit les encodings dans le cache KV du programme (~84 ms)

    loop chaque pas (~165 ms au plateau)
        T->>M: scoreNextTokens(token, position)
        M->>M: DecodeStepBuffers.prepare (masques JS réécrits)
        M->>J: tensor×5 (masques copiés) + execute('decode_step')
        J->>C: host fn execute (sync, ~85 ms)
        C->>X: 1 pas du décodeur (4 couches, cross-attention)
        X-->>C: 51 866 scores
        M->>M: getData → copie 207 Ko vers JS
        T->>T: NextTokenRules.apply (interdits + grammaire timestamps)
        T->>T: pickBest (argmax) + logProbabilityOf (confiance)
    end

    T-->>E: WhisperTranscriptionResult (segments datés + confiance)
    E-->>B: AsrTranscription
    B->>B: met à jour le json d'archive + l'écran
    end
```

### b. Tableau détaillé

| # | Étape (fichier:ligne) | Couche | Fil | Sync/Async | Données JS ↔ natif | Allocations | Coût mesuré |
|---|---|---|---|---|---|---|---|
| 0 | Clic « Run » → `WhisperFreeDecodeBenchmark.run` (`State/WhisperFreeDecodeBenchmark.ts:64`) | TS (Hermes) | JS | async | — | — | — |
| 1 | Lecture des wav : `AudioSegmentExtractor.readFullPcm` (`Ingest/AudioSegmentExtractor.ts:52`) | TS | JS | async (I/O) | natif→JS : PCM float32 | 1 `Float32Array` par fenêtre (~1,5 Mo) | négligeable |
| 2 | `WhisperEngine.initialize` (`WhisperEngine.ts:47`) → `WhisperModel.load` (`WhisperModel.ts:40`) | TS | JS | async (attend le natif) | — | — | 2,3–3,5 s |
| 3 | `ReactNativeExecuTorchBackend.loadProgram` (`ReactNativeExecuTorchBackend.ts:17`) → `loadModel` (RNE `core/model.ts:126`) | pont JSI | JS puis C++ | la partie C++ est **sync** | JS→natif : chemin du fichier | mmap du `.pte`, cache KV ~200 Mo dans le programme | — |
| 4 | `C++ ModelHostObject` (`cpp/core/model.cpp:58`) : `Module(Mmap, share_memory_arenas)` + compilation XNNPACK | C++ / ExecuTorch | JS (pendant le load) | sync | — | arènes mémoire partagées entre méthodes | 2,3 s mesuré au 12/11 |
| 5 | `WhisperEngine.transcribe` (`WhisperEngine.ts:64`) : validation + `FixedLengthBuffer.fit` (pad à 480 000) | TS | JS | sync | — | 1 `Float32Array` 1,92 Mo (copie du pad) | < 5 ms |
| 6 | **Encode** : `WhisperTranscriber.generateTokens` (`WhisperTranscriber.ts:89`) → `WhisperModel.encode` (`WhisperModel.ts:52`) | TS | JS | **sync (bloque)** | JS→natif : audio 1,92 Mo (memcpy `setData`) ; natif→JS : encodings 7,68 Mo (`getData`) | 3 tenseurs natifs (audio, seek, sortie) alloués + libérés à chaque fenêtre | 9,0 s à froid → 14,5 s throttlé |
| 7 | `execute('forward')` côté C++ (`cpp/core/model.cpp:144`, `etModule_->execute` l.220) | C++ / ExecuTorch → XNNPACK | JS coordonne, pool XNNPACK calcule | sync | — | arènes temporaires d'exécution | inclus dans #6 |
| 8 | **Memorize** : `WhisperModel.memorizeAudio` (`WhisperModel.ts:88`) → `execute('fill_cross_kv')` | TS + pont + C++ | JS | **sync (bloque)** | JS→natif : encodings 7,68 Mo (copiés dans un tenseur, puis *lus sur place* par le programme) | 1 tenseur natif 7,68 Mo, alloué + libéré par fenêtre | ~84 ms (12/11) |
| 9 | Prompt : `WhisperModelSettings.transcribePrompt` (`WhisperModelSettings.ts:71`) = `[sot, `<|fr|>`, transcribe]` | TS | JS | sync | — | aucun | négligeable |
| 10 | **Pas de décodage** : `WhisperTranscriber` boucle (`WhisperTranscriber.ts:110`) → `WhisperModel.scoreNextTokens` (`WhisperModel.ts:106`) | TS + pont + C++ | JS (pool XNNPACK pendant execute) | **sync à chaque pas** | JS→natif : masques 2×14,6 Ko + token/position ; natif→JS : scores 206,6 Ko | 5 tenseurs natifs par pas (libérés dans le `finally`) | **voir §2** |
| 11 | Texte : `WhisperTokenDecoder.decode` (BPE octets) + `segmentsFromTokens` (`WhisperTranscriber.ts:249`) | TS | JS | sync | — | chaînes + segments | négligeable (fin de fenêtre) |
| 12 | Retour : `AsrTranscription` → mise à jour `state$` → écran / json d'archive | TS | JS | async (écriture fichier) | — | json ~65 Ko | négligeable |

Points notables **[VÉRIFIÉ]** :
- Les copies `setData`/`getData` sont des `std::memcpy` purs (`cpp/core/tensor.cpp:120,151`) —
  deux copies par donnée échangée (JS→tenseur natif, puis tenseur→JS).
- Le programme d'état garde son cache KV **dans la mémoire native** entre les appels : notre fork
  RNE passe `share_memory_arenas = true` (`cpp/core/model.cpp:64`, patch tiro-scribe), sinon chaque
  méthode recevrait une mémoire fraîche et l'état serait perdu. `fill_cross_kv` ne déclare
  **aucune sortie** : déclarer une sortie ferait memcpy à RNE ~200 Mo vers JS pour rien
  (`WhisperModel.ts:85-87`).
- Les buffers JS du pas (masques, scores) sont **réutilisés** entre les pas
  (`DecodeStepBuffers`, alloués une fois au `load`) ; seuls les **tenseurs natifs** sont recréés à
  chaque pas — 5 allocations + 5 libérations par token générés **[VÉRIFIÉ]** (`WhisperModel.ts:116-137`).

---

## 2. Le pas de décodage en détail

Un pas = du choix du token précédent au choix du suivant. Mesures du **16/11 après-midi** :
fusion des politiques JS en une seule passe (commit `perf(asr): politiques du pas en une seule
passe`), puis optimisation de la passe (tables hors boucle, zéro allocation par token — cf. plus
bas). Run instrumenté sur les 27 fenêtres, plateau w20–w27, précision ±1 ms. Le split par
fenêtre vient des timers temporaires autour de `createTensor`/`execute`/`getData`
(`WhisperModel.scoreNextTokens`) et de `decideNextToken` (`WhisperTranscriber`), agrégés par
fenêtre ; instrumentation retirée après le run (MD5 vérifiés).

| Sous-étape (fichier:ligne) | Que fait-elle | Passes sur les 51 866 scores | Coût **mesuré** par pas (plateau) | Mesure du matin, avant fusion |
|---|---|---|---|---|
| `DecodeStepBuffers.prepare` (`DecodeStepBuffers.ts:45`) | réécrit token, position, writeMask, activeMask (3 648 slots) | 0 | < 0,1 ms (inclus dans « tenseurs ») | < 0,1 ms |
| 5 × `backend.createTensor` (`WhisperModel.ts`) | alloue 5 tenseurs natifs ; `setData` memcpy : masques 2 × 14,6 Ko + token/position | 0 | **0,3–0,5 ms** | 0,3–0,5 ms |
| `execute('decode_step')` (`WhisperModel.ts` → C++ `model.cpp`) | 1 pas du décodeur : 4 couches × (self-attn sur l'historique + cross-attn sur les 1500 frames) + tête de sortie sur le vocabulaire complet | 0 (tout est natif) | **75–79 ms** (≈ 59 %) | 84–89 ms |
| `getData` des scores (`WhisperModel.ts` → `tensor.cpp`) | memcpy natif → JS des 206,6 Ko | 0 | 0,09–0,11 ms | 0,1–0,25 ms |
| 5 × `tensor.dispose()` (`WhisperModel.ts`) | libère les tenseurs natifs | 0 | < 0,1 ms | < 0,1 ms |
| `NextTokenRules.decideNextToken` (`NextTokenRules.ts`) — **une seule passe** | zones permises (grammaire timestamps), scan texte avec test d'appartenance des tokens supprimés + gate de masse (logsumexp ts vs max texte brut), scan ts + logsumexp, confiance par candidats à > max−20 | 1 passe texte + 2 courtes passes ts, `exp()` seulement sur ~1 500 ids ts + les candidats | **42–60 ms, moyenne pondérée ≈ 54 ms** (≈ 41 %) avant optimisation → **22,8 ms pondérée (7,9 à froid)** après (cf. ci-dessous) | 79 ms (règles 34 + softmax 37 + argmax 9) |
| Garde anti-boucle `isStuckLoop` (`WhisperTranscriber.ts`) | ratio de tokens distincts sur les 32 derniers | 0 (sur les tokens) | < 0,2 ms | < 0,2 ms |

**Bilan du pas au plateau après optimisation (~104 ms)** **[VÉRIFIÉ]** : `execute` natif ≈ 78 ms
(75 %) + politique ≈ 23 ms pondérée (22 %) ; copies et allocations < 1 %. Trajectoire :
~165 ms (politiques séparées) → ~134 ms (fusion en une passe) → ~104 ms (passe optimisée).

**Pourquoi la politique coûte moins cher maintenant (16/11 au soir)** : la passe fusionnée
faisait ~5 comparaisons **et 2 appels de méthode par itération** (`isForbiddenAt`,
`collectCandidate`) — l'appel de méthode Hermes coûte ~0,15–0,2 µs, soit ~15–20 ms pour
100 000 appels. L'optimisation remonte la table `Uint8Array` des tokens supprimés hors de la
boucle (`ForbiddenTokens.suppressLookupFor` / `beginSuppressLookupFor`, accès direct), in-line
le push de candidat (seul `keepClosest` survit, au plafond de 1 024), réutilise les buffers
candidats (`candidateIds`/`candidateScores`) et la décision (`ChosenToken` mutable) :
**plus aucune allocation JS par token**. Mesuré : politique **22,83 ms pondérée (7,87 ms à
froid)** **[VÉRIFIÉ]**.

**Validation de l'optimisation (trois runs du 16/11 après-midi, 27 fenêtres)** **[VÉRIFIÉ]** :
- tokens **identiques au token près** aux 27 fenêtres du run du matin (0 différence sur les
  trois runs) ;
- confiances de segments : écart max **1,945e-05** (< 1e-4 attendu) ;
- RTF **1,29 → 1,166** instrumenté ; run propre sans instrumentation **1,4397** (device déjà
  chaud : encode 10,4 → 19,2 s en début de run, carry-over thermique du bench précédent, pas
  une régression) ; pic VmHWM **2,65 Go** propre contre 2,72–2,76 Go instrumentés.

---

## 3. Ce qui a changé depuis le 12/11

Au 12/11, le bench teacher-forcing (3.4) mesurait `decode_step` **nu** : tokens imposés, pas de
choix, donc pas de politique de décodage. Chiffres **[VÉRIFIÉ]** (`whisper_bench_results.json`,
296 échantillons) : encode moyen 8 907 ms, `fill_cross_kv` moyen 84 ms, **`decode_step` médian
51,7 ms / moyen 52,6 ms / p90 57 ms / max 80 ms**, concordance teacher-forced 294/296.

Le free decode d'aujourd'hui, lui, choisit chaque token. Trajectoire du pas au plateau
(27 fenêtres, runs du 16/11) **[VÉRIFIÉ]** :

| Étape du 16/11 | Politique JS / pas | Pas total (plateau) | RTF global |
|---|---|---|---|
| matin : politiques séparées (grammaire 34 + confiance 37 + argmax 9) | ~79 ms | ~165 ms | 1,52 |
| après-midi 1 : fusion en une seule passe | ~54 ms | ~134 ms | 1,29 |
| après-midi 2 : passe optimisée (tables hors boucle, zéro allocation) | ~23 ms (7,9 à froid) | ~104 ms | 1,17 |

Le run propre de fin d'après-midi (sans instrumentation) donne RTF **1,44** : le device était
déjà chaud (encode 10,4 → 19,2 s en début de run, carry-over thermique du bench précédent), pas
une régression. Pic mémoire VmHWM **2,65 Go** (2,72–2,76 Go instrumentés).

Ce qui a été ajouté dans le pas depuis le 12/11 (le teacher-forcing n'en avait aucun) :

1. **Politiques JS** : grammaire des timestamps + gate de masse HF (`TimestampRules`),
   confiance par candidats (> max − 20) pour `SpeechSegment.confidence`, argmax réel
   (`NextTokenRules.decideNextToken` en une passe), gardes anti-boucle (< 0,2 ms). Fusion puis
   optimisation : 79 → 54 → 23 ms **[VÉRIFIÉ]** ; décisions inchangées à chaque étape (tokens
   identiques au token près, confiances à < 2e-05).
2. **Le même `execute` coûte plus cher au plateau** : ~78 ms throttlé contre 52 ms « à froid »
   le 12/11. **[DÉDUIT]** l'écart est thermique : le run du 16/11 faisait suivre 27 fenêtres
   sans pause et le temps d'encode de son propre run montait de 9,0 à 14,5 s (+55 %) —
   signature d'un throttle. Le 12/11 mesurait 2 fenêtres seulement, sur un device frais.
3. **Les buffers JS sont réutilisés** : `DecodeStepBuffers` alloué une fois (déjà le cas au 12/11
   pour la chaîne 3.4) ; depuis l'optimisation du 16/11 au soir, **plus aucune allocation JS
   par token** — tables de suppression, buffers candidats et décision réutilisés entre les pas
   **[VÉRIFIÉ]**. Les tenseurs natifs, eux, restent recréés par pas (5 × `createTensor` /
   `dispose`, < 0,5 ms).

En résumé : 52 ms (natif à froid, sans choix, 12/11) → ~165 ms (free decode complet, politiques
séparées, throttlé) → ~134 ms (fusion) → **~104 ms (passe optimisée)** au plateau **[VÉRIFIÉ]**.
Le natif domine désormais le pas (~78 ms ≈ 75 %) : la marge côté JS est presque consommée, la
prochaine étape de performance passe par la mesure B (réduction du nombre d'appels d'ops du pas
natif).

**Question ouverte — pic mémoire (2,31 → 2,65 Go)** : depuis la fusion, tous les runs donnent un
pic VmHWM de 2,65–2,76 Go contre 2,31 Go le matin, sans explication côté JS (plus aucune
allocation par token depuis l'optimisation ; ce qui reste alloué par pas est négligeable).
**[DÉDUIT]** variance de mesure ou pages file-backed plutôt qu'un accroissement durable. À
suivre pendant le chantier worklet (P6) : relevé périodique de VmRSS pendant les runs
(`/proc/<pid>/status`, toutes les ~5 s), pour distinguer un palier durable d'un pic transitoire
et mesurer ce que le runtime worklet ajoute lui-même. Protocole détaillé :
`docs/protocole-bench-device.md`.

---

## 4. Le chemin de production prévu

En production, la transcription est **différée** (« store now, process later ») :
`StreamTranscriber.transcribe` (`src/Pipeline/Transcribe/StreamTranscriber.ts:26`) parcourt les
fenêtres d'un enregistrement chiffré via le pull path (`AsrInputSource`) et appelle le même
`WhisperEngine.transcribe` (contrat `AsrEngine`) pour chacune. Le bench ne diffère donc du
production que par le câblage : la factory bench assemble l'engine à la main depuis `Documents`,
le production la construira par le catalogue + `HardwareGuard` (T2).

Le fil, aujourd'hui : **tout le décodage tourne sur le fil JavaScript de l'interface** — chaque
`execute` est un appel JSI **synchrone** (host function, `cpp/core/model.cpp:317`) et la boucle de
choix des tokens est du JS. Pendant les ~35 s d'une fenêtre, l'interface ne répond pas.
**[VÉRIFIÉ]** pendant le bench : le statut à l'écran est resté figé sur « loading whisper engine »
pendant tout le run, faute de créneaux JS.

RNE fournit pourtant le mécanisme : `wrapAsync` + `defaultWorkletRuntime`
(`node_modules/react-native-executorch/src/core/runtime.ts`) dispatchent un worklet sur un **fil
JavaScript dédié**. Notre backend ne l'utilise pas — le `TODO(P6)` dans
`ReactNativeExecuTorchBackend.ts:16` le note explicitement.

Ce qui empêche aujourd'hui d'en profiter tel quel **[VÉRIFIÉ]** :
1. `execute` est synchrone et lié au fil appelant : appelé depuis le fil JS de l'UI, il le bloque.
2. Les host objects (Model, Tensor) sont liés au runtime JSI où ils ont été créés : un modèle
   chargé dans le fil UI n'est pas appelable depuis le worklet, et inversement. On ne peut pas
   juste « envoyer execute ailleurs ».
3. La boucle de décodage (politique, pick, confiance) est du JS qui vit côté app : la déporter
   demande de faire tourner **toute** la boucle `WhisperTranscriber` dans le worklet (modèle +
   tenseurs + règles), sinon on paie un aller-retour de 207 Ko de scores par pas en plus.

La conséquence pratique pour la phase « sur chargeur » : tant que le basculement worklet (P6)
n'est pas fait, la transcription différée gèlera l'UI par fenêtres de ~35 s — acceptable en
nouissance, pas en usage. À retenir aussi : après ~10 fenêtres le device throttle (+55 % sur
l'encode), donc un traitement de longue durée sur chargeur verra un RTF proche du régime
throttlé (≈ 1,6) plutôt que du régime à froid (≈ 1,0 au début du run).

---

## 5. Arbitrage P6.0 (16/11) — l'ordre des chantiers

Reconnaissance faite sur les sources installées : react-native-worklets **0.13.1** (Reanimated
4.7.1), RNE **0.11.0**, plugin babel actif. Deux mécanismes disponibles : les **fonctions
worklet** (défaut — captures auto-workletisées, host objects JSI transférés via « class
factories », retour en plain data : `react-native-executorch/src/core/runtime.ts`) et le **mode
bundle** (`bundleMode: true` + `react-native-worklets/bundleMode` — les imports deviennent des
modules du bundle partagé, mais transformation globale, Turbo Modules interdits côté worklet,
chemin moins éprouvé). Le pattern de référence est RNE lui-même :
`extensions/speech/tasks/whisperSpeechToText.ts` charge le modèle par `wrapAsync(loadModel,
runtime)` et dispatche toute la boucle dans une fonction `'worklet'` (tenseurs réutilisés,
annulation `createSynchronizable`, streaming `scheduleOnRN`). L'accès natif depuis le worklet
passe par JSI direct (`rnexecutorchJsi`), pas de Turbo Module. Nos classes Whisper n'importent
ni Container, ni logger, ni Turbo Module (Zod, exceptions, AudioFormat, FixedLengthBuffer
seulement).

### Les trois voies évaluées

| | A1 Worklet (pattern RNE) | C Politique in-graph | B C++ dans le fork (écartée) |
|---|---|---|---|
| Libère l'UI | oui | non | oui (fil natif en plus) |
| Gain temps | ~0 | ~20 ms/pas, RTF ~1,17 → ~0,95-1,0 | similaire à C |
| Effort | moyen | 2-2,5 j + runs | élevé |
| Risque majeur | auto-workletisation (levé par conception, cf. ci-dessous) | parité argmax/ordre (validation en 2 temps) | maintenance fork |
| Maintenance | suit RNE/RNW | suit notre script d'export | patch lourd à chaque upgrade |

**Ordre retenu : C, puis A1.** C réduit d'abord le pas ; A1 libère ensuite l'UI avec une boucle
déjà allégée (un appel natif par pas + gardes de séquence). Options écartées : B (fork C++ —
~600-800 lignes de politique à maintenir en double, patch qui grossit à chaque upgrade), A2
(mode bundle — transformation de tout le bundle, moins éprouvé, résout ce que l'auto-
workletisation résout déjà).

### C — le choix du token intégré au graphe (`export_turbo_pte_v2.py`)

La politique s'insère après le head (`TurboDecoderState.decode_step`, `proj_out` L865). Entrées
ajoutées : **4 scalaires** (dernier/avant-dernier tokens timestamps, dernier timestamp id,
premier pas) = 16 octets. Sortie : **token + log-probabilité** = 12 octets, contre 207 Ko de
logits lus par pas aujourd'hui. Constantes du graphe : masque des suppressions,
`timestampBeginId`/`eosId`/`maxInitialTimestampIndex`, `arange(vocab)` précalculé.

**Ordre des règles — EXACTEMENT celui validé en (a′) contre `whisper_decode.py`** (celui de
`NextTokenRules.scanTextRegion`/`scanTimestampRegion`) :
1. **Grammaire** : zones permises par l'état (texte / ts autorisés, premier pas restreint aux
timestamps initiaux) ;
2. **Règle de masse calculée avant les suppressions** : `logsumexp` brut sur la zone ts autorisée
   (la zone ts est suppression-free, cf. `validateLayout`) contre le **max brut du texte
   autorisé par la grammaire** — supprimés inclus, hors marqueur `noTimestampsId` en mode
   timestamps (« a suppressed token still carries weight here, like in the reference ») ; un id
   supprimé peut donc faire basculer le gate sans jamais être choisi. **Segment ouvert** : la
   zone texte se réduit à `[eosId, timestampBegin)` (vérifié :
   `TimestampRules.allowedRegions` L50-55, `scanTextRegion` scanne exactement ces bornes) — EOS
   y reste seul compétitif, le gate bascule vers les timestamps dès que la masse ts domine cet
   ensemble réduit ;
3. **Suppressions** appliquées aux scores (jamais choisis) ;
4. **Argmax** sur les scores restants — égalité = plus petit id (même tie-break que
   `torch.argmax`) ;
5. **Confiance** : log-probabilité du token choisi, normalisée sur les tokens autorisés après
   tous les masques, **calculée exactement** (logsumexp complet sur la zone permise, sans
   l'approximation candidats > max−20 du TS — écart attendu vs TS < 1,1e-4 relative, la borne
   validée).

Les gardes anti-boucle et la coupe du motif restent en TS (elles portent sur la séquence, pas
sur les scores). Ops ajoutées in-graph (masked_fill, ~8-12 masques, argmax, logsumexp) : non
délégables XNNPACK mais CPU natif, compte fixe ~15 ops — à confirmer au profil par op.

**Validation** : 0 différence de tokens sur les 27 fenêtres en Python sur le Mac (module eager),
puis sur le Pixel avec le protocole thermique (`docs/protocole-bench-device.md`). Tests Python
dédiés : un token supprimé du côté texte qui **fait basculer la règle de masse** (inclus dans le
gate mais jamais choisi), un supprimé jamais choisi même meilleur du côté texte, et un **pas en
segment ouvert** (zone texte réduite à `[eosId, timestampBegin)`) : gate sur ce sous-ensemble,
bascule vers les timestamps quand la masse ts domine, EOS choisi sinon. **Assertion
à l'export** : le masque constant des suppressions ne couvre jamais tout le vocabulaire (sinon
l'argmax in-graph rendrait un -inf arbitraire là où le TS lève `AsrException`). **Le prochain
bench device inclut un profil par opération** (procédure mesure B : `analyze_etdump.py`) pour
confirmer que les ops ajoutées coûtent bien l'ordre de la milliseconde. Combinaison avec la
fusion des ops (mesure B) dans le même ré-export si elle ne retarde pas la validation, sinon
deux ré-exports successifs.

Gain estimé : politique JS −22,8 ms, copies et allocations JSI −0,4 à −0,6 ms, ops in-graph
+3 à 4,5 ms → **~104 → ~85-88 ms/pas au plateau, RTF ~1,17 → ~0,95-1,0** (le surcoût par op de
la mesure B est instrumenté, donc surestimé).

### A1 — la boucle dans le worklet (après C)

Conception : **fonctions pures + host objects + plain data**, jamais de classes TS dans le
worklet (l'état vit dans les host objects et les locales de la fonction ; gardes anti-boucle et
coupe du motif = fonctions pures sur arrays ; Zod reste côté UI). P6.1 réduit à un dispatch
`'worklet'` qui appelle `loadModel` + un `execute` RNE et revient avec un scalaire — il ne
teste plus nos classes, uniquement la chaîne Metro/plugin/JSI déjà prouvée par RNE. Résidus à
confirmer au P6.1 : auto-workletisation de nos fonctions pures, coexistence avec
`unstable_transformProfile: 'hermes-stable'` (repli : factory worklet qui instancie dans le
worklet). Après C, les classes `NextTokenRules`/`ForbiddenTokens`/`NextTokenScores`/`AllowedTokenRanges`
ont quitté le chemin device : le worklet porte encore moins d'état. Contrat `AsrEngine`
inchangé en signature ; une transcription à la fois (un modèle, un worklet) à formaliser en
commentaire. Relevé VmRSS périodique pendant tout le chantier (question ouverte §3).
