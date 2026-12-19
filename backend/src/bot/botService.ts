import { Telegraf, Markup } from 'telegraf';
import pool from '../db/pool.js';
import { config } from '../config/index.js';

let bot: Telegraf | null = null;

export interface OrderLike {
  id: string;
  tenant_id?: string;
  order_number: string;
  status: string;
  total_cents: number;
  currency?: string;
  customer_note?: string | null;
}

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const formatAmount = (totalCents: number, currency = 'UZS'): string => {
  const amount = ((Number(totalCents) || 0) / 100).toFixed(2);
  return `${amount} ${currency || 'UZS'}`;
};

const normalizeSlug = (raw: string): string | null => {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.length > 100) return null;
  return SLUG_REGEX.test(cleaned) ? cleaned : null;
};

const buildStoreUrl = (slug?: string | null): string => {
  const baseUrl = config.frontendUrl.replace(/\/+$/, '');
  if (!slug) return baseUrl;
  try {
    const url = new URL(baseUrl);
    url.searchParams.set('tenant_slug', slug);
    return url.toString();
  } catch {
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}tenant_slug=${encodeURIComponent(slug)}`;
  }
};

export const initBot = (): Telegraf | null => {
  const token = config.telegram.botToken || config.telegram.masterBotToken;
  if (!token) {
    console.warn('BOT_TOKEN not configured; Telegram bot disabled.');
    bot = null;
    return null;
  }

  bot = new Telegraf(token);

  bot.command('start', async (ctx) => {
    const rawPayload =
      (ctx as unknown as { startPayload?: string }).startPayload ||
      (ctx.message && 'text' in ctx.message ? ctx.message.text.split(/\s+/)[1] : '');
    const candidateSlug = typeof rawPayload === 'string' ? normalizeSlug(rawPayload) : null;

    let resolvedSlug: string | null = null;
    let storeName: string | null = null;

    if (candidateSlug) {
      try {
        const { rows } = await pool.query<{ slug: string; name: string; status: string }>(
          `SELECT slug, name, status
           FROM tenants
           WHERE slug = $1
           LIMIT 1`,
          [candidateSlug]
        );
        const tenant = rows[0];
        if (!tenant) {
          await ctx.reply(
            `Do‘kon ("${candidateSlug}") topilmadi. Asosiy katalog ochilmoqda.`,
            Markup.inlineKeyboard([[Markup.button.webApp('Open Store', buildStoreUrl(null))]])
          );
          return;
        }
        if (tenant.status !== 'active') {
          await ctx.reply(`"${tenant.name}" do‘koni hozircha faol emas (${tenant.status}).`);
          return;
        }
        resolvedSlug = tenant.slug;
        storeName = tenant.name;
      } catch (err) {
        console.error('Bot /start tenant lookup error:', err);
      }
    }

    const storeUrl = buildStoreUrl(resolvedSlug);
    const welcomeText = storeName
      ? `"${storeName}" do‘koniga xush kelibsiz! Mahsulotlarni ko‘ring va buyurtma bering.`
      : 'Welcome to the store! Browse products and checkout right here.';

    await ctx.reply(
      welcomeText,
      Markup.inlineKeyboard([[Markup.button.webApp('Open Store', storeUrl)]])
    );
  });

  bot.command(['orders', 'myorders'], async (ctx) => {
    const telegramUserId = ctx.from?.id;
    if (!telegramUserId) {
      await ctx.reply('Unable to identify your Telegram account.');
      return;
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Bot cross-tenant buyurtmalarni o'qishi uchun RLS bypass qiluvchi alohida role yoki
      // app.current_tenant_id ni talab qilmaydigan admin/worker ulanishi ishlatiladi.
      const { rows } = await client.query<{
        order_number: string;
        status: string;
        total_cents: number;
        currency: string | null;
        created_at: string | Date | null;
        store_name: string | null;
      }>(
        `SELECT o.order_number, o.status, o.total_cents, o.currency, o.created_at, t.name AS store_name
         FROM orders o
         JOIN users u ON o.user_id = u.id AND o.tenant_id = u.tenant_id
         LEFT JOIN tenants t ON o.tenant_id = t.id
         WHERE u.telegram_id = $1
         ORDER BY o.created_at DESC
         LIMIT 10`,
        [String(telegramUserId)]
      );
      await client.query('COMMIT');

      if (rows.length === 0) {
        await ctx.reply('You have no orders yet.');
        return;
      }

      const lines = rows.map((r) => {
        const storeLabel = r.store_name ? `[${r.store_name}] ` : '';
        const formattedTotal = formatAmount(r.total_cents, r.currency || 'UZS');
        const dateStr = r.created_at ? new Date(r.created_at).toLocaleString() : '';
        return `${storeLabel}#${r.order_number} — ${r.status} — ${formattedTotal}${dateStr ? ` (${dateStr})` : ''}`;
      });

      await ctx.reply(`Your recent orders:\n${lines.join('\n')}`);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      console.error('Bot /orders error:', err);
      await ctx.reply('Failed to fetch orders. Please try again later.');
    } finally {
      client.release();
    }
  });

  bot.catch((err) => {
    console.error('Bot error:', err);
  });

  return bot;
};

export const startBot = async (): Promise<void> => {
  if (!bot) return;
  try {
    void bot.launch().catch((err) => {
      console.error('Telegram bot polling error:', err);
    });
    console.log('Telegram bot launch initiated');
  } catch (err) {
    console.error('Failed to start Telegram bot:', err);
  }
};

export const stopBot = async (): Promise<void> => {
  if (!bot) return;
  try {
    bot.stop('SIGTERM');
  } catch (err) {
    console.error('Failed to stop Telegram bot:', err);
  }
};

export const notifyOrderCreated = async (
  tenantId: string,
  order: OrderLike
): Promise<void> => {
  if (!bot || !UUID_REGEX.test(tenantId)) return;
  try {
    const { rows } = await pool.query<{ owner_telegram_id: string | null; name: string | null }>(
      `SELECT owner_telegram_id, name FROM tenants WHERE id = $1`,
      [tenantId]
    );
    if (rows.length === 0) return;

    const ownerTelegramId = rows[0].owner_telegram_id ? String(rows[0].owner_telegram_id).trim() : '';
    if (!ownerTelegramId) return;

    const formattedTotal = formatAmount(order.total_cents, order.currency || 'UZS');
    const message =
      `🛒 New Order Received!\n` +
      (rows[0].name ? `Store: ${rows[0].name}\n` : '') +
      `Order: #${order.order_number}\n` +
      `Status: ${order.status}\n` +
      `Total: ${formattedTotal}\n` +
      (order.customer_note ? `Note: ${order.customer_note}\n` : '');

    await bot.telegram.sendMessage(ownerTelegramId, message);
  } catch (err) {
    console.error('notifyOrderCreated error:', err);
  }
};

export default { initBot, startBot, stopBot, notifyOrderCreated };
