# VoiceTyping

Entraînement à la frappe par **dictée adaptative**, en français, dans le navigateur.

Une voix lit les mots un par un ; tu tapes le mot courant puis tu valides avec espace. Plus tu tapes vite, plus le mot suivant est annoncé tôt dans le mot en cours, et il l'est toujours avant la fin de celui-ci : il faut écouter en avance tout en tapant. En fin de session : vitesse moyenne, précision, courbe de vitesse par mot et statistiques par lettre, cumulées d'une session à l'autre.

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

Clavier : **Entrée** pour commencer ou recommencer, **espace** pour valider un mot, **Échap** pour abandonner. Tab atteint la case « afficher le mot à venir » et les boutons des statistiques ; sur un bouton, Entrée l'actionne au lieu de lancer une session.

Pendant la session, le WPM affiché est le WPM glissant brut, mis à jour à chaque validation (0 pendant le premier mot). Le résumé final donne le WPM net.

## Statistiques par lettre

Chaque frappe est rattachée à la lettre qui était **attendue** à cet endroit du mot : taper « r » à la place de « e » compte une erreur pour « e ». Après une lettre oubliée ou en trop, les frappes suivantes du mot sont décalées et ne sont plus comptées pour aucune lettre, jusqu'à ce que la faute soit corrigée ou le mot validé : « bnjour » pour « bonjour » ne coûte une erreur qu'à « o ».

- **Écran de fin**, section « Lettres » : une tuile par lettre tapée pendant la session, avec sa précision en pourcentage (et une teinte : neutre à partir de 95 %, ambre à partir de 85 %, rouge en dessous) et le temps moyen d'une frappe correcte, en millisecondes. La ligne « À travailler » nomme les lettres qui ont au moins 5 essais et une précision inférieure à 95 % : 5 au plus, de la moins précise à la plus précise, puis par nombre d'erreurs décroissant. Elle n'apparaît pas quand aucune lettre n'est dans ce cas. Les boutons « session » et « cumul » basculent entre la session qui vient de finir et le total de toutes les sessions terminées. Le survol d'une tuile donne le nombre d'essais et d'erreurs.
- **Écran d'accueil** : dès qu'un cumul existe, le même tableau, replié sous « Statistiques par lettre », avec un bouton « Réinitialiser » (après confirmation).

Une session abandonnée avec Échap n'est pas comptée. Le cumul est enregistré dans le navigateur (`localStorage`) : il est propre à ce navigateur et à cette adresse, et rien ne quitte la machine.

## Paramètres d'URL

| Paramètre  | Valeurs          | Défaut  | Effet                                                                          |
| ---------- | ---------------- | ------- | ------------------------------------------------------------------------------ |
| `speech`   | `synth`, `piper` | `synth` | `synth` : synthèse vocale du navigateur. `piper` : clips pré-générés           |
| `words`    | entier ≥ 1       | `30`    | Nombre de mots de la session (valeur invalide : 30)                            |
| `showNext` | `1`, `0`         | —       | État initial de « afficher le mot à venir » ; sinon le dernier choix, mémorisé |
| `lead`     | entier 0 à 2000  | `450`   | Avance visée de l'annonce, en millisecondes (valeur invalide : 450)            |
| `debug`    | `1`              | —       | Panneau de latence (voir plus bas)                                             |

Exemple : `http://localhost:5173/?speech=piper&words=50&debug=1`

`lead` se règle à l'oreille : plus la valeur est grande, plus le mot suivant est annoncé tôt dans le mot en cours (`?lead=600`), plus elle est petite, plus il l'est tard (`?lead=300`).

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

- `domain/` : le métier pur (`Word`, `TypingSession` et son journal de frappes, `PacingPolicy`, `LetterStats`, calculs de WPM). Aucune dépendance.
- `application/` : les cas d'usage (`StartSession`, `OnKeystroke`, `GetLetterStats`, `ResetLetterStats`) et les quatre **ports** qu'ils attendent de l'extérieur : `SpeechPort` (dire un mot), `ClockPort` (l'heure, pour horodater les frappes), `WordSourcePort` (le mot suivant), `LetterStatsStorePort` (charger et enregistrer le cumul des statistiques par lettre). Ne dépend que du domaine.
- `infrastructure/` : les adaptateurs. Horloge (`performance.now()`), mots (tirage aléatoire, tampon d'avance), parole (synthèse du navigateur, clips Piper), stockage (`localStorage`), interface DOM, lecture des paramètres d'URL.

`src/main.ts` est la racine de composition : il choisit les adaptateurs et les branche sur les cas d'usage, rien d'autre.

**Règle de dépendance** : l'infrastructure connaît l'application et le domaine, jamais l'inverse. Deux garde-fous la font respecter :

- `src/architecture.test.ts` échoue si le domaine ou l'application importe l'infrastructure, un paquet, ou utilise une globale du navigateur, de l'horloge ou du hasard (`document`, `fetch`, `Date`, `Math.random`…) ;
- `tsconfig.core.json` compile ces deux couches sans la bibliothèque DOM : y utiliser une API du navigateur est une erreur de type.

`scripts/` contient la génération des clips : `generate-clips.ts`, sa logique pure testée (`clip-plan.ts`) et `piper_batch.py`.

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
- **Saisie par évènements `input` et de composition**, pas par `keydown` : indispensable pour les touches mortes (^ ¨) du clavier AZERTY. Seule exception, Backspace est aussi lu sur `keydown`, car le champ de saisie est toujours vide et tous les navigateurs ne signalent pas une suppression sur un champ vide.
- **Homophones retirés de la liste.** Les mots sont dictés sans contexte : la liste ne garde qu'un représentant par groupe d'homophones (« ou » sans « où », « vers » sans « vert » ni « verre ») et aucun mot à prononciation ambiguë (« fils », « plus »). La table des groupes est dans `src/infrastructure/words/homophones.ts` et un test la fait respecter.
- **Clips nommés par hash du mot** (12 premiers caractères hexadécimaux du SHA-1) : aucun accent dans les URL, et un fichier ne peut jamais contenir un autre mot que le sien, même si la liste change. Le manifest associe chaque mot à son fichier ; seul un clip qu'il référence, avec la même voix, est conservé à la reprise.
- **Préchargement par lookahead de 3 mots** : les mots sont tirés d'avance et leurs clips décodés avant d'être annoncés, y compris le tout premier. Les clips décodés restent en mémoire sans limite : mille clips courts y tiennent.
- **Repli par mot** : un mot sans clip, ou dont le clip ne se charge pas, est lu par la synthèse du navigateur ; le chargement est retenté la fois suivante.
- **File audio sans dérive.** Les silences de début et de fin de chaque clip sont sautés à la lecture, et un mot en retard sur le précédent est lu plus vite (jusqu'à 1,6 fois, plafond atteint à 600 ms de retard). Échap et un redémarrage coupent la voix ; une annonce ne coupe jamais la précédente.
- **Script batch Python** : `piper_batch.py` importe la bibliothèque `piper` et charge le modèle une seule fois par processus, au lieu d'une fois par mot avec la commande `piper`.
- **Piper est sous licence GPL-3.0.** La bibliothèque n'est utilisée que par ce script de génération, hors ligne : elle n'est ni importée par l'application ni distribuée avec elle. Seuls les clips produits sont servis.
