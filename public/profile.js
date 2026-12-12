import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { prepareEvidence } from './media.js';

const config = window.APP_CONFIG;
const mediaBucket = 'community-media';
const globalMessage = document.querySelector('#profile-global-message');
const loginName = document.querySelector('#profile-login');
const logoutButton = document.querySelector('#profile-logout');
const accountName = document.querySelector('#profile-account-name');
const memberCode = document.querySelector('#profile-member-code');
const robloxUsername = document.querySelector('#profile-roblox-username');
const gameUrl = document.querySelector('#profile-game-url');
const viewProfileLink = document.querySelector('#profile-view-link');
const avatarPreview = document.querySelector('#profile-avatar-preview');
const avatarInitials = document.querySelector('#profile-avatar-initials');
const detailsForm = document.querySelector('#profile-details-form');
const detailsMessage = document.querySelector('#profile-details-message');
const saveDetailsButton = document.querySelector('#save-profile-details');
const photoForm = document.querySelector('#profile-photo-form');
const photoInput = document.querySelector('#profile-photo-file');
const photoStatus = document.querySelector('#profile-photo-status');
const photoMessage = document.querySelector('#profile-photo-message');
const savePhotoButton = document.querySelector('#save-profile-photo');

let supabase;
let sessionUser;
let profile;
let localPreviewUrl;

function showMessage(element, text, success = false) {
  element.textContent = text;
  element.classList.toggle('is-success', success);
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
  return url.protocol === 'https:' && ['roblox.com', 'www.roblox.com'].includes(url.hostname);
}

async function updateAvatarPreview(path) {
  if (!path) {
    avatarPreview.removeAttribute('src');
    avatarPreview.hidden = true;
    avatarInitials.hidden = false;
    return;
  }
  const { data, error } = await supabase.storage
    .from(mediaBucket)
    .createSignedUrl(path, 3600);
  if (error) throw error;
  const url = new URL(data.signedUrl);
  url.searchParams.set('v', String(Date.now()));
  avatarPreview.src = url.toString();
  avatarPreview.hidden = false;
  avatarInitials.hidden = true;
}

photoInput.addEventListener('change', () => {
  if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
  localPreviewUrl = undefined;
  const file = photoInput.files[0];
  savePhotoButton.disabled = !file;
  photoStatus.textContent = file
    ? `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB`
    : 'JPG, PNG o WebP.';
  if (file?.type.startsWith('image/')) {
    localPreviewUrl = URL.createObjectURL(file);
    avatarPreview.src = localPreviewUrl;
    avatarPreview.hidden = false;
    avatarInitials.hidden = true;
  } else if (file) {
    avatarPreview.hidden = true;
    avatarInitials.hidden = false;
  }
});

detailsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = robloxUsername.value.trim();
  const donationUrl = gameUrl.value.trim();
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    showMessage(detailsMessage, 'Usa de 3 a 20 letras, números o guion bajo para tu usuario Roblox.');
    return;
  }
  if (!validateGameUrl(donationUrl)) {
    showMessage(detailsMessage, 'El enlace debe ser una dirección HTTPS de roblox.com.');
    return;
  }

  saveDetailsButton.disabled = true;
  try {
    const { error } = await supabase
      .from('profiles')
      .update({ roblox_username: username, donation_game_url: donationUrl })
      .eq('id', sessionUser.id);
    if (error) throw error;
    profile.roblox_username = username;
    profile.donation_game_url = donationUrl;
    showMessage(detailsMessage, 'Datos guardados.', true);
  } catch (error) {
    showMessage(detailsMessage, error.message || 'No se pudieron guardar los datos.');
  } finally {
    saveDetailsButton.disabled = false;
  }
});

photoForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const file = photoInput.files[0];
  if (!file) return;

  savePhotoButton.disabled = true;
  savePhotoButton.textContent = 'Guardando...';
  let photoUploaded = false;
  let profileSaved = false;
  try {
    const image = await prepareEvidence(file, { forceJpeg: true });
    const path = `${sessionUser.id}/avatar.jpg`;
    const { error: uploadError } = await supabase.storage
      .from(mediaBucket)
      .upload(path, image.file, { contentType: image.contentType, upsert: true });
    if (uploadError) throw uploadError;
    photoUploaded = true;

    const { error } = await supabase
      .from('profiles')
      .update({ avatar_path: path })
      .eq('id', sessionUser.id);
    if (error) throw error;
    profile.avatar_path = path;
    profileSaved = true;
    if (localPreviewUrl) URL.revokeObjectURL(localPreviewUrl);
    localPreviewUrl = undefined;
    photoForm.reset();
    photoStatus.textContent = 'JPG, PNG o WebP.';
    await updateAvatarPreview(path);
    showMessage(photoMessage, 'Foto actualizada.', true);
  } catch (error) {
    showMessage(
      photoMessage,
      profileSaved
        ? `Foto guardada, pero no se pudo actualizar la vista: ${error.message}`
        : photoUploaded
        ? `La foto se subió, pero no se pudo guardar en el perfil: ${error.message}`
        : error.message || 'No se pudo guardar la foto.'
    );
    savePhotoButton.disabled = !photoInput.files[0];
  } finally {
    savePhotoButton.textContent = 'Guardar foto';
  }
});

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

async function initializeProfile() {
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
  const { data: currentProfile, error: profileError } = await supabase
    .from('profiles')
    .select('id, username, member_code, roblox_username, donation_game_url, avatar_path')
    .eq('id', sessionUser.id)
    .single();
  if (profileError) throw profileError;
  profile = currentProfile;
  loginName.textContent = profile.username;
  accountName.textContent = profile.username;
  memberCode.value = profile.member_code || '';
  robloxUsername.value = profile.roblox_username || '';
  gameUrl.value = profile.donation_game_url || '';
  avatarInitials.textContent = getInitials(profile.username);
  viewProfileLink.href = `./member.html?id=${encodeURIComponent(profile.id)}`;
  await updateAvatarPreview(profile.avatar_path);
}

initializeProfile().catch((error) => {
  showMessage(globalMessage, error.message || 'No se pudo cargar tu perfil.');
  globalMessage.hidden = false;
});
