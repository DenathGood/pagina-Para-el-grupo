import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createEvidenceId, maxEvidenceSize, prepareEvidence } from './media.js';

const config = window.APP_CONFIG;
const evidenceBucket = 'robux-event-proofs';
const dashboardTitle = document.querySelector('#dashboard-title');
const dashboardDescription = document.querySelector('#dashboard-description');
const memberQuickLinks = document.querySelector('#member-quick-links');
const dashboardRobloxUsername = document.querySelector('#dashboard-roblox-username');
const dashboardMemberCode = document.querySelector('#dashboard-member-code');
const dashboardDonationGame = document.querySelector('#dashboard-donation-game');
const dashboardNoGame = document.querySelector('#dashboard-no-game');

const globalMessage = document.querySelector('#global-message');
const memberLogin = document.querySelector('#member-login');
const logoutButton = document.querySelector('#logout-button');
const profileCompletion = document.querySelector('#profile-completion');
const requestPanel = document.querySelector('#request-panel');
const requestProfileHintText = document.querySelector('#request-profile-hint-text');
const requestProfileLink = document.querySelector('#request-profile-link');
const requestForm = document.querySelector('#request-form');
const sendRequestButton = document.querySelector('#send-request-button');
const requestMessageStatus = document.querySelector('#request-message-status');
const evidenceFileInput = document.querySelector('#evidence-file');
const evidenceFileStatus = document.querySelector('#evidence-file-status');
const evidencePreviewWrap = document.querySelector('#evidence-preview-wrap');
const evidencePreview = document.querySelector('#evidence-preview');
const memberRequestsPanel = document.querySelector('#member-requests-panel');
const memberRequestsMessage = document.querySelector('#member-requests-message');
const memberRequestsList = document.querySelector('#member-requests-list');
const refreshMemberRequestsButton = document.querySelector('#refresh-member-requests-button');
const adminHomePanel = document.querySelector('#admin-home-panel');
const adminMembersPanel = document.querySelector('#admin-members-panel');
const adminRequestsLink = document.querySelector('.admin-requests-link');
const adminMembersLink = document.querySelector('.admin-members-link');
const adminPendingCount = document.querySelector('#admin-pending-count');
const adminPendingSummary = document.querySelector('#admin-pending-summary');
const adminMessage = document.querySelector('#admin-message');
const adminRequestsList = document.querySelector('#admin-requests-list');
const adminRequestSearch = document.querySelector('#admin-request-search');
const adminRequestStatus = document.querySelector('#admin-request-status');
const adminResultCount = document.querySelector('#admin-result-count');
const adminMembersList = document.querySelector('#admin-members-list');
const adminMemberSearch = document.querySelector('#admin-member-search');
const adminMemberResultCount = document.querySelector('#admin-member-result-count');
const adminMembersMessage = document.querySelector('#admin-members-message');
const communityMediaBucket = 'community-media';
const requestCounts = {
  pending: document.querySelector('#pending-request-count'),
  approved: document.querySelector('#approved-request-count'),
  rejected: document.querySelector('#rejected-request-count'),
  paid: document.querySelector('#paid-request-count')
};

let supabase;
let sessionUser;
let memberProfile;
let adminRequests = [];
let adminProfilesById = new Map();
let adminMembers = [];
let adminRenderId = 0;
let adminMembersRenderId = 0;
let memberRequestRenderId = 0;
let evidencePreviewUrl;
let lastAdminLatestPendingRequest = null;
let hasLoadedAdminPendingCount = false;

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

function getInitials(name) {
  return String(name || '?').trim().slice(0, 1).toUpperCase() || '?';
}

function validateGameUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return url.protocol === 'https:'
    && ['roblox.com', 'www.roblox.com'].includes(url.hostname);
}

