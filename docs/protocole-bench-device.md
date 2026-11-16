# Protocole des benchs device (Pixel)

Pourquoi : un bench Whisper dépend du régime thermique du téléphone. Le 16/11, le même code a
donné **RTF 1,17** (device froid) puis **RTF 1,44** (device déjà chaud après deux benchs
consécutifs — encode 10,4 → 19,2 s) : sans relevé thermique, cet écart est indistinguable d'une
régression. **[VÉRIFIÉ]** Ce protocole s'applique à tout run mesuré sur device (free decode,
worklet P6, mesure B). Exception : le bench soutenu de 30 min en charge (TODO) mesure
volontairement le régime chaud — le protocole s'y applique seulement au point de départ.

## Procédure

1. **Avant le run — batterie froide** : relever la température de la batterie :
   `adb shell dumpsys battery` → ligne `temperature` (dixièmes de degrés, `287` = 28,7 °C).
   **Seuil : < 300 (30,0 °C)**. Si le seuil n'est pas atteint : écran éteint, téléphone au
   repos, re-relever toutes les 60 s ; au-delà de 20 min d'attente, le signaler dans le rapport
   et décider (run marqué « chaud », ou attente plus longue).
2. **Au début du run** : relever température batterie + `adb shell dumpsys thermalservice`
   (statut de throttling global et températures des capteurs : CPU, boîtier/skin) + `VmHWM` /
   `VmRSS` / `Threads` du process (`adb shell pidof com.tiroscribe.app` puis
   `cat /proc/<pid>/status`).
3. **À la fin du run** : relever les mêmes (thermalservice inclus : un statut passé de `NONE`
   à `MODERATE`+ explique un dégradé intra-run), et les deux relevés dans le rapport.
4. **Signature de throttle** (à joindre au rapport) : temps d'encode de la première et de la
   dernière fenêtre — une hausse > 30 % en fin de run signale le régime throttlé (16/11 :
   +55 %).
5. **Extension pendant le chantier worklet (P6)** : relevé périodique de `VmRSS` pendant les
   runs (toutes les ~5 s) — question ouverte du pic mémoire 2,31 → 2,65 Go
   (`docs/execution-stack-whisper.md` §3) et mesure de ce que le runtime worklet ajoute.

## Le seuil 30,0 °C : justification

**[DÉDUIT]** d'après les runs du 16/11 : le run de référence a démarré sur un device au repos
(encode initial 9,0 s) ; le run « chaud » a démarré après ~25 min de bench continu
(encode initial 10,4 s). La batterie d'un Pixel au repos tient ~25–28 °C ; le seuil à 30,0 °C
couvre l'état du matin tout en laissant une marge. Le seuil n'étant pas étalonné par des
relevés de l'époque (c'est ce que le protocole ajoute), il se revalide à l'usage : deux runs
démarrant < 30 °C doivent donner des encode initiaux à < 10 % d'écart ; sinon abaisser à 28 °C.

## Rappel procédure run (voir aussi `docs/bench-turbo-3-4.md`)

- Une seule tâche lourde à la fois ; processus frais avant le run (force-stop, relance).
- Logcat circulaire : capturer en flux (`nohup timeout 1200 adb logcat -v time > /tmp/…`),
  les ~2 400 lignes RNE par fenêtre évictent le log en ~1 fenêtre.
- Ne pas toucher l'écran pendant le run (risque d'ANR) ; surveiller par CPU/RSS, pas l'UI.
