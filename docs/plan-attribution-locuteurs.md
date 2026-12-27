# Attribution des locuteurs (J4) : bilan et passation

> **Écrit le 10/12/2026** pour passer le chantier à un nouvel agent.
> **À lire avant de toucher à J4.** Ensuite : `docs/archive/PILOT-2026-11-26.md` (méthode de travail, règles ; état général au 26/11, archive), `TODO.md` (M7 / J4), `docs/V1_ROADMAP.md`.
> **Statut :** l'arbitrage des locuteurs **par LLM est abandonné**. La piste retenue est un **modèle de segmentation acoustique** (détection des changements de locuteur et des chevauchements), combiné à CAM++. L'attribution CAM++ tourne déjà dans l'étape `speaker-attribution` du pipeline ; le modèle de
  segmentation acoustique, lui, n'est pas encore branché (mis à jour le 18/12/2026).

---

## 1. En une phrase

On a passé J4 à demander à un LLM de 2 milliards de paramètres de deviner, **à partir du texte**, qui parle. C'était la mauvaise famille d'outil. La question « où la voix change-t-elle ? » est un problème de **classification sur l'audio**, et il existe pour ça des modèles spécialisés de quelques Mo : la **segmentation de locuteurs** (pyannote `segmentation-3.0`).

---

## 2. Le problème de départ

La chaîne actuelle de l'app :

1. Whisper transcrit et découpe en **tours** (phrases, avec des horodatages) ;
2. **CAM++** (`speaker-campp@1.0.0`) calcule une empreinte vocale de 512 nombres **par tour** ;
3. l'empreinte est comparée au profil du thérapeute (biocode) ou regroupée (VoiceSplitter, Ward sur 2 voix) → étiquette `therapist` ou `patient`.

**Le défaut de fond :** les frontières viennent de l'**ASR**, qui coupe là où il fait une phrase, et pas là où quelqu'un d'autre prend la parole. Quand un tour contient deux voix, l'empreinte CAM++ est un mélange des deux. Exemple : le tour 4 du podcast, « On se tutoie, on se vouvoie ? », a un `speakerPurity` de 0,604.

CAM++ **reconnaît une voix**. Il **ne sait pas où couper**. Il lui manque l'étape « monteur ».

| | segmentation-3.0 (pyannote) | CAM++ |
|---|---|---|
| Question | Qui parle **à cet instant** ? Deux voix en même temps ? | **Qui** est cette voix ? |
| Entrée | Une fenêtre de 10 s, quel qu'en soit le contenu | Un morceau supposé d'**une seule** voix |
| Sortie | Environ toutes les 17 ms, 7 classes : personne, 1, 2, 3, 1+2, 1+3, 2+3 | Un vecteur de 512 nombres |
| Portée | Locale : son « locuteur 1 » ne vaut que dans sa fenêtre | Globale : comparaison sur toute la séance |
| Taille | 1,47 M de paramètres, 5,9 Mo | 29 Mo en ONNX |

La diarisation pyannote standard enchaîne trois étapes : **segmentation, puis empreinte, puis regroupement**. Chez nous, il manque la première.

---

## 3. Ce qu'on a essayé avec les LLM, et pourquoi ça ne pouvait pas marcher

### 3.1 Les essais

**Modèles :** Gemma 4 E2B (int4, la cible téléphone) et Qwen 3 1.7B (pour comparer).

| Essai | Résultat |
|---|---|
| Pixel 10a, prompts v3 à v6 (fenêtres de 12 tours au plus, 7 règles, JSON, tours masqués par « ? », coupure par numéro de mot) | 0 à 2 corrections sur 8, des faux flips, 73 à 606 s par séance |
| Banc Mac : un tour cible par appel, réponse « therapist / patient » (open, binaire, a priori, few-shot, consensus, pensée activée) | Plafond 4 à 6 sur 8, au prix de 4 à 8 faux flips |
| Test « oracle » (vraies étiquettes fournies autour du tour) | 2 sur 8 (Qwen), 4 sur 8 (Gemma) |
| « A et B sont-ils dits par la même personne ? » sur la jonction seule (fin de A, début de B, environ 60 tokens), probabilité oui/non lue directement | AUC 0,50 à 0,56 |
| Continuation : vraisemblance de B après A, collé (`A B`) contre en dialogue (`— A\n— B`) | AUC 0,43 (Gemma) et 0,51 (Qwen) |

