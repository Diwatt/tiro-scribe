# Comparaison export amont (optimum-executorch / SWM) vs export maison

> **ARBITRAGE CLOS 17/11 : pas d'adoption de l'amont, pas de 8da4w. WER amont
> 45–57 % non fiable (harnais suspect), ne pas citer.** Raison durable : le
> cache d'attention croisée d'Optimum n'est activé que sur CUDA, et ses ops
> n'ont pas de noyau CPU dans ExecuTorch.

Rapport de la journée de comparaison demandée avant tout arbitrage. Tout a été
mesuré sur le Mac (pnpm heavy), le même harnais et les mêmes 27 fenêtres v3
que la référence `fixtures-local/mac_reference_v3.json`. Convention :
[VÉRIFIÉ] = mesuré ici ; [DÉDUIT] = calculé à partir du code ou des mesures ;
[NON VÉRIFIÉ] = pas testé.

## 1. Ce qui existe en amont

### optimum-executorch (HF) [VÉRIFIÉ]

`optimum-cli export executorch --task automatic-speech-recognition --recipe xnnpack`
produit un `.pte` unique, trois méthodes utiles : `encoder`, `text_decoder`,
`sampler`. Le chemin ASR est `Seq2SeqLMExportableModule`
(`optimum/exporters/executorch/integrations.py`), le Whisper passe par
`AutoModelForSpeechSeq2Seq`.

Contrat exact, vérifié sur notre export (script `method_names` du harnais) :

| Méthode | Entrées | Sortie |
|---|---|---|
| `encoder` | log-mel fp32 `[1, 128, 3000]` | encodings `[1, 1500, 1280]` |
| `text_decoder` | token i64 `[1,1]`, **encodings fp32 `[1,1500,1280]`**, cache_position i64 `[1]` | logits fp32 `[1,1,51866]` |
| `sampler` | logits | argmax (inutilisable : notre politique doit s'intercaler) |

Le cache self-attention est un `StaticCache` dans le programme (256 slots dans
notre export, via `max_seq_len`). Le cache cross-attention existe aussi en
buffers, mais la logique « remplir une seule fois » a été abandonnée en amont
(code commenté, `cross_attention_cache_initialized`) : **les encodings sont
repassés en entrée à chaque pas, et le cross-attention est recalculé à chaque
pas**. Le runtime HF fait la même chose
(`modeling.py`, `ExecuTorchModelForSpeechSeq2Seq.forward`).

Le calcul du log-mel est **hors du graphe** (WhisperProcessor côté hôte) —
contrairement au nôtre (waveform → mel dans `encode`).

Flags de quantization (`--qlinear`, `--qembedding`) : via l'API Python
(`main_export`), le CLI actuel ne les transmet pas (`__main__.py`, `main()`
les ignore). Recettes torchao : `8da8w` = int8 poids PerAxis(0) ;
`8da4w` = int4 poids PerGroup(32), algorithme `hqq_scale_only`.

### SWM `executorch-export-recipes` (mainteneurs de RNE) [VÉRIFIÉ]

Implémentation OpenAI whisper re-emballée (`_custom_whisper`), méthodes
`encode` (waveform + preprocessor dans le graphe) et `decode` (token,
position, **encodings `[1,1500,n_audio_state]` à chaque pas**). Cache KV
self-attention par couche en buffers de **128 positions max** (cap de
génération à 128 tokens/fenêtre). Quantization par défaut `8da4w-g64`
symétrique — c'est cette recette (`quantize_` avant export, sans
`unwrap_tensor_subclass`, `aten.linear` entier + `AddmmToLinearTransform`)
que notre `export_turbo_pte_v2.py` suit déjà pour les variantes `-v2`.

**Pas de turbo** : `model.json` ne couvre que tiny/base/small (± .en).

## 2. Mesures (Mac, harnais complet, 27 fenêtres) [VÉRIFIÉ]

Environnement reproductible : venv `tools/.venv-optimum` superposé à
`tools/.venv`, stack amont exacte (`install_dev.py`) : torch 2.12.0,
executorch 1.3.1, torchao 0.17.0, transformers 5.0.0rc1. Scripts :
`.tmp-bench/optimum_export_turbo.py`, `.tmp-bench/optimum_harness.py`,
`.tmp-bench/optimum_score_text.py`. Notre executorch 1.4.1 refusait l'export
(torch 2.14 refuse la mutation de l'attribut `cumulative_length` du
StaticCache : leur stack testée est torch 2.12/executorch 1.3.1).

| | **Amont fp32** | **Amont 8da4w** | **Notre paire 8da8w-v2** |
|---|---|---|---|
| Taille | 3 340 Mo | 933 Mo | 1 105 Mo (664 + 441) |
| Pas de décodage (médiane) | 217,1 ms | 221,1 ms | **10,9 ms** |
| Encode (médiane) | 2,37 s | 2,78 s | **1,13 s** (mel dans le graphe) |
| Tokens identiques à la référence | 0/27 | 0/27 | — (la référence) |
| WER texte vs référence (w01 exclue) | **44,6 %** | **56,9 %** | 2,77 % (device) |

