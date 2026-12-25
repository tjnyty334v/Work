# Work

**Work** es una plataforma web privada para organizar y consultar oportunidades laborales verificadas. La lista de ofertas solo se entrega después de validar las credenciales en el servidor. Cada oferta puede incluir un acceso para contactar al anunciante por SMS.

> Work necesita un servidor Node.js. GitHub Pages no ejecuta la API y no protege los datos privados. Para desplegarlo se incluye un Blueprint de Render y una guía paso a paso.

## Estado del proyecto

- Interfaz web adaptable en español.
- Acceso mediante ID y código, verificados con hashes scrypt.
- Verificación humana propia, sin proveedor CAPTCHA externo.
- Sesión firmada en cookie HttpOnly/SameSite.
- API privada para el catálogo; el JSON público es solo un marcador vacío.
- Botón SMS por oferta, activado únicamente si el anunciante publicó un número válido.
- Pruebas de integración y CI con GitHub Actions.
- Despliegue preparado con `render.yaml`.

**Aún debes configurar los usuarios y las ofertas reales en las variables privadas del hosting.** No hay cuentas, códigos, teléfonos ni ofertas de producción incluidos en este repositorio.

## Inicio rápido local

Requisitos: Node.js 20.6 o superior.

```sh
git clone https://github.com/tjnyty334v/Work.git
cd Work
cp .env.example .env
```

Edita `.env` en tu equipo y configura:
- `WORK_HUMAN_SECRET`: secreto aleatorio de al menos 32 caracteres.
- `WORK_USERS_JSON`: arreglo de usuarios con hashes scrypt.
- `WORK_JOBS_JSON`: catálogo privado en formato JSON.

Genera el secreto:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Después ejecuta:

```sh
npm start
```

Abre `http://localhost:3000`.

Consulta [Configuración de usuarios y catálogo](docs/CONFIGURATION.md) para generar los registros scrypt y cargar ofertas.

## Despliegue en Render

1. Abre Render y crea un **Blueprint** conectado a este repositorio.
2. Render detectará `render.yaml`, creará el servicio Node.js y generará `WORK_HUMAN_SECRET`.
3. En **Environment**, completa `WORK_USERS_JSON` y `WORK_JOBS_JSON` como variables privadas.
4. Espera el despliegue y verifica `/healthz`.

Guía completa: [Despliegue de Work en Render](docs/DEPLOYMENT.md).

## Documentación

- [Configuración de usuarios y catálogo](docs/CONFIGURATION.md)
- [Despliegue](docs/DEPLOYMENT.md)
- [Operación y lista de comprobación](docs/OPERATIONS.md)
- [Política de seguridad](SECURITY.md)
- [Cómo contribuir](CONTRIBUTING.md)

## Comandos

```sh
npm run check   # Sintaxis de JavaScript
npm test        # Pruebas de integración del servidor
npm start       # Iniciar la plataforma
```

GitHub Actions ejecuta `npm run check` y `npm test` en cada push a `main` y en cada pull request.

## Seguridad y privacidad

- Nunca subas `.env`, secretos, códigos de acceso, hashes reales, tokens, cookies ni catálogos privados.
- El servidor solo publica `index.html`, `styles.css` y `app.js`; no expone el código del servidor, documentación ni el archivo `data/jobs.json`.
- `GET /api/jobs` requiere una sesión válida y devuelve respuestas sin caché.
- Usa HTTPS en producción. La cookie de sesión lleva el atributo `Secure` cuando `NODE_ENV=production`.
- `TRUST_PROXY=true` solo se activa en el Blueprint de Render, detrás de su proxy administrado.
- La versión actual mantiene sesiones, desafíos y límites en memoria. Está pensada para una sola instancia; reiniciar el servidor invalida las sesiones.
- Antes de escalar a varias instancias, migra sesiones, desafíos, tokens consumidos y límites a Redis u otro almacén compartido con TTL y operaciones atómicas.
- La verificación humana propia dificulta automatizaciones simples, pero no demuestra al 100 % que una persona esté detrás del navegador.

## Catálogo

El catálogo versionado `data/jobs.json` permanece vacío y no se sirve públicamente. Las ofertas reales se cargan en `WORK_JOBS_JSON` en el entorno privado del servidor. Publica solo anuncios verificados y teléfonos que el anunciante haya facilitado para contacto laboral. No inventes ofertas ni números.

## Contacto SMS

El botón de una oferta abre la aplicación de mensajes del dispositivo con el número y un texto inicial. El usuario debe revisar y enviar el SMS. Si la oferta no contiene un teléfono válido, el botón aparece deshabilitado. Work no envía SMS automáticamente ni utiliza un proveedor de mensajería.

## Licencia

No se ha asignado una licencia de código abierto a este repositorio. No asumas permisos de reutilización o redistribución sin autorización del titular.
