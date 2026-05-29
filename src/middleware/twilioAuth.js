import twilio from 'twilio';
import config from '../config/index.js';
import logger from '../utils/logger.js';

/**
 * Validates that incoming requests genuinely come from Twilio.
 * Skip in development with SKIP_TWILIO_AUTH=true.
 */
export const validateTwilioSignature = (req, res, next) => {
  if (process.env.SKIP_TWILIO_AUTH === 'true') {
    logger.warn('Twilio signature validation is DISABLED');
    return next();
  }

  const signature = req.headers['x-twilio-signature'];
  const url = `${config.publicBaseUrl}${req.originalUrl}`;
  const params = req.body;

  const isValid = twilio.validateRequest(
    config.twilio.authToken,
    signature,
    url,
    params,
  );

  if (!isValid) {
    logger.warn('Invalid Twilio signature', { url, signature });
    return res.status(403).json({ error: 'Forbidden' });
  }

  next();
};