Contexte device : notre pas coûte 66,4 ms sur Pixel, RTF 0,93. Rapport
Mac→Pixel ≈ ×6 observé sur notre graphe ; appliqué aux 220 ms amont,
[DÉDUIT] ≈ 1,1–1,3 s par token sur le Pixel, soit RTF ≈ 6–7 par fenêtre.

### Pourquoi le pas amont coûte ~20× le nôtre [DÉDUIT, cohérent aux mesures]

Le contrat repasse les encodings à chaque pas → cross-attention recalculée à
chaque pas : 4 couches × 2 projections × `[1500,1280]×[1280,1280]` ≈
**39,3 GFLOP par token**, soit ~95 % du pas (220 ms ≈ 39 GFLOP à ~180
GFLOP/s). Notre `fill_cross_kv` fait ce travail **une fois par fenêtre**,
sans copie (buffer dans le programme). L'int4 n'y change rien : le coût est
structurel (220 ms en fp32 comme en 8da4w), et s'y ajouterait sur device la
copie de 7,7 Mo (1500×1280×4) par token via RNE.

### Divergences de tokens [VÉRIFIÉ mais à lire correctement]

0/27 fenêtres identiques et WER 45–57 % ne veulent pas dire « le modèle amont
est mauvais en absolu » : la référence est notre export **8da8w**, donc la
comparaison mélange recette de quantization + numériques différents. Mais ça
veut dire une chose décisive : **adopter l'amont invaliderait toute notre
base de validation** (seuils de garde de boucle calibrés sur 8da8w, w16,
confiances, parity teacher-forcing) et obligerait à re-refonder le WER sur la
référence continue. Une parité token-à-token comme celle qu'on a atteinte en
option C (0 différence, RTF 0,93) est inatteignable de ce côté-là.

## 3. Verdict par branche

### Adopter l'amont comme base (politique en couche fine TS) — NON

1. **Performance structurelle** : ~20× par pas, cross-attention recalculée
   par token, + 7,7 Mo copiés par token sur device (RNE), + log-mel à
   réimplémenter hors graphe (JS ou natif) pour feed `encoder`.
2. **Perte des acquis** : politique dans le graphe (option C, validée 27/27,
   RTF 0,93) à défaire ; le pas repasserait par les logits → JS (206 Ko par
   pas) + politique TS (~23 ms) — sans importance devant 220 ms, mais c'est
   du pur recul.
3. **Validation à refaire entièrement** (WER, gardes, confiances).
4. **Deuxième chaîne d'outils** : leur stack testée (torch 2.12 /
   executorch 1.3.1) diverge de notre runtime device (1.4.1) ; le CLI ne
   transmet même pas les flags de quantization.

### Garder le nôtre en reprenant leurs recettes — OUI, et déjà commencé

- Notre échec int4 historique venait de la recette v1 (`quantize_` après
  export + `unwrap_tensor_subclass` + PerAxis) : les ops torchao affine
  passaient le check mais tournaient faux au runtime. [VÉRIFIÉ dans
  `export_turbo_pte_v2.py`]
- La recette **`8da4w-v2` est déjà écrite chez nous** (alignée SWM :
  `quantize_` sur le module source, PerGroup(32) symétrique,
  `AddmmToLinearTransform`) et validée par cosine eager fp32 — elle n'a
  jamais été produite ni benchée. C'est le seul actionable retenu de
  l'amont : **exporter la paire 8da4w-v2, valider 27 fenêtres + bench
  device**, puis arbitrer 8da8w vs 8da4w sur (WER, taille, latence).
  Gain attendu : taille du state ~441 Mo → ~250 Mo, pas plus rapide sur le
  pas (dominé par le délégué XNNPACK), décision par le WER.
- Rien d'autre à reprendre : `AddmmToLinearTransform`, gestion du
  `aten.linear`, `MemoryPlanningPass`, `extract_delegate_segments` sont
  déjà dans notre export.

## 4. Justification des divergences restantes (notre export vs amont)

| Divergence | Raison |
|---|---|
| `fill_cross_kv` une fois vs encodings par pas | ×20 sur le pas ; pas de copie 7,7 Mo/token ; reset inter-fenêtres explicite (masques write/active) |
| Mel dans le graphe vs hors graphe | contrat device trivial (480 000 floats) ; pas de pipeline mel JS/natif à maintenir |
| Politique dans le graphe (`decode_step_policy`) vs logits→JS | pas de copie des scores, confiance exacte, 149,9 → 66,4 ms par pas mesurés |
| Langue imposée `[SOT, fr, transcribe]` | contrat produit (AsrTranscriptionOptions), pas de détection |
| Cap 225 tokens vs 128 (SWM) | fenêtres denses ; SWM serait tronquant |
| Masques write/active explicites vs causal implicite | purge garantie entre fenêtres (test de non-régression dédié) |

## 5. Reste à faire si arbitrage « garder le nôtre »

1. Export paire `8da4w-v2` (garde 40 %), validation Mac 27 fenêtres
   (cosine + harnais existant), bench Pixel protocole thermique.
2. Bascule du bench teacher-forcing sur `decode_step_policy`, puis
   suppression de `NextTokenRules`, `ForbiddenTokens`, `NextTokenScores`,
   `AllowedTokenRanges` (go déjà donné sur le principe, exécution en attente).
3. Décision 8da8w vs 8da4w selon WER de la référence continue.
