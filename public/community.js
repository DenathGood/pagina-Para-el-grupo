import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { createEvidenceId, prepareEvidence } from './media.js';

const config = window.APP_CONFIG;
const mediaBucket = 'community-media';
const globalMessage = document.querySelector('#community-global-message');
const memberLogin = document.querySelector('#community-login');
const adminRequestsLink = document.querySelector('#community-admin-requests-link');
const logoutButton = document.querySelector('#community-logout');
const profileName = document.querySelector('#community-profile-name');
const avatarPreview = document.querySelector('#community-avatar-preview');
const avatarInitials = document.querySelector('#community-avatar-initials');
const ownProfileLink = document.querySelector('#view-own-profile-link');
const postForm = document.querySelector('#post-form');
const postContent = document.querySelector('#post-content');
const postImageInput = document.querySelector('#post-image');
const postImageStatus = document.querySelector('#post-image-status');
const postMessage = document.querySelector('#post-message');
const publishPostButton = document.querySelector('#publish-post-button');
const feedMessage = document.querySelector('#feed-message');
const communityPosts = document.querySelector('#community-posts');
const refreshFeedButton = document.querySelector('#refresh-feed-button');
const loadMorePostsButton = document.querySelector('#load-more-posts-button');
const feedPageSize = 50;

let supabase;
let sessionUser;
let memberProfile;
let feedPostsById = new Map();
let feedCommentsById = new Map();
let feedRenderId = 0;
let feedOffset = 0;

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

async function createMediaUrls(paths) {
  const uniquePaths = [...new Set(paths.filter(Boolean))];
  if (!uniquePaths.length) return new Map();
  const { data, error } = await supabase.storage
    .from(mediaBucket)
    .createSignedUrls(uniquePaths, 3600);
  if (error) throw error;

  const urlsByPath = new Map();
  for (const item of data) {
    if (item.error) throw new Error(item.error.message);
    if (item.signedUrl) urlsByPath.set(item.path, item.signedUrl);
  }
  return urlsByPath;
}

