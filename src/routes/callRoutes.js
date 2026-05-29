//src/routes/callRoutes.js
import { Router }                      from 'express';
import { handleIncoming, handleStatus } from '../controllers/callController.js';
import { validateTwilioSignature }      from '../middleware/twilioAuth.js';

const router = Router();

router.post('/incoming', validateTwilioSignature, handleIncoming);
router.post('/status',   validateTwilioSignature, handleStatus);

export default router;