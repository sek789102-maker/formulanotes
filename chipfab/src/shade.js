// ชุด shader ของเกม: แสงถูกอบไว้ล่วงหน้าแล้ว ตอนเล่นจึงเหลือแค่เงาสะท้อนที่ขึ้นกับมุมกล้อง
import * as T from 'three';
import { CX0, CX1, CZ, MX0, Y0, Y1, H, HM } from './data.js';
import { FLOOR, GND } from './dims.js';
const f = v => Number(v).toFixed(3), ZW = 512;
export { FLOOR, GND };
export const U = {
  uCam: { value: new T.Vector3() }, uZon: { value: null }, uPan: { value: null }, uTime: { value: 0 }, uDet: { value: null }, uFlT: { value: null }, uSunD: { value: new T.Vector3(-.55, .52, .6).normalize() }, uSunC: { value: new T.Color() }, uSkyT: { value: new T.Color() }, uSkyH: { value: new T.Color() }, uAmb: { value: new T.Color() }, uFog: { value: new T.Color() },
  uNight: { value: 0 }, uLod: { value: 0 }, uFade: { value: 0 }, uOld: { value: null }, uBias: { value: 0 }, uInX: { value: 1 }, uExp: { value: 1 }, uGnd: { value: null }, uFlo: { value: null }, uRef: { value: null }, uRes: { value: new T.Vector2() }, uDec: { value: null }, uWaf: { value: null }, uSpill: { value: null }, uCol: { value: null }, uDep: { value: null }, uOff: { value: new T.Vector2() },
};
// ทุกฟังก์ชันในนี้ถูกเรียกต่อพิกเซล ตัววัดรอบสัญญาณบน GPU มือถือ: tools/mali.mjs
const COMMON = `precision highp float; precision highp int; precision highp sampler2DArray;
uniform vec3 uCam,uSunD,uSunC,uSkyT,uSkyH,uAmb,uFog; uniform float uNight,uInX,uTime,uExp; uniform sampler2DArray uDet; uniform sampler2D uZon,uPan;
// ACES + แกมมา 2.2 รวมเป็นสมการเดียว ต่างจากสูตรเต็มไม่เกิน .2/255
mediump vec3 tm(mediump vec3 x){x=sqrt(max(x*uExp,0.));return min(x*(.6825+x*(1.15524+x*17.29911))/(1.+x*(1.88396+x*(1.14501+x*17.09926))),1.);}
// โทนสีแบบเบา: ต่างจาก tm ไม่เกิน 3/255 แต่ไม่ต้องถอดราก
mediump vec3 tl(mediump vec3 x){x*=uExp;return 1.-.9885/(1.+x*(6.182+x*3.341));}
float ign(){return fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))/255.;}
#ifdef MIR
vec4 enc(vec3 c){return vec4(sqrt(clamp(c*.25,0.,1.)),1.);}
#else
vec4 enc(vec3 c){return vec4(tm(c)+ign(),1.);}
#endif
mediump float sst(mediump float x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
mediump float pw5(mediump float x){mediump float y=x*x;return y*y*x;}
mediump vec3 zone(float x){return texture(uZon,vec2(x*${(1 / ZW).toFixed(6)}+.5,.5)).rgb*1.7;}
float panel(vec2 q,float b){return textureLod(uPan,q*vec2(.333333,.4),log2(b*42.667)).r;}
// ความสูงเพดานตรงจุดนั้น และจุดนั้นอยู่ในอาคารไหม
float hc(vec3 P){return max((P.x<${f(CX0)}?${f(HM - .2)}:${f(H - .1)})-P.y,.05);}
bool ins(vec3 P){return P.z<${f(CZ + .05)}&&P.x>${f(MX0 - .3)};}
vec3 sky(vec3 R){vec3 c=mix(uSkyH,uSkyT,sqrt(max(R.y,0.)));float s=max(dot(R,uSunD),0.);s*=s;s*=s*s;float g=s*s;g*=g;g*=g;return c+uSunC*(s*.10+g*g*.35);}
// ห้องสะอาดรอบตัว: แผงไฟเพดาน (เบลอด้วยระดับ mip) ผนัง และพื้น   zp = สีไฟของโซนที่จุดนั้น
vec3 envIn(vec3 P,vec3 R,float r,vec3 zp){float t=hc(P)/max(R.y,.02);vec2 q=P.xz+R.xz*t,fq=fwidth(q);
 vec3 c=zone(q.x)*(.2+3.1*panel(q,.03+t*(r*r*1.15+.007)+max(fq.x,fq.y)*.8))*exp2(-t*.0202),w;float k=R.y/(.16+r*.5);w=zp*mix(.40+.25*R.y,.27,sst(-k));return mix(w,c,sst(k));}
// ผิวกระจก: ความหยาบคงที่ ไม่ต้องกรองละเอียด
vec3 envGl(vec3 P,vec3 R,vec3 zp){float t=hc(P)/max(R.y,.02),k=R.y*4.1667;vec2 q=P.xz+R.xz*t;return mix(zp*mix(.40+.25*R.y,.27,sst(-k)),zone(q.x)*((.2+3.1*panel(q,.03+t*.03644))*exp2(-t*.0202)),sst(k));}
vec3 envOut(vec3 R,float r){return mix(sky(R),uAmb*.42,sst((.05+r*.4-R.y)/(.17+r*.8)));}
vec3 fogit(vec3 c,vec3 P){float x=max(length(P-uCam)-90.,0.)*.0046;return mix(mix(uFog,uSkyH,.35),c,exp2(-1.4427*x*sqrt(sqrt(x))));}
`;
const VERT = `precision highp float; precision highp int;
in vec3 position,normal;in vec4 color,aM,aB;in vec2 uv;
#ifdef INST
in mat4 instanceMatrix;in vec3 instanceColor;
#endif
#ifdef SI
in vec4 iP;
#endif
uniform mat4 modelMatrix,viewMatrix,projectionMatrix;uniform vec4 uMO;
out vec3 vW;centroid out vec3 vN,vC;out vec2 vU;centroid out vec2 vB;flat out vec4 vM;
uniform float uUS;
void main(){vec3 col=color.rgb*color.rgb;vec4 p=vec4(position,1.);vec3 n=normal;vM=vec4(aM.xyz/255.,aM.w);vB=aB.xy;
#ifdef INST
mat4 I=instanceMatrix;I[0][3]=0.;p=I*p;mat3 R=mat3(I);n=R*(n/vec3(dot(R[0],R[0]),dot(R[1],R[1]),dot(R[2],R[2])));col=mix(col,col*instanceColor,aB.z);if(uMO.x>=0.)vM=uMO;
#ifdef GLW
col*=instanceColor;
#endif
#endif
#ifdef SI
p.xz=vec2(p.x*iP.z+p.z*iP.w,p.z*iP.z-p.x*iP.w)+iP.xy;n.xz=vec2(n.x*iP.z+n.z*iP.w,n.z*iP.z-n.x*iP.w);
#endif
p=modelMatrix*p;vW=p.xyz;vN=normalize(n);vC=col;
#ifdef MIR
vW.y=-vW.y;
#endif
vU=uv*uUS;
gl_Position=projectionMatrix*viewMatrix*p;}`;
const SOLID = COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;flat in vec4 vM;out vec4 o;uniform sampler2D uGnd,uWaf;
void main(){vec3 N=normalize(vN),V=normalize(uCam-vW);mediump vec3 al=vC,c;mediump float me=vM.x,ro=vM.y,ao=vB.x*vB.x;
#ifdef WAFER
 vec2 q=vU*2.-1.;float top=step(.9,abs(vB.y));vec4 w=texture(uWaf,vU);vec3 H=V*2.+N;float h=dot(H.xz,vec2(.8,.6))*1.9+dot(q,vec2(.35,-.5))+length(q)*.35;vec3 rb=.5+.5*cos(6.2832*(h+vec3(0.,.33,.67)));al=mix(vec3(.62,.66,.70),mix(w.rgb,w.rgb*(.35+rb*1.5),.78),step(length(q),.985))*vC;me=1.;ro=.16;ao=1.;
#elif !defined(MIR)
 vec4 d=texture(uDet,vec3(vU,vM.w),-.45);bool no=abs(vM.w-7.)<.5;if(no)d.ba=vec2(.5,.8);
 vec2 k=(vM.w<.5||vM.w>6.5)?vec2(0.):d.rg*2.-1.;vec3 X=abs(N.y)>.7?vec3(1.,0.,0.):vec3(N.z,0.,-N.x);N=normalize(N+X*k.x+cross(N,X)*k.y);al*=d.a*1.25;ro=clamp(ro*d.b*2.,.03,1.);
 #ifdef OUTS
 vec3 win=vec3(0.);if(vM.w>7.5){ro=mix(.7,.06,step(d.a,.5));win=vec3(1.,.70,.36)*(smoothstep(.45,.55,d.g)*uNight*(.35+d.g*.65)*1.25);}
 #endif
#endif
#ifndef MIR
 vec3 dn=fwidth(N);ro=min(1.,sqrt(ro*ro+min(.45,dot(dn,dn)*.55)));
#endif
 float vn=dot(N,V);vec3 R=N*(2.*vn)-V;mediump vec3 F0=mix(vec3(.045),al,me),F=F0+max(vec3(1.-ro)-F0,0.)*pw5(1.-clamp(vn,0.,1.));
#ifdef OUTS
 vec3 g=vec3(ao,vB.y,0.);if(vW.y<.14){vec2 t=(vW.xz-vec2(${f(GND.x0)},${f(GND.z0)}))/vec2(${f(GND.x1 - GND.x0)},${f(GND.z1 - GND.z0)});g=texture(uGnd,t).rgb;g.xz*=g.xz;}
 float nl=max(dot(N,uSunD),0.),r3=ro;vec2 e2=max(abs(vW.xz-vec2(${f((MX0 + CX1) / 2)},0.))-vec2(${f((CX1 - MX0) / 2)},${f(CZ)}),0.);
 vec3 E=uSunC*(nl*g.y)+uAmb*((.62+.38*N.y)*g.x)+uNight*(vec3(.55,.44,.275)*(exp2(length(e2)*-.4328)*(.4+.6*g.x))+vec3(.9,.666,.378)*g.z);
 c=al*(1.-me)*E+(envOut(R,ro)*mix(.25,1.,g.x)+uSunC*(g.y*(1.-ro)*3.*pow(max(dot(R,uSunD),1e-4),2./(r3*r3*r3+.002))))*F+al*(vM.z*3.);
 #ifndef MIR
 #ifndef WAFER
 c+=win;
 #endif
 #endif
 c=fogit(c,vW);
#else
 mediump vec3 Z=zone(vW.x);mediump float hy=clamp(N.y*.5+.5,0.,1.);
 #ifdef INST
 ao*=(.60+.40*sst(vW.y*.66667))*mix(.34,1.,hy);
 #endif
 mediump float so=mix(.06,1.,sst((ao/mix(.3,1.,clamp(N.y*.6+.5,0.,1.))-.3)*1.7857));
 c=mix((al*(1.-me)*Z*mix(vec3(1.05,.98,.9),vec3(1.),hy)*(ao*(1.02+.2*dot(N,vec3(-.42,.45,.79))))+envIn(vW,R,ro,Z)*F*so)*uInX,vC*1.75,vM.z);
#endif
 o=enc(c);}`;
const FLOORF = COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;flat in vec4 vM;out vec4 o;uniform sampler2D uFlo,uRef;uniform sampler2DArray uFlT;uniform vec2 uRes,uOff;
void main(){vec3 V=normalize(uCam-vW);float L=vM.w;bool cl=L>2.5;vec4 d=texture(uFlT,vec3(vW.xz*(cl?.833:.22),L-2.)),nz=texture(uDet,vec3(vW.xz*.041,7.));vec3 N=normalize(vec3(d.r*2.-1.,1.,d.g*2.-1.));
 vec2 fu=(vW.xz-vec2(${f(FLOOR.x0)},${f(FLOOR.z0)}))/vec2(${f(FLOOR.x1 - FLOOR.x0)},${f(FLOOR.z1 - FLOOR.z0)});float ao=texture(uFlo,fu).r;ao*=ao;vec3 al=vC*d.a*1.25*(.93+.14*nz.r);float ro=clamp((cl?.22:.5)*d.b*2.*(.8+.4*nz.g),.05,1.);
 vec3 Z=zone(vW.x);float vn=dot(N,V),x=1.-clamp(vn,0.,1.),F=(cl?.13:.04)+(cl?.62:.3)*x*x*x;vec3 R=N*(2.*vn)-V;
 vec2 su=(gl_FragCoord.xy+uOff)/uRes+N.xz*.02;vec4 rf=textureLod(uRef,su,1.2+ro*5.)*.6+textureLod(uRef,su,3.+ro*4.)*.4;vec3 rc=rf.rgb/max(rf.a,.02);rc=rc*rc*4.;vec3 ev=mix(envIn(vW,R,ro,Z)*(uInX*ao),rc,clamp(rf.a,0.,1.));
 o=enc(al*Z*(uInX*ao*1.12*(1.-F))+ev*F);}`;
