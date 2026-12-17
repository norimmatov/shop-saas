import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

declare global {
  namespace Express {
    interface Request {
      telegramUser?: {
        id?: number;
        isBot?: boolean;
        first_name?: string;
        last_name?: string;
        username?: string;
      } | null;
    }
  }
}

export interface TelegramAuthOptions {
  skipPaths?: string[];
  maxAgeSeconds?: number;
}

export const parseInitData = (initDataString: string): Map<string, string> => {
  const params = new Map<string, string>();
  if (!initDataString) return params;

  const searchParams = new URLSearchParams(initDataString);
  for (const [key, value] of searchParams.entries()) {
    params.set(key, value);
  }
  return params;
};

export const buildCheckString = (params: Map<string, string>): string => {
  const keys = Array.from(params.keys())
    .filter((key) => key !== 'hash')
    .sort();

  return keys.map((key) => `${key}=${params.get(key) ?? ''}`).join('\n');
};

export const verifyInitDataSignature = (
  initDataString: string,
  botToken: string,
  maxAgeSeconds = 86400
): { valid: true; initData: Map<string, string> } | { valid: false; error: string } => {
  if (!botToken) {
    return { valid: false, error: 'Bot token not configured' };
  }

  const params = parseInitData(initDataString);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-fA-F]+$/.test(hash)) {
    return { valid: false, error: 'Missing or malformed hash in initData' };
  }

  const checkString = buildCheckString(params);

  // Telegram Mini App secret key: HMAC_SHA256("WebAppData", botToken)
  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken)
    .digest();

  const computedHex = crypto
    .createHmac('sha256', secretKey)
    .update(checkString)
    .digest('hex');

  const expectedBuf = Buffer.from(computedHex, 'hex');
  const actualBuf = Buffer.from(hash.toLowerCase(), 'hex');

  if (expectedBuf.length !== actualBuf.length) {
    return { valid: false, error: 'Invalid initData signature length' };
  }

  if (!crypto.timingSafeEqual(expectedBuf, actualBuf)) {
    return { valid: false, error: 'Invalid initData signature' };
  }

  const authDateParam = params.get('auth_date');
  if (authDateParam) {
    const authDate = Number(authDateParam);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!Number.isFinite(authDate) || authDate > nowSec + 60 || authDate < nowSec - maxAgeSeconds) {
      return { valid: false, error: 'Stale or invalid auth_date in initData' };
    }
  }

  return { valid: true, initData: params };
};

const extractUserFromInitData = (initData: Map<string, string>) => {
  const userStr = initData.get('user');
  if (!userStr) return null;

  try {
    const parsedUser = JSON.parse(userStr);
    return {
      id: typeof parsedUser.id === 'number' ? parsedUser.id : undefined,
      isBot: Boolean(parsedUser.is_bot ?? parsedUser.isBot ?? false),
      first_name: parsedUser.first_name,
      last_name: parsedUser.last_name,
      username: parsedUser.username,
    };
  } catch {
    return null;
  }
};

export const createTelegramAuthMiddleware = (
  forceHardMode: boolean,
  options: TelegramAuthOptions = {}
) => {
  const { skipPaths = ['/health'], maxAgeSeconds = 86400 } = options;

  return (req: Request, res: Response, next: NextFunction) => {
    if (skipPaths.includes(req.path)) {
      return next();
    }

    const hardMode = forceHardMode || process.env.ENFORCE_TELEGRAM_AUTH === 'true';
    const botToken = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
    const rawInitData = req.headers['x-telegram-init-data'];
    const initDataString = typeof rawInitData === 'string' ? rawInitData.trim() : '';

    if (!initDataString) {
      if (hardMode) {
        return res.status(401).json({
          error: 'TELEGRAM_INIT_DATA_MISSING',
          message: 'X-Telegram-Init-Data header is required',
        });
      }
      req.telegramUser = null;
      return next();
    }

    const result = verifyInitDataSignature(initDataString, botToken, maxAgeSeconds);
    if (!result.valid) {
      return res.status(401).json({
        error: 'TELEGRAM_INIT_DATA_INVALID',
        message: result.error,
      });
    }

    req.telegramUser = extractUserFromInitData(result.initData);
    return next();
  };
};

export const attachTelegramUser = (options: TelegramAuthOptions = {}) =>
  createTelegramAuthMiddleware(false, options);

export const requireTelegramAuth = (options: TelegramAuthOptions = {}) =>
  createTelegramAuthMiddleware(true, options);