async function createEvidenceLink(path) {
  const { data, error } = await supabase.storage
    .from(evidenceBucket)
    .createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

function addEvidenceLink(card, signedUrl, label = 'Ver captura') {
  const link = createTextElement('a', 'evidence-link', label);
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

function requestStatusLabel(request) {
  return request.paid_at ? 'Robux enviados' : statusLabel(request.status);
}

function updateRequestReadiness() {
  const profileComplete = Boolean(memberProfile?.roblox_username && memberProfile?.donation_game_url);
  sendRequestButton.disabled = Boolean(memberProfile?.is_admin) || !profileComplete;
  profileCompletion.textContent = profileComplete
    ? 'Perfil listo: ya puedes enviar una solicitud.'
    : 'Completa tu usuario de Roblox y el enlace de tu juego para desbloquear las solicitudes.';
  profileCompletion.classList.toggle('is-complete', profileComplete);
  requestProfileHintText.textContent = profileComplete
    ? 'Tu perfil está listo. Completa los datos de la solicitud y agrega la captura del evento.'
    : 'Guarda primero tu usuario de Roblox y el enlace de tu juego para poder solicitar.';
  requestProfileLink.hidden = profileComplete;
}

async function renderMemberRequests() {
  const renderId = ++memberRequestRenderId;
  const { data: requests, error } = await supabase
    .from('robux_requests')
    .select('id, amount, message, status, admin_note, created_at, reviewed_at, delivery_note, delivery_evidence_path, paid_at')
    .eq('profile_id', sessionUser.id)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (renderId !== memberRequestRenderId) return;

  if (!requests.length) {
    memberRequestsList.replaceChildren(
      createTextElement('p', 'empty-state', 'Todavía no has enviado solicitudes. Cuando envíes una, podrás seguir su estado aquí.')
    );
    showMessage(memberRequestsMessage, '');
    return;
  }

  const cards = await Promise.all(requests.map(async (request) => {
    const card = document.createElement('article');
    card.className = 'request-card member-request-card';
    card.append(
      createTextElement('h3', '', `Solicitud de ${request.amount} Robux`),
      createTextElement('span', `status-badge status-${request.paid_at ? 'paid' : request.status}`, requestStatusLabel(request)),
      createTextElement('p', 'request-date', `Enviada: ${formatDate(request.created_at)}`)
    );
    if (request.reviewed_at) {
      card.append(createTextElement('p', 'request-date', `Revisada: ${formatDate(request.reviewed_at)}`));
    }
    if (request.message) {
      card.append(createTextElement('p', 'request-note', `Tu nota: ${request.message}`));
    }
    if (request.admin_note) {
      card.append(createTextElement('p', 'admin-note', `Respuesta del administrador: ${request.admin_note}`));
    }
    if (request.paid_at) {
      card.append(createTextElement('p', 'request-date', `Robux enviados: ${formatDate(request.paid_at)}`));
    }
    if (request.delivery_note) {
      card.append(createTextElement('p', 'admin-note', `Mensaje del administrador: ${request.delivery_note}`));
    }

    const statusMessage = request.paid_at
      ? 'El administrador confirmó el envío de tus Robux. Puedes abrir el comprobante adjunto.'
      : request.status === 'pending'
        ? 'Ya recibimos tu solicitud y está pendiente de revisión. No necesitas enviarla otra vez.'
        : request.status === 'approved'
          ? 'Tu solicitud fue aprobada y está pendiente de que te envíen los Robux.'
          : 'Tu solicitud fue rechazada. Revisa la respuesta del administrador para más información.';
    card.append(createTextElement('p', 'member-request-status-message', statusMessage));
    if (request.delivery_evidence_path) {
      addEvidenceLink(
        card,
        await createEvidenceLink(request.delivery_evidence_path),
        'Ver comprobante de entrega'
      );
    }
    return card;
  }));
  if (renderId !== memberRequestRenderId) return;
  memberRequestsList.replaceChildren(...cards);
  showMessage(memberRequestsMessage, '');
}

function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('es');
}

async function renderAdminRequests() {
  showMessage(adminMessage, '');
  const { data: requests, error } = await supabase
    .from('robux_requests')
    .select('id, profile_id, amount, evidence_path, message, status, admin_note, created_at, delivery_note, delivery_evidence_path, paid_at, paid_by')
    .order('created_at', { ascending: false });
  if (error) throw error;

  adminRequests = requests || [];
  const profileIds = [...new Set(adminRequests.map((request) => request.profile_id))];
  if (profileIds.length) {
    const { data: profiles, error: profilesError } = await supabase
      .from('profiles')
      .select('id, username, roblox_username, donation_game_url, member_code')
      .in('id', profileIds);
    if (profilesError) throw profilesError;
    adminProfilesById = new Map(profiles.map((profile) => [profile.id, profile]));
  } else {
    adminProfilesById = new Map();
  }

  for (const status of ['pending', 'approved', 'rejected']) {
    requestCounts[status].textContent = String(
      adminRequests.filter((request) => (
        request.status === status && !(status === 'approved' && request.paid_at)
      )).length
    );
  }
  requestCounts.paid.textContent = String(adminRequests.filter((request) => request.paid_at).length);
  await renderFilteredAdminRequests();
}

async function renderFilteredAdminRequests() {
  const renderId = ++adminRenderId;
  const query = normalizeSearchText(adminRequestSearch.value.trim());
  const selectedStatus = adminRequestStatus.value;
  const filteredRequests = adminRequests.filter((request) => {
    if (selectedStatus === 'paid' && !request.paid_at) return false;
    if (selectedStatus === 'approved' && (request.status !== 'approved' || request.paid_at)) return false;
    if (selectedStatus !== 'all' && selectedStatus !== 'paid' && request.status !== selectedStatus) return false;
    const profile = adminProfilesById.get(request.profile_id);
    const searchableText = normalizeSearchText([
      profile?.username,
      profile?.roblox_username,
      profile?.member_code,
      request.amount,
      request.message,
      request.admin_note,
      request.delivery_note
    ].join(' '));
    return searchableText.includes(query);
  });

  adminResultCount.textContent = `Mostrando ${filteredRequests.length} de ${adminRequests.length} solicitudes`;
  if (!filteredRequests.length) {
    const message = adminRequests.length
      ? 'No hay solicitudes que coincidan con la busqueda y el filtro.'
      : 'La bandeja esta vacia.';
    adminRequestsList.replaceChildren(createTextElement('p', 'empty-state', message));
    return;
  }

  const cards = await Promise.all(filteredRequests.map(async (request) => {
    const profile = adminProfilesById.get(request.profile_id);
    const card = document.createElement('article');
    card.className = 'request-card admin-request-card';
    card.dataset.requestId = request.id;
    card.append(
      createTextElement('h3', '', `${profile?.username || 'Cuenta'} · ${request.amount} Robux`),
      createTextElement('span', `status-badge status-${request.paid_at ? 'paid' : request.status}`, requestStatusLabel(request)),
      createTextElement('p', 'request-date', `Enviada: ${formatDate(request.created_at)}`)
    );

    if (profile) {
      card.append(
        createTextElement('p', 'request-note', `Usuario de Roblox: ${profile.roblox_username || 'Sin completar'}`),
        createTextElement('p', 'request-note', `ID de miembro: ${profile.member_code || 'No disponible'}`)
      );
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
    if (request.paid_at) {
      card.append(createTextElement('p', 'request-date', `Robux enviados: ${formatDate(request.paid_at)}`));
      if (request.delivery_note) {
        card.append(createTextElement('p', 'admin-note', `Mensaje de entrega: ${request.delivery_note}`));
      }
      if (request.delivery_evidence_path) {
        addEvidenceLink(
          card,
          await createEvidenceLink(request.delivery_evidence_path),
          'Ver comprobante de entrega'
        );
      }
    }

    if (request.status === 'pending') {
      const noteLabel = createTextElement('label', 'admin-note-label', 'Respuesta (opcional)');
      const noteInput = document.createElement('textarea');
      noteInput.className = 'admin-note-input';
      noteInput.maxLength = 500;
      noteInput.rows = 2;
      noteLabel.append(noteInput);
      const actions = document.createElement('div');
      actions.className = 'review-actions';
      const approveButton = createTextElement('button', 'button button-dark', 'Aprobar solicitud');
      approveButton.type = 'button';
      approveButton.dataset.status = 'approved';
      const rejectButton = createTextElement('button', 'button button-reject', 'Rechazar solicitud');
      rejectButton.type = 'button';
      rejectButton.dataset.status = 'rejected';
      actions.append(approveButton, rejectButton);
      card.append(noteLabel, actions);
    } else if (request.status === 'approved' && !request.paid_at) {
      const deliveryEvidenceLabel = createTextElement('label', 'admin-note-label', 'Captura del envío de Robux (obligatoria)');
      const deliveryEvidenceInput = document.createElement('input');
      deliveryEvidenceInput.className = 'delivery-evidence-input';
      deliveryEvidenceInput.type = 'file';
      deliveryEvidenceInput.accept = 'image/*';
      deliveryEvidenceInput.required = true;
      deliveryEvidenceLabel.append(deliveryEvidenceInput);

      const deliveryNoteLabel = createTextElement('label', 'admin-note-label', 'Mensaje para el usuario (opcional)');
      const deliveryNoteInput = document.createElement('textarea');
      deliveryNoteInput.className = 'admin-note-input delivery-note-input';
      deliveryNoteInput.maxLength = 500;
      deliveryNoteInput.rows = 2;
      deliveryNoteLabel.append(deliveryNoteInput);

      const actions = document.createElement('div');
      actions.className = 'review-actions';
      const paidButton = createTextElement('button', 'button button-paid', 'Confirmar envío de Robux');
      paidButton.type = 'button';
      paidButton.dataset.markPaid = 'true';
      card.append(deliveryEvidenceLabel, deliveryNoteLabel, actions);
      actions.append(paidButton);
    }

    if (request.status !== 'pending' && !request.paid_at) {
      const editSection = document.createElement('details');
      editSection.className = 'admin-request-edit';
      editSection.append(createTextElement('summary', '', 'Editar decisión o respuesta'));

      const statusLabelElement = createTextElement('label', 'admin-note-label', 'Estado de la solicitud');
      const statusSelect = document.createElement('select');
      statusSelect.className = 'admin-edit-status';
      for (const [value, label] of [
        ['pending', 'Pendiente'],
        ['approved', 'Aprobada'],
        ['rejected', 'Rechazada']
      ]) {
        const option = createTextElement('option', '', label);
        option.value = value;
        statusSelect.append(option);
      }
      statusSelect.value = request.status;
      statusLabelElement.append(statusSelect);

      const responseLabel = createTextElement('label', 'admin-note-label', 'Respuesta para el usuario');
      const responseInput = document.createElement('textarea');
      responseInput.className = 'admin-note-input admin-edit-note';
      responseInput.maxLength = 500;
      responseInput.rows = 2;
      responseInput.value = request.admin_note || '';
      responseLabel.append(responseInput);

      const saveEditButton = createTextElement('button', 'button button-outline', 'Guardar cambios');
      saveEditButton.type = 'button';
      saveEditButton.dataset.action = 'edit-request';
      const editActions = document.createElement('div');
      editActions.className = 'review-actions';
      editActions.append(saveEditButton);
      editSection.append(statusLabelElement, responseLabel, editActions);
      card.append(editSection);
    }

    const deleteButton = createTextElement('button', 'button button-delete', 'Eliminar solicitud');
    deleteButton.type = 'button';
    deleteButton.dataset.action = 'delete-request';
    const deleteActions = document.createElement('div');
    deleteActions.className = 'review-actions admin-delete-actions';
    deleteActions.append(deleteButton);
    card.append(deleteActions);
    return card;
  }));
  if (renderId !== adminRenderId) return;
  adminRequestsList.replaceChildren(...cards);
}

async function renderAdminMembers() {
  showMessage(adminMembersMessage, '');
  const { data: members, error } = await supabase
    .from('profiles')
    .select('id, username, roblox_username, donation_game_url, member_code, avatar_path, is_admin')
    .order('username', { ascending: true });
  if (error) throw error;
  adminMembers = members || [];
  await renderFilteredAdminMembers();
}

async function renderFilteredAdminMembers() {
  const renderId = ++adminMembersRenderId;
  showMessage(adminMembersMessage, '');
  const query = normalizeSearchText(adminMemberSearch.value.trim());
  const filteredMembers = adminMembers.filter((member) => (
    normalizeSearchText([
      member.username,
      member.roblox_username,
      member.member_code,
      member.donation_game_url
    ].join(' ')).includes(query)
  ));
  adminMemberResultCount.textContent = `Mostrando ${filteredMembers.length} de ${adminMembers.length} miembros`;
  if (!filteredMembers.length) {
    adminMembersList.replaceChildren(
      createTextElement('p', 'empty-state', adminMembers.length
        ? 'No hay miembros que coincidan con la búsqueda.'
        : 'Todavía no hay miembros registrados.')
    );
    return;
  }

  const avatarPaths = [...new Set(filteredMembers.map((member) => member.avatar_path).filter(Boolean))];
  const avatarUrlsByPath = new Map();
  let avatarFailures = 0;
  if (avatarPaths.length) {
    const { data, error } = await supabase.storage
      .from(communityMediaBucket)
      .createSignedUrls(avatarPaths, 3600);
    if (error) throw error;
    for (const item of data) {
      if (item.error) {
        avatarFailures += 1;
        continue;
      }
      if (item.signedUrl) avatarUrlsByPath.set(item.path, item.signedUrl);
    }
  }

  const cards = filteredMembers.map((member) => {
    const card = document.createElement('article');
    card.className = 'member-directory-card';
    const avatar = document.createElement('div');
    avatar.className = 'member-directory-avatar';
    const initials = createTextElement('span', '', getInitials(member.username));
    avatar.append(initials);
    const avatarUrl = avatarUrlsByPath.get(member.avatar_path);
    if (avatarUrl) {
      const image = document.createElement('img');
      image.src = avatarUrl;
      image.alt = '';
      image.loading = 'lazy';
      image.onerror = () => image.remove();
      avatar.append(image);
    }

    const details = document.createElement('div');
    details.className = 'member-directory-details';
    const nameRow = document.createElement('div');
    nameRow.className = 'member-directory-name';
    const nameHeading = createTextElement('h3', '', '');
    const profileLink = createTextElement('a', 'member-profile-link', member.username);
    profileLink.href = `./member.html?id=${encodeURIComponent(member.id)}`;
    nameHeading.append(profileLink);
    nameRow.append(nameHeading);
    if (member.is_admin) nameRow.append(createTextElement('span', 'member-admin-badge', 'Admin'));
    details.append(nameRow);
    details.append(
      createTextElement('p', 'member-directory-meta', `Roblox: ${member.roblox_username || 'Sin completar'}`),
      createTextElement('p', 'member-directory-meta', `ID: ${member.member_code || 'No disponible'}`)
    );
    const footer = document.createElement('div');
    footer.className = 'member-directory-footer';
    if (member.donation_game_url && validateGameUrl(member.donation_game_url)) {
      const gameLink = createTextElement('a', 'member-game-link', 'Abrir juego ↗');
      gameLink.href = member.donation_game_url;
      gameLink.target = '_blank';
      gameLink.rel = 'noopener noreferrer';
      footer.append(gameLink);
    } else {
      footer.append(createTextElement('span', 'member-directory-meta', 'Juego sin configurar'));
    }
    card.append(avatar, details, footer);
    return card;
  });
  if (renderId !== adminMembersRenderId) return;
  adminMembersList.replaceChildren(...cards);
  showMessage(
    adminMembersMessage,
    avatarFailures
      ? `No se pudieron cargar ${avatarFailures} foto${avatarFailures === 1 ? '' : 's'} de perfil.`
      : ''
  );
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
  profileCompletion.hidden = data.is_admin;
  dashboardTitle.textContent = data.is_admin ? 'Panel de comunidad' : 'Tu cuenta';
  memberQuickLinks.hidden = data.is_admin;
  dashboardDescription.textContent = data.is_admin
    ? 'Solicitudes y miembros.'
    : 'Solicita Robux y sigue el estado.';
  dashboardRobloxUsername.textContent = data.roblox_username || 'Sin configurar';
  dashboardMemberCode.textContent = data.member_code || 'No disponible';
  dashboardDonationGame.hidden = !data.donation_game_url || !validateGameUrl(data.donation_game_url);
  dashboardDonationGame.href = dashboardDonationGame.hidden ? '#' : data.donation_game_url;
  dashboardNoGame.hidden = !dashboardDonationGame.hidden;
  adminHomePanel.hidden = !data.is_admin;
  adminRequestsLink.hidden = !data.is_admin;
  adminMembersPanel.hidden = !data.is_admin;
  adminMembersLink.hidden = !data.is_admin;
  requestPanel.hidden = data.is_admin;
  memberRequestsPanel.hidden = data.is_admin;
  updateRequestReadiness();
}

async function updateAdminPendingCount() {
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

  const pendingCount = count ?? 0;
  const hasNewerRequest = Boolean(
    hasLoadedAdminPendingCount
    && latestPendingRequest
    && (!lastAdminLatestPendingRequest
      || Date.parse(latestPendingRequest.created_at) > Date.parse(lastAdminLatestPendingRequest.created_at))
  );
  const pendingListChanged = Boolean(
    hasLoadedAdminPendingCount
    && latestPendingRequest?.id !== lastAdminLatestPendingRequest?.id
  );
  adminPendingCount.textContent = String(pendingCount);
  adminPendingCount.setAttribute(
    'aria-label',
    `${pendingCount} solicitud${pendingCount === 1 ? '' : 'es'} pendiente${pendingCount === 1 ? '' : 's'}`
  );
  lastAdminLatestPendingRequest = latestPendingRequest;
  adminPendingSummary.textContent = hasNewerRequest
    ? `Llegó una solicitud nueva. Hay ${pendingCount} pendientes; abre Solicitudes para revisarla.`
    : pendingListChanged
      ? `La bandeja cambió. Hay ${pendingCount} solicitudes pendientes; abre Solicitudes para ver el estado actual.`
      : pendingCount === 1
        ? 'Hay 1 solicitud pendiente. El contador se actualiza automáticamente.'
        : `Hay ${pendingCount} solicitudes pendientes. El contador se actualiza automáticamente.`;
  hasLoadedAdminPendingCount = true;
}

function startAdminPendingCountRefresh() {
  const refreshCount = () => {
    if (document.visibilityState !== 'visible') return;
    updateAdminPendingCount().catch((error) => {
      adminPendingSummary.textContent = `No se pudo actualizar el contador: ${error.message}`;
    });
  };
  window.setInterval(refreshCount, 30_000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refreshCount();
  });
}

evidenceFileInput.addEventListener('change', () => {
  if (evidencePreviewUrl) URL.revokeObjectURL(evidencePreviewUrl);
  evidencePreviewUrl = undefined;
  const file = evidenceFileInput.files[0];
  if (!file) {
    evidencePreviewWrap.hidden = true;
    evidencePreview.removeAttribute('src');
    evidenceFileStatus.textContent = 'JPG, PNG y WebP; la imagen solo la verá el administrador.';
    return;
  }
  if (file.type.startsWith('image/')) {
    evidencePreviewUrl = URL.createObjectURL(file);
    evidencePreview.src = evidencePreviewUrl;
    evidencePreviewWrap.hidden = false;
  } else {
    evidencePreviewWrap.hidden = true;
    evidencePreview.removeAttribute('src');
  }
  const sizeInMegabytes = (file.size / (1024 * 1024)).toFixed(1);
  const optimizationNotice = file.size > maxEvidenceSize
    ? ' Se optimizará antes de subirla.'
    : '';
  evidenceFileStatus.textContent = `${file.name} (${sizeInMegabytes} MB) seleccionada.${optimizationNotice}`;
});

requestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  showMessage(requestMessageStatus, '');
  if (memberProfile.is_admin) {
    showMessage(requestMessageStatus, 'Las cuentas de administrador no pueden enviar solicitudes.');
    return;
  }
  if (!memberProfile.roblox_username || !memberProfile.donation_game_url) {
    showMessage(requestMessageStatus, 'Guarda primero tu usuario de Roblox y el enlace de tu juego en el perfil.');
    return;
  }

  const amount = Number(document.querySelector('#request-amount').value);
  const message = document.querySelector('#request-message').value.trim();
  const file = evidenceFileInput.files[0];
  if (!Number.isSafeInteger(amount) || amount < 1) {
    showMessage(requestMessageStatus, 'Escribe una cantidad válida de Robux.');
    return;
  }
  if (!file) {
    showMessage(requestMessageStatus, 'Elige una foto desde tu teléfono o abre la cámara.');
    return;
  }

  sendRequestButton.disabled = true;
  sendRequestButton.textContent = 'Enviando...';
  showMessage(requestMessageStatus, 'Preparando la foto para enviarla...');
  try {
    const evidence = await prepareEvidence(file);
    showMessage(requestMessageStatus, 'Subiendo la foto y enviando tu solicitud...');
    const evidencePath = `${sessionUser.id}/${createEvidenceId()}.${evidence.extension}`;
    const { error: uploadError } = await supabase.storage
      .from(evidenceBucket)
      .upload(evidencePath, evidence.file, { contentType: evidence.contentType, upsert: false });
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
    if (evidencePreviewUrl) URL.revokeObjectURL(evidencePreviewUrl);
    evidencePreviewUrl = undefined;
    evidencePreviewWrap.hidden = true;
    evidencePreview.removeAttribute('src');
    evidenceFileStatus.textContent = 'JPG, PNG y WebP; la imagen solo la verá el administrador.';
    showMessage(
      requestMessageStatus,
      'Solicitud enviada y registrada. Puedes revisar su estado en "Mis solicitudes"; si está pendiente, no hace falta volver a enviarla.',
      true
    );
    try {
      await renderMemberRequests();
    } catch (error) {
      showMessage(memberRequestsMessage, error.message || 'No se pudo actualizar el historial.');
      showMessage(
        requestMessageStatus,
        'La solicitud se envió correctamente, pero no se pudo actualizar el historial. Pulsa "Actualizar estado" en Mis solicitudes.',
        true
      );
    }
  } catch (error) {
    showMessage(
      requestMessageStatus,
      `${error.message || 'No se pudo enviar la solicitud.'} Revisa "Mis solicitudes" antes de volver a intentarlo.`
    );
    try {
      await renderMemberRequests();
    } catch (historyError) {
      showMessage(memberRequestsMessage, historyError.message || 'No se pudo comprobar el historial.');
      showMessage(
        requestMessageStatus,
        'No se pudo confirmar el envío ni consultar el historial. Pulsa "Actualizar estado" en Mis solicitudes antes de volver a intentarlo.'
      );
    }
  } finally {
    updateRequestReadiness();
    sendRequestButton.textContent = 'Enviar solicitud';
  }
});

