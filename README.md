# CreatePhotographer

Editor de imágenes por capas que corre entero en el navegador. Sin instalar nada y sin servidor: las imágenes no salen de tu equipo.

![CreatePhotographer](portada.jpg)

- **Abre y guarda PSD** con capas, grupos y máscaras. También su propio formato de proyecto (`.cpj`), y exporta a PNG, JPEG, TIFF, PDF y SVG.
- **Edición no destructiva**: capas de ajuste, objetos inteligentes, filtros inteligentes, máscaras y estilos de capa.
- **48 herramientas**: selecciones, pinceles, pluma, formas, texto, clonado, parche y corrección según contenido.
- **89 ajustes y filtros**: curvas, niveles, Camera Raw, licuar, desenfoques, distorsiones, efectos artísticos y fractales.
- **Automatización**: acciones grabables, procesado por lotes y hoja de contactos.
- **Varios documentos** abiertos en pestañas, con historial, canales, trazados y guías.

## Atajos

| Tecla | Acción |
| --- | --- |
| `Ctrl + N` · `Ctrl + O` | Nuevo · abrir (PSD, imagen o proyecto) |
| `Ctrl + S` · `Ctrl + Mayús + S` | Guardar proyecto · guardar como PSD |
| `Ctrl + Z` · `Ctrl + Mayús + Z` | Deshacer · rehacer |
| `Ctrl + T` | Transformación libre |
| `Ctrl + J` · `Ctrl + G` | Duplicar en una capa nueva · agrupar |
| `V` `M` `L` `W` `B` `S` `E` `G` `P` `T` | Mover, marco, lazo, varita, pincel, clonar, borrador, degradado, pluma, texto |
| `X` · `D` | Intercambiar colores · colores por defecto |
| `F1` | Todos los atajos |

## Abrirlo en tu equipo

No hay que compilar nada. Sirve la carpeta con cualquier servidor estático:

```
npx serve -l 5182
```

y abre `http://localhost:5182`.

## Cómo está hecho

JavaScript, Canvas 2D y CSS, sin framework ni dependencias.

| Archivo | Qué hay |
| --- | --- |
| `js/layers.js` · `canvas.js` | Capas, fusión y composición |
| `js/tools.js` · `brush.js` · `paths.js` | Herramientas, pinceles y trazados |
| `js/adjust.js` · `filters-pro.js` · `fractals.js` | Ajustes, filtros y fractales |
| `js/selection.js` · `smartsel.js` · `heal.js` | Selecciones y corrección según contenido |
| `js/psd.js` | Lectura y escritura de PSD |
| `js/docs.js` · `actions.js` | Documentos, exportación y acciones |
| `js/ui.js` · `panels.js` | Menús, diálogos y paneles |

Nació como proyecto de computación gráfica. Hecho por Juan Pablo Chaves.