// ---------- ชุดแสงแบบเบา ----------
// ใช้ตอนกล้องขยับ ซึ่งวาดทั้งจอใหม่ทุกเฟรม สีและความสว่างต้องใกล้ชุดเต็ม (ตรวจด้วย tools/live.mjs) ตัดเฉพาะรายละเอียดที่มองไม่ทัน: ลายนูน การกรองไฮไลต์ และสูตรยกกำลัง
// แสงที่ขึ้นกับทิศของผิวและเงาอบคิดที่จุดยอด ต่อพิกเซลเหลือแค่ลายผิวกับเงาสะท้อน  vD สีกระจายแสง vS สีโลหะ vP [สะท้อนตรง 4.5%, สะท้อนตอนมองเฉียง, ความชันขอบฟ้า (เฉพาะนอกอาคาร)] vQ [ชั้นลาย, ตัวคูณลาย, ตัวบวกลาย, ความคมขอบฟ้า]
const VERTL = `precision highp float; precision highp int;
in vec3 position,normal;in vec4 color,aM,aB;in vec2 uv;
#ifdef INST
in mat4 instanceMatrix;in vec3 instanceColor;
#endif
#ifdef SI
in vec4 iP;
#endif
uniform mat4 modelMatrix,viewMatrix,projectionMatrix;uniform vec4 uMO;uniform float uUS,uInX;uniform sampler2D uZon;
out vec3 vW;out vec2 vU;centroid out mediump vec3 vN,vD,vS;centroid out mediump vec3 vP;flat out mediump vec4 vQ;
#ifdef OUTS
uniform vec3 uSunD;centroid out mediump vec4 vG;
#endif
#ifdef MACH
in vec3 iG;centroid out mediump vec3 vL;
#endif
float sst(float x){x=clamp(x,0.,1.);return x*x*(3.-2.*x);}
void main(){vec3 al=color.rgb*color.rgb,n=normal;vec4 p=vec4(position,1.),M=vec4(aM.xyz/255.,aM.w);float ao=aB.x*aB.x;
#ifdef INST
mat4 I=instanceMatrix;I[0][3]=0.;p=I*p;mat3 R=mat3(I);n=R*(n/vec3(dot(R[0],R[0]),dot(R[1],R[1]),dot(R[2],R[2])));al=mix(al,al*instanceColor,aB.z);if(uMO.x>=0.)M=uMO;
#endif
#ifdef SI
p.xz=vec2(p.x*iP.z+p.z*iP.w,p.z*iP.z-p.x*iP.w)+iP.xy;n.xz=vec2(n.x*iP.z+n.z*iP.w,n.z*iP.z-n.x*iP.w);
#endif
p=modelMatrix*p;vW=p.xyz;n=normalize(n);vN=n;vU=uv*uUS;gl_Position=projectionMatrix*viewMatrix*p;
float ro=M.y,hy=clamp(n.y*.5+.5,0.,1.);
#ifdef INST
ao*=(.60+.40*sst(p.y*.66667))*mix(.34,1.,hy);
#endif
float so=mix(.06,1.,sst((ao/mix(.3,1.,clamp(n.y*.6+.5,0.,1.))-.3)*1.7857))*uInX;
#ifdef OUTS
bool g=p.y<.14&&n.y>.5;vD=al*(1.-M.x);vS=al*M.x;vP=vec3(.045*(1.-M.x),max(0.,1.-ro-.045-M.x*.55),1./(.17+ro*.8));vG=vec4(g?0.:ao,g?0.:aB.y,max(dot(n,uSunD),0.),.62+.38*n.y);vQ=vec4(M.w,g?1.:0.,M.z*3.,.12+ro*.4);
#ifdef MIR
vW.y=-vW.y;
#endif
return;
#endif
vD=al*mix(vec3(1.05,.98,.9),vec3(1.),hy)*((1.-M.x)*ao*(1.02+.2*dot(n,vec3(-.42,.45,.79)))*uInX);vS=al*(M.x*so);
vP=vec3(.045*(1.-M.x)*so,max(0.,1.-ro-.045-M.x*.55)*so,ro*ro*49.+.3);
if(M.z>.5){vD=al*1.346/textureLod(uZon,vec2(p.x*${(1 / ZW).toFixed(6)}+.5,.5),0.).rgb;vS=vec3(0.);vP.xy=vec2(0.);}
bool pl=abs(M.w-7.)<.5;vQ=vec4(M.w,pl?0.:1.25,pl?1.:0.,1./(.16+ro*.5));
#ifdef MACH
vL=pow(max(al*iG*(aB.y*aB.y*(.85-M.x*.4)),vec3(0.)),vec3(.6));
#endif
#ifdef MIR
vW.y=-vW.y;
#endif
}`;
const LCOM = COMMON + `
in highp vec3 vW;centroid in mediump vec3 vN,vC;in highp vec2 vU;centroid in mediump vec2 vB;flat in mediump vec4 vM;out mediump vec4 o;
`;
// เงาสะท้อนห้องแบบเบา: แผงไฟเพดานและผนัง  ความถี่ที่เงาวิ่งต่อพิกเซล (fq) กันขอบมนเป็นเม็ดยิบ  kt = ความคมขอบฟ้า
const ENVL = `mediump vec3 envL(highp vec3 P,mediump vec3 R,mediump vec3 zp,mediump float kt){float t=hc(P)/max(R.y,.02);vec2 q=P.xz+R.xz*t,fq=fwidth(q);mediump float u=t,b=1./kt-.16;
 return mix(zp*(.36+.2*R.y),zone(q.x)*((.2+3.1*textureLod(uPan,q*vec2(.333333,.4),log2(1.28+u*(b*b*196.+.3)+max(fq.x,fq.y)*34.1)).r)*max(1.-u*.0125,.25)),sst(R.y*kt));}
`;
// เงาสะท้อนไฟเพดานแบบเบา: แผงไฟเป็นสีเทาจึงคิดค่าเดียวแล้วคูณสีโซนทีหลัง K = ความฟุ้งตามความหยาบผิว คิดมาจากจุดยอด
const ENVE = `mediump float envE(highp vec3 P,mediump vec3 R,mediump float kt,mediump float K){float t=hc(P)/max(R.y,.02);vec2 q=(P.xz+R.xz*t)*vec2(.333333,.4);return mix(.36+.2*R.y,.2+3.1*textureLod(uPan,q,log2(1.28+t*K+fwidth(q.x+q.y)*80.)).r,clamp(R.y*kt,0.,1.));}
`;
const SOLIDL = COMMON + ENVE + `in highp vec3 vW;in highp vec2 vU;centroid in mediump vec3 vN,vD,vS;centroid in mediump vec3 vP;flat in mediump vec4 vQ;out mediump vec4 o;uniform float uBias;
#ifdef MACH
centroid in mediump vec3 vL;
#endif
void main(){vec3 D=uCam-vW;
 mediump vec3 V=normalize(D),Z=zone(vW.x);mediump float vn=dot(vN,V),a=1.;
#ifndef MIR
 a=texture(uDet,vec3(vU,vQ.x),uBias).a*vQ.y+vQ.z;
#endif
 mediump vec3 c=(vD*a+(vS*a+(vP.x+vP.y*pw5(1.-clamp(vn,0.,1.))))*envE(vW,vN*(2.*vn)-V,vQ.w,vP.z))*Z;
#ifdef MIR
 o=vec4(sqrt(clamp(c*.25,0.,1.)),1.);
#else
 o=vec4(tl(c),1.);
#ifdef MACH
 o.rgb+=vL;
#endif
#endif
}`;
const SOLIDX = LCOM + ENVL + `uniform sampler2D uGnd,uWaf;
void main(){vec3 D=uCam-vW;float l2=dot(D,D),il=inversesqrt(l2);mediump vec3 V=D*il,N=normalize(vN),al=vC,c;mediump float me=vM.x,ro=vM.y,ao=vB.x*vB.x;
#ifdef WAFER
 mediump vec2 q=vU*2.-1.;mediump float top=step(.9,abs(vB.y));mediump vec4 w=texture(uWaf,vU);mediump vec3 H=V*2.+N;mediump float h=dot(H.xz,vec2(.8,.6))*1.9+dot(q,vec2(.35,-.5))+length(q)*.35;mediump vec3 rb=.5+.5*cos(6.2832*(h+vec3(0.,.33,.67)));al=mix(vec3(.62,.66,.70),mix(w.rgb,w.rgb*(.35+rb*1.5),.78),step(length(q),.985))*vC;me=1.;ro=.16;ao=1.;
#elif !defined(MIR)
 mediump vec4 d=texture(uDet,vec3(vU,vM.w));if(abs(vM.w-7.)<.5)d.ba=vec2(.5,.8);al*=d.a*1.25;ro=clamp(ro*d.b*2.,.03,1.);
#endif
 mediump float vn=dot(N,V);mediump vec3 R=N*(2.*vn)-V,F0=mix(vec3(.045),al,me),F=F0+max(vec3(1.-ro)-F0,0.)*pw5(1.-clamp(vn,0.,1.));
#ifdef OUTS
 mediump vec3 g=vec3(ao,vB.y,0.);if(vW.y<.14){vec2 t=(vW.xz-vec2(${f(GND.x0)},${f(GND.z0)}))/vec2(${f(GND.x1 - GND.x0)},${f(GND.z1 - GND.z0)});g=texture(uGnd,t).rgb;g.xz*=g.xz;}
 mediump float nl=max(dot(N,uSunD),0.);vec2 e2=max(abs(vW.xz-vec2(${f((MX0 + CX1) / 2)},0.))-vec2(${f((CX1 - MX0) / 2)},${f(CZ)}),0.);
 mediump vec3 E=uSunC*(nl*g.y)+uAmb*((.62+.38*N.y)*g.x);E+=uNight*(vec3(.55,.44,.275)*((.4+.6*g.x)/(1.+dot(e2,e2)*.12))+vec3(.9,.666,.378)*g.z);
 c=al*(1.-me)*E+mix(uAmb*.42,mix(uSkyH,uSkyT,sqrt(max(R.y,0.))),sst((R.y+.12+ro*.4)/(.17+ro*.8)))*mix(.25,1.,g.x)*F+al*(vM.z*3.);
 #ifndef MIR
 if(vM.w>7.5)c+=vec3(1.,.70,.36)*(sst((d.g-.45)*10.)*uNight*(.35+d.g*.65)*1.25);
 #endif
 float x=max(l2*il-90.,0.)*.0046;c=mix(mix(uFog,uSkyH,.35),c,1./(1.+x*(.65+x*1.05)));
#else
 mediump vec3 Z=zone(vW.x);mediump float hy=clamp(N.y*.5+.5,0.,1.);
 #ifdef INST
 ao*=(.60+.40*sst(vW.y*.66667))*mix(.34,1.,hy);
 #endif
 mediump float so=mix(.06,1.,sst((ao/mix(.3,1.,clamp(N.y*.6+.5,0.,1.))-.3)*1.7857));
 c=mix((al*(1.-me)*Z*mix(vec3(1.05,.98,.9),vec3(1.),hy)*(ao*(1.02+.2*dot(N,vec3(-.42,.45,.79))))+envL(vW,R,Z,1./(.16+ro*.5))*F*so)*uInX,vC*1.75,vM.z);
#endif
#ifdef MIR
 o=vec4(sqrt(clamp(c*.25,0.,1.)),1.);
#else
 o=vec4(tl(c),1.);
#endif
}`;
const OUTL = COMMON + `in highp vec3 vW;in highp vec2 vU;centroid in mediump vec3 vN,vD,vS;centroid in mediump vec3 vP;centroid in mediump vec4 vG;flat in mediump vec4 vQ;out mediump vec4 o;uniform sampler2D uGnd;uniform float uBias;
void main(){vec3 D=uCam-vW;float l2=dot(D,D),il=inversesqrt(l2);mediump vec3 V=D*il;mediump float vn=dot(vN,V),y=2.*vn*vN.y-V.y;
 mediump vec4 d=texture(uDet,vec3(vU,vQ.x),uBias);mediump vec3 g=texture(uGnd,(vW.xz-vec2(${f(GND.x0)},${f(GND.z0)}))/vec2(${f(GND.x1 - GND.x0)},${f(GND.z1 - GND.z0)})).rgb*vQ.y;g.xz*=g.xz;g.xy+=vG.xy;mediump float a=d.a*1.25,n=sst((d.g-.45)*10.)*step(7.5,vQ.x);
 vec2 e2=max(abs(vW.xz-vec2(${f((MX0 + CX1) / 2)},0.))-vec2(${f((CX1 - MX0) / 2)},${f(CZ)}),0.);
 mediump vec3 E=uSunC*(vG.z*g.y)+uAmb*(vG.w*g.x)+vec3(.55,.44,.275)*(uNight*(.4+.6*g.x)/(1.+dot(e2,e2)*.12))+vec3(.9,.666,.378)*(uNight*g.z)+vQ.z;
 mediump vec3 c=vD*a*E+mix(uAmb*.42,mix(uSkyH,uSkyT,sqrt(max(y,0.))),sst((y+vQ.w)*vP.z))*(vS*a+(vP.x+vP.y*pw5(1.-clamp(vn,0.,1.))))*(.25+.75*g.x)+vec3(1.,.70,.36)*(n*uNight*(.44+d.g*.81));
 mediump float x=max(l2*il-90.,0.)*.0046;o=vec4(tl(mix(mix(uFog,uSkyH,.35),c,1./(1.+x*(.65+x*1.05)))),1.);}`;