async function createMediaUrl(path) {
  const { data, error } = await supabase.storage
    .from(mediaBucket)
    .createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

function getMediaUrl(path, mediaUrls) {
  const url = mediaUrls.get(path);
  if (!url) throw new Error('No se pudo generar el enlace de una imagen de la comunidad.');
  return url;
}

function createCommunityAvatar(name, path, mediaUrls) {
  const avatar = document.createElement('div');
  avatar.className = 'community-avatar';
  const initials = createTextElement('span', 'community-avatar-fallback', getInitials(name));
  avatar.append(initials);

  if (path) {
    const image = document.createElement('img');
    image.alt = `Foto de perfil de ${name}`;
    image.onerror = () => {
      image.hidden = true;
      initials.hidden = false;
    };
    image.src = getMediaUrl(path, mediaUrls);
    initials.hidden = true;
    avatar.append(image);
  }
  return avatar;
}

async function updateOwnAvatarPreview(path) {
  if (!path) {
    avatarPreview.removeAttribute('src');
    avatarPreview.hidden = true;
    avatarInitials.hidden = false;
    return;
  }
  avatarPreview.src = await createMediaUrl(path);
  avatarPreview.hidden = false;
  avatarInitials.hidden = true;
  avatarPreview.onerror = () => {
    avatarPreview.hidden = true;
    avatarInitials.hidden = false;
  };
}

async function renderFeed({ append = false, preserveLoaded = false } = {}) {
  const renderId = ++feedRenderId;
  const start = append ? feedOffset : 0;
  const end = append
    ? start + feedPageSize - 1
    : preserveLoaded ? Math.max(feedPageSize, feedOffset + feedPageSize) - 1 : feedPageSize - 1;
  const { data: posts, error } = await supabase
    .from('community_posts')
    .select('id, profile_id, content, image_path, created_at')
    .order('created_at', { ascending: false })
    .range(start, end);
  if (error) throw error;
  if (renderId !== feedRenderId) return;

  if (!posts.length && !append) {
    feedPostsById = new Map();
    feedCommentsById = new Map();
    feedOffset = 0;
    loadMorePostsButton.hidden = true;
    communityPosts.replaceChildren(
      createTextElement('p', 'community-empty-state', 'Todavía no hay publicaciones. ¡Comparte la primera!')
    );
    showMessage(feedMessage, '');
    return;
  }
  if (!posts.length) {
    loadMorePostsButton.hidden = true;
    showMessage(feedMessage, '');
    return;
  }

  const profileIds = [...new Set(posts.map((post) => post.profile_id))];
  const postIds = posts.map((post) => post.id);
  const [
    { data: profiles, error: profilesError },
    { data: reactions, error: reactionsError },
    { data: comments, error: commentsError }
  ] = await Promise.all([
    supabase
      .from('community_profiles')
      .select('id, username, avatar_path, roblox_username, member_code, donation_game_url')
      .in('id', profileIds),
    supabase
      .from('community_post_reactions')
      .select('post_id, profile_id, reaction_type')
      .in('post_id', postIds),
    supabase
      .from('community_post_comments')
      .select('id, post_id, profile_id, content, created_at')
      .in('post_id', postIds)
      .order('created_at', { ascending: true })
  ]);
  if (profilesError) throw profilesError;
  if (reactionsError) throw reactionsError;
  if (commentsError) throw commentsError;

  const commentProfileIds = [...new Set(comments.map((comment) => comment.profile_id))];
  const { data: commentProfiles, error: commentProfilesError } = commentProfileIds.length
    ? await supabase
      .from('community_profiles')
      .select('id, username, avatar_path, roblox_username, member_code, donation_game_url')
      .in('id', commentProfileIds)
    : { data: [], error: null };
  if (commentProfilesError) throw commentProfilesError;

  const profilesById = new Map(
    [...profiles, ...commentProfiles].map((profile) => [profile.id, profile])
  );
  const mediaUrls = await createMediaUrls([
    ...[...profiles, ...commentProfiles].map((profile) => profile.avatar_path),
    ...posts.map((post) => post.image_path)
  ]);
  const reactionsByPostId = new Map();
  for (const reaction of reactions) {
    const postReactions = reactionsByPostId.get(reaction.post_id) || [];
    postReactions.push(reaction);
    reactionsByPostId.set(reaction.post_id, postReactions);
  }
  const commentsByPostId = new Map();
  for (const comment of comments) {
    const postComments = commentsByPostId.get(comment.post_id) || [];
    postComments.push(comment);
    commentsByPostId.set(comment.post_id, postComments);
  }
  const commentsById = new Map(comments.map((comment) => [comment.id, comment]));

  const cards = await Promise.all(posts.map(async (post) => {
    const profile = profilesById.get(post.profile_id);
    const username = profile?.username || 'Miembro';
    const card = document.createElement('article');
    card.className = 'community-post-card';
    card.dataset.postId = post.id;

    const header = document.createElement('div');
    header.className = 'community-post-header';
    const authorLink = document.createElement('a');
    authorLink.className = 'community-profile-link';
    authorLink.href = `./member.html?id=${encodeURIComponent(post.profile_id)}`;
    authorLink.append(
      createCommunityAvatar(username, profile?.avatar_path, mediaUrls),
      createTextElement('strong', 'community-post-author', username)
    );
    header.append(authorLink);
    const time = createTextElement('time', 'community-post-date', formatDate(post.created_at));
    time.dateTime = post.created_at;
    header.append(time);
    card.append(header);

    if (post.content) {
      card.append(createTextElement('p', 'community-post-content', post.content));
    }
    if (post.image_path) {
      const imageLink = document.createElement('a');
      imageLink.className = 'community-post-image-link';
      imageLink.href = getMediaUrl(post.image_path, mediaUrls);
      imageLink.target = '_blank';
      imageLink.rel = 'noopener noreferrer';
      const image = document.createElement('img');
      image.className = 'community-post-image';
      image.src = imageLink.href;
      image.alt = `Imagen compartida por ${username}`;
      image.loading = 'lazy';
      imageLink.append(image);
      card.append(imageLink);
    }

    const postReactions = reactionsByPostId.get(post.id) || [];
    const myReaction = postReactions.find((reaction) => reaction.profile_id === sessionUser.id);
    const actions = document.createElement('div');
    actions.className = 'community-post-actions';
    const reactionTypes = [
      ['like', '👍', 'Me gusta'],
      ['love', '❤️', 'Me encanta'],
      ['laugh', '😂', 'Me divierte'],
      ['angry', '😡', 'Me enoja']
    ];
    for (const [type, emoji, label] of reactionTypes) {
      const count = postReactions.filter((reaction) => reaction.reaction_type === type).length;
      const selected = myReaction?.reaction_type === type;
      const reactionButton = createTextElement('button', 'community-reaction-button', `${emoji} ${count}`);
      reactionButton.type = 'button';
      reactionButton.dataset.action = 'react';
      reactionButton.dataset.reaction = type;
      reactionButton.setAttribute('aria-label', `${label}: ${count}`);
      reactionButton.setAttribute('aria-pressed', String(selected));
      if (selected) reactionButton.classList.add('is-selected');
      actions.append(reactionButton);
    }

    if (post.profile_id === sessionUser.id || memberProfile.is_admin) {
      const deleteButton = createTextElement('button', 'community-delete-button', 'Eliminar');
      deleteButton.type = 'button';
      deleteButton.dataset.action = 'delete';
      actions.append(deleteButton);
    }
    card.append(actions);

    const postComments = commentsByPostId.get(post.id) || [];
    const commentsSection = document.createElement('section');
    commentsSection.className = 'community-comments';
    commentsSection.setAttribute('aria-label', `Comentarios de ${username}`);
    const commentsHeading = createTextElement(
      'p',
      'community-comments-count',
      `${postComments.length} ${postComments.length === 1 ? 'comentario' : 'comentarios'}`
    );
    const commentsList = document.createElement('div');
    commentsList.className = 'community-comment-list';

    for (const comment of postComments) {
      const commentProfile = profilesById.get(comment.profile_id);
      const commentAuthor = commentProfile?.username || 'Miembro';
      const commentRow = document.createElement('article');
      commentRow.className = 'community-comment';
      const commentAvatarLink = document.createElement('a');
      commentAvatarLink.className = 'community-comment-avatar-link';
      commentAvatarLink.href = `./member.html?id=${encodeURIComponent(comment.profile_id)}`;
      commentAvatarLink.append(createCommunityAvatar(commentAuthor, commentProfile?.avatar_path, mediaUrls));
      commentRow.append(commentAvatarLink);
      const commentBody = document.createElement('div');
      commentBody.className = 'community-comment-body';
      const commentMeta = document.createElement('div');
      commentMeta.className = 'community-comment-meta';
      const commentAuthorLink = document.createElement('a');
      commentAuthorLink.className = 'community-comment-author-link';
      commentAuthorLink.href = `./member.html?id=${encodeURIComponent(comment.profile_id)}`;
      commentAuthorLink.append(createTextElement('strong', '', commentAuthor));
      commentMeta.append(commentAuthorLink);
      const commentTime = createTextElement('time', 'community-comment-date', formatDate(comment.created_at));
      commentTime.dateTime = comment.created_at;
      commentMeta.append(commentTime);
      commentBody.append(commentMeta, createTextElement('p', 'community-comment-content', comment.content));
      commentRow.append(commentBody);
      if (comment.profile_id === sessionUser.id || memberProfile.is_admin) {
        const deleteCommentButton = createTextElement('button', 'community-delete-comment-button', 'Eliminar');
        deleteCommentButton.type = 'button';
        deleteCommentButton.dataset.action = 'delete-comment';
        deleteCommentButton.dataset.commentId = comment.id;
        commentRow.append(deleteCommentButton);
      }
      commentsList.append(commentRow);
    }

    const commentForm = document.createElement('form');
    commentForm.className = 'community-comment-form';
    commentForm.dataset.action = 'comment';
    commentForm.dataset.postId = post.id;
    const commentInput = document.createElement('textarea');
    commentInput.rows = 1;
    commentInput.maxLength = 500;
    commentInput.placeholder = 'Escribe un comentario...';
    commentInput.setAttribute('aria-label', `Escribe un comentario en la publicación de ${username}`);
    commentInput.required = true;
    const commentButton = createTextElement('button', 'button button-dark', 'Comentar');
    commentButton.type = 'submit';
    commentForm.append(commentInput, commentButton);
    commentsSection.append(commentsHeading, commentsList, commentForm);
    card.append(commentsSection);
    return card;
  }));
  if (renderId !== feedRenderId) return;

  feedCommentsById = append
    ? new Map([...feedCommentsById, ...commentsById])
    : commentsById;
  const allPosts = append ? [...feedPostsById.values(), ...posts] : posts;
  feedPostsById = new Map(allPosts.map((post) => [post.id, post]));
  feedOffset = append ? start + posts.length : posts.length;
  loadMorePostsButton.hidden = posts.length !== end - start + 1;
  if (append) communityPosts.append(...cards);
  else communityPosts.replaceChildren(...cards);
  showMessage(feedMessage, '');
}

function updatePublishButton() {
  publishPostButton.disabled = !postContent.value.trim() && !postImageInput.files[0];
}

postContent.addEventListener('input', updatePublishButton);
postImageInput.addEventListener('change', () => {
  const file = postImageInput.files[0];
  postImageStatus.textContent = file
    ? `${file.name} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`
    : '';
  updatePublishButton();
});

postForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const content = postContent.value.trim();
  const imageFile = postImageInput.files[0];
  if (!content && !imageFile) {
    showMessage(postMessage, 'Escribe algo o agrega una foto para publicar.');
    return;
  }

  publishPostButton.disabled = true;
  publishPostButton.textContent = 'Publicando...';
  showMessage(postMessage, imageFile ? 'Preparando tu publicación y la foto...' : 'Publicando...');
  let imagePath;
  let imageUploaded = false;
  let postCreated = false;
  try {
    if (imageFile) {
      const image = await prepareEvidence(imageFile);
      imagePath = `${sessionUser.id}/posts/${createEvidenceId()}.${image.extension}`;
      const { error: uploadError } = await supabase.storage
        .from(mediaBucket)
        .upload(imagePath, image.file, { contentType: image.contentType, upsert: false });
      if (uploadError) throw uploadError;
      imageUploaded = true;
    }

    const { error } = await supabase
      .from('community_posts')
      .insert({
        profile_id: sessionUser.id,
        content,
        image_path: imagePath || null
      });
    if (error) throw error;
    postCreated = true;
    postForm.reset();
    postImageStatus.textContent = '';
    updatePublishButton();
    showMessage(postMessage, 'Publicación compartida.', true);
    try {
      await renderFeed({ preserveLoaded: true });
    } catch (error) {
      showMessage(feedMessage, error.message || 'No se pudo actualizar el inicio.');
    }
  } catch (error) {
    let message = error.message || 'No se pudo publicar.';
    if (imageUploaded && !postCreated) {
      try {
        const { error: cleanupError } = await supabase.storage
          .from(mediaBucket)
          .remove([imagePath]);
        if (cleanupError) {
          message += ` No se pudo limpiar la foto temporal: ${cleanupError.message}`;
        }
      } catch (cleanupError) {
        message += ` No se pudo limpiar la foto temporal: ${cleanupError.message}`;
      }
    }
    showMessage(postMessage, message);
  } finally {
    publishPostButton.textContent = 'Publicar';
    updatePublishButton();
  }
});

