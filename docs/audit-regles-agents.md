# Audit des règles d'`AGENTS.md` (08/12/2026)

Contexte : plusieurs règles ont été écrites par des modèles moins puissants qui ont généralisé un cas
particulier. Une règle tient si elle protège **l'intention** : « le nom dit ce que fait la classe ou la
méthode ». Sinon elle se contourne par synonyme et finit par produire du bruit.

Verdicts : **garder** · **reformuler** (intention juste, formulation fausse) · **supprimer** · **à
trancher** (décision de F.). Colonne « Fait » : appliqué dans le lot 9 de `RENAME.md`.

## Nommage et rôles

| Règle | Verdict | Raison | Fait |
|---|---|---|---|
| Acteur « nommé par un nom d'agent » | reformuler | Ce n'était pas une demande de F. Le « -er » forcé contredit le cœur du code (`Throttle`, `PacePolicy`, `StepQueue`). Remplacée par « le mot idiomatique, sinon l'action réelle ». | oui |
| Paire acteur / valeur | reformuler | Il manquait les objets à état pour une passe (`TurnAssembler`, `PreRoll`). Trois catégories, la valeur définie par « uniquement des champs `readonly` » (vérifiable). | oui |
| Liste bannie `Resolver`, `Wrapper`, `Folder`, `Stream`, `Folding` | supprimer | Ce sont des actions ou des choses réelles. Seuls les fourre-tout restent bannis. | oui |
| `Gate`, `Gateway` | garder | Fourre-tout (décision de F.). Ajoutés à `no-noise-naming` (error). | oui |
| `{étape}{sujet}` pour les valeurs | reformuler | Lie les noms à la forme du pipeline et a déjà menti (`TrackWord` pour la référence). Le préfixe dit le rôle ; préfixe d'étape seulement si deux formes coexistent. | oui |
| `Of` après un nom (`cosineOf`) | supprimer | Style Rust, exactement ce que F. refuse. `getXOf` seulement ; un verbe perd son `Of`. `no-of-without-get` (error). | oui |
| « Getters carry the verb » (`getExpiresAt()`) | garder | Cohérent avec le refus de `itemOf()`. Pas d'obligation d'ajouter des getters : un champ `readonly` se lit directement. | — |
| `*Kind` suffix | garder | Décision de F. | — |
| Plus de pluriel dans les noms de type | garder | Les cas rencontrés (`ActiveModelDownloads`) cachaient bien un rôle. | — |
| `nb{Item}s` pour les compteurs | garder | Convention simple et appliquée partout. | — |
| `settle` banni | à trancher | Une règle par verbe ne passe pas à l'échelle. Proposition : la fondre dans « pas de verbe vague » avec 2-3 exemples. | non |

## Fabriques et données

| Règle | Verdict | Raison | Fait |
|---|---|---|---|
| `create()` identité banni | reformuler | Bloquait le nom, pas la forme : `forWords` passait. Désormais toute méthode statique qui se contente de faire suivre ses arguments, quel que soit son nom. `no-identity-static-factory` (error). | oui |
| `no-rust-new-factory` recommandait `Foo.create(...)` | reformuler | Contredisait la règle précédente. Le message recommande maintenant le constructeur. | oui |
| « Pas de `type` pour les données » | reformuler | Empêchait les unions discriminées et forçait des `throw` à l'exécution (`PaceDecision.getPace()`). Les unions de dataclasses sont maintenant autorisées. | oui |
| « Une valeur qui dérive ses champs garde une fabrique » | supprimer | Redondant avec la règle des fabriques. | oui |
| `NO object literals in classes` | à trancher | La règle date d'avant les dataclasses. Elle interdit `{ step, reason }` dans un appel de logger, ce que personne n'applique. Proposition : la limiter aux états initiaux (`INITIAL_STATE`). | non |
| `NO module-level constants` | garder | Les constantes vivent sur leur classe propriétaire. | — |
| `NO all-optional types` | garder | — | — |
| `NO tuple returns` | garder | — | — |

## Commentaires et langue

| Règle | Verdict | Raison | Fait |
|---|---|---|---|
| « Un commentaire = une ligne » | reformuler | Personne ne l'appliquait (le JSDoc de `PacePolicy` faisait ~20 lignes). Désormais : 5 lignes au-dessus d'une classe, 2 au-dessus d'un membre, spec dans les tests et `docs/`. `jsdoc-max-lines` (warning, ~310 cas restants). | oui |
| Pas de français dans le code | garder | `no-french-comment` (warning → error après relecture). | oui |
| « NO JSDoc for simple methods » | garder | — | — |

## Structure

| Règle | Verdict | Raison | Fait |
|---|---|---|---|
| « Never instantiate inside a class » | reformuler | Contredite par tout acteur qui crée un objet de travail ou une valeur. Elle vise désormais les collaborateurs seulement. | oui |
| `NO direct file imports` (barrels) | à trancher | Contournée partout dans `src/Pipeline` (chemins profonds pour éviter les cycles, cf. `RENAME.md`). Soit on l'assume (barrel pour les consommateurs hors domaine, chemins relatifs dedans), soit on casse les cycles. | non |
| `Container.register` en bas de fichier | à trancher | Effet de bord à l'import, l'ordre d'import compte. Fonctionne aujourd'hui ; à surveiller, pas à changer. | non |
| `NO standalone functions` | garder | A produit 4 copies de `getMessageOf` faute de classe d'accueil évidente → `ErrorMessage.describe`. La règle tient si l'on crée la classe au lieu de copier. | oui |

## Règle sur les règles (proposée)

- Chaque règle ast-grep cite dans son YAML la confusion réelle qu'elle évite (commit ou nom). Sans
  exemple, elle reste en *warning*.
- Une règle violée par le cœur historique se tranche dans la semaine : on corrige le code ou on
  supprime la règle.
- `AGENTS.md` garde les principes en une ligne. Les exemples et justifications longues vont ici, dans
  `docs/`.
