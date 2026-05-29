/**
 * cleanup.js
 * Background job: scans activeSessions every 60s.
 * For sessions silent for 10+ minutes:
 *   1. Generate a summary with GPT-4o
 *   2. Persist summary + transcript to MongoDB
 *   3. Wipe in-memory session
 */

import { ChatOpenAI } from '@langchain/openai';
import { graph } from '../graph/index.js';
import { activeSessions } from './sessionManager.js';
import SessionLog from '../models/Log.js';
import UserProfile from '../models/UserProfile.js';
import logger from './logger.js';
import { v4 as uuidv4 } from 'uuid';

const TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

const llm = new ChatOpenAI({ model: 'gpt-4o', temperature: 0 });

async function monitorSilence() {
  const now = Date.now();

  for (const [callSid, sessionData] of activeSessions.entries()) {
    if (now - sessionData.lastActive < TIMEOUT_MS) continue;

    logger.info('[Cleanup] Session expired', { callSid });

    try {
      // 1. Pull final state from LangGraph checkpointer
      const cfg = { configurable: { thread_id: callSid } };
      const state = await graph.getState(cfg);

      if (!state?.values?.messages?.length) {
        activeSessions.delete(callSid);
        continue;
      }

      const { messages, leadData = {} } = state.values;
      logger.debug('[Cleanup] messages', { callSid, messages });

      logger.debug('[Cleanup] leadData', {
        callSid,
        name: leadData.name,
        email: leadData.email
      });
      // 2. Generate long-term summary
      const summaryRes = await llm.invoke([
        ...messages,
        {
          role: 'user',
          content: 'Summarize this interaction in 1 short sentence for permanent records. Focus on names and intent.',
        },
      ]);
      const chatSummary = summaryRes.content;

      logger.debug('[Cleanup] Summary generated', { callSid, summary: chatSummary });

      // 3. Persist user profile
      const profileUpdate = { lastSummary: chatSummary, lastActive: new Date() };
      if (leadData.name) profileUpdate.name = leadData.name;
      if (leadData.email) profileUpdate.email = leadData.email;

      await UserProfile.findOneAndUpdate(
        { whatsappNumber: callSid },
        { $set: profileUpdate },
        { upsert: true },
      );
      logger.info('[Cleanup] Profile synced', { callSid });

      // 4. Save session transcript
      await SessionLog.create({
        logId: `LOG-${uuidv4().slice(0, 8).toUpperCase()}`,
        whatsappNumber: callSid,
        userName: leadData.name || 'Unknown',
        userEmail: leadData.email || 'Not provided',
        startTime: new Date(sessionData.startTime),
        endTime: new Date(sessionData.lastActive),
        transcript: sessionData.transcript,
      });
      logger.info('[Cleanup] Transcript saved', { callSid });

      // 5. Wipe LangGraph checkpointer
      await graph.updateState(cfg, {
        messages: [],
        leadData: { name: null, email: null, date: null, time: null },
        userSummary: null,
      });

      // 6. Remove from RAM
      activeSessions.delete(callSid);

      logger.info('[Cleanup] ✅ Session cleaned', { callSid });
    } catch (err) {
      logger.error('[Cleanup] Failed to clean session', { callSid, error: err.message });
      activeSessions.delete(callSid); // prevent memory leak even on error
    }
  }
}

// Run every 60 seconds
setInterval(monitorSilence, 60_000);
logger.info('[Cleanup] Monitor started (60s interval)');