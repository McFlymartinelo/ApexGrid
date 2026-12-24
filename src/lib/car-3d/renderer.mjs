import { AMBIENT_OCCLUSION } from "./ambient-occlusion.mjs";
import { buildCar } from "./geometry.mjs";
import { LIVERIES } from "./liveries.mjs";
import { SPONSORS } from "./sponsors.mjs";

const AO_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const AO_VALUES = Float32Array.from(
  AMBIENT_OCCLUSION,
  (c) => (AO_ALPHABET.indexOf(c) / 63) ** 2,
);

// One car weighs about 4 MB of vertices, so only the last few are kept.
const MAX_CACHED_CARS = 3;
const cache = new Map();

function carGeometry(key) {
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const groups = buildCar(key, LIVERIES[key]),
    out = {};
  for (const name in groups) {
    if (name === "_n") continue;
    const s = groups[name];
    out[name] = {
      p: new Float32Array(s.p),
      n: new Float32Array(s.n),
      c: new Float32Array(s.c),
      o: Float32Array.from(s.b, (b) => AO_VALUES[b]),
      i: new Uint16Array(s.i),
    };
  }
  const q = 420;
  out.ground = {
    p: new Float32Array([-q, 0, -q, q, 0, -q, q, 0, q, -q, 0, q]),
    n: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
    c: new Float32Array(16),
    o: new Float32Array(4),
    i: new Uint16Array([0, 2, 1, 0, 3, 2]),
  };
  cache.set(key, out);
  if (cache.size > MAX_CACHED_CARS) cache.delete(cache.keys().next().value);
  return out;
}

