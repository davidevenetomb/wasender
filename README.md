# waSender

Backend single-tenant che gestisce l'invio automatico di messaggi WhatsApp (via [Baileys](https://github.com/WhiskeySockets/Baileys)) a partire da chiamate webhook (tipicamente da Make/Integromat, a valle di una submission Tally). Gestisce più numeri WhatsApp collegati contemporaneamente ("account"), ciascuno con la propria sessione, la propria coda di invio e i propri limiti.

## Requisiti

- Node.js LTS (>= 20)
- Un VPS (o macchina locale) dove il processo possa girare in modo persistente

## Setup locale

```bash
npm install
cp .env.example .env   # poi modifica i valori, in particolare ADMIN_API_KEY
npm run build
npm run dev             # sviluppo, con reload automatico
```

Al primo avvio viene creato/migrato automaticamente il database SQLite in `data/waSender.db`.

## Collegare un numero WhatsApp (QR)

Tutte le rotte `/accounts*` richiedono l'header `Authorization: Bearer <ADMIN_API_KEY>` (valore definito in `.env`).

1. Crea un nuovo account:

   ```bash
   curl -X POST http://localhost:3000/accounts \
     -H "Authorization: Bearer $ADMIN_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{"accountId": "davide-personale", "defaultCountry": "IT"}'
   ```

   `accountId` è uno slug a tua scelta (minuscolo, numeri, trattini) — usalo per identificare il numero (es. `cliente-rossi-idraulica`).

2. Recupera il QR code per collegare WhatsApp:

   ```bash
   curl -H "Authorization: Bearer $ADMIN_API_KEY" \
     http://localhost:3000/accounts/davide-personale/qr -o qr.png
   ```

   Oppure, per una versione testuale da terminale (utile su VPS via SSH):

   ```bash
   curl -H "Authorization: Bearer $ADMIN_API_KEY" \
     "http://localhost:3000/accounts/davide-personale/qr?format=ascii"
   ```

   Scansiona il QR con l'app WhatsApp (Dispositivi collegati > Collega un dispositivo). Le credenziali vengono salvate in `sessions/<accountId>/` e sopravvivono ai riavvii — non serve rifare la scansione.

3. Verifica lo stato:

   ```bash
   curl -H "Authorization: Bearer $ADMIN_API_KEY" \
     http://localhost:3000/accounts/davide-personale/status
   ```

4. Per rimuovere un account (logout + rimozione sessione):

   ```bash
   curl -X DELETE -H "Authorization: Bearer $ADMIN_API_KEY" \
     http://localhost:3000/accounts/davide-personale
   ```

5. Per elencare tutti gli account:

   ```bash
   curl -H "Authorization: Bearer $ADMIN_API_KEY" http://localhost:3000/accounts
   ```

## Configurare il webhook (Make/Tally)

Endpoint: `POST /webhook/tally/:accountId`

Il payload atteso (composto lato Make, che si occupa già di prendere i dati dalla submission Tally e comporre il testo del messaggio):

```json
{
  "phone": "+39 333 1234567",
  "message": "Ciao Mario, grazie per averci contattato...",
  "mediaUrl": "https://.../brochure.pdf",
  "mediaCaption": "La nostra brochure",
  "externalId": "tally-submission-id-opzionale"
}
```

Campi obbligatori: `phone`, `message`. `mediaUrl`/`mediaCaption` sono opzionali (se presente `mediaUrl`, il messaggio viene inviato come media anziché testo semplice). `externalId`, se fornito, previene doppi invii in caso lo stesso webhook venga chiamato più di una volta per la stessa submission.

Il numero di telefono viene normalizzato in E.164 automaticamente (usando `defaultCountry` impostato in fase di creazione account come fallback per numeri senza prefisso internazionale).

Se in `.env` è impostato `WEBHOOK_SHARED_SECRET`, la chiamata deve includere l'header `X-Webhook-Secret` con lo stesso valore.

Ogni messaggio ricevuto viene accodato con un ritardo randomizzato (`DEFAULT_MIN_DELAY_SECONDS`/`DEFAULT_MAX_DELAY_SECONDS`, sovrascrivibili per account direttamente nel DB) prima dell'invio effettivo, per non generare un pattern di invio automatico riconoscibile.

## Configurazione (`.env`)

Vedi `.env.example` per l'elenco completo. Principali:

- `PORT` — porta del server webhook/admin.
- `DB_PATH`, `SESSIONS_BASE_PATH` — percorsi di storage persistente.
- `DEFAULT_MIN_DELAY_SECONDS` / `DEFAULT_MAX_DELAY_SECONDS` — range di default del ritardo tra un invio e l'altro.
- `DEFAULT_MAX_MESSAGES_PER_DAY` — limite di sicurezza giornaliero per account.
- `ADMIN_API_KEY` — richiesta per tutte le rotte `/accounts*`.
- `WEBHOOK_SHARED_SECRET` — opzionale, protegge il webhook.

Gli override per singolo account (`min_delay_seconds`, `max_delay_seconds`, `max_messages_per_day`, `default_country`) sono colonne nella tabella `accounts` del DB SQLite.

## Deploy su VPS Hostinger

```bash
git clone <repo-url> wasender
cd wasender
npm install --omit=dev
cp .env.example .env   # configura i valori di produzione
npm run build
npm install -g pm2     # se non già presente
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup            # segui le istruzioni stampate per l'avvio al boot
```

Le cartelle `data/` (database SQLite) e `sessions/` (credenziali WhatsApp) sono escluse da Git (`.gitignore`) ma **non devono essere cancellate** tra un deploy e l'altro: contengono lo stato persistente dell'applicazione. Un `git pull` seguito da `npm run build` e `pm2 restart wasender` non le tocca.

Per recuperare un QR code su un account collegato dal VPS (dove non c'è un terminale interattivo comodo), usa l'endpoint HTTP `GET /accounts/:accountId/qr` come descritto sopra, da locale puntando all'IP/dominio del VPS.

Comandi pm2 utili:

```bash
pm2 logs wasender       # log in tempo reale
pm2 restart wasender    # dopo un deploy
pm2 status
```

## Cambiare i messaggi inviati

I template dei messaggi **non** sono gestiti da questo software: il testo finale arriva già pronto nel payload del webhook (composto da Make a partire dai dati Tally). Per cambiare il contenuto dei messaggi, modifica lo scenario Make corrispondente — non serve toccare né ridistribuire questo backend.

## Architettura

- `src/senders/` — interfaccia `MessageSender` astratta dal connettore di invio. Oggi l'unica implementazione è `BaileysSender`; passare in futuro alla WhatsApp Cloud API ufficiale richiede solo una nuova implementazione di questa interfaccia, senza toccare webhook/coda/sessioni.
- `src/session/` — un socket Baileys indipendente per ciascun `accountId`, con credenziali persistite su disco, riconnessione automatica con backoff e QR recuperabile via HTTP.
- `src/queue/` — una coda di invio per `accountId`, persistita su SQLite (sopravvive ai riavvii), con ritardo randomizzato, retry con backoff (max 3 tentativi) e rate limit giornaliero.
- `src/webhook/` — validazione e normalizzazione del payload in ingresso, poi accodamento.
- `src/db/` — schema SQLite (`accounts`, `message_queue`, `send_attempts`) e repository.
