// Draws the figure: materials, light, camera and controls. Geometry comes from body.js.
import * as THREE from './lib/three.module.min.js';
import { reshape } from './likeness.js';
import { readPack, openBody, openProxy, fit, measure, relax, attach, attachWeights, normals, growUnder, underFaces, joint, plainNeck } from './body.js';
import { hang } from './hair.js';
import { mapOnto, sleeveLine, neckLine } from './fit.js';
import { openGarment, refined, surface, groups, settle, hemDistance, covered } from './cloth.js';
import { SHAPES, tile } from './garments.js';
import { plan, tailor, axesOf, sizable, sizeKey, around, spare } from './sizes.js';

const BRIM = [7.76, 0.02]; // height of a hat's brim across the head, back to front
const lin = hex => new THREE.Color(hex);

const UNDER = `
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
`;

function patch(mat, { uniforms = {}, vertex = '', head = '', map = '', rough = '', normal = '', end = '' }) {
  mat.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBase;attribute float aCut,aHide;varying vec3 vBase;varying float vCut,vHide;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBase=aBase;vCut=aCut;vHide=aHide;' + vertex);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBase;varying float vCut,vHide;' + UNDER + head)
      .replace('#include <map_fragment>', '#include <map_fragment>\n' + map)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + rough)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + normal)
      .replace('#include <opaque_fragment>', end + '\n#include <opaque_fragment>');
  };
  const key = map + end; mat.customProgramCacheKey = () => key; return mat;
}

// One render vertex per (position, texture) pair, so seams keep smooth shading.
function layout(faces, fuv, uv) {
  const map = new Map(), vi = [], ti = [], ix = [];
  const id = (v, t) => { const k = v * 65536 + t; let i = map.get(k); if (i === undefined) { i = vi.length; map.set(k, i); vi.push(v); ti.push(t); } return i; };
  for (let f = 0; f < faces.length; f += 4) {
    const q = [0, 1, 2, 3].map(k => id(faces[f + k], fuv ? fuv[f + k] : 0));
    ix.push(q[0], q[1], q[2]); if (faces[f + 3] !== faces[f]) ix.push(q[0], q[2], q[3]);
  }
  const g = new THREE.BufferGeometry(), n = vi.length;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  if (uv) { const u = new Float32Array(n * 2); ti.forEach((t, i) => { u[i * 2] = uv[t * 2]; u[i * 2 + 1] = uv[t * 2 + 1]; }); g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); }
  g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(ix, 1) : new THREE.Uint16BufferAttribute(ix, 1));
  g.userData.vi = vi; g.userData.ti = ti; return g;
}
function pour(g, pos, nor) {
  const p = g.attributes.position.array, n = g.attributes.normal.array;
  g.userData.vi.forEach((v, i) => { for (let k = 0; k < 3; k++) { p[i * 3 + k] = pos[v * 3 + k]; n[i * 3 + k] = nor[v * 3 + k]; } });
  g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true; g.computeBoundingSphere();
}
function setBase(g, base, cut) {
  g.setAttribute('aHide', new THREE.BufferAttribute(new Float32Array(g.userData.vi.length), 1));
  g.setAttribute('aCut', new THREE.BufferAttribute(Float32Array.from(g.userData.vi, v => cut[v]), 1));
  const a = new Float32Array(g.userData.vi.length * 3);
  g.userData.vi.forEach((v, i) => { for (let k = 0; k < 3; k++) a[i * 3 + k] = base[v * 3 + k]; });
  g.setAttribute('aBase', new THREE.BufferAttribute(a, 3));
}

