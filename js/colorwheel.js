// ─── Color Wheel & Color Management ───────────────────────────────────────

const ColorWheel = (() => {

  let fgColor = '#000000';
  let bgColor = '#ffffff';

  const wheelCanvas = document.getElementById('color-wheel');
  const wheelCtx    = wheelCanvas.getContext('2d');
  const W = wheelCanvas.width, H = wheelCanvas.height;
  const CX = W / 2, CY = H / 2, R = W / 2 - 4;

  // ── Draw the HSL wheel ────────────────────────────────────────────────────
  function drawWheel() {
    wheelCtx.clearRect(0, 0, W, H);

    // Hue ring
    for (let angle = 0; angle < 360; angle++) {
      const rad = (angle - 90) * Math.PI / 180;
      const x1  = CX + (R - 16) * Math.cos(rad);
      const y1  = CY + (R - 16) * Math.sin(rad);
      const x2  = CX + R * Math.cos(rad);
      const y2  = CY + R * Math.sin(rad);
      wheelCtx.beginPath();
      wheelCtx.moveTo(x1, y1); wheelCtx.lineTo(x2, y2);
      wheelCtx.strokeStyle = `hsl(${angle},100%,50%)`;
      wheelCtx.lineWidth = 18;
      wheelCtx.stroke();
    }

    // SL triangle inside
    const inR   = R - 22;
    const h     = parseInt(document.getElementById('hue-slider').value);
    const tW    = inR * Math.sqrt(3);
    const tH    = inR * 1.5;
    wheelCtx.save();
    wheelCtx.translate(CX, CY);
    wheelCtx.rotate((h - 90) * Math.PI / 180);

    // Gradient: white → hue → black
    const gH = wheelCtx.createLinearGradient(-tW/2, -inR/2, tW/2, -inR/2);
    gH.addColorStop(0, '#fff');
    gH.addColorStop(1, `hsl(${h},100%,50%)`);
    const gV = wheelCtx.createLinearGradient(0, -inR, 0, inR/2);
    gV.addColorStop(0, 'rgba(0,0,0,0)');
    gV.addColorStop(1, '#000');

    wheelCtx.beginPath();
    wheelCtx.moveTo(0, -inR);
    wheelCtx.lineTo(-tW/2, inR/2);
    wheelCtx.lineTo(tW/2, inR/2);
    wheelCtx.closePath();
    wheelCtx.fillStyle = gH; wheelCtx.fill();
    wheelCtx.fillStyle = gV; wheelCtx.fill();
    wheelCtx.restore();

    // Current color indicator on ring
    const rad = (h - 90) * Math.PI / 180;
    const ix = CX + (R - 8) * Math.cos(rad);
    const iy = CY + (R - 8) * Math.sin(rad);
    wheelCtx.beginPath();
    wheelCtx.arc(ix, iy, 6, 0, Math.PI * 2);
    wheelCtx.strokeStyle = '#fff';
    wheelCtx.lineWidth = 2;
    wheelCtx.stroke();
  }

  // ── Wheel click → pick hue or S/L ─────────────────────────────────────────
  function onWheelClick(e) {
    const rect = wheelCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left - CX;
    const my = e.clientY - rect.top  - CY;
    const dist = Math.sqrt(mx*mx + my*my);

    if (dist >= R - 20 && dist <= R + 2) {
      // Clicked hue ring
      let angle = Math.atan2(my, mx) * 180 / Math.PI + 90;
      if (angle < 0) angle += 360;
      document.getElementById('hue-slider').value = Math.round(angle);
      syncFromSliders();
    } else if (dist < R - 20) {
      // Sample color from triangle
      const px = Math.round(e.offsetX), py = Math.round(e.offsetY);
      const d  = wheelCtx.getImageData(px, py, 1, 1).data;
      if (d[3] > 10) {
        const hex = Utils.rgbToHex(d[0], d[1], d[2]);
        setFgHex(hex);
      }
    }
    drawWheel();
  }

  // ── Sync sliders → color ──────────────────────────────────────────────────
  function syncFromSliders() {
    const h = parseInt(document.getElementById('hue-slider').value);
    const s = parseInt(document.getElementById('sat-slider').value);
    const l = parseInt(document.getElementById('lit-slider').value);
    const a = parseInt(document.getElementById('alpha-slider').value) / 100;
    const { r, g, b } = Utils.hslToRgb(h, s, l);
    fgColor = Utils.colorToCss(r, g, b, a);
    document.getElementById('hex-input').value = Utils.rgbToHex(r, g, b);
    document.getElementById('fg-color-swatch').style.background = fgColor;
    UI.updateStatus();
    drawWheel();
  }

  // ── Hex input ─────────────────────────────────────────────────────────────
  function syncFromHex() {
    const hex = document.getElementById('hex-input').value.replace('#', '');
    if (hex.length !== 6) return;
    setFgHex(hex);
  }

  function setFgHex(hex) {
    fgColor = '#' + hex;
    document.getElementById('hex-input').value = hex;
    document.getElementById('fg-color-swatch').style.background = fgColor;
    const { r, g, b } = Utils.hexToRgb(hex);
    const { h, s, l } = Utils.rgbToHsl(r, g, b);
    document.getElementById('hue-slider').value = h;
    document.getElementById('sat-slider').value = s;
    document.getElementById('lit-slider').value = l;
    UI.updateStatus();
    drawWheel();
  }

  function getFgColor() { return fgColor; }
  function getBgColor() { return bgColor; }

  function swapColors() {
    [fgColor, bgColor] = [bgColor, fgColor];
    document.getElementById('fg-color-swatch').style.background = fgColor;
    document.getElementById('bg-color-swatch').style.background = bgColor;
    const hex = fgColor.replace('#', '');
    if (fgColor.startsWith('#') && hex.length === 6) {
      document.getElementById('hex-input').value = hex;
      const { r, g, b } = Utils.hexToRgb(hex);
      const { h, s, l } = Utils.rgbToHsl(r, g, b);
      document.getElementById('hue-slider').value = h;
      document.getElementById('sat-slider').value = s;
      document.getElementById('lit-slider').value = l;
    }
    drawWheel();
  }

  function resetColors() {
    fgColor = '#000000';
    bgColor = '#ffffff';
    setFgHex('000000');
    document.getElementById('bg-color-swatch').style.background = bgColor;
  }

  function setBgHex(hex) {
    bgColor = '#' + hex.replace('#', '');
    document.getElementById('bg-color-swatch').style.background = bgColor;
  }

  // ── FG swatch click → color picker fallback ───────────────────────────────
  function openNativePicker(isBg) {
    const input = document.createElement('input');
    input.type = 'color';
    input.value = isBg ? bgColor : fgColor;
    input.addEventListener('input', () => {
      if (isBg) {
        bgColor = input.value;
        document.getElementById('bg-color-swatch').style.background = bgColor;
      } else {
        setFgHex(input.value.replace('#', ''));
      }
    });
    input.click();
  }

  function init() {
    drawWheel();

    wheelCanvas.addEventListener('click',       onWheelClick);
    wheelCanvas.addEventListener('mousemove',   e => { if (e.buttons === 1) onWheelClick(e); });

    document.getElementById('hue-slider').addEventListener('input', syncFromSliders);
    document.getElementById('sat-slider').addEventListener('input', syncFromSliders);
    document.getElementById('lit-slider').addEventListener('input', syncFromSliders);
    document.getElementById('alpha-slider').addEventListener('input', syncFromSliders);
    document.getElementById('hex-input').addEventListener('input',  syncFromHex);
    document.getElementById('fg-color-swatch').addEventListener('click', () => openNativePicker(false));
    document.getElementById('bg-color-swatch').addEventListener('click',  () => openNativePicker(true));
    document.getElementById('swap-colors').addEventListener('click',    swapColors);
    document.getElementById('default-colors').addEventListener('click', resetColors);

    syncFromSliders();
  }

  return { init, drawWheel, getFgColor, getBgColor, setFgHex, setBgHex, swapColors, resetColors };
})();
