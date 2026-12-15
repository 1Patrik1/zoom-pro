# Pravidla pro AI Agenta: Cloudflare, Docker a APK (Zoom-Pro)

## 1. Závazná pravidla pro Docker
- **Persistence (P1):** Databáze PostgreSQL musí mít trvalý volume. Nikdy nenavrhuj `docker compose down -v` ani jiné destruktivní smazání dat.
- **Aktualizace:** Pro nasazení nového kódu vždy používej pouze bezpečné `docker compose up -d --build`.
- **Struktura:** Backend kontejner musí mít jasně definovanou složku (např. `/public/apk`), ze které servíruje statické soubory.

## 2. Cloudflare Tunnels (cloudflared)
- **Multiplatforma:** Počítej s tím, že tunel poběží z Termuxu (Android) nebo Git Bash (Windows).
- **Směrování:** Ingress pravidla směřuj vždy přímo na port frontend/backend kontejneru (např. `http://localhost:3000`).
- **Endpointy:** Tunel musí bezpečně propouštět WebSockety a assety nezbytné pro běh PWA a APK.

## 3. Zajištění APK aplikace
- **Servírování:** Node.js backend (nebo Nginx v Dockeru) musí posílat soubor `.apk` se správným MIME typem: `application/vnd.android.package-archive`.
- **Konektivita:** Při úpravách zdrojového kódu API zajisti, aby v APK (nebo PWA) mířily požadavky na veřejnou doménu z Cloudflare, nikoliv na `localhost` (jinak by APK na telefonech venku nefungovalo).
- **Download:** Aplikace musí mít pevný a funkční endpoint pro stahování aktuálního buildu (např. `/download/zoom-pro.apk`).

## 4. Výstupy Agenta
- Veškeré zásahy do `Dockerfile`, `docker-compose.yml` nebo `config.yml` dodávej striktně jako spustitelné Bash příkazy (heredoc nebo sed), bez zbytečné omáčky, které stačí vložit do terminálu.
