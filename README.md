# Robux Reunidos

Página estática para publicar en GitHub Pages. El inicio de sesión usa Supabase, así que no hace falta dejar encendida tu computadora ni mantener un servidor propio. Los miembros usan un nombre de usuario y una contraseña; no se solicita su correo ni la contraseña de Roblox.

## Activar las cuentas

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. Si aún no lo hiciste, ejecuta `setup/supabase.sql` desde **SQL Editor** para crear perfiles y autenticación.
3. Ejecuta también `setup/community_portal.sql`. Añade el perfil de Roblox, ID fijo, solicitudes, almacenamiento privado y permisos de administrador. Se puede volver a ejecutar sin recrear las tablas existentes.
4. En **Authentication → Sign In / Providers**, deja **Email** habilitado y **Confirm email** desactivado. La página usa un alias interno terminado en `.invalid`; los miembros solo ven nombre de usuario y contraseña.
5. En **Project Settings → API**, usa la URL del proyecto y la clave pública `anon` o `publishable` en `public/config.js`. Nunca publiques una clave `service_role`.
6. En **Authentication → URL Configuration**, agrega la URL de GitHub Pages a **Site URL** y **Redirect URLs**.
7. En **Settings → Pages**, selecciona **GitHub Actions**. El flujo publica `public` al subir cambios a `main`.

### Seguimiento de solicitudes

Para habilitar el historial, los comprobantes de entrega y la nueva comunidad, ejecuta el archivo completo `setup/community_portal.sql` en SQL Editor de Supabase despues de publicar los cambios. No necesitas volver a ejecutar `setup/supabase.sql`: ese archivo crea los perfiles iniciales. La comunidad es privada para usuarios con sesion iniciada; incluye publicaciones con fotos, Me gusta, comentarios y foto de perfil. Cada miembro puede borrar sus publicaciones y comentarios, y el administrador puede moderar publicaciones, comentarios y solicitudes.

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

Los demás usuarios no pueden cambiar su propio rol. El panel de administración muestra solicitudes y capturas privadas, permite aprobarlas o rechazarlas, registrar el envío de Robux con un comprobante privado y consultar un directorio privado de miembros con sus datos de Roblox. Los miembros pueden ver el estado de sus solicitudes y una vista previa de la captura antes de enviarla. Como no se guarda un correo real, el administrador debe restablecer las contraseñas manualmente desde Supabase.

## Vista previa

Abre `public/index.html` con una extensión de servidor estático de VS Code, como Live Server. Esto solo sirve para ver la página durante el desarrollo; el sitio publicado funciona desde GitHub Pages.