# Norme de Code — Beyond Radio

Ce document définit les règles strictes appliquées au projet **Beyond Radio** (Backend Node.js/Fastify/TypeScript et Frontend Vue 3/TypeScript).

L'objectif est triple :
1. **Lisibilité humaine** : un développeur doit comprendre un fichier en moins d'une minute.
2. **Simplicité** : pas de sur-ingénierie ni d'abstractions « réflexes » typiques du code généré par IA.
3. **Maintenabilité et robustesse** : éliminer les pièges classiques de JavaScript/TypeScript et imposer des garde-fous automatisés.

---

## 1. Limites de taille et de complexité (strictes)

| Critère | Limite maximale | En cas de dépassement |
| :--- | :--- | :--- |
| **Lignes par fichier** | **150 lignes** (lignes physiques totales) | Découper par responsabilité métier (module dédié, composable Vue, sous-composant) |
| **Lignes par fonction / méthode** | **30 lignes** (hors lignes vides et commentaires) | Extraire des sous-fonctions nommées clairement |
| **Complexité cyclomatique** | **8** par fonction | Simplifier les conditions, utiliser des *early returns* ou une table de correspondance |
| **Profondeur d'imbrication** | **3 niveaux** (`if` / `for` / `try`) | Inverser les conditions (*guard clauses*) ou extraire une fonction |
| **Paramètres par fonction** | **3 paramètres** | Regrouper dans un objet typé (`options: FooOptions`) |

> **Principe clé** : on ne découpe pas un fichier arbitrairement pour « passer sous les 150 lignes » ; on le découpe parce qu'il faisait déjà plusieurs choses différentes.

---

## 2. Style humain & simplicité (anti-code IA)

- **Une responsabilité par fichier, une action par fonction.**
- **KISS & YAGNI** :
  - Ne pas écrire de code « pour plus tard » ou de hooks/interfaces spéculatifs sans besoin actuel.
  - Ne pas créer une `class` quand un module de fonctions simples suffit.
  - Ne pas créer d'interfaces `*Like` inutiles si le type concret ou une petite interface ciblée suffit.
- **Commentaires sobres et utiles** :
  - Commenter uniquement le **pourquoi** (contrainte métier, subtilité réseau/cPanel, contournement documenté).
  - Ne jamais commenter l'évident (`// Incrémente l'index`, `// Retourne la liste`).
  - Pas de bannières décoratives (`// ========== ... ==========`).
  - Pas de JSDoc qui répète simplement les noms et types déjà visibles en TypeScript.
- **Nommage explicite** :
  - Code (variables, fonctions, types, fichiers) en **anglais** cohérent ; messages utilisateur / erreurs API en **français** (convention du projet).
  - Éviter les abréviations opaques (`idx`, `res`, `v`, `s`, `cb`, `mgr`) au profit de noms clairs (`index`, `response`, `track`, `headerValue`).
  - Les booléens commencent par `is`, `has`, `can`, `should` (`isPlaying`, `hasNextTrack`).
- **Pas de nombres magiques** : toute valeur métier ou technique non triviale (`30`, `5000`, `128000`, `200`) devient une constante nommée en `UPPER_SNAKE_CASE` (`ADMIN_PASSWORD_LENGTH`, `POLL_INTERVAL_MS`).

---

## 3. Règles strictes JavaScript & TypeScript

