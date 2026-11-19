# TODO — Tiro Scribe : plan de développement

> **Réécrit le 11/11/2026** à la suite de `AUDIT.md`. L'ancien TODO (journal détaillé, chiffres de bench, pièges device, comptes rendus des items terminés) est conservé à l'identique dans `docs/archive/TODO-2026-11-11.md`.
>
> **Ce fichier ne contient que ce qui reste à faire.** Un item terminé est supprimé ; son compte rendu va dans le commit ou dans la doc concernée.
>
> **Sources compagnes :** architecture `docs/app_design_architecture.md` · moteur d'inférence et recettes d'export `docs/inference-stack-executorch.md` · build `docs/build-and-compilation-guide.md` · boot protégé `docs/AUTH_GATED_BOOT.md`.
>
> **Règle de livraison :** l'agent prépare, l'utilisateur exécute. Aucun commit, push ou action sortante sans « go » explicite dans la conversation courante.
>
> **[ARBITRAGE]** = décision non prise ; ne pas coder au-delà.

---

## 1. État au 11/11/2026

- **Santé :** type-check 0 erreur · Jest 908 verts / 914 (6 skipped, 106 suites).
- **Ce qui marche :** onboarding (compte, calibrage voix, recovery kit, modèles) · enregistrement chiffré (enveloppe KEK/DEK, format v2) · base SQLCipher avec boot protégé par mot de passe · VAD, découpage, diarisation et front-end mel natif, **exercés depuis la DevConsole uniquement**.
- **Ce qui manque :** aucun ASR validé (Parakeet disqualifié le 10/11, Whisper turbo en cours d'export) · aucun traitement déclenché après un enregistrement réel · écrans de résultats sur données d'exemple · aucune exécution en arrière-plan.
- **Stack :** RN 0.88.0 · Expo 58 (expo-router, dev-client) · Hermes · `@legendapp/state` · Paper MD3 + Lucide · expo-sqlite (SQLCipher) + MikroORM 7.2.7 (kysely-expo) · `react-native-executorch` 0.10.7 · quick-crypto · modules natifs `secure-recorder` et `mel-spectrogram` (Nitro) · pnpm · Jest 30 · Biome · typesafe-i18n (en/fr).

---

## 2. Décisions actées

| Sujet | Décision |
|---|---|
| **Gratuité** (06/11, confirmé 11/11) | L'app est gratuite. Ne devient payant que ce qu'un coût récurrent impose. |
| **Serveur** (11/11) | À retirer. Son seul rôle actuel est la configuration de l'app : annoncer le catalogue de modèles, par exemple un nouveau modèle qui améliore la qualité. Mécanisme de remplacement **[ARBITRAGE]** (item M2). Aucune mesure, aucune donnée de séance ne passe par un serveur. |
| **Incognito** (05/11, confirmé 11/11) | Hors V1. |
| **Cycle de vie de l'audio** (11/11) | L'analyse est **un seul run** composé de plusieurs passes sur l'audio (qualité ASR, diarisation, prosodie…). L'audio n'existe jamais en clair sur disque : déchiffré en RAM, bloc par bloc. **Il est détruit à la fin de l'analyse complète** (transcription, résumé, prosodie), dans tous les cas. Pas de lecture audio, pas d'option de conservation. Conséquence : une étape d'analyse ajoutée plus tard ne s'applique pas aux séances déjà traitées. |
| **Moteur d'inférence** (28/10) | ExecuTorch, seul moteur. ORT retiré le 03/11. Graphes figés en taille d'entrée. `Runtime` est la seule interface vers le moteur. |
| **Interchangeabilité** (28/10) | Aucune fidélité à un modèle. Dimensions, sample rate et paramètres lus depuis la config du modèle actif. Changer de modèle de locuteur impose de recalibrer les biocodes ; pas de rétro-compatibilité avant la release. |
| **ASR** (10/11) | Cible : **Whisper large-v3-turbo** en `.pte` custom. Parakeet-TDT disqualifié (bascule FR→EN, 57,6 % de WER en fp32 sur les fenêtres corrigées). Plan B : whisper-small du catalogue `react-native-executorch`. |
| **Limite ASR connue** (13/11) | Les passages où **deux personnes parlent en même temps** produisent des erreurs de transcription (mots inventés, sens perdu) — constaté sur les 20 fenêtres du podcast (jugements `fixtures-local/jugements_podcast_8da8w-v2.json`). Limite acceptée pour la V1 : pas de correction dédiée, ces passages doivent rester signalables (voir détecteur de mots inexistants, `fixtures-local/detect_non_words.mjs`). Convention posée (13/11) pour la vérité terrain : `[?]` = mot inaudible, `[mot ?]` = passage douteux (overlap) — zones exclues du scoring. |
| **Limite découpage VAD / fenêtrage** (13/11) | Mesuré sur les 20 fenêtres : le cutter remplit chaque fenêtre à 28 s de parole cumulée, donc **11 frontières inter-fenêtres coupent la parole en plein mot** (ex. « f/ait » W1→W2, le VAD avalant la consonne faible) et **8 sautent 0,5–2,4 s de podcast** jamais décodées (ex. « ça remonte » coupé W5→W6) ; 54 s de silence retirées intra-fenêtre (joints audibles type « montage », W11) et du bruit gardé par endroits (W7, W11 → hallucinations). Pistes : padding ~200 ms des spans VAD, fusion des gaps < 300 ms, chevauchement inter-fenêtres (stride) avec déduplication. Vérité terrain 20/20 : `fixtures-local/podcast_reference/`. |
| **Correction LLM** (13/11) | Variantes de correction mesurées sur Mac via **llama.cpp** (Gemma 4 E2B GGUF) — accepted pour la mesure qualité. **À revalider avec ExecuTorch sur le téléphone** avant toute intégration app. Les résultats Mac ne valident pas le runtime cible (règle de validation d'un modèle, 10/11). |
| **Validation d'un modèle** (10/11) | Tout modèle, et toute variante quantifiée, est mesuré **sur les fixtures du domaine et sur le runtime cible** avant tout travail d'intégration. Un WER sur corpus public valide le harnais, pas le modèle. |
| **Langue ASR** (14/11) | Langue toujours imposée au moteur — aucun mode de détection libre (ce qui a disqualifié Parakeet). Langue par défaut sur le thérapeute (onboarding : un seul choix), langue sur chaque encounter (préremplie, modifiable) transmise au pipeline ; changer celle d'une séance déjà transcrite relance la transcription après confirmation de l'utilisateur. |
| **Renommages vs données persistées** (15/11) | `QueueItem.retry_count` → `nb_retries` : **nouvelle colonne `nb_retries`**, la valeur de `retry_count` n'est pas reprise — le sync schéma étant additif, les bases existantes gardent une colonne `retry_count` inutilisée. Diarisation : le libellé persisté reste `'patient'` (valeur inchangée, `Speaker.Subject` n'a jamais été persisté). Aucune app avec données à conserver (pipeline ASR jamais en prod) → pas de migration prévue avant la release. |
| **Lecture de l'audio** (06/11) | Pull itératif : `SecureRecorder.openDecryptedStream(path)` → `readNext()` / `close()`. Le chemin push est supprimé. |
| **Autres modèles** | Locuteur : CAM++ (512-d) · VAD : Silero v5 · Pitch : CREPE tiny en place, remis en cause (item M5). |
| **Biocode** (28/10) | `Biocode = ProjectionMatrix × SpeakerVector`, matching par cosinus. Seuils calibrés le 09/11 : 0,40 (thérapeute / patient), 0,38 (multi-séances). |
| **Mesures vocales** (09/11) | Toutes calculées sur l'appareil, en différé. L'app mesure, elle n'interprète pas. Pas de repère de population. |
| **Pas de temps réel** | Le thérapeute ne regarde pas l'écran en séance. Les timestamps servent au post-traitement. |
| **Fixtures audio** | Voix réelles pour toute mesure de qualité ; elles ne quittent jamais la machine de dev ni l'appareil. Les voix de synthèse ne servent que de golden technique (parité, smoke tests). |
| **Outils conservés** | Lucide · ESLint pour l'ordre des membres uniquement · Storybook et DevConsole, à exclure du bundle release. |

---

## 3. Pièges actifs

Les pièges device et build détaillés (émulateur, Nitro, CocoaPods, adb) sont dans l'archive et dans `docs/inference-stack-executorch.md`.

| Piège | Règle |
|---|---|
| **Patchs pnpm** | Trois patchs : `@mikro-orm/core@7.2.7`, `@mikro-orm/sql@7.2.7`, `react-native-blob-util@0.25.1`. Chaque bump MikroORM casse les deux premiers : `pnpm patch <pkg>` → `perl scripts/patch-mikroorm.pl <dir>` → `pnpm patch-commit <dir>`. Ne jamais supprimer `pnpm-lock.yaml`. |
| **Config Babel** | Metro ne relit pas `babel.config.js` à chaud : arrêter Metro puis `pnpm exec expo start --dev-client --port 8081 --reset-cache`. |
| **`.so` périmé après un bump de module natif** | Symptôme : warning de version Nitro et `TypeError: undefined is not a function` dans quick-crypto. Le cache de build Gradle ressert l'ancien binaire. Correctif : clean Gradle puis rebuild, via les scripts `pnpm`. |
| **DevConsole** | Côté UI, préfixe `file://` obligatoire ; côté natif, chemin POSIX sans préfixe. Charger une fixture exige un thérapeute persisté. |
| **Un seul Metro** | Un serveur Storybook resté sur le même port sert un autre bundle. |
| **Device physique** | `10.0.2.2` est injoignable : `.env.local` avec l'IP LAN, puis redémarrer Metro. |
| **AVD** | 4 Go de RAM (`hw.ramSize=4096`, sans suffixe). À 2 Go, l'app est tuée après le chargement de l'ASR. |
| **Page de 16 KB** | Bloquant pour Google Play (item M6). |
| **Échec d'unlock non classé (bug UI, noté le 16/11)** | Un mauvais mot de passe au Gate remonte en snackbar brute `Uncaught (in promise) Error: Cipher.final(...)` au lieu du message i18n classé par `CryptoEngine.isAuthenticationFailure` (le bridge crypto ne produit pas des `Error` JS du royaume courant). Lot UX séparé après le bench device. |
| **Reset du coffre en échec sur état orphelin (bug, noté le 18/11)** | « Reset and start setup » échoue quand l'état vault est orphelin (`hasKeyfile: false`, log `[VaultRecoveryState] reset failed`) — probablement l'alias AndroidKeyStore non supprimé (`pm clear` ne purge pas le Keystore). Contournement : réinstaller l'app (l'uninstall purge le Keystore). Même lot UX que le bug unlock. |

