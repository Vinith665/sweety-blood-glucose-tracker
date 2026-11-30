# Sweety — Blood glucose tracker

Sweety is a glucose log with a React client, an Express API, and PostgreSQL storage.

## Requirements

- Node.js 18 or newer and npm
- Docker with Docker Compose, or PostgreSQL 16

## Install dependencies

From the project directory, install the Node.js packages:

```powershell
npm install
```

## Configure the database

### Option A: PostgreSQL with Docker Compose (recommended)

1. Copy the example environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

   Edit `.env` and replace `JWT_SECRET` with a long, random value. The example database URL matches the credentials in `docker-compose.yml`; these defaults are for local development only.

2. Start the database container:

   ```powershell
   docker compose up -d db
   ```

3. Create the application tables:

   ```powershell
   npm run db:init
   ```

### Option B: Existing local PostgreSQL on Windows

For a default PostgreSQL 16 installation under `C:\Program Files\PostgreSQL\16`, open PowerShell as Administrator and run this from the project directory:

```powershell
.\scripts\setup-local-db.ps1
```

It creates the `sweety` database and app role, generates local credentials and a JWT secret in `.env`, then initializes the tables. It stops if `.env` already exists.

If PostgreSQL is installed elsewhere or you are on another operating system, create a database and user yourself, set `DATABASE_URL` in `.env`, set a long random `JWT_SECRET` and (optionally) `PORT=4000`, then run `npm run db:init`.

The API requires both `DATABASE_URL` and `JWT_SECRET` from `.env`. Keep `.env` private and do not commit it.

## Run the application

### Development: client and server together

Start the API and Vite development server in one terminal:

```powershell
npm run dev
```

The client is at <http://localhost:5173> and the API listens on <http://localhost:4000>. Vite proxies `/api` requests to the API. Keep the database running while using the app.

### Start client or server separately

In separate terminals, run:

```powershell
npm run dev:api
```

```powershell
npm run dev:web
```

The client development server expects the API on port 4000.

### Production build and server

Build the client, then start the Express server:

```powershell
npm run build
npm start
```

The production server serves the built client and API on port 4000 (or the configured `PORT`). Initialize the database before starting it.

## Run tests

Run the test suite with Node's built-in test runner:

```powershell
npm test
```

The unit tests cover date ranges, reading validation and summaries, and monthly chart data. They do not require a running database.



## Notes
If I had more time, I'd:

- Ask a few people who track their glucose to try it, then fix the parts they find confusing or repetitive.
- Make the phone layout better and check that everything works with a keyboard and screen reader.
- Add gentle reminders people can schedule or turn off. I wouldn't send notifications unless someone asks for them.
- Make a calendar view that helps people notice their own routines and missed check-ins, without pretending to give medical advice.
- Let people download their readings as a CSV or a simple report they can take to an appointment.
- Add clearer backup and account options so people know what happens to their health information.
