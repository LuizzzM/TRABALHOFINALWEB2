// Documentação OpenAPI 3 — disponível em /api/docs (Swagger UI, com "Authorize" para o JWT).
// Um teste (tests/openapi.test.js) garante que toda rota do Express está descrita aqui.
const ref = (n) => ({ $ref: `#/components/schemas/${n}` });
const json = (schema, example) => ({ 'application/json': { schema, ...(example && { example }) } });
const secured = [{ bearerAuth: [] }];
const err = (description) => ({ description, content: json(ref('Error')) });
const common = {
  400: err('Dados inválidos (validação)'),
  401: err('Não autenticado (token ausente, inválido ou expirado)'),
  403: err('Sem permissão para este recurso'),
  404: err('Recurso não encontrado'),
  409: err('Conflito (horário ocupado, duplicidade, transição inválida ou vínculos existentes)'),
  422: err('Regra de negócio violada (ex.: data passada, professor indisponível)'),
};
const pick = (...codes) => Object.fromEntries(codes.map((c) => [c, common[c]]));

const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer' } };
const q = (name, schema, description) => ({
  name,
  in: 'query',
  required: false,
  schema,
  ...(description && { description }),
});
const paging = [
  q(
    'page',
    { type: 'integer', minimum: 1 },
    'Página (a partir de 1). Com page ou limit a resposta vira { data, pagination }.',
  ),
  q(
    'limit',
    { type: 'integer', minimum: 1, maximum: 100 },
    'Itens por página (padrão 10, máximo 100).',
  ),
  q('sortOrder', { type: 'string', enum: ['asc', 'desc'] }),
];
const sortBy = (...fields) => q('sortBy', { type: 'string', enum: fields }, 'Campo de ordenação');
const listOk = (item) => ({
  description: 'Array simples (sem page/limit) ou objeto paginado { data, pagination }',
  content: json({
    oneOf: [
      { type: 'array', items: item },
      {
        type: 'object',
        properties: { data: { type: 'array', items: item }, pagination: ref('Pagination') },
      },
    ],
  }),
});
const dateStr = { type: 'string', format: 'date', example: '2030-05-20' };
const obj = (properties, required) => ({
  type: 'object',
  ...(required && { required }),
  properties,
});
const str = { type: 'string' };
const int = { type: 'integer' };
const nullable = (s) => ({ ...s, nullable: true });
const hhmm = { type: 'string', example: '14:00', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' };
const lessonStatus = { type: 'string', enum: ['AGENDADA', 'CONCLUIDA', 'CANCELADA', 'FALTA'] };
const enrollmentStatus = { type: 'string', enum: ['ATIVA', 'SUSPENSA', 'ENCERRADA'] };
const materialType = { type: 'string', enum: ['LINK', 'PARTITURA', 'EXERCICIO', 'REFERENCIA'] };

const body = (schema, example) => ({ required: true, content: json(schema, example) });
const op = (tags, summary, extra) => ({ tags, summary, ...extra });

export const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'Tom Music API',
    version: '2.0.0',
    description:
      'API REST do Tom Music — plataforma de gestão acadêmica e acompanhamento pedagógico para escolas de música.\n\n' +
      '**Autenticação:** faça login em `POST /api/auth/login`, copie o `token` e clique em **Authorize** (esquema Bearer).\n\n' +
      '**Paginação:** nas listagens, envie `page` e/ou `limit` para receber `{ data, pagination }`; sem esses parâmetros a resposta continua sendo um array (contrato original).\n\n' +
      '**Fuso horário:** datas `YYYY-MM-DD` e horas `HH:MM` são do relógio da escola (padrão America/Sao_Paulo).',
  },
  tags: [
    { name: 'Auth', description: 'Cadastro, login e usuário autenticado' },
    { name: 'Users', description: 'Usuários e avatar' },
    { name: 'Instruments', description: 'Instrumentos' },
    { name: 'Lessons', description: 'Aulas: agendamento, estados e horários' },
    { name: 'Availability', description: 'Disponibilidade dos professores' },
    { name: 'Enrollments', description: 'Matrículas' },
    { name: 'Student Progress', description: 'Acompanhamento pedagógico' },
    { name: 'Dashboard', description: 'Indicadores calculados com dados reais' },
    { name: 'Materials', description: 'Materiais didáticos (links https)' },
    { name: 'Audit', description: 'Registro de operações sensíveis (somente leitura)' },
    { name: 'Health', description: 'Liveness e readiness' },
  ],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: obj({ error: str, details: {} }),
      Pagination: obj({ page: int, limit: int, total: int, totalPages: int }),
      User: obj({
        id: int,
        name: str,
        email: str,
        phone: nullable(str),
        role: { type: 'string', enum: ['ALUNO', 'PROFESSOR', 'ADMIN'] },
        avatarUrl: nullable(str),
        active: { type: 'boolean' },
      }),
      AuthResponse: obj({ token: str, user: ref('User') }),
      Instrument: obj({ id: int, name: str, description: nullable(str) }),
      Lesson: obj({
        id: int,
        date: dateStr,
        time: hhmm,
        status: lessonStatus,
        notes: nullable(str),
        student: obj({ id: int, name: str }),
        teacher: obj({ id: int, name: str }),
        instrument: obj({ id: int, name: str }),
      }),
      Availability: obj({
        id: int,
        teacherId: int,
        weekday: nullable({
          type: 'integer',
          minimum: 0,
          maximum: 6,
          description: '0 = domingo … 6 = sábado',
        }),
        date: nullable(dateStr),
        startTime: hhmm,
        endTime: hhmm,
        available: { type: 'boolean', description: 'false = bloqueio (horário indisponível)' },
        active: { type: 'boolean' },
      }),
      Enrollment: obj({
        id: int,
        studentId: int,
        teacherId: int,
        instrumentId: int,
        status: enrollmentStatus,
        enrolledAt: { type: 'string', format: 'date-time' },
        endedAt: nullable({ type: 'string', format: 'date-time' }),
        notes: nullable(str),
        student: obj({ id: int, name: str }),
        teacher: obj({ id: int, name: str }),
        instrument: obj({ id: int, name: str }),
      }),
      StudentProgress: obj({
        id: int,
        lessonId: nullable(int),
        studentId: int,
        teacherId: int,
        instrumentId: int,
        content: str,
        skills: nullable(str),
        difficulties: nullable(str),
        feedback: nullable(str),
        rating: nullable({ type: 'integer', minimum: 1, maximum: 5 }),
        recommendedActivities: nullable(str),
        createdAt: { type: 'string', format: 'date-time' },
      }),
      Material: obj({
        id: int,
        title: str,
        type: materialType,
        url: { type: 'string', example: 'https://exemplo.com/partitura' },
        description: nullable(str),
        instrumentId: nullable(int),
        lessonId: nullable(int),
        authorId: int,
      }),
      AuditLog: obj({
        id: int,
        actorId: nullable(int),
        action: { type: 'string', example: 'user.role_change' },
        resource: str,
        resourceId: nullable(int),
        createdAt: { type: 'string', format: 'date-time' },
      }),
      DashboardSummary: {
        type: 'object',
        description:
          'Formato varia por perfil (role). Todos incluem lessons, indicators e formulas.',
        properties: {
          role: { type: 'string', enum: ['ADMIN', 'PROFESSOR', 'ALUNO'] },
          lessons: obj({
            agendadas: int,
            concluidas: int,
            canceladas: int,
            faltas: int,
            total: int,
          }),
          indicators: obj({
            presenceRate: nullable({ type: 'number' }),
            cancellationRate: nullable({ type: 'number' }),
            averageRating: nullable({ type: 'number' }),
          }),
          formulas: { type: 'object', additionalProperties: str },
        },
      },
    },
  },
  paths: {
    // ----------------------------------------------------------------- Health
    '/api/health': {
      get: op(['Health'], 'Liveness: o processo está respondendo', {
        responses: {
          200: {
            description: 'OK',
            content: json(obj({ status: { type: 'string', example: 'ok' } })),
          },
        },
      }),
    },
    '/api/health/ready': {
      get: op(['Health'], 'Readiness: o banco de dados responde (limite de 2 s)', {
        responses: {
          200: {
            description: 'Pronto',
            content: json(obj({ status: { type: 'string', example: 'ready' } })),
          },
          503: {
            description: 'Banco indisponível (sem detalhes internos)',
            content: json(obj({ status: { type: 'string', example: 'unavailable' } })),
          },
        },
      }),
    },

    // ------------------------------------------------------------------- Auth
    '/api/auth/register': {
      post: op(['Auth'], 'Cadastro público de aluno (perfil sempre ALUNO)', {
        requestBody: body(
          obj({ name: str, email: str, password: { type: 'string', minLength: 6 }, phone: str }, [
            'name',
            'email',
            'password',
          ]),
          { name: 'Maria Silva', email: 'maria@exemplo.com', password: 'senha123' },
        ),
        responses: {
          201: { description: 'Criado', content: json(ref('AuthResponse')) },
          ...pick(400, 409),
        },
      }),
    },
    '/api/auth/login': {
      post: op(['Auth'], 'Login (retorna JWT)', {
        requestBody: body(
          obj(
            {
              email: str,
              password: str,
              userType: { type: 'string', enum: ['aluno', 'professor', 'admin'] },
            },
            ['email', 'password'],
          ),
          { email: 'maria@exemplo.com', password: 'senha123' },
        ),
        responses: {
          200: { description: 'OK', content: json(ref('AuthResponse')) },
          ...pick(400, 401),
        },
      }),
    },
    '/api/auth/me': {
      get: op(['Auth'], 'Usuário autenticado', {
        security: secured,
        responses: { 200: { description: 'OK', content: json(ref('User')) }, ...pick(401) },
      }),
    },

    // ------------------------------------------------------------------ Users
    '/api/users': {
      get: op(['Users'], 'Listar usuários (ADMIN; PROFESSOR vê apenas alunos ativos)', {
        security: secured,
        parameters: [
          q('role', { type: 'string', enum: ['ALUNO', 'PROFESSOR', 'ADMIN'] }),
          q('active', { type: 'boolean' }),
          q('search', str, 'Busca por nome ou e-mail'),
          sortBy('name', 'email', 'createdAt'),
          ...paging,
        ],
        responses: { 200: listOk(ref('User')), ...pick(400, 401, 403) },
      }),
      post: op(['Users'], 'Criar usuário de qualquer perfil (ADMIN)', {
        security: secured,
        requestBody: body(
          obj(
            {
              name: str,
              email: str,
              password: str,
              phone: str,
              role: { type: 'string', enum: ['ALUNO', 'PROFESSOR', 'ADMIN'] },
            },
            ['name', 'email', 'password'],
          ),
        ),
        responses: {
          201: { description: 'Criado', content: json(ref('User')) },
          ...pick(400, 401, 403, 409),
        },
      }),
    },
    '/api/users/teachers': {
      get: op(['Users'], 'Listar professores ativos (qualquer usuário autenticado)', {
        security: secured,
        responses: { 200: { description: 'OK' }, ...pick(401) },
      }),
    },
    '/api/users/{id}': {
      get: op(['Users'], 'Buscar usuário (ADMIN ou o próprio)', {
        security: secured,
        parameters: [idParam],
        responses: {
          200: { description: 'OK', content: json(ref('User')) },
          ...pick(401, 403, 404),
        },
      }),
      patch: op(
        ['Users'],
        'Atualizar usuário. Perfil só pelo ADMIN; não troca o perfil de quem tem vínculos nem o próprio',
        {
          security: secured,
          parameters: [idParam],
          requestBody: body(
            obj({
              name: str,
              email: str,
              phone: str,
              password: str,
              role: { type: 'string', enum: ['ALUNO', 'PROFESSOR', 'ADMIN'] },
            }),
          ),
          responses: {
            200: { description: 'OK', content: json(ref('User')) },
            ...pick(400, 401, 403, 404, 409),
          },
        },
      ),
      delete: op(
        ['Users'],
        'Excluir usuário (ADMIN). Com histórico (aulas, matrículas, registros) apenas desativa',
        {
          security: secured,
          parameters: [idParam],
          responses: {
            200: { description: 'Desativado (possui histórico): { message, deactivated: true }' },
            204: { description: 'Excluído (sem histórico)' },
            ...pick(400, 401, 403, 404, 409),
          },
        },
      ),
    },
    '/api/users/{id}/avatar': {
      post: op(
        ['Users'],
        'Enviar avatar (JPG, PNG ou WEBP até 2 MB; o conteúdo do arquivo é validado)',
        {
          security: secured,
          parameters: [idParam],
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: obj({ avatar: { type: 'string', format: 'binary' } }, ['avatar']),
              },
            },
          },
          responses: {
            200: { description: 'OK', content: json(ref('User')) },
            ...pick(400, 401, 403, 404),
          },
        },
      ),
    },

    // ------------------------------------------------------------ Instruments
    '/api/instruments': {
      get: op(['Instruments'], 'Listar instrumentos (público)', {
        parameters: [q('search', str), sortBy('name', 'id'), ...paging],
        responses: { 200: listOk(ref('Instrument')), ...pick(400) },
      }),
      post: op(['Instruments'], 'Criar instrumento (ADMIN)', {
        security: secured,
        requestBody: body(obj({ name: str, description: str }, ['name']), { name: 'Violão' }),
        responses: {
          201: { description: 'Criado', content: json(ref('Instrument')) },
          ...pick(400, 401, 403, 409),
        },
      }),
    },
    '/api/instruments/{id}': {
      get: op(['Instruments'], 'Buscar instrumento', {
        parameters: [idParam],
        responses: { 200: { description: 'OK', content: json(ref('Instrument')) }, ...pick(404) },
      }),
      patch: op(['Instruments'], 'Atualizar instrumento (ADMIN)', {
        security: secured,
        parameters: [idParam],
        requestBody: body(obj({ name: str, description: str })),
        responses: {
          200: { description: 'OK', content: json(ref('Instrument')) },
          ...pick(400, 401, 403, 404, 409),
        },
      }),
      delete: op(
        ['Instruments'],
        'Excluir instrumento (ADMIN). Recusa se houver aulas, matrículas, registros ou materiais',
        {
          security: secured,
          parameters: [idParam],
          responses: { 204: { description: 'Excluído' }, ...pick(401, 403, 404, 409) },
        },
      ),
    },

    // ---------------------------------------------------------------- Lessons
    '/api/lessons': {
      get: op(
        ['Lessons'],
        'Listar aulas. Aluno vê as suas, professor as suas, ADMIN todas (filtros nunca ampliam o acesso)',
        {
          security: secured,
          parameters: [
            q('instrumentId', int),
            q('teacherId', int),
            q('studentId', int),
            q('date', dateStr),
            q('startDate', dateStr),
            q('endDate', dateStr),
            q('status', lessonStatus),
            sortBy('date', 'status', 'createdAt'),
            ...paging,
          ],
          responses: { 200: listOk(ref('Lesson')), ...pick(400, 401) },
        },
      ),
      post: op(
        ['Lessons'],
        'Agendar aula. Conflito de professor ou aluno = 409; fora da disponibilidade/passado = 422',
        {
          security: secured,
          requestBody: body(
            obj(
              {
                instrumentId: int,
                teacherId: int,
                studentId: {
                  type: 'integer',
                  description: 'Apenas ADMIN; para aluno é o próprio usuário',
                },
                date: dateStr,
                time: hhmm,
                notes: str,
              },
              ['instrumentId', 'teacherId', 'date', 'time'],
            ),
            { instrumentId: 1, teacherId: 2, date: '2030-05-20', time: '14:00' },
          ),
          responses: {
            201: { description: 'Criada', content: json(ref('Lesson')) },
            ...pick(400, 401, 403, 404, 409, 422),
          },
        },
      ),
    },
    '/api/lessons/availability': {
      get: op(
        ['Lessons'],
        'Horários do professor numa data, com available true/false (disponibilidade, ocupação e passado)',
        {
          security: secured,
          parameters: [
            { ...q('teacherId', int), required: true },
            { ...q('date', dateStr), required: true },
          ],
          responses: {
            200: {
              description: 'OK',
              content: json({
                type: 'array',
                items: obj({ time: hhmm, available: { type: 'boolean' } }),
              }),
            },
            ...pick(400, 401, 404),
          },
        },
      ),
    },
    '/api/lessons/{id}': {
      get: op(['Lessons'], 'Buscar aula (participantes ou ADMIN)', {
        security: secured,
        parameters: [idParam],
        responses: {
          200: { description: 'OK', content: json(ref('Lesson')) },
          ...pick(401, 403, 404),
        },
      }),
      patch: op(['Lessons'], 'Alterar aula, reagendar ou mudar o estado (máquina de estados)', {
        description:
          '| Atual | Novo | Perfil | Condição |\n|---|---|---|---|\n' +
          '| AGENDADA | CONCLUIDA | professor da aula, ADMIN | horário da aula já começou |\n' +
          '| AGENDADA | FALTA | professor da aula, ADMIN | horário da aula já começou |\n' +
          '| AGENDADA | CANCELADA | aluno da aula, professor da aula, ADMIN | sempre |\n' +
          '| CONCLUIDA / CANCELADA / FALTA | — | — | estados finais (409) |\n\nAluno só cancela ou edita observações. Antes do horário: 422.',
        security: secured,
        parameters: [idParam],
        requestBody: body(obj({ date: dateStr, time: hhmm, status: lessonStatus, notes: str })),
        responses: {
          200: { description: 'OK', content: json(ref('Lesson')) },
          ...pick(400, 401, 403, 404, 409, 422),
        },
      }),
      delete: op(['Lessons'], 'Excluir aula (ADMIN; registrado na auditoria)', {
        security: secured,
        parameters: [idParam],
        responses: { 204: { description: 'Excluída' }, ...pick(401, 403, 404) },
      }),
    },

    // ------------------------------------------------------------ Availability
    '/api/availability': {
      get: op(
        ['Availability'],
        'Listar janelas do professor (o próprio) ou de um professor (ADMIN: teacherId obrigatório)',
        {
          security: secured,
          parameters: [q('teacherId', int)],
          responses: {
            200: {
              description: 'OK',
              content: json({ type: 'array', items: ref('Availability') }),
            },
            ...pick(401, 403, 422),
          },
        },
      ),
      post: op(
        ['Availability'],
        'Criar janela semanal (weekday) ou por data (date); available=false cria bloqueio',
        {
          description:
            'Sem nenhuma janela cadastrada, o professor segue com a grade padrão (compatibilidade). Janelas do mesmo tipo e dia que se sobrepõem retornam 409.',
          security: secured,
          requestBody: body(
            obj(
              {
                teacherId: { type: 'integer', description: 'Apenas ADMIN' },
                weekday: { type: 'integer', minimum: 0, maximum: 6 },
                date: dateStr,
                startTime: hhmm,
                endTime: hhmm,
                available: { type: 'boolean', default: true },
                active: { type: 'boolean', default: true },
              },
              ['startTime', 'endTime'],
            ),
            { weekday: 1, startTime: '09:00', endTime: '12:00' },
          ),
          responses: {
            201: { description: 'Criada', content: json(ref('Availability')) },
            ...pick(400, 401, 403, 404, 409, 422),
          },
        },
      ),
    },
    '/api/availability/{id}': {
      patch: op(['Availability'], 'Atualizar janela (horários, available, active)', {
        security: secured,
        parameters: [idParam],
        requestBody: body(
          obj({
            startTime: hhmm,
            endTime: hhmm,
            available: { type: 'boolean' },
            active: { type: 'boolean' },
          }),
        ),
        responses: {
          200: { description: 'OK', content: json(ref('Availability')) },
          ...pick(400, 401, 403, 404, 409, 422),
        },
      }),
      delete: op(['Availability'], 'Remover janela (aulas já agendadas não são afetadas)', {
        security: secured,
        parameters: [idParam],
        responses: { 204: { description: 'Removida' }, ...pick(401, 403, 404) },
      }),
    },

    // ------------------------------------------------------------ Enrollments
    '/api/enrollments': {
      get: op(['Enrollments'], 'Listar matrículas (aluno e professor veem as suas; ADMIN todas)', {
        security: secured,
        parameters: [
          q('studentId', int),
          q('teacherId', int),
          q('instrumentId', int),
          q('status', enrollmentStatus),
          sortBy('id', 'enrolledAt', 'status'),
          ...paging,
        ],
        responses: { 200: listOk(ref('Enrollment')), ...pick(400, 401) },
      }),
      post: op(['Enrollments'], 'Matricular aluno com professor e instrumento (ADMIN)', {
        description:
          'Aluno que possui matrículas só agenda aulas com vínculo ATIVO (professor + instrumento). Alunos sem nenhuma matrícula (cadastros anteriores) continuam agendando normalmente.',
        security: secured,
        requestBody: body(
          obj({ studentId: int, teacherId: int, instrumentId: int, notes: str }, [
            'studentId',
            'teacherId',
            'instrumentId',
          ]),
        ),
        responses: {
          201: { description: 'Criada', content: json(ref('Enrollment')) },
          ...pick(400, 401, 403, 404, 409, 422),
        },
      }),
    },
    '/api/enrollments/{id}': {
      get: op(['Enrollments'], 'Buscar matrícula (participantes ou ADMIN)', {
        security: secured,
        parameters: [idParam],
        responses: {
          200: { description: 'OK', content: json(ref('Enrollment')) },
          ...pick(401, 403, 404),
        },
      }),
      patch: op(
        ['Enrollments'],
        'Suspender, reativar ou encerrar (ATIVA↔SUSPENSA→ENCERRADA); editar observações (ADMIN)',
        {
          security: secured,
          parameters: [idParam],
          requestBody: body(obj({ status: enrollmentStatus, notes: str })),
          responses: {
            200: { description: 'OK', content: json(ref('Enrollment')) },
            ...pick(400, 401, 403, 404, 409),
          },
        },
      ),
    },

    // ------------------------------------------------------- Student Progress
    '/api/progress': {
      get: op(
        ['Student Progress'],
        'Listar registros de evolução (aluno: os seus; professor: os que escreveu; ADMIN: todos)',
        {
          security: secured,
          parameters: [
            q('studentId', int),
            q('instrumentId', int),
            q('startDate', dateStr),
            q('endDate', dateStr),
            sortBy('createdAt', 'rating'),
            ...paging,
          ],
          responses: { 200: listOk(ref('StudentProgress')), ...pick(400, 401) },
        },
      ),
      post: op(
        ['Student Progress'],
        'Registrar evolução (PROFESSOR). Com lessonId a aula deve ser sua e CONCLUIDA; aluno e instrumento vêm da aula',
        {
          security: secured,
          requestBody: body(
            obj(
              {
                lessonId: int,
                studentId: int,
                instrumentId: int,
                content: str,
                skills: str,
                difficulties: str,
                feedback: str,
                rating: { type: 'integer', minimum: 1, maximum: 5 },
                recommendedActivities: str,
              },
              ['content'],
            ),
            {
              lessonId: 1,
              content: 'Acordes abertos e batida simples',
              feedback: 'Boa evolução',
              rating: 4,
              recommendedActivities: 'Treinar 15 min por dia',
            },
          ),
          responses: {
            201: { description: 'Criado', content: json(ref('StudentProgress')) },
            ...pick(400, 401, 403, 404, 409, 422),
          },
        },
      ),
    },
    '/api/progress/{id}': {
      get: op(['Student Progress'], 'Buscar registro (aluno dono, professor autor ou ADMIN)', {
        security: secured,
        parameters: [idParam],
        responses: {
          200: { description: 'OK', content: json(ref('StudentProgress')) },
          ...pick(401, 403, 404),
        },
      }),
      patch: op(
        ['Student Progress'],
        'Atualizar registro (somente o professor autor). Não há exclusão: o histórico é preservado',
        {
          security: secured,
          parameters: [idParam],
          requestBody: body(
            obj({
              content: str,
              skills: str,
              difficulties: str,
              feedback: str,
              rating: { type: 'integer', minimum: 1, maximum: 5 },
              recommendedActivities: str,
            }),
          ),
          responses: {
            200: { description: 'OK', content: json(ref('StudentProgress')) },
            ...pick(400, 401, 403, 404),
          },
        },
      ),
    },
    '/api/students/{id}/history': {
      get: op(
        ['Student Progress'],
        'Histórico acadêmico do aluno: matrículas, aulas e evolução (aluno, professor vinculado ou ADMIN)',
        {
          security: secured,
          parameters: [idParam],
          responses: {
            200: {
              description: 'OK',
              content: json(
                obj({
                  student: obj({ id: int, name: str }),
                  enrollments: { type: 'array', items: ref('Enrollment') },
                  lessons: { type: 'array', items: ref('Lesson') },
                  progress: { type: 'array', items: ref('StudentProgress') },
                }),
              ),
            },
            ...pick(401, 403, 404),
          },
        },
      ),
    },

    // -------------------------------------------------------------- Dashboard
    '/api/dashboard/summary': {
      get: op(
        ['Dashboard'],
        'Indicadores do perfil autenticado (ADMIN, PROFESSOR ou ALUNO), calculados no banco',
        {
          description:
            'Fórmulas: **presenceRate** = concluídas / (concluídas + faltas) × 100; **cancellationRate** = canceladas / total × 100; ' +
            '**averageRating** = média das avaliações. Sem dados, as taxas são `null` (nunca NaN). A resposta inclui `formulas`.',
          security: secured,
          parameters: [q('startDate', dateStr, 'Filtro de período (ADMIN)'), q('endDate', dateStr)],
          responses: {
            200: { description: 'OK', content: json(ref('DashboardSummary')) },
            ...pick(400, 401),
          },
        },
      ),
    },

    // -------------------------------------------------------------- Materials
    '/api/materials': {
      get: op(
        ['Materials'],
        'Listar materiais (aluno: dos seus instrumentos/aulas; professor: os seus; ADMIN: todos)',
        {
          security: secured,
          parameters: [
            q('instrumentId', int),
            q('type', materialType),
            q('search', str),
            sortBy('createdAt', 'title'),
            ...paging,
          ],
          responses: { 200: listOk(ref('Material')), ...pick(400, 401) },
        },
      ),
      post: op(
        ['Materials'],
        'Cadastrar material (PROFESSOR/ADMIN). Somente links https; sem upload de arquivos',
        {
          security: secured,
          requestBody: body(
            obj(
              {
                title: str,
                type: materialType,
                url: str,
                description: str,
                instrumentId: int,
                lessonId: int,
              },
              ['title', 'type', 'url'],
            ),
            {
              title: 'Cifra de Asa Branca',
              type: 'PARTITURA',
              url: 'https://exemplo.com/asa-branca',
              instrumentId: 1,
            },
          ),
          responses: {
            201: { description: 'Criado', content: json(ref('Material')) },
            ...pick(400, 401, 403, 404),
          },
        },
      ),
    },
    '/api/materials/{id}': {
      delete: op(['Materials'], 'Excluir material (autor ou ADMIN)', {
        security: secured,
        parameters: [idParam],
        responses: { 204: { description: 'Excluído' }, ...pick(401, 403, 404) },
      }),
    },

    // ------------------------------------------------------------------ Audit
    '/api/audit-logs': {
      get: op(
        ['Audit'],
        'Consultar auditoria (ADMIN). Somente leitura: a API não cria nem altera registros',
        {
          security: secured,
          parameters: [q('action', str), q('resource', str), ...paging],
          responses: {
            200: {
              description: 'Paginado',
              content: json(
                obj({
                  data: { type: 'array', items: ref('AuditLog') },
                  pagination: ref('Pagination'),
                }),
              ),
            },
            ...pick(400, 401, 403),
          },
        },
      ),
    },
  },
};
