import{ep as on,eq as We,er as Le,es as Ke,et as Pt,eu as pn,bg as Hn,ev as Ct,ew as kn,ex as It,ey as Qe,ez as pt,eA as Et,n as Pe,eB as gt,aH as vn,eC as Fn,U as en,eD as Ot,eE as Mt,aI as Lt,eF as Nn,eG as qn,eH as jn,eI as Vn,eJ as Tt,eK as Gt,eL as An,eM as mt,eN as Bn,V as Xn,e8 as Yn,eO as Wt,d6 as Dt,bD as Ut,eP as nn,eQ as Ht,e9 as Ft,x as Nt,eh as qt,cG as jt,eR as Vt,v as Xt,eS as ht,eT as Yt,eU as Zt,b4 as $t,eV as Jt,eW as Kt,bd as Qt,d3 as Zn,eX as er,eY as nr,eZ as tr}from"./index-CnFAi4F8.js";import{S as rr}from"./ply-streaming-CfQXT4-0.js";import"./three-vendor-C2nwnViD.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-KMzFXbSg.js";const vt=40,Ce=16,yt=vt-Ce,ar=48,Wn=2,Re=6,ir=Math.log(.1/.9),sr=Math.log(.85/.15),$n=16;function gn(e){return e===3?ar:yt}function or(e){return e===3?12:6}function lr(e,n,t){let a=Math.max(16,Math.ceil(t/($n/4))),i=new Float32Array(a*6),l=new Int32Array(a),r=new Int32Array(a),s=0;function d(c){if(c<a)return;const f=a*2,p=new Float32Array(f*6);p.set(i),i=p;const u=new Int32Array(f);u.set(l),l=u;const g=new Int32Array(f);g.set(r),r=g,a=f}function o(c,f){let p=1/0,u=1/0,g=1/0,S=-1/0,b=-1/0,x=-1/0;for(let L=c;L<f;L++){const j=n[L],Z=e[j],V=e[j+1],X=e[j+2];Z<p&&(p=Z),Z>S&&(S=Z),V<u&&(u=V),V>b&&(b=V),X<g&&(g=X),X>x&&(x=X)}const O=s++;d(O);const w=O*6;if(i[w]=p,i[w+1]=u,i[w+2]=g,i[w+3]=S,i[w+4]=b,i[w+5]=x,f-c<=$n)return l[O]=~c,r[O]=f,O;const C=S-p,v=b-u,P=x-g;if(C===0&&v===0&&P===0)return l[O]=~c,r[O]=c+4,O;const h=C>=v&&C>=P?0:v>=P?1:2,G=.5*(h===0?p+S:h===1?u+b:g+x);let _=c;for(let L=c;L<f;L++){const j=n[L];e[j+h]<G&&(n[L]=n[_],n[_++]=j)}(_===c||_===f)&&(_=c+f>>1);const R=o(c,_),y=o(_,f);return l[O]=R,r[O]=y,O}return o(0,t),{bounds:i,nodeA:l,nodeB:r}}function yn(e){let n=e&1023;return n=(n|n<<16)&50331903,n=(n|n<<8)&50393103,n=(n|n<<4)&51130563,n=(n|n<<2)&153391689,n>>>0}function Jn(e,n,t){let a=1/0,i=1/0,l=1/0,r=-1/0,s=-1/0,d=-1/0;for(let C=0;C<t;C++){const v=(n+C)*Re,P=e[v],h=e[v+1],G=e[v+2];P<a&&(a=P),P>r&&(r=P),h<i&&(i=h),h>s&&(s=h),G<l&&(l=G),G>d&&(d=G)}const o=r-a,c=s-i,f=d-l,p=o>0&&Number.isFinite(o)?1023.999999/o:0,u=c>0&&Number.isFinite(c)?1023.999999/c:0,g=f>0&&Number.isFinite(f)?1023.999999/f:0,S=new Uint32Array(t),b=new Uint32Array(t);for(let C=0;C<t;C++){const v=(n+C)*Re,P=Math.min(1023,Math.max(0,Math.floor((e[v]-a)*p))),h=Math.min(1023,Math.max(0,Math.floor((e[v+1]-i)*u))),G=Math.min(1023,Math.max(0,Math.floor((e[v+2]-l)*g)));S[C]=(yn(P)<<2|yn(h)<<1|yn(G))>>>0,b[C]=C}let x=b,O=new Uint32Array(t);const w=new Uint32Array(1024);for(let C=0;C<30;C+=10){w.fill(0);for(let h=0;h<t;h++)w[S[x[h]]>>>C&1023]++;let v=0;for(let h=0;h<1024;h++){const G=w[h];w[h]=v,v+=G}for(let h=0;h<t;h++){const G=x[h];O[w[S[G]>>>C&1023]++]=G}const P=x;x=O,O=P}return x}function cr(e,n,t=0){const a=e.length/Re;if(!a||!Number.isInteger(a)||a<=1)return{seeds:e,stereoRadii:n};const i=n?.length??0,l=a-i;if(l<0)return{seeds:e,stereoRadii:n};const r=Math.min(i,Math.max(0,t)),s=i-r;if(l<=1&&s<=1)return{seeds:e,stereoRadii:n};const d=new Float32Array(e.length),o=n?new Float32Array(n.length):void 0;if(l>1){const c=Jn(e,0,l);for(let f=0;f<l;f++){const p=c[f]*Re,u=f*Re;d[u]=e[p],d[u+1]=e[p+1],d[u+2]=e[p+2],d[u+3]=e[p+3],d[u+4]=e[p+4],d[u+5]=e[p+5]}}else l===1&&d.set(e.subarray(0,Re),0);if(n&&o){if(s>1){const c=Jn(e,l,s);for(let f=0;f<s;f++){const p=c[f],u=(l+p)*Re,g=(l+f)*Re;d[g]=e[u],d[g+1]=e[u+1],d[g+2]=e[u+2],d[g+3]=e[u+3],d[g+4]=e[u+4],d[g+5]=e[u+5],o[f]=n[p]}}else if(s===1){const c=l*Re;d.set(e.subarray(c,c+Re),c),o[0]=n[0]}if(r>0){const c=(a-r)*Re;d.set(e.subarray(c),c),o.set(n.subarray(s),s)}}return{seeds:d,stereoRadii:o}}function ur(e,n,t,a,i=0){const l=e.length/Re;if(!l||!Number.isInteger(l))throw new Error("Expected non-empty XYZRGB seed records.");if(!Number.isInteger(i)||i<0)throw new Error("Invalid background shell count.");const r=l-(t?.length??0);if(r<0)throw new Error("More stereo radii than Gaussian seeds.");const s=Math.min(t?.length??0,i),d=l-s;if(!(n>0&&Number.isFinite(n)))throw new Error("Invalid training scene extent.");for(let R=0;R<e.length;R++)if(!Number.isFinite(e[R]))throw new Error("Non-finite Gaussian seed.");const o=new Uint32Array(r);for(let R=0;R<r;R++)o[R]=R*Re;const c=r>1?lr(e,o,r):null,f=c?.bounds,p=c?.nodeA,u=c?.nodeB;let g=new Int32Array(64),S=new Float64Array(64);const b=new Float32Array(l*Ce),x=a?.15:.1,O=a?.45:.5,w=n*1e-6,C=n*x,v=n*O,P=n*16,h=a?.[0]??0,G=a?.[1]??0,_=a?.[2]??0;for(let R=0;R<l;R++){const y=R<r?o[R]:R*Re,L=e[y],j=e[y+1],Z=e[y+2],V=a?Math.hypot(L-h,j-G,Z-_):0,X=a?Math.min(P,Math.max(C,.08*V)):C,ee=a?Math.min(P,Math.max(v,.12*V)):v;let q;if(t&&R>=r){if(q=t[R-r],!(q>0&&Number.isFinite(q)))throw new Error("Invalid stereo seed radius.");q=Math.min(ee,Math.max(w,q))}else{let m=1/0,k=1/0,z=1/0;if(c){let H=0;for(g[H]=0,S[H++]=0;H>0;){const ne=S[--H],ae=g[H];if(ne>=z)continue;const N=p[ae];if(N<0){const I=~N,W=u[ae];for(let oe=I;oe<W;oe++){const me=o[oe];if(me===y)continue;const be=e[me]-L,ye=e[me+1]-j,xe=e[me+2]-Z,K=be*be+ye*ye+xe*xe;K>=z||(K<m?(z=k,k=m,m=K):K<k?(z=k,k=K):z=K)}continue}const Y=N,A=u[ae],Q=Y*6,J=Math.max(0,f[Q]-L,L-f[Q+3]),re=Math.max(0,f[Q+1]-j,j-f[Q+4]),ie=Math.max(0,f[Q+2]-Z,Z-f[Q+5]),T=J*J+re*re+ie*ie,U=A*6,M=Math.max(0,f[U]-L,L-f[U+3]),F=Math.max(0,f[U+1]-j,j-f[U+4]),le=Math.max(0,f[U+2]-Z,Z-f[U+5]),E=M*M+F*F+le*le;if(H+2>g.length){const I=g.length*2,W=new Int32Array(I);W.set(g),g=W;const oe=new Float64Array(I);oe.set(S),S=oe}T<=E?(E<z&&(g[H]=A,S[H++]=E),T<z&&(g[H]=Y,S[H++]=T)):(T<z&&(g[H]=Y,S[H++]=T),E<z&&(g[H]=A,S[H++]=E))}}const D=r>=4?Math.sqrt((m+k+z)/3):r===3?Math.sqrt((m+k)/2):r===2?Math.sqrt(m):n*.01;q=Math.min(X,Math.max(w,D))}const $=Math.log(q),B=y/Re*Ce;b[B]=L,b[B+1]=j,b[B+2]=Z,b[B+3]=R>=d?sr:ir,b[B+4]=b[B+5]=b[B+6]=$,b[B+8]=1,b[B+12]=e[y+3],b[B+13]=e[y+4],b[B+14]=e[y+5]}return b}const dr=16e4,fr=3072,pr=Math.PI*(3-Math.sqrt(5));async function gr(e,n,t){t.throwIfAborted();const a=n?.hasPoints()?n:null,i=a?.pointCount??e.points3D?.size??0;if(!i)throw new Error("Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.");const l=Math.min(Le()?8e4:dr,i),r=new Float32Array(6*l);if(a){const s=a.getPositions(),d=a.getColors();if(!s||!d)throw new Error("The sparse point buffers are unavailable. Reload the reconstruction.");for(let o=0;o<l;o++){const c=We(o,i,l)*3,f=o*6;r[f]=s[c],r[f+1]=s[c+1],r[f+2]=s[c+2],r[f+3]=d[c],r[f+4]=d[c+1],r[f+5]=d[c+2]}}else{let s=0,d=0,o=0;for(const c of e.points3D.values()){if(s===o){const f=d*6;if(r.set(c.xyz,f),r[f+3]=c.rgb[0]/255,r[f+4]=c.rgb[1]/255,r[f+5]=c.rgb[2]/255,++d===l)break;o=We(d,i,l)}++s%32768===0&&(await Ke(),t.throwIfAborted())}}for(let s=0;s<r.length;s+=6)for(let d=0;d<3;d++){const o=r[s+d+3];if(!Number.isFinite(r[s+d])||!(o>=0&&o<=1))throw new Error("Invalid sparse point coordinates or color. Check the loaded point cloud.")}return r}function mn(e){return Pt(e)}function hn(e){if(!e.length)return[0,0,0];const n=e.map(({camera:l,center:r})=>r??mn(l));if(n.length>=8){const l=new Float64Array(n.length),r=new Float64Array(n.length),s=new Float64Array(n.length);for(let c=0;c<n.length;c++)l[c]=n[c][0],r[c]=n[c][1],s[c]=n[c][2];l.sort(),r.sort(),s.sort();const d=n.length>>1,o=c=>c.length&1?c[d]:.5*(c[d-1]+c[d]);return[o(l),o(r),o(s)]}let t=0,a=0,i=0;for(const[l,r,s]of n)t+=l,a+=r,i+=s;return[t/n.length,a/n.length,i/n.length]}function bt(e,n){const t=Math.floor(e.length/6);if(n.length>1){const r=n.map(({camera:p,center:u})=>u??mn(p)),[s,d,o]=hn(n);let c=0;if(r.length>=8){const p=new Float64Array(r.length);for(let u=0;u<r.length;u++)p[u]=Math.hypot(r[u][0]-s,r[u][1]-d,r[u][2]-o);p.sort(),c=p[Math.min(p.length-1,Math.floor(.95*(p.length-1)))]}else for(const[p,u,g]of r)c=Math.max(c,Math.hypot(p-s,u-d,g-o));let f=1e-6*Math.hypot(s,d,o);if(t>0){const p=new Float64Array(Math.min(4096,t));for(let g=0;g<p.length;g++){const S=6*We(g,t,p.length);p[g]=Math.hypot(e[S]-s,e[S+1]-d,e[S+2]-o)}p.sort();const u=p[p.length-1>>1];u>0&&(f=Math.max(f,.02*u))}if(c>f)return 1.1*c}if(t>0){const r=new Float32Array(Math.min(4096,t)),s=r.length>=4?Math.max(1,Math.floor(r.length*.05)):0;let d=0;for(let o=0;o<3;o++){for(let f=0;f<r.length;f++)r[f]=e[6*We(f,t,r.length)+o];r.sort();const c=r[r.length-1-s]-r[s];d+=c*c}if(d>0)return .5*Math.sqrt(d)}const[a,i,l]=e;for(const{camera:r}of n){const s=Math.hypot(r[0]*a+r[1]*i+r[2]*l+r[3],r[4]*a+r[5]*i+r[6]*l+r[7],r[8]*a+r[9]*i+r[10]*l+r[11]);if(s>0)return s}}function mr(e,n){const t=bt(e,n);if(t!==void 0)return t;throw new Error("The points and cameras coincide. Load a reconstruction with nonzero scene extent.")}function hr(e,n,t){if(e.views.length<4||n<200||!(e.extent>0&&Number.isFinite(e.extent))||e.seeds.length<6)return e;for(const A of e.views)if(A.width<=0||A.height<=0||A.rgba.byteLength<A.width*A.height*4)return e;const a=Math.floor(e.seeds.length/6),i=fr,l=t&&t>0?Math.min(on(),t):on();if(a+i>l)return e;const[r,s,d]=hn(e.views),o=new Float64Array(Math.min(4096,a));for(let A=0;A<o.length;A++){const Q=6*We(A,a,o.length);o[A]=Math.hypot(e.seeds[Q]-r,e.seeds[Q+1]-s,e.seeds[Q+2]-d)}o.sort();const c=o[Math.min(o.length-1,Math.floor(.95*(o.length-1)))],f=o[Math.min(o.length-1,Math.floor(.99*(o.length-1)))];if(f<2.8*e.extent||c<2*e.extent)return e;const p=Math.max(8*e.extent,Math.min(24*e.extent,1.15*f)),u=.078*p,g=Math.max(1e-4,.005*e.extent),S=32,b=24,x=24,O=new Uint32Array(e.views.length*x),w=.5*p,C=Math.min(8192,a),v=new Float32Array(C*3);let P=0;for(let A=0;A<C;A++){const Q=6*We(A,a,C),J=e.seeds[Q],re=e.seeds[Q+1],ie=e.seeds[Q+2];if(Math.hypot(J-r,re-s,ie-d)>=w)continue;const T=P*3;v[T]=J,v[T+1]=re,v[T+2]=ie,P++}for(let A=0;A<e.views.length;A++){const Q=e.views[A],J=Q.camera,re=A*x,ie=S/Q.width,T=b/Q.height;for(let U=0;U<P;U++){const M=U*3,F=v[M],le=v[M+1],E=v[M+2],I=J[8]*F+J[9]*le+J[10]*E+J[11];if(I<=g)continue;const W=J[0]*F+J[1]*le+J[2]*E+J[3],oe=J[4]*F+J[5]*le+J[6]*E+J[7],me=J[12]*(W/I)+J[14],be=J[13]*(oe/I)+J[15];if(me>=0&&me<Q.width&&be>=0&&be<Q.height){const ye=Math.min(S-1,Math.floor(me*ie)),xe=Math.min(b-1,Math.floor(be*T));O[re+xe]|=1<<ye>>>0}}}const h=A=>{A.sort((J,re)=>J-re);const Q=A.length>>1;return A.length&1?A[Q]:.5*(A[Q-1]+A[Q])},G=new Float64Array(i*3),_=new Float32Array(i*3),R=new Uint8Array(i);let y=0;const L=[],j=[],Z=[],V=[],X=[],ee=[],q=[],$=[],B=[],m=[],k=[];for(let A=0;A<i;A++){const Q=1-2*(A+.5)/i,J=Math.sqrt(Math.max(0,1-Q*Q)),re=pr*A,ie=Math.cos(re)*J,T=Q,U=Math.sin(re)*J;G[A*3]=ie,G[A*3+1]=T,G[A*3+2]=U;const M=r+p*ie,F=s+p*T,le=d+p*U;L.length=0,j.length=0,Z.length=0,V.length=0,X.length=0,ee.length=0,q.length=0,$.length=0;for(let E=0;E<e.views.length;E++){const I=e.views[E],W=I.camera,oe=W[8]*M+W[9]*F+W[10]*le+W[11];if(oe<=g)continue;const me=W[0]*M+W[1]*F+W[2]*le+W[3],be=W[4]*M+W[5]*F+W[6]*le+W[7],ye=W[12]*(me/oe)+W[14],xe=W[13]*(be/oe)+W[15];if(ye>=0&&ye<I.width&&xe>=0&&xe<I.height){const se=(Math.floor(xe)*I.width+Math.floor(ye))*4,ue=I.rgba[se],te=I.rgba[se+1],de=I.rgba[se+2],ce=Math.min(S-1,Math.floor(ye*(S/I.width))),ge=Math.min(b-1,Math.floor(xe*(b/I.height)));(O[E*x+ge]&1<<ce>>>0)!==0||(L.push(ue),j.push(te),Z.push(de)),$.push(V.length),V.push(ue),X.push(te),ee.push(de),q.push(.2126*ue+.7152*te+.0722*de)}}if(L.length>0){const E=.00392156862745098;_[A*3]=Math.min(.995,Math.max(.005,h(L)*E)),_[A*3+1]=Math.min(.995,Math.max(.005,h(j)*E)),_[A*3+2]=Math.min(.995,Math.max(.005,h(Z)*E)),R[A]=1,y++}else if($.length>0){$.sort((W,oe)=>q[oe]-q[W]);const E=Math.max(1,Math.ceil($.length*.5));B.length=0,m.length=0,k.length=0;for(let W=0;W<E;W++){const oe=$[W];B.push(V[oe]),m.push(X[oe]),k.push(ee[oe])}const I=1/255;_[A*3]=Math.min(.995,Math.max(.005,h(B)*I)),_[A*3+1]=Math.min(.995,Math.max(.005,h(m)*I)),_[A*3+2]=Math.min(.995,Math.max(.005,h(k)*I)),R[A]=1,y++}}const z=5,D=new Float64Array(z),H=new Int32Array(z);for(let A=0;A<i;A++){if(R[A])continue;if(y===0){_[A*3]=.5,_[A*3+1]=.5,_[A*3+2]=.5;continue}const Q=G[A*3],J=G[A*3+1],re=G[A*3+2],ie=Math.min(z,y);for(let E=0;E<ie;E++)D[E]=-1/0,H[E]=0;let T=2;const U=E=>{if(!R[E])return;const I=Q*G[E*3]+J*G[E*3+1]+re*G[E*3+2];if(I<=D[ie-1])return;let W=ie-1;for(;W>0&&I>D[W-1];)D[W]=D[W-1],H[W]=H[W-1],W--;D[W]=I,H[W]=E,D[ie-1]>=-1&&(T=Math.sqrt(Math.max(0,2*(1-D[ie-1])))+1e-12)};for(let E=A-1;E>=0&&!(G[E*3+1]-J>T);E--)U(E);for(let E=A+1;E<i&&!(J-G[E*3+1]>T);E++)U(E);let M=0,F=0,le=0;for(let E=0;E<ie;E++){const I=H[E]*3;M+=_[I],F+=_[I+1],le+=_[I+2]}_[A*3]=M/ie,_[A*3+1]=F/ie,_[A*3+2]=le/ie}const ne=new Float32Array((a+i)*6);ne.set(e.seeds.subarray(0,a*6),0);let ae=a*6;for(let A=0;A<i;A++,ae+=6)ne[ae]=r+p*G[A*3],ne[ae+1]=s+p*G[A*3+1],ne[ae+2]=d+p*G[A*3+2],ne[ae+3]=_[A*3],ne[ae+4]=_[A*3+1],ne[ae+5]=_[A*3+2];const N=e.stereoRadii?.length??0,Y=new Float32Array(N+i);return e.stereoRadii&&Y.set(e.stereoRadii,0),Y.fill(u,N),{...e,seeds:ne,stereoRadii:Y,shellCount:i}}const vr=1600,zn=100,xt=16,ln=128;function cn(e=2){const n=or(e);return`
const DENSIFY_EVERY = ${zn}u;
const PROJECTION_GROUP = ${ln}u;
const SH_SLOTS = ${n}u;

struct Frame {
  row0: vec4f, row1: vec4f, row2: vec4f, intrinsics: vec4f,
  width: u32, height: u32, capacity: u32, step: u32,
  steps: u32, phase: u32, extent: f32, count: u32,
  densifyFrom: u32, densifyTo: u32, resetEvery: u32, structureEvery: u32,
  blendPruneFrom: u32, sh1Start: u32, sh2Start: u32, maxShDegree: u32,
  lrScale: f32, densifyGradThresh: f32, ssimWeight: f32, growthBudget: u32,
  sceneCenter: vec4f, bgColor: vec4f,
  sh3Start: u32, viewIndex: u32, exposureEnabled: u32, exposureViewCount: u32,
}
struct Gaussian {
  position: vec4f, scale: vec4f, rotation: vec4f, color: vec4f,
}
// Packed RGB degree-1/2 (6 vec4s = 96 B) or degree-1/2/3 (12 vec4s = 192 B) SH coefficients.
alias Bands = array<vec4f, SH_SLOTS>;
// conic.xyz stores the subtraction-free Cholesky factor L of Q = L * L^T.
struct Projected { center: vec4f, conic: vec4f, color: vec4f }
const GRADIENT_WORDS = ${xt}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = clamp((f32(step) / f32(steps) - 0.65) / 0.35, 0.0, 1.0);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`}const He=cn(2),Me=Ce*4,Rn=yt*4,Kn=vt*4;function Ve(e){return gn(e)*4}function Dn(e){return Me+Ve(e)}const Ge=16,yr=12,Oe=192,qe=92,br=xt*4,xr=8,wr=8,Sr=8,_r=50;function $e(e,n,t,a,i,l){const r=e.createPipelineLayout({label:n,bindGroupLayouts:[e.createBindGroupLayout({label:n,entries:i.map(({binding:s,type:d,dynamic:o})=>({binding:s,visibility:GPUShaderStage.COMPUTE,buffer:{type:d,hasDynamicOffset:!!o}}))})]});return e.createComputePipelineAsync({label:n,layout:r,compute:{module:t,entryPoint:a,...l?{constants:l}:{}}})}function un(e,n,t,a){const i=n.getBindGroupLayout(0),l=new WeakMap,r=new WeakMap,s=t.findIndex(p=>p.type==="uniform"&&p.dynamic),d=t.findIndex(p=>p.dynamic&&p.type!=="uniform"),o=s>=0?t[s]:void 0,c=d>=0?t[d]:void 0;function f(p,u){return e.createBindGroup({label:a,layout:i,entries:t.map(g=>{const S=g===o?p:u&&g===c?u:g.buffer,b=g.size!==void 0?{buffer:S,offset:0,size:g.size}:{buffer:S};return{binding:g.binding,resource:b}})})}return{get(p,u){if(d<0||!u){const b=s>=0?p:t[0].buffer;let x=l.get(b);return x||(x=f(p),l.set(b,x)),x}let g=r.get(p);g||(g=new WeakMap,r.set(p,g));let S=g.get(u);return S||(S=f(p,u),g.set(u,S)),S}}}async function Un(e,n,t,a,i,l,r=t){const s=a.some(f=>f.type==="uniform"&&f.dynamic),d=s?await $e(e,r,n,t,a,l):await e.createComputePipelineAsync({label:r,layout:"auto",compute:{module:n,entryPoint:t,...l?{constants:l}:{}}}),o=s?un(e,d,a,r):void 0,c=s?void 0:e.createBindGroup({layout:d.getBindGroupLayout(0),entries:a.map(f=>({binding:f.binding,resource:{buffer:f.buffer}}))});return(f,p)=>{f.setPipeline(d),o?f.setBindGroup(0,o.get(p?.buffer??i),[p?.offset??0]):f.setBindGroup(0,c)}}function Je(e,n){typeof n=="number"?e.dispatchWorkgroups(Math.ceil(n/ln)):e.dispatchWorkgroupsIndirect(n,Ge)}function wt(){return Le()?Ct*Kn:Math.min(kn*Kn,4*It().cacheBytes)}function kr(e){const n=wt(),t={},a=Math.min(e.maxBufferSize,Math.max(pn(),n));a>Hn.maxBufferSize&&(t.maxBufferSize=a);const i=Math.min(e.maxStorageBufferBindingSize,n);return i>Hn.maxStorageBufferBindingSize&&(t.maxStorageBufferBindingSize=i),!Le()&&typeof e.maxStorageBuffersPerShaderStage=="number"&&e.maxStorageBuffersPerShaderStage>=10&&e.maxStorageBuffersPerShaderStage>Sr&&(t.maxStorageBuffersPerShaderStage=Math.min(e.maxStorageBuffersPerShaderStage,12)),Object.keys(t).length>0?{requiredLimits:t}:{}}function Ar(e,n,t,a=vr,i,l){if(!Number.isInteger(n)||n<1||!t.length)throw new Error("Training requires a sparse point cloud and registered photos.");let r=0,s=0,d=0;for(const{width:ee,height:q,rgba:$}of t){if(Math.ceil(ee/2)*Math.ceil(q/2)>=511.5*2048)throw new Error("Training photos exceed the gradient range. Downsample them without cropping.");r=Math.max(r,Math.ceil(ee/16)*Math.ceil(q/16)),s=Math.max(s,$.byteLength),d+=ee*q}const o=pt(i?{...i,steps:a}:{steps:a}),c=Qe(a,o),f=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize);if(r*64*96>f)throw new Error("Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.");const p=Math.min(a,c.densifyTo)<c.densifyFrom+c.densifyEvery?n:n+2*d,u=o.maxGaussians>0?Math.min(kn,o.maxGaussians):kn,g=Dn(o.shDegree),S=Ve(o.shDegree),b=Math.min(wt(),f),x=Math.min(p,u,Math.floor(b/g));if(n>x)throw new Error(`This GPU can train at most ${x} Gaussians. Reduce the initial point cloud.`);const w=(e.limits?.maxStorageBuffersPerShaderStage??8)>=10&&x*S<=f,C=o.batchViews??0;let v=1;w&&(C===0?v=1:C>1&&t.length>=C&&(v=C));const P=[];function h(ee){const q=e.createBuffer(ee);return P.push(q),q}const G=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,_=(ee,q)=>h({label:ee,size:q,usage:G}),R=o.shDegree===0?Rn:x*S,y=l??e.adapterInfo,L=typeof y?.subgroupMinSize=="number"?y.subgroupMinSize:0,j=typeof y?.subgroupMaxSize=="number"?y.subgroupMaxSize:0,Z=Math.ceil(x/ln)*ln,V=t.length>1&&a*v>t.length,X=o.exposureCompensation===!0&&t.length>=8&&a>=500;return{device:e,capacity:x,maxTiles:r,shDegree:o.shDegree,ssimWeight:c.ssimWeight,batchViews:v,photoBytes:s,createBuffer:h,viewCount:t.length,exposureCompensation:X,subgroupMinSize:L,subgroupMaxSize:j,destroyScratch(){for(const ee of P)ee.destroy();P.length=0},frame:h({label:"Training frame",size:Oe,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),params:e.createBuffer({label:"Training Gaussians",size:x*Me,usage:G}),bands:e.createBuffer({label:o.shDegree===0?"Training SH (unused)":o.shDegree===3?"Training SH3":"Training SH2",size:R,usage:G}),projected:_("Projected Gaussians",x*48),gradients:_("Screen gradients",x*br),target:_(V?"Training target (unused)":"Training target",V?64:s),stats:h({label:"Training statistics and live dispatch",size:Ge+yr,usage:G|GPUBufferUsage.INDIRECT}),activeIds:h({label:"Active projected Gaussian indices",size:Z*4,usage:GPUBufferUsage.STORAGE}),activeDispatch:h({label:"Active projected Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST})}}function Br(e){const n=Uint32Array.from({length:e},(a,i)=>i);let t=42;return a=>{const i=(a-1)%e;if(i===0)for(let l=e-1;l>0;l--){t=Math.imul(t,1664525)+1013904223>>>0;const r=Math.floor(t*(l+1)/4294967296),s=n[l];n[l]=n[r],n[r]=s}return n[i]}}function tn(e,n){return Math.ceil(e/n)*n}function zr({device:e,target:n,photoBytes:t,createBuffer:a,batchViews:i},l,r){const s=pn(),d=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize),o=Math.max(256,e.limits.minStorageBufferOffsetAlignment);let c=r*i>l.length?l.length:0,f=0;for(let C=0;C<c;C++)f+=tn(l[C].rgba.byteLength,o);const p=!c||f>s,u=tn(t,o),g=Le()?wr:_r,S=Math.max(1,Math.floor((p?Math.min(r*i,xr,Math.max(1,Math.floor(s/u))):Math.min(r*i,g))/i)),b=p?S*i:0;for(;c&&f+b*u>s;)f-=tn(l[--c].rgba.byteLength,o);const x=c+b,O=new Array(x),w=new Uint32Array(x);if(x===1&&n.size>=t)O[0]=n;else{let C=0;for(;C<x;){let v=C,P=0;for(;v<x;){const R=v<c?l[v].rgba.byteLength:t,y=tn(P,o);if(y+Math.max(R,t)>d)break;w[v++]=y,P=y+R}const h=v-1<c?l[v-1].rgba.byteLength:t,G=w[v-1]+Math.max(h,t),_=a({label:"Training photos",size:G,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});O.fill(_,C,v),C=v}}return{cached:c,maxBatchSteps:S,pages:O,offsets:w}}function bn(e){let n=e>>>0;return n=(n^61^n>>>16)>>>0,n=Math.imul(n,9)>>>0,n=(n^n>>>4)>>>0,n=Math.imul(n,668265261)>>>0,n=(n^n>>>15)>>>0,n}function Rr(e,{views:n,extent:t,seeds:a},i,l=!1,r=Qe(i),s){const{device:d,target:o}=e,c=s?.initialCount??Math.floor(a.length/6),f=n.length>1,p=f?hn(n):[0,0,0],u=f&&i>=200,g=s?.bgColorOverride,S=n.reduce((z,D)=>z+D.width*D.height,0)/Math.max(1,n.length),b=Math.min(i>=5e3?4.8:3.4,.35+.34*Math.sqrt(n.length)),x=Math.min(e.capacity,Math.max(c,c+Math.round(S*b))),O=Br(n.length),{cached:w,maxBatchSteps:C,pages:v,offsets:P}=zr(e,n,i),h=Math.max(256,d.limits.minUniformBufferOffsetAlignment),G=l?new Uint8Array(0):void 0,_=e.batchViews,R=new ArrayBuffer(h*C*_),y=new Float32Array(R),L=new Uint32Array(R),j=GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,Z=e.createBuffer({label:"Frame batch",size:R.byteLength,usage:j});let V=-1,X={buffer:o,offset:0};function ee(z,D,H,ne,ae=!1){return $(z,D,H,(H-1)*_+1,1,ne,ae)}function q(z,D,H,ne,ae,N){return $(z,D,H,(H-1)*ae+ne+1,1/ae,N,!0)}function $(z,D,H,ne,ae,N,Y){if(!Y&&o.size<e.photoBytes)throw new Error("Non-batched beginStep requires a full-size target buffer.");const A=O(ne),Q=n[A],{width:J,height:re,camera:ie,rgba:T}=Q,U=A<w;if(A!==V||!Y||!U){const oe=U?A:w+D,me=v[oe],be=P[oe];(!U||A!==V&&ne<=n.length)&&(d.queue.writeBuffer(me,be,T.buffer,T.byteOffset,T.byteLength),G&&U&&(Q.rgba=G)),!Y&&me!==o&&(!U||A!==V)&&z.copyBufferToBuffer(me,be,o,0,J*re*4),X={buffer:me,offset:be},V=A}const M=D*h,F=M/4;y.set(ie,F),L[F+16]=J,L[F+17]=re,L[F+18]=e.capacity,L[F+19]=H,L[F+20]=i,y[F+22]=t,L[F+24]=r.densifyFrom,L[F+25]=r.densifyTo,L[F+26]=r.resetEvery,L[F+27]=r.structureEvery,L[F+28]=r.blendPruneFrom,L[F+29]=r.sh1Start,L[F+30]=r.sh2Start,L[F+31]=r.shDegree,y[F+32]=r.effectiveLrScale,y[F+33]=r.densifyGradThreshold,y[F+34]=r.ssimWeight;let le=0;if(e.capacity>4096&&r.densifyTo>r.densifyFrom&&H>r.densifyFrom&&H<=r.densifyTo){const oe=Math.max(1,Math.floor((r.densifyTo-r.densifyFrom)/r.densifyEvery)),be=Math.min(oe,Math.max(1,Math.ceil((H-r.densifyFrom)/r.densifyEvery)))/oe,ye=1-(1-be)*(1-be),xe=.5*be+.5*ye;le=Math.min(e.capacity,Math.max(c,Math.round(c+(x-c)*xe)))}L[F+35]=le,y[F+36]=p[0],y[F+37]=p[1],y[F+38]=p[2],y[F+39]=f?1:0,g?(y[F+40]=g[0],y[F+41]=g[1],y[F+42]=g[2]):u&&H<=Math.max(r.densifyTo,Math.floor(i*.8))?(y[F+40]=bn(H*3+1)/4294967296,y[F+41]=bn(H*3+2)/4294967296,y[F+42]=bn(H*3+3)/4294967296):(y[F+40]=0,y[F+41]=0,y[F+42]=0),y[F+43]=ae;const E=Math.min(400,Math.round(i*.15));L[F+44]=r.sh3Start,L[F+45]=A,L[F+46]=e.exposureCompensation&&H>E?1:0,L[F+47]=n.length;const I=typeof N=="number";if(I?(L[F+23]=N,Y||z.copyBufferToBuffer(Z,M,e.frame,0,Oe)):(z.copyBufferToBuffer(Z,M,e.frame,0,qe),z.copyBufferToBuffer(Z,M+qe+4,e.frame,qe+4,Oe-qe-4)),!Y)return z.clearBuffer(e.stats,0,8),Q;const W=I?{buffer:Z,offset:M}:{buffer:e.frame,offset:0};return{...Q,frame:W,photo:X}}function B(z){d.queue.writeBuffer(Z,0,R,0,z*h)}function m(z,D){B(D),d.queue.submit([z])}function k(z,D){m(z.finish(),D)}return{beginStep:ee,beginMicroStep:q,submit:k,submitCommands:m,flushUniforms:B,maxBatchSteps:C}}const Pr=24,Cr=120,Ir=200,Er=60;function Or(e,n=!1,t=!1){const a=n||t?Pr:Cr,i=t?Er:Ir;let l=1,r=0,s=0;return(d,o,c)=>{const f=o+s,p=c!==void 0&&c>0&&c<=f+1,u=p?c/d:Math.max(1,f)/(d+r);r=d,s=o;const g=Math.round((p?a:i)/u),S=Math.max(1,Math.floor(l/2));return l=Math.min(e,l*(p&&!t?4:2),Math.max(S,g)),l}}function Mr(e){if(!e.features.has("timestamp-query"))return;const n=2*BigUint64Array.BYTES_PER_ELEMENT,t=e.createQuerySet({type:"timestamp",count:2}),a=e.createBuffer({label:"Training timestamps",size:n,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});return{bytes:n,begin:{timestampWrites:{querySet:t,beginningOfPassWriteIndex:0}},resolve(i,l){i.resolveQuerySet(t,0,2,a,0),i.copyBufferToBuffer(a,0,l,Ge,n)},elapsedMs(i){const l=new BigUint64Array(i,Ge,2);if(l[0]!==0n)return Number(l[1]-l[0])/1e6},destroy(){a.destroy(),t.destroy()}}}const Lr=`// Rows of the world-to-camera rotation; the three w lanes hold the world
// camera center. Pixel centers are half-integers, including after undistortion.
struct Camera {
  right: vec4f, down: vec4f, forward: vec4f, lens: vec4f,
  size: vec2f, layer: i32,
}
struct Rig {
  anchor: Camera, partner: Camera, witness: Camera, sphere: vec4f,
  grid: vec2u, start: u32, maxDepth: f32,
}
struct Candidate {
  fx: f32, fy: f32, qx: f32, qy: f32, xy: u32,
}
@group(0) @binding(0) var<uniform> rig: Rig;
@group(0) @binding(1) var photos: texture_2d_array<f32>;
@group(0) @binding(2) var bilinear: sampler;
@group(0) @binding(3) var<storage, read> points: array<f32>;
@group(0) @binding(4) var<storage, read_write> covered: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> matches: array<vec2f>;
@group(0) @binding(6) var<storage, read_write> depths: array<f32>;
@group(0) @binding(7) var luma: texture_2d_array<f32>;
@group(0) @binding(8) var<storage, read_write> candidates: array<Candidate>;
@group(0) @binding(9) var<storage, read_write> candidateCount: atomic<u32>;
@group(0) @binding(10) var<storage, read_write> indirectArgs: array<u32, 3>;
@group(0) @binding(11) var<storage, read> candidateCountRead: u32;
@group(0) @binding(12) var<storage, read> candidatesRead: array<Candidate>;

fn center(cam: Camera) -> vec3f { return vec3f(cam.right.w, cam.down.w, cam.forward.w); }
fn rotate(cam: Camera, v: vec3f) -> vec3f {
  return vec3f(dot(cam.right.xyz, v), dot(cam.down.xyz, v), dot(cam.forward.xyz, v));
}
fn ray(cam: Camera, pixel: vec2f) -> vec3f {
  let uv = (pixel - cam.lens.zw) / cam.lens.xy;
  return cam.right.xyz * uv.x + cam.down.xyz * uv.y + cam.forward.xyz;
}
fn project(cam: Camera, world: vec3f) -> vec3f {
  let v = rotate(cam, world - center(cam));
  if (v.z <= 0.0) { return vec3f(0.0); }
  return vec3f(cam.lens.xy * (v.xy / v.z) + cam.lens.zw, v.z);
}
fn inside(cam: Camera, uv: vec2f, margin: vec2f) -> bool {
  return all(uv >= margin) && all(uv <= cam.size - margin);
}
fn pixelAt(site: vec2u) -> vec2f { return vec2f((site + 1u) * STRIDE) + 0.5; }
fn invPhotoDims() -> vec2f { return 1.0 / vec2f(textureDimensions(photos)); }
fn invLumaDims() -> vec2f { return 1.0 / vec2f(textureDimensions(luma)); }
fn rgbScaled(cam: Camera, uv: vec2f, invDims: vec2f) -> vec3f {
  return textureSampleLevel(photos, bilinear, uv * invDims, cam.layer, 0.0).rgb;
}
fn grayScaled(cam: Camera, uv: vec2f, invDims: vec2f) -> f32 {
  return textureSampleLevel(luma, bilinear, uv * invDims, cam.layer, 0.0).r;
}

@compute @workgroup_size(128)
fn projectSparse(@builtin(global_invocation_id) id: vec3u) {
  let p = 6u * id.x;
  if (p >= arrayLength(&points)) { return; }
  let uv = project(rig.anchor, vec3f(points[p], points[p + 1u], points[p + 2u]));
  if (uv.z <= 0.0 || !inside(rig.anchor, uv.xy, vec2f(0.0))) { return; }
  let site = round((uv.xy - pixelAt(vec2u(0u))) / f32(STRIDE));
  let cell = vec2u(clamp(site, vec2f(0.0), vec2f(rig.grid - 1u)));
  atomicStore(&covered[cell.y * rig.grid.x + cell.x], 1u);
}

struct Window { axial: vec4f, diagonal: vec4f, mid: f32 }
fn gather(cam: Camera, p: vec2f, x: vec2f, y: vec2f, invDims: vec2f) -> Window {
  return Window(
    vec4f(grayScaled(cam, p - x, invDims), grayScaled(cam, p + x, invDims),
          grayScaled(cam, p - y, invDims), grayScaled(cam, p + y, invDims)),
    vec4f(grayScaled(cam, p - x - y, invDims), grayScaled(cam, p + x - y, invDims),
          grayScaled(cam, p - x + y, invDims), grayScaled(cam, p + x + y, invDims)),
    grayScaled(cam, p, invDims));
}
const INV_9 = 1.0 / 9.0;
const COMP_OVER_9 = 0.7 / 9.0;

// Partial mean subtraction tolerates exposure differences without making
// unrelated flat patches appear to be perfect matches.
fn energy(a: Window, b: Window, compOver9: f32) -> f32 {
  let x = a.axial - b.axial;
  let y = a.diagonal - b.diagonal;
  let z = a.mid - b.mid;
  let sum = dot(x + y, vec4f(1.0)) + z;
  return dot(x, x) + dot(y, y) + z * z - compOver9 * sum * sum;
}

// Search along the actual epipolar line, not the horizontal image row. For a
// source depth Z the destination position is Z*r + t, so the pixel displacement
// from the point at infinity is epipolar / (Z*r.z + t.z). This handles vertical
// baselines, different calibrations and camera roll without rectified images.
fn search(src: Camera, dst: Camera, p: vec2f) -> vec2f {
  let r = rotate(dst, ray(src, p));
  if (r.z <= 0.0) { return vec2f(0.0); }
  let t = rotate(dst, center(src) - center(dst));
  let safeRz = max(r.z, 1e-8);
  let slope = r.xy / safeRz;
  let epipolar = dst.lens.xy * (t.xy - slope * t.z);
  let span = length(epipolar);
  if (span <= 0.0) { return vec2f(0.0); }
  let direction = epipolar / max(span, 1e-8);
  let start = dst.lens.zw + dst.lens.xy * slope;
  let invDims = invLumaDims();
  // Early-reject dark pixels before sampling the 8 surrounding patch taps.
  let mid = grayScaled(src, p, invDims);
  if (mid < 3.0 / 255.0) { return vec2f(0.0); }
  let xOff = vec2f(1.5, 0.0);
  let yOff = vec2f(0.0, 1.5);
  let a = Window(
    vec4f(grayScaled(src, p - xOff, invDims), grayScaled(src, p + xOff, invDims),
          grayScaled(src, p - yOff, invDims), grayScaled(src, p + yOff, invDims)),
    vec4f(grayScaled(src, p - xOff - yOff, invDims), grayScaled(src, p + xOff - yOff, invDims),
          grayScaled(src, p - xOff + yOff, invDims), grayScaled(src, p + xOff + yOff, invDims)),
    mid);
  let aSum = dot(a.axial + a.diagonal, vec4f(1.0)) + mid;
  let contrast = dot(a.axial, a.axial) + dot(a.diagonal, a.diagonal) + mid * mid - INV_9 * aSum * aSum;
  if (contrast < 0.0006) { return vec2f(0.0); }
  let du = rotate(dst, src.right.xyz) * (1.5 / src.lens.x);
  let dv = rotate(dst, src.down.xyz) * (1.5 / src.lens.y);
  let limit = u32(clamp(max(dst.size.x, dst.size.y) / 6.0, 24.0, 128.0));
  // Clip the epipolar ray segment against [0, dst.size] before stepping.
  var dMin = 0.0;
  var dMax = f32(limit + 1u);
  if (abs(direction.x) > 1e-6) {
    let tx0 = -start.x / direction.x;
    let tx1 = (dst.size.x - start.x) / direction.x;
    dMin = max(dMin, min(tx0, tx1));
    dMax = min(dMax, max(tx0, tx1));
  } else if (start.x < 0.0 || start.x > dst.size.x) {
    return vec2f(0.0);
  }
  if (abs(direction.y) > 1e-6) {
    let ty0 = -start.y / direction.y;
    let ty1 = (dst.size.y - start.y) / direction.y;
    dMin = max(dMin, min(ty0, ty1));
    dMax = min(dMax, max(ty0, ty1));
  } else if (start.y < 0.0 || start.y > dst.size.y) {
    return vec2f(0.0);
  }
  let ratio0 = 1.0 / r.z;
  let ratioStep = -t.z / (span * r.z);
  if (ratioStep < 0.0) {
    dMax = min(dMax, -ratio0 / ratioStep);
  }
  if (dMin > dMax) { return vec2f(0.0); }
  let firstD = u32(max(0.0, floor(dMin)));
  let lastD = u32(min(f32(limit + 1u), ceil(dMax)));
  if (firstD > lastD) { return vec2f(0.0); }

  let Au = (du.xy - du.z * slope) * dst.lens.xy;
  let Bu = du.z * direction;
  let Av = (dv.xy - dv.z * slope) * dst.lens.xy;
  let Bv = dv.z * direction;

  var older = 10.0;
  var previous = 10.0;
  var best = 10.0;
  var second = 10.0;
  var disparity = 0.0;
  var q = start + f32(firstD) * direction;
  var ratio = ratio0 + f32(firstD) * ratioStep;
  for (var d = firstD; d <= lastD; d++) {
    let fd = f32(d);
    // First-order fronto-parallel warp of the support window at this depth.
    let dx = (Au - fd * Bu) * ratio;
    let dy = (Av - fd * Bv) * ratio;
    var cost = 10.0;
    if (ratio > 0.0 && inside(dst, q, abs(dx) + abs(dy) + 0.5)) {
      cost = energy(a, gather(dst, q, dx, dy, invDims), COMP_OVER_9);
    }
    // Compare distinct valid local minima, ignoring sub-threshold d < 4 minima so
    // they cannot pollute \`second\` or clobber deeper valid matches, then fit a parabola.
    if (d >= 4u && older < 10.0 && previous < 10.0 && cost < 10.0
      && previous <= older && previous < cost) {
      if (previous < best) {
        second = best;
        best = previous;
        let curvature = max(older + cost - 2.0 * previous, 1e-8);
        disparity = fd - 1.0 + 0.5 * (older - cost) / curvature;
      } else {
        second = min(second, previous);
      }
    }
    older = previous;
    previous = cost;
    q += direction;
    ratio += ratioStep;
  }
  if (disparity <= 3.0 || best >= 0.81 * second || best > 0.015 + 0.5 * contrast) { return vec2f(0.0); }
  return vec2f((span / disparity - t.z) / r.z, disparity);
}

@compute @workgroup_size(8, 8)
fn matchForward(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= rig.grid)) { return; }
  let site = id.y * rig.grid.x + id.x;
  matches[site] = vec2f(0.0);
  if (rig.maxDepth == 0.0) { return; }
  let p = pixelAt(id.xy);
  let f = search(rig.anchor, rig.partner, p);
  let minDepth = max(1e-4, 0.00025 * rig.maxDepth);
  if (f.x < minDepth || f.x >= rig.maxDepth) { return; }
  let world = center(rig.anchor) + f.x * ray(rig.anchor, p);
  let q = project(rig.partner, world);
  let w = project(rig.witness, world);
  if (!inside(rig.partner, q.xy, vec2f(2.0)) || !inside(rig.witness, w.xy, vec2f(0.5))) { return; }
  let invDims = invPhotoDims();
  let color = rgbScaled(rig.anchor, p, invDims);
  if (any(abs(color - rgbScaled(rig.partner, q.xy, invDims)) > vec3f(32.0 / 255.0))
    || dot(abs(color - rgbScaled(rig.witness, w.xy, invDims)), vec3f(1.0 / 3.0)) > 18.0 / 255.0) { return; }
  let idx = atomicAdd(&candidateCount, 1u);
  candidates[idx] = Candidate(f.x, f.y, q.x, q.y, (id.y << 16u) | id.x);
}

@compute @workgroup_size(64)
fn prepareBackward(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  let n = candidateCountRead;
  indirectArgs[0] = (n + 63u) / 64u;
  indirectArgs[1] = 1u;
  indirectArgs[2] = 1u;
}

@compute @workgroup_size(64)
fn matchBackward(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= candidateCountRead) { return; }
  let cand = candidatesRead[i];
  let x = cand.xy & 0xffffu;
  let y = cand.xy >> 16u;
  let p = pixelAt(vec2u(x, y));
  let q = vec2f(cand.qx, cand.qy);
  let back = search(rig.partner, rig.anchor, q);
  let minDepth = max(1e-4, 0.00025 * rig.maxDepth);
  if (back.x < minDepth) { return; }
  let reprojection = project(rig.anchor, center(rig.partner) + back.x * ray(rig.partner, q));
  if (reprojection.z <= 0.0 || distance(reprojection.xy, p) >= 1.2) { return; }
  matches[y * rig.grid.x + x] = vec2f(cand.fx, cand.fy);
}

fn localColor(cam: Camera, p: vec2f) -> vec3f {
  let invDims = invPhotoDims();
  let x = vec2f(1.5, 0.0);
  let y = x.yx;
  return (rgbScaled(cam, p, invDims) + rgbScaled(cam, p - x, invDims) + rgbScaled(cam, p + x, invDims)
    + rgbScaled(cam, p - y, invDims) + rgbScaled(cam, p + y, invDims)) * 0.2;
}
fn colorError(cam: Camera, world: vec3f, color: vec3f) -> f32 {
  let q = project(cam, world);
  if (!inside(cam, q.xy, vec2f(2.0))) { return 1.0; }
  return dot(abs(color - localColor(cam, q.xy)), vec3f(1.0 / 3.0));
}
// Low-parallax/textureless sky and foliage are poor triangulation targets.
// Intersect the ray with a common distant shell, accepting it only when
// both neighboring photographs are in-bounds and agree on the local color.
fn distantDepth(p: vec2f) -> f32 {
  let origin = center(rig.anchor);
  let delta = origin - rig.sphere.xyz;
  let direction = ray(rig.anchor, p);
  let a = dot(direction, direction);
  let b = dot(delta, direction);
  let c = dot(delta, delta) - rig.sphere.w * rig.sphere.w;
  let disc = b * b - a * c;
  if (disc <= 0.0) { return 0.0; }
  let z = (sqrt(disc) - b) / max(a, 1e-8);
  if (z <= 0.0) { return 0.0; }
  let world = origin + z * direction;
  let color = localColor(rig.anchor, p);
  let left = colorError(rig.partner, world, color);
  let right = colorError(rig.witness, world, color);
  let bothIn = left < 1.0 && right < 1.0;
  if ((bothIn && min(left, right) < 24.0 / 255.0 && max(left, right) < 55.0 / 255.0)
      || (!bothIn && min(left, right) < 20.0 / 255.0)) {
    return -z;
  }
  return 0.0;
}

@compute @workgroup_size(8, 8)
fn selectDepth(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= rig.grid)) { return; }
  let site = id.y * rig.grid.x + id.x;
  let hit = matches[site];
  var occupied = false;
  for (var y = -1; y <= 1; y++) {
    for (var x = -1; x <= 1; x++) {
      let xy = vec2i(id.xy) + vec2i(x, y);
      if (any(xy < vec2i(0)) || any(xy >= vec2i(rig.grid))) { continue; }
      let k = u32(xy.y) * rig.grid.x + u32(xy.x);
      let other = matches[k];
      occupied = occupied || other.x > 0.0 || atomicLoad(&covered[k]) != 0u;
      // Suppress isolated disparity speckles but retain thin connected edges.
      if (k != site && hit.x > 0.0 && other.x > 0.0 && abs(hit.y - other.y) < 2.0 + 0.03 * hit.y) {
        depths[rig.start + site] = hit.x;
        return;
      }
    }
  }
  if (!occupied) { depths[rig.start + site] = distantDepth(pixelAt(id.xy)); }
}
`,Tr=28,Gr=16,Wr=256e3,Dr=12e4,Ie=3,Pn=20,Se=["anchor","partner","witness"],Ne=Se.length*Pn+8,Qn="colmap-gaussian-stereo",Ur=`
@group(0) @binding(0) var lumaSrc: texture_2d<f32>;
@vertex fn convertLumaVS(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4f {
  let x = f32((idx << 1u) & 2u);
  let y = f32(idx & 2u);
  return vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}
@fragment fn convertLumaFS(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(lumaSrc, vec2i(pos.xy), 0).rgb;
  return vec4f(dot(c, vec3f(0.299, 0.587, 0.114)), 0.0, 0.0, 1.0);
}`;function Hr(e,n,t){const a=new Map,i=new Uint32Array(e.length*Se.length);let l=0,r=0;for(let f=e.length-1;f>=0;f--)for(let p=0;p<Se.length;p++){const{view:u}=e[f][Se[p]];l=Math.max(l,u.width),r=Math.max(r,u.height);const g=f*Se.length+p;i[g]=a.get(u)??i.length,a.set(u,g)}const s=l*r*6,d=Math.min(t,Math.floor(n/s));if(d<Se.length)throw new Error("Stereo photos exceed the GPU cache budget. Downsample them without cropping.");const o=[],c=[];for(let f=0;f<i.length;f+=Se.length){const p=f+Se.length;for(let u=f;u<p;u++){let g=o.indexOf(u);const S=g<0;if(S){const b=Math.max(...o);g=o.length<d&&b<i.length?o.length:o.indexOf(b)}o[g]=-1,c.push({layer:g,upload:S})}for(let u=f;u<p;u++)o[c[u].layer]=i[u]}return{width:l,height:r,layerBytes:s,layers:o.length,uniquePhotos:a.size,uses:c}}function Cn(e,n,t){const a=e.camera,i=n.camera,l=e.center[0]-n.center[0],r=e.center[1]-n.center[1],s=e.center[2]-n.center[2];return(l*l+r*r+s*s)/(t*t)+(a[8]-i[8])**2+(a[9]-i[9])**2+(a[10]-i[10])**2}function et(e,n,t,a){let i,l=1/0,r=!1,s=!1;const d=n.camera;for(const o of e){const c=o.camera,f=d[8]*c[8]+d[9]*c[9]+d[10]*c[10];if(f<.5||Cn(n,o,t)<1e-8||a&&Cn(a,o,t)<1e-8)continue;const p=(o.center[0]-n.center[0])/t,u=(o.center[1]-n.center[1])/t,g=(o.center[2]-n.center[2])/t,S=Math.max(Math.abs(d[0]*p+d[1]*u+d[2]*g),Math.abs(d[4]*p+d[5]*u+d[6]*g)),b=S>.01&&S>Math.abs(d[8]*p+d[9]*u+d[10]*g),x=f>=.78,O=b&&x?2:b?1:0,w=r&&s?2:r?1:0,C=Math.abs(S-.06)+2*(1-f);(O===w?C<l:O>w)&&(i=o,l=C,r=b,s=x)}return i&&{pose:i,transverse:r,stereoAlign:s}}function St(e,n){const t=[];if(e.length<Se.length)return t;for(const s of e){const d=et(e,s,n);if(!d)continue;const o=et(e,s,n,d.pose);if(!o)continue;const c=d.transverse&&o.transverse&&d.stereoAlign&&o.stereoAlign?20*n:0;t.push({anchor:s,partner:d.pose,witness:o.pose,maxDepth:c})}const a=Le()?Gr:Tr;if(t.length<=a)return t;const i=[],l=new Float64Array(t.length).fill(1/0);let r=0;for(;i.length<a;){const s=t[r];i.push(s);let d=0;for(let o=0;o<t.length;o++)l[o]=Math.min(l[o],Cn(s.anchor,t[o].anchor,n)),l[o]>d&&(d=l[o],r=o);if(d<1e-8)break}return i}function Fr({poses:e,seeds:n,extent:t}){let a=0,i=0,l=0;for(const{center:o}of e)a+=o[0],i+=o[1],l+=o[2];a/=e.length,i/=e.length,l/=e.length;const r=new Float32Array(Math.min(4096,n.length/6));for(let o=0;o<r.length;o++){const c=6*We(o,n.length/6,r.length);r[o]=Math.hypot(n[c]-a,n[c+1]-i,n[c+2]-l)}r.sort();const s=r[r.length>>1],d=r[Math.floor(.99*r.length)];return[a,i,l,Math.max(4*t,Math.min(1.25*d,Math.max(10*t,2*s)))]}function nt(e,n){let t=0,a=0,i=n?0:e;return()=>t++!==i?!1:(i=++a<n?We(a,e,n):e,!0)}async function Nr(e,n,t,a,i,l,r){if(r<=0)return{seeds:e};let s=0,d=0;for(let v=0;v<t.length;v++)t[v]>0?s++:t[v]<0&&d++;const o=Math.min(s,Math.max(Math.floor(r*.55),r-d)),c=Math.min(d,r-o);if(!o&&!c)return{seeds:e};const f=nt(s,o),p=nt(d,c),u=new Float32Array(e.length+6*(o+c));u.set(e);const g=new Float32Array(o+c),S=.45*a,b=16*a,x=c?Math.min(8,Math.max(2.5,1.8*Math.sqrt(d/c))):0;let O=0,w=e.length,C=0;for(let v=0;v<n.length;v++){v&&v%8===0&&(await Ke(),l.throwIfAborted());const{anchor:{view:P,center:h},columns:G,rows:_}=n[v],{camera:R,width:y,rgba:L}=P,j=Math.sqrt(R[12]*R[13]);for(let Z=Ie;Z<=_*Ie;Z+=Ie){const V=(Z+.5-R[15])/R[13];for(let X=Ie;X<=G*Ie;X+=Ie){const ee=t[O++];if(!ee||!(ee>0?f():p()))continue;const q=(X+.5-R[14])/R[12],$=Math.abs(ee),B=(Z*y+X)*4;for(let z=0;z<3;z++)u[w+z]=h[z]+$*(R[z]*q+R[4+z]*V+R[8+z]),u[w+3+z]=L[B+z]/255;const m=Math.hypot(u[w]-i[0],u[w+1]-i[1],u[w+2]-i[2]),k=Math.min(b,Math.max(S,.12*m));g[C++]=Math.min(k,Math.max(a*1e-6,(ee>0?1.5:x)*$/j)),w+=6}}}return{seeds:u,stereoRadii:g}}function _t(e){return e.width>Ie*2&&e.height>Ie*2}function qr(e,n,t){if(e.length<=Se.length||!n.length||t!==void 0&&t<=0)return;const a=[];for(let s=0;s<e.length;s++){const d=Et(e[s]);if(!d)return;a.push({index:s,camera:d,center:mn(d)})}const i=bt(n,a);if(i===void 0)return;const l=St(a,i);if(!l.length||l.length===e.length)return;const r=new Set;for(const s of l)for(const d of Se)r.add(s[d].index);if(r.size!==e.length)return{indices:[...r].sort((s,d)=>s-d),extent:i,run(s,d,o){return kt(s,{seeds:n,extent:i,poses:a,selected:l},d,o,t)}}}async function jr(e,n,t,a){t.throwIfAborted();const{views:i,seeds:l,extent:r}=n;if(a!==void 0&&a<=0)return{seeds:l};const s=[];if(i.length>=Se.length&&l.length)for(let o=0;o<i.length;o++){if(!_t(i[o]))continue;const{camera:c}=i[o];s.push({index:o,camera:c,center:mn(c)})}const d=St(s,r);return kt(e,{seeds:l,extent:r,poses:s,selected:d},o=>i[o],t,a)}function Vr(e,n){let t=0,a=0,i;return{get fences(){return a},async pace(l,r,s){if(t+l>n){r(),i&&(await Pe(i,s),s.throwIfAborted());const d=e.onSubmittedWorkDone();d.catch(()=>{}),i=d,t=0,a++}t+=l}}}async function kt(e,n,t,a,i){a.throwIfAborted(),performance.clearMeasures(Qn);const{seeds:l,selected:r}=n,s=Le(),d=Math.max(0,Math.min(s?Dr:Wr,i??1/0));if(!r.length||d<=0)return{seeds:l};const o=performance.now(),c=({index:_,center:R})=>({view:t(_),center:R}),f=r.map(({anchor:_,partner:R,witness:y,maxDepth:L})=>{const j=c(_),Z=Math.floor((j.view.width-Ie-1)/Ie),V=Math.floor((j.view.height-Ie-1)/Ie);return{anchor:j,partner:c(R),witness:c(y),columns:Z,rows:V,maxDepth:L}}),p=pn(),u=Hr(f,p,e.limits.maxTextureArrayLayers);let g=0,S=0;for(const{columns:_,rows:R}of f)g=Math.max(g,_*R),S+=_*R;const{STORAGE:b,COPY_DST:x,COPY_SRC:O,MAP_READ:w,UNIFORM:C}=GPUBufferUsage,v=e.createBuffer({label:"Stereo readback",size:S*4,usage:w|x}),P=[];function h(){for(const _ of P)_.destroy();P.length=0}function G(_,R,y){const L=e.createBuffer({label:_,size:R,usage:y});return P.push(L),L}try{const _=e.createTexture({label:"Stereo photos",format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:[u.width,u.height,u.layers]});P.push(_);const R=e.createTexture({label:"Stereo luma",format:"r16float",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT,size:[u.width,u.height,u.layers]});P.push(R);const y=Ne*4,L=e.limits.minUniformBufferOffsetAlignment||256,j=Math.ceil(y/L)*L,Z=G("Stereo cameras",f.length*j,C|x),V=G("Stereo sparse points",l.byteLength,b|x),X=G("Sparse coverage",g*4,b|x),ee=G("Stereo depth and disparity",g*8,b|x),q=G("Stereo depth samples",S*4,b|O),$=G("Stereo forward candidates",g*20,b),B=G("Stereo candidate count",4,b|x),m=G("Stereo backward indirect",12,b|GPUBufferUsage.INDIRECT),k=[{buffer:Z,size:y},_.createView({dimension:"2d-array"}),e.createSampler({magFilter:"linear",minFilter:"linear"}),{buffer:V},{buffer:X},{buffer:ee},{buffer:q},R.createView({dimension:"2d-array"}),{buffer:$},{buffer:B},{buffer:m},{buffer:B},{buffer:$}],z=e.createShaderModule({label:"Calibrated stereo",code:`const STRIDE = ${Ie}u;
${Lr}`}),D=e.createShaderModule({label:"Stereo luma convert",code:Ur}),H=e.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{viewDimension:"2d"}}]}),ne=e.createRenderPipelineAsync({label:"convertLuma",layout:e.createPipelineLayout({bindGroupLayouts:[H]}),vertex:{module:D,entryPoint:"convertLumaVS"},fragment:{module:D,entryPoint:"convertLumaFS",targets:[{format:"r16float"}]},primitive:{topology:"triangle-list"}}),ae=Array.from({length:u.layers},(ce,ge)=>e.createBindGroup({layout:H,entries:[{binding:0,resource:_.createView({dimension:"2d",baseArrayLayer:ge,arrayLayerCount:1})}]})),N=Array.from({length:u.layers},(ce,ge)=>R.createView({dimension:"2d",baseArrayLayer:ge,arrayLayerCount:1}));async function Y(ce,...ge){const ve=GPUShaderStage.COMPUTE,_e=ge.includes(0),ke=e.createBindGroupLayout({entries:ge.map(pe=>pe===0?{binding:pe,visibility:ve,buffer:{type:"uniform",hasDynamicOffset:!0}}:pe===1||pe===7?{binding:pe,visibility:ve,texture:{viewDimension:"2d-array"}}:pe===2?{binding:pe,visibility:ve,sampler:{type:"filtering"}}:{binding:pe,visibility:ve,buffer:{type:pe===3||pe===11||pe===12?"read-only-storage":"storage"}})}),fe=await e.createComputePipelineAsync({label:ce,layout:e.createPipelineLayout({bindGroupLayouts:[ke]}),compute:{module:z,entryPoint:ce}});a.throwIfAborted();const we=e.createBindGroup({layout:ke,entries:ge.map(pe=>({binding:pe,resource:k[pe]}))});return{dispatch(pe,Be,he,Ae=1){pe.setPipeline(fe),_e?pe.setBindGroup(0,we,[Be]):pe.setBindGroup(0,we),pe.dispatchWorkgroups(he,Ae)},dispatchIndirect(pe,Be,he){pe.setPipeline(fe),_e?pe.setBindGroup(0,we,[Be]):pe.setBindGroup(0,we),pe.dispatchWorkgroupsIndirect(he,0)}}}const[A,Q,J,re,ie,T]=await Pe(Promise.all([ne,Y("projectSparse",0,3,4),Y("matchForward",0,1,2,5,7,8,9),Y("prepareBackward",10,11),Y("matchBackward",0,2,5,7,11,12),Y("selectDepth",0,1,2,4,5,6)]),a);a.throwIfAborted();const U=new ArrayBuffer(f.length*j),M=Fr(n),F=e.queue;F.writeBuffer(V,0,l.buffer,l.byteOffset,l.byteLength);let le=0;for(let ce=0;ce<f.length;ce++){const ge=f[ce],{columns:ve,rows:_e,maxDepth:ke}=ge,fe=ce*j,we=new Float32Array(U,fe,Ne),pe=new Uint32Array(U,fe,Ne);we.set(M,Se.length*Pn);for(let Be=0;Be<Se.length;Be++){const{layer:he}=u.uses[ce*Se.length+Be],{center:Ae,view:{width:De,height:Te,camera:Ee}}=ge[Se[Be]],Ue=Be*Pn;we.set(Ee,Ue);for(let Fe=0;Fe<3;Fe++)we[Ue+4*Fe+3]=Ae[Fe];we[Ue+16]=De,we[Ue+17]=Te,pe[Ue+18]=he}pe[Ne-4]=ve,pe[Ne-3]=_e,pe[Ne-2]=le,we[Ne-1]=ke,le+=ve*_e}F.writeBuffer(Z,0,U);const E=Math.min(p,4*Se.length*u.width*u.height*4),I=Vr(F,E);let W=0,oe=0,me,be=0;const ye=new Set,xe=new Uint8Array(u.layers),K=new Uint32Array(u.layers),se=new Uint32Array(u.layers),ue=[],te=(ce=!1)=>{me&&(ce&&me.copyBufferToBuffer(q,0,v,0,q.size),F.submit([me.finish()]),me=void 0,be=0,ye.clear())};for(let ce=0;ce<f.length;ce++){a.throwIfAborted();const ge=f[ce],{columns:ve,rows:_e,maxDepth:ke}=ge,fe=ce*j;let we=s&&be>=2;if(!we)for(let he=0;he<Se.length;he++){const{layer:Ae,upload:De}=u.uses[ce*Se.length+he];if(De&&ye.has(Ae)){we=!0;break}}we&&te();for(let he=0;he<Se.length;he++){const{layer:Ae,upload:De}=u.uses[ce*Se.length+he],{view:{width:Te,height:Ee,rgba:Ue}}=ge[Se[he]];if(!De)continue;const Fe=Te*Ee*4;await I.pace(Fe,te,a),F.writeTexture({texture:_,origin:[0,0,Ae]},Ue.buffer,{offset:Ue.byteOffset,bytesPerRow:Te*4},[Te,Ee]),xe[Ae]=0,K[Ae]=Te,se[Ae]=Ee,W+=Fe,oe++}me??=e.createCommandEncoder({label:"Stereo batch"});for(let he=0;he<Se.length;he++){const{layer:Ae}=u.uses[ce*Se.length+he];ye.add(Ae),ke>0&&!xe[Ae]&&(ue.push({layer:Ae,width:K[Ae],height:se[Ae]}),xe[Ae]=1)}if(ue.length){for(let he=0;he<ue.length;he++){const{layer:Ae,width:De,height:Te}=ue[he],Ee=me.beginRenderPass({label:"Convert stereo luma",colorAttachments:[{view:N[Ae],loadOp:"clear",clearValue:{r:0,g:0,b:0,a:0},storeOp:"store"}]});Ee.setPipeline(A),Ee.setBindGroup(0,ae[Ae]),Ee.setViewport(0,0,De,Te,0,1),Ee.setScissorRect(0,0,De,Te),Ee.draw(3),Ee.end()}ue.length=0}me.clearBuffer(X,0,ve*_e*4);const pe=Math.ceil(ve/8),Be=Math.ceil(_e/8);if(ke===0){me.clearBuffer(ee,0,ve*_e*8);const he=me.beginComputePass();Q.dispatch(he,fe,Math.ceil(l.length/768)),T.dispatch(he,fe,pe,Be),he.end()}else{me.clearBuffer(B,0,4);const he=me.beginComputePass();Q.dispatch(he,fe,Math.ceil(l.length/768)),J.dispatch(he,fe,pe,Be),re.dispatch(he,fe,1),ie.dispatchIndirect(he,fe,m),T.dispatch(he,fe,pe,Be),he.end()}be++}te(!0),await Pe(v.mapAsync(GPUMapMode.READ),a),a.throwIfAborted(),h();const de=await Nr(l,f,new Float32Array(v.getMappedRange()),n.extent,M,a,d);return a.throwIfAborted(),performance.measure(Qn,{start:o,detail:{triplets:f.length,uniquePhotos:u.uniquePhotos,uploads:oe,uploadedBytes:W,fences:I.fences,layers:u.layers,textureBytes:u.layers*u.layerBytes}}),de}finally{v.destroy(),h()}}const tt="colmap-gaussian-photos",In="Load the registered photos with the reconstruction or provide an image mapping.",Xr=48e4;async function Yr(e,n,t){async function a(r){let s=0,d=0;for(const o of e.images.values())n.isImageKnownMissing(o.name)||r(o,d++),++s%8192===0&&(await Ke(),t.throwIfAborted());return d}const i=[],l=await a((r,s)=>{s<nn&&i.push(r)});if(!l)throw new Error(In);if(l>nn){let r=0,s=0;await a((d,o)=>{o===s&&(i[r++]=d,r<nn&&(s=We(r,l,nn)))})}return i}class En extends Error{}function rt(e,n,t,a){return Ht(e,n,t,{onMessage:(i,l,r)=>{"error"in i?r(i.fallbackMainThread?new En(i.error):new Error(i.error)):l(i)},onMessageError:(i,l)=>l(new Error("Unable to receive the decoded photo.")),onError:(i,l)=>l(new Error(i.message||"Unable to start the photo decoder worker."))},a)}async function at(e,n,t,a,i,l,r,s){const d=await Ft(e);s.throwIfAborted();const{size:o,orientation:c,canScaleJpeg:f}=d;if(!o)throw new Error("Unreadable photo header. Use JPEG, PNG or WebP photos.");if(o.width*o.height>64e6)throw new Error("Photo exceeds 64 megapixels. Downsample it without cropping.");if(c!==1)throw new Error("Normalize the EXIF orientation and match the calibrated pixel coordinates before training.");const p=`${n.cameraId}:${o.width}x${o.height}`;let u=r.get(p);u||(u=An(n,o,i,l),r.set(p,u));const g=Bn({qvec:t,tvec:a},u),S=Nt(u.width,u.height,"training photo decode");try{const b=S.getContext("2d",{alpha:!1,willReadFrequently:!0})??S.getContext("2d",{willReadFrequently:!0});if(!b)throw new Error("Could not initialize 2D canvas context for training.");const x=await qt(e);s.throwIfAborted();const O=x?await jt(e,{imageOrientation:"none"}):await Vt(e,o,u,f);let w;try{b.fillStyle="#000",b.fillRect(0,0,u.width,u.height),x&&(b.imageSmoothingEnabled=!0,b.imageSmoothingQuality="high"),b.drawImage(O,0,0,u.width,u.height),w=b.getImageData(0,0,u.width,u.height).data}finally{O.close()}const C=mt(u,w);return await Ke(),{width:u.width,height:u.height,camera:g,rgba:C}}finally{Xt(S)}}function Zr(e,n){const t=n.slice();let a=0;for(let i=0;i<e;i++)i===n[a]?a++:t.push(i);return t}async function $r(e,n,t,a=gt.maxImageSize,i,l=0){const r=vn.getState(),{wasmReconstruction:s,loadedFiles:d,sceneVfs:o,mediaLayer:c}=r,f=Fn(),p=Mt(),u=new AbortController,g=en([n,u.signal]);function S(){const O=vn.getState(),w=Fn();(O.reconstruction!==e||O.wasmReconstruction!==s||O.mediaLayer!==f.mediaLayer||!Dt(f,w)||Ut(s)&&s.reconstruction!==e)&&u.abort(new DOMException("Training cancelled or reconstruction changed.","AbortError"))}function b(){S(),g.throwIfAborted()}const x=vn.subscribe(S);try{let O=function(){N?.abort(),A=void 0},w=function(){M?.resolve(),M=void 0},C=function(){const E=B&&T<h.length,I=ie;for(;ie<T;){const W=E?ie:B?.[ie]??ie;if(!m[W])break;ie++,!E&&(ne(ie),b(),ie===$?.indices.length&&!N.signal.aborted&&(Y=Q()))}if(ie===T&&T<h.length)throw U;(ie!==I||E)&&w()};if(b(),Ot(),!e.images.size)throw new Error("Training needs registered camera poses. Load a COLMAP reconstruction.");if(!p.hasImages())throw new Error(In);p.hasMasks?.()&&Lt.getState().addNotification("warning","Active photo masks detected, but 3DGS training does not mask the loss yet. Masked regions will be trained as part of the scene."),t({stage:"Reading sparse points",completed:0,total:1});const v=await gr(e,s,g);performance.clearMeasures(tt);const P=performance.now(),h=await Yr(e,p,g),G=Le(),_=G?Math.min(Nn,Xr):Nn,R=Math.min(_,Math.floor(pn()/(4*h.length))),L=(d?.cameraImport??d?.nativeMedia)?.source.kind??p.getSourceType(),j=!d?.videoFrames&&(L==="local"||L===null&&!!o),Z=h.every(E=>{if(!qn(c,E.name))return!1;const I=e.cameras.get(E.cameraId);if(!I||I.width<=0||I.height<=0)return!1;try{const W=jn({width:I.width,height:I.height},R,a);return!Vn(I,W.width,W.height)}catch{return!1}}),V=G?1:Z?Math.min(4,h.length):j?await Pe(Tt(h,e.cameras,R,a),g):Math.min(4,h.length);b();const X=Math.floor(v.length/6),ee=l>0?Math.min(on(),l):on(),q=Math.max(0,Math.floor(ee*.7)-X),$=i&&V>1?qr(h,v,q):void 0,B=$&&Zr(h.length,$.indices),m=new Array(h.length),k=[];let z=typeof Worker>"u";const D=new Map,H=h.length===e.images.size?"Preparing photos":`Preparing ${h.length} of ${e.images.size} photos`,ne=E=>t({stage:H,completed:E,total:h.length,splats:X});async function ae(E,I){b();const{name:W,cameraId:oe,qvec:me,tvec:be}=h[E],ye=e.cameras.get(oe);if(!ye)throw new Error(`Registered photo “${W}” refers to missing camera ${oe}. Check the reconstruction.`);if(ye.width>0&&ye.height>0&&qn(c,W)){let se=!1;try{const ue=jn({width:ye.width,height:ye.height},R,a),te=Gt(c,W,ue.width,ue.height,R,a,ye.width,ye.height);if(te){if(Vn(ye,ue.width,ue.height)){const ge=`${oe}:${te.width}x${te.height}`,ve=async()=>{let fe=D.get(ge);fe||(fe=An(ye,{width:te.width,height:te.height},R,a),D.set(ge,fe));const we=new Uint8ClampedArray(te.rgba.buffer,te.rgba.byteOffset,te.rgba.byteLength),pe=mt(fe,we);return await Ke(),{width:fe.width,height:fe.height,camera:Bn(h[E],fe),rgba:pe}};if(z)return await ve();const _e=k[I]??=new Worker(new URL("/v0.28.3/assets/trainingPhoto.worker-Bam9U-HP.js",import.meta.url),{type:"module",name:"training-photos"}),ke=en([g,Xn(9e4)]);se=!0;try{return await rt(_e,{mode:"rectify",camera:ye,qvec:me,tvec:be,sourceWidth:te.width,sourceHeight:te.height,maxPixels:R,maxImageSize:a,rgba:te.rgba},ke,[te.rgba.buffer])}catch(fe){throw fe instanceof En&&(z=!0,k[I]?.terminate(),k[I]=void 0),fe}}const de=`${oe}:${te.width}x${te.height}`;let ce=D.get(de);return ce||(ce=An(ye,{width:te.width,height:te.height},R,a,!0),D.set(de,ce)),{width:ce.width,height:ce.height,camera:Bn(h[E],ce),rgba:te.rgba}}}catch{b(),se&&(k[I]?.terminate(),k[I]=void 0)}}const xe=en([g,Xn(9e4)]);let K;try{const se=await Pe(p.getOriginalImage(W,{priority:"metric",signal:xe,maxBytes:Yn,onError:te=>{K=te.message}}),xe);if(b(),xe.throwIfAborted(),!se)throw new Error(K??In);if(se.size>Yn)throw new Error("Photo exceeds 64 MiB. Downsample it without cropping.");if(z)return await at(se,ye,me,be,R,a,D,xe);const ue=k[I]??=new Worker(new URL("/v0.28.3/assets/trainingPhoto.worker-Bam9U-HP.js",import.meta.url),{type:"module",name:"training-photos"});try{return await rt(ue,{file:se,camera:ye,qvec:me,tvec:be,maxPixels:R,maxImageSize:a},xe)}catch(te){if(te instanceof En)return z=!0,k[I]?.terminate(),k[I]=void 0,await at(se,ye,me,be,R,a,D,xe);throw te}}catch(se){b();const ue=xe.aborted?"Reading the photo timed out. Check the photo source.":se instanceof Error?se.message:String(se);throw new Error(`Cannot prepare registered photo “${W}”. ${ue}`,{cause:se})}}const N=$&&new AbortController;let Y,A;async function Q(){const E=en([g,N.signal]);try{const I=await Pe(i,E);E.throwIfAborted();const W=await $.run(I,oe=>m[oe],E);E.aborted||(A=W)}catch(I){E.aborted||u.abort(I)}}const J=V===1?1:2*V;let re=0,ie=0,T=h.length,U,M;async function F(E){for(;re<h.length;){const I=B?.[re]??re;if(I>=T)return;if((T<h.length?I:re)>=ie+J){await(M??=Promise.withResolvers()).promise,b();continue}re++;try{const oe=await ae(I,E);m[I]=oe,$&&!_t(oe)&&O()}catch(oe){b(),I<T&&($&&T===h.length&&(re=Math.max(re,$.indices.length),ie=0),T=I,U=oe),O(),k[E]?.terminate(),k[E]=void 0}b(),C()}}ne(0);try{await Promise.all(Array.from({length:V},(W,oe)=>F(oe))),b();let E=0,I=0;for(const W of m)W.width*W.height>E*I&&(E=W.width,I=W.height);performance.measure(tt,{start:P,detail:{workers:k.length,views:m.length,width:E,height:I}})}finally{w();for(const E of k)E?.terminate()}const le={seeds:v,extent:$?.extent??mr(v,m),views:m};if(!i)return le;if(!A&&(t({stage:"Matching stereo views",completed:0,total:1,splats:v.length/6}),b(),Y&&await Pe(Y,g),b(),!A)){const E=await Pe(i,g);b(),A=await Pe(jr(E,le,g,q),g)}return b(),Object.assign(le,A)}finally{Wt(),x(),u.abort()}}const Jr=`struct FilterCamera {
  rowX: vec4f,
  rowY: vec4f,
  rowZ: vec4f,
  slopes: vec4f,
  invFocal: vec4f, // x = 1 / max(fx, fy)
}

override sigmaScale: f32;
const MIN_SCALE = 1e-6;
const MAX_SCALE = 16.0;
@group(0) @binding(0) var<storage, read> cameras: array<FilterCamera>;
@group(0) @binding(1) var<storage, read_write> params: array<Gaussian>;
@group(0) @binding(2) var<uniform> frame: Frame;

// Cooperative workgroup camera tile: 128 cameras * 80 B = 10,240 B shared memory.
var<workgroup> cameraTile: array<FilterCamera, PROJECTION_GROUP>;

@compute @workgroup_size(PROJECTION_GROUP)
fn smoothGaussians(@builtin(global_invocation_id) id: vec3u,
                   @builtin(local_invocation_index) lane: u32) {
  let isLive = id.x < frame.count;
  var point = vec4f(0.0, 0.0, 0.0, 1.0);
  if (isLive) { point = vec4f(params[id.x].position.xyz, 1.0); }
  let total = arrayLength(&cameras);
  // Every lane in a wave visits the same camera. Reject worse z/f before
  // checking its frustum; an unseen splat needs no smoothing.
  let near = max(1e-4, 0.005 * frame.extent);
  var nearest = 1e30;
  for (var base = 0u; base < total; base += PROJECTION_GROUP) {
    let tileCount = min(PROJECTION_GROUP, total - base);
    if (lane < tileCount) {
      cameraTile[lane] = cameras[base + lane];
    }
    workgroupBarrier();
    if (isLive) {
      for (var i = 0u; i < tileCount; i++) {
        let cam = cameraTile[i];
        let z = dot(cam.rowZ, point);
        if (z < near) { continue; }
        let scaled = z * cam.invFocal.x;
        if (scaled >= nearest) { continue; }
        let xy = vec2f(dot(cam.rowX, point), dot(cam.rowY, point));
        let bounds = z * cam.slopes;
        if (all(xy >= bounds.xy) && all(xy <= bounds.zw)) { nearest = scaled; }
      }
    }
    workgroupBarrier();
  }
  if (isLive) {
    let newW = select(0.0, nearest * sigmaScale, nearest < 1e30);
    let oldW = params[id.x].scale.w;
    if (frame.step > 1u && newW != oldW) {
      let oldScale = params[id.x].scale.xyz;
      let oldS = exp(oldScale);
      let oldS2 = oldS * oldS;
      let minS = max(1e-15, frame.extent * MIN_SCALE);
      let maxS = max(minS, frame.extent * MAX_SCALE);
      let bounds = log(vec2f(minS, maxS));
      var targetW = 0.0;
      var nextScale = oldScale;
      if (newW == 0.0) {
        // Clear filter when unseen, folding old filter variance into world scale.
        targetW = 0.0;
        let s2 = clamp(oldS2 + vec3f(oldW * oldW), vec3f(minS * minS), vec3f(maxS * maxS));
        nextScale = clamp(0.5 * log(max(vec3f(1e-30), s2)), vec3f(bounds.x), vec3f(bounds.y));
      } else if (oldW > 0.0) {
        targetW = clamp(newW, oldW * 0.8, oldW * 1.25);
        let delta2 = oldW * oldW - targetW * targetW;
        let s2 = clamp(oldS2 + vec3f(delta2), vec3f(minS * minS), vec3f(maxS * maxS));
        nextScale = clamp(0.5 * log(max(vec3f(1e-30), s2)), vec3f(bounds.x), vec3f(bounds.y));
      } else {
        targetW = newW;
      }
      // Conserve rendered alpha * prod(s / sigma) across (oldScale, oldW) -> (nextScale, targetW).
      let newS = exp(nextScale);
      let newS2 = newS * newS;
      let oldRatio = oldS * inverseSqrt(max(vec3f(1e-30), oldS2 + vec3f(oldW * oldW)));
      let newRatio = newS * inverseSqrt(max(vec3f(1e-30), newS2 + vec3f(targetW * targetW)));
      let oldMass = oldRatio.x * oldRatio.y * oldRatio.z;
      let newMass = newRatio.x * newRatio.y * newRatio.z;
      if (newMass > 0.0 && oldMass > 0.0) {
        let oldLogit = params[id.x].position.w;
        let oldAlpha = 1.0 / (1.0 + exp(-oldLogit));
        let newAlpha = clamp(oldAlpha * (oldMass / newMass), 1e-5, 1.0 - 1e-5);
        params[id.x].position.w = clamp(log(newAlpha / (1.0 - newAlpha)), -10.0, 10.0);
      }
      params[id.x].scale = vec4f(nextScale, targetW);
    } else if (newW != oldW) {
      params[id.x].scale.w = newW;
    }
  }
}
`,it=20;async function Kr({device:e,frame:n,params:t,createBuffer:a},i){const l=a({label:"Training camera frusta",size:i.length*it*4,usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),r=new Float32Array(l.getMappedRange());for(let u=0;u<i.length;u++){const{camera:g,width:S,height:b}=i[u],x=it*u;for(let P=0;P<12;P++)r[x+P]=g[P];const O=g[12],w=g[13],C=g[14],v=g[15];r[x+12]=(-.15*S-C)/O,r[x+13]=(-.15*b-v)/w,r[x+14]=(1.15*S-C)/O,r[x+15]=(1.15*b-v)/w,r[x+16]=1/Math.max(O,w)}l.unmap();const s="3D Gaussian camera filter",d=[{binding:0,buffer:l,type:"read-only-storage"},{binding:1,buffer:t,type:"storage"},{binding:2,buffer:n,type:"uniform",dynamic:!0,size:Oe}],o=e.createShaderModule({label:s,code:`${He}
${Jr}`}),c=await Un(e,o,"smoothGaussians",d,n,{sigmaScale:Math.sqrt(.02)},s),f=(u,g,S)=>{c(u,S),Je(u,g)},p=((u,g)=>{const S=u.beginComputePass({label:s});f(S,g),S.end()});return p.dispatchInPass=f,p}async function Qr(e,n,t,a,i=!1,l,r){if(t.throwIfAborted(),e.length<=4096*6||typeof Worker>"u")return ur(e,n,a,l,r);const s=new Worker(new URL("/v0.28.3/assets/seed.worker-B4xR73JP.js",import.meta.url),{type:"module",name:"gaussian-seeds"});try{const{promise:d,resolve:o,reject:c}=Promise.withResolvers();s.onmessage=({data:p})=>o(p),s.onerror=p=>c(new Error(p.message||"Could not initialize Gaussians.")),s.onmessageerror=()=>c(new Error("Could not receive Gaussian seeds."));const f=[];return i&&(e.buffer instanceof ArrayBuffer&&e.byteOffset===0&&e.byteLength===e.buffer.byteLength&&f.push(e.buffer),a?.buffer instanceof ArrayBuffer&&a.byteOffset===0&&a.byteLength===a.buffer.byteLength&&f.push(a.buffer)),s.postMessage({seeds:e,extent:n,stereoRadii:a,sceneCenter:l,shellCount:r},f),await Pe(d,t)}finally{s.terminate()}}const rn=1/rr;function je(e,n){const t=n-e;return Math.max(0,t)+.5*Math.log1p(Math.exp(-2*Math.abs(t)))}function ea(e="interleaved",n=Wn){const t=ht(n),a=e==="planar",i=Ce+gn(n),l=a&&n===0?Ce:i,r=[];let s,d=0;function o(c,f){const p=c.length/l;if(!p||!Number.isInteger(p))throw new Error("Expected complete, non-empty Gaussian records.");const u=p*t.stride;if((!s||s.byteLength<u)&&(s=new ArrayBuffer(u)),Yt){const S=new Float32Array(s,0,u/4);return na(c,S,p,a,n,f),d+=p,new Uint8Array(s,0,u)}const g=new DataView(s,0,u);return ta(c,g,p,a,n,f),d+=p,g}return{append(c){r.push(new Blob([o(c)]))},encodeChunk(c,f=!1){const p=f?[1/0,1/0,1/0,-1/0,-1/0,-1/0]:void 0;return{blob:new Blob([o(c,p)]),bounds:p}},finish(c){const f=o(c);return new File([t.header(d),...r,f],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}}}function na(e,n,t,a,i,l){const r=gn(i),s=Ce+r,d=a?Ce:s,o=a?r:s,c=a?t*Ce:Ce,u=14+((i+1)**2-1)*3;let g=1/0,S=1/0,b=1/0,x=-1/0,O=-1/0,w=-1/0,C=0;for(let v=0;v<t;v++,C+=u){const P=v*d,h=c+v*o,G=e[P],_=e[P+1],R=e[P+2];G<g&&(g=G),G>x&&(x=G),_<S&&(S=_),_>O&&(O=_),R<b&&(b=R),R>w&&(w=R),n[C]=G,n[C+1]=_,n[C+2]=R,n[C+3]=(e[P+12]-.5)*rn,n[C+4]=(e[P+13]-.5)*rn,n[C+5]=(e[P+14]-.5)*rn;let y=C+6;if(i===3)for(let k=0;k<3;k++)for(let z=0;z<15;z++)n[y++]=e[h+z*3+k];else i===2?(n[y]=e[h],n[y+1]=e[h+3],n[y+2]=e[h+6],n[y+3]=e[h+9],n[y+4]=e[h+12],n[y+5]=e[h+15],n[y+6]=e[h+18],n[y+7]=e[h+21],n[y+8]=e[h+1],n[y+9]=e[h+4],n[y+10]=e[h+7],n[y+11]=e[h+10],n[y+12]=e[h+13],n[y+13]=e[h+16],n[y+14]=e[h+19],n[y+15]=e[h+22],n[y+16]=e[h+2],n[y+17]=e[h+5],n[y+18]=e[h+8],n[y+19]=e[h+11],n[y+20]=e[h+14],n[y+21]=e[h+17],n[y+22]=e[h+20],n[y+23]=e[h+23],y+=24):i===1&&(n[y]=e[h],n[y+1]=e[h+3],n[y+2]=e[h+6],n[y+3]=e[h+1],n[y+4]=e[h+4],n[y+5]=e[h+7],n[y+6]=e[h+2],n[y+7]=e[h+5],n[y+8]=e[h+8],y+=9);const L=e[P+3],j=e[P+7],Z=e[P+4],V=e[P+5],X=e[P+6];if(j===0)n[y]=L,n[y+1]=Z,n[y+2]=V,n[y+3]=X;else{if(!Number.isFinite(j)||!Number.isFinite(L))throw new Error("Non-finite trained Gaussian attribute.");if(j<0)throw new Error("Invalid Gaussian mip filter.");const k=Math.log(j),z=je(Z,k),D=je(V,k),H=je(X,k),ne=Math.min(L,0)-Math.log1p(Math.exp(-Math.abs(L)))-(z+D+H);n[y]=ne===0?L:ne-Math.log(-Math.expm1(ne)),n[y+1]=Z+z,n[y+2]=V+D,n[y+3]=X+H}const ee=e[P+8],q=e[P+9],$=e[P+10],B=e[P+11];if(!(ee||q||$||B))throw new Error("Invalid zero Gaussian quaternion.");n[y+4]=ee,n[y+5]=q,n[y+6]=$,n[y+7]=B;let m=0;for(let k=0;k<u;k++)m+=n[C+k];if(!Number.isFinite(m))throw new Error("Non-finite trained Gaussian attribute.")}l&&(l[0]=g,l[1]=S,l[2]=b,l[3]=x,l[4]=O,l[5]=w)}function ta(e,n,t,a,i,l){const r=gn(i),s=Ce+r,d=a?Ce:s,o=a?r:s,c=a?t*Ce:Ce,f=(i+1)**2-1;let p=1/0,u=1/0,g=1/0,S=-1/0,b=-1/0,x=-1/0,O=0;function w(C){if(!Number.isFinite(Math.fround(C)))throw new Error("Non-finite trained Gaussian attribute.");n.setFloat32(O,C,!0),O+=4}for(let C=0;C<t;C++){const v=C*d,P=c+C*o,h=e[v],G=e[v+1],_=e[v+2];h<p&&(p=h),h>S&&(S=h),G<u&&(u=G),G>b&&(b=G),_<g&&(g=_),_>x&&(x=_),w(h),w(G),w(_);for(let V=0;V<3;V++)w((e[v+12+V]-.5)*rn);if(f>0)for(let V=0;V<3;V++)for(let X=0;X<f;X++)w(e[P+X*3+V]);const R=e[v+3],y=e[v+7],L=e[v+4],j=e[v+5],Z=e[v+6];if(y===0)w(R),w(L),w(j),w(Z);else{if(!Number.isFinite(y)||!Number.isFinite(R))throw new Error("Non-finite trained Gaussian attribute.");if(y<0)throw new Error("Invalid Gaussian mip filter.");const V=Math.log(y),X=je(L,V),ee=je(j,V),q=je(Z,V),$=Math.min(R,0)-Math.log1p(Math.exp(-Math.abs(R)))-(X+ee+q);w($===0?R:$-Math.log(-Math.expm1($))),w(L+X),w(j+ee),w(Z+q)}if(!(e[v+8]||e[v+9]||e[v+10]||e[v+11]))throw new Error("Invalid zero Gaussian quaternion.");w(e[v+8]),w(e[v+9]),w(e[v+10]),w(e[v+11])}l&&(l[0]=p,l[1]=u,l[2]=g,l[3]=S,l[4]=b,l[5]=x)}function ra(e,n){const t=globalThis.navigator?.hardwareConcurrency,a=Number.isFinite(t)&&t>0?Math.floor(t):1;return Math.min(e,n?2:6,Math.max(1,a-1))}function aa({device:e,params:n,bands:t},a,i,l,r=Wn){const s=r>0,d=Ve(r),o=s?Dn(r):Me,c=e.createCommandEncoder({label:"Read Gaussian parameter planes"}),f=l*Me;return c.copyBufferToBuffer(n,i*Me,a,0,f),s&&c.copyBufferToBuffer(t,i*d,a,f,l*d),e.queue.submit([c.finish()]),a.mapAsync(GPUMapMode.READ,0,l*o)}async function ia(e,n,t,a,i=Wn){t.throwIfAborted();const l=i>0,r=Ve(i);if(!Number.isInteger(n)||n<1||n*Me>e.params.size||l&&n*r>e.bands.size)throw new Error("Invalid Gaussian count for PLY export.");const s=Le(),d=l?Dn(i):Me,o=(s?4:16)*1024*1024,c=Math.max(1,Math.floor(o/d)),f=Math.ceil(n/c),p=typeof Worker<"u",u=p?ra(f,s):0,g=Math.min(n,c)*d,S=f>1?2:1,b=Array.from({length:S},(B,m)=>e.device.createBuffer({label:`Gaussian PLY readback ${m}`,size:g,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));async function x(B,m){const k=Math.min(c,n-m);return await aa(e,b[B],m,k,i),k}const O=[],w=new Array(f),C=[],v=[],P=new Set;let h=1/0,G=1/0,_=1/0,R=-1/0,y=-1/0,L=-1/0,j,Z,V=!1;const X=!!a;function ee(){j?.resolve(),j=void 0}function q(B){V||(V=!0,Z=B),ee()}function $(B,m,k,z){const D=new Float32Array(k,0,z/4),{promise:H,resolve:ne,reject:ae}=Promise.withResolvers();B.onmessage=({data:Y})=>ne(Y),B.onerror=Y=>{Y.preventDefault(),ae(new Error(Y.message||"Could not encode Gaussian PLY."))},B.onmessageerror=()=>ae(new Error("Could not receive Gaussian PLY.")),B.postMessage({index:m,params:D,computeBounds:X,shDegree:i},[k]);const N=H.then(Y=>{w[Y.index]=Y.blob,Y.bounds&&(Y.bounds[0]<h&&(h=Y.bounds[0]),Y.bounds[1]<G&&(G=Y.bounds[1]),Y.bounds[2]<_&&(_=Y.bounds[2]),Y.bounds[3]>R&&(R=Y.bounds[3]),Y.bounds[4]>y&&(y=Y.bounds[4]),Y.bounds[5]>L&&(L=Y.bounds[5])),C.push(Y.buffer),v.push(B),ee()},Y=>{q(Y)}).finally(()=>{P.delete(N)});P.add(N)}try{const B=p?void 0:ea("planar",i);for(let D=0;D<u;D++){const H=new Worker(new URL("/v0.28.3/assets/plyExport.worker-BVo3RiJy.js",import.meta.url),{type:"module",name:"gaussian-ply"});O.push(H),v.push(H)}let m=x(0,0);m.catch(()=>{});let k=0;for(let D=0;D<f;D++){const H=D%S,ne=await Pe(m,t);if(t.throwIfAborted(),V)throw Z;const ae=ne*d;if(k+=ne,k<n&&(m=x((D+1)%S,k),m.catch(()=>{})),B){const Q=new Float32Array(b[H].getMappedRange(0,ae)),{blob:J,bounds:re}=B.encodeChunk(Q,X);b[H].unmap(),w[D]=J,re&&(re[0]<h&&(h=re[0]),re[1]<G&&(G=re[1]),re[2]<_&&(_=re[2]),re[3]>R&&(R=re[3]),re[4]>y&&(y=re[4]),re[5]>L&&(L=re[5]));continue}const N=C.pop()??new ArrayBuffer(g),Y=new Float32Array(N,0,ae/4),A=new Float32Array(b[H].getMappedRange(0,ae));for(Y.set(A),b[H].unmap();!v.length&&!V;)await Pe((j??=Promise.withResolvers()).promise,t),t.throwIfAborted();if(V)throw Z;$(v.pop(),D,N,ae)}if(P.size&&(await Pe(Promise.all(P),t),t.throwIfAborted()),V)throw Z;if(a&&Number.isFinite(h)){const D=[h,G,_],H=[R,y,L],ne=[(h+R)*.5,(G+y)*.5,(_+L)*.5],ae=Math.max(R-h,y-G,L-_);a({min:D,max:H,center:ne,size:ae})}const z=ht(i);return new File([z.header(n),...w],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}finally{ee();for(const B of O)B.terminate();for(const B of b)B.destroy()}}const st=`// The viewer reads four vec4s per Gaussian, then a separate tightly packed
// array of RGB coefficients for the eight nonconstant degree-two SH bases.
struct ViewerGaussian {
  position: vec4f,
  scale: vec4f,
  rotation: vec4f,
  sh0: vec4f,
}

const SH_C0 = 0.2820947918;
@group(0) @binding(0) var<storage, read> params: array<Gaussian>;
@group(0) @binding(1) var<storage, read> bands: array<Bands>;
@group(0) @binding(2) var<storage, read_write> splats: array<ViewerGaussian>;
@group(0) @binding(3) var<storage, read_write> sh: array<Bands>;
@group(0) @binding(4) var<storage, read_write> sh1: array<f32>;

fn packCore(i: u32) {
  let g = params[i];

  // Bake only the world-space mip filter, as in the final PLY. The viewer
  // applies its own screen-space blur and corresponding opacity correction.
  let s = exp(g.scale.xyz);
  var sigma = s;
  var mass = 1.0;
  if (g.scale.w != 0.0) {
    let wAbs = abs(g.scale.w);
    let s2 = s * s;
    let w2 = wAbs * wAbs;
    let sigma2 = s2 + vec3f(w2);
    let finite = (sigma2 > vec3f(0.0)) & (sigma2 < vec3f(3.4e38)) & (s < vec3f(1e19));
    let invSigma = select(vec3f(0.0), inverseSqrt(sigma2), finite);
    sigma = select(max(s, vec3f(wAbs)), sigma2 * invSigma, finite);
    let ratio = select(
      select(vec3f(0.0), vec3f(1.0), s >= vec3f(wAbs)),
      s * invSigma,
      finite,
    );
    mass = ratio.x * ratio.y * ratio.z;
  }
  let alpha = select(0.0, mass / (1.0 + exp(-g.position.w)), mass == mass);
  let dc = (g.color.xyz - vec3f(0.5)) / SH_C0;
  let qLen = max(1e-8, length(g.rotation));
  splats[i] = ViewerGaussian(vec4f(g.position.xyz, alpha), vec4f(sigma, 0.0),
                            g.rotation / qLen, vec4f(dc, 0.0));
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreview(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
  // Training SH2 bands are already tightly packed in viewer layout (96 B).
  sh[i] = bands[i];
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreviewSh1(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
  // Viewer SH1 layout stores 3 tightly packed RGB triples (9 floats = 36 B) per Gaussian.
  let b0 = bands[i][0];
  let b1 = bands[i][1];
  let b2 = bands[i][2];
  let dst = i * 9u;
  sh1[dst] = b0.x;
  sh1[dst + 1u] = b0.y;
  sh1[dst + 2u] = b0.z;
  sh1[dst + 3u] = b0.w;
  sh1[dst + 4u] = b1.x;
  sh1[dst + 5u] = b1.y;
  sh1[dst + 6u] = b1.z;
  sh1[dst + 7u] = b1.w;
  sh1[dst + 8u] = b2.x;
}

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreviewCore(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
}
`,On=128,sa=`
@group(0) @binding(5) var<storage, read_write> sh3: array<f32>;

@compute @workgroup_size(PREVIEW_GROUP)
fn packPreviewSh3(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= arrayLength(&params)) { return; }
  packCore(i);
  // Viewer SH3 layout stores 15 tightly packed RGB triples (45 floats = 180 B) per Gaussian.
  // Training SH3 bands hold 12 vec4f slots (48 floats) with trailing padding in [11].yzw.
  let dst = i * 45u;
  for (var slot = 0u; slot < 11u; slot++) {
    let v = bands[i][slot];
    let o = dst + slot * 4u;
    sh3[o] = v.x;
    sh3[o + 1u] = v.y;
    sh3[o + 2u] = v.z;
    sh3[o + 3u] = v.w;
  }
  sh3[dst + 44u] = bands[i][11].x;
}
`;function oa({seeds:e,extent:n}){const t=[1/0,1/0,1/0],a=[-1/0,-1/0,-1/0];for(let s=0;s<e.length;s+=6)for(let d=0;d<3;d++){const o=e[s+d];t[d]=Math.min(t[d],o),a[d]=Math.max(a[d],o)}const i=[0,0,0],l=n*.1;let r=0;for(let s=0;s<3;s++)i[s]=(t[s]+a[s])*.5,t[s]-=l,a[s]+=l,r=Math.max(r,a[s]-t[s]);return{min:t,max:a,center:i,size:r}}async function la(e,n=2){const t="Gaussian training preview",a=e.createShaderModule({label:t,code:`${cn(2)}
const PREVIEW_GROUP = ${On}u;
${st}`}),i=n===3?e.createShaderModule({label:`${t} (SH3)`,code:`${cn(3)}
const PREVIEW_GROUP = ${On}u;
${st}
${sa}`}):void 0,[l,r,s,d]=await Promise.all([e.createComputePipelineAsync({label:t,layout:"auto",compute:{module:a,entryPoint:"packPreview"}}),e.createComputePipelineAsync({label:`${t} (SH1)`,layout:"auto",compute:{module:a,entryPoint:"packPreviewSh1"}}),e.createComputePipelineAsync({label:`${t} (core)`,layout:"auto",compute:{module:a,entryPoint:"packPreviewCore"}}),i?e.createComputePipelineAsync({label:`${t} (SH3)`,layout:"auto",compute:{module:i,entryPoint:"packPreviewSh3"}}):Promise.resolve(void 0)]);return{full:l,sh1:r,core:s,...d?{sh3:d}:{}}}async function ca(e,n,t,a){const{device:i,params:l,bands:r}=e;t.throwIfAborted();const s=e.shDegree,d=Zt({count:e.capacity,shDegree:s});$t(i,d);const o="Gaussian training preview",c=await la(i,s);t.throwIfAborted();const f=`training:${crypto.randomUUID()}`,p=i.createBuffer({label:"Preview Gaussians",size:d.gaussianBufferBytes,usage:GPUBufferUsage.STORAGE});let u;try{u=i.createBuffer({label:s===0?"Preview SH (unused)":s===1?"Preview SH1":s===3?"Preview SH3":"Preview SH2",size:Math.max(16,d.shBufferBytes),usage:GPUBufferUsage.STORAGE})}catch(w){throw p.destroy(),w}const g=new Jt({sceneId:f,device:i,shDegree:s,bounds:n,gaussianBuffer:p,shBuffer:u},t);let S,b,x;function O(w,C,v=s>=1){t.throwIfAborted();const P=s>=1&&v,h=P&&s===1,G=P&&s===3;g.scene?.count!==w&&(S=void 0,b=void 0,x=void 0);const _=P?G?c.sh3:h?c.sh1:c.full:c.core;let R=P?h?b:S:x;R||(R=i.createBindGroup({label:o,layout:_.getBindGroupLayout(0),entries:P?[{binding:0,resource:{buffer:l,size:w*Me}},{binding:1,resource:{buffer:r,size:w*Ve(s)}},{binding:2,resource:{buffer:p}},{binding:G?5:h?4:3,resource:{buffer:u}}]:[{binding:0,resource:{buffer:l,size:w*Me}},{binding:2,resource:{buffer:p}}]}),h?b=R:P?S=R:x=R);const y=i.createCommandEncoder({label:o}),L=y.beginComputePass({label:o});L.setPipeline(_),L.setBindGroup(0,R),L.dispatchWorkgroups(Math.ceil(w/On)),L.end(),i.queue.submit([y.finish()]),g.publish(w,C)}return{pack:O,retain:(w,C)=>g.retain(w,void 0,C),dispose:g.dispose}}const At=`struct History {
  absGradient: f32,
  views: u32,
  blend: f32,
  updates: u32, // last materialized global Adam step; zero for fresh moments
  total: u32,
  high: u32,
  low: u32,
  etaX: f32,
  etaY: f32,
  etaZ: f32,
}

// Same 16 words as raster's atomic Gradient. Only raster needs atomics;
// projection and Adam can clear and load the record in aligned vectors.
struct PackedGradient {
  centerConic: vec4i, // center.xy, conic.xy
  conicRgb: vec4i,    // conic.z, rgb
  peakStats: vec4i,   // peak, abs(center.xy), blend
  carries: vec4i,     // one signed carry triple per three low words
}

@group(0) @binding(0) var<uniform> frame: Frame;

const INV_FIXED = 1.0 / 16384.0;

fn gradientScale() -> f32 {
  return INV_FIXED / f32(frame.width * frame.height);
}

// Bias all three base-1024 digits together before separating them: a
// negative carry can borrow from its neighbor in the stored sum.
fn unpackTriple(low: vec3i, high: i32) -> vec3f {
  let biased = high + 512 * (1 + 1024 + 1024 * 1024);
  let carry = ((vec3i(biased) >> vec3u(0u, 10u, 20u)) & vec3i(1023)) - vec3i(512);
  return vec3f(low) + vec3f(carry) * 4294967296.0;
}

// AbsGS sums unsigned x and y derivatives separately, then takes the
// norm in normalized screen coordinates, not in pixels.
fn screenNorm(sums: vec2f) -> f32 {
  let screen = vec2f(f32(frame.width), f32(frame.height));
  return length(sums * screen) * (0.5 * gradientScale());
}

fn absScreenGradient(i: u32) -> f32 {
  let stats = unpackTriple(derivatives[i].peakStats.yzw, derivatives[i].carries.w);
  return screenNorm(stats.xy);
}

// The columns are the three principal axes in world space. q is unit wxyz.
fn axes(q: vec4f) -> mat3x3f {
  let xx = 2.0 * q.y * q.yzw;
  let yy = 2.0 * q.z * q.zw;
  let zz = 2.0 * q.w * q.w;
  let w = 2.0 * q.x * q.yzw;
  return mat3x3f(
    vec3f(1.0 - yy.x - zz, xx.y + w.z, xx.z - w.y),
    vec3f(xx.y - w.z, 1.0 - xx.x - zz, yy.y + w.x),
    vec3f(xx.z + w.y, yy.y - w.x, 1.0 - xx.x - yy.x),
  );
}

struct Jacobian {
  u: vec3f,
  v: vec3f,
}

fn jacobian(ray: vec2f, invZ: f32) -> Jacobian {
  let f = frame.intrinsics.xy * invZ;
  return Jacobian(f.x * (frame.row0.xyz - ray.x * frame.row2.xyz),
                  f.y * (frame.row1.xyz - ray.y * frame.row2.xyz));
}
`,ua=`// Each u32 stores the high halves of two floats: first moment in bits
// 31..16, second in 15..0. Arithmetic, parameters and gradients stay f32.
struct Moments {
  position: vec4u,
  scale: vec4u,
  rotation: vec4u,
  color: vec4u,
}

// Tightly packed BF16 moments matching Bands (96 B for SH2, 192 B for SH3).
alias BandMoments = array<vec4u, SH_SLOTS>;

struct AdamRates {
  position: f32,
  scale: f32,
  rotation: f32,
  opacity: f32,
  color: f32,
  rest: f32,
  epsilon: f32,
  @size(16) bounds: vec2f,
}

struct Coast {
  decayM: f32,
  decayV: f32,
  floorFactor: f32,
  meanStep: f32,
  @align(16) rates: AdamRates,
}

const MAX_COAST_GAP = 24u;

struct CoastTable {
  entries: array<Coast, 24>,
}

@group(0) @binding(1) var<storage, read_write> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read_write> projected: array<Projected>;
@group(0) @binding(3) var<storage, read_write> derivatives: array<PackedGradient>;
@group(0) @binding(4) var<storage, read_write> moments: array<Moments>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(13) var<storage, read_write> bands: array<Bands>;
@group(0) @binding(14) var<storage, read_write> bandMoments: array<BandMoments>;
@group(0) @binding(15) var<storage, read_write> coastTable: array<Coast, 24>;
@group(0) @binding(16) var<storage, read_write> activeIds: array<u32>;
@group(0) @binding(17) var<storage, read_write> activeDispatch: array<atomic<u32>>;
@group(0) @binding(18) var<uniform> coastTableRead: CoastTable;

const SH_C0 = 0.2820947918;
const SH_C1 = 0.4886025119;
const SH_XY = 1.0925484306;
const SH_ZZ = 0.3153915653;
const MIN_SCALE = 1e-6;
const MAX_SCALE = 16.0;
const PIXEL_VARIANCE = 0.3;

fn opacity(logit: f32) -> f32 {
  return 1.0 / (1.0 + exp(-logit));
}

fn cameraToPoint(point: vec3f) -> vec3f {
  // COLMAP's camera origin in world coordinates is -R^T t.
  return point + (frame.row0.xyz * frame.row0.w + frame.row1.xyz * frame.row1.w
    + frame.row2.xyz * frame.row2.w);
}

struct Appearance {
  rgb: vec3f,
  invDistance: f32,
  direction: vec3f,
  band1: vec3f,
  band2: vec4f,
  last: f32,
}

// Real SH in viewer order. Only the DC term is stored as RGB rather
// than as a coefficient. Leave inactive bands entirely out of the pass.
// Takes a pre-loaded local Bands copy so updateGaussians loads bands[i] once.
fn appearance(i: u32, sh: Bands) -> Appearance {
  var a: Appearance;
  a.rgb = gaussians[i].color.xyz;
  if (frame.maxShDegree < 1u || frame.step < frame.sh1Start) { return a; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  a.invDistance = inverseSqrt(dot(ray, ray));
  let n = ray * a.invDistance;
  a.direction = n;
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  a.band1 = b;
  let b0 = sh[0];
  let b1 = sh[1];
  let b2 = sh[2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  a.rgb += b.x * sh1 + b.y * sh2 + b.z * sh3;
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) { return a; }

  let b3 = sh[3];
  let b4 = sh[4];
  let b5 = sh[5];
  let sh4 = b2.yzw;
  let sh5 = b3.xyz;
  let sh6 = vec3f(b3.w, b4.xy);
  let sh7 = vec3f(b4.zw, b5.x);
  let sh8 = b5.yzw;
  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  a.band2 = c;
  a.last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  a.rgb += c.x * sh4 + c.y * sh5 + c.z * sh6 + c.w * sh7 + a.last * sh8;
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    a.rgb += addSh3ColorLoaded(n, sh);
  }
  return a;
}

// Lightweight color-only SH evaluation for projectGaussians (avoids initializing Appearance).
fn evalColor(i: u32) -> vec3f {
  var rgb = gaussians[i].color.xyz;
  if (frame.maxShDegree < 1u || frame.step < frame.sh1Start) { return rgb; }

  let ray = cameraToPoint(gaussians[i].position.xyz);
  let n = ray * inverseSqrt(dot(ray, ray));
  let b = SH_C1 * vec3f(-n.y, n.z, -n.x);
  let b0 = bands[i][0];
  let b1 = bands[i][1];
  let b2 = bands[i][2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  rgb += b.x * sh1 + b.y * sh2 + b.z * sh3;
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) { return rgb; }

  let b3 = bands[i][3];
  let b4 = bands[i][4];
  let b5 = bands[i][5];
  let sh4 = b2.yzw;
  let sh5 = b3.xyz;
  let sh6 = vec3f(b3.w, b4.xy);
  let sh7 = vec3f(b4.zw, b5.x);
  let sh8 = b5.yzw;
  let c = vec4f(SH_XY * n.x * n.y, -SH_XY * n.y * n.z,
                SH_ZZ * (3.0 * n.z * n.z - 1.0), -SH_XY * n.x * n.z);
  let last = (0.5 * SH_XY) * (n.x * n.x - n.y * n.y);
  rgb += c.x * sh4 + c.y * sh5 + c.z * sh6 + c.w * sh7 + last * sh8;
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    rgb += addSh3Color(n, i);
  }
  return rgb;
}

// The same coefficients also move the mean through the normalized ray.
fn viewGradient(sh: Bands, a: Appearance, dc: vec3f) -> vec3f {
  let n = a.direction;
  let b0 = sh[0];
  let b1 = sh[1];
  let b2 = sh[2];
  let sh1 = b0.xyz;
  let sh2 = vec3f(b0.w, b1.xy);
  let sh3 = vec3f(b1.zw, b2.x);
  var dn = SH_C1 * vec3f(-dot(dc, sh3), -dot(dc, sh1), dot(dc, sh2));
  if (frame.maxShDegree >= 2u && frame.step >= frame.sh2Start) {
    let b3 = sh[3];
    let b4 = sh[4];
    let b5 = sh[5];
    let xy = dot(dc, b2.yzw);
    let yz = dot(dc, b3.xyz);
    let zz = dot(dc, vec3f(b3.w, b4.xy));
    let xz = dot(dc, vec3f(b4.zw, b5.x));
    let diff = dot(dc, b5.yzw);
    dn += vec3f(SH_XY * (xy * n.y - xz * n.z + diff * n.x),
                SH_XY * (xy * n.x - yz * n.z - diff * n.y),
                6.0 * SH_ZZ * zz * n.z - SH_XY * (yz * n.y + xz * n.x));
    if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
      dn += addSh3ViewGrad(n, sh, dc);
    }
  }
  return (dn - n * dot(n, dn)) * a.invDistance;
}

struct Footprint {
  sigma: vec3f,
  ratio: vec3f,
  mip: vec3f,
  u: vec3f,
  v: vec3f,
  area: vec3f,
  det: f32,
  covariance: vec3f,
  blurredDet: f32,
}

// scale.w is the fixed world-space Mip filter for this optimization window.
// U = J R diag(sigma) has just two rows. det(U U^T) = |u × v|² avoids
// subtracting nearly equal products for large, thin ellipses.
fn footprint(j: Jacobian, r: mat3x3f, scale: vec4f) -> Footprint {
  let s = exp(scale.xyz);
  let sigma2 = s * s + scale.w * scale.w;
  let invSigma = select(vec3f(0.0), inverseSqrt(sigma2), sigma2 > vec3f(0.0));
  let sigma = sigma2 * invSigma;
  let ratio = s * invSigma;
  let mip = scale.w * invSigma;
  let u = (j.u * r) * sigma;
  let v = (j.v * r) * sigma;
  let area = cross(u, v);
  let det = dot(area, area);
  let raw = vec3f(dot(u, u), dot(u, v), dot(v, v));
  let cov = raw + vec3f(PIXEL_VARIANCE, 0.0, PIXEL_VARIANCE);
  let blurredDet = det + PIXEL_VARIANCE * (raw.x + raw.z + PIXEL_VARIANCE);
  return Footprint(sigma, ratio, mip, u, v, area, det, cov, blurredDet);
}

var<workgroup> wgActiveCount: atomic<u32>;
var<workgroup> wgActiveBase: u32;

@compute @workgroup_size(PROJECTION_GROUP)
fn projectGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let i = id.x;
  let inBounds = i < frame.count;
  var visible = false;
  if (inBounds) {
    let p = gaussians[i].position;
    let point = vec4f(p.xyz, 1.0);
    let z = dot(frame.row2, point);
    // Scale-invariant near plane matching viewer/eval, and 1.25 NDC cull margin.
    let near = max(1e-4, 0.005 * frame.extent);
    if (z >= near) {
      let invZ = 1.0 / z;
      let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
      let center = frame.intrinsics.xy * ray + frame.intrinsics.zw;
      let size = vec2f(f32(frame.width), f32(frame.height));
      if (all(abs(center - 0.5 * size) <= 1.25 * size) && p.w >= -5.5373343) {
        let centerRay = (0.5 * size - frame.intrinsics.zw) / frame.intrinsics.xy;
        let lim = 0.65 * size / abs(frame.intrinsics.xy);
        let clampedRay = clamp(ray, centerRay - lim, centerRay + lim);
        let scale = gaussians[i].scale;
        // Conservative pre-axes(q) bounding-sphere screen cull for off-screen centers.
        let outside = any(center < vec2f(0.5)) || any(center > size - vec2f(0.5));
        var passSphere = true;
        if (outside) {
          let maxS = exp(max(scale.x, max(scale.y, scale.z)));
          let maxSigma = maxS + abs(scale.w);
          let k = sqrt(max(0.0, 2.0 * log(255.0 * opacity(p.w))));
          let jBound = abs(frame.intrinsics.xy) * invZ * (vec2f(1.0) + abs(clampedRay)) * 1.01;
          let boundR = k * (jBound * maxSigma + vec2f(0.55)) + vec2f(0.02);
          passSphere = !any(center + boundR < vec2f(0.5)) && !any(center - boundR > size - vec2f(0.5));
        }
        if (passSphere) {
          let j = jacobian(clampedRay, invZ);
          let qLen = max(1e-8, length(gaussians[i].rotation));
          let r = axes(gaussians[i].rotation / qLen);
          let shape = footprint(j, r, scale);
          let cov = shape.covariance;
          // Preserve integrated mass under both filters. Export bakes the world
          // filter into scale and opacity; the viewer applies the pixel filter.
          let mass = shape.ratio.x * shape.ratio.y * shape.ratio.z;
          let invSqrtDet = inverseSqrt(shape.blurredDet);
          let alpha = opacity(p.w) * mass * (sqrt(shape.det) * invSqrtDet);
          if (alpha > 1.0 / 255.0) {
            // Exact coordinate extrema of the alpha >= 1/255 ellipse, with a small
            // outward rounding margin for covariance inversion in single precision.
            let radius = sqrt((2.0 * log(255.0 * alpha)) * cov.xz) + vec2f(0.01);
            if (!any(center + radius < vec2f(0.5)) && !any(center - radius > size - vec2f(0.5))) {
              // Only accepted splats can reach raster. Clear even fresh children here:
              // the last growth pass may have used these same bytes for vacancies.
              derivatives[i] = PackedGradient();
              // Store the subtraction-free lower-triangular Cholesky factor L of Q = L L^T.
              // Both cov.z and blurredDet are strictly positive (>= PIXEL_VARIANCE and its square).
              let invSqrtZ = inverseSqrt(cov.z);
              let lower = vec3f((cov.z * invSqrtZ) * invSqrtDet, (-cov.y * invSqrtZ) * invSqrtDet, invSqrtZ);
              let rgb = clamp(evalColor(i), vec3f(0.0), vec3f(1.0));
              projected[i] = Projected(vec4f(center, z, radius.x), vec4f(lower, radius.y), vec4f(rgb, alpha));
              visible = true;
            }
          }
        }
      }
    }
    if (!visible) {
      projected[i].center.z = 0.0;
    }
  }
  // WebGPU zero-initializes wgActiveCount at workgroup start; no clear barrier needed.
  var localIdx = 0u;
  if (visible) { localIdx = atomicAdd(&wgActiveCount, 1u); }
  workgroupBarrier();
  if (lane == 0u) {
    let n = atomicLoad(&wgActiveCount);
    wgActiveBase = select(0u, atomicAdd(&activeDispatch[3], n), n > 0u);
  }
  let base = workgroupUniformLoad(&wgActiveBase);
  if (visible && base + localIdx < frame.capacity) {
    activeIds[base + localIdx] = i;
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn finalizeActiveDispatch(@builtin(local_invocation_index) lane: u32) {
  let activeCount = min(frame.capacity, atomicLoad(&activeDispatch[3]));
  let wgX = (activeCount + PROJECTION_GROUP - 1u) / PROJECTION_GROUP;
  let paddedCount = wgX * PROJECTION_GROUP;
  if (lane == 0u) {
    atomicStore(&activeDispatch[0], wgX);
    atomicStore(&activeDispatch[1], 1u);
    atomicStore(&activeDispatch[2], 1u);
  }
  let tailIdx = activeCount + lane;
  if (tailIdx < paddedCount) {
    activeIds[tailIdx] = 0xffffffffu;
  }
}

struct GeometryGradient {
  position: vec3f,
  scale: vec3f,
  rotation: vec4f,
}

fn geometryGradient(g: Gaussian, p: Projected, dCenter: vec2f, dConic: vec3f,
                    dLogPeak: f32) -> GeometryGradient {
  let invZ = 1.0 / p.center.z;
  let point = vec4f(g.position.xyz, 1.0);
  let ray = vec2f(dot(frame.row0, point), dot(frame.row1, point)) * invZ;
  let size = vec2f(f32(frame.width), f32(frame.height));
  let centerRay = (0.5 * size - frame.intrinsics.zw) / frame.intrinsics.xy;
  let lim = 0.65 * size / abs(frame.intrinsics.xy);
  let clampedRay = clamp(ray, centerRay - lim, centerRay + lim);
  let jCenter = jacobian(ray, invZ);
  let j = jacobian(clampedRay, invZ);
  let qLen2 = dot(g.rotation, g.rotation);
  let invNorm = select(1.0, inverseSqrt(qLen2), qLen2 > 1e-24);
  let q = select(vec4f(1.0, 0.0, 0.0, 0.0), g.rotation * invNorm, qLen2 > 1e-24);
  let r = axes(q);
  let shape = footprint(j, r, g.scale);

  // Raster accumulates conic seeds in whitened coordinates, w = L^T d
  // for Q = L L^T. Thus the inverse-covariance adjoint gives -L H L^T
  // on covariance. Apply -2 L H L^T U; H.xy is half the packed xy seed.
  let l = p.conic.xyz;
  let crossVA = cross(shape.v, shape.area);
  let x = (crossVA + PIXEL_VARIANCE * shape.u) * (l.z * inverseSqrt(shape.blurredDet));
  let y = l.z * shape.v;
  let dx = -2.0 * dConic.x * x - dConic.y * y;
  let dy = -dConic.y * x - 2.0 * dConic.z * y;
  var du = l.x * dx;
  var dv = l.y * dx + l.z * dy;

  // d log(sqrt(det / blurredDet)) through the two rows. The cutoff on
  // compensated peak opacity guarantees det > 0 for any raster seed.
  let invBdet = 1.0 / shape.blurredDet;
  let weight = dLogPeak * PIXEL_VARIANCE * invBdet;
  let coeff = (shape.covariance.x + shape.covariance.z - PIXEL_VARIANCE) / shape.det;
  let wCoeff = weight * coeff;
  du += wCoeff * crossVA - weight * shape.u;
  dv += wCoeff * cross(shape.area, shape.u) - weight * shape.v;

  let r2 = shape.u * shape.u + shape.v * shape.v;
  let a2 = shape.area * shape.area;
  let dLogSigma = (x * dx + y * dy)
    + weight * (vec3f(r2.y + r2.z, r2.x + r2.z, r2.x + r2.y) + vec3f(PIXEL_VARIANCE))
    - wCoeff * a2;
  // d log(sigma)/d log(s) = (s/sigma)². The other term differentiates
  // the 3D peak correction prod(s/sigma); the filter itself is fixed.
  let mip = shape.mip;
  let dLogScale = shape.ratio * shape.ratio * dLogSigma + mip * mip * dLogPeak;
  let dJu = r * (shape.sigma * du);
  let dJv = r * (shape.sigma * dv);

  // Each perspective row has Hessian -(J_i^T R_z + R_z^T J_i) / z.
  // Sum dJ_i·J_i = sum dLogSigma, before differentiating the 3D filter.
  let rz = frame.row2.xyz;
  let dPosition = jCenter.u * dCenter.x + jCenter.v * dCenter.y
    - j.u * select(0.0, dot(dJu, rz) * invZ, abs(ray.x - centerRay.x) <= lim.x)
    - j.v * select(0.0, dot(dJv, rz) * invZ, abs(ray.y - centerRay.y) <= lim.y)
    - rz * (dot(dLogSigma, vec3f(1.0)) * invZ);

  // For a world-space infinitesimal rotation ω, δR = [ω]x R. Convert its
  // torque to the tangent of the normalized scalar-first quaternion.
  let torque = cross(dJu, j.u) + cross(dJv, j.v);
  let dRotation = (2.0 * invNorm) * vec4f(-dot(torque, q.yzw), q.x * torque + cross(torque, q.yzw));
  return GeometryGradient(dPosition, dLogScale, dRotation);
}

struct AdamStep {
  value: vec4f,
  packed: vec4u,
}

// BF16 keeps f32's exponent range for both moments. Round stochastically:
// nearest rounding alone would lose the 0.001 decay of the second moment.
fn packMoments(m: vec4f, v: vec4f, seed: u32) -> vec4u {
  var bits = vec4u(seed) + vec4u(0u, 1u, 2u, 3u);
  bits = (bits ^ (bits >> vec4u(16u))) * 0x9e3779b9u;
  bits = (bits ^ (bits >> vec4u(16u))) * 0x85ebca6bu;
  bits ^= bits >> vec4u(16u);
  let mc = clamp(m, vec4f(-3.3895313e38), vec4f(3.3895313e38));
  let vc = clamp(v, vec4f(0.0), vec4f(3.3895313e38));
  let first = bitcast<vec4u>(mc) + (bits & vec4u(0xffffu));
  let second = bitcast<vec4u>(vc) + (bits >> vec4u(16u));
  return (first & vec4u(0xffff0000u)) | (second >> vec4u(16u));
}

// Exponential decay uses zero-based progress. Bias correction and the
// cosine ramp use the global one-based clock, never a splat's hit count.
fn adamRates(t: f32, weight: f32) -> AdamRates {
  let progress = (t - 1.0) / f32(frame.steps);
  let ramp = shortRamp(u32(round(t)), frame.steps);
  let root = sqrt(1.0 - pow(0.999, t));
  let bias = weight * frame.lrScale * root / (1.0 - pow(0.9, t));
  var resetDamp = 1.0;
  if (frame.resetEvery > 0u) {
    let stepU = u32(max(1.0, round(t)));
    let lastReset = (stepU / frame.resetEvery) * frame.resetEvery;
    if (lastReset > frame.densifyFrom && lastReset <= frame.densifyTo
        && lastReset < frame.steps && stepU > lastReset) {
      let since = t - f32(lastReset);
      if (since < f32(DENSIFY_EVERY)) {
        let u = clamp(since / f32(DENSIFY_EVERY), 0.0, 1.0);
        resetDamp = 0.25 + 0.75 * (0.5 - 0.5 * cos(3.14159265359 * u));
      }
    }
  }
  let shapePolish = bias * inverseSqrt(max(1.0, frame.lrScale)) * pow(0.55, ramp) * resetDamp;
  let posLr = 0.00032 * frame.extent * pow(0.02, progress) * bias * resetDamp;
  let colorDc = bias * pow(0.45, progress) * pow(0.6, ramp);
  return AdamRates(
    posLr,
    0.012 * pow(0.35, progress) * shapePolish,
    0.006 * pow(0.20, progress) * shapePolish,
    0.055 * colorDc,
    SH_C0 * 0.0075 * colorDc,
    0.00030 * colorDc,
    1e-8 * root,
    log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE)),
  );
}

var<workgroup> groupRates: AdamRates;

// During a gap, m_j / sqrt(v_j) falls as q^j. Sum that series for
// j = 1..n, sampling the varying schedule and epsilon at its weighted
// mean step. The current gradient is separate, with its own exact rates.
fn missedSteps(previous: u32) -> Coast {
  if (previous == 0u || previous + 1u == frame.step) { return Coast(); }
  let n = f32(frame.step - previous - 1u);
  let decayM = pow(0.9, n);
  let decayV = pow(0.999, n);
  const q = 0.9 / sqrt(0.999);
  let power = pow(q, n);
  let weight = (q / (1.0 - q)) * (1.0 - power);
  let mean = 1.0 / (1.0 - q) - n * power / (1.0 - power);
  let meanStep = f32(previous) + mean;
  var rates = adamRates(meanStep, weight);
  // Factoring sqrt(0.999^j) out of the denominator also rescales
  // epsilon and the SH variance floor (applied before each decay).
  let invRoot = pow(0.999, -0.5 * mean);
  rates.epsilon *= invRoot;
  return Coast(decayM, decayV, 0.999 * invRoot * invRoot, meanStep, rates);
}

// Precompute the 24-entry lazy-Adam coast lookup and clear activeDispatch once per step.
@compute @workgroup_size(32)
fn prepareCoast(@builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) {
    atomicStore(&activeDispatch[0], 0u);
    atomicStore(&activeDispatch[1], 1u);
    atomicStore(&activeDispatch[2], 1u);
    atomicStore(&activeDispatch[3], 0u);
  }
  let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
  if (frame.step <= flushEvery) { return; }
  let maxGap = select(0u, frame.step - 1u, frame.step > 0u) % flushEvery;
  let gap = lane + 1u;
  if (gap > MAX_COAST_GAP || gap + 1u >= frame.step || gap > maxGap) { return; }
  coastTable[lane] = missedSteps(frame.step - 1u - gap);
}

struct AdamState {
  value: vec4f,
  m: vec4f,
  v: vec4f,
}

fn coast(value: vec4f, packed: vec4u, missed: Coast, rate: vec4f, vFloor: vec4f) -> AdamState {
  var x = value;
  var m = bitcast<vec4f>(packed & vec4u(0xffff0000u));
  var v = bitcast<vec4f>(packed << vec4u(16u));
  if (missed.meanStep > 0.0) {
    let variance = max(v, vFloor * missed.floorFactor);
    x -= rate * m / (sqrt(variance) + vec4f(missed.rates.epsilon));
    m *= missed.decayM;
    v *= missed.decayV;
  }
  return AdamState(x, m, max(v, vFloor));
}

fn adam(state: AdamState, grad: vec4f, rate: vec4f, seed: u32, epsilon: f32) -> AdamStep {
  let m = 0.9 * state.m + 0.1 * grad;
  let v = 0.999 * state.v + 0.001 * grad * grad;
  let delta = rate * m / (sqrt(v) + vec4f(epsilon));
  return AdamStep(state.value - delta, packMoments(m, v, seed));
}

fn bandWarmup(stepF: f32, startStep: u32) -> f32 {
  let age = max(1.0, stepF - f32(startStep) + 1.0);
  if (age >= stepF) { return 1.0; }
  let localBias = sqrt(1.0 - pow(0.999, age)) / (1.0 - pow(0.9, age));
  let globalBias = sqrt(1.0 - pow(0.999, stepF)) / (1.0 - pow(0.9, stepF));
  return min(1.0, localBias / max(globalBias, 1e-12));
}

fn adamBand(value: vec4f, grad: vec4f, packed: vec4u, rate: vec4f, missedRate: vec4f,
            epsilon: f32, missed: Coast, seed: u32, vFloor: vec4f) -> AdamStep {
  let state = coast(value, packed, missed, missedRate, vFloor);
  return adam(state, grad, rate, seed, epsilon);
}

fn updateBandSlot(i: u32, slot: u32, sh: Bands, shLoaded: bool, grad: vec4f, rate: vec4f, missedRate: vec4f,
                  epsilon: f32, missed: Coast, seed: u32, vFloor: vec4f) {
  let packed = bandMoments[i][slot];
  // Skip zero-grad zero-momentum writes; the variance floor is re-applied on load.
  if (all(grad == vec4f(0.0)) && all(packed == vec4u(0u))) { return; }
  var value = sh[slot];
  if (!shLoaded) { value = bands[i][slot]; }
  let s = adamBand(value, grad, packed, rate, missedRate, epsilon, missed, seed, vFloor);
  bands[i][slot] = s.value;
  bandMoments[i][slot] = s.packed;
}

fn updateBands(i: u32, sh: Bands, shLoaded: bool, a: Appearance, dc: vec4f, rates: AdamRates, missed: Coast, seed: u32) {
  // Apply the SH second-moment floor on load, so never-hit splats need
  // no initialization or writes while a newly active band remains zero.
  let stepF = f32(frame.step);
  let w1 = bandWarmup(stepF, frame.sh1Start);
  let mw1 = select(1.0, bandWarmup(missed.meanStep, frame.sh1Start), missed.meanStep > 0.0);
  let r1 = vec4f(rates.rest * w1);
  let mr1 = vec4f(missed.rates.rest * mw1);
  let v1 = select(0.0, 1e-15, frame.maxShDegree >= 1u && frame.step > frame.sh1Start);
  let f1 = vec4f(v1);
  let dc3 = dc.xyz;
  let b = a.band1;
  let g1 = b.x * dc3;
  let g2 = b.y * dc3;
  let g3 = b.z * dc3;
  updateBandSlot(i, 0u, sh, shLoaded, vec4f(g1, g2.x), r1, mr1, rates.epsilon, missed, seed + 16u, f1);
  updateBandSlot(i, 1u, sh, shLoaded, vec4f(g2.yz, g3.xy), r1, mr1, rates.epsilon, missed, seed + 20u, f1);
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) {
    let packed2 = bandMoments[i][2];
    if (!(g3.z == 0.0 && packed2.x == 0u)) {
      var v2 = sh[2];
      if (!shLoaded) { v2 = bands[i][2]; }
      let s2 = adamBand(v2, vec4f(g3.z, 0.0, 0.0, 0.0), packed2, r1, mr1, rates.epsilon,
        missed, seed + 24u, vec4f(v1, 0.0, 0.0, 0.0));
      bands[i][2].x = s2.value.x;
      bandMoments[i][2].x = s2.packed.x;
    }
    return;
  }

  let w2 = bandWarmup(stepF, frame.sh2Start);
  let mw2 = select(1.0, bandWarmup(missed.meanStep, frame.sh2Start), missed.meanStep > 0.0);
  let r2 = vec4f(rates.rest * w2);
  let mr2 = vec4f(missed.rates.rest * mw2);
  let v2 = select(0.0, 1e-15, frame.maxShDegree >= 2u && frame.step > frame.sh2Start);
  let f2 = vec4f(v2);
  let c = a.band2;
  let g4 = c.x * dc3;
  let g5 = c.y * dc3;
  let g6 = c.z * dc3;
  let g7 = c.w * dc3;
  let g8 = a.last * dc3;
  updateBandSlot(i, 2u, sh, shLoaded, vec4f(g3.z, g4), vec4f(r1.x, r2.yzw), vec4f(mr1.x, mr2.yzw),
    rates.epsilon, missed, seed + 24u, vec4f(v1, v2, v2, v2));
  updateBandSlot(i, 3u, sh, shLoaded, vec4f(g5, g6.x), r2, mr2, rates.epsilon, missed, seed + 28u, f2);
  updateBandSlot(i, 4u, sh, shLoaded, vec4f(g6.yz, g7.xy), r2, mr2, rates.epsilon, missed, seed + 32u, f2);
  updateBandSlot(i, 5u, sh, shLoaded, vec4f(g7.z, g8), r2, mr2, rates.epsilon, missed, seed + 36u, f2);
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    updateSh3Bands(i, sh, shLoaded, a.direction, dc3, rates, missed, seed);
  }
}

fn safeNormalize4(v: vec4f) -> vec4f {
  let n2 = dot(v, v);
  let ok = n2 > 1e-24 && n2 < 1e38;
  return select(vec4f(1.0, 0.0, 0.0, 0.0), v * inverseSqrt(n2), ok);
}

// Observation statistics can be nonzero even when every Adam seed is zero.
fn recordObservation(i: u32, packed: vec4i) {
  if (all(packed == vec4i(0))) { return; }
  let stats = unpackTriple(packed.xyz, packed.w);
  let absolute = screenNorm(stats.xy);
  if (absolute != 0.0) {
    history[i].absGradient += absolute;
    history[i].views += 1u;
  }
  // Actual integrated pixel weight (resolution-invariant from 360p to 4K).
  if (stats.z != 0.0) {
    history[i].blend += stats.z * INV_FIXED;
  }
}

fn updateOneGaussian(i: u32, rates: AdamRates, flush: bool) {
  // Rejected splats have stale storage. Keep their local seeds at zero so
  // a flush still advances any pending trajectory, without replaying a hit.
  let p = projected[i];
  var observed = false;
  var center = vec2f(0.0);
  var conic = vec3f(0.0);
  var rgb = vec3f(0.0);
  var peak = 0.0;
  if (p.center.z != 0.0) {
    let d = derivatives[i];
    if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
      recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
    }
    // Test all nine low words AND their three signed carry triples before
    // touching cold history, model or moment records.
    observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
    if (observed) {
      let first = unpackTriple(d.centerConic.xyz, d.carries.x);
      let second = unpackTriple(vec3i(d.centerConic.w, d.conicRgb.xy), d.carries.y);
      let third = unpackTriple(vec3i(d.conicRgb.zw, d.peakStats.x), d.carries.z);
      center = first.xy;
      conic = vec3f(first.z, second.xy);
      rgb = vec3f(second.z, third.xy);
      peak = third.z;
    }
  }
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  let decayActive = frame.resetEvery == 0u && frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  if (!observed && previous == 0u && !decayActive) { return; }

  // Load Gaussian once so Tint/DXC does not reload across read_write stores.
  var g = gaussians[i];
  let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  var sh: Bands;
  var shLoaded = false;
  var geometry: GeometryGradient;
  var dLogit = 0.0;
  var a: Appearance;
  var dc = vec3f(0.0);
  if (observed) {
    let unit = gradientScale();
    let hasShape = any(center != vec2f(0.0)) || any(conic != vec3f(0.0)) || peak != 0.0;
    let hasColor = any(rgb != vec3f(0.0));

    if (hasShape) {
      let dLogPeak = peak * unit * p.color.w;
      geometry = geometryGradient(g, p, center * unit, conic * unit, dLogPeak);
      let oneMinusAlpha = select(1.0 - opacity(g.position.w), 1.0 / (1.0 + exp(g.position.w)), g.position.w >= 0.0);
      dLogit = dLogPeak * oneMinusAlpha;
    }

    if (hasColor) {
      if (sh1Active) {
        sh = bands[i];
        shLoaded = true;
        a = appearance(i, sh);
        let dRgb = rgb * unit;
        let openChannel = ((a.rgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
          & ((a.rgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
        dc = select(vec3f(0.0), dRgb, openChannel);
        geometry.position += viewGradient(sh, a, dc);
      } else {
        let gRgb = g.color.xyz;
        a.rgb = gRgb;
        let dRgb = rgb * unit;
        let openChannel = ((gRgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
          & ((gRgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
        dc = select(vec3f(0.0), dRgb, openChannel);
      }
    }
  }

  // Reject a singular projection before a squared derivative can poison
  // the packed optimizer state. Color and logit seeds are fixed-point bounded.
  if (!all(abs(geometry.position) < vec3f(1e8)) || !all(abs(geometry.scale) < vec3f(1e8))
      || !all(abs(geometry.rotation) < vec4f(1e8))
      || !(abs(dLogit) < 1e8) || !all(abs(dc) < vec3f(1e8))) {
    if (!flush || previous == 0u) { return; }
    geometry = GeometryGradient();
    dLogit = 0.0;
    dc = vec3f(0.0);
    a = Appearance();
  }

  // Differentiate the parameters used for this projection, then apply the
  // pending displacement before incorporating the new gradient.
  var missed: Coast;
  if (previous != 0u && previous + 1u < frame.step) {
    let gap = frame.step - previous - 1u;
    if (gap <= MAX_COAST_GAP) {
      missed = coastTableRead.entries[gap - 1u];
    } else {
      missed = missedSteps(previous);
    }
  }
  history[i].updates = frame.step;
  // Keep stochastic rounding indexed by the original interleaved parameter order.
  let seed = frame.step * 0x9e3779b9u + i * select(48u, 64u, SH_SLOTS > 6u);
  var m = moments[i];
  let posDistScale = select(
    1.0,
    clamp(length(g.position.xyz - frame.sceneCenter.xyz) / max(frame.extent, 1e-4), 1.0, 4.0),
    frame.sceneCenter.w > 0.5,
  );
  let position = coast(g.position, m.position, missed,
    vec4f(vec3f(missed.rates.position * posDistScale), missed.rates.opacity), vec4f(0.0));
  let pos = adam(position, vec4f(geometry.position, dLogit),
    vec4f(vec3f(rates.position * posDistScale), rates.opacity), seed, rates.epsilon);
  var nextLogit = pos.value.w;
  if (decayActive) {
    let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
    let decaySteps = select(
      select(1.0, min(f32(flushEvery), f32(frame.step - frame.densifyFrom)), !observed),
      f32(frame.step - max(previous, frame.densifyFrom)),
      previous > 0u,
    );
    let curAlpha = opacity(g.position.w);
    let decayPerStep = (4.0 / f32(max(frame.steps, 1000u))) * curAlpha * (1.0 - curAlpha);
    nextLogit -= decaySteps * decayPerStep;
  }
  g.position = vec4f(pos.value.xyz, clamp(nextLogit, -10.0, 10.0));
  m.position = pos.packed;

  var logs = coast(g.scale, m.scale, missed, vec4f(missed.rates.scale), vec4f(0.0));
  let lo = vec3f(rates.bounds.x);
  let hi = vec3f(rates.bounds.y);
  if (missed.meanStep > 0.0) { logs.value = vec4f(clamp(logs.value.xyz, lo, hi), logs.value.w); }
  let scale = adam(logs, vec4f(geometry.scale, 0.0), vec4f(rates.scale), seed + 4u, rates.epsilon);
  var nextScale = scale.value.xyz;
  if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
    let decayStart = select(frame.step - 1u, max(previous, frame.densifyFrom), previous > 0u);
    let decaySteps = f32(frame.step - decayStart);
    let distScale = select(
      frame.extent,
      max(frame.extent, length(g.position.xyz - frame.sceneCenter.xyz)),
      frame.sceneCenter.w > 0.5,
    );
    let scaleExcess = clamp(exp(g.scale.xyz) / max(distScale, 1e-4) - vec3f(0.10), vec3f(0.0), vec3f(1.0));
    let scaleReg = (0.3 / f32(max(frame.steps, 1000u))) * scaleExcess;
    nextScale -= decaySteps * scaleReg;
  }
  g.scale = vec4f(clamp(nextScale, lo, hi), g.scale.w);
  m.scale = scale.packed;

  var q = coast(g.rotation, m.rotation, missed, vec4f(missed.rates.rotation), vec4f(0.0));
  if (missed.meanStep > 0.0) { q.value = safeNormalize4(q.value); }
  let rot = adam(q, geometry.rotation, vec4f(rates.rotation), seed + 8u, rates.epsilon);
  g.rotation = safeNormalize4(rot.value);
  m.rotation = rot.packed;

  // Adam's DC moments live in SH0 space. Apply C0 to both its incoming
  // derivative and its outgoing step to keep the parameter in direct RGB.
  let colorGrad = vec4f(dc, 0.0);
  let dcState = coast(g.color, m.color, missed, vec4f(missed.rates.color), vec4f(0.0));
  let color = adam(dcState, SH_C0 * colorGrad, vec4f(rates.color), seed + 12u, rates.epsilon);
  g.color = color.value;
  m.color = color.packed;
  gaussians[i] = g;
  moments[i] = m;
  if (sh1Active) { updateBands(i, sh, shLoaded, a, colorGrad, rates, missed, seed); }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn updateGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let i = id.x;
  if (i >= frame.count) { return; }
  // Keep the first window dense while Adam's bias correction changes rapidly.
  // Materialize every live trajectory before growth, resets, Mip refreshes and export.
  let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
  let flush = frame.step <= flushEvery || frame.step % flushEvery == 0u
    || frame.step % DENSIFY_EVERY == 0u || frame.step == frame.steps;
  updateOneGaussian(i, rates, flush);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn updateActiveGaussians(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let rawId = activeIds[id.x];
  if (rawId == 0xffffffffu || rawId >= frame.count) { return; }
  updateOneGaussian(rawId, rates, false);
}
`,da=`// Spherical harmonics degree-3 helpers, injected only when ctx.shDegree === 3
// (where Bands = array<vec4f, 12> and BandMoments = array<vec4u, 12>).
// Constants and signs match viewer (gs-toolbox evalSH_Degree3) exactly.
const SH_C3_0 = 2.285228997322329;
const SH_C3_1 = 0.4570457994644658;
const SH_C3_2 = 1.445305721320277;
const SH_C3_3 = 1.865881662950577;
const SH_C3_4 = 1.119528997770346;
const SH_C3_5 = 0.5900435899266435;

fn sh3BasisA(n: vec3f) -> vec4f {
  let x2 = n.x * n.x;
  let y2 = n.y * n.y;
  let z2 = n.z * n.z;
  let fC1 = x2 - y2;
  let fS1 = 2.0 * n.x * n.y;
  let fTmp0C = -SH_C3_0 * z2 + SH_C3_1;
  let fTmp1B = SH_C3_2 * n.z;
  let fS2 = n.x * fS1 + n.y * fC1;
  // (pSH9, pSH10, pSH11, pSH12)
  return vec4f(-SH_C3_5 * fS2, fTmp1B * fS1, fTmp0C * n.y, n.z * (SH_C3_3 * z2 - SH_C3_4));
}

fn sh3BasisB(n: vec3f) -> vec3f {
  let x2 = n.x * n.x;
  let y2 = n.y * n.y;
  let z2 = n.z * n.z;
  let fC1 = x2 - y2;
  let fS1 = 2.0 * n.x * n.y;
  let fTmp0C = -SH_C3_0 * z2 + SH_C3_1;
  let fTmp1B = SH_C3_2 * n.z;
  let fC2 = n.x * fC1 - n.y * fS1;
  // (pSH13, pSH14, pSH15)
  return vec3f(fTmp0C * n.x, fTmp1B * fC1, -SH_C3_5 * fC2);
}

fn addSh3Color(n: vec3f, i: u32) -> vec3f {
  let b6 = bands[i][6];
  let b7 = bands[i][7];
  let b8 = bands[i][8];
  let b9 = bands[i][9];
  let b10 = bands[i][10];
  let b11 = bands[i][11];
  let ba = sh3BasisA(n);
  let bb = sh3BasisB(n);
  return ba.x * b6.xyz
    + ba.y * vec3f(b6.w, b7.xy)
    + ba.z * vec3f(b7.zw, b8.x)
    + ba.w * b8.yzw
    + bb.x * b9.xyz
    + bb.y * vec3f(b9.w, b10.xy)
    + bb.z * vec3f(b10.zw, b11.x);
}

fn addSh3ColorLoaded(n: vec3f, sh: Bands) -> vec3f {
  let b6 = sh[6];
  let b7 = sh[7];
  let b8 = sh[8];
  let b9 = sh[9];
  let b10 = sh[10];
  let b11 = sh[11];
  let ba = sh3BasisA(n);
  let bb = sh3BasisB(n);
  return ba.x * b6.xyz
    + ba.y * vec3f(b6.w, b7.xy)
    + ba.z * vec3f(b7.zw, b8.x)
    + ba.w * b8.yzw
    + bb.x * b9.xyz
    + bb.y * vec3f(b9.w, b10.xy)
    + bb.z * vec3f(b10.zw, b11.x);
}

fn addSh3ViewGrad(n: vec3f, sh: Bands, dc: vec3f) -> vec3f {
  let b6 = sh[6];
  let b7 = sh[7];
  let b8 = sh[8];
  let b9 = sh[9];
  let b10 = sh[10];
  let b11 = sh[11];
  let d9 = dot(dc, b6.xyz);
  let d10 = dot(dc, vec3f(b6.w, b7.xy));
  let d11 = dot(dc, vec3f(b7.zw, b8.x));
  let d12 = dot(dc, b8.yzw);
  let d13 = dot(dc, b9.xyz);
  let d14 = dot(dc, vec3f(b9.w, b10.xy));
  let d15 = dot(dc, vec3f(b10.zw, b11.x));
  let fC1 = n.x * n.x - n.y * n.y;
  let fS1 = 2.0 * n.x * n.y;
  let z2 = n.z * n.z;
  let fTmp0C = -SH_C3_0 * z2 + SH_C3_1;
  let dx = -3.0 * SH_C3_5 * (d9 * fS1 + d15 * fC1)
    + (2.0 * SH_C3_2 * n.z) * (d10 * n.y + d14 * n.x)
    + fTmp0C * d13;
  let dy = 3.0 * SH_C3_5 * (d15 * fS1 - d9 * fC1)
    + (2.0 * SH_C3_2 * n.z) * (d10 * n.x - d14 * n.y)
    + fTmp0C * d11;
  let dz = SH_C3_2 * (d10 * fS1 + d14 * fC1)
    - (2.0 * SH_C3_0 * n.z) * (d11 * n.y + d13 * n.x)
    + (3.0 * SH_C3_3 * z2 - SH_C3_4) * d12;
  return vec3f(dx, dy, dz);
}

fn updateSh3Bands(i: u32, sh: Bands, shLoaded: bool, n: vec3f, dc3: vec3f,
                  rates: AdamRates, missed: Coast, seed: u32) {
  let stepF = f32(frame.step);
  let w3 = bandWarmup(stepF, frame.sh3Start);
  let mw3 = select(1.0, bandWarmup(missed.meanStep, frame.sh3Start), missed.meanStep > 0.0);
  let r3 = vec4f(rates.rest * w3);
  let mr3 = vec4f(missed.rates.rest * mw3);
  let v3 = select(0.0, 1e-15, frame.step > frame.sh3Start);
  let f3 = vec4f(v3);
  let ba = sh3BasisA(n);
  let bb = sh3BasisB(n);
  let g9 = ba.x * dc3;
  let g10 = ba.y * dc3;
  let g11 = ba.z * dc3;
  let g12 = ba.w * dc3;
  let g13 = bb.x * dc3;
  let g14 = bb.y * dc3;
  let g15 = bb.z * dc3;
  updateBandSlot(i, 6u, sh, shLoaded, vec4f(g9, g10.x), r3, mr3, rates.epsilon, missed, seed + 40u, f3);
  updateBandSlot(i, 7u, sh, shLoaded, vec4f(g10.yz, g11.xy), r3, mr3, rates.epsilon, missed, seed + 44u, f3);
  updateBandSlot(i, 8u, sh, shLoaded, vec4f(g11.z, g12), r3, mr3, rates.epsilon, missed, seed + 48u, f3);
  updateBandSlot(i, 9u, sh, shLoaded, vec4f(g13, g14.x), r3, mr3, rates.epsilon, missed, seed + 52u, f3);
  updateBandSlot(i, 10u, sh, shLoaded, vec4f(g14.yz, g15.xy), r3, mr3, rates.epsilon, missed, seed + 56u, f3);
  updateBandSlot(i, 11u, sh, shLoaded, vec4f(g15.z, 0.0, 0.0, 0.0), r3, mr3, rates.epsilon, missed, seed + 60u, vec4f(v3, 0.0, 0.0, 0.0));
}
`,fa=`// InstantGS-style multi-view mini-batching (B = 2 or 4 views / optimizer step).
// Appended to the projection shader module only when ctx.batchViews > 1 so B = 1
// runs allocate zero extra memory and stay strictly within 8 storage bindings.

struct WorldGradCore {
  posLogit: vec4f, // xyz = world dPosition, w = dLogit
  scale: vec4f,    // xyz = dLogScale, w = bitcast<f32>(frame.step) generation stamp
  rot: vec4f,      // xyzw = dRotation
  dc: vec4f,       // xyz = open-channel dRGB, w = 0
}

@group(0) @binding(19) var<storage, read_write> worldGradCore: array<WorldGradCore>;
@group(0) @binding(20) var<storage, read_write> worldGradBands: array<Bands>;
@group(0) @binding(21) var<storage, read_write> batchActiveIds: array<u32>;
@group(0) @binding(22) var<storage, read_write> batchActiveDispatch: array<atomic<u32>>;

@compute @workgroup_size(64)
fn clearActiveDispatch(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  atomicStore(&activeDispatch[0], 0u);
  atomicStore(&activeDispatch[1], 1u);
  atomicStore(&activeDispatch[2], 1u);
  atomicStore(&activeDispatch[3], 0u);
}

@compute @workgroup_size(64)
fn clearBatchActive(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  atomicStore(&batchActiveDispatch[0], 0u);
  atomicStore(&batchActiveDispatch[1], 1u);
  atomicStore(&batchActiveDispatch[2], 1u);
  atomicStore(&batchActiveDispatch[3], 0u);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn finalizeBatchActiveDispatch(@builtin(local_invocation_index) lane: u32) {
  let activeCount = min(frame.capacity, atomicLoad(&batchActiveDispatch[3]));
  let wgX = (activeCount + PROJECTION_GROUP - 1u) / PROJECTION_GROUP;
  if (lane == 0u) {
    atomicStore(&batchActiveDispatch[0], wgX);
    atomicStore(&batchActiveDispatch[1], 1u);
    atomicStore(&batchActiveDispatch[2], 1u);
  }
  let paddedEnd = wgX * PROJECTION_GROUP;
  let padIdx = activeCount + lane;
  if (padIdx < paddedEnd) {
    batchActiveIds[padIdx] = 0xffffffffu;
  }
}

var<workgroup> wgBatchActiveCount: atomic<u32>;
var<workgroup> wgBatchActiveBase: u32;

// Dispatched indirectly over each micro-view's activeIds. Accumulates (1 / B)
// world-space gradients using micro-view camera frame, with zero-clear
// generation-stamped deduplication (safe because micro-views run sequentially
// in one compute pass).
@compute @workgroup_size(PROJECTION_GROUP)
fn accumulateWorldGrads(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  var isFirstActive = false;
  var activeId = 0u;
  let i = activeIds[id.x];
  if (i != 0xffffffffu && i < frame.count) {
    let p = projected[i];
    if (p.center.z != 0.0) {
      let d = derivatives[i];
      if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
        recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
      }
      let observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
      if (observed) {
        let first = unpackTriple(d.centerConic.xyz, d.carries.x);
        let second = unpackTriple(vec3i(d.centerConic.w, d.conicRgb.xy), d.carries.y);
        let third = unpackTriple(vec3i(d.conicRgb.zw, d.peakStats.x), d.carries.z);
        let center = first.xy;
        let conic = vec3f(first.z, second.xy);
        let rgb = vec3f(second.z, third.xy);
        let peak = third.z;

        let g = gaussians[i];
        let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
        let sh2Active = frame.maxShDegree >= 2u && frame.step >= frame.sh2Start;
        let unit = gradientScale();
        let hasShape = any(center != vec2f(0.0)) || any(conic != vec3f(0.0)) || peak != 0.0;
        let hasColor = any(rgb != vec3f(0.0));

        var geometry: GeometryGradient;
        var dLogit = 0.0;
        var a: Appearance;
        var dc = vec3f(0.0);
        if (hasShape) {
          let dLogPeak = peak * unit * p.color.w;
          geometry = geometryGradient(g, p, center * unit, conic * unit, dLogPeak);
          let oneMinusAlpha = select(1.0 - opacity(g.position.w), 1.0 / (1.0 + exp(g.position.w)), g.position.w >= 0.0);
          dLogit = dLogPeak * oneMinusAlpha;
        }
        if (hasColor) {
          if (sh1Active) {
            let sh = bands[i];
            a = appearance(i, sh);
            let dRgb = rgb * unit;
            let openChannel = ((a.rgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
              & ((a.rgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
            dc = select(vec3f(0.0), dRgb, openChannel);
            geometry.position += viewGradient(sh, a, dc);
          } else {
            let gRgb = g.color.xyz;
            let dRgb = rgb * unit;
            let openChannel = ((gRgb > vec3f(0.0)) | (dRgb < vec3f(0.0)))
              & ((gRgb < vec3f(1.0)) | (dRgb > vec3f(0.0)));
            dc = select(vec3f(0.0), dRgb, openChannel);
          }
        }

        if (all(abs(geometry.position) < vec3f(1e8)) && all(abs(geometry.scale) < vec3f(1e8))
            && all(abs(geometry.rotation) < vec4f(1e8))
            && abs(dLogit) < 1e8 && all(abs(dc) < vec3f(1e8))) {
          let w = frame.bgColor.w;
          let corePos = vec4f(w * geometry.position, w * dLogit);
          let coreScale = w * geometry.scale;
          let coreRot = w * geometry.rotation;
          let coreDc = vec4f(w * dc, 0.0);

          let stamp = frame.step;
          let isFirst = bitcast<u32>(worldGradCore[i].scale.w) != stamp;
          if (isFirst) {
            worldGradCore[i] = WorldGradCore(corePos, vec4f(coreScale, bitcast<f32>(stamp)), coreRot, coreDc);
            isFirstActive = true;
            activeId = i;
          } else {
            let prev = worldGradCore[i];
            worldGradCore[i] = WorldGradCore(
              prev.posLogit + corePos,
              vec4f(prev.scale.xyz + coreScale, prev.scale.w),
              prev.rot + coreRot,
              prev.dc + coreDc,
            );
          }

          if (sh1Active && (isFirst || hasColor)) {
            if (!hasColor) {
              worldGradBands[i] = Bands();
            } else {
              let dc3 = coreDc.xyz;
              let b = a.band1;
              let g1 = b.x * dc3;
              let g2 = b.y * dc3;
              let g3 = b.z * dc3;
              let s0 = vec4f(g1, g2.x);
              let s1 = vec4f(g2.yz, g3.xy);
              if (sh2Active) {
                let c = a.band2;
                let g4 = c.x * dc3;
                let g5 = c.y * dc3;
                let g6 = c.z * dc3;
                let g7 = c.w * dc3;
                let g8 = a.last * dc3;
                let s2 = vec4f(g3.z, g4);
                let s3 = vec4f(g5, g6.x);
                let s4 = vec4f(g6.yz, g7.xy);
                let s5 = vec4f(g7.z, g8);
                if (isFirst) {
                  worldGradBands[i][0] = s0;
                  worldGradBands[i][1] = s1;
                  worldGradBands[i][2] = s2;
                  worldGradBands[i][3] = s3;
                  worldGradBands[i][4] = s4;
                  worldGradBands[i][5] = s5;
                } else {
                  let pb = worldGradBands[i];
                  worldGradBands[i][0] = pb[0] + s0;
                  worldGradBands[i][1] = pb[1] + s1;
                  worldGradBands[i][2] = pb[2] + s2;
                  worldGradBands[i][3] = pb[3] + s3;
                  worldGradBands[i][4] = pb[4] + s4;
                  worldGradBands[i][5] = pb[5] + s5;
                }
                if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
                  writeSh3WorldGrad(i, isFirst, true, a.direction, dc3);
                } else if (isFirst) {
                  writeSh3WorldGrad(i, true, false, a.direction, dc3);
                }
              } else if (isFirst) {
                worldGradBands[i] = Bands();
                worldGradBands[i][0] = s0;
                worldGradBands[i][1] = s1;
                worldGradBands[i][2] = vec4f(g3.z, 0.0, 0.0, 0.0);
              } else {
                let pb = worldGradBands[i];
                worldGradBands[i][0] = pb[0] + s0;
                worldGradBands[i][1] = pb[1] + s1;
                worldGradBands[i][2].x = pb[2].x + g3.z;
              }
            }
          }
        }
      }
    }
  }
  var localSlot = 0u;
  if (isFirstActive) { localSlot = atomicAdd(&wgBatchActiveCount, 1u); }
  workgroupBarrier();
  if (lane == 0u) {
    let n = atomicLoad(&wgBatchActiveCount);
    wgBatchActiveBase = select(0u, atomicAdd(&batchActiveDispatch[3], n), n > 0u);
  }
  let batchBase = workgroupUniformLoad(&wgBatchActiveBase);
  if (isFirstActive && batchBase + localSlot < frame.capacity) {
    batchActiveIds[batchBase + localSlot] = activeId;
  }
}

fn updateBandsFromWorld(i: u32, bg: Bands, rates: AdamRates, missed: Coast, seed: u32) {
  let emptySh = Bands();
  let stepF = f32(frame.step);
  let w1 = bandWarmup(stepF, frame.sh1Start);
  let mw1 = select(1.0, bandWarmup(missed.meanStep, frame.sh1Start), missed.meanStep > 0.0);
  let r1 = vec4f(rates.rest * w1);
  let mr1 = vec4f(missed.rates.rest * mw1);
  let v1 = select(0.0, 1e-15, frame.maxShDegree >= 1u && frame.step > frame.sh1Start);
  let f1 = vec4f(v1);
  updateBandSlot(i, 0u, emptySh, false, bg[0], r1, mr1, rates.epsilon, missed, seed + 16u, f1);
  updateBandSlot(i, 1u, emptySh, false, bg[1], r1, mr1, rates.epsilon, missed, seed + 20u, f1);
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) {
    let packed2 = bandMoments[i][2];
    if (!(bg[2].x == 0.0 && packed2.x == 0u)) {
      let s2 = adamBand(bands[i][2], vec4f(bg[2].x, 0.0, 0.0, 0.0), packed2, r1, mr1, rates.epsilon,
        missed, seed + 24u, vec4f(v1, 0.0, 0.0, 0.0));
      bands[i][2].x = s2.value.x;
      bandMoments[i][2].x = s2.packed.x;
    }
    return;
  }
  let w2 = bandWarmup(stepF, frame.sh2Start);
  let mw2 = select(1.0, bandWarmup(missed.meanStep, frame.sh2Start), missed.meanStep > 0.0);
  let r2 = vec4f(rates.rest * w2);
  let mr2 = vec4f(missed.rates.rest * mw2);
  let v2 = select(0.0, 1e-15, frame.maxShDegree >= 2u && frame.step > frame.sh2Start);
  let f2 = vec4f(v2);
  updateBandSlot(i, 2u, emptySh, false, bg[2], vec4f(r1.x, r2.yzw), vec4f(mr1.x, mr2.yzw),
    rates.epsilon, missed, seed + 24u, vec4f(v1, v2, v2, v2));
  updateBandSlot(i, 3u, emptySh, false, bg[3], r2, mr2, rates.epsilon, missed, seed + 28u, f2);
  updateBandSlot(i, 4u, emptySh, false, bg[4], r2, mr2, rates.epsilon, missed, seed + 32u, f2);
  updateBandSlot(i, 5u, emptySh, false, bg[5], r2, mr2, rates.epsilon, missed, seed + 36u, f2);
  if (frame.maxShDegree >= 3u && frame.step >= frame.sh3Start) {
    updateSh3BandsFromWorld(i, bg, rates, missed, seed);
  }
}

fn applyBatchAdamOne(i: u32, rates: AdamRates, flush: bool) {
  let wg = worldGradCore[i];
  let observed = bitcast<u32>(wg.scale.w) == frame.step;
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  let decayActive = frame.resetEvery == 0u && frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  if (!observed && previous == 0u && !decayActive) { return; }

  var g = gaussians[i];
  let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  let posGrad = select(vec4f(0.0), wg.posLogit, observed);
  let scaleGrad = select(vec3f(0.0), wg.scale.xyz, observed);
  let rotGrad = select(vec4f(0.0), wg.rot, observed);
  let dcGrad = select(vec3f(0.0), wg.dc.xyz, observed);
  var bg: Bands;
  if (observed && sh1Active) { bg = worldGradBands[i]; }

  var missed: Coast;
  if (previous != 0u && previous + 1u < frame.step) {
    let gap = frame.step - previous - 1u;
    if (gap <= MAX_COAST_GAP) {
      missed = coastTableRead.entries[gap - 1u];
    } else {
      missed = missedSteps(previous);
    }
  }
  history[i].updates = frame.step;
  let seed = frame.step * 0x9e3779b9u + i * select(48u, 64u, SH_SLOTS > 6u);
  var m = moments[i];
  let posDistScale = select(
    1.0,
    clamp(length(g.position.xyz - frame.sceneCenter.xyz) / max(frame.extent, 1e-4), 1.0, 4.0),
    frame.sceneCenter.w > 0.5,
  );
  let position = coast(g.position, m.position, missed,
    vec4f(vec3f(missed.rates.position * posDistScale), missed.rates.opacity), vec4f(0.0));
  let pos = adam(position, posGrad,
    vec4f(vec3f(rates.position * posDistScale), rates.opacity), seed, rates.epsilon);
  var nextLogit = pos.value.w;
  if (decayActive) {
    let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
    let decaySteps = select(
      select(1.0, min(f32(flushEvery), f32(frame.step - frame.densifyFrom)), !observed),
      f32(frame.step - max(previous, frame.densifyFrom)),
      previous > 0u,
    );
    let curAlpha = opacity(g.position.w);
    let decayPerStep = (4.0 / f32(max(frame.steps, 1000u))) * curAlpha * (1.0 - curAlpha);
    nextLogit -= decaySteps * decayPerStep;
  }
  g.position = vec4f(pos.value.xyz, clamp(nextLogit, -10.0, 10.0));
  m.position = pos.packed;

  var logs = coast(g.scale, m.scale, missed, vec4f(missed.rates.scale), vec4f(0.0));
  let lo = vec3f(rates.bounds.x);
  let hi = vec3f(rates.bounds.y);
  if (missed.meanStep > 0.0) { logs.value = vec4f(clamp(logs.value.xyz, lo, hi), logs.value.w); }
  let scale = adam(logs, vec4f(scaleGrad, 0.0), vec4f(rates.scale), seed + 4u, rates.epsilon);
  var nextScale = scale.value.xyz;
  if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
    let decayStart = select(frame.step - 1u, max(previous, frame.densifyFrom), previous > 0u);
    let decaySteps = f32(frame.step - decayStart);
    let distScale = select(
      frame.extent,
      max(frame.extent, length(g.position.xyz - frame.sceneCenter.xyz)),
      frame.sceneCenter.w > 0.5,
    );
    let scaleExcess = clamp(exp(g.scale.xyz) / max(distScale, 1e-4) - vec3f(0.10), vec3f(0.0), vec3f(1.0));
    let scaleReg = (0.3 / f32(max(frame.steps, 1000u))) * scaleExcess;
    nextScale -= decaySteps * scaleReg;
  }
  g.scale = vec4f(clamp(nextScale, lo, hi), g.scale.w);
  m.scale = scale.packed;

  var q = coast(g.rotation, m.rotation, missed, vec4f(missed.rates.rotation), vec4f(0.0));
  if (missed.meanStep > 0.0) { q.value = safeNormalize4(q.value); }
  let rot = adam(q, rotGrad, vec4f(rates.rotation), seed + 8u, rates.epsilon);
  g.rotation = safeNormalize4(rot.value);
  m.rotation = rot.packed;

  let dcState = coast(g.color, m.color, missed, vec4f(missed.rates.color), vec4f(0.0));
  let color = adam(dcState, SH_C0 * vec4f(dcGrad, 0.0), vec4f(rates.color), seed + 12u, rates.epsilon);
  g.color = color.value;
  m.color = color.packed;
  gaussians[i] = g;
  moments[i] = m;
  if (sh1Active) { updateBandsFromWorld(i, bg, rates, missed, seed); }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn applyBatchAdam(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let rawId = batchActiveIds[id.x];
  if (rawId == 0xffffffffu || rawId >= frame.count) { return; }
  applyBatchAdamOne(rawId, rates, false);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn applyBatchAdamFull(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) { groupRates = adamRates(f32(frame.step), 1.0); }
  let rates = workgroupUniformLoad(&groupRates);
  let i = id.x;
  if (i >= frame.count) { return; }
  let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
  let flush = frame.step <= flushEvery || frame.step % flushEvery == 0u
    || frame.step % DENSIFY_EVERY == 0u || frame.step == frame.steps;
  applyBatchAdamOne(i, rates, flush);
}
`,pa=`struct Growth {
  count: atomic<u32>,
  retained: u32,
  pruned: atomic<u32>,
  vacancies: atomic<u32>,
  moves: atomic<u32>,
  survivor: atomic<u32>,
  bins: array<array<atomic<u32>, 3>, SCORE_BINS>,
}

struct Candidate {
  action: u32, // zero keeps the parent
  levels: u32,
  priority: u32,
  seed: u32,
  tickets: vec3u,
}

@group(0) @binding(6) var<storage, read_write> growth: Growth;
@group(0) @binding(7) var<storage, read_write> candidates: array<Candidate>;
@group(0) @binding(8) var<storage, read_write> vacancies: array<u32>;
@group(0) @binding(9) var<storage, read_write> population: array<u32>;

// A separate dispatch sees every family's tail reservation. Invalid counts
// disable further per-Gaussian dispatches and survive until stats retirement.
@compute @workgroup_size(64)
fn publishGrowth(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  let next = atomicLoad(&growth.count);
  let count = select(0u, next, frame.count != 0u && next <= frame.capacity);
  population[3] = count;
  population[4] = (count + PROJECTION_GROUP - 1u) / PROJECTION_GROUP;
  population[5] = 1u;
  population[6] = 1u;
}

const PRUNE = 1u;
const CLONE = 2u;
const JITTER = 3u;
const GRID = 4u;

@compute @workgroup_size(PROJECTION_GROUP)
fn resetOpacity(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let oldAlpha = opacity(gaussians[i].position.w);
  let alpha = select(max(1e-5, oldAlpha), max(0.015, 0.1 * oldAlpha), oldAlpha > 0.015);
  gaussians[i].position.w = log(alpha / (1.0 - alpha));
  moments[i].position.w &= 0x0000ffffu;
  history[i].absGradient = 0.0;
  history[i].views = 0u;
  history[i].blend = 0.0;
  if (frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u) {
    history[i].total = 0u;
    history[i].high = 0u;
    history[i].low = 0u;
    history[i].etaX = 0.0;
    history[i].etaY = 0.0;
    history[i].etaZ = 0.0;
  }
}

// The leading three mantissa bits give eight bins per octave. An upgrade
// doubles the family size, reducing evidence per child by exactly eight bins.
// Eligible evidence is >= 1, so even the third upgrade stays above bin zero.
fn upgradeBin(priority: u32, level: u32) -> u32 {
  let offset = 8u * (level + 1u);
  return min(SCORE_BINS - 1u, select(0u, priority - offset, priority > offset));
}

@compute @workgroup_size(PROJECTION_GROUP)
fn classifyGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  let stats = history[i];
  let onStructure = frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u;
  let scale = gaussians[i].scale.xyz;
  let largest = exp(max(scale.x, max(scale.y, scale.z)));
  let afterReset = frame.resetEvery > 0u && frame.step > frame.resetEvery;
  let resetRecovery = afterReset && frame.step % frame.resetEvery <= 2u * DENSIFY_EVERY;
  let floorAlpha = select(
    select(0.005, 0.015, frame.step >= frame.blendPruneFrom && !resetRecovery),
    0.03,
    onStructure && !resetRecovery,
  );
  let underweight = frame.step >= frame.blendPruneFrom && !resetRecovery
    && stats.views >= 2u && stats.blend < 0.05 * f32(stats.views);
  let distFromCenter = length(gaussians[i].position.xyz - frame.sceneCenter.xyz);
  let maxWorldScale = select(
    frame.extent,
    max(0.65 * frame.extent, 0.22 * max(0.0, distFromCenter - frame.extent)),
    frame.sceneCenter.w > 0.5,
  );
  let oversized = frame.step >= frame.densifyFrom + 2u * DENSIFY_EVERY && largest > maxWorldScale;
  let overresolved = onStructure && !resetRecovery && stats.total >= 3u && stats.low * 5u > stats.total * 4u;
  if (!(gaussians[i].position.w >= log(floorAlpha / (1.0 - floorAlpha)))
      || underweight || oversized || overresolved) {
    atomicAdd(&growth.pruned, 1u);
    candidates[i].action = PRUNE;
    return;
  }

  let average = stats.absGradient / f32(max(1u, stats.views));
  let threshold = select(frame.densifyGradThresh, 1e-5, onStructure);
  // Strictly more than 64% of structure observations must vote to split.
  let supported = stats.total > 0u && stats.high * 25u > stats.total * 16u;
  if (stats.views == 0u || !select(average > threshold, supported && average >= threshold, onStructure)) {
    candidates[i].action = 0u;
    return;
  }

  var c: Candidate;
  c.action = CLONE;
  c.levels = 1u;
  if (largest > 0.001 * frame.extent) {
    if (onStructure) {
      // ceil(sqrt(eta)), clamped to [1, 2] in this preset.
      let split = vec3u(vec3f(stats.etaX, stats.etaY, stats.etaZ) > vec3f(1.0));
      let levels = split.x + split.y + split.z;
      if (levels > 0u) {
        c.action = GRID;
        c.levels = levels;
      }
    } else if (largest > 1.6 * gaussians[i].scale.w) {
      c.action = JITTER;
      c.seed = 2u * i;
    }
  }

  let meanBlend = stats.blend / f32(max(1u, stats.views));
  let score = (average / threshold) * pow(clamp(meanBlend, 0.25, 36.0), 0.50);
  let rawPriority = bitcast<u32>(max(1.0, score)) >> 20u;
  c.priority = select(0u, rawPriority - (127u - 3u) * 8u, rawPriority > (127u - 3u) * 8u);
  for (var level = 0u; level < c.levels; level++) {
    let bin = upgradeBin(c.priority, level);
    c.tickets[level] = atomicAdd(&growth.bins[bin][level], 1u);
  }
  candidates[i] = c;
}

var<workgroup> budgetScan: array<u32, 2u * SCORE_BINS>;

fn satAddU32(a: u32, b: u32) -> u32 {
  return select(a + b, 0xffffffffu, a > 0xffffffffu - b);
}

@compute @workgroup_size(SCORE_BINS)
fn budgetGrowth(@builtin(local_invocation_index) lane: u32) {
  // PERF-GS allocates before pruning. Compact first to avoid a second model
  // buffer, but do not spend the freed slots until the next tick.
  if (lane == 0u) {
    let retained = frame.count - atomicLoad(&growth.pruned);
    growth.retained = retained;
    atomicStore(&growth.count, max(1u, retained));
  }
  let rev = SCORE_BINS - 1u - lane;
  let d0 = atomicLoad(&growth.bins[rev][0]);
  let d1 = atomicLoad(&growth.bins[rev][1]);
  let d2 = atomicLoad(&growth.bins[rev][2]);
  let c1 = select(0xffffffffu, d1 << 1u, d1 < 0x80000000u);
  let c2 = select(0xffffffffu, d2 << 2u, d2 < 0x40000000u);
  let cost = satAddU32(d0, satAddU32(c1, c2));

  budgetScan[lane] = cost;
  var inclusive = cost;
  var bank = 0u;
  workgroupBarrier();
  if (lane >= 1u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 1u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 2u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 2u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 4u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 4u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 8u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 8u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 16u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 16u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 32u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 32u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 64u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 64u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 128u) { inclusive = satAddU32(inclusive, budgetScan[bank + lane - 128u]); }
  bank = SCORE_BINS - bank;
  budgetScan[bank + lane] = inclusive;
  workgroupBarrier();

  let retained = frame.count - atomicLoad(&growth.pruned);
  let ceiling = select(frame.capacity, min(frame.capacity, frame.growthBudget), frame.growthBudget > 0u);
  let totalSlots = select(0u, ceiling - retained, ceiling > retained);
  let prev = select(0u, budgetScan[bank + lane - 1u], lane > 0u);
  if (prev >= totalSlots) {
    if (d0 != 0u) { atomicStore(&growth.bins[rev][0], 0u); }
    if (d1 != 0u) { atomicStore(&growth.bins[rev][1], 0u); }
    if (d2 != 0u) { atomicStore(&growth.bins[rev][2], 0u); }
  } else if (inclusive > totalSlots) {
    // Only the single cutoff bin splits remaining slots across upgrade levels.
    // Equal-score upgrades cost 1, 2 or 4 extra slots; prefer cheaper ties.
    var slots = totalSlots - prev;
    let demand = array<u32, 3>(d0, d1, d2);
    for (var level = 0u; level < 3u; level++) {
      let d = demand[level];
      let admitted = min(d, slots >> level);
      if (admitted < d) {
        atomicStore(&growth.bins[rev][level], admitted);
        slots = 0u;
      } else {
        slots -= admitted << level;
      }
    }
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn collectVacancies(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  if (growth.retained == 0u) {
    // Training needs a nonempty model. Elect the most opaque original while
    // all parameters are still immutable, breaking ties by original index.
    let value = gaussians[i].position.w;
    // NaN never beats a finite candidate and must not livelock the CAS loop.
    if (!(value == value)) { return; }
    var best = atomicLoad(&growth.survivor);
    loop {
      let other = gaussians[best].position.w;
      if (other == other && (other > value || (other == value && best <= i))) { break; }
      let result = atomicCompareExchangeWeak(&growth.survivor, best, i);
      if (result.exchanged) { break; }
      best = result.old_value;
    }
  } else if (i < growth.retained && candidates[i].action == PRUNE) {
    vacancies[atomicAdd(&growth.vacancies, 1u)] = i;
  }
}

@compute @workgroup_size(PROJECTION_GROUP)
fn compactGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  // Never read from a prefix slot here: other invocations may overwrite it.
  // Each live tail element has exactly one vacant destination in the prefix.
  if (i < growth.retained || i >= frame.count) { return; }
  var dst = 0u;
  if (growth.retained == 0u) {
    if (i == 0u || i != atomicLoad(&growth.survivor)) { return; }
  } else {
    if (candidates[i].action == PRUNE) { return; }
    dst = vacancies[atomicAdd(&growth.moves, 1u)];
  }
  gaussians[dst] = gaussians[i];
  moments[dst] = moments[i];
  history[dst] = history[i];
  candidates[dst] = candidates[i];
  if (frame.maxShDegree >= 1u && frame.step >= frame.sh1Start) {
    bands[dst] = bands[i];
    bandMoments[dst] = bandMoments[i];
  }
}

// Four Wang-hashed uniforms produce three independent standard normals via
// Box-Muller. Multiplying by the parent's R diag(sigma) gives world jitter.
fn splitNoise(seed: u32) -> vec3f {
  var h = vec4u(seed) + vec4u(1u, 7919u, 73856094u, 73864012u);
  h = (h ^ vec4u(61u)) ^ (h >> vec4u(16u));
  h *= 9u;
  h ^= h >> vec4u(4u);
  h *= 0x27d4eb2du;
  h ^= h >> vec4u(15u);
  let u = vec4f(h) * (1.0 / 4294967296.0);
  let r = sqrt(-2.0 * log(max(u.xz, vec2f(1e-7))));
  let a = 6.28318530718 * u.yw;
  return vec3f(r.x * cos(a.x), r.x * sin(a.x), r.y * cos(a.y));
}

fn clearFirstMoment(m: Moments) -> Moments {
  let mask = vec4u(0x0000ffffu);
  return Moments(m.position & mask, m.scale & mask, m.rotation & mask, m.color & mask);
}

fn newGaussian(dst: u32, parent: u32, child: Gaussian, baseMoments: Moments, shActive: bool) {
  gaussians[dst] = child;
  moments[dst] = baseMoments;
  history[dst] = History();
  if (shActive) {
    if (dst != parent) { bands[dst] = bands[parent]; }
    let mask = vec4u(0x0000ffffu);
    for (var k = 0u; k < SH_SLOTS; k++) {
      bandMoments[dst][k] = bandMoments[parent][k] & mask;
    }
  }
}

fn splitAxes(scores: vec3f, levels: u32) -> vec3u {
  var eta = scores;
  var mask = vec3u(0u);
  for (var level = 0u; level < levels; level++) {
    let xy = select(0u, 1u, eta.y > eta.x);
    let axis = select(xy, 2u, eta.z > eta[xy]);
    mask[axis] = 1u;
    eta[axis] = 0.0;
  }
  return mask;
}

@compute @workgroup_size(PROJECTION_GROUP)
fn splitGaussians(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= max(1u, growth.retained)) { return; }

  let c = candidates[i];
  var granted = 0u;
  if (c.action == CLONE || c.action == JITTER || c.action == GRID) {
    for (; granted < c.levels; granted++) {
      let bin = upgradeBin(c.priority, granted);
      if (c.tickets[granted] >= atomicLoad(&growth.bins[bin][granted])) { break; }
    }
  }

  let onStructure = frame.structureEvery > 0u && frame.step % frame.structureEvery == 0u;
  if (onStructure && granted > 0u && gaussians[i].position.w > log(4.0)) {
    // All children inherit their parent's opacity, including this 0.8 cap.
    gaussians[i].position.w = log(4.0);
    moments[i].position.w &= 0x0000ffffu;
  }
  let shActive = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
  if (granted == 0u || c.action == CLONE) {
    // Only existing parents carry Adam. Their structure window also survives
    // the interleaved AbsGS ticks, even when an upgrade was denied.
    if (onStructure) {
      var cleared: History;
      cleared.updates = history[i].updates;
      history[i] = cleared;
    } else {
      history[i].absGradient = 0.0;
      history[i].views = 0u;
      history[i].blend = 0.0;
    }
    if (granted != 0u) {
      let oldA = opacity(gaussians[i].position.w);
      let newA = clamp(1.0 - sqrt(max(1e-6, 1.0 - oldA)), 1e-4, 1.0 - 1e-4);
      gaussians[i].position.w = log(newA / (1.0 - newA));
      moments[i].position.w &= 0x0000ffffu;
      let baseMoments = clearFirstMoment(moments[i]);
      let dst = atomicAdd(&growth.count, 1u);
      newGaussian(dst, i, gaussians[i], baseMoments, shActive);
    }
    return;
  }

  // One writer owns the entire family. The parent becomes child zero; the
  // rest occupy one contiguous tail reservation, disjoint from every reader.
  let size = 1u << granted;
  let tail = atomicAdd(&growth.count, size - 1u);
  var g = gaussians[i];
  let baseMoments = clearFirstMoment(moments[i]);
  let center = g.position.xyz;
  let sigma = exp(g.scale.xyz);
  let qLen2 = dot(g.rotation, g.rotation);
  let qNorm = select(vec4f(1.0, 0.0, 0.0, 0.0), g.rotation * inverseSqrt(qLen2), qLen2 > 1e-24);
  let rotation = axes(qNorm);
  let scaleBounds = log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE));
  let loScale = vec3f(scaleBounds.x);
  let hiScale = vec3f(scaleBounds.y);
  if (c.action == JITTER) {
    if (g.position.w > log(4.0)) {
      g.position.w = log(4.0);
    }
    g.scale = vec4f(clamp(g.scale.xyz - vec3f(log(1.6)), loScale, hiScale), g.scale.w);
    let seed = c.seed ^ (frame.step * 0x9e3779b9u);
    let delta = rotation * (sigma * (0.65 * splitNoise(seed)));
    g.position = vec4f(center - delta, g.position.w);
    newGaussian(i, i, g, baseMoments, shActive);
    g.position = vec4f(center + delta, g.position.w);
    newGaussian(tail, i, g, baseMoments, shActive);
    return;
  }

  // Binary splits halve sigma and place children at ±sqrt(3)/2 sigma,
  // preserving the parent's covariance along every admitted axis.
  let mask = splitAxes(vec3f(history[i].etaX, history[i].etaY, history[i].etaZ), granted);
  g.scale = vec4f(clamp(g.scale.xyz - vec3f(mask) * log(2.0), loScale, hiScale), g.scale.w);
  let offset = sigma * 0.8660254037844386;
  for (var j = 0u; j < size; j++) {
    let bits = vec3u(j, j >> mask.x, j >> (mask.x + mask.y)) & mask;
    let direction = 2.0 * vec3f(bits) - vec3f(mask);
    g.position = vec4f(center + rotation * (offset * direction), g.position.w);
    newGaussian(select(i, tail + j - 1u, j != 0u), i, g, baseMoments, shActive);
  }
}
`,ga=`
fn addSh3Color(n: vec3f, i: u32) -> vec3f { return vec3f(0.0); }
fn addSh3ColorLoaded(n: vec3f, sh: Bands) -> vec3f { return vec3f(0.0); }
fn addSh3ViewGrad(n: vec3f, sh: Bands, dc: vec3f) -> vec3f { return vec3f(0.0); }
fn updateSh3Bands(i: u32, sh: Bands, shLoaded: bool, n: vec3f, dc3: vec3f,
                  rates: AdamRates, missed: Coast, seed: u32) {}
`,ma=`
fn writeSh3WorldGrad(i: u32, isFirst: bool, hasColor: bool, n: vec3f, dc3: vec3f) {}
fn updateSh3BandsFromWorld(i: u32, bg: Bands, rates: AdamRates, missed: Coast, seed: u32) {}
`,ha=`
fn writeSh3WorldGrad(i: u32, isFirst: bool, hasColor: bool, n: vec3f, dc3: vec3f) {
  if (!hasColor) {
    for (var s = 6u; s < 12u; s++) { worldGradBands[i][s] = vec4f(0.0); }
    return;
  }
  let ba = sh3BasisA(n);
  let bb = sh3BasisB(n);
  let g9 = ba.x * dc3;
  let g10 = ba.y * dc3;
  let g11 = ba.z * dc3;
  let g12 = ba.w * dc3;
  let g13 = bb.x * dc3;
  let g14 = bb.y * dc3;
  let g15 = bb.z * dc3;
  let s6 = vec4f(g9, g10.x);
  let s7 = vec4f(g10.yz, g11.xy);
  let s8 = vec4f(g11.z, g12);
  let s9 = vec4f(g13, g14.x);
  let s10 = vec4f(g14.yz, g15.xy);
  let s11 = vec4f(g15.z, 0.0, 0.0, 0.0);
  if (isFirst) {
    worldGradBands[i][6] = s6;
    worldGradBands[i][7] = s7;
    worldGradBands[i][8] = s8;
    worldGradBands[i][9] = s9;
    worldGradBands[i][10] = s10;
    worldGradBands[i][11] = s11;
  } else {
    worldGradBands[i][6] += s6;
    worldGradBands[i][7] += s7;
    worldGradBands[i][8] += s8;
    worldGradBands[i][9] += s9;
    worldGradBands[i][10] += s10;
    worldGradBands[i][11] += s11;
  }
}

fn updateSh3BandsFromWorld(i: u32, bg: Bands, rates: AdamRates, missed: Coast, seed: u32) {
  let emptySh = Bands();
  let stepF = f32(frame.step);
  let w3 = bandWarmup(stepF, frame.sh3Start);
  let mw3 = select(1.0, bandWarmup(missed.meanStep, frame.sh3Start), missed.meanStep > 0.0);
  let r3 = vec4f(rates.rest * w3);
  let mr3 = vec4f(missed.rates.rest * mw3);
  let v3 = select(0.0, 1e-15, frame.step > frame.sh3Start);
  let f3 = vec4f(v3);
  updateBandSlot(i, 6u, emptySh, false, bg[6], r3, mr3, rates.epsilon, missed, seed + 40u, f3);
  updateBandSlot(i, 7u, emptySh, false, bg[7], r3, mr3, rates.epsilon, missed, seed + 44u, f3);
  updateBandSlot(i, 8u, emptySh, false, bg[8], r3, mr3, rates.epsilon, missed, seed + 48u, f3);
  updateBandSlot(i, 9u, emptySh, false, bg[9], r3, mr3, rates.epsilon, missed, seed + 52u, f3);
  updateBandSlot(i, 10u, emptySh, false, bg[10], r3, mr3, rates.epsilon, missed, seed + 56u, f3);
  updateBandSlot(i, 11u, emptySh, false, bg[11], r3, mr3, rates.epsilon, missed, seed + 60u, vec4f(v3, 0.0, 0.0, 0.0));
}
`,ot=256,va=40,ya=64,ba=24,lt=128;function xn(e,n){const t=Math.min(25,Math.min(zn,Math.max(1,Math.floor(n/30))));return e<=t||e%t===0||e%zn===0||e===n}function wn(e){return(n,t,a)=>{const i=n.beginComputePass(a);e(i,t),i.end()}}async function xa(e){const{device:n,capacity:t,frame:a,params:i,projected:l,gradients:r,activeIds:s,activeDispatch:d}=e,o=e.batchViews>1,c=e.shDegree===3,f=Ve(e.shDegree),p=n.createShaderModule({label:"Gaussian projection, Adam and density control",code:`${cn(e.shDegree)}
      const SCORE_BINS = ${ot}u;
      ${At}
      ${c?da:ga}
      ${ua}
      ${o?`${c?ha:ma}
${fa}`:""}
      ${pa}`}),u=e.createBuffer({label:"Gaussian packed Adam moments",size:t*Me,usage:GPUBufferUsage.STORAGE}),g=e.createBuffer({label:e.shDegree===0?"Gaussian SH packed Adam moments (unused)":"Gaussian SH packed Adam moments",size:e.shDegree===0?Rn:t*f,usage:GPUBufferUsage.STORAGE}),S=e.createBuffer({label:"Gaussian optimization and growth history",size:t*va,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),b=e.createBuffer({label:"Gaussian growth counts and score histogram",size:(6+ot*3)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),x=e.createBuffer({label:"Lazy-Adam coast lookup table",size:ba*ya,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.UNIFORM}),O=Math.ceil(t/lt)*lt,w=o?e.createBuffer({label:"Batch world-space core gradients",size:t*Me,usage:GPUBufferUsage.STORAGE}):void 0,C=o?e.createBuffer({label:e.shDegree===0?"Batch world-space SH gradients (unused)":"Batch world-space SH gradients",size:e.shDegree===0?Rn:t*f,usage:GPUBufferUsage.STORAGE}):void 0,v=o?e.createBuffer({label:"Batch active Gaussian indices",size:O*4,usage:GPUBufferUsage.STORAGE}):void 0,P=o?e.createBuffer({label:"Batch active Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST}):void 0,h={0:a,1:i,2:l,3:r,4:u,5:S,6:b,7:l,8:r,9:e.stats,13:e.bands,14:g,15:x,16:s,17:d,18:x};o&&(h[19]=w,h[20]=C,h[21]=v,h[22]=P);async function G(T,...U){return Un(n,p,T,U.map(M=>{const F=h[M];if(!F)throw new Error(`Missing projection buffer for binding ${M}`);return{binding:M,buffer:F,type:M===0||M===18?"uniform":"storage",dynamic:M===0,size:M===0?Oe:void 0}}),a)}async function _(T,...U){const M=await G(T,...U);return(F,le,E)=>{M(F,E),le===void 0?F.dispatchWorkgroups(1):Je(F,le)}}const[R,y,L,j,Z,V,X,ee,q,$,B,m,k]=await Promise.all([_("projectGaussians",0,1,2,3,13,16,17),_("prepareCoast",0,15,17),_("finalizeActiveDispatch",0,16,17),_("updateGaussians",0,1,2,3,4,5,13,14,18),G("updateActiveGaussians",0,1,2,3,4,5,13,14,16,18),_("resetOpacity",0,1,4,5),_("classifyGaussians",0,1,5,6,7),_("budgetGrowth",0,6),_("collectVacancies",0,1,6,7,8),_("compactGaussians",0,1,4,5,6,7,8,13,14),_("splitGaussians",0,1,4,5,6,7,13,14),_("publishGrowth",0,6,9),o?Promise.all([_("clearActiveDispatch",17),_("clearBatchActive",22),_("finalizeBatchActiveDispatch",0,21,22),G("accumulateWorldGrads",0,1,2,3,5,13,16,19,20,21,22),G("applyBatchAdam",0,1,4,5,13,14,18,19,20,21),_("applyBatchAdamFull",0,1,4,5,13,14,18,19,20)]):Promise.resolve(void 0)]),z=()=>{},D=k?(T,U)=>k[0](T,void 0,U):(T,U)=>y(T,void 0,U),H=k?(T,U)=>k[1](T,void 0,U):z,ne=(T,U)=>{L(T,void 0,U)},ae=k?(T,U,M=!1)=>{M||L(T,void 0,U),k[3](T,U),T.dispatchWorkgroupsIndirect(d,0)}:z,N=k?(T,U)=>{k[2](T,void 0,U),k[4](T,U),T.dispatchWorkgroupsIndirect(P,0)}:z,Y=k?(T,U,M)=>{k[5](T,U,M)}:z,A=(T,U,M,F)=>{y(T,void 0,F)},Q=(T,U,M=!1)=>{M||L(T,void 0,U),Z(T,U),T.dispatchWorkgroupsIndirect(d,0)},J=(T,U,M,F,le=!1,E)=>{le||A(T,M,F,E),j(T,U,E)},re=T=>{T.clearBuffer(b)},ie=(T,U,M)=>(X(T,U,M),ee(T,void 0,M),q(T,U,M),$(T,U,M),B(T,U,M),m(T,void 0,M),e.stats);return{project:wn(R),projectInPass:(T,U,M)=>R(T,U,M),finalizeActiveInPass:ne,clearActiveInPass:D,prepareCoastInPass:A,update:wn((T,U)=>{U!==void 0&&J(T,U)}),updateInPass:(T,U,M,F,le,E)=>J(T,U,M,F,le,E),updateActiveInPass:Q,clearBatchActiveInPass:H,accumulateWorldGradsInPass:ae,applyBatchAdamInPass:N,applyBatchAdamFullInPass:Y,reset:wn(V),resetInPass:(T,U,M)=>V(T,U,M),history:S,clearGrowth:re,growInPass:ie,grow(T,U){re(T);const M=T.beginComputePass();return ie(M,U),M.end(),T.copyBufferToBuffer(e.stats,Ge-4,a,qe,4),e.stats}}}const wa=`struct TileCursors {
  mode: u32,
  positions: array<atomic<u32>>,
}

struct SortJob {
  start: u32,   // base of the tile, not the run
  length: u32,
  offset: u32,  // first output in the tile handled by this workgroup
  level: u32,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read_write> cursors: TileCursors;
@group(0) @binding(3) var<storage, read_write> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read_write> ranges: array<vec2u>;
@group(0) @binding(5) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(6) var<storage, read_write> commands: array<vec4u>;
@group(0) @binding(7) var<storage, read_write> jobs: array<SortJob>;
@group(0) @binding(8) var<storage, read_write> scratch: array<vec2u>;
@group(0) @binding(9) var<storage, read_write> tileOrder: array<u32>;
@group(0) @binding(10) var<storage, read_write> rasterDispatch: array<u32>;
@group(0) @binding(11) var<storage, read> activeIds: array<u32>;

// The minimum Mahalanobis distance to the tile is zero inside, otherwise
// it lies on a facing edge. Minimize along both edges and clamp to the box.
// l is the subtraction-free lower-triangular Cholesky factor of Q = L * L^T.
fn overlapsTile(lo: vec2f, hi: vec2f, l: vec3f, slopes: vec2f, limit: f32) -> bool {
  let edge = clamp(vec2f(0.0), lo, hi);
  let along = clamp(slopes * edge.yx, lo, hi);
  let x = vec2f(edge.x, along.x);
  let y = vec2f(along.y, edge.y);
  let u = l.x * x + l.y * y;
  let v = l.z * y;
  let distanceSq = u * u + v * v;
  // Conservative at the support boundary using exact whitened coordinates.
  return any(distanceSq <= vec2f(limit));
}

fn visitTile(tile: u32, key: vec2u, emit: bool) {
  let index = atomicAdd(&cursors.positions[tile], 1u);
  if (emit) {
    pairs[index] = key;
  }
}

struct Footprint {
  key: vec2u,
  first: vec2u,
  extent: vec2u,
  center: vec2f,
  conic: vec3f,
  limit: f32,
  slopes: vec2f,
}

// At most one deferred footprint per lane. Keep its intersection data on chip
// so the team never has to fetch the projected Gaussian again.
var<workgroup> wide: array<Footprint, GROUP_SIZE>;
var<workgroup> wideCount: atomic<u32>;
const TEAM_SIZE = 32u;

fn testTile(f: Footprint, tile: vec2u, size: vec2f) -> bool {
  let corner = vec2f(tile) * 16.0;
  let lower = corner + 0.5 - f.center;
  let upper = min(corner + 16.0, size) - 0.5 - f.center;
  return overlapsTile(lower, upper, f.conic, f.slopes, f.limit);
}

// Scratch holds full depth bits and [first tile:16 | 4x4 hits:16].
// Tile counts fit well under 65,535; 0xffff is reserved for deferred wide boxes.
const WIDE_TAG = 0xffffu;

fn countOrDefer(id: u32, size: vec2f, columns: u32) -> vec2u {
  let g = projected[id];
  if (g.center.z <= 0.0) { return vec2u(0u); }
  let center = g.center.xy;
  let radius = vec2f(g.center.w, g.conic.w);
  let lo = center - radius;
  let hi = center + radius;
  if (any(hi < vec2f(0.0)) || any(lo >= size)) { return vec2u(0u); }
  let first = vec2u(max(lo, vec2f(0.0))) >> vec2u(4u);
  let last = vec2u(min(hi, size - 0.5)) >> vec2u(4u);
  let base = first.y * columns + first.x;
  // Positive f32 bit patterns preserve the full depth order as unsigned keys.
  let depth = bitcast<u32>(g.center.z);
  if (all(first == last) && base < WIDE_TAG) {
    atomicAdd(&cursors.positions[base], 1u);
    return vec2u(depth, (base << 16u) | 1u);
  }
  let l = g.conic.xyz;
  let denom = l.y * l.y + l.z * l.z;
  let slopes = vec2f(-l.y / l.x, select(0.0, -(l.x * l.y) / denom, denom > 0.0));
  let limit = (2.0 * log(255.0 * g.color.w) + 0.005) * 1.001;
  let extent = last - first + vec2u(1u);
  let f = Footprint(vec2u(depth, id), first, extent, center, l, limit, slopes);
  if (base >= WIDE_TAG || extent.x > 4u || extent.y > 4u) {
    wide[atomicAdd(&wideCount, 1u)] = f;
    return vec2u(0u, WIDE_TAG << 16u);
  }
  // Fixed 4x4 row-major bitmask: bit (dy << 2) | dx eliminates shift packing and division.
  var hits = 0u;
  for (var dy = 0u; dy < extent.y; dy++) {
    var bit = 1u << (dy << 2u);
    let y = first.y + dy;
    for (var dx = 0u; dx < extent.x; dx++) {
      let x = first.x + dx;
      if (testTile(f, vec2u(x, y), size)) {
        atomicAdd(&cursors.positions[y * columns + x], 1u);
        hits |= bit;
      }
      bit <<= 1u;
    }
  }
  return vec2u(depth, (base << 16u) | hits);
}

fn visitSplat(id: u32, size: vec2f, columns: u32, emit: bool) {
  visitSplatCompact(id, id, size, columns, emit);
}

fn visitSplatCompact(compactIdx: u32, splatId: u32, size: vec2f, columns: u32, emit: bool) {
  if (emit) {
    let cached = scratch[compactIdx];
    let base = cached.y >> 16u;
    if (base != WIDE_TAG) {
      var hits = cached.y & 0xffffu;
      if (hits == 1u) {
        visitTile(base, vec2u(cached.x, splatId), true);
        return;
      }
      while (hits != 0u) {
        let bit = firstTrailingBit(hits);
        let tile = base + (bit >> 2u) * columns + (bit & 3u);
        visitTile(tile, vec2u(cached.x, splatId), true);
        hits &= hits - 1u;
      }
      return;
    }
  }
  let coverage = countOrDefer(splatId, size, columns);
  if (!emit) { scratch[compactIdx] = coverage; }
}

// Clear per-step tile cursors, mode flag, and stats[0..1] inside the compute pass.
@compute @workgroup_size(ALLOC_GROUP)
fn clearFrame(@builtin(local_invocation_index) lane: u32) {
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  if (lane == 0u) {
    cursors.mode = 0u;
    atomicStore(&stats[0], 0u);
    atomicStore(&stats[1], 0u);
  }
  for (var i = lane; i < tiles; i += ALLOC_GROUP) {
    atomicStore(&cursors.positions[i], 0u);
  }
}

// Clear only cursors and mode flag so stats[0..1] accumulate across micro-views in B > 1 mode.
@compute @workgroup_size(ALLOC_GROUP)
fn clearCursors(@builtin(local_invocation_index) lane: u32) {
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  if (lane == 0u) {
    cursors.mode = 0u;
  }
  for (var i = lane; i < tiles; i += ALLOC_GROUP) {
    atomicStore(&cursors.positions[i], 0u);
  }
}

fn processWideBoxes(lane: u32, size: vec2f, columns: u32, emit: bool) {
  let count = atomicLoad(&wideCount);
  let local = lane % TEAM_SIZE;
  for (var j = lane / TEAM_SIZE; j < count; j += GROUP_SIZE / TEAM_SIZE) {
    let f = wide[j];
    let w = f.extent.x;
    let h = f.extent.y;
    if (w <= 4u) {
      for (var y = local; y < h; y += TEAM_SIZE) {
        let ty = f.first.y + y;
        let rowBase = ty * columns;
        for (var x = 0u; x < w; x++) {
          let tx = f.first.x + x;
          if (testTile(f, vec2u(tx, ty), size)) {
            visitTile(rowBase + tx, f.key, emit);
          }
        }
      }
    } else {
      let stepY = TEAM_SIZE / w;
      let stepX = TEAM_SIZE - stepY * w;
      var y = local / w;
      var x = local - y * w;
      while (y < h) {
        let tile = f.first + vec2u(x, y);
        if (testTile(f, tile, size)) {
          visitTile(tile.y * columns + tile.x, f.key, emit);
        }
        x += stepX;
        y += stepY;
        if (x >= w) {
          x -= w;
          y += 1u;
        }
      }
    }
  }
}

// Only wide boxes (>4 cols or >4 rows) repeat the intersection test. Both passes
// use the same compiled team path so their counts agree at the support boundary.
@compute @workgroup_size(GROUP_SIZE)
fn visitTiles(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let size = vec2f(f32(frame.width), f32(frame.height));
  let columns = (frame.width + 15u) / 16u;
  let mode = cursors.mode;
  let emit = mode == 1u;
  if (id.x < frame.count && mode != 2u) {
    visitSplat(id.x, size, columns, emit);
  }
  workgroupBarrier();
  processWideBoxes(lane, size, columns, emit);
}

// Indirect visible-only variant: dispatches over finalized activeIds and indexes
// compact scratch[id.x], skipping all culled Gaussians in both count and emit passes.
@compute @workgroup_size(GROUP_SIZE)
fn visitTilesActive(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  let size = vec2f(f32(frame.width), f32(frame.height));
  let columns = (frame.width + 15u) / 16u;
  let mode = cursors.mode;
  let emit = mode == 1u;
  if (mode != 2u) {
    let splatId = activeIds[id.x];
    if (splatId != 0xffffffffu && splatId < frame.count) {
      visitSplatCompact(id.x, splatId, size, columns, emit);
    }
  }
  workgroupBarrier();
  processWideBoxes(lane, size, columns, emit);
}

// ceil(log2(ceil(n / RUN_SIZE))) for n >= 1.
fn mergeLevels(n: u32) -> u32 {
  return 32u - countLeadingZeros((n - 1u) / RUN_SIZE);
}

// Descending log2 bucket: 0 = heaviest, 30 = smallest non-empty, 31 = empty.
fn tileBucket(n: u32) -> u32 {
  if (n == 0u) { return 31u; }
  let msb = 31u - countLeadingZeros(n); // 0..31
  return 30u - min(30u, msb);
}

var<workgroup> sums: array<u32, 2u * ALLOC_GROUP>;
var<workgroup> runCounts: array<atomic<u32>, LEVELS>;
var<workgroup> runHeads: array<atomic<u32>, LEVELS>;
var<workgroup> tileBuckets: array<atomic<u32>, 32>;
var<workgroup> tileHeads: array<atomic<u32>, 32>;

@compute @workgroup_size(ALLOC_GROUP)
fn allocateTiles(@builtin(local_invocation_index) lane: u32) {
  // At most 80 x 80 tiles. Scan one subtotal per lane in a single workgroup.
  let tiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let batch = (tiles + ALLOC_GROUP - 1u) / ALLOC_GROUP;
  let first = lane * batch;
  let last = min(first + batch, tiles);
  var subtotal = 0u;
  for (var i = first; i < last; i++) {
    subtotal += atomicLoad(&cursors.positions[i]);
  }
  sums[lane] = subtotal;
  var inclusive = subtotal;
  var bank = 0u;
  workgroupBarrier();
  let lanes = min(tiles, ALLOC_GROUP);
  if (lane >= 1u) { inclusive = min(inclusive + sums[bank + lane - 1u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 2u) { inclusive = min(inclusive + sums[bank + lane - 2u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 4u) { inclusive = min(inclusive + sums[bank + lane - 4u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 8u) { inclusive = min(inclusive + sums[bank + lane - 8u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 16u) { inclusive = min(inclusive + sums[bank + lane - 16u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 32u) { inclusive = min(inclusive + sums[bank + lane - 32u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 64u) { inclusive = min(inclusive + sums[bank + lane - 64u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();
  if (lane >= 128u) { inclusive = min(inclusive + sums[bank + lane - 128u], MAX_PAIRS + 1u); }
  bank = ALLOC_GROUP - bank;
  sums[bank + lane] = inclusive;
  workgroupBarrier();

  // Reject the whole frame on pool exhaustion. No writes beyond the pool,
  // no partial ranges exposed to raster, and the batch's sticky flag survives.
  let overflow = sums[bank + lanes - 1u] > MAX_PAIRS;
  if (lane == 0u) {
    cursors.mode = select(1u, 2u, overflow);
    if (overflow) { atomicStore(&stats[2], 1u); }
  }
  var start = select(inclusive - subtotal, 0u, overflow);
  for (var i = first; i < last; i++) {
    let n = select(atomicLoad(&cursors.positions[i]), 0u, overflow);
    atomicStore(&cursors.positions[i], start);
    ranges[i] = vec2u(start, start + n);
    start += n;
    if (n > 1u) {
      atomicAdd(&runCounts[mergeLevels(n)], (n + RUN_SIZE - 1u) / RUN_SIZE);
    }
    atomicAdd(&tileBuckets[tileBucket(n)], 1u);
  }
  workgroupBarrier();

  // Put tiles requiring more merges first. Every pass then consumes a shorter
  // prefix of one compact work list; empty and singleton tiles never enter it.
  if (lane < LEVELS) {
    var preceding = 0u;
    for (var level = lane + 1u; level < LEVELS; level++) {
      preceding += atomicLoad(&runCounts[level]);
    }
    atomicStore(&runHeads[lane], preceding);
    commands[lane] = vec4u(preceding + atomicLoad(&runCounts[lane]), 1u, 1u, 0u);
  }
  if (lane < 32u) {
    var tilePreceding = 0u;
    for (var b = 0u; b < lane; b++) {
      tilePreceding += atomicLoad(&tileBuckets[b]);
    }
    atomicStore(&tileHeads[lane], tilePreceding);
    if (lane == 0u) {
      let nonEmpty = tiles - atomicLoad(&tileBuckets[31]);
      rasterDispatch[0] = nonEmpty;
      rasterDispatch[1] = 1u;
      rasterDispatch[2] = 1u;
      rasterDispatch[3] = tiles;
      rasterDispatch[4] = nonEmpty * 2u;
      rasterDispatch[5] = 1u;
      rasterDispatch[6] = 1u;
      rasterDispatch[7] = tiles;
    }
  }
  workgroupBarrier();
  for (var i = first; i < last; i++) {
    let span = ranges[i];
    let n = span.y - span.x;
    let rank = atomicAdd(&tileHeads[tileBucket(n)], 1u);
    tileOrder[rank] = i;
    if (n > 1u) {
      let runs = (n + RUN_SIZE - 1u) / RUN_SIZE;
      let base = atomicAdd(&runHeads[mergeLevels(n)], runs);
      for (var j = 0u; j < runs; j++) {
        jobs[base + j] = SortJob(span.x, n, j * RUN_SIZE, 0u);
      }
    }
  }
}
`,Sa=`var<workgroup> currentJob: SortJob;
var<workgroup> keys: array<vec2u, RUN_SIZE>;
var<workgroup> cuts: array<u32, 2>;

fn loadJob(group: u32, lane: u32) -> SortJob {
  if (lane == 0u) { currentJob = jobs[group]; }
  return workgroupUniformLoad(&currentJob);
}

// Tie-break by splat index: every key in a tile is unique, irrespective of
// the order in which the scatter atomics completed.
fn earlier(a: vec2u, b: vec2u) -> bool {
  return a.x < b.x || (a.x == b.x && a.y < b.y);
}

// Merge two runs in workgroup memory. Each item searches only the opposite
// run, so every lane owns a distinct output and a merge needs just one barrier.
fn mergedRank(key: vec2u, base: u32, i: u32, left: u32, n: u32) -> u32 {
  var lo = select(0u, left, i < left);
  var hi = select(left, n, i < left);
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    if (earlier(keys[base + mid], key)) { lo = mid + 1u; }
    else { hi = mid; }
  }
  return i + lo - left;
}

fn storeKey(i: u32, key: vec2u, toScratch: bool) {
  if (toScratch) { scratch[i] = key; }
  else { pairs[i] = key; }
}

const_assert RUN_SIZE == 4u * SORT_GROUP;

// Scalar register-blocked bitonic sort (4 keys/thread, zero pointers or local arrays)
// utilizing all 256 threads in SORT_GROUP for full 1024-element runs.
struct Quad { a: vec2u, b: vec2u, c: vec2u, d: vec2u }

fn merge4(q: Quad, asc: bool) -> Quad {
  var a = q.a; var b = q.b; var c = q.c; var d = q.d;
  if (select(earlier(a, c), earlier(c, a), asc)) { let t = a; a = c; c = t; }
  if (select(earlier(b, d), earlier(d, b), asc)) { let t = b; b = d; d = t; }
  if (select(earlier(a, b), earlier(b, a), asc)) { let t = a; a = b; b = t; }
  if (select(earlier(c, d), earlier(d, c), asc)) { let t = c; c = d; d = t; }
  return Quad(a, b, c, d);
}

fn sort4(q: Quad, asc4: bool) -> Quad {
  var a = q.a; var b = q.b; var c = q.c; var d = q.d;
  if (earlier(b, a)) { let t = a; a = b; b = t; }
  if (earlier(c, d)) { let t = c; c = d; d = t; }
  return merge4(Quad(a, b, c, d), asc4);
}

@compute @workgroup_size(SORT_GROUP)
fn sortRuns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = loadJob(group.x, lane);
  let start = job.start + job.offset;
  let n = min(job.length - job.offset, RUN_SIZE);
  if (n == 0u) { return; }
  // Choose the first bank per tile so every tile finishes in pairs without a copy.
  let toScratch = (mergeLevels(job.length) & 1u) != 0u;
  if (n == 1u) {
    if (lane == 0u) { storeKey(start, pairs[start], toScratch); }
    return;
  }
  if (n == 2u) {
    if (lane == 0u) {
      let a = pairs[start];
      let b = pairs[start + 1u];
      if (earlier(b, a)) {
        storeKey(start, b, toScratch);
        storeKey(start + 1u, a, toScratch);
      } else {
        storeKey(start, a, toScratch);
        storeKey(start + 1u, b, toScratch);
      }
    }
    return;
  }
  // Cap bitonic sort to the next power of two >= n (4..1024).
  let sortSize = 1u << (32u - countLeadingZeros(n - 1u));
  let blockCount = sortSize >> 2u;
  let base = lane << 2u;
  if (lane < blockCount) {
    let lastIdx = n - 1u;
    let a = select(vec2u(0xffffffffu), pairs[start + min(base, lastIdx)], base < n);
    let b = select(vec2u(0xffffffffu), pairs[start + min(base + 1u, lastIdx)], base + 1u < n);
    let c = select(vec2u(0xffffffffu), pairs[start + min(base + 2u, lastIdx)], base + 2u < n);
    let d = select(vec2u(0xffffffffu), pairs[start + min(base + 3u, lastIdx)], base + 3u < n);
    let q = sort4(Quad(a, b, c, d), (base & 4u) == 0u);
    if (sortSize == 4u) {
      if (base < n) { storeKey(start + base, q.a, toScratch); }
      if (base + 1u < n) { storeKey(start + base + 1u, q.b, toScratch); }
      if (base + 2u < n) { storeKey(start + base + 2u, q.c, toScratch); }
      if (base + 3u < n) { storeKey(start + base + 3u, q.d, toScratch); }
    } else {
      keys[base] = q.a;
      keys[base + 1u] = q.b;
      keys[base + 2u] = q.c;
      keys[base + 3u] = q.d;
    }
  }
  let halfSort = sortSize >> 1u;
  if (sortSize > 4u) {
    workgroupBarrier();
    for (var k = 8u; k <= sortSize; k <<= 1u) {
    for (var j = k >> 1u; j >= 4u; j >>= 1u) {
      let mask = j - 1u;
      for (var t = lane; t < halfSort; t += SORT_GROUP) {
        let idx = ((t & (0xffffffffu ^ mask)) << 1u) | (t & mask);
        let ixj = idx ^ j;
        let a = keys[idx];
        let b = keys[ixj];
        let ascending = (idx & k) == 0u;
        if (select(earlier(a, b), earlier(b, a), ascending)) {
          keys[idx] = b;
          keys[ixj] = a;
        }
      }
      workgroupBarrier();
    }
    if (lane < blockCount) {
      let q = merge4(Quad(keys[base], keys[base + 1u], keys[base + 2u], keys[base + 3u]), (base & k) == 0u);
      if (k == sortSize) {
        if (base < n) { storeKey(start + base, q.a, toScratch); }
        if (base + 1u < n) { storeKey(start + base + 1u, q.b, toScratch); }
        if (base + 2u < n) { storeKey(start + base + 2u, q.c, toScratch); }
        if (base + 3u < n) { storeKey(start + base + 3u, q.d, toScratch); }
      } else {
        keys[base] = q.a;
        keys[base + 1u] = q.b;
        keys[base + 2u] = q.c;
        keys[base + 3u] = q.d;
      }
    }
    if (k < sortSize) { workgroupBarrier(); }
  }
  }
}

fn readKey(i: u32, fromScratch: bool) -> vec2u {
  if (fromScratch) { return scratch[i]; }
  return pairs[i];
}

// How many of the first k outputs come from the left run? Two such cuts
// restrict a workgroup to exactly RUN_SIZE input items, even on dense tiles.
fn diagonal(start: u32, left: u32, right: u32, k: u32, fromScratch: bool) -> u32 {
  var lo = k - min(k, right);
  var hi = min(k, left);
  while (lo < hi) {
    let mid = (lo + hi) >> 1u;
    let a = readKey(start + mid, fromScratch);
    let b = readKey(start + left + k - mid - 1u, fromScratch);
    if (earlier(a, b)) { lo = mid + 1u; }
    else { hi = mid; }
  }
  return lo;
}

@compute @workgroup_size(SORT_GROUP)
fn mergeRuns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let job = loadJob(group.x, lane);
  let width = RUN_SIZE << min(job.level, 20u);
  let fromScratch = ((mergeLevels(job.length) - job.level) & 1u) != 0u;
  let first = job.offset & ~(2u * width - 1u);
  let start = job.start + first;
  let size = min(job.length - first, 2u * width);
  let left = min(width, size);
  let k = job.offset - first;
  let n = min(RUN_SIZE, size - k);
  if (lane == 0u) { jobs[group.x].level = job.level + 1u; }
  if (lane < 2u) {
    cuts[lane] = diagonal(start, left, size - left, k + lane * n, fromScratch);
  }
  workgroupBarrier();
  let a = cuts[0];
  let aCount = cuts[1] - a;
  let b = left + k - a;
  for (var i = lane; i < n; i += SORT_GROUP) {
    let src = select(b + i - aCount, a + i, i < aCount);
    keys[i] = readKey(start + src, fromScratch);
  }
  workgroupBarrier();

  // Keep per-lane keys and ranks in scalar registers (4 items/lane at 256 threads)
  // to avoid dynamic array indexing / local-memory spills, then scatter back into
  // dead keys[0..n-1] for one coalesced global store.
  var k0 = vec2u(0u);
  var k1 = vec2u(0u);
  var k2 = vec2u(0u);
  var k3 = vec2u(0u);
  var r0 = RUN_SIZE;
  var r1 = RUN_SIZE;
  var r2 = RUN_SIZE;
  var r3 = RUN_SIZE;
  let i0 = lane;
  if (i0 < n) {
    k0 = keys[i0];
    r0 = mergedRank(k0, 0u, i0, aCount, n);
  }
  let i1 = lane + SORT_GROUP;
  if (i1 < n) {
    k1 = keys[i1];
    r1 = mergedRank(k1, 0u, i1, aCount, n);
  }
  let i2 = lane + 2u * SORT_GROUP;
  if (i2 < n) {
    k2 = keys[i2];
    r2 = mergedRank(k2, 0u, i2, aCount, n);
  }
  let i3 = lane + 3u * SORT_GROUP;
  if (i3 < n) {
    k3 = keys[i3];
    r3 = mergedRank(k3, 0u, i3, aCount, n);
  }
  workgroupBarrier();
  if (r0 < n) { keys[r0] = k0; }
  if (r1 < n) { keys[r1] = k1; }
  if (r2 < n) { keys[r2] = k2; }
  if (r3 < n) { keys[r3] = k3; }
  workgroupBarrier();
  let outBase = job.start + job.offset;
  for (var i = lane; i < n; i += SORT_GROUP) {
    storeKey(outBase + i, keys[i], !fromScratch);
  }
}
`,Xe=1024,_a=256,ka=256,Ye=16;async function Aa(e){const{device:n,capacity:t,maxTiles:a,frame:i,projected:l,stats:r,activeIds:s}=e,d=Math.min(n.limits.maxStorageBufferBindingSize,n.limits.maxBufferSize),o=Math.max(1,Math.floor(d/8)),c=Le()?1<<22:1<<24,f=Math.min(t*a,Math.max(131072,t*24),c,o),p=1+Math.ceil(Math.log2(Math.ceil(t/Xe))),u=n.createShaderModule({label:"Gaussian tile binning and segmented depth sort",code:`${He}
      const GROUP_SIZE = PROJECTION_GROUP;
      const ALLOC_GROUP = ${_a}u;
      const SORT_GROUP = ${ka}u;
      const RUN_SIZE = ${Xe}u;
      const LEVELS = ${p}u;
      const MAX_PAIRS = ${f}u;
      ${wa}
      ${Sa}`}),g=(B,m,k=0)=>e.createBuffer({label:B,size:m,usage:GPUBufferUsage.STORAGE|k}),S=g("Tile cursors",(1+a)*4,GPUBufferUsage.COPY_DST),b=g("Depth-sorted Gaussian pairs",f*8,GPUBufferUsage.COPY_SRC),x=g("Tile ranges",a*8,GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST),O=g("Tile sort dispatches",p*Ye,GPUBufferUsage.INDIRECT),w=g("Tile sort jobs",(a+Math.floor(f/Xe))*16),C=g("Tile merge scratch",(t>64?f:t)*8),v=g("Tile schedule order",a*4),P=g("Raster indirect dispatch",2*Ye,GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),h=[i,l,S,b,x,r,O,w,C,v,P,s],G=["uniform","read-only-storage","storage","storage","storage","storage","storage","storage","storage","storage","storage","read-only-storage"],_=(B,m,k=u)=>Un(n,k,B,m.map(z=>({binding:z,buffer:h[z],type:G[z],dynamic:G[z]==="uniform",size:G[z]==="uniform"?Oe:void 0})),i),[R,y,L,j,Z,V,X]=await Promise.all([_("clearFrame",[0,2,5]),e.batchViews>1?_("clearCursors",[0,2]):Promise.resolve(void 0),_("visitTiles",[0,1,2,3,8]),_("visitTilesActive",[0,1,2,3,8,11]),_("allocateTiles",[0,2,4,5,6,7,9,10]),_("sortRuns",[3,7,8]),_("mergeRuns",[3,7,8])]);function ee(B,m,k,z){const D=Math.ceil(k/16)*Math.ceil(z/16);if(!m){B.clearBuffer(x,0,D*8),B.clearBuffer(P,0,2*Ye);return}B.clearBuffer(S,0,(1+D)*4)}function q(B,m,k=!0){!k&&y?y(B,m):R(B,m),B.dispatchWorkgroups(1)}function $(B,m,k,z){if(!m)return;z&&z.ids===s?(j(B,k),B.dispatchWorkgroupsIndirect(z.dispatch,0),Z(B,k),B.dispatchWorkgroups(1),j(B,k),B.dispatchWorkgroupsIndirect(z.dispatch,0)):(L(B,k),Je(B,m),Z(B,k),B.dispatchWorkgroups(1),L(B,k),Je(B,m));const D=typeof m=="number"?m:t;if(D>1&&(V(B),B.dispatchWorkgroupsIndirect(O,0),D>Xe)){X(B);let H=Ye;for(let ne=Xe;ne<D;ne*=2)B.dispatchWorkgroupsIndirect(O,H),H+=Ye}}return{pairs:b,ranges:x,scratch:C,tileOrder:v,rasterDispatch:P,clear:ee,clearInPass:q,dispatch:$,bin(B,m,k,z){if(ee(B,m,k,z),!m)return;const D=B.beginComputePass();$(D,m),D.end()}}}const Mn=`const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STOP_T = 1e-4;

struct Ray {
  mask: vec2u,          // union of accepted bits across all 4 pixels in final batch
  base: u32,            // final batch start index
  xy: u32,              // cell.x | (cell.y << 16u) (top-left of 2x2 cell)
  lastHitPlus1: vec4u,  // per-pixel (base + k + 1u) of last accepted splat (0u if none/invalid)
  g0_t0: vec4f,         // xyz = grad pixel (x,y),     w = final T pixel (x,y)
  g1_t1: vec4f,         // xyz = grad pixel (x+1,y),   w = final T pixel (x+1,y)
  g2_t2: vec4f,         // xyz = grad pixel (x,y+1),   w = final T pixel (x,y+1)
  g3_t3: vec4f,         // xyz = grad pixel (x+1,y+1), w = final T pixel (x+1,y+1)
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read> photographs: array<u32>;
@group(0) @binding(5) var<storage, read_write> gradients: array<Gradient>;
@group(0) @binding(6) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> masks: array<vec2u>;
@group(0) @binding(8) var<storage, read_write> image: array<f32>;
@group(0) @binding(9) var<storage, read_write> rays: array<Ray>;
@group(0) @binding(10) var<storage, read> tileOrder: array<u32>;
@group(0) @binding(12) var<storage, read> viewExposures: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> exposureGrad: array<atomic<i32>>;

struct TileSplat {
  center: vec2f,
  halfLimit: f32,
  qLimit: f32,   // packed into free 4-byte padding at offset 12 (size remains 48 B)
  lower: vec3f,
  id: u32,
  color: vec4f,
}

var<workgroup> tileRange: vec2u;
var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> stopped: atomic<u32>;
var<workgroup> tileDone: u32;

fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  // Read subtraction-free Cholesky factor L directly from Projected.conic.xyz.
  var lower = p.conic.xyz;
  var halfLimit = 0.0;
  var qLimit = 0.0;
  if (forward) {
    // p.conic.w = sqrt(2*ln(255*alpha) * cov.z) + 0.01; add 3.5 for half-tile rows.
    halfLimit = p.conic.w + 3.5;
    // Keep L unscaled so q = dot(w, w) matches bins.wgsl and backward() bit-for-bit.
    qLimit = 2.0 * log(255.0 * p.color.w) + 0.0002;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, qLimit, lower, id, p.color);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

// Planar f32 storage (3 planes for image) preserves full f32 precision for
// finite-difference tests while coalescing per-channel writes.
fn loadRgb(index: u32, pixels: u32) -> vec3f {
  return vec3f(image[index], image[pixels + index], image[2u * pixels + index]);
}

fn storeRgb(index: u32, pixels: u32, rgb: vec3f) {
  image[index] = rgb.r;
  image[pixels + index] = rgb.g;
  image[2u * pixels + index] = rgb.b;
}

@compute @workgroup_size(8, 8)
fn render(@builtin(workgroup_id) tile: vec3u,
          @builtin(local_invocation_id) lid: vec3u, @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let tileCols = (dims.x + 15u) / 16u;
  let totalTiles = tileCols * ((dims.y + 15u) / 16u);
  let index = tileOrder[tile.x];
  let validTile = index < totalTiles;
  if (lane == 0u) {
    if (validTile) {
      tileRange = ranges[index];
    } else {
      tileRange = vec2u(0u);
    }
  }
  let span = workgroupUniformLoad(&tileRange);
  if (!validTile) { return; }

  // Each lane composites one 2x2 cell in canonical order: (0,0), (1,0), (0,1), (1,1).
  // All four pixels are supervised every step (100% full-resolution supervision).
  let pixels = dims.x * dims.y;
  let tileXY = vec2u(index % tileCols, index / tileCols);
  let origin = tileXY * 16u;
  let cell = origin + lid.xy * 2u;
  let validCell = all(cell < dims);
  // Even edge cells stay within 3.5 pixels of this half's midpoint.
  let halfY = f32(origin.y + (lid.y / 4u) * 8u + 4u);
  let xy = vec4u(cell, cell + vec2u(1u));
  let pixel = vec2f(cell) + vec2f(0.5);
  let valid = (xy.xzxz < vec4u(dims.x)) & (xy.yyww < vec4u(dims.y));
  let cellTotal = ((min(vec2u(16u), dims - origin) + vec2u(1u)) / 2u);
  let maxStopped = cellTotal.x * cellTotal.y;
  var rgb0 = vec3f(0.0);
  var rgb1 = vec3f(0.0);
  var rgb2 = vec3f(0.0);
  var rgb3 = vec3f(0.0);
  var t = select(vec4f(0.0), vec4f(1.0), valid);
  var lastHitPlus1 = vec4u(0u);
  var base = span.x;
  var mask = vec2u(0u);
  while (base < span.y) {
    mask = vec2u(0u);
    let size = min(BATCH, span.y - base);
    if (lane < size) { stageSplat(lane, base + lane, true); }
    workgroupBarrier();
    if (any(t >= vec4f(STOP_T))) {
      let lowEnd = min(size, 32u);
      for (var k = 0u; k < lowEnd; k++) {
        let g = cache[k];
        if (abs(g.center.y - halfY) > g.halfLimit) { continue; }
        let d = pixel - g.center;
        let u0 = dot(g.lower.xy, d);
        let vz0 = g.lower.z * d.y;
        let u1 = u0 + g.lower.x;
        let u2 = u0 + g.lower.y;
        let u3 = u1 + g.lower.y;
        let vz1 = vz0 + g.lower.z;
        let vz0_2 = vz0 * vz0;
        let vz1_2 = vz1 * vz1;
        let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
        let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
        if (!any(eligible)) { continue; }
        let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));
        // Freeze each ray at its own stopping hit, including its residual T.
        let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
        let a = select(vec4f(0.0), alpha, accepted);
        let blend = t * a;
        rgb0 += blend.x * g.color.rgb;
        rgb1 += blend.y * g.color.rgb;
        rgb2 += blend.z * g.color.rgb;
        rgb3 += blend.w * g.color.rgb;
        t *= vec4f(1.0) - a;
        if (any(accepted)) {
          lastHitPlus1 = select(lastHitPlus1, vec4u(base + k + 1u), accepted);
          mask.x |= 1u << k;
        }
        if (all(t < vec4f(STOP_T))) { break; }
      }
      if (any(t >= vec4f(STOP_T))) {
        for (var k = 32u; k < size; k++) {
          let g = cache[k];
          if (abs(g.center.y - halfY) > g.halfLimit) { continue; }
          let d = pixel - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let u1 = u0 + g.lower.x;
          let u2 = u0 + g.lower.y;
          let u3 = u1 + g.lower.y;
          let vz1 = vz0 + g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let eligible = (q <= vec4f(g.qLimit)) & (t >= vec4f(STOP_T));
          if (!any(eligible)) { continue; }
          let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));
          let accepted = eligible & (alpha >= vec4f(MIN_ALPHA));
          let a = select(vec4f(0.0), alpha, accepted);
          let blend = t * a;
          rgb0 += blend.x * g.color.rgb;
          rgb1 += blend.y * g.color.rgb;
          rgb2 += blend.z * g.color.rgb;
          rgb3 += blend.w * g.color.rgb;
          t *= vec4f(1.0) - a;
          if (any(accepted)) {
            lastHitPlus1 = select(lastHitPlus1, vec4u(base + k + 1u), accepted);
            mask.y |= 1u << (k - 32u);
          }
          if (all(t < vec4f(STOP_T))) { break; }
        }
      }
      if (validCell && all(t < vec4f(STOP_T))) {
        if (atomicAdd(&stopped, 1u) + 1u == maxStopped) { tileDone = 1u; }
      }
    }
    if (base + size == span.y) { break; }
    if (workgroupUniformLoad(&tileDone) != 0u) { break; }
    masks[base + lane] = mask;
    base += BATCH;
  }
  let bg = frame.bgColor.rgb;
  rgb0 += t.x * bg;
  rgb1 += t.y * bg;
  rgb2 += t.z * bg;
  rgb3 += t.w * bg;
  let indices = xy.yyww * dims.x + xy.xzxz;
  if (valid.x) { storeRgb(indices.x, pixels, rgb0); }
  if (valid.y) { storeRgb(indices.y, pixels, rgb1); }
  if (valid.z) { storeRgb(indices.z, pixels, rgb2); }
  if (valid.w) { storeRgb(indices.w, pixels, rgb3); }
  if (span.x != span.y) {
    let slot = index * BATCH + lane;
    rays[slot].mask = mask;
    rays[slot].base = base;
    rays[slot].xy = cell.x | (cell.y << 16u);
    rays[slot].lastHitPlus1 = lastHitPlus1;
    rays[slot].g0_t0.w = t.x;
    rays[slot].g1_t1.w = t.y;
    rays[slot].g2_t2.w = t.z;
    rays[slot].g3_t3.w = t.w;
  }
}

// Fused single-pass 7x7 separable SSIM (sigma = 1.0, radius = 3) + L1 + gentle L2.
// Operates on 16x8 half-tiles (@workgroup_size(128)), dispatched (tileCols, tileRows * 2, 1).
// Eliminates the global SSIM maps buffer (48 B/px) entirely!
// Weights sum to 1.00000000: GW0 + 2 * (GW1 + GW2 + GW3).
const GW0 = 0.39905028;
const GW1 = 0.24203623;
const GW2 = 0.05400558;
const GW3 = 0.00443305;

const LOSS_IN_W = 28u;
const LOSS_IN_H = 20u;
const LOSS_IN = LOSS_IN_W * LOSS_IN_H;         // 560 px: [-6..21] x [-6..13]
const LOSS_HM_W = 22u;
const LOSS_HM_H = 20u;
const LOSS_HM = LOSS_HM_W * LOSS_HM_H;         // 440 vec4f: [-3..18] x [-6..13]
const LOSS_BRP_W = 22u;
const LOSS_BRP_H = 14u;
const LOSS_BRP = LOSS_BRP_W * LOSS_BRP_H;      // 308 triples: [-3..18] x [-3..10]
const LOSS_HBRP_W = 16u;
const LOSS_HBRP_H = 14u;
const LOSS_HBRP = LOSS_HBRP_W * LOSS_HBRP_H;   // 224 vec4f: [0..15] x [-3..10]

// Total workgroup memory: 560*4 + 440*16 + 924*4 = 2,240 + 7,040 + 3,696 = 12,976 B (< 16 KiB).
var<workgroup> slPhoto: array<u32, LOSS_IN>;
var<workgroup> slWorkA: array<vec4f, LOSS_HM>;     // horizM[0..439], then horizBRP[0..223]
var<workgroup> slWorkB: array<f32, 3u * LOSS_BRP>; // tileX[0..559], then coeffB/R/P, then reduction

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x * x + y * y, x * y);
}

fn unpackChannel(packed: u32, shift: u32) -> f32 {
  return f32((packed >> shift) & 255u) * (1.0 / 255.0);
}

// The derivative at a pixel in this window is Gaussian weight times
// dot(coefficients, [1, rendered, target]). Use 2 reciprocal divisions instead of 4.
fn ssimCoefficients(m: vec4f) -> vec3f {
  let meansSq = dot(m.xy, m.xy);
  let invLumDen = 1.0 / (meansSq + 0.0001);
  let invVarDen = 1.0 / (max(0.0, m.z - meansSq) + 0.0009);
  let lum = (2.0 * m.x * m.y + 0.0001) * invLumDen;
  let structure = (2.0 * (m.w - m.x * m.y) + 0.0009) * invVarDen;
  let dMean = (2.0 * structure * (m.y - lum * m.x)) * invLumDen;
  let dCov = (2.0 * lum) * invVarDen;
  return vec3f(dMean + dCov * (structure * m.x - m.y), -dCov * structure, dCov);
}

@compute @workgroup_size(128)
fn loss(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let dimsI = vec2i(min(dims, vec2u(65535u)));
  let pixels = dims.x * dims.y;
  let tileCols = (dims.x + 15u) / 16u;
  let tileRows = (dims.y + 15u) / 16u;
  let tileCol = block.x;
  let tileRow = block.y >> 1u;
  let halfIdx = block.y & 1u;
  let tileValid = tileCol < tileCols && tileRow < tileRows;
  let halfOrigin = vec2u(tileCol * 16u, tileRow * 16u + halfIdx * 8u);
  let originI = vec2i(halfOrigin);
  let local = vec2u(lane & 15u, lane >> 4u);
  let xy = halfOrigin + local;
  let valid = tileValid && all(xy < dims);
  let useExposure = frame.exposureEnabled != 0u;
  var expR0 = vec4f(1.0, 0.0, 0.0, 0.0);
  var expR1 = vec4f(0.0, 1.0, 0.0, 0.0);
  var expR2 = vec4f(0.0, 0.0, 1.0, 0.0);
  if (useExposure) {
    let eb = frame.viewIndex * 3u;
    expR0 = viewExposures[eb];
    expR1 = viewExposures[eb + 1u];
    expR2 = viewExposures[eb + 2u];
  }
  var xRaw = vec3f(0.0);
  var x = vec3f(0.0);
  var y = vec3f(0.0);
  if (valid) {
    let i = xy.y * dims.x + xy.x;
    xRaw = loadRgb(i, pixels);
    x = select(xRaw, vec3f(dot(expR0.xyz, xRaw) + expR0.w, dot(expR1.xyz, xRaw) + expR1.w, dot(expR2.xyz, xRaw) + expR2.w), useExposure);
    y = unpack4x8unorm(photographs[i]).rgb;
  }
  var dSsim = vec3f(0.0);
  if (frame.ssimWeight > 0.0) {
    let inOrigin = originI - vec2i(6, 6);
    let initInY = lane / LOSS_IN_W;
    let initInX = lane - initInY * LOSS_IN_W;
    // Stage packed RGBA photographs once across all three channels (stride 128 = 4*28 + 16).
    var lx = initInX;
    var ly = initInY;
    for (var idx = lane; idx < LOSS_IN; idx += 128u) {
      let px = inOrigin + vec2i(i32(lx), i32(ly));
      var p = 0u;
      if (all(px >= vec2i(0)) && all(px < dimsI)) {
        p = photographs[u32(px.y) * dims.x + u32(px.x)];
      }
      slPhoto[idx] = p;
      lx += 16u;
      ly += 4u;
      if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
    }
    for (var channel = 0u; channel < 3u; channel++) {
      let planeBase = channel * pixels;
      let shift = channel * 8u;
      lx = initInX;
      ly = initInY;
      for (var idx = lane; idx < LOSS_IN; idx += 128u) {
        let px = inOrigin + vec2i(i32(lx), i32(ly));
        var xv = 0.0;
        if (all(px >= vec2i(0)) && all(px < dimsI)) {
          let pIdx = u32(px.y) * dims.x + u32(px.x);
          if (useExposure) {
            let prgb = loadRgb(pIdx, pixels);
            let er = select(select(expR0, expR1, channel == 1u), expR2, channel == 2u);
            xv = dot(er.xyz, prgb) + er.w;
          } else {
            xv = image[planeBase + pIdx];
          }
        }
        slWorkB[idx] = xv;
        lx += 16u;
        ly += 4u;
        if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
      }
      workgroupBarrier();
      // 1) Horizontal 7-tap moment pass: 28x20 -> 22x20 (440 vec4f in slWorkA).
      // Stride 128 = 5 * 22 + 18 eliminates per-iteration / 22u integer divisions.
      let initHmY = lane / LOSS_HM_W;
      let initHmX = lane - initHmY * LOSS_HM_W;
      var hx = initHmX;
      var hy = initHmY;
      for (var row = lane; row < LOSS_HM; row += 128u) {
        let center = hy * LOSS_IN_W + hx + 3u;
        slWorkA[row] = GW0 * products(slWorkB[center], unpackChannel(slPhoto[center], shift))
          + GW1 * (products(slWorkB[center - 1u], unpackChannel(slPhoto[center - 1u], shift))
                 + products(slWorkB[center + 1u], unpackChannel(slPhoto[center + 1u], shift)))
          + GW2 * (products(slWorkB[center - 2u], unpackChannel(slPhoto[center - 2u], shift))
                 + products(slWorkB[center + 2u], unpackChannel(slPhoto[center + 2u], shift)))
          + GW3 * (products(slWorkB[center - 3u], unpackChannel(slPhoto[center - 3u], shift))
                 + products(slWorkB[center + 3u], unpackChannel(slPhoto[center + 3u], shift)));
        hx += 18u;
        hy += 5u;
        if (hx >= LOSS_HM_W) { hx -= LOSS_HM_W; hy += 1u; }
      }
      workgroupBarrier();
      // 2) Vertical 7-tap moment pass + ssimCoefficients: 22x20 -> 22x14 (308 triples in slWorkB).
      // Zero-pad (b, r, p) outside [0, dims) to match exact image-border SSIM derivatives.
      var cx = initHmX;
      var cy = initHmY;
      for (var idx = lane; idx < LOSS_BRP; idx += 128u) {
        let px = originI + vec2i(i32(cx) - 3, i32(cy) - 3);
        var c = vec3f(0.0);
        if (all(px >= vec2i(0)) && all(px < dimsI)) {
          let center = (cy + 3u) * LOSS_HM_W + cx;
          let m = GW0 * slWorkA[center]
            + GW1 * (slWorkA[center - LOSS_HM_W] + slWorkA[center + LOSS_HM_W])
            + GW2 * (slWorkA[center - 2u * LOSS_HM_W] + slWorkA[center + 2u * LOSS_HM_W])
            + GW3 * (slWorkA[center - 3u * LOSS_HM_W] + slWorkA[center + 3u * LOSS_HM_W]);
          c = ssimCoefficients(m);
        }
        slWorkB[idx] = c.x;
        slWorkB[LOSS_BRP + idx] = c.y;
        slWorkB[2u * LOSS_BRP + idx] = c.z;
        cx += 18u;
        cy += 5u;
        if (cx >= LOSS_BRP_W) { cx -= LOSS_BRP_W; cy += 1u; }
      }
      workgroupBarrier();
      // 3) Horizontal 7-tap filter on (b, r, p): 22x14 -> 16x14 (224 vec4f in slWorkA).
      for (var idx = lane; idx < LOSS_HBRP; idx += 128u) {
        let hy = idx >> 4u;
        let hx = idx & 15u;
        let cB = hy * LOSS_BRP_W + hx + 3u;
        let cR = LOSS_BRP + cB;
        let cP = 2u * LOSS_BRP + cB;
        let hb = GW0 * slWorkB[cB]
          + GW1 * (slWorkB[cB - 1u] + slWorkB[cB + 1u])
          + GW2 * (slWorkB[cB - 2u] + slWorkB[cB + 2u])
          + GW3 * (slWorkB[cB - 3u] + slWorkB[cB + 3u]);
        let hr = GW0 * slWorkB[cR]
          + GW1 * (slWorkB[cR - 1u] + slWorkB[cR + 1u])
          + GW2 * (slWorkB[cR - 2u] + slWorkB[cR + 2u])
          + GW3 * (slWorkB[cR - 3u] + slWorkB[cR + 3u]);
        let hp = GW0 * slWorkB[cP]
          + GW1 * (slWorkB[cP - 1u] + slWorkB[cP + 1u])
          + GW2 * (slWorkB[cP - 2u] + slWorkB[cP + 2u])
          + GW3 * (slWorkB[cP - 3u] + slWorkB[cP + 3u]);
        slWorkA[idx] = vec4f(hb, hr, hp, 0.0);
      }
      workgroupBarrier();
      // 4) Vertical 7-tap filter directly for the 32 supervised rays.
      if (valid) {
        let center = (local.y + 3u) * LOSS_HBRP_W + local.x;
        let brp = (GW0 * slWorkA[center]
          + GW1 * (slWorkA[center - LOSS_HBRP_W] + slWorkA[center + LOSS_HBRP_W])
          + GW2 * (slWorkA[center - 2u * LOSS_HBRP_W] + slWorkA[center + 2u * LOSS_HBRP_W])
          + GW3 * (slWorkA[center - 3u * LOSS_HBRP_W] + slWorkA[center + 3u * LOSS_HBRP_W])).xyz;
        dSsim[channel] = brp.x + brp.y * x[channel] + brp.z * y[channel];
      }
      // Unconditional barrier prevents DXC/D3D12 from miscompiling shared-memory sync across channels.
      workgroupBarrier();
    }
  }
  var err = 0u;
  var cnt = 0u;
  var expGradOut = vec3f(0.0);
  let cellSlot = (tileRow * tileCols + tileCol) * BATCH + halfIdx * 32u + (local.y >> 1u) * 8u + (local.x >> 1u);
  let sub = ((local.y & 1u) << 1u) | (local.x & 1u);
  if (valid) {
    let diff = x - y;
    let clampedSsim = clamp(dSsim, vec3f(-25.0), vec3f(25.0));
    // Stationary Charbonnier L1 + D-SSIM + constant L2 (0.5; no late-stage surge).
    // Average RGB here; projection normalizes by the full pixel count.
    let charb = diff * inverseSqrt(diff * diff + 1e-4);
    let grad = ((1.0 - frame.ssimWeight) * charb - frame.ssimWeight * clampedSsim + diff) / 3.0;
    expGradOut = grad;
    let gradOut = select(
      grad,
      vec3f(
        expR0.x * grad.x + expR1.x * grad.y + expR2.x * grad.z,
        expR0.y * grad.x + expR1.y * grad.y + expR2.y * grad.z,
        expR0.z * grad.x + expR1.z * grad.y + expR2.z * grad.z,
      ),
      useExposure,
    );
    switch sub {
      case 0u: {
        rays[cellSlot].g0_t0.x = gradOut.x;
        rays[cellSlot].g0_t0.y = gradOut.y;
        rays[cellSlot].g0_t0.z = gradOut.z;
      }
      case 1u: {
        rays[cellSlot].g1_t1.x = gradOut.x;
        rays[cellSlot].g1_t1.y = gradOut.y;
        rays[cellSlot].g1_t1.z = gradOut.z;
      }
      case 2u: {
        rays[cellSlot].g2_t2.x = gradOut.x;
        rays[cellSlot].g2_t2.y = gradOut.y;
        rays[cellSlot].g2_t2.z = gradOut.z;
      }
      default: {
        rays[cellSlot].g3_t3.x = gradOut.x;
        rays[cellSlot].g3_t3.y = gradOut.y;
        rays[cellSlot].g3_t3.z = gradOut.z;
      }
    }
    err = u32(round(dot(abs(diff), vec3f(1024.0 / 3.0))));
    cnt = 1u;
  } else if (tileValid) {
    switch sub {
      case 0u: {
        rays[cellSlot].g0_t0.x = 0.0;
        rays[cellSlot].g0_t0.y = 0.0;
        rays[cellSlot].g0_t0.z = 0.0;
      }
      case 1u: {
        rays[cellSlot].g1_t1.x = 0.0;
        rays[cellSlot].g1_t1.y = 0.0;
        rays[cellSlot].g1_t1.z = 0.0;
      }
      case 2u: {
        rays[cellSlot].g2_t2.x = 0.0;
        rays[cellSlot].g2_t2.y = 0.0;
        rays[cellSlot].g2_t2.z = 0.0;
      }
      default: {
        rays[cellSlot].g3_t3.x = 0.0;
        rays[cellSlot].g3_t3.y = 0.0;
        rays[cellSlot].g3_t3.z = 0.0;
      }
    }
  }
  // Reuse slWorkB[0..255] for 128-lane tree reduction (zero extra shared memory).
  slWorkB[lane] = bitcast<f32>(err);
  slWorkB[128u + lane] = bitcast<f32>(cnt);
  workgroupBarrier();
  for (var s = 64u; s > 0u; s >>= 1u) {
    if (lane < s) {
      slWorkB[lane] = bitcast<f32>(bitcast<u32>(slWorkB[lane]) + bitcast<u32>(slWorkB[lane + s]));
      slWorkB[128u + lane] = bitcast<f32>(bitcast<u32>(slWorkB[128u + lane]) + bitcast<u32>(slWorkB[128u + lane + s]));
    }
    workgroupBarrier();
  }
  if (lane == 0u) {
    let totalErr = bitcast<u32>(slWorkB[0]);
    let totalCnt = bitcast<u32>(slWorkB[128u]);
    if (totalErr != 0u) { atomicAdd(&stats[0], totalErr); }
    if (totalCnt != 0u) { atomicAdd(&stats[1], totalCnt); }
    if (all(block.xy == vec2u(0u))) {
      atomicStore(&stats[3], frame.count);
    }
  }
  if (useExposure) {
    // Ensure lane 0 finished reading slWorkB[0]/slWorkB[128] for stats before reusing slWorkB.
    workgroupBarrier();
    let pxScale = 16777216.0 / max(1.0, f32(pixels));
    let xr = vec4f(xRaw, 1.0);
    for (var row = 0u; row < 3u; row++) {
      let gv = select(vec4f(0.0), expGradOut[row] * xr, valid);
      slWorkB[lane] = gv.x;
      slWorkB[128u + lane] = gv.y;
      slWorkB[256u + lane] = gv.z;
      slWorkB[384u + lane] = gv.w;
      workgroupBarrier();
      for (var s = 64u; s > 0u; s >>= 1u) {
        if (lane < s) {
          slWorkB[lane] += slWorkB[lane + s];
          slWorkB[128u + lane] += slWorkB[128u + lane + s];
          slWorkB[256u + lane] += slWorkB[256u + lane + s];
          slWorkB[384u + lane] += slWorkB[384u + lane + s];
        }
        workgroupBarrier();
      }
      if (lane < 4u) {
        let sum = slWorkB[lane * 128u];
        let fixed = i32(round(clamp(sum * pxScale, -134217728.0, 134217728.0)));
        if (fixed != 0) {
          atomicAdd(&exposureGrad[row * 4u + lane], fixed);
        }
      }
      workgroupBarrier();
    }
  }
}

// 2-bank warp-split odd-stride accumulator (2*64*13*4 = 6,656 B; total < 10 KiB).
const STRIDE = 13u;
const BANK_STRIDE = BATCH * STRIDE;
var<workgroup> partials: array<atomic<i32>, 2u * BANK_STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<atomic<u32>, 2>;
var<workgroup> batchHitUnion: vec2u;

fn toFixedCell(value: f32) -> i32 {
  return select(0, i32(round(clamp(value * 65536.0, -8388606.0, 8388606.0))), value == value);
}

fn accumulate(bank: u32, slot: u32, j: u32, value: f32) {
  let fixed = toFixedCell(value);
  if (fixed != 0) {
    atomicAdd(&partials[bank + slot * STRIDE + j], fixed);
  }
}

fn takeSum(slot: u32, j: u32) -> i32 {
  let idx = slot * STRIDE + j;
  let sum = atomicExchange(&partials[idx], 0)
    + atomicExchange(&partials[BANK_STRIDE + idx], 0);
  return i32(round(f32(sum) * 0.25));
}

fn publish(slot: u32, id: u32, group: u32) {
  let j = 3u * group;
  let fixed = vec3i(takeSum(slot, j), takeSum(slot, j + 1u), takeSum(slot, j + 2u));
  var old = vec3i(0);
  if (fixed.x != 0) { old.x = atomicAdd(&gradients[id].values[j], fixed.x); }
  if (fixed.y != 0) { old.y = atomicAdd(&gradients[id].values[j + 1u], fixed.y); }
  if (fixed.z != 0) { old.z = atomicAdd(&gradients[id].values[j + 2u], fixed.z); }

  // A signed wrap flips the sign relative to both operands. Only wraps
  // touch the high word: three signed base-1024 digits added as a unit.
  let sum = old + fixed;
  let wrapped = ((sum ^ old) & (sum ^ fixed)) < vec3i(0);
  if (any(wrapped)) {
    let direction = select(vec3i(-1), vec3i(1), fixed > vec3i(0));
    let carry = select(vec3i(0), direction, wrapped);
    atomicAdd(&gradients[id].values[12u + group], carry.x + (carry.y << 10u) + (carry.z << 20u));
  }
}

@compute @workgroup_size(64)
fn backward(@builtin(workgroup_id) tile: vec3u,
            @builtin(local_invocation_index) lane: u32) {
  let totalTiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let index = tileOrder[tile.x];
  let validTile = index < totalTiles;
  let slot = select(0u, index * BATCH + lane, validTile);
  if (lane == 0u) {
    if (validTile) {
      replayRange = vec3u(ranges[index], rays[slot].base);
    } else {
      replayRange = vec3u(0u);
    }
  }
  let span = workgroupUniformLoad(&replayRange);
  if (!validTile || span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel0 = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let lastHitPlus1 = ray.lastHitPlus1;
  let rg0 = ray.g0_t0.xyz;
  let rg1 = ray.g1_t1.xyz;
  let rg2 = ray.g2_t2.xyz;
  let rg3 = ray.g3_t3.xyz;
  let track = frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  let groups = select(3u, 4u, track);
  let word = lane >> 5u;
  let bank = word * BANK_STRIDE;
  let local = lane & 31u;
  let rot = lane & 3u;
  var mask = ray.mask;
  var t = vec4f(ray.g0_t0.w, ray.g1_t1.w, ray.g2_t2.w, ray.g3_t3.w);
  let bg = frame.bgColor.rgb;
  var tail = vec4f(dot(rg0, bg), dot(rg1, bg), dot(rg2, bg), dot(rg3, bg));
  loop {
    if (mask.x != 0u) { atomicOr(&batchHits[0], mask.x); }
    if (mask.y != 0u) { atomicOr(&batchHits[1], mask.y); }
    workgroupBarrier();
    if (lane == 0u) {
      batchHitUnion = vec2u(atomicLoad(&batchHits[0]), atomicLoad(&batchHits[1]));
      atomicStore(&batchHits[0], 0u);
      atomicStore(&batchHits[1], 0u);
    }
    let allHits = workgroupUniformLoad(&batchHitUnion);
    let hit0 = allHits.x;
    let hit1 = allHits.y;
    if ((hit0 | hit1) == 0u) {
      if (base == span.x) { break; }
      base -= BATCH;
      mask = masks[base + lane];
      continue;
    }
    let hits = select(hit0, hit1, word != 0u);
    if ((hits & (1u << local)) != 0u) { stageSplat(lane, base + lane, false); }
    workgroupBarrier();
    while (any(mask != vec2u(0u))) {
      let upper = mask.y != 0u;
      let j = firstLeadingBit(select(mask.x, mask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      mask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let sIdx = base + k;
      let activePx = vec4u(sIdx) < lastHitPlus1;
      if (!any(activePx)) { continue; }
      let g = cache[k];
      let d = pixel0 - g.center;
      let u0 = dot(g.lower.xy, d);
      let vz0 = g.lower.z * d.y;
      let u1 = u0 + g.lower.x;
      let u2 = u0 + g.lower.y;
      let u3 = u1 + g.lower.y;
      let vz1 = vz0 + g.lower.z;
      let vz0_2 = vz0 * vz0;
      let vz1_2 = vz1 * vz1;
      let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
      let density = select(vec4f(0.0), exp2(-0.7213475204444817 * q), activePx);
      let raw = g.color.w * density;
      let hitPx = activePx & (raw >= vec4f(MIN_ALPHA));
      if (!any(hitPx)) { continue; }
      var dCenter = vec2f(0.0);
      var dShape = vec3f(0.0);
      var dColor = vec3f(0.0);
      var dPeak = 0.0;
      var dAbs = vec2f(0.0);
      var dBlend = 0.0;
      if (hitPx.x) {
        let a = min(MAX_ALPHA, raw.x);
        t.x = min(1.0, t.x / (1.0 - a));
        let blend = t.x * a;
        let difference = dot(rg0, g.color.rgb) - tail.x;
        tail.x += a * difference;
        dColor += blend * rg0;
        let dAlpha = select(0.0, t.x * difference, raw.x <= MAX_ALPHA);
        if (dAlpha != 0.0) {
          let w = vec2f(u0, vz0);
          let eW = (dAlpha * a) * w;
          let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
          dCenter += dc;
          dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
          dPeak += dAlpha * density.x;
          if (track) { dAbs += abs(dc); }
        }
        if (track) { dBlend += blend; }
      }
      if (hitPx.y) {
        let a = min(MAX_ALPHA, raw.y);
        t.y = min(1.0, t.y / (1.0 - a));
        let blend = t.y * a;
        let difference = dot(rg1, g.color.rgb) - tail.y;
        tail.y += a * difference;
        dColor += blend * rg1;
        let dAlpha = select(0.0, t.y * difference, raw.y <= MAX_ALPHA);
        if (dAlpha != 0.0) {
          let w = vec2f(u1, vz0);
          let eW = (dAlpha * a) * w;
          let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
          dCenter += dc;
          dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
          dPeak += dAlpha * density.y;
          if (track) { dAbs += abs(dc); }
        }
        if (track) { dBlend += blend; }
      }
      if (hitPx.z) {
        let a = min(MAX_ALPHA, raw.z);
        t.z = min(1.0, t.z / (1.0 - a));
        let blend = t.z * a;
        let difference = dot(rg2, g.color.rgb) - tail.z;
        tail.z += a * difference;
        dColor += blend * rg2;
        let dAlpha = select(0.0, t.z * difference, raw.z <= MAX_ALPHA);
        if (dAlpha != 0.0) {
          let w = vec2f(u2, vz1);
          let eW = (dAlpha * a) * w;
          let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
          dCenter += dc;
          dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
          dPeak += dAlpha * density.z;
          if (track) { dAbs += abs(dc); }
        }
        if (track) { dBlend += blend; }
      }
      if (hitPx.w) {
        let a = min(MAX_ALPHA, raw.w);
        t.w = min(1.0, t.w / (1.0 - a));
        let blend = t.w * a;
        let difference = dot(rg3, g.color.rgb) - tail.w;
        tail.w += a * difference;
        dColor += blend * rg3;
        let dAlpha = select(0.0, t.w * difference, raw.w <= MAX_ALPHA);
        if (dAlpha != 0.0) {
          let w = vec2f(u3, vz1);
          let eW = (dAlpha * a) * w;
          let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
          dCenter += dc;
          dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
          dPeak += dAlpha * density.w;
          if (track) { dAbs += abs(dc); }
        }
        if (track) { dBlend += blend; }
      }
      let hasShape = any(dCenter != vec2f(0.0)) || any(dShape != vec3f(0.0)) || dPeak != 0.0;
      // Rotate channel group accumulation order by (lane & 3u) to cut bank conflicts.
      for (var c = 0u; c < groups; c++) {
        let grpSum = c + rot;
        let grp = select(grpSum, grpSum - groups, grpSum >= groups);
        switch grp {
          case 0u: {
            if (hasShape) {
              accumulate(bank, k, 0u, dCenter.x);
              accumulate(bank, k, 1u, dCenter.y);
              accumulate(bank, k, 2u, dShape.x);
            }
          }
          case 1u: {
            if (hasShape) {
              accumulate(bank, k, 3u, dShape.y);
              accumulate(bank, k, 4u, dShape.z);
            }
            accumulate(bank, k, 5u, dColor.r);
          }
          case 2u: {
            accumulate(bank, k, 6u, dColor.g);
            accumulate(bank, k, 7u, dColor.b);
            if (hasShape) {
              accumulate(bank, k, 8u, dPeak);
            }
          }
          default: {
            if (hasShape) {
              accumulate(bank, k, 9u, dAbs.x);
              accumulate(bank, k, 10u, dAbs.y);
            }
            accumulate(bank, k, 11u, dBlend);
          }
        }
      }
    }
    workgroupBarrier();
    let group = local & 3u;
    if (group < groups) {
      for (var bit = local >> 2u; bit < 32u; bit += 8u) {
        if ((hits & (1u << bit)) != 0u) {
          let k = word * 32u + bit;
          publish(k, cache[k].id, group);
        }
      }
    }
    if (base == span.x) { break; }
    base -= BATCH;
    mask = masks[base + lane];
  }
}
`,Bt=`const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STRIDE = 13u;

override SG_WIDE: bool = false;
// 0u = never track densification stats, 1u = always track, 2u = dynamic from frame.step.
override TRACK_MODE: u32 = 2u;

struct Ray {
  mask: vec2u,
  base: u32,
  xy: u32,
  lastHitPlus1: vec4u,
  g0_t0: vec4f,
  g1_t1: vec4f,
  g2_t2: vec4f,
  g3_t3: vec4f,
}

@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(1) var<storage, read> projected: array<Projected>;
@group(0) @binding(2) var<storage, read> ranges: array<vec2u>;
@group(0) @binding(3) var<storage, read> pairs: array<vec2u>;
@group(0) @binding(4) var<storage, read> photographs: array<u32>;
@group(0) @binding(5) var<storage, read_write> gradients: array<Gradient>;
@group(0) @binding(6) var<storage, read_write> stats: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read> masks: array<vec2u>;
@group(0) @binding(8) var<storage, read> image: array<f32>;
@group(0) @binding(9) var<storage, read> rays: array<Ray>;
@group(0) @binding(10) var<storage, read> tileOrder: array<u32>;
@group(0) @binding(11) var<storage, read_write> raysOut: array<Ray>;
@group(0) @binding(12) var<storage, read> viewExposures: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> exposureGrad: array<atomic<i32>>;

struct TileSplat {
  lower: vec3f,
  id: u32,
  color: vec4f,
  center: vec2f,
}

var<workgroup> cache: array<TileSplat, BATCH>;
var<workgroup> partials: array<atomic<i32>, BATCH * STRIDE>;
var<workgroup> replayRange: vec3u;
var<workgroup> batchHits: array<array<atomic<u32>, 2>, 2>;

fn stageSplat(lane: u32, pairIndex: u32) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

fn toFixedCell(value: f32) -> i32 {
  return select(0, i32(round(clamp(value * 65536.0, -8388606.0, 8388606.0))), value == value);
}

// 1-lane-per-splat publish: zero idle threads when !track, skips zero stores,
// and batches all L2 atomics for a splat onto the same 64 B cache line.
fn publishSplat(k: u32, id: u32, track: bool) {
  let baseIdx = k * STRIDE;
  var carry = vec4i(0);
  var anyWrap = false;
  let limit = select(9u, 12u, track);
  for (var j = 0u; j < limit; j++) {
    let sum = atomicExchange(&partials[baseIdx + j], 0);
    let fixed = i32(round(f32(sum) * 0.25));
    if (fixed != 0) {
      let old = atomicAdd(&gradients[id].values[j], fixed);
      let next = old + fixed;
      if (((next ^ old) & (next ^ fixed)) < 0) {
        let dir = select(-1, 1, fixed > 0);
        let grp = j / 3u;
        let off = j - grp * 3u;
        carry[grp] += dir << (off * 10u);
        anyWrap = true;
      }
    }
  }
  if (anyWrap) {
    if (carry.x != 0) { atomicAdd(&gradients[id].values[12], carry.x); }
    if (carry.y != 0) { atomicAdd(&gradients[id].values[13], carry.y); }
    if (carry.z != 0) { atomicAdd(&gradients[id].values[14], carry.z); }
    if (carry.w != 0) { atomicAdd(&gradients[id].values[15], carry.w); }
  }
}

@compute @workgroup_size(64)
fn backward(@builtin(workgroup_id) tile: vec3u,
            @builtin(local_invocation_index) lane: u32,
            @builtin(subgroup_invocation_id) sgLane: u32,
            @builtin(subgroup_size) sgSize: u32) {
  let totalTiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let index = tileOrder[tile.x];
  let validTile = index < totalTiles;
  let slot = select(0u, index * BATCH + lane, validTile);
  if (lane == 0u) {
    if (validTile) {
      replayRange = vec3u(ranges[index], rays[slot].base);
    } else {
      replayRange = vec3u(0u);
    }
  }
  let span = workgroupUniformLoad(&replayRange);
  if (!validTile || span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel0 = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let lastHitPlus1 = ray.lastHitPlus1;
  let rg0 = ray.g0_t0.xyz;
  let rg1 = ray.g1_t1.xyz;
  let rg2 = ray.g2_t2.xyz;
  let rg3 = ray.g3_t3.xyz;
  let track = select(
    frame.step > frame.densifyFrom && frame.step <= frame.densifyTo,
    TRACK_MODE == 1u,
    TRACK_MODE < 2u,
  );
  let word = lane >> 5u;
  let local = lane & 31u;
  var curBuf = 0u;
  var curMask = ray.mask;
  var curSubMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
  if (subgroupElect()) {
    if (curSubMask.x != 0u) { atomicOr(&batchHits[0][0], curSubMask.x); }
    if (curSubMask.y != 0u) { atomicOr(&batchHits[0][1], curSubMask.y); }
  }
  var t = vec4f(ray.g0_t0.w, ray.g1_t1.w, ray.g2_t2.w, ray.g3_t3.w);
  let bg = frame.bgColor.rgb;
  var tail = vec4f(dot(rg0, bg), dot(rg1, bg), dot(rg2, bg), dot(rg3, bg));
  let activeWords = select(9u, 12u, track);
  loop {
    // Barrier 1: hit-mask writes for curBuf visible; previous publishSplat() clears finished.
    workgroupBarrier();
    let hit0 = atomicLoad(&batchHits[curBuf][0]);
    let hit1 = atomicLoad(&batchHits[curBuf][1]);
    let anyHit = (hit0 | hit1) != 0u;
    let hits = select(hit0, hit1, word != 0u);
    let myHit = (hits & (1u << local)) != 0u;
    if (myHit) { stageSplat(lane, base + lane); }
    // Barrier 2: cache[] writes visible; all loads of batchHits[curBuf] complete before reset.
    workgroupBarrier();
    if (lane == 0u && anyHit) {
      atomicStore(&batchHits[curBuf][0], 0u);
      atomicStore(&batchHits[curBuf][1], 0u);
    }
    // Split 2-word subgroup-uniform walk (32..63 then 0..31) with zero per-splat upper selects.
    // subWord comes from subgroupOr() and only clears bits uniformly per subgroup.
    for (var wIdx = 1; wIdx >= 0; wIdx--) {
      let wordOff = select(0u, 32u, wIdx != 0);
      var subWord = select(curSubMask.x, curSubMask.y, wIdx != 0);
      let laneWord = select(curMask.x, curMask.y, wIdx != 0);
      @diagnostic(off, subgroup_uniformity) while (subWord != 0u) {
        let j = firstLeadingBit(subWord);
        let k = j + wordOff;
        let bit = 1u << j;
        subWord ^= bit;
        let laneHit = (laneWord & bit) != 0u;
        let sIdx = base + k;
        let activePx = vec4u(sIdx) < lastHitPlus1;
        var dCenter = vec2f(0.0);
        var dShape = vec3f(0.0);
        var dColor = vec3f(0.0);
        var dPeak = 0.0;
        var dAbs = vec2f(0.0);
        var dBlend = 0.0;
        if (laneHit && any(activePx)) {
          let g = cache[k];
          let d = pixel0 - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let u1 = u0 + g.lower.x;
          let u2 = u0 + g.lower.y;
          let u3 = u1 + g.lower.y;
          let vz1 = vz0 + g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let density = select(vec4f(0.0), exp2(-0.7213475204444817 * q), activePx);
          let raw = g.color.w * density;
          let hitPx = activePx & (raw >= vec4f(MIN_ALPHA));
          if (any(hitPx)) {
            if (hitPx.x) {
              let a = min(MAX_ALPHA, raw.x);
              t.x = min(1.0, t.x / (1.0 - a));
              let blend = t.x * a;
              let difference = dot(rg0, g.color.rgb) - tail.x;
              tail.x += a * difference;
              dColor += blend * rg0;
              let dAlpha = select(0.0, t.x * difference, raw.x <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u0, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.x;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.y) {
              let a = min(MAX_ALPHA, raw.y);
              t.y = min(1.0, t.y / (1.0 - a));
              let blend = t.y * a;
              let difference = dot(rg1, g.color.rgb) - tail.y;
              tail.y += a * difference;
              dColor += blend * rg1;
              let dAlpha = select(0.0, t.y * difference, raw.y <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u1, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.y;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.z) {
              let a = min(MAX_ALPHA, raw.z);
              t.z = min(1.0, t.z / (1.0 - a));
              let blend = t.z * a;
              let difference = dot(rg2, g.color.rgb) - tail.z;
              tail.z += a * difference;
              dColor += blend * rg2;
              let dAlpha = select(0.0, t.z * difference, raw.z <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u2, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.z;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.w) {
              let a = min(MAX_ALPHA, raw.w);
              t.w = min(1.0, t.w / (1.0 - a));
              let blend = t.w * a;
              let difference = dot(rg3, g.color.rgb) - tail.w;
              tail.w += a * difference;
              dColor += blend * rg3;
              let dAlpha = select(0.0, t.w * difference, raw.w <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u3, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.w;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
          }
        }
        // Branch-free select keeps every subgroupAdd in uniform control flow and kills each sum immediately.
        let baseIdx = k * STRIDE;
        if (SG_WIDE || sgSize >= 12u) {
          var laneVal = 0;
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.x)), sgLane == 0u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.y)), sgLane == 1u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.x)), sgLane == 2u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.y)), sgLane == 3u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.z)), sgLane == 4u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.r)), sgLane == 5u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.g)), sgLane == 6u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.b)), sgLane == 7u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dPeak)), sgLane == 8u);
          if (track) {
            laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.x)), sgLane == 9u);
            laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.y)), sgLane == 10u);
            laneVal = select(laneVal, subgroupAdd(toFixedCell(dBlend)), sgLane == 11u);
          }
          if (sgLane < activeWords && laneVal != 0) {
            atomicAdd(&partials[baseIdx + sgLane], laneVal);
          }
        } else {
          let s0 = subgroupAdd(toFixedCell(dCenter.x));
          let s1 = subgroupAdd(toFixedCell(dCenter.y));
          let s2 = subgroupAdd(toFixedCell(dShape.x));
          let s3 = subgroupAdd(toFixedCell(dShape.y));
          let s4 = subgroupAdd(toFixedCell(dShape.z));
          let s5 = subgroupAdd(toFixedCell(dColor.r));
          let s6 = subgroupAdd(toFixedCell(dColor.g));
          let s7 = subgroupAdd(toFixedCell(dColor.b));
          let s8 = subgroupAdd(toFixedCell(dPeak));
          var s9 = 0; var s10 = 0; var s11 = 0;
          if (track) {
            s9 = subgroupAdd(toFixedCell(dAbs.x));
            s10 = subgroupAdd(toFixedCell(dAbs.y));
            s11 = subgroupAdd(toFixedCell(dBlend));
          }
          if (sgLane == 0u) {
            if (s0 != 0) { atomicAdd(&partials[baseIdx + 0u], s0); }
            if (s1 != 0) { atomicAdd(&partials[baseIdx + 1u], s1); }
            if (s2 != 0) { atomicAdd(&partials[baseIdx + 2u], s2); }
            if (s3 != 0) { atomicAdd(&partials[baseIdx + 3u], s3); }
            if (s4 != 0) { atomicAdd(&partials[baseIdx + 4u], s4); }
            if (s5 != 0) { atomicAdd(&partials[baseIdx + 5u], s5); }
            if (s6 != 0) { atomicAdd(&partials[baseIdx + 6u], s6); }
            if (s7 != 0) { atomicAdd(&partials[baseIdx + 7u], s7); }
            if (s8 != 0) { atomicAdd(&partials[baseIdx + 8u], s8); }
            if (track) {
              if (s9 != 0) { atomicAdd(&partials[baseIdx + 9u], s9); }
              if (s10 != 0) { atomicAdd(&partials[baseIdx + 10u], s10); }
              if (s11 != 0) { atomicAdd(&partials[baseIdx + 11u], s11); }
            }
          }
        }
      }
    }
    // Prefetch next batch mask right before Barrier 3 so nextMask/nextSubMask stay dead across subWalk.
    let hasNext = base != span.x;
    let nextBuf = curBuf ^ 1u;
    var nextMask = vec2u(0u);
    var nextSubMask = vec2u(0u);
    if (hasNext) {
      nextMask = masks[base - BATCH + lane];
      nextSubMask = vec2u(subgroupOr(nextMask.x), subgroupOr(nextMask.y));
      if (subgroupElect()) {
        if (nextSubMask.x != 0u) { atomicOr(&batchHits[nextBuf][0], nextSubMask.x); }
        if (nextSubMask.y != 0u) { atomicOr(&batchHits[nextBuf][1], nextSubMask.y); }
      }
    }
    // Barrier 3: partials[] writes & batchHits[nextBuf] visible; batchHits[curBuf] reset complete.
    workgroupBarrier();
    if (myHit) {
      publishSplat(lane, cache[lane].id, track);
    }
    if (!hasNext) { break; }
    base -= BATCH;
    curMask = nextMask;
    curSubMask = nextSubMask;
    curBuf = nextBuf;
  }
}

// Single-warp half-tile backward (@workgroup_size(32), requires sgMin==sgMax==32).
// Eliminates partials[] and batchHits[] shared memory and publishes directly per splat.
@compute @workgroup_size(32)
fn backwardWarp32(@builtin(workgroup_id) wg: vec3u,
                  @builtin(local_invocation_index) lane: u32,
                  @builtin(subgroup_invocation_id) sgLane: u32) {
  let totalTiles = ((frame.width + 15u) / 16u) * ((frame.height + 15u) / 16u);
  let tileRank = wg.x >> 1u;
  let halfIdx = wg.x & 1u;
  let index = tileOrder[tileRank];
  let validTile = index < totalTiles;
  let cellLane = halfIdx * 32u + lane;
  let slot = select(0u, index * BATCH + cellLane, validTile);
  if (lane == 0u) {
    if (validTile) {
      replayRange = vec3u(ranges[index], rays[slot].base);
    } else {
      replayRange = vec3u(0u);
    }
  }
  let span = workgroupUniformLoad(&replayRange);
  if (!validTile || span.x == span.y) { return; }
  var base = span.z;
  let ray = rays[slot];
  let pixel0 = vec2f(unpackPixel(ray.xy)) + vec2f(0.5);
  let lastHitPlus1 = ray.lastHitPlus1;
  let rg0 = ray.g0_t0.xyz;
  let rg1 = ray.g1_t1.xyz;
  let rg2 = ray.g2_t2.xyz;
  let rg3 = ray.g3_t3.xyz;
  let track = select(
    frame.step > frame.densifyFrom && frame.step <= frame.densifyTo,
    TRACK_MODE == 1u,
    TRACK_MODE < 2u,
  );
  var curMask = ray.mask;
  var curSubMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
  var t = vec4f(ray.g0_t0.w, ray.g1_t1.w, ray.g2_t2.w, ray.g3_t3.w);
  let bg = frame.bgColor.rgb;
  var tail = vec4f(dot(rg0, bg), dot(rg1, bg), dot(rg2, bg), dot(rg3, bg));
  let activeWords = select(9u, 12u, track);
  loop {
    let bit = 1u << lane;
    if ((curSubMask.x & bit) != 0u) { stageSplat(lane, base + lane); }
    if ((curSubMask.y & bit) != 0u) { stageSplat(32u + lane, base + 32u + lane); }
    workgroupBarrier();
    for (var wIdx = 1; wIdx >= 0; wIdx--) {
      let wordOff = select(0u, 32u, wIdx != 0);
      var subWord = select(curSubMask.x, curSubMask.y, wIdx != 0);
      let laneWord = select(curMask.x, curMask.y, wIdx != 0);
      @diagnostic(off, subgroup_uniformity) while (subWord != 0u) {
        let j = firstLeadingBit(subWord);
        let k = j + wordOff;
        let bitJ = 1u << j;
        subWord ^= bitJ;
        let laneHit = (laneWord & bitJ) != 0u;
        let sIdx = base + k;
        let activePx = vec4u(sIdx) < lastHitPlus1;
        var dCenter = vec2f(0.0);
        var dShape = vec3f(0.0);
        var dColor = vec3f(0.0);
        var dPeak = 0.0;
        var dAbs = vec2f(0.0);
        var dBlend = 0.0;
        if (laneHit && any(activePx)) {
          let g = cache[k];
          let d = pixel0 - g.center;
          let u0 = dot(g.lower.xy, d);
          let vz0 = g.lower.z * d.y;
          let u1 = u0 + g.lower.x;
          let u2 = u0 + g.lower.y;
          let u3 = u1 + g.lower.y;
          let vz1 = vz0 + g.lower.z;
          let vz0_2 = vz0 * vz0;
          let vz1_2 = vz1 * vz1;
          let q = vec4f(u0 * u0 + vz0_2, u1 * u1 + vz0_2, u2 * u2 + vz1_2, u3 * u3 + vz1_2);
          let density = select(vec4f(0.0), exp2(-0.7213475204444817 * q), activePx);
          let raw = g.color.w * density;
          let hitPx = activePx & (raw >= vec4f(MIN_ALPHA));
          if (any(hitPx)) {
            if (hitPx.x) {
              let a = min(MAX_ALPHA, raw.x);
              t.x = min(1.0, t.x / (1.0 - a));
              let blend = t.x * a;
              let difference = dot(rg0, g.color.rgb) - tail.x;
              tail.x += a * difference;
              dColor += blend * rg0;
              let dAlpha = select(0.0, t.x * difference, raw.x <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u0, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.x;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.y) {
              let a = min(MAX_ALPHA, raw.y);
              t.y = min(1.0, t.y / (1.0 - a));
              let blend = t.y * a;
              let difference = dot(rg1, g.color.rgb) - tail.y;
              tail.y += a * difference;
              dColor += blend * rg1;
              let dAlpha = select(0.0, t.y * difference, raw.y <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u1, vz0);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.y;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.z) {
              let a = min(MAX_ALPHA, raw.z);
              t.z = min(1.0, t.z / (1.0 - a));
              let blend = t.z * a;
              let difference = dot(rg2, g.color.rgb) - tail.z;
              tail.z += a * difference;
              dColor += blend * rg2;
              let dAlpha = select(0.0, t.z * difference, raw.z <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u2, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.z;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
            if (hitPx.w) {
              let a = min(MAX_ALPHA, raw.w);
              t.w = min(1.0, t.w / (1.0 - a));
              let blend = t.w * a;
              let difference = dot(rg3, g.color.rgb) - tail.w;
              tail.w += a * difference;
              dColor += blend * rg3;
              let dAlpha = select(0.0, t.w * difference, raw.w <= MAX_ALPHA);
              if (dAlpha != 0.0) {
                let w = vec2f(u3, vz1);
                let eW = (dAlpha * a) * w;
                let dc = vec2f(g.lower.x * eW.x, dot(g.lower.yz, eW));
                dCenter += dc;
                dShape -= vec3f(0.5 * eW.x * w.x, eW.x * w.y, 0.5 * eW.y * w.y);
                dPeak += dAlpha * density.w;
                if (track) { dAbs += abs(dc); }
              }
              if (track) { dBlend += blend; }
            }
          }
        }
        var laneVal = 0;
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.x)), sgLane == 0u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dCenter.y)), sgLane == 1u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.x)), sgLane == 2u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.y)), sgLane == 3u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dShape.z)), sgLane == 4u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.r)), sgLane == 5u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.g)), sgLane == 6u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dColor.b)), sgLane == 7u);
        laneVal = select(laneVal, subgroupAdd(toFixedCell(dPeak)), sgLane == 8u);
        if (track) {
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.x)), sgLane == 9u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dAbs.y)), sgLane == 10u);
          laneVal = select(laneVal, subgroupAdd(toFixedCell(dBlend)), sgLane == 11u);
        }
        let gId = cache[k].id;
        let fixed = i32(round(f32(laneVal) * 0.25));
        var wrapped = false;
        if (sgLane < activeWords && fixed != 0) {
          let old = atomicAdd(&gradients[gId].values[sgLane], fixed);
          let next = old + fixed;
          wrapped = ((next ^ old) & (next ^ fixed)) < 0;
        }
        if (subgroupAny(wrapped)) {
          if (wrapped) {
            let dir = select(-1, 1, fixed > 0);
            let grp = sgLane / 3u;
            let off = sgLane - grp * 3u;
            atomicAdd(&gradients[gId].values[12u + grp], dir << (off * 10u));
          }
        }
      }
    }
    if (base == span.x) { break; }
    base -= BATCH;
    curMask = masks[base + cellLane];
    curSubMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
    workgroupBarrier();
  }
}

// ---------------------------------------------------------------------------
// Subgroup-accelerated fused 7x7 separable SSIM + L1 + L2 loss kernel.
// Identical math to raster.wgsl::loss with a 1-barrier subgroupAdd reduction.
// ---------------------------------------------------------------------------
const GW0 = 0.39905028;
const GW1 = 0.24203623;
const GW2 = 0.05400558;
const GW3 = 0.00443305;

const LOSS_IN_W = 28u;
const LOSS_IN_H = 20u;
const LOSS_IN = LOSS_IN_W * LOSS_IN_H;
const LOSS_HM_W = 22u;
const LOSS_HM_H = 20u;
const LOSS_HM = LOSS_HM_W * LOSS_HM_H;
const LOSS_BRP_W = 22u;
const LOSS_BRP_H = 14u;
const LOSS_BRP = LOSS_BRP_W * LOSS_BRP_H;
const LOSS_HBRP_W = 16u;
const LOSS_HBRP_H = 14u;
const LOSS_HBRP = LOSS_HBRP_W * LOSS_HBRP_H;

var<workgroup> slPhoto: array<u32, LOSS_IN>;
var<workgroup> slWorkA: array<vec4f, LOSS_HM>;
var<workgroup> slWorkB: array<f32, 3u * LOSS_BRP>;
var<workgroup> wgLossErr: atomic<u32>;
var<workgroup> wgLossCnt: atomic<u32>;

fn products(x: f32, y: f32) -> vec4f {
  return vec4f(x, y, x * x + y * y, x * y);
}

fn unpackChannel(packed: u32, shift: u32) -> f32 {
  return f32((packed >> shift) & 255u) * (1.0 / 255.0);
}

fn ssimCoefficients(m: vec4f) -> vec3f {
  let meansSq = dot(m.xy, m.xy);
  let invLumDen = 1.0 / (meansSq + 0.0001);
  let invVarDen = 1.0 / (max(0.0, m.z - meansSq) + 0.0009);
  let lum = (2.0 * m.x * m.y + 0.0001) * invLumDen;
  let structure = (2.0 * (m.w - m.x * m.y) + 0.0009) * invVarDen;
  let dMean = (2.0 * structure * (m.y - lum * m.x)) * invLumDen;
  let dCov = (2.0 * lum) * invVarDen;
  return vec3f(dMean + dCov * (structure * m.x - m.y), -dCov * structure, dCov);
}

fn loadRgb(index: u32, pixels: u32) -> vec3f {
  return vec3f(image[index], image[pixels + index], image[2u * pixels + index]);
}

@compute @workgroup_size(128)
fn lossSubgroups(@builtin(workgroup_id) block: vec3u, @builtin(local_invocation_index) lane: u32) {
  let dims = vec2u(frame.width, frame.height);
  let dimsI = vec2i(min(dims, vec2u(65535u)));
  let pixels = dims.x * dims.y;
  let tileCols = (dims.x + 15u) / 16u;
  let tileRows = (dims.y + 15u) / 16u;
  let tileCol = block.x;
  let tileRow = block.y >> 1u;
  let halfIdx = block.y & 1u;
  let tileValid = tileCol < tileCols && tileRow < tileRows;
  let halfOrigin = vec2u(tileCol * 16u, tileRow * 16u + halfIdx * 8u);
  let originI = vec2i(halfOrigin);
  let local = vec2u(lane & 15u, lane >> 4u);
  let xy = halfOrigin + local;
  let valid = tileValid && all(xy < dims);
  let useExposure = frame.exposureEnabled != 0u;
  var expR0 = vec4f(1.0, 0.0, 0.0, 0.0);
  var expR1 = vec4f(0.0, 1.0, 0.0, 0.0);
  var expR2 = vec4f(0.0, 0.0, 1.0, 0.0);
  if (useExposure) {
    let eb = frame.viewIndex * 3u;
    expR0 = viewExposures[eb];
    expR1 = viewExposures[eb + 1u];
    expR2 = viewExposures[eb + 2u];
  }
  var xRaw = vec3f(0.0);
  var x = vec3f(0.0);
  var y = vec3f(0.0);
  if (valid) {
    let i = xy.y * dims.x + xy.x;
    xRaw = loadRgb(i, pixels);
    x = select(xRaw, vec3f(dot(expR0.xyz, xRaw) + expR0.w, dot(expR1.xyz, xRaw) + expR1.w, dot(expR2.xyz, xRaw) + expR2.w), useExposure);
    y = unpack4x8unorm(photographs[i]).rgb;
  }
  var dSsim = vec3f(0.0);
  if (frame.ssimWeight > 0.0) {
    let inOrigin = originI - vec2i(6, 6);
    let initInY = lane / LOSS_IN_W;
    let initInX = lane - initInY * LOSS_IN_W;
    var lx = initInX;
    var ly = initInY;
    for (var idx = lane; idx < LOSS_IN; idx += 128u) {
      let px = inOrigin + vec2i(i32(lx), i32(ly));
      var p = 0u;
      if (all(px >= vec2i(0)) && all(px < dimsI)) {
        p = photographs[u32(px.y) * dims.x + u32(px.x)];
      }
      slPhoto[idx] = p;
      lx += 16u;
      ly += 4u;
      if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
    }
    let initHmY = lane / LOSS_HM_W;
    let initHmX = lane - initHmY * LOSS_HM_W;
    for (var channel = 0u; channel < 3u; channel++) {
      let planeBase = channel * pixels;
      let shift = channel * 8u;
      lx = initInX;
      ly = initInY;
      for (var idx = lane; idx < LOSS_IN; idx += 128u) {
        let px = inOrigin + vec2i(i32(lx), i32(ly));
        var xv = 0.0;
        if (all(px >= vec2i(0)) && all(px < dimsI)) {
          let pIdx = u32(px.y) * dims.x + u32(px.x);
          if (useExposure) {
            let prgb = loadRgb(pIdx, pixels);
            let er = select(select(expR0, expR1, channel == 1u), expR2, channel == 2u);
            xv = dot(er.xyz, prgb) + er.w;
          } else {
            xv = image[planeBase + pIdx];
          }
        }
        slWorkB[idx] = xv;
        lx += 16u;
        ly += 4u;
        if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
      }
      workgroupBarrier();
      var hx = initHmX;
      var hy = initHmY;
      for (var row = lane; row < LOSS_HM; row += 128u) {
        let center = hy * LOSS_IN_W + hx + 3u;
        slWorkA[row] = GW0 * products(slWorkB[center], unpackChannel(slPhoto[center], shift))
          + GW1 * (products(slWorkB[center - 1u], unpackChannel(slPhoto[center - 1u], shift))
                 + products(slWorkB[center + 1u], unpackChannel(slPhoto[center + 1u], shift)))
          + GW2 * (products(slWorkB[center - 2u], unpackChannel(slPhoto[center - 2u], shift))
                 + products(slWorkB[center + 2u], unpackChannel(slPhoto[center + 2u], shift)))
          + GW3 * (products(slWorkB[center - 3u], unpackChannel(slPhoto[center - 3u], shift))
                 + products(slWorkB[center + 3u], unpackChannel(slPhoto[center + 3u], shift)));
        hx += 18u;
        hy += 5u;
        if (hx >= LOSS_HM_W) { hx -= LOSS_HM_W; hy += 1u; }
      }
      workgroupBarrier();
      var cx = initHmX;
      var cy = initHmY;
      for (var idx = lane; idx < LOSS_BRP; idx += 128u) {
        let px = originI + vec2i(i32(cx) - 3, i32(cy) - 3);
        var c = vec3f(0.0);
        if (all(px >= vec2i(0)) && all(px < dimsI)) {
          let center = (cy + 3u) * LOSS_HM_W + cx;
          let m = GW0 * slWorkA[center]
            + GW1 * (slWorkA[center - LOSS_HM_W] + slWorkA[center + LOSS_HM_W])
            + GW2 * (slWorkA[center - 2u * LOSS_HM_W] + slWorkA[center + 2u * LOSS_HM_W])
            + GW3 * (slWorkA[center - 3u * LOSS_HM_W] + slWorkA[center + 3u * LOSS_HM_W]);
          c = ssimCoefficients(m);
        }
        slWorkB[idx] = c.x;
        slWorkB[LOSS_BRP + idx] = c.y;
        slWorkB[2u * LOSS_BRP + idx] = c.z;
        cx += 18u;
        cy += 5u;
        if (cx >= LOSS_BRP_W) { cx -= LOSS_BRP_W; cy += 1u; }
      }
      workgroupBarrier();
      for (var idx = lane; idx < LOSS_HBRP; idx += 128u) {
        let hy = idx >> 4u;
        let hx = idx & 15u;
        let cB = hy * LOSS_BRP_W + hx + 3u;
        let cR = LOSS_BRP + cB;
        let cP = 2u * LOSS_BRP + cB;
        let hb = GW0 * slWorkB[cB]
          + GW1 * (slWorkB[cB - 1u] + slWorkB[cB + 1u])
          + GW2 * (slWorkB[cB - 2u] + slWorkB[cB + 2u])
          + GW3 * (slWorkB[cB - 3u] + slWorkB[cB + 3u]);
        let hr = GW0 * slWorkB[cR]
          + GW1 * (slWorkB[cR - 1u] + slWorkB[cR + 1u])
          + GW2 * (slWorkB[cR - 2u] + slWorkB[cR + 2u])
          + GW3 * (slWorkB[cR - 3u] + slWorkB[cR + 3u]);
        let hp = GW0 * slWorkB[cP]
          + GW1 * (slWorkB[cP - 1u] + slWorkB[cP + 1u])
          + GW2 * (slWorkB[cP - 2u] + slWorkB[cP + 2u])
          + GW3 * (slWorkB[cP - 3u] + slWorkB[cP + 3u]);
        slWorkA[idx] = vec4f(hb, hr, hp, 0.0);
      }
      workgroupBarrier();
      if (valid) {
        let center = (local.y + 3u) * LOSS_HBRP_W + local.x;
        let brp = (GW0 * slWorkA[center]
          + GW1 * (slWorkA[center - LOSS_HBRP_W] + slWorkA[center + LOSS_HBRP_W])
          + GW2 * (slWorkA[center - 2u * LOSS_HBRP_W] + slWorkA[center + 2u * LOSS_HBRP_W])
          + GW3 * (slWorkA[center - 3u * LOSS_HBRP_W] + slWorkA[center + 3u * LOSS_HBRP_W])).xyz;
        dSsim[channel] = brp.x + brp.y * x[channel] + brp.z * y[channel];
      }
      workgroupBarrier();
    }
  }
  var err = 0u;
  var cnt = 0u;
  var expGradOut = vec3f(0.0);
  let cellSlot = (tileRow * tileCols + tileCol) * BATCH + halfIdx * 32u + (local.y >> 1u) * 8u + (local.x >> 1u);
  let sub = ((local.y & 1u) << 1u) | (local.x & 1u);
  if (valid) {
    let diff = x - y;
    let clampedSsim = clamp(dSsim, vec3f(-25.0), vec3f(25.0));
    let charb = diff * inverseSqrt(diff * diff + 1e-4);
    let grad = ((1.0 - frame.ssimWeight) * charb - frame.ssimWeight * clampedSsim + diff) / 3.0;
    expGradOut = grad;
    let gradOut = select(
      grad,
      vec3f(
        expR0.x * grad.x + expR1.x * grad.y + expR2.x * grad.z,
        expR0.y * grad.x + expR1.y * grad.y + expR2.y * grad.z,
        expR0.z * grad.x + expR1.z * grad.y + expR2.z * grad.z,
      ),
      useExposure,
    );
    switch sub {
      case 0u: {
        raysOut[cellSlot].g0_t0.x = gradOut.x;
        raysOut[cellSlot].g0_t0.y = gradOut.y;
        raysOut[cellSlot].g0_t0.z = gradOut.z;
      }
      case 1u: {
        raysOut[cellSlot].g1_t1.x = gradOut.x;
        raysOut[cellSlot].g1_t1.y = gradOut.y;
        raysOut[cellSlot].g1_t1.z = gradOut.z;
      }
      case 2u: {
        raysOut[cellSlot].g2_t2.x = gradOut.x;
        raysOut[cellSlot].g2_t2.y = gradOut.y;
        raysOut[cellSlot].g2_t2.z = gradOut.z;
      }
      default: {
        raysOut[cellSlot].g3_t3.x = gradOut.x;
        raysOut[cellSlot].g3_t3.y = gradOut.y;
        raysOut[cellSlot].g3_t3.z = gradOut.z;
      }
    }
    err = u32(round(dot(abs(diff), vec3f(1024.0 / 3.0))));
    cnt = 1u;
  } else if (tileValid) {
    switch sub {
      case 0u: {
        raysOut[cellSlot].g0_t0.x = 0.0;
        raysOut[cellSlot].g0_t0.y = 0.0;
        raysOut[cellSlot].g0_t0.z = 0.0;
      }
      case 1u: {
        raysOut[cellSlot].g1_t1.x = 0.0;
        raysOut[cellSlot].g1_t1.y = 0.0;
        raysOut[cellSlot].g1_t1.z = 0.0;
      }
      case 2u: {
        raysOut[cellSlot].g2_t2.x = 0.0;
        raysOut[cellSlot].g2_t2.y = 0.0;
        raysOut[cellSlot].g2_t2.z = 0.0;
      }
      default: {
        raysOut[cellSlot].g3_t3.x = 0.0;
        raysOut[cellSlot].g3_t3.y = 0.0;
        raysOut[cellSlot].g3_t3.z = 0.0;
      }
    }
  }
  let sErr = subgroupAdd(err);
  let sCnt = subgroupAdd(cnt);
  if (subgroupElect()) {
    if (sErr != 0u) { atomicAdd(&wgLossErr, sErr); }
    if (sCnt != 0u) { atomicAdd(&wgLossCnt, sCnt); }
  }
  workgroupBarrier();
  if (lane == 0u) {
    let totalErr = atomicLoad(&wgLossErr);
    let totalCnt = atomicLoad(&wgLossCnt);
    if (totalErr != 0u) { atomicAdd(&stats[0], totalErr); }
    if (totalCnt != 0u) { atomicAdd(&stats[1], totalCnt); }
    if (all(block.xy == vec2u(0u))) {
      atomicStore(&stats[3], frame.count);
    }
  }
  if (useExposure) {
    let pxScale = 16777216.0 / max(1.0, f32(pixels));
    let xr = vec4f(xRaw, 1.0);
    for (var row = 0u; row < 3u; row++) {
      let gv = select(vec4f(0.0), expGradOut[row] * xr, valid);
      slWorkB[lane] = gv.x;
      slWorkB[128u + lane] = gv.y;
      slWorkB[256u + lane] = gv.z;
      slWorkB[384u + lane] = gv.w;
      workgroupBarrier();
      for (var s = 64u; s > 0u; s >>= 1u) {
        if (lane < s) {
          slWorkB[lane] += slWorkB[lane + s];
          slWorkB[128u + lane] += slWorkB[128u + lane + s];
          slWorkB[256u + lane] += slWorkB[256u + lane + s];
          slWorkB[384u + lane] += slWorkB[384u + lane + s];
        }
        workgroupBarrier();
      }
      if (lane < 4u) {
        let sum = slWorkB[lane * 128u];
        let fixed = i32(round(clamp(sum * pxScale, -134217728.0, 134217728.0)));
        if (fixed != 0) {
          atomicAdd(&exposureGrad[row * 4u + lane], fixed);
        }
      }
      workgroupBarrier();
    }
  }
}
`,Ba=`${He}
${Mn}`,za=`enable subgroups;
${He}
${Bt}`;function dn(e,n,t){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replace(n,t)}function ze(e,n,t){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replaceAll(n,t)}function Ra(){const e=Mn.indexOf("// Fused single-pass 7x7 separable SSIM");if(e<0)throw new Error("f16 WGSL transform could not find render section boundary");let n=Mn.slice(0,e);return n=dn(n,`struct TileSplat {
  center: vec2f,
  halfLimit: f32,
  qLimit: f32,   // packed into free 4-byte padding at offset 12 (size remains 48 B)
  lower: vec3f,
  id: u32,
  color: vec4f,
}`,`struct TileSplat {
  center: vec2f,
  color: vec4<f16>,
  lowerX: f32,
  lowerY: f32,
  lowerZ: f32,
  halfLimit: f16,
  qLimit: f16,
}`),n=dn(n,`fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  // Read subtraction-free Cholesky factor L directly from Projected.conic.xyz.
  var lower = p.conic.xyz;
  var halfLimit = 0.0;
  var qLimit = 0.0;
  if (forward) {
    // p.conic.w = sqrt(2*ln(255*alpha) * cov.z) + 0.01; add 3.5 for half-tile rows.
    halfLimit = p.conic.w + 3.5;
    // Keep L unscaled so q = dot(w, w) matches bins.wgsl and backward() bit-for-bit.
    qLimit = 2.0 * log(255.0 * p.color.w) + 0.0002;
  }
  cache[lane] = TileSplat(p.center.xy, halfLimit, qLimit, lower, id, p.color);
}`,`fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  var halfLimit = f16(0.0);
  var qLimit = f16(0.0);
  if (forward) {
    // Round limits slightly up so f16 quantization never drops a live splat.
    halfLimit = f16(min(65500.0, (p.conic.w + 3.5) * 1.002 + 0.0625));
    let rawQLimit = 2.0 * log(255.0 * p.color.w) + 0.0002;
    qLimit = select(f16(-1.0), f16(min(65500.0, rawQLimit * 1.002 + 0.02)), rawQLimit >= 0.0);
  }
  cache[lane] = TileSplat(
    p.center.xy,
    vec4<f16>(clamp(p.color, vec4f(-65500.0), vec4f(65500.0))),
    p.conic.x, p.conic.y, p.conic.z,
    halfLimit, qLimit,
  );
}`),n=ze(n,"if (abs(g.center.y - halfY) > g.halfLimit) { continue; }","if (abs(g.center.y - halfY) > f32(g.halfLimit)) { continue; }"),n=ze(n,"let u0 = dot(g.lower.xy, d);",`let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);
        let u0 = dot(gLower.xy, d);`),n=ze(n,"let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));",`let gColor = vec4f(g.color);
        let alpha = min(vec4f(MAX_ALPHA), gColor.w * exp2(-0.7213475204444817 * q));`),n=ze(n,"g.lower.x","gLower.x"),n=ze(n,"g.lower.y","gLower.y"),n=ze(n,"g.lower.z","gLower.z"),n=ze(n,"g.qLimit","f32(g.qLimit)"),n=ze(n,"g.color.rgb","gColor.rgb"),`enable f16;
${He}
${n}`}function Pa(){let e=Bt;return e=dn(e,`struct TileSplat {
  lower: vec3f,
  id: u32,
  color: vec4f,
  center: vec2f,
}`,`struct TileSplat {
  center: vec2f,
  color: vec4<f16>,
  lowerX: f32,
  lowerY: f32,
  lowerZ: f32,
  id: u32,
}`),e=dn(e,"cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);","cache[lane] = TileSplat(p.center.xy, vec4<f16>(clamp(p.color, vec4f(-65500.0), vec4f(65500.0))), p.conic.x, p.conic.y, p.conic.z, id);"),e=ze(e,`let g = cache[k];
          let d = pixel0 - g.center;`,`let g = cache[k];
          let gColor = vec4f(g.color);
          let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);
          let d = pixel0 - g.center;`),e=ze(e,"g.color.w","gColor.w"),e=ze(e,"g.color.rgb","gColor.rgb"),e=ze(e,"g.lower.xy","gLower.xy"),e=ze(e,"g.lower.yz","gLower.yz"),e=ze(e,"g.lower.x","gLower.x"),e=ze(e,"g.lower.y","gLower.y"),e=ze(e,"g.lower.z","gLower.z"),`enable subgroups;
enable f16;
${He}
${e}`}async function Ca(e){const{device:n}=e,t="3DGS tile raster and gradients",a=n.createShaderModule({label:t,code:Ba}),i=e.photoBytes/4,l=(K,se)=>e.createBuffer({label:K,size:se,usage:GPUBufferUsage.STORAGE}),r=Aa(e),s=l("Rendered RGB",i*12),d=l("Supervised rays",e.maxTiles*64*96),o=["uniform","read-only-storage","read-only-storage","read-only-storage","read-only-storage","storage","storage","storage","storage","storage","read-only-storage","storage","read-only-storage","storage","storage"],c=(K,se,ue=!1,te=!1)=>se.map(de=>({binding:de,buffer:K[de],type:ue&&(de===7||de===9)||te&&de===8?"read-only-storage":o[de],dynamic:de===0||de===4,size:de===0?Oe:de===4?e.photoBytes:void 0})),f=await r,p=!!e.exposureCompensation,u=Math.max(1,e.viewCount??1),g=p?u*12*4:64,S=e.createBuffer({label:"Per-view affine exposures",size:g,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,...p?{mappedAtCreation:!0}:{}});if(p){const K=new Float32Array(S.getMappedRange());for(let se=0;se<u;se++){const ue=se*12;K[ue]=1,K[ue+5]=1,K[ue+10]=1}S.unmap()}const b=l("Exposure gradient accumulator",64),x=l("Exposure Adam moments",p?u*28*4:64),O=[e.frame,e.projected,f.ranges,f.pairs,e.target,e.gradients,e.stats,f.scratch,s,d,f.tileOrder,d,S,b,x],w=(K,se,ue=a,te=!1,de=!1,ce)=>$e(n,K,ue,K,c(O,se,te,de),ce);function C(K,se,ue,te,de,ce=!1){let ge=!1;n.pushErrorScope("validation");let ve;try{const ke=n.createShaderModule({label:K,code:se()});ve=w(ue,te,ke,ce).catch(fe=>{if(!(fe instanceof GPUPipelineError))throw fe;return ge=!0,de()})}catch{ge=!0,ve=de()}const _e=n.popErrorScope();return ve.then(async ke=>await _e&&!ge?de():ke,async ke=>{throw await _e,ke})}const v=!!n.features?.has("subgroups"),P=v,h=v,G=P&&e.subgroupMinSize>=32,_=P&&!!n.features?.has("shader-f16"),R=[0,1,2,3,7,8,9,10],y=[0,4,6,8,9,12,13],L=[0,4,6,8,11,12,13],j=[0,1,2,3,5,7,9,10];let Z=!1;const V=_?(Z=!0,C(`${t} render (f16)`,Ra,"render",R,()=>(Z=!1,w("render",R,a)))):w("render",R,a);let X,ee;const q=K=>K?(X??=n.createShaderModule({label:`${t} (subgroups f16)`,code:Pa()}),X):(ee??=n.createShaderModule({label:`${t} (subgroups)`,code:za}),ee);function $(K,se,ue,te,de=!1,ce=!1,ge){let ve=!1;n.pushErrorScope("validation");let _e;try{const fe=K();_e=w(se,ue,fe,de,ce,ge).catch(we=>{if(!(we instanceof GPUPipelineError))throw we;return ve=!0,te()})}catch{ve=!0,_e=te()}const ke=n.popErrorScope();return _e.then(async fe=>await ke&&!ve?te():fe,async fe=>{throw await ke,fe})}const B=e.subgroupMinSize>=12?1:0;let m=!1,k=!1,z=!1;const D=(K=2)=>$(()=>q(!1),"backward",j,()=>(m=!1,z=!1,w("backward",j,a)),!0,!1,{SG_WIDE:B,TRACK_MODE:K}),H=(K=2)=>$(()=>q(!1),"backwardWarp32",j,()=>(z=!1,D(K)),!0,!1,{SG_WIDE:B,TRACK_MODE:K});let ne,ae=null;G?(m=!0,z=!0,ne=_?(k=!0,$(()=>q(!0),"backwardWarp32",j,()=>(k=!1,H(1)),!0,!1,{SG_WIDE:B,TRACK_MODE:1})):H(1),ae=_?$(()=>q(!0),"backwardWarp32",j,()=>H(0),!0,!1,{SG_WIDE:B,TRACK_MODE:0}):H(0)):P?(m=!0,ne=_?(k=!0,$(()=>q(!0),"backward",j,()=>(k=!1,D(1)),!0,!1,{SG_WIDE:B,TRACK_MODE:1})):D(1),ae=_?$(()=>q(!0),"backward",j,()=>D(0),!0,!1,{SG_WIDE:B,TRACK_MODE:0}):D(0)):ne=w("backward",j,a);let N=y,Y=!1,A;if(h){N=L,Y=!0;const K=()=>$(()=>q(!1),"lossSubgroups",L,()=>(N=y,Y=!1,w("loss",y,a)),!1,!0);A=_&&P?$(()=>q(!0),"lossSubgroups",L,K,!1,!0):K()}else A=w("loss",y,a);const Q=p?(()=>{const K=n.createShaderModule({label:"Per-view exposure Adam update",code:`${He}
@group(0) @binding(0) var<uniform> frame: Frame;
@group(0) @binding(12) var<storage, read_write> viewExposures: array<f32>;
@group(0) @binding(13) var<storage, read_write> exposureGrad: array<atomic<i32>>;
@group(0) @binding(14) var<storage, read_write> exposureMoments: array<f32>;

@compute @workgroup_size(12)
fn updateExposure(@builtin(local_invocation_index) lane: u32) {
  if (frame.exposureEnabled == 0u || frame.viewIndex >= frame.exposureViewCount) { return; }
  let v = frame.viewIndex;
  let row = lane >> 2u;
  let col = lane & 3u;
  let isDiag = row == col;
  let idVal = select(0.0, 1.0, isDiag);
  let gRaw = f32(atomicExchange(&exposureGrad[lane], 0)) * (1.0 / 16777216.0);
  let cur = viewExposures[v * 12u + lane];
  let g = gRaw + 0.02 * (cur - idVal);
  let mBase = v * 28u;
  let t = exposureMoments[mBase + 24u] + 1.0;
  workgroupBarrier();
  if (lane == 0u) { exposureMoments[mBase + 24u] = t; }
  let m = 0.9 * exposureMoments[mBase + lane] + 0.1 * g;
  let vv = 0.999 * exposureMoments[mBase + 12u + lane] + 0.001 * g * g;
  exposureMoments[mBase + lane] = m;
  exposureMoments[mBase + 12u + lane] = vv;
  let lr = 0.002 * frame.lrScale;
  let bc1 = 1.0 - pow(0.9, t);
  let bc2 = 1.0 - pow(0.999, t);
  let delta = lr * (m / bc1) / (sqrt(vv / bc2) + 1e-8);
  let lo = select(-0.25, 0.5, isDiag);
  let hi = select(0.25, 2.0, isDiag);
  viewExposures[v * 12u + lane] = clamp(cur - delta, lo, hi);
  if (frame.step % 25u == 0u && frame.exposureViewCount >= 2u) {
    workgroupBarrier();
    let vc = frame.exposureViewCount;
    var sumDrift = 0.0;
    for (var k = 0u; k < vc; k++) {
      sumDrift += viewExposures[k * 12u + lane] - idVal;
    }
    let meanDrift = sumDrift / f32(vc);
    for (var k = 0u; k < vc; k++) {
      let idx = k * 12u + lane;
      viewExposures[idx] = clamp(viewExposures[idx] - meanDrift, lo, hi);
    }
  }
}`});return $e(n,"updateExposure",K,"updateExposure",[{binding:0,buffer:e.frame,type:"uniform",dynamic:!0,size:Oe},{binding:12,buffer:S,type:"storage"},{binding:13,buffer:b,type:"storage"},{binding:14,buffer:x,type:"storage"}])})():Promise.resolve(null),J=await Promise.all([V,A,ne,ae??Promise.resolve(null),Q]);let re=J[0];const ie=J[1];let T=J[2],U=J[3];const M=J[4];Z!==k&&(Z?(re=await w("render",R,a),Z=!1):k&&(T=await D(1),U=await D(0),k=!1));function F(K,se,ue=!1,te=!1){const de=c(O,se,ue,te),ce=se.includes(4),ge=un(n,K,de,K.label);return(ve,_e,ke,fe,we)=>{const pe=fe?.buffer??e.frame,Be=fe?.offset??0;if(ve.setPipeline(K),ce){const he=we?.buffer??e.target,Ae=we?.offset??0;ve.setBindGroup(0,ge.get(pe,he),[Be,Ae])}else ve.setBindGroup(0,ge.get(pe),[Be]);ve.dispatchWorkgroups(_e,ke)}}function le(K,se,ue=!1,te=0){const de=c(O,se,ue),ce=un(n,K,de,K.label);return(ge,ve,_e)=>{const ke=_e?.buffer??e.frame,fe=_e?.offset??0;ge.setPipeline(K),ge.setBindGroup(0,ce.get(ke),[fe]),ge.dispatchWorkgroupsIndirect(ve,te)}}const E=z?16:0,I=F(re,R),W=F(ie,N,!1,Y),oe=le(T,j,m,E),me=U&&m?le(U,j,m,E):oe,be=M?F(M,[0,12,13,14]):void 0;function ye(K,se,ue,te,de,ce){const ge=Math.ceil(se/16),ve=Math.ceil(ue/16);I(K,ge*ve,1,te),W(K,ge,ve*2,te,de),be&&be(K,1,1,te),(ce===!1?me:oe)(K,f.rasterDispatch,te)}const xe=((K,se,ue,te)=>{f.bin(K,se,ue,te);const de=K.beginComputePass({label:t});ye(de,ue,te),de.end()});return xe.clearBins=f.clear,xe.clearBinsInPass=f.clearInPass,xe.dispatchInPass=(K,se,ue,te,de,ce,ge,ve)=>{f.dispatch(K,se,de,ge),ye(K,ue,te,de,ce,ve)},xe}const Ia=`struct StructureFilter {
  stage: u32,
  radius: u32,
  level: u32,
  frequency2: f32,
  taps: array<vec4f, ST_TAPS>,
}

@group(0) @binding(1) var<storage, read> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read> projected: array<Projected>;
@group(0) @binding(3) var<storage, read> derivatives: array<PackedGradient>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(6) var<storage, read> photos: array<u32>;
@group(0) @binding(7) var<storage, read_write> stImage: array<vec4f>;
@group(0) @binding(8) var<storage, read_write> stBase: array<vec4f>;
@group(0) @binding(9) var<storage, read_write> stHorizontal: array<vec4f>;
@group(0) @binding(10) var<storage, read_write> stField: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> stPeak: atomic<u32>;
@group(0) @binding(12) var<uniform> stBlur: StructureFilter;
@group(0) @binding(13) var<storage, read> activeIds: array<u32>;

// Cooperative strips including repeated edge pixels. Even the largest
// vertical halo (ST_COLUMNS = 4, radius = 41) uses only 584 * 16 = 9,344 B.
const ST_ROWS = ST_LANES / ST_COLUMNS;
const ROW_STRIP = ST_LANES + 2u * (ST_TAPS - 1u); // 338 vec4f (5,408 B)
const BASE_SPAN = ST_LANES + 2u * ST_BASE_RADIUS; // 264
const BASE_ROW_STRIDE = BASE_SPAN + 2u; // 266
var<workgroup> strip: array<vec4f, ST_LANES + 2u * ST_COLUMNS * (ST_TAPS - 1u)>; // 584 (9,344 B)
var<workgroup> rowStrip: array<vec4f, ROW_STRIP>;
// Packed SoA RGB rows (9,576 B) + Sobel tensor strip (4,224 B) = 13,800 B (< 16 KiB limit).
var<workgroup> baseR: array<f32, 3u * BASE_ROW_STRIDE>;
var<workgroup> baseG: array<f32, 3u * BASE_ROW_STRIDE>;
var<workgroup> baseB: array<f32, 3u * BASE_ROW_STRIDE>;
var<workgroup> baseTensor: array<vec4f, BASE_SPAN>;
var<workgroup> groupPeak: atomic<u32>;
var<workgroup> traceEpsilon: f32;

fn stConvolveRow(p: u32) -> vec4f {
  var result = stBlur.taps[0].xxxy * rowStrip[p];
  for (var d = 1u; d <= stBlur.radius; d++) {
    result += stBlur.taps[d].xxxy * (rowStrip[p - d] + rowStrip[p + d]);
  }
  return result;
}

fn stConvolve(p: u32, stride: u32) -> vec4f {
  var result = stBlur.taps[0].xxxy * strip[p];
  for (var d = 1u; d <= stBlur.radius; d++) {
    let delta = d * stride;
    result += stBlur.taps[d].xxxy * (strip[p - delta] + strip[p + delta]);
  }
  return result;
}

fn cascadeInput(i: u32) -> vec4f {
  if (stBlur.level == 0u) { return unpack4x8unorm(photos[i]); }
  return stImage[i];
}

@compute @workgroup_size(64)
fn clearPeak(@builtin(local_invocation_index) lane: u32) {
  if (lane > 0u) { return; }
  atomicStore(&stPeak, 0u);
}

@compute @workgroup_size(ST_LANES)
fn structureRowsBase(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let start = group.x * ST_LANES;
  let maxX = i32(frame.width) - 1;
  let maxY = i32(frame.height) - 1;
  let y0 = u32(clamp(i32(group.y) - 1, 0, maxY)) * frame.width;
  let y1 = group.y * frame.width;
  let y2 = u32(clamp(i32(group.y) + 1, 0, maxY)) * frame.width;
  let rowOrigin = i32(start) - i32(ST_BASE_RADIUS) - 1;
  for (var k = lane; k < BASE_ROW_STRIDE; k += ST_LANES) {
    let cx = u32(clamp(rowOrigin + i32(k), 0, maxX));
    let p0 = stImage[y0 + cx].rgb;
    let p1 = stImage[y1 + cx].rgb;
    let p2 = stImage[y2 + cx].rgb;
    baseR[k] = p0.r;
    baseG[k] = p0.g;
    baseB[k] = p0.b;
    let r1 = BASE_ROW_STRIDE + k;
    baseR[r1] = p1.r;
    baseG[r1] = p1.g;
    baseB[r1] = p1.b;
    let r2 = 2u * BASE_ROW_STRIDE + k;
    baseR[r2] = p2.r;
    baseG[r2] = p2.g;
    baseB[r2] = p2.b;
  }
  workgroupBarrier();
  for (var k = lane; k < BASE_SPAN; k += ST_LANES) {
    let rawCx = i32(start + k) - i32(ST_BASE_RADIUS);
    let cx = clamp(rawCx, 0, maxX);
    let maxIdx = i32(BASE_ROW_STRIDE) - 1;
    let xl = u32(clamp(max(cx - 1, 0) - rowOrigin, 0, maxIdx));
    let xm = u32(clamp(cx - rowOrigin, 0, maxIdx));
    let xr = u32(clamp(min(cx + 1, maxX) - rowOrigin, 0, maxIdx));
    let tl = vec3f(baseR[xl], baseG[xl], baseB[xl]);
    let tm = vec3f(baseR[xm], baseG[xm], baseB[xm]);
    let tr = vec3f(baseR[xr], baseG[xr], baseB[xr]);
    let ml = vec3f(baseR[BASE_ROW_STRIDE + xl], baseG[BASE_ROW_STRIDE + xl], baseB[BASE_ROW_STRIDE + xl]);
    let mr = vec3f(baseR[BASE_ROW_STRIDE + xr], baseG[BASE_ROW_STRIDE + xr], baseB[BASE_ROW_STRIDE + xr]);
    let bl = vec3f(baseR[2u * BASE_ROW_STRIDE + xl], baseG[2u * BASE_ROW_STRIDE + xl], baseB[2u * BASE_ROW_STRIDE + xl]);
    let bm = vec3f(baseR[2u * BASE_ROW_STRIDE + xm], baseG[2u * BASE_ROW_STRIDE + xm], baseB[2u * BASE_ROW_STRIDE + xm]);
    let br = vec3f(baseR[2u * BASE_ROW_STRIDE + xr], baseG[2u * BASE_ROW_STRIDE + xr], baseB[2u * BASE_ROW_STRIDE + xr]);
    let diagonal = br - tl;
    let opposite = tr - bl;
    let dx = diagonal + opposite + 2.0 * (mr - ml);
    let dy = diagonal - opposite + 2.0 * (bm - tm);
    baseTensor[k] = vec4f(dot(dx, dx), dot(dx, dy), dot(dy, dy), 0.0);
  }
  workgroupBarrier();
  let x = start + lane;
  if (x < frame.width) {
    let p = ST_BASE_RADIUS + lane;
    var result = stBlur.taps[0].xxxy * baseTensor[p];
    for (var d = 1u; d <= ST_BASE_RADIUS; d++) {
      result += stBlur.taps[d].xxxy * (baseTensor[p - d] + baseTensor[p + d]);
    }
    stHorizontal[y1 + x] = result;
  }
}

@compute @workgroup_size(ST_LANES)
fn structureRows(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let start = group.x * ST_LANES;
  let row = group.y * frame.width;
  let radius = stBlur.radius;
  for (var k = lane; k < ST_LANES + 2u * radius; k += ST_LANES) {
    let x = clamp(i32(start + k) - i32(radius), 0, i32(frame.width) - 1);
    let i = row + u32(x);
    if (stBlur.stage == ST_CASCADE) {
      rowStrip[k] = cascadeInput(i);
    } else {
      rowStrip[k] = stBase[i];
    }
  }
  workgroupBarrier();
  let x = start + lane;
  if (x < frame.width) { stHorizontal[row + x] = stConvolveRow(radius + lane); }
}

fn integrateBand(i: u32, value: vec4f) {
  let weight = value.w * value.w * value.w;
  let orientation = value.xyz / (value.x + value.z + traceEpsilon);
  var sum = vec4f(orientation * (stBlur.frequency2 * weight), weight);
  if (stBlur.level == 0u) {
    // Move DoG_1 (stashed by CASCADE 1) into stBase[i].w before overwriting stField[i].
    stBase[i].w = stField[i].x;
  } else {
    sum += stField[i];
  }
  if (stBlur.level + 1u == ST_LEVELS) {
    sum = vec4f(sum.xyz / (sum.w + 1e-6), sum.w);
  }
  stField[i] = sum;
}

@compute @workgroup_size(ST_COLUMNS, ST_ROWS)
fn structureColumnsBase(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let x = group.x * ST_COLUMNS + lane % ST_COLUMNS;
  let start = group.y * ST_ROWS;
  let halo = stBlur.radius * ST_COLUMNS;
  if (x < frame.width) {
    for (var k = lane; k < ST_LANES + 2u * halo; k += ST_LANES) {
      let y = clamp(i32(start + k / ST_COLUMNS) - i32(stBlur.radius), 0, i32(frame.height) - 1);
      strip[k] = stHorizontal[u32(y) * frame.width + x];
    }
  }
  workgroupBarrier();
  let y = start + lane / ST_COLUMNS;
  let valid = x < frame.width && y < frame.height;
  if (valid) {
    let value = stConvolve(halo + lane, ST_COLUMNS);
    // The trace is nonnegative, so its bit pattern preserves ordering.
    atomicMax(&groupPeak, bitcast<u32>(value.x + value.z));
    let i = y * frame.width + x;
    // Preserve DoG_0 written to stBase[i].w by CASCADE 0.
    stBase[i] = vec4f(value.xyz, stBase[i].w);
  }
  workgroupBarrier();
  if (lane == 0u) {
    atomicMax(&stPeak, atomicLoad(&groupPeak));
  }
}

@compute @workgroup_size(ST_COLUMNS, ST_ROWS)
fn structureColumns(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let x = group.x * ST_COLUMNS + lane % ST_COLUMNS;
  let start = group.y * ST_ROWS;
  let halo = stBlur.radius * ST_COLUMNS;
  if (x < frame.width) {
    for (var k = lane; k < ST_LANES + 2u * halo; k += ST_LANES) {
      let y = clamp(i32(start + k / ST_COLUMNS) - i32(stBlur.radius), 0, i32(frame.height) - 1);
      strip[k] = stHorizontal[u32(y) * frame.width + x];
    }
  }
  if (lane == 0u && stBlur.stage == ST_INTEGRATE) {
    // Dividing the base tensor by the image-wide max trace commutes with
    // the linear blur and cancels in T / trace(T), except in its epsilon.
    traceEpsilon = 1e-8 * (bitcast<f32>(atomicLoad(&stPeak)) + 1e-6);
  }
  workgroupBarrier();
  let y = start + lane / ST_COLUMNS;
  if (x >= frame.width || y >= frame.height) { return; }
  let value = stConvolve(halo + lane, ST_COLUMNS);
  let i = y * frame.width + x;
  if (stBlur.stage == ST_CASCADE) {
    // The preceding horizontal pass consumed the old image. Only the
    // same pixel is needed now, so the RGB cascade can advance in place.
    let dog = length(cascadeInput(i).xyz - value.xyz);
    if (stBlur.level == 1u) {
      // Stash DoG_1 in stField[i].x while BASE runs next and preserves DoG_0 in stBase[i].w.
      stField[i].x = dog;
    } else {
      stBase[i].w = dog;
    }
    if (stBlur.level + 1u < ST_LEVELS) { stImage[i] = value; }
  } else {
    integrateBand(i, value);
  }
}

// Wang hashes of adjacent seeds give the two uniforms for Box-Muller.
// This observation precedes Adam, so use the number of completed steps.
fn structureNoise(i: u32) -> vec2f {
  let seed = i * 2654435761u + ((frame.step - 1u) & 65535u) * 40503u;
  var pair = vec2u(seed, seed + 1u);
  pair = (pair ^ (pair >> vec2u(16u)) ^ vec2u(61u)) * 9u;
  pair = (pair ^ (pair >> vec2u(4u))) * 0x27d4eb2du;
  let uv = vec2f(pair ^ (pair >> vec2u(15u))) * (1.0 / 4294967295.0);
  let angle = 6.28318530718 * uv.y;
  return sqrt(-2.0 * log(max(uv.x, 1e-7))) * vec2f(cos(angle), sin(angle));
}

// Field lookup uses zero padding, not the clamped edges of the blurs.
fn fieldTap(p: vec2i) -> vec4f {
  if (any(vec2u(p) >= vec2u(frame.width, frame.height))) { return vec4f(0.0); }
  return stField[u32(p.y) * frame.width + u32(p.x)];
}

// Bilinear structure tensor and accumulated DoG energy weight at half-integer pixel center p.
fn structureFrequency(p: vec2f) -> vec4f {
  let q = p - vec2f(0.5);
  let top = vec2i(floor(q));
  let bottom = top + vec2i(0, 1);
  let f = fract(q);
  let a = mix(fieldTap(top), fieldTap(top + vec2i(1, 0)), f.x);
  let b = mix(fieldTap(bottom), fieldTap(bottom + vec2i(1, 0)), f.x);
  return mix(a, b, f.y);
}

const MIN_STRUCTURE_LOGIT = -2.944439; // log(0.05 / 0.95)

fn scoreOneGaussian(i: u32) {
  let center = projected[i].center;
  if (center.z <= 0.0 || absScreenGradient(i) < 2e-5 || !(gaussians[i].position.w > MIN_STRUCTURE_LOGIT)) {
    return;
  }

  // Score the three actual axes, without mip smoothing or footprint caps.
  let invFocal = 1.0 / frame.intrinsics.xy;
  let ray = (center.xy - frame.intrinsics.zw) * invFocal;
  let size = vec2f(f32(frame.width), f32(frame.height));
  let centerRay = (0.5 * size - frame.intrinsics.zw) * invFocal;
  let limit = 0.65 * size * abs(invFocal);
  let j = jacobian(clamp(ray, centerRay - limit, centerRay + limit), 1.0 / center.z);
  let rawRot = gaussians[i].rotation;
  let rotation = axes(rawRot / max(1e-8, length(rawRot)));
  let scale = exp(gaussians[i].scale.xyz);
  let u = (j.u * rotation) * scale;
  let v = (j.v * rotation) * scale;

  // Subtraction-free 2D Cholesky factor of U U^T + 0.3 I.
  let area = cross(u, v);
  let det = dot(area, area);
  let uu = dot(u, u);
  let vv = dot(v, v);
  let xx2 = uu + 0.3;
  let invXx = inverseSqrt(xx2);
  let xx = xx2 * invXx;
  let yx = dot(u, v) * invXx;
  let yy = sqrt(det + 0.3 * (uu + vv + 0.3)) * invXx;
  let noise = structureNoise(i);
  let p = center.xy + vec2f(xx * noise.x, yx * noise.x + yy * noise.y);
  // Ignore out-of-bounds samples and flat zero-energy regions so skies/walls/borders
  // are never pruned as overresolved.
  if (any(p < vec2f(0.0)) || any(p >= vec2f(f32(frame.width), f32(frame.height)))) { return; }
  let sw = structureFrequency(p);
  if (sw.w < 1e-6) { return; }
  let s = sw.xyz;
  let etaSq = u * u * s.x + (2.0 * u * v) * s.y + v * v * s.z;
  let eta = sqrt(max(vec3f(0.0), etaSq));
  let strongest = max(eta.x, max(eta.y, eta.z));
  history[i].total += 1u;
  if (strongest > 1.0) { history[i].high += 1u; }
  if (strongest <= 0.1) { history[i].low += 1u; }
  // Quantize only the running maxima, not the per-view threshold tests.
  let nextEta = max(vec3f(history[i].etaX, history[i].etaY, history[i].etaZ), floor(eta * 65536.0) / 65536.0);
  history[i].etaX = nextEta.x;
  history[i].etaY = nextEta.y;
  history[i].etaZ = nextEta.z;
}

@compute @workgroup_size(PROJECTION_GROUP)
fn scoreStructure(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
  scoreOneGaussian(i);
}

@compute @workgroup_size(PROJECTION_GROUP)
fn scoreStructureActive(@builtin(global_invocation_id) id: vec3u) {
  let rawId = activeIds[id.x];
  if (rawId == 0xffffffffu || rawId >= frame.count) { return; }
  scoreOneGaussian(rawId);
}
`,fn=4,Ln=1.5,an=3,zt=1+Math.round(4*an*Ln**(fn-1)),Rt=1,Ea=Math.round(4*Rt),Sn=256,_n=4,Tn=1,sn=2,Ze=3;function Oa({device:e,createBuffer:n}){const t=(1+zt)*16,a=e.limits.minUniformBufferOffsetAlignment,i=Math.ceil(t/a)*a,l=1+2*fn,r=new Uint32Array(l),s=new Uint8Array(l),d=n({label:"Structure filters",size:r.length*i,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0}),o=new Float32Array(d.getMappedRange()),c=new Uint32Array(o.buffer);function f(x,O){const w=Math.round(4*O);let C=1;o[x]=1;for(let v=1;v<=w;v++){const P=Math.exp(-.5*v*v/(O*O));o[x+v*4]=P,C+=2*P}for(let v=0;v<=w;v++)o[x+v*4]/=C;return w}let p=0;function u(x,O,w=0,C=0){const v=p*i;s[p]=x,r[p++]=v;const P=v/4;c[P]=x,c[P+1]=f(P+4,O),c[P+2]=w,x===Ze&&(o[P+3]=1/(C*C),f(P+5,w===0?0:2*C))}const g=1,S=Ln;u(sn,g,0),u(sn,Math.sqrt(S*S-g*g),1),u(Tn,Rt),u(Ze,an*g,0,g),u(Ze,an*S,1,S);let b=S;for(let x=2;x<fn;x++){const O=Ln**x;u(sn,Math.sqrt(O*O-b*b),x),u(Ze,an*O,x,O),b=O}return d.unmap(),{buffer:d,size:t,offsets:r,stages:s}}async function Ma(e,n){const{device:t,frame:a,target:i}=e,l=t.createShaderModule({label:"Structure tensor and anisotropic split votes",code:`${He}
      const ST_LANES = ${Sn}u;
      const ST_COLUMNS = ${_n}u;
      const ST_TAPS = ${zt}u;
      const ST_BASE_RADIUS = ${Ea}u;
      const ST_LEVELS = ${fn}u;
      const ST_BASE = ${Tn}u;
      const ST_CASCADE = ${sn}u;
      const ST_INTEGRATE = ${Ze}u;
      ${At}
      ${Ia}`}),r=m=>e.createBuffer({label:m,size:e.photoBytes*4,usage:GPUBufferUsage.STORAGE}),s=r("Structure field"),d=e.createBuffer({label:"Peak structure trace",size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),o=Oa(e),c=GPUShaderStage.COMPUTE,f=t.createBindGroupLayout({entries:[{binding:0,visibility:c,buffer:{type:"uniform",hasDynamicOffset:!0}},{binding:6,visibility:c,buffer:{type:"read-only-storage",hasDynamicOffset:!0}},{binding:7,visibility:c,buffer:{type:"storage"}},{binding:8,visibility:c,buffer:{type:"storage"}},{binding:9,visibility:c,buffer:{type:"storage"}},{binding:10,visibility:c,buffer:{type:"storage"}},{binding:11,visibility:c,buffer:{type:"storage"}},{binding:12,visibility:c,buffer:{type:"uniform",hasDynamicOffset:!0}}]}),p=[r("Structure RGB cascade"),r("Structure base and band"),r("Structure horizontal pass"),s,d],u=new WeakMap;function g(m,k){let z=u.get(m);z||(z=new WeakMap,u.set(m,z));let D=z.get(k);return D||(D=t.createBindGroup({layout:f,entries:[{binding:0,resource:{buffer:m,offset:0,size:Oe}},{binding:6,resource:{buffer:k,offset:0,size:e.photoBytes}},{binding:7,resource:{buffer:p[0]}},{binding:8,resource:{buffer:p[1]}},{binding:9,resource:{buffer:p[2]}},{binding:10,resource:{buffer:p[3]}},{binding:11,resource:{buffer:p[4]}},{binding:12,resource:{buffer:o.buffer,size:o.size}}]}),z.set(k,D)),D}const S=t.createPipelineLayout({bindGroupLayouts:[f]}),b=[{binding:0,buffer:a,type:"uniform",dynamic:!0,size:Oe},{binding:1,buffer:e.params,type:"read-only-storage"},{binding:2,buffer:e.projected,type:"read-only-storage"},{binding:3,buffer:e.gradients,type:"read-only-storage"},{binding:5,buffer:n,type:"storage"},{binding:10,buffer:s,type:"storage"}],x=[...b,{binding:13,buffer:e.activeIds,type:"read-only-storage"}],O=(m,k=S)=>t.createComputePipelineAsync({label:m,layout:k,compute:{module:l,entryPoint:m}}),[w,C,v,P,h,G,_]=await Promise.all([O("clearPeak","auto"),O("structureRows"),O("structureRowsBase"),O("structureColumns"),O("structureColumnsBase"),$e(t,"scoreStructure",l,"scoreStructure",b),$e(t,"scoreStructureActive",l,"scoreStructureActive",x)]),R=t.createBindGroup({layout:w.getBindGroupLayout(0),entries:[{binding:11,resource:{buffer:d}}]}),y=un(t,G,b,"scoreStructure"),L=_.getBindGroupLayout(0),j=new WeakMap;function Z(m,k){let z=j.get(m);z||(z=new WeakMap,j.set(m,z));let D=z.get(k);return D||(D=t.createBindGroup({layout:L,entries:x.map(H=>({binding:H.binding,resource:{buffer:H.binding===0?m:H.binding===13?k:H.buffer,...H.size!==void 0?{offset:0,size:H.size}:{}}}))}),z.set(k,D)),D}const V=new Uint32Array(3);let X=!1;const ee=()=>{if(!X){X=!0;for(const m of p)m.destroy();o.buffer.destroy()}},q=m=>{X||m.clearBuffer(d)},$=(m,k,z,D,H,ne,ae)=>{if(!k||X)return;const N=H?.buffer??a,Y=H?.offset??0,A=ne?.buffer??i,Q=ne?.offset??0;m.setPipeline(w),m.setBindGroup(0,R),m.dispatchWorkgroups(1);const J=Math.ceil(z/Sn),re=Math.ceil(z/_n),ie=Math.ceil(D/(Sn/_n)),T=g(N,A);V[0]=Y,V[1]=Q;for(let U=0;U<o.offsets.length;U++){V[2]=o.offsets[U];const M=o.stages[U]===Tn;m.setPipeline(M?v:C),m.setBindGroup(0,T,V,0,3),m.dispatchWorkgroups(J,D),m.setPipeline(M?h:P),m.dispatchWorkgroups(re,ie)}ae?(m.setPipeline(_),m.setBindGroup(0,Z(N,ae.ids),[Y]),m.dispatchWorkgroupsIndirect(ae.dispatch,0)):(m.setPipeline(G),m.setBindGroup(0,y.get(N),[Y]),Je(m,k))},B=((m,k,z,D)=>{if(!k||X)return;const H=m.beginComputePass({label:"Structure observation"});$(H,k,z,D),H.end()});return B.clear=q,B.dispose=ee,B.dispatchInPass=$,B}const La=20,Ta=50,Ga=100,ct=4*1024*1024,ut="colmap-gaussian-device",dt="colmap-gaussian-optimization";function Gn(e,n,t){const a=t??Qe(n);return a.resetEvery>0&&e>a.densifyFrom&&e<=a.densifyTo&&e<n&&e%a.resetEvery===0}function Wa(e,n){if(n.structureEvery<=0||n.densifyTo<=n.densifyFrom)return 0;const t=Math.min(e,n.densifyTo);for(let a=Math.floor(t/n.structureEvery)*n.structureEvery;a>n.densifyFrom;a-=n.structureEvery)if(!Gn(a,e,n))return a;return 0}function Da(e){if(!Number.isInteger(e)||e<1||e>4294967295)throw new RangeError("Invalid training step count.")}async function $a(e,n,t,a=gt){const i=pt(a),{steps:l,maxImageSize:r}=i;Da(l);const s=Qe(l,i);return Fa(n,async(d,o,c)=>{const[f,p,u]=await Promise.all([d,c,$r(e,o,t,r,d,i.maxGaussians)]);o.throwIfAborted();const g=hr(u,l,i.maxGaussians),S=g.seeds.length/6;t({stage:"Initializing Gaussians",completed:0,total:1,splats:S}),o.throwIfAborted();const b=Ar(f,S,g.views,l,i,p.info),x=er()?void 0:await ft(f,()=>ca(b,oa(g),o)),{count:O,loss:w}=await qa(b,g,o,t,l,!0,x?.pack,s,!!i.earlyStop);o.throwIfAborted(),b.destroyScratch(),g.views.length=0;const C=x&&await ft(f,()=>(x.pack(O,l,s.shDegree>=1&&l>=s.sh1Start),x),x);o.throwIfAborted(),t({stage:"Preparing PLY",completed:l,total:l,splats:O,loss:w}),o.throwIfAborted();let v;const P=await ia(b,O,o,h=>{v=h},s.shDegree);return o.throwIfAborted(),b.params.destroy(),b.bands.destroy(),nr(P,O,s.shDegree,p)||!C?{value:P}:{value:P,handoff:()=>C.retain(P,v)}})}async function ft(e,n,t){e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"),e.pushErrorScope("internal");let a,i=!1;try{a=await n()}catch(l){if(i=!0,!(l instanceof GPUPipelineError))throw t?.dispose(),l}finally{const[l,r,s]=await Promise.all([e.popErrorScope(),e.popErrorScope(),e.popErrorScope()]);(i||l||r||s)&&((a??t)?.dispose(),a=void 0)}return a}function Ua(e){return e instanceof TypeError||e instanceof DOMException&&(e.name==="OperationError"||e.name==="NotSupportedError")}function Ha(e){const n=globalThis.navigator?.wakeLock;if(!n?.request||e.aborted)return()=>{};let t,a=!1;const i=()=>{a||e.aborted||t||n.request("screen").then(r=>{if(a||e.aborted){r.release().catch(()=>{});return}t=r,r.addEventListener?.("release",()=>{t===r&&(t=void 0)},{once:!0})}).catch(()=>{})},l=()=>{typeof document<"u"&&document.visibilityState==="visible"&&i()};return i(),typeof document<"u"&&document.addEventListener("visibilitychange",l),()=>{if(a)return;a=!0,typeof document<"u"&&document.removeEventListener("visibilitychange",l);const r=t;t=void 0,r?.release().catch(()=>{})}}async function Fa(e,n){if(e.aborted)throw new DOMException("Training cancelled","AbortError");const t=Qt();if(!t)throw new Error("WebGPU is not supported by this browser.");const a=new AbortController,i=()=>a.abort();e.addEventListener("abort",i,{once:!0});const l=Ha(a.signal);let r,s=!1;try{performance.clearMeasures(ut);const d=performance.now(),o=Kt(t,{signal:a.signal}).then(p=>{if(p.adapter)return p.adapter;if(p.reason==="timeout")throw new Error(`WebGPU adapter request timed out after ${p.timeoutMs/1e3} seconds. Close other GPU-intensive apps or tabs and retry.`);if(p.reason==="rejected"){const u=p.errorName?` (${p.errorName})`:"";throw new Error(`The browser rejected the WebGPU adapter request${u}. Check WebGPU access or try another browser.`)}throw new Error("The browser returned no WebGPU adapter. Try an up-to-date browser or another device with WebGPU support.")}),c=o.then(async p=>{a.signal.throwIfAborted();const u=kr(p.limits),{features:g}=p,b=[["timestamp-query","subgroups","shader-f16"].filter(v=>g?.has(v)),["subgroups","shader-f16"],["subgroups"],["shader-f16"],[]],x=new Set,O=[];for(const v of b){if(!v.every(h=>g?.has(h)))continue;const P=v.join(",");x.has(P)||(x.add(P),O.push([...v]))}let w,C;for(const v of O){const P=v.length?{...u,requiredFeatures:v}:u;try{w=await Zn(p,P);break}catch(h){if(a.signal.aborted||!Ua(h))throw h;C=h}}if(!w)if(u.requiredLimits)w=await Zn(p,void 0);else throw C;return a.signal.aborted&&w.destroy(),a.signal.throwIfAborted(),r=w,r.onuncapturederror=v=>{v.preventDefault(),a.abort(new Error(`WebGPU training failed: ${v.error.message}`))},r.lost.then(v=>{a.signal.aborted||a.abort(new Error(`WebGPU device lost during training: ${v.message||v.reason}`))}),performance.measure(ut,{start:d}),r}),f=await Pe(n(c,a.signal,o),a.signal);return a.signal.throwIfAborted(),f.handoff&&(f.handoff(),s=!0),f.value}finally{e.removeEventListener("abort",i),a.abort(),l(),r&&(r.onuncapturederror=null,s||r.destroy())}}async function Na(e,n,t,a){const i=n.views.length>1?hn(n.views):void 0,l=cr(n.seeds,n.stereoRadii,n.shellCount),r=Qr(l.seeds,n.extent,t,l.stereoRadii,a,i,n.shellCount);a&&(n.seeds=new Float32Array(0),n.stereoRadii=void 0,n.shellCount=void 0);const s=await r;t.throwIfAborted();const d=e.device.queue;for(let o=0;o<s.byteLength;o+=ct){const c=Math.min(ct,s.byteLength-o);d.writeBuffer(e.params,o,s.buffer,s.byteOffset+o,c),o+c<s.byteLength&&d.submit([])}}async function qa(e,n,t,a,i,l=!1,r,s=Qe(i),d=!1){t.throwIfAborted();const{device:o}=e;let c=n.seeds.length/6;const f=Wa(i,s),p=xa(e),[u,g,S,b]=await Promise.all([p,Ca(e),Kr(e,n.views),f>0?p.then(({history:X})=>Ma(e,X)):void 0,Na(e,n,t,l)]);let x=b;t.throwIfAborted();const O=Rr(e,n,i,l,s,{initialCount:c}),w=[],C=Or(O.maxBatchSteps,!!r,Le()),v=Mr(o),P=Ge+(v?.bytes??0);let h=0,G=-1/0;function _(X,ee){const q=Math.min(X+ee,i);let $=!1;const B=o.createCommandEncoder({label:"Gaussian training batch"});let m,k=!1;const z=N=>{const Y=v&&(!k||N)?{timestampWrites:{querySet:v.begin.timestampWrites.querySet,...k?{}:{beginningOfPassWriteIndex:0},...N?{endOfPassWriteIndex:1}:{}}}:void 0;return k=!0,B.beginComputePass(Y)},D=(N,Y)=>{for(let A=N;A<=Y;A++){const Q=s.densifyTo>0&&A>s.densifyFrom&&A<=s.densifyTo;if(A<i&&!Gn(A,i,s)&&Q&&(A-s.densifyFrom)%s.densifyEvery===0)return!0}return!1};for(let N=X+1;N<=q;N++){const Y=s.densifyTo>0&&N>s.densifyFrom&&N<=s.densifyTo,A=!!(x&&Y&&N<=f&&N%La===0),Q=Gn(N,i,s),J=N<i&&!Q&&Y&&(N-s.densifyFrom)%s.densifyEvery===0,re=!Q&&!J&&N>s.densifyTo&&N%100===0&&N<=Math.min(i-1,s.densifyTo+100);(J||typeof c!="number")&&m&&(m.end(),m=void 0);const T=N>s.densifyFrom&&N<=s.densifyTo,U=e.batchViews;let M;if(U>1&&typeof c=="number"){const F=(N-X-1)*U;let le;const E=[];for(let I=0;I<U;I++)le=O.beginMicroStep(B,F+I,N,I,U,c),E.push(le);if(M=le,J&&(u.clearGrowth(B),M.frame.buffer!==e.frame&&B.copyBufferToBuffer(M.frame.buffer,M.frame.offset,e.frame,0,Oe)),!m){const I=!D(N,q);m=z(I)}u.clearBatchActiveInPass(m,M.frame);for(let I=0;I<U;I++){const W=E[I];g.clearBinsInPass(m,W.frame,I===0),I===0?u.prepareCoastInPass(m,N,i,W.frame):u.clearActiveInPass(m,W.frame),N===1&&I===0&&S.dispatchInPass(m,c,W.frame),u.projectInPass(m,c,W.frame),u.finalizeActiveInPass(m,W.frame),g.dispatchInPass(m,c,W.width,W.height,W.frame,W.photo,{ids:e.activeIds,dispatch:e.activeDispatch},T),A&&I===U-1&&x.dispatchInPass(m,c,W.width,W.height,W.frame,W.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),u.accumulateWorldGradsInPass(m,W.frame,!0)}xn(N,i)?u.applyBatchAdamFullInPass(m,c,M.frame):u.applyBatchAdamInPass(m,M.frame)}else if(U>1){const F=(N-X-1)*U;let le;for(let E=0;E<U;E++){const I=O.beginMicroStep(B,F+E,N,E,U,c);le=I;const W=z(!1);E===0&&u.clearBatchActiveInPass(W,I.frame),g.clearBinsInPass(W,I.frame,E===0),E===0?u.prepareCoastInPass(W,N,i,I.frame):u.clearActiveInPass(W,I.frame),N===1&&E===0&&S.dispatchInPass(W,c,I.frame),u.projectInPass(W,c,I.frame),u.finalizeActiveInPass(W,I.frame),g.dispatchInPass(W,c,I.width,I.height,I.frame,I.photo,{ids:e.activeIds,dispatch:e.activeDispatch},T),A&&E===U-1&&x.dispatchInPass(W,c,I.width,I.height,I.frame,I.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),u.accumulateWorldGradsInPass(W,I.frame,!0),W.end()}M=le,J&&u.clearGrowth(B),m=z(N===q&&!J),xn(N,i)?u.applyBatchAdamFullInPass(m,c,M.frame):u.applyBatchAdamInPass(m,M.frame)}else{if(M=O.beginStep(B,N-X-1,N,c,!0),J&&(u.clearGrowth(B),M.frame.buffer!==e.frame&&B.copyBufferToBuffer(M.frame.buffer,M.frame.offset,e.frame,0,Oe)),!m){const F=typeof c=="number"?!D(N,q):N===q&&!J;m=z(F)}g.clearBinsInPass(m,M.frame),u.prepareCoastInPass(m,N,i,M.frame),N===1&&S.dispatchInPass(m,c,M.frame),u.projectInPass(m,c,M.frame),u.finalizeActiveInPass(m,M.frame),g.dispatchInPass(m,c,M.width,M.height,M.frame,M.photo,{ids:e.activeIds,dispatch:e.activeDispatch},T),A&&x.dispatchInPass(m,c,M.width,M.height,M.frame,M.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),xn(N,i)?u.updateInPass(m,c,N,i,!0,M.frame):u.updateActiveInPass(m,M.frame,!0)}if(Q?u.resetInPass(m,c,M.frame):re&&S.dispatchInPass(m,c,M.frame),J){const F={buffer:e.frame,offset:0};c=u.growInPass(m,c,F),m.end(),m=void 0,B.copyBufferToBuffer(e.stats,Ge-4,e.frame,qe,4);const le=z(N===q);S.dispatchInPass(le,c),le.end(),$=!0}}m&&(m.end(),m=void 0);const H=w.pop()??e.createBuffer({label:"Training progress",size:P,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});B.copyBufferToBuffer(e.stats,0,H,0,Ge),v?.resolve(B,H);const ne=B.finish();O.flushUniforms((q-X)*e.batchViews),o.queue.submit([ne]);const ae=H.mapAsync(GPUMapMode.READ).catch(N=>({error:N}));return{end:q,steps:q-X,grew:$,readback:H,ready:ae}}const R=performance.now();let y=R,L,j=0,Z=1/0,V=0;try{let X=_(0,1),ee;for(;;){const{end:q,readback:$}=X,B=await X.ready;if(B)throw t.throwIfAborted(),B.error;const m=performance.now(),k=q===i;let z;try{t.throwIfAborted();const D=$.getMappedRange(),H=new Uint32Array(D,0,Ge/4);if(H[2])throw new Error("Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.");if(!H[1])throw new Error("Training sampled no valid photo pixels.");const ne=H[3];if(!ne||ne>e.capacity)throw new Error("Training returned an invalid Gaussian count.");ee?.grew||(c=ne),q>f&&x&&(x.dispose(),x=void 0);const ae=H[0]/(1024*H[1]);d&&q>=s.densifyTo+400&&!k&&!ee?.grew&&(L=L===void 0?ae:.9*L+.1*ae,q-j>=400&&(j>0&&Z>1e-9&&(V=(Z-L)/Z<.003?V+1:0),j=q,Z=L));const N=d&&V>=3&&!ee?.grew;if(q===1||k||N||X.grew||m-h>=Ta){const Q=ae;if(a({stage:"Training",completed:k||N?i:q,total:i,loss:Q,splats:ne}),t.throwIfAborted(),k||N)return performance.clearMeasures(dt),performance.measure(dt,{start:R,end:m}),{count:ne,loss:Q};h=m}const Y=ee?.end??q,A=s.shDegree>=1&&Y>=s.sh1Start;r&&!ee?.grew&&Y<i&&!tr()&&m-G>=Ga&&(r(ne,Y,A),t.throwIfAborted(),G=m),z=C(X.steps,m-y,v?.elapsedMs(D)),y=m}finally{$.unmap(),k||w.push($)}X=ee??_(q,z),ee=X.end<i?_(X.end,z):void 0}}finally{v?.destroy()}}export{Gn as shouldResetOpacity,$a as trainGaussians};
