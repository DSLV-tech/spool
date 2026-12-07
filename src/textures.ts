import * as THREE from 'three';

/** Texture disegnate su canvas al caricamento: nessuna immagine da scaricare per il primo livello. */
const cache = new Map<string, THREE.CanvasTexture>();

function make(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D non disponibile');
  draw(g);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  cache.set(key, tex);
  return tex;
}

function shade(hex: string, amount: number): string {
  const c = new THREE.Color(hex);
  c.offsetHSL(0, 0, amount);
  return `#${c.getHexString()}`;
}

/** Filo avvolto: righe sottili leggermente inclinate. */
export function threadTexture(color: string): THREE.CanvasTexture {
  return make(`filo-${color}`, 64, 256, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 64, 256);
    for (let y = 0; y < 256; y += 4) {
      g.strokeStyle = y % 8 === 0 ? shade(color, -0.08) : shade(color, 0.06);
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(64, y + 2);
      g.stroke();
    }
  });
}

export function woodTexture(): THREE.CanvasTexture {
  return make('legno', 512, 512, (g) => {
    g.fillStyle = '#b07a48';
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * 512;
      g.strokeStyle = Math.random() < 0.5 ? 'rgba(90,50,20,0.18)' : 'rgba(255,220,170,0.12)';
      g.lineWidth = 1 + Math.random() * 3;
      g.beginPath();
      g.moveTo(0, y);
      for (let x = 0; x <= 512; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 4);
      g.stroke();
    }
  });
}

/** Trama di stoffa: ordito e trama incrociati. */
export function fabricTexture(color: string): THREE.CanvasTexture {
  return make(`stoffa-${color}`, 128, 128, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 128, 128);
    g.globalAlpha = 0.25;
    for (let i = 0; i < 128; i += 4) {
      g.fillStyle = shade(color, -0.1);
      g.fillRect(i, 0, 2, 128);
      g.fillStyle = shade(color, 0.08);
      g.fillRect(0, i, 128, 2);
    }
  });
}

/** Metro da sarta: giallo con tacche e numeri ogni 10. */
export function rulerTexture(): THREE.CanvasTexture {
  return make('metro', 1024, 128, (g) => {
    g.fillStyle = '#f2d24b';
    g.fillRect(0, 0, 1024, 128);
    g.fillStyle = '#2b2118';
    for (let i = 0; i <= 100; i++) {
      const x = (i / 100) * 1024;
      const h = i % 10 === 0 ? 56 : i % 5 === 0 ? 38 : 22;
      g.fillRect(x, 0, 3, h);
      g.fillRect(x, 128 - h, 3, h);
    }
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'center';
    for (let i = 10; i < 100; i += 10) g.fillText(String(i), (i / 100) * 1024, 76);
  });
}

/** Faccia superiore di un bottone: bordo rialzato e quattro fori. */
export function buttonTexture(color: string): THREE.CanvasTexture {
  return make(`bottone-${color}`, 256, 256, (g) => {
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 256);
    g.strokeStyle = shade(color, -0.12);
    g.lineWidth = 18;
    g.beginPath();
    g.arc(128, 128, 104, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = shade(color, -0.3);
    for (const [x, y] of [[100, 100], [156, 100], [100, 156], [156, 156]] as const) {
      g.beginPath();
      g.arc(x, y, 15, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Superficie a fossette di un ditale. */
export function thimbleTexture(): THREE.CanvasTexture {
  return make('ditale', 256, 256, (g) => {
    g.fillStyle = '#b9bcc2';
    g.fillRect(0, 0, 256, 256);
    for (let y = 8; y < 256; y += 16) {
      for (let x = (y / 16) % 2 ? 16 : 8; x < 256; x += 16) {
        g.fillStyle = 'rgba(60,60,70,0.35)';
        g.beginPath();
        g.arc(x, y, 4.5, 0, Math.PI * 2);
        g.fill();
      }
    }
  });
}

/**
 * Finestra a sei vetri vista in controluce: cielo chiarissimo che scende verso l'arancio, chiome sfocate in
 * basso e montanti scuri. Il materiale la porta oltre il bianco, quindi qui i toni restano medi.
 */
export function windowTexture(): THREE.CanvasTexture {
  return make('finestra', 512, 288, (g) => {
    const grad = g.createLinearGradient(0, 0, 0, 288);
    grad.addColorStop(0, '#fff6e0');
    grad.addColorStop(0.55, '#ffdca8');
    grad.addColorStop(1, '#f2a35e');
    g.fillStyle = grad;
    g.fillRect(0, 0, 512, 288);
    // Chiome lontane, sfocate dalla luce.
    g.filter = 'blur(10px)';
    g.fillStyle = 'rgba(214,150,90,0.55)';
    for (const [x, y, r] of [[70, 230, 70], [180, 250, 60], [330, 240, 80], [450, 225, 65]] as const) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.filter = 'none';
    // Telaio e montanti: tre colonne, due file.
    g.fillStyle = '#4a2c1a';
    g.fillRect(0, 0, 512, 16);
    g.fillRect(0, 272, 512, 16);
    g.fillRect(0, 0, 16, 288);
    g.fillRect(496, 0, 16, 288);
    g.fillRect(166, 0, 10, 288);
    g.fillRect(336, 0, 10, 288);
    g.fillRect(0, 140, 512, 9);
  });
}

/** Alone morbido: un disco luminoso che sfuma ai bordi, da sommare alla scena. */
export function glowTexture(): THREE.CanvasTexture {
  return make('alone', 128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.18)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

/** Spugna gialla: pori scuri sparsi. */
export function spongeTexture(): THREE.CanvasTexture {
  return make('spugna', 256, 256, (g) => {
    g.fillStyle = '#f2c94c';
    g.fillRect(0, 0, 256, 256);
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 260; i++) {
      const r = 2 + rand() * 6;
      g.fillStyle = rand() < 0.5 ? '#d9a62e' : '#c4902a';
      g.beginPath();
      g.ellipse(rand() * 256, rand() * 256, r, r * (0.6 + rand() * 0.5), rand() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
  });
}

/** Vimini intrecciato del cesto: fasce alternate in orizzontale e verticale. */
export function wickerTexture(): THREE.CanvasTexture {
  return make('vimini', 128, 128, (g) => {
    g.fillStyle = '#8a5a2b';
    g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) {
      for (let x = 0; x < 128; x += 16) {
        const across = ((x + y) / 16) % 2 === 0;
        const grad = across ? g.createLinearGradient(0, y, 0, y + 16) : g.createLinearGradient(x, 0, x + 16, 0);
        grad.addColorStop(0, '#9c6a35');
        grad.addColorStop(0.5, '#d9a86a');
        grad.addColorStop(1, '#9c6a35');
        g.fillStyle = grad;
        g.fillRect(x + 1, y + 1, 14, 14);
      }
    }
  });
}

/** Sbuffo di vapore: un disco bianco sfumato. */
export function puffTexture(): THREE.CanvasTexture {
  const tex = make('vapore', 64, 64, (g) => {
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.5, 'rgba(255,255,255,0.45)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
  });
  return tex;
}