**Symptômes :**
- biais massif vers une classe (Gemma répond « patient » 26 à 28 fois sur 28) ;
- abstention dès qu'on lui laisse une porte de sortie ;
- bruit dès qu'on le force à répondre (copie de l'exemple, motifs positionnels) ;
- la pensée (thinking) aggrave les résultats.

### 3.2 Pourquoi

- **La doc Gemma 4 le dit.** Les usages prévus d'E2B sont la génération de texte, le chat, le résumé, la transcription et la traduction audio. Rien sur la classification, ni sur l'identification ou la diarisation des locuteurs. Le modèle fait 21,9 % sur BigBench Extra Hard, et la fiche prévient que « open-ended or highly complex tasks might be challenging ».
- **L'information n'est souvent pas dans le texte.** À qui appartient « Oui. » ? Même un humain ne peut pas toujours le dire.
- **La première version du prompt était beaucoup trop ambitieuse** pour un modèle de 2 milliards de paramètres : règles, JSON, plusieurs tours, coupures par numéro de mot, question de **rôle** global au lieu d'une question locale.

### 3.3 Décision

**Le LLM est clos pour l'attribution des locuteurs. Plus aucune itération sur ce sujet.**

Le socle LLM reste utile pour **J6, le résumé de séance**, qui est l'usage prévu de Gemma 4 E2B. On garde : `LlmRunner` (fix `runner.reset()`), `LlmChatTemplate`, l'intégration Throttle / `ModelCache`, et `scripts/LlmBench/` comme harnais.

**Reste à faire pour J6 (demandé, pas encore rapporté) :** vérifier la conformité à la doc Gemma 4.
- Afficher un prompt final rendu sur l'appareil et le comparer au format documenté : `<|turn>system|user|model … <turn|>`, et `<|think|>` en tête du prompt système seulement si on veut la pensée.
- Comparer l'échantillonnage de `LlmRunner` à la recommandation officielle : `temperature` 1.0, `top_p` 0.95, `top_k` 64.

**Code J4 déjà commité dans `src/`, à statuer :**
- `src/Pipeline/LlmArbitration/*` ;
- `SpeakerArbitrationStep` ;
- la coupure déterministe par numéro de mot.

Commits : `44b3a854`, `85651a5a`, `5090b253`, `76452750`. Proposer une liste de ce qui se retire et de ce qui sert J6. **Rien ne se supprime sans le go de F.**

---

## 4. Le piège de la vérité terrain

`fixture-podcast_16k.json` compare à une vérité produite par **pyannote speaker-diarization-3.1**, puis recalée sur les tours ASR. Ce n'est **pas** une annotation humaine, et elle est fausse par endroits, sans doute à cause du recalage.

| Tour | Texte | Vérité actuelle |
|---|---|---|
| 5 | « Oh, on se tutoie. » | therapist (faux : c'est l'invité qui répond) |
| 65, 92, 140, 143 | « Tu n'es pas exubérant ? », « Et après donc tu as des frères et sœurs ? », etc. | patient (faux : ce sont des questions de l'animateur) |

Conséquences :
- les « ~96 % » de CAM++ ne sont **pas fiables** ;
- tous les scores LLM ont été notés contre une grille en partie fausse ;
- **circularité :** la vérité vient de pyannote 3.1, qui embarque `segmentation-3.0`. Toute mesure de `segmentation-3.0` contre cette vérité est une **borne haute** : le modèle comparé à lui-même. `score_pyannote.py` affiche un bandeau tant que la vérité n'est pas réannotée.