---

## 4. Jalons

Ordre impératif jusqu'à M2. Objectif de chaque jalon : rapprocher le moment où une séance réelle traverse l'app sans DevConsole.

### M0 — Stabiliser

- [ ] **Durabilité de la base** : les écritures sont annulées à la mort du processus (commit kysely-expo perdu, cf. `docs/handoff-asr-langue-anglaise.md` §5). Appliquer le correctif identifié, conserver `KyselyExpoDurability.test.ts` et `DatabaseSurvivalProbe`. *Sortie : le thérapeute survit à un démarrage à froid, sur émulateur et sur device.*
- [ ] **CI** : ajouter `pnpm run type-check` à `ci.yml`.
- [ ] **Dépôt** : retirer `repomix-output.xml` et `nohup.out` du suivi · supprimer la branche `spike/executorch` · statuer sur `tiro-scribe.sqlite` (base en clair à la racine, ignorée par git ; l'audit la croyait dans l'historique — faux, vérifié par `git log --all`).
- [ ] **Aligner `AGENTS.md`** : fichiers `docs/CONTEXT.md` et `docs/PROGRESS.md` référencés mais inexistants · modèles périmés (Whisper Medium, BERT) · `src/Navigation/` disparu · format de fichier audio v2 · règles contradictoires (constantes de module, suffixes `Manager` et `Error`). Détail : `AUDIT.md` §6.
- [ ] Documenter la raison du patch `react-native-blob-util`.

