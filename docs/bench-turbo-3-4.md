# Bench 3.4 — Whisper turbo int8 sur Pixel 10a

> Procédure exacte pour lancer le bench device 3.4 : (A) timings bout en bout
> via l'app (RNE), (B) profil par op de l'encoder (ETDump). Variante :
> `turbo_encode_xnnpack_8da8w-v2.pte` (664 Mo) +
> `turbo_state_xnnpack_8da8w-v2.pte` (440 Mo). Préparé le 11/11/2026.

## Ce qu'il faut savoir avant de lancer

- **Parité multi-pas stricte (token-à-token vs HF) : non fiable, PAS un défaut
  du ré-export.** Le 11/11 : elle passait le matin et échouait le soir avec le
  même code et les mêmes `.pte`. Contrôle croisé : l'ancien state échoue
  **exactement pareil** que le ré-export no-kv (mêmes fenêtres, mêmes positions,
  mêmes paires de tokens divergents — des argmax serrés : 50726/50727 = deux
  timestamps adjacents, « t »/« tu », « , »/« je »). Cause exacte non prouvée
  (hypothèse : entrelacement de la sommation multi-threads XNNPACK, dont le pas
  médian varie de 13,6 à 10,2 ms selon la machine). Critère fiable = WER +
  textes (décision actée) : le ré-export no-kv produit **texte pour texte** les
  mêmes sorties que l'ancien state sur les 20 fenêtres, ts et nts
  (WER 13,6 % / 19,6 %).
- **Le « 46,2 % ts » du 11/11 au soir n'est pas un state dégradé** : les
  fichiers `ts_results/*_degraded-22h15.json` (ex-étiquette « kv-return ») sont
  des copies d'un décodage d'**avant la correction du chargement audio**
  (audio non normalisé → mel saturé), re-étiquetés par erreur. Records
  identiques 20/20 (timings compris) au run `timestamps.json` de 01:00
  (fp32 pré-fix). Aucun rapport avec les states ni avec la charge machine.
- **Contrat audio et mel** : l'entrée de `encode` est la waveform **float32
  dans [-1, 1]** — la conversion int16 → float32 (`/32768`) se fait en un seul
  endroit, le chargement (`sf.read(dtype='float32')` côté scripts). Le **mel
  128 bandes est calculé in-graph** dans le `.pte` encode (entrée = audio
  brut) : XNNPACK n'a pas d'FFT, donc seul ce front-end reste en op portable,
  tout le reste est délégué. Validé à l'export contre le feature extractor HF
  (assert < 1e-3 ; écart mesuré 1,19e-07). Le mel n'est PAS calculé côté JS —
  ça, c'était le chemin Parakeet (disqualifié).
- **Le décodage est forcé (teacher-forcing)** : la boucle ASR complète
  (logit processors, re-segmentation, tokenizer) n'est pas encore intégrée
  dans l'app (item « Intégration dans l'app », TODO M1). Le harnais rejoue les
  tokens de référence produits par la boucle de référence Mac
  (`fixtures-local/device_teacher_forcing.json`, régénérable avec
  `fixtures-local/gen_device_teacher_forcing.py`, cross-checkée contre
  `whisper_decode.py`). Le nombre d'appels encode / fill_cross_kv /
  decode_step est identique à un décodage libre, donc les timings sont
  représentatifs ; l'argmax de chaque pas est comparé au token de référence
  comme signal de cohérence device↔Mac.
- **Les deux modes sont mesurés** : `notimestamps` (2 878 pas) puis
  `timestamps` (3 731 pas, re-segmentation incluse — max 220 pas par fenêtre,
  la limite de cache 224 suffit).
- **L'écran gèle pendant un mode** (~5-8 min par mode) : tout tourne en
  synchrone sur le thread JS, conditions actuelles de l'app (le dispatch
  worklet reste le TODO P6). Ne pas toucher l'écran pendant le run (risque
  d'ANR).
- **Le pic mémoire et le nb de threads ne sont pas collectés par l'app** :
  ils sont lus via adb en fin de run (`VmHWM` et `Threads` de
  `/proc/<pid>/status`, cumulés au processus).
- **Coût parasite corrigé** : RNE copie systématiquement chaque sortie dans un
  placeholder JS (`std::memcpy` dans `cpp/core/model.cpp`). L'ancien state
  retournait `kv_cross` (~196 Mo copiés par fenêtre pour rien). Le state
  ré-exporté (11/11, 22:06) ne retourne **rien** : `fill_cross_kv` écrit le
  buffer interne et le harnais passe une liste de sorties vide. Le harnais
  **refuse** un `.pte` qui déclare encore une sortie tensorielle
  (`fill_cross_kv must return no tensor`).
- **Refroidissement intégré** : le harnais s'arrête **10 minutes** entre le
  mode notimestamps et le mode timestamps (écran vivant, statut « cooling
  down ») pour que le second mode démarre sur un SoC froid.

---

## Mesure A — bout en bout via l'app (RNE)

### A.1 Préparer le code (fait)

