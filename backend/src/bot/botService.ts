import { Telegraf, Markup } from 'telegraf';
import pool from '../db/pool.js';
import { config } from '../config/index.js';

let bot: Telegraf | null = null;

export interface OrderLike {
  id: string;
  order_number: string;
  status: string;
  total_cents: number;
  currency?: string;
  customer_note?: string;
}

export const initBot = (): Telegraf | null => {
  const token = config.telegram.botToken || config.telegram.masterBotToken;
  if (!token) {
    console.warn('BOT_TOKEN not configured; Telegram bot disabled.');
    return null;
  }
  bot = new Telegraf(token);

  bot.command('start', async (ctx) => {
    const startParam = (ctx as any).startPayload || (ctx.message as any)?.text?.split(' ')[1];
    const tenantSlug = startParam || '';
    const storeUrl = tenantSlug
      ? `${config.frontendUrl}?tenant_slug=${encodeURIComponent(tenantSlug)}`
      : config.frontendUrl;

    await ctx.reply(
      'Welcome to the store! Browse products and checkout right here.',
      Markup.inlineKeyboard([
        [Markup.button.webApp('Open Store', storeUrl)],
      ])
    );
  });

  bot.command(['orders', 'myorders'], async (ctx) => {
    const telegramId = String(ctx.from?.id);
    try {
      const { rows } = await pool.query(
        `SELECT o.order_number, o.status, o.total_cents, o.currency, o.created_at
         FROM orders o
         JOIN users u ON o.user_id = u.id
         WHERE u.telegram_id = $1
         ORDER BY o.created_at DESC
         LIMIT 10`,
        [telegramId]
      );

      if (rows.length === 0) {
        await ctx.reply('You have no orders yet.');
        return;
      }

      const lines = rows.map((r: any) =>
        `#${r.order_number} — ${r.status} — ${(r.total_cents / 100).toFixed(2)} ${r.currency || 'USD'} (${new Date(r.created_at).toLocaleString()})`
      );
      await ctx.reply(`Your recent orders:\n${lines.join('\n')}`);
    } catch (err) {
      console.error('Bot /orders error:', err);
      await ctx.reply('Failed to fetch orders. Please try again later.');
    }
  });

  bot.catch((err, ctx) => {
    console.error('Bot error:', err);
  });

  return bot;
};

export const startBot = async (): Promise<void> => {
  if (!bot) return;
  try {
    await bot.launch();
    console.log('Telegram bot started');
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

export const notifyOrderCreated = async (tenantId: string, order: OrderLike): Promise<void> => {
  if (!bot) return;
  try {
    const { rows } = await pool.query(
      `SELECT owner_telegram_id FROM tenants WHERE id = $1`,
      [tenantId]
    );
    if (rows.length === 0) return;
    const ownerTelegramId = rows[0].owner_telegram_id;
    if (!ownerTelegramId) return;

    const message =
      `🛒 New Order Received!\n` +
      `Order: #${order.order_number}\n` +
      `Status: ${order.status}\n` +
      `Total: ${((order.total_cents || 0) / 100).toFixed(2)} ${order.currency || 'USD'}\n` +
      (order.customer_note ? `Note: ${order.customer_note}\n` : '');

    await bot.telegram.sendMessage(ownerTelegramId, message);
  } catch (err) {
    console.error('notifyOrderCreated error:', err);
  }
};

export default { initBot, startBot, stopBot, notifyOrderCreated };