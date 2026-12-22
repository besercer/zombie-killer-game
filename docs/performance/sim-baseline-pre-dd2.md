# Sim-Baseline vor Dark Descent II

Erzeugt von `npm run test:sim` (headless, deterministisch — echte Server-Systeme,
Bot-Spieler statt Socket). Zahlen sind reproduzierbar bei gleichem Seed.

> **Aussagekraft:** Der Bot nutzt dasselbe A* wie die Zombies und hält sich auf
> der Tile-Spur, erreicht also auch Ziele hinter Geometrie. Gameplay-Zufall
> (Spawn-Auswahl, Modifier, Loot, Streuung) ist geseedet — gleicher Seed ergibt
> denselben Verlauf. Wellen, die trotzdem in den Watchdog laufen, sind unten mit
> **Abbruch: JA** markiert; deren Dauer ist eine Untergrenze, kein Messwert.

## normal · Seed 1337 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 11 | 31.1 | 0 | 100 | 132 | 52 | — | — |  |
| 2 | 13 | 13 | 26.9 | 0 | 100 | 169 | 216 | — | — |  |
| 3 | 15 | 15 | 32.1 | 0 | 100 | 222 | 0 | — | — |  |
| 4 | 17 | 17 | 39.7 | 0 | 100 | 276 | 348 | — | — |  |
| 5 | 11 | 11 | 63.3 | 0 | 100 | 600 | 240 | brute (45.4s) | — |  |
| 6 | 23 | 23 | 59.9 | 0 | 100 | 835 | 186 | — | — |  |
| 7 | 26 | 26 | 58 | 0 | 100 | 610 | 1056 | — | — |  |
| 8 | 30 | 30 | 47.6 | 0 | 100 | 692 | 446 | — | darkness |  |
| 9 | 35 | 35 | 46.1 | 0 | 100 | 1054 | 688 | — | — |  |
| 10 | 21 | 21 | 25.2 | 0 | 100 | 435 | 1063 | necromancer (20.1s) | — |  |
| 11 | 47 | 47 | 66.2 | 0 | 100 | 1677 | 0 | — | speed_surge |  |
| 12 | 54 | 54 | 68.3 | 0 | 100 | 1702 | 0 | — | rain |  |
| 13 | 58 | 58 | 83.3 | 0 | 100 | 2108 | 0 | — | — |  |
| 14 | 63 | 63 | 71.5 | 0 | 100 | 2119 | 0 | — | speed_surge |  |
| 15 | 35 | 35 | 69.5 | 0 | 100 | 2206 | 0 | brute (64.5s) | — |  |
| 16 | 107 | 107 | 81.9 | 0 | 100 | 4766 | 0 | — | horde |  |
| 17 | 75 | 75 | 115.3 | 0 | 100 | 3908 | 0 | — | rain |  |
| 18 | 158 | 158 | 96.9 | 0 | 100 | 7509 | 0 | — | swarm |  |
| 19 | 59 | 59 | 119.7 | 0 | 100 | 2783 | 0 | — | armored |  |
| 20 | 23 | 23 | 41.5 | 0 | 100 | 725 | 0 | necromancer (36.4s) | fortified |  |
| 21 | 92 | 92 | 88.6 | 0 | 100 | 4405 | 0 | — | speed_surge |  |
| 22 | 96 | 96 | 96.5 | 0 | 100 | 5050 | 0 | — | speed_surge |  |
| 23 | 100 | 100 | 138.3 | 0 | 100 | 5878 | 0 | — | — |  |
| 24 | 105 | 105 | 110.3 | 0 | 100 | 5835 | 0 | — | rain |  |
| 25 | 56 | 56 | 162.6 | 0 | 100 | 3262 | 0 | hivemind (157.5s) | chaotic |  |
| 26 | 80 | 80 | 251.4 | 0 | 100 | 5403 | 0 | — | armored |  |
| 27 | 117 | 117 | 145.4 | 0 | 100 | 6738 | 0 | — | blackout |  |
| 28 | 97 | 97 | 155.7 | 0 | 100 | 6321 | 0 | — | berserker |  |
| 29 | 101 | 101 | 178.4 | 0 | 100 | 6273 | 0 | — | berserker |  |
| 30 | 53 | 53 | 145.9 | 0 | 100 | 4259 | 0 | brute (105.9s) | berserker |  |

## normal · Seed 4242 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 2 | 300 | 0 | 100 | 24 | 52 | — | — | **JA** |

