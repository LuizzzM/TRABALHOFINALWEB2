// Painel do aluno: próxima aula, aulas, evolução, atividades, materiais e matrículas — dados reais.
(async () => {
    const me = await requireRole(['ALUNO']);
    document.getElementById('aluno-boas-vindas').textContent = `Bem-vindo(a), ${me.name.split(' ')[0]}! 🎵`;
    const nameEl = document.getElementById('aluno-nome');
    if (nameEl) nameEl.textContent = `Olá, ${me.name.split(' ')[0]}!`;

    const MONTHS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'];
    const WEEK = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];
    const MATERIAL_ICON = { LINK: 'link', PARTITURA: 'music', EXERCICIO: 'dumbbell', REFERENCIA: 'book-open' };
    const classesBox = document.querySelector('#minhas-aulas .classes-list');
    const historyBox = document.getElementById('historico-aulas');
    const nextBox = document.getElementById('proxima-aula');

    const lessonItem = (l, withCancel) => {
        const [, month, day] = l.date.split('-');
        return `
        <div class="class-item">
            <div class="class-date"><span class="day">${day}</span><span class="month">${MONTHS[Number(month) - 1]}</span></div>
            <div class="class-details">
                <h4>${escapeHtml(l.instrument.name)}</h4>
                <p>${formatDateBR(l.date)}, ${escapeHtml(l.time)} - Prof. ${escapeHtml(l.teacher.name)}</p>
            </div>
            <div class="class-status">${statusBadge(l.status)}
                ${withCancel && l.status === 'AGENDADA' ? `<button type="button" class="btn-small" data-cancel="${l.id}">Cancelar</button>` : ''}
            </div>
        </div>`;
    };

    async function render() {
        try {
            const [summary, materials] = await Promise.all([
                apiRequest('/dashboard/summary'),
                apiRequest('/materials'),
            ]);

            // Indicadores no banner
            const l = summary.lessons;
            document.getElementById('aluno-kpis').innerHTML = `
                <div class="stat"><h3>${l.concluidas}</h3><p>Aulas Concluídas</p></div>
                <div class="stat"><h3>${l.faltas}</h3><p>Faltas</p></div>
                <div class="stat"><h3>${pctText(summary.indicators.presenceRate)}</h3><p>Frequência</p></div>`;

            // Próxima aula
            const next = summary.upcomingLessons[0];
            nextBox.innerHTML = next ? `
                <div class="class-info">
                    <h3>Aula de ${escapeHtml(next.instrument.name)}</h3>
                    <p><i class="fas fa-user-tie" aria-hidden="true"></i> Prof. ${escapeHtml(next.teacher.name)}</p>
                    <p><i class="fas fa-calendar-alt" aria-hidden="true"></i> ${WEEK[new Date(`${next.date}T00:00:00`).getDay()]}, ${formatDateBR(next.date)}</p>
                    <p><i class="fas fa-clock" aria-hidden="true"></i> ${escapeHtml(next.time)}</p>
                </div>
                <div class="class-actions"><button type="button" class="btn-secondary" data-cancel="${next.id}"><i class="fas fa-calendar-times" aria-hidden="true"></i> Cancelar aula</button></div>`
                : `${emptyState('Você não tem aulas agendadas.')}<div class="class-actions"><button type="button" class="btn-primary" onclick="abrirModalAgendarAula()">Agendar aula</button></div>`;

            // Minhas aulas (próximas) e histórico
            const items = summary.upcomingLessons;
            classesBox.innerHTML = items.length ? items.map((x) => lessonItem(x, true)).join('')
                : emptyState('Você não tem aulas agendadas. Use o botão "Agendar".');
            historyBox.innerHTML = summary.lessonHistory.length ? summary.lessonHistory.map((x) => lessonItem(x, false)).join('') : emptyState('Ainda não há aulas no histórico.');

            // Evolução musical e feedbacks
            document.getElementById('evolucao-aluno').innerHTML = summary.progress.length
                ? `<ul class="lista-simples">${summary.progress.map((p) => `<li>
                    <strong>${escapeHtml(p.instrument.name)}</strong> · ${formatDateBR(String(p.createdAt).slice(0, 10))} · Prof. ${escapeHtml(p.teacher.name)} ${stars(p.rating)}<br>
                    ${escapeHtml(p.content)}
                    ${p.skills ? `<br><em>Habilidades:</em> ${escapeHtml(p.skills)}` : ''}
                    ${p.difficulties ? `<br><em>Dificuldades:</em> ${escapeHtml(p.difficulties)}` : ''}
                    ${p.feedback ? `<br><em>Feedback:</em> ${escapeHtml(p.feedback)}` : ''}</li>`).join('')}</ul>`
                : emptyState('Seu professor ainda não registrou sua evolução. Os registros aparecem aqui depois das aulas concluídas.');

            document.getElementById('atividades-aluno').innerHTML = summary.recommendedActivities.length
                ? `<ul class="lista-simples">${summary.recommendedActivities.map((a) => `<li>${escapeHtml(a.text)}<br><small style="opacity:.65">${formatDateBR(String(a.createdAt).slice(0, 10))}</small></li>`).join('')}</ul>`
                : emptyState('Nenhuma atividade recomendada no momento.');

            // Materiais
            document.getElementById('materiais-aluno').innerHTML = materials.length
                ? materials.map((m) => `<a class="material-item" href="${escapeHtml(m.url)}" target="_blank" rel="noopener noreferrer">
                    <i class="fas fa-${MATERIAL_ICON[m.type]}" aria-hidden="true"></i><span>${escapeHtml(m.title)} (${escapeHtml(m.instrument?.name || MATERIAL_TYPES[m.type])})</span></a>`).join('')
                : emptyState('Nenhum material disponível para os seus instrumentos.');

            // Matrículas
            document.getElementById('matriculas-aluno').innerHTML = summary.enrollments.length
                ? `<ul class="lista-simples">${summary.enrollments.map((e) => `<li><strong>${escapeHtml(e.instrument.name)}</strong> com Prof. ${escapeHtml(e.teacher.name)} — ${ENROLLMENT_LABEL[e.status]}</li>`).join('')}</ul>`
                : emptyState('Você ainda não possui matrícula registrada. Você pode agendar aulas normalmente.');
        } catch (error) {
            for (const box of [classesBox, nextBox, document.getElementById('evolucao-aluno'), document.getElementById('atividades-aluno'), document.getElementById('matriculas-aluno')]) {
                box.innerHTML = errorState(error.message);
            }
            showToast(error.message, 'error');
        }
    }

    async function cancel(event) {
        const btn = event.target.closest('[data-cancel]');
        if (!btn || !confirm('Cancelar esta aula?')) return;
        await acao(btn, async () => {
            await apiRequest(`/lessons/${btn.dataset.cancel}`, { method: 'PATCH', body: { status: 'CANCELADA' } });
            await render();
        }, 'Aula cancelada.');
    }
    classesBox.addEventListener('click', cancel);
    nextBox.addEventListener('click', cancel);

    const toggle = document.getElementById('ver-historico');
    toggle.addEventListener('click', () => {
        const open = historyBox.hidden;
        historyBox.hidden = !open;
        toggle.setAttribute('aria-expanded', String(open));
        toggle.textContent = open ? 'Ocultar histórico' : 'Ver histórico de aulas';
    });

    // Recarrega depois que o aluno agenda uma nova aula.
    window.addEventListener('lesson:created', render);
    render();
})();
