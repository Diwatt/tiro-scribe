# J6 — Mémoire clinique, RAG local et synthèse

r'cefdWQ223> **Mis à jour le 28/12/2026.** Spécification du jalon J6 de la V1. Entité « embeddings »
> historique : le fichier garde son nom, le périmètre couvre la recherche, les résumés et
> le comparatif de notes. Ordre du pipeline : `docs/V1_ROADMAP.md` § 3. Confidentialité :
> `docs/app_design_architecture.md` § 3 et § 7.
>
> **Statut : étapes 1 à 5 livrées.** Le jeu d'évaluation et l'arbitrage desktop fp32
> (§ 10 étape 1, hors dépôt), la capability `embedding` (`createTextEmbedder`, modèle
> `PARAPHRASE_MULTILINGUAL_MINILM_L12_V2` en attente de déploiement backend), le stockage
> `TranscriptChunk` + `transcript_search_tokens` + `PatientChunkVectorLoader`, le chunker
> (`TranscriptChunker`), l'indexation (`EmbeddingIndexStep`) et la recherche hybride RRF
> (`TranscriptSearch`) sont en place. `EncounterSummaryStep` (J6 1/2) reste livré ; les
> étapes 6 à 8 (timeline DevConsole, résumé comparé, synthèse longitudinale) restent à faire.

Conventions : **[VÉRIFIÉ]** = présent dans le code ou mesuré · **[CIBLE]** = décision
de conception · **[À MESURER]** = hypothèse à trancher par bench.

---

## 1. Quatre usages cliniciens

| Usage | Question type | Réponse attendue |
|---|---|---|
| **Recherche sémantique multi-séances** | « De quoi a parlé le patient la dernière fois ? » | passages classés, **citations datées** |
| **Synthèse longitudinale** | « Résume les 10 thèmes clés des 5 dernières séances » | thèmes + séances concernées + citations |
| **Résumé structuré d'une séance** | « Que s'est-il dit dans cette séance ? » | résumé par blocs, persisté |
| **Résumé comparé** | « Compare le transcrit avec mes notes » | écarts strictement factuels : éléments évoqués non notés, et inversement |

Garde-fou commun : le LLM **ne parle jamais directement à la base**. Il ne génère pas
de SQL. Le kNN, la recherche lexicale (tokens exacts + codes phonétiques) et la fusion
sont déterministes (notre code) ; le LLM ne reçoit que les passages sélectionnés et ne
peut pas halluciner un accès au-delà.

Aucune interprétation clinique : chaque affirmation d'un résumé pointe vers un passage
horodaté, **vérifié côté code** (le passage cité existe et figure dans le contexte
fourni). L'interprétation revient au thérapeute.

## 2. Modèle d'embedding

**Cible** : modèle multilingue léger, **~100–200 Mo** pour les petits candidats
(`LFM2.5-350M` sera probablement au-dessus : à mesurer). `multilingual-e5-small` n'est
**pas** au catalogue RNE 1.0.0 ; il faudrait un export maison. Les candidats réellement
disponibles sont :

| Candidat RNE | Dims | Langues | Quantification | Remarque |
|---|---|---|---|---|
| `PARAPHRASE_MULTILINGUAL_MINILM_L12_V2` | 384 | 50+ | `XNNPACK_8DA4W` | le plus proche du besoin ; bon repli |
| `DISTILUSE_BASE_MULTILINGUAL_CASED_V2` | 512 | 50+ | `XNNPACK_8DA4W` | plus lourd, à mesurer |
| `LFM2_5_EMBEDDING_350M` | — | multilingue | `XNNPACK_8DA4W` | recherche asymétrique `query:` / `document:` ; taille à vérifier |

**Arbitrage desktop fp32 (étape 1, livré)** : sur le jeu recall@k synthétique (20–30 questions
annotées, hors dépôt), **le modèle retenu est
`PARAPHRASE_MULTILINGUAL_MINILM_L12_V2`** (384 dims, ~121 MiB de bundle RNE : encoder
109 667 328 o + tokenizer 17 082 987 o, plus le `config.yaml` de 132 o). Le seuil de rejet cosinus fp32 mesuré est **0,4220** (9 séances
« thème présent » / 7 « absent », 16/16), **à recalibrer sur device** après quantification.
`multilingual-e5-small` (384 dims, préfixe `query: ` / `passage: `) reste la référence
étalon ; son export maison n'est pas retenu.

