import { ChatOpenAI } from '@langchain/openai';
import { checkAvailabilityTool, bookAppointmentTool } from '../tools/calendar.js';
import { sendMeetingEmailTool } from '../tools/email.js';
import { RAHUL_PERSONA, PRIYA_PERSONA, ANSH_PERSONA } from '../constants/prompts.js';
import logger from '../utils/logger.js';

const llm            = new ChatOpenAI({ model: 'gpt-4o-mini', temperature: 0 });
const modelWithTools = llm.bindTools([sendMeetingEmailTool, checkAvailabilityTool, bookAppointmentTool]);

// ─────────────────────────────────────────────────────────────────────────────
// RAHUL — Front Desk / Greeter
// ─────────────────────────────────────────────────────────────────────────────

export const rahulNode = async (state) => {
  const { userSummary, leadData, messages } = state;

  logger.debug('[Rahul] Invoked', { isReturning: !!leadData.name });

  try {
    if (leadData.name) {
      const returningPrompt = `
${RAHUL_PERSONA}
CONTEXT: Returning user.
User Name: ${leadData.name}
Last Discussion Summary: ${userSummary || 'No previous summary.'}
INSTRUCTION: Greet them warmly by name and acknowledge you remember them. Keep it brief — this is a voice call.
`;
      const res = await llm.invoke([
        { role: 'system', content: returningPrompt },
        ...messages,
      ]);
      logger.info('[Rahul] Response (returning user)', { preview: res.content?.slice(0, 60) });
      return { messages: [res] };
    }

    const newcomerPrompt = `
${RAHUL_PERSONA}
CONTEXT: Brand new user on a voice call.
Use the standard welcome line. Be brief and warm. Do NOT ask for their name yet.
`;
    const res = await llm.invoke([
      { role: 'system', content: newcomerPrompt },
      ...messages,
    ]);
    logger.info('[Rahul] Response (new user)', { preview: res.content?.slice(0, 60) });
    return { messages: [res] };
  } catch (err) {
    logger.error('[Rahul] Error', { error: err.message });
    return { messages: [{ role: 'assistant', content: 'Hello! How can I help you today?' }] };
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// PRIYA — Products & Services
// ─────────────────────────────────────────────────────────────────────────────

export const priyaNode = async (state) => {
  const { leadData, messages } = state;

  logger.debug('[Priya] Invoked', { knownName: leadData.name });

  const contextHeader = leadData.name
    ? `You are talking to ${leadData.name}. Keep answers brief for a voice call.`
    : 'User name unknown. Keep answers brief for a voice call.';

  try {
    const res = await llm.invoke([
      { role: 'system', content: PRIYA_PERSONA },
      { role: 'system', content: contextHeader },
      ...messages,
    ]);
    logger.info('[Priya] Response', { preview: res.content?.slice(0, 60) });
    return { messages: [res] };
  } catch (err) {
    logger.error('[Priya] Error', { error: err.message });
    return { messages: [{ role: 'assistant', content: 'Let me tell you about our services.' }] };
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// ANSH — Booking & Appointments
// ─────────────────────────────────────────────────────────────────────────────

export const anshNode = async (state) => {
  const { leadData, messages } = state;
  const { name, email, date, time } = leadData;
  const lastMessage = messages[messages.length - 1];

  const today = new Date().toLocaleDateString('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric', month: 'long', day: 'numeric',
  });
  const SYSTEM_DATE = `Today is ${today}. You are a 2026 booking assistant. Keep answers brief for a voice call.`;

  logger.debug('[Ansh] Invoked', { name, email, date, time });

  try {
    // 1. Time mentioned → check availability first
    const userMentionedTime = /\d{1,2}(:| )?(\d{2})?\s*(AM|PM|am|pm)/i.test(lastMessage.content ?? '');

    if (date && userMentionedTime && lastMessage.role === 'user') {
      logger.info('[Ansh] Time detected — checking availability', { date });
      const res = await modelWithTools.invoke([
        { role: 'system', content: SYSTEM_DATE },
        {
          role: 'system',
          content: `User wants: ${lastMessage.content}. Call check_availability for ${date} NOW. Do not respond with text until the tool returns.`,
        },
        ...messages,
      ]);
      return { messages: [res] };
    }

    // 2. Missing name or email → ask for it
    if (!name || !email) {
      const missing = !name ? 'full name' : 'email address';
      logger.info('[Ansh] Collecting data', { missing });
      const res = await llm.invoke([
        { role: 'system', content: SYSTEM_DATE },
        { role: 'system', content: `Ask for the user's ${missing} briefly.` },
        ...messages,
      ]);
      return { messages: [res] };
    }

    // 3. All data present → book
    logger.info('[Ansh] All data ready — booking', { name, email, date, time });
    const res = await modelWithTools.invoke([
      { role: 'system', content: SYSTEM_DATE },
      { role: 'system', content: ANSH_PERSONA },
      { role: 'system', content: 'All required info is available. Call book_appointment now.' },
      ...messages,
    ]);
    return { messages: [res] };
  } catch (err) {
    logger.error('[Ansh] Error', { error: err.message });
    return { messages: [{ role: 'assistant', content: 'I had trouble accessing the calendar. Could you repeat that?' }] };
  }
};