import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import rateLimit from 'express-rate-limit';
import swaggerUi from 'swagger-ui-express';

import { createAuthenticate } from './middlewares/auth.js';
import { createAvatarUpload } from './middlewares/upload.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { createRoutes } from './routes/index.js';
import { openapi } from './docs/openapi.js';

import { createAuthService } from './services/authService.js';
import { createUserService } from './services/userService.js';
import { createInstrumentService } from './services/instrumentService.js';
import { createLessonService } from './services/lessonService.js';
import { createAvailabilityService } from './services/availabilityService.js';
import { createEnrollmentService } from './services/enrollmentService.js';
import { createProgressService } from './services/progressService.js';
import { createMaterialService } from './services/materialService.js';
import { createDashboardService } from './services/dashboardService.js';
import { createAuditService } from './services/auditService.js';
import { createAuthController } from './controllers/authController.js';
import { createUserController } from './controllers/userController.js';
import { createInstrumentController } from './controllers/instrumentController.js';
import { createLessonController } from './controllers/lessonController.js';
import { createAvailabilityController } from './controllers/availabilityController.js';
import { createEnrollmentController } from './controllers/enrollmentController.js';
import { createProgressController } from './controllers/progressController.js';
import { createMaterialController } from './controllers/materialController.js';
import { createDashboardController } from './controllers/dashboardController.js';
import { createAuditController } from './controllers/auditController.js';

const READY_TIMEOUT_MS = 2000;

/**
 * Monta a aplicação Express.
 * Os repositórios são injetados: em produção vêm do Prisma; nos testes, da memória.
 * `healthCheck` (opcional) verifica o banco no /api/health/ready; `logger` (opcional) é um pino.
 */