const FLOORL = COMMON + `in highp vec3 vW;centroid in mediump vec3 vC;flat in mediump vec4 vM;out mediump vec4 o;uniform sampler2D uFlo,uRef;uniform mediump sampler2DArray uFlT;uniform vec2 uRes,uOff;uniform float uLod,uBias;
void main(){vec3 D=uCam-vW;float il=inversesqrt(dot(D,D));mediump vec3 V=D*il;bool cl=vM.w>2.5;mediump vec4 d=texture(uFlT,vec3(vW.xz*(cl?.833:.22),vM.w-2.),uBias);mediump vec2 n=d.rg*2.-1.;
 mediump float ao=texture(uFlo,(vW.xz-vec2(${f(FLOOR.x0)},${f(FLOOR.z0)}))/vec2(${f(FLOOR.x1 - FLOOR.x0)},${f(FLOOR.z1 - FLOOR.z0)})).r,ro=(cl?.44:1.)*d.b,x=1.-V.y,x3=x*x*x,F=(cl?.13:.04)+(cl?.62:.3)*x3;ao*=ao*uInX;
 mediump vec3 Z=zone(vW.x);mediump vec4 rf=textureLod(uRef,(gl_FragCoord.xy+uOff)/uRes+n*.02,1.8+uLod+ro*4.6);
 o=vec4(tl(vC*Z*(d.a*1.25*ao*1.12*(1.-F))+Z*(.38*ao*(1.-rf.a)*F)+rf.rgb*rf.rgb*(4.*F)),1.);}`;