**Contrat d'usage** : suivre la fiche du modèle retenu — pooling et normalisation L2
**intégrés au `.pte`**, préfixe `query: ` sur la requête uniquement si le modèle
l'exige, jamais sur les documents. Similarité = produit scalaire (= cosinus après
normalisation).

## 3. Intégration runtime (capability `embedding`)

Même pattern que `asr` / `speaker_id` : entrée catalogue, rôles `encoder` (+ `config` :
dims, préfixe, formes), `ModelCache` / `freeExcept`, chargement différé.

RNE 1.0.0 expose `createTextEmbedder({ modelPath, tokenizerPath, defaultPrompt })` :
le runner tokenise à la **longueur exacte**, sans padding, `attention_mask` à 1, et
attend un `.pte` dont le pooling et la normalisation sont déjà intégrés. L'ancien
design multi-formes 128/256/512 avec `input_ids` + `attention_mask` **n'est plus
nécessaire** avec ce runner ; il ne reste utile que pour un export maison hors spec.

**Gate de parité** : la quantification modifie les vecteurs. Gate = **cosinus ≥ 0,99
vs fp32** ET **stabilité du classement** (même top-k que fp32 sur le jeu d'évaluation).

**Périmètre livré (étape 2)** : `EmbeddingModel` porte la capability `embedding` (rôles
`encoder`, `tokenizer`, `config`), `TextEmbedderRunner` vérifie dimension (384) et norme L2
(`NORM_TOLERANCE = 0,001`) avant de rendre un vecteur. `embedding` est **à la demande et hors
`Installer.CAPABILITIES`** tant que le backend réel ne sert pas le modèle : le blocage
d'enregistrement § 2.4 n'est pas impacté. Le `config.yaml` du bundle (132 o) reste à
déployer côté backend : l'entrée catalogue mocks porte un hash placeholder jusqu'à ce
déploiement.

## 4. Chunking des transcripts

Un **chunk = un locuteur** (coupure systématique au changement de locuteur), puis
borné par : durée ≤ ~45 s **ou** ~400 mots.

- **Contexte du tour précédent** : un « P: oui » isolé n'a aucun sens. Un chunk patient
  inclut **le tour précédent du thérapeute dans son texte embeddé** et reste attribué
  au patient.
- **Longueur minimale** : sous ~15 mots, fusionner avec le tour adjacent ou ignorer.
- Texte du chunk = tours préfixés (`T:` / `P:`), colonne `speakerLabel` dédiée pour le
  filtrage.
- Timestamps (`startMs`/`endMs`, horloge absolue) conservés pour la timeline.
- Ordre de grandeur : séance de 4 h ≈ 400–800 chunks.

Répartition : **dense** = synonymes et paraphrases (« maman », « ma mère ») ; **lexical**
= tokens exacts (noms propres, médicaments, formes singulier/pluriel via l'inflecteur
français) et **codes
phonétiques** (`double-metaphone`, code primaire du token normalisé : `maire`/`mère`,
`Sandrine`/`Sandrinne`, `Chloé`/`Cloé`).
Un match phonétique seul pèse moitié moins qu'un match exact, chaque terme est pondéré
par son IDF léger dans les occurrences remontées, et le résultat porte `hasExactMatch`
(badge « Mot exact » dès qu'un token exact a matché, même en présence d'un proche
phonétique).

## 5. Stockage SQLCipher

SQLite n'a pas de type vecteur : le vecteur est un **BLOB float32 little-endian**
type MikroORM natif `uint8array` (`p.type('uint8array')`, écrit un `Buffer` et relit
un `Uint8Array`), dans une entité `TranscriptChunk` :

```ts
const TranscriptChunkSchema = defineEntity({
    name: 'TranscriptChunk',
    tableName: 'transcript_chunks',
    properties: {
        uuid: p.uuid().length(36).primary().onCreate(() => uuidv4()),
        encounterId: p.manyToOne(Encounter).deleteRule('cascade').mapToPk(),
        speakerLabel: p.string().length(16),
        text: p.string(),
        startMs: p.int(),
        endMs: p.int(),
        speechTurnStartIndex: p.int(),
        speechTurnEndIndex: p.int(),
        /** float32 LE, L2-normalisé — dot = cosinus. */
        embedding: p.type('uint8array'),
        dimension: p.int(),
        modelName: p.string().length(64),
        modelVersion: p.string().length(16),
    },
});
```

- **Cascade delete** avec l'encounter : les embeddings dérivent de la parole du patient,
  même cycle de vie que le transcript.
- `dimension` + `modelName` / `modelVersion` = traçabilité et détection des vecteurs
  **stale** (modèle changé → re-embed).
- Index sur `encounterId`. Clé unique `(encounterId, speechTurnStartIndex, startMs)` : un
  rejeu du chunker met à jour la même ligne, y compris quand un tour long est découpé en
  plusieurs chunks. Toute modification d'une table existante passe par une **migration
  versionnée** (règle M0) ; une table neuve peut utiliser la synchronisation additive.
- La base est **SQLCipher** : transcriptions, résumés, vecteurs et tokens de recherche
  chiffrés sur disque, clair uniquement en RAM quand l'app est déverrouillée.

### Pas de `sqlite-vec`

La similarité cosinus est calculée **en mémoire dans Hermes** sur les vecteurs filtrés
par `patient_id` : `Float32Array`, produit scalaire. À l'échelle de quelques centaines
de séances (< 10⁴ vecteurs) c'est **< 5 ms**. `sqlite-vec` reste hors V1 : il ajoute une
option de build native et ne résout pas un problème que nous avons.

`PatientChunkVectorLoader` : les vecteurs d'un patient sont chargés **une fois par session
de recherche**, invalidés à l'écriture et à la fermeture du coffre.

### Recherche lexicale : `transcript_search_tokens`

Pas de table virtuelle FTS5 (non modélisable par MikroORM, et absente du `sql.js` des
tests) : chaque chunk est tokenisé à l'ingestion en une vraie table SQLite
`transcript_search_tokens` (entité `TranscriptSearchToken`) :

- `chunkId` (cascade delete avec le chunk), `encounterId`, `patientId` (nullable),
  `speakerLabel` (16) ;
- `token` (minuscules, diacritiques retirés, longueur ≥ 2 ; découpage par `Intl.Segmenter`,
  les élisions que l'ICU garde dans un mot — « l'enfant », « 3,5 », « foo_bar » — sont séparées),
  `phoneticCode`
  (`double-metaphone` 2.0.1, code primaire du token normalisé, borné à 16 caractères ;
  le code alternatif n'est pas stocké), `termCount` (occurrences du token dans le chunk) ;
- index B-Tree sur `token`, `phoneticCode`, `chunkId`, `(patientId, token)`,
  `(patientId, phoneticCode)`.

La recherche est **multi-patients par défaut** (`patientId` optionnel) ; `patientId`,
`speakerLabel` et `encounterIds` restreignent la requête quand ils sont fournis. Les
matches exacts (`token` ou sa forme singulier/pluriel via les inflecteurs en/fr/es
portés de Symfony String, `FrenchInflector` par défaut) pèsent `1`, les matches
phonétiques seuls `0,5`, multipliés par le `termCount` et l'IDF léger du token calculé
sur les occurrences remontées (`log(1 + (N − df + 0,5) / (df + 0,5))`). Les mots
grammaticaux (articles, prépositions, pronoms, conjonctions, auxiliaires) sont
écartés de `LexicalQuery` par `StopWordFilter` (fr/en/es/de, repli français) :
seuls les termes significatifs classent et déclenchent `isExactMatch` ; une requête
composée uniquement de stop-words garde ses tokens tels quels. Aucune dépendance
FTS5 : les tests Jest (`sql.js`) exercent les vrais résultats.

## 6. Repository et ingestion

`TranscriptChunkRepository extends AbstractRepository` :

- `persistBatch(chunks)` — upsert par (encounterId, speechTurnStartIndex, startMs) + rebuild
  des `transcript_search_tokens` du chunk dans la même unité d'écriture ;
- `deleteForEncounter(encounterId)` — supprime chunks et tokens ;
- `findByFilter(speakerLabel?, modelName?)` / `findByEncounter(encounterId)` — lecture par portée, filtres optionnels ;
- `searchLexical(query, { patientId?, encounterIds?, speakerLabel?, limit?, languageTag? })`
  — exact + phonétique, multi-patients par défaut, résultat `{ chunk, hasExactMatch }`.

**Ingestion** : `EmbeddingIndexStep`, déclaré après `EncounterSummaryStep` et dépendant de
`SpeakerAttribution`, sous `ModelCache` (`embedding` seul, `asr` et `llm` déchargés).
Encounter transcrit → `TranscriptChunker` mono-locuteur → batch embed → persist +
tokenisation. Reprise = checkpoint par encounter ; présence de chunks avec `modelName`
courant = déjà fait (idempotent). Modèle `embedding` absent : l'étape ne réserve aucun job
(best-effort, la séance n'échoue pas) et rejoue quand le modèle est installé.

**Recherche hybride** (`TranscriptSearch`) :

- `searchTopK(query, { topK = 12, patientId?, encounterIds?, speakerLabel?, languageTag? })`
  — voie dense (produit scalaire des vecteurs L2-normalisés) + voie lexicale fusionnées par
  RRF (`k = 60`), multi-patients par défaut ; un candidat fusionné n'est retenu que s'il a
  un match lexical significatif ou un cosinus dense ≥ `TranscriptSearch.MIN_DENSE_SIMILARITY`
  (= `EvolutionSearchRequest.DEFAULT_MIN_SIMILARITY`, 0,42) ; chaque hit porte
  `isExactMatch`, `denseSimilarity`, `rrfScore` et les métadonnées de navigation ; le
  résultat porte le nombre total de passages et de séances.
- `searchEvolution(query, { patientId, speakerLabel?, minSimilarity = 0.42 })` — séances du
  sujet en ordre chronologique, présence décidée **au cosinus dense seul** (jamais au RRF),
  séances sous le seuil ou non indexées renvoyées explicitement comme absentes, compteurs
  `indexedEncounterCount` / `totalEncounterCount`.

## 7. Recherche hybride

Deux modes distincts :

1. **Ponctuel** (`searchTopK`) : « quand a-t-il parlé de sa mère ? » — top-k global.
2. **Évolution** (`searchEvolution`) : « comment le sujet de la mère a évolué sur 5
   séances ? » — top-k **par séance**, chronologique, séances sans correspondance
   signalées (« thème absent cette séance »).

**Hybride dense + lexical** : recherche exacte/phonétique fusionnée au kNN par **RRF
(Reciprocal Rank Fusion)**. Le seuil « séance sans thème » s'applique **au cosinus dense
seul** : les scores RRF ne sont pas calibrés. Le lexical restera juste quand le NER
cohérent remplacera personnes et lieux par leurs alias par patient (`{PERSONNE_1}`,
`{LIEU_1}` — § 7 ci-dessous).

**Jeu d'évaluation** : 20–30 questions annotées sur les fixtures (thèmes, personnes,
symptômes) avec les chunks attendus → **recall@k**. Inclure des cas où la diarisation
est connue fausse : le filtre `speakerLabel` hérite des erreurs de `speaker_id`.

**Corpus *Métamorphose*** : quatre séances d'un même invité sur des dates distinctes
(pack scénario autonome, `docs/V1_ROADMAP.md` § 8, chantier 2). C'est le banc de test
naturel de `searchEvolution` — un thème suivi de séance en séance, avec des séances sans
correspondance à signaler — et le support du jeu d'évaluation recall@k.

**Couplage futur avec le NER cohérent par patient** (`docs/V1_ROADMAP.md` § 8, chantier 4) :
dans les chunks embeddés et les tokens de recherche, les entités PII sont remplacées par
des alias stables par patient (`{PERSONNE_1}`, `{LIEU_1}`…). Les alias restent
**trouvables par les tokens exacts et phonétiques** et comparables d'une séance à l'autre
(un nom réel recherché est résolu en alias via `PatientEntityAlias`, puis `{PERSONNE_1}`
est interrogé), sans qu'un nom réel ne soit recopié dans un résumé ou une synthèse. Le
jeu recall@k se construit sur les alias.

## 8. Résumés et contexte long

Fenêtre LLM ≤ **4 096 tokens**. On ne jette jamais cinq verbatims bruts dans un prompt.

### `EncounterSummaryStep`

- Après `speaker-attribution`, avec la capability `llm` seule (`freeExcept([])`).
- **Map-Reduce** : blocs bornés par le budget de prompt (~2 400 tokens, 10 min en
  borne haute), chaque bloc persisté ; le reduce ne fusionne que les thèmes, les faits
  et leurs citations sont assemblés en code.
- Sortie **factuelle** : pas d'interprétation, chaque affirmation cite un tour.

### Synthèses multi-séances

« 10 thèmes sur 5 séances » consomme les **résumés persistés** + le top RAG, jamais
cinq transcrits complets.

### Résumé comparé

Compare le transcrit de la séance à la prise de notes du praticien :

- éléments évoqués dans la séance mais absents des notes ;
- éléments notés mais absents du transcrit ;
- **strictement factuel**, avec citations datées des deux côtés.

## 9. Confidentialité

- Les embeddings et les tokens de recherche sont **aussi sensibles que le transcript** :
  jamais synchronisés, jamais loggués (compteurs seulement), cascade delete avec le chunk
  et l'encounter.
- Base SQLCipher : aucune donnée de séance en clair sur disque.
- Sauvegardes cloud : exclure le fichier DB **et** la clé des backups iCloud/Android.
- Le contenu des prompts et des résumés ne sort jamais du téléphone.

## 10. Plan d'implémentation et gates

| # | Étape | Gate |
|---|---|---|
| 1 | **Jeu d'évaluation** (20–30 questions annotées, dont diarisation fausse) puis arbitrage des candidats RNE sur desktop fp32 — **livré hors dépôt** | recall@k → `PARAPHRASE_MULTILINGUAL_MINILM_L12_V2` retenu |
| 2 | Capability `embedding` : catalogue + config + `createTextEmbedder` — **livré** | parité device ≥ 0,99 · top-k stable (gate device encore à mesurer) |
| 3 | Entité `TranscriptChunk` + `TranscriptSearchToken` + repository + `PatientChunkVectorLoader` — **livré** | round-trip BLOB et recherche exacte/phonétique couverts par Jest (`sql.js`) ; à confirmer sur SQLCipher device |
| 4 | `TranscriptChunker` + `EmbeddingIndexStep` — **livré** | bench RTF sur `psycho_tcc_16k.wav` (encore à mesurer) |
| 5 | Hybride dense + lexical (RRF) — **livré** (`TranscriptSearch`) | gain recall@k mesuré vs dense seul (encore à mesurer) |
| 6 | Recherche (2 modes) + timeline DevConsole | « évolution sur N séances » correcte |
| 7 | `EncounterSummaryStep` Map-Reduce + résumé comparé | citations vérifiées · contexte ≤ 4 096 |
| 8 | Synthèse longitudinale bout-en-bout | critère clinique + **avis MDR** avant livraison |

**Où en est le plan** : étapes 1 à 5 **livrées** (1 hors dépôt, 2 et 3 dans `src/InferenceModel/Embedding`,
`src/Entity/TranscriptChunk.ts`, `src/Entity/TranscriptSearchToken.ts`,
`src/Repository/TranscriptChunkRepository.ts` et `src/Service/PatientChunkVectorLoader.ts` ;
4 dans `src/Pipeline/Chunking/TranscriptChunker.ts` et `src/Pipeline/Step/EmbeddingIndexStep.ts` ;
5 dans `src/Retrieval/TranscriptSearch.ts`) ; le **résumé de séance**
(`EncounterSummaryStep`, Map-Reduce par blocs) est livré ; l'étape 6 (timeline DevConsole),
le résumé comparé et l'étape 8 restent à faire. La recherche lexicale exacte + phonétique et
l'hybride RRF sont couverts par Jest (`sql.js`) ; le round-trip BLOB réel sur SQLCipher device
et le bench RTF de l'indexation restent à confirmer avec les gates des étapes 2 et 4.

## 11. Points ouverts

1. ~~**Modèle d'embedding** : MiniLM multilingue vs distiluse vs LFM 2.5 350M ; e5-small
   seulement par export maison.~~ **Tranché (28/12)** : `PARAPHRASE_MULTILINGUAL_MINILM_L12_V2`
   (384 dims). Seuil fp32 **0,4220** calibré sur 16 cas, **à recalibrer sur device** ; le
   filtre `speakerLabel` reste **optionnel** (sur 4 cas de diarisation fausse, filtrer `P`
   ramène le recall à 0 : le filtre hérite des erreurs de `speaker_id`).
2. **Taille des blocs** du Map-Reduce (~10 min) et budget de tokens par bloc.
3. **Stockage des résumés** : entité dédiée vs JSON sur `Encounter` ; versionnement du
   prompt.
4. **Résumé comparé** : format des notes du praticien (texte libre, liste, import) et
   alignement temporel notes ↔ transcrit.
5. **MDR** : qualification du résumé comparé et des synthèses avant toute diffusion.
