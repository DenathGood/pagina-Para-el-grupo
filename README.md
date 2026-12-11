# Robux Reunidos

Página estática para publicar en GitHub Pages. El inicio de sesión usa Supabase, así que no hace falta dejar encendida tu computadora ni mantener un servidor propio. Cada cuenta necesita un correo electrónico; no uses la contraseña de Roblox.

## Activar las cuentas

1. Crea un proyecto gratuito en [Supabase](https://supabase.com/).
2. En Supabase, abre **SQL Editor**, crea una consulta y ejecuta el contenido de `setup/supabase.sql`. La tabla y la restricción única guardan los nombres en minúsculas para que `Jugador1` y `jugador1` cuenten como el mismo nombre.
3. En **Project Settings → API**, copia la URL del proyecto y la clave pública `anon` (o `publishable`). Nunca pongas una clave `service_role` en la página.
4. Pega esos dos valores en `public/config.js`, en `supabaseUrl` y `supabaseAnonKey`.
5. En **Authentication → URL Configuration**, añade la URL de GitHub Pages a **Site URL** y a **Redirect URLs**. Para una URL de proyecto, será parecida a `https://TU-USUARIO.github.io/TU-REPOSITORIO/`.
6. Sube el contenido del repositorio a GitHub. En **Settings → Pages**, selecciona **GitHub Actions** como origen. El flujo incluido publica la carpeta `public` automáticamente al subir cambios a la rama `main`.

Supabase puede pedir a cada usuario que confirme su correo. Esa opción se configura en **Authentication → Providers → Email**. La clave pública se puede incluir en la web porque las tablas están protegidas con RLS; la clave secreta de servicio nunca debe publicarse.

## Vista previa

Abre `public/index.html` con una extensión de servidor estático de VS Code, como Live Server. Esto solo sirve para ver la página durante el desarrollo; el sitio publicado funciona desde GitHub Pages.