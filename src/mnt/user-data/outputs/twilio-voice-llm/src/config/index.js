import 'dotenv/config';

const required = (key) => {
  const val = process.env[key];
  if (!val) throw new Error(`Missing required env var: ${key}`);
  return val;
};

const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  publicBaseUrl: required('PUBLIC_BASE_URL'),          // e.g. https://yourngrok.ngrok.io

  twilio: {
    accountSid: required('TWILIO_ACCOUNT_SID'),
    authToken: required('TWILIO_AUTH_TOKEN'),
    phoneNumber: required('TWILIO_PHONE_NUMBER'),
  },

  openai: {
    apiKey: required('OPENAI_API_KEY'),
    model: process.env.OPENAI_MODEL || 'gpt-4o-realtime-preview-2024-10-01',
    voice: process.env.OPENAI_VOICE || 'alloy',
    systemPrompt: process.env.SYSTEM_PROMPT ||
      'You are a helpful, friendly AI assistant handling an inbound phone call. ' +
      'Be concise. Respond naturally in spoken English. ' +
      'Never read out URLs, markdown, or code.',
  },

  call: {
    silenceTimeoutMs: parseInt(process.env.SILENCE_TIMEOUT_MS || '300', 10),
    maxTurnTokens: parseInt(process.env.MAX_TURN_TOKENS || '200', 10),
  },
};

export default config;
