# Putting the system online

The app is one Node.js server that serves both the screens and the API, plus a
SQLite database and an uploads folder. Anything that can run a Docker container
with a permanent disk can host it.

## Option 1: Your own server (recommended)

A small VPS (1 CPU, 1–2 GB RAM, about 20 GB disk) is enough for a few
companies. Any Linux provider works; pick one with a data centre close to your
users.

### 1. Point a domain at the server
Create an **A record** for e.g. `docs.yourcompany.co.ke` with the server's IP
address. Wait until `ping docs.yourcompany.co.ke` shows that address.

### 2. Install Docker on the server
```bash
curl -fsSL https://get.docker.com | sh
```

### 3. Get the code and settings
```bash
git clone https://github.com/buh-kiddo/docmanagementsystem-v2.git dms
cd dms
cp backend/.env.example backend/.env
nano backend/.env        # set JWT_SECRET (long random text) and ADMIN_PASSWORD
echo "DOMAIN=docs.yourcompany.co.ke" > .env
```
A quick way to make a JWT secret: `openssl rand -hex 32`.

### 4. Start it
```bash
docker compose up -d --build
```
Caddy gets an HTTPS certificate for your domain automatically. Open
`https://docs.yourcompany.co.ke` and log in at `/admin-login`.

### 5. Updating to a new version
```bash
git pull
docker compose up -d --build
```
The database and uploads live in `./storage` on the server and are kept.

### Backups
- The app saves a copy of the database every 24 hours in
  `storage/data/backups` (change this under **Database → Automatic backups**).
- Copy `storage/` to another machine regularly, for example nightly with
  `rsync` or your provider's snapshot feature. A backup on the same disk does
  not protect against losing the server.

## Option 2: An office computer on your network

Run it on a PC that stays on, without Docker:
```bash
npm run install-all
npm run build
npm start
```
Staff open `http://<that PC's IP>:5000` from any computer or phone on the same
network. For access from outside the office, use Option 1 instead of opening
ports on your router.

## Option 3: A hosting platform

Platforms such as Render, Railway or Fly.io can build the included
`Dockerfile`. Two things are required:
- a **persistent disk** mounted at `/app/backend/data` and one at
  `/app/backend/uploads` (without it, data is lost on every restart), and
- the environment variables `JWT_SECRET`, `ADMIN_PASSWORD` and
  `CORS_ORIGINS=https://<your app's address>`.

Use `/api/health` as the health check path.

## Installing on phones

Once the site is on HTTPS, open it on the phone:
- **Android (Chrome):** menu → **Add to Home screen** / **Install app**.
- **iPhone (Safari):** Share → **Add to Home Screen**.

It then opens full-screen like an app. It still needs an internet connection.

## Security checklist

- [ ] `JWT_SECRET` and `ADMIN_PASSWORD` set in `backend/.env` (never commit that file)
- [ ] Admin password changed after the first login
- [ ] HTTPS working (padlock in the browser)
- [ ] `storage/` copied off the server regularly
- [ ] SMTP details entered under **System** if you want email