/** Dependency-free WebGL viewer for one car. See renderer.d.mts for the API. */
export class Car3D {
  constructor(cv, opt) {
    this.cv = cv;
    this.o = opt || {};
    this.yaw = 0;
    this.pitch = 0.3;
    this.dist = 1;
    this.t = { yaw: 0, pitch: 0.3, dist: 1, tx: 0, ty: 30, tz: 0 };
    this.tx = 0;
    this.ty = 30;
    this.tz = 0;
    this.ghost = 0;
    this.tg = 0;
    this.flap = 0;
    this.tf = 0;
    this.sel = "";
    this.dead = false;
    const gl = (this.gl = cv.getContext("webgl", {
      antialias: true,
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
    }));
    if (!gl) return;
    const rot =
      "uniform vec3 pv;uniform float an;vec3 r(vec3 v){float s=sin(an),k=cos(an);return vec3(v.x,v.y*k-v.z*s,v.y*s+v.z*k);}";
    const vs =
      "attribute vec3 p;attribute vec3 n;attribute vec4 c;attribute float o;uniform mat4 vp;" +
      rot +
      "varying vec3 P;varying vec3 N;varying vec3 M;varying vec4 C;varying vec3 O;varying float A;void main(){vec3 q=r(p-pv)+pv;O=p;P=q;N=r(n);M=n;C=c;A=o;gl_Position=vp*vec4(q,1.);}";
    // The liveries are drawn from z = -96; the nose reaches -113, so the shader
    // stretches everything ahead of z = -30 (-190 once centred) over it. The
    // chassis hidden between the sidepods keeps the colour ahead of them, and
    // the nose never reads the front wing, painted from x = 12.
    const fs = `precision highp float;varying vec3 P;varying vec3 N;varying vec3 M;varying vec4 C;varying vec3 O;varying float A;uniform vec3 eye,team,cam,sa,sb,sl;uniform sampler2D tex,shm;uniform float al,hi,gr,fl,sw;
    float sd(vec2 u){vec4 v=texture2D(shm,u);return dot(v,vec4(1.,1./255.,1./65025.,1./16581375.));}
    float shade(vec3 p,float rad,float bias){vec2 u=vec2(dot(p,sa),dot(p,sb))/620.+.5;float z=.5-dot(p,sl)/900.-bias;float s=0.;for(int i=0;i<4;i++)for(int j=0;j<4;j++){vec2 o=(vec2(float(i),float(j))-1.5)*rad;s+=step(z,sd(u+o));}return s/16.;}
    float strip(vec2 p,vec2 c,vec2 b,float s){vec2 d=abs(p-c)-b;return (1.-smoothstep(-s,s,d.x))*(1.-smoothstep(-s,s,d.y));}
    vec3 env(vec3 r,float g){float s=mix(.55,.05,g);vec3 c=mix(vec3(.012,.014,.02),vec3(.16,.18,.23),smoothstep(-.12,.55,r.y));c+=vec3(.20,.23,.30)*exp(-abs(r.y-.10)*9.);if(r.y>.02){vec2 p=r.xz/r.y;c+=vec3(2.3,2.25,2.15)*strip(p,vec2(.55,0.),vec2(.20,2.4),s)+vec3(1.5,1.6,1.8)*strip(p,vec2(-.85,0.),vec2(.16,2.6),s)+vec3(.8,.85,.95)*strip(p,vec2(3.6,.2),vec2(.8,4.),s*2.5)+vec3(.8,.9,1.1)*strip(p,vec2(-3.6,-.2),vec2(.7,4.),s*2.5)+vec3(.9)*strip(p,vec2(0.,-3.2),vec2(2.2,.5),s*2.);}return c;}
    void main(){
      if(gr>.5){vec2 q=abs(P.xz-vec2(0.,-10.))-vec2(58.,208.);float d=length(max(q,0.));vec2 w=vec2(abs(P.x)-79.,min(abs(P.z+160.),abs(P.z-180.)));float cw=(1.-smoothstep(6.,34.,length(max(abs(w)-vec2(12.,4.),0.))));float s=1.-shade(P,.0042,.002);float a=max(max(s*.62,(1.-smoothstep(-6.,60.,d))*.72),cw*.86);float R=length(P.xz);float on=dot(team,team)<.001?0.:1.;float ring=on*(1.-smoothstep(0.,1.4,abs(R-310.)))*.38;float disc=on*(1.-smoothstep(120.,420.,R))*.085;gl_FragColor=vec4(team*(ring+disc)*(1.-a),max(a*(1.-smoothstep(300.,400.,R)),ring*.5+disc));return;}
      vec3 V=normalize(eye-P),n=normalize(N);float ff=gl_FrontFacing?1.:-1.;n*=ff;float my=normalize(M).y*ff;float m=C.a;vec3 b=C.rgb;float g=.9,co=1.,mt=0.,ds=1.,em=0.;
      float mx=M.x*ff,sx=abs(O.x)>30.&&abs(mx)>.3?mx:O.x;
      if(m<3.5){if(m<1.5)sx=O.x;float zl=O.z<-190.?-190.+(O.z+190.)*.79:O.z;if(m<1.5&&abs(O.x)<32.&&O.y<50.&&O.z<14.)zl=min(zl,-41.);float z=(zl+256.)/512.,up=m>2.5?1.:(m>1.5?0.:smoothstep(.60,.74,my)*(O.y<66.&&O.z>-36.&&m<2.5?0.:1.));float xl=m<1.5&&O.z<-179.?clamp(O.x,-11.4,11.4):O.x;vec3 t=texture2D(tex,vec2(z,((xl+64.)*4.)/2048.)).rgb;float fy=(512.+(112.-clamp(O.y,.5,111.5))*4.+(sx>0.?0.:448.))/2048.;vec3 f=texture2D(tex,vec2(z,fy)).rgb;b=mix(f,t,up);mt=fl;if((m>2.5||m<1.5)&&my<-.35&&(m>2.5||O.y<30.)||m>2.5&&O.y<30.&&abs(O.x)<13.){b=vec3(.075,.08,.09);mt=0.;g=.7;}}
      else if(m<4.5){g=.62;co=.75;}else if(m<5.5){g=.15;co=.22;b=vec3(.115,.118,.125);}else if(m<6.5){g=.72;mt=1.;}else if(m<7.5){g=.88;}else if(m<8.5){em=1.;}else if(m<9.5){b=O.y>70.&&O.y<92.&&abs(O.x)<2.4&&my>.2?mix(team,vec3(.02),.25):(O.y<72.?vec3(.05,.055,.065):cam);}else if(m<10.5){g=.2;co=.2;}else if(m<11.5){g=1.;co=1.8;}else{g=.86;b=texture2D(tex,vec2((O.z+256.)/512.,(1408.+(48.-clamp(O.y,.5,47.5))*4.+(sx>0.?0.:192.))/2048.)).rgb;}
      if(hi<0.)b=mix(b,vec3(0.,.90,.82),.75);b=pow(b,vec3(2.2));
      float ao=clamp(A*1.35,0.,1.);ao=mix(ao,1.,.04);float nl=dot(n,sl),s=nl>0.?shade(P+n*1.1,.0011,.0022):0.;vec3 L2=normalize(vec3(-.8,.38,.45));
      vec3 amb=mix(vec3(.10,.105,.12),vec3(.50,.53,.60),n.y*.5+.5)*ao;float d2=max(dot(n,L2),0.)*ao;
      vec3 c=b*(1.-mt*.45)*(amb+vec3(1.18,1.13,1.05)*max(nl,0.)*s+vec3(.34,.40,.50)*d2);
      vec3 H=normalize(sl+V);float nh=max(dot(n,H),0.),nv=max(dot(n,V),0.);vec3 R=reflect(-V,n);
      if(mt>0.)c+=b*mt*(env(R,.1)*.62*ao+vec3(1.4)*pow(nh,14.)*s);
      float F=.045+.72*pow(1.-nv,5.);float occ=ao*mix(.55,1.,ao);c+=env(R,g)*F*co*occ*(g>.5?1.15:.6);c+=vec3(1.)*pow(nh,mix(12.,420.,g*g))*mix(.05,1.3,g*g)*co*s*F*6.;
      c+=b*(hi<0.?.35:hi*.9);
      float pk=max(c.r,max(c.g,c.b));c*=.98*(pk<.6?1.:(.6+.4*(1.-exp(-(pk-.6)/.4)))/pk);c=mix(c,vec3(max(c.r,max(c.g,c.b))),clamp((pk-1.)*.06,0.,.5));if(em>0.)c=b;c=pow(clamp(c,0.,1.),vec3(1./2.2));
      float a=al;if(al<.99){float e=pow(1.-nv,2.);a=mix(al,min(1.,al+.55),e);}gl_FragColor=vec4(c*a,a);}`;
    const sv =
        "attribute vec3 p;uniform vec3 sa,sb,sl;" +
        rot +
        "varying float Z;void main(){vec3 q=r(p-pv)+pv;Z=.5-dot(q,sl)/900.;gl_Position=vec4(dot(q,sa)/310.,dot(q,sb)/310.,Z*2.-1.,1.);}",
      sf =
        "precision highp float;varying float Z;void main(){vec4 e=fract(Z*vec4(1.,255.,65025.,16581375.));e-=e.yzww*vec4(1./255.,1./255.,1./255.,0.);gl_FragColor=e;}";
    const sh = (t, s) => {
      const x = gl.createShader(t);
      gl.shaderSource(x, s);
      gl.compileShader(x);
      if (!gl.getShaderParameter(x, gl.COMPILE_STATUS))
        console.error(gl.getShaderInfoLog(x));
      return x;
    };
    const prog = (v, f, U) => {
      const p = gl.createProgram();
      gl.attachShader(p, sh(gl.VERTEX_SHADER, v));
      gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f));
      ["p", "n", "c", "o"].forEach((a, i) => gl.bindAttribLocation(p, i, a));
      gl.linkProgram(p);
      const u = {};
      U.forEach((x) => (u[x] = gl.getUniformLocation(p, x)));
      return { p, u };
    };
    this.main = prog(vs, fs, [
      "vp",
      "pv",
      "an",
      "eye",
      "tex",
      "shm",
      "al",
      "hi",
      "gr",
      "team",
      "cam",
      "fl",
      "sa",
      "sb",
      "sl",
    ]);
    this.shp = prog(sv, sf, ["pv", "an", "sa", "sb", "sl"]);
    this.on = this.main;
    const S = (this.SR = this.o.small ? 1024 : 2048),
      sl = [0.4, 0.86, -0.32],
      ln = Math.hypot(...sl);
    this.sl = sl.map((v) => v / ln);
    const a = [this.sl[2], 0, -this.sl[0]],
      la = Math.hypot(...a);
    this.sa = a.map((v) => v / la);
    const [q, w] = [this.sl, this.sa];
    this.sb = [
      q[1] * w[2] - q[2] * w[1],
      q[2] * w[0] - q[0] * w[2],
      q[0] * w[1] - q[1] * w[0],
    ];
    this.st = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.st);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      S,
      S,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      null,
    );
    [
      [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
      [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ].forEach(([k, v]) => gl.texParameteri(gl.TEXTURE_2D, k, v));
    this.fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.COLOR_ATTACHMENT0,
      gl.TEXTURE_2D,
      this.st,
      0,
    );
    const rb = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, S, S);
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.RENDERBUFFER,
      rb,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.tx2 = gl.createTexture();
    this.lv = document.createElement("canvas");
    this.m = {};
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (let i = 0; i < 4; i++) gl.enableVertexAttribArray(i);
    cv.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (this.stopped) return;
      this.dead = true;
      if (this.o.onLost) this.o.onLost();
    });
  }
  shape(key) {
    if (this.key === key) return;
    this.key = key;
    const gl = this.gl,
      G = carGeometry(key);
    for (const g in G) {
      const s = G[g],
        o =
          this.m[g] ||
          (this.m[g] = {
            p: gl.createBuffer(),
            n: gl.createBuffer(),
            c: gl.createBuffer(),
            o: gl.createBuffer(),
            i: gl.createBuffer(),
          });
      ["p", "n", "c", "o"].forEach((q) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, o[q]);
        gl.bufferData(gl.ARRAY_BUFFER, s[q], gl.STATIC_DRAW);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, o.i);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, s.i, gl.STATIC_DRAW);
      o.l = s.i.length;
    }
  }
  paint(key, num, cam, team) {
    const gl = this.gl;
    if (!gl) return;
    this.shape(key);
    const L = LIVERIES[key],
      // Partner names need the finer texture on a large screen; phones keep
      // the light one.
      q = this.o.small
        ? 0.5
        : window.innerWidth >= 768 && gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 4096
          ? 2
          : 1,
      c = this.lv;
    c.width = c.height = 2048 * q;
    const x = c.getContext("2d");
    const grad = (a, b, cs) => {
      const g = x.createLinearGradient(a, 0, b, 0);
      cs.forEach((k, i) => g.addColorStop(i / (cs.length - 1), k));
      return g;
    };
    const rg = (y0, h, m, f) => {
      x.save();
      x.setTransform(q, 0, 0, q, 0, 0);
      x.beginPath();
      x.rect(0, y0, 2048, h);
      x.clip();
      x.fillStyle = L.b;
      x.fillRect(0, y0, 2048, h);
      x.transform(...m);
      f((k, d) => {
        x.fillStyle = k;
        x.fill(new Path2D(d));
      }, grad);
      x.restore();
    };
    const txt = (s, m, z, v, col) => {
      x.save();
      x.setTransform(q, 0, 0, q, 0, 0);
      x.transform(...m);
      x.fillStyle = col;
      x.font = "italic 900 " + z + "px " + (this.o.font || "Inter, sans-serif");
      x.textAlign = "center";
      x.fillText(s, 0, v);
      x.restore();
    };
    [-1, 1].forEach((s) =>
      rg(s > 0 ? 256 : 0, 256, [4, 0, 0, 4 * s, 384, 256], (d, g) =>
        L.T(d, g, s > 0 ? 1 : 0),
      ),
    );
    [1, 0].forEach((s) =>
      rg(s ? 512 : 960, 448, [4, 0, 0, -4, 384, s ? 960 : 1408], (d, g) =>
        L.F(d, g, s),
      ),
    );
    // Front endplates and floor boards: two 48 cm high strips, right then left.
    x.setTransform(q, 0, 0, q, 0, 0);
    x.fillStyle = L.ep;
    x.fillRect(0, 1408, 600, 384);
    x.fillStyle = "#1D2025";
    x.fillRect(600, 1408, 1448, 384);
    const name = ([area, s, z, pos, size, col, o = {}]) => {
      const at = 384 + z * 4,
        draw = (m, r) => {
          x.save();
          x.setTransform(q, 0, 0, q, 0, 0);
          x.transform(...m);
          x.rotate(r);
          if (o.bg) {
            x.fillStyle = o.bg[0];
            x.beginPath();
            x.arc(0, 0, o.bg[1], 0, 7);
            x.fill();
          }
          x.fillStyle = col;
          // Large type then scaled down: browsers clamp tiny font sizes.
          x.scale(size / 100, size / 100);
          x.font =
            (o.i ? "italic " : "") +
            "800 100px " +
            (o.f || this.o.font || "Inter, Arial, sans-serif");
          x.textAlign = "center";
          x.textBaseline = "middle";
          if (o.w) x.fillText(s, 0, 4, (o.w * 100) / size);
          else x.fillText(s, 0, 4);
          x.restore();
        };
      if (area === "N" || area === "R")
        draw([0, -4, -4, 0, at, 256 - pos * 4], 0);
      else if (area === "W")
        for (const d of [-1, 1])
          draw([0, -4, -4, 0, 384 - 65 * 4, 256 - d * pos * 4], d * -0.36);
      else
        for (const d of [1, 0]) {
          if (o.o !== undefined && o.o !== d) continue;
          const y0 = area === "E" ? (d ? 1600 : 1792) : d ? 960 : 1408;
          draw(
            [d ? -4 : 4, 0, 0, 4, at, y0 - pos * 4],
            (o.r || 0) * (d ? -1 : 1),
          );
        }
    };
    SPONSORS[key].forEach(name);
    if (num) {
      const z = String(num);
      txt(z, [0, -4, -4, 0, 384 - 6 * 4, 256], 13, 0, L.num);
      const fc = L.fin || "#FFFFFF",
        fl = key === "CAD" ? "#FFFFFF" : fc,
        [fz, fy] = L.fp || [288, 84];
      txt(z, [-4, 0, 0, 4, 384 + fz * 4, 960 - fy * 4], 13, 5, fc);
      txt(z, [4, 0, 0, 4, 384 + fz * 4, 1408 - fy * 4], 13, 5, fl);
    }
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tx2);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const af = gl.getExtension("EXT_texture_filter_anisotropic");
    if (af) gl.texParameterf(gl.TEXTURE_2D, af.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    const h = (s) =>
      [1, 3, 5].map((q) => parseInt(s.slice(q, q + 2), 16) / 255);
    this.cam = h(cam || "#FFFFFF");
    this.team = h(team || L.b);
    this.fl = L.fl || 0;
    this.sk = "";
    this.wake();
  }
  mat(w, h) {
    const f = 1 / Math.tan(0.24),
      as = w / h,
      D = this.dist * 1050 * Math.max(1, 1.42 / as),
      cp = Math.cos(this.pitch),
      E = (this.eye = [
        this.tx + D * Math.sin(this.yaw) * cp,
        this.ty + D * Math.sin(this.pitch),
        this.tz - D * Math.cos(this.yaw) * cp,
      ]);
    const z = [E[0] - this.tx, E[1] - this.ty, E[2] - this.tz].map(
      (v) => v / D,
    );
    let x = [z[2], 0, -z[0]];
    const l = Math.hypot(...x) || 1;
    x = x.map((v) => v / l);
    const y = [
      z[1] * x[2] - z[2] * x[1],
      z[2] * x[0] - z[0] * x[2],
      z[0] * x[1] - z[1] * x[0],
    ];
    const d = (a) => -(a[0] * E[0] + a[1] * E[1] + a[2] * E[2]);
    const n = 60,
      r = 4000,
      A = (r + n) / (n - r),
      B = (2 * r * n) / (n - r),
      q = f / as;
    return [
      x[0] * q,
      y[0] * f,
      z[0] * A,
      -z[0],
      x[1] * q,
      y[1] * f,
      z[1] * A,
      -z[1],
      x[2] * q,
      y[2] * f,
      z[2] * A,
      -z[2],
      d(x) * q,
      d(y) * f,
      d(z) * A + B,
      -d(z),
    ];
  }
  part(g, al, hi, pv, an) {
    const gl = this.gl,
      m = this.m[g],
      u = this.on.u;
    if (u.al) {
      gl.uniform1f(u.al, al);
      gl.uniform1f(u.hi, hi || 0);
    }
    gl.uniform3fv(u.pv, pv || [0, 0, 0]);
    gl.uniform1f(u.an, an || 0);
    ["p", "n", "c", "o"].forEach((q, i) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, m[q]);
      gl.vertexAttribPointer(i, [3, 3, 4, 1][i], gl.FLOAT, false, 0, 0);
    });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.i);
    gl.drawElements(gl.TRIANGLES, m.l, gl.UNSIGNED_SHORT, 0);
  }
  wings(mk) {
    this.part("fwing", 1, mk, [0, 13, -246], this.flap * 0.34);
    this.part("rwing", 1, mk, [0, 83, 220], this.flap * 0.46);
  }
  use(p) {
    const gl = this.gl;
    this.on = p;
    gl.useProgram(p.p);
    gl.uniform3fv(p.u.sa, this.sa);
    gl.uniform3fv(p.u.sb, this.sb);
    gl.uniform3fv(p.u.sl, this.sl);
  }
  draw() {
    const gl = this.gl,
      cv = this.cv;
    if (!gl || this.dead || !this.cam) return;
    const w = this.o.w || cv.clientWidth,
      h = this.o.h || cv.clientHeight,
      r = Math.min(
        2.5,
        Math.max(this.o.dpr || 2, window.devicePixelRatio || 1),
      );
    if (!w || !h) return;
    if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) {
      cv.width = Math.round(w * r);
      cv.height = Math.round(h * r);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    const sk = (this.ghost > 0.5) + "|" + this.flap.toFixed(2);
    if (sk !== this.sk) {
      this.sk = sk;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb);
      gl.viewport(0, 0, this.SR, this.SR);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      this.use(this.shp);
      this.part("solid");
      this.wings();
      if (this.ghost <= 0.5) this.part("body");
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    this.use(this.main);
    const u = this.main.u;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.st);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.tx2);
    gl.uniform1i(u.tex, 0);
    gl.uniform1i(u.shm, 1);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const M = (this.vp = this.mat(w, h));
    gl.uniformMatrix4fv(u.vp, false, M);
    gl.uniform3fv(u.eye, this.eye);
    gl.uniform3fv(u.cam, this.cam);
    gl.uniform1f(u.fl, this.fl);
    gl.uniform3fv(u.team, this.o.ring === 0 ? [0, 0, 0] : this.team);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.uniform1f(u.gr, 1);
    if (this.pitch > 0) this.part("ground", 1);
    gl.uniform1f(u.gr, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    const g = this.ghost,
      S = this.sel,
      al = 1 - g * 0.88;
    this.part("solid", 1);
    this.wings(this.mark || 0);
    if (g > 0.02) {
      ["ice", "turbo", "mguk", "batt"].forEach((q) =>
        this.part(q, 1, S === q ? 0.55 : 0),
      );
      this.part("box", 1);
    }
    if (al > 0.99) this.part("body", 1);
    else {
      gl.colorMask(false, false, false, false);
      this.part("body", 1);
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.depthFunc(gl.LEQUAL);
      this.part("body", al);
      gl.disable(gl.BLEND);
    }
    if (this.o.onDraw) this.o.onDraw(this, w, h);
  }
  proj(p, w, h) {
    const M = this.vp,
      a = [0, 1, 2, 3].map(
        (i) => M[i] * p[0] + M[i + 4] * p[1] + M[i + 8] * p[2] + M[i + 12],
      );
    return [((a[0] / a[3]) * 0.5 + 0.5) * w, (0.5 - (a[1] / a[3]) * 0.5) * h];
  }
  wake() {
    if (this.raf || this.dead) return;
    let last = 0;
    const f = (t) => {
      this.raf = 0;
      if (this.dead) return;
      const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
      last = t;
      const e = this.o.still ? 1 : 1 - Math.exp(-dt * 6);
      let mv = 0;
      ["yaw", "pitch", "dist", "tx", "ty", "tz"].forEach((q) => {
        const d = this.t[q] - this[q];
        mv += Math.abs(d) / (q[0] === "t" ? 100 : 1);
        this[q] += d * e;
      });
      const dg = this.tg - this.ghost,
        df = this.tf - this.flap;
      this.ghost += dg * e;
      this.flap += df * e;
      mv += Math.abs(dg) + Math.abs(df);
      this.draw();
      if (mv > 0.0008) this.raf = requestAnimationFrame(f);
    };
    this.raf = requestAnimationFrame(f);
  }
  go(v, now) {
    let y = v.yaw;
    if (y !== undefined) {
      while (y - this.yaw > Math.PI) y -= Math.PI * 2;
      while (y - this.yaw < -Math.PI) y += Math.PI * 2;
    }
    Object.assign(this.t, v, y === undefined ? {} : { yaw: y });
    if (now) Object.assign(this, this.t);
    this.wake();
  }
  bind() {
    const cv = this.cv;
    let on = null;
    cv.addEventListener("pointerdown", (e) => {
      on = [e.clientX, e.clientY];
      try {
        cv.setPointerCapture(e.pointerId);
      } catch (_) {}
      cv.style.cursor = "grabbing";
    });
    cv.addEventListener("pointermove", (e) => {
      if (!on) return;
      const k = 5 / (cv.getBoundingClientRect().width || 300);
      this.t.yaw += (e.clientX - on[0]) * k;
      if (e.pointerType !== "touch")
        this.t.pitch = Math.max(
          0.04,
          Math.min(1.5, this.t.pitch + (e.clientY - on[1]) * k * 0.6),
        );
      on = [e.clientX, e.clientY];
      if (this.o.onTurn) this.o.onTurn();
      this.wake();
    });
    const up = () => {
      on = null;
      cv.style.cursor = "grab";
    };
    cv.addEventListener("pointerup", up);
    cv.addEventListener("pointercancel", up);
    cv.addEventListener("keydown", (e) => {
      const m = {
        ArrowLeft: [-0.25, 0],
        ArrowRight: [0.25, 0],
        ArrowUp: [0, 0.12],
        ArrowDown: [0, -0.12],
      }[e.key];
      if (!m) return;
      e.preventDefault();
      e.stopPropagation();
      this.t.yaw += m[0];
      this.t.pitch = Math.max(0.04, Math.min(1.5, this.t.pitch + m[1]));
      if (this.o.onTurn) this.o.onTurn();
      this.wake();
    });
    if (window.ResizeObserver) {
      this.ro = new ResizeObserver(() => this.wake());
      this.ro.observe(cv);
    }
  }
  stop() {
    this.stopped = true;
    this.dead = true;
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.ro) this.ro.disconnect();
    const x = this.gl && this.gl.getExtension("WEBGL_lose_context");
    if (x) x.loseContext();
  }
}