## normal · Seed 9001 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 11 | 58.1 | 0 | 100 | 132 | 52 | — | — |  |
| 2 | 13 | 13 | 34.6 | 0 | 100 | 169 | 162 | — | — |  |
| 3 | 15 | 15 | 32.5 | 0 | 100 | 222 | 0 | — | — |  |
| 4 | 17 | 17 | 40.4 | 0 | 100 | 267 | 348 | — | — |  |
| 5 | 11 | 11 | 67 | 0 | 100 | 670 | 240 | brute (50.5s) | — |  |
| 6 | 17 | 17 | 52.6 | 0 | 100 | 353 | 744 | — | armored |  |
| 7 | 26 | 26 | 56.6 | 0 | 100 | 712 | 288 | — | — |  |
| 8 | 30 | 30 | 52.3 | 0 | 100 | 673 | 446 | — | speed_surge |  |
| 9 | 35 | 35 | 40.5 | 0 | 100 | 935 | 688 | — | darkness |  |
| 10 | 21 | 21 | 29.2 | 0 | 100 | 430 | 1063 | necromancer (24.2s) | — |  |
| 11 | 47 | 47 | 83.2 | 0 | 100 | 1686 | 0 | — | chaotic |  |
| 12 | 54 | 54 | 84.2 | 0 | 100 | 2143 | 0 | — | — |  |
| 13 | 58 | 58 | 108.2 | 0 | 100 | 2554 | 0 | — | blackout |  |
| 14 | 45 | 45 | 123.3 | 0 | 100 | 1956 | 0 | — | armored |  |
| 15 | 18 | 18 | 107.2 | 0 | 100 | 1413 | 0 | brute (76.7s) | fortified |  |
| 16 | 107 | 107 | 122.1 | 0 | 100 | 5056 | 0 | — | horde |  |
| 17 | 75 | 75 | 98.1 | 0 | 100 | 3306 | 0 | — | blackout |  |
| 18 | 79 | 79 | 139.4 | 0 | 100 | 4622 | 0 | — | — |  |
| 19 | 84 | 84 | 169.6 | 0 | 100 | 5132 | 0 | — | — |  |
| 20 | 89 | 89 | 63 | 0 | 100 | 4208 | 0 | necromancer (57.9s) | swarm |  |
| 21 | 138 | 138 | 159 | 0 | 100 | 8061 | 0 | — | horde |  |
| 22 | 96 | 92 | 300 | 0 | 100 | 4883 | 0 | — | storm | **JA** |

## hard · Seed 1337 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 11 | 31.1 | 0 | 100 | 132 | 52 | — | — |  |
| 2 | 13 | 13 | 26.9 | 0 | 100 | 169 | 216 | — | — |  |
| 3 | 15 | 15 | 32.1 | 0 | 100 | 222 | 0 | — | — |  |
| 4 | 17 | 17 | 38.5 | 0 | 100 | 276 | 348 | — | — |  |
| 5 | 11 | 11 | 48.1 | 0 | 100 | 542 | 240 | brute (38.9s) | — |  |
| 6 | 23 | 23 | 65.1 | 0 | 100 | 973 | 186 | — | — |  |
| 7 | 26 | 26 | 53.9 | 0 | 100 | 632 | 1056 | — | — |  |
| 8 | 24 | 24 | 45.3 | 0 | 100 | 704 | 446 | — | berserker |  |
| 9 | 35 | 35 | 45.2 | 0 | 100 | 936 | 688 | — | — |  |
| 10 | 21 | 21 | 24.5 | 0 | 100 | 553 | 1063 | necromancer (19.4s) | storm |  |
| 11 | 47 | 47 | 53 | 0 | 100 | 1436 | 0 | — | rain |  |
| 12 | 81 | 81 | 82.9 | 0 | 100 | 2666 | 0 | — | horde |  |
| 13 | 58 | 58 | 73.2 | 0 | 100 | 1772 | 0 | — | darkness |  |
| 14 | 63 | 63 | 76.2 | 0 | 100 | 2204 | 0 | — | — |  |
| 15 | 18 | 18 | 94.3 | 0 | 100 | 1408 | 0 | brute (60.5s) | fortified |  |
| 16 | 142 | 142 | 105.5 | 0 | 100 | 6731 | 0 | — | swarm |  |
| 17 | 75 | 75 | 95.1 | 0 | 100 | 3324 | 0 | — | rain |  |
| 18 | 79 | 79 | 112.2 | 0 | 100 | 4198 | 0 | — | — |  |
| 19 | 84 | 84 | 93.1 | 0 | 100 | 3956 | 0 | — | — |  |
| 20 | 45 | 45 | 52.7 | 0 | 100 | 1900 | 0 | necromancer (47.6s) | — |  |
| 21 | 92 | 92 | 94.2 | 0 | 100 | 4589 | 0 | — | — |  |
| 22 | 96 | 96 | 109.2 | 0 | 100 | 5417 | 0 | — | — |  |
| 23 | 200 | 200 | 109.1 | 0 | 100 | 12292 | 0 | — | swarm |  |
| 24 | 105 | 105 | 152.7 | 0 | 100 | 6515 | 0 | — | chaotic |  |
| 25 | 56 | 56 | 142.2 | 0 | 100 | 3265 | 0 | hivemind (137.1s) | — |  |
| 26 | 57 | 57 | 208.7 | 0 | 100 | 3198 | 0 | — | fortified |  |
| 27 | 176 | 176 | 160.7 | 0 | 100 | 11524 | 0 | — | horde |  |
| 28 | 121 | 121 | 164.4 | 0 | 100 | 7358 | 0 | — | storm |  |
| 29 | 126 | 120 | 300 | 0 | 100 | 8376 | 0 | — | chaotic | **JA** |