export function createApp({ repositories, config, now, healthCheck, logger }) {
  const {
    userRepository,
    instrumentRepository,
    lessonRepository,
    availabilityRepository,
    enrollmentRepository,
    progressRepository,
    auditRepository,
    materialRepository,
    dashboardRepository,
  } = repositories;

  const nodeEnv = config.nodeEnv ?? process.env.NODE_ENV;
  const log =
    logger ??
    pino({
      level: nodeEnv === 'test' ? 'silent' : process.env.LOG_LEVEL || 'info',
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    });

  const audit = createAuditService({ auditRepository, logger: log });
  const authService = createAuthService({
    userRepository,
    jwtSecret: config.jwtSecret,
    jwtExpiresIn: config.jwtExpiresIn,
  });
  const userService = createUserService({ userRepository, uploadDir: config.uploadDir, audit });
  const instrumentService = createInstrumentService({ instrumentRepository });
  const lessonService = createLessonService({
    lessonRepository,
    userRepository,
    instrumentRepository,
    availabilityRepository,
    enrollmentRepository,
    audit,
    now,
    timeZone: config.timeZone,
  });
  const availabilityService = createAvailabilityService({
    availabilityRepository,
    userRepository,
    now,
    timeZone: config.timeZone,
    audit,
  });
  const enrollmentService = createEnrollmentService({
    enrollmentRepository,
    userRepository,
    instrumentRepository,
    audit,
  });
  const progressService = createProgressService({
    progressRepository,
    lessonRepository,
    userRepository,
    enrollmentRepository,
    timeZone: config.timeZone,
  });
  const materialService = createMaterialService({
    materialRepository,
    lessonRepository,
    enrollmentRepository,
    instrumentRepository,
  });
  const dashboardService = createDashboardService({
    dashboardRepository,
    now,
    timeZone: config.timeZone,
  });

  const controllers = {
    auth: createAuthController({ authService }),
    users: createUserController({ userService }),
    instruments: createInstrumentController({ instrumentService }),
    lessons: createLessonController({ lessonService }),
    availability: createAvailabilityController({ availabilityService }),
    enrollments: createEnrollmentController({ enrollmentService }),
    progress: createProgressController({ progressService }),
    materials: createMaterialController({ materialService }),
    dashboard: createDashboardController({ dashboardService }),
    audit: createAuditController({ auditService: audit }),
  };

  const app = express();
  app.disable('x-powered-by');

  // Atrás do proxy da Vercel/Render o IP real vem em X-Forwarded-For.
  app.set('trust proxy', 1);

  // Log estruturado: id da requisição, método, rota (sem query string), status e duração.
  // Cabeçalho Authorization e cookies são removidos do log.
  app.use(
    pinoHttp({
      logger: log,
      genReqId: (req, res) => {
        const given = String(req.headers['x-request-id'] ?? '');
        const id = /^[\w-]{1,64}$/.test(given) ? given : randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
      serializers: {
        req: (req) => ({ id: req.id, method: req.method, url: req.url.split('?')[0] }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
      customLogLevel: (_req, res, err) =>
        err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info',
      autoLogging: { ignore: (req) => req.url.startsWith('/api/health') },
    }),
  );

  // Limites de requisições (desligados nos testes): geral na API e mais rígido no login/cadastro.
  if (nodeEnv !== 'test') {
    const limiterOptions = { standardHeaders: 'draft-7', legacyHeaders: false };
    const authLimiter = rateLimit({
      ...limiterOptions,
      windowMs: 15 * 60 * 1000,
      limit: 20,
      message: { error: 'Muitas tentativas. Tente novamente em alguns minutos.' },
    });
    app.use('/api/auth/login', authLimiter);
    app.use('/api/auth/register', authLimiter);
    app.use(
      '/api',
      rateLimit({
        ...limiterOptions,
        windowMs: 15 * 60 * 1000,
        limit: 600,
        message: { error: 'Limite de requisições excedido. Tente novamente em instantes.' },
      }),
    );
  }

  // CSP compatível com as páginas existentes (scripts/handlers inline, Font Awesome via cdnjs,
  // Google Fonts) e com o Swagger UI. Tudo o mais fica restrito à própria origem.
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://cdnjs.cloudflare.com',
            'https://widget.cloudinary.com',
          ],
          scriptSrcAttr: ["'unsafe-inline'"],
          styleSrc: [
            "'self'",
            "'unsafe-inline'",
            'https://fonts.googleapis.com',
            'https://cdnjs.cloudflare.com',
          ],
          fontSrc: ["'self'", 'data:', 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com'],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          mediaSrc: ["'self'", 'blob:', 'https:'],
          connectSrc: ["'self'"],
          frameSrc: ['https://www.google.com', 'https://widget.cloudinary.com'],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
        },
      },
    }),
  );

  // CORS: em produção, "*" significa apenas mesma origem (front servido pelo próprio domínio).
  // Para liberar outro domínio, liste-o em CORS_ORIGIN (separado por vírgula).
  const corsOptions =
    config.corsOrigin === '*'
      ? { origin: nodeEnv !== 'production' }
      : { origin: config.corsOrigin.split(',').map((o) => o.trim()) };
  app.use(cors(corsOptions));
  app.use(express.json({ limit: '100kb' }));

  // Liveness: o processo responde. Readiness: o banco responde dentro do tempo limite.
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/health/ready', async (_req, res) => {
    try {
      if (healthCheck) {
        let timer;
        const timeout = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('timeout')), READY_TIMEOUT_MS);
        });
        await Promise.race([healthCheck(), timeout]).finally(() => clearTimeout(timer));
      }
      res.json({ status: 'ready' });
    } catch {
      // Nenhum detalhe do banco é exposto ao cliente.
      res.status(503).json({ status: 'unavailable' });
    }
  });

  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi));
  app.use('/uploads', express.static(config.uploadDir));

  app.use(
    '/api',
    createRoutes({
      controllers,
      authenticate: createAuthenticate({ userRepository, jwtSecret: config.jwtSecret }),
      avatarUpload: createAvatarUpload(config.uploadDir),
    }),
  );
  app.use('/api', notFoundHandler);

  // Serve o front-end (HTML/CSS/JS) da raiz do repositório, sem expor o código do back-end.
  if (config.frontendDir && fs.existsSync(config.frontendDir)) {
    app.use(['/backend', '/node_modules', '/.git', '/.github'], notFoundHandler);
    app.use(express.static(config.frontendDir, { dotfiles: 'ignore' }));
  }

  app.use(errorHandler);
  return app;
}
