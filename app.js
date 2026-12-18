/* ADCR Awards 2027 — главная: слайдер «Зачем участвовать», форма подписки и единый
   фоновый эффект из букв ADCR. Одна система частиц на одном canvas сквозь весь тёмный
   блок: hero (поле у курсора) → «Цифры» (поток справа налево) → «О конкурсе» (сборка в логотип).
   Состояния не переключаются, а плавно сменяют друг друга по весам, зависящим от скролла. */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  var lerp = function (a, b, t) { return a + (b - a) * t; };
  var smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  var rand = function (a, b) { return a + Math.random() * (b - a); };
  var wrap01 = function (v) { return ((v % 1) + 1) % 1; };
  var TAU = Math.PI * 2;

  /* ============================================================ 1. Слайдер «Зачем участвовать» */
  var track = $('#whyTrack'), prevBtn = $('#whyPrev'), nextBtn = $('#whyNext'), countEl = $('#whyCount');
  var segs = $$('#whyProgress .why__seg');
  var slides = track ? $$('.slide', track) : [];
  var slideIdx = 0, slideW = 424, slideGap = 24, maxShift = 0, lastPage = 0;

  function measureSlider() {
    if (!slides.length) return;
    slideW = slides[0].getBoundingClientRect().width;
    slideGap = parseFloat(getComputedStyle(track).gap) || 24;
    var viewport = track.parentElement.getBoundingClientRect().width;
    var padStart = parseFloat(getComputedStyle(track).paddingLeft) || 0;
    var padEnd = parseFloat(getComputedStyle(track).paddingRight) || 0;
    var step = slideW + slideGap;
    maxShift = Math.max(0, padStart + slides.length * slideW + slideGap * (slides.length - 1) + padEnd - viewport);
    /* число страниц = число позиций ленты с учётом прижатия к правому краю:
       при 1440 это 6 позиций из 8 слайдов — пагинатор и счётчик считаем по ним */
    lastPage = Math.max(0, Math.ceil((maxShift - 1) / step));
    if (slideIdx > lastPage) slideIdx = lastPage;
  }
  function paintSlider() {
    if (!slides.length) return;
    var shift = Math.min(slideIdx * (slideW + slideGap), maxShift);
    track.style.transform = 'translate3d(' + (-shift) + 'px,0,0)';
    var pages = lastPage + 1;
    countEl.textContent = ('0' + (slideIdx + 1)).slice(-2) + ' / ' + ('0' + pages).slice(-2);
    prevBtn.disabled = slideIdx === 0;
    nextBtn.disabled = slideIdx === lastPage;
    /* сегментов ровно под число страниц; лишние скрыты на случай других брейкпоинтов */
    segs.forEach(function (s, i) { s.style.display = i < pages ? '' : 'none'; s.classList.toggle('is-on', i <= slideIdx); });
  }
  function goSlide(i) { slideIdx = clamp(i, 0, lastPage); paintSlider(); }
  if (track) {
    prevBtn.addEventListener('click', function () { goSlide(slideIdx - 1); });
    nextBtn.addEventListener('click', function () { goSlide(slideIdx + 1); });
    $('#whySlider').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); goSlide(slideIdx + 1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); goSlide(slideIdx - 1); }
    });
    window.addEventListener('resize', function () { measureSlider(); paintSlider(); });
    measureSlider(); paintSlider();
  }

  /* ============================================================ 2. Подписка */
  var form = $('#subscribeForm');
  if (form) {
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var input = $('#subscribeEmail');
      var ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim());
      input.style.borderColor = ok ? '' : '#BBBCBD';
      input.setCustomValidity(ok ? '' : 'Укажите корректный e-mail');
      if (!ok) { input.reportValidity(); return; }
      input.value = '';
      var btn = form.querySelector('button');
      var was = btn.textContent;
      btn.textContent = 'Готово ✓';
      setTimeout(function () { btn.textContent = was; }, 1800);
    });
  }

  /* ============================================================ 3. Единый фоновый эффект */
  var screen = $('#screen'), hero = $('.hero'), stats = $('.stats'), about = $('.about'), aboutLead = $('.about__lead');
  var markImg = $('.about__mark img'), dot = $('#cursorDot'), cv = $('#screenCanvas');
  if (!screen || !hero || !stats || !about || !cv) return;
  if (reduceMotion) { document.documentElement.classList.add('reduced-motion'); if (markImg) markImg.style.opacity = '1'; return; }

  var ctx = cv.getContext('2d');
  // sizeCanvas вызывается после инициализации ctx — строка 79 ниже
  var GLYPHS = ['A', 'D', 'C', 'R'];
  var FONT_STACK = 'Geist, Inter, system-ui, sans-serif';

  /* ---------- 3.0 смоляная жидкость: волны на фоне под буквами ----------
     Тёмная глянцевая масса: высотное поле — доменно-искажённый fbm (value-noise),
     нормаль даёт широкие мягкие блики на складках (как пластик). Течёт медленно;
     курсор локально «продавливает» и подтягивает жидкость (влияние сглажено). */
  var liquidGL = null;
  var waveCv = document.createElement('canvas');
  var waveCtx = waveCv.getContext('2d');
  var waveImg = null, waveGrid = null, waveTbl = null, waveW = 0, waveH = 0, waveLast = -1e9;
  // направление света и полувектор (единичные)
  var WL = { x: -.3205, y: -.6211, z: .7213 };
  var WH = { x: -.1185, y: -.3555, z: .9271 };
  var WAVE_FREQ = 1.25, WAVE_SPEED = .055;

  function waveNoise(x, y) {
    var ix = Math.floor(x), iy = Math.floor(y);
    var fx = x - ix, fy = y - iy;
    var ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    var a = waveTbl[(ix & 511) + (iy & 511) * 512];
    var b = waveTbl[((ix + 1) & 511) + (iy & 511) * 512];
    var c = waveTbl[(ix & 511) + ((iy + 1) & 511) * 512];
    var d = waveTbl[((ix + 1) & 511) + ((iy + 1) & 511) * 512];
    return a + (b - a) * ux + (c - a) * uy + (a - b + d - c) * ux * uy;
  }
  function waveFbm(x, y, oct) {
    var v = 0, amp = .5;
    for (var k = 0; k < oct; k++) {
      v += amp * waveNoise(x, y);
      var nx = (x * .8 - y * .6) * 2.03 + 11.3;
      var ny = (x * .6 + y * .8) * 2.03 + 5.7;
      x = nx; y = ny; amp *= .5;
    }
    return v;
  }
  // высота жидкости в точке (x,y) — доменно-искажённый fbm
  function waveHeight(x, y, tt) {
    var f = WAVE_FREQ;
    var q1 = waveFbm(x * f + tt * .50, y * f - tt * .32, 2);
    var q2 = waveFbm(x * f + 5.2 + tt * .38, y * f + 1.3 - tt * .27, 2);
    var wx = x * f * 1.5 + (q1 - .375) * 1.7;
    var wy = y * f * 1.5 + (q2 - .375) * 1.7;
    var r1 = waveFbm(wx + tt * .26, wy, 2);
    var r2 = waveFbm(wx, wy + tt * .22, 2);
    var hx = x * f * 1.9 + (r1 - .375) * 1.7;
    var hy = y * f * 1.9 + (r2 - .375) * 1.7;
    return waveFbm(hx, hy, 3);
  }
  function sizeWaves() {
    var w = scene.w || screen.clientWidth, h = scene.h || screen.clientHeight;
    if (!w || !h) return;
    // буфер в 8 раз меньше экрана: смола гладкая, а счёт дешёвый
    var tw = Math.round(clamp(w / 8, 180, 260));
    var th = Math.max(1, Math.round(h * tw / w));
    if (tw === waveW && th === waveH) return;
    waveW = tw; waveH = th;
    waveCv.width = tw; waveCv.height = th;
    waveImg = waveCtx.createImageData(tw, th);
    waveGrid = new Float32Array((tw + 2) * (th + 2));
    if (!waveTbl) {
      waveTbl = new Float32Array(512 * 512);
      var seed = 12345;
      for (var i = 0; i < waveTbl.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        waveTbl[i] = seed / 4294967296;
      }
    }
    waveLast = -1e9;
  }
  function paintWaves(tt) {
    if (!waveImg || !waveGrid || !waveTbl) return;
    var buf = waveImg.data, tw = waveW, th = waveH, gw = tw + 2, gh = th + 2;
    var invTh = 1 / th, cx = (tw - 1) * .5, cy = (th - 1) * .5;
    var i, ix, iy, x, y, row;
    for (iy = 0; iy < gh; iy++) {
      y = (iy - 1 - cy) * invTh;
      row = iy * gw;
      for (ix = 0; ix < gw; ix++) {
        x = (ix - 1 - cx) * invTh;
        waveGrid[row + ix] = waveHeight(x, y, tt);
      }
    }
    var dim = .94 + .06 * Math.sin(tt * 3.1);
    var R = .50, step2 = 2 / th;
    var lx = WL.x, ly = WL.y, lz = WL.z, hx_ = WH.x, hy_ = WH.y, hz_ = WH.z;
    var idx = 0;
    for (iy = 0; iy < th; iy++) {
      row = (iy + 1) * gw + 1;
      for (ix = 0; ix < tw; ix++) {
        var c = row + ix;
        var ddx = (waveGrid[c + 1] - waveGrid[c - 1]) / step2;
        var ddy = (waveGrid[c + gw] - waveGrid[c - gw]) / step2;
        var nx = -ddx * R, ny = -ddy * R;
        var il = 1 / Math.sqrt(nx * nx + ny * ny + 1);
        nx *= il; ny *= il;
        var nz = il;
        var diff = nx * lx + ny * ly + nz * lz; if (diff < 0) diff = 0;
        var sp = nx * hx_ + ny * hy_ + nz * hz_; if (sp < 0) sp = 0;
        var s2 = sp * sp, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s32 = s16 * s16;
        var spec1 = s32 * s16 * s4 * s2;        // sp^55
        var spec2 = s8;                          // sp^8
        var g = (.004 + .012 * diff + .42 * spec1 + .030 * spec2) * dim;
        var v = g > 1 ? 255 : (g * 255) | 0;
        buf[idx] = v; buf[idx + 1] = v;
        var vb = (v * 1.06) | 0; buf[idx + 2] = vb > 255 ? 255 : vb;
        buf[idx + 3] = 255;
        idx += 4;
      }
    }
    waveCtx.putImageData(waveImg, 0, 0);
  }

  /* ---------- 3.0a WebGL-жидкость: полноэкранный шейдер в разрешении экрана ----------
     Мелкие складки из доменно-искажённого fbm, нормаль — через производные h по
     экрану (dFdx/dFdy), поэтому блики остаются чёткими в любом разрешении.
     Жидкость перетекает сама по себе, без реакции на курсор. */
  function initLiquidGL(canvas) {
    var gl = null;
    try {
      gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    } catch (e) { gl = null; }
    if (!gl) return null;

    var VERT = '#version 300 es\nin vec2 aPos;void main(){gl_Position=vec4(aPos,0.0,1.0);}';
    var FRAG = [
      '#version 300 es',
      'precision highp float;',
      'uniform vec2 uRes; uniform float uTime;',
      'out vec4 outColor;',
      'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }',
      'float noise(vec2 p){',
      '  vec2 i = floor(p), f = fract(p);',
      '  vec2 u = f * f * (3.0 - 2.0 * f);',
      '  float a = hash(i);',
      '  float b = hash(i + vec2(1.0, 0.0));',
      '  float c = hash(i + vec2(0.0, 1.0));',
      '  float d = hash(i + vec2(1.0, 1.0));',
      '  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);',
      '}',
      'float fbm(vec2 p){',
      '  float v = 0.0, a = 0.5;',
      '  mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);',
      '  for (int i = 0; i < 4; i++) {',
      '    v += a * noise(p);',
      '    p = rot * p * 2.03 + vec2(11.3, 5.7);',
      '    a *= 0.5;',
      '  }',
      '  return v;',
      '}',
      'void main(){',
      '  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;',
      '  float tt = uTime * 0.055;',
      '  vec2 q = vec2(',
      '    fbm(p * 1.75 + vec2(tt * 0.50, -tt * 0.32)),',
      '    fbm(p * 1.75 + vec2(5.2, 1.3) + vec2(-tt * 0.38, tt * 0.27))',
      '  );',
      '  vec2 r = vec2(',
      '    fbm(p * 2.65 + (q - 0.38) * 1.9 + vec2(tt * 0.26, 0.0)),',
      '    fbm(p * 2.65 + (q - 0.38) * 1.9 + vec2(3.7, 1.9) + vec2(0.0, tt * 0.22))',
      '  );',
      '  float h = fbm(p * 3.9 + (r - 0.38) * 2.0);',
      '  h += 0.30 * fbm(p * 9.3 + (r - 0.38) * 2.2 + vec2(-tt * 0.35, tt * 0.25));',
      '  vec3 n = normalize(vec3(-dFdx(h) * uRes.y * 0.058, -dFdy(h) * uRes.y * 0.058, 1.0));',
      '  vec3 L = normalize(vec3(-0.38, -0.56, 0.74));',
      '  vec3 Hv = normalize(L + vec3(0.0, 0.0, 1.0));',
      '  float diff = max(dot(n, L), 0.0);',
      '  float sp = max(dot(n, Hv), 0.0);',
      '  float spec1 = pow(sp, 46.0) * 0.10;',
      '  float spec2 = pow(sp, 130.0) * 0.05;',
      '  float sheen = pow(sp, 9.0) * 0.020;',
      '  float g = 0.035 + 0.030 * diff + sheen + spec1 + spec2;',
      '  g *= 0.95 + 0.05 * sin(uTime * 0.3);',
      '  vec3 col = vec3(g * 1.0, g * 0.995, g * 0.99);',
      '  outColor = vec4(col, 1.0);',
      '}'
    ].join('\n');

    function compile(type, src) {
      var sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        if (window.console) console.warn('liquid shader:', gl.getShaderInfoLog(sh));
        return null;
      }
      return sh;
    }
    var vs = compile(gl.VERTEX_SHADER, VERT);
    var fs = compile(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return null;
    var prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      if (window.console) console.warn('liquid link:', gl.getProgramInfoLog(prog));
      return null;
    }
    gl.useProgram(prog);
    var buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    var uRes = gl.getUniformLocation(prog, 'uRes');
    var uTime = gl.getUniformLocation(prog, 'uTime');
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);

    var cw = 0, ch = 0;
    return {
      resize: function (w, h) {
        // разрешение почти как CSS-px (до ~3.2 млн пикс.), чтобы складки были чёткими
        var dpr = Math.min(window.devicePixelRatio || 1, 1.25);
        var sc = Math.min(dpr, Math.sqrt(3200000 / Math.max(1, w * h)));
        var nw = Math.max(2, Math.round(w * sc)), nh = Math.max(2, Math.round(h * sc));
        if (nw === cw && nh === ch) return;
        cw = nw; ch = nh;
        canvas.width = cw; canvas.height = ch;
        gl.viewport(0, 0, cw, ch);
      },
      draw: function (time) {
        if (!cw || !ch) return;
        gl.useProgram(prog);
        gl.uniform2f(uRes, cw, ch);
        gl.uniform1f(uTime, time);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    };
  }

  /* ---------- 3.1 геометрия сцены (координаты .screen) ---------- */
  var rail = $('.stats__rail');
  var scene = { w: 0, h: 0, heroH: 0, statsTop: 0, statsBot: 0, statsH: 0, railTop: 0, railBot: 0, aboutTop: 0, logo: null, pts: [] };

  function sizeCanvas() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = screen.clientWidth, h = screen.clientHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    scene.w = w; scene.h = h;
    if (liquidGL) liquidGL.resize(w, h);
    sizeWaves();
  }

  // Контур логотипа ADCR: двухстрочная матрица «AD / CR» по габаритам логотипа из макета
  function buildLogoTargets() {
    var r = markImg.getBoundingClientRect(), sr = screen.getBoundingClientRect();
    var lw = Math.max(40, Math.round(r.width)), lh = Math.max(40, Math.round(r.height));
    scene.logo = { x: r.left - sr.left, y: r.top - sr.top, w: lw, h: lh };
    var sc = 2;
    var off = document.createElement('canvas');
    off.width = lw * sc; off.height = lh * sc;
    var g = off.getContext('2d');
    g.scale(sc, sc);
    g.fillStyle = '#fff'; g.textBaseline = 'top'; g.textAlign = 'left';
    var fs = lh * 0.48;
    g.font = '700 ' + fs + 'px ' + FONT_STACK;
    function drawRow(txt, top) {
      var m = g.measureText(txt).width || 1;
      var sx = (lw * 0.985) / m;
      g.save(); g.translate(0, top); g.scale(sx, 1); g.fillText(txt, 0, 0); g.restore();
    }
    drawRow('AD', lh * 0.005);
    drawRow('CR', lh * 0.505);
    var data = g.getImageData(0, 0, off.width, off.height).data;
    // сетка точек подбирается под размер пула: буквы фонового эффекта сами по себе
    // заполняют контур логотипа, без подложки-SVG
    var cap = scene.w < 720 ? 240 : (scene.w < 1280 ? 520 : 860);
    var pts = [];
    for (var step = 8; step <= 28; step++) {
      pts = [];
      for (var y = Math.floor(step / 2); y < off.height; y += step) {
        for (var x = Math.floor(step / 2); x < off.width; x += step) {
          if (data[(y * off.width + x) * 4 + 3] > 128) {
            pts.push({ x: scene.logo.x + x / sc, y: scene.logo.y + y / sc });
          }
        }
      }
      if (pts.length && pts.length <= cap) break;
    }
    for (var i = pts.length - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0;
      var tmp = pts[i]; pts[i] = pts[j]; pts[j] = tmp;
    }
    scene.pts = pts;
  }

  function measureScene() {
    sizeCanvas();
    var sr = screen.getBoundingClientRect();
    var hr = hero.getBoundingClientRect(), str = stats.getBoundingClientRect(), lr = aboutLead.getBoundingClientRect();
    scene.heroH = hr.bottom - sr.top;
    scene.statsTop = str.top - sr.top;
    scene.statsH = str.height;
    scene.statsBot = str.bottom - sr.top;
    if (rail) { var rr = rail.getBoundingClientRect(); scene.railTop = rr.top - sr.top; scene.railBot = rr.bottom - sr.top; }
    else { scene.railTop = scene.statsTop + 120; scene.railBot = scene.statsBot - 120; }
    buildLogoTargets();
    scene.aboutTop = lr.top - sr.top;
  }
  measureScene();

  /* ---------- 3.2 пул частиц ---------- */
  var pool = [];

  function newParticle(i, w, h) {
    var p = {
      id: i,
      ch: GLYPHS[i % 4],
      seed: Math.random(), seed2: Math.random(), seed3: Math.random(),
      // hero-поле: буквы дрейфуют на месте и видны у курсора
      hx: rand(0, w), hy: rand(0, h),
      vx0: rand(-9, 9), vy0: rand(-11, 11),
      size: rand(8, 16), rot: rand(-.3, .3), vr: rand(-.012, .012),
      alpha: 0, heat: 0,
      // поток в «Цифрах»: летит справа налево
      fx: rand(-w * .2, w), fy: Math.random(),
      flySpeed: rand(8, 20) * rand(.55, 1),
      flySize: rand(10, 20),
      flyRot: rand(-.25, .1),
      depth: rand(.3, 1),
      phase: rand(0, TAU),
      target: null,
      ang: rand(0, TAU), spin: (Math.random() < .5 ? -1 : 1) * rand(1.2, 2.8),
      rad: rand(140, 700), logoSize: rand(6, 9), logoDelay: Math.random() * .42,
      // сглаженные текущие вес и положение буквы
      wFly: 0, wLogo: 0, init: false,
      dx: 0, dy: 0, dsize: 16, drot: 0, dAlpha: 0
    };
    return p;
  }