### M1 — Décision ASR (Whisper large-v3-turbo)

- [ ] **[ARBITRAGE] Écrire les seuils go / no-go avant de mesurer** : taille téléchargée, pic RSS, WER sur fixtures du domaine, RTF, sur Pixel 10a et sur un iPhone physique. En cas d'échec : plan B, sans prolonger le spike.
- [x] **Quantification (11/11)** : recette react-native-executorch répliquée (`quantize_` torchao avant `torch.export` + `aten.linear` préservé via `_core_aten_ops_exception_list` + `AddmmToLinearTransform`). **Int8 8da8w-pc VALIDÉE** : encode 664 Mo (fp32 2 550), state 440 Mo (fp32 953), encode Mac 1 216 ms, pas 10,2 ms (fp32 13,4), WER 18,9/18,2 % sur les 5 corrigées (fp32 20,8/18,4). Int4-g32 rejetée : dépaquage correct (cos 0,99985 vs eager quantisé) mais cos 0,99495 vs fp32 eager (< 0,999) et WER 58 %. Fp16 : non supporté par le partitionner XNNPACK 1.4.1 (`ConfigPrecisionType` = FP32/STATIC_QUANT/DYNAMIC_QUANT uniquement ; le catalogue ne publie pas de xnnpack fp16). L'essai 8da8w PT2E précédent était un no-op (quantification jamais appliquée aux poids — cf. mémoire agentmemory).
- [x] **Bench device 3.4 (14/11)** : mesure A relancée après le patch RNE — concordance device à 98 % (le compteur argmax 27 % du 11/11 était la signature de l'arena non partagée, cf. item ci-dessous). Procédure : `docs/bench-turbo-3-4.md`. Reste avant le go intégration : RTF sur fenêtres pleines et pic mémoire sur device (items ci-dessous).
- [x] **Patch RNE `share_memory_arenas` (fait 14/11)** : RNE 0.10.7 construisait `executorch::extension::Module(modelPath)` avec `share_memory_arenas = false` (défaut) alors que notre state `.pte` multi-méthodes repose sur `share_mutable_buffers=True` (arena partagée mem_id 2, pattern LLM) — chaque méthode recevait des buffers frais et `decode_step` lisait un `kv_cross` jamais rempli → cross-attention muette → forced-argmax calibré 24-27 % (`fixtures-local/diagnostic_argmax_34.md`). Correctif appliqué : `cpp/core/model.cpp` passe `share_memory_arenas = true` (param 6 du ctor Module), persisté via `pnpm patch`, rebuild natif gardé. Note doc Module : avec l'arena partagée, consommer/copier les sorties avant l'exécution suivante (notre contrat lit les logits immédiatement → OK).
- [x] **Harnais argmax corrigé (fait 14/11)** : (a) `suppress_tokens` + règles timestamps appliqués avant l'argmax côté TS ; (b) `device_teacher_forcing.json` régénéré avec les `.pte` de la variante testée et vérifié au chargement du bench (la référence fp32-contre-int8 du 11/11 est retirée).
- [ ] **Piste quantification à évaluer plus tard sur le WER (12/11)** : la recette 8da8w-pc (activations dynamiques per-row) dévie d'elle-même du fp32 en eager pur (cos 0,980 sur fenêtre réelle — scales per-row dominés par un outlier, frames de silence écrasées) ; la PT2E statique calibrée est bien meilleure en eager (cos 0,997). À réévaluer sur le WER, pas sur le cosinus.
- [ ] Post-bench, test à bas coût : la version int8-int4 turbo de `larryliu0820` (mainteneur ExecuTorch, HF) passée dans notre harnais WER (interface adaptée, notre contrat inchangé). Si son WER tient (~2 pts de notre int8), identifier sa recette de quantification pour l'appliquer à NOS exports (objectif : int4 correct, ~500 Mo au lieu de 1,1 Go).
- [ ] Ouvrir une issue `software-mansion/react-native-executorch` pour demander si Whisper large-v3-turbo est prévu au catalogue (aucun .pte turbo officiel à ce jour ; l'utilisateur s'en charge). **Y ajouter (12/11) : exposer `share_memory_arenas` dans `loadModel`** — sans ce flag, tout programme multi-méthodes exporté avec `share_mutable_buffers=true` (pattern LLM) lit des buffers frais par méthode ; requis pour tout contrat stateful type fill/step.
- [ ] Quantifier l'embedding des tokens du décodeur (et vérifier qu'il n'est pas stocké en double avec la projection finale `proj_out`, toutes deux 51866×1280) : gain ~200 Mo de téléchargement.
- [ ] L'encoder Parakeet déployé utilisait la même famille int4 torchao que notre essai turbo cassé (dépaquage int4 faux dès l'encoder, cosinus −0,07) : sa dégradation (89,6 % vs 57,6 % fp32) pourrait venir du même bug. Hors sujet aujourd'hui (Parakeet disqualifié), à requalifier seulement si Parakeet revient.
- [ ] Mesure sur device (Pixel 10a, puis iPhone physique) : RTF sur fenêtres pleines, pic mémoire, chargement à froid.
- [ ] Instrumenter la mémoire native par programme : gels de l'émulateur sur les runs longs, fuite suspectée.
- [ ] **Intégration dans l'app** — plan validé le 14/11, en étapes livrables :
  - **T1 — Décodeur libre de production** : nos `.pte` Whisper (encode, `fill_cross_kv`, `decode_step` — état gardé dans le programme ; pas de « joint », c'est Parakeet) · tokenizer BPE · boucle autoregressive avec les règles de timestamps HF · détection de boucles · entrée audio en float [-1, 1]. Validation : concordance avec le Mac et WER contre la référence continue (144 phrases). **Étapes 2 et 3 faites (14/11)** : ids lus des fichiers du modèle, processeurs paramétrés, tokenizer BPE validé HF, noms par rôle métier, tenseurs réutilisés, boucles par séquences. **Étape 4 faite le 15/11** : `WhisperEngine` (contrat `AsrEngine` — langue imposée, identité en propriété d'instance, padding de l'audio par le moteur), `WhisperRun` (compteurs de run : pas, tokens, cap, boucles), confiance de segment **mesurée** (softmax du token choisi après règles, moyenne des log-probabilités ramenée à [0, 1] — plus jamais 1 constant), `languageProbability` retirée du contrat (langue toujours imposée), ids du bench lus de `generation_config.json` + `added_tokens.json` (à pousser dans Documents à côté des `.pte` ; la liste de suppression reste celle de la fixture). **Gardes anti-boucle refondues le 15/11 après mesure** (`fixtures-local/measure_loop_guards.py`, 27 fenêtres v3 : l'ancienne garde compression 1,35 coupait 16/27 fenêtres saines à tort, la garde bloc coupait des reprises réelles type « non, non, non ») : garde bloc supprimée, critère unique = ratio tokens-distincts > 5 sur 32 roulants (sain ≤ 2,13, vraie boucle 16), coupure à l'occurrence unique du motif, segment marqué `LOOP_BREAK_CONFIDENCE`, `loopBreakMs` (temps du dernier timestamp) au rapport, pistes conditionnelles notées en M1. **Reste T1** : concordance Mac et WER device en décodage libre contre la référence continue (144 phrases).
  - **T2 — Modèle de production + matériel** : `MAX_AUDIO_MS = 30 000`, `MODEL_NAME`/`MODEL_VERSION` turbo, entrée de catalogue et téléchargement · intégration `HardwareGuard` (1,1 Go de téléchargement, ~2,5 Go de pic mémoire) avec un seuil de RAM minimale.
  - **T3 — Bascule pipeline** : fenêtre 30 s (`AudioCutterPolicy.forAsr`) · réattribution des mots aux segments VAD par les timestamps Whisper · plusieurs `SpeechTurns` par run (la diarization découplée consomme déjà les unités datées) · WER/RTF/pic RSS sur device vs Parakeet (langue imposée au passage). Benchs device selon `docs/protocole-bench-device.md` (batterie < 30 °C avant run, thermique relevée début/fin, relevé périodique de VmRSS pendant P6 — question ouverte du pic mémoire, cf. `docs/execution-stack-whisper.md` §3).
  - **T4 — Retrait Parakeet** (item suivant) une fois T1-T3 verts.
