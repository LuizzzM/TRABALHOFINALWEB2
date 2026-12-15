// Painel do administrador: tudo vem da API (dashboard/summary, users, enrollments, audit-logs).
(async () => {
    await requireRole(['ADMIN']);

    const main = document.querySelector('.dashboard-content');
    const monthBounds = () => {
        const today = todayISO();
        const [y, m] = today.split('-').map(Number);
        const last = new Date(y, m, 0).getDate();
        return { startDate: `${today.slice(0, 7)}-01`, endDate: `${today.slice(0, 7)}-${String(last).padStart(2, '0')}` };
    };

    // ---------- Indicadores (cartões) ----------
    const statsBox = document.getElementById('admin-stats');
    const card = (cls, icon, title, value, sub) => `
        <div class="stat-card ${cls}">
            <div class="stat-icon"><i class="fas fa-${icon}" aria-hidden="true"></i></div>
            <div class="stat-details"><h3>${escapeHtml(title)}</h3><p class="stat-number">${escapeHtml(value)}</p>
            ${sub ? `<span class="stat-change">${escapeHtml(sub)}</span>` : ''}</div>
        </div>`;

    await carregar(statsBox, async () => {
        const [all, month] = await Promise.all([
            apiRequest('/dashboard/summary'),
            apiRequest(`/dashboard/summary${queryString(monthBounds())}`),
        ]);
        statsBox.innerHTML = [
            card('primary', 'users', 'Alunos Ativos', all.totals.activeStudents),
            card('success', 'calendar-check', 'Aulas Este Mês', month.lessons.total - month.lessons.canceladas, `${month.lessons.canceladas} cancelada(s)`),
            card('warning', 'id-card', 'Matrículas Ativas', all.totals.activeEnrollments),
            card('info', 'chalkboard-teacher', 'Professores Ativos', all.totals.teachers, `${all.totals.instruments} instrumento(s)`),
        ].join('');

        // ---------- Gráficos ----------
        const charts = document.getElementById('admin-charts');
        charts.innerHTML = `
            <div class="painel-section"><h3><i class="fas fa-music" aria-hidden="true"></i> Alunos por instrumento</h3>
                ${bars(all.studentsByInstrument, { label: 'name', value: 'students' })}
                <p class="formulas">Alunos distintos com matrícula ativa.</p></div>
            <div class="painel-section"><h3><i class="fas fa-chart-line" aria-hidden="true"></i> Aulas concluídas por mês</h3>
                ${bars(all.lessonsByMonth.map((r) => ({ ...r, month: `${r.month.slice(5)}/${r.month.slice(0, 4)}` })), { label: 'month', value: 'lessons' })}</div>`;
    });

    // ---------- Aulas de hoje ----------
    const table = [...document.querySelectorAll('.admin-table')].find((t) => t.querySelector('th')?.textContent.trim() === 'Horário');
    const tbody = table?.querySelector('tbody');
    if (tbody) {
        try {
            const today = await apiRequest(`/lessons?date=${todayISO()}`);
            const rows = today.filter((l) => l.status !== 'CANCELADA');
            tbody.innerHTML = rows.length
                ? rows.map((l) => `<tr><td>${escapeHtml(l.time)}</td><td>${escapeHtml(l.student.name)}</td>
                    <td>Prof. ${escapeHtml(l.teacher.name)}</td><td>${escapeHtml(l.instrument.name)}</td>
                    <td>${statusBadge(l.status)}</td>
                    <td><a class="btn-icon" href="gerenciamento.html" title="Gerenciar" aria-label="Gerenciar aula"><i class="fas fa-eye"></i></a></td></tr>`).join('')
                : '<tr><td colspan="6" style="text-align:center;opacity:.7">Nenhuma aula agendada para hoje.</td></tr>';
        } catch (error) {
            tbody.innerHTML = `<tr><td colspan="6">${errorState(error.message)}</td></tr>`;
        }
    }

    // ---------- Alunos (busca + paginação reais) ----------
    const alunos = document.getElementById('alunos-corpo');
    const alunosState = { page: 1, search: '' };
    async function renderAlunos() {
        await carregar(alunos, async () => {
            const res = await apiRequest(`/users${queryString({ role: 'ALUNO', page: alunosState.page, limit: 8, search: alunosState.search, sortBy: 'createdAt', sortOrder: 'desc' })}`);
            alunos.innerHTML = `
                <form class="painel-form" id="alunos-busca" role="search">
                    ${fieldHtml('alunos-q', 'Buscar por nome ou e-mail', `<input id="alunos-q" type="search" value="${escapeHtml(alunosState.search)}" maxlength="100">`)}
                    <div><button class="painel-btn primario" type="submit">Buscar</button></div>
                </form>
                ${res.data.length ? `<div class="painel-rolagem"><table class="painel-tabela"><thead><tr><th>Nome</th><th>Cadastro</th><th>E-mail</th><th>Situação</th><th>Ação</th></tr></thead><tbody>
                ${res.data.map((u) => `<tr><td>${escapeHtml(u.name)}</td><td>${formatDateBR(String(u.createdAt).slice(0, 10))}</td><td>${escapeHtml(u.email)}</td>
                    <td>${u.active === false ? 'Desativado' : 'Ativo'}</td>
                    <td>${u.active === false ? '' : `<button type="button" class="painel-btn perigo pequeno" data-remove="${u.id}" data-name="${escapeHtml(u.name)}">Excluir</button>`}</td></tr>`).join('')}
                </tbody></table></div>` : emptyState('Nenhum aluno encontrado.')}
                ${paginationHtml(res.pagination)}`;
        });
    }
    alunos.addEventListener('submit', (e) => {
        if (e.target.id !== 'alunos-busca') return;
        e.preventDefault();
        alunosState.search = document.getElementById('alunos-q').value.trim();
        alunosState.page = 1;
        renderAlunos();
    });
    alunos.addEventListener('click', async (e) => {
        const pageBtn = e.target.closest('[data-page]');
        if (pageBtn) { alunosState.page = Number(pageBtn.dataset.page); return renderAlunos(); }
        const rm = e.target.closest('[data-remove]');
        if (!rm) return;
        if (!confirm(`Excluir ${rm.dataset.name}? Se houver aulas, matrículas ou registros, o aluno será apenas desativado e o histórico será mantido.`)) return;
        await acao(rm, async () => {
            const res = await apiRequest(`/users/${rm.dataset.remove}`, { method: 'DELETE' });
            showToast(res?.deactivated ? 'Aluno desativado (histórico preservado).' : 'Aluno excluído.', 'success');
            await renderAlunos();
            renderAudit();
        });
    });
    renderAlunos();

    // ---------- Professores ----------
    const profs = document.getElementById('professores-corpo');
    carregar(profs, async () => {
        const teachers = await apiRequest('/users?role=PROFESSOR');
        profs.innerHTML = teachers.length
            ? `<div class="painel-rolagem"><table class="painel-tabela"><thead><tr><th>Nome</th><th>E-mail</th><th>Situação</th><th>Disponibilidade</th></tr></thead><tbody>
               ${teachers.map((t) => `<tr><td>${escapeHtml(t.name)}</td><td>${escapeHtml(t.email)}</td><td>${t.active === false ? 'Desativado' : 'Ativo'}</td>
               <td><button type="button" class="painel-btn pequeno" data-avail="${t.id}">Ver janelas</button><div id="avail-${t.id}"></div></td></tr>`).join('')}</tbody></table></div>`
            : emptyState('Nenhum professor cadastrado.');
    });
    profs.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-avail]');
        if (!btn) return;
        const box = document.getElementById(`avail-${btn.dataset.avail}`);
        await acao(btn, async () => {
            const rows = await apiRequest(`/availability?teacherId=${btn.dataset.avail}`);
            box.innerHTML = rows.length
                ? `<ul class="lista-simples">${rows.map((r) => `<li>${r.weekday !== null ? WEEKDAYS[r.weekday] : formatDateBR(r.date)} · ${r.startTime}–${r.endTime} ${r.available ? '' : '(bloqueio)'} ${r.active ? '' : '(inativa)'}</li>`).join('')}</ul>`
                : emptyState('Sem janelas cadastradas: vale a grade padrão (08:00 às 18:00).');
        });
    });

    // ---------- Matrículas ----------
    const enr = document.getElementById('matriculas-corpo');
    const enrState = { page: 1, status: '' };
    let lookups = { students: [], teachers: [], instruments: [] };
    async function renderEnrollments() {
        await carregar(enr, async () => {
            const [res, students, teachers, instruments] = await Promise.all([
                apiRequest(`/enrollments${queryString({ page: enrState.page, limit: 8, status: enrState.status, sortBy: 'enrolledAt', sortOrder: 'desc' })}`),
                apiRequest('/users?role=ALUNO'), apiRequest('/users/teachers'), apiRequest('/instruments'),
            ]);
            lookups = { students: students.filter((s) => s.active !== false), teachers, instruments };
            enr.innerHTML = `
                <form class="painel-form" id="matricula-form">
                    ${fieldHtml('m-aluno', 'Aluno', `<select id="m-aluno" required>${optionList(lookups.students, 'Selecione')}</select>`)}
                    ${fieldHtml('m-prof', 'Professor', `<select id="m-prof" required>${optionList(teachers, 'Selecione')}</select>`)}
                    ${fieldHtml('m-inst', 'Instrumento', `<select id="m-inst" required>${optionList(instruments, 'Selecione')}</select>`)}
                    ${fieldHtml('m-obs', 'Observações', '<input id="m-obs" maxlength="500">')}
                    <div><button type="submit" class="painel-btn primario">Matricular</button></div>
                </form>
                <form class="painel-form" id="matricula-filtro">
                    ${fieldHtml('m-status', 'Filtrar por situação', `<select id="m-status"><option value="">Todas</option>${['ATIVA', 'SUSPENSA', 'ENCERRADA'].map((s) => `<option value="${s}" ${enrState.status === s ? 'selected' : ''}>${ENROLLMENT_LABEL[s]}</option>`).join('')}</select>`)}
                </form>
                ${res.data.length ? `<div class="painel-rolagem"><table class="painel-tabela"><thead><tr><th>Aluno</th><th>Professor</th><th>Instrumento</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
                ${res.data.map((e) => `<tr><td>${escapeHtml(e.student.name)}</td><td>${escapeHtml(e.teacher.name)}</td><td>${escapeHtml(e.instrument.name)}</td>
                    <td>${ENROLLMENT_LABEL[e.status]}</td><td>${e.status === 'ENCERRADA' ? '—' : `
                    ${e.status === 'ATIVA' ? `<button type="button" class="painel-btn pequeno" data-status="SUSPENSA" data-id="${e.id}">Suspender</button>` : `<button type="button" class="painel-btn pequeno" data-status="ATIVA" data-id="${e.id}">Reativar</button>`}
                    <button type="button" class="painel-btn perigo pequeno" data-status="ENCERRADA" data-id="${e.id}">Encerrar</button>`}</td></tr>`).join('')}
                </tbody></table></div>` : emptyState('Nenhuma matrícula encontrada.')}
                ${paginationHtml(res.pagination)}
                <p class="formulas">Alunos com matrícula só agendam aulas com o professor e instrumento da matrícula ativa. Alunos sem matrícula continuam agendando normalmente.</p>`;
        });
    }
    enr.addEventListener('submit', async (e) => {
        if (e.target.id !== 'matricula-form') return;
        e.preventDefault();
        const ok = await acao(e.submitter, () => apiRequest('/enrollments', { method: 'POST', body: {
            studentId: Number(document.getElementById('m-aluno').value), teacherId: Number(document.getElementById('m-prof').value),
            instrumentId: Number(document.getElementById('m-inst').value), notes: document.getElementById('m-obs').value.trim() || undefined,
        } }), 'Matrícula realizada.');
        if (ok) { renderEnrollments(); renderAudit(); }
    });
    enr.addEventListener('change', (e) => { if (e.target.id === 'm-status') { enrState.status = e.target.value; enrState.page = 1; renderEnrollments(); } });
    enr.addEventListener('click', async (e) => {
        const pageBtn = e.target.closest('[data-page]');
        if (pageBtn) { enrState.page = Number(pageBtn.dataset.page); return renderEnrollments(); }
        const btn = e.target.closest('[data-status]');
        if (!btn) return;
        if (btn.dataset.status === 'ENCERRADA' && !confirm('Encerrar esta matrícula? Esta ação não pode ser desfeita (o histórico é mantido).')) return;
        const ok = await acao(btn, () => apiRequest(`/enrollments/${btn.dataset.id}`, { method: 'PATCH', body: { status: btn.dataset.status } }), 'Matrícula atualizada.');
        if (ok) { renderEnrollments(); renderAudit(); }
    });
    renderEnrollments();

    // ---------- Relatórios (indicadores com filtro de período) ----------
    const rel = document.getElementById('relatorios-corpo');
    async function renderReport(period = {}) {
        await carregar(rel, async () => {
            const s = await apiRequest(`/dashboard/summary${queryString(period)}`);
            rel.innerHTML = `
                <form class="painel-form" id="relatorio-form">
                    ${fieldHtml('r-ini', 'De', `<input id="r-ini" type="date" value="${escapeHtml(period.startDate || '')}">`)}
                    ${fieldHtml('r-fim', 'Até', `<input id="r-fim" type="date" value="${escapeHtml(period.endDate || '')}">`)}
                    <div><button class="painel-btn primario" type="submit">Aplicar período</button> <button class="painel-btn" type="button" id="r-limpar">Limpar</button></div>
                </form>
                <div class="painel-grid">${lessonKpis(s)}</div>
                <h4 style="margin-top:1.25rem">Professores com mais aulas</h4>
                ${bars(s.topTeachers, { label: 'name', value: 'lessons' })}
                ${formulasHtml(s.formulas)}`;
        });
    }
    rel.addEventListener('submit', (e) => {
        if (e.target.id !== 'relatorio-form') return;
        e.preventDefault();
        const startDate = document.getElementById('r-ini').value;
        const endDate = document.getElementById('r-fim').value;
        if (startDate && endDate && startDate > endDate) return showToast('A data inicial deve ser anterior à final.', 'error');
        renderReport({ startDate, endDate });
    });
    rel.addEventListener('click', (e) => { if (e.target.id === 'r-limpar') renderReport(); });
    renderReport();

    // ---------- Auditoria ----------
    const aud = document.getElementById('auditoria-corpo');
    const audState = { page: 1 };
    async function renderAudit() {
        await carregar(aud, async () => {
            const res = await apiRequest(`/audit-logs${queryString({ page: audState.page, limit: 8 })}`);
            aud.innerHTML = res.data.length
                ? `<div class="painel-rolagem"><table class="painel-tabela"><thead><tr><th>Quando</th><th>Operação</th><th>Recurso</th><th>Responsável</th></tr></thead><tbody>
                   ${res.data.map((a) => `<tr><td>${escapeHtml(new Date(a.createdAt).toLocaleString('pt-BR'))}</td><td>${escapeHtml(a.action)}</td><td>${escapeHtml(a.resource)} #${escapeHtml(a.resourceId ?? '')}</td><td>#${escapeHtml(a.actorId ?? '—')}</td></tr>`).join('')}</tbody></table></div>${paginationHtml(res.pagination)}`
                : emptyState('Nenhuma operação sensível registrada ainda.');
        });
    }
    aud.addEventListener('click', (e) => {
        const pageBtn = e.target.closest('[data-page]');
        if (pageBtn) { audState.page = Number(pageBtn.dataset.page); renderAudit(); }
    });
    renderAudit();
    void main;
})();
