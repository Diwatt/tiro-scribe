# Handoff — Découpe ASR v3 & référence continue : situation, causes, état, suite

*Au 13/11/2026 (fin de journée). Document autonome : se suffit à lui-même pour reprendre le travail. Fichiers référencés sous `fixtures-local/` sauf mention contraire. Règles projet : chat et docs en français, code en anglais, pas de git mutant sans go explicite, pas de substitution shell au terminal, tâches lourdes jamais en parallèle.*

---

## 1. Contexte en 5 lignes

Bench de qualité ASR (Whisper large-v3-turbo int8 `8da8w-v2`, export ExecuTorch custom) sur ~10 minutes d'un podcast français (source continue `podcast_16k.wav`). L'humain fournit la vérité terrain ; l'agent fait toutes les mesures et le jugement des variantes de correction. Le fil a révélé que **l'ancienne découpe du pipeline faussait toute la mesure** : elle a été repensée (v3), et la doctrine de référence qualité a changé (voir § 5 — protocole continu).

## 2. La découverte majeure : l'ancienne découpe perdait 11 % de la parole

Mesuré sur les 20 fenêtres héritées (`archive/missing_segments.py`) : **63 s sur ~600 s de flux (11 %) n'ont jamais été soumises à l'ASR**, quatre défauts combinés :

1. **Tout run voiced < 2 s était jeté** (`AudioCutter.MIN_SEGMENT_DURATION_MS = 2000` + `dropSegment`) : les « euh », « oui », fins de phrases entières disparaissaient.
2. **Fenêtres remplies à 28 000 ms de parole cumulée** (pas 30 s de flux) : la frontière tombait n'importe où → **11 frontières coupaient un mot en plein milieu** (ex. « f/ait »), **8 sautaient 0,5–2,4 s de podcast** jamais décodées.
3. **Coupure aux bords exacts des runs sans marge** : consonnes faibles avalées (attaque de « fait », fin de « dédié »).
4. **Silences supprimés entre spans** (audio = concat des runs) : joints artificiels audibles qui perturbent aussi le décodage.

Conséquence méthodologique : une partie des « erreurs » mesurées sur turbo venait du harnais, pas du modèle. D'où : ne plus mesurer de qualité (ni lancer les variantes de correction) avant découpe propre **et** référence indépendante de la découpe (§ 5).

### Pourquoi le VAD provoque ça (mécanique)

Silero donne toutes les **32 ms** une probabilité « voix » (0→1). Les fermetures occlusives (/d/, /t/, /k/), respirations et syllabes faibles font tomber la proba sous 0,5 : le VAD classe la **queue d'un mot comme du silence**. L'ancien pipeline en tirait coupes aux bords exacts sans marge, jet des segments courts, suppression des trous en recollant, et coupes au débordement (au milieu de la parole).

## 3. Règles v3 (implémentées, `podcast_source_windows_v3.py`)

1. Coupes **uniquement dans les silences VAD** (gap > 500 ms), jamais au milieu d'un run de parole.
2. **Marge de 200 ms** autour de chaque run voiced.
3. **Silences courts (≤ 500 ms) conservés** dans l'audio de la fenêtre → audio continu, plus aucun joint.
4. **Zéro perte** : chaque échantillon voiced appartient à exactement une fenêtre — test intégré et rejouable (`podcast_source_windows_v3.py --verify-only` ; sort en échec sinon).
5. Cluster > 30 s sans pause → coupe au **point d'énergie minimale** des 5 dernières secondes (frames non voiced privilégiées), sans déduplication de texte.
6. Fenêtre < **5 s** jamais isolée (absorbe la suivante ; fusion rétroactive dans la précédente en fin de flux).

**Base de détection (13/11, hystérésis standard Silero comme `get_speech_timestamps`) : ouverture proba ≥ 0,5, fermeture proba < 0,35** (fin du dernier frame ≥ 0,35). **La VAD ne supprime plus jamais d'audio : elle sert uniquement à placer les frontières de fenêtres dans les vraies pauses (gaps > 500 ms)** ; les silences internes restent dans l'audio de la fenêtre.

