// ===== GERENCIAMENTO DE ESTADO =====
let currentUser = null;
let selectedTimeSlot = null;
let activeTab = 'aluno';

// ===== INICIALIZAÇÃO =====
document.addEventListener('DOMContentLoaded', () => {
    console.log('Tom Music - Sistema Iniciado');
    
    // Verificar autenticação
    checkAuthentication();
    
    // Inicializar componentes
    initializeComponents();
    
    // Configurar event listeners
    setupEventListeners();
    
    // Carregar dados iniciais
    loadInitialData();

    // Página "Feed": lista de alunos reais (somente para professor/admin autenticado)
    if (window.location.pathname.includes('feed.html')) {
        loadStudents();
    }
});

// ===== AUTENTICAÇÃO =====
async function checkAuthentication() {
    const page = location.pathname.split('/').pop() || 'index.html';
    const allowedRoles = PAGE_ROLES[page];
    const token = localStorage.getItem('authToken');

    if (!token) {
        if (allowedRoles) location.href = 'login.html';
        return;
    }
    try {
        const { user } = await apiRequest('/auth/me');
        currentUser = user;
        localStorage.setItem('currentUser', JSON.stringify(user));
        if (allowedRoles && !allowedRoles.includes(user.role)) {
            location.href = ROLE_HOME[user.role] || 'login.html';
        }
    } catch (error) {
        if (error.status === 401) {
            clearSession();
            if (allowedRoles) location.href = 'login.html';
        }
    }
}



// ===== COMPONENTES =====
function initializeComponents() {
    // Menu Mobile
    const menuMobile = document.querySelector('.menu-mobile');
    if (menuMobile) {
        // Adiciona o ícone de barras se não existir
        if (!menuMobile.querySelector('i')) {
            menuMobile.innerHTML = '<i class="fas fa-bars"></i>';
        }
        menuMobile.addEventListener('click', toggleMobileMenu);
    }
    
    // Carrossel de vídeos
    if (document.querySelector('.videos-carousel')) {
        initializeVideoCarousel();
    }
    
    // Notificações
    initializeNotifications();
}

//Função para fechar o menu ao clicar em um link
function setupMobileMenuClose() {
    const navLinks = document.querySelectorAll('nav ul li a');
    
    navLinks.forEach(function(link) {
        link.addEventListener('click', function() {
            if (window.innerWidth <= 768) {
                const menu = document.querySelector('nav ul');
                menu.classList.remove('active');
                
                const menuIcon = document.querySelector('.menu-mobile i');
                menuIcon.classList.remove('fa-times');
                menuIcon.classList.add('fa-bars');
            }
        });
    });
}

// ===== EVENT LISTENERS =====
function setupEventListeners() {
    // Menu Mobile
    setupMobileMenuClose();

    // Formulários
    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
        loginForm.addEventListener('submit', handleLogin);
    }
    
    const registerForm = document.getElementById('registerForm');
    if (registerForm) {
        registerForm.addEventListener('submit', handleRegister);
    }
    
    const formAgendamento = document.getElementById('formAgendamento');
    if (formAgendamento) {
        formAgendamento.addEventListener('submit', handleAgendamento);
    }
    
    const formAluno = document.getElementById('formAluno');
    if (formAluno) {
        formAluno.addEventListener('submit', handleNovoAluno);
    }
    
    // Time slots
    document.querySelectorAll('.time-slot').forEach(slot => {
        slot.addEventListener('click', selectTimeSlot);
    });
    
}

// ===== MENU MOBILE =====
function toggleMobileMenu() {
    const menu = document.querySelector('nav ul');
    menu.classList.toggle('active');
    
    const menuIcon = document.querySelector('.menu-mobile i');
    if (menuIcon.classList.contains('fa-bars')) {
        menuIcon.classList.remove('fa-bars');
        menuIcon.classList.add('fa-times');
    } else {
        menuIcon.classList.remove('fa-times');
        menuIcon.classList.add('fa-bars');
    }
}

