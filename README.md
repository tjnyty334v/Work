# Work

Plataforma independiente para organizar y consultar oportunidades laborales.

## Estructura

- `index.html`: bienvenida, búsqueda de empleos y formulario de acceso.
- `styles.css`: diseño adaptable.
- `app.js`: catálogo, filtros y cliente del verificador humano propio.
- `data/jobs.json`: catálogo de ofertas servido por la API privada después del inicio de sesión.
- `server.mjs`: servidor Node.js, API de verificación y servicio de archivos estáticos.

## Ejecutar localmente

Requiere Node.js 20 o superior.

1. Copia `.env.example` a `.env`.
2. Genera un secreto fuerte con:

   `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`

3. Asigna el resultado a `WORK_HUMAN_SECRET` en el entorno del servidor. No publiques el secreto ni lo guardes en Git.
4. Configura `WORK_USERS_JSON` como variable privada del hosting. Debe contener un arreglo JSON con objetos `{ "userId": "ID", "salt": "SALT_BASE64URL", "hash": "HASH_SCRYPT_BASE64URL" }`. Genera un salt aleatorio de 16 bytes y calcula `scrypt(código, salt, 64)`; guarda salt y hash en Base64URL. Nunca incluyas códigos ni hashes en el repositorio.
5. Configura `WORK_JOBS_JSON` con el catálogo privado en formato JSON, por ejemplo `{"jobs":[]}`, sin subirlo al repositorio.
6. Ejecuta `npm start` y abre `http://localhost:3000`.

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

## Acceso privado y ofertas

La lista de trabajos permanece oculta hasta que el servidor valida el ID y el código. Los códigos se verifican contra hashes scrypt configurados en `WORK_USERS_JSON`; el servidor crea una sesión en cookie HttpOnly/SameSite y sirve el catálogo únicamente mediante `GET /api/jobs` autenticado. El archivo `data/jobs.json` es solo un marcador vacío público; las ofertas reales deben configurarse en la variable privada `WORK_JOBS_JSON` del hosting y no subirse al repositorio público. Las sesiones de esta versión se guardan en memoria y se invalidan al reiniciar el servidor; para varias instancias debe usarse un almacén compartido.

Para generar un hash scrypt localmente, ejecuta este comando y sustituye el código. No compartas ni subas el código:

`node --input-type=module -e "import{randomBytes,scrypt as s}from'node:crypto';import{promisify}from'node:util';const salt=randomBytes(16);const hash=await promisify(s)(process.argv[1],salt,64);console.log(JSON.stringify({salt:salt.toString('base64url'),hash:hash.toString('base64url')}))" "TU_CODIGO"`

Cada oferta muestra un botón SMS. Si el anuncio contiene `phone`, `contact_phone`, `phone_number` o `telephone` con un teléfono válido, el botón abre la aplicación de SMS del dispositivo con un mensaje inicial. Si falta un número válido, el botón aparece deshabilitado.

## Catálogo y privacidad

No existe una forma absoluta de impedir que se copie información visible en un navegador. El control de acceso a contenido privado debe aplicarse en el servidor. Publicar `data/jobs.json` significa que es público y descargable. Solo deben incluirse ofertas recopiladas y verificadas, respetando los términos de las fuentes y excluyendo datos personales sensibles.

## Estado

La interfaz, el acceso privado por hashes scrypt configurados en el entorno y las sesiones protegidas están preparados para ejecutarse con Node.js. El catálogo sigue vacío hasta completar la recopilación y verificación de ofertas.