### Variables et données
- `var` **interdit**. Utiliser `const` par défaut, `let` uniquement si la variable est réassignée.
- Ne jamais muter les paramètres passés à une fonction ni les états partagés de manière implicite.
- Utiliser des structures de données simples (`Map`, `Set`, tableaux immuables quand c'est plus clair).

### Égalité et coercition
- `===` et `!==` **obligatoires** (jamais `==` ni `!=`).
- Pas de coercition implicite ambiguë : préférer `value !== undefined`, `items.length > 0`, `Boolean(x)`.

### Typage TypeScript strict
- `any` **strictement interdit** (utiliser `unknown` + garde de type ou schéma Zod).
- Assertions `as Type` évitées au maximum (autorisées uniquement si justifiées par un commentaire).
- Opérateur `!` (*non-null assertion*) **interdit**.
- Types de retour **explicites** sur toutes les fonctions exportées.
- Options `tsconfig.json` activées partout :
  - `strict: true`
  - `noUnusedLocals: true`
  - `noUnusedParameters: true`
  - `noImplicitReturns: true`
  - `noFallthroughCasesInSwitch: true`
  - `noUncheckedIndexedAccess: true`

### Contrôle de flux
- Accolades `{}` **obligatoires** pour tous les blocs `if`, `else`, `for`, `while` (pas de `if (x) return;` sur une ligne sans accolades).
- Privilégier les **retours anticipés** (*early returns*) plutôt que des blocs `else` imbriqués.
- **Pas de ternaires imbriqués** (`a ? b : c ? d : e` interdit).
- Toujours couvrir tous les cas dans un `switch` (ou gérer explicitement `default`).

### Asynchrone et gestion d'erreurs
- **Aucune promesse flottante** : toute `Promise` doit être `await`ée, retournée, ou explicitement gérée avec `.catch(...)`.
- Pas de mot-clé `async` sur une fonction qui n'utilise pas `await` (sauf contrat d'interface imposé).
- **Aucun `catch` vide ou silencieux** : toute erreur capturée doit être loguée, transformée ou gérée explicitement.
- Typer les erreurs en `unknown` et extraire le message via un helper dédié (`error instanceof Error ? error.message : String(error)`).

### Effets de bord et cycle de vie
- Séparer autant que possible la **logique pure** (calculs, parsing, tri, formatage) des **effets de bord** (système de fichiers, HTTP, timers, DOM).
- Pas de `console.log` en production côté backend : utiliser le logger Fastify (`app.log` / `request.log`).
- Tout timer (`setInterval`, `setTimeout`), stream ou watcher créé doit avoir son nettoyage explicite (`clearInterval`, `close()`, `onUnmounted`).

---

## 4. Règles spécifiques Vue 3 (Frontend)

- Utiliser exclusivement `<script setup lang="ts">`.
- Ordre uniforme des sections dans chaque `.vue` :
  1. `<script setup lang="ts">`
  2. `<template>`
  3. `<style scoped>` (si nécessaire)
- **Composants fins** : un composant `.vue` gère l'affichage et les interactions UI. La logique métier (polling, appels API, état complexe, gestion audio) est extraite dans des **composables** (`src/composables/use*.ts`).
- `defineProps<{ ... }>()` et `defineEmits<{ ... }>()` typés en TypeScript pur.
- Ne jamais muter une prop directement.
- Pas de logique complexe dans le `<template>` : utiliser des `computed` ou des fonctions nommées.

---

## 5. Tests et validation

- Les tests restent simples, lisibles et structurés en **Arrange / Act / Assert**.
- On teste le **comportement observable**, pas les détails d'implémentation privés.
- Chaque fichier modifié lors d'une revue doit passer :
  1. `lint` (ESLint avec ces règles en erreur)
  2. `typecheck` (`tsc --noEmit` / `vue-tsc --noEmit`)
  3. `test` (Vitest)
  4. `build`

---

## 6. Règles ESLint correspondantes

Les limites quantifiables de cette norme sont destinées à être vérifiées automatiquement via ESLint :

- `max-lines: ["error", { max: 150, skipBlankLines: false, skipComments: false }]`
- `max-lines-per-function: ["error", { max: 30, skipBlankLines: true, skipComments: true }]`
- `complexity: ["error", 8]`
- `max-depth: ["error", 3]`
- `max-params: ["error", 3]`
- `curly: ["error", "all"]`
- `eqeqeq: ["error", "always"]`
- `no-var: "error"`, `prefer-const: "error"`
- `no-nested-ternary: "error"`
- `no-empty: "error"`
- `@typescript-eslint/no-explicit-any: "error"`
- `@typescript-eslint/no-non-null-assertion: "error"`
- `@typescript-eslint/explicit-function-return-type: "error"` (sur fonctions exportées / modules TS)
- `@typescript-eslint/no-floating-promises: "error"`
- `@typescript-eslint/no-unused-vars: "error"`
