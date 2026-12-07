import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FXAAPass } from 'three/addons/postprocessing/FXAAPass.js';

/**
 * Prima passata, in HDR lineare: legge colore e profondità della scena e fa insieme
 * - la sfocatura dello sfondo (solo oltre il fuoco, cioè dietro Spool), se `uDof` è acceso;
 * - il color grading: ombre verso il freddo, luci verso il caldo;
 * - la vignettatura, calda e scura.
 * Un campione pesa quanto è sfocato lui stesso: così il primo piano nitido non sbava sullo sfondo.
 */
const SceneShader = {
  uniforms: {
    tColor: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uNear: { value: 0.1 },
    uFar: { value: 700 },
    uFocus: { value: 10 },
    uDof: { value: 1 },
    uAspect: { value: 16 / 9 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform float uNear;
    uniform float uFar;
    uniform float uFocus;
    uniform float uDof;
    uniform float uAspect;
    varying vec2 vUv;

    const int TAPS = 16;
    const float MAX_RADIUS = 0.006; // in frazione della larghezza dello schermo

    float distanceAt(vec2 uv) {
      return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar);
    }

    // Quanto è sfocato un punto. Le prossime piattaforme devono restare nitide: si sfoca solo lo sfondo
    // lontano (da 40 unità oltre Spool, pieno a 160: finestra, parete, fondo del tavolo).
    float blurAt(float d) {
      return smoothstep(uFocus + 40.0, uFocus + 160.0, d);
    }

    void main() {
      vec3 color = texture2D(tColor, vUv).rgb;

      if (uDof > 0.5) {
        float coc = blurAt(distanceAt(vUv));
        if (coc > 0.01) {
          vec3 sum = color * coc;
          float weight = coc;
          float golden = 2.39996;
          for (int i = 1; i < TAPS; i++) {
            float r = sqrt(float(i) / float(TAPS)) * MAX_RADIUS * coc;
            float a = float(i) * golden;
            vec2 uv = vUv + vec2(cos(a), sin(a) * uAspect) * r;
            float w = blurAt(distanceAt(uv));
            sum += texture2D(tColor, uv).rgb * w;
            weight += w;
          }
          color = sum / weight;
        }
      }

      // Grading: luminanza in lineare, ombre bluastre e luci dorate, poco di più di saturazione.
      float lum = dot(color, vec3(0.2126, 0.7152, 0.0722));
      float shade = 1.0 - smoothstep(0.0, 0.35, lum);
      color *= mix(vec3(1.04, 1.0, 0.94), vec3(0.94, 0.97, 1.06), shade);
      color = mix(vec3(lum), color, 1.12);

      // Vignettatura ovale, verso un marrone caldo.
      vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
      float v = smoothstep(0.45, 1.15, length(p));
      color *= mix(vec3(1.0), vec3(0.42, 0.3, 0.24), v);

      gl_FragColor = vec4(max(color, 0.0), 1.0);
    }
  `,
};

/**
 * Post-processing della scena: sfocatura dello sfondo (disattivabile, è la parte cara), grading,
 * vignettatura e bloom sulle cose che brillano (finestra, ditale d'oro, riflessi dei metalli). La soglia
 * del bloom sta sopra il bianco: il tavolo al sole non deve brillare, la finestra sì.
 */
export class PostFx {
  private readonly sceneTarget: THREE.WebGLRenderTarget;
  private readonly composer: EffectComposer;
  private readonly scenePass: ShaderPass;
  private readonly bloom: UnrealBloomPass;

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    // Niente MSAA qui: su una GPU integrata (Intel UHD 630) l'MSAA 4× su un target half-float costava
    // da solo il 40% degli fps. L'antialiasing lo fa FXAA in fondo, con una passata sola.
    this.sceneTarget = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      depthTexture: new THREE.DepthTexture(size.x, size.y),
    });
    this.composer = new EffectComposer(renderer);
    // textureID inesistente: la passata legge la scena dai suoi uniform, non dal buffer del composer.
    this.scenePass = new ShaderPass(SceneShader, 'nessuno');
    this.scenePass.uniforms.tColor!.value = this.sceneTarget.texture;
    this.scenePass.uniforms.tDepth!.value = this.sceneTarget.depthTexture;
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x, size.y), 0.22, 0.4, 1.25);
    this.composer.addPass(this.scenePass);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.composer.addPass(new FXAAPass()); // in sRGB, dopo il tone mapping: è lì che FXAA si aspetta i colori
    this.setSize(innerWidth, innerHeight);
  }

  get depthOfField(): boolean {
    return this.scenePass.uniforms.uDof!.value > 0.5;
  }

  set depthOfField(on: boolean) {
    this.scenePass.uniforms.uDof!.value = on ? 1 : 0;
  }

  setSize(width: number, height: number): void {
    const ratio = this.renderer.getPixelRatio();
    this.sceneTarget.setSize(Math.floor(width * ratio), Math.floor(height * ratio));
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.scenePass.uniforms.uAspect!.value = width / height;
  }

  /** Disegna la scena; `focus` è la distanza dalla camera che resta a fuoco (Spool). */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, focus: number): void {
    const u = this.scenePass.uniforms;
    u.uNear!.value = camera.near;
    u.uFar!.value = camera.far;
    u.uFocus!.value = focus;
    this.renderer.setRenderTarget(this.sceneTarget);
    this.renderer.render(scene, camera);
    this.composer.render();
  }
}
