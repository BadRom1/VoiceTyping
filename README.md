# VoiceTyping

Entraînement à la frappe par **dictée adaptative**, en français, dans le navigateur.

Une voix lit les mots un par un ; tu tapes le mot courant puis tu valides avec espace. Plus tu tapes vite, plus le mot suivant est annoncé tôt dans le mot en cours, et il l'est toujours avant la fin de celui-ci : il faut écouter en avance tout en tapant. En fin de session : vitesse moyenne, précision, courbe de vitesse par mot et statistiques par lettre, cumulées d'une session à l'autre.

Un **mode apprentissage** débloque les lettres peu à peu, en partant des touches sous les index, pour trois dispositions de clavier : QWERTY, AZERTY et Ergo-L.

Application locale, sans serveur ni compte, sans framework UI.

## Prérequis

- Node.js 24 ou plus récent (le script de génération des clips, en TypeScript, s'exécute sans build) et pnpm
- Un navigateur récent (Firefox ou Chromium)
- Facultatif, pour générer les clips de la voix Piper : Python 3.9 ou plus récent, et ffmpeg avec l'encodeur libopus (sans clips, la voix du navigateur prend le relais)

## Installer, lancer, tester

```sh
pnpm install
pnpm dev          # serveur de développement, adresse affichée dans le terminal
pnpm test         # tests unitaires (Vitest)
pnpm typecheck    # vérification des types (trois tsconfig)
pnpm build        # version statique dans dist/
pnpm preview      # sert dist/ en local
```

`dist/` doit être servi par un serveur HTTP (`pnpm preview` ou n'importe quel serveur statique) : la page ne fonctionne pas ouverte en `file://`. Pour que la version construite ait la voix Piper, génère les clips **avant** `pnpm build` : ils sont copiés depuis `public/clips/`.

Clavier : **Entrée** pour commencer ou recommencer, **espace** pour valider un mot, **Échap** pour abandonner. Tab atteint le choix du mode, celui de la disposition et les boutons de niveau, puis les boutons des statistiques, les bascules des lettres exclues, les liens des crédits et la case « afficher le mot à venir » ; sur un bouton ou un lien, Entrée l'actionne au lieu de lancer une session. Sur un bouton radio ou la case à cocher, Entrée lance la session et les flèches changent le choix.

Pendant la session, le WPM affiché est le WPM glissant brut, mis à jour à chaque validation (0 pendant le premier mot). Le résumé final donne le WPM net.

## Statistiques par lettre

Chaque frappe est rattachée à la lettre qui était **attendue** à cet endroit du mot : taper « r » à la place de « e » compte une erreur pour « e ». Après une lettre oubliée ou en trop, les frappes suivantes du mot sont décalées et ne sont plus comptées pour aucune lettre, jusqu'à ce que la faute soit corrigée ou le mot validé : « bnjour » pour « bonjour » ne coûte une erreur qu'à « o ».

- **Écran de fin**, section « Lettres » : une tuile par lettre tapée pendant la session, avec sa précision en pourcentage (et une teinte : neutre à partir de 95 %, ambre à partir de 85 %, rouge en dessous) et le temps moyen d'une frappe correcte, en millisecondes. La ligne « À travailler » nomme les lettres qui ont au moins 5 essais et une précision inférieure à 95 % : 5 au plus, de la moins précise à la plus précise, puis par nombre d'erreurs décroissant. Elle n'apparaît pas quand aucune lettre n'est dans ce cas. Les boutons « session » et « cumul » basculent entre la session qui vient de finir et le total de toutes les sessions terminées. Le survol d'une tuile donne le nombre d'essais et d'erreurs.
- **Écran d'accueil** : dès qu'un cumul existe, le même tableau, replié sous « Statistiques par lettre », avec un bouton « Réinitialiser » (après confirmation).

Une session abandonnée avec Échap n'est pas comptée. Le cumul est enregistré dans le navigateur (`localStorage`) : il est propre à ce navigateur et à cette adresse, et rien ne quitte la machine.

## Tirage adaptatif

En dictée, une partie des mots est choisie pour faire taper certaines lettres, d'après le cumul des statistiques par lettre. Le tirage se fait en deux temps.

1. **Les lettres visées.** Chaque lettre de la liste de mots reçoit un poids, nul le plus souvent :
   - *pas encore tapée* : une lettre tapée moins de 2 fois (`COVERAGE_TARGET`) pèse 1 (`COVERAGE_WEIGHT`) par occurrence manquante, soit 2 si elle n'a jamais été tapée ;
   - *plus de fautes que les autres* : pour une lettre qui a au moins 5 essais, le taux d'erreur est lissé, erreurs / (essais + 10), puis comparé à la **médiane** de ces taux ; la lettre pèse 20 (`WEAK_WEIGHT`) × l'écart au-dessus de la médiane. Dix points de fautes de plus que la médiane pèsent donc 2, autant qu'une lettre jamais tapée. La mesure est relative : qui fait 5 % de fautes partout n'a aucune lettre visée pour cette raison, et pour qui n'en fait presque pas, toute lettre fautive ressort.
2. **Le mot.** Avec une probabilité de 55 % (`FOCUS_SHARE`), et s'il y a au moins une lettre visée, une lettre est tirée au prorata des poids, puis un mot au hasard parmi ceux qui la contiennent. Sinon, le mot est tiré uniformément dans la liste. Au moins 45 % des mots restent donc ordinaires, quel que soit le profil, et sans lettre visée le tirage est uniforme.

Un mot ne revient jamais dans les 30 tirages suivants : au plus une fois par session de 30 mots. Les mots déjà tirés mais pas encore comptés dans le cumul (qui n'est mis à jour qu'en fin de session) comptent comme tapés : une lettre rare n'est plus visée dès qu'elle est sortie deux fois, même au cours d'une longue session.

Sur l'accueil, en dictée, une ligne nomme les lettres visées, les plus lourdes d'abord : « Mots favorisés — pas encore tapées : ï, à, û · plus de fautes : g, q » (5 lettres au plus par catégorie). Ce sont exactement celles du tirage ; la ligne disparaît quand il n'y en a pas. Le tableau « À travailler » des statistiques garde, lui, sa règle absolue (précision inférieure à 95 %).

Mesuré par les tests sur la vraie liste, pour des sessions de 30 mots, sur 150 simulations :

| Situation                                                              | Mesure                                   |
| ---------------------------------------------------------------------- | ---------------------------------------- |
| Profil vide : toutes les lettres rencontrées après 1 / 2 / 4 sessions  | 1 % / 99 % / 100 % des simulations       |
| Profil vide : chaque lettre tapée 2 fois après 2 / 4 sessions          | 58 % / 100 % des simulations             |
| Profil vide : mots contenant une lettre rare, sessions 1 à 4           | 33 %, 34 %, 8 %, 7 % (au hasard : 6,5 %) |
| Profil existant (40 sessions au hasard) : mots contenant une lettre rare | 10 % à la première session             |
| Première session de 100 mots : « maïs », seul mot en « ï »             | 2 fois dans 98 % des cas, 3 sinon         |
| 5 % de fautes partout, 15 % sur « g » et « q »                         | ces mots sortent 2,9 fois plus qu'au hasard |
| 2 % de fautes partout, 15 % sur « ç » et « y »                         | ces mots sortent 11,6 fois plus qu'au hasard |

Une lettre « rare » est ici une lettre présente dans 12 mots au plus : à â ç î ï ô œ û y z.

Limites :

- la liste ne contient aucun mot avec « k » ni « w », qui ne sont donc jamais visées en dictée, même si le mode apprentissage les a fait taper ;
- les simulations de couverture supposent une frappe sans faute ; une frappe décalée (lettre oubliée ou en trop) ne compte pour aucune lettre, et la couverture réelle est un peu plus lente ;
- viser une lettre très fréquente change peu le tirage : « e » est déjà dans deux mots sur trois ;
- un mot abandonné avec Échap n'est pas compté dans le cumul, mais reste compté comme tiré jusqu'à la fin de session suivante.

`?adaptive=0` revient au tirage uniforme et retire la ligne de l'accueil. Le mode apprentissage n'est pas concerné.

## Lettres exclues

Certaines lettres n'ont pas de touche sur tous les claviers. Sur l'accueil, « Lettres exclues » propose une bascule par lettre de la liste hors a–z (à â ç é è ê î ï ô œ û), avec le nombre de mots qu'elle retire (« œ — 6 mots »). **« œ » est exclue par défaut.**

Les mots contenant une lettre exclue sont retirés de la liste avant tout le reste : ils ne sont plus proposés en dictée (tirage adaptatif ou uniforme) ni en apprentissage, la lettre n'est plus visée, et elle disparaît du dernier niveau d'apprentissage. Les statistiques déjà enregistrées pour elle restent affichées. En mode Piper, rien n'est à régénérer : les clips des mots retirés restent simplement inutilisés.

Le choix est enregistré dans le navigateur (`localStorage`). Changer une bascule **recharge la page** : c'est la façon la plus simple de reconstruire tout ce qui dépend de la liste. `?exclude=œï` impose l'exclusion pour cette ouverture, `?exclude=` n'exclut rien ; les caractères qui ne sont pas des lettres hors a–z de la liste sont ignorés. Si une bascule est changée alors que l'URL porte `exclude`, le paramètre est retiré au rechargement, sans quoi il l'emporterait sur le choix qui vient d'être fait. Si l'exclusion ne laissait aucun mot, elle serait ignorée et l'application le signalerait.

## Mode apprentissage

Sur l'écran d'accueil, « Apprentissage » remplace la dictée de mots tirés au hasard par un débloquage progressif des lettres, comme le font keybr et d'autres applications d'apprentissage : les lettres sont débloquées par niveaux, et une session ne fait taper que les lettres déjà débloquées. La disposition du clavier se choisit juste en dessous : **QWERTY**, **AZERTY** ou **Ergo-L** (1.0.0).

**Ordre des lettres.** Il est calculé à partir de la position des doigts sur la grille de la disposition (3 rangées de 10 touches), pas écrit à la main : la rangée de repos d'abord, puis celle du haut, puis celle du bas ; dans chaque rangée, les index, les majeurs, les annulaires, les auriculaires, et enfin la colonne intérieure que les index vont chercher. Chaque niveau apporte une ou deux lettres (une par main) ; les touches qui ne sont pas des lettres sont sautées.

| Disposition | Niveaux 1 à 15                                               |
| ----------- | ------------------------------------------------------------ |
| QWERTY      | fj, dk, sl, a, gh, ru, ei, wo, qp, ty, vm, c, x, z, bn       |
| AZERTY      | fj, dk, sl, qm, gh, ru, ei, zo, ap, ty, v, c, x, w, bn       |
| Ergo-L      | nr, et, si, au, fl, pm, od, c, qy, wj, vh, g, x, zk, b       |

Le **niveau 16** est le même pour les trois : toutes les lettres accentuées de la liste de mots (é è ê à ç î ô…), sauf les [lettres exclues](#lettres-exclues). Elles viennent en dernier parce que leur saisie dépend de la disposition : rangée des chiffres en AZERTY, touche morte ★ en Ergo-L, variante internationale en QWERTY. Le schéma du clavier ne les montre pas.

**Ce qu'on tape.** Tant que les lettres débloquées forment moins de 15 mots de la liste, il n'y a pas assez de vrais mots : la session propose des **suites de lettres** de 2 à 5 lettres (uniquement des suites quand aucun mot n'est possible, moitié suites, moitié mots entre 1 et 14 mots). Ces suites ne sont **pas dictées** — l'écran l'indique sous le mot — alors que les vrais mots le sont comme en dictée. À partir de 15 mots, la session est faite de vrais mots, dont environ 70 % visent une lettre nouvelle du niveau. Ergo-L y arrive bien plus tôt qu'AZERTY ou QWERTY, ses voyelles étant sur la rangée de repos : niveau 3 (24 mots), contre le niveau 7 en AZERTY (53 mots) et en QWERTY (60 mots).

Exception : la liste ne contient aucun mot avec « k » ni « w ». Une lettre nouvelle qu'aucun mot possible ne contient est travaillée sur des suites de lettres, quel que soit le niveau ; sans cela son niveau ne pourrait jamais être réussi. C'est le cas de « w » (QWERTY niveau 8, Ergo-L niveau 10, AZERTY niveau 14) et de « k » (Ergo-L niveau 14).

**Passer au niveau suivant.** Un niveau se valide sur une seule session, terminée (pas abandonnée). Il est réussi si :

- la précision de la session atteint 90 % ;
- chaque lettre nouvelle a été tapée au moins 5 fois ;
- chaque lettre nouvelle a au plus une faute, ou une précision d'au moins 90 % : une faute est toujours tolérée, 3 fautes sur 30 essais passent, 2 fautes sur 8 essais bloquent.

Les essais sont comptés comme dans les statistiques par lettre : seules comptent les frappes alignées. Après une lettre oubliée ou en trop, ce qui est tapé ensuite dans le mot ne compte pour aucune lettre tant que la faute n'est pas corrigée — continuer à taper après une faute non corrigée ne donne donc aucun essai. Pour le niveau des accents, toutes les lettres ne peuvent pas apparaître en une session : seules celles qui sont apparues sont jugées (même tolérance), avec au moins 5 essais sur l'ensemble.

Il faut assez de frappes pour cela : avec les 30 mots par défaut, une frappe sans faute donne ses 5 essais à chaque lettre nouvelle dans au moins 97 % des sessions, à tous les niveaux des trois dispositions (un test le vérifie sur la vraie liste). Avec une session raccourcie par `?words=`, ce n'est plus garanti : en dessous de 15 mots, l'accueil prévient que la session est trop courte pour valider un niveau.

L'écran de fin annonce « Niveau k réussi — nouvelles lettres : … » ou dit ce qui manque (« Encore un effort : j 82 % (objectif 90 %), k 3 essais (minimum 5) »). Entrée relance une session au niveau courant.

**Régler le niveau à la main.** Les boutons « Niveau précédent » et « Niveau suivant » de l'accueil déplacent le niveau sans condition : utile pour sauter les lettres déjà connues ou revenir en arrière.

**Ce qui est mémorisé.** Le niveau atteint est enregistré par disposition dans le navigateur (`localStorage`), comme le dernier mode et la dernière disposition choisis. Les statistiques par lettre continuent d'être cumulées, tous modes confondus.

## Paramètres d'URL

| Paramètre  | Valeurs                     | Défaut  | Effet                                                                           |
| ---------- | --------------------------- | ------- | ------------------------------------------------------------------------------- |
| `speech`   | `piper`, `synth`            | `piper` | `piper` : clips pré-générés. `synth` : force la synthèse vocale du navigateur   |
| `words`    | entier ≥ 1                  | `30`    | Nombre de mots de la session (valeur invalide : 30)                             |
| `showNext` | `1`, `0`                    | —       | État initial de « afficher le mot à venir » ; sinon le dernier choix, mémorisé  |
| `lead`     | entier 0 à 2000             | `450`   | Avance visée de l'annonce, en millisecondes (valeur invalide : 450)             |
| `debug`    | `1`                         | —       | Panneau de latence (voir plus bas)                                              |
| `mode`     | `dictation`, `learn`        | —       | Mode à l'ouverture ; sinon le dernier choix, mémorisé (`dictation` au départ)   |
| `layout`   | `qwerty`, `azerty`, `ergol` | —       | Disposition du mode apprentissage ; sinon le dernier choix (`azerty` au départ) |
| `adaptive` | `0`                         | —       | `0` : tirage uniforme en dictée, sans le tirage adaptatif                       |
| `exclude`  | lettres hors a–z, ou vide   | —       | Lettres exclues pour cette ouverture ; sinon le choix mémorisé (`œ` au départ)  |

Exemples : `http://localhost:5173/?words=50&debug=1`, `http://localhost:5173/?speech=synth&mode=learn&layout=ergol`

Toute autre valeur de `speech` vaut `piper`. Sans clips (clone sans `pnpm generate-clips`), le mode `piper` l'indique à l'écran et se replie sur la synthèse vocale du navigateur : voir [Voix Piper](#voix-piper).

`mode`, `layout` et `exclude` ne fixent que l'état de départ : ils ne sont pas enregistrés, et un choix fait ensuite sur la page l'est.

`lead` se règle à l'oreille : plus la valeur est grande, plus le mot suivant est annoncé tôt dans le mot en cours (`?lead=600`), plus elle est petite, plus il l'est tard (`?lead=300`).

### Mode `synth` : démarrage rapide

C'est la voix du navigateur : celle que force `?speech=synth`, et celle qui sert de repli au mode `piper` quand les clips manquent — un clone tout juste installé parle donc avec elle, sans rien ajouter à l'URL. Rien à installer côté projet, mais la voix et sa qualité dépendent du système. Sous Linux, Firefox passe par speech-dispatcher et a besoin d'une voix française :

```sh
sudo apt install speech-dispatcher espeak-ng
```

Sans synthèse vocale dans le navigateur, l'application l'indique à l'écran et reste muette.

### Latence affichée avec `debug=1`

Pour chaque mot : le temps entre la demande d'annonce (`speak()`) et le début estimé du son, et la part de ce temps passée à attendre la fin du mot précédent (« attente de file »).

- `piper` : attente éventuelle du chargement du clip et de la reprise du contexte audio, délai jusqu'à l'instant de lecture planifié, plus la latence de sortie **déclarée par le navigateur** (`outputLatency`, à défaut `baseLatency`).
- `synth` : délai jusqu'à l'évènement `start` de l'énoncé.

Ce n'est pas une mesure acoustique : rien n'est capté au micro. La latence réelle du matériel (carte son, enceintes, Bluetooth) n'est connue que par ce que le navigateur en déclare, et le silence éventuel en début de son synthétisé par le navigateur n'est pas compté.

## Voix Piper

[Piper](https://github.com/OHF-Voice/piper1-gpl) est un synthétiseur vocal neuronal local. Les clips sont générés une fois pour toutes, puis l'application les joue sans délai de synthèse.

### Installer Piper (Ubuntu)

Piper s'installe dans un environnement virtuel Python placé dans `.venv`, à la racine du dépôt ; ffmpeg, qui encode les clips en Opus, vient du système :

```sh
sudo apt install python3-venv ffmpeg
python3 -m venv .venv
.venv/bin/pip install piper-tts
.venv/bin/python -m piper.download_voices fr_FR-siwis-medium --data-dir .piper-voices
```

La dernière commande télécharge la voix française (environ 60 Mo) dans `.piper-voices`.

### Générer les clips

```sh
pnpm generate-clips
```

Le script écrit un fichier `.opus` par mot de `src/infrastructure/words/mots.json` dans `public/clips/`, ainsi que `manifest.json`. Recharge ensuite l'application : `piper` étant le mode par défaut, les clips sont joués sans rien ajouter à l'URL.

Chaque mot est synthétisé par Piper en WAV, puis encodé par ffmpeg en **Opus** (conteneur Ogg, mono, 32 kb/s) ; le WAV intermédiaire est supprimé. Les 1000 clips pèsent environ 3 Mo, contre 36 Mo en WAV.

- Reprise : relancer la commande ne génère que les clips manquants (une interruption par Ctrl-C conserve ceux déjà faits) ; `--force` régénère tout.
- Après une interruption ou une erreur en cours de route, le dossier ne garde que des clips complets, tous listés dans le manifest : les fichiers intermédiaires (`.part`, `.wav`) sont supprimés avant la sortie.
- `--concurrency N` : nombre de processus Piper (par défaut la moitié des CPU).
- Le code de sortie est non nul si des mots ont échoué ; ils sont listés.
- Les clips des mots retirés de la liste sont supprimés.
- Un dossier rempli par une ancienne version du script (clips `.wav`) est migré tout seul : tous les clips sont régénérés en Opus et les `.wav` supprimés.
- Sans ffmpeg, ou avec un ffmpeg sans libopus, le script s'arrête avant toute synthèse, sans toucher au dossier (ni le créer s'il n'existe pas).

**Compatibilité.** Les clips sont décodés par Web Audio (`decodeAudioData`). Firefox et Chromium décodent l'Ogg/Opus ; Safari seulement dans ses versions récentes (non testé ici). Un navigateur qui ne sait pas décoder un clip lit le mot avec sa propre synthèse vocale, comme pour un clip manquant.

Si des clips manquent, l'application l'indique et lit les mots concernés avec la synthèse du navigateur.

Réglages par variables d'environnement :

| Variable         | Défaut                                          | Rôle                                            |
| ---------------- | ----------------------------------------------- | ----------------------------------------------- |
| `PIPER_PYTHON`   | `.venv/bin/python` s'il existe, sinon `python3` | Interpréteur Python disposant du module `piper` |
| `PIPER_VOICE`    | `fr_FR-siwis-medium`                            | Nom de la voix, ou chemin d'un fichier `.onnx`  |
| `PIPER_DATA_DIR` | `.piper-voices`                                 | Dossier contenant les voix téléchargées         |
| `FFMPEG`         | `ffmpeg`                                        | Exécutable ffmpeg, compilé avec libopus         |

Exemple avec une autre voix (tous les clips sont alors régénérés) :

```sh
.venv/bin/python -m piper.download_voices fr_FR-tom-medium --data-dir .piper-voices
env PIPER_VOICE=fr_FR-tom-medium pnpm generate-clips
```

Une autre voix a sa propre licence et son propre jeu de données : avant de publier ses clips, vérifie-les et adapte les [crédits](#crédits-et-licences), dans ce fichier et dans `src/infrastructure/ui/voice-credit.ts`.

## Déploiement (GitHub Pages)

Le workflow `.github/workflows/deploy.yml` publie le site à chaque `push` sur `main`. Une seule chose est à faire à la main, une fois : dans les réglages du dépôt, **Settings → Pages → Build and deployment → Source : « GitHub Actions »**.

Trois jobs s'enchaînent :

1. `test` : `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`. S'il échoue, rien n'est publié.
2. `build` : installe Piper (`piper-tts`, version épinglée dans le workflow) et ffmpeg, télécharge la voix, lance `pnpm generate-clips`, puis `pnpm build` avec comme base Vite le chemin du site fourni par `actions/configure-pages` (`/VoiceTyping/` pour un site de projet), et envoie `dist/` comme artefact Pages.
3. `deploy` : publie cet artefact dans l'environnement `github-pages`.

Les clips ne sont pas dans le dépôt : ils sont **régénérés en CI et mis en cache**. La clé du cache dépend de tout ce qui les détermine : la liste de mots, les scripts de génération, la voix et la version de Piper. Tant que rien de cela ne change, les clips sont repris du cache et la génération n'a rien à faire. Si seule la liste de mots change, les clips de la liste précédente sont repris et seuls les nouveaux mots sont synthétisés. La voix (environ 60 Mo) a son propre cache.

Lancement manuel : onglet **Actions → Déploiement GitHub Pages → Run workflow**, ou `gh workflow run deploy.yml`. Deux déploiements ne tournent jamais en même temps, et un déploiement en cours n'est pas annulé par le suivant.

Pour reproduire en local le build d'un site de projet : `pnpm build --base=/VoiceTyping/`.

## Architecture

Architecture hexagonale en trois couches, dans `src/` :

- `domain/` : le métier pur (`Word`, qui sait s'il est dicté ou seulement affiché, `TypingSession` et son journal de frappes, `PacingPolicy`, `LetterStats`, `letterTargets` et `AdaptiveWordPicker` (quelles lettres viser, quel mot dicter), `withoutLetters` (liste sans les lettres exclues), calculs de WPM ; pour l'apprentissage : `KeyboardLayout` et le registre des trois dispositions, `Curriculum` et `Lesson`, `LessonWordPicker` et `drillSequence` (quoi faire taper), `evaluateLesson` (niveau réussi ou non), `LearningProgress`). Aucune dépendance.
- `application/` : les cas d'usage (`StartSession`, `OnKeystroke`, `GetLetterStats`, `ResetLetterStats`, `GetWordFocus`, `GetLearningState`, `SetLearningLevel`) et les six **ports** qu'ils attendent de l'extérieur : `SpeechPort` (dire un mot), `ClockPort` (l'heure, pour horodater les frappes), `WordSourcePort` (le mot suivant), `LetterStatsStorePort` (charger et enregistrer le cumul des statistiques par lettre), `LessonWordSourcePort` (ce qu'une leçon fait taper : un mot dicté ou une suite de lettres non dictée), `LearningProgressPort` (charger et enregistrer le niveau atteint par disposition). Ne dépend que du domaine.
- `infrastructure/` : les adaptateurs. Horloge (`performance.now()`), mots (choix de la liste sans les lettres exclues, tirage adaptatif, tirage uniforme, tampon d'avance, tirage par leçon qui n'apporte que le hasard et la liste), parole (synthèse du navigateur, clips Piper), stockage (`localStorage`), interface DOM, lecture des paramètres d'URL.

`src/main.ts` est la racine de composition : il choisit les adaptateurs et les branche sur les cas d'usage, rien d'autre.

**Règle de dépendance** : l'infrastructure connaît l'application et le domaine, jamais l'inverse. Deux garde-fous la font respecter :

- `src/architecture.test.ts` échoue si le domaine ou l'application importe l'infrastructure, un paquet, ou utilise une globale du navigateur, de l'horloge ou du hasard (`document`, `fetch`, `Date`, `Math.random`…) ;
- `tsconfig.core.json` compile ces deux couches sans la bibliothèque DOM : y utiliser une API du navigateur est une erreur de type.

`scripts/` contient la génération des clips : `generate-clips.ts` (qui pilote Piper puis ffmpeg), sa logique pure testée (`clip-plan.ts`) et `piper_batch.py`.

## Choix techniques

- **Annonce déclenchée par la progression dans le mot, jamais par le temps.** Le mot suivant doit commencer à être dit `leadMs` (450 ms par défaut, réglable par `?lead=`) avant la fin attendue du mot courant, espace de validation compris. Au WPM glissant, une frappe dure `60000 / (5 × WPM)` ms : l'annonce part donc quand il reste `ceil(leadMs / durée d'une frappe)` frappes à faire, soit après `longueur + 1 − frappes restantes` caractères tapés. Sur un mot de 6 lettres : après 5 lettres à 30 WPM, 4 à 60 WPM, 3 à 100 WPM. Un typiste arrêté sur une lettre n'entend rien tant qu'il n'avance pas. Un filet annonce le mot à la validation si le seuil n'a pas été atteint (mot validé trop tôt).
- **Plancher d'une frappe.** Ce seuil est borné entre la 1re lettre et l'avant-dernière : le mot suivant n'est jamais annoncé avant la première frappe du mot courant, donc jamais dans la foulée de la validation du mot précédent. Seule exception, un mot d'1 lettre annonce le suivant dès qu'il devient le mot courant.
- **Limite assumée : les mots courts.** Sur un mot de 2 lettres, l'annonce part forcément à la 1re lettre. À vitesse élevée, il en va de même pour tous les mots courts (4 lettres à 150 WPM) : l'avance réelle est alors plus courte que `leadMs`. C'est le prix de « toujours avant la fin du mot, jamais avant sa première lettre ».
- **Ni minuterie ni boucle de rendu.** Les cas d'usage ne réagissent qu'aux frappes, et la vue ne change qu'à ces moments-là : l'interface est redessinée au démarrage et après chaque touche. `ClockPort` ne sert qu'à horodater les frappes pour les calculs de vitesse.
- **WPM glissant brut** sur les 5 derniers mots hors pause (un mot tapé à moins de 7 WPM est une longue pause, ignorée), borné entre 15 et 150, 30 au départ. Un mot y compte pour les caractères réellement tapés, plafonnés à sa longueur, plus l'espace : un long mot validé après une seule lettre vaut 2 frappes et ne fait pas bondir la vitesse mesurée.
- **WPM de fin de session : net.** Un mot faux compte pour 0 caractère.
- **Précision** = frappes correctes / frappes. L'espace de validation compte (faux si le mot est faux) et Backspace ne rembourse pas les erreurs.
- **Statistiques par caractère accentué distinct.** Une lettre est un caractère Unicode normalisé (NFC) : « é » et « e » ont chacune leur tuile, car ce sont des touches et des gestes différents sur un clavier AZERTY. Majuscules et minuscules sont distinctes pour la même raison. Les caractères tapés en trop, au-delà de la fin du mot, ne sont rattachés à aucune lettre et sont ignorés.
- **Frappes décalées ignorées.** Une frappe n'est comptée pour une lettre que si toutes les positions précédentes du mot sont justes au moment où elle est faite. Sinon (lettre oubliée, lettre en trop), elle est comparée à une lettre que le doigt ne visait pas : elle ne compte ni comme essai, ni comme erreur, ni pour la vitesse. La précision globale de la session, elle, continue de compter toutes les frappes, position par position.
- **Vitesse par lettre : seuil de 2000 ms.** Le temps d'une lettre est le délai depuis la touche précédente, quelle qu'elle soit : lettre, Backspace, accent ou espace de validation (qui sert de repère sans être une lettre). Seules comptent les frappes correctes, et seulement si ce délai ne dépasse pas 2000 ms : au-delà c'est une pause (hésitation, écoute du mot), pas la vitesse du doigt. La toute première frappe d'une session n'a pas de délai. Conséquence assumée : la première lettre d'un mot inclut le temps de réaction au mot.
- **Backspace ne rembourse rien**, ici non plus : la frappe fausse reste comptée pour la lettre attendue, et la lettre retapée compte comme un nouvel essai.
- **Cumul en stockage local, versionné.** Le cumul est un petit objet JSON (`version`, puis quatre compteurs par lettre) sous la clé `voicetyping.letterStats.v1`. Il est lu à chaque affichage de l'accueil et à la fin d'une session ; il est écrit à la fin d'une session (une seule fois) et à la réinitialisation. Contenu illisible ou d'une autre version : le cumul repart de zéro, sans erreur. Une lettre aux compteurs incohérents est écartée seule, les autres sont gardées. Stockage indisponible (navigation privée, quota) : les statistiques de la session s'affichent quand même, seul le cumul n'est pas conservé.
- **Tirage adaptatif derrière un port inchangé.** `WordSourcePort.next()` reste sans paramètre : c'est l'adaptateur `AdaptiveWordSource` qui lit le cumul des statistiques à chaque tirage (une session finie ou une réinitialisation compte aussitôt) ; le choix du mot est délégué à `AdaptiveWordPicker`, fonction pure du domaine dont le hasard est un paramètre. L'adaptateur garde deux mémoires : ses 30 derniers tirages, jamais redonnés, et les mots tirés depuis le dernier changement du cumul (200 au plus), que les statistiques ne connaissent pas encore — il la vide quand le total d'essais du cumul change, ce qui évite de compter deux fois les mots d'une session finie.
- **Insistance bornée par construction.** Le tirage en deux temps (une lettre visée, puis un mot qui la contient) plafonne la part des mots choisis à `FOCUS_SHARE`, quels que soient le profil et la rareté des lettres ; une pondération des mots par rareté faisait revenir « maïs » jusqu'à trois fois par session. 0,55 plutôt que 0,5 : à 0,5, un profil vide ne rencontre toutes les lettres en deux sessions que dans un peu moins de 95 % des cas.
- **Faiblesse relative à la médiane.** Un seuil absolu (95 %) désigne une quinzaine de lettres chez qui fait 5 % de fautes partout, par simple bruit. Le tirage compare donc chaque lettre aux autres, avec un taux lissé pour qu'une faute sur six essais ne pèse pas comme dix sur soixante. Le tableau « À travailler » garde sa règle absolue, plus simple à lire.
- **Lettres exclues : filtrer la liste, recharger la page.** Les mots sont retirés une fois, au câblage, avant de construire les sources, l'alphabet visé et les niveaux d'apprentissage : aucun de ces éléments ne connaît l'exclusion. En contrepartie, un changement recharge la page.
- **Ordre d'apprentissage dérivé de la grille, pas d'une liste par disposition.** Une disposition n'est qu'une donnée : trois rangées de dix touches. Une fonction pure en tire les groupes de lettres (repos → haut → bas ; index → majeurs → annulaires → auriculaires → colonne intérieure, soit les paires de colonnes 4-7, 3-8, 2-9, 1-10, 5-6). Ajouter une disposition, c'est ajouter trois lignes. Limite assumée : l'ordre suit les doigts, pas la fréquence des lettres en français — d'où des premiers niveaux sans voyelle en AZERTY et en QWERTY.
- **Suites de lettres tant qu'il y a moins de 15 vrais mots.** Elles sont tirées par une fonction pure du domaine (le hasard est un paramètre) : 2 à 5 lettres débloquées, au moins une nouvelle, jamais trois fois la même de suite.
- **« Dicté ou non » est porté par le mot.** Un `Word` sait s'il est dicté (`spoken`). Une suite de lettres ne l'est pas : elle n'a pas de clip Piper et la synthèse du navigateur la lirait mal. Les cas d'usage ne la prononcent donc pas (elle est marquée annoncée sans un son), et la vue dit à l'interface si le mot courant et le mot à venir sont dictés. Une suite qui tombe par hasard sur un mot de la liste (« et », « te ») est un mot : elle est dictée. En dictée, tous les mots le sont : rien ne change.
- **La politique de tirage est dans le domaine.** `LessonWordPicker` décide de ce qu'une leçon fait taper : seuil de 15 mots, parts (70 % de tirages visant une lettre nouvelle, moitié de suites sous le seuil), lettre visée d'abord, suite quand aucun mot ne contient la lettre, jamais deux fois le même tirage d'affilée. Le hasard est un paramètre, ce qui rend le tout testable sans navigateur ; son seul état est un cache de la liste filtrée par leçon. L'adaptateur d'infrastructure n'apporte que la liste JSON, `Math.random`, le souvenir du tirage précédent et le préchargement des clips.
- **Chaque lettre nouvelle a sa part des tirages.** Sur un niveau de touches, la lettre visée est tirée d'abord, puis un mot qui la contient : les deux lettres d'un niveau sont travaillées autant l'une que l'autre, même si l'une est bien plus rare (« y » à côté de « t »). Si aucun mot possible ne la contient (« k », « w »), c'est une suite de lettres qui la contient. Au niveau des accents, où aucune lettre n'est exigée, le tirage se fait simplement parmi les mots accentués.
- **Accents au dernier niveau, pour les trois dispositions.** Leur saisie n'est pas une position sur la grille mais dépend de la disposition (rangée des chiffres en AZERTY, touche morte ★ en Ergo-L, variante internationale en QWERTY) : l'application ne cherche pas à les placer. Ce dernier groupe est construit à partir de la liste de mots, pas écrit en dur ; avant lui, 791 des 1000 mots sont possibles.
- **Critère de passage : 90 %, 5 essais par lettre nouvelle, une faute tolérée.** La session doit atteindre 90 % ; chaque lettre nouvelle doit avoir au moins 5 essais et, soit une faute au plus, soit 90 % de précision. Sans la tolérance, une seule faute sur 5 à 9 essais (80 à 89 %) bloquerait le niveau. Le niveau des accents n'exige pas que chaque lettre apparaisse (5 essais sur l'ensemble du groupe, même tolérance par lettre apparue). Une seule session réussie suffit, et le niveau ne redescend jamais tout seul. Un test relie le tirage à ce critère : sur la vraie liste, une session de 30 mots sans faute donne ses 5 essais à chaque lettre nouvelle dans au moins 97 % des cas, à chaque niveau.
- **Pourcentages arrondis vers le bas, partout.** Tuiles, précision de session et message de fin de leçon passent par la même fonction : 89,6 % s'écrit « 89 % », jamais « 90 % » à côté d'un objectif de 90 % manqué, et « 100 % » veut dire sans faute. Une lettre peut en revanche afficher moins de 90 % et passer : c'est la faute tolérée.
- **Niveau réglable à la main.** Le critère est une aide, pas un verrou : deux boutons déplacent le niveau, pour qui connaît déjà sa rangée de repos.
- **Progression en stockage local, par disposition, versionnée** sous la clé `voicetyping.learning.v1` (`version`, puis un niveau par disposition). Contenu illisible ou d'une autre version : niveau 1, sans erreur ; une entrée invalide est écartée seule. Stockage indisponible : le niveau vit en mémoire le temps de la page, et la fin de session s'affiche dans tous les cas. Le niveau d'une session est fixé à son démarrage : le changer à la main ne touche pas la session en cours. À la réussite, le niveau enregistré est relu avant d'être écrit et n'est jamais abaissé : si un autre onglet l'a monté entre-temps, il reste où il est.
- **Préchargement des clips en apprentissage.** Le tampon d'avance de la dictée ne sert pas ici, la leçon pouvant changer d'une session à l'autre : en mode `piper`, le clip d'un mot dicté est préchargé au moment où il est tiré, soit un mot entier avant d'être annoncé.
- **Saisie par évènements `input` et de composition**, pas par `keydown` : indispensable pour les touches mortes (^ ¨) du clavier AZERTY. Seule exception, Backspace est aussi lu sur `keydown`, car le champ de saisie est toujours vide et tous les navigateurs ne signalent pas une suppression sur un champ vide.
- **Homophones retirés de la liste.** Les mots sont dictés sans contexte : la liste ne garde qu'un représentant par groupe d'homophones (« ou » sans « où », « vers » sans « vert » ni « verre ») et aucun mot à prononciation ambiguë (« fils », « plus »). La table des groupes est dans `src/infrastructure/words/homophones.ts` et un test la fait respecter.
- **Clips nommés par hash du mot** (12 premiers caractères hexadécimaux du SHA-1) : aucun accent dans les URL, et un fichier ne peut jamais contenir un autre mot que le sien, même si la liste change. Le manifest associe chaque mot à son fichier ; seul un clip qu'il référence, avec la même voix, est conservé à la reprise.
- **Clips en Opus, 32 kb/s mono.** Un mot isolé dure moins d'une seconde : en Opus il pèse 3 ko en moyenne, onze fois moins qu'en WAV, pour une voix qui reste nette. C'est ce qui rend le site publiable (3 Mo de clips au lieu de 36) et le préchargement quasi instantané. Piper ne sait écrire que du WAV : ffmpeg l'encode ensuite, un processus par clip, dans la même file que la synthèse. Le conteneur est forcé (`-f ogg`), car le clip est écrit sous un nom provisoire (`.part`) puis renommé, et ffmpeg déduirait sinon le format de cette extension. Côté navigateur rien ne dépend du format : l'adaptateur passe les octets à `decodeAudioData`. Limite assumée : pas de variante pour les navigateurs sans Ogg/Opus, qui retombent sur leur synthèse vocale.
- **Clip valide = plus de 512 octets.** Pour une entrée sans audio, ffmpeg écrit les seuls en-têtes Ogg (environ 140 octets) et sort avec le code 0 : le code de sortie ne suffit pas. À 32 kb/s, 512 octets ne contiennent pas un dixième de seconde de son, et le plus court clip de la liste en fait 1400. Le WAV de Piper est contrôlé lui aussi (plus que son en-tête de 44 octets) avant d'être encodé.
- **Piper par défaut, repli automatique sur la voix du navigateur.** Sur le site publié, les clips sont toujours présents (le déploiement les génère) : `piper` est donc le mode par défaut, sans paramètre à ajouter à l'URL. Quand ils manquent (clone sans `pnpm generate-clips`), l'application l'indique et lit les mots avec la synthèse du navigateur ; `?speech=synth` force cette voix même si les clips sont là.
- **Préchargement par lookahead de 3 mots** : les mots sont tirés d'avance et leurs clips décodés avant d'être annoncés, y compris le tout premier. Les clips décodés restent en mémoire sans limite : mille clips courts y tiennent.
- **Repli par mot** : un mot sans clip, ou dont le clip ne se charge pas, est lu par la synthèse du navigateur ; le chargement est retenté la fois suivante.
- **File audio sans dérive.** Les silences de début et de fin de chaque clip sont sautés à la lecture, et un mot en retard sur le précédent est lu plus vite (jusqu'à 1,6 fois, plafond atteint à 600 ms de retard). Échap et un redémarrage coupent la voix ; une annonce ne coupe jamais la précédente.
- **Script batch Python** : `piper_batch.py` importe la bibliothèque `piper` et charge le modèle une seule fois par processus, au lieu d'une fois par mot avec la commande `piper`.
- **Piper est sous licence GPL-3.0.** La bibliothèque n'est utilisée que par ce script de génération, hors ligne (ou en CI) : elle n'est ni importée par l'application ni distribuée avec elle. Seuls les clips produits sont servis ; leur licence est celle de la voix, voir [Crédits et licences](#crédits-et-licences).
- **Crédit de la voix dans la page.** L'attribution exigée par la licence CC BY 4.0 doit accompagner les clips, et le README n'est pas déployé : une ligne en pied de l'écran d'accueil nomme la voix, le jeu de données (avec un lien) et la licence.
- **Clips générés en CI plutôt que versionnés.** 3 Mo de binaires régénérables n'ont rien à faire dans l'historique git : le workflow de déploiement les produit et les garde en cache, avec une clé qui couvre tout ce qui les détermine.

## Crédits et licences

- **Code.** Le code de ce dépôt est sous [licence MIT](LICENSE) : tous les usages sont permis, y compris commerciaux, à condition de conserver la notice de licence. Les clips audio, eux, suivent la licence de la voix ci-dessous.
- **Voix.** Les clips sont synthétisés avec la voix Piper `fr_FR-siwis-medium`, distribuée par [rhasspy/piper-voices](https://huggingface.co/rhasspy/piper-voices) sous licence MIT. Elle a été entraînée sur [The SIWIS French Speech Synthesis Database](https://datashare.ed.ac.uk/handle/10283/2353) (Junichi Yamagishi, Pierre-Edouard Honnet, Philip Garner, Alexandros Lazaridis ; Université d'Édimbourg et Idiap, 2017), publiée sous licence [Creative Commons Attribution 4.0 International (CC BY 4.0)](https://creativecommons.org/licenses/by/4.0/deed.fr). Cette licence autorise la redistribution des clips, à condition de créditer le jeu de données : c'est l'objet de ce paragraphe et de la ligne de crédit affichée au bas de l'écran d'accueil du site.
- **Piper.** Le synthétiseur ([`piper-tts`](https://github.com/OHF-Voice/piper1-gpl)) est sous licence GPL-3.0. Il ne sert qu'à générer les clips et n'est pas distribué avec le site.
- **ffmpeg et libopus** encodent les clips ; eux non plus ne sont pas distribués avec le site.
