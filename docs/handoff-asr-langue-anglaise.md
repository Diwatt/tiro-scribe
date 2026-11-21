# Handoff — Investigation ASR : Parakeet transcrit du français en anglais

> Document de passation pour un agent/LLM qui reprend l'investigation à zéro.
> Il n'a pas besoin de l'historique de conversation : tout est ici.
> Convention obligatoire dans toute réponse : **[VÉRIFIÉ] / [DÉDUIT] / [NON VÉRIFIÉ]**.

## 1. Contexte projet

**Tiro Scribe** : app Expo React Native (Hermes, iOS/Android uniquement), architecture local-first :
`SecureRecorder` (AES-256-GCM natif) → déchiffrement stream → VAD Silero → ASR **Parakeet-TDT 0.6b v3**
(ExecuTorch, quantifié int4/int8) → SpeechTurns → Diarization CAM++.
Règles du projet : chat en **français**, code en **anglais**, jamais de commit sans « go » explicite,
jamais `pnpm run biome|lint`, audio jamais envoyé hors du device.

**Contexte produit (langue)** : au onboarding le thérapeute devra déclarer une ou plusieurs langues,
et l'ASR doit déterminer la langue réellement parlée — pas de détection « à la yolo ». Un design a été
validé (`predict_lang` + tag de langue par SpeechTurn + garde-fou onboarding). **Hypothèse à vérifier**
[NON VÉRIFIÉ] : il est probable que Parakeet-TDT 0.6b v3 lui-même ne gère pas la langue par tokens
(détection implicite, aucune consigne de langue acceptée), les tokens `<|fr|>`, `<|predict_lang|>`, etc.
provenant d'un tokenizer partagé avec la famille Canary. Si confirmé (à trancher en étape 2 : fiche
modèle NVIDIA + code NeMo, avec sources), le plumbing `predict_lang` n'aura **jamais** d'effet avec ce
modèle, et une langue « déterminée » demandera soit un modèle d'identification de langue sur l'audio
(séparé), soit un modèle acceptant une consigne de langue. Une détection sur le texte transcrit ne
convient pas : c'est précisément le texte qui sort dans la mauvaise langue. C'est le contexte, pas la tâche.

## 2. Objectif de l'investigation

**Symptôme** : sur l'audio far-field français (fixture TV 63 min, 5 minutes analysées), Parakeet transcrit
en **anglais** alors qu'un humain comprend le français sans difficulté.

**Le diagnostic « limite du modèle sur l'audio lointain » n'est PAS démontré.** C'est une hypothèse
concurrente parmi quatre, à départager :

1. notre encoder quantifié (int4/int8) ;
2. notre front-end mel (normalisation, plancher du log) ;
3. le token `<|fr|>` forcé au démarrage du décodeur ;
4. l'audio réellement reçu par le modèle (conversion, regroupement des segments VAD, amplification ×10).

**Indice directeur** : la sortie est une **traduction mot-à-mot cohérente** (« Karl Menger »,
« science economic »). Le contenu acoustique est donc compris — ce qui oriente vers un problème de
**langue de sortie**, pas de qualité acoustique. Ne pas présupposer l'hypothèse « SNR far-field ».

## 3. Le protocole (à exécuter tel quel)

### Étape 1 — capturer ce que le modèle reçoit vraiment

Sur device (ou un harnais desktop répliquant exactement le pipeline), pour **5 fenêtres** de la fixture
5 min far-field (`fixture_1b77e424.dat`), sauvegarder en WAV 16 kHz mono :

- le PCM juste avant le calcul du mel (après déchiffrement, conversion, regroupement des segments VAD) ;
- la sortie mel (128 × 2800) en `.npy` ;
- la sortie du pipeline par fenêtre (texte + tokens).

Vérifier aussi :

- format de la source `fixtures-local/farfield_tv_16k.pcm` : fréquence, canaux, endianness — montrer commande + sortie ;
- niveau de chaque fenêtre (RMS, crête en dBFS) ;
- la version ×10 : combien d'échantillons saturent ou débordent (passage de +32767 à une valeur négative).
  Si l'amplification n'a pas saturé proprement, la régénérer correctement et le signaler ;
