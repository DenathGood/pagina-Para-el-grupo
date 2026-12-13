import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createEvidenceId, prepareEvidence } from './media.js';

const config = window.APP_CONFIG;
const evidenceBucket = 'robux-event-proofs';
const globalMessage = document.querySelector('#requests-global-message');
const loginName = document.querySelector('#requests-admin-login');
const logoutButton = document.querySelector('#requests-logout');
const requestFilter = document.querySelector('#request-filter');
const requestSearch = document.querySelector('#request-search');
const requestResultCount = document.querySelector('#request-result-count');
const repeatRequestOverview = document.querySelector('#repeat-request-overview');
const requestUpdateNotice = document.querySelector('#request-update-notice');
const requestUpdateText = document.querySelector('#request-update-text');
const requestsMessage = document.querySelector('#requests-message');
const requestsList = document.querySelector('#requests-list');
const refreshRequestsButton = document.querySelector('#refresh-requests');
const refreshChangedRequestsButton = document.querySelector('#refresh-changed-requests');
const requestCounts = {
  pending: document.querySelector('#pending-count'),
  approved: document.querySelector('#approved-count'),
  rejected: document.querySelector('#rejected-count'),
  paid: document.querySelector('#paid-count')
};

let supabase;
let sessionUser;
let requests = [];
let profilesById = new Map();
let paidRequestsByProfileId = new Map();
let paidRequestsByRobloxUsername = new Map();
let lastPendingRequestCount = null;
let lastLatestPendingRequest = null;
let renderId = 0;

function showMessage(element, text, success = false) {
  element.textContent = text;
  element.classList.toggle('is-success', success);
}

