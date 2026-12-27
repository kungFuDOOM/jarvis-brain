// All GLSL in one place. Everything is written in linear light; OutputPass does ACES and sRGB once, at the very end.
import {ATLAS} from './icons.js';
import {N} from './roster.js';
import {SLOTS} from './model.js';

export const NOISE = /* glsl */ `
float h31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p,p.yzx+33.33); return fract((p.x+p.y)*p.z); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fbm(vec3 p){ return vn(p)*.55 + vn(p*2.07+7.1)*.29 + vn(p*4.3+3.7)*.16; }
#define TAU 6.2831853
float gridl(float x, float w){ float a = min(fwidth(x),.25)*.9+1e-5; return 1.-smoothstep(w-a,w+a,abs(fract(x)-.5)); }
float band(float d, float w){ float a = fwidth(d)*.9+1e-5; return 1.-smoothstep(w-a,w+a,abs(d)); }
`;

// ------------------------------------------------------------ shared per bot data
export const SHARED_V = /* glsl */ `
uniform vec3 uPos[${N}]; uniform vec4 uSt[${N}]; uniform vec3 uCol[${N}];
uniform float uNodeR; uniform float uTime; uniform vec2 uDepth;
float dimOf(float vz){ return mix(.38, 1., smoothstep(-uDepth.y, uDepth.y*.55, vz + uDepth.x)); }
`;

// uSt = (activity, visibility, highlight, pop-in scale)
export const NODE_V = /* glsl */ `
attribute float aId; varying vec2 vP; flat varying int vId; varying vec4 vSt; varying vec3 vCol; varying float vDim;
${SHARED_V}
void main(){ int id=int(aId+.5); vId=id; vP=position.xy*2.1; vSt=uSt[id]; vCol=uCol[id];
  vec4 mv=viewMatrix*vec4(uPos[id],1.); vDim=dimOf(mv.z);
  float s=uNodeR*vSt.w*(1.+.1*vSt.x+.22*vSt.z);
  mv.xy+=vP*s; gl_Position=projectionMatrix*mv; }`;
export const NODE_F = /* glsl */ `
varying vec2 vP; flat varying int vId; varying vec4 vSt; varying vec3 vCol; varying float vDim;
uniform sampler2D uAtlas; uniform float uTime; uniform float uSides[${N}];
${NOISE}
float ngon(vec2 p,float n,float r){ float a=atan(p.x,p.y), s=TAU/n; return cos(floor(.5+a/s)*s-a)*length(p)-r; }
void main(){
  float act=vSt.x, vis=vSt.y, sel=vSt.z, r=length(vP), a=atan(vP.y,vP.x); float seed=float(vId)*1.713;
  vec3 hot=mix(vCol,vec3(1.),.35);
  float d=ngon(vP,uSides[vId],.70);
  float aa=fwidth(r)*.9+1e-5;
  float plate=1.-smoothstep(-aa,aa,d);
  // the dark glass plate keeps the icon readable over anything behind it
  float scan=.5+.5*sin(vP.y*46.+uTime*2.);
  vec3 glass=vCol*(.035+.16*smoothstep(-.5,0.,d)+.05*act+.08*sel)*(0.85+.15*scan);
  vec3 c=glass*plate; float al=plate*.86;
  c+=hot*band(d,.028)*(.72+.32*act+.35*sel);
  c+=vCol*band(d+.10,.008)*.35;
  // icon
  vec2 q=vP/.98+.5; 
  if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.){ vec2 cell=vec2(mod(float(vId),${ATLAS.cols}.),floor(float(vId)/${ATLAS.cols}.));
    vec2 uv=(cell+vec2(q.x,1.-q.y))/vec2(${ATLAS.cols}.,${ATLAS.rows}.);
    float ic=texture2D(uAtlas,uv).r; c+=mix(vCol,vec3(1.),.62)*ic*(1.0+.15*act+.15*sel); al=max(al,ic); }
  // the ring: faint ticks, a slow broken arc, and an arc that fills with the work
  float ang=fract(a/TAU+.25);
  float tick=step(.62,fract(ang*36.))*band(r-1.13,.035); c+=vCol*tick*.32;
  float arc=step(fract(ang*2.+uTime*(.05+.03*sin(seed))+seed),.36); c+=vCol*arc*band(r-1.25,.018)*(.55+act);
  float fill=step(1.-ang,act)*step(.02,act); c+=hot*fill*band(r-1.13,.04)*.95;
  // target lock on the selected bot
  float b4=abs(fract(ang*4.+.5+uTime*.12)-.5); c+=mix(vCol,vec3(1.),.6)*step(b4,.16)*band(r-1.48-.05*sin(uTime*3.),.03)*sel*1.5;
  float g=exp(-r*r*1.7)*(.04+.15*act+.16*sel); c+=vCol*g*(1.-plate)*(1.-smoothstep(1.5,2.1,r));
  al=max(al,(1.-smoothstep(.7,1.3,r))*.35);
  c*=vDim; gl_FragColor=vec4(c*vis,al*vis); }`;