const GLASSL = COMMON + `in highp vec3 vW;centroid in mediump vec3 vN,vC;out mediump vec4 o;void main(){mediump vec3 V=normalize(uCam-vW);mediump float vn=dot(vN,V),x=1.-min(abs(vn),1.),F=.03+.62*pw5(x),y=2.*vn*vN.y-V.y;
 mediump vec3 Z=zone(vW.x),e;if(ins(vW)){float t=hc(vW)/max(y,.02);mediump float pn=textureLod(uPan,(vW.xz+(vN.xz*(2.*vn)-V.xz)*t)*vec2(.333333,.4),min(2.8+t*.11,6.5)).r;e=Z*(uInX*mix(.34+.07*y,(.18+2.8*pn)/(1.+t*.017),sst(y*4.1667))*(1.-.7*sst(abs(vN.y)*2.-.6)));}else e=mix(uSkyH,uSkyT,max(y,0.));
 mediump float a=.0385+F*.385;o=vec4(tl(e*F*.9+vC*Z*(uInX*.014))*(.24+F),a)*(2.-a);}`;
const LEAFL = COMMON + `in vec3 vW;centroid in mediump vec3 vN,vC;in vec2 vU;centroid in mediump vec2 vB;out mediump vec4 o;uniform sampler2D uWaf;void main(){mediump vec4 d=texture(uWaf,vU);mediump float a=(d.a-.42)/max(fwidth(d.a),.001)+.5;if(a<.1)discard;vec3 D=uCam-vW;float l2=dot(D,D),il=inversesqrt(l2);mediump float s=max(-dot(D,uSunD)*il,0.);s*=s;
 mediump vec3 c=vC*(.55+d.g*.9)*(uSunC*((max(dot(vN,uSunD)*.72+.28,0.)+s*s*.5)*vB.y)+uAmb*((.66+.34*vN.y)*vB.x*vB.x*1.15));mediump float x=max(l2*il-90.,0.)*.0046;o=vec4(tl(mix(mix(uFog,uSkyH,.35),c,1./(1.+x*(.65+x*1.05)))),min(a,1.));}`;