// ===== LOGIN E AUTENTICAÇÃO =====
function switchTab(tab) {
    activeTab = tab;
    const tabs = document.querySelectorAll('.tab-button');
    tabs.forEach(t => t.classList.remove('active'));
    
    event.target.classList.add('active');
    
    const formTitle = document.getElementById('formTitle');
    const formSubtitle = document.getElementById('formSubtitle');
    
    switch(tab) {
        case 'aluno':
            formTitle.textContent = 'Login do Aluno';
            formSubtitle.textContent = 'Entre com suas credenciais para acessar sua conta';
            break;
        case 'professor':
            formTitle.textContent = 'Login do Professor';
            formSubtitle.textContent = 'Acesse sua área de ensino';
            break;
        case 'admin':
            formTitle.textContent = 'Login Administrativo';
            formSubtitle.textContent = 'Acesso restrito aos administradores';
            break;
    }
}

async function handleLogin(event) {
    event.preventDefault();

    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const remember = document.querySelector('[name="remember"]').checked;

    try {
        showLoading();
        const { token, user } = await apiRequest('/auth/login', {
            method: 'POST',
            body: { email, password, userType: activeTab }
        });

        localStorage.setItem('authToken', token);
        localStorage.setItem('currentUser', JSON.stringify(user));
        if (remember) localStorage.setItem('rememberedEmail', email);

        // Redireciona de acordo com o perfil real retornado pelo servidor
        window.location.href = ROLE_HOME[user.role] || 'index.html';
    } catch (error) {
        showError(error.message || 'Erro ao fazer login. Tente novamente.');
    } finally {
        hideLoading();
    }
}

async function handleRegister(event) {
    event.preventDefault();

    const data = Object.fromEntries(new FormData(event.target));

    if (data.password !== data.confirmPassword) {
        showError('As senhas não coincidem');
        return;
    }

    try {
        showLoading();
        await apiRequest('/auth/register', {
            method: 'POST',
            body: {
                name: `${data.firstName} ${data.lastName}`.trim(),
                email: data.email,
                phone: data.phone || undefined,
                password: data.password
            }
        });
        showSuccess('Cadastro realizado com sucesso! Faça login para continuar.');
        setTimeout(showLoginForm, 2000);
    } catch (error) {
        showError(error.message || 'Erro ao realizar cadastro');
    } finally {
        hideLoading();
    }
}

function togglePassword() {
    const passwordInput = document.getElementById('password');
    const toggleIcon = document.getElementById('toggleIcon');
    
    if (passwordInput.type === 'password') {
        passwordInput.type = 'text';
        toggleIcon.classList.remove('fa-eye');
        toggleIcon.classList.add('fa-eye-slash');
    } else {
        passwordInput.type = 'password';
        toggleIcon.classList.remove('fa-eye-slash');
        toggleIcon.classList.add('fa-eye');
    }
}

function showRegisterForm() {
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('registerForm').style.display = 'block';
}

function showLoginForm() {
    document.getElementById('registerForm').style.display = 'none';
    document.getElementById('loginForm').style.display = 'block';
}

function closeForgotPassword() {
    document.getElementById('forgotPasswordModal').style.display = 'none';
}

// ===== AGENDAMENTO =====
function abrirModalAgendamento() {
    document.getElementById('modalAgendamento').style.display = 'block';
    window.carregarHorariosDisponiveis?.();
}

function fecharModalAgendamento() {
    document.getElementById('modalAgendamento').style.display = 'none';
    resetarFormulario('formAgendamento');
}

function abrirModalAgendarAula() {
    document.getElementById('modalAgendarAula').style.display = 'block';
}

function fecharModalAgendarAula() {
    document.getElementById('modalAgendarAula').style.display = 'none';
}

