# Margonem-Dodatki-Haju

Zestaw dodatków do Margonem (stary interfejs – SI) w jednym skrypcie, z wygodnym menedżerem dodatków.

**Autor: Haju**

![Menedżer dodatków](docs/menedzer.png)

## Instalacja

1. Zainstaluj w przeglądarce rozszerzenie **[Tampermonkey](https://www.tampermonkey.net/)**.
2. Otwórz plik **[Menedzer_Dodatkow_Haju_SI.user.js](https://raw.githubusercontent.com/Haju1337/Margonem-Dodatki-Haju/main/Menedzer_Dodatkow_Haju_SI.user.js)** – Tampermonkey zaproponuje instalację, kliknij **Zainstaluj**.
3. Wejdź do gry. Za pierwszym razem menedżer otworzy się sam – zaznacz dodatki, których chcesz używać.

Po instalacji Tampermonkey sam pobiera nowe wersje z tego repozytorium.

## Menedżer dodatków

- **Płonące H** na ekranie – kliknięcie otwiera menedżer (ikonę można przeciągać).
- **Alt+G** – otwiera i zamyka menedżer (skrót można zmienić w zakładce *Ustawienia*).
- Wszystkie dodatki są na start **wyłączone** – włączasz tylko te, których potrzebujesz. Wyłączone dodatki w ogóle się nie uruchamiają.
- **⚙** na karcie dodatku – jego ustawienia w oknie menedżera.
- **▣** na karcie dodatku – pokazuje lub chowa przycisk dodatku na ekranie.

![Ustawienia dodatku w menedżerze](docs/ustawienia.png)

## Motywy

Zakładka **Motywy** w menedżerze zmienia wygląd całego okna gry – jednym kliknięciem, bez wpisywania własnego CSS:

- **Wygląd gry** – oryginalny wygląd Margonem.
- **NI Ciemny** – ciemny, nowoczesny wygląd w stylu nowego interfejsu.
- **Haju Zielony** – ten sam styl w zielonej kolorystyce menedżera dodatków.
- **Królewski Szafir** – granat, biel i złoto: szeryfowe litery, podwójna złota ramka gry, złote narożniki i romby przy tytułach okien.

Motywy obejmują ramkę gry, panel postaci (zakładki statystyk i odtwarzacz muzyki), dolny pasek z czatem, listę przyjaciół i wrogów, okna zadań, klanów i mapy świata oraz okno konfiguracji. Wszystkie są w całości autorskie (Haju) – rysowane kodem (SVG + CSS), bez cudzych grafik.

## Dodatki

| Dodatek | Co robi |
|---|---|
| **Podgląd EQ** | Opcja „Pokaż EQ” w menu gracza (mapa i walka): okienko z ekwipunkiem, dymkami przedmiotów i sumą statystyk. Zastępuje też „Pokaż ekwipunek” z innych dodatków (np. lista graczy, minimapa). |
| **Szukaj profilu** | Opcja „Wyszukaj profil” w menu gracza – otwiera jego profil na stronie Margonem. |
| **Menu z daleka** | Menu innego gracza prawym przyciskiem bez podchodzenia: zaproszenie do drużyny, przyjaciele, wrogowie. |
| **Jedna konfiguracja** | Zapamiętuje ustawienia gry i nakłada je na każdą postać. W ustawieniach wybierasz postacie (z outfitem, nickiem i światem), które mają wspólne ustawienia gry i wszystkich dodatków menedżera – także między światami. Przycisk JK otwiera te ustawienia. |
| **Menedżer toreb** | Wyszukiwanie, sortowanie (także każdej torby osobno), łączenie stosów, usuwanie przeterminowanych przedmiotów, szybkie wyszukiwanie pod własnym skrótem. Sortownik: szybki podział toreb na teleporty, teleporty Czerwonego Smoka, leczące, błogosławieństwa i akcje, z własnym skrótem. |
| **Fluid SI NG** | Płynny ruch postaci, kamery, innych graczy i chowańców oraz łagodny teleport. |
| **Ramki NI na SI** | Ramki przedmiotów i dymki przedmiotów w stylu nowego interfejsu: 7 stylów ramek, nakładki poziomu ulepszenia, własne obrazki oraz stare ramki SI od graczy (z podpisami autorów) – wszystko do wyboru w ustawieniach. |
| **Szukaj na aukcji** | Upuść przedmiot na pole, aby znaleźć takie same na aukcji; PPM – przedmioty na Twój poziom i profesję. |
| **Super Sprzedawca** | W sklepie przyciski 1, 2, 3 wrzucają do sprzedaży całą torbę poza chronionymi rodzajami przedmiotów. |
| **Atak klawiszem** | Atak na potwora stojącego obok: walka szybka (domyślnie E) albo turowa (domyślnie R). |
| **Filtr łupów** | W grupie sam zaznacza „Biorę” dla wybranych rzadkości, rodzajów przedmiotów i ceny, resztę oddaje; opcjonalnie akceptuje łup i może nie działać w grupie. Ustawienia osobne dla każdej postaci. |
| **Lepszy czat** | Własne kolory kanałów, mniejsze karty czatu, ukrywanie kart i wybór wiadomości na czacie ogólnym. |
| **Ile expa** | Po walce pokazuje zdobyte doświadczenie także w procentach poziomu; żółte komunikaty wyżej. |
| **Procenty na paskach** | Procent życia i doświadczenia wypisany na paskach HP i EXP. |
| **Ostatnia walka** | PPM na ikonie koloru mapy (obok czatu) otwiera okno ostatniej walki – także po odświeżeniu gry (np. po śmierci). Kolory obrażeń i przycisk kopiowania zapisu. |
| **Usuwanie reklamy NI** | Usuwa z ekranu gry reklamę nowego interfejsu. |
| **New Depo** | Depozyt prywatny i klanowy: zamiana miejscami, łączenie stosów, sortowanie, wyszukiwanie we wszystkich zakładkach, zaznaczanie i przenoszenie grup; w prywatnym także przydziały zakładek (np. zakładka tylko na błogosławieństwa). |

## Pojedyncze dodatki

W katalogu [`dodatki/`](dodatki/) każdy dodatek leży też osobno – dla tych, którzy chcą zainstalować tylko jeden albo podejrzeć i przerobić jego kod. Polecana droga to jednak menedżer: ustawienia części dodatków (np. *Atak klawiszem*) i wspólny zielony wygląd okien są dostępne tylko w nim.

Nie instaluj jednocześnie menedżera i pojedynczego pliku tego samego dodatku – działałby wtedy podwójnie.

## Licencja

[MIT](LICENSE) – możesz dowolnie używać, zmieniać i rozpowszechniać kod, pod warunkiem zachowania informacji o autorze (**Haju**) i treści licencji.
