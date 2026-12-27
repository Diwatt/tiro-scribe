# J6 — Mémoire clinique, RAG local et synthèse

> **Mis à jour le 27/12/2026.** Spécification du jalon J6 de la V1. Entité « embeddings »
> historique : le fichier garde son nom, le périmètre couvre la recherche, les résumés et
> le comparatif de notes. Ordre du pipeline : `docs/V1_ROADMAP.md` § 3. Confidentialité :
> `docs/app_design_architecture.md` § 3 et § 7.
>
> **Statut : spec validée — implémentation non démarrée.** Le résumé de séance (J6 1/2,
> `EncounterSummaryStep`, `encounter-summary@2.2.0`) est livré ; les embeddings, la
> recherche hybride, les synthèses multi-séances et le résumé comparé restent à faire.
> Chantier suivant : `docs/V1_ROADMAP.md` § 8 (rang 3).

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
de SQL. Le kNN, FTS5 et la fusion sont déterministes (notre code) ; le LLM ne reçoit
que les passages sélectionnés et ne peut pas halluciner un accès au-delà.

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

**L'arbitrage se fait sur notre jeu d'évaluation (recall@k, § 7), pas sur les
benchmarks publics.** Si `multilingual-e5-small` reste le meilleur choix, il devient un
export maison au même titre que Whisper turbo.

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
= termes exacts (noms propres, médicaments, erreurs d'ASR sur les noms).

## 5. Stockage SQLCipher

SQLite n'a pas de type vecteur : le vecteur est un **BLOB float32 little-endian**
(`Uint8ArrayType` MikroORM, repli `p.json<number[]>()`), dans une entité
`TranscriptChunk` :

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
        embedding: p.type(Uint8ArrayType),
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
- Index sur `encounterId`. Toute modification d'une table existante passe par une
  **migration versionnée** (règle M0) ; une table neuve peut utiliser la synchronisation
  additive.
- La base est **SQLCipher** : transcriptions, résumés, vecteurs et index FTS5 chiffrés
  sur disque, clair uniquement en RAM quand l'app est déverrouillée.

### Pas de `sqlite-vec`

La similarité cosinus est calculée **en mémoire dans Hermes** sur les vecteurs filtrés
par `patient_id` : `Float32Array`, produit scalaire. À l'échelle de quelques centaines
de séances (< 10⁴ vecteurs) c'est **< 5 ms**. `sqlite-vec` reste hors V1 : il ajoute une
option de build native et ne résout pas un problème que nous avons.

`ChunkVectorCache` : les vecteurs d'un patient sont chargés **une fois par session de
recherche**, invalidés à l'écriture.

### FTS5

Recherche lexicale sur `text`, activée par défaut dans expo-sqlite (`enableFTS: true`).
FTS5 n'a **pas de racinisation française** native : `unicode61` + `remove_diacritics`
au minimum ; une lemmatisation FR reste hors V1.

## 6. Repository et ingestion

`TranscriptChunkRepository extends AbstractRepository` :

- `persistBatch(chunks)` — upsert par (encounterId, speechTurnStartIndex) + index FTS ;
- `deleteForEncounter(encounterId)` ;
- `searchTopK(queryVector, { encounterIds?, speakerLabel?, topK = 12 })` ;
- `searchEvolution(queryVector, { patientId, speakerLabel, perEncounterK = 3,
  minSimilarity })` — k passages **par encounter**, ordre chronologique.

**Ingestion** : `EmbeddingIndexStep`, après `EncounterSummaryStep`, sous `ModelCache`
(`embedding` seul, `asr` et `llm` déchargés). Encounter transcrit → chunker
mono-locuteur → batch embed → persist + index FTS. Reprise = checkpoint par encounter ;
présence de chunks avec `modelName` courant = déjà fait (idempotent).

## 7. Recherche hybride

Deux modes distincts :

1. **Ponctuel** (`searchTopK`) : « quand a-t-il parlé de sa mère ? » — top-k global.
2. **Évolution** (`searchEvolution`) : « comment le sujet de la mère a évolué sur 5
   séances ? » — top-k **par séance**, chronologique, séances sans correspondance
   signalées (« thème absent cette séance »).

**Hybride dense + lexical** : FTS5 fusionné au kNN par **RRF (Reciprocal Rank
Fusion)**. Le seuil « séance sans thème » s'applique **au cosinus dense seul** : les
scores RRF ne sont pas calibrés. Le lexical (FTS5) restera juste quand le NER cohérent
remplacera personnes et lieux par leurs alias par patient (`{PERSONNE_1}`, `{LIEU_1}` —
§ 7 ci-dessous).

**Jeu d'évaluation** : 20–30 questions annotées sur les fixtures (thèmes, personnes,
symptômes) avec les chunks attendus → **recall@k**. Inclure des cas où la diarisation
est connue fausse : le filtre `speakerLabel` hérite des erreurs de `speaker_id`.

