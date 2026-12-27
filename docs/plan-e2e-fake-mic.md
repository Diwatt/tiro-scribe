# Plan — E2E du pipeline branché, piloté par un faux micro

Statut : conception corrigée (relecture F. du 21/11), en attente du go
d'implémentation. Audio de l'oracle : `podcast_16k.wav` (jamais d'audio
clinique). Le pipeline entier est le chemin réel ; seules deux sources mentent,
toutes deux verrouillées aux builds dev : le micro (natif, §1 — dossier
`synthetic/`, double gate d'exécution côté Android, `#if DEBUG` strippé côté
iOS) et l'état du téléphone (TS, §2-e).

## 0. Oracle — fenêtres, extrait court, référence

Vérifié dans le code et les fixtures :
- `WindowingStep` fait 1 phrase VAD → 1 fenêtre ASR ; les fenêtres se jouent
  sur `VadStep` (Silero) → `AudioCutter` (policy `forAsr(30_000)`, coupes
  calibrées sur ce même fixture).
- `podcast_16k.wav` : `pcm_s16le`, 16 kHz, mono, 16 bits — **exactement le
  format du flux micro** (AudioRecord/AVAudioEngine 16 bits LE). 625,37 s.
  Le faux micro pousse les octets bruts du canal data du WAV **sans
  re-encodage** ; la conversion int16→float32 passe par le même
  `PcmSampleConverter` que le chemin réel. Un écart de conversion ne peut donc
  pas venir du lot : c'est la condition pour que l'oracle tienne.
- Manifest v3 (`windows.json`) : bornes exactes par fenêtre. w03 finit à
  **64 552 ms**.
- L'égalité des 27 fenêtres exige d'exécuter le VAD natif sur le flux chiffré :
  impossible sous jest, prouvable seulement au premier run réel.

**Extrait court pour la logique (émulateur).** L'accélération ne joue que sur
l'enregistrement : Whisper décode à son rythme partout. Sur l'émulateur, le
podcast complet coûterait des dizaines de minutes par scénario. Les scénarios
(a)–(e) tournent donc sur un **extrait coupé à une frontière v3** : les
samples `[0, fin de w03)` du podcast, plus un tampon de silence court qui
permet à la phrase 3 de se fermer par le gap (comme dans le run complet) sans
ouvrir de fenêtre 4 — la borne exacte est fixée à l'implémentation depuis le
manifest (`endMs(w03)` + tampon, en restant avant `startMs(w04)`). L'oracle
devient : **3 fenêtres, bornes identiques au manifest, tokens identiques à
lotsplit2 sur ces 3 fenêtres** (0 diff). La coupe est une préparation de
fixture (ffmpeg, samples exacts), pas du code d'app.

**Oracle principal** — au premier run de (a) sur l'extrait : comptage 3 +
identité des fenêtres puis tokens. Si la segmentation diverge d'une
plateforme à l'autre, les bornes sont re-rapportées à F. avant d'aller
plus loin.

**Golden par plateforme (décision 25/11).** L'écart de décodage
iOS↔Android est structurel au runtime (l'expérience du 25/11 le prouve :
pin du threadpool 4↔6 threads ne change rien au texte) — la vérité d'un
décodeur est sa sortie déterministe, pas celle de l'autre plateforme :
- `e2e/golden/extract_w03.json` — golden **commune** : bornes au bit près
  (capture et bornes identiques sur les deux plateformes) ; verdict
  `windowBounds`.
- `e2e/golden/extract_w03.text.android.json` et
  `e2e/golden/extract_w03.text.ios-simulator.json` — golden **texte par
  plateforme** : le transcript exact que ce runtime produit,
  `transcriptText` compare au bit près contre celui de sa plateforme. Un
  iPhone physique aura sa propre golden le jour où on le branchera
  (suffixe dédié).
- `e2e/golden/extract_w03.truth.json` — **vérité terrain humaine** du
  podcast public (fenêtres corrigées à la main, alignées sur les bornes) :
  elle entre dans git, contrairement à l'audio clinique.

`scripts/E2e/PushGolden.ts` pousse les trois fichiers de la plateforme
(`e2e_reference_w03.json`, `.text.json`, `.truth.json` dans
`e2e-reference/`) ; le verdict cite les deux sha256 (golden commune +
texte de plateforme).