function layout() {
    measureScene();
    var w = scene.w, h = scene.h;
    var n = w < 720 ? 320 : (w < 1280 ? 620 : 1100);
    while (pool.length < n) pool.push(newParticle(pool.length, w, h));
    pool.length = n;
    var pts = scene.pts;
    for (var i = 0; i < pool.length; i++) {
      var p = pool[i];
      p.target = pts.length ? pts[i % pts.length] : null;
      p.hx = clamp(p.hx, -40, w + 40);
      p.hy = clamp(p.hy, -40, scene.heroH + 40);
      p.flySpeed = lerp(8, 20, p.seed2) * lerp(.55, 1, p.depth);
    }
  }

  /* ---------- 3.3 скролл: веса состояний ----------
     Всё выражено через scrollY, так что переход плавный и обратимый:
     hero → fly:  по мере подъёма блока «Цифры» (на длине ~1 экрана)
     fly  → logo: по мере подъёма блока «О конкурсе» до логотипа (тоже ~1 экран)
     Фазы перекрываются: часть букв уже в потоке, часть ещё в hero и уже в логотипе. */
  var scrollY = window.scrollY || 0, vh = window.innerHeight || 900;
  function onScroll() { scrollY = window.scrollY || 0; }
  window.addEventListener('scroll', onScroll, { passive: true });

  function computeWeights() {
    var sr = screen.getBoundingClientRect();
    var focus = (window.innerHeight || 900) * .5 - sr.top; // точка фокуса (центр окна) в координатах .screen
    // hero → поток: фокус проходит низ hero и середину «Цифр» (переход занимает ~1 экран)
    var fly = smooth(clamp((focus - (scene.heroH - vh * .24)) / (vh * .70), 0, 1));
    // поток → логотип: фокус доходит до блока «О конкурсе» и его логотипа
    var logo = smooth(clamp((focus - (scene.aboutTop - vh * .30)) / (vh * .50), 0, 1));
    return { rawFly: fly, rawLogo: logo };
  }

  /* ---------- 3.4 курсор ---------- */
  var pointer = { x: -9999, y: -9999, has: false, active: false };
  var cursorR = 200;
  function updateDot() {
    if (!dot) return;
    var r = screen.getBoundingClientRect();
    var inside = pointer.has && pointer.y >= r.top && pointer.y <= Math.min(r.bottom, innerHeight) && pointer.x >= r.left && pointer.x <= r.right;
    dot.classList.toggle('is-on', inside);
    dot.classList.toggle('is-light', inside);
    dot.classList.toggle('is-active', inside && pointer.active);
    if (inside) dot.style.transform = 'translate3d(' + pointer.x + 'px,' + pointer.y + 'px,0) scale(' + (pointer.active ? 1 : .72) + ')';
  }
  document.addEventListener('mousemove', function (e) {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.has = true;
    var tg = e.target;
    pointer.active = !!(tg && tg.closest && tg.closest('.hero a, .hero .btn'));
  }, { passive: true });
  document.addEventListener('mouseleave', function () { pointer.has = false; });
  document.addEventListener('touchmove', function (e) { var t = e.touches[0]; if (!t) return; pointer.x = t.clientX; pointer.y = t.clientY; pointer.has = true; }, { passive: true });
  document.addEventListener('touchend', function () { pointer.has = false; });

  /* ---------- 3.5 отрисовка ----------
     Для каждой буквы позиция — взвешенная смесь трёх состояний:
       hero (дрейф + курсор) · fly (летит влево по полосе «Цифр») · logo (спираль к контуру).
     Веса = непрерывные функции scroll; их сумма на букву = 1. Положение сглаживается
     экспоненциальным фильтром (k ~ 4/с), поэтому переход между состояниями выглядит
     как перетекание, а не как подмена. */
  var last = performance.now(), t = 0;

  function tick(now) {
    var dt = Math.min(.05, (now - last) /1000); last = now; t += dt;
    var w = scene.w, h = scene.h;
    if (!w) { requestAnimationFrame(tick); return; }
    var sr = screen.getBoundingClientRect();
    var W = computeWeights();
    updateDot();
    ctx.clearRect(0, 0, w, h);

    if (liquidGL) {
      // WebGL-жидкость: перетекает сама по себе
      liquidGL.draw(t);
    } else {
      // запасной 2D-вариант: ~9 кадров/с
      var nowMs = performance.now();
      if (nowMs - waveLast > 110) { paintWaves(t * WAVE_SPEED); waveLast = nowMs; }
      if (waveW && waveH) {
        ctx.globalAlpha = 1 - .28 * W.rawLogo;
        ctx.drawImage(waveCv, 0, 0, waveW, waveH, 0, 0, w, h);
        ctx.globalAlpha = 1;
      }
    }

    // курсор в координатах сцены
    var curX = pointer.x - sr.left, curY = pointer.y - sr.top;
    var heroActive = pointer.has;

    for (var i = 0; i < pool.length; i++) {
      var p = pool[i];

      // --- веса (с легкой дисперсией по буквам): часть уходит в поток раньше, часть позже
      var flyT = smooth(clamp((W.rawFly * 1.15 - p.seed * .14), 0, 1));
      var logoT = smooth(clamp((W.rawLogo * 1.12 - p.seed * .12), 0, 1));
      // логотип «забирает» букву у потока плавно: wLogo растёт, wFly = flyT·(1 − wLogo)
      p.wLogo = logoT;
      p.wFly = flyT * (1 - logoT);
      var wHero = clamp(1 - p.wFly - p.wLogo, 0, 1);

      // ---------- A. поле hero (дрейф + курсор) ----------
      p.hx += p.vx0 * dt; p.hy += p.vy0 * dt; p.rot += p.vr * dt;
      var d = 9999;
      if (heroActive && curY > -20 && curY < scene.heroH + 20) {
        var dx = p.hx - curX, dy = p.hy - curY;
        d = Math.sqrt(dx * dx + dy * dy);
      }
      var want = d < cursorR ? Math.pow(1 - d / cursorR, 1.6) : 0;
      if (want > 0) {
        var pull = (1 - d / cursorR);
        p.hx -= (p.hx - curX) * pull * dt * 1.1;
        p.hy -= (p.hy - curY) * pull * dt * 1.1;
        p.heat = Math.min(1, p.heat + dt * 2.4);
      } else {
        p.heat = Math.max(0, p.heat - dt * .85);
      }
      p.alpha = Math.max(0, Math.min(.62, p.alpha + (want * .62 - p.alpha) * Math.min(1, dt * 6)));
      if (want === 0) p.alpha *= (1 - dt * 1.35);
      if (p.hx < -40) p.hx = w + 30; else if (p.hx > w + 40) p.hx = -30;
      if (p.hy < -40) p.hy = scene.heroH + 20; else if (p.hy > scene.heroH + 40) p.hy = -30;
      var ax = p.hx, ay = p.hy, aSize = p.size, aRot = p.rot;
      var aAlpha = Math.min(1, p.alpha + p.heat * .14);
      // мягкая нижняя кромка hero: уходя в «Цифры», поле гаснет
      if (p.hy > scene.heroH - 30) aAlpha *= clamp((scene.heroH + 30 - p.hy) / 70, 0, 1);

      // буква летит влево по «бесконечной» ленте; в момент входа в состояние — с той громкости, что была
      p.fx -= p.flySpeed * dt * (0.85 + W.rawFly * 0.55);
      if (p.fx < -70) p.fx = w + rand(10, 240);
      var flowTop = scene.railTop - 150, flowBot = scene.railBot + 150;
      var flowSpan = flowBot - flowTop;
      var fyPos = flowTop + wrap01(p.fy + Math.sin(t * (1.0 + p.depth) + p.phase) * .03) * flowSpan;
      var bx = p.fx, by = fyPos, bSize = p.flySize;
      var bRot = p.flyRot + Math.sin(t * .8 + p.phase) * .1;
      var baseA = p.depth > .85 ? .34 : (p.depth > .55 ? .26 : .16);
      var bAlpha = baseA * clamp(p.wFly * 1.6, 0, 1) * clamp((W.rawFly - .10) * 2.2, 0, 1);

      // ---------- C. логотип ----------
      var cx = 0, cy = 0, cSize = p.logoSize, cRot = 0, cAlpha = 0;
      if (p.target) {
        var local = clamp((W.rawLogo - p.logoDelay) / (1 - p.logoDelay), 0, 1);
        var ex = smooth(local);
        var rad = p.rad * Math.pow(1 - ex, 1.3);
        var ang = p.ang + p.spin * (1 - ex);
        cx = p.target.x + Math.cos(ang) * rad;
        cy = p.target.y + Math.sin(ang) * rad * .74;
        cSize = lerp(p.flySize * .7, p.logoSize, ex);
        cRot = p.flyRot * (1 - ex) * 1.4;
        cAlpha = (0.26 + 0.58 * ex) * clamp(p.wLogo * 1.25, 0, 1);
      }

      // ---------- смесь ----------
      var sum = wHero + p.wFly + p.wLogo;
      if (sum < .002) continue;
      var inv = 1 / sum;
      var tx = (ax * wHero + bx * p.wFly + cx * p.wLogo) * inv;
      var ty = (ay * wHero + by * p.wFly + cy * p.wLogo) * inv;
      var tSize = (aSize * wHero + bSize * p.wFly + cSize * p.wLogo) * inv;
      var tRot = (aRot * wHero + bRot * p.wFly + cRot * p.wLogo) * inv;
      var tAlpha = (aAlpha * wHero + bAlpha * p.wFly + cAlpha * p.wLogo) * inv;

      // инерция положения: экспоненциальный фильтр — состояние «перетекает», а не скачет
      var k = 1 - Math.exp(-dt * 5.5);
      if (!p.init) { p.dx = tx; p.dy = ty; p.dsize = tSize; p.drot = tRot; p.dAlpha = tAlpha; p.init = true; }
      else { p.dx = lerp(p.dx, tx, k); p.dy = lerp(p.dy, ty, k); p.dsize = lerp(p.dsize, tSize, k); p.drot = lerp(p.drot, tRot, k); p.dAlpha = lerp(p.dAlpha, tAlpha, k); }

      if (p.dAlpha < .012) continue;
      if (p.dy < -90 || p.dy > scene.h + 90) continue;
      // цвет: в hero — серый (у курсора светлее), в потоке — глухой серый, в логотипе — белеет к цели
      // белый приглушён: в hero и потоке максимум светло-серый, чтобы буквы не спорили с текстом
      var col;
      if (p.wLogo > .45) col = p.wLogo > .82 ? '#FFFFFF' : '#BBBCBD';
      else if (p.wFly > .45) col = p.depth > .85 ? '#BBBCBD' : (p.depth > .55 ? '#636363' : '#4a4a4a');
      else col = p.heat > .55 ? '#BBBCBD' : '#636363';
      drawGlyph(ctx, p.ch, p.dx, p.dy, p.dsize, p.drot, col, p.dAlpha);
    }

    requestAnimationFrame(tick);
  }

  function drawGlyph(c, ch, x, y, size, rot, color, alpha) {
    c.save();
    c.globalAlpha = clamp(alpha, 0, 1);
    c.translate(x, y);
    c.rotate(rot);
    c.fillStyle = color;
    c.font = '700 ' + Math.max(6, size).toFixed(1) + 'px ' + FONT_STACK;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText(ch, 0, 0);
    c.restore();
  }

