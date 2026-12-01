# VoiceTyping

Entraînement à la frappe par **dictée adaptative**, en français, dans le navigateur.

Une voix lit les mots un par un ; tu tapes le mot courant puis tu valides avec espace. Plus tu tapes vite, plus le mot suivant est annoncé tôt dans le mot en cours, et il l'est toujours avant la fin de celui-ci : il faut écouter en avance tout en tapant. En fin de session : vitesse moyenne, précision et courbe de vitesse par mot.

Application locale, sans serveur ni compte, sans framework UI.

## Prérequis

- Node.js 24 ou plus récent (le script de génération des clips, en TypeScript, s'exécute sans build) et pnpm
- Un navigateur récent (Firefox ou Chromium)
- Facultatif, pour la voix Piper : Python 3.9 ou plus récent

## Installer, lancer, tester

```sh
pnpm install
pnpm dev          # serveur de développement, adresse affichée dans le terminal
pnpm test         # tests unitaires (Vitest)
pnpm typecheck    # vérification des types (trois tsconfig)
pnpm build        # version statique dans dist/
pnpm preview      # sert dist/ en local
```

`dist/` doit être servi par un serveur HTTP (`pnpm preview` ou n'importe quel serveur statique) : la page ne fonctionne pas ouverte en `file://`. Pour le mode Piper, génère les clips **avant** `pnpm build` : ils sont copiés depuis `public/clips/`.

Clavier : **Entrée** pour commencer ou recommencer, **espace** pour valider un mot, **Échap** pour abandonner. Tab atteint la case « afficher le mot à venir ».

Pendant la session, le WPM affiché est le WPM glissant brut, mis à jour à chaque validation (0 pendant le premier mot). Le résumé final donne le WPM net.

## Paramètres d'URL

| Paramètre  | Valeurs          | Défaut  | Effet                                                                          |
| ---------- | ---------------- | ------- | ------------------------------------------------------------------------------ |
| `speech`   | `synth`, `piper` | `synth` | `synth` : synthèse vocale du navigateur. `piper` : clips pré-générés           |
| `words`    | entier ≥ 1       | `30`    | Nombre de mots de la session (valeur invalide : 30)                            |
| `showNext` | `1`, `0`         | —       | État initial de « afficher le mot à venir » ; sinon le dernier choix, mémorisé |
| `debug`    | `1`              | —       | Panneau de latence (voir plus bas)                                             |

Exemple : `http://localhost:5173/?speech=piper&words=50&debug=1`

### Mode `synth` : démarrage rapide

Rien à installer côté projet, mais la voix et sa qualité dépendent du système. Sous Linux, Firefox passe par speech-dispatcher et a besoin d'une voix française :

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

Dans un environnement virtuel Python placé dans `.venv`, à la racine du dépôt :

```sh
sudo apt install python3-venv
python3 -m venv .venv
.venv/bin/pip install piper-tts
.venv/bin/python -m piper.download_voices fr_FR-siwis-medium --data-dir .piper-voices
```

La dernière commande télécharge la voix française (environ 60 Mo) dans `.piper-voices`.

### Générer les clips

```sh
pnpm generate-clips
```

Le script écrit un fichier `.wav` par mot de `src/infrastructure/words/mots.json` dans `public/clips/`, ainsi que `manifest.json`. Ouvre ensuite l'application avec `?speech=piper`.

- Reprise : relancer la commande ne génère que les clips manquants (une interruption par Ctrl-C conserve ceux déjà faits) ; `--force` régénère tout.
- `--concurrency N` : nombre de processus Piper (par défaut la moitié des CPU).
- Le code de sortie est non nul si des mots ont échoué ; ils sont listés.
- Les clips des mots retirés de la liste sont supprimés.

Si des clips manquent, l'application l'indique et lit les mots concernés avec la synthèse du navigateur.

Réglages par variables d'environnement :

| Variable         | Défaut                                          | Rôle                                            |
| ---------------- | ----------------------------------------------- | ----------------------------------------------- |
| `PIPER_PYTHON`   | `.venv/bin/python` s'il existe, sinon `python3` | Interpréteur Python disposant du module `piper` |
| `PIPER_VOICE`    | `fr_FR-siwis-medium`                            | Nom de la voix, ou chemin d'un fichier `.onnx`  |
| `PIPER_DATA_DIR` | `.piper-voices`                                 | Dossier contenant les voix téléchargées         |

Exemple avec une autre voix (tous les clips sont alors régénérés) :

```sh
.venv/bin/python -m piper.download_voices fr_FR-tom-medium --data-dir .piper-voices
env PIPER_VOICE=fr_FR-tom-medium pnpm generate-clips
```

## Architecture

Architecture hexagonale en trois couches, dans `src/` :

- `domain/` : le métier pur (`Word`, `TypingSession`, `PacingPolicy`, calculs de WPM). Aucune dépendance.
- `application/` : les cas d'usage (`StartSession`, `OnKeystroke`) et les **ports** qu'ils attendent de l'extérieur : `SpeechPort` (dire un mot), `ClockPort` (l'heure, pour horodater les frappes), `WordSourcePort` (le mot suivant). Ne dépend que du domaine.
- `infrastructure/` : les adaptateurs. Horloge (`performance.now()`), mots (tirage aléatoire, tampon d'avance), parole (synthèse du navigateur, clips Piper), interface DOM, lecture des paramètres d'URL.

`src/main.ts` est la racine de composition : il choisit les adaptateurs et les branche sur les cas d'usage, rien d'autre.

**Règle de dépendance** : l'infrastructure connaît l'application et le domaine, jamais l'inverse. Deux garde-fous la font respecter :

- `src/architecture.test.ts` échoue si le domaine ou l'application importe l'infrastructure, un paquet, ou utilise une globale du navigateur, de l'horloge ou du hasard (`document`, `fetch`, `Date`, `Math.random`…) ;
- `tsconfig.core.json` compile ces deux couches sans la bibliothèque DOM : y utiliser une API du navigateur est une erreur de type.

`scripts/` contient la génération des clips : `generate-clips.ts`, sa logique pure testée (`clip-plan.ts`) et `piper_batch.py`.

## Choix techniques

- **Annonce déclenchée par la progression dans le mot, jamais par le temps.** Le mot suivant doit commencer à être dit `leadMs` (600 ms par défaut) avant la fin attendue du mot courant, espace de validation compris. Au WPM glissant, une frappe dure `60000 / (5 × WPM)` ms : l'annonce part donc quand il reste `ceil(leadMs / durée d'une frappe)` frappes à faire, soit après `longueur + 1 − frappes restantes` caractères tapés, valeur bornée entre 0 et l'avant-dernier caractère. Sur un mot de 6 lettres : après 5 lettres à 30 WPM, 4 à 60 WPM, 2 à 100 WPM. Un typiste très rapide entend l'annonce dès le début du mot (seuil 0) ; un typiste arrêté sur la première lettre n'entend rien tant qu'il n'avance pas. Un filet annonce le mot à la validation si le seuil n'a pas été atteint (mot validé trop tôt).
- **Limite assumée : les mots très courts.** Sur un mot de 2 lettres, l'annonce part forcément à la 1re lettre au plus tard, et un mot d'1 lettre annonce le suivant dès qu'il devient le mot courant : c'est le prix de « toujours avant la fin du mot ».
- **Ni minuterie ni boucle de rendu.** Les cas d'usage ne réagissent qu'aux frappes, et la vue ne change qu'à ces moments-là : l'interface est redessinée au démarrage et après chaque touche. `ClockPort` ne sert qu'à horodater les frappes pour les calculs de vitesse.
- **WPM glissant brut** sur les 5 derniers mots hors pause (un mot tapé à moins de 7 WPM est une longue pause, ignorée), borné entre 15 et 150, 30 au départ.
- **WPM de fin de session : net.** Un mot faux compte pour 0 caractère.
- **Précision** = frappes correctes / frappes. L'espace de validation compte (faux si le mot est faux) et Backspace ne rembourse pas les erreurs.
- **Saisie par évènements `input` et de composition**, pas par `keydown` : indispensable pour les touches mortes (^ ¨) du clavier AZERTY. Seule exception, Backspace est aussi lu sur `keydown`, car le champ de saisie est toujours vide et tous les navigateurs ne signalent pas une suppression sur un champ vide.
- **Homophones retirés de la liste.** Les mots sont dictés sans contexte : la liste ne garde qu'un représentant par groupe d'homophones (« ou » sans « où », « vers » sans « vert » ni « verre ») et aucun mot à prononciation ambiguë (« fils », « plus »). La table des groupes est dans `src/infrastructure/words/homophones.ts` et un test la fait respecter.
- **Clips nommés par hash du mot** (12 premiers caractères hexadécimaux du SHA-1) : aucun accent dans les URL, et un fichier ne peut jamais contenir un autre mot que le sien, même si la liste change. Le manifest associe chaque mot à son fichier ; seul un clip qu'il référence, avec la même voix, est conservé à la reprise.
- **Préchargement par lookahead de 3 mots** : les mots sont tirés d'avance et leurs clips décodés avant d'être annoncés, y compris le tout premier. Les clips décodés restent en mémoire sans limite : mille clips courts y tiennent.
- **Repli par mot** : un mot sans clip, ou dont le clip ne se charge pas, est lu par la synthèse du navigateur ; le chargement est retenté la fois suivante.
- **File audio sans dérive.** Les silences de début et de fin de chaque clip sont sautés à la lecture, et un mot en retard sur le précédent est lu plus vite (jusqu'à 1,6 fois, plafond atteint à 600 ms de retard). Échap et un redémarrage coupent la voix ; une annonce ne coupe jamais la précédente.
- **Script batch Python** : `piper_batch.py` importe la bibliothèque `piper` et charge le modèle une seule fois par processus, au lieu d'une fois par mot avec la commande `piper`.
- **Piper est sous licence GPL-3.0.** La bibliothèque n'est utilisée que par ce script de génération, hors ligne : elle n'est ni importée par l'application ni distribuée avec elle. Seuls les clips produits sont servis.
