// /** Working v4 latency 1s - 4s 
//  * agentService.js
//  * Thin wrapper around the LangGraph graph.
//  * Handles:
//  *   • Thread-per-call management (threadId = Twilio CallSid)
//  *   • DB user profile hydration before first turn
//  *   • Extracting the final text response from the graph state
//  */

// import { graph } from '../graph/index.js';
// import UserProfile from '../models/UserProfile.js';
// import logger from '../utils/logger.js';

// // ─────────────────────────────────────────────────────────────────────────────
// // Public API
// // ─────────────────────────────────────────────────────────────────────────────

// /**
//  * Process a user transcript through the LangGraph agent system.
//  *
//  * @param {string} threadId   Twilio CallSid — used as LangGraph thread_id
//  * @param {string} transcript User's spoken text (from Whisper)
//  * @param {string} phone      Caller's phone number (E.164)
//  * @returns {Promise<string>} Agent's text response
//  */
// export async function processUserTurn(threadId, transcript, phone) {
//   logger.info('[Agent] Processing turn', { threadId, phone, preview: transcript.slice(0, 80) });

//   const cfg = { configurable: { thread_id: threadId } };

//   // ── 1. Hydrate long-term memory on first turn ──────────────────────────────
//   const currentState = await graph.getState(cfg);
//   const isFirstTurn  = !currentState?.values?.messages?.length;

//   if (isFirstTurn && phone) {
//     await _hydrateLongTermMemory(cfg, phone);
//   }

//   // ── 2. Invoke graph ────────────────────────────────────────────────────────
//   try {
//     await graph.invoke(
//       { messages: [{ role: 'user', content: transcript }] },
//       cfg,
//     );
//   } catch (err) {
//     logger.error('[Agent] Graph invocation error', { error: err.message });
//     return "I'm sorry, I encountered a problem. Could you please repeat that?";
//   }

//   // ── 3. Extract last assistant message ─────────────────────────────────────
//   const finalState = await graph.getState(cfg);
//   const messages   = finalState?.values?.messages ?? [];
//   const response   = _extractLastAssistantText(messages);

//   logger.info('[Agent] Response', { threadId, preview: response.slice(0, 80) });
//   return response;
// }

// /**
//  * Reset graph state for a thread (called on call end).
//  * Wipes in-memory checkpointer so the next call starts fresh.
//  */
// export async function resetThread(threadId) {
//   try {
//     const cfg = { configurable: { thread_id: threadId } };
//     await graph.updateState(cfg, {
//       messages:    [],
//       leadData:    { name: null, email: null, date: null, time: null },
//       userSummary: null,
//       nextAgent:   'orchestrator',
//     });
//     logger.info('[Agent] Thread reset', { threadId });
//   } catch (err) {
//     logger.warn('[Agent] Failed to reset thread (may already be empty)', { threadId, error: err.message });
//   }
// }

// // ─────────────────────────────────────────────────────────────────────────────
// // Private helpers
// // ─────────────────────────────────────────────────────────────────────────────

// async function _hydrateLongTermMemory(cfg, phone) {
//   try {
//     const profile = await UserProfile.findOne({ whatsappNumber: phone }).lean();
//     if (!profile) {
//       logger.debug('[Agent] No profile found for', { phone });
//       return;
//     }

//     await graph.updateState(cfg, {
//       userSummary: profile.lastSummary ?? null,
//       leadData: {
//         name:  profile.name  ?? null,
//         email: profile.email ?? null,
//       },
//     });

//     logger.info('[Agent] Profile hydrated', { phone, name: profile.name });
//   } catch (err) {
//     logger.warn('[Agent] Failed to hydrate profile', { phone, error: err.message });
//   }
// }

// function _extractLastAssistantText(messages) {
//   for (let i = messages.length - 1; i >= 0; i--) {
//     const msg = messages[i];
//     const role = msg.role ?? msg._getType?.();
//     if (role === 'assistant' || role === 'ai') {
//       const content = typeof msg.content === 'string'
//         ? msg.content
//         : msg.content?.[0]?.text ?? '';
//       if (content.trim()) return content.trim();
//     }
//   }
//   return "I'm not sure how to respond to that. Could you rephrase?";
// }



