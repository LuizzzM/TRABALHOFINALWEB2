import { Router } from 'express';
import { authorize, selfOrAdmin } from '../middlewares/auth.js';
import { validate } from '../middlewares/validate.js';
import * as s from '../validators/schemas.js';

export function createRoutes({ controllers, authenticate, avatarUpload }) {
  const {
    auth,
    users,
    instruments,
    lessons,
    availability,
    enrollments,
    progress,
    materials,
    dashboard,
    audit,
  } = controllers;
  const router = Router();

  // ----- Autenticação -----
  router.post('/auth/register', validate({ body: s.registerBody }), auth.register);
  router.post('/auth/login', validate({ body: s.loginBody }), auth.login);
  router.get('/auth/me', authenticate, auth.me);

  // ----- Usuários -----
  router.get('/users/teachers', authenticate, users.teachers);
  router.get(
    '/users',
    authenticate,
    authorize('ADMIN', 'PROFESSOR'),
    validate({ query: s.listUsersQueryPaged }),
    users.list,
  );
  router.post(
    '/users',
    authenticate,
    authorize('ADMIN'),
    validate({ body: s.createUserBody }),
    users.create,
  );
  router.get('/users/:id', authenticate, validate({ params: s.idParams }), users.get);
  router.patch(
    '/users/:id',
    authenticate,
    validate({ params: s.idParams, body: s.updateUserBody }),
    users.update,
  );
  router.delete(
    '/users/:id',
    authenticate,
    authorize('ADMIN'),
    validate({ params: s.idParams }),
    users.remove,
  );
  router.post(
    '/users/:id/avatar',
    authenticate,
    validate({ params: s.idParams }),
    selfOrAdmin, // checa a permissão ANTES de gravar o arquivo em disco
    avatarUpload,
    users.avatar,
  );

  // ----- Instrumentos -----
  router.get('/instruments', validate({ query: s.listInstrumentsQuery }), instruments.list);
  router.get('/instruments/:id', validate({ params: s.idParams }), instruments.get);
  router.post(
    '/instruments',
    authenticate,
    authorize('ADMIN'),
    validate({ body: s.instrumentBody }),
    instruments.create,
  );
  router.patch(
    '/instruments/:id',
    authenticate,
    authorize('ADMIN'),
    validate({ params: s.idParams, body: s.instrumentUpdateBody }),
    instruments.update,
  );
  router.delete(
    '/instruments/:id',
    authenticate,
    authorize('ADMIN'),
    validate({ params: s.idParams }),
    instruments.remove,
  );

  // ----- Aulas -----
  router.get(
    '/lessons/availability',
    authenticate,
    validate({ query: s.availabilityQuery }),
    lessons.availability,
  );
  router.get('/lessons', authenticate, validate({ query: s.lessonListQueryPaged }), lessons.list);
  router.post('/lessons', authenticate, validate({ body: s.lessonCreateBody }), lessons.create);
  router.get('/lessons/:id', authenticate, validate({ params: s.idParams }), lessons.get);
  router.patch(
    '/lessons/:id',
    authenticate,
    validate({ params: s.idParams, body: s.lessonUpdateBody }),
    lessons.update,
  );
  router.delete(
    '/lessons/:id',
    authenticate,
    authorize('ADMIN'),
    validate({ params: s.idParams }),
    lessons.remove,
  );

  // ----- Disponibilidade dos professores -----
  router.get(
    '/availability',
    authenticate,
    authorize('ADMIN', 'PROFESSOR'),
    validate({ query: s.availabilityListQuery }),
    availability.list,
  );
  router.post(
    '/availability',
    authenticate,
    authorize('ADMIN', 'PROFESSOR'),
    validate({ body: s.availabilityBody }),
    availability.create,
  );
  router.patch(
    '/availability/:id',
    authenticate,
    authorize('ADMIN', 'PROFESSOR'),
    validate({ params: s.idParams, body: s.availabilityUpdateBody }),
    availability.update,
  );
  router.delete(
    '/availability/:id',
    authenticate,
    authorize('ADMIN', 'PROFESSOR'),
    validate({ params: s.idParams }),
    availability.remove,
  );

  // ----- Matrículas -----
  router.get(
    '/enrollments',
    authenticate,
    validate({ query: s.enrollmentListQuery }),
    enrollments.list,
  );
  router.post(
    '/enrollments',
    authenticate,
    authorize('ADMIN'),
    validate({ body: s.enrollmentCreateBody }),
    enrollments.create,
  );
  router.get('/enrollments/:id', authenticate, validate({ params: s.idParams }), enrollments.get);
  router.patch(
    '/enrollments/:id',
    authenticate,
    authorize('ADMIN'),
    validate({ params: s.idParams, body: s.enrollmentUpdateBody }),
    enrollments.update,
  );

  // ----- Acompanhamento pedagógico -----
  router.get('/progress', authenticate, validate({ query: s.progressListQuery }), progress.list);
  router.post(
    '/progress',
    authenticate,
    authorize('PROFESSOR'),
    validate({ body: s.progressCreateBody }),
    progress.create,
  );
  router.get('/progress/:id', authenticate, validate({ params: s.idParams }), progress.get);
  router.patch(
    '/progress/:id',
    authenticate,
    authorize('PROFESSOR'),
    validate({ params: s.idParams, body: s.progressUpdateBody }),
    progress.update,
  );
  router.get(
    '/students/:id/history',
    authenticate,
    validate({ params: s.idParams }),
    progress.history,
  );

  // ----- Materiais didáticos -----
  router.get('/materials', authenticate, validate({ query: s.materialListQuery }), materials.list);
  router.post(
    '/materials',
    authenticate,
    authorize('ADMIN', 'PROFESSOR'),
    validate({ body: s.materialCreateBody }),
    materials.create,
  );
  router.delete(
    '/materials/:id',
    authenticate,
    authorize('ADMIN', 'PROFESSOR'),
    validate({ params: s.idParams }),
    materials.remove,
  );

  // ----- Dashboard e auditoria -----
  router.get(
    '/dashboard/summary',
    authenticate,
    validate({ query: s.dashboardQuery }),
    dashboard.summary,
  );
  router.get(
    '/audit-logs',
    authenticate,
    authorize('ADMIN'),
    validate({ query: s.auditListQuery }),
    audit.list,
  );

  return router;
}