async function handleAgendamento(event) {
    event.preventDefault();

    const body = {
        studentId: Number(document.getElementById('aluno').value),
        instrumentId: Number(document.getElementById('instrumento').value),
        date: document.getElementById('data').value,
        time: document.getElementById('horario').value
    };
    // Admin precisa informar o professor; professor usa a si mesmo (definido no servidor)
    if (currentUser?.role === 'ADMIN') {
        const teacherSelect = document.getElementById('professor');
        if (teacherSelect) body.teacherId = Number(teacherSelect.value);
    }

    try {
        showLoading();
        await apiRequest('/lessons', { method: 'POST', body });
        showSuccess('Aula agendada com sucesso!');
        fecharModalAgendamento();
        window.dispatchEvent(new Event('lesson:created'));
    } catch (error) {
        showError(error.message || 'Erro ao agendar aula');
    } finally {
        hideLoading();
    }
}

function selectTimeSlot(event) {
    // Remover seleção anterior
    document.querySelectorAll('.time-slot').forEach(slot => {
        slot.classList.remove('selected');
    });
    
    // Adicionar seleção atual
    event.target.classList.add('selected');
    selectedTimeSlot = event.target.textContent;
}

// ===== GERENCIAMENTO DE ALUNOS =====
function abrirModalAluno() {
    document.getElementById('modalAluno').style.display = 'block';
}

function fecharModalAluno() {
    document.getElementById('modalAluno').style.display = 'none';
    resetarFormulario('formAluno');
}

async function handleNovoAluno(event) {
    event.preventDefault();

    // A tela não pede senha: geramos uma provisória e mostramos ao responsável.
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    const tempPassword = 'tm' + Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);

    try {
        showLoading();
        await apiRequest('/users', {
            method: 'POST',
            body: {
                name: document.getElementById('nomeAluno').value,
                email: document.getElementById('emailAluno').value,
                phone: document.getElementById('telefoneAluno').value,
                password: tempPassword,
                role: 'ALUNO'
            }
        });
        showSuccess(`Aluno cadastrado! Senha provisória: ${tempPassword}`);
        fecharModalAluno();
        window.dispatchEvent(new Event('student:created'));
    } catch (error) {
        showError(error.message || 'Erro ao cadastrar aluno');
    } finally {
        hideLoading();
    }
}

// ===== CALENDÁRIO =====
// ===== FILTROS =====
function filtrarPacotes(instrumento) {
    const pacotes = document.querySelectorAll('[data-instrumento]');
    
    pacotes.forEach(pacote => {
        if (instrumento === 'todos' || pacote.dataset.instrumento === instrumento || pacote.dataset.instrumento === 'todos') {
            pacote.style.display = 'block';
        } else {
            pacote.style.display = 'none';
        }
    });
    
    // Atualizar botões de filtro
    document.querySelectorAll('.filtro-btn').forEach(btn => {
        btn.classList.remove('active');
    });
    event.target.classList.add('active');
}

// ===== GRÁFICOS ADMIN =====
// ===== CARROSSEL DE VÍDEOS =====
function initializeVideoCarousel() {
    // Implementar carrossel simples
    let currentSlide = 0;
    const slides = document.querySelectorAll('.video-slide');
    
    if (slides.length === 0) return;
    
    // Criar botões de navegação
    const carousel = document.querySelector('.videos-carousel');
    const prevBtn = document.createElement('button');
    prevBtn.className = 'carousel-btn prev';
    prevBtn.innerHTML = '<i class="fas fa-chevron-left"></i>';
    prevBtn.onclick = () => changeSlide(-1);
    
    const nextBtn = document.createElement('button');
    nextBtn.className = 'carousel-btn next';
    nextBtn.innerHTML = '<i class="fas fa-chevron-right"></i>';
    nextBtn.onclick = () => changeSlide(1);
    
    carousel.appendChild(prevBtn);
    carousel.appendChild(nextBtn);
    
    function changeSlide(direction) {
        slides[currentSlide].classList.remove('active');
        currentSlide = (currentSlide + direction + slides.length) % slides.length;
        slides[currentSlide].classList.add('active');
    }
    
    // Mostrar primeiro slide
    slides[0].classList.add('active');
}

// ===== NOTIFICAÇÕES =====
function initializeNotifications() {
    // Verificar se há notificações pendentes
    checkPendingNotifications();
    
    // Configurar verificação periódica
    setInterval(checkPendingNotifications, 60000); // A cada minuto
}