## hard · Seed 4242 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 2 | 300 | 0 | 100 | 24 | 52 | — | — | **JA** |

## hard · Seed 9001 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 11 | 58.1 | 0 | 100 | 132 | 52 | — | — |  |
| 2 | 13 | 13 | 34.6 | 0 | 100 | 169 | 162 | — | — |  |
| 3 | 15 | 15 | 32.5 | 0 | 100 | 222 | 0 | — | — |  |
| 4 | 17 | 17 | 35.2 | 0 | 100 | 267 | 348 | — | — |  |
| 5 | 11 | 11 | 51.5 | 0 | 100 | 608 | 270 | brute (38.9s) | — |  |
| 6 | 23 | 23 | 36.7 | 0 | 100 | 522 | 419 | — | — |  |
| 7 | 26 | 26 | 58.6 | 0 | 100 | 928 | 768 | — | storm |  |
| 8 | 30 | 30 | 65.7 | 0 | 100 | 1048 | 668 | — | speed_surge |  |
| 9 | 35 | 35 | 66.8 | 0 | 100 | 1409 | 1032 | — | storm |  |
| 10 | 21 | 21 | 33.2 | 0 | 100 | 692 | 0 | necromancer (28.2s) | storm |  |
| 11 | 47 | 47 | 59.8 | 0 | 100 | 1431 | 0 | — | — |  |
| 12 | 44 | 44 | 89.4 | 0 | 100 | 1701 | 0 | — | berserker |  |
| 13 | 58 | 58 | 82.3 | 0 | 100 | 2190 | 0 | — | darkness |  |
| 14 | 45 | 45 | 111.5 | 0 | 100 | 1723 | 0 | — | armored |  |
| 15 | 35 | 35 | 89.2 | 0 | 100 | 2220 | 0 | brute (60.1s) | darkness |  |
| 16 | 36 | 31 | 300 | 0 | 100 | 1411 | 0 | — | fortified | **JA** |

