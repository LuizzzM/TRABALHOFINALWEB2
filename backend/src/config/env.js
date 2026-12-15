import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

// Raiz do repositório (este arquivo fica em backend/src/config/).
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
// Lê .env da raiz e, se existir, de backend/.env (o primeiro valor definido prevalece).
dotenv.config({ path: [path.join(root, '.env'), path.join(root, 'backend', '.env')] });

const nodeEnv = process.env.NODE_ENV || 'development';
const onVercel = Boolean(process.env.VERCEL);

if (nodeEnv === 'production') {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET é obrigatório em produção.');
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL é obrigatório em produção.');
  if (process.env.JWT_SECRET.length < 32) {
    console.warn('Aviso: JWT_SECRET com menos de 32 caracteres. Gere um segredo mais forte.');
  }
}

const timeZone = process.env.SCHOOL_TIMEZONE || 'America/Sao_Paulo';
try {
  new Intl.DateTimeFormat('en-CA', { timeZone });
} catch {
  throw new Error(`SCHOOL_TIMEZONE inválido: ${timeZone}`);
}

export const env = {
  nodeEnv,
  port: Number(process.env.PORT) || 3000,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-apenas-para-desenvolvimento',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1d',
  // Na Vercel só /tmp é gravável. Localmente usa backend/uploads.
  uploadDir:
    process.env.UPLOAD_DIR || (onVercel ? '/tmp/uploads' : path.join(root, 'backend', 'uploads')),
  // Fuso da escola: define o que é "passado" ao agendar (formato YYYY-MM-DD / HH:MM).
  timeZone,
  corsOrigin: process.env.CORS_ORIGIN || '*',
  // Na Vercel os arquivos estáticos são servidos pela CDN, não pelo Express.
  frontendDir: onVercel ? null : process.env.FRONTEND_DIR || path.join(root, 'public'),
};