//  **************************************************************************************************************************

// open ai 
// import { graph } from '../graph/index.js';
// import UserProfile from '../models/UserProfile.js';
// import logger from '../utils/logger.js';

// export async function processUserTurn(threadId, transcript, phone) {
//   const chunks = [];
//   for await (const part of processUserTurnStream(threadId, transcript, phone)) {
//     chunks.push(part);
//   }
//   return chunks.join('').trim();
// }

// export async function* processUserTurnStream(threadId, transcript, phone) {
//   logger.info('[Agent] Streaming turn', { threadId });

//   const cfg = { configurable: { thread_id: threadId } };

//   const currentState = await graph.getState(cfg);
//   const isFirstTurn = !currentState?.values?.messages?.length;

//   if (isFirstTurn && phone) {
//     await hydrate(cfg, phone);
//   }

//   try {
//     const stream = await graph.stream(
//       { messages: [{ role: 'user', content: transcript }] },
//       cfg
//     );

//     for await (const chunk of stream) {
//       const msg = chunk?.messages?.slice(-1)?.[0];
//       if (!msg) continue;

//       const text =
//         typeof msg.content === 'string'
//           ? msg.content
//           : msg.content?.[0]?.text ?? '';

//       if (text) yield text;
//     }
//   } catch (err) {
//     logger.error('[Agent] Stream error', { error: err.message });
//     yield "I'm sorry, something went wrong.";
//   }
// }

// export async function resetThread(threadId) {
//   try {
//     const cfg = { configurable: { thread_id: threadId } };

//     await graph.updateState(cfg, {
//       messages: [],
//       leadData: { name: null, email: null },
//       userSummary: null,
//       nextAgent: 'orchestrator',
//     });
//   } catch {}
// }

// async function hydrate(cfg, phone) {
//   try {
//     const profile = await UserProfile.findOne({
//       whatsappNumber: phone,
//     }).lean();

//     if (!profile) return;

//     await graph.updateState(cfg, {
//       userSummary: profile.lastSummary ?? null,
//       leadData: {
//         name: profile.name ?? null,
//         email: profile.email ?? null,
//       },
//     });
//   } catch {}
// }


//********************************************************************************************************** */

//open ai v4
//src/services/agentService.js

// import { graph } from '../graph/index.js';
// import UserProfile from '../models/UserProfile.js';
// import logger from '../utils/logger.js';

// export async function* processUserTurnStream(threadId, transcript, phone) {
//   const cfg = {
//     configurable: { thread_id: threadId }
//   };

//   const currentState = await graph.getState(cfg);
//   const isFirstTurn =
//     !currentState?.values?.messages?.length;

//   if (isFirstTurn && phone) {
//     await hydrate(cfg, phone);
//   }

//   try {
//     await graph.invoke(
//       {
//         messages: [
//           { role: 'user', content: transcript }
//         ]
//       },
//       cfg
//     );

//     const finalState = await graph.getState(cfg);

//     const messages =
//       finalState?.values?.messages || [];

//     const text =
//       extractLastAssistant(messages);

//     if (text) {
//       yield text;
//     }

//   } catch (err) {
//     logger.error('[Agent]', {
//       error: err.message
//     });

//     yield "Sorry, something went wrong.";
//   }
// }

// async function hydrate(cfg, phone) {
//   try {
//     const profile =
//       await UserProfile.findOne({
//         whatsappNumber: phone
//       }).lean();

//     if (!profile) return;

//     await graph.updateState(cfg, {
//       userSummary:
//         profile.lastSummary || null,

//       leadData: {
//         name: profile.name || null,
//         email: profile.email || null
//       }
//     });
//   } catch {}
// }

// function extractLastAssistant(messages) {
//   for (let i = messages.length - 1; i >= 0; i--) {
//     const msg = messages[i];

//     const role =
//       msg.role || msg._getType?.();

//     if (
//       role === 'assistant' ||
//       role === 'ai'
//     ) {
//       const text =
//         typeof msg.content === 'string'
//           ? msg.content
//           : msg.content?.[0]?.text || '';