## extreme · Seed 1337 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 11 | 31.1 | 0 | 100 | 132 | 52 | — | — |  |
| 2 | 13 | 13 | 26.9 | 0 | 100 | 169 | 216 | — | — |  |
| 3 | 15 | 15 | 32.1 | 0 | 100 | 222 | 0 | — | — |  |
| 4 | 17 | 17 | 36.6 | 0 | 100 | 276 | 348 | — | — |  |
| 5 | 11 | 11 | 57.3 | 0 | 100 | 666 | 180 | brute (40.7s) | — |  |
| 6 | 23 | 23 | 55.5 | 0 | 100 | 660 | 744 | — | rain |  |
| 7 | 26 | 26 | 43.2 | 0 | 100 | 731 | 288 | — | rain |  |
| 8 | 30 | 30 | 67.2 | 0 | 100 | 1264 | 446 | — | — |  |
| 9 | 35 | 35 | 48.9 | 0 | 100 | 1220 | 688 | — | — |  |
| 10 | 21 | 21 | 26.7 | 0 | 100 | 520 | 1063 | necromancer (21.6s) | — |  |
| 11 | 47 | 47 | 53.1 | 0 | 100 | 1367 | 0 | — | storm |  |
| 12 | 54 | 54 | 58 | 0 | 100 | 1485 | 0 | — | — |  |
| 13 | 58 | 58 | 80.4 | 0 | 100 | 1918 | 0 | — | — |  |
| 14 | 63 | 63 | 75 | 0 | 100 | 2550 | 0 | — | — |  |
| 15 | 35 | 35 | 70.8 | 0 | 100 | 2031 | 0 | brute (58s) | speed_surge |  |
| 16 | 71 | 71 | 83.3 | 0 | 100 | 2851 | 0 | — | — |  |
| 17 | 53 | 53 | 146 | 0 | 100 | 2788 | 0 | — | armored |  |
| 18 | 119 | 119 | 93.1 | 0 | 100 | 5065 | 0 | — | horde |  |
| 19 | 84 | 84 | 120.2 | 0 | 100 | 4732 | 0 | — | storm |  |
| 20 | 45 | 45 | 48.8 | 0 | 100 | 1672 | 0 | necromancer (43.7s) | speed_surge |  |
| 21 | 46 | 46 | 160.9 | 0 | 100 | 2067 | 0 | — | fortified |  |
| 22 | 68 | 68 | 165.5 | 0 | 100 | 3729 | 0 | — | armored |  |
| 23 | 100 | 100 | 106.9 | 0 | 100 | 5068 | 0 | — | — |  |
| 24 | 105 | 105 | 103.3 | 0 | 100 | 5905 | 0 | — | blackout |  |
| 25 | 56 | 56 | 135.1 | 0 | 100 | 2810 | 0 | hivemind (130s) | rain |  |
| 26 | 113 | 113 | 159 | 0 | 100 | 7313 | 0 | — | — |  |
| 27 | 117 | 117 | 208.2 | 0 | 100 | 8222 | 0 | — | rain |  |
| 28 | 85 | 85 | 293.5 | 0 | 100 | 6256 | 0 | — | armored |  |
| 29 | 126 | 126 | 176.9 | 0 | 100 | 8404 | 0 | — | storm |  |
| 30 | 66 | 66 | 149.3 | 0 | 100 | 5769 | 0 | brute (107.6s) | rain |  |

## extreme · Seed 4242 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 2 | 300 | 0 | 100 | 24 | 52 | — | — | **JA** |

## extreme · Seed 9001 · Wellen 1–30 · God-Mode

Endwaffe: `knife` (Munition 0)

_Bot hat den gesamten Bereich überlebt._

| Welle | Zombies | Kills | Dauer s | HP-Verlust | HP Ende | Verdient | Ausgegeben | Boss | Modifier | Abbruch |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| 1 | 11 | 11 | 58.1 | 0 | 100 | 132 | 52 | — | — |  |
| 2 | 13 | 13 | 34.6 | 0 | 100 | 169 | 162 | — | — |  |
| 3 | 15 | 15 | 32.5 | 0 | 100 | 222 | 0 | — | — |  |
| 4 | 17 | 17 | 35 | 0 | 100 | 270 | 348 | — | — |  |
| 5 | 11 | 11 | 49.6 | 0 | 100 | 550 | 270 | brute (44.5s) | — |  |
| 6 | 12 | 12 | 50.8 | 0 | 100 | 330 | 419 | — | fortified |  |
| 7 | 26 | 26 | 57.7 | 0 | 100 | 825 | 0 | — | — |  |
| 8 | 15 | 15 | 87.7 | 0 | 100 | 585 | 792 | — | fortified |  |
| 9 | 35 | 35 | 56.6 | 0 | 100 | 919 | 688 | — | — |  |
| 10 | 21 | 21 | 33.6 | 0 | 100 | 507 | 1063 | necromancer (28.5s) | — |  |
| 11 | 47 | 47 | 74.1 | 0 | 100 | 1837 | 0 | — | blackout |  |
| 12 | 54 | 54 | 86.5 | 0 | 100 | 2264 | 0 | — | chaotic |  |
| 13 | 29 | 29 | 126.9 | 0 | 100 | 1150 | 0 | — | fortified |  |
| 14 | 63 | 63 | 81.9 | 0 | 100 | 2321 | 0 | — | darkness |  |
| 15 | 35 | 35 | 83.9 | 0 | 100 | 1949 | 0 | brute (59.7s) | chaotic |  |
| 16 | 71 | 63 | 300 | 0 | 100 | 2378 | 0 | — | — | **JA** |

> **Achtung:** Mindestens eine Welle lief in den Watchdog. Das heißt, die Welle
> wurde abgebrochen statt beendet — die Dauer dieser Zeile ist eine Untergrenze,
> kein Messwert.