**Garde de qualité — `transcriptQuality`.** Nouvelle assertion : WER du
transcript contre la vérité humaine (normalisation
`tools/bench/text_normalization.py` portée en TS dans
`WordErrorRate` : minuscules, guillemets français supprimés, apostrophes
et traits d'union unifiés, ponctuation strippée, nombres arabes en
lettres françaises) **≤ 15 % par plateforme** ; le WER mesuré va dans
`metrics.jsonl` (`transcript_wer`). La golden ne fiche un runtime qu'à
sa propre sortie : c'est cette garde qui rapproche tous les décodeurs
des mots réellement prononcés.

**Régénérer une golden texte.** (1) lancer le scénario (a) sur la
plateforme avec un stamp à jour (`c54e94b` ou ultérieur — un verdict
trop ancien est refusé par `CheckBundleStamp`) ; (2) extraire les textes
par fenêtre du `transcriptFull` du verdict ; (3) les écrire dans
`e2e/golden/extract_w03.text.<plateforme>.json` (schéma
`{windows: [{window, text}]}`, fenêtres numérotées de 1) ; (4) relancer
(a) : `transcriptText` doit repasser au bit près. Ne régénérer qu'après
un changement voulu du runtime ASR (modèle, export, patch) — jamais pour
faire passer un run instable : deux runs consécutifs identiques d'abord.

## 1. Faux micro natif (secure-recorder)

**Ce qui change.** Une classe isomorphe Kotlin + Swift (`SyntheticMicrophone`)
dans le module `secure-recorder` : lit le WAV poussé sur l'appareil
(`files/e2e/…` via `adb push`, jamais dans le bundle) et pousse ses
échantillons dans la même callback de capture que le micro, vers le même
`EncryptionStream` → `.dat` au format identique. Deux cadences : temps réel et
accélérée (facteur entier, par ex. ×10).

**Sélection sans code de prod.** Le choix se fait **côté natif** : les
fonctions du module `installSyntheticMicrophone(wavPath, playbackSpeed)` (et
`uninstallSyntheticMicrophone()`), refusées par le protocole sur une app non
debuggable. La carte DevConsole les appelle **avant** `EncounterRecorder.start()`
et remet à zéro **après** (au `finally`). Aucune branche dans `EncounterRecorder`, aucun
appel dans le chemin JS de production : les prochains `start()` natifs lisent
le fichier au lieu du micro, tout le reste
(Session, chunks, chiffrement) est inchangé. Invariant oracle : la cadence ne
change pas les octets poussés → ni le chunking déchiffré, ni le VAD, ni les
tokens.

**Sécurité (bloquant).** Le code d'émulation vit dans un dossier dédié
(`synthetic/` sur les deux plateformes) mais **shippe compilé** ; la garantie
est un **double gate d'exécution** : les fonctions du module refusent si l'app
n'est pas debuggable (`FLAG_DEBUGGABLE`, pas `BuildConfig.DEBUG` — non fiable
pour une librairie), et l'installateur revérifie le même flag, donc un appel
natif direct tombe sur le second verrou. Preuve versionnée : `pnpm
proof:android` lance les tests unitaires **du variant release**, qui exercent
les deux refus. iOS reste strippé (`#if DEBUG`) : rien dans le binaire, la
preuve `nm` de la phase mesures reste valable.

