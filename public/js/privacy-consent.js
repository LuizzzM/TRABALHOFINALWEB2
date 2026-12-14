const API = '/api/consents';
const STORAGE_KEY = 'tommusic.privacy';

function getVisitorId() {
  let saved;

  try {
    saved = JSON.parse(
      localStorage.getItem(STORAGE_KEY) || 'null'
    );
  } catch {
    saved = null;
  }

  if (!saved?.visitorId) {
    saved = {
      visitorId: crypto.randomUUID(),
      status: null
    };

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(saved)
    );
  }

  return saved;
}

async function sendConsent(visitorId, status) {
  const res = await fetch(`${API}/${visitorId}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ status }),
    keepalive: true
  });

  if (!res.ok) {
    throw new Error(
      (await res.json().catch(() => ({}))).error
      || `Erro ${res.status}`
    );
  }

  return res.json();
}

export function askPrivacyConsent() {
  const { promise, resolve } = Promise.withResolvers
    ? Promise.withResolvers()
    : (() => {
        let r;
        const p = new Promise((res) => {
          r = res;
        });
        return { promise: p, resolve: r };
      })();

  const dialog = document.createElement('dialog');

  dialog.className = 'privacy-dialog';

  dialog.setAttribute(
    'aria-labelledby',
    'privacy-title'
  );

  dialog.innerHTML = `
    <h2 id="privacy-title">
      Controle sua privacidade
    </h2>

    <p>
      Usamos cookies para melhorar sua experiência
      na Tom Music. Você aceita?
    </p>

    <div class="privacy-actions">
      <button
        type="button"
        data-choice="RECUSADO"
        class="privacy-btn privacy-btn--ghost">
        Recusar
      </button>

      <button
        type="button"
        data-choice="ACEITO"
        class="privacy-btn">
        Aceitar
      </button>
    </div>
  `;

  document.body.append(dialog);

  const ac = new AbortController();

  const finish = (choice) => {
    ac.abort();
    dialog.close();
    dialog.remove();
    resolve(choice);
  };

  dialog.addEventListener('click', (e) => {
    const choice = e.target
      .closest('[data-choice]')?.dataset.choice;

    if (choice) finish(choice);
  }, { signal: ac.signal });

  dialog.addEventListener(
    'cancel',
    () => finish(null),
    { signal: ac.signal }
  );

  dialog.showModal();

  return promise;
}

export async function initPrivacyConsent() {
  const saved = getVisitorId();

  if (saved.status) {
    if (saved.pending) {
      await sendConsent(
        saved.visitorId,
        saved.status
      );

      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          ...saved,
          pending: false
        })
      );
    }

    return saved.status;
  }

  try {
    await sendConsent(saved.visitorId, null);
  } catch (err) {
    console.warn(
      'Não foi possível registrar o consentimento:',
      err.message
    );
  }

  const status = await askPrivacyConsent();

  if (status === null) return null;

  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      ...saved,
      status,
      pending: true
    })
  );

  try {
    await sendConsent(saved.visitorId, status);

    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...saved,
        status,
        pending: false
      })
    );
  } catch (err) {
    console.warn(
      'Não foi possível salvar a resposta:',
      err.message
    );
  }

  return status;
}

if (typeof document !== 'undefined') {
  initPrivacyConsent().catch(err =>
    console.warn('Privacidade:', err.message)
  );
}