- Harnais DevConsole : `WhisperTurboRunner` +
  `WhisperTurboRunnerFactory` (`src/DevConsole/Benchmark/`),
  `WhisperTurboBenchmark` (`src/DevConsole/State/`),
  `WhisperTurboBenchCard` (onglet Benchmark). Construit sur le backend RNE de
  l'app (`ReactNativeExecuTorchBackend`), enrichi avec les métadonnées
  `backends` par méthode (`ExecuTorchProgram`).
- Rebuild de l'app nécessaire : `pnpm android:dev` (garde-fou mémoire, ≥ 40 %
  de RAM libre, une tâche lourde à la fois).

### A.2 Pousser les fichiers sur le device

Les fichiers passent par `/data/local/tmp` puis `run-as` (build debug
uniquement). **Le state doit être le ré-export sans kv** (440 042 728 octets,
11/11 22:06 — le harnais refuse l'ancien contrat) :

```bash
cd /Users/florian/www/tiro-scribe

# 1. Les programmes (1,1 Go au total — plusieurs minutes en USB)
adb push fixtures-local/turbo_encode_xnnpack_8da8w-v2.pte /data/local/tmp/
adb push fixtures-local/turbo_state_xnnpack_8da8w-v2.pte /data/local/tmp/

# 2. La fixture teacher-forcing + les 20 fenêtres
adb push fixtures-local/device_teacher_forcing.json /data/local/tmp/
for i in 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20; do
  adb push "fixtures-local/podcast_windows/source/window_$i.wav" /data/local/tmp/
done

# 3. Déplacer dans le files dir de l'app (visible par documentDirectory)
for f in turbo_encode_xnnpack_8da8w-v2.pte turbo_state_xnnpack_8da8w-v2.pte device_teacher_forcing.json; do
  adb shell run-as com.tiroscribe.app cp "/data/local/tmp/$f" files/
done
for i in 01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 17 18 19 20; do
  adb shell run-as com.tiroscribe.app cp "/data/local/tmp/window_$i.wav" files/
done

# 4. Vérifier
adb shell run-as com.tiroscribe.app ls -la files/ | grep -E "pte|teacher|window_01"
```

### A.3 Lancer le bench

1. Ouvrir l'app → DevConsole (route dev) → onglet **Benchmark** → carte
   **Whisper turbo bench (3.4 A: RNE timings, teacher-forced)** → **Run
   20-window bench**.
3. Ne pas toucher l'écran pendant un mode. La carte affiche l'état
   (`running notimestamps` → **« cooling down 10 min before timestamps »** →
   `running timestamps` → `done`) et les résultats à la fin. La pause de 10
   min entre les deux modes est gérée par le harnais : l'écran reste vivant,
   on peut vaquer.
4. Les logs détaillés partent sur logcat :
   `adb logcat -s ReactNativeJS:V | grep WhisperTurbo`.

### A.4 Collecter pic RSS et threads (avant et après le run)

⚠️ `run-as com.tiroscribe.app cat /proc/self/status` mesure le processus
`cat`, pas l'app — il affiche un VmHWM dérisoire. Lire le status du PID de
l'app, avec une lecture **baseline avant** le run pour soustraire ce qui
préexiste (l'app déjà ouverte, modèles chargés) :

```bash
# baseline avant le bench
adb shell run-as com.tiroscribe.app sh -c 'cat /proc/$(pidof com.tiroscribe.app)/status' \
  | grep -E "VmHWM|Threads"

# ... lancer le bench (A.3) ...

# juste après « done »
adb shell run-as com.tiroscribe.app sh -c 'cat /proc/$(pidof com.tiroscribe.app)/status' \
  | grep -E "VmHWM|Threads"
```

(`$()` est évalué par le shell du device, à l'intérieur du contexte run-as :
l'uid est celui de l'app, donc `/proc/<pid de l'app>` est lisible.)

`VmHWM` = pic RSS cumulé du processus depuis son démarrage, en kB. La valeur
utile est l'écart après − avant + les 1,1 Go de programmes. Alternative sans
run-as si root : `adb shell su -c 'cat /proc/$(pidof com.tiroscribe.app)/status'`.

### A.5 Résultats attendus (grille de lecture)

| Champ | Signification | Cible |
|---|---|---|
| `Load X ms` | chargement des 2 `.pte` | information (chargement à froid) |
| `forward: xnnpack` | délégation de l'encoder sur device | tout délégué sauf le front-end mel (in-graph) |
| RTF par mode | temps total / durée audio (600 s) | ≤ 0,5 |
| encode médian/p90 | par fenêtre (Mac : 1 216 ms) | — |
| fill médian/p90 | plus de copie parasite depuis le ré-export no-kv (Mac : 16,4 ms) | — |
| step médian/p90 | par token (Mac : 10,2 ms) | — |
| `argmax vs reference` | cohérence device↔Mac en int8 | élevé mais non 100 % : la référence Mac elle-même varie avec le scheduling (voir ci-dessus) ; un effondrement net (< ~90 %) = alerte |

Résultats à recopier dans `TODO.md` (item bench 3.4) + mémoire agentmemory.

---

## Mesure B — profil par op de l'encoder (ETDump)

RNE **ne permet pas** le profilage (un seul `console.log` par méthode, flag de
compilation sans ETDump). On utilise le `executor_runner` d'ExecuTorch compilé
pour Android avec les devtools, sur le même `.pte`.

### B.1 Ce qui est déjà préparé sur le Mac

- Dépôt : `/Users/florian/www/executorch` (tag `v1.4.1`, submodules
  xnnpack/flatbuffers/flatcc/gflags/eigen/json).
- Build : arm64-v8a, `ANDROID_PLATFORM=android-28`, `Release`,
  `EXECUTORCH_BUILD_XNNPACK=ON`, `EXECUTORCH_BUILD_DEVTOOLS=ON`,
  `EXECUTORCH_ENABLE_EVENT_TRACER=ON` (le flag v1.4.1 s'appelle **TRACER**,
  pas TRACING), kernels optimized + quantized. Binaire :
  `cmake-out-android/executor_runner`.
- Inputs bruts : `fixtures-local/device_runner_inputs/bench_waveform_f32.bin`
  (480 000 f32) + `bench_seek_i64.bin` (int64 0).
- Analyse : `fixtures-local/analyze_etdump.py` (lit le ETDump via
  `dev_tools` du dépôt, agrège par type d'op, isole `layer_norm`).

Si le build n'existe pas encore, le relancer (10-30 min) :

```bash
cd /Users/florian/www/executorch
export NDK=/Users/florian/Library/Android/sdk/ndk/27.1.12297006
cmake -B cmake-out-android -S . \
  -DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake \
  -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-28 \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_POLICY_VERSION_MINIMUM=3.5 \
  -DEXECUTORCH_BUILD_EXECUTOR_RUNNER=ON -DEXECUTORCH_BUILD_XNNPACK=ON \
  -DEXECUTORCH_BUILD_DEVTOOLS=ON -DEXECUTORCH_ENABLE_EVENT_TRACER=ON \
  -DEXECUTORCH_BUILD_KERNELS_OPTIMIZED=ON -DEXECUTORCH_BUILD_KERNELS_QUANTIZED=ON \
  -DEXECUTORCH_ENABLE_LOGGING=ON \
  -DPYTHON_EXECUTABLE=/Users/florian/www/tiro-scribe/fixtures-local/.venv/bin/python
cmake --build cmake-out-android --target executor_runner -j 6
```

### B.2 Pousser et lancer sur le Pixel 10a

```bash
cd /Users/florian/www/tiro-scribe
adb push /Users/florian/www/executorch/cmake-out-android/executor_runner /data/local/tmp/
adb push fixtures-local/turbo_encode_xnnpack_8da8w-v2.pte /data/local/tmp/
adb push fixtures-local/device_runner_inputs/bench_waveform_f32.bin /data/local/tmp/
adb push fixtures-local/device_runner_inputs/bench_seek_i64.bin /data/local/tmp/

adb shell chmod +x /data/local/tmp/executor_runner
adb shell "cd /data/local/tmp && ./executor_runner \
  --model_path=/data/local/tmp/turbo_encode_xnnpack_8da8w-v2.pte \
  --method_name=forward \
  --inputs=/data/local/tmp/bench_waveform_f32.bin,/data/local/tmp/bench_seek_i64.bin \
  --etdump_path=/data/local/tmp/encode_etdump"
```

Si le binaire se plaint d'une lib manquante (libc++_shared.so), pousser
aussi `cmake-out-android/lib/libc++_shared.so` et lancer avec
`LD_LIBRARY_PATH=/data/local/tmp`.

### B.3 Analyser

```bash
adb pull /data/local/tmp/encode_etdump fixtures-local/encode_etdump
fixtures-local/.venv/bin/python fixtures-local/analyze_etdump.py \
  fixtures-local/encode_etdump encode --out fixtures-local/encode_etdump_ops.csv
```

Grille de lecture : part des `native_layer_norm` / `aten_layer_norm` (65 dans
l'encoder fp32, ~65 dans le int8) et des ops de masque vs le bloc XNNPACK
agrégré. Objectif : chiffrer ce que gagne la fusion des LayerNorm (à intégrer
dans le front-end) ou un kernel quantized alternatif.

---

## Ordre recommandé

1. Rebuild app (`pnpm android:dev`) puis A.2 → A.5 (une session, ~25 min
   dont 10-15 min de run).
2. B.2 → B.3 si le binaire est prêt (5 min), sinon attendre le build.
3. Recopier les chiffres dans `TODO.md` + agentmemory, puis arbitrer :
   RTF ≤ 0,5 → jalon « Intégration dans l'app » ; sinon, la fusion
   front-end mel/LayerNorm selon le profil B est la première pave (le memcpy
   de fill_cross_kv a déjà été supprimé par le ré-export no-kv).
