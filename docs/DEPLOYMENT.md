# Despliegue de Work en Render

Work necesita un servidor Node.js. GitHub Pages no ejecuta `server.mjs` ni protege el catálogo privado.

## Antes de desplegar: GitHub Pages

GitHub Pages no puede ejecutar la API Node.js. Si la sección **Settings → Pages** del repositorio tiene una fuente activa, desactívala o deja de publicar desde una rama: ese sitio estático no ofrecerá el acceso privado y no debe considerarse la web funcional de Work. Esta conexión de GitHub permite actualizar archivos, pero no administrar el ajuste de Pages; tendrás que revisarlo en la configuración del repositorio.

## Despliegue con Blueprint

El repositorio incluye `render.yaml`.

1. Sube los cambios a la rama `main`.
2. Crea o inicia sesión en una cuenta de Render.
3. Selecciona **New + → Blueprint** y conecta el repositorio `tjnyty334v/Work`.
4. Render detectará `render.yaml` y propondrá crear el servicio web `work-platform`.
5. Confirma la creación. Render generará `WORK_HUMAN_SECRET` y configurará `NODE_ENV=production`.
6. En el panel del servicio, abre **Environment** y completa las dos variables privadas pendientes:
   - `WORK_USERS_JSON`: arreglo JSON de usuarios con `userId`, `salt` y `hash` scrypt.
   - `WORK_JOBS_JSON`: objeto JSON con el arreglo `jobs`.

El Blueprint configura `TRUST_PROXY=true` porque Render se encuentra detrás de su proxy administrado. No copies ese valor a un servidor expuesto directamente a Internet.
7. Guarda los cambios y espera a que finalice el despliegue.
8. Abre la URL HTTPS que Render asigne y verifica que `/healthz` responda `{"status":"ok","service":"work"}`.
9. Comprueba el inicio de sesión con una cuenta de prueba, el acceso a `/api/jobs`, el cierre de sesión y los botones SMS.

## Formato de usuarios

```json
[
  {
    "userId": "identificador-privado",
    "salt": "salt-base64url-de-16-bytes",
    "hash": "hash-scrypt-base64url-de-64-bytes"
  }
]
```

Cada usuario debe tener un salt aleatorio distinto. El hash se calcula con Node.js `scrypt(codigo, salt, 64)`. Nunca guardes el código de acceso en el repositorio.

## Formato del catálogo

```json
{
  "jobs": [
    {
      "id": "oferta-001",
      "title": "Título del puesto",
      "company": "Empresa anunciante",
      "location": "Ciudad o zona",
      "sector": "Sector",
      "modality": "Presencial, híbrido o remoto",
      "schedule": "Jornada",
      "salary": "Salario publicado, si existe",
      "description": "Descripción verificada",
      "phone": "+15551234567",
      "source_url": "https://anuncio-original.example"
    }
  ]
}
```

Incluye solo anuncios verificados y datos de contacto publicados para ese fin. Usa números internacionales con prefijo de país para mejorar la compatibilidad SMS. No inventes teléfonos ni publiques información personal sin autorización.

## Notas de operación

- El plan gratuito puede suspender el servicio cuando está inactivo y el primer acceso puede tardar.
- El almacenamiento de sesiones y límites está en memoria. Reiniciar el proceso invalida sesiones.
- Mantén una sola instancia. Para escalar, migra sesiones, desafíos, tokens consumidos y límites a Redis con TTL y operaciones atómicas.
- No habilites cabeceras de IP reenviada sin configurar una lista de proxies de confianza.
- Conserva HTTPS. La cookie de sesión se marca `Secure` cuando `NODE_ENV=production`.
- Los valores `WORK_USERS_JSON` y `WORK_JOBS_JSON` son secretos/valores privados del servicio; no los copies a GitHub.

## GitHub Actions

El workflow `.github/workflows/ci.yml` ejecuta comprobaciones de sintaxis y pruebas de integración en cada push y pull request. El Blueprint usa `autoDeployTrigger: checksPass`: Render solo inicia un nuevo despliegue cuando las comprobaciones de GitHub Actions pasan. La referencia de Render documenta este modo de despliegue automático condicionado a CI.
