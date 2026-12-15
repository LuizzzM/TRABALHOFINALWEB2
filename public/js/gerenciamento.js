// Gerenciamento de aulas (professor e administrador): resumo, calendário, lista e alunos — dados reais.
(async () => {
    const me = await requireRole(['PROFESSOR', 'ADMIN']);
    const isAdmin = me.role === 'ADMIN';
    const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
    const state = { date: '', instrumentId: '', page: 1, year: Number(todayISO().slice(0, 4)), month: Number(todayISO().slice(5, 7)) };
    const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = String(value); };
    const pad = (n) => String(n).padStart(2, '0');

    // ---------- Resumo ----------
    async function renderSummary() {
        try {
            const [summary, today, next, instruments] = await Promise.all([
                apiRequest('/dashboard/summary'),
                apiRequest(`/lessons?date=${todayISO()}`),
                apiRequest(`/lessons${queryString({ status: 'AGENDADA', startDate: todayISO(), sortBy: 'date', sortOrder: 'asc', page: 1, limit: 3 })}`),
                apiRequest('/instruments'),
            ]);
            setText('res-hoje', today.filter((l) => l.status === 'AGENDADA').length);
            setText('res-alunos', isAdmin ? summary.totals.activeStudents : summary.students.length);
            const n = next.data[0];
            setText('res-proxima', n ? `${n.date === todayISO() ? '' : `${formatDateBR(n.date).slice(0, 5)} `}${n.time}` : '—');
            setText('res-instrumentos', instruments.length);
        } catch (error) {
            showToast(error.message, 'error');
        }
    }

    // ---------- Filtro de instrumento ----------
    const filterInstrument = document.getElementById('filtro-instrumento');
    const filterDate = document.getElementById('filtro-data');
    try {
        const instruments = await apiRequest('/instruments');
        filterInstrument.innerHTML = optionList(instruments, 'Todos os Instrumentos');
    } catch (error) {
        showToast(error.message, 'error');
    }
    filterInstrument.addEventListener('change', () => { state.instrumentId = filterInstrument.value; state.page = 1; renderLessons(); });
    filterDate.addEventListener('change', () => { state.date = filterDate.value; state.page = 1; renderLessons(); });

    // ---------- Lista de aulas ----------
    const list = document.getElementById('aulas-lista');
    async function renderLessons() {
        await carregar(list, async () => {
            const res = await apiRequest(`/lessons${queryString({ instrumentId: state.instrumentId, date: state.date, startDate: state.date ? '' : todayISO(), sortBy: 'date', sortOrder: 'asc', page: state.page, limit: 6 })}`);
            list.innerHTML = res.data.length ? res.data.map((l) => `
                <div class="aula-card">
                    <div class="aula-info">
                        <h4>${escapeHtml(l.student.name)} ${statusBadge(l.status)}</h4>
                        <p><i class="fas fa-music" aria-hidden="true"></i> ${escapeHtml(l.instrument.name)}${isAdmin ? ` · Prof. ${escapeHtml(l.teacher.name)}` : ''}</p>
                        <p><i class="fas fa-clock" aria-hidden="true"></i> ${escapeHtml(l.time)}</p>
                        <p><i class="fas fa-calendar" aria-hidden="true"></i> ${formatDateBR(l.date)}</p>
                    </div>
                    ${l.status === 'AGENDADA' ? `<div class="aula-acoes">
                        <button type="button" class="painel-btn pequeno" data-lesson="${l.id}" data-to="CONCLUIDA" title="Concluir aula">Concluir</button>
                        <button type="button" class="painel-btn pequeno" data-lesson="${l.id}" data-to="FALTA" title="Marcar falta">Falta</button>
                        <button type="button" class="painel-btn perigo pequeno" data-lesson="${l.id}" data-to="CANCELADA" title="Cancelar aula">Cancelar</button>
                    </div>` : ''}
                </div>`).join('') + paginationHtml(res.pagination)
                : emptyState(state.date ? 'Nenhuma aula nesta data.' : 'Nenhuma aula agendada a partir de hoje.');
        });
    }
    list.addEventListener('click', async (e) => {
        const pageBtn = e.target.closest('[data-page]');
        if (pageBtn) { state.page = Number(pageBtn.dataset.page); return renderLessons(); }
        const btn = e.target.closest('[data-lesson]');
        if (!btn) return;
        const label = { CONCLUIDA: 'concluir', FALTA: 'marcar falta em', CANCELADA: 'cancelar' }[btn.dataset.to];
        if (!confirm(`Deseja ${label} esta aula? Estados finais não podem ser revertidos.`)) return;
        const ok = await acao(btn, () => apiRequest(`/lessons/${btn.dataset.lesson}`, { method: 'PATCH', body: { status: btn.dataset.to } }), 'Aula atualizada.');
        if (ok) refreshAll();
    });

    // ---------- Calendário (marca os dias que têm aulas de verdade) ----------
    const calendar = document.getElementById('calendario-widget');
    async function fetchMonthLessons() {
        const last = new Date(state.year, state.month, 0).getDate();
        const base = { startDate: `${state.year}-${pad(state.month)}-01`, endDate: `${state.year}-${pad(state.month)}-${pad(last)}`, limit: 100 };
        const all = [];
        for (let page = 1; page <= 10; page += 1) {
            const res = await apiRequest(`/lessons${queryString({ ...base, page })}`);
            all.push(...res.data);
            if (page >= res.pagination.totalPages) break;
        }
        return all;
    }
    async function renderCalendar() {
        let counts = {};
        try {
            for (const l of await fetchMonthLessons()) if (l.status !== 'CANCELADA') counts[l.date] = (counts[l.date] || 0) + 1;
        } catch (error) {
            showToast(error.message, 'error');
            counts = {};
        }
        const first = new Date(state.year, state.month - 1, 1).getDay();
        const days = new Date(state.year, state.month, 0).getDate();
        let cells = '';
        for (let i = 0; i < first; i += 1) cells += '<div class="calendar-day empty"></div>';
        for (let d = 1; d <= days; d += 1) {
            const iso = `${state.year}-${pad(state.month)}-${pad(d)}`;
            const n = counts[iso] || 0;
            cells += `<button type="button" class="calendar-day ${n ? 'has-class' : ''} ${iso === state.date ? 'selected' : ''}" data-date="${iso}" aria-label="${d} de ${MONTH_NAMES[state.month - 1]}: ${n} aula(s)">${d}</button>`;
        }
        calendar.innerHTML = `
            <div class="calendar-header">
                <button type="button" data-month="-1" aria-label="Mês anterior"><i class="fas fa-chevron-left" aria-hidden="true"></i></button>
                <h3>${MONTH_NAMES[state.month - 1]} ${state.year}</h3>
                <button type="button" data-month="1" aria-label="Próximo mês"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>
            </div>
            <div class="calendar-grid">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((d) => `<div class="calendar-day-header">${d}</div>`).join('')}${cells}</div>`;
    }
    calendar.addEventListener('click', (e) => {
        const nav = e.target.closest('[data-month]');
        if (nav) {
            const d = new Date(state.year, state.month - 1 + Number(nav.dataset.month), 1);
            state.year = d.getFullYear(); state.month = d.getMonth() + 1;
            return renderCalendar();
        }
        const day = e.target.closest('[data-date]');
        if (day) {
            state.date = state.date === day.dataset.date ? '' : day.dataset.date;
            filterDate.value = state.date;
            state.page = 1;
            renderCalendar(); renderLessons();
        }
    });

    // ---------- Alunos ----------
    const alunos = document.getElementById('alunos-tabela');
    const aState = { page: 1 };
    async function renderStudents() {
        await carregar(alunos, async () => {
            const [res, enrollments] = await Promise.all([
                apiRequest(`/users${queryString({ role: 'ALUNO', page: aState.page, limit: 8, sortBy: 'name' })}`),
                apiRequest('/enrollments'),
            ]);
            alunos.innerHTML = res.data.length ? `<div class="painel-rolagem"><table class="tabela-alunos"><thead><tr><th>Nome</th><th>Instrumento</th><th>Telefone</th><th>Email</th><th>Status</th>${isAdmin ? '<th>Ações</th>' : ''}</tr></thead><tbody>
                ${res.data.map((u) => {
                    const inst = [...new Set(enrollments.filter((e) => e.studentId === u.id && e.status === 'ATIVA').map((e) => e.instrument.name))];
                    return `<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(inst.join(', ') || '—')}</td><td>${escapeHtml(u.phone || '—')}</td><td>${escapeHtml(u.email)}</td>
                    <td><span class="badge ${u.active === false ? 'badge-cancelada' : 'badge-ativo'}">${u.active === false ? 'Desativado' : 'Ativo'}</span></td>
                    ${isAdmin ? `<td>${u.active === false ? '' : `<button type="button" class="painel-btn perigo pequeno" data-remove="${u.id}" data-name="${escapeHtml(u.name)}" aria-label="Excluir ${escapeHtml(u.name)}"><i class="fas fa-trash" aria-hidden="true"></i></button>`}</td>` : ''}</tr>`;
                }).join('')}</tbody></table></div>${paginationHtml(res.pagination)}` : emptyState('Nenhum aluno cadastrado.');
        });
    }
    alunos.addEventListener('click', async (e) => {
        const pageBtn = e.target.closest('[data-page]');
        if (pageBtn) { aState.page = Number(pageBtn.dataset.page); return renderStudents(); }
        const rm = e.target.closest('[data-remove]');
        if (!rm) return;
        if (!confirm(`Excluir ${rm.dataset.name}? Se houver aulas, matrículas ou registros, o aluno será apenas desativado e o histórico será mantido.`)) return;
        await acao(rm, async () => {
            const res = await apiRequest(`/users/${rm.dataset.remove}`, { method: 'DELETE' });
            showToast(res?.deactivated ? 'Aluno desativado (histórico preservado).' : 'Aluno excluído.', 'success');
            await renderStudents();
        });
    });

    // ---------- Horários do modal de agendamento (disponibilidade real do professor) ----------
    window.carregarHorariosDisponiveis = async function carregarHorariosDisponiveis() {
        const select = document.getElementById('horario');
        const date = document.getElementById('data').value;
        const teacherId = isAdmin ? document.getElementById('professor')?.value : me.id;
        if (!date || !teacherId) {
            select.innerHTML = '<option value="">Escolha a data' + (isAdmin ? ' e o professor' : '') + '</option>';
            return;
        }
        try {
            const slots = await apiRequest(`/lessons/availability?teacherId=${teacherId}&date=${date}`);
            const free = slots.filter((s) => s.available);
            select.innerHTML = free.length
                ? '<option value="">Selecione o horário</option>' + free.map((s) => `<option value="${s.time}">${s.time}</option>`).join('')
                : '<option value="">Sem horários livres nesta data</option>';
        } catch (error) {
            showToast(error.message, 'error');
        }
    };
    document.getElementById('data')?.addEventListener('change', window.carregarHorariosDisponiveis);
    document.getElementById('data')?.setAttribute('min', todayISO());
    document.addEventListener('change', (e) => { if (e.target.id === 'professor') window.carregarHorariosDisponiveis(); });

    function refreshAll() { renderSummary(); renderLessons(); renderCalendar(); }
    window.addEventListener('lesson:created', refreshAll);
    window.addEventListener('student:created', () => { renderStudents(); renderSummary(); });
    renderSummary(); renderLessons(); renderCalendar(); renderStudents();
})();
