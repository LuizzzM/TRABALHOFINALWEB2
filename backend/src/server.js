import { PrismaClient } from '@prisma/client';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createUserRepository } from './repositories/userRepository.js';
import { createInstrumentRepository } from './repositories/instrumentRepository.js';
import { createLessonRepository } from './repositories/lessonRepository.js';
import { createAvailabilityRepository } from './repositories/availabilityRepository.js';
import { createEnrollmentRepository } from './repositories/enrollmentRepository.js';
import { createProgressRepository } from './repositories/progressRepository.js';
import { createAuditRepository } from './repositories/auditRepository.js';
import { createMaterialRepository } from './repositories/materialRepository.js';
import { createDashboardRepository } from './repositories/dashboardRepository.js';

const prisma = new PrismaClient();

const app = createApp({
  config: env,
  repositories: {
    userRepository: createUserRepository(prisma),
    instrumentRepository: createInstrumentRepository(prisma),
    lessonRepository: createLessonRepository(prisma),
    availabilityRepository: createAvailabilityRepository(prisma),
    enrollmentRepository: createEnrollmentRepository(prisma),
    progressRepository: createProgressRepository(prisma),
    auditRepository: createAuditRepository(prisma),
    materialRepository: createMaterialRepository(prisma),
    dashboardRepository: createDashboardRepository(prisma),
  },
  healthCheck: () => prisma.$queryRaw`SELECT 1`,
});

// A Vercel usa o app exportado como função serverless.
export default app;

// Localmente (e em hosts como Render) sobe o servidor normalmente.
if (!process.env.VERCEL) {
  const server = app.listen(env.port, () => {
    console.log(`Tom Music rodando em http://localhost:${env.port}  (docs: /api/docs)`);
  });

  const shutdown = async () => {
    server.close();
    await prisma.$disconnect();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