- [ ] **Service au premier plan (Android) pour le traitement de nuit** : compagnon du worklet (prérequis T3, cf. `docs/execution-stack-whisper.md` §4) — une fois la boucle de transcription sortie du fil de l'interface, le service au premier plan garantit que le traitement différé sur chargeur ne se fait pas tuer par le système.
- [ ] Retirer le code propre à Parakeet (décodeur TDT, plomberie `predict_lang`, entrée de catalogue) une fois turbo validé sur device.
- [ ] **Gardes anti-boucle — pistes à n'activer que si les données le justifient** (audit 15/11 : `fixtures-local/measure_loop_guards.py` → `loop_guards_v3_report.json`, 27 fenêtres v3) : (a) boucle coupée **en milieu de fenêtre** → relancer le décodage depuis le dernier timestamp fiable sur le reste de la fenêtre ; (b) **texte daté au-delà de la dernière parole détectée par la VAD** → signal d'hallucination. Seuil actuel : ratio tokens-distincts > 5 sur 32 roulants (sain ≤ 2,13, vraie boucle 16) — **à revalider sur la référence continue (144 phrases) et des enregistrements cliniques** avant gel.
- [ ] Réévaluer la sélection de l'ASR par device au premier lancement (échelle de modèles, repli automatique) à la lumière de la taille de turbo.

