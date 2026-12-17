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

const formatAmount = (totalCents: number, currency = 'UZS'): string => {
  const amount = ((Number(totalCents) || 0) / 100).toFixed(2);
  return `${amount} ${currency || 'UZS'}`;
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
    const tenantSlug = typeof rawPayload === 'string' ? rawPayload.trim() : '';

    const storeUrl = tenantSlug
      ? `${config.frontendUrl}?tenant_slug=${encodeURIComponent(tenantSlug)}`
      : config.frontendUrl;

    await ctx.reply(
      'Welcome to the store! Browse products and checkout right here.',
      Markup.inlineKeyboard([[Markup.button.webApp('Open Store', storeUrl)]])
    );
  });

  bot.command(['orders', 'myorders'], async (ctx) => {
    const telegramUserId = ctx.from?.id;
    if (!telegramUserId) {
      await ctx.reply('Unable to identify your Telegram account.');
      return;
    }

    try {
      const { rows } = await pool.query(
        `SELECT o.order_number, o.status, o.total_cents, o.currency, o.created_at, t.name AS store_name
         FROM orders o
         JOIN users u ON o.user_id = u.id AND o.tenant_id = u.tenant_id
         LEFT JOIN tenants t ON o.tenant_id = t.id
         WHERE u.telegram_id = $1
         ORDER BY o.created_at DESC
         LIMIT 10`,
        [String(telegramUserId)]
      );

      if (rows.length === 0) {
        await ctx.reply('You have no orders yet.');
        return;
      }

      const lines = rows.map((r: any) => {
        const storeLabel = r.store_name ? `[${r.store_name}] ` : '';
        const formattedTotal = formatAmount(r.total_cents, r.currency || 'UZS');
        const dateStr = r.created_at ? new Date(r.created_at).toLocaleString() : '';
        return `${storeLabel}#${r.order_number} — ${r.status} — ${formattedTotal}${dateStr ? ` (${dateStr})` : ''}`;
      });

      await ctx.reply(`Your recent orders:\n${lines.join('\n')}`);
    } catch (err) {
      console.error('Bot /orders error:', err);
      await ctx.reply('Failed to fetch orders. Please try again later.');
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
  if (!bot) return;
  try {
    const { rows } = await pool.query(
      `SELECT owner_telegram_id, name FROM tenants WHERE id = $1`,
      [tenantId]
    );
    if (rows.length === 0) return;

    const ownerTelegramId = rows[0].owner_telegram_id;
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
