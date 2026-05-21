// ─── Fractals Module — CreatePhotographer ─────────────────────────────────────
// Ofrece 4 modos de fractal aplicables al lienzo activo:
//   1. Sierpinski Stamp   — dibuja el triángulo de Sierpinski sobre la capa
//   2. Image Edge Fractal — traza los bordes de una imagen con triángulos
//   3. Pixel Cluster      — agrupa píxeles por color y los reemplaza por fractales
//   4. Recursive Tile     — tesela la imagen dividiéndola recursivamente

const Fractals = (() => {

  // ── Helpers internos ──────────────────────────────────────────────────────

  /** Dibuja un triángulo de Sierpinski clásico sobre un ctx dado */
  function _sierpinski(ctx, ax, ay, bx, by, cx, cy, depth) {
    if (depth === 0) {
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
      return;
    }
    const mx1 = (ax + bx) / 2, my1 = (ay + by) / 2;
    const mx2 = (bx + cx) / 2, my2 = (by + cy) / 2;
    const mx3 = (ax + cx) / 2, my3 = (ay + cy) / 2;
    _sierpinski(ctx, ax, ay,   mx1, my1, mx3, my3, depth - 1);
    _sierpinski(ctx, mx1, my1, bx,  by,  mx2, my2, depth - 1);
    _sierpinski(ctx, mx3, my3, mx2, my2, cx,  cy,  depth - 1);
  }

  /** Detecta bordes con Sobel y devuelve array de puntos {x,y,strength} */
  function _detectEdges(imageData, threshold = 30) {
    const { data, width, height } = imageData;
    const edges = [];
    const get = (x, y) => {
      x = Utils.clamp(x, 0, width - 1);
      y = Utils.clamp(y, 0, height - 1);
      const i = (y * width + x) * 4;
      return 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
    };
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const gx = -get(x-1,y-1) - 2*get(x-1,y) - get(x-1,y+1)
                  + get(x+1,y-1) + 2*get(x+1,y) + get(x+1,y+1);
        const gy = -get(x-1,y-1) - 2*get(x,y-1) - get(x+1,y-1)
                  + get(x-1,y+1) + 2*get(x,y+1) + get(x+1,y+1);
        const mag = Math.sqrt(gx*gx + gy*gy);
        if (mag > threshold) edges.push({ x, y, strength: Math.min(mag / 255, 1) });
      }
    }
    return edges;
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MODO 1 — Sierpinski Stamp
  // Dibuja el triángulo de Sierpinski directamente sobre la capa activa.
  // Parámetros: level (1-9), color, opacity, blendMode
  // ══════════════════════════════════════════════════════════════════════════
  function sierpinskiStamp(options = {}) {
    const {
      level    = 5,
      color    = ColorWheel.getFgColor(),
      opacity  = 1,
      blend    = 'source-over',
      margin   = 20,
    } = options;

    const ctx = Layers.getActiveCtx();
    const { width, height } = Layers.getSize();

    Layers.pushSnapshot('Fractal: Sierpinski Stamp');

    ctx.save();
    ctx.globalAlpha = opacity;
    ctx.globalCompositeOperation = blend;
    ctx.fillStyle = color;

    const triW = width - margin * 2;
    const triH = triW * (Math.sqrt(3) / 2);
    const topX  = width / 2;
    const topY  = (height - triH) / 2;
    const botY  = topY + triH;

    _sierpinski(ctx, topX, topY, margin, botY, margin + triW, botY, level);

    ctx.restore();
    Canvas.composite();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MODO 2 — Image Edge Fractal
  // Analiza los bordes de la imagen activa y dibuja mini-triángulos de
  // Sierpinski en cada punto de borde detectado.
  // Parámetros: threshold, triSize, level, color
  // ══════════════════════════════════════════════════════════════════════════
  function imageEdgeFractal(options = {}) {
    const {
      threshold = 40,
      triSize   = 14,
      level     = 2,
      color     = null,       // null = usar color del píxel
      opacity   = 0.8,
      blend     = 'source-over',
      density   = 0.4,        // fracción de bordes a dibujar (0-1)
    } = options;

    const srcCtx = Layers.getActiveCtx();
    const { width, height } = Layers.getSize();
    const imageData = srcCtx.getImageData(0, 0, width, height);

    Layers.pushSnapshot('Fractal: Bordes de imagen');

    // Nueva capa para el resultado
    const newLayer = Layers.addLayer('Fractal bordes');
    const dstCtx   = newLayer.canvas.getContext('2d');

    dstCtx.save();
    dstCtx.globalAlpha = opacity;
    dstCtx.globalCompositeOperation = blend;

    const edges = _detectEdges(imageData, threshold);
    // Submuestrear por densidad
    const step = Math.max(1, Math.round(1 / density));

    edges.forEach((pt, idx) => {
      if (idx % step !== 0) return;

      // Color: del píxel o fijo
      if (color) {
        dstCtx.fillStyle = color;
      } else {
        const i = (pt.y * width + pt.x) * 4;
        const { data } = imageData;
        dstCtx.fillStyle = `rgba(${data[i]},${data[i+1]},${data[i+2]},1)`;
      }

      const s = triSize * (0.5 + pt.strength * 0.5);
      const h = s * Math.sqrt(3) / 2;
      _sierpinski(
        dstCtx,
        pt.x, pt.y - h * 0.66,
        pt.x - s / 2, pt.y + h * 0.33,
        pt.x + s / 2, pt.y + h * 0.33,
        level
      );
    });

    dstCtx.restore();
    Canvas.composite();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MODO 3 — Pixel Cluster Fractal
  // Divide la imagen en celdas, calcula el color promedio de cada celda,
  // y reemplaza cada celda con un mini triángulo de Sierpinski en ese color.
  // ══════════════════════════════════════════════════════════════════════════
  function pixelClusterFractal(options = {}) {
    const {
      cellSize = 24,
      level    = 2,
      opacity  = 1,
      blend    = 'source-over',
    } = options;

    const srcCtx = Layers.getActiveCtx();
    const { width, height } = Layers.getSize();
    const imageData = srcCtx.getImageData(0, 0, width, height);
    const data = imageData.data;

    Layers.pushSnapshot('Fractal: Pixel Clusters');

    const newLayer = Layers.addLayer('Fractal pixeles');
    const dstCtx   = newLayer.canvas.getContext('2d');
    dstCtx.clearRect(0, 0, width, height);

    dstCtx.save();
    dstCtx.globalAlpha = opacity;
    dstCtx.globalCompositeOperation = blend;

    for (let cy = 0; cy < height; cy += cellSize) {
      for (let cx = 0; cx < width; cx += cellSize) {
        // Promedio de color en la celda
        let r = 0, g = 0, b = 0, count = 0;
        for (let dy = 0; dy < cellSize && cy + dy < height; dy++) {
          for (let dx = 0; dx < cellSize && cx + dx < width; dx++) {
            const i = ((cy + dy) * width + (cx + dx)) * 4;
            r += data[i]; g += data[i+1]; b += data[i+2];
            count++;
          }
        }
        if (count === 0) continue;
        r = Math.round(r / count);
        g = Math.round(g / count);
        b = Math.round(b / count);

        dstCtx.fillStyle = `rgb(${r},${g},${b})`;

        const triH = cellSize * (Math.sqrt(3) / 2);
        const topX  = cx + cellSize / 2;
        const topY  = cy;

        _sierpinski(
          dstCtx,
          topX, topY,
          cx, cy + triH,
          cx + cellSize, cy + triH,
          level
        );
      }
    }

    dstCtx.restore();
    Canvas.composite();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // MODO 4 — Recursive Tile Fractal
  // Divide el lienzo en cuadrantes recursivamente. En cada hoja dibuja
  // una copia reducida de la imagen con la opacidad acumulada.
  // Produce el efecto de imagen "auto-anidada".
  // ══════════════════════════════════════════════════════════════════════════
  function recursiveTileFractal(options = {}) {
    const {
      depth      = 3,
      fadePerLevel = 0.55,
      blend        = 'source-over',
    } = options;

    const srcCanvas = Layers.getActive().canvas;
    const { width, height } = Layers.getSize();

    Layers.pushSnapshot('Fractal: Tesela recursiva');

    const newLayer = Layers.addLayer('Fractal tesela');
    const dstCtx   = newLayer.canvas.getContext('2d');
    dstCtx.clearRect(0, 0, width, height);

    function tile(x, y, w, h, d, alpha) {
      if (d === 0 || w < 2 || h < 2) return;
      dstCtx.save();
      dstCtx.globalAlpha = alpha;
      dstCtx.globalCompositeOperation = blend;
      dstCtx.drawImage(srcCanvas, x, y, w, h);
      dstCtx.restore();

      // Cuadrantes: top-left, top-right, bottom-left, bottom-right
      const hw = w / 2, hh = h / 2;
      // Dibujamos solo el cuadrante superior-izquierdo para el efecto Sierpinski
      // (igual que el triángulo: dividir en 3 sub-regiones excluyendo el centro)
      tile(x,       y,       hw, hh, d - 1, alpha * fadePerLevel); // TL
      tile(x + hw,  y,       hw, hh, d - 1, alpha * fadePerLevel); // TR
      tile(x,       y + hh,  hw, hh, d - 1, alpha * fadePerLevel); // BL
      // El cuadrante inferior-derecho se omite → efecto Sierpinski de cuadrados
    }

    tile(0, 0, width, height, depth, 1);
    Canvas.composite();
  }

  // ══════════════════════════════════════════════════════════════════════════
  // API del modal — lee los valores del modal y ejecuta el modo seleccionado
  // ══════════════════════════════════════════════════════════════════════════
  function applyFromModal() {
    const mode = document.getElementById('fractal-mode').value;

    switch (mode) {
      case 'stamp':
        sierpinskiStamp({
          level:   parseInt(document.getElementById('f-level').value),
          color:   ColorWheel.getFgColor(),
          opacity: parseInt(document.getElementById('f-opacity').value) / 100,
          blend:   document.getElementById('f-blend').value,
        });
        break;

      case 'edge':
        imageEdgeFractal({
          threshold: parseInt(document.getElementById('f-threshold').value),
          triSize:   parseInt(document.getElementById('f-trisize').value),
          level:     parseInt(document.getElementById('f-level').value),
          color:     document.getElementById('f-useImgColor').checked ? null : ColorWheel.getFgColor(),
          opacity:   parseInt(document.getElementById('f-opacity').value) / 100,
          blend:     document.getElementById('f-blend').value,
          density:   parseFloat(document.getElementById('f-density').value),
        });
        break;

      case 'cluster':
        pixelClusterFractal({
          cellSize: parseInt(document.getElementById('f-cellsize').value),
          level:    parseInt(document.getElementById('f-level').value),
          opacity:  parseInt(document.getElementById('f-opacity').value) / 100,
          blend:    document.getElementById('f-blend').value,
        });
        break;

      case 'tile':
        recursiveTileFractal({
          depth:         parseInt(document.getElementById('f-tiledepth').value),
          fadePerLevel:  parseFloat(document.getElementById('f-tidefade').value),
          blend:         document.getElementById('f-blend').value,
        });
        break;
    }

    UI.closeModal('modal-fractals');
  }

  // Actualiza qué controles secundarios se muestran según el modo
  function onModeChange() {
    const mode = document.getElementById('fractal-mode').value;
    document.getElementById('fopt-edge').classList.toggle('hidden',    mode !== 'edge');
    document.getElementById('fopt-cluster').classList.toggle('hidden', mode !== 'cluster');
    document.getElementById('fopt-tile').classList.toggle('hidden',    mode !== 'tile');
    document.getElementById('fopt-stamp').classList.toggle('hidden',   mode !== 'stamp');
  }

  return { sierpinskiStamp, imageEdgeFractal, pixelClusterFractal, recursiveTileFractal, applyFromModal, onModeChange };
})();