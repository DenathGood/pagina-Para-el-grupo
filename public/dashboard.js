import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const config = window.APP_CONFIG;
const evidenceBucket = 'robux-event-proofs';
const maxEvidenceSize = 5 * 1024 * 1024;
const allowedEvidenceTypes = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp']
]);

const globalMessage = document.querySelector('#global-message');
const memberLogin = document.querySelector('#member-login');
const logoutButton = document.querySelector('#logout-button');
const profileForm = document.querySelector('#profile-form');
const saveProfileButton = document.querySelector('#save-profile-button');
const profileMessage = document.querySelector('#profile-message');
const requestForm = document.querySelector('#request-form');
const sendRequestButton = document.querySelector('#send-request-button');
const requestMessageStatus = document.querySelector('#request-message-status');
const adminPanel = document.querySelector('#admin-panel');
const adminMessage = document.querySelector('#admin-message');
const myRequestsList = document.querySelector('#my-requests-list');
const adminRequestsList = document.querySelector('#admin-requests-list');

let supabase;
let sessionUser;
let memberProfile;

saveProfileButton.disabled = true;
sendRequestButton.disabled = true;

function showMessage(element, text, success = false) {
  element.textContent = text;
  element.classList.toggle('is-success', success);
}

function formatDate(value) {
  return new Intl.DateTimeFormat('es', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function validateGameUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === 'https:'
    && ['roblox.com', 'www.roblox.com'].includes(url.hostname)
    && /^\/games\/\d+(\/|$)/.test(url.pathname);
}

async function createEvidenceLink(path) {
  const { data, error } = await supabase.storage
    .from(evidenceBucket)
    .createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

function addEvidenceLink(card, signedUrl) {
  const link = createTextElement('a', 'evidence-link', 'Ver captura');
  link.href = signedUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  card.append(link);
}

function statusLabel(status) {
  if (status === 'approved') return 'Aprobada';
  if (status === 'rejected') return 'Rechazada';
  return 'Pendiente';
}

async function renderMemberRequests() {
  const { data: requests, error } = await supabase
    .from('robux_requests')
    .select('id, amount, evidence_path, message, status, admin_note, created_at')
    .eq('profile_id', sessionUser.id)
    .order('created_at', { ascending: false });
  if (error) throw error;

  if (!requests.length) {
    myRequestsList.replaceChildren(createTextElement('p', 'empty-state', 'Todavía no has enviado solicitudes.'));
    return;
  }

  const cards = await Promise.all(requests.map(async (request) => {
    const card = createTextElement('article', 'request-card');
    const title = createTextElement('h3', '', `Solicitud de ${request.amount} Robux`);
    const status = createTextElement('span', `status-badge status-${request.status}`, statusLabel(request.status));
    const date = createTextElement('p', 'request-date', formatDate(request.created_at));
    card.append(title, status, date);
    if (request.message) card.append(createTextElement('p', 'request-note', request.message));
    if (request.admin_note) card.append(createTextElement('p', 'admin-note', `Respuesta del administrador: ${request.admin_note}`));
    addEvidenceLink(card, await createEvidenceLink(request.evidence_path));
    return card;
  }));
  myRequestsList.replaceChildren(...cards);
}

async function renderAdminRequests() {
  showMessage(adminMessage, '');
  const { data: requests, error } = await supabase
    .from('robux_requests')
    .select('id, profile_id, amount, evidence_path, message, status, admin_note, created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;

  if (!requests.length) {
    adminRequestsList.replaceChildren(createTextElement('p', 'empty-state', 'La bandeja está vacía.'));
    return;
  }

  const profileIds = [...new Set(requests.map((request) => request.profile_id))];
  const { data: profiles, error: profilesError } = await supabase
    .from('profiles')
    .select('id, username, roblox_username, donation_game_url, member_code')
    .in('id', profileIds);
  if (profilesError) throw profilesError;
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));

  const cards = await Promise.all(requests.map(async (request) => {
    const profile = profilesById.get(request.profile_id);
    const card = document.createElement('article');
    card.className = 'request-card admin-request-card';
    card.dataset.requestId = request.id;
    card.append(
      createTextElement('h3', '', `${profile?.username || 'Cuenta'} solicita ${request.amount} Robux`),
      createTextElement('span', `status-badge status-${request.status}`, statusLabel(request.status)),
      createTextElement('p', 'request-date', formatDate(request.created_at))
    );

    if (profile) {
      card.append(createTextElement('p', 'request-note', `Roblox: ${profile.roblox_username || 'Sin completar'} · ID: ${profile.member_code}`));
      if (profile.donation_game_url) {
        const gameLink = createTextElement('a', 'evidence-link', 'Abrir juego de donaciones');
        gameLink.href = profile.donation_game_url;
        gameLink.target = '_blank';
        gameLink.rel = 'noopener noreferrer';
        card.append(gameLink);
      }
    }

    if (request.message) card.append(createTextElement('p', 'request-note', request.message));
    if (request.admin_note) card.append(createTextElement('p', 'admin-note', `Nota guardada: ${request.admin_note}`));
    addEvidenceLink(card, await createEvidenceLink(request.evidence_path));

    if (request.status === 'pending') {
      const noteLabel = createTextElement('label', 'admin-note-label', 'Respuesta (opcional)');
      const noteInput = document.createElement('textarea');
      noteInput.className = 'admin-note-input';
      noteInput.maxLength = 500;
      noteInput.rows = 2;
      noteLabel.append(noteInput);
      const actions = document.createElement('div');
      actions.className = 'review-actions';
      const approveButton = createTextElement('button', 'button button-dark', 'Aprobar');
      approveButton.type = 'button';
      approveButton.dataset.status = 'approved';
      const rejectButton = createTextElement('button', 'button button-outline', 'Rechazar');
      rejectButton.type = 'button';
      rejectButton.dataset.status = 'rejected';
      actions.append(approveButton, rejectButton);
      card.append(noteLabel, actions);
    }
    return card;
  }));
  adminRequestsList.replaceChildren(...cards);
}

async function loadProfile() {
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, member_code, is_admin, roblox_username, donation_game_url')
    .eq('id', sessionUser.id)
    .single();
  if (error) throw error;
  memberProfile = data;
  memberLogin.textContent = data.username;
  document.querySelector('#member-code').value = data.member_code;
  document.querySelector('#roblox-username').value = data.roblox_username || '';
  document.querySelector('#donation-game-url').value = data.donation_game_url || '';
  adminPanel.hidden = !data.is_admin;
  saveProfileButton.disabled = false;
  sendRequestButton.disabled = false;
}

profileForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showMessage(profileMessage, '');
  const robloxUsername = document.querySelector('#roblox-username').value.trim();
  const donationGameUrl = document.querySelector('#donation-game-url').value.trim();

  if (!/^[A-Za-z0-9_]{3,20}$/.test(robloxUsername)) {
    showMessage(profileMessage, 'El usuario de Roblox debe tener 3–20 letras, números o guiones bajos.');
    return;
  }
  if (!validateGameUrl(donationGameUrl)) {
    showMessage(profileMessage, 'Usa un enlace HTTPS de una página de juego de roblox.com/games/.');
    return;
  }

  saveProfileButton.disabled = true;
  try {
    const { error } = await supabase
      .from('profiles')
      .update({
        roblox_username: robloxUsername,
        donation_game_url: donationGameUrl
      })
      .eq('id', sessionUser.id);
    if (error) throw error;
    memberProfile.roblox_username = robloxUsername;
    memberProfile.donation_game_url = donationGameUrl;
    showMessage(profileMessage, 'Perfil guardado.', true);
  } catch (error) {
    showMessage(profileMessage, error.message || 'No se pudo guardar el perfil.');
  } finally {
    saveProfileButton.disabled = false;
  }
});

requestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showMessage(requestMessageStatus, '');
  if (!memberProfile.roblox_username || !memberProfile.donation_game_url) {
    showMessage(requestMessageStatus, 'Guarda primero tu usuario de Roblox y el enlace de tu juego en el perfil.');
    return;
  }

  const amount = Number(document.querySelector('#request-amount').value);
  const message = document.querySelector('#request-message').value.trim();
  const file = document.querySelector('#evidence-file').files[0];
  if (!Number.isSafeInteger(amount) || amount < 1) {
    showMessage(requestMessageStatus, 'Escribe una cantidad válida de Robux.');
    return;
  }
  if (!file || !allowedEvidenceTypes.has(file.type)) {
    showMessage(requestMessageStatus, 'Adjunta una captura JPG, PNG o WebP.');
    return;
  }
  if (file.size > maxEvidenceSize) {
    showMessage(requestMessageStatus, 'La captura debe pesar 5 MB o menos.');
    return;
  }

  sendRequestButton.disabled = true;
  try {
    const extension = allowedEvidenceTypes.get(file.type);
    const evidencePath = `${sessionUser.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(evidenceBucket)
      .upload(evidencePath, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;

    const { error: requestError } = await supabase
      .from('robux_requests')
      .insert({
        profile_id: sessionUser.id,
        amount,
        evidence_path: evidencePath,
        message: message || null
      });
    if (requestError) throw requestError;

    requestForm.reset();
    showMessage(requestMessageStatus, 'Solicitud enviada. Puedes revisar su estado en “Mis solicitudes”.', true);
    await renderMemberRequests();
    if (memberProfile.is_admin) await renderAdminRequests();
  } catch (error) {
    showMessage(requestMessageStatus, error.message || 'No se pudo enviar la solicitud.');
  } finally {
    sendRequestButton.disabled = false;
  }
});

adminRequestsList.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-status]');
  if (!button) return;
  const card = button.closest('[data-request-id]');
  if (!card) return;

  button.disabled = true;
  showMessage(adminMessage, '');
  const status = button.dataset.status;
  const adminNote = card.querySelector('.admin-note-input').value.trim();
  try {
    const { error } = await supabase
      .from('robux_requests')
      .update({
        status,
        admin_note: adminNote || null,
        reviewed_at: new Date().toISOString(),
        reviewed_by: sessionUser.id
      })
      .eq('id', card.dataset.requestId)
      .eq('status', 'pending');
    if (error) throw error;
    await renderAdminRequests();
    await renderMemberRequests();
  } catch (error) {
    showMessage(adminMessage, error.message || 'No se pudo actualizar la solicitud.');
    button.disabled = false;
  }
});

document.querySelector('#refresh-history-button').addEventListener('click', async () => {
  try {
    await renderMemberRequests();
  } catch (error) {
    showMessage(globalMessage, error.message || 'No se pudo actualizar el historial.');
    globalMessage.hidden = false;
  }
});

document.querySelector('#refresh-admin-button').addEventListener('click', async () => {
  try {
    await renderAdminRequests();
  } catch (error) {
    showMessage(adminMessage, error.message || 'No se pudo actualizar la bandeja.');
  }
});

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  const { error } = await supabase.auth.signOut();
  if (error) {
    showMessage(globalMessage, error.message || 'No se pudo cerrar la sesión.');
    globalMessage.hidden = false;
    logoutButton.disabled = false;
    return;
  }
  window.location.replace('./index.html');
});

async function initializeDashboard() {
  if (!config?.supabaseUrl || !config?.supabaseAnonKey) {
    throw new Error('Falta configurar Supabase en config.js.');
  }
  supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);

  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session) {
    window.location.replace('./index.html');
    return;
  }
  sessionUser = data.session.user;

  await loadProfile();
  await renderMemberRequests();
  if (memberProfile.is_admin) await renderAdminRequests();
}

initializeDashboard().catch((error) => {
  showMessage(globalMessage, error.message || 'No se pudo cargar la cuenta.');
  globalMessage.hidden = false;
});
