# Plan — Appliquer les règles de découpe v3 à `AudioCutter` (production)

*Proposé le 13/11/2026, en attente de go. Mesures et harnais de référence : `fixtures-local/podcast_source_windows_v3.py` (règles v3 + test zéro perte), `fixtures-local/missing_segments.py` (perte mesurée de l'ancienne politique : 63 s de parole sur ~10 min, soit 11 % — dont 8 trous inter-fenêtres et surtout tout run voiced < 2 s jeté par `MIN_SEGMENT_DURATION_MS`).*

## Règles v3 (validées sur la fixture podcast)

1. Coupes **uniquement dans les silences VAD** (gap > 500 ms) ; jamais au milieu d'un run de parole.
2. **Marge de 200 ms** autour de chaque run voiced (pré-roll + post-roll).
3. **Silences courts (≤ 500 ms) conservés** dans l'audio de la fenêtre : audio continu, plus aucun joint, plus d'« effet montage ».
4. **Aucune parole jetée quelle que soit sa durée** (suppression du discard < 2 s).
5. Fenêtre ≤ **30 s bord à bord** (span continu, silences internes compris) ; un cluster de parole > 30 s sans pause est coupé au **point d'énergie minimale** des 5 dernières secondes (RMS lissée, frames non voiced privilégiées), sans déduplication de texte.
6. Une fenêtre < **5 s** n'est jamais isolée : elle absorbe le cluster suivant (recours à la coupe énergie si dépassement) ; en fin de flux, elle fusionne dans la fenêtre précédente si le total reste ≤ 30 s.

Invariant (« zéro perte ») : chaque échantillon voiced détecté appartient à **exactement une** fenêtre émise (chevauchement autorisé uniquement aux points de coupe d'énergie).

## Changements par fichier

### `src/Pipeline/AudioCutter.ts`

- **Supprimer** `MIN_SEGMENT_DURATION_MS` et le chemin `builder.dropSegment()` (règle 4 : plus aucune parole jetée). `settleOpenSegment` ferme toujours.
- **Post-roll** : à la fermeture d'un run (3 fenêtres sous `SILENCE_THRESHOLD`), continuer à stocker **200 ms** de silence après le dernier voiced window avant de basculer en `ScanningSilence` (règle 2). Le pré-roll existant (10 × 32 ms = 320 ms) passe à **200 ms** (constante `PADDING_MS`).
- **Fusion des gaps courts (règle 3)** : en `ScanningSilence`, conserver les fenêtres de silence dans un buffer rétentif ; si la voix revient dans les **500 ms**, le silence est reincorporé au même cluster (le run reste ouvert) ; au-delà, le cluster est clos et le silence est rejeté (frontière de fenêtre).
- **Fermeture au silence, pas au débordement (règle 1)** : remplacer `flushRunInputBeforeOverflow` (qui coupe aujourd'hui au milieu de la parole, cf. /f/ de « fait est ») par : quand le **span continu** atteint la limite, fermer la fenêtre à la **dernière frontière de cluster** ; le cluster en cours ouvre la fenêtre suivante.
- **Coupe énergie (règle 5)** : un cluster qui à lui seul dépasserait 30 s n'est plus coupé sec à 28 s ; le flux continue jusqu'à 30 s et la coupe se fait à l'argmin du RMS (fenêtres de 32 ms, lissage 3, pénalité sur frames voiced) dans les 5 dernières secondes. Énergie calculée en ligne sur les fenêtres déjà en buffer (pas de relecture).
- **Fenêtre minimale (règle 6)** : à la fermeture, si le span < 5 s, ne pas émettre — absorber le cluster suivant (coupe énergie si dépassement). À `endOfStream()`, fusionner une dernière fenêtre < 5 s dans la précédente si le total ≤ 30 s.
- `MAX_SEGMENT_DURATION_MS` (28 000) devient `MAX_WINDOW_MS` (30 000) — la limite porte sur le **span**, plus sur la somme des samples stockés.

### `src/Pipeline/AsrRunInputBuilder.ts`

- `MAX_DURATION_MS` aligné à **30 000** (fenêtre Whisper complète ; le TODO M1 le prévoyait).
- **Stocker les silences internes** : `store()` accepte aussi les fenêtres non voiced quand elles sont à l'intérieur d'un cluster ou de la marge (l'audio de la fenêtre devient un **slice continu** du flux). `concat()` reste, mais ne juxtapose plus des runs disjoints : l'ordre des samples redevient l'ordre du flux.
- API : le builder raisonne en **bornes de span** (`spanStartSample`/`spanEndSample`) et non plus en nombre de fenêtres stockées ; `AudioSegment` garde ses anchors de temps de flux (la réattribution des mots par timestamps Whisper devient un simple offset constant, plus de mapping par morceaux).

### Conséquences positives

- L'audio soumis à Whisper est **continu** : disparition des joints (mesurés « effet montage » W11) et des mots coupés aux frontières (le /f/, « ça remonte… »).
- La couverture du flux étant exacte, le WER mesuré sur device redevient comparable à la vérité terrain continue.
- Pic mémoire inchangé à l'ordre près : une fenêtre pleine = 30 s × 16 kHz × 4 o ≈ 1,9 Mo en RAM (le buffer rétentif de 500 ms ajoute ~32 Ko).

## Test « zéro perte » (Jest, `tests/Pipeline/`)

Harnais : un générateur alimente `AudioCutter` avec des fenêtres factices où **chaque sample porte sa position absolue dans le flux** (pas des zéros), et des probabilités VAD pilotées par scénario. On rejoue ensuite les `AsrRunInput` émis et l'on vérifie, sur les positions encodées dans les samples :

- chaque sample appartenant à un run voiced est présent dans **exactement un** input émis (disjonction + couverture) ;
- les samples de silence > 500 ms hors marges ne sont présents nulle part ;
- chaque fenêtre : marge de 200 ms autour des runs de bord, span ≤ 30 s ;
- silences internes ≤ 500 ms conservés dans l'ordre du flux ;
- `endOfStream` ne laisse aucun run voiced non émis.

Cas dédiés (règle projet : 1 branche = 1 test) : run unique < 2 s (aujourd'hui jeté — demain émis) ; deux runs séparés de 300 ms (même fenêtre, silence conservé) ; séparés de 700 ms (deux fenêtres) ; parole continue de 35 s (coupe énergie, deux fenêtres dont la coupe dans un creux d'énergie, chevauchement uniquement au point de coupe) ; cluster court isolé entre deux longs (règle des 5 s) ; fin de flux courte (fusion rétroactive) ; frontière exactement à 30 s.

Le test miroir Python reste la référence de recette : `podcast_source_windows_v3.py --verify-only` doit continuer de passer (zéro perte sur la fixture réelle).

## Étapes de migration proposées

1. Constantes + suppression du discard (< 2 s) + alignement 30 s — les tests existants de `AudioCutter.test.ts` qui codent l'ancienne politique sont à réécrire avec la nouvelle.
2. Builder : stockage des silences internes, bornes de span, audio continu.
3. Fermeture au silence + fusion des gaps ≤ 500 ms + marges 200 ms.
4. Coupe énergie (> 30 s) + fenêtre minimale 5 s.
5. Suite Jest « zéro perte » complète + re-run du harnais podcast (WER v3 vs v2 sur les 20 textes validés) avant tout go d'intégration.

Chaque étape reste verte indépendamment (découpe compatible à chaque niveau), l'ensemble remplaçant la politique héritée décrite jusqu'ici dans `docs/app_design_architecture.md` § Segmentation (corrigée ce jour).
