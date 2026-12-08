# Panel sterowania serwerami (servercontroller)

Webowy panel do zdalnego zarządzania małą domową serwerownią: sprawdzasz, czy serwer działa, włączasz i wyłączasz go,
widzisz zużycie zasobów, sterujesz kontenerami Docker i oglądasz serwer przez kamerę, także z telefonu.

## O projekcie

**Dla kogo.** Dla administratora domowego laboratorium lub małej firmy, który ma dwa serwery w jednej sieci:
**główny** (mocny, wyłączany, gdy nie jest potrzebny, żeby oszczędzać prąd) i **dodatkowy** (mały, włączony
non stop, np. Dell OptiPlex). Panel działa na serwerze dodatkowym, więc jest dostępny także wtedy, gdy główny jest wyłączony.

**Co ma robić.**
- pokazywać, czy serwer główny jest dostępny, i rysować wykres opóźnień (ping),
- włączać go przez Wake-on-LAN i bezpiecznie wyłączać,
- pokazywać zasoby obu serwerów (procesor, RAM, zajęte GB na dyskach, temperatury) oraz ich historię,
- zarządzać kontenerami Docker (start/stop/restart, logi, oś czasu awarii) i stosami docker compose,
- dawać podgląd z kamery USB skierowanej na serwer,
- wysyłać powiadomienia push (PWA), gdy serwer przestanie odpowiadać, kontener padnie albo zasoby przekroczą progi.

