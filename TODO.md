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
| **Validation d'un modèle** (10/11) | Tout modèle, et toute variante quantifiée, est mesuré **sur les fixtures du domaine et sur le runtime cible** avant tout travail d'intégration. Un WER sur corpus public valide le harnais, pas le modèle. |
| **Langue ASR** (10/11) | Détection restreinte aux langues déclarées à l'onboarding, puis langue imposée au décodage. |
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

---

## 4. Jalons

Ordre impératif jusqu'à M2. Objectif de chaque jalon : rapprocher le moment où une séance réelle traverse l'app sans DevConsole.

### M0 — Stabiliser

- [ ] **Commiter l'arbre de travail par lots** (234 chemins, dont `DekEnvelope` Kotlin / Swift non suivis) : chiffrement v2 · renommage Session → Encounter · écrans et kit UI · diarisation · docs. *Sortie : arbre propre.*
- [ ] **Durabilité de la base** : les écritures sont annulées à la mort du processus (commit kysely-expo perdu, cf. `docs/handoff-asr-langue-anglaise.md` §5). Appliquer le correctif identifié, conserver `KyselyExpoDurability.test.ts` et `DatabaseSurvivalProbe`. *Sortie : le thérapeute survit à un démarrage à froid, sur émulateur et sur device.*
- [ ] **CI** : ajouter `pnpm run type-check` à `ci.yml`.
- [ ] **Dépôt** : retirer `repomix-output.xml` du suivi · examiner `tiro-scribe.sqlite` dans l'historique (commits `993eed9`, `cce9dda`, `cb94f6d`) et décider d'une réécriture · nettoyer la racine (`nohup.out`, `tmp-screen.png`) · supprimer la branche `spike/executorch`.
- [ ] Retirer le mot de passe de dev de `docs/handoff-asr-langue-anglaise.md` avant de le commiter.
- [ ] **Aligner `AGENTS.md`** : fichiers `docs/CONTEXT.md` et `docs/PROGRESS.md` référencés mais inexistants · modèles périmés (Whisper Medium, BERT) · `src/Navigation/` disparu · format de fichier audio v2 · règles contradictoires (constantes de module, suffixes `Manager` et `Error`). Détail : `AUDIT.md` §6.
- [ ] Documenter la raison du patch `react-native-blob-util`.

### M1 — Décision ASR (Whisper large-v3-turbo)

- [ ] **[ARBITRAGE] Écrire les seuils go / no-go avant de mesurer** : taille téléchargée, pic RSS, WER sur fixtures du domaine, RTF, sur Pixel 10a et sur un iPhone physique. En cas d'échec : plan B, sans prolonger le spike.
- [ ] Expliquer l'écart de WER entre le `.pte` (33,2 %) et le pipeline HF (17,7 %) sur les 5 fenêtres corrigées ; hypothèse à tester : le repli par température.
- [ ] Expliquer la saturation de la fenêtre 12 (3 segments de 224 tokens sans fin de séquence).
- [ ] Quantification 8da8w puis 8da4w : taille, WER, vitesse, preuve que les poids sont bien quantifiés dans le `.pte`.
- [ ] Assertion dans les scripts d'export : échec s'il reste des ops non délégués à XNNPACK.
- [ ] Mesure sur device (Pixel 10a, puis iPhone physique) : RTF sur fenêtres pleines, pic mémoire, chargement à froid.
- [ ] Instrumenter la mémoire native par programme : gels de l'émulateur sur les runs longs, fuite suspectée.
- [ ] **Intégration dans l'app**, une fois le go obtenu : exécution Whisper derrière `Runtime` · tokenizer · fenêtre de 30 s (`AsrRunInputBuilder` est à 28 s) · réattribution des mots aux segments VAD par les timestamps Whisper · langue imposée · entrée de catalogue.
- [ ] Retirer le code propre à Parakeet (décodeur TDT, plomberie `predict_lang`, entrée de catalogue) une fois turbo validé sur device.
- [ ] Réévaluer la sélection de l'ASR par device au premier lancement (échelle de modèles, repli automatique) à la lumière de la taille de turbo.

### M2 — Tranche verticale : de l'enregistrement au transcript

*Sortie du jalon : une séance enregistrée au micro s'affiche transcrite, sans DevConsole et sans serveur.*

- [ ] `stop()` crée un `QueueItem` pour l'encounter.
- [ ] **Run d'analyse** qui consomme les `QueueItem`. Première passe : VAD → découpage → ASR → `Transcription` persistée (`SpeechTurn`, bornes des segments, probabilités VAD par fenêtre).
- [ ] Reprise après interruption : `QueueItem.processingOffset` et checkpoint par segment en base.
- [ ] **Destruction de l'audio en fin d'analyse** : exposer un `destroy(path)` natif (Kotlin et Swift) et l'appeler quand toutes les passes sont terminées.
- [ ] Écrans sur données réelles : `HomeScreen`, `TranscriptDetailScreen`, `SubjectsScreen` ; `EncounterSample` ne sert plus qu'à Storybook.
- [ ] **[ARBITRAGE] Catalogue de modèles sans serveur** : comment l'app apprend qu'un modèle existe ou change. Pistes : catalogue embarqué et mis à jour avec l'app · fichier statique hébergé avec les modèles et vérifié par l'app. Puis rendre `EXPO_PUBLIC_API_BASE_URL` non obligatoire et retirer le mock du chemin de release.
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
