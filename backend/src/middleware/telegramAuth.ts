import crypto from 'crypto';
import { Request, Response, NextFunction } from 'express';

export interface TelegramUserPayload {
  id?: number;
  isBot?: boolean;
  first_name?: string;
  last_name?: string;
  username?: string;
}

declare global {
  namespace Express {
    interface Request {
      telegramUser?: TelegramUserPayload | null;
      telegramAuthVerified?: boolean;
    }
  }
}

export interface TelegramAuthOptions {
  skipPaths?: string[];
  maxAgeSeconds?: number;
  futureSkewSeconds?: number;
  resolveBotToken?: (req: Request) => Promise<string | undefined> | string | undefined;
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
  maxAgeSeconds = 86400,
  futureSkewSeconds = 60
): { valid: true; initData: Map<string, string> } | { valid: false; error: string } => {
  if (!botToken) {
    return { valid: false, error: 'Bot token not configured' };
  }

  const params = parseInitData(initDataString);
  const hash = params.get('hash');
  if (!hash || !/^[0-9a-fA-F]+$/.test(hash) || hash.length % 2 !== 0) {
    return { valid: false, error: 'Missing or malformed hash in initData' };
  }

  const authDateParam = params.get('auth_date');
  if (!authDateParam) {
    return { valid: false, error: 'Missing auth_date in initData' };
  }

  const authDate = Number(authDateParam);
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    !Number.isFinite(authDate) ||
    authDate > nowSec + futureSkewSeconds ||
    authDate < nowSec - maxAgeSeconds
  ) {
    return { valid: false, error: 'Stale or invalid auth_date in initData' };
  }

  const checkString = buildCheckString(params);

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

  return { valid: true, initData: params };
};

const extractUserFromInitData = (initData: Map<string, string>): TelegramUserPayload | null => {
  const userStr = initData.get('user');
  if (!userStr) return null;

  try {
    const parsedUser = JSON.parse(userStr);
    if (!parsedUser || typeof parsedUser !== 'object') return null;

    return {
      id: typeof parsedUser.id === 'number' && Number.isFinite(parsedUser.id)
        ? parsedUser.id
        : undefined,
      isBot: Boolean(parsedUser.is_bot ?? parsedUser.isBot ?? false),
      first_name: typeof parsedUser.first_name === 'string' ? parsedUser.first_name : undefined,
      last_name: typeof parsedUser.last_name === 'string' ? parsedUser.last_name : undefined,
      username: typeof parsedUser.username === 'string' ? parsedUser.username : undefined,
    };
  } catch {
    return null;
  }
};

const isSkippedPath = (reqPath: string, skipPaths: string[]): boolean =>
  skipPaths.some((p) => reqPath === p || reqPath.endsWith(p));

export const createTelegramAuthMiddleware = (
  forceHardMode: boolean,
  options: TelegramAuthOptions = {}
) => {
  const {
    skipPaths = ['/health'],
    maxAgeSeconds = 86400,
    futureSkewSeconds = 60,
    resolveBotToken,
  } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    if (isSkippedPath(req.path, skipPaths)) {
      return next();
    }

    const hardMode = forceHardMode || process.env.ENFORCE_TELEGRAM_AUTH === 'true';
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
      req.telegramAuthVerified = false;
      return next();
    }

    const fallbackToken = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
    const botToken = (await resolveBotToken?.(req)) || fallbackToken;

    const result = verifyInitDataSignature(
      initDataString,
      botToken,
      maxAgeSeconds,
      futureSkewSeconds
    );

    if (!result.valid) {
      return res.status(401).json({
        error: 'TELEGRAM_INIT_DATA_INVALID',
        message: result.error,
      });
    }

    const user = extractUserFromInitData(result.initData);
    if (hardMode && !user?.id) {
      return res.status(401).json({
        error: 'TELEGRAM_USER_MISSING',
        message: 'Authenticated Telegram user id is required',
      });
    }

    req.telegramUser = user;
    req.telegramAuthVerified = true;
    return next();
  };
};

export const attachTelegramUser = (options: TelegramAuthOptions = {}) =>
  createTelegramAuthMiddleware(false, options);

export const requireTelegramAuth = (options: TelegramAuthOptions = {}) =>
  createTelegramAuthMiddleware(true, options);
