# Contribuir a Work

Gracias por ayudar a mejorar Work.

## Requisitos

- Node.js 20.6 o superior.
- npm.
- Git.

## Preparar el entorno

1. Clona el repositorio.
2. Copia `.env.example` a `.env`.
3. Genera un secreto local para `WORK_HUMAN_SECRET`.
4. Configura usuarios de prueba y un catálogo ficticio en `WORK_USERS_JSON` y `WORK_JOBS_JSON`.
5. Ejecuta `npm start`.

Nunca uses credenciales ni teléfonos reales en pruebas automatizadas.

## Antes de abrir un pull request

Ejecuta:

```sh
npm run check
npm test
```

Describe el cambio, los riesgos de seguridad y cómo lo probaste. No incluyas secretos, datos privados ni anuncios que no hayas verificado y tengas autorización para publicar.
