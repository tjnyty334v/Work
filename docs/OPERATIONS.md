# Operación y verificación

## Endpoints

| Método | Ruta | Acceso | Resultado |
| --- | --- | --- | --- |
| GET | `/healthz` | Público | Estado de salud del proceso. |
| GET | `/api/human/challenge` | Público, limitado por IP | Desafío temporal. |
| POST | `/api/human/verify` | Público, limitado por IP | Verifica prueba y entrega token de un solo uso. |
| POST | `/api/auth/login` | Público, limitado por IP | Valida ID/código y crea cookie de sesión. |
| GET | `/api/session` | Cookie | Estado de sesión. |
| GET | `/api/jobs` | Cookie válida | Catálogo privado. |
| POST | `/api/auth/logout` | Cookie | Revoca la sesión. |

Los endpoints devuelven respuestas sin caché. Los archivos del servidor, documentación, configuración y catálogo JSON no se sirven como archivos estáticos; solo se publican la página, la hoja de estilos y el JavaScript de cliente.

## Pruebas locales

```sh
npm run check
npm test
```

La prueba de integración inicia un servidor aislado con usuario y oferta ficticios, completa el desafío criptográfico, inicia sesión, consulta el catálogo privado y cierra sesión. También verifica que archivos internos y el catálogo público no sean accesibles.

## Lista de comprobación tras desplegar

- [ ] `/healthz` devuelve HTTP 200.
- [ ] La página inicial no muestra la lista de trabajos.
- [ ] `/api/jobs` sin sesión devuelve HTTP 401.
- [ ] `/data/jobs.json`, `/server.mjs`, `/.env.example` y `/README.md` devuelven HTTP 404.
- [ ] Un usuario válido puede iniciar sesión.
- [ ] Un ID/código incorrecto no crea una sesión.
- [ ] Con sesión, `/api/jobs` devuelve el catálogo privado.
- [ ] Cerrar sesión invalida la cookie.
- [ ] Una oferta con teléfono abre el SMS con el número correcto.
- [ ] Una oferta sin teléfono muestra el botón SMS deshabilitado.

## Incidentes

Si el servidor no inicia, comprueba que `WORK_HUMAN_SECRET` exista y tenga al menos 32 caracteres, y que `WORK_USERS_JSON` sea JSON válido. Si el catálogo devuelve HTTP 503, comprueba que `WORK_JOBS_JSON` sea JSON válido con un arreglo `jobs`.

Si una sesión deja de funcionar después de un reinicio, es el comportamiento esperado del almacenamiento en memoria de esta versión: vuelve a iniciar sesión.