### M2 — Tranche verticale : de l'enregistrement au transcript

*Sortie du jalon : une séance enregistrée au micro s'affiche transcrite, sans DevConsole et sans serveur.*

- [ ] `stop()` crée un `QueueItem` pour l'encounter.
- [ ] **Run d'analyse** qui consomme les `QueueItem`. Première passe : VAD → découpage → ASR → `Transcription` persistée (`SpeechTurn`, bornes des segments, probabilités VAD par fenêtre).
- [x] **[IMPLÉMENTÉ 13/11] Règles de découpe v3 appliquées au pipeline production** (coupes dans les silences uniquement, marge 200 ms, silences courts ≤ 500 ms conservés, aucune parole jetée — le discard < 2 s perdait 11 % de la parole sur la fixture podcast, coupe au point d’énergie minimale au-delà de 30 s, fenêtre < 5 s jamais isolée, hystérésis VAD 0,5/0,35). `AsrRunInputBuilder` réécrit : 1 segment continu par input, offset 0, ancre de flux. Invariant « zéro perte » : `tests/Pipeline/AudioCutterZeroLoss.test.ts` (71 tests Pipeline verts). Plan : `docs/plan-audiocutter-v3.md`.
- [ ] Reprise après interruption : `QueueItem.processingOffset` et checkpoint par segment en base.
- [ ] **Destruction de l'audio en fin d'analyse** : exposer un `destroy(path)` natif (Kotlin et Swift) et l'appeler quand toutes les passes sont terminées.
- [ ] Écrans sur données réelles : `HomeScreen`, `TranscriptDetailScreen`, `SubjectsScreen` ; `EncounterSample` ne sert plus qu'à Storybook.
- [ ] **[ARBITRAGE] Catalogue de modèles sans serveur** : comment l'app apprend qu'un modèle existe ou change. Pistes : catalogue embarqué et mis à jour avec l'app · fichier statique hébergé avec les modèles et vérifié par l'app. Puis rendre `EXPO_PUBLIC_API_BASE_URL` non obligatoire et retirer le mock du chemin de release.
- [ ] **Signature de transcription issue de l'artefact téléchargé** : aujourd'hui la signature vient des constantes statiques `Asr.MODEL_NAME`/`MODEL_VERSION`, tamponnées dans `StreamTranscription` par le `StreamTranscriber` ; à terme elle doit venir de l'artefact téléchargé (nom, version, empreinte du fichier) pour garantir qu'elle correspond au modèle réellement exécuté.
- [ ] Décider du sort de `/profile-attributes` (étape profil retirée de l'onboarding V1).
- [ ] Downloader : audit (reprise par `Range`, checksum strict, gate Wi-Fi, file persistée) · évaluer l'embarquement de Silero et CAM++ en assets pour ne télécharger que l'ASR.
- [ ] Parcours d'initialisation complet : vérification matérielle → téléchargement avec taille affichée → prêt ; écran `incompatible` branché.
- [ ] Boot : écran d'erreur quand la base existante est illisible (crash aujourd'hui).
- [ ] Écrire `keyfile.json` de façon atomique avant toute écriture en base ; une base sans keyfile mène à une réinitialisation explicite.
- [ ] Cas limite : base présente sans session ouverte → l'utilisateur peut créer un second thérapeute ; le diriger vers `/restore`.
- [ ] `Context/ServicesProvider` : brancher ou supprimer les services `null`.