const DECALL = COMMON + `in vec3 vW;centroid in mediump vec3 vN,vC;in vec2 vU;in mediump float vE;out mediump vec4 o;uniform sampler2D uDec;uniform float uBias;void main(){mediump vec4 d=texture(uDec,vU,uBias);if(d.a<.02)discard;d.rgb/=max(d.a,.01);mediump vec3 al=d.rgb*d.rgb*vC;bool in_=ins(vW);mediump vec3 Z=zone(vW.x),E=in_?Z*(uInX*(.72+.28*vN.y)*.95):uAmb*.8+uSunC*(max(dot(vN,uSunD),0.)*.8);o=vec4(tl(mix(al*E+(in_?Z*(uInX*.03):uAmb*.03),al*2.6,vE)),d.a);}`;
// เพดานในภาพสะท้อนของพื้นชุดเบา: คิดที่นี่ซึ่งมีพิกเซลน้อยกว่าจอ 9 เท่า พื้นจึงแค่อ่านภาพสะท้อนอย่างเดียว   มองเฉียงมาก = กลืนเป็นสีผนัง
const CMIR = COMMON + `in highp vec3 vW;out mediump vec4 o;void main(){vec3 D=uCam-vW;mediump float y=-D.y*inversesqrt(dot(D,D)),x=1.-y,p=
#ifdef ROOF
 .30;
#else
 texture(uPan,vW.xz*vec2(.333333,.4)).r;
#endif
 mediump vec3 c=zone(vW.x)*(uInX*mix(.36+.2*y,.2+3.1*p,clamp(y*4.,0.,1.))*(1.-.6*x*x*x));o=vec4(sqrt(clamp(c*.25,0.,1.)),1.);}`;
const CEILL = COMMON + `in highp vec3 vW;out mediump vec4 o;uniform float uBias;void main(){mediump vec2 p=texture(uPan,vW.xz*vec2(.333333,.4),uBias).rg;o=vec4(tl(zone(vW.x)*(uInX*mix(.42-.21*p.y,3.4,p.x))),1.);}`;
const ROOFL = COMMON + `in highp vec3 vW;out mediump vec4 o;void main(){float x=vW.x*.0833333;mediump float w=fwidth(vW.x)+.03,q=abs(fract(x+${f(-MX0 / 12 + .5)})-.5)*12.,r=abs(fract(vW.x*.9)-.5);o=vec4(tl(zone(vW.x)*(uInX*mix(vec3(.15,.165,.18)*(.8+.5*r),vec3(.74)+uSkyH*1.32,sst((.7+w-q)/(2.*w))))),1.);}`;
// วัสดุเบาใช้ค่า uniform ชุดเดียวกับตัวเต็ม
const light = (M, fs) => {
  const { defs, fs: F } = M.userData; let vs = M.vertexShader; if (!fs) { if (F === FLOORF) fs = FLOORL; else if (F !== SOLID) return; else if (/WAFER/.test(defs)) fs = SOLIDX; else if (/OUTS/.test(defs)) { fs = OUTL; vs = defs + VERTL; } else { fs = M.userData.lite + SOLIDL; vs = defs + M.userData.lite + VERTL; } }
  const L = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: vs, fragmentShader: defs + fs }); for (const k of ['side', 'transparent', 'depthWrite', 'depthFunc', 'blending', 'blendEquation', 'blendSrc', 'blendDst', 'blendSrcAlpha', 'blendDstAlpha', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'alphaToCoverage']) L[k] = M[k]; L.uniforms = M.uniforms; L.userData = M.userData; L.name = (M.name || '') + '_'; M.lite = L; L.full = M;
};
const m = (vs, fs, o = {}) => { const { defs, order, add, lite, ...r } = o; const M = new T.RawShaderMaterial({ glslVersion: T.GLSL3, vertexShader: (defs || '') + vs, fragmentShader: (defs || '') + fs, uniforms: { ...U, uMO: { value: new T.Vector4(-1, 0, 0, 0) }, uUS: { value: 1 } }, ...r }); M.userData = { order: order || 0, add, fs, defs: defs || '', lite: lite || '' }; return M; };
const PM = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendEquation: T.AddEquation, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }, ADD = { ...PM, blendDst: T.OneFactor };
const inst = (mo, defs = '#define INST\n', extra) => { const x = m(VERT, SOLID, { defs, ...extra }); if (mo) { x.uniforms.uMO.value.set(...mo); if (mo[3] === 1) x.uniforms.uUS.value = 1 / 1.4; } return x; };