adminRequestsList?.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-status]');
  if (!button) return;
  const card = button.closest('[data-request-id]');
  if (!card) return;

  const actionButtons = card.querySelectorAll('button[data-status]');
  actionButtons.forEach((actionButton) => {
    actionButton.disabled = true;
  });
  showMessage(adminMessage, '');
  const status = button.dataset.status;
  const adminNote = card.querySelector('.admin-note-input').value.trim();
  let saved = false;
  try {
    const { data: updatedRequest, error } = await supabase
      .from('robux_requests')
      .update({
        status,
        admin_note: adminNote || null,
        reviewed_at: new Date().toISOString(),
        reviewed_by: sessionUser.id
      })
      .eq('id', card.dataset.requestId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!updatedRequest) {
      throw new Error('Esta solicitud ya fue revisada. Actualiza la bandeja para ver su estado.');
    }
    saved = true;
    await renderAdminRequests();
    showMessage(adminMessage, status === 'approved' ? 'Solicitud aprobada.' : 'Solicitud rechazada.', true);
  } catch (error) {
    const message = saved
      ? `La solicitud se actualizo, pero no se pudo refrescar la bandeja: ${error.message}`
      : error.message || 'No se pudo actualizar la solicitud.';
    showMessage(adminMessage, message);
    if (!saved) {
      actionButtons.forEach((actionButton) => {
        actionButton.disabled = false;
      });
    }
  }
});

