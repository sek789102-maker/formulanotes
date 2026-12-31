// ชุด shader ของเกม: แสงถูกอบไว้ล่วงหน้าแล้ว ตอนเล่นจึงเหลือแค่เงาสะท้อนที่ขึ้นกับมุมกล้อง
import * as T from 'three';
import { BAY, MAT_X0, MAT_X1, FAB_X0, FAB_X1 } from './data.js';
import { FLOOR, GND } from './dims.js';
const f = v => Number(v).toFixed(3), Y0 = BAY.track.x0, Y1 = BAY.hina.x1;
export { FLOOR, GND };
export const U = {
  uCam: { value: new T.Vector3() }, uMir: { value: 0 }, uTime: { value: 0 }, uDet: { value: null }, uFlT: { value: null }, uSunD: { value: new T.Vector3(-.55, .52, .6).normalize() }, uSunC: { value: new T.Color() }, uSkyT: { value: new T.Color() }, uSkyH: { value: new T.Color() }, uAmb: { value: new T.Color() }, uFog: { value: new T.Color() },
  uNight: { value: 0 }, uInX: { value: 1 }, uExp: { value: 1 }, uGnd: { value: null }, uFlo: { value: null }, uRef: { value: null }, uRes: { value: new T.Vector2() }, uDec: { value: null }, uWaf: { value: null }, uSpill: { value: null }, uCol: { value: null }, uDep: { value: null }, uScl: { value: new T.Vector2(1, 1) }, uFoc: { value: new T.Vector4(0, 0, 0, 0) },
};
const COMMON = `precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec3 uCam,uSunD,uSunC,uSkyT,uSkyH,uAmb,uFog; uniform float uNight,uInX,uTime,uMir,uExp; uniform sampler2DArray uDet;
vec3 tm(vec3 x){x*=uExp;x=clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);return pow(x,vec3(.4545));}
float ign(){return fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))/255.;}
vec4 enc(vec3 c){return uMir>.5?vec4(sqrt(clamp(c*.25,0.,1.)),1.):vec4(tm(c)+ign(),1.);}
float strip(float x,float p,float w,float b){float d=abs(fract(x/p)-.5)*p;return mix(1.-smoothstep(w-b,w+b,d),2.*w/p,smoothstep(.22,.8,b/p));}
float panel(vec2 q,float b){return strip(q.x,3.,.6,b)*strip(q.y,2.5,1.06,b);}
float yel(float x){return smoothstep(${f(Y0 - .3)},${f(Y0 + .3)},x)*(1.-smoothstep(${f(Y1 - .3)},${f(Y1 + .3)},x));}
vec3 zone(float x){return mix(mix(vec3(1.,.9,.78),vec3(.97,1.,1.05),step(${f((MAT_X1 + FAB_X0 - 1) / 2)},x)),vec3(1.24,.93,.44),yel(x));}
vec3 sky(vec3 R){float h=max(R.y,0.);vec3 c=mix(uSkyH,uSkyT,pow(h,.5));float s=max(dot(R,uSunD),0.);return c+uSunC*(pow(s,6.)*.10+pow(s,90.)*.35);}
vec3 envIn(vec3 P,vec3 R,float r){float t=(6.3-P.y)/max(R.y,.02);vec2 q=P.xz+R.xz*t,fq=fwidth(q);float b=.03+r*r*t*1.15+t*.007+min(3.,max(fq.x,fq.y)*.8);
 vec3 c=zone(q.x)*mix(.2,3.3,panel(q,b))*exp(-t*.014);vec3 w=zone(P.x+R.x*3.)*(.40+.25*R.y),fl=zone(P.x)*.27;
 return mix(mix(w,fl,smoothstep(0.,.2+r*.5,-R.y)),c,smoothstep(0.,.14+r*.5,R.y));}
vec3 envOut(vec3 R,float r){return mix(sky(R),uAmb*.42,smoothstep(.05+r*.4,-.12-r*.4,R.y));}
vec3 fogit(vec3 c,vec3 P){float d=length(P-uCam);float k=1.-exp(-pow(max(d-90.,0.)*.0046,1.3));return mix(c,mix(uFog,sky(normalize(P-uCam)),.35),clamp(k,0.,1.));}
`;
const VERT = `precision highp float; precision highp int;
in vec3 position,normal;in vec4 color,aM,aB;in vec2 uv;
#ifdef INST
in mat4 instanceMatrix;in vec3 instanceColor;
#endif
uniform mat4 modelMatrix,viewMatrix,projectionMatrix;uniform float uMir;uniform vec4 uMO;
out vec3 vW;centroid out vec3 vN,vC;out vec2 vU;centroid out vec2 vB;out vec3 vM;flat out float vL;
void main(){vec3 col=color.rgb*color.rgb;vec4 p=vec4(position,1.);vec3 n=normal;vM=aM.xyz/255.;vL=aM.w;vB=aB.xy;
#ifdef INST
mat4 I=instanceMatrix;I[0][3]=0.;p=I*p;mat3 R=mat3(I);n=R*(n/vec3(dot(R[0],R[0]),dot(R[1],R[1]),dot(R[2],R[2])));col=mix(col,col*instanceColor,aB.z);if(uMO.x>=0.){vM=uMO.xyz;vL=uMO.w;}
#ifdef GLW
col*=instanceColor;
#endif
#endif
p=modelMatrix*p;vW=p.xyz;vN=normalize(n);if(uMir>.5)vW.y=-vW.y;vC=col;vU=uv;gl_Position=projectionMatrix*viewMatrix*p;}`;
const SOLID = COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;in vec3 vM;flat in float vL;out vec4 o;uniform sampler2D uGnd,uWaf;uniform vec4 uFoc;
const float SC[9]=float[9](1.4,1.,.22,.833,.833,.5,.35,.1,.0385);
void main(){vec3 N=normalize(vN),V=normalize(uCam-vW);if(dot(N,V)<0.)N=mix(N,-N,step(.5,float(!gl_FrontFacing)));vec3 al=vC;float me=vM.x,ro=vM.y,ao=vB.x;ao*=ao;
#ifdef RAIL
if(uFoc.w>0.){vec3 c0=uMir>.5?vec3(uCam.x,-uCam.y,uCam.z):uCam,a=uFoc.xyz-c0,b=vW-c0;float l=length(a);if(dot(b,a)/l<l+uFoc.w)discard;}
#endif
#ifdef WAFER
 vec2 q=vU*2.-1.;float top=step(.9,abs(vB.y));vec4 w=texture(uWaf,vU);vec3 H=V*2.+N;float h=dot(H.xz,vec2(.8,.6))*1.9+dot(q,vec2(.35,-.5))+length(q)*.35;vec3 rb=.5+.5*cos(6.2832*(h+vec3(0.,.33,.67)));al=mix(vec3(.62,.66,.70),mix(w.rgb,w.rgb*(.35+rb*1.5),.78),step(length(q),.985))*vC;me=1.;ro=.16;ao=1.;
#else
 int L=int(vL+.5);if(L!=7){vec4 d=texture(uDet,vec3(vU*SC[L],float(L)),-.45);vec2 k=(d.rg*2.-1.);vec3 X=abs(N.y)>.7?vec3(1,0,0):normalize(vec3(N.z,0.,-N.x)),Y=cross(N,X);if(L!=8&&L!=0)N=normalize(N+X*k.x+Y*k.y);al*=d.a*1.25;ro=clamp(ro*d.b*2.,.03,1.);if(L==8){ro=mix(.7,.06,step(d.a,.5));}
  #ifdef OUTS
  if(L==8){float lit=smoothstep(.45,.55,d.g)*uNight;vM_=vec3(lit)*(.35+d.g*.65);}
  #endif
 }
#endif
 vec3 dn=fwidth(N);ro=min(1.,sqrt(ro*ro+min(.45,dot(dn,dn)*.55)));float nv=clamp(dot(N,V),0.,1.);vec3 F0=mix(vec3(.045),al,me),F=F0+(max(vec3(1.-ro),F0)-F0)*pow(1.-nv,5.);vec3 R=reflect(-V,N),c;
#ifdef OUTS
 vec3 g=vec3(ao,vB.y,0.);if(vW.y<.14){vec2 t=(vW.xz-vec2(${f(GND.x0)},${f(GND.z0)}))/vec2(${f(GND.x1 - GND.x0)},${f(GND.z1 - GND.z0)});g=texture(uGnd,t).rgb;g.x*=g.x;g.z*=g.z;}
 float nl=max(dot(N,uSunD),0.);float dB=length(max(abs(vW.xz-vec2(${f((MAT_X0 + FAB_X1) / 2)},0.))-vec2(${f((FAB_X1 - MAT_X0) / 2)},15.),0.));vec3 spill=vec3(1.,.8,.5)*exp(-dB*.3)*uNight*.55*(.4+.6*g.x);
 vec3 E=uSunC*nl*g.y+uAmb*(.62+.38*N.y)*g.x+spill+vec3(1.,.74,.42)*g.z*uNight*.9;c=al*(1.-me)*E+envOut(R,ro)*F*mix(.25,1.,g.x)+uSunC*g.y*pow(max(dot(R,uSunD),0.),2./(ro*ro*ro+.002))*F*(1.-ro)*3.;c+=al*vM.z*3.;c+=vM_*vec3(1.,.70,.36)*1.25;c=fogit(c,vW);
#else
 vec3 Z=zone(vW.x)*uInX;
 #ifdef INST
 ao*=(.60+.40*smoothstep(0.,1.5,vW.y))*mix(.34,1.,clamp(N.y*.5+.5,0.,1.));
 #endif
 vec3 E=Z*ao*mix(vec3(1.05,.98,.9),vec3(1.),clamp(N.y*.5+.5,0.,1.))*(1.02+.2*dot(N,vec3(-.42,.45,.79)));float so=mix(.06,1.,smoothstep(.3,.86,ao/mix(.3,1.,clamp(N.y*.6+.5,0.,1.))));c=al*(1.-me)*E+envIn(vW,R,ro)*uInX*F*so;c=mix(c,vC*1.75,vM.z);
#endif
 o=enc(c);}`;
const FLOORF = COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;in vec3 vM;flat in float vL;out vec4 o;uniform sampler2D uFlo,uRef;uniform sampler2DArray uFlT;uniform vec2 uRes;
void main(){vec3 V=normalize(uCam-vW);float L=vL;bool cl=L>2.5;vec4 d=texture(uFlT,vec3(vW.xz*(cl?.833:.22),L-2.)),nz=texture(uDet,vec3(vW.xz*.041,7.));vec3 N=normalize(vec3(d.r*2.-1.,1.,d.g*2.-1.));
 vec2 fu=(vW.xz-vec2(${f(FLOOR.x0)},${f(FLOOR.z0)}))/vec2(${f(FLOOR.x1 - FLOOR.x0)},${f(FLOOR.z1 - FLOOR.z0)});float ao=texture(uFlo,fu).r;ao*=ao;vec3 al=vC*d.a*1.25*(.93+.14*nz.r);float ro=clamp((cl?.22:.5)*d.b*2.*(.8+.4*nz.g),.05,1.);
 vec3 Z=zone(vW.x)*uInX;float nv=clamp(dot(N,V),0.,1.);vec3 R=reflect(-V,N);float F=(cl?.13:.04)+(cl?.62:.3)*pow(1.-nv,3.);
 vec2 su=gl_FragCoord.xy/uRes+N.xz*.02;vec4 rf=textureLod(uRef,su,1.2+ro*5.)*.6+textureLod(uRef,su,3.+ro*4.)*.4;vec3 rc=rf.rgb/max(rf.a,.02);rc=rc*rc*4.;vec3 ev=mix(envIn(vW,R,ro)*uInX*ao,rc,clamp(rf.a,0.,1.));
 o=enc(al*Z*ao*1.12*(1.-F)+ev*F);}`;