### M3 — Traitement différé

*Sortie : le comportement réel est connu et assumé dans l'UX, même si la réponse est « app ouverte, téléphone branché ».*

- [ ] **Spike arrière-plan** : une analyse lancée depuis Hermes survit-elle écran verrouillé, sur chargeur ? iOS (`BGProcessingTask`) et Android (`WorkManager`, service de premier plan).
- [ ] Processus tué pendant une analyse : la clé de base n'existe qu'en RAM après saisie du mot de passe. Vérifier le comportement actuel ; piste : file d'attente chiffrée (schéma KEK/DEK) importée en base au prochain déverrouillage.
- [ ] Planificateur soumis au déverrouillage et kit de récupération sur l'écran d'unlock (`docs/AUTH_GATED_BOOT.md`, étapes 3 à 6).
- [ ] Mesurer la durée du PBKDF2 à 600 000 itérations au déverrouillage ; documenter s'il tourne en natif.
- [ ] Bench soutenu de 30 minutes, téléphone en charge : courbe du temps par segment (throttling thermique).
- [ ] Robustesse de l'enregistrement : une heure écran verrouillé, appel entrant, perte du focus audio, disque plein.

### M4 — Locuteurs

- [ ] Brancher la diarisation (`EncounterDiarizer`) comme passe du run d'analyse et persister `speakerLabel` (patient / thérapeute).
- [ ] **Marquage automatique « incertain » (13/11, à concevoir)** : l'app marque elle-même dans le transcript les passages où deux personnes parlent en même temps — au lieu d'attendre une correction manuelle. Piste actée : détection par la **diarisation** (deux voix actives simultanément, `EncounterDiarizer`), aidée par la **confiance Whisper** (mots faiblement probables), avec un champ `confidence` sur les tours de parole. Rendu distinct dans le transcript (même sémantique que la convention manuelle `[mot ?]` de la vérité terrain).
- [ ] Recréer le biocode du thérapeute avec le front-end actuel (fbank 80 natif + normalisation par bande).
- [ ] Parité fbank natif ↔ torchaudio-kaldi sur device : le seuil 0,40 suppose les deux équivalents.
- [ ] Contrôle de qualité du calibrage à l'onboarding (cohérence du biocode avant persistance).
- [ ] Imposteurs multi-thérapeutes dans le harnais de calibration.
- [ ] `Patient` : biocode différent de celui du thérapeute → nouveau patient ; deuxième séance du même duo → même patient (seuil 0,38).
- [ ] Timeline par locuteur : durée parlée, nombre de tours, bornes, ratio patient / thérapeute.
- [ ] Validation de bout en bout sur fixtures réelles : tours et labels corrects, patient créé puis reconnu.