function showNotification(title, body) {
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification(title, {
            body: body,
            icon: 'images/logo11.png',
            badge: 'images/logo11.png'
        });
    }
}

// ===== FAQ =====
function toggleFaq(button) {
    const faqItem = button.parentElement;
    const answer = faqItem.querySelector('.faq-answer');
    const icon = button.querySelector('i');
    
    // Fechar outras FAQs abertas
    document.querySelectorAll('.faq-item').forEach(item => {
        if (item !== faqItem) {
            item.classList.remove('active');
            item.querySelector('.faq-answer').style.maxHeight = null;
            item.querySelector('i').classList.remove('fa-chevron-up');
            item.querySelector('i').classList.add('fa-chevron-down');
        }
    });
    
    // Toggle FAQ atual
    faqItem.classList.toggle('active');
    
    if (faqItem.classList.contains('active')) {
        answer.style.maxHeight = answer.scrollHeight + 'px';
        icon.classList.remove('fa-chevron-down');
        icon.classList.add('fa-chevron-up');
    } else {
        answer.style.maxHeight = null;
        icon.classList.remove('fa-chevron-up');
        icon.classList.add('fa-chevron-down');
    }
}

// ===== SIDEBAR ADMIN =====
function toggleSidebar() {
    const sidebar = document.querySelector('.admin-sidebar');
    const mainContent = document.querySelector('.admin-main');
    
    sidebar.classList.toggle('collapsed');
    mainContent.classList.toggle('expanded');
}

// ===== CHAT =====
function abrirChat() {
    // Implementar abertura de chat
    console.log('Abrir chat de suporte');
    
    // Por enquanto, mostrar mensagem
    showInfo('Chat em desenvolvimento. Entre em contato pelo WhatsApp: (11) 91234-5678');
}

// ===== UTILITÁRIOS =====
function showLoading() {
    // Criar overlay de loading se não existir
    let loadingOverlay = document.getElementById('loadingOverlay');
    if (!loadingOverlay) {
        loadingOverlay = document.createElement('div');
        loadingOverlay.id = 'loadingOverlay';
        loadingOverlay.className = 'loading-overlay';
        loadingOverlay.innerHTML = `
            <div class="loading-spinner">
                <i class="fas fa-spinner fa-spin"></i>
                <p>Carregando...</p>
            </div>
        `;
        document.body.appendChild(loadingOverlay);
    }
    loadingOverlay.style.display = 'flex';
}

function hideLoading() {
    const loadingOverlay = document.getElementById('loadingOverlay');
    if (loadingOverlay) {
        loadingOverlay.style.display = 'none';
    }
}

function showError(message) {
    showToast(message, 'error');
}

function showSuccess(message) {
    showToast(message, 'success');
}

function showInfo(message) {
    showToast(message, 'info');
}

function resetarFormulario(formId) {
    const form = document.getElementById(formId);
    if (form) {
        form.reset();
        selectedTimeSlot = null;
        document.querySelectorAll('.time-slot').forEach(slot => {
            slot.classList.remove('selected');
        });
    }
}

// ===== DADOS INICIAIS =====
function loadInitialData() {
    // Carregar dados salvos localmente
    const rememberedEmail = localStorage.getItem('rememberedEmail');
    if (rememberedEmail && document.getElementById('email')) {
        document.getElementById('email').value = rememberedEmail;
    }
    
    // Solicitar permissão para notificações
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}

