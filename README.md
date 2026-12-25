# Work

Plataforma independiente para organizar y consultar oportunidades laborales.

## Estructura

- `index.html`: bienvenida, búsqueda de empleos y formulario de acceso.
- `styles.css`: diseño adaptable.
- `app.js`: catálogo, filtros y cliente del verificador humano propio.
- `data/jobs.json`: catálogo público de ofertas; actualmente vacío.
- `server.mjs`: servidor Node.js, API de verificación y servicio de archivos estáticos.

## Ejecutar localmente

Requiere Node.js 20 o superior.

1. Copia `.env.example` a `.env`.
2. Genera un secreto fuerte con:

   `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`

3. Asigna el resultado a `WORK_HUMAN_SECRET` en el entorno del servidor. No publiques el secreto ni lo guardes en Git.
4. Ejecuta `npm start`.
5. Abre `http://localhost:3000`.

En producción, configura HTTPS en el proxy inverso y define el secreto mediante las variables seguras del proveedor de hosting. No publiques el sitio como archivos estáticos solamente: el verificador requiere que la API de `server.mjs` esté activa en el mismo origen.

## Verificador humano propio (sin servicios externos)

Work no utiliza Google reCAPTCHA, Cloudflare Turnstile ni otro proveedor externo. Su verificación combina:

- Pulsación sostenida de 900 ms, compatible con ratón, pantalla táctil y teclado.
- Desafío aleatorio generado en el servidor y con caducidad de dos minutos.
- Prueba de trabajo SHA-256 que el servidor verifica; el navegador debe encontrar un contador cuyo hash tenga cuatro ceros hexadecimales iniciales.
- Desafíos de un solo uso: el servidor consume el desafío antes de validar la respuesta, incluso si falla.
- Token firmado con HMAC-SHA-256, vinculado a la dirección de origen observada por el servidor y con vigencia de cinco minutos.
- Campo trampa (honeypot), límites de solicitudes por IP y respuestas genéricas.
- No se guardan cookies ni se transmite información a proveedores de CAPTCHA.

**Límite importante:** no existe una prueba casera que certifique al 100 % que el usuario es humano. Una automatización avanzada puede simular eventos, resolver la prueba de trabajo o utilizar un navegador real. La pulsación y la prueba criptográfica elevan el coste de automatización, pero no reemplazan controles adicionales. La prueba de trabajo no es una prueba de humanidad por sí sola.

### Operación y escalado

El almacenamiento de desafíos y contadores de frecuencia de esta primera versión está en memoria. Es adecuado para pruebas y una sola instancia, pero se reinicia al reiniciar el proceso y no coordina varias instancias. Antes de escalar, mover ambos almacenes a Redis u otro almacenamiento compartido con operaciones atómicas y TTL. Detrás de un proxy, configurar explícitamente una lista de proxies de confianza antes de utilizar cabeceras de IP reenviada; el servidor no confía en `X-Forwarded-For` por defecto.

## Autenticación privada: todavía pendiente

El endpoint `POST /api/auth/login` verifica el token humano, pero responde con HTTP 503 hasta que se configure una base de datos privada de usuarios y códigos. No se simula un inicio de sesión exitoso.

Para habilitarlo se requiere:
- Base de datos privada para IDs y códigos únicos.
- Guardar códigos como hashes resistentes a fuerza bruta (Argon2id o scrypt), nunca en JSON público.
- Códigos aleatorios, únicos, de un solo uso, revocables y con expiración.
- Validar y consumir el token humano en el mismo flujo de login; evitar reuso del token.
- Aplicar límites de intentos independientes por IP y por ID de usuario.
- Sesiones seguras mediante cookies HttpOnly, Secure y SameSite, además de protección CSRF cuando corresponda.
- No almacenar códigos en localStorage, sessionStorage, URLs o logs.

## Catálogo y privacidad

No existe una forma absoluta de impedir que se copie información visible en un navegador. El control de acceso a contenido privado debe aplicarse en el servidor. Publicar `data/jobs.json` significa que es público y descargable. Solo deben incluirse ofertas recopiladas y verificadas, respetando los términos de las fuentes y excluyendo datos personales sensibles.

## Estado

La interfaz y el verificador humano propio están preparados para ejecutarse con Node.js. El catálogo sigue vacío hasta completar la recopilación y verificación de ofertas. La autenticación privada requiere conectar la base de datos y completar la sesión segura.
