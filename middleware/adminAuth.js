'use strict';

const crypto = require('crypto');
const COOKIE_NAME = 'node_md_admin_session';
const SESSION_HOURS = 8;

function safeEqual(leftValue, rightValue) {
  const left = Buffer.from(String(leftValue || ''));
  const right = Buffer.from(String(rightValue || ''));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

function getSecret() {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('ADMIN_SESSION_SECRET must contain at least 32 characters.');
  }
  return secret;
}

function sign(payload) {
  return crypto.createHmac('sha256', getSecret()).update(payload).digest('hex');
}

function createToken() {
  const payload = Buffer.from(JSON.stringify({
    expires: Date.now() + SESSION_HOURS * 60 * 60 * 1000,
    nonce: crypto.randomBytes(24).toString('hex')
  })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
  if (typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, signature] = parts;
  if (!safeEqual(signature, sign(payload))) return false;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return Number.isFinite(data.expires) && data.expires > Date.now();
  } catch (_) {
    return false;
  }
}

function cookieOptions(secure) {
  return [
    `${COOKIE_NAME}=`, 'HttpOnly', 'SameSite=Strict', 'Path=/',
    `Max-Age=${SESSION_HOURS * 60 * 60}`,
    ...(secure ? ['Secure'] : [])
  ];
}

function setSessionCookie(res, token, secure) {
  const parts = cookieOptions(secure);
  parts[0] = `${COOKIE_NAME}=${encodeURIComponent(token)}`;
  res.setHeader('Set-Cookie', parts.join('; '));
}

function clearSessionCookie(res, secure) {
  const parts = cookieOptions(secure);
  parts[0] = `${COOKIE_NAME}=`;
  parts[4] = 'Max-Age=0';
  res.setHeader('Set-Cookie', parts.join('; '));
}

module.exports = { COOKIE_NAME, createToken, verifyToken, setSessionCookie, clearSessionCookie };