Résultat sur la fixture : **27 fenêtres, 622 s gardées / 625 s**, zéro perte prouvée, 14 coupes d'énergie, 4 chevauchements de runs aux points de coupe (parole continue — attendu). Décodages turbo int8 refaits sur cette base : `ts_results/8da8w-v3_{timestamps,notimestamps}.json` (max 218 tokens, cache 228 suffisant).

## 4. CHANGEMENT DE PROTOCOLE (13/11, fin de journée) : arrêt de la validation par fragments

La validation des passages récupérés fragment par fragment (53 gains puis 48 zones) a été **abandonnée** : le critère « qu'est-ce qui manque » dépendait de la découpe qu'on essaie justement de juger — cercle vicieux, et les fragments nus étaient inexploitables (propositions turbo = fantômes du contexte audio sur des bouts de 0,5–4 s).

**Nouveau protocole :**

- **Référence indépendante de toute découpe** : brouillon = **Whisper large-v3 complet (fp32, HF pipeline, mode long-form séquentiel natif, sans VAD projet, fr imposé)** sur la source intégrale, timestamps par phrase (`transcribe_continuous_reference.py`, MPS 308 s) → `podcast_reference/continuous_draft.json` (**144 phrases**).
- **Une seule page de correction** : `quality_continuous_reference.html` (générateur `generate_continuous_reference_page.mjs`) — audio continu unique, phrases cliquables (clic = lecture à cet endroit), un champ par phrase **prérempli avec le brouillon** (jamais avec turbo int8 : ses sorties sur fragments sont des fantômes), convention `[?]` / `[mot ?]`, vide = phrase supprimée, bouton « Rien » supprimé au profit du champ vide, export `transcriptions_continuous.json`. L'humain corrige **une fois, du début à la fin** ; le texte corrigé devient LA référence.
- **Toutes les mesures se font contre ce texte continu** : on concatène les sorties de chaque découpe ou variante (alignées par temps) et on calcule le **WER sur l'ensemble**. **Plus de comparaison fenêtre par fenêtre.**
- **Archivé dans `fixtures-local/archive/`** (ne plus utiliser) : `generate_recovered_page.mjs`, `quality_podcast_recovered.html`, la chaîne fragments (`missing_segments.py`, `classify_missing.py`, `missing_zones.py`, `assemble_continuous_reference.py`) et les données `v3_missing/` + `continuous_transcript.*`.

## 5. Ce qui est livré (harnais `fixtures-local/`)

