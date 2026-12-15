// Painel do professor: contadores, agenda, alunos, disponibilidade, evolução pedagógica,
// materiais e indicadores — tudo vindo da API (nenhum dado fictício).
(async () => {
    const me = await requireRole(['PROFESSOR']);
    document.getElementById('prof-boas-vindas').textContent = `Bem-vindo(a), ${me.name}!`;
    const setText = (id, value) => { const el = document.getElementById(id); if (el) el.textContent = String(value); };

    const today = todayISO();
    const monthStart = `${today.slice(0, 7)}-01`;
    const [yy, mm] = today.split('-').map(Number);
    const monthEnd = `${today.slice(0, 7)}-${String(new Date(yy, mm, 0).getDate()).padStart(2, '0')}`;

    // ---------- Contadores, agenda e alunos ----------
    const agenda = document.querySelector('#agenda .agenda-list');
    const alunosBox = document.querySelector('#alunos .alunos-list');

    async function renderOverview() {
        try {
            const [summary, todayLessons, monthLessons, enrollments, allLessons] = await Promise.all([
                apiRequest('/dashboard/summary'),
                apiRequest(`/lessons?date=${today}`),
                apiRequest(`/lessons${queryString({ startDate: monthStart, endDate: monthEnd })}`),
                apiRequest('/enrollments'),
                apiRequest('/lessons'),
            ]);
            setText('totalAlunos', summary.students.length);
            setText('aulasHoje', todayLessons.filter((l) => l.status === 'AGENDADA').length);
            setText('aulasMes', monthLessons.filter((l) => l.status !== 'CANCELADA').length);
            setText('registrosEvolucao', summary.progressRecords);

            const shown = todayLessons.filter((l) => l.status !== 'CANCELADA');
            agenda.innerHTML = shown.length ? shown.map((l) => `
                <div class="agenda-item">
                    <div class="agenda-time">${escapeHtml(l.time)}</div>
                    <div class="agenda-info">
                        <strong>${escapeHtml(l.student.name)}</strong> - ${escapeHtml(l.instrument.name)} ${statusBadge(l.status)}
                        ${l.notes ? `<br>${escapeHtml(l.notes)}` : ''}
                        ${l.status === 'AGENDADA' ? `<div style="margin-top:.4rem">
                            <button type="button" class="painel-btn pequeno" data-lesson="${l.id}" data-to="CONCLUIDA">Concluir</button>
                            <button type="button" class="painel-btn pequeno" data-lesson="${l.id}" data-to="FALTA">Marcar falta</button>
                            <button type="button" class="painel-btn perigo pequeno" data-lesson="${l.id}" data-to="CANCELADA">Cancelar</button></div>` : ''}
                    </div>
                </div>`).join('') : emptyState('Nenhuma aula agendada para hoje.');

            const byStudent = new Map();
            for (const l of allLessons.filter((x) => x.status !== 'CANCELADA')) {
                const e = byStudent.get(l.student.id) || { name: l.student.name, instruments: new Set(), lessons: 0 };
                e.instruments.add(l.instrument.name); e.lessons += 1; byStudent.set(l.student.id, e);
            }
            for (const en of enrollments.filter((x) => x.status === 'ATIVA')) {
                const e = byStudent.get(en.studentId) || { name: en.student.name, instruments: new Set(), lessons: 0 };
                e.instruments.add(en.instrument.name); byStudent.set(en.studentId, e);
            }
            alunosBox.innerHTML = byStudent.size ? [...byStudent.values()].map((s) => `
                <div class="aluno-item"><div class="aluno-info">
                    <div class="aluno-nome">${escapeHtml(s.name)}</div>
                    <div class="aluno-instrumento">${escapeHtml([...s.instruments].join(', '))} · ${s.lessons} aula(s)</div>
                </div></div>`).join('') : emptyState('Você ainda não tem alunos com aulas ou matrícula.');
        } catch (error) {
            agenda.innerHTML = errorState(error.message);
            alunosBox.innerHTML = errorState(error.message);
        }
    }

    agenda.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-lesson]');
        if (!btn) return;
        const label = { CONCLUIDA: 'concluir', FALTA: 'marcar falta em', CANCELADA: 'cancelar' }[btn.dataset.to];
        if (!confirm(`Deseja ${label} esta aula? Estados finais não podem ser revertidos.`)) return;
        const ok = await acao(btn, () => apiRequest(`/lessons/${btn.dataset.lesson}`, { method: 'PATCH', body: { status: btn.dataset.to } }), 'Aula atualizada.');
        if (ok) { renderOverview(); renderProgress(); renderIndicators(); }
    });

    // ---------- Disponibilidade ----------
    const dispo = document.getElementById('disponibilidade-corpo');
    async function renderAvailability() {
        await carregar(dispo, async () => {
            const rows = await apiRequest('/availability');
            dispo.innerHTML = `
                <p class="formulas" style="margin-top:0">${rows.length ? 'Você só recebe agendamentos dentro das janelas ativas (menos os bloqueios).' : 'Sem janelas cadastradas: vale a grade padrão (08:00 às 18:00). Ao criar a primeira janela, apenas os horários cadastrados ficam disponíveis.'} Aulas já agendadas não são afetadas por mudanças.</p>
                <form class="painel-form" id="dispo-form">
                    ${fieldHtml('d-escopo', 'Tipo de janela', '<select id="d-escopo"><option value="weekday">Semanal (todo dia da semana)</option><option value="date">Data específica</option></select>')}
                    <div id="d-dia-box">${fieldHtml('d-dia', 'Dia da semana', `<select id="d-dia">${WEEKDAYS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select>`)}</div>
                    ${fieldHtml('d-ini', 'Início', '<input id="d-ini" type="time" value="09:00" required>')}
                    ${fieldHtml('d-fim', 'Fim', '<input id="d-fim" type="time" value="12:00" required>')}
                    ${fieldHtml('d-tipo', 'Situação', '<select id="d-tipo"><option value="true">Disponível</option><option value="false">Indisponível (bloqueio)</option></select>')}
                    <div><button type="submit" class="painel-btn primario">Adicionar janela</button></div>
                </form>
                ${rows.length ? `<div class="painel-rolagem"><table class="painel-tabela"><thead><tr><th>Quando</th><th>Horário</th><th>Tipo</th><th>Situação</th><th>Ações</th></tr></thead><tbody>
                ${rows.map((r) => `<tr><td>${r.weekday !== null ? WEEKDAYS[r.weekday] : formatDateBR(r.date)}</td><td>${r.startTime}–${r.endTime}</td>
                    <td>${r.available ? 'Disponível' : 'Bloqueio'}</td><td>${r.active ? 'Ativa' : 'Inativa'}</td>
                    <td><button type="button" class="painel-btn pequeno" data-toggle="${r.id}" data-active="${r.active}">${r.active ? 'Desativar' : 'Ativar'}</button>
                    <button type="button" class="painel-btn perigo pequeno" data-del="${r.id}">Remover</button></td></tr>`).join('')}</tbody></table></div>` : emptyState('Nenhuma janela cadastrada.')}`;
        });
    }
    dispo.addEventListener('change', (e) => {
        if (e.target.id !== 'd-escopo') return;
        document.getElementById('d-dia-box').innerHTML = e.target.value === 'date'
            ? fieldHtml('d-dia', 'Data', `<input id="d-dia" type="date" min="${today}" required>`)
            : fieldHtml('d-dia', 'Dia da semana', `<select id="d-dia">${WEEKDAYS.map((n, i) => `<option value="${i}">${n}</option>`).join('')}</select>`);
    });
    dispo.addEventListener('submit', async (e) => {
        if (e.target.id !== 'dispo-form') return;
        e.preventDefault();
        const byDate = document.getElementById('d-escopo').value === 'date';
        const body = {
            startTime: document.getElementById('d-ini').value, endTime: document.getElementById('d-fim').value,
            available: document.getElementById('d-tipo').value === 'true',
            ...(byDate ? { date: document.getElementById('d-dia').value } : { weekday: Number(document.getElementById('d-dia').value) }),
        };
        const ok = await acao(e.submitter, () => apiRequest('/availability', { method: 'POST', body }), 'Janela adicionada.');
        if (ok) renderAvailability();
    });
    dispo.addEventListener('click', async (e) => {
        const toggle = e.target.closest('[data-toggle]');
        const del = e.target.closest('[data-del]');
        if (toggle) {
            const ok = await acao(toggle, () => apiRequest(`/availability/${toggle.dataset.toggle}`, { method: 'PATCH', body: { active: toggle.dataset.active !== 'true' } }), 'Janela atualizada.');
            if (ok) renderAvailability();
        } else if (del && confirm('Remover esta janela? As aulas já agendadas continuam valendo.')) {
            const ok = await acao(del, () => apiRequest(`/availability/${del.dataset.del}`, { method: 'DELETE' }), 'Janela removida.');
            if (ok) renderAvailability();
        }
    });

    // ---------- Evolução pedagógica ----------
    const prog = document.getElementById('evolucao-corpo');
    let editing = null;
    async function renderProgress() {
        await carregar(prog, async () => {
            const [records, done] = await Promise.all([apiRequest('/progress'), apiRequest('/lessons?status=CONCLUIDA')]);
            const used = new Set(records.map((r) => r.lessonId).filter(Boolean));
            const free = done.filter((l) => !used.has(l.id));
            const r = editing ? records.find((x) => x.id === editing) : null;
            prog.innerHTML = `
                <form class="painel-form" id="prog-form">
                    ${r ? `<p class="campo-largo"><strong>Editando registro #${r.id}</strong> de ${escapeHtml(r.student.name)} (aluno e aula não podem ser alterados).</p>`
                        : fieldHtml('p-aula', 'Aula concluída', `<select id="p-aula" required><option value="">${free.length ? 'Selecione a aula' : 'Nenhuma aula concluída sem registro'}</option>${free.map((l) => `<option value="${l.id}">${formatDateBR(l.date)} ${l.time} — ${escapeHtml(l.student.name)} (${escapeHtml(l.instrument.name)})</option>`).join('')}</select>`, true)}
                    ${fieldHtml('p-conteudo', 'Conteúdo trabalhado *', `<textarea id="p-conteudo" required minlength="3" maxlength="2000">${r ? escapeHtml(r.content) : ''}</textarea>`, true)}
                    ${fieldHtml('p-hab', 'Habilidades desenvolvidas', `<input id="p-hab" maxlength="1000" value="${r ? escapeHtml(r.skills || '') : ''}">`)}
                    ${fieldHtml('p-dif', 'Dificuldades identificadas', `<input id="p-dif" maxlength="1000" value="${r ? escapeHtml(r.difficulties || '') : ''}">`)}
                    ${fieldHtml('p-fb', 'Feedback pedagógico', `<input id="p-fb" maxlength="2000" value="${r ? escapeHtml(r.feedback || '') : ''}">`)}
                    ${fieldHtml('p-ativ', 'Atividades recomendadas', `<input id="p-ativ" maxlength="1000" value="${r ? escapeHtml(r.recommendedActivities || '') : ''}">`)}
                    ${fieldHtml('p-nota', 'Avaliação (1 a 5)', `<select id="p-nota"><option value="">Sem nota</option>${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${r?.rating === n ? 'selected' : ''}>${n}</option>`).join('')}</select>`)}
                    <div><button type="submit" class="painel-btn primario">${r ? 'Salvar alterações' : 'Registrar evolução'}</button>
                    ${r ? '<button type="button" class="painel-btn" id="p-cancelar">Cancelar edição</button>' : ''}</div>
                </form>
                ${records.length ? `<ul class="lista-simples">${records.map((x) => `<li>
                    <strong>${escapeHtml(x.student.name)}</strong> · ${escapeHtml(x.instrument.name)} · ${formatDateBR(String(x.createdAt).slice(0, 10))} ${stars(x.rating)}<br>
                    ${escapeHtml(x.content)}${x.feedback ? `<br><em>Feedback:</em> ${escapeHtml(x.feedback)}` : ''}${x.recommendedActivities ? `<br><em>Atividades:</em> ${escapeHtml(x.recommendedActivities)}` : ''}
                    <br><button type="button" class="painel-btn pequeno" data-edit="${x.id}">Editar</button></li>`).join('')}</ul>` : emptyState('Nenhum registro de evolução ainda. Conclua uma aula para registrar.')}`;
        });
    }
    prog.addEventListener('submit', async (e) => {
        if (e.target.id !== 'prog-form') return;
        e.preventDefault();
        const val = (id) => document.getElementById(id).value.trim();
        const body = {
            content: val('p-conteudo'), skills: val('p-hab') || undefined, difficulties: val('p-dif') || undefined,
            feedback: val('p-fb') || undefined, recommendedActivities: val('p-ativ') || undefined,
            rating: val('p-nota') ? Number(val('p-nota')) : undefined,
        };
        const ok = editing
            ? await acao(e.submitter, () => apiRequest(`/progress/${editing}`, { method: 'PATCH', body }), 'Registro atualizado.')
            : await acao(e.submitter, () => apiRequest('/progress', { method: 'POST', body: { ...body, lessonId: Number(val('p-aula')) } }), 'Evolução registrada.');
        if (ok) { editing = null; renderProgress(); renderOverview(); renderIndicators(); }
    });
    prog.addEventListener('click', (e) => {
        const edit = e.target.closest('[data-edit]');
        if (edit) { editing = Number(edit.dataset.edit); renderProgress(); prog.scrollIntoView({ behavior: 'smooth' }); }
        if (e.target.id === 'p-cancelar') { editing = null; renderProgress(); }
    });

    // ---------- Materiais ----------
    const mats = document.getElementById('materiais-corpo');
    async function renderMaterials() {
        await carregar(mats, async () => {
            const [list, instruments] = await Promise.all([apiRequest('/materials'), apiRequest('/instruments')]);
            mats.innerHTML = `
                <form class="painel-form" id="mat-form">
                    ${fieldHtml('mt-titulo', 'Título *', '<input id="mt-titulo" required minlength="3" maxlength="120">')}
                    ${fieldHtml('mt-tipo', 'Tipo', `<select id="mt-tipo">${Object.entries(MATERIAL_TYPES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>`)}
                    ${fieldHtml('mt-inst', 'Instrumento', `<select id="mt-inst" required>${optionList(instruments, 'Selecione')}</select>`)}
                    ${fieldHtml('mt-url', 'Link (https://…) *', '<input id="mt-url" type="url" required maxlength="500" placeholder="https://">')}
                    <div><button type="submit" class="painel-btn primario">Cadastrar</button></div>
                </form>
                ${list.length ? `<ul class="lista-simples">${list.map((m) => `<li><strong>${escapeHtml(m.title)}</strong> · ${MATERIAL_TYPES[m.type]} · ${escapeHtml(m.instrument?.name || '')}<br>
                    <a href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(m.url)}</a>
                    <br><button type="button" class="painel-btn perigo pequeno" data-mdel="${m.id}">Excluir</button></li>`).join('')}</ul>` : emptyState('Nenhum material cadastrado.')}`;
        });
    }
    mats.addEventListener('submit', async (e) => {
        if (e.target.id !== 'mat-form') return;
        e.preventDefault();
        const ok = await acao(e.submitter, () => apiRequest('/materials', { method: 'POST', body: {
            title: document.getElementById('mt-titulo').value.trim(), type: document.getElementById('mt-tipo').value,
            url: document.getElementById('mt-url').value.trim(), instrumentId: Number(document.getElementById('mt-inst').value),
        } }), 'Material cadastrado.');
        if (ok) renderMaterials();
    });
    mats.addEventListener('click', async (e) => {
        const del = e.target.closest('[data-mdel]');
        if (!del || !confirm('Excluir este material?')) return;
        const ok = await acao(del, () => apiRequest(`/materials/${del.dataset.mdel}`, { method: 'DELETE' }), 'Material excluído.');
        if (ok) renderMaterials();
    });

    // ---------- Indicadores ----------
    const ind = document.getElementById('indicadores-corpo');
    async function renderIndicators() {
        await carregar(ind, async () => {
            const s = await apiRequest('/dashboard/summary');
            ind.innerHTML = `<div class="painel-grid">${lessonKpis(s)}${kpi(s.indicators.averageRating ?? '—', 'Avaliação média', 'média das notas dos seus registros')}${kpi(s.progressRecords, 'Registros de evolução')}</div>${formulasHtml(s.formulas)}`;
        });
    }

    renderOverview(); renderAvailability(); renderProgress(); renderMaterials(); renderIndicators();
})();
