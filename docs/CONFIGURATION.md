# Configuración de usuarios y catálogo

Esta guía configura el servidor sin introducir credenciales en los archivos versionados.

## Variables de entorno

| Variable | Obligatoria | Uso |
| --- | --- | --- |
| `WORK_HUMAN_SECRET` | Sí | Secreto aleatorio de al menos 32 caracteres para firmar desafíos y sesiones. |
| `WORK_USERS_JSON` | Sí para permitir accesos | Arreglo JSON de usuarios con hash scrypt. |
| `WORK_JOBS_JSON` | No; por defecto vacío | Objeto JSON privado con `jobs`. |
| `NODE_ENV` | Recomendada | Usa `production` en hosting HTTPS. |
| `PORT` | No | Puerto asignado por el proveedor. |
| `HOST` | No | Dirección de escucha; por defecto `0.0.0.0`. |
| `TRUST_PROXY` | No | Usa `true` solo detrás de un proxy inverso de confianza para leer la IP del cliente. Por defecto `false`. |

## Generar el secreto del servidor

En una terminal local:

```sh
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Copia el resultado directamente al gestor de variables privadas del hosting como `WORK_HUMAN_SECRET`. No lo compartas ni lo subas a Git.

## Generar un registro de usuario

Ejecuta localmente, sustituyendo el ID y el código. Hazlo en una terminal privada y evita guardar el comando en historiales compartidos:

```sh
node --input-type=module -e 'import { randomBytes, scrypt as scryptCallback } from "node:crypto"; import { promisify } from "node:util"; const scrypt = promisify(scryptCallback); const salt = randomBytes(16); const hash = await scrypt(process.argv[1], salt, 64); console.log(JSON.stringify({ userId: process.argv[2], salt: salt.toString("base64url"), hash: hash.toString("base64url") }));' "CODIGO_DE_ACCESO" "ID_DE_USUARIO"
```

El resultado es un objeto. Añádelo al arreglo JSON de `WORK_USERS_JSON` en el panel privado del hosting. Repite con un salt nuevo para cada usuario.

Ejemplo de estructura (valores ilustrativos, no credenciales funcionales):

```json
[
  {
    "userId": "usuario-ejemplo",
    "salt": "REEMPLAZAR_POR_SALT_BASE64URL",
    "hash": "REEMPLAZAR_POR_HASH_SCRYPT_BASE64URL"
  }
]
```

No uses el ejemplo como cuenta real.

## Cargar ofertas

Configura `WORK_JOBS_JSON` como un objeto JSON con una propiedad `jobs` que contenga una lista. Cada oferta puede incluir:

- `id`, `title`, `company`, `location`, `sector`
- `modality`, `schedule`, `salary`, `description`
- `phone` (o `contact_phone`, `phone_number`, `telephone`)
- `source_url`

El botón SMS solo se activa si el teléfono tiene formato válido. Un enlace SMS abre la aplicación de mensajes del dispositivo; el navegador no envía el mensaje automáticamente.

## Seguridad y privacidad

El repositorio es público. Mantén usuarios y ofertas privadas en el hosting. No uses teléfonos de prueba en producción. No publiques información obtenida de fuentes sin comprobar derechos, términos y exactitud.