function createTextElement(tagName, className, text) {
  const element = document.createElement(tagName);
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function formatDate(value) {
  return new Intl.DateTimeFormat('es', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');
}

function statusLabel(request) {
  if (request.paid_at) return 'Robux enviados';
  if (request.status === 'approved') return 'Aprobada';
  if (request.status === 'rejected') return 'Rechazada';
  return 'Pendiente';
}

function addToIndex(index, key, request) {
  const entries = index.get(key) || [];
  entries.push(request);
  index.set(key, entries);
}

function buildPaidRequestIndexes() {
  paidRequestsByProfileId = new Map();
  paidRequestsByRobloxUsername = new Map();
  for (const request of requests) {
    if (!request.paid_at) continue;
    addToIndex(paidRequestsByProfileId, request.profile_id, request);
    const robloxUsername = normalizeSearchText(
      profilesById.get(request.profile_id)?.roblox_username
    ).trim();
    if (robloxUsername) addToIndex(paidRequestsByRobloxUsername, robloxUsername, request);
  }
}

function getPriorPaidRequests(request) {
  const createdAt = Date.parse(request.created_at);
  const profile = profilesById.get(request.profile_id);
  const robloxUsername = normalizeSearchText(profile?.roblox_username).trim();
  const candidates = new Map();
  for (const previous of paidRequestsByProfileId.get(request.profile_id) || []) {
    candidates.set(previous.id, previous);
  }
  if (robloxUsername) {
    for (const previous of paidRequestsByRobloxUsername.get(robloxUsername) || []) {
      candidates.set(previous.id, previous);
    }
  }
  return [...candidates.values()]
    .filter((previous) => (
      previous.id !== request.id
      && Date.parse(previous.paid_at) <= createdAt
    ))
    .sort((left, right) => Date.parse(right.paid_at) - Date.parse(left.paid_at));
}

async function createEvidenceLink(path, label = 'Ver captura') {
  const { data, error } = await supabase.storage
    .from(evidenceBucket)
    .createSignedUrl(path, 300);
  if (error) throw error;
  const link = createTextElement('a', 'evidence-link', label);
  link.href = data.signedUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

async function loadRequests() {
  showMessage(requestsMessage, '');
  const { data, error } = await supabase
    .from('robux_requests')
    .select('id, profile_id, amount, evidence_path, message, status, admin_note, created_at, delivery_note, delivery_evidence_path, paid_at, paid_by')
    .order('created_at', { ascending: false });
  if (error) throw error;
  requests = data || [];

  const profileIds = [...new Set(requests.map((request) => request.profile_id))];
  if (profileIds.length) {
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, username, roblox_username, donation_game_url, member_code')
      .in('id', profileIds);
    if (profilesError) throw profilesError;
    profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
  } else {
    profilesById = new Map();
  }
  buildPaidRequestIndexes();

  lastPendingRequestCount = requests.filter((request) => request.status === 'pending').length;
  lastLatestPendingRequest = requests.find((request) => request.status === 'pending') || null;
  requestCounts.pending.textContent = String(lastPendingRequestCount);
  requestUpdateNotice.hidden = true;
  requestCounts.approved.textContent = String(
    requests.filter((request) => request.status === 'approved' && !request.paid_at).length
  );
  requestCounts.rejected.textContent = String(requests.filter((request) => request.status === 'rejected').length);
  requestCounts.paid.textContent = String(requests.filter((request) => request.paid_at).length);
  const pendingWithPriorDelivery = requests.filter((request) => (
    request.status === 'pending' && getPriorPaidRequests(request).length > 0
  )).length;
  repeatRequestOverview.hidden = pendingWithPriorDelivery === 0;
  repeatRequestOverview.replaceChildren();
  if (pendingWithPriorDelivery) {
    const alertText = pendingWithPriorDelivery === 1
      ? 'Ojo: hay 1 solicitud pendiente de un miembro que ya recibió Robux.'
      : `Ojo: hay ${pendingWithPriorDelivery} solicitudes pendientes de miembros que ya recibieron Robux.`;
    repeatRequestOverview.append(
      createTextElement('strong', '', alertText),
      document.createTextNode(' Revisa el historial antes de aprobar. ')
    );
    const reviewButton = createTextElement('button', 'repeat-request-review', 'Ver alertas');
    reviewButton.type = 'button';
    reviewButton.addEventListener('click', () => {
      requestFilter.value = 'repeat_pending';
      renderFilteredRequests().catch((error) => {
        showMessage(requestsMessage, error.message || 'No se pudieron cargar las alertas.');
      });
    });
    repeatRequestOverview.append(reviewButton);
  }
  await renderFilteredRequests();
}

async function checkPendingRequestChanges() {
  const { count, error } = await supabase
    .from('robux_requests')
    .select('id', { count: 'exact', head: true })
    .eq('status', 'pending');
  if (error) throw error;

  const { data: latestPendingRequest, error: latestError } = await supabase
    .from('robux_requests')
    .select('id, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestError) throw latestError;

  const currentCount = count ?? 0;
  const latestChanged = latestPendingRequest?.id !== lastLatestPendingRequest?.id;
  if (currentCount === lastPendingRequestCount && !latestChanged) return;
  const hasNewerPendingRequest = Boolean(
    latestPendingRequest
    && (!lastLatestPendingRequest
      || Date.parse(latestPendingRequest.created_at) > Date.parse(lastLatestPendingRequest.created_at))
  );
  lastPendingRequestCount = currentCount;
  lastLatestPendingRequest = latestPendingRequest;
  requestCounts.pending.textContent = String(currentCount);
  requestUpdateText.textContent = hasNewerPendingRequest
    ? 'Llegó una solicitud pendiente nueva. Actualiza la bandeja para revisarla.'
    : `La bandeja cambió: hay ${currentCount} solicitudes pendientes. Actualiza para ver los cambios.`;
  requestUpdateNotice.hidden = false;
}

async function refreshRequestList(button) {
  const hasDraftText = [...requestsList.querySelectorAll('textarea')].some((input) => (
    input.value !== (input.dataset.originalValue || '')
  ));
  const hasPendingFile = [...requestsList.querySelectorAll('input[type="file"]')].some((input) => (
    input.files.length > 0
  ));
  const hasDraftStatus = [...requestsList.querySelectorAll('select')].some((select) => (
    select.value !== select.dataset.originalValue
  ));
  if (hasDraftText || hasPendingFile || hasDraftStatus) {
    showMessage(requestsMessage, 'Guarda o limpia los cambios en las solicitudes antes de actualizar la bandeja para no perderlos.');
    return;
  }

  button.disabled = true;
  try {
    await loadRequests();
    showMessage(requestsMessage, 'Bandeja actualizada.', true);
  } catch (error) {
    showMessage(requestsMessage, error.message || 'No se pudo actualizar la bandeja.');
  } finally {
    button.disabled = false;
  }
}

function startPendingRequestPolling() {
  const checkChanges = () => {
    if (document.visibilityState !== 'visible') return;
    checkPendingRequestChanges().catch((error) => {
      showMessage(requestsMessage, error.message || 'No se pudo revisar si llegaron solicitudes nuevas.');
    });
  };
  window.setInterval(checkChanges, 30_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkChanges();
  });
}

async function renderFilteredRequests() {
  const currentRender = ++renderId;
  const query = normalizeSearchText(requestSearch.value.trim());
  const selectedStatus = requestFilter.value;
  const filteredRequests = requests.filter((request) => {
    if (selectedStatus === 'repeat_pending') {
      if (request.status !== 'pending' || !getPriorPaidRequests(request).length) return false;
    }
    if (selectedStatus === 'paid' && !request.paid_at) return false;
    if (selectedStatus === 'approved' && (request.status !== 'approved' || request.paid_at)) return false;
    if (
      selectedStatus !== 'all'
      && selectedStatus !== 'paid'
      && selectedStatus !== 'repeat_pending'
      && request.status !== selectedStatus
    ) return false;
    const profile = profilesById.get(request.profile_id);
    return normalizeSearchText([
      profile?.username,
      profile?.roblox_username,
      profile?.member_code,
      request.amount,
      request.message
    ].join(' ')).includes(query);
  });

  requestResultCount.textContent = `${filteredRequests.length} solicitudes`;
  if (!filteredRequests.length) {
    requestsList.replaceChildren(
      createTextElement('p', 'empty-state', selectedStatus === 'pending'
        ? 'No hay solicitudes pendientes.'
        : 'No se encontraron solicitudes.')
    );
    return;
  }

  const cards = await Promise.all(filteredRequests.map(async (request) => {
    const profile = profilesById.get(request.profile_id);
    const card = document.createElement('article');
    card.className = 'request-card admin-request-card';
    card.dataset.requestId = request.id;

    const title = document.createElement('h2');
    const memberLink = createTextElement('a', 'request-member-link', profile?.username || 'Cuenta');
    memberLink.href = `./member.html?id=${encodeURIComponent(request.profile_id)}`;
    title.append(memberLink, document.createTextNode(` · ${request.amount} Robux`));
    card.append(
      title,
      createTextElement('span', `status-badge status-${request.paid_at ? 'paid' : request.status}`, statusLabel(request)),
      createTextElement('p', 'request-date', `Enviada: ${formatDate(request.created_at)}`)
    );
    const priorPaidRequests = getPriorPaidRequests(request);
    if (priorPaidRequests.length) {
      const previousTotal = priorPaidRequests.reduce((total, previous) => total + previous.amount, 0);
      const latestDelivery = priorPaidRequests[0];
      const matchedByRobloxUsername = priorPaidRequests.some((previous) => (
        previous.profile_id !== request.profile_id
        && normalizeSearchText(profilesById.get(previous.profile_id)?.roblox_username).trim()
          === normalizeSearchText(profile?.roblox_username).trim()
      ));
      const warning = document.createElement('aside');
      warning.className = 'request-repeat-warning';
      warning.setAttribute('role', 'note');
      warning.append(
        createTextElement('strong', '', 'Posible solicitud repetida'),
        createTextElement(
          'span',
          '',
          `Ya recibió ${previousTotal} Robux en ${priorPaidRequests.length} entrega${priorPaidRequests.length === 1 ? '' : 's'}. Última: ${formatDate(latestDelivery.paid_at)}.`
        ),
        createTextElement(
          'span',
          'request-repeat-match',
          matchedByRobloxUsername ? 'Coincide el usuario de Roblox.' : 'Es la misma cuenta de miembro.'
        )
      );
      card.append(warning);
    }
    if (profile) {
      card.append(
        createTextElement('p', 'request-note', `Roblox: ${profile.roblox_username || 'Sin completar'}`),
        createTextElement('p', 'request-note', `ID: ${profile.member_code || 'No disponible'}`)
      );
      if (profile.donation_game_url) {
        const gameLink = createTextElement('a', 'evidence-link', 'Abrir juego');
        gameLink.href = profile.donation_game_url;
        gameLink.target = '_blank';
        gameLink.rel = 'noopener noreferrer';
        card.append(gameLink);
      }
    }

    if (request.message) card.append(createTextElement('p', 'request-note', request.message));
    if (request.admin_note) card.append(createTextElement('p', 'admin-note', `Respuesta: ${request.admin_note}`));
    card.append(await createEvidenceLink(request.evidence_path));
    if (request.paid_at) {
      card.append(createTextElement('p', 'request-date', `Enviada: ${formatDate(request.paid_at)}`));
      if (request.delivery_note) {
        card.append(createTextElement('p', 'admin-note', `Mensaje: ${request.delivery_note}`));
      }
      if (request.delivery_evidence_path) {
        card.append(await createEvidenceLink(request.delivery_evidence_path, 'Ver comprobante de entrega'));
      }
    }

    if (request.status === 'pending') {
      const noteLabel = createTextElement('label', 'admin-note-label', 'Respuesta (opcional)');
      const noteInput = document.createElement('textarea');
      noteInput.className = 'admin-note-input';
      noteInput.dataset.originalValue = '';
      noteInput.maxLength = 500;
      noteInput.rows = 2;
      noteLabel.append(noteInput);
      const actions = document.createElement('div');
      actions.className = 'review-actions';
      for (const [status, label, className] of [
        ['approved', 'Aprobar', 'button button-dark'],
        ['rejected', 'Rechazar', 'button button-reject']
      ]) {
        const button = createTextElement('button', className, label);
        button.type = 'button';
        button.dataset.status = status;
        actions.append(button);
      }
      card.append(noteLabel, actions);
    } else if (request.status === 'approved' && !request.paid_at) {
      const evidenceLabel = createTextElement('label', 'admin-note-label', 'Captura del envío');
      const evidenceInput = document.createElement('input');
      evidenceInput.className = 'delivery-evidence-input';
      evidenceInput.type = 'file';
      evidenceInput.accept = 'image/*';
      evidenceInput.required = true;
      evidenceLabel.append(evidenceInput);

      const noteLabel = createTextElement('label', 'admin-note-label', 'Mensaje para el usuario (opcional)');
      const noteInput = document.createElement('textarea');
      noteInput.className = 'admin-note-input delivery-note-input';
      noteInput.dataset.originalValue = '';
      noteInput.maxLength = 500;
      noteInput.rows = 2;
      noteLabel.append(noteInput);

      const actions = document.createElement('div');
      actions.className = 'review-actions';
      const paidButton = createTextElement('button', 'button button-paid', 'Confirmar envío');
      paidButton.type = 'button';
      paidButton.dataset.markPaid = 'true';
      actions.append(paidButton);
      card.append(evidenceLabel, noteLabel, actions);
    }

    if (request.status !== 'pending' && !request.paid_at) {
      const editSection = document.createElement('details');
      editSection.className = 'admin-request-edit';
      editSection.append(createTextElement('summary', '', 'Editar respuesta'));
      const statusLabel = createTextElement('label', 'admin-note-label', 'Estado');
      const statusSelect = document.createElement('select');
      statusSelect.className = 'admin-edit-status';
      for (const [value, label] of [['pending', 'Pendiente'], ['approved', 'Aprobada'], ['rejected', 'Rechazada']]) {
        const option = createTextElement('option', '', label);
        option.value = value;
        statusSelect.append(option);
      }
      statusSelect.value = request.status;
      statusSelect.dataset.originalValue = request.status;
      statusLabel.append(statusSelect);
      const responseLabel = createTextElement('label', 'admin-note-label', 'Respuesta');
      const responseInput = document.createElement('textarea');
      responseInput.className = 'admin-note-input admin-edit-note';
      responseInput.maxLength = 500;
      responseInput.rows = 2;
      responseInput.value = request.admin_note || '';
      responseInput.dataset.originalValue = request.admin_note || '';
      responseLabel.append(responseInput);
      const saveButton = createTextElement('button', 'button button-outline', 'Guardar');
      saveButton.type = 'button';
      saveButton.dataset.action = 'edit-request';
      const actions = document.createElement('div');
      actions.className = 'review-actions';
      actions.append(saveButton);
      editSection.append(statusLabel, responseLabel, actions);
      card.append(editSection);
    }

    const deleteActions = document.createElement('div');
    deleteActions.className = 'review-actions admin-delete-actions';
    const deleteButton = createTextElement('button', 'button button-delete', 'Eliminar solicitud');
    deleteButton.type = 'button';
    deleteButton.dataset.action = 'delete-request';
    deleteActions.append(deleteButton);
    card.append(deleteActions);
    return card;
  }));
  if (currentRender === renderId) requestsList.replaceChildren(...cards);
}

async function updateRequestStatus(button) {
  const card = button.closest('[data-request-id]');
  const actions = card.querySelectorAll('button[data-status]');
  actions.forEach((action) => { action.disabled = true; });
  const status = button.dataset.status;
  try {
    const { data, error } = await supabase
      .from('robux_requests')
      .update({
        status,
        admin_note: card.querySelector('.admin-note-input').value.trim() || null,
        reviewed_at: new Date().toISOString(),
        reviewed_by: sessionUser.id
      })
      .eq('id', card.dataset.requestId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La solicitud ya fue revisada. Actualiza la bandeja.');
    await loadRequests();
    showMessage(requestsMessage, status === 'approved' ? 'Solicitud aprobada.' : 'Solicitud rechazada.', true);
  } catch (error) {
    showMessage(requestsMessage, error.message || 'No se pudo actualizar la solicitud.');
    actions.forEach((action) => { action.disabled = false; });
  }
}

async function confirmDelivery(button) {
  const card = button.closest('[data-request-id]');
  const evidenceInput = card.querySelector('.delivery-evidence-input');
  const file = evidenceInput.files[0];
  if (!file) {
    showMessage(requestsMessage, 'Adjunta la captura del envío.');
    evidenceInput.focus();
    return;
  }

  const actions = card.querySelectorAll('button[data-mark-paid]');
  actions.forEach((action) => { action.disabled = true; });
  button.textContent = 'Guardando...';
  let evidencePath;
  let evidenceUploaded = false;
  try {
    const evidence = await prepareEvidence(file);
    evidencePath = `${sessionUser.id}/deliveries/${card.dataset.requestId}-${createEvidenceId()}.${evidence.extension}`;
    const { error: uploadError } = await supabase.storage
      .from(evidenceBucket)
      .upload(evidencePath, evidence.file, { contentType: evidence.contentType, upsert: false });
    if (uploadError) throw uploadError;
    evidenceUploaded = true;

    const { data, error } = await supabase
      .from('robux_requests')
      .update({
        delivery_note: card.querySelector('.delivery-note-input').value.trim() || null,
        delivery_evidence_path: evidencePath,
        paid_at: new Date().toISOString(),
        paid_by: sessionUser.id
      })
      .eq('id', card.dataset.requestId)
      .eq('status', 'approved')
      .is('paid_at', null)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La solicitud ya se pagó o cambió de estado. Actualiza la bandeja.');
    await loadRequests();
    showMessage(requestsMessage, 'Envío registrado.', true);
  } catch (error) {
    showMessage(
      requestsMessage,
      evidenceUploaded
        ? `No se pudo registrar el envío; la captura quedó subida: ${error.message}`
        : error.message || 'No se pudo confirmar el envío.'
    );
    actions.forEach((action) => { action.disabled = false; });
    button.textContent = 'Confirmar envío';
  }
}

async function editRequest(button) {
  const card = button.closest('[data-request-id]');
  button.disabled = true;
  try {
    const status = card.querySelector('.admin-edit-status').value;
    const { data, error } = await supabase
      .from('robux_requests')
      .update({
        status,
        admin_note: card.querySelector('.admin-edit-note').value.trim() || null,
        reviewed_at: status === 'pending' ? null : new Date().toISOString(),
        reviewed_by: status === 'pending' ? null : sessionUser.id
      })
      .eq('id', card.dataset.requestId)
      .is('paid_at', null)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('No se pudo editar. Actualiza la bandeja.');
    await loadRequests();
    showMessage(requestsMessage, 'Solicitud actualizada.', true);
  } catch (error) {
    showMessage(requestsMessage, error.message || 'No se pudo editar la solicitud.');
    button.disabled = false;
  }
}

async function deleteRequest(button) {
  const card = button.closest('[data-request-id]');
  if (!window.confirm('¿Eliminar esta solicitud y sus capturas? Esta acción no se puede deshacer.')) return;
  const request = requests.find((item) => item.id === card.dataset.requestId);
  if (!request) {
    showMessage(requestsMessage, 'Actualiza la bandeja antes de eliminar.');
    return;
  }

  button.disabled = true;
  try {
    const evidencePaths = [...new Set([request.evidence_path, request.delivery_evidence_path].filter(Boolean))];
    if (evidencePaths.length) {
      const { error } = await supabase.storage.from(evidenceBucket).remove(evidencePaths);
      if (error) throw error;
    }
    const { data, error } = await supabase
      .from('robux_requests')
      .delete()
      .eq('id', request.id)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!data) throw new Error('La solicitud ya no existe o no se pudo eliminar.');
    await loadRequests();
    showMessage(requestsMessage, 'Solicitud eliminada.', true);
  } catch (error) {
    showMessage(requestsMessage, error.message || 'No se pudo eliminar la solicitud.');
    button.disabled = false;
  }
}

requestsList.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-status], button[data-mark-paid], button[data-action]');
  if (!button) return;
  if (button.dataset.status) await updateRequestStatus(button);
  else if (button.dataset.markPaid) await confirmDelivery(button);
  else if (button.dataset.action === 'edit-request') await editRequest(button);
  else if (button.dataset.action === 'delete-request') await deleteRequest(button);
});