### M5 — Résumé et prosodie

- [ ] **[ARBITRAGE] Périmètre de la première bêta** : résumé et prosodie en font-ils partie, ou la bêta sort-elle après M4 ?
- [ ] **Résumé de séance** : **[ARBITRAGE]** modèle (candidat : Gemma 4 E2B via `react-native-executorch`). Prérequis : `Runtime.unload` pour décharger l'ASR avant de charger le LLM. Affirmations citées et vérifiées par le code, aucune interprétation clinique.
- [ ] **[ARBITRAGE] Hauteur (F0)** : SwiftF0, FCPE ou CREPE tiny, départagés par un harnais sur nos fixtures de parole (précision en cents, temps par frame).
- [ ] Passe prosodie sur les segments du patient : `VoiceFrame[]` (hauteur, énergie RMS, pente spectrale, périodicité) → `ProsodyMetrics`.
- [ ] Rythme et échange : débit, pauses, latence de réponse, dérivés des segments VAD, des timestamps et des labels.
- [ ] Qualité vocale et timbre : jitter, shimmer, HNR, CPP, formants F1/F2, VSA.
- [ ] Écran « Habitude » : plage personnelle p5–p95 à partir de 5 séances comparables, mise en avant par critères statistiques neutres.
- [ ] **[ARBITRAGE] Cadre réglementaire** : validation par un juriste (MDR pour la mise en avant statistique et le résumé ; consentement du patient ; données de santé et empreinte vocale au sens du RGPD).
- [ ] DSP client : normalisation EBU R128 pour la transcription uniquement.
- [ ] Alignement des mots du transcript sur les `VoiceFrame`.
- [ ] **[ARBITRAGE]** Périmètre des données détaillées persistées par séance (`HighResTranscription`).
- [ ] Traçabilité : chaque résultat signé `modelName` / `modelVersion`, avec `model_hash`.
- [ ] Bench du pipeline complet sur Pixel 10a, étage par étage, sur `psycho_tcc_16k.wav`, `entretien_clinique_lea_16k.wav` et `farfield_tv_16k.wav`. Décider alors de la lecture par lots de 64 blocs.

### M6 — Bêta distribuable

