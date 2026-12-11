# Robux Reunidos

Página estática para publicar en GitHub Pages. El inicio de sesión usa Supabase, así que no hace falta dejar encendida tu computadora ni mantener un servidor propio. Los miembros usan un nombre de usuario y una contraseña; no se solicita su correo ni la contraseña de Roblox.

## Activar las cuentas

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. En Supabase, abre **SQL Editor**, crea una consulta y ejecuta el contenido de `setup/supabase.sql`. La tabla y la restricción única guardan los nombres en minúsculas para que `Jugador1` y `jugador1` cuenten como el mismo nombre.
3. En **Project Settings → API**, copia la URL del proyecto y la clave pública `anon` (o `publishable`). Nunca pongas una clave `service_role` en la página.
4. Pega esos dos valores en `public/config.js`, en `supabaseUrl` y `supabaseAnonKey`.
5. En **Authentication → Providers → Email**, desactiva la confirmación de correo. La página usa un alias interno terminado en `.invalid` para adaptar el nombre de usuario al inicio de sesión de Supabase; los miembros no reciben ni necesitan un correo.
6. En **Authentication → URL Configuration**, añade la URL de GitHub Pages a **Site URL** y a **Redirect URLs**. Para una URL de proyecto, será parecida a `https://TU-USUARIO.github.io/TU-REPOSITORIO/`.
7. Sube el contenido del repositorio a GitHub. En **Settings → Pages**, selecciona **GitHub Actions** como origen. El flujo incluido publica la carpeta `public` automáticamente al subir cambios a la rama `main`.

Como no se usa un correo real, los miembros no pueden restablecer su contraseña por email. El administrador debe cambiarla desde Supabase. La clave pública se puede incluir en la web porque las tablas están protegidas con RLS; la clave secreta de servicio nunca debe publicarse.

## Vista previa

Abre `public/index.html` con una extensión de servidor estático de VS Code, como Live Server. Esto solo sirve para ver la página durante el desarrollo; el sitio publicado funciona desde GitHub Pages.