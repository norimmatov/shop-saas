# Telegram Mini App Store Builder (SaaS)

## System Architecture
- **Monorepo**: Root contains shared configs, `backend/` (Node.js API + Bot), `frontend/` (React/Vite), and `database/` (SQL).
- **Tenant Isolation**: 
  - Every tenant-scoped table (`users`, `products`, `orders`, `order_items`) MUST include a `tenant_id`.
  - All API requests MUST include `X-Tenant-ID` or `tenant_id` query param.
  - Every DB query MUST scope by `tenant_id` to prevent cross-tenant data leakage.

## Folder Structure
- `/backend`: Express.js, Telegraf, Services layer.
- `/frontend`: React/Vite/Tailwind, Telegram Mini App SDK.
- `/database`: Raw SQL migration files.

## Coding Standards
- **Strict TypeScript**: No `any` where avoidable. Use interface-based modeling.
- **Error Handling**: Standardized JSON error responses.
- **Secrets**: Use `.env` files. NEVER commit `.env` or sensitive keys.

## Build Roadmap
1. **Foundation** (Done): Repo structure, DB schema, initial API scaffold.
2. **Catalog Import**: CSV/Excel parsing and product creation services.
3. **Storefront**: React UI for product listing and cart.
4. **Checkout**: Order placement and Telegram WebApp integration.
5. **Bot Notifications**: Real-time order status updates via Telegraf.
6. **Admin Dashboard**: Store settings, product management, order overview.

## Database Workflow
- Migrations: Store raw SQL files in `/database/migrations/`.
- Apply: Use `npm run db:migrate` (Manual script creation pending).
