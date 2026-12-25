# Política de seguridad de Work

## Reportar una vulnerabilidad

No publiques vulnerabilidades, credenciales, códigos de acceso, datos personales ni tokens en issues públicos.

Para reportar un problema, utiliza la opción privada de reporte de vulnerabilidades de GitHub en la pestaña **Security** del repositorio, si está habilitada. Si no aparece, contacta en privado con los mantenedores del repositorio antes de divulgar el problema.

Incluye:
- Descripción e impacto potencial.
- Pasos mínimos para reproducirlo, sin acceder a datos de terceros.
- Versión o commit afectado.
- Evidencia redactada para no revelar secretos.

## Datos que nunca deben subirse al repositorio

- Archivo `.env` y secretos de producción.
- Códigos de acceso en texto claro.
- Hashes/salts de usuarios reales.
- Catálogos privados con teléfonos, datos personales o información no autorizada.
- Cookies, tokens, claves API o credenciales del hosting.

## Alcance y limitaciones

La autenticación y la protección del catálogo se ejecutan en el servidor. No se debe desplegar la plataforma como sitio estático. El verificador humano propio dificulta automatizaciones simples, pero no garantiza que todo visitante sea humano.

La versión actual mantiene sesiones, desafíos y límites de solicitudes en memoria. Está diseñada para una sola instancia; reiniciar el proceso invalida sesiones y desafíos. No se debe escalar a varias instancias sin migrar esos datos a un almacén compartido y configurar correctamente los proxies de confianza.