communityPosts.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const card = button.closest('[data-post-id]');
  if (!card) return;
  const post = feedPostsById.get(card.dataset.postId);
  if (button.dataset.action === 'delete-comment') {
    const comment = feedCommentsById.get(button.dataset.commentId);
    if (!comment) return;
    if (!window.confirm('¿Eliminar este comentario? Esta acción no se puede deshacer.')) return;
    button.disabled = true;
    try {
      const { data, error } = await supabase
        .from('community_post_comments')
        .delete()
        .eq('id', comment.id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('El comentario ya no existe o no tienes permiso para eliminarlo.');
    } catch (error) {
      showMessage(feedMessage, error.message || 'No se pudo eliminar el comentario.');
      button.disabled = false;
      return;
    }
    try {
      await renderFeed({ preserveLoaded: true });
    } catch (error) {
      showMessage(feedMessage, `Comentario eliminado, pero no se pudo actualizar el inicio: ${error.message}`);
    }
    return;
  }
  if (!post) return;

  if (button.dataset.action === 'react') {
    button.disabled = true;
    try {
      const query = supabase
        .from('community_post_reactions');
      const result = button.getAttribute('aria-pressed') === 'true'
        ? await query.delete().eq('post_id', post.id).eq('profile_id', sessionUser.id)
        : await query.upsert(
          {
            post_id: post.id,
            profile_id: sessionUser.id,
            reaction_type: button.dataset.reaction
          },
          { onConflict: 'post_id,profile_id' }
        );
      if (result.error) throw result.error;
      await renderFeed({ preserveLoaded: true });
    } catch (error) {
      showMessage(feedMessage, error.message || 'No se pudo guardar la reacción.');
      button.disabled = false;
    }
    return;
  }

  if (button.dataset.action === 'delete') {
    if (!window.confirm('¿Eliminar esta publicación? Esta acción no se puede deshacer.')) return;
    button.disabled = true;
    showMessage(feedMessage, 'Eliminando publicación...');
    try {
      if (post.image_path) {
        const { error: mediaError } = await supabase.storage
          .from(mediaBucket)
          .remove([post.image_path]);
        if (mediaError) throw mediaError;
      }
      const { data, error } = await supabase
        .from('community_posts')
        .delete()
        .eq('id', post.id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('La publicación ya no existe o no tienes permiso para eliminarla.');
      await renderFeed({ preserveLoaded: true });
      showMessage(feedMessage, 'Publicación eliminada.', true);
    } catch (error) {
      showMessage(feedMessage, error.message || 'No se pudo eliminar la publicación.');
      button.disabled = false;
    }
  }
});