//       if (text.trim()) {
//         return text.trim();
//       }
//     }
//   }

//   return '';
// }

// export async function resetThread(threadId) {
//   try {
//     const cfg = {
//       configurable: {
//         thread_id: threadId
//       }
//     };

//     await graph.updateState(cfg, {
//       messages: [],
//       leadData: {},
//       userSummary: null,
//       nextAgent: 'orchestrator'
//     });
//   } catch {}
// }

//  **************************************************************************************************************************
// src/services/agentService.js
// realtime 
import { graph } from '../graph/index.js';
import UserProfile from '../models/UserProfile.js';
import logger from '../utils/logger.js';

/**
 * Called by OpenAI Realtime function tool:
 * run_company_agent({ text })
 *
 * Keeps your LangGraph agents:
 * Rahul = front desk
 * Priya = products
 * Ansh  = booking
 */

export async function runAgentTool({
  threadId,
  phone,
  text,
}) {
  logger.info('[AgentTool] request', {
    threadId,
    phone,
    textPreview: text.slice(0, 120),
  });

  const cfg = {
    configurable: {
      thread_id: threadId,
    },
  };

  try {
    // hydrate memory on first turn
    const state =
      await graph.getState(cfg);

    const firstTurn =
      !state?.values?.messages?.length;

    if (firstTurn && phone) {
      await hydrateUser(cfg, phone);
    }

    // run your existing LangGraph
    await graph.invoke(
      {
        messages: [
          {
            role: 'user',
            content: text,
          },
        ],
      },
      cfg
    );

    const finalState =
      await graph.getState(cfg);

    const messages =
      finalState?.values?.messages ||
      [];

    const reply =
      extractAssistant(messages);

    logger.info('[AgentTool] reply', {
      preview: reply.slice(0, 120),
    });

    return reply ||
      "I'm here to help.";
  } catch (err) {
    logger.error('[AgentTool]', {
      error: err.message,
    });

    return "I'm sorry, something went wrong.";
  }
}

// ─────────────────────────────────────────────
// Optional direct text API
// ─────────────────────────────────────────────

export async function processUserTurn(
  threadId,
  transcript,
  phone
) {
  return runAgentTool({
    threadId,
    phone,
    text: transcript,
  });
}

// ─────────────────────────────────────────────
// Reset call thread
// ─────────────────────────────────────────────

export async function resetThread(
  threadId
) {
  try {
    const cfg = {
      configurable: {
        thread_id: threadId,
      },
    };

    await graph.updateState(cfg, {
      messages: [],
      leadData: {
        name: null,
        email: null,
        date: null,
        time: null,
      },
      userSummary: null,
      nextAgent: 'orchestrator',
    });

    logger.info(
      '[AgentTool] thread reset',
      { threadId }
    );
  } catch (err) {
    logger.warn(
      '[AgentTool] reset failed',
      {
        threadId,
        error: err.message,
      }
    );
  }
}

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────

async function hydrateUser(
  cfg,
  phone
) {
  try {
    const profile =
      await UserProfile.findOne({
        whatsappNumber: phone,
      }).lean();

    if (!profile) return;

    await graph.updateState(cfg, {
      userSummary:
        profile.lastSummary || null,

      leadData: {
        name:
          profile.name || null,
        email:
          profile.email || null,
      },
    });

    logger.info(
      '[AgentTool] hydrated',
      {
        phone,
        name: profile.name,
      }
    );
  } catch (err) {
    logger.warn(
      '[AgentTool] hydrate failed',
      {
        phone,
        error: err.message,
      }
    );
  }
}

function extractAssistant(
  messages
) {
  for (
    let i = messages.length - 1;
    i >= 0;
    i--
  ) {
    const msg = messages[i];

    const role =
      msg.role ??
      msg._getType?.();

    if (
      role === 'assistant' ||
      role === 'ai'
    ) {
      const content =
        typeof msg.content ===
        'string'
          ? msg.content
          : msg.content?.[0]
              ?.text || '';

      if (
        content &&
        content.trim()
      ) {
        return content.trim();
      }
    }
  }

  return '';
}