**Tests.** Suite native du module : le faux micro alimente
l'`EncryptionStream` → le `.dat` re-déchiffré séquentiellement restitue
exactement les échantillons du WAV (un test Kotlin, un test Swift — lancer via
`pnpm heavy`). Côté TS, un mock du module dans jest (le chemin TS ne connaît
que l'interface `SecureRecorder`).

**Fini quand.** Un enregistrement lancé par `EncounterRecorder.start()` avec
le faux micro produit un `.dat` dont la restitution est exacte ; la release
refuse le faux micro (double gate, prouvé par les tests du variant release) ;
`uninstallSyntheticMicrophone()` rend le micro réel.

## 2. Carte DevConsole « E2E pipeline » — scénarios et verdicts

**Ce qui change.** Une carte `E2eScenarioCard` (ViewModel `E2eScenarioState`, exécution `ScenarioRunner`) dans `src/DevConsole/` (boundary
existante : rien hors `src/DevConsole` n'importe le dev, entrée unique
`app/(dev)/dev-console.tsx`). Un bouton par scénario ; chaque scénario est une
orchestration TS qui pilote le chemin réel — `installSyntheticMicrophone` puis
`EncounterRecorder.start/stop`, `PipelineLifecycle`, le catalogue de modèles —
et écrit dans `files/e2e/<run-id>/` : `metrics.jsonl` (bench-metrics-v1) +
`verdict.json` (assertions machine, lus par les scripts e2e). La fin se
détecte par `lifecycle.whenIdle()` — jamais par sondage.

- **(a)** Séance complète sur l'extrait, accéléré ×10 : verdict = 3 fenêtres,
  0 diff tokens, statuts accueil (`HomeState`) et fiche (`EncounterProcessingStatus`
  « transcrite ») corrects.
- **(b)** Temps réel : la séance 1 démarre accélérée (le drain tourne vite),
  la séance 2 démarre **pendant le drain** en temps réel →
  `pauseForRecording()` ; fin de séance → `wake` → reprise au curseur ;
  verdict = indexes de fenêtres uniques (aucun doublon), tokens identiques.
- **(c)** Kill pendant le traitement : `open com.tiroscribe.app --relaunch`
  en plein drain ; **le relancement retombe sur l'écran de déverrouillage —
  le `.ad` redéverrouille avec le secret** ; reprise par les
  curseurs ; verdict = transcript identique au run de référence (a).
- **(d)** Modèle absent : la carte déplace le `.pte` → le loader signale
  l'indisponibilité → `WaitReason.ModelUnavailable` (chemin déjà
  implémenté : attente sans consommer de retry) ; verdict = 0 `Failed`,
  `nbRetries` inchangé. **La restauration du `.pte` se fait dans un `finally`**
  même si le scénario échoue — **un test jest le prouve** (le scénario en
  échec simulé laisse le fichier en place). Restauration → drain jusqu'à Idle.
- **(e)** État du téléphone simulé — voir §3 pour l'injection. Thermique
  Severe → attente de cooling puis reprise ; batterie sous seuil → attente
  chargeur ; branchement → reprise.

**Durées estimées sur l'émulateur Pixel 8** (à confirmer au premier run ;
RTF émulateur observé 0,28–0,72 sur les benchs) :
(a) ~2–4 min ; (b) ~3–6 min ; (c) ~4–7 min ; (d) ~3–5 min ; (e) ~4–7 min.
Le podcast complet est réservé aux mesures Pixel (§4) : ~20–25 min.

**Tests jest.** La logique de verdict est du code public comme un autre :
comptage de fenêtres, unicités d'index, diff de tokens contre la référence
sont des méthodes de classes dédiées (comparées à des fixtures JSON
miniatures), testées unitairement en jest — pas seulement exercées par les
scénarios.

**Fini quand.** Les 5 verdicts sont verts sur l'émulateur ; `metrics.jsonl` +
`verdict.json` produits pour chaque run ; les tests jest de la logique de
verdict sont verts.

## 3. Scénario (e) — l'injection du DeviceStateReader de dev

**Le problème.** Le budget reçoit `SystemDeviceStateReader` du conteneur au
boot, bien avant la DevConsole, et le tient en `readonly`. Le conteneur cache
les instances ; `register(key, factory)` écrase la factory **et** purge
l'instance en cache — mais ne touche pas les singletons déjà construits qui
tiennent le lecteur.

**Le mécanisme (tout dans `src/DevConsole`, zéro trace en prod).** Un helper
de la carte, `installFakeDeviceState()` :
1. `lifecycle.stop()` — plus aucun drain, plus de lecture d'état en vol.
2. `Container.register(SystemDeviceStateReader, () => fakeFactory())` — le
   fake enveloppe un vrai `SystemDeviceStateReader` (construit à la main, même
   pattern que les tests) et ne simule que les axes demandés (thermique,
   batterie, chargeur) ; le reste délègue au réel.
3. Reconstruction de la chaîne qui tient le lecteur — **sans dupliquer les
   factories** : `Container.renew(ComputeBudget)` → `renew(PipelineWorker)` →
   `renew(PipelineLifecycle)` → `renew(HomeState)` (et `EncounterRecorder`).
   Chaque `renew` purge le cache de la clé et re-résout avec **la factory en
   place** (celle du fichier de la classe) : le nouveau budget se construit
   avec le fake, le nouveau lifecycle avec le nouveau budget, etc.
