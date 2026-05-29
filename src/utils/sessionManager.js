/**
 * sessionManager.js
 * In-memory call session registry.
 * One entry per active Twilio call (keyed by CallSid).
 */

import logger from './logger.js';

export const activeSessions = new Map();

/**
 * Add a message to a call session's transcript.
 * Creates the session record if it doesn't exist.
 */
export function updateSession(callSid, role, message) {
  let session = activeSessions.get(callSid);
  const now   = Date.now();

  if (!session) {
    session = { startTime: now, lastActive: now, transcript: [] };
    logger.debug('[Session Manager] New session', { callSid });
  }

  session.lastActive = now;
  session.transcript.push({ role, message, timestamp: now });
  activeSessions.set(callSid, session);
}

/**
 * Check whether a session is still within the active window.
 */
export function validateSession(callSid) {
  const session = activeSessions.get(callSid);
  if (!session) return true;
  return (Date.now() - session.lastActive) <= 10 * 60 * 1000;
}