communityPosts.addEventListener('submit', async (event) => {
  const form = event.target.closest('form[data-action="comment"]');
  if (!form) return;
  event.preventDefault();
  const input = form.querySelector('textarea');
  const button = form.querySelector('button[type="submit"]');
  const content = input.value.trim();
  if (!content) {
    input.focus();
    return;
  }

  button.disabled = true;
  button.textContent = 'Enviando...';
  try {
    const { error } = await supabase
      .from('community_post_comments')
      .insert({
        post_id: form.dataset.postId,
        profile_id: sessionUser.id,
        content
      });
    if (error) throw error;
  } catch (error) {
    showMessage(feedMessage, error.message || 'No se pudo publicar el comentario.');
    button.disabled = false;
    button.textContent = 'Comentar';
    return;
  }
  try {
    await renderFeed({ preserveLoaded: true });
  } catch (error) {
    input.value = '';
    button.disabled = false;
    button.textContent = 'Comentar';
    showMessage(feedMessage, `Comentario publicado, pero no se pudo actualizar el inicio: ${error.message}`);
  }
});

refreshFeedButton.addEventListener('click', async () => {
  refreshFeedButton.disabled = true;
  showMessage(feedMessage, 'Actualizando publicaciones...');
  try {
    await renderFeed();
  } catch (error) {
    showMessage(feedMessage, error.message || 'No se pudo actualizar el inicio.');
  } finally {
    refreshFeedButton.disabled = false;
  }
});

loadMorePostsButton.addEventListener('click', async () => {
  loadMorePostsButton.disabled = true;
  showMessage(feedMessage, 'Cargando más publicaciones...');
  try {
    await renderFeed({ append: true });
  } catch (error) {
    showMessage(feedMessage, error.message || 'No se pudieron cargar más publicaciones.');
  } finally {
    loadMorePostsButton.disabled = false;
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

async function initializeCommunity() {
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
    .select('id, username, avatar_path, is_admin')
    .eq('id', sessionUser.id)
    .single();
  if (profileError) throw profileError;
  memberProfile = profile;
  memberLogin.textContent = profile.username;
  profileName.textContent = profile.username;
  avatarInitials.textContent = getInitials(profile.username);
  ownProfileLink.href = `./member.html?id=${encodeURIComponent(profile.id)}`;
  adminRequestsLink.hidden = !profile.is_admin;
  await updateOwnAvatarPreview(profile.avatar_path);

  try {
    await renderFeed();
  } catch (feedError) {
    showMessage(feedMessage, feedError.message || 'No se pudo cargar la comunidad.');
  }
}

initializeCommunity().catch((error) => {
  showMessage(globalMessage, error.message || 'No se pudo cargar la comunidad.');
  globalMessage.hidden = false;
});