4. Relance : `lifecycle.start()` sur le lifecycle reconstruit.
À la fin du scénario, `restoreRealDeviceState()` refait 2–4 avec la factory
du réel et redémarre — dans un `finally`, comme (d).

**La ligne de socle (déclarée, cf. demande de F.).** Une seule addition :
`Container.renew(key)` (~4 lignes, additive, sans branche dev) — purge le
cache de la clé et re-résout avec la factory enregistrée. C'est la seule chose
que le lot ajoute au socle ; tout le reste (budget, worker, lifecycle, boot,
états) est inchangé. Le fichier du fake vit dans `DevConsole/` : absent du
bundle release (vérification du bundle, même exigence que la preuve de build
natif).

**Tests.** Jest : le helper reconstruit la chaîne et le budget résout le fake ;
la restauration rend le réel ; les transitions d'attente/reprise sont déjà
couvertes par `PipelineLifecycle.test.ts` (ManualClock).

## 4. Mesures — bench-metrics-v1 (Pixel, podcast complet)

Un `JsFreezeProbe` (TS, DevConsole) : heartbeat périodique sur le fil JS,
drift mesuré entre la période attendue et l'écart réel, distribution émise en
médiane et p95 pendant les phases de traitement. Le run de mesure émet :
`rtf` global et par fenêtre, durées par phase (`PipelineTimings` :
decrypt/convert/vad/cut/asr), `js_freeze_p50_ms`, `js_freeze_p95_ms`.
`VmHWM` + threads viennent de l'hôte (`pnpm dev mem`), pas de l'app — comme
les benchs T1. Protocole Pixel : processus frais, batterie < 30 °C
(`pnpm dev cool`). Les chiffres émulateur restent étiquetés « logique », non
comparables aux benchs device. C'est la donnée qui tranchera l'urgence du
worklet.

**Fini quand.** Un run Pixel émet un `metrics.jsonl` complet, requêtable en
DuckDB avec les recettes existantes.

## 5. Automatisation e2e (agent-device)

**Prérequis de chaque série de runs : l'APK installé correspond au HEAD.**
Un APK daté d'avant un bump de dépendance (ex. un module expo autolinké
ajouté) ou d'avant un renommage natif fait échouer le boot JS sans lien avec
les scénarios. Vérification la plus simple : rebuild incrémental systématique
avant la série — `pnpm heavy android-debug-build 40 android/gradlew -p android
:app:assembleDebug --console=plain` (quelques secondes quand tout est à jour,
l'incrémental prouve l'égalité avec le HEAD) puis `adb install -r` (les données
et les fixtures de `files/` sont conservées). Un diagnostic de premier recours :
si le boot JS crashe avec « Cannot find native module 'X' », l'APK est périmé
vs `package.json` — c'est le signe du même écart.

**Obstacles rencontrés sur l'émulateur (21/11), à vérifier avant chaque série :**

- **Play Store désactivé** (`adb shell pm disable-user --user 0 com.android.vending`) : une
  mise à jour WebView du Play Store a tué l'app en plein drain. Réversible :
  `pm enable com.android.vending`.
- **Chargeur virtuel branché** (`adb shell dumpsys battery set ac 1` +
  `dumpsys battery set status 2`) : le budget ne traite qu'en charge.
- **Whisper installé via le catalogue** (`files/artifacts/asr-whisper-large-v3-turbo-int8/`) :
  le pipeline ne lit plus les fixtures poussées à la main dans `files/` (mécanisme retiré) —
  l'absence est un `WAITING ModelUnavailable` et l'onboarding télécharge depuis HF ; plus de
  fichiers tokenizer à pousser avant une série.
- **Mémoire disponible ≥ 1,6 Go** avant un run : le seuil ASR
  (`AsrStep.ESTIMATED_RAM_BYTES`) refuse le budget si `MemAvailable` est plus bas
  (`adb shell cat /proc/meminfo | grep MemAvailable`). L'app accumule ~1,2 Go :
  force-stop avant la série, et le premier chargement ASR met le modèle en cache.
- **`proof:bundle` jamais enveloppé dans `pnpm heavy`** : le script appelle déjà
  `HeavyTask` en interne ; une seconde enveloppe deadlock sur son propre lock
  (`$TMPDIR/tiro-heavy.lock`) — le processus externe attend une libération que
  le processus interne (le même) ne fera jamais. Lancer `pnpm proof:bundle`
  directement.