adminRequestsList?.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-mark-paid]');
  if (!button) return;
  const card = button.closest('[data-request-id]');
  if (!card) return;

  const evidenceFile = card.querySelector('.delivery-evidence-input').files[0];
  if (!evidenceFile) {
    showMessage(adminMessage, 'Adjunta la captura del envío antes de confirmar el pago.');
    card.querySelector('.delivery-evidence-input').focus();
    return;
  }

  const actionButtons = card.querySelectorAll('button[data-status], button[data-mark-paid]');
  actionButtons.forEach((actionButton) => {
    actionButton.disabled = true;
  });
  button.textContent = 'Guardando envío...';
  showMessage(adminMessage, 'Preparando y subiendo el comprobante...');
  let saved = false;
  let evidenceUploaded = false;
  try {
    const evidence = await prepareEvidence(evidenceFile);
    const evidencePath = `${sessionUser.id}/deliveries/${card.dataset.requestId}-${createEvidenceId()}.${evidence.extension}`;
    const { error: uploadError } = await supabase.storage
      .from(evidenceBucket)
      .upload(evidencePath, evidence.file, { contentType: evidence.contentType, upsert: false });
    if (uploadError) throw uploadError;
    evidenceUploaded = true;

    const { data: updatedRequest, error } = await supabase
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
    if (!updatedRequest) {
      throw new Error('Esta solicitud ya fue pagada o cambió de estado. Actualiza la bandeja.');
    }

    saved = true;
    await renderAdminRequests();
    showMessage(adminMessage, 'Envío de Robux confirmado. El usuario ya puede ver la respuesta y el comprobante.', true);
  } catch (error) {
    const message = saved
      ? `Los Robux quedaron registrados como enviados, pero no se pudo actualizar la bandeja: ${error.message}`
      : evidenceUploaded
        ? `El comprobante se subió, pero no se pudo registrar el envío: ${error.message}`
        : error.message || 'No se pudo confirmar el envío de Robux.';
    showMessage(adminMessage, message);
    if (!saved) {
      actionButtons.forEach((actionButton) => {
        actionButton.disabled = false;
      });
      button.textContent = 'Confirmar envío de Robux';
    }
  }
});

