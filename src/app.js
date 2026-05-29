import express    from 'express';
import helmet     from 'helmet';
import morgan     from 'morgan';
import callRoutes from './routes/callRoutes.js';
import { errorHandler } from './middleware/errorHandler.js';
import logger     from './utils/logger.js';
import { isDBReady } from './utils/db.js';

const app = express();

app.use(helmet());
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(morgan('combined', { stream: { write: (m) => logger.http(m.trim()) } }));

app.use('/calls', callRoutes);

app.get('/health', (_req, res) => res.json({
  status: 'ok',
  message: "Xverse calling agent server version second is live!",
  db: isDBReady() ? 'connected' : 'connecting',
  ts: new Date().toISOString(),
}));

app.use(errorHandler);

export default app;