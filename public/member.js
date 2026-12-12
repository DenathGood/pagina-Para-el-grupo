import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const config = window.APP_CONFIG;
const mediaBucket = 'community-media';
const globalMessage = document.querySelector('#member-profile-message');
const loginName = document.querySelector('#member-profile-login');
const logoutButton = document.querySelector('#member-profile-logout');
const profileName = document.querySelector('#member-profile-name');
const profilePhoto = document.querySelector('#member-profile-photo');
const profileInitials = document.querySelector('#member-profile-initials');
const profileRoblox = document.querySelector('#member-profile-roblox');
const profileCode = document.querySelector('#member-profile-code');
const profileGame = document.querySelector('#member-profile-game');
const profileNoGame = document.querySelector('#member-profile-no-game');
const editProfileLink = document.querySelector('#member-profile-edit');
const postsList = document.querySelector('#member-profile-posts');
const postsMessage = document.querySelector('#member-posts-message');
const morePostsButton = document.querySelector('#member-posts-more');
const pageSize = 20;

let supabase;
let sessionUser;
let memberProfile;
let postOffset = 0;
let postRenderId = 0;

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

function getInitials(name) {
  return String(name || '?').trim().slice(0, 1).toUpperCase() || '?';
}

function isRobloxUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && ['roblox.com', 'www.roblox.com'].includes(url.hostname);
  } catch {
    return false;
  }
}

async function getMediaUrls(paths) {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  if (!uniquePaths.length) return new Map();
  const { data, error } = await supabase.storage
    .from(mediaBucket)
    .createSignedUrls(uniquePaths, 3600);
  if (error) throw error;
  const urls = new Map();
  for (const item of data) {
    if (item.error) throw new Error(item.error.message);
    if (item.signedUrl) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

async function renderPosts({ append = false } = {}) {
  const renderId = ++postRenderId;
  const start = append ? postOffset : 0;
  const end = start + pageSize - 1;
  const { data: posts, error } = await supabase
    .from('community_posts')
    .select('id, content, image_path, created_at')
    .eq('profile_id', memberProfile.id)
    .order('created_at', { ascending: false })
    .range(start, end);
  if (error) throw error;
  if (renderId !== postRenderId) return;
  if (!posts.length && !append) {
    postOffset = 0;
    morePostsButton.hidden = true;
    postsList.replaceChildren(createTextElement('p', 'community-empty-state', 'Todavía no hay publicaciones.'));
    showMessage(postsMessage, '');
    return;
  }
  if (!posts.length) {
    morePostsButton.hidden = true;
    showMessage(postsMessage, '');
    return;
  }

  const mediaUrls = await getMediaUrls(posts.map((post) => post.image_path));
  const cards = posts.map((post) => {
    const card = document.createElement('article');
    card.className = 'community-post-card';
    const header = document.createElement('div');
    header.className = 'community-post-header';
    const author = document.createElement('strong');
    author.className = 'community-post-author';
    author.textContent = memberProfile.username;
    const date = createTextElement('time', 'community-post-date', formatDate(post.created_at));
    date.dateTime = post.created_at;
    header.append(author, date);
    card.append(header);
    if (post.content) card.append(createTextElement('p', 'community-post-content', post.content));
    if (post.image_path) {
      const link = document.createElement('a');
      link.className = 'community-post-image-link';
      link.href = mediaUrls.get(post.image_path);
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      const image = document.createElement('img');
      image.className = 'community-post-image';
      image.src = link.href;
      image.alt = `Imagen compartida por ${memberProfile.username}`;
      image.loading = 'lazy';
      link.append(image);
      card.append(link);
    }
    return card;
  });
  if (renderId !== postRenderId) return;
  if (append) postsList.append(...cards);
  else postsList.replaceChildren(...cards);
  postOffset = start + posts.length;
  morePostsButton.hidden = posts.length !== pageSize;
  showMessage(postsMessage, '');
}

morePostsButton.addEventListener('click', async () => {
  morePostsButton.disabled = true;
  try {
    await renderPosts({ append: true });
  } catch (error) {
    showMessage(postsMessage, error.message || 'No se pudieron cargar más publicaciones.');
  } finally {
    morePostsButton.disabled = false;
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

async function initializeMemberProfile() {
  if (!config?.supabaseUrl || !config?.supabaseAnonKey) {
    throw new Error('Falta configurar Supabase en config.js.');
  }
  supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  if (!sessionData.session) {
    window.location.replace('./index.html');
    return;
  }
  sessionUser = sessionData.session.user;

  const { data: ownProfile, error: ownProfileError } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', sessionUser.id)
    .single();
  if (ownProfileError) throw ownProfileError;
  loginName.textContent = ownProfile.username;

  const requestedId = new URLSearchParams(window.location.search).get('id') || sessionUser.id;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestedId)) {
    throw new Error('El perfil solicitado no es válido.');
  }
  const { data: profile, error: profileError } = await supabase
    .from('community_profiles')
    .select('id, username, avatar_path, roblox_username, member_code, donation_game_url')
    .eq('id', requestedId)
    .maybeSingle();
  if (profileError) throw profileError;
  if (!profile) throw new Error('No se encontró ese perfil.');
  memberProfile = profile;
  profileName.textContent = profile.username;
  profileInitials.textContent = getInitials(profile.username);
  profileRoblox.textContent = profile.roblox_username || 'Sin configurar';
  profileCode.textContent = profile.member_code || 'No disponible';
  const showGameLink = Boolean(profile.donation_game_url && isRobloxUrl(profile.donation_game_url));
  profileGame.hidden = !showGameLink;
  profileNoGame.hidden = showGameLink;
  if (showGameLink) profileGame.href = profile.donation_game_url;
  editProfileLink.hidden = profile.id !== sessionUser.id;

  if (profile.avatar_path) {
    const { data, error } = await supabase.storage
      .from(mediaBucket)
      .createSignedUrl(profile.avatar_path, 3600);
    if (error) throw error;
    profilePhoto.src = data.signedUrl;
    profilePhoto.hidden = false;
    profileInitials.hidden = true;
    profilePhoto.onerror = () => {
      profilePhoto.hidden = true;
      profileInitials.hidden = false;
    };
  }
  await renderPosts();
}

initializeMemberProfile().catch((error) => {
  showMessage(globalMessage, error.message || 'No se pudo cargar el perfil.');
  globalMessage.hidden = false;
});
