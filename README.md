# Telegram Mini App Store Builder (SaaS)

## Architecture Overview

This is a **multi-tenant** SaaS platform where each tenant (store) has isolated data using a `tenant_id` column across all tenant-scoped tables.

### Multi-Tenant Data Isolation

- **Schema Design**: Every tenant-scoped table (`users`, `products`, `orders`, `order_items`) includes a `tenant_id` column with a foreign key to the `tenants` table.
- **Application Enforcement**: All backend services inject `tenant_id` into every SQL WHERE clause to prevent cross-tenant data leakage.
- **Example Query Pattern**: `SELECT * FROM products WHERE tenant_id = '...' AND id = '...'`
- **Future Scaling**: PostgreSQL Row-Level Security (RLS) can be enabled to automate this at the DB level by setting `tenant_id` via a session variable on every connection request.

### Folder Structure

- `/backend`: Express.js, Telegraf bot, services layer, API routes
- `/frontend`: React/Vite/Tailwind, Telegram Mini App SDK
- `/database`: Raw SQL migration files

### Environment Variables (`.env`)

Copy `.env.example` and fill in the values:

```
# Application
PORT=5000
NODE_ENV=development
FRONTEND_URL=http://localhost:3000

# PostgreSQL Database
DB_HOST=localhost
DB_PORT=5432
DB_NAME=telegram_shop_saas
DB_USER=postgres
DB_PASSWORD=postgres
DB_SSL=false

# Security & Encryption
ENCRYPTION_KEY=32_byte_hex_or_base64_secret_key_for_bot_tokens
JWT_SECRET=super_secret_jwt_token_for_admin_auth

# Telegram Global Bot Settings (Optional fallback/master bot)
TELEGRAM_BOT_TOKEN=your_telegram_bot_token_here

# Telegram Bot Token (used by Telegraf bot service)
BOT_TOKEN=your_telegram_bot_token_here

# Auth enforcement — set to "true" to require valid Telegram initData on all tenant routes
ENFORCE_TELEGRAM_AUTH=true
```

### PostgreSQL Migration (`db:migrate`)

Migrations are stored in `database/migrations/`. Run migrations with:

```bash
npm --workspace=backend run db:migrate
```

The migration script reads SQL files from the migrations directory and applies them to the database. See `backend/src/db/migrate.ts` for details.

### Running the Platform

#### Development

**Backend:**

```bash
npm --workspace=backend run dev
```

**Frontend:**

```bash
npm --workspace=frontend run dev
```

#### Production Build

**Backend:**

```bash
npm --workspace=backend run build
```

**Frontend:**

```bash
npm --workspace=frontend run build
```

### Key API Endpoints

| Endpoint | Description | Auth |
|---|---|---|
| `GET /health` | Health check service status | None |
| `POST /api/v1/tenants` | Create a new store/tenant | None (soft) |
| `GET /api/v1/tenants/:slugOrId` | Fetch store info by UUID or slug | Soft |
| `GET /api/v1/products` | List products for a tenant | Required (X-Tenant-ID or tenant_id query) |
| `POST /api/v1/products/import` | Import catalog from CSV/Excel file | Required |
| `GET /api/v1/products/:id` | Fetch a single product | Required |
| `POST /api/v1/products` | Create a new product | Required |
| `PUT /api/v1/products/:id` | Update a product | Required |
| `DELETE /api/v1/products/:id` | Delete (soft) a product | Required |
| `GET /api/v1/orders` | List orders for a tenant with filtering | Required |
| `GET /api/v1/orders/:id` | Get order by ID with items | Required |
| `POST /api/v1/orders` | Create order (checkout) | Required |
| `PUT /api/v1/orders/:id/status` | Update order status | Required |
| `PATCH /api/v1/orders/:id/status` | Update order status (alternative) | Required |

### Telegram Bot Commands

| Command | Description |
|---|---|
| `/start` | Show welcome message with "Open Store" button. Accepts optional start_param (tenant slug) to pre-configure the store. |
| `/orders` | List the user's recent orders (last 10) based on their Telegram ID. |

### Telegram WebApp `initData` Verification

The backend provides a reusable `initData` HMAC-SHA256 verification helper at `backend/src/middleware/telegramAuth.ts`.

**How it works:**

1. The Telegram Mini App sends an `initData` string via the `X-Telegram-Init-Data` header
2. The signature is verified using HMAC-SHA256 with the bot token secret
3. The "Data Check String" is built from all key=value pairs (excluding `hash`), sorted alphabetically by key, joined with `\n`

**Middleware usage:**

- **Soft mode** (default, recommended): `app.use('/api/v1', attachTelegramUser)` — parses user info when initData is provided, but passes through gracefully when omitted (for local browser development). Sets `req.telegramUser` when verified.
- **Hard mode**: Set `ENFORCE_TELEGRAM_AUTH=true` — validates initData and returns 401 if missing or invalid.

**Configuration:**

- `BOT_TOKEN` or `TELEGRAM_BOT_TOKEN` — used to compute the HMAC-SHA256 secret
- `ENFORCE_TELEGRAM_AUTH=true` — enables hard enforcement mode

### Key Telegram Integration Points

1. **Bot `/start` command**: Sends user to the store URL with optional `tenant_slug` query param
2. **WebApp initialization**: Frontend reads `initData` from Telegram WebApp SDK to identify the user and their tenant
3. **Order notifications**: Bot sends real-time order status updates to the tenant owner via `notifyOrderCreated`