requestSearch.addEventListener('input', () => {
  renderFilteredRequests().catch((error) => {
    showMessage(requestsMessage, error.message || 'No se pudo filtrar la bandeja.');
  });
});
requestFilter.addEventListener('change', () => {
  renderFilteredRequests().catch((error) => {
    showMessage(requestsMessage, error.message || 'No se pudo filtrar la bandeja.');
  });
});
refreshRequestsButton.addEventListener('click', (event) => refreshRequestList(event.currentTarget));
refreshChangedRequestsButton.addEventListener('click', (event) => refreshRequestList(event.currentTarget));

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  const { error } = await supabase.auth.signOut();
  if (error) {
    showMessage(globalMessage, error.message || 'No se pudo cerrar sesión.');
    globalMessage.hidden = false;
    logoutButton.disabled = false;
    return;
  }
  window.location.replace('./index.html');
});

async function initializeRequests() {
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
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('username, is_admin')
    .eq('id', sessionUser.id)
    .single();
  if (profileError) throw profileError;
  if (!profile.is_admin) {
    window.location.replace('./dashboard.html');
    return;
  }
  loginName.textContent = profile.username;
  await loadRequests();
  startPendingRequestPolling();
}

initializeRequests().catch((error) => {
  showMessage(globalMessage, error.message || 'No se pudo cargar la bandeja.');
  globalMessage.hidden = false;
});