- [ ] Alignement 16 KB de toutes les bibliothèques natives (`check-elf-alignment`).
- [ ] Build release avec minification : vérifier quick-crypto, Nitro et ExecuTorch.
- [ ] DevConsole et Storybook hors du bundle release.
- [ ] EAS : à trancher.
- [ ] `HardwareGuard` : seuils de RAM et de modèle à recaler sur les mesures de turbo ; mesure sur l'appareil le plus bas de gamme supporté, Android et iOS.
- [ ] Migrations de base versionnées (aujourd'hui : synchronisation additive au lancement).
- [ ] Tests d'écran : réparer le rendu des composants sous Jest (`react-native/react-private-interface` introuvable).
- [ ] Exclure la base et le keyfile des sauvegardes iCloud et Android.

---

## 5. Hygiène (au fil de l'eau, jamais bloquant)

- [ ] Dépendances sans import : `@react-native-async-storage/async-storage`, `@react-native-community/datetimepicker` (et son plugin `app.json`), `expo-audio`, `msw`, `@react-native-vector-icons/material-design-icons` (vérifier d'abord que Paper n'en dépend pas). `babel-jest` 29 avec Jest 30.
- [ ] Mocks : un seul mécanisme (`json-server` ou `msw`).
- [ ] `docs/api-generation.md` décrit encore OpenAPI-Generator ; le script utilise `@hey-api/openapi-ts`.
- [ ] `src/Util/` (`ErrorMessage`, `EventLoop`, `Timer`) : rattacher à des classes de domaine.
- [ ] Exceptions : 31 fichiers, suffixes mélangés (`*Error`, `*Exception`, `EncounterNotFound`) ; supprimer `TranscriptionNotImplementedError` ; regrouper celles référencées une seule fois.
- [ ] Purger les mentions ONNX des commentaires et des fixtures de tests.
- [ ] Bumps restants : `lucide-react-native` 0.575 → 1.x · `uuid` 13 → 14.
- [ ] Remplacements : `mathjs` → opérations sur `Float32Array` (et dédupliquer `Biocode.similarityTo` / `VectorProjection.cosineSimilarity`) · `uuid` + `react-native-get-random-values` + `expo-crypto` → quick-crypto · `dayjs` → millisecondes entières + `Intl` (les dates d'`Encounter` sont encore en Dayjs) · `lodash` (1 fichier) → natif · un seul paradigme de formulaire · `typesafe-i18n` → dictionnaire typé.
- [ ] Module `secure-recorder` : réduire la couche TS (`SecureRecorder.ts`, `ErrorNormalizer.ts`) · supprimer `build/` suivi et `verification.txt` s'ils sont obsolètes.
- [ ] Conversion int16 → float32 dans le natif plutôt qu'en JS.
- [ ] Builds : tester les prebuilts SDK 58 (`buildReactNativeFromSource`, `useFrameworks: 'static'`) · comparer un prebuild temporaire aux dossiers `ios/` et `android/` versionnés avant toute décision CNG.
- [ ] DevConsole : nommage déterministe `${name}.dat` (rattachement perdu après redémarrage).
- [ ] Scripts `preios` et `clean:metro` redondants.
- [ ] Tests natifs : `SecureRecorderModuleTests.swift` exclu du package · 7 skips Keychain · AndroidKeyStore matériel à couvrir par un test instrumenté.

---

## 6. Après la V1

Le design détaillé de ces chantiers est dans l'archive ou dans la doc citée. Ne pas les démarrer avant M6.

- **Recherche sémantique sur les transcripts** (embeddings, recherche hybride, questions longitudinales par patient) : `docs/EMBEDDINGS.md`.
- **Recherche plein texte** (FTS5).
- **Témoin de fiabilité par l'ASR de l'OS**, puis fusion arbitrée : archive, section P3.
- **Anonymisation** (NER) : évaluer OpenMed-PII-French, GLiNER-PII, `privacyFilter`.
- **Incognito** : définition à terminer.
- **Sauvegarde et restauration entre appareils** : `docs/BACKUP_RESTORE.md`. Premier candidat à un coût récurrent, donc à une offre payante.
- **Correction du texte après ASR** (lexique médical, grammaire) : uniquement en local.
- **Bench sur parc d'appareils** : `docs/bench.md`.
- **Optimisations** : encodeur CoreML sur iOS si l'iPhone le plus ancien ne tient pas une nuit de charge · pipelining entre segments.

---

## 7. Vision (hors périmètre du développement immédiat)

- **« Verify, Don't Trust »** : code client open source, preuves vérifiables, jamais d'enrichissement spéculatif.
- **Gratuité** : pas d'infrastructure à payer, donc pas d'abonnement. Les hypothèses financières des anciennes notes (abonnement, seuil de rentabilité) sont caduques et restent à reprendre.
- **SCIC** : réserves impartageables, gouvernance en trois collèges (salariés, scientifiques avec veto moral, utilisateurs bêta-testeurs).
- **Neutralité clinique** : l'app mesure et signale des changements ; elle ne diagnostique pas. Le sentiment est hors périmètre.
- **Écartés** : Parakeet-TDT · Voxtral · Canary · `react-native-sherpa-onnx` · ONNX Runtime · Vulkan et NPU sur Android.
