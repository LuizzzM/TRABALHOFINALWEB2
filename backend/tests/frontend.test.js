// Testes de fumaça do front-end: carrega as páginas reais (HTML + JS) no jsdom, conversando com
// a API real (Express + repositórios em memória) e confere o que aparece na tela e o que é gravado.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole, requestInterceptor } from 'jsdom';
import { createApp } from '../src/app.js';
import { buildTestContext } from './helpers/setup.js';

const publicDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../public');
const DAY = 86400000;
const iso = (offsetDays) => new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);
const todayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

let ctx;
let server;
let base;
let windows = [];
let fetched;
let errors;

async function openPage(page, who) {
  const user = ctx[who];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(`jsdomError: ${e.message}`));
  vc.on('error', (...a) => errors.push(`console.error: ${a.join(' ')}`));
  const dom = await JSDOM.fromURL(`${base}/${page}`, {
    runScripts: 'dangerously',
    resources: {
      // Sem acesso à internet nos testes: CDNs (Font Awesome, fontes) respondem vazio.
      interceptors: [
        requestInterceptor((request) =>
          request.url.startsWith(base) ? undefined : new Response('', { status: 200 }),
        ),
      ],
    },
    pretendToBeVisual: true,
    virtualConsole: vc,
    beforeParse(window) {
      window.TOM_API_URL = `${base}/api`;
      window.localStorage.setItem('authToken', ctx.tokens[who]);
      window.localStorage.setItem(
        'currentUser',
        JSON.stringify({ id: user.id, role: user.role, name: user.name }),
      );
      window.fetch = (url, opts) => {
        fetched.push(String(url));
        return fetch(new URL(url, window.location.href), opts);
      };
      window.confirm = () => true;
      window.alert = () => {};
      window.Element.prototype.scrollIntoView = () => {};
    },
  });
  windows.push(dom.window);
  return dom.window;
}

async function waitFor(fn, { timeout = 6000, label = 'condição' } = {}) {
  const start = Date.now();
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* tenta de novo */
    }
    if (Date.now() - start > timeout) throw new Error(`Tempo esgotado: ${label}`);
    await new Promise((r) => setTimeout(r, 25));
  }
}
async function waitText(w, sel, needle, timeout = 6000) {
  const start = Date.now();
  for (;;) {
    const t = w.document.querySelector(sel)?.textContent ?? '';
    if (needle instanceof RegExp ? needle.test(t) : t.includes(needle)) return t;
    if (Date.now() - start > timeout) {
      throw new Error(
        `Tempo esgotado em ${sel}: esperava ${needle}; texto atual: ${t.replace(/\s+/g, ' ').slice(0, 300)} | erros: ${errors.join(' ; ').slice(0, 300)}`,
      );
    }
    await new Promise((r) => setTimeout(r, 25));
  }
}
const text = (w, sel) => w.document.querySelector(sel)?.textContent ?? '';
const submit = (w, form) =>
  form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const click = (w, el) =>
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
const setValue = (w, id, value) => {
  const el = w.document.getElementById(id);
  el.value = value;
  el.dispatchEvent(new w.Event('change', { bubbles: true }));
};