// the turning polyhedron round each plate: thin struts plus faintly lit glass faces
export const CAGE_V = /* glsl */ `
attribute float aId; attribute float aEdge; varying vec3 vCol; varying float vK; varying vec3 vN; varying float vE;
${SHARED_V}
void main(){ int id=int(aId+.5); vec4 st=uSt[id]; float t=uTime*(.28+.5*st.x)+aId*1.31; 
  float cy=cos(t),sy=sin(t),cx=cos(.45+.25*sin(t*.37)),sx=sin(.45+.25*sin(t*.37));
  mat3 R=mat3(cy,0.,-sy,0.,1.,0.,sy,0.,cy)*mat3(1.,0.,0.,0.,cx,sx,0.,-sx,cx);
  vec4 mv=viewMatrix*vec4(uPos[id],1.); float s=uNodeR*st.w*(1.+.1*st.x+.22*st.z);
  vec3 p=mat3(viewMatrix)*(R*position); mv.xyz+=p*s; vN=mat3(viewMatrix)*(R*normal); vE=aEdge;
  vCol=uCol[id]; vK=dimOf(mv.z)*st.y*(.55+.3*st.x+.4*st.z)*(.55+.45*smoothstep(-1.,1.,p.z)); gl_Position=projectionMatrix*mv; }`;
export const CAGE_F = /* glsl */ `
varying vec3 vCol; varying float vK; varying vec3 vN; varying float vE;
void main(){ float f=1.-abs(normalize(vN).z); float k=mix(.05+.32*f*f*f,.85,vE); gl_FragColor=vec4(vCol*k*vK,1.); }`;

