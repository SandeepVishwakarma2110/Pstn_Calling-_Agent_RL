# Pstn_Calling-_Agent_RL
PSTN Calling  , openai realtime and langgraph agent

Full-duplex voice AI — Twilio PSTN → multi-agent LangGraph pipeline → spoken response.

```
Caller ─── PSTN ─── Twilio
                        │  POST /calls/incoming → TwiML <Connect><Stream>
                        ▼
               WebSocket /media-stream
                        │  mulaw 8kHz audio frames
                        ▼
               CallSession (per call)
                        │
               ┌────────▼────────┐
               │  Energy VAD     │  detects speech start/end
               └────────┬────────┘
                        │ raw mulaw buffer
               ┌────────▼────────┐
               │  Whisper STT    │  mulaw → WAV → transcript
               └────────┬────────┘
                        │ text
               ┌────────▼────────┐
               │  LangGraph      │  Orchestrator → Rahul / Priya / Ansh
               │  Agents         │  Tools: calendar, email
               └────────┬────────┘
                        │ response text
               ┌────────▼────────┐
               │  OpenAI TTS     │  text → PCM 24kHz → mulaw 8kHz
               └────────┬────────┘
                        │ 20ms mulaw frames
                   Twilio caller
```

---

## Quick start

```bash
npm install
cp .env.example .env    # fill in keys
ngrok http 3000         # copy URL → PUBLIC_BASE_URL
npm run dev
```

Set Twilio phone number webhook: `POST https://<ngrok>.ngrok.io/calls/incoming`

---

## Project structure

```
src/
├── index.js                    # HTTP + WS server bootstrap
├── app.js                      # Express app
├── config/index.js             # Env config
│
├── agents/
│   ├── orchestrator.js         # Routes to Rahul / Priya / Ansh
│   ├── companyAgents.js        # Rahul (front desk), Priya (products), Ansh (booking)
│   └── state.js                # LangGraph AgentState
│
├── graph/
│   └── index.js                # LangGraph workflow + MemorySaver
│
├── services/
│   ├── callSession.js          # Per-call orchestrator: VAD → STT → Agent → TTS
│   ├── speechService.js        # Whisper STT + OpenAI TTS
│   └── agentService.js         # LangGraph wrapper + DB profile hydration
│
├── tools/
│   ├── calendar.js             # check_availability + book_appointment stubs
│   └── email.js                # send_meeting_email (nodemailer)
│
├── constants/
│   └── prompts.js              # Rahul / Priya / Ansh persona prompts
│
├── models/
│   ├── UserProfile.js          # Mongoose: long-term caller memory
│   └── Log.js                  # Mongoose: session transcripts
│
├── utils/
│   ├── audioUtils.js           # mulaw↔PCM↔WAV, resampling (no ffmpeg)
│   ├── sessionManager.js       # In-memory call session map
│   ├── cleanup.js              # 10-min silence → DB sync + RAM wipe
│   ├── db.js                   # MongoDB connection with retry
│   └── logger.js               # Winston logger
│
├── websocket/
│   └── mediaStreamHandler.js   # WS connection → CallSession binding
│
├── middleware/
│   ├── twilioAuth.js           # HMAC signature validation
│   └── errorHandler.js
│
├── routes/callRoutes.js
└── controllers/callController.js
```

---

## Agents

| Agent | Trigger | Capability |
|-------|---------|------------|
| **Rahul** | Greetings, general questions | Welcomes returning callers by name using DB summary |
| **Priya** | Products / services / medical | Explains offerings; uses Progressive Disclosure |
| **Ansh**  | Booking / dates / times | Checks calendar, collects name+email, books, sends confirmation email |

---

## Environment variables

| Variable | Required | Description |
|----------|----------|-------------|
| `PUBLIC_BASE_URL` | ✅ | Public HTTPS URL (ngrok in dev) |
| `TWILIO_ACCOUNT_SID` | ✅ | Twilio console |
| `TWILIO_AUTH_TOKEN` | ✅ | Twilio console |
| `TWILIO_PHONE_NUMBER` | ✅ | Your Twilio number |
| `OPENAI_API_KEY` | ✅ | OpenAI key (used for Whisper, TTS, and agents) |
| `MONGODB_URI` | No | Omit to run without persistence |
| `OPENAI_VOICE` | No | TTS voice (default: alloy) |
| `TTS_MODEL` | No | tts-1 or tts-1-hd (default: tts-1) |
| `WHISPER_LANG` | No | Language hint for Whisper (default: auto) |
| `EMAIL_USER` | No | Gmail / SMTP user for booking emails |
| `EMAIL_PASS` | No | App password |
| `SILENCE_TIMEOUT_MS` | No | VAD end-of-utterance silence window (default: 500ms) |
| `SKIP_TWILIO_AUTH` | No | Set `true` to bypass signature check in dev |

---

## Customising agents

Edit `src/constants/prompts.js` to change each agent's persona and instructions.
Edit `src/tools/calendar.js` to connect a real calendar API (Google Calendar, Cal.com, etc.).


// {
//   "name": "twilio-voice-llm",
//   "version": "2.0.0",
//   "description": "Twilio voice + Whisper STT + LangGraph Agents (Rahul/Priya/Ansh) + OpenAI TTS",
//   "type": "module",
//   "main": "src/index.js",
//   "scripts": {
//     "start": "node src/index.js",
//     "dev": "node --watch src/index.js"
//   },
//   "dependencies": {
//     "@langchain/core": "^0.3.0",
//     "@langchain/langgraph": "^0.2.0",
//     "@langchain/openai": "^0.3.0",
//     "chrono-node": "^2.9.0",
//     "dotenv": "^16.4.5",
//     "express": "^4.19.2",
//     "googleapis": "^171.4.0",
//     "helmet": "^7.1.0",
//     "mongoose": "^8.4.0",
//     "morgan": "^1.10.0",
//     "nodemailer": "^6.10.1",
//     "openai": "^4.47.0",
//     "twilio": "^5.2.0",
//     "uuid": "^9.0.1",
//     "winston": "^3.13.0",
//     "ws": "^8.17.0",
//     "zod": "^3.23.0"
//   },
//   "engines": {
//     "node": ">=20"
//   }
// }


next updrades 

1. Add Redis queue for concurrency
2. Reduce latency to near real-time
3. IP allowlisting (extra security)
4. Add rate limiting for abuse protection
5. Add call recording + logging pipeline


https://index.docker.io

docker build -t xverse-calling-agent:0.0.2 .

docker run -p 80:80 --env-file .env xverse-calling-agent:0.0.2

docker tag xverse-calling-agent:0.0.2 sandeepvishwakarma2110/xverse-calling-agent:second

docker push sandeepvishwakarma2110/xverse-calling-agent:second