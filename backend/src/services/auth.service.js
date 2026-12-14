import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { USAGE_EVENTS, USER_ROLES } from '../constants/enums.js';
import { UsageLog, User } from '../models/index.js';
import { AppError } from '../utils/http.js';
import { toPublicUser } from '../utils/publicUser.js';

// 登入失敗暫時鎖定（預設 15 分鐘內失敗 5 次鎖定 15 分鐘）
const MAX_LOGIN_FAILURES = 5;
const FAILURE_WINDOW_MS = 15 * 60 * 1000;
const LOCK_DURATION_MS = 15 * 60 * 1000;
const loginAttempts = new Map();

function getThrottleEntry(email) {
  const now = Date.now();
  const entry = loginAttempts.get(email);
  if (!entry) return null;

  if (entry.lockedUntil && entry.lockedUntil <= now) {
    loginAttempts.delete(email);
    return null;
  }
  if (!entry.lockedUntil && now - entry.firstFailureAt > FAILURE_WINDOW_MS) {
    loginAttempts.delete(email);
    return null;
  }
  return entry;
}

function recordLoginFailure(email) {
  const now = Date.now();
  const current = getThrottleEntry(email);
  if (!current) {
    loginAttempts.set(email, { count: 1, firstFailureAt: now, lockedUntil: null });
    return MAX_LOGIN_FAILURES - 1;
  }

  current.count += 1;
  if (current.count >= MAX_LOGIN_FAILURES) {
    current.lockedUntil = now + LOCK_DURATION_MS;
    return 0;
  }
  return MAX_LOGIN_FAILURES - current.count;
}