Panel steruje sprzętem, więc jest zabezpieczony jak system wystawiony do internetu (przez Tailscale Funnel):
hasło + kod 2FA, blokada konta, CSRF, Content-Security-Policy, dziennik zdarzeń. Szczegóły w sekcji [Bezpieczeństwo](#bezpieczeństwo).

## Zespół

| Imię i nazwisko | GitHub | Zakres |
|---|---|---|
| **[Robert Strzelczyk]** | [@robajs3](https://github.com/robajs3) | projekt indywidualny: całość (backend, frontend, infrastruktura) |

## Technologie

| Warstwa | Technologia |
|---|---|
| Frontend | React 18 + Vite (JSX) jako SPA, React Router, własny hook `usePoll` (odpytywanie API), Chart.js używany bezpośrednio przez `ChartCanvas`, PWA (manifest + service worker) |
| Backend / API | Python 3.12, Flask, Flask-Login, Flask-WTF (CSRF), Flask-Limiter, argon2, pyotp (2FA) |
| Baza danych | PostgreSQL 16, SQLAlchemy, migracje Alembic (Flask-Migrate) |
| Zadania w tle | APScheduler (ping, metryki, stan kontenerów, alerty, heartbeat, retencja danych) |
| Powiadomienia | Web Push z kluczami VAPID (`pywebpush`), service worker, manifest PWA |
| Agent na serwerach | Flask + psutil + Docker SDK, usługa systemd na hoście |
| Wake-on-LAN | mikrousługa w `network_mode: host` |
| Kamera | go2rtc (USB → MJPEG), proxy w Flasku za logowaniem |
| Infrastruktura | Docker Compose, Tailscale Funnel (HTTPS) |

## Frontend: React (SPA)

Wybrałem React, bo panel składa się z powtarzalnych, odświeżanych na żywo widżetów (status, wykresy, tabela
kontenerów, przyciski sterujące), które naturalnie dzielą się na komponenty i współdzielą stan z API.
SPA jest budowana przez Vite, a gotowy bundle serwuje Flask z tego samego origin (to upraszcza sesję i CSRF).

### Komponenty i źródło danych

Kolumna „Dane”: **JSON** to prawdziwy endpoint backendu, **mock** to odpowiedź z `src/mocks/` (tryb `npm run dev:mock`).

| Komponent / strona | Odpowiada za | Dane |
|---|---|---|
| `pages/Login` | login, hasło, kod 2FA; odliczanie po przekroczeniu limitu żądań (429) | JSON + mock |
| `Dashboard` | układ strony głównej, składa poniższe karty | n/d |
| `StatusCard` | status ONLINE/OFFLINE/BOOTING/SHUTTING_DOWN, opóźnienie; przyciski „Włącz (WoL)” i „Wyłącz” zależne od stanu | JSON + mock |
| `ConfirmDialog` | okno potwierdzenia na natywnym `<dialog>`: WoL i wyłączenie serwera (z hasłem) w `StatusCard`, operacje na kontenerach, stosach i urządzeniach push | n/d |
| `ServerCard` | CPU, RAM, dyski, temperatury serwera | JSON + mock |
| `PingChart` | wykres pingu | JSON + mock |
| `ResourcesChart` | wykres CPU, RAM i temperatury w czasie | JSON + mock |
| `RangeButtons` | wybór zakresu wykresów (`aria-pressed`) | n/d |
| `ChartCanvas` | wspólny wrapper na Chart.js, z opisem tekstowym wykresu | n/d |
| `ContainerTimeline` | oś czasu awarii (dotyk, mysz, strzałki; podsumowanie na wąskich ekranach) | JSON + mock |
| `pages/Docker` | tabela kontenerów, akcje, logi, zdarzenia | JSON + mock |
| `pages/Stacks` | lista stosów, edytor compose i `.env`, wynik operacji | JSON + mock |
| `pages/Camera` + `CameraSnap` | zdjęcie i podgląd na żywo, komunikat błędu zamiast zepsutego obrazka | obrazy `/camera/*` (w trybie mock: `public/mock-camera.svg`, adresy w `cameraUrls.js`) |
| `pages/Notifications` + `InstallBanner` | zgoda na push, progi alertów, urządzenia, historia, baner instalacji | JSON + mock (bez włączania push) |
| `Layout`, `ui` (`Msg`, `Updated`), `useMsg` | szkielet, komunikaty z ✕ i znacznik „Zaktualizowano X s temu” | n/d |
| `ErrorBoundary` | błąd renderowania jednej strony pokazuje komunikat z „Spróbuj ponownie”, nawigacja zostaje, zmiana ścieżki czyści błąd | n/d |

### Etapy

- **F1 ✅** JSON API `/api/*` dla wszystkich widoków (bez wersjonowania `/v1`).
- **F2 ✅** Vite + React, logowanie, routing, wspólny klient API (`api.js`: CSRF z jednym ponowieniem po wygasłym tokenie, 401 z komunikatem „Sesja wygasła”, `Retry-After`, limit czasu żądania 15 s, odpowiedź 200 bez JSON-a traktowana jako błąd).
- **F3 ✅** Dashboard: status, sterowanie, wykresy, zasoby.
- **F4 w toku:** strony Docker, Stosy, Kamera i Powiadomienia działają na JSON API, potwierdzenia operacji są w `ConfirmDialog`, kamera ma stan błędu, a tryb mock obsługuje wszystkie strony, także kamerę (obrazek przykładowy). Do zrobienia: motyw jasny/ciemny, PWA z ostatnim statusem w cache, edytor stosów z podświetlaniem YAML i podglądem różnic.

### Odstępstwa od pierwotnego planu

Pierwotny plan zakładał TypeScript, TanStack Query i `react-chartjs-2`. W kodzie jest JSX, własny hook `usePoll`
i Chart.js bez nakładki. Czy migrować do TypeScriptu i TanStack Query, ustalam z prowadzącym.

## Funkcje

Właścicielem wszystkich funkcji jest **@robajs3** (projekt indywidualny). Priorytet MoSCoW: MUST (konieczne), SHOULD (ważne), COULD (opcjonalne), WONT (świadomie poza zakresem). Status: ✅ działa u mnie, 🧪 zaimplementowane, ale niepotwierdzone na docelowym sprzęcie (zakres testów automatycznych opisuje sekcja [Testy](#testy)), ⬜ planowane.

| Funkcja | MoSCoW | Status | Właściciel |
|---|---|---|---|
| [Logowanie, 2FA i dziennik zdarzeń](#logowanie-2fa-i-dziennik-zdarzeń) | MUST | ✅ działa | @robajs3 |
| [Status serwera głównego](#status-serwera-głównego) | MUST | ✅ działa | @robajs3 |
| [Wykres pingów](#wykres-pingów) | MUST | ✅ działa | @robajs3 |
| [Włączanie serwera (Wake-on-LAN)](#włączanie-serwera-wake-on-lan) | MUST | 🧪 zaimplementowane, do potwierdzenia na sprzęcie | @robajs3 |
| [Wyłączanie serwera](#wyłączanie-serwera) | MUST | 🧪 zaimplementowane, do potwierdzenia na sprzęcie | @robajs3 |
| [Zasoby serwerów](#zasoby-serwerów) | MUST | ✅ działa | @robajs3 |
| [Wykresy zasobów](#wykresy-zasobów) | SHOULD | ✅ działa | @robajs3 |
| [Kontenery Docker](#kontenery-docker) | MUST | ✅ działa, do potwierdzenia na sprzęcie | @robajs3 |
| [Oś czasu awarii kontenerów](#oś-czasu-awarii-kontenerów) | SHOULD | ✅ działa | @robajs3 |
| [Stosy docker compose](#stosy-docker-compose) | SHOULD | ✅ działa | @robajs3 |
| [Podgląd z kamery](#podgląd-z-kamery) | COULD | 🧪 zaimplementowane, do potwierdzenia na sprzęcie | @robajs3 |
| [Powiadomienia push i alerty (PWA)](#powiadomienia-push-i-alerty-pwa) | COULD | ✅ działa | @robajs3 |
| Wielu użytkowników (role, osobne konta) | WONT | ⬜ poza zakresem: panel ma jedno konto administratora | @robajs3 |

### Logowanie, 2FA i dziennik zdarzeń

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** wpisuje login, hasło i 6-cyfrowy kod z aplikacji 2FA; po 5 błędnych próbach konto blokuje się na 10 minut.
- **Widok:** formularz logowania (login, hasło, kod), przycisk „Wyloguj” w nagłówku.
- **Dane:** `users` (hash argon2, sekret TOTP, ostatni użyty krok TOTP, licznik błędów, czas blokady), `audit_log` (kto, IP, akcja, czas).
- **Najtrudniejsze:** panel jest publiczny (Funnel): kod TOTP można użyć tylko raz (atomowy zapis kroku czasowego), blokada konta nie może zdradzać, czy login istnieje, do tego CSRF i limit prób per IP.
- **Gotowe, gdy:** poprawne dane logują, ten sam kod nie zadziała drugi raz, piąty błąd blokuje konto, każda próba trafia do `audit_log`; w UI formularz ma etykiety, a po przekroczeniu limitu żądań (429) pokazuje odliczanie zamiast ponawiać wysyłkę.

### Status serwera głównego

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** otwiera dashboard i widzi, czy serwer jest ONLINE, OFFLINE, w trakcie uruchamiania lub wyłączania.
- **Widok:** karta statusu odświeżana co 5 s: kolorowa etykieta, opóźnienie ICMP i TCP, czas od ostatniej zmiany.
- **Dane:** `ping_samples` (ping + test portu co `PING_INTERVAL`), `status_events` (zmiany stanu).
- **Najtrudniejsze:** odróżnienie awarii od chwilowej utraty pakietu (próg `FAIL_THRESHOLD`) oraz stany przejściowe z limitami czasu; gdy worker stoi, panel pokazuje „brak danych” zamiast starego statusu.
- **Gotowe, gdy:** po wyłączeniu serwera status zmienia się na OFFLINE w czasie `FAIL_THRESHOLD × PING_INTERVAL`, a pojedynczy zgubiony pakiet nie daje fałszywego alarmu; w UI przyciski WoL i Wyłącz są aktywne tylko w stanie, w którym mają sens (w stanach przejściowych oba nieaktywne).

### Wykres pingów

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** wybiera zakres 1h, 6h, 24h, 7d lub 30d i ogląda opóźnienia oraz utratę pakietów.
- **Widok:** wykres liniowy (średni i maksymalny ping w ms) ze słupkami utraty pakietów w %.
- **Dane:** `ping_samples` (surowe, `RETENTION_DAYS_RAW`) i `ping_agg` (średnie minutowe, `RETENTION_DAYS_AGG`); endpoint `GET /api/ping`.
- **Najtrudniejsze:** retencja i agregacja bez obciążania bazy, sprowadzenie dowolnego zakresu do ok. 300 punktów, obsługa wygasłej sesji przy odświeżaniu.
- **Gotowe, gdy:** każdy zakres rysuje się poniżej sekundy, a dane starsze niż okres surowych próbek pochodzą z agregatów.

### Włączanie serwera (Wake-on-LAN)

**Właściciel:** @robajs3 · **Status:** 🧪 zaimplementowane, do potwierdzenia na sprzęcie

- **Co robi użytkownik:** klika „Włącz (WoL)” i potwierdza; status przechodzi na „uruchamianie…”, a po starcie na ONLINE.
- **Widok:** przycisk na karcie serwera i komunikat z wynikiem.
- **Dane:** pakiet UDP wysyłany wyłącznie na MAC z konfiguracji, `status_events` (BOOTING), `audit_log`.
- **Najtrudniejsze:** broadcast z kontenera (osobna usługa `wol` w `network_mode: host`) oraz konfiguracja BIOS i karty sieciowej, która bywa kapryśna.
- **Gotowe, gdy:** z całkowitego wyłączenia serwer wstaje po kliknięciu, a brak odpowiedzi po `BOOT_TIMEOUT` kończy się statusem OFFLINE i komunikatem.

### Wyłączanie serwera

**Właściciel:** @robajs3 · **Status:** 🧪 zaimplementowane, do potwierdzenia na sprzęcie

- **Co robi użytkownik:** klika „Wyłącz”, podaje hasło i potwierdza w oknie dialogowym.
- **Widok:** pole hasła z przyciskiem, komunikat wyniku, status „wyłączanie…”.
- **Dane:** stałe polecenie SSH (klucz ograniczony przez `command=` w `authorized_keys`), `status_events`, `audit_log`.
- **Najtrudniejsze:** bezpieczeństwo: żadna wartość z żądania HTTP nie trafia do powłoki, klucz może tylko wyłączyć serwer, host jest weryfikowany po kluczu.
- **Gotowe, gdy:** serwer się wyłącza; złe hasło lub brak tokenu CSRF nie uruchamia SSH, a każda próba jest w `audit_log`; w UI potwierdzenie pokazuje nazwę serwera i wymaga hasła.

### Zasoby serwerów

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** widzi na dashboardzie karty obu serwerów.
- **Widok:** karta na serwer: model procesora, rdzenie i wątki, paski CPU, RAM i dysków (GB użyte z łącznych), temperatury, sieć, GPU (jeśli jest), uptime.
- **Dane:** agent `GET /metrics` (psutil) → `agent_state` (ostatni znany stan w JSONB).
- **Najtrudniejsze:** agent musi działać na hoście, żeby widzieć prawdziwe dyski i czujniki; filtrowanie pseudo-dysków (snap, overlay); pokazanie ostatnich danych, gdy serwer jest wyłączony.
- **Gotowe, gdy:** wartości zgodne z `htop` i `df`, a przy wyłączonym serwerze karta pokazuje „agent nie odpowiada” z godziną ostatnich danych.

### Wykresy zasobów

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** wybiera serwer i zakres i ogląda CPU, RAM (%) oraz temperaturę w czasie.
- **Widok:** wykres liniowy z przełącznikami serwera i zakresu.
- **Dane:** `metric_samples` (surowe) i `metric_agg` (średnie minutowe); `GET /api/metrics`.
- **Najtrudniejsze:** agregacja ważona liczbą próbek i wspólny format dla surowych i zagregowanych danych.
- **Gotowe, gdy:** wykres jest ciągły przy przejściu z surowych próbek na agregaty i pokazuje przerwę, gdy serwer był wyłączony.

### Kontenery Docker

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** przegląda kontenery, uruchamia, zatrzymuje i restartuje je (z potwierdzeniem) oraz czyta logi.
- **Widok:** tabela: nazwa, projekt, obraz, porty, stan, CPU, RAM, restarty, akcje; panel logów pod tabelą.
- **Dane:** agent `/docker/containers` (Docker SDK) → `docker_state`; akcje i logi przez agenta; `audit_log`.
- **Najtrudniejsze:** wydajność przy dużej liczbie kontenerów (równoległy odczyt), liczenie CPU z statystyk Dockera oraz ochrona kontenerów samego panelu (`PROTECTED_PROJECTS`).
- **Gotowe, gdy:** lista zgadza się z `docker ps -a`, akcja zmienia stan w kilka sekund, a kontenera panelu nie da się zatrzymać z panelu.

### Oś czasu awarii kontenerów

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** wybiera zakres 6h–30d i widzi, kiedy które kontenery działały, padły albo zostały zatrzymane.
- **Widok:** poziome paski per kontener (zielony, czerwony, szary) z markerami restartów i OOM oraz lista ostatnich zdarzeń.
- **Dane:** `container_events` (rodzaj, stan po zdarzeniu, kod wyjścia, szczegóły).
- **Najtrudniejsze:** Docker nie przechowuje historii, więc zdarzenia wykrywam porównując kolejne odczyty; trzeba odróżnić awarię (kod wyjścia, OOM) od celowego zatrzymania i obsłużyć pętle restartów.
- **Gotowe, gdy:** ubity kontener pojawia się jako czerwony pas najpóźniej po jednym cyklu odczytu, a zatrzymany świadomie jako szary; w UI szczegóły paska dostępne są dotykiem, myszą i klawiaturą, a na wąskich ekranach pokazuje się podsumowanie.

### Stosy docker compose

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** edytuje plik compose i `.env` stosu (po podaniu hasła), uruchamia Up, Pull, Restart, Down i tworzy nowe stosy.
- **Widok:** lista stosów, edytor tekstowy z zakładkami compose i `.env`, okno z przebiegiem operacji odświeżane na żywo.
- **Dane:** pliki na dysku serwera w katalogach z `AGENT_STACK_DIRS` i `AGENT_STACKS_ROOT`, zadania w pamięci agenta, `audit_log`.
- **Najtrudniejsze:** bezpieczny zapis (walidacja `docker compose config`, kopie `.bak`), długie operacje wykonywane asynchronicznie i uprawnienia agenta do katalogów stosów.
- **Gotowe, gdy:** niepoprawny YAML się nie zapisuje, „Up” uruchamia kontenery, a przebieg operacji jest widoczny, dopóki się nie skończy.

### Podgląd z kamery

**Właściciel:** @robajs3 · **Status:** 🧪 zaimplementowane, do potwierdzenia na sprzęcie

- **Co robi użytkownik:** widzi zdjęcie z kamery na dashboardzie, a na stronie „Kamera” włącza podgląd na żywo i pobiera zdjęcie.
- **Widok:** karta ze zdjęciem odświeżanym co 10 s oraz osobna strona z obrazem MJPEG (5 klatek/s). Gdy kamera nie odpowiada, zamiast obrazu jest komunikat błędu, a karta na dashboardzie ponawia próbę przy kolejnym odświeżeniu.
- **Dane:** go2rtc (kamera USB → MJPEG), proxy we Flasku za logowaniem; `audit_log` dla podglądu i pobrania.
- **Najtrudniejsze:** strumień przez Funnel bez WebRTC (stąd MJPEG) oraz to, że każdy podgląd zajmuje wątek serwera, więc limit jednoczesnych podglądów i czasu.
- **Gotowe, gdy:** podgląd działa na telefonie, zatrzymuje się po zmianie karty lub po limicie czasu, a trzeci równoległy podgląd dostaje komunikat zamiast blokować serwer.

### Powiadomienia push i alerty (PWA)

**Właściciel:** @robajs3 · **Status:** ✅ działa

- **Co robi użytkownik:** instaluje panel jako aplikację na telefonie, włącza powiadomienia i dostaje push, gdy serwer przestanie odpowiadać, kontener padnie albo CPU, RAM, dysk lub temperatura przekroczą progi.
- **Widok:** ekran „Powiadomienia”: włącz/wyłącz na tym urządzeniu, test powiadomienia, progi alertów, aktywne alerty, lista urządzeń i historia alertów; baner „Zainstaluj aplikację” (na iOS podpowiedź „Udostępnij → Do ekranu początkowego”).
- **Dane:** `push_subscriptions`, `alert_state` (stan alertów z histerezą), `alert_events` (historia), `alert_settings` (progi), klucze VAPID w `.env`; dane źródłowe z `status_events`, `agent_state`, `docker_state` i metryk.
- **Najtrudniejsze:** iOS wymaga dodania aplikacji do ekranu głównego (iOS 16.4+); alerty nie mogą się dublować (powiadomienie tylko przy zmianie stanu, histereza 5 pkt, czas trzymania, cooldown `ALERT_COOLDOWN` na pętle restartów); wyłączenie serwera przyciskiem w panelu i celowe zatrzymanie kontenera nie są awarią; a gdy padnie sam serwer z panelem, powiadomi o tym zewnętrzny heartbeat (`HEARTBEAT_URL`).
- **Gotowe, gdy:** po wyłączeniu serwera głównego telefon dostaje push w ciągu minuty, a ten sam alert nie przychodzi wielokrotnie.

**Jakie alerty i kiedy:**

| Alert | Warunek | Ustępuje |
|---|---|---|
| Serwer główny nie odpowiada | status OFFLINE (po `FAIL_THRESHOLD` nieudanych próbach), także gdy nie wstał po WoL; **nie** po wyłączeniu z panelu | status ONLINE |
| Agent nie odpowiada | brak danych z agenta dłużej niż „utrzymuje się przez” | agent odpowiada |
| Kontener | stan „padł” (kod wyjścia ≠ 0/137/143, OOM, pętla restartów) lub „niezdrowy”; zatrzymanie celowe jest cichym końcem alertu | kontener działa i jest zdrowy |
| CPU, RAM, dysk (każdy punkt montowania), temperatura | wartość ≥ próg przez „utrzymuje się przez” (domyślnie 3 min) | wartość < próg − 5 |

Domyślne progi: CPU 90%, RAM 90%, dysk 90%, temperatura 80°C; wartość 0 wyłącza dany próg. Alerty o serwerze głównym i jego agencie
milkną, gdy serwer jest wyłączony (agent o kluczu `MAIN_AGENT_KEY`).

**Konfiguracja:**

1. Klucze VAPID: `docker compose exec web flask --app app gen-vapid`, wynik wklej do `.env` (`VAPID_SUBJECT` ustaw na swój adres `mailto:`), potem `docker compose up -d`.
2. Wymagany jest HTTPS (Tailscale Funnel); przy teście na `http://localhost` też działa.
3. Zaloguj się, wejdź w „Powiadomienia” i kliknij „Włącz powiadomienia”, potem „Wyślij testowe”. Na iPhonie najpierw dodaj panel do ekranu głównego i otwórz go z ikony.
4. Watchdog (opcjonalnie): załóż „check” w healthchecks.io (albo push monitor w Uptime Kuma), wklej jego adres do `HEARTBEAT_URL` i ustaw powiadomienia w tej usłudze. Worker pinguje go tylko, gdy ping serwera głównego jest świeży, więc brak pingów oznacza, że padł panel, worker, baza albo cały serwer.

## Uruchomienie

Wymagania: serwer dodatkowy z Dockerem (compose v2), serwer główny z Ubuntu, opcjonalnie Tailscale (Funnel).

1. **Konfiguracja:** `cp .env.example .env` i uzupełnij (`SECRET_KEY`, `DB_PASSWORD`, `MAIN_HOST`, `MAIN_MAC`, tokeny). `.env` nie trafia do repo.
2. **Start:** `docker compose up -d --build`. Kontener `web` przy starcie stosuje migracje bazy (`flask --app app init-db`),
   a `worker` czeka, aż schemat będzie gotowy. Bazę z wcześniejszych etapów (bez migracji) migracje przejmują automatycznie.
3. **Konto:** `docker compose exec web flask --app app create-user LOGIN`, potem zeskanuj kod QR w aplikacji 2FA.
   Odblokowanie konta: `docker compose exec web flask --app app unlock-user LOGIN`.
4. **Dostęp z internetu:** `sudo tailscale funnel --bg 8000` (flaga `--bg` zostawia Funnel włączony po zamknięciu terminala i po restarcie;
   sprawdzisz przez `tailscale funnel status`). Panel nasłuchuje tylko na `127.0.0.1:8000`. Test lokalny bez HTTPS: `COOKIE_SECURE=0` w `.env`.
5. **Agenci** (metryki, Docker, stosy) na obu serwerach: [agent/README.md](agent/README.md).
6. **Włączanie i wyłączanie serwera głównego** (poniżej).
7. **Kamera (opcjonalnie):** podłącz kamerę USB do serwera dodatkowego, w `.env` ustaw `COMPOSE_PROFILES=camera` i `CAMERA_URL=http://camera:1984`.
   Rozdzielczość i liczbę klatek zmienisz w `go2rtc/go2rtc.yaml`.
8. **Powiadomienia push (opcjonalnie):** klucze VAPID i watchdog opisane w sekcji [Powiadomienia push i alerty (PWA)](#powiadomienia-push-i-alerty-pwa).
9. **Aktualizacja:** `git pull && docker compose up -d --build`; nowe migracje zastosują się same.

### Włączanie i wyłączanie serwera głównego

**WoL:** włącz Wake on LAN w BIOS (także PCIe wake), w netplanie ustaw `wakeonlan: true` dla karty i wykonaj `sudo netplan apply`.
Sprawdź: `ethtool eth0 | grep Wake-on` (powinno być `g`). W `.env` ustaw `WOL_BROADCAST` na adres broadcast podsieci (np. `192.168.1.255`).
Usługa `wol` słucha na `0.0.0.0:9009` (chroni ją token); przy ufw: `sudo ufw allow from 172.16.0.0/12 to any port 9009 proto tcp`
i nie otwieraj tego portu dla reszty LAN.

**Wyłączanie** wykonuje wyłącznie stałe polecenie `sudo -n /usr/sbin/shutdown -h now` przez SSH. Przygotowanie na głównym serwerze:

```bash
sudo adduser --disabled-password --gecos "" panel
echo 'panel ALL=(root) NOPASSWD: /usr/sbin/shutdown -h now' | sudo tee /etc/sudoers.d/panel
sudo visudo -cf /etc/sudoers.d/panel
```

Na serwerze panelu wygeneruj osobny klucz: `mkdir -p secrets && ssh-keygen -t ed25519 -N "" -f secrets/id_ed25519` (katalog `secrets/` jest w `.gitignore`).
Do `~panel/.ssh/authorized_keys` na głównym wpisz klucz publiczny **z ograniczeniami**, tak by nawet skradziony klucz mógł tylko wyłączyć serwer:

```
from="IP_SERWERA_PANELU",command="sudo -n /usr/sbin/shutdown -h now",no-pty,no-port-forwarding,no-agent-forwarding,no-X11-forwarding ssh-ed25519 AAAA... panel
```

Odcisk klucza hosta zapisz (i sprawdź ręcznie): `ssh-keyscan -t ed25519 IP_GLOWNEGO > secrets/known_hosts`. Panel odrzuca nieznane hosty.

## Bezpieczeństwo

Panel potrafi wyłączyć serwer i sterować kontenerami (co daje uprawnienia zbliżone do roota), a przez Funnel jest widoczny w internecie.

- **Konto:** hasło (argon2) + kod TOTP, który działa tylko raz, blokada konta po 5 błędach (`LOGIN_MAX_FAILED`, `LOGIN_LOCK_MINUTES`),
  limit prób per IP, ciasteczko sesji `Secure`, `HttpOnly`, `SameSite=Lax`.
- **Przeglądarka:** ochrona CSRF, `Content-Security-Policy` ze skryptami tylko z własnego origin (`script-src 'self'`, bez `unsafe-inline` i `unsafe-eval`; style inline są dozwolone).
  Nagłówek zawiera też nonce generowany dla każdej odpowiedzi, ale frontend React go nie używa: `index.html` ładuje jeden skrypt z własnego origin. HSTS, brak zasobów z CDN (Chart.js jest w bundlu Vite, `package-lock.json` przypina wersje). Gdyby CSP coś blokowało,
  ustaw `CSP_REPORT_ONLY=1` w `.env`: przeglądarka tylko zgłosi naruszenia w konsoli.
- **Akcje sterujące:** wyłączanie to stałe polecenie bez parametrów z żądania, klucz SSH ograniczony przez `command=`, weryfikacja klucza hosta,
  ponowne podanie hasła i potwierdzenie w UI. WoL idzie wyłącznie na MAC z konfiguracji. Kontenery i stosy wskazuje się identyfikatorami z listy
  (walidacja wzorcem), a kontenery samego panelu są chronione (`PROTECTED_PROJECTS`). Zapis plików compose przechodzi walidację i tworzy kopię `.bak`.
- **Push:** adres usługi push podany przez przeglądarkę musi należeć do znanych dostawców (FCM, Mozilla, Apple, Windows; `PUSH_ALLOWED_HOSTS` dodaje własne), inaczej serwer mógłby wysyłać żądania pod dowolny adres w sieci domowej (SSRF). Klucz prywatny VAPID jest tylko w `.env`. Service worker nie zapisuje w cache stron ani API panelu, a treść powiadomień zawiera tylko nazwy serwerów, kontenerów i wartości metryk.
- **Agent:** token Bearer i dostęp po zaporze tylko z serwera panelu; członkostwo w grupie `docker` oznacza uprawnienia roota, więc chroń token i port.
- **Dziennik:** każda akcja sterująca i próba logowania trafia do tabeli `audit_log` (kto, IP, co, kiedy).
- **Sekrety:** `.env`, `secrets/`, klucze i `*.patch` są w `.gitignore`; w repo jest tylko `.env.example`. Jeśli sekret kiedyś trafił do commita,
  traktuj go jako wyciekły i zmień (samo usunięcie pliku nie czyści historii).

## Testy

**Backend:** testy obejmują silnik alertów (maszyna stanów, scenariusze na bazie) i listę dozwolonych hostów push.
Włączanie, wyłączanie serwera, kamera i pozostałe endpointy nie mają testów backendowych.

```
python -m unittest discover tests
```

Testy z bazą wymagają osobnej, pustej bazy PostgreSQL o nazwie kończącej się na `test` (czyszczą tabele):
`TEST_DATABASE_URL=postgresql+psycopg://panel:HASLO@localhost/paneltest python -m unittest discover tests`.

**Frontend:** Vitest + Testing Library, 208 testów w 25 plikach:

- klient API i hooki: `api.js` (CSRF, 401, limit czasu, odpowiedzi bez JSON-a, `action`), `usePoll`, `useNow`, `useCountdown`, `useMsg`,
- komponenty i logika: `ConfirmDialog`, `StatusCard` (przyciski zależne od stanu, błędy w oknie potwierdzenia), `ServerCard`, `ErrorBoundary`, `Layout`, `CameraSnap`, `ContainerTimeline`, `ChartCanvas`, `timeline.js`, `Msg`,
- strony: `Login` (w tym odliczanie po 429), `Camera` (stan błędu, „Odśwież zdjęcie”), `cameraUrls.js`, `Docker`, `Stacks` i `Notifications` (okna potwierdzenia i to, co po nich trafia do API; dodatkowo znacznik aktualizacji w Dockerze i `aria-pressed` w edytorze stosów),
- mocki: ping i metryki, Docker, stosy i powiadomienia (kształt odpowiedzi, walidacja, błędy).

Testy stron podmieniają `api.js`, więc nie sprawdzają backendu, a testy mocków sprawdzają same mocki, nie ich zgodność z backendem.
Bez testów są m.in. `PingChart`, `ResourcesChart`, `Dashboard` i `pwa.js`; backend nie ma testu flagi `csrf` w odpowiedzi 400.

```
cd frontend
npm test
```

Ikony PWA odtworzysz poleceniem `python tools/make_icons.py` (Pillow).

## Praca z repozytorium

Zmiany wprowadzam małymi commitami, jeden logiczny krok na commit, z prefiksem typu: `feat`, `fix`, `refactor`, `docs`, `chore`, `test`
(np. `fix(auth): kod TOTP można użyć tylko raz`). Dzięki temu historia pokazuje postęp prac, a pojedynczy krok można łatwo wycofać.

## Frontend (React)

Interfejs to aplikacja React (Vite) w katalogu `frontend/`; Flask wystawia wyłącznie JSON API (`/api/...`) i serwuje zbudowaną aplikację.
`docker compose up -d --build` buduje frontend w osobnym etapie Dockerfile (`npm ci`), więc na serwerze nie jest potrzebny Node.

Praca nad frontendem (hot reload, proxy do panelu na `127.0.0.1:8000`, backend z `COOKIE_SECURE=0`):

```
cd frontend && npm install && npm run dev      # http://localhost:5173
npm run dev:mock                               # bez backendu, na mockach (VITE_USE_MOCKS=1)
npm test                                       # testy komponentów
npm run build                                  # -> frontend/dist (do app/static/spa, jeśli uruchamiasz Flask bez Dockera)
```

**Tryb mock:** logowanie `demo` / hasło `test` / kod `123456` (po 5 próbach w 20 s mock odpowiada 429, więc widać odliczanie).
Hasło do wyłączania serwera, zapisu plików stosu i tworzenia stosu: `test`.

Mocki obejmują: sesję, logowanie i wylogowanie, status, `servers/<key>`, akcje wake i shutdown, `ping`, `metrics`, Docker (oś czasu,
kontenery, zdarzenia, start/stop/restart, logi), stosy (lista, pliki, zapis, nowy stos, Up/Pull/Restart/Down z zadaniem, którego wynik
pojawia się po kilku sekundach) oraz powiadomienia (ustawienia, urządzenia, usuwanie urządzenia). Stan mocków jest w pamięci
przeglądarki, więc odświeżenie strony przywraca dane początkowe.

Kamera w trybie mock pokazuje obrazek przykładowy (`public/mock-camera.svg`), bo `<img>` nie przechodzi przez mocki API. Bez mocka zostaje włączanie push: mock zgłasza brak kluczy VAPID, więc przycisk „Włącz powiadomienia” kończy się błędem.
W konsoli przeglądarki: `__mock.fail = true` (błąd sieci), `__mock.stale = true` (brak świeżych pomiarów), `__mock.dockerDown = true`
(agent Dockera niedostępny). Mocki są pisane ręcznie na podstawie `app/*.py` i nie są automatycznie porównywane z backendem, więc po zmianie API trzeba je poprawić.

Struktura: `src/pages/` (Dashboard, Docker, Stacks, Camera, Notifications, Login), `src/components/` (karty, wykresy Chart.js, baner instalacji),
`src/api.js` (klient z tokenem CSRF i obsługą wygasłej sesji), `src/mocks/`, `src/pwa.js` (service worker, push). CSP bez zmian: brak inline JS, wszystko z własnego origin.

Kontrast: biały tekst na przyciskach, zakładkach i aktywnej pozycji menu ma co najmniej 4,5:1 (zmienne `--acc-btn` #2563eb i `--bad-btn` #dc2626; zwykłe `--acc` i `--bad` zostają dla pasków, ikon i tekstu błędów). Kontrastów nie sprawdzają testy automatyczne.