# Code repris de l'upstream

Copie **non modifiée** (hormis le chemin de `package.json` dans `version.ts`) de modules de
[olaurendeau/mcp-camptocamp](https://github.com/olaurendeau/mcp-camptocamp) 1.5.0, commit `7f686b7`
(licence MIT, © 2026 Olivier Laurendeau, identique à celle de ce dépôt).

Pourquoi une copie isolée plutôt qu'une fusion : le `search_routes` de l'upstream a un contrat
différent de celui du fork. Les 6 outils du fork restent ceux de `src/tools/` ; seuls les 9 outils
absents du fork sont exposés (`src/upstream/index.ts`) :
`search_outings`, `get_outings`, `outing_stats`, `search_areas`, `get_area`, `search_books`,
`get_book`, `search_articles`, `get_article`.

Ces outils apportent le traitement upstream des textes contributeurs (balises
`[begin/end user-written text]`, titres rétrogradés, coupe à 8000 caractères, images et liens neutralisés).

Les tests correspondants sont dans `tests/upstream/` (chemins d'import adaptés ; un `mockClear`
ajouté dans `concurrency.test.ts` pour vitest 2).

Mise à jour : recopier les fichiers depuis un commit upstream plus récent, relancer `npm test`.