adminRequestsList?.addEventListener('click', async (event) => {
  const editButton = event.target.closest('button[data-action="edit-request"]');
  if (editButton) {
    const card = editButton.closest('[data-request-id]');
    if (!card) return;
    const status = card.querySelector('.admin-edit-status').value;
    const adminNote = card.querySelector('.admin-edit-note').value.trim();
    editButton.disabled = true;
    showMessage(adminMessage, '');
    let saved = false;
    try {
      const { data: updatedRequest, error } = await supabase
        .from('robux_requests')
        .update({
          status,
          admin_note: adminNote || null,
          reviewed_at: status === 'pending' ? null : new Date().toISOString(),
          reviewed_by: status === 'pending' ? null : sessionUser.id
        })
        .eq('id', card.dataset.requestId)
        .is('paid_at', null)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!updatedRequest) {
        throw new Error('No se pudo editar. Actualiza la bandeja y revisa el estado actual.');
      }
      saved = true;
      await renderAdminRequests();
      showMessage(adminMessage, 'Solicitud y respuesta actualizadas.', true);
    } catch (error) {
      showMessage(
        adminMessage,
        saved
          ? `Los cambios se guardaron, pero no se pudo actualizar la bandeja: ${error.message}`
          : error.message || 'No se pudo editar la solicitud.'
      );
      if (!saved) editButton.disabled = false;
    }
    return;
  }

  const deleteButton = event.target.closest('button[data-action="delete-request"]');
  if (!deleteButton) return;
  const card = deleteButton.closest('[data-request-id]');
  if (!card) return;
  if (!window.confirm('¿Eliminar esta solicitud y sus capturas? Esta acción no se puede deshacer.')) return;

  const request = adminRequests.find((item) => item.id === card.dataset.requestId);
  if (!request) {
    showMessage(adminMessage, 'Actualiza la bandeja antes de eliminar esta solicitud.');
    return;
  }
  deleteButton.disabled = true;
  showMessage(adminMessage, 'Eliminando solicitud y capturas...');
  try {
    const evidencePaths = [...new Set([request.evidence_path, request.delivery_evidence_path].filter(Boolean))];
    if (evidencePaths.length) {
      const { error: storageError } = await supabase.storage
        .from(evidenceBucket)
        .remove(evidencePaths);
      if (storageError) throw storageError;
    }

    const { data: deletedRequest, error } = await supabase
      .from('robux_requests')
      .delete()
      .eq('id', request.id)
      .select('id')
      .maybeSingle();
    if (error) throw error;
    if (!deletedRequest) {
      throw new Error('No se pudo eliminar la solicitud. Puede que ya haya sido borrada.');
    }
    await renderAdminRequests();
    showMessage(adminMessage, 'Solicitud y capturas eliminadas.', true);
  } catch (error) {
    showMessage(adminMessage, error.message || 'No se pudo eliminar la solicitud.');
    deleteButton.disabled = false;
  }
});

