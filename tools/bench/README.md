# tools/bench — mesures et vérité terrain

Scripts de mesure : référence Mac (vérité terrain des validations), scorer des
runs device, profil par opération, fixture teacher-forcing.

## Contenu

| Fichier | Rôle |
|---|---|
| `generate_mac_reference_v3.py` | Génère `fixtures-local/mac_reference_v3.json` : décodage des 27 fenêtres v3 avec les processeurs de référence (ordre a′) — tokens, confiances, segments, gardes. |
| `score_free_decode_v3.py` | Scorer d'un run device : WER et concordance device vs Mac par fenêtre (w01 exclue de l'agrégat — voix sur le jingle). Émet aussi `bench-metrics-v1`. |
| `compare_tensors.py` | Comparaison numérique de dumps `.npy` (cosinus, écart max @index, non-finis, moyenne) — émet aussi `bench-metrics-v1` avec `--out`. |
| `analyze_etdump.py` | Profil par opération depuis un ETDump (mesure B, coût par instance d'op). |
| `gen_device_teacher_forcing.py` | Génère la fixture teacher-forcing du bench 3.4 (mesure du pas natif, tokens imposés). |
| `text_normalization.py` | Normalisation de texte partagée du scorer (`TextNormalization`). |
| `word_error_rate.py` | Distance d'édition et WER partagés par les scorers (`WordErrorRate`, `EditCounts`). |
| `bench_metrics.py` | Écriture des événements `bench-metrics-v1` (`metrics.jsonl`, `BenchMetrics`). |
| `mac_reference.py` | Lecture de la référence Mac (`mac_reference_v3.json`) : fenêtres et fenêtre exclue (`MacReferenceReader`). |
| `validate_parakeet_ultra_pte.py` | Harnais de parité du bundle Parakeet-ultra int8 : SHA-256, cosinus encodeur int8 vs fp32, WER `legacy20` et `extract_w03`. |

## Environnement

Python 3.12, dépendances figées dans `tools/requirements.txt` (venv git-ignoré) :

```sh
python3.12 -m venv tools/.venv
tools/.venv/bin/pip install -r tools/requirements.txt
```

## Commandes (depuis la racine du dépôt, via `pnpm heavy`)

```sh
# régénérer la référence Mac (27 fenêtres)
pnpm heavy mac-reference 40 tools/.venv/bin/python \
  tools/bench/generate_mac_reference_v3.py

# scorer un run device (archive tirée du téléphone)
tools/.venv/bin/python tools/bench/score_free_decode_v3.py <archive.json>

# profil par opération (ETDump)
tools/.venv/bin/python tools/bench/analyze_etdump.py <etdump.ET>

# comparer des dumps de tenseurs (captures P1, références…)
tools/.venv/bin/python tools/bench/compare_tensors.py <reference.npy> <candidat.npy> [...] [--out metrics.jsonl]

# valider le bundle Parakeet-ultra int8 (écrit fixtures-local/parakeet-ultra-int8/validation.json)
pnpm heavy validate-parakeet-ultra 40 tools/.venv/bin/python \
  tools/bench/validate_parakeet_ultra_pte.py
```

## Artefacts (hors dépôt, dans `fixtures-local/`)

`mac_reference_v3.json`, `device_teacher_forcing.json`, les dumps ETDump et les
archives de runs device (`*_results.json`). Les runs bench standardisés vivent
dans `fixtures-local/bench/<run_id>/` : `meta.json` + `metrics.jsonl` + `*.npy`.

## Format mesures standard (bench-metrics-v1)

Toute mesure de bench est une ligne JSON d'un `metrics.jsonl` :

```json
{"run_id":"free-decode-x4-20261118T1258","metric":"segment_encode_ms","value":9280,"unit":"ms","labels":{"segment":1,"regime":"x4","threads":4}}
```

Un `meta.json` par run porte l'identité (device, date, MD5 des modèles,
protocole, thermie). Les tenseurs vont en `.npy` (lisible par numpy). Les
producteurs : cartes DevConsole (`BenchMetricsWriter`), scorer,
`compare_tensors.py --out`. Comparer deux runs = une requête, jamais un script :

```sh
tools/.venv/bin/python -c "import duckdb; duckdb.sql('''…''').show()"
```

### Recettes

```sql
-- A vs B : ratios par métrique et par segment (ajuster les LIKE au run_id)
WITH m AS (SELECT * FROM read_json_auto('fixtures-local/bench/<dir>/metrics.jsonl')),
     a AS (SELECT * FROM m WHERE run_id LIKE '%-x4-%'),
     b AS (SELECT * FROM m WHERE run_id LIKE '%-x2-%')
SELECT a.metric, a.labels.segment AS s, a.value AS a, b.value AS b,
       round(b.value / a.value, 3) AS ratio_b_sur_a
FROM a JOIN b ON a.metric = b.metric AND a.labels.segment = b.labels.segment
ORDER BY s, a.metric;

-- métriques tenseurs (sortie de compare_tensors.py --out)
SELECT run_id, metric, value, labels.cand
FROM read_json_auto('fixtures-local/bench/<dir>/tensor_*_metrics.jsonl')
WHERE metric = 'tensor_cosine';

-- série temporelle (VmRSS, thermie — quand le doctor émettra le standard)
SELECT labels.phase, metric, value
FROM read_json_auto('fixtures-local/bench/<dir>/metrics.jsonl')
WHERE metric LIKE 'rss%' OR metric LIKE 'thermal%';
```
