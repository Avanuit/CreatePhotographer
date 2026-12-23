// ─── Image Filters & Pixel Manipulations ───────────────────────────────────

const Filters = (() => {

  // ── Convolution kernel ────────────────────────────────────────────────────
  function convolve(imageData, kernel, divisor = 1, offset = 0) {
    const { data, width, height } = imageData;
    const output = new Uint8ClampedArray(data.length);
    const kSize  = Math.sqrt(kernel.length);
    const half   = Math.floor(kSize / 2);

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let r = 0, g = 0, b = 0;
        for (let ky = 0; ky < kSize; ky++) {
          for (let kx = 0; kx < kSize; kx++) {
            const px = Utils.clamp(x + kx - half, 0, width  - 1);
            const py = Utils.clamp(y + ky - half, 0, height - 1);
            const idx = (py * width + px) * 4;
            const w   = kernel[ky * kSize + kx];
            r += data[idx]     * w;
            g += data[idx + 1] * w;
            b += data[idx + 2] * w;
          }
        }
        const i = (y * width + x) * 4;
        output[i]     = Utils.clamp(r / divisor + offset, 0, 255);
        output[i + 1] = Utils.clamp(g / divisor + offset, 0, 255);
        output[i + 2] = Utils.clamp(b / divisor + offset, 0, 255);
        output[i + 3] = data[i + 3];
      }
    }
    return new ImageData(output, width, height);
  }

  // ── Gaussian blur approximation (box blur) ────────────────────────────────
  function blur(ctx, intensity = 3) {
    const imgData = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    const r = Math.max(1, Math.round(intensity));
    const size = r * 2 + 1;
    const kernel = new Array(size * size).fill(1);
    const result = convolve(imgData, kernel, size * size);
    ctx.putImageData(result, 0, 0);
  }

  // ── Sharpen ───────────────────────────────────────────────────────────────
  function sharpen(ctx) {
    const imgData = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    const kernel = [0, -1, 0, -1, 5, -1, 0, -1, 0];
    ctx.putImageData(convolve(imgData, kernel), 0, 0);
  }

  // ── Emboss ────────────────────────────────────────────────────────────────
  function emboss(ctx) {
    const imgData = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    const kernel = [-2, -1, 0, -1, 1, 1, 0, 1, 2];
    ctx.putImageData(convolve(imgData, kernel, 1, 128), 0, 0);
  }

  // ── Edge detection (Laplacian) ────────────────────────────────────────────
  function edgeDetect(ctx) {
    const imgData = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
    const kernel = [0, 1, 0, 1, -4, 1, 0, 1, 0];
    ctx.putImageData(convolve(imgData, kernel, 1, 128), 0, 0);
  }

  // ── Grayscale ─────────────────────────────────────────────────────────────
  function grayscale(ctx) {
    const { width, height } = ctx.canvas;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      data[i] = data[i + 1] = data[i + 2] = lum;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // ── Invert ────────────────────────────────────────────────────────────────
  function invert(ctx) {
    const { width, height } = ctx.canvas;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      data[i]   = 255 - data[i];
      data[i+1] = 255 - data[i+1];
      data[i+2] = 255 - data[i+2];
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // ── Brightness & Contrast ─────────────────────────────────────────────────
  function brightnessContrast(ctx, brightness = 0, contrast = 0) {
    const { width, height } = ctx.canvas;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    const factor = (259 * (contrast + 255)) / (255 * (259 - contrast));
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        let v = data[i + c] + brightness;
        v = factor * (v - 128) + 128;
        data[i + c] = Utils.clamp(Math.round(v), 0, 255);
      }
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // ── Hue / Saturation / Lightness ──────────────────────────────────────────
  function hueSaturation(ctx, hueDelta = 0, satDelta = 0, litDelta = 0) {
    const { width, height } = ctx.canvas;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const { h, s, l } = Utils.rgbToHsl(data[i], data[i+1], data[i+2]);
      const nh = (h + hueDelta + 360) % 360;
      const ns = Utils.clamp(s + satDelta, 0, 100);
      const nl = Utils.clamp(l + litDelta, 0, 100);
      const { r, g, b } = Utils.hslToRgb(nh, ns, nl);
      data[i] = r; data[i+1] = g; data[i+2] = b;
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // ── Pixelate ──────────────────────────────────────────────────────────────
  function pixelate(ctx, blockSize = 10) {
    const { width, height } = ctx.canvas;
    const bs = Math.max(2, blockSize);
    for (let y = 0; y < height; y += bs) {
      for (let x = 0; x < width; x += bs) {
        const d = ctx.getImageData(x, y, 1, 1).data;
        ctx.fillStyle = `rgba(${d[0]},${d[1]},${d[2]},${d[3]/255})`;
        ctx.fillRect(x, y, bs, bs);
      }
    }
  }

  // ── Add noise ─────────────────────────────────────────────────────────────
  function noise(ctx, intensity = 30) {
    const { width, height } = ctx.canvas;
    const imgData = ctx.getImageData(0, 0, width, height);
    const data = imgData.data;
    for (let i = 0; i < data.length; i += 4) {
      const n = (Math.random() - 0.5) * intensity * 2;
      data[i]   = Utils.clamp(data[i]   + n, 0, 255);
      data[i+1] = Utils.clamp(data[i+1] + n, 0, 255);
      data[i+2] = Utils.clamp(data[i+2] + n, 0, 255);
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // ── Vignette ──────────────────────────────────────────────────────────────
  function vignette(ctx, strength = 0.6) {
    const { width, height } = ctx.canvas;
    const cx = width / 2, cy = height / 2;
    const maxR = Math.sqrt(cx * cx + cy * cy);
    const grad = ctx.createRadialGradient(cx, cy, maxR * 0.3, cx, cy, maxR);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${strength})`);
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  // ── Flip horizontal ───────────────────────────────────────────────────────
  function flipH(ctx) {
    const { width, height } = ctx.canvas;
    ctx.save();
    ctx.translate(width, 0);
    ctx.scale(-1, 1);
    const tmp = document.createElement('canvas');
    tmp.width = width; tmp.height = height;
    tmp.getContext('2d').drawImage(ctx.canvas, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(tmp, 0, 0);
    ctx.restore();
  }

  // ── Flip vertical ─────────────────────────────────────────────────────────
  function flipV(ctx) {
    const { width, height } = ctx.canvas;
    const tmp = document.createElement('canvas');
    tmp.width = width; tmp.height = height;
    const tCtx = tmp.getContext('2d');
    tCtx.translate(0, height);
    tCtx.scale(1, -1);
    tCtx.drawImage(ctx.canvas, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(tmp, 0, 0);
  }

  return { blur, sharpen, emboss, edgeDetect, grayscale, invert, brightnessContrast, hueSaturation, pixelate, noise, vignette, flipH, flipV };
})();
