import { Request, Response, NextFunction } from 'express';

// Extend Express Request to include telegram user info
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

// ---------------------------------------------------------------------------
// Telegram initData HMAC-SHA256 verification
// ---------------------------------------------------------------------------

// Extract the bot token secret (everything before "bot" or the full token if no "bot" suffix)
export const extractBotTokenSecret = (token?: string): string => {
  if (!token) return '';
  // Remove trailing "bot" case-insensitive
  const normalized = token.replace(/(bot)$/i, '');
  return normalized;
};

// Parse the initData string into a key-value map
export const parseInitData = (initDataString: string): Map<string, string> => {
  const params = new Map<string, string>();
  if (!initDataString) return params;

  const lines = initDataString.split('\n');
  for (const line of lines) {
    const idx = line.indexOf('=');
    if (idx === -1) continue;
    const key = line.substring(0, idx).trim();
    const value = line.substring(idx + 1).trim();
    params.set(key, value);
  }
  return params;
};

// Build the Data Check String: all key=value pairs (except "hash"), sorted by key, joined with \n
export const buildCheckString = (params: Map<string, string>): string => {
  // Remove the 'hash' parameter
  const filtered = new Map<string, string>();
  for (const [key, value] of params) {
    if (key !== 'hash') filtered.set(key, value);
  }

  // Sort by key alphabetically
  const sortedKeys = Array.from(filtered.keys()).sort();
  return sortedKeys.map((key) => `${key}=${filtered.get(key)!}`).join('\n');
};

// Verify the initData HMAC-SHA256 signature
export const verifyInitDataSignature = (
  initDataString: string,
  botToken: string
): { valid: true; initData: Map<string, string> } | { valid: false; error: string } => {
  const params = parseInitData(initDataString);

  const hash = params.get('hash');
  if (!hash) {
    return { valid: false, error: 'Missing hash in initData' };
  }

  const checkString = buildCheckString(params);
  const secret = extractBotTokenSecret(botToken);

  if (!secret) {
    return { valid: false, error: 'Bot token not configured' };
  }

  // HMAC-SHA256 using the bot token secret
  const crypto = require('crypto');
  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(checkString);
  const computedHash = hmac.digest('hex');

  // Use timing-safe comparison for HMAC verification
  const expected = Buffer.from(computedHash, 'hex');
  const actual = Buffer.from(hash, 'hex');
  const isValid = crypto.timingSafeEqual(expected, actual);

  if (!isValid) {
    return {
      valid: false,
      error: `Signature mismatch: expected ${computedHash}, got ${hash}`,
    };
  }

  // --- NEW: auth_date replay protection ---
  // Telegram initData is valid for a limited window from auth_date.
  // Reject payloads older than 24 hours (86400 seconds) to prevent replay attacks.
  const authDateParam = params.get('auth_date');
  if (authDateParam) {
    const authDate = parseInt(authDateParam, 10);
    const now = Math.floor(Date.now() / 1000);
    const maxAge = 86400; // 24 hours in seconds

    if (authDate < now - maxAge) {
      return {
        valid: false,
        error: `InitData replay detected: auth_date ${authDate} is older than ${maxAge}s (current: ${now})`,
      };
    }
  }
  // -------------------------------------------

  return { valid: true, initData: params };
};

// -------------------------------------------------------
// Express middleware: attachTelegramUser
// -------------------------------------------------------

export const attachTelegramUser = (
  options: {
    // Allow listing paths that don't need auth (e.g., health check)
    skipPaths?: string[];
    // On verification failure, override the default 400 tenant check
    failResponse?: {
      status?: number;
      errorCode: string;
      message: string;
    };
  } = {}
) => {
  const { skipPaths = ['/health'], failResponse: defaultFail } = options;

  return async (req: Request, res: Response, next: NextFunction) => {
    const envFlag = process.env.ENFORCE_TELEGRAM_AUTH === 'true';

    // If ENFORCE_TELEGRAM_AUTH is hard mode, always validate
    if (envFlag) {
      const botToken =
        process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';

      const initDataString = String(req.headers['x-telegram-init-data'] || '');

      if (!initDataString) {
        return res.status(400).json({
          error: 'TELEGRAM_INIT_DATA_MISSING',
          message: 'X-Telegram-Init-Data header is required when ENFORCE_TELEGRAM_AUTH=true',
        });
      }

      const result = verifyInitDataSignature(initDataString, botToken);
      if (!result.valid) {
        return res.status(401).json({
          error: 'TELEGRAM_INIT_DATA_INVALID',
          message: result.error,
        });
      }

      // Parse user info from verified initData
      const initData = result.initData;
      const userStr = initData.get('user');
      const parsedUser = userStr ? JSON.parse(userStr) : {};
      req.telegramUser = {
        id: parsedUser.id,
        isBot: parsedUser.isBot,
        first_name: parsedUser.first_name,
        last_name: parsedUser.last_name,
        username: parsedUser.username,
      };

      return next();
    }

    // --- Soft mode: ENFORCE_TELEGRAM_AUTH=false or unset ---
    const initDataString = String(req.headers['x-telegram-init-data'] || '');

    if (!req.headers['x-telegram-init-data']) {
      // No initData provided → pass through for local dev, but mark user as null
      req.telegramUser = null;
      return next();
    }

    // Try to verify initData
    const botToken = process.env.BOT_TOKEN || process.env.TELEGRAM_BOT_TOKEN || '';
    const result = verifyInitDataSignature(initDataString, botToken);

    if (result.valid) {
      // Verified — parse user info
      const initData = result.initData;
      const userStr = initData.get('user');
      const parsedUser = userStr ? JSON.parse(userStr) : {};
      req.telegramUser = {
        id: parsedUser.id,
        isBot: parsedUser.isBot,
        first_name: parsedUser.first_name,
        last_name: parsedUser.last_name,
        username: parsedUser.username,
      };
    } else {
      // Invalid signature — even in soft mode, reject the request
      // rather than silently passing through with null user
      return res.status(401).json({
        error: 'TELEGRAM_INIT_DATA_INVALID',
        message: result.error || 'Invalid Telegram initData signature',
      });
    }

    return next();
  };
};

// -------------------------------------------------------
// Hard-enforcement alias (exports for convenience)
// -------------------------------------------------------

export const requireTelegramAuth = (
  options: {
    skipPaths?: string[];
    failResponse?: {
      status?: number;
      errorCode: string;
      message: string;
    };
  } = {}
) => {
  // Hard enforcement: always require initData regardless of ENFORCE_TELEGRAM_AUTH flag
  // We simply return attachTelegramUser which checks env flag; to force hard mode,
  // we set the env var locally for this request path.
  return async (req: Request, res: Response, next: NextFunction) => {
    const origEnv = process.env.ENFORCE_TELEGRAM_AUTH;
    process.env.ENFORCE_TELEGRAM_AUTH = 'true';
    const result = await (attachTelegramUser(options) as any)(req, res, next);
    if (origEnv === undefined) {
      delete process.env.ENFORCE_TELEGRAM_AUTH;
    } else {
      process.env.ENFORCE_TELEGRAM_AUTH = origEnv;
    }
    return result;
  };
};