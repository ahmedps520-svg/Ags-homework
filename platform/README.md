# AGS Homework Hub — the real platform

Live at **https://ags-homework-hub.ags-homework.workers.dev**

A working homework platform for Advanced Generations International Schools (AGS), in English and Arabic:

- **Students** see their homework, answer quizzes and written questions, and hand in photos of written work from a phone.
- **Teachers** set homework in three steps, mark photos with ticks, crosses and pen, send work back with a mark and comment, and see who may need help.
- **Administrators** add students and staff, reset passwords, and see school-wide homework, overloaded days and students to follow up.

It runs entirely on the **Cloudflare free plan**: a Worker (the web app and API), and two D1 databases.

---

## 1. First-time setup (once)

1. Open the live address. It shows **Set up AGS Homework Hub**.
2. Enter the **setup code** (given to you privately by whoever installed the platform), your name in English and Arabic, a username and a password of at least 10 characters.
3. You are signed in as the first administrator. The setup page never appears again.

## 2. Adding people

**People → Add people.** Either add **one person**, or import **from a spreadsheet** (save it as CSV). Columns:

| Column | Example | Notes |
|---|---|---|
| `role` | `student`, `teacher`, `admin` | required |
| `username` | `s24001`, `n.omari` | required; letters, numbers, `.` `-` `_` |
| `name_en` | `Omar Al-Harbi` | required |
| `name_ar` | `عمر الحربي` | |
| `class` | `8B1` or `8B1 8B2 8B3` | students: their class; teachers: classes they teach |
| `subject` | `math` | teachers only: `math english science arabic islamic social ict art biology chemistry physics englit` |
| `title_en` / `title_ar` | `Mr.` / `الأستاذ` | teachers |
| `homeroom` | `8B1` | the class this teacher is homeroom teacher for |

Class codes follow the school's format: boys' sections **8B1, 8B2…**, girls' sections **8G1, 9G2…**, kindergarten **KG2-A**. Classes are created automatically.
Up to 300 rows per import. Importing someone who already exists updates them instead of making a copy. A **template** can be downloaded on the page.

After an import, each new person's **temporary password** is shown **once** — download the list as CSV and give each person their own. Everyone chooses their own password the first time they sign in. Forgotten passwords: **People → Reset password**.

## 3. Free-plan limits

| | Free limit | What it means here |
|---|---|---|
| Requests | 100,000 per day | Pages are cached in the browser for a year, so most requests are the app talking to the server. Comfortable for a pilot and likely a whole section. |
| CPU per request | 10 ms | Passwords are hashed with 20,000 rounds to fit. On Workers Paid ($5/month), raise `PBKDF2_ITERATIONS` to 100000 in `wrangler.jsonc`. |
| Main database | 500 MB | Homework, marks and comments are small; years of use. |
| **Photo storage** | **500 MB** (second database) | Photos are shrunk on the phone before upload (about 200–400 KB a page), so roughly **1,000–2,000 photo pages**. Files are limited to 4 MB each. Enough for a pilot; for whole-school use, switch to R2 (below). |

### Moving photos to R2 (free up to 10 GB)

R2 is Cloudflare's file storage. It is free up to 10 GB, but Cloudflare asks for a payment card before turning it on.

1. Cloudflare dashboard → **R2** → turn it on.
2. `npx wrangler r2 bucket create ags-homework-files`
3. In `wrangler.jsonc`, uncomment the `r2_buckets` lines, then `npm run deploy`.

New files then go to R2. Files already stored keep working; nothing needs moving.

## 4. Security

- Passwords: PBKDF2-SHA256 with a per-user salt and a secret key (`PASSWORD_PEPPER`) kept only in Cloudflare. **Never change or delete that secret** — every password would stop working.
- Sessions: random token in a `Secure`, `HttpOnly`, `SameSite=Lax` cookie; only its hash is stored. 14 days, extended while in use. Changing a password or turning an account off signs out other devices.
- Sign-in is limited to 8 failed tries per 15 minutes per username and address.
- Every change needs a same-site request with a custom header (protects against cross-site requests).
- Students only ever see their own work; quiz answers stay hidden until the teacher sends the work back; teachers only see the classes and subjects they teach.
- Uploaded files are private, checked for type and size, and served so a browser cannot run them as a page.
- Strict Content Security Policy on every page; the site cannot be framed by another site.

## 5. Data location and backups

- The databases are in Cloudflare's **Eastern Europe** region. Cloudflare has no Saudi region. Before using real student data, the school should confirm this is acceptable under Saudi Arabia's **Personal Data Protection Law (PDPL)** and its own policies.
- D1 keeps **7 days of point-in-time history** on the free plan (Time Travel), so the database can be restored to any minute in the last week.
- For an extra copy: `npx wrangler d1 export ags-homework --remote --output backup.sql`.

## 6. For developers

```bash
npm install
cp .dev.vars.example .dev.vars        # local SETUP_TOKEN and PASSWORD_PEPPER
npm run db:migrate:local
npm run dev                            # http://localhost:8787
```

```bash
npm test                               # 12 API security tests against the local server (fresh database)
```

```bash
npm run db:migrate:remote && npm run deploy
```

- `worker/` — API (Hono): `index.js` (auth, sessions, files), `routes/student.js`, `routes/teacher.js`, `routes/admin.js`, `storage.js` (R2 or D1 file storage), `static.js` (serves the web app).
- `shared/domain.js` — homework rules used by both server and browser.
- `src/` — React web app; `src/i18n.js` holds every English and Arabic text.
- `migrations/`, `migrations-files/` — database tables.
- The built web app is bundled into the Worker (`scripts/embed-assets.mjs`), so deploying needs only an API token.