// ===== AGENDAMENTO DO ALUNO (mainUser.html) =====
async function initStudentScheduling() {
    const form = document.getElementById('formAgendarAula');
    if (!form) return;

    const instrumentSelect = document.getElementById('tipoAula');
    const teacherSelect = document.getElementById('professor');
    const dateInput = document.getElementById('dataAula');
    const slotsBox = document.querySelector('#modalAgendarAula .time-slots');

    // Instrumentos e professores vêm do banco de dados
    try {
        const [instruments, teachers] = await Promise.all([
            apiRequest('/instruments'),
            apiRequest('/users/teachers')
        ]);
        instrumentSelect.innerHTML = '<option value="">Selecione</option>' +
            instruments.map(i => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join('');
        teacherSelect.innerHTML = '<option value="">Selecione o professor</option>' +
            teachers.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('');
    } catch (error) {
        showError(error.message);
        return;
    }

    dateInput.min = todayISO();

    async function refreshSlots() {
        selectedTimeSlot = null;
        if (!teacherSelect.value || !dateInput.value) return;
        try {
            const slots = await apiRequest(
                `/lessons/availability?teacherId=${teacherSelect.value}&date=${dateInput.value}`
            );
            slotsBox.innerHTML = slots.map(s =>
                `<button type="button" class="time-slot" ${s.available ? '' : 'disabled'}>${s.time}</button>`
            ).join('');
            slotsBox.querySelectorAll('.time-slot').forEach(b => b.addEventListener('click', selectTimeSlot));
        } catch (error) {
            showError(error.message);
        }
    }
    teacherSelect.addEventListener('change', refreshSlots);
    dateInput.addEventListener('change', refreshSlots);

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!selectedTimeSlot) {
            showError('Por favor, selecione um horário');
            return;
        }
        try {
            showLoading();
            await apiRequest('/lessons', {
                method: 'POST',
                body: {
                    instrumentId: Number(instrumentSelect.value),
                    teacherId: Number(teacherSelect.value),
                    date: dateInput.value,
                    time: selectedTimeSlot
                }
            });
            showSuccess('Aula agendada com sucesso!');
            fecharModalAgendarAula();
            form.reset();
            refreshSlots();
            window.dispatchEvent(new Event('lesson:created'));
        } catch (error) {
            showError(error.message || 'Erro ao agendar aula');
        } finally {
            hideLoading();
        }
    });
}
document.addEventListener('DOMContentLoaded', initStudentScheduling);

// ===== AGENDAMENTO PELO PROFESSOR/ADMIN (gerenciamento.html) =====
async function initManagementScheduling() {
    const form = document.getElementById('formAgendamento');
    if (!form) return;
    const me = JSON.parse(localStorage.getItem('currentUser') || '{}');
    // Só professor/admin carregam dados de gerenciamento (o back-end também bloqueia os demais).
    if (!['ADMIN', 'PROFESSOR'].includes(me.role)) return;
    const studentSelect = document.getElementById('aluno');
    const instrumentSelect = document.getElementById('instrumento');

    try {
        const [students, instruments] = await Promise.all([
            apiRequest('/users?role=ALUNO'),
            apiRequest('/instruments')
        ]);
        studentSelect.innerHTML = '<option value="">Selecione um aluno</option>' +
            students.map(u => `<option value="${u.id}">${escapeHtml(u.name)}</option>`).join('');
        instrumentSelect.innerHTML = '<option value="">Selecione um instrumento</option>' +
            instruments.map(i => `<option value="${i.id}">${escapeHtml(i.name)}</option>`).join('');

        // Admin escolhe também o professor
        if (me.role === 'ADMIN' && !document.getElementById('professor')) {
            const teachers = await apiRequest('/users/teachers');
            const group = document.createElement('div');
            group.className = 'form-group';
            group.innerHTML = '<label for="professor">Professor:</label>' +
                '<select id="professor" required><option value="">Selecione um professor</option>' +
                teachers.map(t => `<option value="${t.id}">${escapeHtml(t.name)}</option>`).join('') + '</select>';
            studentSelect.closest('.form-group').before(group);
        }
    } catch (error) {
        showError(error.message);
    }
}
document.addEventListener('DOMContentLoaded', initManagementScheduling);

// Botões "Sair" das áreas logadas encerram a sessão
document.addEventListener('click', (event) => {
    const logout = event.target.closest('.logout-btn, .btn-logout, a[href="index.html"]');
    const page = location.pathname.split('/').pop();
    if (logout && PAGE_ROLES[page]) clearSession();
});