/* ---------- 3.6 жизненный цикл ---------- */
  window.addEventListener('resize', function () { vh = innerHeight ||900; layout(); });
  window.addEventListener('load', function () { layout(); if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(layout);

  var liquidCv = $('#liquidCanvas');
  if (liquidCv) liquidGL = initLiquidGL(liquidCv);

  measureScene();
  layout();
  requestAnimationFrame(tick);
})();

/* ============================================================ 4. Отзывы резидентов: бесконечная лента открыток */
(function () {
  'use strict';
  var section = document.getElementById('reviews');
  var field = document.getElementById('reviewsField');
  if (!section || !field) return;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var R = 'assets/reviews/';

  var Q_ALEX = '«Победа в ADCR Awards — это не только статуэтка, но и потенциальное приглашение в профессиональное сообщество ADCR. Преимущества резидентства — закрытые мероприятия и образовательные форматы, подарки от партнёров, специальные предложения и нетворкинг с теми, кто задаёт индустриальную повестку.»';
  var Q_YUR = 'В первую очередь меня с премией «НПБК. Эффективность» связывает близость к стремлению совершенствовать отрасль. Для меня большая честь быть частью Экспертного совета премии «НПБК. Эффективность». Это не просто конкурс, а одно из ключевых направлений для развития маркетинга и бизнеса в России. Ну и, конечно, дружба и убежденность в том, что маркетинг и реклама должны быть не только креативными, но и измеримыми, обоснованными с точки зрения бизнес-результатов. В данной премии важны не красивые обещания и лозунги, а реальные цифры и доказанный вклад в рост компании. Это и большой экспертный состав — доказательная эффективность того, что это основа премии и её главное отличие от других отраслевых наград. Именно поэтому бренды и агентства возвращаются сюда год за годом. Это платформа для диалога на языке бизнес-показателей, где можно не только получить заслуженное признание, но и научиться у лучших, задав новый стандарт для всей отрасли. Командам, которые сомневаются, подавать кейс или нет, я бы сказал одно: сам процесс подготовки заявки — это глубочайший аудит своей работы. Это возможность структурировать победу, понять её истинные причины и превратить успешный проект в методологию, которая будет приносить результаты снова и снова. Не упускайте шанс быть честно оцененными самыми строгими и профессиональными судьями.';
  var Q_PUSH = '«НПБК. Эффективность» — премия, которая выдерживает баланс в оценке результатов и новизне коммуникационных решений в основе кейсов. Участвовать — обязательно, если хотите поделиться успешными проектами и вдохновить другие бренды на новые ориентиры эффективности!';
  var Q_ZHDA = '«НПБК. Эффективность» для меня — это профессиональный маяк. В отличие от некоторых других наград, где часто побеждает креатив ради креатива, здесь в основе лежит строгая аналитика и доказанный бизнес-результат. Как эксперт с большим опытом управления брендами различных индустрий, я ценю именно этот подход. Быть частью жюри — значит участвовать в формировании отраслевого стандарта, когда маркетинг оценивают не по красоте картинки, а по его способности решать реальные бизнес-задачи и приносить измеримую пользу. Победа или даже попадание в шорт-лист «НПБК. Эффективность» — это не просто трофей. Это, своего рода, сертификат качества для инвестора, гендиректора или клиента. Он доказывает, что команда умеет не просто запускать красивые кампании, а достигать конкретных целей: от роста доли рынка до повышения LTV. В мире, где скептицизм к маркетинговым бюджетам высок, такая объективная оценка эффективности становится мощным конкурентным преимуществом и инструментом для защиты инвестиций.';

  /* PEOPLE: фото-параметры приведены к эталонной ширине 329px */
  var PEOPLE = {
    alex: { name: 'Александр Алексеев', role: 'Президент Art Directors<br>Club of Russia', bg: 'card-bg.png', frame: 'stamp-frame.png', photo: 'portrait-alekseev.png', quote: Q_ALEX, pw: 70.817, ph: 75.714, px: 0.54, py: -0.39 },
    yur: { name: 'Юрьева Виолетта', role: 'СМО Natura Siberica', bg: 'card-bg-yuryeva.png', frame: 'stamp-frame-yuryeva.png', photo: 'yuryeva-184.png', quote: Q_YUR, pw: 114.92, ph: 86.24, px: 0.13, py: 6.56 },
    push: { name: 'Пушкина Татьяна', role: 'Бренд-директор Лента', bg: 'card-bg-pushkina.png', frame: 'stamp-frame-pushkina.png', photo: 'zhdanovich-185.png', quote: Q_PUSH, pw: 114.55, ph: 135.80, px: 3.78, py: 30.96 },
    zhda: { name: 'Жданович Оксана', role: 'Директор по маркетингу и<br>клиентскому опыту ИНВИТРО', bg: 'card-bg-zhdanovich.png', frame: 'stamp-frame-zhdanovich.png', photo: 'zhdanovich-186.png', quote: Q_ZHDA, pw: 148.35, ph: 83.52, px: 0.45, py: 0.09 }
  };

  /* 8 открыток в композиции макета 1920×979. Геометрия — в px соответствующего компонента Figma */
  var CARDS = [
    { key: 'alex', x: 262, y: 205.804, w: 329, h: 185.38, q: [17.655, 27.162, 171.121], qs: 6.791, more: 5.093, gap: 10.865,
      stamp: [233.593, 18.454, 77.899, 96.205], win: [240.676, 27.324, 63.021, 72.791], side: [194.208, 5.093, 60.775, 148.712],
      a: [18.33, 20.75, 87.937], nsz: 8.149, rsz: 4.753, rule: 2.716 },
    { key: 'push', x: 868, y: 173, w: 357, h: 201.158, q: [19.158, 29.474, 185.684], qs: 7.368, more: 5.526, gap: 11.789,
      stamp: [253.474, 19.895, 84.528, 104.393], win: [261.159, 29.649, 68.384, 78.985], side: [210.737, 5.526, 65.947, 161.368],
      a: [19.89, 22.264, 95.421], nsz: 8.842, rsz: 5.158, rule: 2.947 },
    { key: 'zhda', x: 1502, y: 174.708, w: 299, h: 168.477, q: [16.045, 24.685, 155.517], qs: 6.171, more: 4.628, gap: 9.874,
      stamp: [212.293, 16.663, 70.796, 87.432], win: [218.73, 24.832, 57.274, 66.153], side: [176.5, 4.628, 55.233, 135.152],
      a: [16.663, 18.99, 79.918], nsz: 7.406, rsz: 4.32, rule: 2.469 },
    { key: 'zhda', x: 456, y: 414, w: 365, h: 205.666, q: [19.587, 30.134, 189.845], qs: 7.53, more: 5.65, gap: 12.05,
      stamp: [259.154, 20.341, 86.423, 106.732], win: [267.011, 30.314, 69.917, 80.755], side: [215.459, 5.65, 67.425, 164.985],
      a: [20.341, 22.267, 97.559], nsz: 9.04, rsz: 5.27, rule: 3.01 },
    { key: 'yur', x: 0, y: 473.189, w: 302, h: 170.167, q: [16.206, 24.933, 157.077], qs: 6.233, more: 4.675, gap: 9.973,
      stamp: [214.423, 16.83, 71.506, 88.31], win: [220.924, 25.082, 57.849, 66.817], side: [178.27, 4.675, 55.787, 136.508],
      a: [16.83, 18.87, 80.72], nsz: 7.48, rsz: 4.363, rule: 2.493 },
    { key: 'alex', x: 1120, y: 509, w: 282, h: 158.898, q: [15.133, 23.282, 146.675], qs: 5.82, more: 4.365, gap: 9.313,
      stamp: [200.223, 15.715, 66.77, 82.461], win: [206.293, 23.42, 54.018, 62.392], side: [166.464, 4.365, 52.093, 127.467],
      a: [15.72, 17.36, 75.375], nsz: 6.985, rsz: 4.074, rule: 2.328 },
    { key: 'yur', x: 216, y: 676, w: 351, h: 197.777, q: [18.836, 28.978, 182.563], qs: 7.24, more: 5.43, gap: 11.58,
      stamp: [249.214, 19.56, 83.108, 102.638], win: [256.77, 29.151, 67.235, 77.658], side: [207.195, 5.433, 64.839, 158.656],
      a: [19.56, 21.51, 93.817], nsz: 8.69, rsz: 5.07, rule: 2.9 },
    { key: 'push', x: 1487, y: 586, w: 444, h: 250.18, q: [23.827, 36.656, 230.935], qs: 9.17, more: 6.87, gap: 14.66,
      stamp: [315.245, 24.904, 105.128, 129.833], win: [324.802, 36.875, 85.049, 98.234], side: [262.093, 6.873, 82.019, 200.694],
      a: [24.745, 27.68, 118.675], nsz: 11.0, rsz: 6.41, rule: 3.67 }
  ];
  var TOTAL = CARDS.length, REF_W = 329, REF_H = 185.38, BASE_W = 1920, BASE_H = 979;

  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mod(a, b) { return ((a % b) + b) % b; }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* Компактная открытка (кнопка): спаны, размеры в px родного компонента; масштаб — transform: scale(--s) */
  function compactHTML(c) {
    var P = PEOPLE[c.key], k = c.w / REF_W;
    return '<span class="rv-card__inner" style="width:' + c.w + 'px;height:' + c.h + 'px;--s:1">' +
      '<img class="rv-card__paper" src="' + R + P.bg + '" alt="">' +
      '<span class="rv-card__body" style="left:' + c.q[0] + 'px;top:' + c.q[1] + 'px;width:' + c.q[2] + 'px;gap:' + c.gap + 'px">' +
        '<span class="rv-card__quote" style="font-size:' + c.qs + 'px">' + esc(P.quote) + '</span>' +
        '<span class="rv-card__more" style="font-size:' + c.more + 'px">Читать полностью</span>' +
      '</span>' +
      '<img class="rv-card__postmark" style="left:' + c.side[0] + 'px;top:' + c.side[1] + 'px;width:' + c.side[2] + 'px;height:' + c.side[3] + 'px" src="' + R + 'stamp-side.png" alt="">' +
      '<span class="rv-card__stamp" style="left:' + c.stamp[0] + 'px;top:' + c.stamp[1] + 'px;width:' + c.stamp[2] + 'px;height:' + c.stamp[3] + 'px">' +
        '<img class="rv-card__stamp-frame" src="' + R + P.frame + '" alt="">' +
        '<span class="rv-card__window" style="left:' + (c.win[0] - c.stamp[0]) + 'px;top:' + (c.win[1] - c.stamp[1]) + 'px;width:' + c.win[2] + 'px;height:' + c.win[3] + 'px">' +
          '<img class="rv-card__photo" src="' + R + P.photo + '" alt="" style="--pw:' + (P.pw * k) + 'px;--ph:' + (P.ph * k) + 'px;--px:' + (P.px * k) + 'px;--py:' + (P.py * k) + 'px">' +
        '</span>' +
      '</span>' +
      '<span class="rv-card__author" style="right:' + c.a[0] + 'px;bottom:' + c.a[1] + 'px;width:' + c.a[2] + 'px;gap:' + c.rule + 'px">' +
        '<span class="rv-card__who">' +
          '<span class="rv-card__name" style="font-size:' + c.nsz + 'px">' + P.name + '</span>' +
          '<span class="rv-card__role" style="font-size:' + c.rsz + 'px">' + P.role + '</span>' +
        '</span>' +
        '<span class="rv-card__rule" style="margin-top:0;background:url(' + R + 'line.png) center/100% 100% no-repeat"></span>' +
      '</span>' +
    '</span>';
  }

  /* Увеличенная открытка: та же эталонная сетка 329×185.38, но в em (1em = ширина / 329) */
  function focusHTML(c) {
    var P = PEOPLE[c.key];
    return '<img class="rv-focus__paper" src="' + R + P.bg + '" alt="">' +
      '<div class="rv-focus__body"><p class="rv-focus__quote">' + esc(P.quote) + '</p></div>' +
      '<img class="rv-focus__postmark" src="' + R + 'stamp-side.png" alt="">' +
      '<div class="rv-focus__stamp">' +
        '<img class="rv-focus__stamp-frame" src="' + R + P.frame + '" alt="">' +
        '<div class="rv-focus__window" style="--pw:' + P.pw + 'em;--ph:' + P.ph + 'em;--px:' + P.px + 'em;--py:' + P.py + 'em">' +
          '<img class="rv-focus__photo" src="' + R + P.photo + '" alt="">' +
        '</div>' +
      '</div>' +
      '<div class="rv-focus__author">' +
        '<div class="rv-focus__who">' +
          '<p class="rv-focus__name">' + P.name + '</p>' +
          '<p class="rv-focus__role">' + P.role + '</p>' +
        '</div>' +
        '<span class="rv-focus__rule"></span>' +
      '</div>';
  }

  /* ---------- состояние ленты ---------- */
  var items = [], fieldW = 0, fieldH = 0, worldW = 1, screenVisible = false, started = false;
  var drift = 0, autoSpeed = 15;          // px/s влево
  var pan = { x: 0, y: 0 }, vel = { x: 0, y: 0 };
  var drag = { on: false, id: null, sx: 0, sy: 0, px: 0, py: 0, moved: 0, lx: 0, ly: 0, lt: 0, vx: 0, vy: 0, captured: false };
  var par = { cur: 0, last: 0 };
  var suppressClick = false;
  var focus = null;   // { idx, wrap, card, trigger, prevItemEl }
  var lastT = performance.now();

  function measure() {
    fieldW = field.clientWidth || 1;
    fieldH = field.clientHeight || 1;
  }

  function build() {
    measure();
    for (var i = 0; i < items.length; i++) items[i].el.remove();
    items = [];
    for (var j = 0; j < TOTAL; j++) {
      var c = CARDS[j];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rv-card';
      btn.setAttribute('data-idx', j);
      btn.setAttribute('aria-label', 'Отзыв: ' + PEOPLE[c.key].name + ', ' + PEOPLE[c.key].role.replace(/<br>/g, ' ') + '. Увеличить');
      btn.innerHTML = compactHTML(c);
      field.appendChild(btn);
      items.push({ el: btn, inner: btn.firstElementChild, card: c, idx: j, x: 0, y: 0, w: 0, h: 0, depth: 0.8, mul: 1 });
    }
    layout(true);
  }

  function layout(initial) {
    measure();
    var mobile = fieldW < 1024;
    if (!mobile) {
      /* десктоп: композиция Figma 1920×979, масштабируемая по ширине; размеры карточек чуть плотнее */
      var ps = fieldW / BASE_W;
      var ss = clamp(fieldW / BASE_W, 0.85, 1.15);
      var ys = fieldH / BASE_H;
      worldW = fieldW;
      for (var i = 0; i < items.length; i++) {
        var it = items[i], c = it.card;
        it.x = c.x * ps;
        it.y = c.y * ys;
        it.w = c.w * ss;
        it.h = it.w * (c.h / c.w);
        it.depth = 0.55 + (c.w - 282) / (444 - 282) * 0.6;
        it.mul = 0.72 + it.depth * 0.52;
        it.period = 0;
      }
    } else {
      /* планшет/мобайл: одна плотная горизонтальная лента открыток */
      var narrow = fieldW <= 720;
      var sc = narrow ? clamp(fieldW * 0.8 / 444, 0.56, 0.78) : clamp(fieldW * 0.8 / 444, 0.72, 1.0);
      var gap = narrow ? Math.max(18, fieldW * 0.055) : Math.max(24, fieldW * 0.03);
      var widths = [], maxH = 0, i;
      for (i = 0; i < items.length; i++) {
        var w = items[i].card.w * sc, h = w * (items[i].card.h / items[i].card.w);
        widths.push([w, h]); if (h > maxH) maxH = h;
      }
      /* свободная полоса между заголовком и подсказкой */
      var fRect = field.getBoundingClientRect();
      var tEl = section.querySelector('.reviews__title');
      var hEl = document.getElementById('reviewsHint');
      var titleBottom = tEl ? tEl.getBoundingClientRect().bottom - fRect.top : (narrow ? 142 : 130);
      var hintReserve = hEl ? Math.max(0, fRect.bottom - hEl.getBoundingClientRect().top) + 4 : 28;
      var bandTop = titleBottom + 8, bandBottom = fieldH - hintReserve;
      var top = bandTop + Math.max(0, (bandBottom - bandTop - maxH) / 2);
      var cursor = gap;
      for (i = 0; i < items.length; i++) {
        var it2 = items[i], c2 = it2.card;
        it2.w = widths[i][0]; it2.h = widths[i][1];
        it2.x = cursor;
        it2.y = top + (maxH - it2.h) / 2;
        it2.depth = 0.55 + (c2.w - 282) / (444 - 282) * 0.5;
        it2.mul = 0.75 + it2.depth * 0.45;
        it2.period = 0;
        cursor += it2.w + gap;
      }
      worldW = cursor;
      for (i = 0; i < items.length; i++) items[i].period = worldW;
    }
    for (var k = 0; k < items.length; k++) {
      var it3 = items[k];
      it3.el.style.width = it3.w.toFixed(2) + 'px';
      it3.el.style.height = it3.h.toFixed(2) + 'px';
      it3.el.style.zIndex = String(10 + Math.round(it3.depth * 10));
      it3.inner.style.setProperty('--s', (it3.w / it3.card.w).toFixed(5));
    }
    if (focus) renderFocus(focus.idx, 0);
    renderStrip(performance.now());
  }

  function renderStrip(now) {
    var tnow = now / 1000;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (focus && focus.idx === it.idx) { it.el.style.opacity = '0'; it.el.style.visibility = 'hidden'; continue; }
      var per = it.period || (worldW + it.w);
      var x = mod(it.x - drift * it.mul - pan.x + it.w, per) - it.w;
      var depthK = it.depth - 0.8;
      x += par.cur * depthK * 0.16;
      var y = it.y + pan.y + par.cur * depthK * 1.45 + Math.sin(tnow * 0.4 + i * 1.7) * 2.6 * it.depth;
      it.el.style.opacity = '';
      it.el.style.transform = 'translate3d(' + x.toFixed(2) + 'px,' + y.toFixed(2) + 'px,0)';
      it.el.style.visibility = (x + it.w > -60 && x < fieldW + 60) ? '' : 'hidden';
    }
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - lastT) / 1000) || 0.016; lastT = now;
    if (screenVisible && !document.hidden) {
      /* параллакс от вертикального скролла страницы */
      var vh = window.innerHeight || 900;
      var rect = field.getBoundingClientRect();
      var prog = clamp((vh / 2 - (rect.top + rect.height / 2)) / ((vh + rect.height) / 2), -1, 1);
      var target = reduceMotion ? 0 : prog * clamp(vh * 0.16, 80, 150);
      if (!par.last) par.last = now;
      var el = clamp((now - par.last) / 16.667, 0.5, 2.5); par.last = now;
      par.cur += (target - par.cur) * (reduceMotion ? 1 : 1 - Math.pow(0.87, el));
      /* авто-дрейф влево */
      if (!reduceMotion && !drag.on && !focus) drift += autoSpeed * dt;
      /* инерция после перетаскивания */
      if (!drag.on) {
        if (Math.abs(vel.x) > 3 || Math.abs(vel.y) > 3) {
          pan.x += vel.x * dt; pan.y += vel.y * dt;
          var damp = Math.pow(0.9, dt * 60);
          vel.x *= damp; vel.y *= damp;
        } else { vel.x = 0; vel.y = 0; }
        if (Math.abs(pan.y) > 0.5) pan.y += (0 - pan.y) * Math.min(1, dt * 2.2);
      }
      renderStrip(now);
    }
    requestAnimationFrame(frame);
  }

  /* ---------- drag (мышь/тач) и горизонтальный скролл ---------- */
  field.addEventListener('pointerdown', function (e) {
    if (focus) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    drag.on = true; drag.id = e.pointerId;
    drag.sx = e.clientX; drag.sy = e.clientY;
    drag.px = pan.x; drag.py = pan.y;
    drag.moved = 0; drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = performance.now();
    drag.vx = 0; drag.vy = 0;
    vel.x = 0; vel.y = 0;
    drag.captured = false;
    field.classList.add('is-dragging');
  });
  field.addEventListener('pointermove', function (e) {
    if (!drag.on || e.pointerId !== drag.id) return;
    var now = performance.now(), dtm = Math.max(1, now - drag.lt);
    drag.vx = (e.clientX - drag.lx) / dtm * 1000;
    drag.vy = (e.clientY - drag.ly) / dtm * 1000;
    drag.lx = e.clientX; drag.ly = e.clientY; drag.lt = now;
    var dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
    drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    /* захват указателя включаем только при реальном перетаскивании,
       чтобы обычный клик по открытке доходил до кнопки */
    if (drag.moved > 5 && !drag.captured) {
      drag.captured = true;
      try { field.setPointerCapture(e.pointerId); } catch (err) { }
    }
    /* инверсия по X: куда тянем — туда и уезжает лента (вправо — лента вправо, влево — влево);
       по Y лента и так следует за пальцем/курсором */
    pan.x = drag.px - dx;
    pan.y = clamp(drag.py + dy * 0.6, -70, 70);
  });
  function endDrag(e) {
    if (!drag.on || (e.pointerId !== undefined && e.pointerId !== drag.id)) return;
    drag.on = false; drag.captured = false; field.classList.remove('is-dragging');
    if (drag.moved > 7) {
      suppressClick = true;
      setTimeout(function () { suppressClick = false; }, 60);
      /* инерция в ту же сторону, что и движение ленты при инвертированном drag */
      vel.x = -clamp(drag.vx, -1400, 1400);
      vel.y = clamp(drag.vy, -900, 900) * 0.25;
    }
  }
  field.addEventListener('pointerup', endDrag);
  field.addEventListener('pointercancel', endDrag);
  window.addEventListener('pointerup', endDrag);
  field.addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.rv-card') : null;
    if (!btn) return;
    if (suppressClick) { e.preventDefault(); e.stopPropagation(); return; }
    openFocus(parseInt(btn.getAttribute('data-idx'), 10), btn);
  }, true);
  field.addEventListener('wheel', function (e) {
    if (focus) return;
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY) * 0.6) {
      /* та же инверсия, что и при перетаскивании: вправо по колесу/тачпаду — лента вправо */
      pan.x += e.deltaX;
      e.preventDefault();
    }
  }, { passive: false });

  /* ---------- увеличенный просмотр ---------- */
  function focusWidth() {
    var vw = window.innerWidth, vh = window.innerHeight;
    if (vw <= 720) return Math.max(260, vw - 36);
    return Math.max(320, Math.min(1080, vw - 72, vh * 0.68 * (REF_W / REF_H)));
  }

  function renderFocus(idx, dir) {
    if (!focus) return;
    var c = CARDS[idx], fw = focusWidth();
    focus.card.style.setProperty('--fs', (fw / REF_W).toFixed(4) + 'px');
    focus.card.innerHTML = focusHTML(c);
    focus.card.classList.remove('is-enter-next', 'is-enter-prev');
    if (dir) {
      void focus.card.offsetWidth;
      focus.card.classList.add(dir > 0 ? 'is-enter-next' : 'is-enter-prev');
    }
    focus.idx = idx;
    var cnt = focus.wrap.querySelector('[data-rv-count]');
    if (cnt) cnt.textContent = pad(idx + 1) + ' / ' + pad(TOTAL);
    var body = focus.card.querySelector('.rv-focus__body');
    if (body) {
      body.scrollTop = 0;
      requestAnimationFrame(function () {
        if (body.scrollHeight > body.clientHeight + 2) body.classList.add('is-scrollable');
      });
    }
  }

  function openFocus(idx, trigger) {
    if (focus) return;
    var wrap = document.createElement('div');
    wrap.className = 'rv-focus';
    wrap.setAttribute('aria-hidden', 'false');
    wrap.innerHTML = '<div class="rv-focus__backdrop" data-rv-close></div>' +
      '<div class="rv-focus__dialog" role="dialog" aria-modal="true" aria-label="Отзыв резидента">' +
        '<div class="rv-focus__card" tabindex="0" aria-label="Текст отзыва"></div>' +
        '<div class="rv-focus__controls">' +
          '<button type="button" class="rv-focus__nav" data-rv-prev aria-label="Предыдущий отзыв">←</button>' +
          '<span class="rv-focus__count" data-rv-count aria-live="polite"></span>' +
          '<button type="button" class="rv-focus__nav" data-rv-next aria-label="Следующий отзыв">→</button>' +
          '<button type="button" class="rv-focus__close" data-rv-close>Закрыть ✕</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(wrap);
    document.body.classList.add('rv-lock');
    focus = { idx: idx, wrap: wrap, card: wrap.querySelector('.rv-focus__card'), trigger: trigger || document.activeElement, prevItem: null };
    renderFocus(idx, 0);
    var prev = items[idx]; if (prev) { focus.prevItem = prev; prev.el.style.opacity = '0'; prev.el.style.visibility = 'hidden'; }
    requestAnimationFrame(function () { wrap.classList.add('is-open'); });
    var closeBtn = wrap.querySelector('.rv-focus__close');
    if (closeBtn) closeBtn.focus({ preventScroll: true });

    wrap.addEventListener('click', function (e) {
      if (!focus) return;
      if (e.target.closest('[data-rv-close]')) { closeFocus(); return; }
      if (e.target.closest('[data-rv-prev]')) { stepFocus(-1); return; }
      if (e.target.closest('[data-rv-next]')) { stepFocus(1); return; }
    });
    /* свайп на тач-устройствах */
    var tx = 0, ty = 0, tracking = false;
    wrap.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      if (e.target.closest('button')) return;
      tracking = true; tx = e.clientX; ty = e.clientY;
    });
    wrap.addEventListener('pointerup', function (e) {
      if (!tracking) return; tracking = false;
      var dx = e.clientX - tx, dy = e.clientY - ty;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) stepFocus(dx < 0 ? 1 : -1);
    });
  }

  function stepFocus(dir) {
    if (!focus) return;
    if (focus.prevItem) { focus.prevItem.el.style.opacity = ''; focus.prevItem.el.style.visibility = ''; }
    var idx = (focus.idx + dir + TOTAL) % TOTAL;
    renderFocus(idx, dir);
    var it = items[idx];
    if (it) { focus.prevItem = it; it.el.style.opacity = '0'; it.el.style.visibility = 'hidden'; }
  }

  function closeFocus() {
    if (!focus) return;
    var f = focus; focus = null;
    if (f.prevItem) { f.prevItem.el.style.opacity = ''; f.prevItem.el.style.visibility = ''; }
    f.wrap.classList.remove('is-open');
    document.body.classList.remove('rv-lock');
    setTimeout(function () { if (f.wrap.parentNode) f.wrap.parentNode.removeChild(f.wrap); }, reduceMotion ? 0 : 320);
    if (f.trigger && f.trigger.focus) { try { f.trigger.focus({ preventScroll: true }); } catch (err) { } }
  }

  document.addEventListener('keydown', function (e) {
    if (!focus) return;
    if (e.key === 'Escape') { e.preventDefault(); closeFocus(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); stepFocus(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); stepFocus(-1); }
    else if (e.key === 'Tab') {
      var nodes = focus.wrap.querySelectorAll('button, [tabindex="0"]');
      if (!nodes.length) return;
      var first = nodes[0], last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  var rsz;
  window.addEventListener('resize', function () {
    clearTimeout(rsz);
    rsz = setTimeout(function () { if (started) layout(false); }, 140);
  });

  function start() {
    if (started) return; started = true;
    build();
    requestAnimationFrame(frame);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (en) {
        screenVisible = en[0].isIntersecting;
        if (!screenVisible && focus) closeFocus();
      }, { rootMargin: '200px 0px', threshold: 0 }).observe(field);
    } else screenVisible = true;
    window.addEventListener('load', function () { if (started && !focus) layout(false); }, { once: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();

/* ============================================================ 5. Категории и требования: переворот карточек */
(function () {
  'use strict';
  var cards = document.querySelectorAll('.cat-card');
  if (!cards.length) return;
  var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  function setFlip(card, on) {
    card.classList.toggle('is-flipped', on);
    card.setAttribute('aria-expanded', on ? 'true' : 'false');
  }

  Array.prototype.forEach.call(cards, function (card) {
    card.setAttribute('aria-expanded', 'false');
    card.addEventListener('pointerdown', function (e) {
      /* клик по ссылке «Подробнее» на обороте — не переворачиваем */
      if (e.target.closest && e.target.closest('.cat-card__more')) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      card._flip = true;
    });
    card.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('.cat-card__more')) return;
      card._flip = false;
      setFlip(card, !card.classList.contains('is-flipped'));
    });
    card.addEventListener('pointercancel', function () { card._flip = false; });
    card.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
      if (e.target !== card) return;
      e.preventDefault();
      setFlip(card, !card.classList.contains('is-flipped'));
    });
    if (reduceMotion) card.classList.remove('is-flipped');
  });

  /* на тач-устройствах, где hover «залипает», переворот управляется только кликом/тапом */
  var hoverQuery = window.matchMedia ? window.matchMedia('(hover: hover)') : null;
  function syncHover() {
    var hover = !hoverQuery || hoverQuery.matches;
    Array.prototype.forEach.call(cards, function (card) {
      if (hover) return;
      card.classList.remove('is-flipped');
    });
  }
  if (hoverQuery && hoverQuery.addEventListener) hoverQuery.addEventListener('change', syncHover);
  syncHover();

  /* при reduced-motion показываем оборот без анимации, если карточка «flipped» */
  if (reduceMotion) {
    Array.prototype.forEach.call(cards, function (card) {
      card.addEventListener('mouseenter', function () { card.classList.add('is-flipped'); });
      card.addEventListener('mouseleave', function () { card.classList.remove('is-flipped'); });
    });
  }
})();