// ------------------------------------------------------------ links: ribbons and the data streams that run along them
export const BEZ = /* glsl */ `
uniform float uCoreR;
void ends(int a,int b,float type,out vec3 A,out vec3 C,out vec3 B){ B=uPos[b]; A=uPos[a];
  if(type<.5){ C=vec3(B.x*.22,B.y*.86+.25,B.z*.22); A=normalize(C+vec3(B.x,0.,B.z)*.3+1e-4)*uCoreR; }
  else { C=(A+B)*.5; float l=length(C.xz); C.xz*=1.+.34*step(.5,float(b)); C.y+=.5+.12*length(A-B); } }
vec3 bez(vec3 A,vec3 C,vec3 B,float t){ float i=1.-t; return A*i*i+C*2.*i*t+B*t*t; }
`;
export const LINK_V = /* glsl */ `
attribute vec3 aL; varying float vT; varying vec3 vCol; varying float vS; varying vec4 vFl; varying float vK; varying float vType;
uniform vec4 uFlow[${N}]; uniform vec2 uRes; uniform float uPx; uniform float uCrew; uniform vec3 uCrewCol;
${SHARED_V}${BEZ}
void main(){ int a=int(aL.x+.5),b=int(aL.y+.5); vec3 A,C,B; ends(a,b,aL.z,A,C,B); float t=position.x;
  vec4 c0=projectionMatrix*viewMatrix*vec4(bez(A,C,B,t),1.); vec4 c1=projectionMatrix*viewMatrix*vec4(bez(A,C,B,t+.02),1.);
  vec2 d=(c1.xy/c1.w-c0.xy/c0.w)*uRes; d=normalize(d+1e-5); vec2 n=vec2(-d.y,d.x);
  vFl=uFlow[b]; vType=aL.z; float on=aL.z<.5?vFl.y:uCrew; float w=uPx*(aL.z<.5?2.6+4.*on:3.4+1.6*uCrew);
  c0.xy+=n*position.y*w/uRes*c0.w*2.; gl_Position=c0; vT=t; vS=position.y;
  vCol=aL.z<.5?uCol[b]:uCrewCol; float vz=(viewMatrix*vec4(bez(A,C,B,t),1.)).z;
  vK=dimOf(vz)*min(uSt[b].w,1.)*(aL.z<.5?uSt[b].y:uCrew*.9+.10); }`;
export const LINK_F = /* glsl */ `
varying float vT; varying vec3 vCol; varying float vS; varying vec4 vFl; varying float vK; varying float vType; uniform float uTime; uniform float uCrew;
void main(){ float e=1.-abs(vS); float core=smoothstep(0.,1.,e); float ends=smoothstep(0.,.06,vT)*(1.-smoothstep(.93,1.,vT));
  float k=.10*core; vec3 c=vCol*k;
  if(vType<.5){ float d=(vFl.x-vT)*vFl.z; float head=d>=0.?exp(-d*7.):exp(d*60.); c+=mix(vCol,vec3(1.),.2)*head*vFl.y*core*core*.95; }
  else { float dash=smoothstep(.35,.5,abs(fract(vT*9.-uTime*.5)-.5)*2.); c+=vCol*core*dash*(.22+.5*uCrew); }
  gl_FragColor=vec4(c*ends*vK,1.); }`;

export const STREAM_V = /* glsl */ `
attribute vec3 aL; attribute vec4 aR; varying vec3 vCol; varying float vA;
uniform float uSize; uniform float uCrew; uniform vec3 uCrewCol;
${SHARED_V}${BEZ}
void main(){ int a=int(aL.x+.5),b=int(aL.y+.5); vec3 A,C,B; ends(a,b,aL.z,A,C,B);
  float dir=step(.38,aR.y); float t=fract(uTime*(.07+.10*aR.z)+aR.x); float s=mix(1.-t,t,dir);
  vec3 p=bez(A,C,B,s); float fat=.10*sin(3.14159*s);
  p+=vec3(sin(aR.w*40.+uTime*.7),cos(aR.w*71.+uTime*.6),sin(aR.w*113.+uTime*.8))*fat*(.4+aR.w);
  float act=aL.z<.5?uSt[b].x:uCrew; float on=smoothstep(0.,.12,.30+.8*act-aR.w);
  vec4 mv=viewMatrix*vec4(p,1.); float fade=smoothstep(0.,.1,s)*(1.-smoothstep(.88,1.,s));
  vA=on*fade*dimOf(mv.z)*(.42+.75*act)*min(uSt[b].w,1.)*(aL.z<.5?uSt[b].y:.12+.42*uCrew);
  vCol=mix(aL.z<.5?uCol[b]:uCrewCol,vec3(1.),.22);
  gl_PointSize=clamp(uSize*(.6+.6*aR.z+.2*act)/-mv.z,1.,14.); gl_Position=projectionMatrix*mv; }`;