- **le token effectivement passé au premier appel de `decoderStep`** : une sortie strictement identique
  avec blank / 22 / 71 est suspecte (le token de démarrage change l'état initial du décodeur) — il faut
  prouver que `startTokenId` est réellement appliqué (cf. §4, expériences déjà faites).

**Donner les chemins des WAV** — l'utilisateur les écoutera.

### Étape 2 — la référence officielle

Passer les **mêmes 5 fenêtres** WAV dans le modèle officiel NVIDIA `parakeet-tdt-0.6b-v3`, en fp32,
avec son propre préprocesseur :

- de préférence via **NeMo** (`ASRModel.from_pretrained`) — l'implémentation de référence ;
- sinon via l'implémentation HF utilisée pour la parité du projet.

Vérifier d'abord ce qui est installable sur le Mac (24 Go de RAM) **et le dire**.
Vérifier aussi **avec sources** (fiche modèle NVIDIA + code NeMo) si ce modèle accepte une consigne de
langue par tokens — cf. hypothèse §1 : c'est ce qui décide si le plumbing `predict_lang` peut un jour
avoir un effet avec ce modèle.
Passer aussi le fichier 5 min **ENTIER** dans NeMo avec son propre découpage, pour écarter un effet
de notre regroupement de segments VAD.

### Étape 3 — la matrice d'isolation

Pour les 5 fenêtres. Chaque ligne ne change qu'**un seul** élément par rapport à la précédente :

| # | Mel | Encoder | Décodage | Langue de sortie | Extrait |
|---|-----|---------|----------|------------------|---------|
| A | référence | référence fp32 (NeMo) | référence | | |
| B | NOTRE mel (.npy étape 1) | référence fp32 | référence | | |
| C | référence | NOTRE .pte quantifié (runtime ExecuTorch Python) | blank au démarrage | | |
| D | notre mel | notre .pte quantifié | blank au démarrage | | |
| E | notre mel | notre .pte quantifié | `<\|fr\|>` forcé | | |

- Si le runtime ExecuTorch Python est indisponible pour C/D : exporter un encoder **fp32** non quantifié
  et ajouter une ligne « notre mel + notre encoder fp32 » (sépare l'effet quantification de l'effet export).
- Par cellule : langue détectée (proportion de mots français) + extrait de 2 lignes.
- Pas de transcription de référence terrain : prendre A comme référence et calculer un WER par rapport à A
  quand A est en français.
- Pour B : bypasser le préprocesseur NeMo en lui injectant notre mel — attention au paramétrage
  log-mel (normalisation, dither, plancher) pour que la comparaison soit équitable.
- Pour C/D : `executorch` pip + les `.pte` pullés du device (XNNPACK). Pour E : réimplémenter le décodeur
  greedy TDT en Python (start token 71) contre `decoder.pte`/`joint.pte`.
- **Pas de ligne A′** : le harnais WER (`fixtures-local/pt_int4_wer.py`) ne contient **aucun export ONNX
  fp32** de Parakeet v3 (seuls `.onnx` du dossier : pitch SwiftF0). Ses `.pte` ont un encoder
  **quantifié** (int4/int8 torchao ; decoder/joint fp32) → ils ne comptent **pas** comme référence fp32.
  Le harnais compare en revanche au modèle HF **natif fp32**
  (`AutoModelForTDT.from_pretrained(dtype=torch.float32)`) : cette voie HF est la référence de repli de
  l'étape 2 et peut tourner immédiatement pendant l'install NeMo — si elle sort déjà de l'anglais sur
  les 5 fenêtres, résultat majeur obtenu en quelques minutes.

### Lecture attendue (à rappeler dans la réponse)

- **A en anglais** : vraie limite du modèle sur cet audio → parler débruitage, déréverbération, autre modèle.
- **A fr, B en** : notre mel est fautif.
- **A et B fr, C en** : la quantification ou l'export est fautif.
- **D fr, E en** : le `<|fr|>` forcé est fautif.
- **Tout fr sur desktop mais pas sur device** : la différence est dans le runtime ou l'audio du device →
  comparer les `.npy` du mel device vs desktop.

### Livrable

Chemins des WAV étape 1, vérifications format/niveaux, tableau rempli, puis conclusion :
quelle pièce est fautive, avec preuves, et la correction proposée.
**Ne rien corriger avant le retour de l'utilisateur.**

### Contraintes

- **Ne pas modifier le code de l'app**, sauf le dump temporaire (étape 1) sur une branche dédiée.
- Scripts desktop dans `fixtures-local/`.
- **L'audio reste local** — ne l'envoyer sur aucun service en ligne (pas de Space HF).
  Télécharger des modèles depuis HF est OK (déjà fait pour VAD/pitch).

## 4. État déjà acquis [VÉRIFIÉ, sauf mention contraire]

### Environnement

- Branche `dev`, **énorme working tree non committé** (travail de la nuit + antérieur — l'utilisateur
  commite lui-même). Ne pas s'en effrayer, ne rien revert.
- `fixtures-local/.venv` : **Python 3.12.11** — utilisable. Python system : 3.15.2 (trop récent pour NeMo
  → venv dédié 3.12 pour NeMo).
- Disque : 227 Go libres. RAM : 24 Go (fp32 0.6B ≈ 2,4 Go — OK).
- macOS vide `/tmp` au redémarrage → **copies durables dans `fixtures-local/`** (dossier **ignoré par
  git**, vérifié : `.gitignore:122` + `git status --porcelain fixtures-local` vide) :
  `fixtures-local/farfield_tv_16k.pcm` (122 456 746 o), `fixtures-local/farfield_gain10_5min.pcm`
  (9 600 000 o = exactement 5 min s16le 16 kHz), `fixtures-local/tokenizer.json` (78 665 o). [VÉRIFIÉ]

### Faits tokenizer (source : `fixtures-local/tokenizer.json`, pullé du device)

- 8193 pièces ; **blank = 8192 = `<blank>`** (dernière pièce) ; `<unk>`=0 ;
  `<|startoftranscript|>`=4 ; `<|predict_lang|>`=22 ; `<|en|>`=64 ; `<|fr|>`=71 ;
  première pièce régulière : id 234.
- Defaults décodeur app : vocabSize 8193, blankId 8192 — alignés.

### Expériences déjà faites (conclusives — NE PAS répéter)

- Start token blank / `<|predict_lang|>` (22) / `<|fr|>` forcé (71) : sortie **strictement identique**,
  décodage déterministe, aucun token de langue émis (`firstPieces` logué dans `[Asr] pipeline timings`)
  [VÉRIFIÉ] — mais **cause non élucidée** [NON VÉRIFIÉ] : un résultat identique au token de démarrage
  près est suspect (il change l'état initial du décodeur) ; on ne sait pas si `startTokenId` est
  réellement appliqué au premier appel de `decoderStep`. Ne pas conclure « le modèle n'utilise jamais
  les tokens de langue » avant la vérification ajoutée en étape 1.
- Gain ×10 (+20 dB) sur le PCM : toujours anglais. La version ×10 est propre :
  **503 échantillons clampés / 4,8 M** (clamp, 0 wraparound). [VÉRIFIÉ]
- **Voix TTS française propre** (`speech_thomas_16k.wav`, onglet Benchmark du DevConsole) : **français
  correct** sans prompt. [VÉRIFIÉ]
- Golden fixture des tests = français (« Pendant les années vingt… ») → le pipeline a déjà produit du
  français correct. [VÉRIFIÉ]
- Le champ Language de l'onglet Benchmark est **ignoré** (`ParakeetRunner.ts` : « the language hint is
  accepted but unused ») — ne pas s'en servir comme test de langue. [VÉRIFIÉ]

### Chemins clés

- Mac : `fixtures-local/farfield_tv_16k.pcm` (PCM brut s16le, 117 Mo ≈ 63,8 min ; **secondes 600 à 900
  (minutes 10 à 15)** = les 5 min far-field), `fixtures-local/farfield_gain10_5min.pcm` (×10).
- Device : `fixture_f29883cb.dat` (63:47), `fixture_1b77e424.dat` (5 min), `fixture_889c8f43.dat`
  (5 min ×10), `enroll_therapist_16k.pcm`, `speech_thomas_16k.wav`, modèles dans
  `files/artifacts/parakeet-tdt-0.6b-v3-int8/` (encoder.pte 573 Mo, decoder.pte 49 Mo, joint.pte 21 Mo,
  tokenizer.json, mel_filters.json).
- Pull de fichiers internes : `adb shell run-as com.tiroscribe.app cat <path> > <local>`.
- Constantes mel : `FIXED_MEL_FRAMES=2800`, `NUM_MELS=128`, `ENCODER_FRAME_MS=80` — le `.npy` est
  Float32 LE shape **2800×128 frame-major** : `values[frame*128+band]`.

### Fixes déjà validés cette nuit (tsc + 899 jest verts, NON committés)

`scripts/AndroidDev.ts` (AVD Pixel_8 + détection mort émulateur), `.env`
(`EXPO_PUBLIC_CLEAR_DB_ON_LAUNCH=false`), fix FK dans `src/DevConsole/State/EncounterTranscribe.ts`
(therapistId requis), machinery langue (`AsrVocabulary`, `TdtGreedyDecoderOptions.startTokenId`,
`Asr.PROMPT_LANGUAGE='fr'`, `ParakeetRunResult.languageTag`, `SpeechTurn.languageTag`, `StreamTranscriber`,
affichage DevConsole), `DatabaseSurvivalProbe` (sonde durabilité — à garder).

## 5. Bugs ouverts (bloquants à connaître)

1. **Durabilité DB (critique)** : tous les writes (ORM et SQL brut) sont visibles en session mais
   **rollbackés à la mort du process** — cause : commit kysely-expo perdu (`getAllAsync("commit")`).
   Conséquence : le therapist disparaît à chaque cold boot → boucle onboarding. Le fix (commit en
   `execSync`) est **identifié mais volontairement NON appliqué** — l'utilisateur veut d'abord le protocole.
   **Pendant l'investigation** : chaque force-stop efface l'état → re-unlock (`⟨mot de passe retiré le 11/11 — voir coffre⟩`) +
   re-enroll psy si Diarize nécessaire (DevConsole → Psy → `/data/data/com.tiroscribe.app/files/enroll_therapist_16k.pcm`,
   0→5000). Seul **Transcribe** est nécessaire ici — pas Diarize, pas le therapist.
2. **Gels émulateur 3/4 runs longs** (~650-710 Mo MemAvailable) — **ne pas relancer** le bench 63 min
   sur l'émulateur.
3. « Asr model not initialized » observé une fois après benchmark+ingest (contournement : restart).

## 6. Étapes restantes (dans l'ordre)

1. **Branche dédiée** `debug/asr-dump`. ⚠️ Tout commit exige le « go » explicite de l'utilisateur —
   option propre : créer la branche, appliquer le dump **sans committer**, revert après coup
   (ou demander le go pour committer sur la branche debug).
2. **Dump device (étape 1)** : dans `Asr.run()`, compteur sur les 5 premiers runs → écrire dans
   `files/asr-dump/` : `run{i}.wav` (PCM16 de `pcm16`, header WAV 44 octets à écrire à la main),
   `run{i}_mel.npy` (Float32 LE, shape 2800×128 frame-major), `run{i}_result.json`
   (text, tokenIds, firstPieces, languageTag, timings). Écriture binaire RN : base64 via
   `writeAsStringAsync` (expo-file-system/legacy) — un encodeur base64 existe déjà dans le repo
   (le module EncryptionStream en manipule). Relancer : DevConsole → Encounters →
   `fixture_1b77e424.dat` → Transcribe (~45 s). Puller les dumps.
   **Éditer le code AVANT de lancer la transcription** (Fast Refresh tuerait le run).
3. **Vérifs format/niveaux** : script python dans `fixtures-local/` (venv 3.12) — durée du PCM
   (attendu ≈ 3827 s en s16le mono), RMS s16le vs s16be (be = échiquier → trancher l'endianness),
   niveaux des 5 WAV (RMS/crête dBFS), recompte saturation ×10 (clamp vérifié : 503/4,8 M, 0 wraparound).
4. **NeMo (étape 2)** : venv dédié 3.12, `pip install nemo_toolkit[asr]` + torch/torchaudio (gros —
   prévenir l'utilisateur de la durée), modèle `nvidia/parakeet-tdt-0.6b-v3` (.nemo depuis HF).
   Les 5 fenêtres + le fichier 5 min entier (wav écrit depuis `fixtures-local/farfield_tv_16k.pcm`,
   **secondes 600 à 900 — minutes 10 à 15**). Pendant l'install : lancer d'abord la voie HF native fp32
   du harnais (cf. matrice, note A′), et trancher l'hypothèse « consigne de langue » (fiche NVIDIA +
   code NeMo, avec sources).
5. **Matrice (étape 3)** : voir tableau en §3.
6. **Livrable** : chemins WAV + vérifs + tableau + conclusion `[VÉRIFIÉ]/[DÉDUIT]/[NON VÉRIFIÉ]`.
   **Aucun fix avant retour utilisateur.**

## 7. Pièges (déjà subis — ne pas reproduire)

- `pnpm android:dev` refuse si un émulateur tourne déjà ; Gboard se réactive après chaque restart app →
  `ime disable` des 2 IMEs avant saisie ; suppression texte = `input keycombination 113 29` +
  `keyevent 67` ; ESC (111) = BACK hors IME.
- Éditer du code pendant un run = Fast Refresh = reload = run perdu.
- Metro n'a pas poussé de HMR fiable → après chaque edit : **force-stop + relaunch complète**
  (launcher → entrée 8082 → unlock `⟨mot de passe retiré le 11/11 — voir coffre⟩`).
- `.env` est inliné au bundle (vérifiable via curl sur `http://localhost:8082/index.bundle?...`).
- `logcat` noyé par le spam `forward` → filtrer `grep -vE "forward|offset updated|decryption chunk"`.
- Argent : screenshots `--output` ignoré → `cp` depuis le path imprimé vers `fixtures-local/tmp/` ;
  `gesture-swipe` veut `--fromX/--fromY/--toX/--toY`.
- `openDatabaseAsync` 2ᵉ connexion = même handle natif → la sonde voit l'état ORM, pas un point de vue
  disque indépendant.
- Anciens SpeechTurns JSON hydratés sans `languageTag` (undefined ≠ null) → tests de vérité.
- Heavy work : `pnpm heavy` / `pnpm android:dev` uniquement (seuils mémoire 40/35/30 %, jamais 2 en
  parallèle). L'install pip NeMo est acceptable hors guard.
- Validation systématique après toute modif TS : `npx tsc --noEmit` + `npx jest` (899 tests).
  Jamais `pnpm run biome|lint`. Jamais de commit/push sans « go ».

## 8. Décisions déjà prises par l'utilisateur

- Design langue validé (« go ») : `predict_lang` + tag par turn + garde-fou onboarding — implémenté.
  **Hypothèse à vérifier** (§1) : le modèle ne gère peut-être pas la langue par tokens (tokenizer
  partagé avec Canary) — si confirmé, ce plumbing restera sans effet et la langue « déterminée »
  demandera un LID audio séparé ou un modèle à consigne de langue. L'onboarding permettra une ou
  plusieurs langues ; la détection doit être déterminée, pas approximative.
- Le protocole forensique de ce document est validé tel quel — **c'est la tâche en cours**.
- Bench 63 min sur émulateur : abandonné (3/4 gels) — device physique = jalon suivant, APRÈS le fix durabilité.
- Le fix durabilité (commit kysely-expo en `execSync`) : identifié mais volontairement NON appliqué.
- **Ne rien corriger avant le retour de l'utilisateur.**