**Réannotation (bloquant, c'est F. qui la fait) :** `scripts/LlmBench/review-podcast_16k.csv`.
- 102 tours, triés par priorité : (a) vérité ≠ diarisation (27 tours), (b) le texte contredit la vérité, (c) les voisins.
- La colonne `humain` se remplit à l'oreille, avec `therapist` ou `patient`.
- **L'agent ne modifie jamais la vérité lui-même.**

---

## 5. La piste retenue : la segmentation acoustique

### 5.1 Premier banc (Mac, pyannote `segmentation-3.0`)

- **Installation :** `scripts/LlmBench/.venv-pyannote/` (Python 3.12, pyannote.audio 4.2, torch 2.15). L'accès Hugging Face est déjà autorisé sur le compte Diwatt (licence MIT, formulaire, e-mails commerciaux occasionnels).
- **Méthode :**
  - fenêtres de 10 s avancées par pas de 2,5 s, soit 248 fenêtres pour 625 s d'audio ;
  - **p(changement)** : dans la fenêtre centrée sur la frontière entre deux tours ASR, la part d'activité des autres voix dans la seconde qui suit, comparée à la voix dominante de la seconde qui précède ;
  - **p(chevauchement)** : la somme des trois classes à deux voix, moyennée entre les fenêtres, puis le maximum sur la durée du tour.

**AUC (vérité non réannotée, donc borne haute) :**

| Sous-ensemble | Paires (même / diff) | pyannote | Meilleur LLM |
|---|---|---|---|
| 220 paires mono/mono | 196 / 24 | **0,762** | 0,599 |
| 108 paires mono/mono hors liste de réannotation | 96 / 12 | **0,629** | 0,561 |
| 171 paires sans tour douteux | 156 / 15 | 0,827 | (non mesuré) |

Pour la p(chevauchement), l'AUC contre les tours « mixed » de la vérité est de 0,731, mais il n'y a que 7 tours mixed.

**Ce que montre ce tableau :**
- seul le signal acoustique dépasse le hasard ;
- il chute sur le sous-ensemble propre (0,629, avec seulement 12 paires négatives) ;
- une part du 0,827 vient de tours contestés et de la circularité ;
- **seule la réannotation dira ce qu'il vaut vraiment.**

**Le tableau d'arbitrage « renverser l'étiquette du tour entier » est négatif** : 1 à 2 corrections pour 4 cassés. Mais il pose mal la question : la segmentation ne sert pas à renverser une étiquette, elle sert à **recouper** les tours (section 5.2).

### 5.2 Prochain banc : recoupage puis CAM++ (écrit, pas lancé, attend la réannotation)

1. **Recoupage.** On coupe chaque tour ASR aux changements internes détectés par `segmentation-3.0` (au-dessus d'un seuil). Les zones à forte p(chevauchement) sont isolées, marquées « mixte » et **exclues** de l'attribution : on marque « ? », on ne devine pas.
2. **Empreinte.** CAM++ sur chaque morceau, **avec les mêmes poids que l'app** :
   - les poids : `fixtures-local/speaker_id/campp_static_T500.onnx`, que `export_campp_pte.py` convertit en `.pte` ;
   - le front-end : fbank 80 Kaldi, 25 ms / 10 ms, dither 0, moyenne centrée par bande ;
   - les fenêtres font 500 frames, avec une moyenne L2 renormalisée au-delà ;
   - on réutilise la fonction d'embedding de `calibrate_speaker_threshold.py` (`fixtures-local/.venv`), et on vérifie d'abord la parité avec `speaker_calibration_cache.npz`.
3. **Étiquetage comme dans l'app**, jamais à partir de la vérité : VoiceSplitter (Ward 2 voix) ou similarité au profil thérapeute calibré.
4. **Mesure contre la vérité réannotée :** tours bien attribués avant et après le recoupage, plus une variante pondérée par la durée des mots. Les morceaux issus d'un même tour comptent comme un seul tour.

### 5.3 Faisabilité sur téléphone (rapport seulement, aucun travail engagé)

- **Poids :** pas un sujet (5,9 Mo).
- **Vitesse :** 31,9 ms par fenêtre sur le CPU du Mac, environ 313 fois le temps réel. Sur le Pixel, ce n'est **pas mesuré** : l'estimation est de 8 à 25 min par heure d'audio au pas de 2,5 s, ou de 2 à 6 min au pas de 10 s. Le traitement se fait en arrière-plan, donc c'est acceptable.
- **Export ExecuTorch, les vrais points durs :**
  - **SincNet** : il faut figer les filtres en constantes avant `torch.export`.
  - **BiLSTM (4 couches)** : il n'existe pas de délégation XNNPACK. Soit on le réécrit en opérations primitives, soit on accepte le mode Portable, plus lent.
  - **InstanceNorm1d** : la délégation XNNPACK est incertaine.
  - **Conv1d et MaxPool1d** : ça passe en général.
- **Intégration future (à proposer, pas à coder) :** un step de segmentation **avant** l'attribution des locuteurs dans le `StepGraph`, qui consomme CAM++. Sa sortie de chevauchement alimente aussi le marquage « ? » des passages à deux voix, déjà prévu au jalon M4.

**Règle :** pas d'export ExecuTorch ni de code dans `src/` tant que le banc 5.2 sur vérité réannotée n'a pas prouvé un gain.

---

## 6. Fichiers du banc (`scripts/LlmBench/`, non suivi par git)

| Fichier | Rôle |
|---|---|
| `fixture-podcast_16k.json` | 237 tours : texte, étiquette CAM++, motif de doute, pureté, vérité pyannote |
| `review_list.py`, `review-podcast_16k.csv` | La liste des 102 tours à réannoter (colonne `humain`) |
| `pair_same_speaker.py`, `pairs-*.json`, `sanity_pairs.py` | Banc LLM « même personne ? » (clos) |
| `pair_continuation.py`, `continuation-*.json` | Banc LLM par continuation (clos) |
| `wording_search.py`, `context_search.py`, `shot_search.py`, `consensus_search.py`, `arbitration_bench.py` | Anciens bancs LLM par rôle (clos) |
| `score_pairs.py` | Score des paires : AUC provisoire, puis vérité réannotée |
| `pyannote_segmentation.py`, `pyannote-boundaries.json`, `score_pyannote.py` | Banc de segmentation acoustique (actif) |

Le venv `.venv-pyannote/` pèse environ 2 Go. `.gitignore` appartient à F. : **l'agent n'y touche pas**. L'agent précédent a retiré ses lignes ; le diff restant sur `.cgcignore` est plus ancien. Rien de `scripts/LlmBench/` n'est commité.

---

## 7. Prochaines étapes, dans l'ordre

1. **F. réannote** `review-podcast_16k.csv` : les 27 tours de la catégorie (a) d'abord, puis les 102 si possible.
2. Relancer **tous** les scores sur la vérité corrigée :
   - le vrai taux d'erreur de CAM++ ;
   - l'AUC de pyannote sans circularité ;
   - pour mémoire, les AUC LLM (qui ne rouvrent pas le sujet).
3. **Banc 5.2, recoupage puis CAM++**, après le go de F.
4. Si le gain est net, proposer l'export ExecuTorch de `segmentation-3.0` et un `SegmentationStep` dans le graphe, **sans coder**.
5. En parallèle : la conformité Gemma 4 pour J6, puis la liste du code J4 à retirer ou à garder.

---

## 8. Règles à respecter (rappel, le détail est dans `docs/archive/PILOT-2026-11-26.md` §2)

- Pas de commit sans un « go » explicite de F. ; on ajoute fichier par fichier, jamais `git add -A`.
- Jamais de modification de `.never-stage`, `.gitignore`, `TODO.md`, `AGENTS.md` ou `docs/plan-*` (fichiers de F.).
- **L'audio reste local.** Seul `podcast_16k.wav` (un podcast public) sert aux bancs. Jamais d'audio clinique vers un service en ligne.
- Tout rapport commence par des tableaux de chiffres, sans conclusion produit tant que la vérité n'est pas réparée. **Toute mesure contre la vérité pyannote est une borne haute.**
- **Le moteur sur l'appareil est ExecuTorch.** On ne mesure que des modèles qui tiennent sur le téléphone : pas de 8B « pour voir ».