export const DOT_F = /* glsl */ `
varying vec3 vCol; varying float vA;
void main(){ float d=length(gl_PointCoord-.5)*2.; float a=max(0.,1.-d); gl_FragColor=vec4(vCol*vA*a*a*1.6,1.); }`;
export const COMET_V = /* glsl */ `
attribute vec4 aC; attribute vec3 aK; varying vec3 vCol; varying float vA; uniform float uSize;
void main(){ vec4 mv=viewMatrix*vec4(aC.xyz,1.); vCol=aK; vA=aC.w; gl_PointSize=clamp(uSize*(1.2+2.7*aC.w)/-mv.z,1.,30.); gl_Position=projectionMatrix*mv; }`;

// ------------------------------------------------------------ orbit tracks
export const TRACK_V = /* glsl */ `
attribute vec3 aS; attribute vec2 aN; uniform float uW; uniform float uTurn; varying float vA; varying float vS; varying float vZ;
void main(){ vA=aS.x*6.2831853+uTurn; vS=aS.y; vec4 mv=modelViewMatrix*vec4(position+vec3(aN.x,0.,aN.y)*aS.y*uW,1.); vZ=mv.z; gl_Position=projectionMatrix*mv; }`;
export const TRACK_F = /* glsl */ `
uniform vec3 uC; uniform float uMid; uniform float uHalf; uniform float uK; uniform float uTime; uniform float uR; uniform float uLoad; uniform vec2 uDepth; uniform float uBoot;
varying float vA; varying float vS; varying float vZ;
${NOISE}
void main(){ float d=abs(mod(vA-uMid+3.14159265,TAU)-3.14159265); float in_=1.-smoothstep(uHalf-.012,uHalf,d); if(uHalf>3.1) in_=1.;
  in_*=step(d,uBoot*3.2);
  float ln=band(vS,.05)*.42; float ln2=band(vS-.62,.03)*.16;
  float n=floor(uR*26.); float tk=step(.72,fract(vA/TAU*n))*step(abs(vS+.52),.09)*.15; float big=step(.93,fract(vA/TAU*n/8.))*step(abs(vS+.5),.20)*.20;
  float sw=pow(max(0.,1.-fract((vA/TAU)-uTime*.045)),14.); float glow=exp(-vS*vS*9.)*.07;
  float k=ln+ln2+tk+big+glow+sw*exp(-vS*vS*30.)*.8*(.5+uLoad); 
  float dim=mix(.30,1.,smoothstep(-uDepth.y,uDepth.y*.6,vZ+uDepth.x));
  gl_FragColor=vec4(uC*k*in_*uK*dim*(1.+.9*uLoad),1.); }`;

// ------------------------------------------------------------ the core
export const SURF_V = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vO; void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); vO=position; gl_Position=projectionMatrix*mv; }`;
// plasma heart: folded noise, brightest where the folds pinch
export const HEART_F = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vO; uniform float uTime; uniform float uCore; uniform float uBoot; uniform vec3 uA; uniform vec3 uB;
${NOISE}
void main(){ float ndv=clamp(dot(normalize(vN),normalize(vV)),0.,1.); vec3 p=normalize(vO)*2.6; float n=fbm(p+vec3(0.,uTime*.35,uTime*.2)); float m=fbm(p*1.7+n*2.2-uTime*.25);
  float vein=pow(clamp(1.-abs(m*2.-1.),0.,1.),5.); float rim=pow(1.-ndv,2.);
  vec3 c=mix(uA*.10,mix(uA,uB,.5),vein*.8)*(.45+.55*uCore)+uA*rim*.55+uB*pow(ndv,5.)*(.10+.40*uCore);
  gl_FragColor=vec4(c*uBoot,1.); }`;
