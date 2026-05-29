// /**
//  * callController.js
//  * Handles Twilio's initial webhook and returns TwiML that opens the media stream.
//  */
// import VoiceResponse from 'twilio/lib/twiml/VoiceResponse.js';
// import config        from '../config/index.js';
// import logger        from '../utils/logger.js';

// export const handleIncoming = (req, res) => {
//   const { CallSid, From, To } = req.body;
//   logger.info('[Call] Incoming call', { CallSid, From, To });

//   const twiml   = new VoiceResponse();
//   twiml.pause({ length: 1 }); // brief pause so caller doesn't hear dead air

//   const connect = twiml.connect();
//   const wsUrl   = config.publicBaseUrl
//     .replace(/^http/, 'ws')
//     .replace(/\/$/, '') + '/media-stream';

//   const stream = connect.stream({ url: wsUrl });
//   stream.parameter({ name: 'callSid', value: CallSid });
//   stream.parameter({ name: 'from',    value: From });
//   stream.parameter({ name: 'to',      value: To });

//   res.type('text/xml');
//   res.send(twiml.toString());
// };

// export const handleStatus = (req, res) => {
//   const { CallSid, CallStatus } = req.body;
//   logger.info('[Call] Status update', { CallSid, CallStatus });
//   res.sendStatus(204);
// };


//  **************************************************************************************************************************
//  callController.js   
// realtime 
import VoiceResponse from 'twilio/lib/twiml/VoiceResponse.js';
import config from '../config/index.js';
import logger from '../utils/logger.js';

export const handleIncoming = (req, res) => {
  const { CallSid, From, To } = req.body;

  logger.info('[Call] Incoming call', {
    CallSid,
    From,
    To,
  });

  const twiml = new VoiceResponse();

  const connect = twiml.connect();

  const wsUrl =
    config.publicBaseUrl
      .replace(/^http/, 'ws')
      .replace(/\/$/, '') +
    '/media-stream';

  const stream = connect.stream({
    url: wsUrl,
  });

  stream.parameter({
    name: 'callSid',
    value: CallSid,
  });

  stream.parameter({
    name: 'from',
    value: From,
  });

  stream.parameter({
    name: 'to',
    value: To,
  });

  res.type('text/xml');
  res.send(twiml.toString());
};

export const handleStatus = (req, res) => {
  logger.info('[Call] Status', req.body);
  res.sendStatus(204);
};