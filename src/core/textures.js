import * as THREE from 'three';

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(canvas, { repeatX = 1, repeatY = 1, srgb = true, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function heightCanvasToNormal(heightCanvas, strength = 2.0) {
  const W = heightCanvas.width;
  const H = heightCanvas.height;
  const src = heightCanvas.getContext('2d').getImageData(0, 0, W, H).data;
  const outCanvas = makeCanvas(W, H);
  const octx = outCanvas.getContext('2d');
  const out = octx.createImageData(W, H);
  const d = out.data;

  const hAt = (x, y) => {
    const xx = (x + W) % W;
    const yy = (y + H) % H;
    return src[(yy * W + xx) * 4] / 255;
  };

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const dx = (hAt(x + 1, y) - hAt(x - 1, y)) * strength;
      const dy = (hAt(x, y + 1) - hAt(x, y - 1)) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen; ny *= invLen; nz *= invLen;
      const idx = (y * W + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  octx.putImageData(out, 0, 0);
  return outCanvas;
}

/**
 * Ultra-realistic weathered European highway asphalt:
 * aggregate stone grain, subtle tar cracks, rubber tire racing lines,
 * crisp white edge lines, dashed lane dividers, and matching roughness + normal maps.
 */
export function createAsphaltTextures() {
  const W = 512, H = 512;
  const col = makeCanvas(W, H);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(W, H);
  const hctx = hgt.getContext('2d');
  const rgh = makeCanvas(W, H);
  const rctx = rgh.getContext('2d');

  // Sun-baked charcoal asphalt base (authentic realistic grey-warm tarmac, never pitch black!)
  ctx.fillStyle = '#383b40';
  ctx.fillRect(0, 0, W, H);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, W, H);
  rctx.fillStyle = '#b4b4b4';
  rctx.fillRect(0, 0, W, H);

  // Subtle tonal patches of resurfacing wear
  for (let i = 0; i < 18; i++) {
    const px = Math.random() * W;
    const py = Math.random() * H;
    const pw = 40 + Math.random() * 110;
    const ph = 80 + Math.random() * 240;
    const v = 50 + Math.floor(Math.random() * 18);
    ctx.fillStyle = `rgba(${v},${v + 1},${v + 3},0.22)`;
    ctx.fillRect(px, py, pw, ph);
  }

  // Dense mineral aggregate speckle (for crisp sunlit specular glint up close)
  for (let i = 0; i < 36000; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const s = Math.random() > 0.8 ? 2 : 1;
    const v = 34 + Math.floor(Math.random() * 52);
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(x, y, s, s);
    const hv = 85 + Math.floor(Math.random() * 90);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, s, s);
    const rv = 135 + Math.floor(Math.random() * 90);
    rctx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rctx.fillRect(x, y, s, s);
  }

  // Subtle rubber tire wear tracks along both lanes
  for (const tx of [108, 174, 338, 404]) {
    const g = ctx.createLinearGradient(tx - 24, 0, tx + 24, 0);
    g.addColorStop(0, 'rgba(20,20,22,0)');
    g.addColorStop(0.5, 'rgba(20,20,22,0.34)');
    g.addColorStop(1, 'rgba(20,20,22,0)');
    ctx.fillStyle = g;
    ctx.fillRect(tx - 24, 0, 48, H);

    // Worn rubber is slightly glossier
    const rg = rctx.createLinearGradient(tx - 22, 0, tx + 22, 0);
    rg.addColorStop(0, 'rgba(90,90,90,0)');
    rg.addColorStop(0.5, 'rgba(95,95,95,0.45)');
    rg.addColorStop(1, 'rgba(90,90,90,0)');
    rctx.fillStyle = rg;
    rctx.fillRect(tx - 22, 0, 44, H);
  }

  // Realistic thin asphalt hairline tar-sealed cracks
  ctx.strokeStyle = 'rgba(22,22,24,0.65)';
  hctx.strokeStyle = '#383838';
  for (let c = 0; c < 6; c++) {
    let cx = Math.random() * W;
    let cy = Math.random() * H;
    ctx.lineWidth = 1.4;
    hctx.lineWidth = 1.6;
    ctx.beginPath();
    hctx.beginPath();
    ctx.moveTo(cx, cy);
    hctx.moveTo(cx, cy);
    for (let s = 0; s < 12; s++) {
      cx += (Math.random() - 0.5) * 18;
      cy += 8 + Math.random() * 14;
      ctx.lineTo(cx, cy);
      hctx.lineTo(cx, cy);
    }
    ctx.stroke();
    hctx.stroke();
  }

  // Crisp red-and-white FIA racing curb shoulder strips along far edges
  const curbW = 14;
  for (let y = 0; y < H; y += 64) {
    const isRed = (y / 64) % 2 === 0;
    ctx.fillStyle = isRed ? '#c9261d' : '#ebebea';
    ctx.fillRect(0, y, curbW, 64);
    ctx.fillRect(W - curbW, y, curbW, 64);
  }

  // Solid crisp white outer lane boundary lines
  ctx.fillStyle = '#e8e8e6';
  ctx.fillRect(24, 0, 9, H);
  ctx.fillRect(W - 33, 0, 9, H);

  // Subtle double yellow/white center highway lines (Mediterranean grand prix road)
  ctx.fillStyle = '#e0b84c';
  ctx.fillRect(W * 0.5 - 8, 0, 4, H);
  ctx.fillRect(W * 0.5 + 4, 0, 4, H);

  // Crisp white dashed lane dividers
  ctx.fillStyle = '#dededd';
  for (let y = 0; y < H; y += 128) {
    ctx.fillRect(W * 0.26 - 3, y + 18, 5, 62);
    ctx.fillRect(W * 0.74 - 3, y + 18, 5, 62);
  }

  const normalCanvas = heightCanvasToNormal(hgt, 2.8);

  return {
    map: finalizeTexture(col, { repeatX: 1, repeatY: 1, srgb: true }),
    roughnessMap: finalizeTexture(rgh, { repeatX: 1, repeatY: 1, srgb: false }),
    normalMap: finalizeTexture(normalCanvas, { repeatX: 1, repeatY: 1, srgb: false }),
  };
}

/**
 * Photorealistic sunlit Mediterranean grass, dry limestone & gravel terrain texture + normal map.
 */
export function createTerrainTextures() {
  const W = 512, H = 512;
  const col = makeCanvas(W, H);
  const ctx = col.getContext('2d');
  const hgt = makeCanvas(W, H);
  const hctx = hgt.getContext('2d');

  // Sun-warmed olive coastal grass base
  ctx.fillStyle = '#53623a';
  ctx.fillRect(0, 0, W, H);
  hctx.fillStyle = '#808080';
  hctx.fillRect(0, 0, W, H);

  for (let i = 0; i < 65; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const r = 18 + Math.random() * 64;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const dry = Math.random() > 0.5;
    g.addColorStop(0, dry ? 'rgba(130,118,74,0.34)' : 'rgba(58,82,42,0.36)');
    g.addColorStop(1, 'rgba(80,92,54,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 24000; i++) {
    const x = Math.random() * W;
    const y = Math.random() * H;
    const v = Math.random();
    if (v > 0.7) ctx.fillStyle = 'rgba(148,136,96,0.45)';
    else if (v > 0.35) ctx.fillStyle = 'rgba(72,96,46,0.48)';
    else ctx.fillStyle = 'rgba(46,60,32,0.52)';
    ctx.fillRect(x, y, 2, 2);
    const hv = 70 + Math.floor(Math.random() * 120);
    hctx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hctx.fillRect(x, y, 2, 2);
  }

  const normalCanvas = heightCanvasToNormal(hgt, 2.2);
  return {
    map: finalizeTexture(col, { repeatX: 34, repeatY: 34, srgb: true }),
    normalMap: finalizeTexture(normalCanvas, { repeatX: 34, repeatY: 34, srgb: false }),
  };
}

/**
 * Realistic sunlit ocean / coastal bay water normal ripple map.
 */
export function createWaterNormalTexture() {
  const W = 256, H = 256;
  const hgt = makeCanvas(W, H);
  const ctx = hgt.getContext('2d');
  const img = ctx.createImageData(W, H);
  const d = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = (x / W) * Math.PI * 2;
      const v = (y / H) * Math.PI * 2;
      const h =
        Math.sin(u * 4 + v * 2) * 0.25 +
        Math.cos(u * 6 - v * 5) * 0.18 +
        Math.sin(u * 12 + v * 9) * 0.10 +
        Math.cos(u * 16 - v * 14) * 0.06;
      const val = Math.max(0, Math.min(255, Math.round((h * 0.5 + 0.5) * 255)));
      const idx = (y * W + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const nCanvas = heightCanvasToNormal(hgt, 3.0);
  return finalizeTexture(nCanvas, { repeatX: 16, repeatY: 16, srgb: false });
}

/**
 * Crisp European motorsport gantry banner: "BACK TO THE RACE"
 */
export function createGantryBannerTexture(text = 'BACK TO THE RACE', sub = 'COASTAL GRAND PRIX', accent = '#e1251b') {
  const W = 1024, H = 192;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, W, H);

  // Subtle checkered racing edge blocks
  for (let r = 0; r < 6; r++) {
    for (let k = 0; k < 2; k++) {
      ctx.fillStyle = (r + k) % 2 === 0 ? '#f4f4f2' : '#14171c';
      ctx.fillRect(k * 32, r * 32, 32, 32);
      ctx.fillRect(W - 64 + k * 32, r * 32, 32, 32);
    }
  }

  // Sharp diagonal red motorsport slash
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(76, 0);
  ctx.lineTo(132, 0);
  ctx.lineTo(100, H);
  ctx.lineTo(64, H);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#f8f9fa';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'italic 800 72px "Barlow Condensed", "Oswald", sans-serif';
  ctx.fillText(text, W * 0.5, H * 0.43);

  ctx.fillStyle = accent;
  ctx.font = '700 26px "Barlow Condensed", sans-serif';
  ctx.fillText(sub, W * 0.5, H * 0.78);

  return finalizeTexture(c, { srgb: true });
}

/**
 * Generates crisp soft radial smoke/dust/spray sprite texture.
 */
export function createSoftParticleTexture() {
  const S = 128;
  const c = makeCanvas(S, S);
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(S / 2, S / 2, 4, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.42, 'rgba(235,235,232,0.42)');
  g.addColorStop(1, 'rgba(220,220,218,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Boost pad chevron asphalt decal texture (amber/white racing chevron strip).
 */
export function createBoostPadTexture() {
  const W = 256, H = 512;
  const c = makeCanvas(W, H);
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, W, H);
  for (let i = 0; i < 4; i++) {
    const y = i * 128 + 20;
    ctx.strokeStyle = i % 2 === 0 ? '#ff9f0a' : '#ffffff';
    ctx.lineWidth = 22;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(30, y + 66);
    ctx.lineTo(W / 2, y);
    ctx.lineTo(W - 30, y + 66);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}
