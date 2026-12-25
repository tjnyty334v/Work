# Work

Plataforma independiente para organizar y consultar oportunidades laborales.

## Estructura inicial

- `index.html`: bienvenida, búsqueda de empleos y formulario de acceso.
- `styles.css`: diseño adaptable a móviles y escritorio.
- `app.js`: carga y filtrado del catálogo; integración preparada para API.
- `data/jobs.json`: catálogo público de ofertas. Actualmente vacío; no se incluyen anuncios no verificados.

## Publicación

El sitio estático puede publicarse con GitHub Pages desde la rama `main` y la raíz del repositorio. La interfaz pública no necesita secretos.

## Autenticación: requisito de backend

El formulario está deliberadamente desactivado hasta conectar un backend. GitHub Pages y los archivos JSON públicos no pueden proteger códigos de acceso. Para habilitar el acceso privado se debe desplegar un servidor/API y una base de datos privada.

Contrato inicial esperado:

- `POST /api/auth/login` con `userId`, `accessCode` y `captchaToken`.
- El servidor debe verificar CAPTCHA (por ejemplo, Cloudflare Turnstile) usando el secreto exclusivamente en el servidor.
- Guardar los códigos únicamente como hashes con algoritmo resistente a fuerza bruta (Argon2id o scrypt), nunca en JSON público ni en el repositorio.
- Cada código debe ser aleatorio, único, de un solo uso, revocable y asociado a un ID; registrar expiración y estado de uso en almacenamiento privado.
- Aplicar límites de intentos, demoras progresivas, respuestas de error genéricas, sesiones seguras en cookies HttpOnly + Secure + SameSite, protección CSRF cuando corresponda y registro de eventos sin almacenar códigos.
- No enviar ni persistir el código de acceso en localStorage, sessionStorage, URL o logs.
- No habilitar el botón de acceso hasta que exista CAPTCHA real y el endpoint seguro.

## Protección del catálogo

No existe una forma absoluta de impedir que alguien copie información que puede ver en su navegador. El control de acceso debe aplicarse en el servidor a cualquier contenido privado. Publicar el catálogo en `data/jobs.json` significa que ese archivo es público y descargable. Solo deben incluirse datos laborales que puedan divulgarse legítimamente; excluir datos personales sensibles y respetar los términos y derechos de las fuentes.

## Estado

Esta es la primera estructura funcional de interfaz. El catálogo está vacío porque las ofertas todavía deben ser recopiladas y verificadas. La autenticación real requiere configurar y desplegar el backend; no se simula una validación insegura en el cliente.
