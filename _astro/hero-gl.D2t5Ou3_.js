var e=`#version 300 es
void main() {
  vec2 v = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(v * 2. - 1., 0., 1.);
}`,t=`#version 300 es
precision highp float;
uniform vec2 resolution;
uniform vec4 scene;       // yaw, pitch, time, impulse
uniform vec3 morph;       // source, destination, local transition progress
out vec4 color;

mat2 rotation(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }
float unite(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}
float capsule(vec3 p, vec3 a, vec3 b, float r) {
  vec3 ab = b - a;
  return length(p - a - ab * clamp(dot(p - a, ab) / dot(ab, ab), 0., 1.)) - r;
}
float box(vec3 p, vec3 b, float r) {
  vec3 q = abs(p) - b;
  return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - r;
}
float letter(vec3 p) {
  float y = clamp(p.y, -.77, .77);
  p.z -= .15 * sin(y * 2.) + .075 * p.x;
  vec3 leg = vec3(abs(p.x), p.yz);
  float sides = capsule(leg, vec3(.61,-.77,0.), vec3(.027,.74,0.), .135);
  float bar = capsule(p, vec3(-.39,-.17,-.03), vec3(.39,-.17,.03), .091);
  return unite(sides, bar, .12);
}
float monument(vec3 p) {
  float base = box(p - vec3(0.,-.48,0.), vec3(.65,.29,.26), .044);
  float middle = box(p - vec3(-.12,-.05,-.02), vec3(.52,.38,.22), .04);
  vec3 crownPoint = p - vec3(-.23,.48,-.10);
  crownPoint.xy = rotation(-.11) * crownPoint.xy;
  float crown = box(crownPoint, vec3(.35,.34,.19), .035);
  vec3 cut = p - vec3(-.07,.05,0.);
  cut.xy = rotation(.20) * cut.xy;
  return max(unite(unite(base, middle, .06), crown, .055), -box(cut, vec3(.23,.27,.68), .037));
}
float organic(vec3 p) {
  p.xy = rotation(-.30) * p.xy;
  float a = atan(p.y, p.x);
  float radius = .55 + .11 * cos(3. * a + .6);
  p.z += .19 * sin(2. * a + .5);
  return length(vec2(length(p.xy) - radius, p.z)) - (.165 + .055 * sin(3. * a - .7));
}
float form(vec3 p, float id) {
  if (id < .5) return letter(p);
  if (id < 1.5) return monument(p);
  return organic(p);
}
float field(vec3 p) {
  p.xz = rotation(scene.x) * p.xz;
  p.yz = rotation(scene.y) * p.yz;
  float u = morph.z;
  float ripple = sin(p.x * 9. + scene.z * 1.6) * sin(p.y * 8. - scene.z) * cos(p.z * 7.);
  float detail = ripple * (.004 + .029 * scene.w);
  if (u <= 0.) return form(p, morph.x) + detail;
  vec3 dropPoint = p - vec3(0., .09, 0.);
  dropPoint.xz *= 1. + .24 * dropPoint.y;
  dropPoint.y *= .86;
  float drop = length(dropPoint) - .68 + .025 * ripple;
  float blend = smoothstep(0., 1., 1. - abs(2. * u - 1.));
  return mix(form(p, u < .5 ? morph.x : morph.y), drop, blend) + detail;
}

float softbox(vec3 r, vec3 axis, vec2 dimensions) {
  vec3 horizontal = normalize(cross(vec3(0.,1.,0.), axis));
  vec3 vertical = cross(axis, horizontal);
  vec2 uv = abs(vec2(dot(r, horizontal), dot(r, vertical)));
  vec2 mask = 1. - smoothstep(dimensions * .80, dimensions, uv);
  return mask.x * mask.y * smoothstep(.08,.38,dot(r,axis));
}
vec3 environment(vec3 r) {
  vec3 chrome = vec3(.028,.031,.038) + vec3(.25,.27,.31) * smoothstep(-.30,.72,r.y);
  chrome += vec3(2.55,2.52,2.47) * softbox(r, normalize(vec3(-.56,.69,.46)), vec2(.61,.43));
  chrome += vec3(1.63,1.70,1.80) * softbox(r, normalize(vec3(.71,.27,.61)), vec2(.14,.68));
  chrome += vec3(.99,1.04,1.10) * softbox(r, normalize(vec3(.08,.35,-.92)), vec2(.65,.29));
  chrome += vec3(.58,.65,.76) * softbox(r, normalize(vec3(-.92,-.13,-.37)), vec2(.065,.60));
  chrome += vec3(.55,.57,.60) * softbox(r, normalize(vec3(-.14,-.27,.95)), vec2(.37,.21));
  return chrome;
}

void main() {
  float span = min(resolution.x, resolution.y);
  vec2 uv = (2. * gl_FragCoord.xy - resolution) / span;
  vec3 origin = vec3(0., 0., 3.8);
  uv.x -= resolution.x / resolution.y < .72 ? 0. : .14;
  vec3 ray = normalize(vec3(uv * .376, -1.));
  float b = dot(origin, ray);
  float discriminant = b*b - dot(origin,origin) + 1.46;
  if (discriminant <= 0.) { color = vec4(0.); return; }
  float bound = sqrt(discriminant);
  float t = -b - bound;
  float dMin = 2., tMin = t;
  // Limit the march to the bounding sphere. Keep the closest approach for coverage.
  for (int i = 0; i < 82; i++) {
    float d = field(origin + t * ray);
    if (d < dMin) { dMin = d; tMin = t; }
    if (d < .00024 || t > -b + bound) break;
    t += max(d * .68, .0014);
  }
  float feather = .69 * tMin / span;
  float alpha = 1. - smoothstep(0., feather, dMin);
  if (alpha <= 0.) { color = vec4(0.); return; }
  vec3 p = origin + ray * tMin;
  const vec2 e = vec2(.0023, 0.);
  vec3 n = normalize(vec3(field(p + e.xyy) - field(p - e.xyy),
                          field(p + e.yxy) - field(p - e.yxy),
                          field(p + e.yyx) - field(p - e.yyx)));
  vec3 reflected = reflect(ray, n);
  float rim = pow(1. - clamp(dot(-ray,n), 0., 1.), 4.);
  vec3 acid = vec3(.784,1.,0.);
  float floorLight = smoothstep(.57,.96,-reflected.y) * smoothstep(.22,.72,-p.y);
  float pulse = pow(max(0., sin(scene.z * 1.85 - 1.)), 16.);
  vec3 light = environment(reflected) * (.79 + .21 * rim);
  light += acid * (.17 * floorLight + rim * smoothstep(.08,.92,-n.y) * (.12 + .10 * pulse));
  vec3 tone = pow(1. - exp(-light * 1.25), vec3(.76));
  color = vec4(tone * alpha, alpha);
}`;function n(n){let r=n.createProgram();if(!r)return null;let i=!0;for(let[a,o]of[[n.VERTEX_SHADER,e],[n.FRAGMENT_SHADER,t]]){let e=n.createShader(a);if(!e){i=!1;break}if(n.shaderSource(e,o),n.compileShader(e),i=n.getShaderParameter(e,n.COMPILE_STATUS),i?n.attachShader(r,e):console.warn(`Hero shader:`,n.getShaderInfoLog(e)),n.deleteShader(e),!i)break}return i&&(n.linkProgram(r),n.getProgramParameter(r,n.LINK_STATUS))?r:(n.deleteProgram(r),null)}async function r(r){let i=r.getExtension(`KHR_parallel_shader_compile`);if(!i)return n(r);let a=r.createProgram();if(!a)return null;let o=[];for(let[n,i]of[[r.VERTEX_SHADER,e],[r.FRAGMENT_SHADER,t]]){let e=r.createShader(n);if(!e)return r.deleteProgram(a),null;r.shaderSource(e,i),r.compileShader(e),r.attachShader(a,e),o.push(e)}for(r.linkProgram(a);!r.isContextLost()&&!r.getProgramParameter(a,i.COMPLETION_STATUS_KHR);)await new Promise(e=>setTimeout(e,16));let s=!r.isContextLost()&&r.getProgramParameter(a,r.LINK_STATUS);if(!s)for(let e of o)console.warn(`Hero shader:`,r.getShaderInfoLog(e));for(let e of o)r.detachShader(a,e),r.deleteShader(e);return s?a:(r.deleteProgram(a),null)}var i=(e,t,n)=>Math.min(n,Math.max(t,e));async function a(e,t){let a=e.getContext(`webgl2`,{alpha:!0,premultipliedAlpha:!0,antialias:!1,depth:!1,stencil:!1});if(!a)return null;let o=await r(a);if(!o)return null;let s=S(o),c=e.closest(`[data-morph]`),l=e.clientWidth,u=e.clientHeight,d=1,f=0,p=0,m=0,h=0,g=0,_=0,v=0,y=0,b=0,x=!0;function S(e){return a.useProgram(e),{resolution:a.getUniformLocation(e,`resolution`),scene:a.getUniformLocation(e,`scene`),morph:a.getUniformLocation(e,`morph`)}}function C(){if(!o||a.isContextLost()||!l||!u)return;let t=Math.floor(f/3.4)%3,n=i((f%3.4-2.22)/1.18,0,1),r=.27+Math.sin(f*.74)*.32+h*.38+_*.43,d=-.15+Math.sin(f*.61)*.12-g*.24;a.viewport(0,0,e.width,e.height),a.uniform2f(s.resolution,e.width,e.height),a.uniform4f(s.scene,r,d,f,_),a.uniform3f(s.morph,t,(t+1)%3,n),a.drawArrays(a.TRIANGLES,0,3),c&&(c.dataset.ready=`true`),x=!1}function w(n,r){if(l=n,u=r,n<=0||r<=0)return;let i=Math.min(devicePixelRatio||1,t.maxDpr,1.5,Math.sqrt(42e4/(n*r))),a=Math.max(1,Math.round(n*i*d)),o=Math.max(1,Math.round(r*i*d));(e.width!==a||e.height!==o)&&(e.width=a,e.height=o,x=!0),t.reducedMotion&&x&&C()}function T(e){e.preventDefault(),o=null,c&&delete c.dataset.ready}function E(){o=n(a),o&&(s=S(o),x=!0,t.reducedMotion&&C())}return e.addEventListener(`webglcontextlost`,T),e.addEventListener(`webglcontextrestored`,E),w(l,u),{frame(e,n){if(!o||a.isContextLost())return;if(t.reducedMotion){x&&C();return}let r=i(n,0,64)/1e3;f+=r;let s=1-Math.exp(-r*5);if(h+=(p-h)*s,g+=(m-g)*s,_*=Math.exp(-r*4),n>0&&(y+=Math.min(n,100),v++),v>=32){let e=y/v,t=d;e>24?(d=Math.max(.52,d*.79),b=0):e<17.4&&++b>=3?(d=Math.min(1,d*1.12),b=0):e>=17.4&&(b=0),v=y=0,d!==t&&w(l,u)}C()},resize:w,pointer(e,t){p=i(e,-1,1),m=i(t,-1,1)},impulse(){_=1},destroy(){e.removeEventListener(`webglcontextlost`,T),e.removeEventListener(`webglcontextrestored`,E),o&&a.deleteProgram(o),o=null,c&&delete c.dataset.ready}}}export{a as mountMorph};