const BILL = `precision highp float;in vec3 position;in mat4 instanceMatrix;in vec3 instanceColor;uniform mat4 viewMatrix,projectionMatrix;out vec2 v;out vec3 c;out float t;void main(){vec4 p=viewMatrix*vec4(instanceMatrix[3].xyz,1.);p.xy+=position.xy*vec2(instanceMatrix[0][0],instanceMatrix[1][1]);v=position.xy*2.;c=instanceColor;t=instanceMatrix[0][3];gl_Position=projectionMatrix*p;}`;
const RIB = `precision highp float;in vec3 position;in mat4 instanceMatrix;in vec3 instanceColor;uniform mat4 viewMatrix,projectionMatrix;uniform vec3 uCam;out vec2 v;out vec3 c;void main(){vec3 a=instanceMatrix[0].xyz,b=instanceMatrix[1].xyz,p=mix(a,b,position.y),s=normalize(cross(b-a,uCam-p));float w=mix(instanceMatrix[0][3],instanceMatrix[1][3],position.y);p+=s*position.x*w*1.5;v=vec2(position.x,position.y);c=instanceColor;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`;
const FLAT = `precision highp float;in vec3 position;in vec2 uv;in mat4 instanceMatrix;in vec3 instanceColor;uniform mat4 viewMatrix,projectionMatrix;out vec2 v;out vec3 c;out float t;void main(){mat4 I=instanceMatrix;t=I[0][3];I[0][3]=0.;v=uv;c=instanceColor;gl_Position=projectionMatrix*viewMatrix*I*vec4(position,1.);}`;
const QUAD = `precision highp float;in vec3 position;out vec2 v;void main(){v=position.xy;gl_Position=vec4(position.xy,0.,1.);}`, own = (M, u) => { for (const k in u) M.uniforms[k] = { value: u[k] }; return M; };
const COPY = `precision highp float;uniform sampler2D uCol;uniform highp sampler2D uDep;uniform vec2 uOff;in vec2 v;out vec4 o;void main(){ivec2 p=ivec2(gl_FragCoord.xy-uOff),h=textureSize(uDep,0)-1;o=vec4(texelFetch(uCol,p,0).rgb,1.);float d=texelFetch(uDep,p,0).r;if(d<.1)d=max(max(texelFetch(uDep,min(p+ivec2(1,0),h),0).r,texelFetch(uDep,max(p-ivec2(1,0),0),0).r),max(texelFetch(uDep,min(p+ivec2(0,1),h),0).r,texelFetch(uDep,max(p-ivec2(0,1),0),0).r));gl_FragDepth=d;}`;
export const mats = () => { const M = full(); for (const k in M) light(M[k], { glass: GLASSL, decal: DECALL, leaf: LEAFL, ceil: CEILL, roof: ROOFL }[k]); return M; };
const full = () => ({
  // mach = เครื่องจักร เหมือน solidIn แต่ชุดเบารวมแสงเรืองในเครื่อง (uGlow) ไว้ในตัว ไม่ต้องวาดผิวซ้ำอีกชั้น
  solidIn: m(VERT, SOLID), kit: m(VERT, SOLID, { defs: '#define SI\n' }), mach: m(VERT, SOLID, { defs: '#define SI\n', lite: '#define MACH\n' }), mir: m(VERT, SOLID, { defs: '#define SI\n#define MIR\n' }), solidOut: m(VERT, SOLID, { defs: '#define OUTS\n', order: .5 }), floor: m(VERT, FLOORF, { order: .2 }),
  glass: m(VERT, COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;flat in vec4 vM;out vec4 o;void main(){vec3 N=normalize(vN),V=normalize(uCam-vW);float vn=dot(N,V),F=.03+.62*pw5(1.-clamp(abs(vn),0.,1.));vec3 R=N*(2.*vn)-V,Z=zone(vW.x);bool in_=ins(vW);vec3 e=in_?envGl(vW,R,Z)*(uInX*(1.-.7*sst(abs(N.y)*2.-.6))):envOut(R,.05);vec3 t=vC*Z*(uInX*.014);float a=.0385+F*.385;o=vec4(tm(e*F*.9+t)*(.24+F),a)*(2.-a);}`, { defs: '#define SI\n', ...PM, order: 3 }), // ด้านหน้าและด้านหลังแผ่นสะท้อนเหมือนกัน จึงรวมสองชั้นในครั้งเดียว
  decal: m(`precision highp float;in vec3 position,normal,color;in vec2 uv;in float aE;
#ifdef SI
in vec4 iP;
#endif
uniform mat4 modelMatrix,viewMatrix,projectionMatrix;out vec3 vW;centroid out vec3 vN,vC;out vec2 vU;out float vE;void main(){vec4 p=vec4(position,1.);vec3 n=normal;
#ifdef SI
p.xz=vec2(p.x*iP.z+p.z*iP.w,p.z*iP.z-p.x*iP.w)+iP.xy;n.xz=vec2(n.x*iP.z+n.z*iP.w,n.z*iP.z-n.x*iP.w);
#endif
p=modelMatrix*p;vW=p.xyz;vN=n;vC=color;vU=uv;vE=aE;gl_Position=projectionMatrix*viewMatrix*p;}`,
    COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;in float vE;out vec4 o;uniform sampler2D uDec;void main(){vec4 d=texture(uDec,vU);if(d.a<.02)discard;d.rgb/=max(d.a,.01);vec3 al=d.rgb*d.rgb*vC,V=normalize(uCam-vW),N=normalize(vN);bool in_=ins(vW);vec3 Z=zone(vW.x),E=in_?Z*(uInX*(.72+.28*N.y)*.95):uAmb*.8+uSunC*max(dot(N,uSunD),0.)*.8;vec3 R=reflect(-V,N);vec3 c=al*E+(in_?envIn(vW,R,.3,Z)*uInX:envOut(R,.3))*.05;c=mix(c,al*2.6,vE);if(!in_)c=fogit(c,vW);o=vec4(tm(c),d.a);}`, { defs: '#define SI\n', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, order: 2 }),
  sky: m(`precision highp float;in vec3 position;uniform mat4 viewMatrix,projectionMatrix;uniform vec3 uCam;out vec3 d;void main(){d=position;vec4 p=projectionMatrix*viewMatrix*vec4(position*380.+uCam,1.);gl_Position=p;}`, COMMON + `in vec3 d;out vec4 o;void main(){vec3 R=normalize(d);vec3 c=sky(R);vec2 q=R.xz/(max(R.y,.0)+.16);vec4 n=texture(uDet,vec3(q*.055,7.)),n2=texture(uDet,vec3(q*.17+.3,7.));float k=smoothstep(.5,.78,n.r*.68+n2.g*.36)*smoothstep(.0,.16,R.y);c=mix(c,uSkyH*.75+uSunC*(.32+.5*pow(max(dot(R,uSunD),0.),3.)),k*.72);o=enc(c);}`, { side: T.BackSide, depthWrite: false, order: .9 }),
  leaf: m(`precision highp float;in vec3 position,normal;in vec4 color,aB;in vec2 uv;uniform mat4 viewMatrix,projectionMatrix;out vec3 vW;centroid out vec3 vN,vC;out vec2 vU;centroid out vec2 vB;void main(){vW=position;vN=normal;vC=color.rgb*color.rgb;vU=uv;vB=aB.xy;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`, COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;out vec4 o;uniform sampler2D uWaf;void main(){vec4 d=texture(uWaf,vU);float a=(d.a-.42)/max(fwidth(d.a),.001)+.5;if(a<.1)discard;vec3 N=normalize(vN),V=normalize(uCam-vW);float ao=vB.x*vB.x,nl=dot(N,uSunD);vec3 al=vC*(.55+d.g*.9);vec3 c=al*(uSunC*(max(nl*.72+.28,0.)*vB.y+pow(max(dot(-V,uSunD),0.),4.)*.5*vB.y)+uAmb*(.66+.34*N.y)*ao*1.15);o=vec4(tm(fogit(c,vW)),clamp(a,0.,1.));}`, { side: T.DoubleSide, alphaToCoverage: true, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.ZeroFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor, order: .6 }),
  // เพดานห้องสะอาด (แผงไฟ + ร่องแผ่น) กับหลังคาโรงวัตถุดิบ วาดหลังของอื่น ส่วนที่โดนบังจึงไม่ต้องลงสี
  ceil: m(VERT, COMMON + `in vec3 vW;out vec4 o;void main(){float d=length(uCam-vW),b=.02+d*.0015;float p=panel(vW.xz,max(b,length(fwidth(vW.xz))*.6));vec2 g=abs(fract(vW.xz/vec2(1.5,1.25))-.5);float j=smoothstep(.47,.49,max(g.x,g.y));o=enc(zone(vW.x)*uInX*mix(.42*(1.-j*.5),3.4,p));}`, { order: .15 }),
  cmir: m(VERT, CMIR, { defs: '#define MIR\n', order: .15 }), rmir: m(VERT, CMIR, { defs: '#define MIR\n#define ROOF\n', order: .15 }),
  roof: m(VERT, COMMON + `in vec3 vW;out vec4 o;void main(){float q=abs(fract((vW.x+${f(-MX0)})/12.+.5)-.5)*12.,w=fwidth(vW.x)+.03,r=abs(fract(vW.x*.9)-.5);o=enc(zone(vW.x)*uInX*mix(vec3(.15,.165,.18)*(.8+.5*r),mix(vec3(1.5),uSkyH*2.2+.35,.6),1.-smoothstep(.7-w,.7+w,q)));}`, { order: .15 }),
  // ภาพฉากนิ่งที่เก็บไว้ -> จอ: comp = กล้องตรงกันพอดี, copy = แถบเล็กลงภาพใหญ่ (พิกเซลขอบบางจุดได้ความลึกเป็น 0 ใช้ของข้างๆ แทน)
  comp: m(QUAD, `precision highp float;uniform sampler2D uCol,uOld;uniform highp sampler2D uDep;uniform float uFade;in vec2 v;out vec4 o;void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=vec4(texelFetch(uCol,p,0).rgb,1.);if(uFade>0.)o.rgb=mix(o.rgb,texelFetch(uOld,p,0).rgb,uFade);gl_FragDepth=texelFetch(uDep,p,0).r;}`, { depthFunc: T.AlwaysDepth, order: -10 }),
  copy: own(m(QUAD, COPY, { depthFunc: T.AlwaysDepth }), { uCol: null, uDep: null }),
  // ภาพสดความละเอียดต่ำ -> จอ: เพิ่มความคมก่อนที่เบราว์เซอร์จะขยาย  เทียบจุดนี้กับค่าเฉลี่ยรอบตัว (อ่านแค่ 2 จุด เพราะตัวกรองภาพเฉลี่ยให้จุดละ 4 พิกเซล) แล้วเน้นส่วนต่าง จำกัดไว้กันขอบขาวและกันเงากลายเป็นดำสนิท
  crisp: own(m(QUAD, `precision mediump float;uniform sampler2D uCol;uniform vec3 uPx;in highp vec2 v;out vec4 o;void main(){highp vec2 u=v*.5+.5;vec3 c=texture(uCol,u).rgb,a=(texture(uCol,u+uPx.xy).rgb+texture(uCol,u-uPx.xy).rgb)*.5;o=vec4(max(c+clamp((c-a)*uPx.z,-.12,.12),c*.5),1.);}`, { depthFunc: T.AlwaysDepth, depthWrite: false }), { uCol: null, uPx: new T.Vector3() }),
  // วัตถุขยับ
  paint: inst(MATS_(0, .34, 0, 0)), metal: inst(MATS_(1, .22, 0, 1)), mirror: inst(MATS_(1, .04, 0, 7)), hot: inst(MATS_(0, 1, 1, 7)), multi: inst(null), multiOut: inst(null, '#define INST\n#define OUTS\n'), wafer: inst(MATS_(1, .16, 0, 7), '#define INST\n#define WAFER\n'), copper: inst(MATS_(1, .2, 0, 7), '#define INST\n#define WAFER\n'),
  add: m(FLAT.replace('in vec2 uv;', 'in vec2 uv;in vec3 normal;uniform vec3 uCam;').replace('v=uv;', 'vec3 n=normalize(mat3(I)*normal),w=(I*vec4(position,1.)).xyz;v=vec2(abs(dot(n,normalize(uCam-w))),0.);'), COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){o=vec4(c*(.35+.65*v.x),0.);}`, { ...ADD, order: 5, add: 1 }),
  halo: m(BILL, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){float r=length(v);float e=max(1.-r,0.);float g=(exp(-r*r*6.)*.42+exp(-r*r*46.)*.75)*e;if(t>.5){float k=exp(-abs(v.y)*70.)*exp(-abs(v.x)*3.4)+exp(-abs(v.x)*90.)*exp(-abs(v.y)*5.)*.6;g+=k*.7*e;}vec3 w=c*g;w+=max(max(c.r,c.g),c.b)*exp(-r*r*46.)*.35*e;o=vec4(w,0.);}`, { ...ADD, order: 6, add: 1 }),
  beam: m(RIB, COMMON + `in vec2 v;in vec3 c;out vec4 o;void main(){float s=v.x*v.x;float g=(exp(-s*5.)*.5)*(1.-s);float k=exp(-s*42.);o=vec4(c*g+(c*.45+max(max(c.r,c.g),c.b)*.4)*k,0.);}`, { ...ADD, side: T.DoubleSide, order: 5, add: 1 }),
  smoke: m(BILL, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){float r=length(v);vec4 n=texture(uDet,vec3(v*.13+t,7.));float a=smoothstep(1.,.1,r)*smoothstep(.25,.75,n.r+.25*(1.-r))*.34*c.r;vec3 k=uAmb*.9+uSunC*.55;o=vec4(tm(k)*a,a);}`, { ...PM, order: 7 }),
  shade: m(FLAT, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){float r=length(v*2.-1.);float a=smoothstep(1.,.15,r)*c.r*.62;o=vec4(0.,0.,0.,a);}`, { ...PM, order: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
  spill: m(FLAT, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;uniform sampler2D uSpill;void main(){float g=texture(uSpill,vec2((clamp(v.x,.02,.98)+t)/16.,1.-v.y)).r;g*=g;o=vec4(c*g*.8,0.);}`, { ...ADD, order: 1, add: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  pad: m(FLAT, COMMON + `in vec2 v;in vec3 c;in float t;out vec4 o;void main(){vec2 p=abs(v*2.-1.);vec2 w=fwidth(v*2.)*1.2;vec2 e=smoothstep(1.-w*(t>.5?2.6:1.9),1.-w*1.,p);float a=max(e.x,e.y);vec2 q=v*2.-1.;float dash=step(.42,fract((p.x>p.y*1.0?q.y:q.x)*4.+.25));a*=t>.5?step(.74,min(p.x,p.y))*1.6:dash;float pl=max(step(p.x,w.x*1.1)*step(p.y,.11),step(p.y,w.y*1.1)*step(p.x,.11*w.x/w.y));if(t<.5)a=max(a,pl);a=clamp(a*c.r,0.,1.);vec3 k=t>.5?vec3(1.,.68,.12):vec3(.26,.36,.38);a*=t>.5?.95:.62;o=vec4(k*a,a);}`, { ...PM, order: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
  glowlit: m(VERT, COMMON + `in vec3 vW;centroid in vec3 vN,vC;in vec2 vU;centroid in vec2 vB;flat in vec4 vM;out vec4 o;void main(){float g=vB.y*vB.y;o=vec4(pow(max(vC*g*(.85-vM.x*.4),vec3(0.)),vec3(.6)),0.);}`, { defs: '#define INST\n#define GLW\n', ...ADD, order: 1, polygonOffset: true, polygonOffsetFactor: -1.5, polygonOffsetUnits: -6 }),
  text: m(`precision highp float;in vec3 position;in vec2 uv;uniform mat4 modelMatrix,viewMatrix,projectionMatrix;out vec2 v;out vec3 w;void main(){v=uv;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`, COMMON + `in vec2 v;in vec3 w;out vec4 o;uniform sampler2D uMap;void main(){vec4 d=texture(uMap,v);bool i=ins(w);vec3 e=i?zone(w.x)*uInX:uAmb+uSunC*.4+uNight*.35;o=vec4(tm(d.rgb/max(d.a,.01)*d.rgb/max(d.a,.01)*e),d.a);}`, { transparent: true, depthWrite: false, order: 2, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
});
function MATS_(...a) { return a; }
export const MODES = {
  day: { name: 'กลางวัน', sun: [1.75, 1.5, 1.15], top: [.10, .27, .62], hor: [.58, .74, .90], amb: [.40, .52, .70], fog: [.56, .70, .84], night: 0, inx: .98, exp: .74 },
  dusk: { name: 'ยามเย็น', sun: [1.28, .60, .28], top: [.07, .13, .36], hor: [.94, .52, .34], amb: [.24, .30, .46], fog: [.52, .41, .43], night: .9, inx: .86, exp: .84 },
  night: { name: 'กลางคืน', sun: [.10, .14, .24], top: [.012, .022, .06], hor: [.06, .085, .17], amb: [.055, .08, .15], fog: [.05, .07, .14], night: 1, inx: .8, exp: .9 },
};
export function setMode(k) { const q = MODES[k]; U.uSunC.value.setRGB(...q.sun); U.uSkyT.value.setRGB(...q.top); U.uSkyH.value.setRGB(...q.hor); U.uAmb.value.setRGB(...q.amb); U.uFog.value.setRGB(...q.fog); U.uNight.value = q.night; U.uInX.value = q.inx; U.uExp.value = q.exp; }

// ตารางสำเร็จรูปแทนสูตรที่เคยคิดใหม่ทุกพิกเซล: สีไฟตามแนวโรงงาน และแผงไฟเพดานหนึ่งช่อง (3 x 2.5 เมตร)
export function luts() {
  const st = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); }, n = 4096, z = new Uint8Array(n * 4), mid = CX0;
  for (let i = 0; i < n; i++) { const x = ((i + .5) / n - .5) * ZW, y = st(Y0 - .3, Y0 + .3, x) * (1 - st(Y1 - .3, Y1 + .3, x)), a = x < mid ? [1.2, 1.1, .97] : [.97, 1, 1.05]; [1.62, 1.1, .46].forEach((v, k) => z[i * 4 + k] = Math.round((a[k] + (v - a[k]) * y) / 1.7 * 255)); z[i * 4 + 3] = 255; }
  const P = 128, d = new Uint8Array(P * P * 4), cov = (i, p, w) => { let s = 0; for (let k = 0; k < 16; k++) s += Math.abs((i + (k + .5) / 16) / P - .5) * p < w; return s / 16; }, gap = (x, y) => { let s = 0; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) s += st(.47, .49, Math.max(Math.abs((x + (i + .5) / 4) / P * 2 % 1 - .5), Math.abs((y + (j + .5) / 4) / P * 2 % 1 - .5))); return s / 16; }; for (let y = 0; y < P; y++) for (let x = 0; x < P; x++) { const k = (y * P + x) * 4; d[k] = cov(x, 3, .6) * cov(y, 2.5, 1.06) * 255; d[k + 1] = gap(x, y) * 255; d[k + 3] = 255; }
  const t = (a, w, h, mip) => { const t = new T.DataTexture(a, w, h, T.RGBAFormat); t.magFilter = T.LinearFilter; t.minFilter = mip ? T.LinearMipmapLinearFilter : T.LinearFilter; t.generateMipmaps = mip; if (mip) { t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; } t.needsUpdate = true; return t; }; U.uZon.value = t(z, n, 1, false); U.uPan.value = t(d, P, P, true);
}
