// // src/config/index.js
// import 'dotenv/config';

// const required = (key) => {
//   const val = process.env[key];
//   if (!val) throw new Error(`Missing required env var: ${key}`);
//   return val;
// };

// const config = {
//   port:          parseInt(process.env.PORT || '3000', 10),
//   publicBaseUrl: required('PUBLIC_BASE_URL'),

//   twilio: {
//     accountSid:  required('TWILIO_ACCOUNT_SID'),
//     authToken:   required('TWILIO_AUTH_TOKEN'),
//     phoneNumber: required('TWILIO_PHONE_NUMBER'),
//   },

//   openai: {
//     apiKey:   required('OPENAI_API_KEY'),
//     voice:    process.env.OPENAI_VOICE || 'alloy',
//     ttsModel: process.env.TTS_MODEL    || 'tts-1',
//     language: process.env.WHISPER_LANG || '',   // '' = auto-detect
//   },

//   db: {
//     uri: process.env.MONGODB_URI || '',
//   },

//   call: {
//     silenceTimeoutMs: parseInt(process.env.SILENCE_TIMEOUT_MS || '500', 10),
//   },
// };

// export default config;


import 'dotenv/config';

const required = (key) => {
  const val = process.env[key];
  if (!val) throw new Error(`Missing env var: ${key}`);
  return val;
};

const config = {
  port: parseInt(process.env.PORT || '3000', 10),

  publicBaseUrl: required('PUBLIC_BASE_URL'),

  twilio: {
    accountSid: required('TWILIO_ACCOUNT_SID'),
    authToken: required('TWILIO_AUTH_TOKEN'),
    phoneNumber: required('TWILIO_PHONE_NUMBER'),
  },

  openai: {
    apiKey: required('OPENAI_API_KEY'),
    realtimeModel:
      process.env.OPENAI_REALTIME_MODEL ||
      'gpt-4o-realtime-preview',
    voice:
      process.env.OPENAI_REALTIME_VOICE ||
      'alloy',
  },


  call: {
    interruptEnabled:
      (process.env.CALL_INTERRUPT_ENABLED || 'true') === 'true',
  },

  db: {
    uri: process.env.MONGODB_URI || '',
  },
};

export default config;