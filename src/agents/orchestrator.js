// src/agents/orchestrator.js
// working v4 latency 1s - 4s
// import { ChatOpenAI } from '@langchain/openai';
// import { z } from 'zod';
// import logger from '../utils/logger.js';

// const llm = new ChatOpenAI({ model: 'gpt-4o', temperature: 0 });

// const classificationSchema = z.object({
//   next_step: z.enum(['rahul', 'priya', 'ansh'])
//     .describe('rahul: greetings/info, priya: products/services, ansh: meetings/booking.'),
//   extracted_name: z.string().nullable()
//     .describe("User's full name if provided in the CURRENT message."),
//   extracted_email: z.string().email().nullable()
//     .describe("User's email address if provided in the CURRENT message."),
//   extracted_date: z.string().nullable()
//     .describe("Meeting date if mentioned (e.g. 'tomorrow', 'Monday', 'Jan 5')."),
//   extracted_time: z.string().nullable()
//     .describe("Meeting time if mentioned (e.g. '3pm', '15:00')."),
// });

// const structuredLlm = llm.withStructuredOutput(classificationSchema);

// /**
//  * Orchestrator Node
//  * Routes to the correct agent and extracts any lead data from the user message.
//  */
// export const orchestratorNode = async (state) => {
//   const { messages, userSummary, leadData } = state;
//   const lastUserMsg = messages[messages.length - 1]?.content ?? '';
//   const lastBotMsg  = messages.length > 1
//     ? (messages[messages.length - 2]?.content ?? '').toLowerCase()
//     : '';

//   logger.debug('[Orchestrator] Routing', {
//     lastUserMsg: lastUserMsg.slice(0, 80),
//     knownName:   leadData.name,
//     knownEmail:  leadData.email,
//   });

//   const prompt = `
// You are the routing brain for a voice AI assistant.
// Decide which agent handles the next turn: rahul, priya, or ansh.

// LONG-TERM MEMORY:
// - User Name:  ${leadData.name  || 'Unknown'}
// - User Email: ${leadData.email || 'Unknown'}
// - User Date:  ${leadData.date  || 'Unknown'}
// - Previous Summary: ${userSummary || 'New session.'}

// CURRENT INTERACTION:
// - Last Bot Message:  "${lastBotMsg}"
// - Current User Message: "${lastUserMsg}"

// ROUTING RULES (strict priority):
// 1. If message contains booking/meeting/appointment/schedule/calendar OR a date/time → "ansh"
// 2. If user says yes/confirm/book AND bot asked about meeting → "ansh"
// 3. If message contains product/service/medical/business/consultation → "priya"
// 4. If user says yes/sure AND bot asked about products → "priya"
// 5. Fallback → "rahul"

// Only extract name/email/date/time if the user explicitly stated NEW info right now.
// `;

//   try {
//     const result = await structuredLlm.invoke(prompt);

//     logger.info('[Orchestrator] Decision', {
//       next:          result.next_step,
//       extractedName: result.extracted_name,
//       extractedDate: result.extracted_date,
//     });

//     return {
//       nextAgent: result.next_step,
//       leadData: {
//         ...(result.extracted_name  && { name:  result.extracted_name }),
//         ...(result.extracted_email && { email: result.extracted_email }),
//         ...(result.extracted_date  && { date:  result.extracted_date }),
//         ...(result.extracted_time  && { time:  result.extracted_time }),
//       },
//     };
//   } catch (err) {
//     logger.error('[Orchestrator] Routing failed, defaulting to rahul', { error: err.message });
//     return { nextAgent: 'rahul', leadData: {} };
//   }
// };

//*************************************************************************************************** */


/**
 * orchestrator.js
 *
 * Routes user input to the correct agent.
 *
 * FIXES vs previous version:
 *   1. Uses gpt-4o-mini (not gpt-4o) → routing adds ~300ms not ~1500ms
 *   2. extracted_email is z.string().nullable() NOT z.string().email()
 *      The strict .email() validator was throwing on partial/spoken emails
 *      like "svifsx7" → routing defaulted to rahul → booking broke
 *   3. Prompt tightened to avoid verbose model preamble that delays first token
 */

import { ChatOpenAI } from '@langchain/openai';
import { z }          from 'zod';
import logger         from '../utils/logger.js';

// Use mini for routing — much faster, routing doesn't need GPT-4o capability
const llm = new ChatOpenAI({ model: 'gpt-4o-mini', temperature: 0 });

const schema = z.object({
  next_step: z.enum(['rahul', 'priya', 'ansh'])
    .describe('rahul=greetings/info, priya=products/services, ansh=meetings/booking'),

  extracted_name: z.string().nullable()
    .describe("Full name if user stated it in THIS message. Null otherwise."),

  // IMPORTANT: plain string, not z.string().email()
  // The email validator breaks on partial/spoken emails and Zod throws,
  // causing routing to fail and default to rahul even during booking.
  extracted_email: z.string().nullable()
    .describe("Email if user stated it in THIS message (raw text, any format). Null otherwise."),

  extracted_date: z.string().nullable()
    .describe("Date if mentioned (tomorrow, Monday, April 22). Null otherwise."),

  extracted_time: z.string().nullable()
    .describe("Time if mentioned (3pm, 4:30, afternoon). Null otherwise."),
});

const structuredLlm = llm.withStructuredOutput(schema);

export const orchestratorNode = async (state) => {
  const { messages, userSummary, leadData } = state;
  const lastUser = messages[messages.length - 1]?.content ?? '';
  const lastBot  = messages.length > 1
    ? (messages[messages.length - 2]?.content ?? '').slice(0, 120).toLowerCase()
    : '';

  logger.debug('[Orchestrator] Routing', {
    lastUser: lastUser.slice(0, 80),
    name:     leadData.name,
    email:    leadData.email,
  });

  // Concise prompt — less tokens = faster first token from mini
  const prompt = `
Route to: rahul (greetings/general), priya (products/services), ansh (booking/appointments/dates/times).

Known: name=${leadData.name||'?'}, email=${leadData.email||'?'}, date=${leadData.date||'?'}
Last bot said: "${lastBot}"
User now says: "${lastUser}"

RULES (strict priority):
1. Any date OR time mentioned → ansh
2. book/meeting/appointment/schedule/calendar → ansh
3. User confirms/says yes AND bot asked about booking → ansh
4. product/service/medical/business/consultation → priya
5. User confirms AND bot asked about products → priya
6. Everything else → rahul

Extract ONLY new info the user stated right now. Return null for anything not mentioned.
`.trim();

  try {
    const result = await structuredLlm.invoke(prompt);

    logger.info('[Orchestrator] Decision', {
      next:  result.next_step,
      name:  result.extracted_name,
      email: result.extracted_email,
      date:  result.extracted_date,
      time:  result.extracted_time,
    });

    return {
      nextAgent: result.next_step,
      leadData: {
        ...(result.extracted_name  && { name:  result.extracted_name }),
        ...(result.extracted_email && { email: result.extracted_email }),
        ...(result.extracted_date  && { date:  result.extracted_date }),
        ...(result.extracted_time  && { time:  result.extracted_time }),
      },
    };
  } catch (err) {
    logger.error('[Orchestrator] Routing failed → rahul', { error: err.message });
    return { nextAgent: 'rahul', leadData: {} };
  }
};