export async function createFigure(canvas, { base = 'data/', onProgress = () => {}, front = -0.35 } = {}) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.NeutralToneMapping; R.toneMappingExposure = 0.92;
  R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30), man = new THREE.Group(); scene.add(man);

  // soft studio: big light panels all around, one key light for shape and shadow
  { const e = new THREE.Scene(), box = (c, i, x, y, z, w, h) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: 2 })); m.position.set(x, y, z); m.lookAt(0, 0, 0); e.add(m); };
    e.background = new THREE.Color(0x4a4a4e);
    box(0xfffaf4, 5, -5, 3, 5, 5, 6); box(0xeaf1ff, 2.2, 6, 1, 3, 4, 6); box(0xffffff, 4, 0, 7, 0, 7, 7); box(0xfff8f0, 3.2, 5, 3, -5, 3, 6); box(0xe6efff, 3, -5, 2, -5, 3, 6); box(0xcbb9a8, .6, 0, -6, 0, 12, 12);
    const p = new THREE.PMREMGenerator(R); scene.environment = p.fromScene(e, 0.05).texture; scene.environmentIntensity = 0.62; p.dispose(); }
  const key = new THREE.DirectionalLight(0xfff8f1, 2.1); key.position.set(-2.2, 3.6, 3.4); key.target.position.set(0, 0.95, 0);
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 6; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012;
  Object.assign(key.shadow.camera, { left: -1.1, right: 1.1, top: 1.3, bottom: -1.3, near: 1, far: 9 }); scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0xdfe8ff, 0.9); rim.position.set(2.5, 2.6, -3); scene.add(rim);
  const keyView = { value: new THREE.Vector3() };

  let ground;
  { // contact shadow under the feet
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    g.addColorStop(0, 'rgba(0,0,0,.5)'); g.addColorStop(.45, 'rgba(0,0,0,.22)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.6), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.position.set(0, 0.002, 0.03); scene.add(m); ground = m; }

  const get = async f => { const r = await fetch(base + f); if (!r.ok) throw new Error('Could not load ' + f); return r; };
  const texCache = {}, tex = (f, srgb = true) => texCache[f] ??= new THREE.TextureLoader().loadAsync(base + f).then(t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = Math.min(8, R.capabilities.getMaxAnisotropy()); return t; }).catch(e => { delete texCache[f]; throw e; });
  const body = await get('body.json');
  const total = 2794338; let gotBytes = 0;
  const counted = new Response(body.body.pipeThrough(new TransformStream({ transform(c, k) { gotBytes += c.length; onProgress(Math.min(0.95, gotBytes / total)); k.enqueue(c); } })));
  const B = openBody(await readPack(counted));
  const pxs = {}, proxy = f => pxs[f] ??= get(f + '.json').then(readPack).then(openProxy).then(p => attachWeights(B, p)).catch(e => { delete pxs[f]; throw e; });

  /* materials */
  const su = { tone: { value: lin('#c68e6c') }, meanTex: { value: lin('#d9a88b') }, amount: { value: 1 }, scalp: { value: await tex('scalp.webp', false) }, hairCol: { value: lin('#2a1a12') }, hairAmt: { value: 0.8 }, keyView, undies: { value: new THREE.Vector2(1, 1) }, faceOn: { value: 0 }, faceMap: { value: null }, faceBox: { value: new THREE.Vector4(0, 0, 1, 1) }, faceTint: { value: lin('#ffffff') } };
  const skin = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.52, specularIntensity: 0.55, sheen: 0.25, sheenRoughness: 0.45, sheenColor: lin('#ffb9a0'), bumpScale: 1.2 }), {
    uniforms: su, head: 'uniform vec3 tone,meanTex,hairCol,keyView;uniform float amount,hairAmt;uniform vec2 undies;uniform sampler2D scalp,faceMap;uniform float faceOn;uniform vec4 faceBox;uniform vec3 faceTint;float gCloth;',
    map: `if(vHide>.018) discard; float worn=vBase.y>1.0+.05*vBase.z?undies.x:max(undies.y,float(vBase.y>.1||(abs(vBase.x)<.5&&vBase.y>-1.))); gCloth=vCut; if(worn>.5&&gCloth>.12) discard;
      vec3 ratio=clamp(diffuseColor.rgb/meanTex,0.,2.4); ratio=mix(vec3(dot(ratio,vec3(.3,.5,.2))),ratio,.72);
      diffuseColor.rgb=tone*mix(vec3(1.),ratio,amount*(faceOn>.5&&vBase.y>5.6?.45:1.)*mix(.5,1.,smoothstep(-6.5,-7.4,vBase.y)+smoothstep(-2.,1.,vBase.y)));
      if(worn>.5&&(undies.y>.5||vBase.y>1.)) diffuseColor.rgb*=mix(1.,.62,smoothstep(-.13,.02,gCloth));
      if(faceOn>.5){ vec2 q=(vMapUv-faceBox.xy)/faceBox.zw; if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&vBase.y>5.8){ vec4 e=texture2D(faceMap,q); diffuseColor.rgb=mix(diffuseColor.rgb,e.rgb*faceTint,e.a); } }
      float sc=texture2D(scalp,vMapUv).r*smoothstep(6.6,7.1,vBase.y); diffuseColor.rgb=mix(diffuseColor.rgb,hairCol*.8,smoothstep(.04,.5,sc)*hairAmt);`,
    rough: `float pore=vnoise(vMapUv*1500.)*.5+vnoise(vMapUv*620.)*.5; roughnessFactor*=mix(.82,1.16,pore); if(vBase.y>6.4) roughnessFactor*=.93;`,
    normal: `normal=normalize(normal+(vec3(vnoise(vMapUv*1300.),vnoise(vMapUv*1300.+37.),.5)-.5)*.1);`,
    // light bleeding softly past the shadow edge, reddened, as it does in real skin
    end: `float nl=dot(normal,keyView); float wrap=clamp((nl+.45)/1.45,0.,1.)-clamp(nl,0.,1.); outgoingLight+=diffuseColor.rgb*vec3(.44,.24,.18)*wrap*.5;
      outgoingLight+=diffuseColor.rgb*vec3(.5,.2,.12)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.)*.35;`,
  });
  const cu = { top: { value: lin('#dcdad6') }, low: { value: lin('#3b3d44') } };
  const cloth = patch(new THREE.MeshPhysicalMaterial({ roughness: 0.86, sheen: 0.6, sheenRoughness: 0.5, sheenColor: lin('#8c8c90'), side: 2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), {
    uniforms: { ...cu, undies: su.undies }, head: 'uniform vec3 top,low;uniform vec2 undies;',
    map: `float d=vCut; if(d<0.||vHide>.02) discard; bool isTop=vBase.y>1.0+.05*vBase.z; if((isTop?undies.x:undies.y)<.5) discard; diffuseColor.rgb=isTop?top:low;
      float seam=abs(vBase.y-1.0-.05*vBase.z); diffuseColor.rgb*=1.-.4*smoothstep(.05,.0,seam);
      diffuseColor.rgb*=1.-.16*smoothstep(.014,.0,abs(d-.11)); diffuseColor.rgb*=mix(.8,1.,smoothstep(0.,.025,d)); diffuseColor.rgb*=mix(.93,1.03,vnoise(vBase.xy*vec2(90.,24.)));`,
    normal: `if(!gl_FrontFacing) normal=-normal; {float r=sin(vBase.x*150.+vBase.z*150.); normal=normalize(normal+vec3(r*.035,0.,0.));}`,
  });
  const eyeMat = new THREE.MeshPhysicalMaterial({ roughness: 0.45, envMapIntensity: 0.8, alphaTest: 0.5 });
  const iu = { iris: { value: lin('#3a2a20') }, irisOn: { value: 0 } };
  eyeMat.onBeforeCompile = s => { Object.assign(s.uniforms, iu); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 iris;uniform float irisOn;')
    .replace('#include <map_fragment>', '#include <map_fragment>\nif(irisOn>.5){ float r=diffuseColor.r,k=smoothstep(.55,.8,(r-diffuseColor.b)/max(r,.004)); float L=clamp(r/.1,0.,2.); diffuseColor.rgb=mix(diffuseColor.rgb,iris*mix(.35,1.,L*.6),k); }'); };
  const corneaMat = new THREE.MeshPhysicalMaterial({ color: 0, roughness: 0.02, specularIntensity: 1, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 0.55 });
  const lashMat = new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, side: 2, depthWrite: false, color: 0x120c0a });
  const browMat = new THREE.MeshStandardMaterial({ roughness: 0.9, transparent: true, side: 2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const hu = { hc: { value: lin('#2a1a12') }, brim: { value: 99 } }, hairPart = solid => {
    const m = new THREE.MeshPhysicalMaterial({ roughness: 0.46, specularIntensity: 0.6, side: 2, transparent: !solid, depthWrite: solid, alphaTest: solid ? 0.55 : 0.02, sheen: 0.3, sheenRoughness: 0.35 });
    m.onBeforeCompile = s => { Object.assign(s.uniforms, hu); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aHide;varying float vHide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHide=aHide;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 hc;varying float vHide;')
      .replace('#include <map_fragment>', '#include <map_fragment>\nif(vHide>.5) discard; float L=diffuseColor.r; diffuseColor.rgb=hc*(.12+1.75*L*L);')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(.8,.42,L);'); };
    m.customProgramCacheKey = () => 'hair' + solid; return m; };
  const hairMats = [hairPart(true), hairPart(false)];

  // tight curls: many thin layers grown from the scalp, each showing only the strands that reach it
  const LAYERS = 26, ku = { hc: hu.hc, scalp: su.scalp, len: { value: 0.1 }, density: { value: 13 }, hat: { value: 0 } };
  const coil = new THREE.MeshStandardMaterial({ roughness: 0.95, map: su.scalp.value, side: 2 });
  coil.onBeforeCompile = s => { Object.assign(s.uniforms, ku);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBase,aGrow;attribute float aLayer;uniform float len;uniform sampler2D scalp;varying vec3 vBase;varying float vH,vY,vZ;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBase=aBase;vH=aLayer;float edge=smoothstep(.02,.6,texture2D(scalp,uv).r);float up=smoothstep(6.95,7.75,aBase.y+max(0.,-aBase.z)*.35);vec3 gr=aGrow*len*aLayer*mix(.25,1.,edge)*mix(.18,1.,up);transformed+=gr;vBase+=gr*10.;vY=aBase.y;vZ=aBase.z;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform vec3 hc;uniform float density,hat;varying vec3 vBase;varying float vH,vY,vZ;
      float h3(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
      float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`)
      .replace('#include <map_fragment>', `float sm=texture2D(map,vMapUv).r; vec3 q=vBase*density; q+=vec3(sin(q.y*1.3),cos(q.z*1.3),sin(q.x*1.3))*.5;
        float n=n3(q)*.62+n3(q*2.3)*.38; if((hat>.5&&vBase.y>${BRIM[0].toFixed(3)}+${BRIM[1].toFixed(3)}*vBase.z)||sm<.16||vY<6.95||(vY<7.32&&vZ>-.22)||n<.12+.45*vH*vH*vH+.25*smoothstep(.45,.16,sm)) discard;
        diffuseColor.rgb=hc*(.22+.95*vH*vH+.7*(n-.4));`); };
  const add = (g, m, order = 0, cast = true) => { const o = new THREE.Mesh(g, m); o.renderOrder = order; o.castShadow = cast; o.receiveShadow = true; o.frustumCulled = false; man.add(o); return o; };
  const U = underFaces(B), bodyG = layout(B.A.faces, B.A.fuv, B.A.uv); setBase(bodyG, B.A.pos, U.bodyCut);
  const bodyM = add(bodyG, skin); bodyM.visible = false;
  const clothG = layout(U.faces); setBase(clothG, U.base, U.cut); const clothM = add(clothG, cloth); clothM.visible = false;
  // shadows must not show the parts that are cut away
  const cutDepth = cut => patch(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: 2 }), { uniforms: { undies: su.undies }, head: 'uniform vec2 undies;', map: 'float worn=vBase.y>1.0+.05*vBase.z?undies.x:undies.y;' + cut });
  bodyM.customDepthMaterial = cutDepth('if(vHide>.02||((worn>.5||(vBase.y<1.&&(vBase.y>.1||(abs(vBase.x)<.5&&vBase.y>-1.))))&&vCut>.1)) discard;'); clothM.customDepthMaterial = cutDepth('if(vCut<0.||vHide>.02||worn<.5) discard; ');
  bodyM.customDepthMaterial.customProgramCacheKey = () => 'body-shadow'; clothM.customDepthMaterial.customProgramCacheKey = () => 'cloth-shadow';
  const hatF = [], hatU = [];
  for (let f = 0; f < B.A.faces.length; f += 4) { let y = 9; for (let k = 0; k < 4; k++) y = Math.min(y, B.A.pos[B.A.faces[f + k] * 3 + 1]); if (y > 6.7) for (let k = 0; k < 4; k++) { hatF.push(B.A.faces[f + k]); hatU.push(B.A.fuv[f + k]); } }
  const capG = layout(hatF, hatU, B.A.uv), coilG = new THREE.InstancedBufferGeometry(); setBase(capG, B.A.pos, U.bodyCut);
  capG.setAttribute('aGrow', new THREE.BufferAttribute(new Float32Array(capG.userData.vi.length * 3), 3));
  for (const k in capG.attributes) coilG.setAttribute(k, capG.attributes[k]); coilG.setIndex(capG.index); coilG.instanceCount = LAYERS;
  coilG.setAttribute('aLayer', new THREE.InstancedBufferAttribute(Float32Array.from({ length: LAYERS }, (_, i) => i / (LAYERS - 1)), 1));
  const coilM = add(coilG, coil, 0, false); coilM.visible = false;
  const COILS = { coils: [0.026, 19], afro: [0.085, 15] };
  const parts = {}, part = async (slot, file, mats, order, cast) => {
    if (parts[slot]?.file === file) return; const p = await proxy(file);
    parts[slot]?.meshes.forEach(m => man.remove(m));
    const g = layout(p.fv, p.fuv, p.uv); parts[slot] = { file, p, g, meshes: mats.map((m, i) => add(g, m, order + i, cast && !i)) };
  };

  let state = null, last = null, faceImage = null;
  let over = []; // what the hair lies on: the surfaces of the clothes now worn
  const drape = slot => { const q = parts[slot]; if (!q || !last) return; const hair = slot === 'hair', w = last.put(attach(B, hair ? last.slim ??= plainNeck(B, last.rest, last.neck) : last.rest, q.p), q.p.wi, q.p.wv);
    if (hair && skinNow) { const s = last.m.scale / 100, j = joint(B, last.rest, 'neck01____head'); hang(w, [{ p: skinNow.c, faces: U.faces, side: 4 }, ...over], { top: (j[1] - last.m.floor) * s, middle: j[2] * s }); }
    pour(q.g, w, normals(w, q.p.fv)); if (slot === 'hair') tuck(); };
  // hair under a hat's crown is not drawn
  let hatOn = false, full = false; const hatLine = (y, z) => y > BRIM[0] - (full ? 0.11 : 0) + BRIM[1] * z ? 1 : 0; // fuller hair is cut a little lower, so it does not come through the brim
  function tuck() { const q = parts.hair; ku.hat.value = hatOn ? 1 : 0; if (!q) return; const b = q.p.home ??= attach(B, B.A.pos, q.p), a = new Float32Array(q.g.userData.vi.length); if (hatOn) q.g.userData.vi.forEach((v, i) => (a[i] = hatLine(b[v * 3 + 1], b[v * 3 + 2]))); q.g.setAttribute('aHide', new THREE.BufferAttribute(a, 1)); }

  let wide = 0, skinNow = null, poses = new Map(), shown = null;
  function pose() {
    let q = poses.get(wide);
    if (!q) { const put = relax(B, last.rest, last.m, wide), w = put(last.rest, B.A.wi, B.A.wv), c = put(last.under ??= growUnder(B, last.rest, 0.045, last.female), U.wi, U.wv); q = { put, w, wN: normals(w, B.A.faces), c, cN: normals(c, U.faces), settled: new Map() }; poses.set(wide, q); }
    skinNow = q; last.put = q.put;
  }
  function commit() {
    if (shown === skinNow) return; shown = skinNow; const { w: w0, wN, c, cN } = skinNow, w = w0.slice();
    // skin under the base layer sits just inside its smooth surface, so it can never show through loose clothes
    U.verts.forEach((v, i) => { const t = Math.min(1, Math.max(0, (U.cut[i] - 0.12) / 0.15)); if (t) for (let k = 0; k < 3; k++) w[v * 3 + k] += (c[i * 3 + k] - cN[i * 3 + k] * 0.005 - w[v * 3 + k]) * t; });
    pour(bodyG, w, wN); pour(clothG, c, cN); bodyM.visible = clothM.visible = true;
    { const c = [0, 0, 0], vi = capG.userData.vi, a = capG.attributes.aGrow.array; pour(capG, w, wN);
      vi.forEach(v => { for (let k = 0; k < 3; k++) c[k] += w[v * 3 + k] / vi.length; }); c[1] -= 0.01;
      vi.forEach((v, i) => { const d = [0, 1, 2].map(k => w[v * 3 + k] - c[k]), l = Math.hypot(...d); for (let k = 0; k < 3; k++) a[i * 3 + k] = wN[v * 3 + k] * 0.45 + d[k] / l * 0.55; }); capG.attributes.aGrow.needsUpdate = true; }
    ['eyes', 'lashes', 'brows', 'hair'].forEach(drape);
  }

  /* clothes */
  const FAB = { jersey: 0, weave: 1, twill: 2, denim: 3, wool: 4, satin: 5, leather: 6, canvas: 7, knit: 8 };
  const LOOK = { jersey: [0.9, 0.35], weave: [0.82, 0.25], twill: [0.85, 0.2], denim: [0.88, 0.15], wool: [0.94, 0.5], satin: [0.56, 0.3], leather: [0.42, 0], canvas: [0.8, 0], knit: [0.95, 0.6] };
  const FABRIC = `uniform vec3 col;uniform sampler2D pat,det;uniform vec2 patSize;uniform vec4 decBox;uniform sampler2D dec,shotF,shotB;uniform vec2 shotOn;varying vec3 vShotF,vShotB;uniform float wearAmt,detKind,fab,hem,bright;varying vec2 vPat;varying float vEdge;
    float thread(vec2 p){ if(fab<.5) {vec2 q=p*vec2(95.,70.);return abs(sin(q.x+sin(q.y)*.6))*.6+.4*abs(sin(q.y));}
      if(fab<1.5||fab>6.5&&fab<7.5) {vec2 q=p*(fab>6.?90.:140.);return .5+.25*sin(q.x)+.25*sin(q.y);}
      if(fab<3.5) return abs(sin((p.x+p.y)*85.));
      if(fab<4.5) return vnoise(p*42.)*.6+vnoise(p*90.)*.4;
      if(fab<5.5) return .5;
      if(fab<6.5) return vnoise(p*30.)*.7+vnoise(p*70.)*.3;
      vec2 q=p*vec2(26.,30.);float s=abs(fract(q.x)-.5);return abs(sin((q.y+s*1.6)*3.1416))*smoothstep(.5,.3,s);}`;
  const mats = new Map();
  function garmentMat(it, shape) {
    const f = it.fabric || shape.fabric, [rough, sheen] = LOOK[f];
    const u = { col: { value: lin(it.color) }, pat: { value: null }, det: { value: null }, patSize: { value: new THREE.Vector2() }, dec: { value: null }, decBox: { value: new THREE.Vector4() }, shotF: { value: null }, shotB: { value: null }, shotOn: { value: new THREE.Vector2() }, wearAmt: { value: 0 }, detKind: { value: 0 }, fab: { value: FAB[f] }, hem: { value: shape.cat === 'shoes' || shape.cat === 'accessories' ? 0 : 1 }, bright: { value: 1 } };
    const m = new THREE.MeshPhysicalMaterial({ roughness: rough, sheen, sheenRoughness: 0.5, sheenColor: lin(it.color).lerp(lin('#ffffff'), 0.35), side: 2 });
    if (f === 'leather') { m.specularIntensity = 0.7; m.clearcoat = 0.25; m.clearcoatRoughness = 0.35; }
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aBase;attribute vec2 aPat;attribute float aEdge,aHide;attribute vec3 aShotF,aShotB;varying vec3 vBase,vShotF,vShotB;varying vec2 vPat,vGuv;varying float vEdge,vHide;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBase=aBase;vPat=aPat;vShotF=aShotF;vShotB=aShotB;vEdge=aEdge;vHide=aHide;vGuv=uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBase;varying vec2 vGuv;varying float vHide;' + UNDER + FABRIC)
        .replace('#include <map_fragment>', `if(vHide>.022||vEdge<-.0001) discard;
          vec3 base=col; if(patSize.x>0.) base=texture2D(pat,vPat/patSize).rgb;
          if(decBox.z>0.&&vBase.z>0.){ vec2 q=(vBase.xy-decBox.xy)/decBox.zw+.5; if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ vec4 e=texture2D(dec,q); base=mix(base,e.rgb,e.a); } }
          float real=0.; if(shotOn.y>.5&&vShotB.z>0.){ base=mix(base,texture2D(shotB,vShotB.xy).rgb,vShotB.z); real=vShotB.z; } if(shotOn.x>.5&&vShotF.z>0.){ base=mix(base,texture2D(shotF,vShotF.xy).rgb,vShotF.z); real=max(real,vShotF.z); }
          if(detKind>.5&&detKind<1.5&&shotOn.x<.5){float d=texture2D(det,vGuv).r*2.; base*=mix(1.,d,wearAmt);}
          if(detKind>1.5&&shotOn.x<.5){vec3 d=texture2D(det,vGuv).rgb; base=col*mix(1.,dot(d,vec3(.35,.5,.15))*bright,wearAmt);}
          float fine=(1.-smoothstep(.003,.011,length(fwidth(vPat))))*(1.-.7*real);
          float th=thread(vPat); base*=mix(1.,.8+.4*th,fine*(fab>5.&&fab<7.?.25:.6));
          base*=mix(.965+.07*vnoise(vPat*vec2(9.,5.)),1.,real);
          if(fab>2.5&&fab<3.5) base=mix(base,vec3(dot(base,vec3(.34))*1.5),(.16*vnoise(vPat*vec2(60.,7.))));
          if(hem>.5){ float st=smoothstep(.0011,.0004,abs(vEdge-.016))*step(.35,fract((vPat.x+vPat.y)*22.)); base*=1.-.28*st*fine; base*=mix(.8,1.,smoothstep(0.,.0025,vEdge)); base*=1.-.10*(1.-real)*smoothstep(.0022,.0,abs(vEdge-.0185)); }
          SOLE
          if(!gl_FrontFacing) base*=.62; diffuseColor.rgb=base;`.replace('SOLE', it.shape === 'shoes_trainer' ? 'float so=smoothstep(-7.86,-7.89,vBase.y); base=mix(base,vec3(.8,.79,.76)*(.9+.1*step(.5,fract(vBase.y*22.))),so);' : ''))
        .replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*.07;\n#include <opaque_fragment>')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {float hgt=thread(vPat)*fine*.00022*(fab>5.&&fab<7.?.6:1.)+vnoise(vPat*vec2(2.2,1.4))*.0012*hem; vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition); vec2 dh=vec2(dFdx(hgt),dFdy(hgt)); vec3 r1=cross(sy,normal),r2=cross(normal,sx); float dt=dot(sx,r1)*faceDirection; vec3 gr=sign(dt)*(dh.x*r1+dh.y*r2); normal=normalize(abs(dt)*normal-gr);}`);
    };
    m.customProgramCacheKey = () => 'garment' + (it.shape === 'shoes_trainer') ; m.userData.u = u; return m;
  }
  const patTex = new Map();
  async function dressMat(it, shape) {
    const k = JSON.stringify([it.shape, it.color, it.pattern, it.colors, it.size, it.fabric, it.tall, it.decal, (it.image || it.stamp || it.shotF) && it.id + it.v]); if (mats.has(k)) return mats.get(k);
    const m = garmentMat(it, shape), u = m.userData.u;
    if (it.pattern && it.pattern !== 'plain' && (it.pattern !== 'photo' || it.image)) {
      let t = patTex.get(k); if (!t) { t = new THREE.CanvasTexture(it.pattern === 'photo' ? it.image : tile(it.pattern, [it.color, ...(it.colors || [])])); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; patTex.set(k, t); }
      u.pat.value = t; u.patSize.value.set(it.size || 0.4, it.pattern === 'photo' && it.tall || it.size || 0.4);
    }
    let shots; for (const [k2, c] of [['shotF', it.shotF], ['shotB', it.shotB]]) if (c) { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false; (shots ??= []).push(t); u[k2].value = t; u.shotOn.value[k2 === 'shotF' ? 'x' : 'y'] = 1; }
    if (it.stamp && it.decal && !it.shotF) { const t = new THREE.CanvasTexture(it.stamp); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; u.dec.value = t; u.decBox.value.fromArray(it.decal); }
    if (shape.detail) { u.det.value = await tex(`g_${it.shape}.webp`, shape.detail === 2); u.detKind.value = shape.detail; u.wearAmt.value = it.wear ?? (shape.detail === 2 ? 1 : 0.8); u.bright.value = { shoes_leather: 7, shoes_trainer: 1.35, hat: 5 }[it.shape] || 1; }
    if (shape.n) { m.normalMap = await tex(`g_${it.shape}_n.webp`, false); m.normalScale.set(shape.n, shape.n); }
    // an item whose photo was lined up again leaves its earlier pictures behind
    if (it.shotF) { m.userData.shots = shots; m.userData.of = it.id; for (const [q, o] of mats) if (o.userData.of === it.id && !worn.some(w => w.material === o)) { o.userData.shots?.forEach(t => t.dispose()); o.dispose(); mats.delete(q); } }
    mats.set(k, m); return m;
  }
  const opened = {}, garment = id => opened[id] ??= get(`g_${id}.json`).then(readPack).then(h => {
    const px = openProxy(h), S = SHAPES[id]; attachWeights(B, px); const g = openGarment(px, S.levels); g.faces4 = g.fv;
    if (px.t_fv) { const h2 = h.head; g.trim = attachWeights(B, { n: h2.t_n, scale: px.scale, refs: px.t_refs, w: px.t_w, off: px.t_off, fv: px.t_fv, fuv: px.t_fuv, uv: px.t_uv, base: px.t_base, pat: px.t_pat }); }
    // bone weights for the finer mesh, only used to tell limbs apart
    const L = new Float32Array(px.n * 5), li = B.limbOf || groups(B, px.wi, px.wv, 1) && B.limbOf; for (let v = 0; v < px.n; v++) for (let k = 0; k < 4; k++) L[v * 5 + li[px.wi[v * 4 + k]]] += px.wv[v * 4 + k];
    g.limb = L; if (g.trim) g.trim.of = L;
    let l = L; for (const s of g.steps) { const o = new Float32Array(s.n * 5); for (let r = 0; r < s.n; r++) for (let j = s.o[r]; j < s.o[r + 1]; j++) for (let k = 0; k < 5; k++) o[r * 5 + k] += s.w[j] * l[s.i[j] * 5 + k]; l = o; }
    g.limbs = l; g.main = new Uint8Array(g.n); g.ok = new Uint8Array(g.n);
    for (let v = 0; v < g.n; v++) { let b = 0; for (let k = 1; k < 5; k++) if (l[v * 5 + k] > l[v * 5 + b]) b = k; g.main[v] = b; for (let k = 0; k < 5; k++) if (k === b || l[v * 5 + k] > (k ? 0.06 : 0.02)) g.ok[v] |= 1 << k; if (b > 2 && g.base[v * 3 + 1] > -1.2) g.ok[v] |= 1; }
    // the side of a loose top may touch the arm, but must not climb round to its far side or pass for its sleeve
    g.own = g.ok.map((o, v) => { if (g.main[v] === 0) for (const k of [1, 2]) if (l[v * 5 + k] < 0.4) o &= ~(1 << k); return o; });
    return g;
  }).catch(e => { delete opened[id]; throw e; });
  function gather4(g, uv, pat, base) { // render geometry for one garment
    const G = layout(g.fv, g.fuv, uv), n = G.userData.vi.length, P2 = new Float32Array(n * 2), Q = new Float32Array(n * 3), ti = G.userData.ti;
    G.userData.vi.forEach((v, i) => { for (let k = 0; k < 2; k++) P2[i * 2 + k] = pat[ti[i] * 2 + k]; for (let k = 0; k < 3; k++) Q[i * 3 + k] = base[v * 3 + k]; });
    G.setAttribute('aPat', new THREE.BufferAttribute(P2, 2)); G.setAttribute('aBase', new THREE.BufferAttribute(Q, 3));
    G.setAttribute('aEdge', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1)); G.setAttribute('aHide', new THREE.BufferAttribute(new Float32Array(n), 1)); return G;
  }
  // where each point of the cloth finds its own spot in the item's photo
  const spots = new Map();
  function photoOn(G, g, it) {
    for (const [name, c, marks, dir] of [['aShotF', it.shotF, it.marks?.front, 1], ['aShotB', it.shotB, it.marks?.back, -1]]) { if (!c || !marks) continue; const k = [name, it.id, it.v, it.shape, it.sleeve].join('|'); let a = spots.get(k); if (!a) { a = mapOnto(g, it.shape, marks, marks.view, it.sleeve, dir, it.form); spots.set(k, a); if (spots.size > 40) spots.delete(spots.keys().next().value); }
      const vi = G.userData.vi, Q = new Float32Array(vi.length * 3); vi.forEach((v, i) => { for (let q = 0; q < 3; q++) Q[i * 3 + q] = a[v * 3 + q]; }); G.setAttribute(name, new THREE.BufferAttribute(Q, 3)); }
  }
  const lay = (G, name, a) => { const t = G.attributes[name]; G.userData.vi.forEach((v, i) => (t.array[i] = a[v])); t.needsUpdate = true; };
  let outfit = [], worn = [], job = 0, rooms = new Map();
  const rest = () => new Promise(r => setTimeout(r));
  // clothes rest on the body with its base layer's smooth surface
  function resting(sk) {
    if (sk.surf) return; const p = sk.w.slice(), n = sk.wN.slice(), g = groups(B, B.A.wi, B.A.wv, 13380); U.verts.forEach((v, i) => { if (U.cut[i] > 0.05) for (let k = 0; k < 3; k++) { p[v * 3 + k] = sk.c[i * 3 + k]; n[v * 3 + k] = sk.cN[i * 3 + k]; } });
    sk.surf = { main: g.main, S: surface(p.subarray(0, 13380 * 3), n, g.main) };
  }
  // the inside of a shoe: cloth must rest on the outside only, or a trouser leg gets drawn down into it
  function lining(x, N, main) {
    const n = x.length / 3, inn = new Uint8Array(n);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { if (main[i] !== main[j]) continue; const a = i * 3, b = j * 3; if (N[a] * N[b] + N[a + 1] * N[b + 1] + N[a + 2] * N[b + 2] > -0.3) continue; const X = x[b] - x[a], Y = x[b + 1] - x[a + 1], Z = x[b + 2] - x[a + 2], d = X * N[a] + Y * N[a + 1] + Z * N[a + 2]; if (d > 0.004 && d < 0.14 && X * X + Y * Y + Z * Z - d * d < 0.0001) { inn[i] = 1; break; } }
    return inn;
  }
  // lift the back of a waistband level with the front
  function evenWaist(g, pos) {
    const px = g.px, seen = new Map(), k = (a, b) => (a < b ? a * 65536 + b : b * 65536 + a); for (let f = 0; f < px.fv.length; f += 4) for (let q = 0; q < 4; q++) { const a = px.fv[f + q], b = px.fv[f + (q + 1) % 4]; if (a !== b) seen.set(k(a, b), (seen.get(k(a, b)) || 0) + 1); }
    const rim = new Set(); for (const [e, c] of seen) if (c === 1) for (const v of [Math.floor(e / 65536), e % 65536]) if (px.base[v * 3 + 1] > 0.8) rim.add(v); if (!rim.size) return;
    const c = [0, 2].map(q => [...rim].reduce((t, v) => t + pos[v * 3 + q], 0) / rim.size), an = v => Math.atan2(pos[v * 3] - c[0], pos[v * 3 + 2] - c[1]), R = [...rim].map(v => [an(v), pos[v * 3 + 1]]), goal = Math.max(...R.map(r => r[1])) - 0.05, old = pos.slice();
    for (let v = 0; v < pos.length / 3; v++) { const t = an(v); let W = 0, e = 0; for (const [q, y] of R) { let d = Math.abs(q - t); d = Math.min(d, 2 * Math.PI - d); const w = Math.exp(-d * d * 60) + 1e-9; W += w; e += w * y; } e /= W; const y = old[v * 3 + 1], u = Math.min(1, Math.max(0, (y - e + 1.6) / 1.6)); pos[v * 3 + 1] = y + (goal - e) * u * u * (3 - 2 * u); }
  }
  // Shorter sleeves are the long ones ended part way down. how: share of the way from shoulder to wrist
  const sleeveDepth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: 2 }); sleeveDepth.onBeforeCompile = s => { s.vertexShader = 'attribute float aEdge;varying float vEdge;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEdge=aEdge;'); s.fragmentShader = 'varying float vEdge;\n' + s.fragmentShader.replace('void main() {', 'void main() {\nif(vEdge<0.) discard;'); };
  function shorten(g, x, edge, it) {
    for (const side of [1, 2]) {
      const l = sleeveLine(g, it.shape, side), t = v => ((g.base[v * 3] - l.s[0]) * l.d[0] + (g.base[v * 3 + 1] - l.s[1]) * l.d[1]) / l.L, mean = q => [0, 1, 2].map(k => q.reduce((s, v) => s + x[v * 3 + k], 0) / (q.length || 1)), arm = []; for (let v = 0; v < g.n; v++) if (g.main[v] === side) arm.push(v);
      const a = mean(arm.filter(v => Math.abs(t(v) - 0.3) < 0.06)), b = mean(arm.filter(v => Math.abs(t(v) - 0.9) < 0.06)), len = Math.hypot(...a.map((q, k) => b[k] - q)) / 0.6, at = q => [0, 1, 2].map(k => q.reduce((s, v) => s + g.base[v * 3 + k], 0) / (q.length || 1));
      // below the elbow the arm also comes forward, so the edge is squared to the forearm
      const M = at(arm.filter(v => Math.abs(t(v) - 0.62) < 0.05)), E = at(arm.filter(v => t(v) > 0.93)), D = E.map((q, k) => q - M[k]), L = D.reduce((s, q) => s + q * q, 0) || 1, fore = v => 0.62 + 0.35 * D.reduce((s, q, k) => s + q * (g.base[v * 3 + k] - M[k]), 0) / L;
      for (const v of arm) edge[v] = Math.min(edge[v], (it.sleeve - (it.sleeve > 0.6 && t(v) > 0.45 ? fore(v) : t(v))) * len);
    }
  }
  // A neck opening as deep as the one in the photo, where the ready-made shape's is higher
  function openNeck(g, edge, it) {
    const [nx, y0] = it.form.neck; if (!['tee', 'tee_fitted', 'longsleeve', 'dress_shift'].includes(it.shape) || y0 > neckLine(g, it.shape) - 0.15) return; const top = 5.95, p = it.form.vee ? 1.15 : 2.4;
    for (let v = 0; v < g.n; v++) { const X = Math.abs(g.base[v * 3]), Y = g.base[v * 3 + 1]; if (g.main[v] || g.base[v * 3 + 2] < 0 || Y < y0 - 1 || X > nx + 0.6) continue; const line = y0 + (top - y0) * (X / nx) ** p, slope = (top - y0) * p / nx * Math.max(0.05, X / nx) ** (p - 1); edge[v] = Math.min(edge[v], (line - Y) * 0.1 / Math.sqrt(1 + slope * slope)); }
  }
  function settleOne(sk, sig, it, g, done) {
    const S = SHAPES[it.shape], f = last; let r = sk.settled.get(sig); if (r) return r;
    const flat0 = attach(B, f.rest, g.px); if (S.even) evenWaist(g, flat0); const sc = f.m.scale / 100, pose0 = q => refined(g, sk.put(q, g.px.wi, g.px.wv)), fitted = pose0(flat0); let posed = fitted, flat = refined(g, flat0), opt = S, room = null;
    if ((sizeKey(it) || it.form) && sizable(S)) { // its own size and cut, instead of one matched to the figure
      const T = plan(it, S, f.m, f.height * 100, flat, g); T.form = it.form; room = T.room; if (it.covered) { for (const k in T.k) if (T.k[k] > 1) T.k[k] = 1 + (T.k[k] - 1) * 0.3; T.extra *= 0.3; T.leg = Math.min(T.leg, 1.05); }
      f.axes ??= axesOf(f.rest, n => joint(B, f.rest, n), B.isArm, 13380); const c = tailor(T, S, flat0, g.limb, g.px.base, f.axes, f.m.levels, f.m.floor, g.px.fv, it.shod);
      posed = pose0(c.start); flat = refined(g, c.flat); opt = { ...S, ease: 1, floor: 0.004, big: T.extra > 0.06, loose: S.loose + Math.min(0.09, T.extra * 0.2) + (T.more > 0.2 ? 0.01 : 0), steps: Math.max(S.steps || 60, T.extra > 0.08 ? 80 : 0) };
      if (done.length && T.k.hips < 1.06 && !T.low) opt.gap = S.gap + 0.005; // pulled tight over another layer
      if (T.extra > 0.12 && S.snug) opt.snug = S.snug + Math.min(0.012, T.extra * 0.03);
    }
    if (it.shod && S.cat === 'bottoms' && S.crotch) opt = { ...opt, cuff: true };
    if (S.cat === 'outerwear' && done.length) opt = { ...opt, gap: opt.gap + 0.004 }; // room for the seams and hems of what is worn beneath
    flat = flat.map(v => v * sc);
    let x = posed; if (S.grow) { const c = [0, 1, 2].map(k => { let lo = 1e9, hi = -1e9; for (let i = k; i < x.length; i += 3) { lo = Math.min(lo, x[i]); hi = Math.max(hi, x[i]); } return k === 1 ? lo : (lo + hi) / 2; }); for (let i = 0; i < x.length; i++) x[i] = c[i % 3] + (x[i] - c[i % 3]) * S.grow; }
    if (S.loose) { const t0 = performance.now(); x = settle(g, posed, flat, room && opt.big ? g.own : g.ok, [sk.surf.S, ...done.map(d => d.S)], opt); if (globalThis.TIME) console.log(it.shape, g.n, Math.round(performance.now() - t0) + 'ms'); }
    const N = normals(x, g.fv), edge = hemDistance(g, x, S.slit); if (it.sleeve) shorten(g, x, edge, it); if (it.form?.neck) openNeck(g, edge, it);
    // a turned-in hem pulled flat would show through its own outer face: keep the two layers apart
    if (room) for (let v = 0; v < g.n; v++) { const w = 0.002 * Math.min(1, Math.max(0, 2 - edge[v] / 0.03)); for (let k = 0; k < 3; k++) x[v * 3 + k] += N[v * 3 + k] * w; }
    const surf = surface(x, N, g.main, edge, S.cat === 'shoes' ? lining(x, N, g.main) : undefined); surf.ok = g.own;
    let trim = null; if (g.trim) { const t = sk.put(attach(B, f.rest, g.trim), g.trim.wi, g.trim.wv); const mv = rigid(g, fitted, x, t); trim = { x: mv, N: normals(mv, g.trim.fv) }; }
    r = { x, N, edge, S: surf, trim, room }; sk.settled.set(sig, r); if (sk.settled.size > 24) sk.settled.delete(sk.settled.keys().next().value); return r;
  }
  async function dress() {
    const my = ++job, f = last; if (!f) return;
    const coat = outfit.some(i => SHAPES[i.shape]?.cat === 'outerwear'), items = outfit.filter(i => SHAPES[i.shape]).map(i => ({ ...i, covered: coat && SHAPES[i.shape].cat !== 'outerwear' && SHAPES[i.shape].cat !== 'bottoms', shod: outfit.some(o => SHAPES[o.shape]?.cat === 'shoes') })).sort((a, b) => SHAPES[a.shape].layer - SHAPES[b.shape].layer), tag = i => i.shape + (i.sleeve || '') + ((sizeKey(i) || i.form) && sizable(SHAPES[i.shape]) ? ':' + sizeKey(i) + (i.form ? JSON.stringify(i.form) : '') + (i.covered ? 'c' : '') : '');
    const [gs, ms] = await Promise.all([Promise.all(items.map(i => garment(i.shape))), Promise.all(items.map(i => dressMat(i, SHAPES[i.shape])))]);
    if (my !== job) return;
    const w = Math.max(0, ...items.map(i => (SHAPES[i.shape].wide || 0) + (!sizable(SHAPES[i.shape]) || SHAPES[i.shape].cat === 'bottoms' ? 0 : Math.max({ relaxed: 0.12, oversized: 0.28 }[i.cut] || 0, i.fit ? Math.min(0.55, Math.round(spare(i, f.m) / 5) * 0.075) : 0)))); if (w !== wide) { wide = w; pose(); }
    const sk = skinNow;
    resting(sk); const bodySurf = sk.surf;
    // each piece rests on the body and on whatever it can touch beneath it; shoes only matter to things that reach them
    const done = [];
    for (let q = 0; q < items.length; q++) {
      const it = items[q], cat = SHAPES[it.shape].cat, on = []; for (let i = 0; i < q; i++) if (SHAPES[items[i].shape].cat !== 'shoes' || cat === 'bottoms') on.push(i);
      const sig = '|' + [tag(it), ...on.map(i => tag(items[i]))].join('|');
      if (!sk.settled.has(sig)) { await rest(); if (my !== job) return; }
      done.push(settleOne(sk, sig, it, gs[q], on.map(i => done[i])));
    }
    rooms = new Map(items.map((i, q) => [i.id, done[q].room]));
    // nothing hidden may show: skin, base layer and inner clothes are switched off well inside whatever covers them
    const hide = done.map(r => new Float32Array(r.x.length / 3)), hs = new Float32Array(B.N), hc = new Float32Array(U.verts.length), cm = U.verts.map(v => bodySurf.main[v]);
    const hasShoes = items.some(i => SHAPES[i.shape].cat === 'shoes');
    done.forEach((r, q) => { covered(bodySurf.S.pos, bodySurf.S.nor, bodySurf.main, r.S, hs); covered(sk.c, sk.cN, cm, r.S, hc); for (let i = 0; i < q; i++) covered(done[i].x, done[i].N, gs[i].main, r.S, hide[i], SHAPES[items[i].shape].cat === 'shoes' ? 0.03 : undefined); });
    // a long top covers the trousers beneath it right down to near its hem, however close the two lie
    done.forEach((r, q) => { const G = gs[q], c = SHAPES[items[q].shape].cat; if (!items[q].form || (c !== 'tops' && c !== 'dresses')) return; const hem = [], at = (x, z) => Math.floor((Math.atan2(x, z) / Math.PI + 1) * 17.999), bin = new Float32Array(36).fill(-9), split = ['shirt', 'blouse'].includes(items[q].shape); for (let v = 0; v < G.n; v++) if (G.open[v] && G.main[v] !== 1 && G.main[v] !== 2 && G.base[v * 3 + 1] < 2) hem.push(v);
      for (const v of hem) for (const o of [-1, 0, 1]) { const b = (at(r.x[v * 3], r.x[v * 3 + 2]) + o + 36) % 36; bin[b] = Math.max(bin[b], r.x[v * 3 + 1]); } if (split) { const side = Math.max(...[...bin.slice(9, 14), ...bin.slice(22, 27)]); for (let b = 0; b < 36; b++) bin[b] = Math.min(bin[b], side); }
      for (let i = 0; i < done.length; i++) if (SHAPES[items[i].shape].cat === 'bottoms') for (let v = 0; v < gs[i].n; v++) { const x = done[i].x[v * 3], y = done[i].x[v * 3 + 1], z = done[i].x[v * 3 + 2], b = bin[at(x, z)]; if (b > -9 && !(split && z > 0 && Math.abs(x) < 0.05)) hide[i][v] = Math.max(hide[i][v], Math.min(0.08, y - b - 0.025)); } });
    // a sleeve that falls past the hand covers all of it, spread thumb included
    for (const side of [1, 2]) { const P = bodySurf.S.pos, X = v => Math.abs(B.A.pos[v * 3]), arm = []; let far = 0; for (let v = 0; v < 13380; v++) if (bodySurf.main[v] === side) { arm.push(v); far = Math.max(far, X(v)); }
      const mean = (l, p) => [0, 1, 2].map(k => l.reduce((t, v) => t + p[v * 3 + k], 0) / (l.length || 1)), a = mean(arm.filter(v => X(v) > far * 0.55 && X(v) < far * 0.68), P), b = mean(arm.filter(v => X(v) > far * 0.9), P), d = b.map((q, k) => q - a[k]), len = Math.hypot(...d), along = p => ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / len;
      done.forEach((r, q) => { if (items[q].sleeve) return; const hem = []; for (let v = 0; v < gs[q].n; v++) if (gs[q].open[v] && gs[q].main[v] === side) hem.push(v); if (!hem.length) return; const end = along(mean(hem, r.x)); for (const v of arm) if (X(v) > far * 0.76) hs[v] = Math.max(hs[v], Math.min(0.08, end - 0.012 - along([P[v * 3], P[v * 3 + 1], P[v * 3 + 2]]))); }); }
    // collars stand away from the neck, so more of it stays in view
    for (let v = 0; v < 13380; v++) if (B.A.pos[v * 3 + 1] > 5.35 && Math.abs(B.A.pos[v * 3]) < 1.3) hs[v] = Math.max(0, hs[v] - 0.05);
    // a shoe is out of sight wherever a trouser leg comes down round it
    done.forEach((r, q) => { if (SHAPES[items[q].shape].cat !== 'shoes') return; done.forEach((t, j) => { if (SHAPES[items[j].shape].cat !== 'bottoms') return;
      for (const side of [3, 4]) { const G = gs[j], hem = []; for (let v = 0; v < G.n; v++) if (G.open[v] && G.main[v] === side && G.base[v * 3 + 1] < -5) hem.push([t.x[v * 3], t.x[v * 3 + 1], t.x[v * 3 + 2]]); if (!hem.length) continue;
        const cx = hem.reduce((s, h) => s + h[0], 0) / hem.length, cz = hem.reduce((s, h) => s + h[2], 0) / hem.length, bin = Array.from({ length: 24 }, () => [0, 0, 0]), at = (x, z) => Math.floor((Math.atan2(x - cx, z - cz) / Math.PI + 1) * 11.999); for (const h of hem) for (const o of [-1, 0, 1]) { const b = bin[(at(h[0], h[2]) + o + 24) % 24]; b[0] = Math.max(b[0], h[1]); b[1] = Math.max(b[1], Math.hypot(h[0] - cx, h[2] - cz)); b[2]++; }
        const top = hem.reduce((s, h) => Math.max(s, h[1]), -9); for (let v = 0; v < gs[q].n; v++) { if (gs[q].main[v] !== side) continue; const x = r.x[v * 3], y = r.x[v * 3 + 1], z = r.x[v * 3 + 2], b = bin[at(x, z)], y0 = b[2] ? b[0] : top; if (Math.hypot(x - cx, z - cz) < (b[1] || 0.05) + 0.004) hide[q][v] = Math.max(hide[q][v], (y - y0 + 0.012) * 1); } } }); });
    if (hasShoes) for (let v = 0; v < 13380; v++) if (B.A.pos[v * 3 + 1] < -7.35) hs[v] = 1;
    over = done.flatMap((r, q) => (['shoes', 'bottoms'].includes(SHAPES[items[q].shape].cat) || items[q].shape === 'hat' ? [] : [{ p: r.x, faces: gs[q].fv, side: 4 }]));
    commit(); drape('hair'); lay(bodyG, 'aHide', hs); lay(clothG, 'aHide', hc);
    worn.forEach(o => { man.remove(o); o.geometry.dispose(); }); worn = [];
    let lift = 0;
    done.forEach((r, q) => { const g = gs[q], G = gather4(g, g.uv, g.pat, g.base); pour(G, r.x, r.N); lay(G, 'aEdge', r.edge); lay(G, 'aHide', hide[q]); photoOn(G, g, items[q]); worn.push(add(G, ms[q], 0, true)); if (items[q].sleeve || items[q].form?.neck) worn.at(-1).customDepthMaterial = sleeveDepth; worn.at(-1).userData = { shape: items[q].shape, x: r.x, g };
      if (r.trim && !items[q].shotF) { const t = g.trim, T = gather4(t, t.uv, t.pat, t.base); pour(T, r.trim.x, r.trim.N); worn.push(add(T, ms[q], 0, false)); }
      if (SHAPES[items[q].shape].cat === 'shoes') { let y = 0; for (let i = 1; i < r.x.length; i += 3) y = Math.min(y, r.x[i]); lift = -y; } });
    const gapes = (i, q) => ['shirt', 'blouse'].includes(i.shape) && done[q].room && Object.values(done[q].room).some(v => v < 1), on = h => items.some((i, q) => SHAPES[i.shape].hides === h && !gapes(i, q)); su.undies.value.set(on('top') ? 0 : 1, on('low') ? 0 : 1);
    man.position.y = lift; hatOn = items.some(i => i.shape === 'hat'); tuck(); wake();
  }
  // buttons and the like ride along with the cloth beneath them
  function rigid(g, from, to, t) {
    const n = t.length / 3, out = t.slice(), lab = new Int32Array(n).fill(-1), fv = g.trim.fv, par = Array.from({ length: n }, (_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
    for (let f = 0; f < fv.length; f += 4) for (let k = 1; k < 4; k++) par[find(fv[f + k])] = find(fv[f]);
    const by = new Map(); for (let i = 0; i < n; i++) { const r = find(i); by.has(r) || by.set(r, []); by.get(r).push(i); }
    for (const vs of by.values()) { const c = [0, 1, 2].map(k => vs.reduce((s, v) => s + t[v * 3 + k], 0) / vs.length); let b = 0, bd = 1e9; for (let v = 0; v < g.n; v++) { const d = (from[v * 3] - c[0]) ** 2 + (from[v * 3 + 1] - c[1]) ** 2 + (from[v * 3 + 2] - c[2]) ** 2; if (d < bd) { bd = d; b = v; } } for (const v of vs) for (let k = 0; k < 3; k++) out[v * 3 + k] += to[b * 3 + k] - from[b * 3 + k]; }
    return out;
  }
  // items: [{shape, color, pattern, colors, size, fabric}], in any order
  async function wear(items) { outfit = items; await dress(); }
  // how tall a garment shape is, dm on the unmorphed body: [bottom, top]
  async function extent(shape) { const g = await garment(shape); let a = 99, b = -99; for (let i = 1; i < g.base.length; i += 3) { a = Math.min(a, g.base[i]); b = Math.max(b, g.base[i]); } return [a, b]; }
  // a picture of one item on its own, for the wardrobe
  async function picture(it, px = 320) {
    const S = SHAPES[it.shape], [g, m] = await Promise.all([garment(it.shape), dressMat(it, S)]), sk = skinNow; resting(sk);
    const r = settleOne(sk, '|p' + it.shape + (it.sleeve || '') + JSON.stringify(it.form || ''), { ...it, fit: '', cut: '' }, g, []), G = gather4(g, g.uv, g.pat, g.base); pour(G, r.x, r.N); lay(G, 'aEdge', r.edge); photoOn(G, g, it); const set = [add(G, m)];
    if (r.trim && !it.shotF) { const t = g.trim, T = gather4(t, t.uv, t.pat, t.base); pour(T, r.trim.x, r.trim.N); set.push(add(T, m)); }
    const seen = man.children.filter(c => c.visible && !set.includes(c)); seen.forEach(c => (c.visible = false)); ground.visible = false;
    const shoe = S.cat === 'shoes', yaw = shoe ? -0.95 : -0.3, was = man.rotation.y, y0 = man.position.y, C = new THREE.PerspectiveCamera(18, 1, 0.1, 30); man.rotation.y = yaw; man.position.y = 0; man.updateMatrixWorld();
    const box = new THREE.Box3(), v3 = new THREE.Vector3(); for (let i = 0; i < r.x.length; i += 3) box.expandByPoint(v3.set(r.x[i], r.x[i + 1], r.x[i + 2]).applyMatrix4(man.matrixWorld)); const c = box.getCenter(new THREE.Vector3()), z = box.getSize(new THREE.Vector3());
    const d = Math.max(z.x, z.y) * 0.56 / Math.tan(9 * Math.PI / 180) + z.z / 2; C.position.set(c.x, c.y + d * (shoe ? 0.35 : 0.06), c.z + d); C.lookAt(c); C.updateMatrixWorld();
    const kv = keyView.value.clone(); keyView.value.copy(key.position).sub(key.target.position).normalize().transformDirection(C.matrixWorldInverse);
    R.setPixelRatio(1); R.setSize(px, px, false); R.render(scene, C); const o = document.createElement('canvas'); o.width = o.height = px; o.getContext('2d').drawImage(canvas, 0, 0);
    set.forEach(x => { man.remove(x); x.geometry.dispose(); }); seen.forEach(c => (c.visible = true)); ground.visible = true; man.rotation.y = was; man.position.y = y0; keyView.value.copy(kv);
    R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(W, H, false); place(); R.render(scene, cam); return o.toDataURL('image/webp', 0.86);
  }

  // person: {female, muscle, face, height, weight, ...}; look: {tone, hair, hairColor, eyes}
  async function show(person, look, items = outfit) {
    outfit = items;
    const g = person.female >= 0.5 ? 'female' : 'male', dark = new THREE.Color(look.tone).getHSL({}).l < 0.42 ? 'dark' : 'light';
    const [t] = await Promise.all([tex(`skin_${g}_${dark}.webp`), part('eyes', 'eyes', [eyeMat, corneaMat], 0, false), part('lashes', 'lashes', [lashMat], 3, false), part('brows', person.female > 0.3 ? 'brow001' : 'brow012', [browMat], 3, false),
      tex('eyes.webp').then(x => { if (eyeMat.map !== x) { eyeMat.map = x; eyeMat.needsUpdate = true; } }), tex('lashes.webp').then(x => { lashMat.map = x; }), tex((person.female > 0.3 ? 'brow001' : 'brow012') + '.webp').then(x => { browMat.map = x; })]);
    const hasHair = look.hair && !['none', 'buzz', 'coils', 'afro'].includes(look.hair);
    if (hasHair) { const ht = await tex(`hair_${look.hair.replace('_short', '')}.webp`); full = look.hair.startsWith('curtains'); await part('hair', 'hair_' + look.hair, hairMats, 1, true); hairMats.forEach(m => { m.map = ht; m.needsUpdate = true; }); }
    if (parts.hair) parts.hair.meshes.forEach(m => (m.visible = !!hasHair));
    const mean = { femalelight: '#d9a88b', femaledark: '#6b3f2d', malelight: '#d0a98f', maledark: '#563626' }[g + dark];
    if (skin.map !== t) { skin.map = t; skin.bumpMap = t; skin.needsUpdate = true; }
    su.tone.value = lin(look.tone); su.meanTex.value = lin(mean); su.amount.value = dark === 'dark' ? 0.9 : 0.85;
    const hc = lin(look.hairColor); hu.hc.value = hc; su.hairCol.value = hc; const curl = COILS[look.hair]; coilM.visible = !!curl; if (curl) { ku.len.value = curl[0]; ku.density.value = curl[1]; } su.hairAmt.value = look.hair === 'none' ? 0 : look.hair === 'buzz' ? 0.86 : 0.8;
    browMat.color = hc.clone().multiplyScalar(0.7);
    // someone's own face, from their photo: the skin goes on here, the shape below
    const own = look.likeness; iu.irisOn.value = own?.iris ? 1 : 0; if (own?.iris) iu.iris.value = lin(own.iris); su.faceOn.value = own?.image ? 1 : 0; parts.brows.meshes.forEach(x => (x.visible = !own?.image)); lashMat.opacity = own?.image ? 0.35 + 0.65 * person.female : 1;
    if (own?.image && faceImage !== own.image) { faceImage = own.image; su.faceMap.value?.dispose(); const x = new THREE.Texture(own.image); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; x.needsUpdate = true; su.faceMap.value = x; su.faceBox.value.set(...own.box); }
    if (own?.image) { const a = lin(look.tone), b = lin(own.tone); su.faceTint.value.setRGB(a.r / b.r, a.g / b.g, a.b / b.b); }
    const k = JSON.stringify([person, own?.shape]);
    if (k !== state) {
      state = k; const f = fit(B, person); if (own?.shape) { await reshape(B, f.rest, own.shape); f.m = measure(B, f.rest, person.height); } last = { ...f, female: person.female, put: null, height: person.height / 100 };
      poses = new Map(); wide = 0; pose();
    }
    await dress();
    drape('hair'); onProgress(1); wake(); return last?.m;
  }

  /* camera and turntable */
  const v = { yaw: front, zoom: 0, pan: 0 }, go = { ...v }, home = { ...v }; let inset = 0, raf = 0, W = 1, H = 1, spin = 0, foot = 74, lap = null; // foot: room kept below the feet for the buttons, px. lap: one slow turn all the way round
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  function place() {
    const h = last?.height || 1.7, z = v.zoom, tall = H / W, span = THREE.MathUtils.lerp(h * 1.13, 0.42, z), need = Math.max(span, THREE.MathUtils.lerp(0.95, 0.36, z) * tall);
    const bar = Math.min(0.3, foot / H) * (1 - z), d = need / (1 - bar) / 2 / Math.tan(cam.fov * Math.PI / 360), y = THREE.MathUtils.lerp(h * 0.49, h * 0.925, z) - v.pan * h * 0.86 * z - need / (1 - bar) * bar / 2;
    cam.position.set(0, y + d * 0.03, d); cam.lookAt(0, y, 0); man.rotation.y = v.yaw; cam.updateMatrixWorld();
    keyView.value.copy(key.position).sub(key.target.position).normalize().transformDirection(cam.matrixWorldInverse);
  }
  let onFrame = () => {};
  // where a height on the body (in shape units) lands on screen, for the measurement labels
  const at = (x, y) => { const p = new THREE.Vector3(x, y, 0).project(cam); return [(p.x + 1) / 2 * W, (1 - p.y) / 2 * H]; };
  const mark = level => at(0, (level - last.m.floor) * last.m.scale / 100)[1];
  function frame() {
    raf = 0; const k = calm.matches ? 1 : 0.16; let moving = false;
    if (spin && !dragging) { go.yaw += spin; spin *= 0.94; if (Math.abs(spin) < 0.0005) spin = 0; moving = true; }
    if (lap) { const now = performance.now(), a = Math.min(lap.left, Math.min(100, now - lap.t) / 6000 * Math.PI * 2); lap.t = now; lap.left -= a; go.yaw += a; v.yaw += a; if (lap.left <= 0) lap = null; moving = true; }
    for (const n in v) { const dv = go[n] - v[n]; if (Math.abs(dv) > 0.0004) { v[n] += dv * k; moving = true; } else v[n] = go[n]; }
    place(); R.render(scene, cam); onFrame(v); if (moving || dragging) wake();
  }
  function wake() { raf ||= requestAnimationFrame(frame); }
  function size() { const r = canvas.getBoundingClientRect(); if (!r.width || !r.height) return; W = r.width; H = r.height; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(W, H, false); cam.aspect = W / H; cam.updateProjectionMatrix(); cancelAnimationFrame(raf); frame(); } // drawn at once: a resized canvas is blank until then
  const ro = new ResizeObserver(size); ro.observe(canvas);
  const lim = () => { go.zoom = Math.min(1, Math.max(0, go.zoom)); go.pan = Math.min(1, Math.max(-0.05, go.pan)); };
  let dragging = false, pinch = 0; const pts = new Map();
  canvas.addEventListener('pointerdown', e => { canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); dragging = true; spin = 0; lap = null; pinch = 0; });
  canvas.addEventListener('pointermove', e => {
    const p = pts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) go.zoom += (d - pinch) / 260; pinch = d; }
    else { const t = dx * Math.PI * 1.6 / Math.max(320, Math.min(W, 700)); go.yaw += t; v.yaw += t; spin = calm.matches ? 0 : t * 0.5; go.pan -= dy / H * 0.6 * go.zoom; }
    lim(); wake();
  });
  const up = e => { pts.delete(e.pointerId); pinch = 0; dragging = pts.size > 0; wake(); };
  canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); go.zoom -= e.deltaY * 0.0012; lim(); wake(); }, { passive: false });
  const near = a => { const t = Math.PI * 2; return a + Math.round((go.yaw - a) / t) * t; };
  return {
    garment, show, wear, body: B, picture, extent, mark, room: id => rooms.get(id), set onFrame(f) { onFrame = f; }, set foot(px) { if (foot !== px) { foot = px; wake(); } }, get last() { return last; },
    // for checking, cm: length of cloth going round a worn garment at a level, its outline, and the girth of the body there
    girth(shape, level) {
      const o = worn.find(o => o.userData.shape === shape)?.userData; if (!o) return null; const { x, g } = o, y = (last.m.levels[level] - last.m.floor) * last.m.scale / 100, use = v => g.main[v] !== 1 && g.main[v] !== 2; let run = 0;
      for (let f = 0; f < g.fv.length; f += 4) { const p = []; for (let k = 0; k < 4; k++) { const a = g.fv[f + k], b = g.fv[f + (k + 1) % 4]; if (!use(a) || !use(b)) continue; const u = x[a * 3 + 1] - y, v = x[b * 3 + 1] - y; if (u * v > 0 || u === v) continue; const t = u / (u - v); p.push([x[a * 3] + (x[b * 3] - x[a * 3]) * t, x[a * 3 + 2] + (x[b * 3 + 2] - x[a * 3 + 2]) * t]); } if (p.length === 2) run += Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); }
      const w = skinNow.w, link = [], kind = []; for (let f = 0; f < B.A.faces.length; f += 4) for (let k = 0; k < 4; k++) { const a = B.A.faces[f + k], b = B.A.faces[f + (k + 1) % 4]; if (a < 13380 && b < 13380) { link.push(a, b); kind.push(0); } } const bm = skinNow.surf.main;
      return [run * 100, around(x, g.link, g.kind, use, y) * 100, around(w, link, kind, v => bm[v] !== 1 && bm[v] !== 2, y) * 100].map(Math.round);
    },
    turn(a) { spin = 0; lap = null; go.yaw += a; wake(); }, face(a) { spin = 0; lap = null; go.yaw = near(a); wake(); },
    zoom(d) { go.zoom += d; lim(); if (!go.zoom) go.pan = 0; wake(); }, look(z, pan = 0) { go.zoom = z; go.pan = pan; wake(); },
    get lapping() { return !!lap; }, lap() { spin = 0; if (lap) lap = null; else if (calm.matches) go.yaw += Math.PI / 2; else lap = { left: Math.PI * 2, t: performance.now() }; wake(); },
    reset() { spin = 0; lap = null; Object.assign(go, home, { yaw: near(home.yaw) }); wake(); },
    snap() { Object.assign(v, go); spin = 0; place(); R.render(scene, cam); onFrame(v); },
  };
}
