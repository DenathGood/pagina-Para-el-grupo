import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const form = document.querySelector('#account-form');
const message = document.querySelector('#form-message');
const submitButton = document.querySelector('#submit-button');
const tabs = [...document.querySelectorAll('.tab')];
const welcomeState = document.querySelector('#welcome-state');
const welcomeName = document.querySelector('#welcome-name');
const passwordInput = document.querySelector('#password');
const usernameInput = document.querySelector('#username');
const setupNotice = document.querySelector('#setup-notice');
const config = window.APP_CONFIG;
const authEmailDomain = 'robuxreunidos.invalid';

let mode = 'login';
let supabase;

function getAuthEmail(username) {
  return `${username.trim().toLowerCase()}@${authEmailDomain}`;
}

function showMessage(text, success = false) {
  message.textContent = text;
  message.classList.toggle('is-success', success);
}

function setMode(nextMode) {
  mode = nextMode;
  tabs.forEach((tab) => {
    const active = tab.dataset.mode === mode;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  });
  usernameInput.required = true;
  submitButton.firstElementChild.textContent = mode === 'login' ? 'Entrar a la comunidad' : 'Crear mi cuenta';
  passwordInput.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  showMessage('');
}

function showMember(username) {
  form.hidden = true;
  document.querySelector('.account-tabs').hidden = true;
  setupNotice.hidden = true;
  welcomeName.textContent = username;
  welcomeState.hidden = false;
}

async function loadUsername(userId) {
  const { data, error } = await supabase
    .from('profiles')
    .select('username')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return data.username;
}

tabs.forEach((tab) => tab.addEventListener('click', () => setMode(tab.dataset.mode)));

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  showMessage('');
  submitButton.disabled = true;
  submitButton.firstElementChild.textContent = mode === 'login' ? 'Entrando...' : 'Creando cuenta...';

  const formData = new FormData(form);
  const username = String(formData.get('username')).trim();
  const email = getAuthEmail(username);
  const password = String(formData.get('password'));

  try {
    if (!supabase) throw new Error('Falta configurar Supabase. Sigue los pasos de README.md y vuelve a publicar la página.');

    if (mode === 'register') {
      const { data: available, error: availabilityError } = await supabase.rpc('is_username_available', {
        requested_username: username
      });
      if (availabilityError) throw availabilityError;
      if (!available) throw new Error('Ese nombre ya está registrado o no es válido. Prueba con otro.');

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username } }
      });
      if (error) {
        if (error.message.includes('Database error saving new user')) {
          throw new Error('No se pudo crear la cuenta. Puede que ese nombre ya esté ocupado.');
        }
        throw error;
      }

      if (data.session) {
        showMember(username);
      } else {
        form.reset();
        setMode('login');
        showMessage('La cuenta se creó, pero Supabase aún pide confirmar un correo. El administrador debe desactivar esa opción para permitir el acceso solo con nombre y contraseña.');
      }
      return;
    }

    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw error;
    showMember(await loadUsername(data.user.id));
  } catch (error) {
    showMessage(error.message || 'Ocurrió un error. Inténtalo otra vez.');
  } finally {
    submitButton.disabled = false;
    submitButton.firstElementChild.textContent = mode === 'login' ? 'Entrar a la comunidad' : 'Crear mi cuenta';
  }
});

document.querySelector('#logout-button').addEventListener('click', async () => {
  if (supabase) await supabase.auth.signOut();
  welcomeState.hidden = true;
  form.hidden = false;
  document.querySelector('.account-tabs').hidden = false;
  form.reset();
  setMode('login');
});

if (config?.supabaseUrl && config?.supabaseAnonKey) {
  supabase = createClient(config.supabaseUrl, config.supabaseAnonKey);
  supabase.auth.getSession().then(async ({ data: { session } }) => {
    if (!session) return;
    try {
      showMember(await loadUsername(session.user.id));
    } catch {
      await supabase.auth.signOut();
    }
  });
} else {
  setupNotice.hidden = false;
  setupNotice.textContent = 'Para activar las cuentas, configura Supabase siguiendo README.md. La página puede publicarse en GitHub Pages sin mantener tu PC encendida.';
}