/* ============================================================ 6. Появление элементов при скролле */
(function () {
  'use strict';
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var items = Array.prototype.slice.call(document.querySelectorAll('[data-reveal], [data-reveal-group]'));
  if (!items.length) return;
  if (reduce || !('IntersectionObserver' in window)) {
    items.forEach(function (el) { el.classList.add('is-in'); });
    return;
  }
  /* заголовок: каждое слово — отдельный элемент, чтобы текст «поднимался» по словам */
  function splitTitle(el) {
    var k = 0;
    (function walk(node) {
      Array.prototype.slice.call(node.childNodes).forEach(function (n) {
        if (n.nodeType === 3) {
          var frag = document.createDocumentFragment();
          n.nodeValue.split(/(\s+)/).forEach(function (part) {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
            var w = document.createElement('span'); w.className = 't-w';
            var i = document.createElement('span'); i.className = 't-i'; i.textContent = part;
            i.style.setProperty('--k', k++);
            w.appendChild(i); frag.appendChild(w);
          });
          node.replaceChild(frag, n);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') {
          walk(n);
        }
      });
    })(el);
  }
  items.forEach(function (el) {
    if (el.getAttribute('data-reveal') === 'title') splitTitle(el);
    if (!el.hasAttribute('data-reveal-group')) return;
    Array.prototype.forEach.call(el.children, function (k, i) { k.style.setProperty('--reveal-delay', (i * 90) + 'ms'); });
  });
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      e.target.classList.add('is-in');
      io.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  items.forEach(function (el) { io.observe(el); });
})();