// the holographic shell: fresnel rim, scanlines, a lat-long grid, and a band of interference that sweeps past now and then
export const SHELL_V = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vO; uniform float uTime; uniform float uGlitch;
float h(float x){ return fract(sin(x*91.17)*4373.1); }
void main(){ vec3 q=position; float row=floor(q.y*14.); float j=(h(row+floor(uTime*18.))-.5)*uGlitch; q.x+=j*.22; vec4 mv=modelViewMatrix*vec4(q,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); vO=position; gl_Position=projectionMatrix*mv; }`;
export const SHELL_F = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying vec3 vO; uniform float uTime; uniform float uCore; uniform float uBoot; uniform vec3 uA; uniform float uBack;
${NOISE}
void main(){ vec3 o=normalize(vO); float ndv=abs(dot(normalize(vN),normalize(vV))); float f=pow(1.-ndv,2.6);
  float lat=asin(clamp(o.y,-1.,1.)), lon=atan(o.x,o.z);
  float g=gridl(lat*12./3.14159+.5,.018)+gridl(lon*18./TAU+uTime*.01,.018)*step(abs(lat),1.3);
  float cell=step(.86,h21(floor(vec2(lon*18./TAU+uTime*.01+.5,lat*12./3.14159+.5))+floor(uTime*.8)*.37));
  float sc=.62+.38*sin(vO.y*88.-uTime*5.); float sweep=exp(-pow((vO.y-(fract(uTime*.13)*3.2-1.6))*7.,2.));
  float k=f*.95*sc + g*.075*(1.+2.*f) + cell*.05*sc + sweep*(.10+.5*f);
  k*=mix(1.,.35,uBack); float cut=step(vO.y,uBoot*2.6-1.3);
  gl_FragColor=vec4(uA*k*(.62+.3*uCore)*cut,1.); }`;
// cortex: points gathered along the folds of a two lobed surface, with a wave that runs out from the middle on each route
export const CORTEX_V = /* glsl */ `
attribute float aS; attribute float aD; uniform float uTime; uniform float uCore; uniform float uSize; uniform float uWave; uniform float uBoot; varying vec3 vCol; varying float vA; uniform vec3 uA; uniform vec3 uB;
void main(){ vec3 p=position*(1.+.012*sin(uTime*1.3+aS*30.)); p=mix(normalize(p)*(2.4+aS*2.),p,smoothstep(0.,1.,clamp(uBoot*1.6-aS*.6,0.,1.)));
  vec4 mv=modelViewMatrix*vec4(p,1.); float tw=.5+.5*sin(uTime*(1.+aS*2.5)+aS*50.); float w=exp(-pow((aD-uWave)*7.,2.));
  float front=smoothstep(-1.,.9,mv.z-(modelViewMatrix*vec4(0.,0.,0.,1.)).z);
  vA=(.10+.20*tw+w*(.22+.42*uCore))*(.10+.90*front*front)*uBoot; vCol=mix(uA,uB,.10*tw+.38*w);
  gl_PointSize=clamp(uSize*(.75+.6*aS+.8*w)/-mv.z,1.,9.); gl_Position=projectionMatrix*mv; }`;
export const SYN_V = /* glsl */ `
attribute float aS; uniform float uTime; varying float vA; uniform float uCore; uniform float uBoot;
void main(){ vec4 mv=modelViewMatrix*vec4(position,1.); float fl=pow(.5+.5*sin(uTime*1.7+aS*60.),10.); float front=smoothstep(-1.,.9,mv.z-(modelViewMatrix*vec4(0.,0.,0.,1.)).z);
  vA=(.025+fl*(.12+.3*uCore))*(.15+.85*front)*uBoot; gl_Position=projectionMatrix*mv; }`;
export const SYN_F = `varying float vA; uniform vec3 uA; void main(){ gl_FragColor=vec4(uA*vA,1.); }`;

