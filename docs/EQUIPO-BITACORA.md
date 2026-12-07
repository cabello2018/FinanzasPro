# Bitácora

2026-12-05: Inicio del proyecto. Prototipo de interfaz con datos temporales en memoria, personal ficticio, selección de archivos sin carga, ingresos y gastos. Pendiente: privacidad del repositorio, pruebas de compilación, Supabase Auth/RLS/Storage, extracción documental, deduplicación, auditoría, exportaciones y despliegue. No usar datos reales.

2026-12-05: Rediseño premium: panel azul con gráfico de importes reales de sesión, accesos rápidos, cuatro indicadores, navegación inferior móvil y menú lateral PC. Inspirado en preferencias visuales de Obra Clara y Family Finance; no se localizaron sus CSS en las rutas probadas. Vercel creado; Supabase rechazó tercer proyecto gratuito. Pendiente verificar build y aspecto en navegador. No usar datos reales.

2026-12-05: Se localizaron estilos originales en OBRA-CLARA-NICO/index.html y dashboard-responsive.css. Se reutilizaron tokens y reglas hero, fuentes Archivo/Inter, layout adaptable, tema claro/oscuro del sistema. Liquidaciones y Dinero de Nico integrados como demo en memoria. Pendiente build y revisión visual; no usar datos reales.

2026-12-05: Revisado Family Finance (statement-file, statement-pdf, card-scan, statement-review y read-statement). Adaptación local a Next.js con PDF.js y Tesseract en español, extracción conservadora de neto, coincidencia de nombres existentes, período seleccionado a verificar, revisión editable, SHA-256 y control de empleado/período en memoria. Lotes de 50 archivos, 20 MB y 15 páginas por PDF. Cada página genera un borrador; revisar documentos de varias páginas y liquidaciones múltiples. Sin IA remota ni persistencia; compilación, OCR y pruebas con recibos ficticios pendientes. No usar datos reales.

2026-12-05: Alcance inicial de 12 empleados. Botón de demostración con 12 registros ficticios, ingreso de $12.660.000, ajustes de $50.000 por persona y porcentaje del 10%. Total neto $12.660.000, ajustes $600.000, porcentaje $1.266.000 y saldo $10.794.000. No sobrescribe registros existentes. Pruebas de navegador y seguridad pendientes.

2026-12-05: Corrección de fórmula solicitada: Dinero de Nico = porcentaje del neto (30% inicial configurable) menos ajuste individual. Se interpreta dinero a rendir como neto menos Dinero de Nico, sin afirmar pago real. Panel principal permite editar porcentaje y ajuste por empleado; período compartido. Demo 12 personas: neto $12.660.000, 30% $3.798.000, ajustes $600.000, Dinero de Nico $3.198.000 y a rendir $9.462.000. Pendiente verificar compilación y navegador. No usar datos reales.

2026-12-05: Corrección lector neto: etiquetas adicionales, importes enteros/agrupados y decimales, búsqueda en línea siguiente, rechazo de candidatos ambiguos y segundo modo OCR. 7 casos de texto sintético aprobados en ejecución JS; falta prueba OCR sobre imagen ficticia y compilación. No se dispone del recibo original de la captura de pantalla.

2026-12-06: OCR mejorado con ampliación hasta 3x (máximo 3000 px), contraste, tres modos PSM y selección por campos reconocidos y confianza. PDF usa OCR cuando faltan datos de identidad o neto. Pendiente verificar build y pruebas con recibo sintético. Captura aportada muestra interfaz y texto ilegible, no el documento original. No se modificó persistencia ni se contrató servicio.

2026-12-06: Google OAuth drive.file autorizado según usuario. Implementado prototipo de sincronización de JSON privado con lectura, creación confirmada, unión inicial conservadora, control de conflictos y actualización condicional ETag; sondeo cada 15 segundos con sesión activa. Sin archivos PDF originales, sin autenticación global de la app. Pendiente verificar build, ETag/CORS y pruebas reales entre dispositivos con datos ficticios. No se migraron datos reales ni se contrataron servicios.

2026-12-07: Rediseño visual según mockup aprobado: resumen azul a izquierda, Drive compacto y accesos 2x2 a derecha, iconografía SVG, indicadores y tabla compacta, carga bajo demanda y navegación móvil. Se mantiene clave local, lógica de cálculos y funciones de Drive. Pendiente verificar compilación y comparación visual en navegador; no se afirma identidad pixel a pixel. Sin servicios nuevos.

2026-12-07: Simplificación: cinco áreas de navegación, liquidaciones y dinero Nico concentrados en panel, gastos e ingresos en Movimientos, lector documental en una sola pantalla, indicador de recibos faltantes en Personal; se eliminan selector mensual repetido y paginación de una página. Se conserva esquema de datos y fórmulas. Carga masiva de hasta 50 archivos ya existía, con confirmación por recibo. Pendiente validar despliegue y sincronización real con datos ficticios.

2026-12-07: Agregada resolución explícita de diferencias de liquidaciones al conectar Drive. Compara las copias antes de escribir, descarga un respaldo de Drive y conserva los registros ajenos al conflicto. Pruebas sintéticas de reemplazo y duplicados, compilación y TypeScript aprobados. Falta verificar autorización y escritura en una cuenta de Drive.

2026-12-07: Drive queda como único almacenamiento de datos nuevos. La versión anterior del navegador se lee para migrar y se retira solo después de verificar la copia en Drive. El respaldo del conflicto se crea en Drive.
