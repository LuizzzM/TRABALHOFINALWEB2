-- 1) Pré-verificação: não apaga nem altera dados antigos. Se já existirem aulas AGENDADAS
--    em conflito, a migration é interrompida com a contagem, para o responsável resolver.
DO $$
DECLARE
  conflitos_prof integer;
  conflitos_aluno integer;
BEGIN
  SELECT COUNT(*) INTO conflitos_prof FROM (
    SELECT 1 FROM "Lesson" WHERE "status" = 'AGENDADA'
    GROUP BY "teacherId", "date", "time" HAVING COUNT(*) > 1
  ) t;
  SELECT COUNT(*) INTO conflitos_aluno FROM (
    SELECT 1 FROM "Lesson" WHERE "status" = 'AGENDADA'
    GROUP BY "studentId", "date", "time" HAVING COUNT(*) > 1
  ) t;
  IF conflitos_prof > 0 OR conflitos_aluno > 0 THEN
    RAISE EXCEPTION 'Existem aulas AGENDADAS em conflito (professor: %, aluno: %). Resolva-as manualmente antes de aplicar esta migration.',
      conflitos_prof, conflitos_aluno;
  END IF;
END $$;

-- 2) Integridade no banco: protege contra requisições simultâneas (condição de corrida).
CREATE UNIQUE INDEX "Lesson_teacher_slot_agendada_key"
  ON "Lesson" ("teacherId", "date", "time") WHERE "status" = 'AGENDADA';
CREATE UNIQUE INDEX "Lesson_student_slot_agendada_key"
  ON "Lesson" ("studentId", "date", "time") WHERE "status" = 'AGENDADA';

-- 3) Exclusão lógica de usuários.
ALTER TABLE "User" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;

-- 4) Histórico preservado: excluir usuário com aulas deixa de apagar as aulas em cascata.
ALTER TABLE "Lesson" DROP CONSTRAINT "Lesson_studentId_fkey";
ALTER TABLE "Lesson" DROP CONSTRAINT "Lesson_teacherId_fkey";
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_studentId_fkey"
  FOREIGN KEY ("studentId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Lesson" ADD CONSTRAINT "Lesson_teacherId_fkey"
  FOREIGN KEY ("teacherId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