// camera facing reactor dial. The inner band is the thought cycle: one cell per bot, lit as its task goes out.
export const FACE_V = /* glsl */ `
varying vec2 vP; uniform float uS; void main(){ vP=position.xy*uS; vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.); float k=length(modelMatrix[0].xyz); mv.xy+=position.xy*uS*k; gl_Position=projectionMatrix*mv; }`;
export const DIAL_F = /* glsl */ `
varying vec2 vP; uniform float uTime; uniform float uCore; uniform float uBoot; uniform vec3 uA; uniform vec3 uSeg[${SLOTS}];
${NOISE}
float seg(float a,float n,float duty){ float f=abs(fract(a*n)-.5)*2.; float w=fwidth(a*n)*1.5; w=min(w,.2); return 1.-smoothstep(duty-w,duty+w,f); }
void main(){ float r=length(vP); if(r>2.05) discard; float a=fract(atan(vP.x,vP.y)/TAU+1.); vec3 c=vec3(0.);
  float on=step(a,uBoot*1.02);
  c+=uA*band(r-1.27,.008)*.6;
  int s=int(clamp(a*${SLOTS}.,0.,${SLOTS - 1}.)); c+=uSeg[s]*band(r-1.37,.052)*step(abs(fract(a*${SLOTS}.)-.5),.38);
  c+=uA*band(r-1.47,.006)*.4;
  float a2=fract(a+uTime*.012); c+=uA*(seg(a2,120.,.34)*band(r-1.55,.03)*.38+seg(a2,12.,.05)*band(r-1.57,.055)*.8);
  float a3=fract(a-uTime*.03); c+=uA*seg(a3,3.,.55)*band(r-1.70,.022)*.85; c+=uA*seg(a3+.5/3.,3.,.22)*band(r-1.70,.008)*.6;
  float a4=fract(a+uTime*.018); c+=uA*seg(a4,48.,.5)*band(r-1.80,.007)*.45; c+=uA*seg(a4,4.,.06)*band(r-1.85,.045)*.9;
  float a5=fract(a-uTime*.008); c+=uA*seg(a5,2.,.62)*band(r-1.96,.007)*.55;
  gl_FragColor=vec4(c*on*(.75+.5*uCore),1.); }`;
// tilted gimbal bands
export const GIMBAL_F = /* glsl */ `
varying float vA; varying float vS; uniform vec3 uA; uniform float uTime; uniform float uN; uniform float uCore; uniform float uBoot;
${NOISE}
void main(){ float a=vA/TAU; float cells=step(abs(fract(a*uN)-.5),.40)*step(.30,h21(vec2(floor(a*uN),uN))); float k=band(abs(vS)-.92,.07)*.8+cells*step(abs(vS),.55)*(.16+.3*step(.75,h21(vec2(floor(a*uN),floor(uTime*1.5)))));
  k*=step(fract(a),uBoot); gl_FragColor=vec4(uA*k*(.7+.7*uCore),1.); }`;
export const GIMBAL_V = /* glsl */ `
uniform float uR; uniform float uW; varying float vA; varying float vS; void main(){ vA=position.x; vS=position.y; vec3 p=vec3(sin(position.x)*uR,position.y*uW,cos(position.x)*uR); gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.); }`;
// soft light shafts fanning out behind the core
export const RAYS_F = /* glsl */ `
varying vec2 vP; uniform float uTime; uniform float uCore; uniform float uBoot; uniform vec3 uA; uniform float uS;
${NOISE}
void main(){ float r=length(vP)/uS; if(r>1.) discard; vec2 d=vP/max(length(vP),1e-4);
  float n=vn(vec3(d*3.2,uTime*.10))*.6+vn(vec3(d*8.5,uTime*.16+4.))*.4; float ray=pow(clamp(n*1.45-.22,0.,1.),3.2);
  float fall=pow(1.-r,2.4); float halo=exp(-r*r*20.)*.13; 
  float k=ray*fall*(.30+.28*uCore)+halo*(.55+.45*uCore)+pow(1.-r,4.)*.02; k*=smoothstep(.03,.20,r)*.75+.25; k+=(h21(gl_FragCoord.xy)-.5)*.006*(1.-r);
  gl_FragColor=vec4(uA*max(k,0.)*uBoot,1.); }`;