adminRequestSearch?.addEventListener('input', () => {
  renderFilteredAdminRequests().catch((error) => {
    showMessage(adminMessage, error.message || 'No se pudo filtrar la bandeja.');
  });
});

adminRequestStatus?.addEventListener('change', () => {
  renderFilteredAdminRequests().catch((error) => {
    showMessage(adminMessage, error.message || 'No se pudo filtrar la bandeja.');
  });
});

document.querySelector('#refresh-admin-button')?.addEventListener('click', async () => {
  try {
    await renderAdminRequests();
  } catch (error) {
    showMessage(adminMessage, error.message || 'No se pudo actualizar la bandeja.');
  }
});

adminMemberSearch.addEventListener('input', () => {
  renderFilteredAdminMembers().catch((error) => {
    showMessage(adminMembersMessage, error.message || 'No se pudo filtrar el directorio.');
  });
});

document.querySelector('#refresh-admin-members-button').addEventListener('click', async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  showMessage(adminMembersMessage, 'Actualizando directorio...');
  try {
    await renderAdminMembers();
  } catch (error) {
    showMessage(adminMembersMessage, error.message || 'No se pudo actualizar el directorio.');
  } finally {
    button.disabled = false;
  }
});

refreshMemberRequestsButton.addEventListener('click', async () => {
  refreshMemberRequestsButton.disabled = true;
  showMessage(memberRequestsMessage, 'Consultando el estado de tus solicitudes...');
  try {
    await renderMemberRequests();
  } catch (error) {
    showMessage(memberRequestsMessage, error.message || 'No se pudo actualizar el historial.');
  } finally {
    refreshMemberRequestsButton.disabled = false;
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
  if (memberProfile.is_admin) {
    try {
      await updateAdminPendingCount();
    } catch (error) {
      adminPendingSummary.textContent = `No se pudo cargar el contador: ${error.message}`;
    }
    startAdminPendingCountRefresh();
    try {
      await renderAdminMembers();
    } catch (error) {
      showMessage(adminMembersMessage, error.message || 'No se pudo cargar el directorio.');
    }
  } else {
    try {
      await renderMemberRequests();
    } catch (error) {
      showMessage(memberRequestsMessage, error.message || 'No se pudo cargar tu historial.');
    }
  }
}

initializeDashboard().catch((error) => {
  showMessage(globalMessage, error.message || 'No se pudo cargar la cuenta.');
  globalMessage.hidden = false;
});