- **Découpe v3** : `podcast_windows/v3/` (27 `window_NN.wav` + `windows.json` avec `startSample`/`endSample` exacts, `isEnergyCut`) — base d'hystérésis 0,5/0,35.
- **Décodages turbo** : `ts_results/8da8w-v3_{timestamps,notimestamps}.json` (hystérésis, 13/11 soir).
- **Référence** : `podcast_reference/` = 20 textes validés `window_NN.txt` (historique, couvrent l'ANCIENNE découpe) + **`continuous_draft.json`/`.txt`** (brouillon large-v3, 144 phrases — LA matière de la nouvelle référence).
- **Brouillon** : `transcribe_continuous_reference.py` (`openai/whisper-large-v3` fp32, HF, MPS, 308 s ; le modèle est dans le cache HF local).
- **Pages** : `generate_continuous_reference_page.mjs` → **`quality_continuous_reference.html`** (LA page active) ; `generate_quality_page_v3.mjs` → `quality_podcast_v3.html` (fenêtres v3 + diff vs ancienne, informafif) ; `generate_quality_page.mjs` → jugement v2 (archivé de fait).
- **Analyse des non-mots** : `detect_non_words.mjs` + `fr_lexicon.json` + `non_words_report.json` (signal d'alerte hallucination).
- **Variantes de correction sur l'ANCIENNE base (à refaire)** : `variants/{b,c,d,e}.json` + `scoring.json` (`score_variants.mjs`) — verdict 0 erreur corrigée partout, mais base faussée par la découpe : à relancer sur v3/continu uniquement.
- **Décodage turbo** : `decode_windows.py` (supports `--dir`/`--prefix` ; env `TURBO_ENCODER_PTE`/`TURBO_STATE_PTE`/`TURBO_VARIANT`, cf. `run-wer-8da8w-v2.sh`).

## 6. Le plan app (proposé, EN ATTENTE DE GO)

`docs/plan-audiocutter-v3.md` — transposition des règles v3 dans `src/Pipeline/AudioCutter.ts` + `src/Pipeline/AsrRunInputBuilder.ts` :

- supprimer `MIN_SEGMENT_DURATION_MS` et le chemin `dropSegment` (plus rien jeté) ;
- marges 200 ms (pré-roll réduit, post-roll ajouté) ; buffer rétentif 500 ms (silences courts conservés dans l'audio) ;
- budget en **span continu ≤ 30 s** (`MAX_DURATION_MS` 28 000 → 30 000), audio = slice continu du flux ;
- fermeture aux frontières de silence ; coupe énergie en ligne au-delà de 30 s ;
- fenêtre < 5 s jamais émise seule ;
- **hystérésis VAD 0,5/0,35** (alignée sur `get_speech_timestamps`) — la VAD ne supprime plus d'audio ;
- **test « zéro perte » Jest** : fenêtres factices dont chaque sample encode sa position absolue ; assertions couverture exacte / disjonction / padding / silences conservés / coupe énergie / fenêtre minimale / endOfStream. 1 branche = 1 test.
- `docs/app_design_architecture.md` § Segmentation corrigé ce jour (la ligne « if duration > 2 s → cut » décrivait trompeusement la politique qui jetait la parole courte).
- TODO.md : M2 « [PLAN PROPOSÉ 13/11] … attend le go » ; M4 « marquage automatique incertain » (diarisation deux voix actives + confiance Whisper, champ `confidence` des tours de parole).

## 7. Ce qui reste à faire, dans l'ordre

1. **Humain** : corriger le brouillon dans `quality_continuous_reference.html` (144 phrases, une passe du début à la fin) → exporter `transcriptions_continuous.json`.
2. **Agent** : construire la référence finale (phrases non vides), écrire le **scoring continu** : concat des sorties de chaque découpe/variante (alignées par temps de flux) → WER contre la référence → verdict **modèle vs découpe**.
3. **Agent** : relancer variantes de correction sur base propre : llama.cpp Gemma 4 E2B (`llama-server -m models/gemma-4-e2b-gguf/gemma-4-E2B-it-Q4_0.gguf --mmproj models/gemma-4-e2b-gguf/mmproj-gemma-4-E2B-it-Q8_0.gguf --host 127.0.0.1 --port 8090 -c 8192 --reasoning off --reasoning-format none --no-warmup`, ~50 s de démarrage ; audio validé via `input_audio` base64) + SpeechAnalyzer natif (`speech_analyzer_cli`).
4. **Go humain** sur `docs/plan-audiocutter-v3.md` → implémentation app + Jest.
5. Revalider toute variante sur **ExecuTorch device** avant intégration (règle projet).

## 8. Pièges connus (à ne pas retomber dessus)

- **Turbo hallucine sur fragments** : propositions sur extraits de 0,5–4 s = fantômes du contexte (« Fierté », « on se tutoie »). Ne JAMAIS préremplir un champ humain avec ; le protocole continu a supprimé ce besoin.
- **Intro musicale** : fenêtre v3 1 (voix sur jingle) → turbo int8 n'émet que « ... ». Le brouillon large-v3 continu, lui, transcrit l'intro correctement — argument de plus pour le protocole continu.
- **Chaîne de régénération v3** : `podcast_source_windows_v3.py` (→ `--verify-only` doit rester OK) → re-décodage `decode_windows.py` ts+nts. Les scripts fragments sont archivés : ne plus les rejouer.
- **Générateurs de pages** : le JS de page est une template literal Node — jamais de backtick ni `${` dedans ; apostrophes françaises `’` (U+2019) au lieu de `\'` ; smoke test obligatoire après chaque génération (`smoke_page.mjs` + extraction `/tmp/page_script.js` ; shim DOM sans `document.body`).
- **localStorage** : une clé par version (`tiroContinuousReference:v1` pour la page active) — changer de format = nouvelle clé.
- **Terminal** : pas de substitution shell (`$VAR`, `$(...)`) ; `env VAR=val cmd` pour le décodage ; jamais deux tâches lourdes en parallèle (garde mémoire `HeavyTask`).
- **Données** : ne jamais enregistrer de transcriptions complètes dans la mémoire agent (consolidation par un modèle externe).