**Corpus *Métamorphose*** : quatre séances d'un même invité sur des dates distinctes
(pack scénario autonome, `docs/V1_ROADMAP.md` § 8, chantier 2). C'est le banc de test
naturel de `searchEvolution` — un thème suivi de séance en séance, avec des séances sans
correspondance à signaler — et le support du jeu d'évaluation recall@k.

**Couplage futur avec le NER cohérent par patient** (`docs/V1_ROADMAP.md` § 8, chantier 4) :
dans les chunks embeddés et l'index FTS5, les entités PII sont remplacées par des alias
stables par patient (`{PERSONNE_1}`, `{LIEU_1}`…). Les alias restent **trouvables en
FTS5** et comparables d'une séance à l'autre (un nom réel recherché est résolu en alias
via `PatientEntityAlias`, puis `{PERSONNE_1}` est interrogé), sans qu'un nom réel ne soit
recopié dans un résumé ou une synthèse. Le jeu recall@k se construit sur les alias.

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

- Les embeddings sont **aussi sensibles que le transcript** : jamais synchronisés,
  jamais loggués (compteurs seulement), cascade delete avec l'encounter.
- Base SQLCipher : aucune donnée de séance en clair sur disque.
- Sauvegardes cloud : exclure le fichier DB **et** la clé des backups iCloud/Android.
- Le contenu des prompts et des résumés ne sort jamais du téléphone.

## 10. Plan d'implémentation et gates

| # | Étape | Gate |
|---|---|---|
| 1 | **Jeu d'évaluation** (20–30 questions annotées, dont diarisation fausse) puis arbitrage des candidats RNE sur desktop fp32 | recall@k → **modèle retenu avant tout export** |
| 2 | Capability `embedding` : catalogue + config + `createTextEmbedder` | parité device ≥ 0,99 · top-k stable |
| 3 | Entité `TranscriptChunk` + FTS + repository + `ChunkVectorCache` | round-trip BLOB sur SQLCipher |
| 4 | `TranscriptChunker` + `EmbeddingIndexStep` | bench RTF sur `psycho_tcc_16k.wav` |
| 5 | Hybride FTS5 + RRF | gain recall@k mesuré vs dense seul |
| 6 | Recherche (2 modes) + timeline DevConsole | « évolution sur N séances » correcte |
| 7 | `EncounterSummaryStep` Map-Reduce + résumé comparé | citations vérifiées · contexte ≤ 4 096 |
| 8 | Synthèse longitudinale bout-en-bout | critère clinique + **avis MDR** avant livraison |

**Où en est le plan** : étape 7, le **résumé de séance** (`EncounterSummaryStep`, Map-Reduce par blocs, à la demande depuis la séance) est **livré** ; le résumé comparé et les étapes 1 à 6 et 8 restent à faire.

## 11. Points ouverts

1. **Modèle d'embedding** : MiniLM multilingue vs distiluse vs LFM 2.5 350M ; e5-small
   seulement par export maison.
2. **Taille des blocs** du Map-Reduce (~10 min) et budget de tokens par bloc.
3. **Stockage des résumés** : entité dédiée vs JSON sur `Encounter` ; versionnement du
   prompt.
4. **Résumé comparé** : format des notes du praticien (texte libre, liste, import) et
   alignement temporel notes ↔ transcrit.
5. **MDR** : qualification du résumé comparé et des synthèses avant toute diffusion.
