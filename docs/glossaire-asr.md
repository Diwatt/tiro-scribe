# Glossaire ASR

Les termes techniques du pipeline de transcription, et les classes de l'app
qui les portent. Une phrase chacun — le détail vit dans le code et dans
`docs/handoff-turbo.md`.

## Termes techniques

| Terme | Ce que c'est |
|---|---|
| **ASR** | Automatic Speech Recognition — la transcription automatique de la parole en texte. |
| **Fenêtre (window)** | Le bloc d'audio que le modèle traite d'un coup : 30 s de son à 16 kHz pour Whisper. |
| **Waveform** | Le son sous forme de nombres : la pression de l'air échantillonnée, entre −1 et 1. |
| **Encoder** | La première moitié du modèle : elle « écoute » la fenêtre et la résume en nombres que la seconde moitié peut lire. |
| **Token** | L'unité de texte du modèle : un mot, un morceau de mot ou un marqueur spécial. Le modèle ne manipule que des numéros de tokens. |
| **Vocabulaire** | La table qui relie chaque token à son numéro (ex. « bonjour » = 27 868). |
| **Added tokens** | Les tokens spéciaux d'un modèle Whisper : début de transcription, langue, tâche, timestamps. Ils ne produisent jamais de texte. |
| **Logits** | Les scores que le modèle donne à chaque token possible pour la suite : le plus haut score est le choix du modèle. |
| **Argmax** | Prendre le token au score le plus haut — la décision la plus probable, sans hasard. |
| **Décodage glouton (greedy)** | Générer le texte mot à mot en gardant toujours le meilleur choix du moment. |
| **decode_step** | Une étape de génération : le modèle lit le token courant et produit les scores du suivant. |
| **Cache** | La mémoire interne du modèle pendant la génération : ce qui a déjà été dit y reste, chaque nouveau mot s'y ajoute. |
| **fill_cross_kv** | L'opération qui écrit le résumé audio de l'encoder dans la mémoire du modèle, une fois par fenêtre. |
| **Masques (write/active)** | Deux listes de 0/1 qui disent au modèle où écrire le nouveau mot et quelles cases de sa mémoire sont vivantes. |
| **Timestamp** | Un token daté (« 12,5 s ») que Whisper place entre les segments : il découpe la transcription en morceaux chronologiques. |
| **Prompt** | Les premiers tokens imposés au modèle pour ouvrir une fenêtre : début, langue, tâche « transcrire ». |
| **EOS** | End Of Sequence — le token qui signale « c'est fini », il referme la transcription. |
| **BPE octets (byte-level)** | La façon dont Whisper découpe le texte : en morceaux d'octets, ce qui préserve les accents (là où un vocabulaire Parakeet les casse). |
| **Boucle (loop)** | Le défaut du décodage glouton : le modèle répète le même mot ou la même phrase à l'infini. Détecté par deux gardes (bloc de tokens répété, tokens qui se réutilisent trop). |
| **Ratio de compression** | Le garde-fou de Whisper contre les boucles : si les derniers mots réutilisent trop les mêmes caractères, le texte tourne en rond. |
| **Teacher forcing** | Technique de comparaison : on rejoue les tokens produits par un modèle de référence pour vérifier que le modèle du téléphone produit les mêmes. |
| **WER** | Word Error Rate — le taux de mots faux d'une transcription, la mesure de qualité ASR. |
| **RTF** | Real-Time Factor — la durée de calcul divisée par la durée d'audio : 0,1 = dix fois plus rapide que le son. |
| **Diarisation** | Savoir qui parle quand : chaque segment de texte est attribué à un locuteur (thérapeute ou patient). |
| **Cut (coupe)** | Découper l'enregistrement en phrases parlées aux pauses (`src/Pipeline/Cut/`) : chaque phrase audio coupée devient l'entrée d'une inférence ASR. |
| **Waiting** | L'état d'une décision ou d'une réponse du budget qui attend au lieu de tourner — jamais « deferred ». |
| **WaitingFor** | Ce qu'une attente attend : le chargeur (`Charging`), la fraîcheur du téléphone (`Cooling`), la fin de la séance (`RecordingEnd`). |
| **ExecuTorch / .pte** | Le moteur qui fait tourner le modèle sur le téléphone, et le format de fichier du modèle exporté. |

## Correspondances code ↔ modèle (.pte)

| Dans le code | Terme standard / machine |
|---|---|
| `WhisperModel.encode(audio)` | l'encoder du modèle (méthode `forward`) |
| `WhisperModel.prepareDecoding(encodings)` | remplir le cache KV cross-attention (méthode `fill_cross_kv`) |
| `WhisperModel.computeNextTokenScores(token, position)` | une étape de décodage, renvoie les logits (méthode `decode_step`) |
| `NextTokenRules.decideNextToken(scores, …)` | décodage glouton (argmax) + confiance : choisit le token et mesure sa probabilité en une seule passe |
| `NextTokenScores` | les logits du pas : le score de chaque token du vocabulaire |
| `DecoderStepTensors` | les entrées d'un pas : token, position, masques d'écriture et de vivacité |

## Les classes de l'app (famille Whisper, `src/InferenceModel/Asr/Whisper/`)

| Classe | Rôle |
|---|---|
| `WhisperTranscriber` | Transcrit une fenêtre de 30 s en segments datés : encoder, générer mot à mot, découper par timestamps, arrêter à temps. |
| `WhisperModel` | Le modèle chargé : le programme d'encodage + le programme à mémoire, et leurs trois opérations. |
| `DecoderStepTensors` | Les réglages réutilisés d'une étape de génération à la suivante : quel token, où, quelles cases de mémoire. |
| `WhisperTokenDecoder` | Transforme les numéros de tokens en texte lisible, accents compris. |
| `WhisperModelSettings` | Les réglages et marqueurs lus dans les fichiers du modèle (EOS, timestamps, tokens interdits, langues). |
| `NextTokenRules` | En une seule passe sur les scores : découpe les zones permises, applique la règle de masse, choisit le token et mesure sa confiance. |
| `TimestampRules` | La grammaire des timestamps : ouvrir, fermer, jamais revenir en arrière — rend les zones permises du vocabulaire. |
| `ForbiddenTokens` | Les tokens que le modèle ne doit jamais produire (test d'appartenance, plus de masquage). |
| `AllowedNextTokens` | Les deux plages de tokens permises pour un pas : côté texte et côté timestamps. |
| `ChosenToken` | Le résultat d'un pas : le token choisi et sa probabilité (la confiance). |
| `NextTokenScores` | Les scores bruts du pas, sans masquage : les règles les lisent en une passe. |
| `TimestampsMode` | Le mode demandé : transcription avec ou sans timestamps. |

## Le chemin d'un mot dans l'app

1. Le cutter découpe l'audio en phrases parlées (`src/Pipeline/Cut/`).
2. `WhisperTranscriber.transcribe(audio, langue)` fait tourner `WhisperModel`.
3. `NextTokenRules` + `WhisperTokenDecoder` produisent les segments datés.
4. La diarisation attribue chaque segment à un locuteur (`src/Pipeline/Diarize/`).