/* ============================================================ 7. Подвал наплывает на последний блок */
(function () {
  'use strict';
  var footer = document.getElementById('footer');
  var last = document.getElementById('partners');
  if (!footer || !last) return;
  var reduce = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var root = document.documentElement;
  var target = 0, cur = 0, raf = 0;

  function measure() {
    var cs = getComputedStyle(root);
    var ov = parseFloat(cs.getPropertyValue('--overlap')) || 0;
    var fh = footer.offsetHeight || 600;
    target = Math.min(ov, fh * 0.5);
  }
  /* 1 — подвал вот-вот въедет в экран, 0 — подвал дошёл до конца документа */
  function progress() {
    var vh = window.innerHeight || 900;
    var fh = footer.offsetHeight || 600;
    var top = footer.offsetTop - (window.scrollY || window.pageYOffset || 0);
    var p = (vh - top) / fh;
    return p < 0 ? 0 : p > 1 ? 1 : p;
  }
  function value() {
    var p = progress();
    return target * (1 - (p * p * (3 - 2 * p)));
  }
  function tick() {
    raf = 0;
    var v = value();
    cur += (v - cur) * (reduce ? 1 : 0.16);
    if (Math.abs(v - cur) < 0.15) cur = v;
    footer.style.setProperty('--fs', cur.toFixed(2) + 'px');
    if (Math.abs(v - cur) > 0.05) raf = requestAnimationFrame(tick);
  }
  function wake() { if (!raf) raf = requestAnimationFrame(tick); }

  measure();
  cur = value();
  footer.style.setProperty('--fs', cur.toFixed(2) + 'px');
  window.addEventListener('scroll', wake, { passive: true });
  window.addEventListener('resize', function () { measure(); wake(); });
  window.addEventListener('load', function () { measure(); wake(); });

  /* колёсико над подвалом продолжает двигать страницу (обычная позиция подвала), а результат плавно гаснет */
  var anchor = null, prog = false;
  window.addEventListener('wheel', function (e) {
    var r = footer.getBoundingClientRect();
    var vh = window.innerHeight || 900;
    /* подвал уже в кадре и лежит поверх партнёров */
    if (r.top > vh || r.top < 0) return;
    if (!(e.target && e.target.closest && e.target.closest('.footer'))) return;
    var maxY = document.documentElement.scrollHeight - vh;
    if (anchor === null || Math.abs(anchor - (window.scrollY || 0)) > 2) anchor = window.scrollY || 0;
    anchor = anchor + e.deltaY;
    if (anchor < 0) anchor = 0;
    if (anchor > maxY) anchor = maxY;
    e.preventDefault();
    prog = true;
    if (Math.abs(anchor - (window.scrollY || 0)) > 0.5) window.scrollTo({ top: anchor, left: 0, behavior: 'instant' });
  }, { passive: false });
  window.addEventListener('scroll', function () {
    if (prog) { prog = false; return; }
    anchor = null;
  }, { passive: true });
})();