function signToken(userId) {
  return jwt.sign({ sub: String(userId) }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function hashResetCode(code) {
  return crypto.createHash('sha256').update(String(code)).digest('hex');
}

export async function registerStudent({ name, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  const existing = await User.findOne({ email: normalizedEmail });
  if (existing) {
    throw new AppError(409, 'DUPLICATE_RESOURCE', '此 Email 已被註冊');
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await User.create({
    name: name.trim(),
    email: normalizedEmail,
    passwordHash,
    role: USER_ROLES.STUDENT,
  });

  await UsageLog.create({
    userId: user._id,
    event: USAGE_EVENTS.LOGIN,
    metadata: { via: 'register' },
  });

  return {
    token: signToken(user._id),
    user: toPublicUser(user),
  };
}

export async function login({ email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  if (!Object.values(USER_ROLES).includes(role)) {
    throw new AppError(400, 'VALIDATION_ERROR', '無效的使用者角色');
  }

  // 1. 先檢查鎖定狀態（鎖定期間不查帳號也不比對密碼）
  const throttle = getThrottleEntry(normalizedEmail);
  if (throttle?.lockedUntil) {
    throw new AppError(429, 'TOO_MANY_LOGIN_ATTEMPTS', '登入失敗次數過多，請 15 分鐘後再試');
  }

  // 2. 查詢帳號與密碼雜湊
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  const passwordValid = user ? await bcrypt.compare(password, user.passwordHash) : false;

  if (!user || !passwordValid) {
    const remaining = recordLoginFailure(normalizedEmail);
    if (remaining === 0) {
      throw new AppError(429, 'TOO_MANY_LOGIN_ATTEMPTS', '登入失敗達 5 次，帳號已暫時鎖定 15 分鐘');
    }
    throw new AppError(
      401,
      'INVALID_CREDENTIALS',
      `Email 或密碼錯誤（還可嘗試 ${remaining} 次）`,
      { remainingAttempts: remaining }
    );
  }

  // 3. 密碼正確後清除失敗次數，再檢查停用與角色相符
  loginAttempts.delete(normalizedEmail);

  if (!user.isActive) {
    throw new AppError(403, 'USER_INACTIVE', '此帳號已被停用，請聯絡管理員');
  }
  if (user.role !== role) {
    throw new AppError(403, 'ROLE_MISMATCH', '帳號身分與所選角色不符，請確認登入入口或身分');
  }

  await UsageLog.create({
    userId: user._id,
    event: USAGE_EVENTS.LOGIN,
    metadata: { role: user.role },
  });

  return {
    token: signToken(user._id),
    user: toPublicUser(user),
  };
}

export async function getCurrentUser(userId) {
  const user = await User.findById(userId);
  if (!user || !user.isActive) {
    throw new AppError(401, 'UNAUTHORIZED', '帳號不存在或已停用');
  }
  return toPublicUser(user);
}

export async function updateProfile(userId, { name, email, currentPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw new AppError(404, 'NOT_FOUND', '找不到使用者');

  const normalizedEmail = email ? email.trim().toLowerCase() : user.email;
  if (normalizedEmail !== user.email) {
    if (!currentPassword) {
      throw new AppError(400, 'VALIDATION_ERROR', '變更 Email 須輸入目前密碼');
    }
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) {
      throw new AppError(400, 'CURRENT_PASSWORD_INCORRECT', '目前密碼錯誤');
    }
    const duplicate = await User.findOne({ email: normalizedEmail, _id: { $ne: user._id } });
    if (duplicate) {
      throw new AppError(409, 'DUPLICATE_RESOURCE', '此 Email 已被使用');
    }
    user.email = normalizedEmail;
  }

  if (name) {
    user.name = name.trim();
  }

  await user.save();
  return toPublicUser(user);
}

export async function changePassword(userId, { currentPassword, newPassword }) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw new AppError(404, 'NOT_FOUND', '找不到使用者');

  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) {
    throw new AppError(400, 'CURRENT_PASSWORD_INCORRECT', '目前密碼錯誤');
  }

  const sameAsOld = await bcrypt.compare(newPassword, user.passwordHash);
  if (sameAsOld) {
    throw new AppError(400, 'VALIDATION_ERROR', '新密碼不可與目前密碼相同');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  await user.save();
}

export async function requestPasswordReset(email) {
  if (!env.gasMailWebhookUrl || !env.gasMailSecret) {
    throw new AppError(503, 'PASSWORD_RESET_UNAVAILABLE', '系統尚未設定寄信服務，請聯絡教師重設密碼');
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail });

  // 不論帳號是否存在皆回傳相同訊息，防止帳號探測
  if (!user || !user.isActive) {
    return { sent: true };
  }

  const now = new Date();
  if (user.passwordReset?.requestedAt && now.getTime() - user.passwordReset.requestedAt.getTime() < 60 * 1000) {
    return { sent: true };
  }

  const code = String(crypto.randomInt(100000, 1000000));
  user.passwordReset = {
    codeHash: hashResetCode(code),
    expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
    attempts: 0,
    requestedAt: now,
  };
  await user.save();

  const mailRes = await fetch(env.gasMailWebhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      secret: env.gasMailSecret,
      to: user.email,
      subject: 'FocusFlow 密碼重設驗證碼',
      htmlBody: `<p>${user.name} 您好：</p><p>您的 FocusFlow 密碼重設驗證碼為：<strong>${code}</strong></p><p>驗證碼 10 分鐘內有效，請勿提供給他人。</p>`,
    }),
  });

  const mailJson = await mailRes.json().catch(() => ({ ok: false }));
  if (!mailRes.ok || !mailJson.ok) {
    throw new AppError(502, 'PASSWORD_RESET_EMAIL_FAILED', '驗證信寄送失敗，請稍後再試');
  }

  return { sent: true };
}

export async function confirmPasswordReset({ email, code, newPassword }) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');

  if (!user || !user.passwordReset) {
    throw new AppError(400, 'PASSWORD_RESET_CODE_INVALID', '驗證碼錯誤或已過期');
  }

  const reset = user.passwordReset;
  if (reset.expiresAt.getTime() < Date.now() || reset.attempts >= 5) {
    user.passwordReset = null;
    await user.save();
    throw new AppError(400, 'PASSWORD_RESET_CODE_INVALID', '驗證碼已過期或錯誤次數已達上限，請重新申請');
  }

  if (hashResetCode(code.trim()) !== reset.codeHash) {
    reset.attempts += 1;
    if (reset.attempts >= 5) {
      user.passwordReset = null;
    }
    await user.save();
    throw new AppError(400, 'PASSWORD_RESET_CODE_INVALID', '驗證碼錯誤或已過期');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 10);
  user.passwordReset = null;
  await user.save();
}