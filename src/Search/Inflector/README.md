# Inflector

Noun inflection over normalized tokens (accent-free lowercase output of `SearchTextTokenizer`).

- `AbstractInflector` — contract: `pluralize` and `singularize` return every matching form.
- `EnglishInflector` — reversed-suffix tables ported from Symfony String.
- `FrenchInflector` — regex rules ported from Symfony String.
- `SpanishInflector` — regex rules ported from Symfony String.
- `InflectorResolver` — maps a language tag (`en`, `es`, `fr`) to its inflector, defaulting to French.
- `Value/SuffixRule` — value describing one reversed-suffix English inflection rule.