- **Déverrouillage** : `fill` du champ puis `keyboard enter`
  (`onSubmitEditing` fait le submit) — un `back` pendant la fermeture du
  clavier retombe sur Espace et souille le champ (`Cipher.final failed`).
- **Session/claim agent-device orphelin** : chaque `replay`/`test` démarre un
  daemon détaché (state-dir aléatoire sous `$TMPDIR`, nommé dans le log
  d'erreur). Un replay qui échoue en tenant le claim laisse session + claim
  dans CE daemon — les commandes par défaut parlent à `~/.agent-device` et ne
  le voient pas. Récupération : `agent-device --state-dir <dir-de-l'erreur>
  close --session tiro-e2e` ; si l'owner est mort : `device status --stale`
  puis `device release --stale --platform android --serial emulator-5554`.

**Régénération de la golden reference** (`files/e2e-reference/e2e_reference_w03.json`)
: elle fige la SORTIE DEVICE du run `0aa5e34c` (bornes + textes, l'oracle de (a)
est l'égalité stricte avec elle). On ne la remplace QUE après les trois gardes
suivantes, dans l'ordre — un changement de modèle, de mel ou de policy en
nécessite une :
1. **Décodage Mac aux bornes device** : `tools/bench/generate_mac_reference_v3.py`
   (fenêtres forcées aux bornes de la nouvelle sortie device, même `.pte`) →
   diff token par token ≤ 1 % des tokens, et uniquement en zone de faible
   confiance (bascule argmax par arrondi float mel torch-Mac vs mel natif).
2. **Garde plancher WER vs Mac** (`fixtures-local/wer_podcast.py`, référence
   humaine normalisée) ≤ 10 % sur l'extrait.
3. **Déterminisme device** : deux runs consécutifs à l'identique au bit.
Si une des trois gardes tient : rapporter le chiffre, remplacer le JSON sur
l'émulateur (`adb push` vers `/data/local/tmp` puis
`run-as com.tiroscribe.app cp` dans `files/e2e-reference/`) et relancer (a)
(l'oracle strict doit être vert).

Les sources Python de la référence sont versionnées :
`tools/bench/generate_mac_reference_v3.py`, `tools/fixtures/podcast_source_windows_v3.py`,
`tools/export/whisper_decode.py`, `tools/bench/text_normalization.py`
(commit `2635fd23`). Les `.pyc` de `fixtures-local/` sont des artefacts
compilés, pas la source de vérité.

Les scripts e2e vivent dans `e2e/flows/*.ad` (un fichier par scénario) et se
rejouent via `pnpm e2e` (suite complète) ou `pnpm e2e:one e2e/flows/<x>.ad`
(un scénario), pilotés par agent-device (session unique `tiro-e2e`, device
épinglé par `agent-device.json`). Le secret ne vit jamais dans un `.ad` : les
scripts référencent `${UNLOCK_SECRET}` et la valeur est injectée par
l'environnement (`AD_VAR_UNLOCK_SECRET`, sourcée de `.agents/secrets.env` par
le script npm, jamais affichée). Scénario (c) : relance par `--relaunch`,
redéverrouillage par le secret, verdict lu par `wait text "<id> — PASS"`.
Le Pixel sert aux runs de mesure (pilotés), l'émulateur aux e2e de logique
rejouables.

**Atteint (22/11/2026).** Les 6 scénarios (a)–(e) se rejouent verts avec
agent-device : suite complète `pnpm e2e` 6/6 en 572,6 s, deux replays verts
consécutifs par scénario (commits `5ceaac18`, `068d6f6e`, `96df30cd`,
`1b9124df`, `56a1c44a`, `48275723`).

## Ordre des commits

1. Faux micro natif + suites natives + preuve de refus release.
2. `Container.renew` (la seule addition au socle) + carte E2E + scénarios
   (a)–(e) + `FakeDeviceStateReader` + verdicts + leurs tests jest.
3. Mesures (`JsFreezeProbe` + métriques du scénario a).
4. e2e agent-device (scripts `e2e/flows/*.ad`) — l'oracle est vérifié au
   premier run de (a) : comptage et identité des fenêtres avant toute
   comparaison de tokens.
