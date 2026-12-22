# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- Die Startseite zeigt endlich das Spiel: echte Spielszenen statt eines abstrakten Schemas, die drei Bosse mit ihrem Artwork (das Intro-Video läuft, wenn du mit der Maus darauf bleibst), die sieben Kampagnen-Missionen als Bilderstreifen und die fünf Klassen mit ihren gemalten Porträts statt kleiner Symbole (#600)

### Fixed
- Wenn zwei Multiplayer-Runden gleichzeitig auf einem Server liefen, konnten sie sich gegenseitig ins Spiel greifen: Spielerdaten des einen Raums landeten im anderen, und ein Kartenwechsel in einer Runde ließ in der anderen Dinge verschwinden. Beide Runden führen jetzt getrennte Bücher (#623)
- Nach 128 zu Ende gespielten Multiplayer-Runden ließ sich keine neue mehr starten, bis der Server neu gestartet wurde. Beendete Runden geben ihren Platz jetzt wieder frei

### Security
- Vom Admin gelöschte Konten verlieren sofort ihre Anmeldung und ihre Rolle. Bisher blieb eine laufende Sitzung samt Admin-Rechten bestehen
- Beim Löschen durch den Admin werden jetzt auch Highscores, Statistiken und Fortschritt entfernt, wie in der Datenschutzerklärung zugesagt. Früher gelöschte Konten werden beim nächsten Serverstart nachbereinigt
- Wer Feedback geschickt hatte, konnte sein Konto nicht löschen. Das geht jetzt
- Der Name des eingerichteten Admin-Kontos lässt sich nicht mehr von anderen registrieren


## [0.71.0] — 2026-07-30

### Added
- Die Boss-Auftritte sind jetzt echte Filmsequenzen: Der Brute bricht durch eine Wand, der Nekromant steigt aus dem Nebel, der Schwarmgeist entfaltet seine Tentakel — überspringbar, und wer Bewegung reduziert hat, bekommt weiterhin das Standbild (#600)
- Das Hauptmenü lebt: Nebel zieht durch die Ruinenstraße, Feuerschein flackert. Ohne Video — oder mit reduzierter Bewegung — bleibt das gemalte Standbild wie bisher (#600)
- Das Nest hat jetzt eine eigene Musik statt der allgemeinen Wellen-Musik — der Abstieg klingt hörbar angekommen, nicht nur tiefer
- Labor und Nest haben einen eigenen Raumton unter der Musik: summende Leuchtstoffröhren und Tropfen im Labor, atmende Wände und Zirpen im Nest (#600)
- Der Boss holt hörbar aus: Slam-Ankündigung und Tentakel-Ausbruch haben jetzt echte Klänge statt synthetischer Platzhalter (#600)
- Jede Kampagnen-Mission hat jetzt ein eigenes Briefing-Artwork — von der verlassenen Straße am Tag des Ausbruchs bis zur Kaverne des Schwarmgeists (#600)
- Splitter, Brutling, Schreier und Schildträger haben jetzt eigene gemalte Sprites statt der prozeduralen Notdarstellung — damit hat jeder Gegnertyp im Spiel sein eigenes Gesicht (#600)

### Changed
- Die Musik wechselt jetzt weich: Menü, Vorbereitungsphase, Welle und Boss-Thema blenden ineinander über, statt hart einzusetzen. Vorher startete jeder neue Track schlagartig auf voller Lautstärke, und beim Wechsel klaffte eine Lücke aus Stille (#600)

### Fixed
- Nach einem Kartenwechsel und nach „Nochmal spielen" standen Barrikaden, Türen und explosive Fässer der **alten** Karte weiter im Bild, während die der neuen Karte gar nicht gezeichnet wurden — Sandsäcke schwebten im Nichts, und eine Tür, durch die du gehen konntest, sah aus wie zu. Diese Sprites gehören jetzt zur Karte, aus der sie stammen (#627)
- In der Kampagnen-Missionsauswahl löste ein Klick nach mehrmaligem Hin-und-Her-Navigieren mehrfach aus — bei jedem Neuaufbau der Ansicht kam ein weiterer Klick-Empfänger hinzu (#600)
- Im Mehrspieler-Modus siehst du endlich, was deine Mitspieler tun: Bisher blieb es still und unsichtbar, wenn jemand anders eine Granate warf, ein Item einsammelte, eine Mine auslöste oder eine Bombe zündete — kein Explosionsring, kein Ton, keine Partikel, kein Beben. Alle Clients zeigen diese Effekte jetzt identisch zum Einzelspieler (#610)
- Defekte, funkende Lampen richten im Mehrspieler-Modus echten Schaden an. Vorher zog dir eine Lampe kurz Lebensenergie ab, die das nächste Server-Update sofort wieder auffüllte — mitsamt Blut, Bildschirmrand-Rot und Trefferton für eine Gefahr, die dich gar nicht verletzen konnte (#613)
- Nach einem Kartenwechsel (Themenwechsel auf Welle 10 und 20) und nach „Nochmal spielen" gehörten die Lichter noch zur alten Karte: Halos schwebten im Nichts, Nebellöcher saßen an Stellen ohne Lampe, und eine defekt funkende Lampe verteilte unsichtbaren Schaden aus einer Wand heraus. Lichtquellen werden jetzt mit der Karte neu aufgebaut — Entitäten, Sprites und Nebel-Löcher gemeinsam (#612)
- Geschlossene Türen konnten die Karte in zwei Hälften teilen — mit der Horde und dem Boss auf der falschen Seite. Die Kartenprüfung hielt Türen für passierbar, das Wegfinden im Spiel behandelt eine geschlossene Tür aber als Wand. Auf betroffenen Karten war ein Teil des Levels bei Spielstart nicht erreichbar, der Boss nahm keinen Schaden, und die Welle konnte nicht enden. Türen werden jetzt nur noch dort gesetzt, wo die Karte auch mit allen Türen geschlossen (und allen Barrikaden intakt) vollständig durchquerbar bleibt (#621)
- Bosse laufen nicht mehr gegen Wände, während du auf der anderen Seite stehst. Sie folgen jetzt denselben berechneten Wegen wie normale Zombies — die Wege wurden für sie sogar schon berechnet, nur nie benutzt. Ihre Angriffe bleiben unverändert vorhersehbar: die Sturmangriffs-Richtung wird weiterhin beim Ausholen festgelegt, damit du ausweichen kannst, und der Nekromant hält beim Zurückweichen weiter Abstand statt einem Weg zu dir zu folgen (#609)
- Zombies konnten in Wänden feststecken und eine Welle damit unabschließbar machen — sie waren dort weder erreichbar noch beschießbar, und eine Welle endet erst, wenn kein Gegner mehr lebt. Im Gedränge schoben sich die Körper gegenseitig in die Wand, und breite Gegner wie Panzer, Brute und Schwarmgeist landeten dabei mitten im Mauerwerk. Zusätzlich konnte ein Körper durch eine einzelne Wand hindurch in den Nachbarraum gedrückt werden (#616)
- Gepanzerte Zombies tauchten 15 Wellen zu früh auf und konnten eine Welle unspielbar machen. Die Wellen-Modifikatoren „Chaos" und „Berserker" schalteten bisher *alle* Gegnertypen frei — und weil Modifikatoren ab Welle 5 auftreten, konnte dir dort ein Gegner begegnen, der eigentlich erst ab Welle 20 vorgesehen ist. Seine Panzerplatte schluckt 75 % des Schadens von vorn, und genau von vorn kommst du an ihn heran: auf „Extrem" hätte dein kompletter MG-Vorrat für einen einzigen nicht gereicht. Messer und Sprengstoff ignorieren die Platte, aber auf Welle 5 hast du beides noch nicht. Die Modifikatoren ziehen den Freischaltplan jetzt nur noch fünf Wellen vor, statt ihn abzuschalten (#615)
- Wellen konnten vorzeitig enden — mit dem Boss noch am Leben. Zombies, die während einer Welle zusätzlich entstehen (Brutlinge des Splitters, Beschwörungen des Nekromanten, Mini-Zombies des Schwarmgeists), zählten beim Töten als Wellen-Fortschritt, obwohl sie nie zum Wellen-Budget gehörten. Wer genug davon erledigte, füllte den Zähler voll: Die Welle galt als geschafft, und der Wellenwechsel ließ alle übrigen Gegner verschwinden — inklusive eines Bosses mit voller Lebensenergie, ohne Kampf, ohne Beute, ohne Kill-Gutschrift. Nachgespawnte Gegner zählen jetzt nicht mehr mit; eine Boss-Welle endet damit erst, wenn der Boss wirklich tot ist (#611)
- Boss-Kämpfe funktionieren jetzt auch im Multiplayer: Bisher kamen Boss-Ereignisse bei Mitspielern überhaupt nicht an — kein Banner, keine Boss-Sounds, kein Kamera-Beben, und Flächenangriffe töteten ohne jede Vorwarnung. Der Server überträgt jetzt den Boss-Zustand (Angriffs-Aufladungen, Gefahrenzonen, Wut-Status, Schwarmgeist-Phase) mit jedem Update, und alle Clients leiten daraus dieselben Effekte ab wie im Einzelspieler (#600)
- Zombies wachsen beim Erscheinen wieder sichtbar aus dem Boden: Die Spawn-Animation (Squash-Skalierung) wurde seit der Todes-Choreografie im selben Frame wieder zurückgesetzt — nur das Einblenden überlebte (#600)
- 15 Sounds waren stumm, obwohl sie fertig gebaut und im Spiel ausgelöst wurden: Achievement-Fanfare, Triumph- und Wellen-Stings, der Sting beim letzten Zombie einer Welle, Boss-Enrage und Boss-Phasenwechsel, Slam-Ankündigung, Munitions-Warnung, leeres Magazin, Querschläger, Radar-Ping, Menü-Hover, Klassenauswahl-Klick, Spielstart-Sting und der Herzschlag bei kritischer Gesundheit — alle jetzt hörbar (#601)
- Shop-Karten, Kauf-Buttons und Badges waren Ellipsen statt Kacheln, und leere Upgrade-Punkte hatten überhaupt keine Kontur mehr. Betroffen waren 20 Regeln — auch HP-, Boss-, Ziel- und Nachlade-Balken hatten ihren Rahmen verloren (#601)
- Der Schwarmgeist (Welle 25) bekam im Multiplayer keinen Boss-Lebensbalken und keine Boss-Effekte, weil er nicht als Boss erkannt wurde (#601)
- Beim Erwachen des Schwarmgeists stand wörtlich „boss.hivemind.awakens" auf dem Banner statt „Der Schwarmgeist erwacht"; auf Deutsch hieß er außerdem „The Hive Mind" (#601)
- Mission 4 empfahl eine Klasse, die es nicht gibt — im Briefing und in den Menü-Statistiken erschien deshalb ein roher Textschlüssel statt „Sprengstoff", und das Klassen-Symbol fehlte (#601)
- Das Boss-Theme fiel bei fehlgeschlagenem Musik-Download in komplette Stille statt auf den prozeduralen Ersatz-Loop zurück (#601)
- God-Mode im Entwickler-Overlay tat nichts — die Checkbox war an einen leeren Callback verdrahtet (#601)
- Das Spiel startete im Entwicklungs-Server gar nicht mehr (leeres Hauptmenü, kein Canvas) — PixiJS wurde doppelt geladen (#601)
- Speed-Boost blieb nach dem zweiten Einsammeln dauerhaft aktiv und konnte nach einem Neustart die Geschwindigkeit zurücksetzen (#601)
- Kampagnen-Mission 5 kündigte den Nekromanten an, ließ aber den Brute erscheinen (#601)

### Changed
- Das Spiel lädt 117 kB weniger JavaScript (1169 → 1052 kB). Die Spielbalance-Dateien wurden bisher bei jedem Seitenaufruf erneut auf Gültigkeit geprüft, obwohl sie fest im Programm stehen und sich zwischen zwei Aufrufen nicht ändern können — die Prüfbibliothek dafür allein wog 53 kB. Sie läuft jetzt beim Bauen statt beim Spielen (#622)
- Die Seiten laden schneller: Die Startseite lädt nur noch 18 statt 70 kB JavaScript, das Spiel 53 kB weniger. Bisher wurden beide Sprachdateien auf jeder Seite mitgeladen — die zweite nur für den Fall, dass jemand umschaltet. Jetzt kommt die andere Sprache erst beim Umschalten dazu. Außerdem zog die Startseite versehentlich die komplette Grafik-Engine (502 kB) mit, obwohl sie gar kein Spiel anzeigt (#599)
- Es liegt mehr zum Aufsammeln herum, und in späteren Wellen deutlich mehr: Items erscheinen häufiger (alle 14 statt 17 Sekunden), und die Obergrenze gleichzeitig liegender Items wächst mit der Wellenzahl (3 am Anfang, 5 ab Welle 10, 7 ab Welle 20) statt konstant bei 3 zu bleiben. Zombie-Beutedrops laufen jetzt über denselben Kanal wie die regulären Spawns — gleiche Obergrenze, gleiche Verfallszeit, ein Code-Pfad (#600)
- Boss-Wellen sind Duelle statt Marathons: Auf Boss-Wellen erscheinen deutlich weniger normale Zombies (35 % statt 50 % der regulären Horde), und der Schwarmgeist hat weniger Lebensenergie (6500 → 4500) und teleportiert seltener und weniger weit. Der W25-Finale-Kampf sank in der Simulation von ~158 s auf ~129 s; Brute und Nekromant liegen im Zielfenster. Die Kampfdauern werden jetzt dauerhaft per Simulation überwacht (#600)
- Boss-Angriffe sind fair geworden: Der Brute legt seine Sturmangriff-Richtung jetzt zu Beginn des Aufladens fest — man kann tatsächlich ausweichen, statt am Ende doch getroffen zu werden. Die Tentakel des Schwarmgeists kündigen ihre Austrittspunkte vor dem Auftauchen an, und sein Teleport hat eine kurze sichtbare Vorwarnzeit statt sofort zu zünden. Grundlage für die kommenden Boss-Telegraphen, die diese Zonen am Boden anzeigen (#600)
- Große Balance-Überarbeitung. Waffen haben wieder klare Rollen statt einer offensichtlich besten Wahl: Wurfsterne sind kein Alleskönner mehr, sondern ein Knockback-Werkzeug; der Raketenwerfer richtet endlich den Schaden an, den sein Preis verspricht; Pistole und Schrotflinte sind als Einstieg brauchbar; das Katana trifft jetzt eine ganze Gruppe, das Messer macht dafür schneller und beweglicher. Minen und Bananenschalen zählen auch in späteren Wellen noch (#600)
- Die Wellenkurve steigt nicht mehr ins Uferlose: ab Welle 12 kommen feste Schritte statt exponentiellem Wachstum. Vorher liefen späte Wellen gegen die Obergrenze von 200 gleichzeitigen Zombies — die zusätzliche Schwierigkeit kam also nie beim Spieler an. Schwierigkeitsgrad und Wellen-Modifikator können sich außerdem nicht mehr zu absurden Werten aufmultiplizieren (Extrem × Verstärkt lag bei 6-facher Lebensenergie) (#600)
- Upgrades sind bezahlbar geworden: das letzte Schadens-Upgrade kostete in späten Wellen über 14.000 Credits — mehrere Wellen Einkommen für eine einzige Stufe. Preise steigen jetzt deutlich flacher, dafür bringen Kills mehr (#600)
- Boss-Lebensenergie neu justiert: der Schwarmgeist ist kein Dauerfeuer-Marathon mehr, der Nekromant dafür etwas zäher (#600)

### Added
- **Die Welt hat Gesichter bekommen**: Zombies, Tanks, Exploder, Verseuchte und alle drei Bosse werden jetzt als gemalte Kreaturen gezeichnet statt als Formen — der Rest der Darstellung (Größe, Rotation, Todes-Choreographie) bleibt unverändert, es steckt nur echte Kunst drin. Fehlt eine Datei, zeichnet das Spiel wie vorher weiter (#600)
- **Jede Welt hat ihren eigenen Boden und ihre eigenen Wände**: Bunker-Beton, Laborpaneele und Hive-Chitin als nahtlose Texturen. Im Labor liegen technische Räume auf Serverboden und der Rest auf hellem Epoxid, im Hive laufen die Korridore über lebendes Gewebe und die Räume über gehärtetes Chitin. Der Abstieg auf Welle 10 und 20 sieht damit auch am Boden anders aus, nicht nur im Licht (#600)
- **Wartungsschächte als Abkürzungen**: Auf jeder Karte liegen ein bis zwei Paare verbundener Schächte — stell dich drauf und drück [E], und du stehst am anderen Ende, meist ein paar Räume weiter. Danach braucht das Paar zwei Sekunden, bevor es wieder geht, also ist es eine Flucht und kein Pendelverkehr. Zombies benutzen sie nicht: du gewinnst damit Boden, den die Horde erst noch laufen muss. Jedes Theme hat seine eigene Bauart — verschraubte Bunkerluke, beleuchtetes Laborfeld, atmende Fleischschleuse. Im Mehrspieler-Modus siehst du am Aufblitzen beider Enden, wohin dein Mitspieler verschwunden ist (#596)
- **Kisten, Schränke und Waffenregale sind lootbar**: Stell dich daneben und drück [E] — Munitionskisten geben Munition oder Granaten, Sanitätsschränke Medkits oder Panzerung, Waffenregale zusätzlich Schadens-Boosts. Ein noch volles Behältnis hat einen goldenen Rand; nach dem Ausräumen verschwindet er, damit du siehst, wo du schon warst. Die absichtlich aufgebrochene Holzkiste bleibt Kulisse — genau die Unterscheidung, die sie signalisieren soll. Funktioniert auch im Mehrspieler-Modus, server-autoritativ (#597)
- **Die Kampagne hat ein Finale**: Mission 7 „Der Schwarm" führt dich sechs Wellen tief ins Nest zum Schwarmgeist. Der Nekromant aus Mission 5 ist jetzt der Wächter am Rand — nicht mehr die Quelle. Nach dem Finale gibt es einen Epilog (#600)
- **Medaillen für Kampagnen-Missionen**: Bronze fürs Bestehen, Silber wenn du zusätzlich das Bonusziel erfüllst, Gold wenn du dabei keinen einzigen Treffer einsteckst. Deine beste Medaille pro Mission bleibt erhalten — ein schlechterer Durchlauf nimmt sie dir nicht weg. Sichtbar auf den Missionskarten und im Nachkampf-Bericht (#600)
- **Bonusziele zählen jetzt wirklich**: Sie standen bisher nur im Briefing und wurden nie ausgewertet. Jetzt bringen sie beim Erfüllen Credits, einen Banner und einen Sound — und sie entscheiden über deine Medaille. Die Missionen 5 und 6 haben endlich eigene Bonusziele, vorher konnten sie höchstens Bronze erreichen (#600)
- **Die Missionsauswahl erzählt in drei Akten** — Ausbruch, Rückzug, Abstieg — statt sieben Kacheln in einer Reihe zu zeigen (#600)
- **Sporen-Pfützen in verseuchten Sektoren**: Labor- und Hive-Sektoren, die als verseucht generiert werden, haben jetzt giftgrüne Pfützen am Boden. Wer drinsteht, verliert stetig Lebensenergie (6 pro Sekunde, in halbsekündigen Schüben) — Zombies sind dort zuhause und nehmen keinen Schaden. Die Pfützen liegen für die ganze Karte fest und entstehen aus dem Karten-Seed, sind also in jedem Durchlauf mit demselben Seed an denselben Stellen (#600)
- **Horden-Angriff mitten in der Welle**: Ab Welle 8 kann eine Welle auf halbem Weg kippen. Drei Sekunden Vorwarnung — Sirene, rot pulsierender Bildschirmrand, Banner „HORDE IM ANMARSCH" — dann 20 Sekunden dreifache Spawnrate und 30 % zusätzliche Zombies, die auch erledigt werden müssen. Danach Entwarnung. Pro Welle wird höchstens einmal gewürfelt (25 % Chance), und im Mehrspieler-Modus erleben alle Clients dieselbe Vorwarnung und denselben Druck (#600)
- Drei weitere neue Items: **Credits** (60 Credits sofort, wachsen mit der Wellenzahl wie die Beute aus Kills — auf Welle 10 sind es 98), **Schadens-Boost** (10 Sekunden 1,5× Schaden, für Nahkampf und Schusswaffen) und die **Bombe** (ab Welle 10; räumt beim Aufsammeln alles im Umkreis von 420 Pixeln mit 150 Schaden weg, Bosse sind immun, Spieler nehmen keinen Schaden — mit Blitz-Blende, Explosionswucht und Bildschirm-Beben) (#600)
- Neues Item **Panzerung**: gibt 25 Schild-Punkte (maximal 50, also zwei Aufnahmen). Der Schild fängt Treffer komplett ab, bevor überhaupt Lebensenergie verloren geht — ein Treffer, den die Panzerung schluckt, kostet keine HP. Im HUD zeigen blaue Segmente neben dem HP-Wert an, wie viel Schild noch steht; das gerade schmelzende Segment leert sich sichtbar. Bosse lassen Panzerung fallen. Funktioniert identisch im Mehrspieler-Modus: der Server überträgt den Schild-Stand, und ein abgefangener Treffer erzeugt trotzdem Trefferfeedback (#600)
- Drei neue Zombie-Typen bringen alle 4–5 Wellen eine neue Mechanik statt bloßer Stat-Inflation: Der **Splitter** (ab Welle 12, ockerfarben) zerplatzt beim Tod in zwei flinke Brutlinge. Der **Screamer** (ab Welle 16, blau mit stechend-cyanen Augen) heult alle sechs Sekunden eine Sirene — ein sichtbarer Ring zeigt den Radius, in dem die Horde vier Sekunden lang +35 % Tempo bekommt. Der **Gepanzerte** (ab Welle 20, gunmetal) blockt 75 % des Beschusses von vorn — flankieren oder mit der Klinge kommen, Nahkampf umgeht den Schild komplett (#600)
- Bestehende Typen haben wieder klare Nischen: Der Tank ist eine unaufhaltsame Wand (mehr HP/Schaden und 70 % Knockback-Resistenz — nicht mehr dauerhaft zurückstoßbar), der Korrumpierte ist jetzt ein zerbrechlicher Fernkampf-Störer statt zweiter Tank, und die Beute von Fast/Explodierern ist normalisiert (#600)
- Boss-Kämpfe fühlen sich jetzt wie Arenen an — ohne Türen zu verriegeln: Solange der Boss lebt, wird der Nebel etwas dichter und eine Kampf-Vignette bleibt aktiv; Phasenwechsel werden von einem Blitz-Akzent unterstrichen. Der Sieg ist ein Moment: kurzer Hit-Stop, Zeitlupe mit Kamera-Zoom, eine Münzfontäne am Boss — und die Musik blendet vom Boss-Theme zurück zur Wellen-Atmosphäre, wenn noch Zombies übrig sind (#600)
- Boss-Intro-Cinematics: Vor Boss-Wellen legt sich ein Letterbox-Rahmen über das Bild, ein kurzes Intro-Video mit Boss-Brüllen spielt (per Klick oder Taste überspringbar), danach erscheint die Namens-Karte des Bosses. Im Einzelspieler startet die Welle erst nach dem Intro (der „Bereit"-Klick startet das Video), im Multiplayer läuft es mit 4-Sekunden-Auto-Skip beim Boss-Spawn. Abschaltbar in den Einstellungen („Boss-Intros"); bei reduzierter Bewegung oder fehlendem Video greift automatisch das bisherige Banner. Die Videos selbst kommen mit dem Asset-Paket (Phase 7) — bis dahin läuft überall der Banner-Fallback (#600)
- Boss-Phasenwechsel sind jetzt ein Ereignis: Wenn der Schwarmgeist eskaliert, gibt es ein Banner („DIE TENTAKEL ERWACHEN" / „RASEREI"), einen violetten Bildschirm-Blitz, Kamera-Beben und Sound — vorher passierte der Wechsel komplett stumm. Boss-Wut zeigt einen roten Vignetten-Doppelpuls mit Banner. Der Glüh-Effekt des Schwarmgeists wächst pro Phase (+30 %/+60 %) und pulsiert schneller. Die Boss-Musik reagiert endlich auf den Kampf: Sie hält bei lebendem Boss eine Mindest-Intensität, steigt mit jeder Phase und treibt bei Wut fast ans Maximum (#600)
- Boss-Angriffe zeigen jetzt Telegraphen am Boden, bevor der Schaden kommt: Slam (orange Scheibe mit kontrahierendem Ring), Schockwelle (rot), Sturmangriff (rote Bahn mit wandernden Pfeilen), Tentakel (violette Kreise mit füllendem Fortschrittsbogen an den echten Austrittspunkten), Beschwörung (rotierender Runenkreis) und Teleport (grüne Giftwarnung + violetter Implosionsring). Der Schlag-Einschlag löst zusätzlich eine sichtbare Druckwelle aus. Bei reduzierter Bewegung bleiben die Gefahrenzonen sichtbar — nur die Animation steht still (#600)
- Tentakel-Felder und Giftwolken des Schwarmgeists sind endlich sichtbar: pulsierende violette Zonen mit rotierenden Tendril-Bögen bzw. grüne Wolken, die zum Lebensende hin ausblenden — vorher haben unsichtbare Flächen Spieler getötet. Funktioniert identisch im Einzel- und Mehrspieler-Modus. Neuer Sound: nasses Aufbrechen des Bodens, wenn Tentakel sich ankündigen (#600)
- Der Soldat hält seine Waffe jetzt sichtbar in den Händen: je nach Waffenart eine eigene Haltung (Gewehr beidhändig, Pistole einarmig mit Stützhand, Klinge tief mit breitem Stand, Raketenwerfer auf der Schulter). Das Mündungsfeuer erscheint an der Waffenmündung statt in der Körpermitte (#600)
- Karten-Sektoren: Jede Karte zerfällt jetzt in 2–3 zusammenhängende Zonen mit eigener Identität — im Bunker etwa ein gesicherter Bereich mit mehr Munition, ein überranntes rotbraunes Viertel mit mehr Medkits und ein Blackout-Trakt, in dem die Lampen kaum noch Reichweite haben, dafür Speed-Boosts warten. Labor und Nest haben eigene Zonen-Sets (Reinraum, Containment-Bruch, Server-Flügel / Nest, Verdauungstrakt, Brutmutter-Zugang). Korridore bleiben neutral — man spürt den Übergang (#600)
- Der Abstieg: Ab Welle 10 wechselt die Welt ins kalte Labor, ab Welle 20 ins organische Nest — mit Blackout-Übergang, „ABSTIEG"-Banner und neuem Layout aus demselben Seed. Beim Kartenwechsel wird alles Alte aufgeräumt (liegengebliebene Items, Minen, Blutspuren, Leichen) und das Team landet gemeinsam am neuen Startpunkt. Funktioniert auch im Multiplayer: Der Server baut autoritativ um und alle Clients leiten dieselbe Karte aus Seed und Welle ab — ohne dass Kartendaten übers Netz gehen; wer mitten im Spiel dazukommt, landet direkt auf der richtigen Karte (#600)
- Balance-Simulation (`npm run test:sim`): spielt Wellen headless mit einem Bot durch und schreibt einen Vorher/Nachher-Report — Grundlage für die kommende Balance-Überarbeitung (#601)

## [0.70.0] — 2026-07-28

### Added
- Prestige-Rang Meta-Progression: Jeder abgeschlossene Run bringt jetzt XP (Wellen, Kills, Boss-Kills, Daily-Challenge-Abschlüsse — skaliert mit Schwierigkeit, +15% im Multiplayer, max. 4000 XP pro Run). 12 Ränge vom Rekrut bis Overwatch; 5 Spielerfarben werden erst durch Ränge freigeschaltet (gesperrte Farben ausgegraut mit Schloss + Rang-Tooltip in Einstellungen und Lobby). Rang-Badge mit Mini-XP-Bar im Hauptmenü, animierte XP-Anzeige mit Count-Up und Rangaufstiegs-Banner im Game-Over-Screen. Eingeloggt wird XP server-autoritativ berechnet und gespeichert (SP via REST, MP via Socket), als Gast lokal im Browser. Daily-Challenge-Fortschritt wird jetzt nach jedem Run automatisch an den Server gemeldet (#593)
- Lighting-Overhaul „Dark & Readable": Das Spiel ist wieder dunkel (FOG 0.45→0.62) — kompensiert durch ~45% größere Raum-Lichter, ein zweites Licht in großen Räumen, kaputte flackernde Lampen, dunklere Korridore und Rim-Licht auf Möbeln. Neuer Helligkeits-Regler in den Einstellungen (#591)
- Wetter-Events: Regen, Sturm (mit Blitzen, die kurz die ganze Map erhellen, + Donner) und Blackout (nur Taschenlampen ab Welle 10) als neue Wellen-Modifikatoren mit eigenen Sound-Loops — auch im Multiplayer synchron (#592)
- Komplett neues Menü-Artwork: KI-generiertes Ruinen-Plaza-Panorama mit Ken-Burns-Drift ersetzt die SVG-Silhouetten (#588)
- Landing-Page-Hero: cinematisches Key-Art (Soldat vs. Horde) statt SVG-Collage, dazu og:image/twitter:image für Social-Previews und ein Favicon (#588)
- Charakterauswahl mit gemalten Klassen-Portraits (5 Klassen, klassenfarbene Rahmen + Icon-Badges) statt CSS-Kreisen (#588)
- Boss-Ankündigungs-Banner mit Splash-Artwork des jeweiligen Bosses (Brute/Necromancer/Hivemind) (#588)
- Todes-Choreographie: Jeder Zombie-Typ stirbt jetzt sichtbar anders — Standard sackt zusammen, Fast fällt im Spin, Tank kippt schwer, Corrupted schmilzt; Bosse bekommen Mehrphasen-Tode (Brute: Kneel→Crack→Shockwave, Necromancer: Auflösung von unten, Hivemind: Core-Blitz + Implosion). Gore-abhängige Blutspuren, reduced-motion-Fallback (#590)
- KI-generierte Boden-Texturen für alle 6 Raumtypen (Beton, Labor-Keramik, Büro-Teppich, Riffelblech, Linoleum, Korridor) — seamless getiled, mit prozeduralem Fallback wenn Assets fehlen (#588)
- Echte Musik: 4 KI-generierte Soundtracks (Menü, Vorbereitungsphase, Kampf, Boss-Theme) ersetzen die prozeduralen Ambient-Loops — Boss-Wellen bekommen erstmals ein eigenes Theme (#589)
- Zombie-Growls: 3 echte Growl/Schrei-Varianten (Anti-Ermüdungs-Rotation) + Boss-Roar beim Boss-Spawn (#589)
- Audio-Datei-Pipeline: Sounds können jetzt aus Dateien kommen, mit automatischem Fallback auf die prozeduralen Synths (#587)

## [0.69.0] — 2026-03-15

### Added
- Melee slash arc VFX — visible sweep arc for knife and katana attacks showing attack range (#584)
- Zombie spawn emergence animation — zombies rise from the ground instead of appearing instantly (#583)
- Main menu artwork enhanced — brighter palette, blood puddles/splatters, fire glow, detailed zombie silhouettes (#581)

## [0.68.0] — 2026-03-15

### Fixed
- Katana melee range increased from 64px to 80px for clear differentiation from knife (48px) (#575)
- Door visibility improved — stronger 3-layer glow (amber closed, green open) + brighter panel colors (#576, #579)
- Furniture colors brightened ~20% to distinguish from wall tiles + fixed ammo crate drawing outside tile bounds (#577)

### Added
- Per-weapon ammo purchase in shop — buy ammo individually per ranged weapon instead of bulk "refill all" (#578)

### Changed
- Crate interaction clarified — broken/looted crate visuals clearly signal non-interactable (#580)

## [0.67.0] — 2026-03-15

### Fixed
- 9 pre-existing TypeScript errors in test files (AchievementType + PathResult mocks) (#558)
- Shop panel appearing as ellipse — border-radius 50% replaced with radius-lg token (#572)
- HUD layout shift during weapon reload — visibility toggle instead of display toggle (#569)
- Zombie counter showing "0 / 0" during PREP phase — hidden when no zombies spawned (#573)
- Game-over buttons too wide — constrained with items-center + removed confusing share button (#568)

### Changed
- Shop body scrollbar styled to match military terminal theme (#571)
- Feedback form migrated to military terminal design tokens (#570)

## [0.66.0] — 2026-03-15

### Fixed
- Game input (shooting) no longer leaks through game-over/mission-end screens (#560)
- Campaign mission completion no longer races with wave advancement (immediate gameOver instead of setTimeout) (#561)
- "Next Mission" button now navigates to campaign select (was silently retrying same mission) (#562)
- Magazine upgrade hidden in shop for melee weapons (knife, katana) — irrelevant stat (#563)
- HUD weapon names now show translated names instead of raw config keys (#564)
- Crate/ammo_crate furniture redrawn as broken/opened to prevent false loot expectations (#565)

## [0.65.0] — 2026-03-12

### Added
- ARIA live regions on HUD: wave/ammo counter (polite), HP critical alert (assertive) (#554)
- aria-label on seed randomize icon-only button (#554)
- i18n key hud.hpCritical (de + en) (#554)
- AUDIO-BUDGETS.md: categories, voice limits, format specs for 73 procedural synth defs (#555)
- Auth Threat Model: STRIDE analysis for auth/session flow (#555)
- 13 new E2E tests: landing page, leaderboard, wave progression, boss encounter (#556)
- 3 modal-width CSS design tokens with clamp() responsive sizing (#553)

### Changed
- state-sync.ts: 6 entity sync functions extracted to entity-sync.ts (986→612 lines) (#550)
- lobby-manager.ts: 8 pure render functions extracted to lobby-views.ts (645→321 lines) (#551)
- menu-views.ts: 5 hardcoded hex colors replaced with design tokens (#552)
- Overlay inline widths replaced with --modal-width-sm/md/lg tokens (#553)
- hivemind-ai.test.ts renamed to boss-ai-hivemind.test.ts (naming convention) (#555)

## [0.63.0] — 2026-03-11

### Changed
- admin-dashboard.ts split into admin-views.ts (render functions) + admin-dashboard.ts (orchestrator) (#509)
- audio-manager.ts split: SYNTH_BANK + LOOP_DEFS + types extracted to synth-bank.ts (#508)
- menu-manager.ts split into menu-types.ts (interfaces + helpers) + menu-views.ts (render functions) + menu-manager.ts (orchestrator) (#507)
- OpenAPI 3.1 spec documenting all 21 REST endpoints (docs/contracts/api-v1.yaml) (#505)
- AsyncAPI 3.0 spec documenting all 22 Socket.IO events (docs/contracts/websocket-v1.yaml) (#506)
- ADR-0016: Large File Split Strategy documented (#510)

## [0.62.0] — 2026-03-11

### Fixed
- Mouse/aim not working in game — InputManager now reads PointerEvents from canvas instead of window (#524)
- Game Over overlay graphic errors — broken stat rows and misaligned buttons fixed (#527)
- [E] interaction prompts not triggering door toggle — edge detection debounce corrected (#528)
- No visual feedback when zombie dies without item drop — "No Loot" text floater shown (#529)
- "ZK" text visible on landing page removed (#525)

### Changed
- Player character redesign: "stare figure" — 3-layer split (legs + torso follow movement, head follows mouse aim direction) (#530)
- Main menu: centered layout with full-viewport SVG background artwork (was left-panel, desktop-only) (#531)
- Menu scene SVG: landscape viewBox (1200×800), 8 zombie silhouettes, wider cityscape, opacity 0.35 (#531)
- Daily Challenges overlay: redesigned with CSS classes matching achievements terminal aesthetic (#535)
- Feedback Form: migrated from hardcoded colors to design tokens (--bg-overlay-heavy, --menu-backdrop, --font-mono) (#536)
- Feedback Form buttons: inline styles replaced with menu-btn/menu-btn-ghost/menu-btn-primary classes (#536)
- Settings menu: custom scrollbar styling (6px width, OKLCH green thumb, dark track) (#533)

### Added
- Admin Dashboard link in settings menu for admin-role users (#534)

## [0.61.0] — 2026-03-11

### Fixed
- FeedbackForm: ESC key no longer triggers grenade throw — capture-phase keydown handler isolates overlay input (#512)
- Invisible zombies: bosses now always visible (0.3 alpha minimum), regular zombies show faint silhouette within 800px detection range (#513)
- Zombies/bosses no longer spawn inside walls — spiral search relocates to nearest walkable tile (#514)
- Campaign Mission 4: no longer fails despite meeting kill quota — wave limit off-by-one fixed (#515)
- Wave 2 R-key: PREP phase ready signal now works after every wave, not just wave 2+ (#516)
- MG ammo refill: reserve calculation now matches weapon factory (maxReserveAmmo - magazineSize), preventing overfill (#517)

### Added
- Player Profile: public profile page per nickname — lifetime stats, favorite class, last 10 games
- Post-Game Summary: kills-per-wave bar chart, session time, class icon, Share + Same Map buttons
- Spectator Mode: join multiplayer rooms as observer — switch player views (1-4), free camera (F)
- Admin Dashboard: server overview, user management (GDPR delete), feedback CSV export, stats
- Hive Mind mega-boss (wave 25): 3-phase encounter — tentacles, shockwave, teleport + poison clouds
- Campaign missions: atmospheric story text, recommended class chips, bonus objectives
- Character class passives now apply in multiplayer server-side (was solo-only)
- Security: XSS protection in SpectatorHUD — player nicknames properly escaped
- Security: CSV export injection prevention — newline stripping + Excel formula character escaping
- Main menu atmosphere: ground fog animation, subtle zombie silhouettes, toxic green glow
- Character select polish: CSS-driven card styling, double avatar ring, class-specific glow
- Game over terminal redesign: monospace stat rows with green labels, terminal-style score input
- SVG logo: crosshair + biohazard trefoil motif, used in menu and landing page
- Impressum and Datenschutz pages (DSGVO compliance, §5 TMG)
- Enhanced OG meta tags: og:site_name, og:locale:alternate, theme-color
- Admin seed account: ENV-based admin user creation (ADMIN_SEED_USERNAME/PASSWORD)
- Admin role management: dropdown selects for user roles, self-role-change prevention
- Admin user search: instant client-side filter on user table
- Admin feedback management: status dropdown selects (new/reviewed/accepted/rejected/done)
- Admin server logs viewer: in-memory ring buffer (500 entries), level/search filters
- Admin game stats: top players table by kills/wave/games
- Character class descriptions: 5 atmospheric blurbs (DE + EN) visible on class selection screen — Soldier, Medic, Scout, Engineer, Demolitions each get a distinct identity
- HUD v2: ammo magazine shown as bullet pips (up to 30 slots, filled/empty) with reserve count — clearer at a glance than raw numbers
- Shop: AUTHORIZED/DENIED stamp animation on purchase success/failure
- Shop: weapon stat bars replacing raw numbers — visual relative comparison across weapons
- Shop: renamed to "REQUISITION TERMINAL" / "REQUISITIONS-TERMINAL"
- Pause menu: redesigned as military terminal panel with corner bracket decorations, pulsing status dot, SYS.HALT amber tag
- Game over: redesigned as "AFTER ACTION REPORT" / "NACHKAMPF-BERICHT" with category header, clean stat rows with dividers, mission success/fail variants
- Last-zombie triumph moment: brief slow-motion (0.3x time scale) + camera zoom (1.05x) when the final zombie of a wave dies — stronger for boss waves (0.25x, 1.08x zoom)
- Tension audio sting when only 1 zombie remains in a wave (builds anticipation)
- Triumph audio sting (ascending tones) replaces wave_complete sound on last kill
- `prefers-reduced-motion` respected — slow-mo and zoom disabled, audio stings still play
- Movement VFX: running dust particles behind the player when moving >50% max speed
- Movement VFX: brake dust clouds when stopping abruptly
- Movement VFX: visual recoil nudge (1-2px opposite to shot direction, 100ms decay) on weapon fire
- Room-type ambient sounds: storage (drip), lab (hum), office (hum), armory (drip), medbay (drip), hallway (wind) — plays at room-appropriate intervals with ±30% timing variation
- Camera smooth-follow: lerp interpolation (no hard snap) + look-ahead offset toward mouse direction
- Zombie idle animations: fast zombies sway nervously (3px amplitude), complementing existing standard (twitching), tank (breathing), exploding (proximity pulse)
- Dynamic music intensity: ambient loop filter/gain responds to nearest zombie proximity and player HP; heartbeat pulse at <25% HP

### Changed

#### Visual & Atmospheric Overhaul (Post-Sprint 36)
- HUD: redesigned as military CRT terminal — dark green panels, monospace font, corner bracket markers, scanline overlay, phosphor green text with glow; replaces glassmorphism panels
- HUD: weapon silhouette SVGs next to weapon name — 12 weapon types with terminal-green graphics
- HUD: glassmorphism panels with backdrop-blur, weapon/ammo text layout fixed, kills counter uses skull icon
- Vignette: rewritten from stacked rectangles to smooth Canvas2D linear gradients — no hard edges, natural photographic falloff; decoupled from gore level (always visible)
- Room-type floor tints: subtle color overlay per room type (storage warm, lab cool, medbay green, armory rust)
- Entities: weapon sizes +20%, item bob +2px amplitude, zombie eye glow stronger
- Atmosphere: more ambient dust particles, larger light source halos
- Landing page: feature tile icons larger, lift-on-hover animation

### Fixed

#### Post-Sprint 36 — Visual & Map Bug Fixes
- Crosshair cursor: restored PixiJS CrosshairRenderer (white + black outline) as screen-space overlay, hidden in menus (#325)
- Fog of war: hard horizontal arc at cone boundary eliminated — angular feathering doubled (30°), 5 soft layers, earlier radial falloff (#326)
- Map generator: minimum room size increased (5→7 tiles) and minimum partition increased (8→10) — rooms are now comfortably navigable, corridors wider (#327)
- Map generator: lamps and explosive barrels no longer spawn inside walls or 1-tile corridors — require at least 3 open neighbouring tiles (#328)
- Doors: bright amber frame added so closed and open doors are instantly recognizable as passageways even in low light (#329)
- HUD live stats: missing translation keys `hud.accuracy` and `hud.damageDealt` added to de.json and en.json — no longer shows raw key names (#330)

### Added

#### Visual & Atmospheric Overhaul (Post-Sprint 36)
- HUD: minimap overlay (120×80px) in top-left corner — shows explored walls, floors, doors, player (green), zombies (red), items (yellow), fog-of-war; 4Hz update rate (#347)
- Shop: redesigned as military terminal interface — CRT scanlines, monospace font, phosphor green, weapon silhouettes (64x32px) on cards, supply icons, enlarged soldier avatar (#348)
- HUD: stats panel with full labels ("Trefferquote"/"Accuracy" instead of "TRF"/"ACC"), live Kills/Min counter, damage-taken red blink; mobile compact mode hides secondary stats (#349)
- HUD: prep-phase UX — pulsing "[B] SHOP" button, countdown bar at screen top, low-ammo warning blink, wave-2 first-time shop tip (#350)
- Main menu: atmospheric background with 3 fog layers, 20 floating dust particles, 3 zombie silhouettes drifting L-R, lightning flash, pulsing title glow; military terminal buttons; prefers-reduced-motion respected (#351)
- Main menu: quick-stats panel — "Last Game: Wave X, Y Kills, Seed: ABCDEF" from localStorage, best wave record, total kills, total play time; clickable seed copies to seed input; hidden for new players (#352)
- Landing page: compacted — removed "How to Play" section (redundant with in-game tutorial), removed showcase grid panels, campaign compressed to inline bullet list, leaderboard shows top 5 + "View all" link (#353)
- Landing page: video hero — gameplay loop video element (WebM + MP4, muted autoplay loop) with poster fallback, SVG fallback on mobile and prefers-reduced-motion, aspect-ratio: 16/9 (#354)
- Wave-complete celebration: coin rain particles, triumph fanfare audio, gold screen flash, count-up animation for kills/gold, "PERFEKT!" badge for no-damage waves, pop-art banner animations (#355)
- Entity visual polish: weapons 30% larger with white outline, zombie eye glow +50% radius and brighter, tank shoulder armor lighter and outlined, fast zombie 6 speed lines (was 4), exploding zombie pulses faster near player (<150px), all zombie types more distinguishable at distance (#356)

#### Sprint 13 — Quality & Observability
- Structured server logging: JSON format with request IDs, scoped loggers per module, log levels
- E2E auth flow tests: 14 tests covering register, login, session persistence, validation, landing page auth
- E2E gameplay tests: leaderboard smoke test, language switch text verification, HP bar test
- Grenade inventory cap (maxCount: 6) — prevents unlimited grenade hoarding

#### Sprint 14 — Mobile Touch & Build Optimization
- Mobile touch controls: virtual joystick for movement, touch buttons for shoot/reload/grenade
- Responsive game UI for small viewports (HUD, shop, menus scale down)
- PointerEvents API for unified desktop + mobile input

#### Sprint 15 — Bug Fixes & Gameplay Features
- Player starts with pistol + knife instead of knife only
- Tutorial overlay: in-game keybinding reference, available from settings
- Landing page revamped with improved feature sections

#### Sprint 16 — VFX, Gore & Visual Polish
- 3-level gore system: off / light / brutal (previously only on/off)
- Melee VFX: knife slash effect with impact sounds
- Improved item visual distinction between types

#### Sprint 17 — Tech Debt & Quality Gate
- Content-Security-Policy header implemented
- ARIA labels and keyboard navigation for all UI overlays
- Responsive units replacing hardcoded pixel values

#### Sprint 18–20 — Atmosphere & Gameplay
- Fog of War: visibility radius around the player, zombies outside are invisible
- Darker atmosphere: desaturated color palette, ambient overlay, debris and dust effects
- 7 new weapons: Katana, Throwing Stars, Crossbow, Rocket Launcher, Banana Peel, Mine, Firecracker
- Kill-streak system: UT99-style announcements (Double Kill → God Like) for rapid consecutive kills
- Enhanced brutal gore mode: larger blood pools, blood streaks, stronger vignette

#### Sprint 21 — Difficulty Overhaul
- Extreme difficulty mode: 2x HP, 1.8x zombie count, 1.5x speed, 0.5x loot, 0 starting currency
- Ammo multiplier per difficulty level (easy 2x → extreme 0.3x)

#### Sprint 22 — Shop, Landing Page & Avatar
- Landing page redesigned: cinematic marketing layout with feature sections
- Shop weapons categorized into ranged / melee / deployable with i18n display names
- CSS soldier avatar silhouette in shop header (uses player color)

#### Sprint 23–24 — Campaign Mode "Patient Zero"
- Campaign mode with 6 sequential story missions: Ground Zero (survive), Supply Run (collect), The Barricade (protect), Clear the Path (kill quota), The Hive (boss fight), Last Stand (survive 7 waves)
- Campaign overlay: mission select grid with briefing view and story text
- HUD objective display: live progress bar for kill/collect missions
- Campaign game-over screens: "MISSION COMPLETE" (green) / "MISSION FAILED" (red) with retry, next mission, and campaign select buttons
- Mission progress saved to localStorage
- Mid-wave completion checks for kill, collect, and boss objectives

### Changed

#### Sprint 13
- Hard difficulty rebalanced: zombie HP multiplier 1.5→1.3, speed 1.3→1.2, loot 0.7→0.8
- Refactored create-renderer.ts (431→220 LoC) and create-ui.ts (529→284 LoC) into focused modules

#### Sprint 14
- Bundle splitting: manualChunks for pixi-core, pixi-scene, socket-io, game chunk

#### Sprint 18–20
- Zombies rebalanced: weaker but more numerous for horde feel
- Darker desaturated zombie palette with larger silhouettes and bone details

#### Sprint 21
- All difficulty presets rebalanced with ammo scaling

#### Sprint 22
- Shop redesigned with weapon categories and i18n display names
- Landing page redesigned from tactical briefing to cinematic marketing layout

### Fixed

#### Sprint 13
- Menu display bug: authenticated username now re-renders on page reload

#### Sprint 15
- WaveSystem state not reset on Play Again (restart bug, P0)
- Shop overlay not closing properly after purchase
- Cursor visibility issues during gameplay
- Item pickup collision detection
- Knife damage not applying correctly
- Ghost players after disconnect
- Shotgun pellet spread inconsistency

#### Sprint 18–20
- Boss respawn bug: bosses no longer respawn after death event
- Wave banner not centered on screen
- Multiplayer/singleplayer parity issues (starting currency, item spawns, item sync)
- All game state (gore, blood, items, systems) properly reset on restart

## [0.7.0] — 2026-02-28 — Sprint 12: Accounts + Landing Page

### Added
- Persistent user accounts: register, login, logout with session cookies (scryptSync hashing, SQLite sessions)
- Auth UI overlay: login/register forms, ESC close, inline validation, server error display
- Landing page: "Tactical Briefing" design with hero, feature grid, scanline texture, scroll-reveal animations
- Vite MPA setup: `/` serves landing page, `/play` serves game (separate bundles, no PixiJS on landing)
- Account linking: guest highscores/stats auto-claimed on registration (case-insensitive nickname match)
- Auth integration: landing page shows "Weiter spielen" for logged-in users, query param `?auth=login|register` auto-opens auth overlay
- Socket.IO auth: session cookie validated on connection, userId tracked for authenticated score submission
- Auth-aware highscore submission: POST /highscores includes userId when logged in
- Boss system: 2 boss types (Brute + Necromancer) every 5 waves starting at wave 5
- Brute AI: 3-state FSM (IDLE/CHARGE/SLAM), slam area damage, enrage at 50% HP
- Necromancer AI: summon (3 fast zombies), bolt (ranged projectile), phase shift (teleport), keep-distance behavior
- Boss rendering: type-specific visuals (Brute: shoulder spikes, charge trail, slam shockwave; Necromancer: skull, orbs, summon circle)
- Boss HUD: screen-top health bar with name + percentage, approaching announcement banner
- Boss loot & leaderboard: bossesKilled tracking, boss_kills column in DB tables + leaderboard, boss kill gold flash VFX
- Language switcher with browser detection (`navigator.language`) + localStorage persistence
- Settings Menu accessible from Main Menu (Language, Audio Mute, VFX toggle, Controls help)
- Controls Help overlay (keybinding table: WASD, Mouse, R, G, E, 1-4, ESC)
- Language toggle in Pause Menu (instant re-render of all UI strings)
- IP-based API rate limiting (sliding window, 5 writes/min, 30 reads/min, 429 + Retry-After)
- E2E test suite with Playwright (22 tests: smoke, game flow, settings, controls)
- Production deployment support: relative URLs, Vite dev proxy, Nginx config, deployment runbook
- Solo highscore submission from game over screen (nickname input, POST endpoint, Zod validation)
- Game Over → Play Again restart loop with full state reset (player, barricades, systems, VFX)
- Multiplayer Game Over → Return to Lobby flow (server-authoritative, ready state reset)
- Multiplayer host migration on disconnect (grace period expiry → auto-migrate, `host:migrated` event, HUD banner)
- Game duration tracking in SessionStats
- Grenade landing marker: aim preview crosshair showing predicted impact position before throw
- In-flight grenade landing dots: small target circles at each airborne grenade's destination
- Blast wave VFX: expanding orange ring on grenade explosion (fades over 400ms)
- Scarier zombie designs: dark desaturated palette, glowing eyes, cracks, teeth (standard), claws + slash marks (fast), bone plates + scars (tank), bloated jittering body with glowing cracks (exploding)
- Soldier player design: torso with upper/lower body distinction (vest + pants), visible legs with walking animation, helmet with visor instead of circle head, separate arms toward weapon, per-weapon details (scope, pump grip, barrel vents, blade edge)
- Player color customization: 10 color palette, color picker in lobby (MP) and settings (solo), unique color enforcement in multiplayer, color synced via network protocol, localStorage persistence
- Item spawns on map: 4 item types (ammo, grenade, medkit, speed boost) spawn during active waves with weighted random selection, floating bob animation, glow pulse, type-specific icons, blink near despawn, proximity pickup with audio/particle feedback
- Procedural map generation: BSP room algorithm with Mulberry32 PRNG, 6-char seed codes, seed input in main menu with randomize button, HUD seed display, deterministic replay via seed, server-side procedural maps for multiplayer, corridor connections, cover blocks, spawn point placement, barricade chokepoints, flood-fill reachability validation

### Fixed
- Multiplayer: client now listens to server `game:over` event (was relying on local WaveSystem only)
- Multiplayer: ready states reset after game over (prevents instant re-start)
- Multiplayer: disconnected players now properly removed from room after grace period (was leaving stale room state)

## [0.6.0] — 2026-02-26 — Sprint 6: Visual Polish, Audio & Economy Balance

### Added
- Enhanced player rendering (rounded body, head, weapon per type, shadow, outline)
- Type-specific zombie rendering (standard w/ arms, fast diamond, tank w/ HP bar, exploding w/ glow)
- Weapon-type-specific projectile visuals (pistol white, shotgun amber, MG blue rect, sniper trail)
- Grenade rendering with pulsing glow and fuse indicator
- Background ambient music (procedural noise loops, prep/wave crossfade)
- 7 new audio events (wave_start, wave_complete, player_downed, player_revived, purchase, ui_click, game_over)
- Enhanced map rendering (floor grid lines, wall bevel effect, barricade wood grain)
- Event-feedback wiring (blood burst on downed, sparks on revive, gold flash on wave complete)

### Changed
- Economy rebalanced: starting currency 0→150, higher zombie loot, lower shop prices
- Particle counts increased (blood 6→10, explosion 12→20), pool 500/1000→800/1500

## [0.5.0] — 2026-02-26 — Sprint 5: Persistence, Stats & Deployment

### Added
- SQLite database (better-sqlite3, WAL mode, auto-migration)
- Highscores table and repository (insert, query top, query by nickname)
- Game stats tracking (per-player kill/shot/hit attribution via EventBus)
- REST API: GET /api/v1/highscores, GET /api/v1/stats/:nickname
- Leaderboard UI overlay (sortable by wave/kills, loading/error/empty states)
- Docker multi-stage build (Alpine + tini), docker-compose with health check
- GitHub Actions CI pipeline (lint → typecheck → test → build → docker)
- Production static file serving with SPA fallback

## [0.4.0] — 2026-02-26 — Sprint 4: Multiplayer & Networking

### Added
- Shared game engine (ECS, systems, entities moved to src/shared/game/)
- Network protocol (InputMessage, GameStateSnapshot, Zod validation)
- Socket handler (guest tokens, room management, 6-char codes, max 4 players)
- Lobby system (4-view HTML overlay: choose → create → join → room)
- Server game loop (ServerGameInstance, 60Hz tick, 20Hz broadcast)
- Client state sync (InterpolationBuffer, client-side prediction + reconciliation)
- Multi-player rendering (colored bodies, nickname labels, downed visual)
- Revive system (3s E-key revive, 15s permanent death, 50% HP restore)
- Disconnect handling (5s grace period, reconnect, ping display)

### Fixed
- Per-weapon sound differentiation (was playing same sound for all weapons)

## [0.3.0] — 2026-02-26 — Sprint 3: Audio, VFX & Game Feel

### Added
- AudioManager (Web Audio API, procedural synth, 11 sound definitions)
- Particle system (ObjectPool 500/1000, 6 effect types, config-driven)
- Screen shake (linear decay, prefers-reduced-motion toggle)
- Damage numbers (floating text, 600ms fade)
- Hitmarker (100ms X-flash overlay)
- Pause menu settings (mute audio, disable VFX, localStorage persistence)

## [0.2.0] — 2026-02-26 — Sprint 2: Economy, Shop & Progression

### Added
- Shop config (Zod-validated shop.json: weapons, upgrades, supplies, cost scaling)
- Shop manager (HTML overlay during PREP phase, click delegation)
- Weapon purchase (4 weapons, wave-gated unlocks, inventory slots)
- Weapon upgrades (damage/fireRate/magazineSize, 3 levels each, pip display)
- Supplies (ammo refill, grenade purchase, repair all barricades)
- Auto ammo refill on wave start
- HUD upgrade stars

## [0.1.0] — 2026-02-26 — Phase 1–3: Core Gameplay

### Added
- Game loop (fixed timestep 60Hz, interpolation, tab-visibility pause)
- ECS (generational indices, sparse component storage, multi-component queries)
- Spatial hash grid (64px cells, O(n) collision queries)
- Input manager (WASD + mouse, pause-gating)
- Player (movement, wall collision, HP/death, i-frames)
- Weapons (pistol, shotgun, MG, sniper, grenades with hit detection)
- Zombies (4 types: standard, fast, tank, exploding with distinct AI)
- A* pathfinding (NavGrid, BinaryHeap, octile heuristic, budgeted)
- Wave system (state machine, interval spawning, progressive scaling, type unlocks)
- Tile map (string-based terrain, Zod-validated JSON, 60x40 arena)
- Barricade system (destructible, repairable, tile/nav sync)
- Game state machine (MAIN_MENU → IN_GAME → PAUSED → GAME_OVER)
- HUD overlay (HP bar, ammo, wave, currency, zombie counter)
- Menu system (main menu, pause, game over with stats)
- i18n foundation (custom translator, de + en, 24 initial keys)
- Data-driven config (weapons.json, zombies.json, waves.json, game.json)
- 9 Architecture Decision Records (ADRs)
