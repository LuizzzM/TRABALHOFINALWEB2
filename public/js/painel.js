// Componentes compartilhados das telas de dados reais. Depende de api.js e ui.js.

const STATUS_BADGE = {
    AGENDADA: ['badge-agendado', 'Agendada'],
    CONCLUIDA: ['badge-concluida', 'Concluída'],
    CANCELADA: ['badge-cancelada', 'Cancelada'],
    FALTA: ['badge-falta', 'Falta'],
};
const ENROLLMENT_LABEL = { ATIVA: 'Ativa', SUSPENSA: 'Suspensa', ENCERRADA: 'Encerrada' };
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const MATERIAL_TYPES = { LINK: 'Link', PARTITURA: 'Partitura', EXERCICIO: 'Exercício', REFERENCIA: 'Referência' };

function statusBadge(status) {
    const [cls, label] = STATUS_BADGE[status] || ['', status];
    return `<span class="badge ${cls}">${escapeHtml(label)}</span>`;
}

// null/undefined (sem dados) vira "—"; nunca mostramos NaN nem números inventados.
const pctText = (value) => (value === null || value === undefined ? '—' : `${String(value).replace('.', ',')}%`);
const emptyState = (text) => `<p class="estado-vazio">${escapeHtml(text)}</p>`;
const errorState = (text) => `<p class="estado-erro" role="alert">${escapeHtml(text)}</p>`;
const stars = (n) => (n ? `<span class="estrelas" aria-label="${n} de 5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</span>` : '');

function queryString(params) {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '') q.set(k, v);
    const s = q.toString();
    return s ? `?${s}` : '';
}

// Cartão de indicador. `sub` é opcional (texto de apoio).
function kpi(value, label, sub) {
    return `<div class="painel-kpi"><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span>${sub ? `<small>${escapeHtml(sub)}</small>` : ''}</div>`;
}

// Gráfico de barras horizontais acessível (cada barra tem o valor em texto).
function bars(items, { label, value, suffix = '' }) {
    if (!items.length) return emptyState('Sem dados para exibir.');
    const max = Math.max(...items.map((i) => i[value]), 1);
    return items.map((i) => `
        <div class="barra-linha">
            <span>${escapeHtml(i[label])}</span>
            <div class="barra-trilho" aria-hidden="true"><div class="barra-preench" style="width:${Math.round((i[value] / max) * 100)}%"></div></div>
            <strong>${escapeHtml(i[value])}${escapeHtml(suffix)}</strong>
        </div>`).join('');
}

function formulasHtml(formulas) {
    return `<dl class="formulas">${Object.entries(formulas || {}).map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`).join('')}</dl>`;
}

// Cria (ou reaproveita) uma seção com título e devolve o corpo. Mantém o visual do site.
function ensureSection({ id, title, icon, parent }) {
    let section = document.getElementById(id);
    if (!section) {
        section = document.createElement('section');
        section.id = id;
        section.className = 'painel-section';
        section.setAttribute('aria-labelledby', `${id}-titulo`);
        section.innerHTML = `<h3 id="${id}-titulo"><i class="fas fa-${icon}" aria-hidden="true"></i> ${escapeHtml(title)}</h3><div class="painel-corpo" aria-live="polite"></div>`;
        parent.appendChild(section);
    }
    return section.querySelector('.painel-corpo');
}

// Executa uma ação de carregamento mostrando "Carregando…" e, em caso de erro, a mensagem real
// (sem dados fictícios de reserva).
async function carregar(el, fn) {
    el.innerHTML = '<p class="estado-vazio">Carregando…</p>';
    try {
        await fn();
    } catch (error) {
        el.innerHTML = errorState(error.message || 'Não foi possível carregar os dados.');
    }
}

// Executa uma ação do usuário (botão): trata erro com toast e reabilita o botão.
async function acao(button, fn, okMessage) {
    if (button) button.disabled = true;
    try {
        await fn();
        if (okMessage) showToast(okMessage, 'success');
        return true;
    } catch (error) {
        showToast(error.message || 'Não foi possível concluir a ação.', 'error');
        return false;
    } finally {
        if (button) button.disabled = false;
    }
}

function optionList(items, placeholder, valueKey = 'id', labelKey = 'name') {
    return `<option value="">${escapeHtml(placeholder)}</option>` +
        items.map((i) => `<option value="${escapeHtml(i[valueKey])}">${escapeHtml(i[labelKey])}</option>`).join('');
}

// Paginação simples (Anterior / Próxima) para respostas { data, pagination }.
function paginationHtml(p) {
    return `<div class="painel-paginacao">
        <button type="button" class="painel-btn pequeno" data-page="${p.page - 1}" ${p.page <= 1 ? 'disabled' : ''}>Anterior</button>
        <span>Página ${p.page} de ${Math.max(p.totalPages, 1)} · ${p.total} registro(s)</span>
        <button type="button" class="painel-btn pequeno" data-page="${p.page + 1}" ${p.page >= p.totalPages ? 'disabled' : ''}>Próxima</button>
    </div>`;
}

function fieldHtml(id, label, control, wide) {
    return `<div${wide ? ' class="campo-largo"' : ''}><label for="${id}">${escapeHtml(label)}</label>${control}</div>`;
}

// Resumo de indicadores comum aos três perfis.
function lessonKpis(summary) {
    const l = summary.lessons;
    const i = summary.indicators;
    return [
        kpi(l.concluidas, 'Aulas concluídas'),
        kpi(l.agendadas, 'Aulas agendadas'),
        kpi(l.faltas, 'Faltas'),
        kpi(l.canceladas, 'Cancelamentos'),
        kpi(pctText(i.presenceRate), 'Taxa de presença', 'concluídas ÷ (concluídas + faltas)'),
        kpi(pctText(i.cancellationRate), 'Taxa de cancelamento', 'canceladas ÷ total de aulas'),
    ].join('');
}