// ------------------------------------------------------------ the projector underneath, its light, and the dark behind
export const FLOOR_V = `varying vec2 vP; uniform float uR; void main(){ vP=position.xy*uR; gl_Position=projectionMatrix*modelViewMatrix*vec4(position.xy*uR,0.,1.); }`;
export const FLOOR_F = /* glsl */ `
varying vec2 vP; uniform float uTime; uniform vec3 uA; uniform float uR; uniform float uK; uniform float uBoot; uniform float uIn;
${NOISE}
void main(){ float r=length(vP)/uR; if(r>1.) discard; float a=fract(atan(vP.x,vP.y)/TAU+1.); float k=0.;
  k+=band(r-.18,.004)*.8+band(r-.21,.0015)*.4+band(r-.42,.0018)*.4+band(r-.70,.0018)*.28+band(r-.93,.0025)*.25;
  k+=step(abs(fract(a*60.+uTime*.05)-.5),.13)*band(r-.45,.012)*.35; k+=step(abs(fract(a*6.-uTime*.03)-.5),.17)*band(r-.31,.010)*.5;
  k+=step(abs(fract(a*144.)-.5),.10)*band(r-.90,.012)*.22; k+=gridl(a*12.,.004/max(r,.05)*.35)*step(.21,r)*.06;
  k+=exp(-r*r*26.)*(.18+.5*uIn); k+=exp(-pow((r-fract(uTime*.22))*22.,2.))*.09*(1.-r);
  gl_FragColor=vec4(uA*k*uK*uBoot*(1.-smoothstep(.55,1.,r)*.75),1.); }`;
export const CONE_V = `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv=uv; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
export const CONE_F = /* glsl */ `
varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform vec3 uA; uniform float uTime; uniform float uK; uniform float uBoot;
${NOISE}
void main(){ float e=pow(abs(dot(normalize(vN),normalize(vV))),1.6); float n=vn(vec3(vUv.x*26.,vUv.y*1.2-uTime*.12,uTime*.08)); float st=.75+.25*sin(vUv.y*120.-uTime*4.);
  float k=e*(.25+.75*n)*pow(1.-vUv.y,1.5)*st*smoothstep(0.,.03,vUv.y); gl_FragColor=vec4(uA*k*uK*uBoot,1.); }`;
export const BACK_V = `varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,1.,1.); }`;
export const BACK_F = /* glsl */ `
varying vec2 vUv; uniform vec2 uRes; uniform vec2 uC; uniform float uTime; uniform float uBoot;
${NOISE}
void main(){ vec2 p=(vUv-uC)*uRes/min(uRes.x,uRes.y); float r=length(p*vec2(1.,.86)); 
  vec3 c=mix(vec3(.0052,.0210,.0400),vec3(.0009,.0026,.0062),smoothstep(0.,1.05,r)); float n=vn(vec3(p*2.2,uTime*.03)); c*=.72+.56*n;
  vec2 g=gl_FragCoord.xy; c+=(h21(g)-.5)*.0016; gl_FragColor=vec4(max(c,0.)*(.35+.65*uBoot),1.); }`;
export const DUST_V = /* glsl */ `
attribute float aS; uniform float uTime; uniform float uSize; varying vec3 vCol; varying float vA; uniform vec3 uA;
void main(){ vec3 p=position; p.y+=sin(uTime*.1+aS*40.)*.3; vec4 mv=modelViewMatrix*vec4(p,1.); vCol=uA; vA=(.10+.20*aS)*(.6+.4*sin(uTime*.8+aS*70.)); gl_PointSize=clamp(uSize*(.5+aS)/-mv.z,1.,5.); gl_Position=projectionMatrix*mv; }`;
