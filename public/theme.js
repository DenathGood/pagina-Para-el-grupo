const themeToggle = document.querySelector('.theme-toggle');
const themeStorageKey = 'robux-reunidos-theme';

if (themeToggle) {
  const themeLabel = themeToggle.querySelector('.theme-toggle-label');
  const themeIcon = themeToggle.querySelector('.theme-toggle-icon');
  let activeTheme = 'christmas';
  let canPersistTheme = true;

  try {
    if (localStorage.getItem(themeStorageKey) === 'classic') activeTheme = 'classic';
  } catch {
    canPersistTheme = false;
  }

  function applyTheme() {
    const isChristmas = activeTheme === 'christmas';
    const logoPath = isChristmas ? './logo.svg' : './logo-classic.svg';
    document.documentElement.dataset.siteTheme = activeTheme;
    document.querySelectorAll('.brand-mark').forEach((logo) => {
      logo.src = logoPath;
    });
    const favicon = document.querySelector('link[rel="icon"]');
    if (favicon) favicon.href = logoPath;
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = isChristmas ? '#174735' : '#287547';
    themeToggle.setAttribute('aria-pressed', String(isChristmas));
    themeToggle.setAttribute(
      'aria-label',
      isChristmas ? 'Cambiar al tema clásico' : 'Cambiar al tema navideño'
    );
    themeLabel.textContent = isChristmas ? 'Navidad' : 'Clásico';
    themeIcon.textContent = isChristmas ? '🎄' : '🌿';
    themeToggle.title = canPersistTheme
      ? 'El tema elegido se guarda en este dispositivo.'
      : 'El tema se aplicará solo en esta página porque el navegador no permite guardarlo.';
  }

  applyTheme();
  themeToggle.addEventListener('click', () => {
    activeTheme = activeTheme === 'christmas' ? 'classic' : 'christmas';
    try {
      localStorage.setItem(themeStorageKey, activeTheme);
      canPersistTheme = true;
    } catch {
      canPersistTheme = false;
    }
    applyTheme();
  });
}
