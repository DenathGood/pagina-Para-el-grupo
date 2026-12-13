# Robux Reunidos

Página estática para publicar en GitHub Pages. El inicio de sesión usa Supabase, así que no hace falta dejar encendida tu computadora ni mantener un servidor propio. Los miembros usan un nombre de usuario y una contraseña; no se solicita su correo ni la contraseña de Roblox. El botón de tema permite alternar entre Navidad y el estilo clásico, y guarda la preferencia en el dispositivo.

## Activar las cuentas

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. Si aún no lo hiciste, ejecuta `setup/supabase.sql` desde **SQL Editor** para crear perfiles y autenticación.
3. Ejecuta también `setup/community_portal.sql`. Añade el perfil de Roblox, ID fijo, solicitudes, almacenamiento privado y permisos de administrador. Se puede volver a ejecutar sin recrear las tablas existentes.
4. En **Authentication → Sign In / Providers**, deja **Email** habilitado y **Confirm email** desactivado. La página usa un alias interno terminado en `.invalid`; los miembros solo ven nombre de usuario y contraseña.
5. En **Project Settings → API**, usa la URL del proyecto y la clave pública `anon` o `publishable` en `public/config.js`. Nunca publiques una clave `service_role`.
6. En **Authentication → URL Configuration**, agrega la URL de GitHub Pages a **Site URL** y **Redirect URLs**.
7. En **Settings → Pages**, selecciona **GitHub Actions**. El flujo publica `public` al subir cambios a `main`.

### Seguimiento de solicitudes

Para habilitar el historial, los comprobantes, la comunidad, los comentarios y las reacciones, ejecuta el archivo completo `setup/community_portal.sql` en SQL Editor de Supabase despues de publicar los cambios. Si ya lo ejecutaste antes, vuelve a ejecutarlo: migra los Me gusta existentes al nuevo sistema de reacciones sin que tengas que borrar datos manualmente. No necesitas volver a ejecutar `setup/supabase.sql`.

### Cuenta de administrador

Registra primero la cuenta del sitio con el nombre `ADMIN`. En **SQL Editor**, consulta su ID, verifica que sea tu cuenta y promuévela usando ese ID:

```sql
select id, username
from public.profiles
where username_key = lower('ADMIN');

update public.profiles
set is_admin = true
where id = 'PEGA_AQUI_EL_ID_VERIFICADO';
```

Los demás usuarios no pueden cambiar su propio rol. La bandeja administrativa de solicitudes está en su propia página y abre mostrando las pendientes. El contador de pendientes se revisa automáticamente cada 30 segundos; si llegan solicitudes, aparece un aviso para actualizar la lista sin interrumpir formularios en edición. El administrador puede aprobarlas, rechazarlas y registrar el envío con un comprobante privado. La bandeja avisa y permite filtrar las solicitudes de miembros que ya recibieron Robux, comparando la cuenta del sitio y el usuario de Roblox; es una alerta para revisar, no un rechazo automático. El filtro **Robux enviados** permite consultar el historial de entregas. Los miembros pueden ver sus propias solicitudes, editar su perfil y abrir perfiles de otros miembros. Los perfiles visibles para miembros con sesión muestran nombre, foto, usuario de Roblox, ID, enlace del juego y publicaciones; la edición solo está disponible para el dueño. Como no se guarda un correo real, el administrador debe restablecer las contraseñas manualmente desde Supabase.

## Vista previa

Abre `public/index.html` con una extensión de servidor estático de VS Code, como Live Server. Esto solo sirve para ver la página durante el desarrollo; el sitio publicado funciona desde GitHub Pages.