// Cada teste ganha um banco em memória e um servidor novos (isolamento total).
beforeEach(async () => {
  fetched = [];
  errors = [];
  ctx = await buildTestContext();
  const app = createApp({
    repositories: ctx.repositories,
    // relógio 30 h à frente: aulas de "hoje 00:00" já são passado em qualquer fuso
    now: () => new Date(Date.now() + 30 * 3600000),
    config: {
      nodeEnv: 'test',
      jwtSecret: 'test-secret',
      jwtExpiresIn: '1h',
      timeZone: 'America/Sao_Paulo',
      uploadDir: fs.mkdtempSync(path.join(os.tmpdir(), 'tm-front-')),
      corsOrigin: '*',
      frontendDir: publicDir,
    },
  });
  server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => {
  for (const w of windows) w.close();
  windows = [];
  await new Promise((r) => server.close(r));
});
const closeAll = () => {
  for (const w of windows) w.close();
  windows = [];
};

const L = (extra) =>
  ctx.repositories.lessonRepository.create({
    teacherId: ctx.teacher.id,
    studentId: ctx.student.id,
    instrumentId: ctx.instrument.id,
    time: '09:00',
    ...extra,
  });

describe('páginas sem dados simulados', () => {
  it('nenhum arquivo do front usa JSONPlaceholder, Math.random ou alert de simulação', () => {
    const files = [
      'script.js',
      'js/api.js',
      'js/ui.js',
      'js/painel.js',
      'js/dashboard-admin.js',
      'js/dashboard-prof.js',
      'js/dashboard-aluno.js',
      'js/gerenciamento.js',
    ];
    for (const f of files) {
      const src = fs.readFileSync(path.join(publicDir, f), 'utf8');
      expect(src, f).not.toMatch(/jsonplaceholder|Math\.random|pravatar/i);
    }
    for (const f of ['mainAdm.html', 'mainProf.html', 'mainUser.html', 'gerenciamento.html']) {
      const html = fs.readFileSync(path.join(publicDir, f), 'utf8');
      expect(html, f).not.toMatch(
        /setTimeout\(\s*\(\)\s*=>\s*\{\s*alert|animateNumbers|jsonplaceholder|Math\.random/i,
      );
      expect(html, f).toContain('css/painel.css');
    }
  });
});

describe('painel do administrador (jsdom + API real)', () => {
  it('mostra indicadores reais, gráficos, alunos, e gerencia matrículas e exclusão', async () => {
    await L({ date: iso(-3), status: 'CONCLUIDA' });
    await L({ date: iso(-2), status: 'FALTA' });
    await L({ date: iso(5), status: 'AGENDADA' });
    const w = await openPage('mainAdm.html', 'admin');

    const stats = await waitFor(
      () =>
        w.document.querySelectorAll('#admin-stats .stat-card').length === 4 &&
        w.document.querySelector('#admin-stats'),
      { label: 'cartões' },
    );
    expect(stats.textContent).toContain('Alunos Ativos');
    expect(text(w, '#admin-stats .stat-card.primary .stat-number')).toBe('2'); // 2 alunos no contexto
    await waitFor(
      () =>
        /Sem dados/.test(text(w, '#admin-charts')) ||
        text(w, '#admin-charts').includes('Aulas concluídas por mês'),
      { label: 'gráficos' },
    );
    expect(text(w, '#admin-charts')).toContain('Aulas concluídas por mês');

    // alunos reais, com busca
    await waitText(w, '#alunos-corpo', 'Aluno');
    expect(text(w, '#alunos-corpo')).toContain('aluno@t.com');

    // matrícula pelo formulário
    await waitFor(() => w.document.getElementById('m-aluno'), { label: 'form matrícula' });
    setValue(w, 'm-aluno', String(ctx.student2.id));
    setValue(w, 'm-prof', String(ctx.teacher.id));
    setValue(w, 'm-inst', String(ctx.instrument.id));
    submit(w, w.document.getElementById('matricula-form'));
    await waitFor(async () => (await ctx.repositories.enrollmentRepository.list()).length === 1, {
      label: 'matrícula gravada',
    });
    await waitText(w, '#matriculas-corpo', 'Ativa');

    // suspender pelo botão
    click(
      w,
      await waitFor(() => w.document.querySelector('#matriculas-corpo [data-status="SUSPENSA"]')),
    );
    await waitFor(
      async () => (await ctx.repositories.enrollmentRepository.list())[0].status === 'SUSPENSA',
      { label: 'suspensa' },
    );

    // aluno com aulas é desativado (200), não apagado
    click(
      w,
      await waitFor(() =>
        [...w.document.querySelectorAll('#alunos-corpo [data-remove]')].find(
          (b) => b.dataset.name === 'Aluno',
        ),
      ),
    );
    await waitFor(
      async () => (await ctx.repositories.userRepository.findById(ctx.student.id)).active === false,
      { label: 'desativado' },
    );
    expect((await ctx.repositories.lessonRepository.list()).length).toBe(3); // histórico intacto

    // relatório por período usa a API
    await waitFor(() => w.document.getElementById('relatorio-form'), { label: 'relatório' });
    expect(text(w, '#relatorios-corpo')).toContain('Taxa de presença');
    expect(text(w, '#relatorios-corpo')).toContain('50%'); // 1 concluída / (1 + 1 falta)

    // auditoria real
    await waitText(w, '#auditoria-corpo', 'enrollment.create');
    expect(text(w, '#auditoria-corpo')).toContain('user.deactivate');

    expect(errors).toEqual([]);
    expect(fetched.every((u) => u.startsWith(`${base}/api`) || u.startsWith('/api'))).toBe(true); // nada de APIs externas
    closeAll();
  });
});

describe('painel do professor (jsdom + API real)', () => {
  it('contadores e agenda reais; disponibilidade; evolução; materiais; indicadores', async () => {
    const t0 = todayStr();
    const lesson = await L({ date: t0, time: '00:00', status: 'AGENDADA', notes: 'Revisão' });
    const w = await openPage('mainProf.html', 'teacher');

    await waitText(w, '#prof-boas-vindas', 'Prof');
    await waitFor(() => text(w, '#aulasHoje') === '1', { label: 'aulas hoje' });
    expect(text(w, '#totalAlunos')).toBe('1');
    expect(text(w, '#agenda .agenda-list')).toContain('Aluno');
    expect(text(w, '#agenda .agenda-list')).toContain('Revisão');

    // concluir a aula pelo botão da agenda (relógio do servidor 30 h à frente)
    click(w, await waitFor(() => w.document.querySelector('#agenda [data-to="CONCLUIDA"]')));
    await waitFor(
      async () =>
        (await ctx.repositories.lessonRepository.findById(lesson.id)).status === 'CONCLUIDA',
      { label: 'aula concluída' },
    );

    // evolução pedagógica
    await waitFor(() => w.document.querySelector('#p-aula option[value="' + lesson.id + '"]'), {
      label: 'aula no select',
    });
    setValue(w, 'p-aula', String(lesson.id));
    setValue(w, 'p-conteudo', 'Acordes C, G e Am');
    setValue(w, 'p-fb', 'Boa evolução');
    setValue(w, 'p-ativ', 'Treinar 10 min');
    setValue(w, 'p-nota', '5');
    submit(w, w.document.getElementById('prog-form'));
    await waitFor(async () => (await ctx.repositories.progressRepository.list()).length === 1, {
      label: 'registro gravado',
    });
    expect((await ctx.repositories.progressRepository.list())[0]).toMatchObject({
      studentId: ctx.student.id,
      rating: 5,
      recommendedActivities: 'Treinar 10 min',
    });
    await waitFor(() => text(w, '#registrosEvolucao') === '1', { label: 'contador de evolução' });

    // disponibilidade semanal pelo formulário
    await waitFor(() => w.document.getElementById('dispo-form'), { label: 'form disponibilidade' });
    setValue(w, 'd-dia', '3');
    setValue(w, 'd-ini', '09:00');
    setValue(w, 'd-fim', '12:00');
    submit(w, w.document.getElementById('dispo-form'));
    await waitFor(
      async () =>
        (await ctx.repositories.availabilityRepository.listByTeacher(ctx.teacher.id)).length === 1,
      { label: 'janela gravada' },
    );
    await waitText(w, '#disponibilidade-corpo', 'Quarta');

    // material com link https
    await waitFor(() => w.document.getElementById('mat-form'), { label: 'form material' });
    setValue(w, 'mt-titulo', 'Cifras iniciais');
    setValue(w, 'mt-inst', String(ctx.instrument.id));
    setValue(w, 'mt-url', 'https://exemplo.com/cifras');
    submit(w, w.document.getElementById('mat-form'));
    await waitFor(async () => (await ctx.repositories.materialRepository.list()).length === 1, {
      label: 'material gravado',
    });

    // indicadores calculados
    await waitText(w, '#indicadores-corpo', '100%');
    expect(text(w, '#indicadores-corpo')).toContain('Avaliação média');

    expect(errors).toEqual([]);
    closeAll();
  });
});

describe('painel do aluno (jsdom + API real)', () => {
  it('banner, próxima aula, cancelamento, evolução, atividades, materiais e matrículas reais', async () => {
    const done = await L({ date: iso(-4), status: 'CONCLUIDA' });
    await L({ date: iso(-2), status: 'FALTA' });
    const upcoming = await L({ date: iso(6), time: '10:00', status: 'AGENDADA' });
    await ctx.repositories.progressRepository.create({
      lessonId: done.id,
      studentId: ctx.student.id,
      teacherId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
      content: 'Escala de Dó maior',
      feedback: 'Ótimo ritmo',
      rating: 4,
      recommendedActivities: 'Repetir a escala',
    });
    await ctx.repositories.enrollmentRepository.create({
      studentId: ctx.student.id,
      teacherId: ctx.teacher.id,
      instrumentId: ctx.instrument.id,
    });
    await ctx.repositories.materialRepository.create({
      title: 'Teoria básica',
      type: 'REFERENCIA',
      url: 'https://exemplo.com/teoria',
      instrumentId: ctx.instrument.id,
      authorId: ctx.teacher.id,
    });

    const w = await openPage('mainUser.html', 'student');
    await waitText(w, '#aluno-kpis', '50%'); // 1 concluída / (1 + 1 falta)
    expect(text(w, '#aluno-kpis')).toContain('Aulas Concluídas');
    expect(text(w, '#proxima-aula')).toContain('Violão');
    expect(text(w, '#proxima-aula')).toContain('Prof. Prof');
    expect(text(w, '#evolucao-aluno')).toContain('Ótimo ritmo');
    expect(text(w, '#atividades-aluno')).toContain('Repetir a escala');
    expect(text(w, '#materiais-aluno')).toContain('Teoria básica');
    expect(text(w, '#matriculas-aluno')).toContain('Ativa');
    // histórico traz o badge de falta (antes quebrava a renderização)
    click(w, w.document.getElementById('ver-historico'));
    expect(text(w, '#historico-aulas')).toContain('Falta');
    expect(text(w, 'body')).not.toMatch(/Premium|Sala 3|dias consecutivos/);

    // cancelar a próxima aula pela tela
    click(w, w.document.querySelector('#minhas-aulas [data-cancel]'));
    await waitFor(
      async () =>
        (await ctx.repositories.lessonRepository.findById(upcoming.id)).status === 'CANCELADA',
      { label: 'cancelada' },
    );
    await waitText(w, '#proxima-aula', 'não tem aulas agendadas');

    expect(errors).toEqual([]);
    closeAll();
  });
});

describe('gerenciamento de aulas (jsdom + API real)', () => {
  it('resumo, lista, calendário e ações de estado vêm da API', async () => {
    const t0 = todayStr();
    const lesson = await L({ date: t0, time: '00:00', status: 'AGENDADA' });
    await L({ date: iso(3), time: '10:00', status: 'AGENDADA' });
    const w = await openPage('gerenciamento.html', 'teacher');

    await waitFor(() => text(w, '#res-hoje') === '1', { label: 'resumo' });
    await waitText(w, '#aulas-lista', 'Aluno');
    expect(text(w, '#res-alunos')).toBe('1');
    await waitFor(
      () => w.document.querySelectorAll('#calendario-widget .calendar-day.has-class').length >= 1,
      { label: 'dias com aula no calendário' },
    );
    await waitText(w, '#alunos-tabela', 'aluno@t.com');

    click(w, await waitFor(() => w.document.querySelector('#aulas-lista [data-to="FALTA"]')));
    await waitFor(
      async () => (await ctx.repositories.lessonRepository.findById(lesson.id)).status === 'FALTA',
      { label: 'falta registrada' },
    );

    // dados de referência do modal de agendamento também vêm do banco
    expect(w.document.documentElement.innerHTML).not.toMatch(/João Silva|Maria Santos/);
    expect(errors).toEqual([]);
    closeAll();
  });

  it('aluno é barrado na página de gerenciamento: nenhum dado é carregado', async () => {
    const w = await openPage('gerenciamento.html', 'student');
    await waitFor(() => fetched.some((u) => u.endsWith('/auth/me')), {
      label: 'consulta de sessão',
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(
      fetched.filter((u) => /\/lessons|\/dashboard|\/users\?role=ALUNO|\/enrollments/.test(u)),
    ).toEqual([]);
    expect(text(w, '#res-hoje')).toBe('—');
    closeAll();
  });

  it('sem token a página vai ao login sem chamar a API de dados', async () => {
    const vc = new VirtualConsole();
    const nav = [];
    vc.on('jsdomError', (e) => nav.push(e.message));
    const dom = await JSDOM.fromURL(`${base}/mainProf.html`, {
      runScripts: 'dangerously',
      virtualConsole: vc,
      resources: {
        interceptors: [
          requestInterceptor((r) =>
            r.url.startsWith(base) ? undefined : new Response('', { status: 200 }),
          ),
        ],
      },
      beforeParse(window) {
        window.TOM_API_URL = `${base}/api`;
        window.fetch = (u) => {
          fetched.push(String(u));
          return Promise.reject(new Error('sem rede'));
        };
      },
    });
    await new Promise((r) => setTimeout(r, 300));
    expect(fetched).toEqual([]); // sem token: nem tenta a API
    expect(nav.some((m) => /navigation/.test(m))).toBe(true); // tentou redirecionar ao login
    dom.window.close();
  });

  it('sessão expirada no meio do uso: o painel limpa o token e volta ao login', async () => {
    const w = await openPage('mainUser.html', 'student');
    await waitText(w, '#aluno-kpis', /\d/); // os scripts já rodaram e os números reais chegaram
    await waitFor(() => typeof w.apiRequest === 'function', { label: 'api.js carregado' });
    ctx.tokens.student = 'token-invalido';
    w.localStorage.setItem('authToken', 'token-invalido');
    // executa dentro da página, como o código dela faria
    const script = w.document.createElement('script');
    script.textContent =
      "window.__resultado = apiRequest('/lessons').then(() => 'sem erro', (e) => e.message);";
    w.document.body.appendChild(script);
    const message = await w.__resultado;
    expect(message).toMatch(/Sessão expirada/);
    expect(w.localStorage.getItem('authToken')).toBeNull();
    closeAll();
  });
});