const m = (vs, fs, o = {}) => { const { defs, order, add, ...r } = o; const M = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: (defs || '') + vs, fragmentShader: (defs || '') + fs.replace('void main(){vec3 N=normalize(vN),V', '\nvec3 vM_=vec3(0.);void main(){vec3 N=normalize(vN),V'), uniforms: { ...U, uMO: { value: new T.Vector4(-1, 0, 0, 0) } }, ...r }); M.userData = { order: order || 0, add }; return M; };
const PM = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }, ADD = { ...PM, blendDst: T.OneFactor };
const inst = (mo, defs = '#define INST\n', extra) => { const x = m(VERT, SOLID, { defs, ...extra }); if (mo) x.uniforms.uMO.value.set(...mo); return x; };

const BILL = `precision highp float;in vec3 position;in mat4 instanceMatrix;in vec3 instanceColor;uniform mat4 viewMatrix,projectionMatrix;out vec2 v;out vec3 c;out float t;void main(){vec4 p=viewMatrix*vec4(instanceMatrix[3].xyz,1.);p.xy+=position.xy*vec2(instanceMatrix[0][0],instanceMatrix[1][1]);v=position.xy*2.;c=instanceColor;t=instanceMatrix[0][3];gl_Position=projectionMatrix*p;}`;
const RIB = `precision highp float;in vec3 position;in mat4 instanceMatrix;in vec3 instanceColor;uniform mat4 viewMatrix,projectionMatrix;uniform vec3 uCam;out vec2 v;out vec3 c;void main(){vec3 a=instanceMatrix[0].xyz,b=instanceMatrix[1].xyz,p=mix(a,b,position.y),s=normalize(cross(b-a,uCam-p));float w=mix(instanceMatrix[0][3],instanceMatrix[1][3],position.y);p+=s*position.x*w*1.5;v=vec2(position.x,position.y);c=instanceColor;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const FLAT = `precision highp float;in vec3 position;in vec2 uv;in mat4 instanceMatrix;in vec3 instanceColor;uniform mat4 viewMatrix,projectionMatrix;out vec2 v;out vec3 c;out float t;void main(){mat4 I=instanceMatrix;t=I[0][3];I[0][3]=0.;v=uv;c=instanceColor;gl_Position=projectionMatrix*viewMatrix*I*vec4(position,1.);}`;
export const mats = () => ({
  solidIn: m(VERT, SOLID), solidOut: m(VERT, SOLID, { defs: '#define OUTS\n', order: .5 }), rail: m(VERT, SOLID, { defs: '#define RAIL\n' }), floor: m(VERT, FLOORF),
  glass: m(VERT, COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;in vec3 vM;flat in float vL;out vec4 o;void main(){vec3 N=normalize(vN),V=normalize(uCam-vW);if(!gl_FrontFacing)N=-N;float nv=clamp(abs(dot(N,V)),0.,1.),F=.035+.9*pow(1.-nv,5.);vec3 R=reflect(-V,N);bool in_=abs(vW.z)<15.05;vec3 e=in_?envIn(vW,R,.16)*uInX*(1.-.7*smoothstep(.3,.8,abs(N.y))):envOut(R,.05);vec3 t=vC*zone(vW.x)*uInX*.05;float a=.055+F*.55;o=vec4(tm(e*F*.9+t)*(.24+F),a*.7);}`, { ...PM, side: T.DoubleSide, order: 3 }),
  decal: m(`precision highp float;in vec3 position,normal,color;in vec2 uv;in float aE;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;out vec3 vW;centroid out vec3 vN,vC;out vec2 vU;out float vE;void main(){vec4 p=modelMatrix*vec4(position,1.);vW=p.xyz;vN=normal;vC=color;vU=uv;vE=aE;gl_Position=projectionMatrix*viewMatrix*p;}`,
    COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;in float vE;out vec4 o;uniform sampler2D uDec;void main(){vec4 d=texture(uDec,vU);if(d.a<.02)discard;d.rgb/=max(d.a,.01);vec3 al=d.rgb*d.rgb*vC,V=normalize(uCam-vW),N=normalize(vN);bool in_=abs(vW.z)<15.4;vec3 E=in_?zone(vW.x)*uInX*(.72+.28*N.y)*.95:uAmb*.8+uSunC*max(dot(N,uSunD),0.)*.8;vec3 R=reflect(-V,N);vec3 c=al*E+(in_?envIn(vW,R,.3)*uInX:envOut(R,.3))*.05;c=mix(c,al*2.6,vE);if(!in_)c=fogit(c,vW);o=vec4(tm(c),d.a);}`, { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, order: 2 }),
  sky: m(`precision highp float;in vec3 position;uniform mat4 viewMatrix,projectionMatrix;uniform vec3 uCam;out vec3 d;void main(){d=position;vec4 p=projectionMatrix*viewMatrix*vec4(position*380.+uCam,1.);gl_Position=p;}`, COMMON + `in vec3 d;out vec4 o;void main(){vec3 R=normalize(d);vec3 c=sky(R);vec2 q=R.xz/(max(R.y,.0)+.16);vec4 n=texture(uDet,vec3(q*.055,7.)),n2=texture(uDet,vec3(q*.17+.3,7.));float k=smoothstep(.5,.78,n.r*.68+n2.g*.36)*smoothstep(.0,.16,R.y);c=mix(c,uSkyH*.75+uSunC*(.32+.5*pow(max(dot(R,uSunD),0.),3.)),k*.72);o=enc(c);}`, { side: T.BackSide, depthWrite: false }),
  leaf: m(`precision highp float;in vec3 position,normal;in vec4 color,aB;in vec2 uv;uniform mat4 viewMatrix,projectionMatrix;out vec3 vW;centroid out vec3 vN,vC;out vec2 vU;centroid out vec2 vB;void main(){vW=position;vN=normal;vC=color.rgb*color.rgb;vU=uv;vB=aB.xy;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`, COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;out vec4 o;uniform sampler2D uWaf;void main(){vec4 d=texture(uWaf,vU);float a=(d.a-.42)/max(fwidth(d.a),.001)+.5;if(a<.1)discard;vec3 N=normalize(vN),V=normalize(uCam-vW);float ao=vB.x*vB.x,nl=dot(N,uSunD);vec3 al=vC*(.55+d.g*.9);vec3 c=al*(uSunC*(max(nl*.72+.28,0.)*vB.y+pow(max(dot(-V,uSunD),0.),4.)*.5*vB.y)+uAmb*(.66+.34*N.y)*ao*1.15);o=vec4(tm(fogit(c,vW)),clamp(a,0.,1.));}`, { side: T.DoubleSide, alphaToCoverage: true, order: .6 }),
  ceil: m(VERT, COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;in vec3 vM;flat in float vL;out vec4 o;void main(){float d=length(uCam-vW),b=.02+d*.0015;float p=panel(vW.xz,b);vec2 g=abs(fract(vW.xz/vec2(1.5,1.25))-.5);float j=smoothstep(.47,.49,max(g.x,g.y));vec3 c=zone(vW.x)*uInX*mix(.42*(1.-j*.5),3.4,p);o=enc(c);}`),
  comp: m(`precision highp float;in vec3 position;out vec2 v;uniform vec2 uScl;void main(){v=(position.xy*.5+.5)*uScl;gl_Position=vec4(position.xy,0.,1.);}`, `precision highp float;uniform sampler2D uCol;uniform highp sampler2D uDep;in vec2 v;out vec4 o;void main(){o=vec4(texture(uCol,v).rgb,1.);gl_FragDepth=texture(uDep,v).r;}`, { depthFunc: T.AlwaysDepth, order: -10 }),
  // วัตถุขยับ
  paint: inst(MATS_(0, .34, 0, 0)), metal: inst(MATS_(1, .22, 0, 1)), mirror: inst(MATS_(1, .04, 0, 7)), hot: inst(MATS_(0, 1, 1, 7)), multi: inst(null), multiOut: inst(null, '#define INST\n#define OUTS\n'), wafer: inst(MATS_(1, .16, 0, 7), '#define INST\n#define WAFER\n'), copper: inst(MATS_(1, .2, 0, 7), '#define INST\n#define WAFER\n'),
  add: m(FLAT.replace('in vec2 uv;', 'in vec2 uv;in vec3 normal;uniform vec3 uCam;').replace('v=uv;', 'vec3 n=normalize(mat3(I)*normal),w=(I*vec4(position,1.)).xyz;v=vec2(abs(dot(n,normalize(uCam-w))),0.);'), COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){o=vec4(c*(.35+.65*v.x),0.);}`, { ...ADD, order: 5, add: 1 }),
  halo: m(BILL, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){float r=length(v);float e=max(1.-r,0.);float g=(exp(-r*r*6.)*.42+exp(-r*r*46.)*.75)*e;if(t>.5){float k=exp(-abs(v.y)*70.)*exp(-abs(v.x)*3.4)+exp(-abs(v.x)*90.)*exp(-abs(v.y)*5.)*.6;g+=k*.7*e;}vec3 w=c*g;w+=max(max(c.r,c.g),c.b)*exp(-r*r*46.)*.35*e;o=vec4(w,0.);}`, { ...ADD, order: 6, add: 1 }),
  beam: m(RIB, COMMON + `in vec2 v;in vec3 c;out vec4 o;void main(){float s=v.x*v.x;float g=(exp(-s*5.)*.5)*(1.-s);float k=exp(-s*42.);o=vec4(c*g+(c*.45+max(max(c.r,c.g),c.b)*.4)*k,0.);}`, { ...ADD, side: T.DoubleSide, order: 5, add: 1 }),
  smoke: m(BILL, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){float r=length(v);vec4 n=texture(uDet,vec3(v*.13+t,7.));float a=smoothstep(1.,.1,r)*smoothstep(.25,.75,n.r+.25*(1.-r))*.34*c.r;vec3 k=uAmb*.9+uSunC*.55;o=vec4(tm(k)*a,a);}`, { ...PM, order: 7 }),
  shade: m(FLAT, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){float r=length(v*2.-1.);float a=smoothstep(1.,.15,r)*c.r*.62;o=vec4(0.,0.,0.,a);}`, { ...PM, order: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  spill: m(FLAT, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;uniform sampler2D uSpill;void main(){float g=texture(uSpill,vec2((clamp(v.x,.02,.98)+t)/16.,1.-v.y)).r;g*=g;o=vec4(c*g*.8,0.);}`, { ...ADD, order: 1, add: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  pad: m(FLAT, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){vec2 p=abs(v*2.-1.);vec2 w=fwidth(v*2.)*1.2;vec2 e=smoothstep(1.-w*(t>.5?2.6:1.9),1.-w*1.,p);float a=max(e.x,e.y);vec2 q=v*2.-1.;float dash=step(.42,fract((p.x>p.y*1.0?q.y:q.x)*4.+.25));a*=t>.5?step(.74,min(p.x,p.y))*1.6:dash;float pl=max(step(p.x,w.x*1.1)*step(p.y,.11),step(p.y,w.y*1.1)*step(p.x,.11*w.x/w.y));if(t<.5)a=max(a,pl);a=clamp(a*c.r,0.,1.);vec3 k=t>.5?vec3(1.,.68,.12):vec3(.26,.36,.38);a*=t>.5?.95:.62;o=vec4(k*a,a);}`, { ...PM, order: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  glowlit: m(VERT, COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;in vec3 vM;flat in float vL;out vec4 o;void main(){float g=vB.y*vB.y;o=vec4(pow(max(vC*g*(.85-vM.x*.4),vec3(0.)),vec3(.6)),0.);}`, { defs: '#define INST\n#define GLW\n', ...ADD, order: 1, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -6 }),
  text: m(`precision highp float;in vec3 position;in vec2 uv;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;out vec2 v;out vec3 w;void main(){v=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`, COMMON + `in vec2 v;in vec3 w;out vec4 o;uniform sampler2D uMap;void main(){vec4 d=texture(uMap,v);bool i=abs(w.z)<15.05;vec3 e=i?zone(w.x)*uInX:uAmb+uSunC*.4+uNight*.35;o=vec4(tm(d.rgb/max(d.a,.01)*d.rgb/max(d.a,.01)*e),d.a);}`, { transparent: true, depthWrite: false, order: 2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
});
function MATS_(...a) { return a; }
export const MODES = {
  day: { name: 'กลางวัน', sun: [1.75, 1.5, 1.15], top: [.10, .27, .62], hor: [.58, .74, .90], amb: [.40, .52, .70], fog: [.56, .70, .84], night: 0, inx: .98, exp: .74 },
  dusk: { name: 'ยามเย็น', sun: [1.28, .60, .28], top: [.07, .13, .36], hor: [.94, .52, .34], amb: [.24, .30, .46], fog: [.52, .41, .43], night: .9, inx: .86, exp: .84 },
  night: { name: 'กลางคืน', sun: [.10, .14, .24], top: [.012, .022, .06], hor: [.06, .085, .17], amb: [.055, .08, .15], fog: [.05, .07, .14], night: 1, inx: .8, exp: .9 },
};
export function setMode(k) { const q = MODES[k]; U.uSunC.value.setRGB(...q.sun); U.uSkyT.value.setRGB(...q.top); U.uSkyH.value.setRGB(...q.hor); U.uAmb.value.setRGB(...q.amb); U.uFog.value.setRGB(...q.fog); U.uNight.value = q.night; U.uInX.value = q.inx; U.uExp.value = q.exp; }
