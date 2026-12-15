-- Novos módulos: disponibilidade, matrículas, acompanhamento pedagógico, auditoria e materiais.
-- Gerado com 'prisma migrate diff' e complementado com constraints manuais (final do arquivo).

-- CreateEnum
CREATE TYPE "EnrollmentStatus" AS ENUM ('ATIVA', 'SUSPENSA', 'ENCERRADA');

-- CreateEnum
CREATE TYPE "MaterialType" AS ENUM ('LINK', 'PARTITURA', 'EXERCICIO', 'REFERENCIA');

-- CreateTable
CREATE TABLE "TeacherAvailability" (
    "id" SERIAL NOT NULL,
    "teacherId" INTEGER NOT NULL,
    "weekday" INTEGER,
    "date" TEXT,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeacherAvailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Enrollment" (
    "id" SERIAL NOT NULL,
    "studentId" INTEGER NOT NULL,
    "teacherId" INTEGER NOT NULL,
    "instrumentId" INTEGER NOT NULL,
    "status" "EnrollmentStatus" NOT NULL DEFAULT 'ATIVA',
    "enrolledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Enrollment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentProgress" (
    "id" SERIAL NOT NULL,
    "lessonId" INTEGER,
    "studentId" INTEGER NOT NULL,
    "teacherId" INTEGER NOT NULL,
    "instrumentId" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "skills" TEXT,
    "difficulties" TEXT,
    "feedback" TEXT,
    "rating" INTEGER,
    "recommendedActivities" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentProgress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" SERIAL NOT NULL,
    "actorId" INTEGER,
    "action" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "resourceId" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Material" (
    "id" SERIAL NOT NULL,
    "title" TEXT NOT NULL,
    "type" "MaterialType" NOT NULL,
    "url" TEXT NOT NULL,
    "description" TEXT,
    "instrumentId" INTEGER,
    "lessonId" INTEGER,
    "authorId" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Material_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TeacherAvailability_teacherId_weekday_idx" ON "TeacherAvailability"("teacherId", "weekday");

-- CreateIndex
CREATE INDEX "TeacherAvailability_teacherId_date_idx" ON "TeacherAvailability"("teacherId", "date");

-- CreateIndex
CREATE INDEX "Enrollment_studentId_idx" ON "Enrollment"("studentId");

-- CreateIndex
CREATE INDEX "Enrollment_teacherId_idx" ON "Enrollment"("teacherId");

-- CreateIndex
CREATE UNIQUE INDEX "StudentProgress_lessonId_key" ON "StudentProgress"("lessonId");

-- CreateIndex
CREATE INDEX "StudentProgress_studentId_createdAt_idx" ON "StudentProgress"("studentId", "createdAt");

-- CreateIndex
CREATE INDEX "StudentProgress_teacherId_idx" ON "StudentProgress"("teacherId");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "Material_instrumentId_idx" ON "Material"("instrumentId");

-- AddForeignKey
ALTER TABLE "TeacherAvailability" ADD CONSTRAINT "TeacherAvailability_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Enrollment" ADD CONSTRAINT "Enrollment_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProgress" ADD CONSTRAINT "StudentProgress_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProgress" ADD CONSTRAINT "StudentProgress_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProgress" ADD CONSTRAINT "StudentProgress_teacherId_fkey" FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProgress" ADD CONSTRAINT "StudentProgress_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_instrumentId_fkey" FOREIGN KEY ("instrumentId") REFERENCES "Instrument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Material" ADD CONSTRAINT "Material_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ===== Constraints complementares (o Prisma não as representa no schema) =====

-- Uma matrícula não encerrada por aluno+professor+instrumento (evita duplicidade indevida,
-- inclusive em requisições simultâneas). Matrículas ENCERRADAS ficam como histórico.
CREATE UNIQUE INDEX "Enrollment_open_unique_key"
  ON "Enrollment" ("studentId", "teacherId", "instrumentId") WHERE "status" <> 'ENCERRADA';

ALTER TABLE "StudentProgress" ADD CONSTRAINT "StudentProgress_rating_range"
  CHECK ("rating" IS NULL OR ("rating" BETWEEN 1 AND 5));

ALTER TABLE "TeacherAvailability" ADD CONSTRAINT "TeacherAvailability_weekday_range"
  CHECK ("weekday" IS NULL OR ("weekday" BETWEEN 0 AND 6));
ALTER TABLE "TeacherAvailability" ADD CONSTRAINT "TeacherAvailability_scope"
  CHECK ("weekday" IS NOT NULL OR "date" IS NOT NULL);
ALTER TABLE "TeacherAvailability" ADD CONSTRAINT "TeacherAvailability_time_order"
  CHECK ("startTime" < "endTime");

-- Compatibilidade: professores já existentes NÃO recebem linhas. Sem disponibilidade
-- cadastrada, o sistema continua usando a grade padrão de horários (08:00–18:00).