// ===== EXPORTAR FUNÇÕES GLOBAIS =====
window.toggleMobileMenu = toggleMobileMenu;
window.switchTab = switchTab;
window.handleLogin = handleLogin;
window.handleRegister = handleRegister;
window.togglePassword = togglePassword;
window.showRegisterForm = showRegisterForm;
window.showLoginForm = showLoginForm;
window.handleForgotPassword = handleForgotPassword;
window.closeForgotPassword = closeForgotPassword;
window.abrirModalAgendamento = abrirModalAgendamento;
window.fecharModalAgendamento = fecharModalAgendamento;
window.abrirModalAgendarAula = abrirModalAgendarAula;
window.fecharModalAgendarAula = fecharModalAgendarAula;
window.abrirModalAluno = abrirModalAluno;
window.fecharModalAluno = fecharModalAluno;
window.filtrarPacotes = filtrarPacotes;
window.toggleFaq = toggleFaq;
window.toggleSidebar = toggleSidebar;
window.abrirChat = abrirChat;

//Funcoes da API



// ===== RECUPERAÇÃO DE SENHA =====
// O sistema não envia e-mails: a redefinição é feita pela administração da escola.
function handleForgotPassword(event) {
    event.preventDefault();
    closeForgotPassword();
    showInfo('A recuperação automática de senha ainda não está disponível. Peça a redefinição à administração da escola.');
}

// ===== NOTIFICAÇÕES REAIS =====
// Avisa (uma vez por aula) quando falta até 30 minutos para a próxima aula do usuário,
// no horário da escola. Só funciona com a permissão de notificações concedida.
function schoolNow() {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t).value;
    return { date: `${get('year')}-${get('month')}-${get('day')}`, minutes: Number(get('hour')) * 60 + Number(get('minute')) };
}

async function checkPendingNotifications() {
    if (!localStorage.getItem('authToken') || !('Notification' in window) || Notification.permission !== 'granted') return;
    try {
        const summary = await apiRequest('/dashboard/summary');
        const next = summary.upcomingLessons?.[0];
        if (!next) return;
        const now = schoolNow();
        const [h, m] = next.time.split(':').map(Number);
        const diff = next.date === now.date ? h * 60 + m - now.minutes : null;
        const key = `notified-${next.id}`;
        if (diff !== null && diff > 0 && diff <= 30 && !sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, '1');
            showNotification('Lembrete de Aula', `Sua aula de ${next.instrument.name} começa em ${diff} minuto(s)!`);
        }
    } catch {
        // Sem conexão ou sessão expirada: tenta de novo no próximo ciclo.
    }
}

// ===== ALUNOS (página Feed) =====
// A lista vem do banco e só é exibida a professores e administradores (dados pessoais).
async function loadStudents() {
    const box = document.createElement('div');
    box.className = 'students-container';
    document.querySelector('h1').after(box);
    const role = JSON.parse(localStorage.getItem('currentUser') || '{}').role;
    if (!['ADMIN', 'PROFESSOR'].includes(role)) {
        box.innerHTML = '<p>Esta lista é exibida apenas para professores e administradores autenticados. <a href="login.html">Entrar</a></p>';
        return;
    }
    box.innerHTML = '<p class="loading">Carregando alunos...</p>';
    try {
        const [students, enrollments] = await Promise.all([apiRequest('/users?role=ALUNO'), apiRequest('/enrollments')]);
        box.innerHTML = students.length ? '' : '<p>Nenhum aluno cadastrado ainda.</p>';
        for (const student of students) {
            const instruments = [...new Set(enrollments.filter((e) => e.studentId === student.id && e.status === 'ATIVA').map((e) => e.instrument.name))];
            const card = document.createElement('div');
            card.className = 'student-card';
            card.innerHTML = `
                <div class="student-info">
                    <h3>${escapeHtml(student.name)}</h3>
                    <p><strong>Instrumento:</strong> ${escapeHtml(instruments.join(', ') || 'sem matrícula')}</p>
                    <p><strong>Email:</strong> ${escapeHtml(student.email)}</p>
                </div>`;
            box.appendChild(card);
        }
    } catch (error) {
        box.innerHTML = `<p class="error" role="alert">${escapeHtml(error.message)}</p>`;
    }
}
