-- Novo estado: aluno ausente (FALTA). Em migration separada porque um valor de enum
-- recém-criado não pode ser usado na mesma transação.
ALTER TYPE "LessonStatus" ADD VALUE IF NOT EXISTS 'FALTA';
