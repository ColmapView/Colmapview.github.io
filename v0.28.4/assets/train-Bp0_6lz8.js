import{eV as ln,ag as De,ah as Te,eW as Ke,eX as Pt,ad as gn,bq as Hn,eY as Ct,eZ as kn,e_ as Et,e$ as Qe,f0 as pt,f1 as It,n as Pe,ae as gt,aI as yn,f2 as Fn,U as en,f3 as Ot,aJ as Mt,af as Nn,ai as qn,f4 as jn,f5 as Lt,f6 as An,f7 as mt,f8 as Bn,V as Vn,aj as Xn,d$ as Tt,bJ as Gt,eH as Wt,x as Dt,eP as Ut,dz as Ht,f9 as Ft,v as Nt,fa as ht,fb as qt,fc as jt,b9 as Vt,fd as Xt,fe as Yt,bn as Zt,dY as Yn,ff as $t,fg as Jt,fh as Kt}from"./index-DjqNT6kg.js";import{stopTrainingPhotoPrewarmWorkers as Qt,hasPrewarmedPhoto as Zn,takePrewarmedPhotoEntry as er,clearTrainingPhotoPrewarm as nr,MAX_TRAINING_VIEWS as nn,sendTrainingPhotoRequest as tr}from"./photoPrewarm-BHWTsrMw.js";import{S as rr}from"./transforms-RCwYlxvB.js";import"./react-vendor-Gw1A8_TL.js";import"./three-vendor-CumpbDVv.js";import"./ui-vendor-_CoDOXEy.js";const vt=40,Ce=16,yt=vt-Ce,ar=48,Wn=2,Re=6,ir=Math.log(.1/.9),sr=Math.log(.85/.15),$n=16;function mn(e){return e===3?ar:yt}function or(e){return e===3?12:6}function lr(e,n,t){let i=Math.max(16,Math.ceil(t/($n/4))),a=new Float32Array(i*6),l=new Int32Array(i),r=new Int32Array(i),s=0;function d(c){if(c<i)return;const f=i*2,p=new Float32Array(f*6);p.set(a),a=p;const u=new Int32Array(f);u.set(l),l=u;const g=new Int32Array(f);g.set(r),r=g,i=f}function o(c,f){let p=1/0,u=1/0,g=1/0,S=-1/0,y=-1/0,x=-1/0;for(let G=c;G<f;G++){const Z=n[G],j=e[Z],F=e[Z+1],te=e[Z+2];j<p&&(p=j),j>S&&(S=j),F<u&&(u=F),F>y&&(y=F),te<g&&(g=te),te>x&&(x=te)}const L=s++;d(L);const _=L*6;if(a[_]=p,a[_+1]=u,a[_+2]=g,a[_+3]=S,a[_+4]=y,a[_+5]=x,f-c<=$n)return l[L]=~c,r[L]=f,L;const A=S-p,h=y-u,C=x-g;if(A===0&&h===0&&C===0)return l[L]=~c,r[L]=c+4,L;const m=A>=h&&A>=C?0:h>=C?1:2,D=.5*(m===0?p+S:m===1?u+y:g+x);let B=c;for(let G=c;G<f;G++){const Z=n[G];e[Z+m]<D&&(n[G]=n[B],n[B++]=Z)}(B===c||B===f)&&(B=c+f>>1);const z=o(c,B),v=o(B,f);return l[L]=z,r[L]=v,L}return o(0,t),{bounds:a,nodeA:l,nodeB:r}}function bn(e){let n=e&1023;return n=(n|n<<16)&50331903,n=(n|n<<8)&50393103,n=(n|n<<4)&51130563,n=(n|n<<2)&153391689,n>>>0}function Jn(e,n,t){let i=1/0,a=1/0,l=1/0,r=-1/0,s=-1/0,d=-1/0;for(let A=0;A<t;A++){const h=(n+A)*Re,C=e[h],m=e[h+1],D=e[h+2];C<i&&(i=C),C>r&&(r=C),m<a&&(a=m),m>s&&(s=m),D<l&&(l=D),D>d&&(d=D)}const o=r-i,c=s-a,f=d-l,p=o>0&&Number.isFinite(o)?1023.999999/o:0,u=c>0&&Number.isFinite(c)?1023.999999/c:0,g=f>0&&Number.isFinite(f)?1023.999999/f:0,S=new Uint32Array(t),y=new Uint32Array(t);for(let A=0;A<t;A++){const h=(n+A)*Re,C=Math.min(1023,Math.max(0,Math.floor((e[h]-i)*p))),m=Math.min(1023,Math.max(0,Math.floor((e[h+1]-a)*u))),D=Math.min(1023,Math.max(0,Math.floor((e[h+2]-l)*g)));S[A]=(bn(C)<<2|bn(m)<<1|bn(D))>>>0,y[A]=A}let x=y,L=new Uint32Array(t);const _=new Uint32Array(1024);for(let A=0;A<30;A+=10){_.fill(0);for(let m=0;m<t;m++)_[S[x[m]]>>>A&1023]++;let h=0;for(let m=0;m<1024;m++){const D=_[m];_[m]=h,h+=D}for(let m=0;m<t;m++){const D=x[m];L[_[S[D]>>>A&1023]++]=D}const C=x;x=L,L=C}return x}function cr(e,n,t=0){const i=e.length/Re;if(!i||!Number.isInteger(i)||i<=1)return{seeds:e,stereoRadii:n};const a=n?.length??0,l=i-a;if(l<0)return{seeds:e,stereoRadii:n};const r=Math.min(a,Math.max(0,t)),s=a-r;if(l<=1&&s<=1)return{seeds:e,stereoRadii:n};const d=new Float32Array(e.length),o=n?new Float32Array(n.length):void 0;if(l>1){const c=Jn(e,0,l);for(let f=0;f<l;f++){const p=c[f]*Re,u=f*Re;d[u]=e[p],d[u+1]=e[p+1],d[u+2]=e[p+2],d[u+3]=e[p+3],d[u+4]=e[p+4],d[u+5]=e[p+5]}}else l===1&&d.set(e.subarray(0,Re),0);if(n&&o){if(s>1){const c=Jn(e,l,s);for(let f=0;f<s;f++){const p=c[f],u=(l+p)*Re,g=(l+f)*Re;d[g]=e[u],d[g+1]=e[u+1],d[g+2]=e[u+2],d[g+3]=e[u+3],d[g+4]=e[u+4],d[g+5]=e[u+5],o[f]=n[p]}}else if(s===1){const c=l*Re;d.set(e.subarray(c,c+Re),c),o[0]=n[0]}if(r>0){const c=(i-r)*Re;d.set(e.subarray(c),c),o.set(n.subarray(s),s)}}return{seeds:d,stereoRadii:o}}function ur(e,n,t,i,a=0){const l=e.length/Re;if(!l||!Number.isInteger(l))throw new Error("Expected non-empty XYZRGB seed records.");if(!Number.isInteger(a)||a<0)throw new Error("Invalid background shell count.");const r=l-(t?.length??0);if(r<0)throw new Error("More stereo radii than Gaussian seeds.");const s=Math.min(t?.length??0,a),d=l-s;if(!(n>0&&Number.isFinite(n)))throw new Error("Invalid training scene extent.");for(let z=0;z<e.length;z++)if(!Number.isFinite(e[z]))throw new Error("Non-finite Gaussian seed.");const o=new Uint32Array(r);for(let z=0;z<r;z++)o[z]=z*Re;const c=r>1?lr(e,o,r):null,f=c?.bounds,p=c?.nodeA,u=c?.nodeB;let g=new Int32Array(64),S=new Float64Array(64);const y=new Float32Array(l*Ce),x=i?.15:.1,L=i?.45:.5,_=n*1e-6,A=n*x,h=n*L,C=n*16,m=i?.[0]??0,D=i?.[1]??0,B=i?.[2]??0;for(let z=0;z<l;z++){const v=z<r?o[z]:z*Re,G=e[v],Z=e[v+1],j=e[v+2],F=i?Math.hypot(G-m,Z-D,j-B):0,te=i?Math.min(C,Math.max(A,.08*F)):A,le=i?Math.min(C,Math.max(h,.12*F)):h;let $;if(t&&z>=r){if($=t[z-r],!($>0&&Number.isFinite($)))throw new Error("Invalid stereo seed radius.");$=Math.min(le,Math.max(_,$))}else{let P=1/0,w=1/0,k=1/0;if(c){let b=0;for(g[b]=0,S[b++]=0;b>0;){const ae=S[--b],oe=g[b];if(ae>=k)continue;const de=p[oe];if(de<0){const I=~de,q=u[oe];for(let ie=I;ie<q;ie++){const ce=o[ie];if(ce===v)continue;const Q=e[ce]-G,K=e[ce+1]-Z,we=e[ce+2]-j,Ae=Q*Q+K*K+we*we;Ae>=k||(Ae<P?(k=w,w=P,P=Ae):Ae<w?(k=w,w=Ae):k=Ae)}continue}const V=de,E=u[oe],re=V*6,W=Math.max(0,f[re]-G,G-f[re+3]),J=Math.max(0,f[re+1]-Z,Z-f[re+4]),ne=Math.max(0,f[re+2]-j,j-f[re+5]),T=W*W+J*J+ne*ne,U=E*6,X=Math.max(0,f[U]-G,G-f[U+3]),H=Math.max(0,f[U+1]-Z,Z-f[U+4]),pe=Math.max(0,f[U+2]-j,j-f[U+5]),M=X*X+H*H+pe*pe;if(b+2>g.length){const I=g.length*2,q=new Int32Array(I);q.set(g),g=q;const ie=new Float64Array(I);ie.set(S),S=ie}T<=M?(M<k&&(g[b]=E,S[b++]=M),T<k&&(g[b]=V,S[b++]=T)):(T<k&&(g[b]=V,S[b++]=T),M<k&&(g[b]=E,S[b++]=M))}}const O=r>=4?Math.sqrt((P+w+k)/3):r===3?Math.sqrt((P+w)/2):r===2?Math.sqrt(P):n*.01;$=Math.min(te,Math.max(_,O))}const N=Math.log($),R=v/Re*Ce;y[R]=G,y[R+1]=Z,y[R+2]=j,y[R+3]=z>=d?sr:ir,y[R+4]=y[R+5]=y[R+6]=N,y[R+8]=1,y[R+12]=e[v+3],y[R+13]=e[v+4],y[R+14]=e[v+5]}return y}const dr=16e4,fr=3072,pr=Math.PI*(3-Math.sqrt(5));async function gr(e,n,t){t.throwIfAborted();const i=n?.hasPoints()?n:null,a=i?.pointCount??e.points3D?.size??0;if(!a)throw new Error("Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.");const l=Math.min(Te()?8e4:dr,a),r=new Float32Array(6*l);if(i){const s=i.getPositions(),d=i.getColors();if(!s||!d)throw new Error("The sparse point buffers are unavailable. Reload the reconstruction.");for(let o=0;o<l;o++){const c=De(o,a,l)*3,f=o*6;r[f]=s[c],r[f+1]=s[c+1],r[f+2]=s[c+2],r[f+3]=d[c],r[f+4]=d[c+1],r[f+5]=d[c+2]}}else{let s=0,d=0,o=0;for(const c of e.points3D.values()){if(s===o){const f=d*6;if(r.set(c.xyz,f),r[f+3]=c.rgb[0]/255,r[f+4]=c.rgb[1]/255,r[f+5]=c.rgb[2]/255,++d===l)break;o=De(d,a,l)}++s%32768===0&&(await Ke(),t.throwIfAborted())}}for(let s=0;s<r.length;s+=6)for(let d=0;d<3;d++){const o=r[s+d+3];if(!Number.isFinite(r[s+d])||!(o>=0&&o<=1))throw new Error("Invalid sparse point coordinates or color. Check the loaded point cloud.")}return r}function hn(e){return Pt(e)}function vn(e){if(!e.length)return[0,0,0];const n=e.map(({camera:l,center:r})=>r??hn(l));if(n.length>=8){const l=new Float64Array(n.length),r=new Float64Array(n.length),s=new Float64Array(n.length);for(let c=0;c<n.length;c++)l[c]=n[c][0],r[c]=n[c][1],s[c]=n[c][2];l.sort(),r.sort(),s.sort();const d=n.length>>1,o=c=>c.length&1?c[d]:.5*(c[d-1]+c[d]);return[o(l),o(r),o(s)]}let t=0,i=0,a=0;for(const[l,r,s]of n)t+=l,i+=r,a+=s;return[t/n.length,i/n.length,a/n.length]}function bt(e,n){const t=Math.floor(e.length/6);if(n.length>1){const r=n.map(({camera:p,center:u})=>u??hn(p)),[s,d,o]=vn(n);let c=0;if(r.length>=8){const p=new Float64Array(r.length);for(let u=0;u<r.length;u++)p[u]=Math.hypot(r[u][0]-s,r[u][1]-d,r[u][2]-o);p.sort(),c=p[Math.min(p.length-1,Math.floor(.95*(p.length-1)))]}else for(const[p,u,g]of r)c=Math.max(c,Math.hypot(p-s,u-d,g-o));let f=1e-6*Math.hypot(s,d,o);if(t>0){const p=new Float64Array(Math.min(4096,t));for(let g=0;g<p.length;g++){const S=6*De(g,t,p.length);p[g]=Math.hypot(e[S]-s,e[S+1]-d,e[S+2]-o)}p.sort();const u=p[p.length-1>>1];u>0&&(f=Math.max(f,.02*u))}if(c>f)return 1.1*c}if(t>0){const r=new Float32Array(Math.min(4096,t)),s=r.length>=4?Math.max(1,Math.floor(r.length*.05)):0;let d=0;for(let o=0;o<3;o++){for(let f=0;f<r.length;f++)r[f]=e[6*De(f,t,r.length)+o];r.sort();const c=r[r.length-1-s]-r[s];d+=c*c}if(d>0)return .5*Math.sqrt(d)}const[i,a,l]=e;for(const{camera:r}of n){const s=Math.hypot(r[0]*i+r[1]*a+r[2]*l+r[3],r[4]*i+r[5]*a+r[6]*l+r[7],r[8]*i+r[9]*a+r[10]*l+r[11]);if(s>0)return s}}function mr(e,n){const t=bt(e,n);if(t!==void 0)return t;throw new Error("The points and cameras coincide. Load a reconstruction with nonzero scene extent.")}function hr(e,n,t){if(e.views.length<4||n<200||!(e.extent>0&&Number.isFinite(e.extent))||e.seeds.length<6)return e;for(const E of e.views)if(E.width<=0||E.height<=0||E.rgba.byteLength<E.width*E.height*4)return e;const i=Math.floor(e.seeds.length/6),a=fr,l=t&&t>0?Math.min(ln(),t):ln();if(i+a>l)return e;const[r,s,d]=vn(e.views),o=new Float64Array(Math.min(4096,i));for(let E=0;E<o.length;E++){const re=6*De(E,i,o.length);o[E]=Math.hypot(e.seeds[re]-r,e.seeds[re+1]-s,e.seeds[re+2]-d)}o.sort();const c=o[Math.min(o.length-1,Math.floor(.95*(o.length-1)))],f=o[Math.min(o.length-1,Math.floor(.99*(o.length-1)))];if(f<2.8*e.extent||c<2*e.extent)return e;const p=Math.max(8*e.extent,Math.min(24*e.extent,1.15*f)),u=.078*p,g=Math.max(1e-4,.005*e.extent),S=32,y=24,x=24,L=new Uint32Array(e.views.length*x),_=.5*p,A=Math.min(8192,i),h=new Float32Array(A*3);let C=0;for(let E=0;E<A;E++){const re=6*De(E,i,A),W=e.seeds[re],J=e.seeds[re+1],ne=e.seeds[re+2];if(Math.hypot(W-r,J-s,ne-d)>=_)continue;const T=C*3;h[T]=W,h[T+1]=J,h[T+2]=ne,C++}for(let E=0;E<e.views.length;E++){const re=e.views[E],W=re.camera,J=E*x,ne=S/re.width,T=y/re.height;for(let U=0;U<C;U++){const X=U*3,H=h[X],pe=h[X+1],M=h[X+2],I=W[8]*H+W[9]*pe+W[10]*M+W[11];if(I<=g)continue;const q=W[0]*H+W[1]*pe+W[2]*M+W[3],ie=W[4]*H+W[5]*pe+W[6]*M+W[7],ce=W[12]*(q/I)+W[14],Q=W[13]*(ie/I)+W[15];if(ce>=0&&ce<re.width&&Q>=0&&Q<re.height){const K=Math.min(S-1,Math.floor(ce*ne)),we=Math.min(y-1,Math.floor(Q*T));L[J+we]|=1<<K>>>0}}}const m=E=>{E.sort((W,J)=>W-J);const re=E.length>>1;return E.length&1?E[re]:.5*(E[re-1]+E[re])},D=new Float64Array(a*3),B=new Float32Array(a*3),z=new Uint8Array(a);let v=0;const G=[],Z=[],j=[],F=[],te=[],le=[],$=[],N=[],R=[],P=[],w=[];for(let E=0;E<a;E++){const re=1-2*(E+.5)/a,W=Math.sqrt(Math.max(0,1-re*re)),J=pr*E,ne=Math.cos(J)*W,T=re,U=Math.sin(J)*W;D[E*3]=ne,D[E*3+1]=T,D[E*3+2]=U;const X=r+p*ne,H=s+p*T,pe=d+p*U;G.length=0,Z.length=0,j.length=0,F.length=0,te.length=0,le.length=0,$.length=0,N.length=0;for(let M=0;M<e.views.length;M++){const I=e.views[M],q=I.camera,ie=q[8]*X+q[9]*H+q[10]*pe+q[11];if(ie<=g)continue;const ce=q[0]*X+q[1]*H+q[2]*pe+q[3],Q=q[4]*X+q[5]*H+q[6]*pe+q[7],K=q[12]*(ce/ie)+q[14],we=q[13]*(Q/ie)+q[15];if(K>=0&&K<I.width&&we>=0&&we<I.height){const Y=(Math.floor(we)*I.width+Math.floor(K))*4,ue=I.rgba[Y],se=I.rgba[Y+1],he=I.rgba[Y+2],ee=Math.min(S-1,Math.floor(K*(S/I.width))),ve=Math.min(y-1,Math.floor(we*(y/I.height)));(L[M*x+ve]&1<<ee>>>0)!==0||(G.push(ue),Z.push(se),j.push(he)),N.push(F.length),F.push(ue),te.push(se),le.push(he),$.push(.2126*ue+.7152*se+.0722*he)}}if(G.length>0){const M=.00392156862745098;B[E*3]=Math.min(.995,Math.max(.005,m(G)*M)),B[E*3+1]=Math.min(.995,Math.max(.005,m(Z)*M)),B[E*3+2]=Math.min(.995,Math.max(.005,m(j)*M)),z[E]=1,v++}else if(N.length>0){N.sort((q,ie)=>$[ie]-$[q]);const M=Math.max(1,Math.ceil(N.length*.5));R.length=0,P.length=0,w.length=0;for(let q=0;q<M;q++){const ie=N[q];R.push(F[ie]),P.push(te[ie]),w.push(le[ie])}const I=1/255;B[E*3]=Math.min(.995,Math.max(.005,m(R)*I)),B[E*3+1]=Math.min(.995,Math.max(.005,m(P)*I)),B[E*3+2]=Math.min(.995,Math.max(.005,m(w)*I)),z[E]=1,v++}}const k=5,O=new Float64Array(k),b=new Int32Array(k);for(let E=0;E<a;E++){if(z[E])continue;if(v===0){B[E*3]=.5,B[E*3+1]=.5,B[E*3+2]=.5;continue}const re=D[E*3],W=D[E*3+1],J=D[E*3+2],ne=Math.min(k,v);for(let M=0;M<ne;M++)O[M]=-1/0,b[M]=0;let T=2;const U=M=>{if(!z[M])return;const I=re*D[M*3]+W*D[M*3+1]+J*D[M*3+2];if(I<=O[ne-1])return;let q=ne-1;for(;q>0&&I>O[q-1];)O[q]=O[q-1],b[q]=b[q-1],q--;O[q]=I,b[q]=M,O[ne-1]>=-1&&(T=Math.sqrt(Math.max(0,2*(1-O[ne-1])))+1e-12)};for(let M=E-1;M>=0&&!(D[M*3+1]-W>T);M--)U(M);for(let M=E+1;M<a&&!(W-D[M*3+1]>T);M++)U(M);let X=0,H=0,pe=0;for(let M=0;M<ne;M++){const I=b[M]*3;X+=B[I],H+=B[I+1],pe+=B[I+2]}B[E*3]=X/ne,B[E*3+1]=H/ne,B[E*3+2]=pe/ne}const ae=new Float32Array((i+a)*6);ae.set(e.seeds.subarray(0,i*6),0);let oe=i*6;for(let E=0;E<a;E++,oe+=6)ae[oe]=r+p*D[E*3],ae[oe+1]=s+p*D[E*3+1],ae[oe+2]=d+p*D[E*3+2],ae[oe+3]=B[E*3],ae[oe+4]=B[E*3+1],ae[oe+5]=B[E*3+2];const de=e.stereoRadii?.length??0,V=new Float32Array(de+a);return e.stereoRadii&&V.set(e.stereoRadii,0),V.fill(u,de),{...e,seeds:ae,stereoRadii:V,shellCount:a}}const vr=1600,zn=100,xt=16,cn=128;function un(e=2){const n=or(e);return`
const DENSIFY_EVERY = ${zn}u;
const PROJECTION_GROUP = ${cn}u;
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
`}const He=un(2),Me=Ce*4,Rn=yt*4,Kn=vt*4;function Ve(e){return mn(e)*4}function Dn(e){return Me+Ve(e)}const We=16,yr=12,Oe=192,qe=92,br=xt*4,xr=8,wr=8,Sr=8,_r=50;function $e(e,n,t,i,a,l){const r=e.createPipelineLayout({label:n,bindGroupLayouts:[e.createBindGroupLayout({label:n,entries:a.map(({binding:s,type:d,dynamic:o})=>({binding:s,visibility:GPUShaderStage.COMPUTE,buffer:{type:d,hasDynamicOffset:!!o}}))})]});return e.createComputePipelineAsync({label:n,layout:r,compute:{module:t,entryPoint:i,...l?{constants:l}:{}}})}function dn(e,n,t,i){const a=n.getBindGroupLayout(0),l=new WeakMap,r=new WeakMap,s=t.findIndex(p=>p.type==="uniform"&&p.dynamic),d=t.findIndex(p=>p.dynamic&&p.type!=="uniform"),o=s>=0?t[s]:void 0,c=d>=0?t[d]:void 0;function f(p,u){return e.createBindGroup({label:i,layout:a,entries:t.map(g=>{const S=g===o?p:u&&g===c?u:g.buffer,y=g.size!==void 0?{buffer:S,offset:0,size:g.size}:{buffer:S};return{binding:g.binding,resource:y}})})}return{get(p,u){if(d<0||!u){const y=s>=0?p:t[0].buffer;let x=l.get(y);return x||(x=f(p),l.set(y,x)),x}let g=r.get(p);g||(g=new WeakMap,r.set(p,g));let S=g.get(u);return S||(S=f(p,u),g.set(u,S)),S}}}async function Un(e,n,t,i,a,l,r=t){const s=i.some(f=>f.type==="uniform"&&f.dynamic),d=s?await $e(e,r,n,t,i,l):await e.createComputePipelineAsync({label:r,layout:"auto",compute:{module:n,entryPoint:t,...l?{constants:l}:{}}}),o=s?dn(e,d,i,r):void 0,c=s?void 0:e.createBindGroup({layout:d.getBindGroupLayout(0),entries:i.map(f=>({binding:f.binding,resource:{buffer:f.buffer}}))});return(f,p)=>{f.setPipeline(d),o?f.setBindGroup(0,o.get(p?.buffer??a),[p?.offset??0]):f.setBindGroup(0,c)}}function Je(e,n){typeof n=="number"?e.dispatchWorkgroups(Math.ceil(n/cn)):e.dispatchWorkgroupsIndirect(n,We)}function wt(){return Te()?Ct*Kn:Math.min(kn*Kn,4*Et().cacheBytes)}function kr(e){const n=wt(),t={},i=Math.min(e.maxBufferSize,Math.max(gn(),n));i>Hn.maxBufferSize&&(t.maxBufferSize=i);const a=Math.min(e.maxStorageBufferBindingSize,n);return a>Hn.maxStorageBufferBindingSize&&(t.maxStorageBufferBindingSize=a),!Te()&&typeof e.maxStorageBuffersPerShaderStage=="number"&&e.maxStorageBuffersPerShaderStage>=10&&e.maxStorageBuffersPerShaderStage>Sr&&(t.maxStorageBuffersPerShaderStage=Math.min(e.maxStorageBuffersPerShaderStage,12)),Object.keys(t).length>0?{requiredLimits:t}:{}}function Ar(e,n,t,i=vr,a,l){if(!Number.isInteger(n)||n<1||!t.length)throw new Error("Training requires a sparse point cloud and registered photos.");let r=0,s=0,d=0;for(const{width:le,height:$,rgba:N}of t){if(Math.ceil(le/2)*Math.ceil($/2)>=511.5*2048)throw new Error("Training photos exceed the gradient range. Downsample them without cropping.");r=Math.max(r,Math.ceil(le/16)*Math.ceil($/16)),s=Math.max(s,N.byteLength),d+=le*$}const o=pt(a?{...a,steps:i}:{steps:i}),c=Qe(i,o),f=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize);if(r*64*96>f)throw new Error("Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.");const p=Math.min(i,c.densifyTo)<c.densifyFrom+c.densifyEvery?n:n+2*d,u=o.maxGaussians>0?Math.min(kn,o.maxGaussians):kn,g=Dn(o.shDegree),S=Ve(o.shDegree),y=Math.min(wt(),f),x=Math.min(p,u,Math.floor(y/g));if(n>x)throw new Error(`This GPU can train at most ${x} Gaussians. Reduce the initial point cloud.`);const _=(e.limits?.maxStorageBuffersPerShaderStage??8)>=10&&x*S<=f,A=o.batchViews??0;let h=1;_&&(A===0?h=1:A>1&&t.length>=A&&(h=A));const C=[];function m(le){const $=e.createBuffer(le);return C.push($),$}const D=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,B=(le,$)=>m({label:le,size:$,usage:D}),z=o.shDegree===0?Rn:x*S,v=l??e.adapterInfo,G=typeof v?.subgroupMinSize=="number"?v.subgroupMinSize:0,Z=typeof v?.subgroupMaxSize=="number"?v.subgroupMaxSize:0,j=Math.ceil(x/cn)*cn,F=t.length>1&&i*h>t.length,te=o.exposureCompensation===!0&&t.length>=8&&i>=500;return{device:e,capacity:x,maxTiles:r,shDegree:o.shDegree,ssimWeight:c.ssimWeight,batchViews:h,photoBytes:s,createBuffer:m,viewCount:t.length,exposureCompensation:te,subgroupMinSize:G,subgroupMaxSize:Z,destroyScratch(){for(const le of C)le.destroy();C.length=0},frame:m({label:"Training frame",size:Oe,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),params:e.createBuffer({label:"Training Gaussians",size:x*Me,usage:D}),bands:e.createBuffer({label:o.shDegree===0?"Training SH (unused)":o.shDegree===3?"Training SH3":"Training SH2",size:z,usage:D}),projected:B("Projected Gaussians",x*48),gradients:B("Screen gradients",x*br),target:B(F?"Training target (unused)":"Training target",F?64:s),stats:m({label:"Training statistics and live dispatch",size:We+yr,usage:D|GPUBufferUsage.INDIRECT}),activeIds:m({label:"Active projected Gaussian indices",size:j*4,usage:GPUBufferUsage.STORAGE}),activeDispatch:m({label:"Active projected Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST})}}function Br(e){const n=Uint32Array.from({length:e},(i,a)=>a);let t=42;return i=>{const a=(i-1)%e;if(a===0)for(let l=e-1;l>0;l--){t=Math.imul(t,1664525)+1013904223>>>0;const r=Math.floor(t*(l+1)/4294967296),s=n[l];n[l]=n[r],n[r]=s}return n[a]}}function tn(e,n){return Math.ceil(e/n)*n}function zr({device:e,target:n,photoBytes:t,createBuffer:i,batchViews:a},l,r){const s=gn(),d=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize),o=Math.max(256,e.limits.minStorageBufferOffsetAlignment);let c=r*a>l.length?l.length:0,f=0;for(let A=0;A<c;A++)f+=tn(l[A].rgba.byteLength,o);const p=!c||f>s,u=tn(t,o),g=Te()?wr:_r,S=Math.max(1,Math.floor((p?Math.min(r*a,xr,Math.max(1,Math.floor(s/u))):Math.min(r*a,g))/a)),y=p?S*a:0;for(;c&&f+y*u>s;)f-=tn(l[--c].rgba.byteLength,o);const x=c+y,L=new Array(x),_=new Uint32Array(x);if(x===1&&n.size>=t)L[0]=n;else{let A=0;for(;A<x;){let h=A,C=0;for(;h<x;){const z=h<c?l[h].rgba.byteLength:t,v=tn(C,o);if(v+Math.max(z,t)>d)break;_[h++]=v,C=v+z}const m=h-1<c?l[h-1].rgba.byteLength:t,D=_[h-1]+Math.max(m,t),B=i({label:"Training photos",size:D,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});L.fill(B,A,h),A=h}}return{cached:c,maxBatchSteps:S,pages:L,offsets:_}}function xn(e){let n=e>>>0;return n=(n^61^n>>>16)>>>0,n=Math.imul(n,9)>>>0,n=(n^n>>>4)>>>0,n=Math.imul(n,668265261)>>>0,n=(n^n>>>15)>>>0,n}function Rr(e,{views:n,extent:t,seeds:i},a,l=!1,r=Qe(a),s){const{device:d,target:o}=e,c=s?.initialCount??Math.floor(i.length/6),f=n.length>1,p=f?vn(n):[0,0,0],u=f&&a>=200,g=s?.bgColorOverride,S=n.reduce((k,O)=>k+O.width*O.height,0)/Math.max(1,n.length),y=Math.min(a>=5e3?4.8:3.4,.35+.34*Math.sqrt(n.length)),x=Math.min(e.capacity,Math.max(c,c+Math.round(S*y))),L=Br(n.length),{cached:_,maxBatchSteps:A,pages:h,offsets:C}=zr(e,n,a),m=Math.max(256,d.limits.minUniformBufferOffsetAlignment),D=l?new Uint8Array(0):void 0,B=e.batchViews,z=new ArrayBuffer(m*A*B),v=new Float32Array(z),G=new Uint32Array(z),Z=GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,j=e.createBuffer({label:"Frame batch",size:z.byteLength,usage:Z});let F=-1,te={buffer:o,offset:0};function le(k,O,b,ae,oe=!1){return N(k,O,b,(b-1)*B+1,1,ae,oe)}function $(k,O,b,ae,oe,de){return N(k,O,b,(b-1)*oe+ae+1,1/oe,de,!0)}function N(k,O,b,ae,oe,de,V){if(!V&&o.size<e.photoBytes)throw new Error("Non-batched beginStep requires a full-size target buffer.");const E=L(ae),re=n[E],{width:W,height:J,camera:ne,rgba:T}=re,U=E<_;if(E!==F||!V||!U){const ie=U?E:_+O,ce=h[ie],Q=C[ie];(!U||E!==F&&ae<=n.length)&&(d.queue.writeBuffer(ce,Q,T.buffer,T.byteOffset,T.byteLength),D&&U&&(re.rgba=D)),!V&&ce!==o&&(!U||E!==F)&&k.copyBufferToBuffer(ce,Q,o,0,W*J*4),te={buffer:ce,offset:Q},F=E}const X=O*m,H=X/4;v.set(ne,H),G[H+16]=W,G[H+17]=J,G[H+18]=e.capacity,G[H+19]=b,G[H+20]=a,v[H+22]=t,G[H+24]=r.densifyFrom,G[H+25]=r.densifyTo,G[H+26]=r.resetEvery,G[H+27]=r.structureEvery,G[H+28]=r.blendPruneFrom,G[H+29]=r.sh1Start,G[H+30]=r.sh2Start,G[H+31]=r.shDegree,v[H+32]=r.effectiveLrScale,v[H+33]=r.densifyGradThreshold,v[H+34]=r.ssimWeight;let pe=0;if(e.capacity>4096&&r.densifyTo>r.densifyFrom&&b>r.densifyFrom&&b<=r.densifyTo){const ie=Math.max(1,Math.floor((r.densifyTo-r.densifyFrom)/r.densifyEvery)),Q=Math.min(ie,Math.max(1,Math.ceil((b-r.densifyFrom)/r.densifyEvery)))/ie,K=1-(1-Q)*(1-Q),we=.5*Q+.5*K;pe=Math.min(e.capacity,Math.max(c,Math.round(c+(x-c)*we)))}G[H+35]=pe,v[H+36]=p[0],v[H+37]=p[1],v[H+38]=p[2],v[H+39]=f?1:0,g?(v[H+40]=g[0],v[H+41]=g[1],v[H+42]=g[2]):u&&b<=Math.max(r.densifyTo,Math.floor(a*.8))?(v[H+40]=xn(b*3+1)/4294967296,v[H+41]=xn(b*3+2)/4294967296,v[H+42]=xn(b*3+3)/4294967296):(v[H+40]=0,v[H+41]=0,v[H+42]=0),v[H+43]=oe;const M=Math.min(400,Math.round(a*.15));G[H+44]=r.sh3Start,G[H+45]=E,G[H+46]=e.exposureCompensation&&b>M?1:0,G[H+47]=n.length;const I=typeof de=="number";if(I?(G[H+23]=de,V||k.copyBufferToBuffer(j,X,e.frame,0,Oe)):(k.copyBufferToBuffer(j,X,e.frame,0,qe),k.copyBufferToBuffer(j,X+qe+4,e.frame,qe+4,Oe-qe-4)),!V)return k.clearBuffer(e.stats,0,8),re;const q=I?{buffer:j,offset:X}:{buffer:e.frame,offset:0};return{...re,frame:q,photo:te}}function R(k){d.queue.writeBuffer(j,0,z,0,k*m)}function P(k,O){R(O),d.queue.submit([k])}function w(k,O){P(k.finish(),O)}return{beginStep:le,beginMicroStep:$,submit:w,submitCommands:P,flushUniforms:R,maxBatchSteps:A}}const Pr=24,Cr=120,Er=200,Ir=60;function Or(e,n=!1,t=!1){const i=n||t?Pr:Cr,a=t?Ir:Er;let l=1,r=0,s=0;return(d,o,c)=>{const f=o+s,p=c!==void 0&&c>0&&c<=f+1,u=p?c/d:Math.max(1,f)/(d+r);r=d,s=o;const g=Math.round((p?i:a)/u),S=Math.max(1,Math.floor(l/2));return l=Math.min(e,l*(p&&!t?4:2),Math.max(S,g)),l}}function Mr(e){if(!e.features.has("timestamp-query"))return;const n=2*BigUint64Array.BYTES_PER_ELEMENT,t=e.createQuerySet({type:"timestamp",count:2}),i=e.createBuffer({label:"Training timestamps",size:n,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});return{bytes:n,begin:{timestampWrites:{querySet:t,beginningOfPassWriteIndex:0}},resolve(a,l){a.resolveQuerySet(t,0,2,i,0),a.copyBufferToBuffer(i,0,l,We,n)},elapsedMs(a){const l=new BigUint64Array(a,We,2);if(l[0]!==0n)return Number(l[1]-l[0])/1e6},destroy(){i.destroy(),t.destroy()}}}const Lr=`// Rows of the world-to-camera rotation; the three w lanes hold the world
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
`,Tr=28,Gr=16,Wr=256e3,Dr=12e4,Ee=3,Pn=20,Se=["anchor","partner","witness"],Ne=Se.length*Pn+8,Qn="colmap-gaussian-stereo",Ur=`
@group(0) @binding(0) var lumaSrc: texture_2d<f32>;
@vertex fn convertLumaVS(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4f {
  let x = f32((idx << 1u) & 2u);
  let y = f32(idx & 2u);
  return vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}
@fragment fn convertLumaFS(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(lumaSrc, vec2i(pos.xy), 0).rgb;
  return vec4f(dot(c, vec3f(0.299, 0.587, 0.114)), 0.0, 0.0, 1.0);
}`;function Hr(e,n,t){const i=new Map,a=new Uint32Array(e.length*Se.length);let l=0,r=0;for(let f=e.length-1;f>=0;f--)for(let p=0;p<Se.length;p++){const{view:u}=e[f][Se[p]];l=Math.max(l,u.width),r=Math.max(r,u.height);const g=f*Se.length+p;a[g]=i.get(u)??a.length,i.set(u,g)}const s=l*r*6,d=Math.min(t,Math.floor(n/s));if(d<Se.length)throw new Error("Stereo photos exceed the GPU cache budget. Downsample them without cropping.");const o=[],c=[];for(let f=0;f<a.length;f+=Se.length){const p=f+Se.length;for(let u=f;u<p;u++){let g=o.indexOf(u);const S=g<0;if(S){const y=Math.max(...o);g=o.length<d&&y<a.length?o.length:o.indexOf(y)}o[g]=-1,c.push({layer:g,upload:S})}for(let u=f;u<p;u++)o[c[u].layer]=a[u]}return{width:l,height:r,layerBytes:s,layers:o.length,uniquePhotos:i.size,uses:c}}function Cn(e,n,t){const i=e.camera,a=n.camera,l=e.center[0]-n.center[0],r=e.center[1]-n.center[1],s=e.center[2]-n.center[2];return(l*l+r*r+s*s)/(t*t)+(i[8]-a[8])**2+(i[9]-a[9])**2+(i[10]-a[10])**2}function et(e,n,t,i){let a,l=1/0,r=!1,s=!1;const d=n.camera;for(const o of e){const c=o.camera,f=d[8]*c[8]+d[9]*c[9]+d[10]*c[10];if(f<.5||Cn(n,o,t)<1e-8||i&&Cn(i,o,t)<1e-8)continue;const p=(o.center[0]-n.center[0])/t,u=(o.center[1]-n.center[1])/t,g=(o.center[2]-n.center[2])/t,S=Math.max(Math.abs(d[0]*p+d[1]*u+d[2]*g),Math.abs(d[4]*p+d[5]*u+d[6]*g)),y=S>.01&&S>Math.abs(d[8]*p+d[9]*u+d[10]*g),x=f>=.78,L=y&&x?2:y?1:0,_=r&&s?2:r?1:0,A=Math.abs(S-.06)+2*(1-f);(L===_?A<l:L>_)&&(a=o,l=A,r=y,s=x)}return a&&{pose:a,transverse:r,stereoAlign:s}}function St(e,n){const t=[];if(e.length<Se.length)return t;for(const s of e){const d=et(e,s,n);if(!d)continue;const o=et(e,s,n,d.pose);if(!o)continue;const c=d.transverse&&o.transverse&&d.stereoAlign&&o.stereoAlign?20*n:0;t.push({anchor:s,partner:d.pose,witness:o.pose,maxDepth:c})}const i=Te()?Gr:Tr;if(t.length<=i)return t;const a=[],l=new Float64Array(t.length).fill(1/0);let r=0;for(;a.length<i;){const s=t[r];a.push(s);let d=0;for(let o=0;o<t.length;o++)l[o]=Math.min(l[o],Cn(s.anchor,t[o].anchor,n)),l[o]>d&&(d=l[o],r=o);if(d<1e-8)break}return a}function Fr({poses:e,seeds:n,extent:t}){let i=0,a=0,l=0;for(const{center:o}of e)i+=o[0],a+=o[1],l+=o[2];i/=e.length,a/=e.length,l/=e.length;const r=new Float32Array(Math.min(4096,n.length/6));for(let o=0;o<r.length;o++){const c=6*De(o,n.length/6,r.length);r[o]=Math.hypot(n[c]-i,n[c+1]-a,n[c+2]-l)}r.sort();const s=r[r.length>>1],d=r[Math.floor(.99*r.length)];return[i,a,l,Math.max(4*t,Math.min(1.25*d,Math.max(10*t,2*s)))]}function nt(e,n){let t=0,i=0,a=n?0:e;return()=>t++!==a?!1:(a=++i<n?De(i,e,n):e,!0)}async function Nr(e,n,t,i,a,l,r){if(r<=0)return{seeds:e};let s=0,d=0;for(let h=0;h<t.length;h++)t[h]>0?s++:t[h]<0&&d++;const o=Math.min(s,Math.max(Math.floor(r*.55),r-d)),c=Math.min(d,r-o);if(!o&&!c)return{seeds:e};const f=nt(s,o),p=nt(d,c),u=new Float32Array(e.length+6*(o+c));u.set(e);const g=new Float32Array(o+c),S=.45*i,y=16*i,x=c?Math.min(8,Math.max(2.5,1.8*Math.sqrt(d/c))):0;let L=0,_=e.length,A=0;for(let h=0;h<n.length;h++){h&&h%8===0&&(await Ke(),l.throwIfAborted());const{anchor:{view:C,center:m},columns:D,rows:B}=n[h],{camera:z,width:v,rgba:G}=C,Z=Math.sqrt(z[12]*z[13]);for(let j=Ee;j<=B*Ee;j+=Ee){const F=(j+.5-z[15])/z[13];for(let te=Ee;te<=D*Ee;te+=Ee){const le=t[L++];if(!le||!(le>0?f():p()))continue;const $=(te+.5-z[14])/z[12],N=Math.abs(le),R=(j*v+te)*4;for(let k=0;k<3;k++)u[_+k]=m[k]+N*(z[k]*$+z[4+k]*F+z[8+k]),u[_+3+k]=G[R+k]/255;const P=Math.hypot(u[_]-a[0],u[_+1]-a[1],u[_+2]-a[2]),w=Math.min(y,Math.max(S,.12*P));g[A++]=Math.min(w,Math.max(i*1e-6,(le>0?1.5:x)*N/Z)),_+=6}}}return{seeds:u,stereoRadii:g}}function _t(e){return e.width>Ee*2&&e.height>Ee*2}function qr(e,n,t){if(e.length<=Se.length||!n.length||t!==void 0&&t<=0)return;const i=[];for(let s=0;s<e.length;s++){const d=It(e[s]);if(!d)return;i.push({index:s,camera:d,center:hn(d)})}const a=bt(n,i);if(a===void 0)return;const l=St(i,a);if(!l.length||l.length===e.length)return;const r=new Set;for(const s of l)for(const d of Se)r.add(s[d].index);if(r.size!==e.length)return{indices:[...r].sort((s,d)=>s-d),extent:a,run(s,d,o){return kt(s,{seeds:n,extent:a,poses:i,selected:l},d,o,t)}}}async function jr(e,n,t,i){t.throwIfAborted();const{views:a,seeds:l,extent:r}=n;if(i!==void 0&&i<=0)return{seeds:l};const s=[];if(a.length>=Se.length&&l.length)for(let o=0;o<a.length;o++){if(!_t(a[o]))continue;const{camera:c}=a[o];s.push({index:o,camera:c,center:hn(c)})}const d=St(s,r);return kt(e,{seeds:l,extent:r,poses:s,selected:d},o=>a[o],t,i)}function Vr(e,n){let t=0,i=0,a;return{get fences(){return i},async pace(l,r,s){if(t+l>n){r(),a&&(await Pe(a,s),s.throwIfAborted());const d=e.onSubmittedWorkDone();d.catch(()=>{}),a=d,t=0,i++}t+=l}}}async function kt(e,n,t,i,a){i.throwIfAborted(),performance.clearMeasures(Qn);const{seeds:l,selected:r}=n,s=Te(),d=Math.max(0,Math.min(s?Dr:Wr,a??1/0));if(!r.length||d<=0)return{seeds:l};const o=performance.now(),c=({index:B,center:z})=>({view:t(B),center:z}),f=r.map(({anchor:B,partner:z,witness:v,maxDepth:G})=>{const Z=c(B),j=Math.floor((Z.view.width-Ee-1)/Ee),F=Math.floor((Z.view.height-Ee-1)/Ee);return{anchor:Z,partner:c(z),witness:c(v),columns:j,rows:F,maxDepth:G}}),p=gn(),u=Hr(f,p,e.limits.maxTextureArrayLayers);let g=0,S=0;for(const{columns:B,rows:z}of f)g=Math.max(g,B*z),S+=B*z;const{STORAGE:y,COPY_DST:x,COPY_SRC:L,MAP_READ:_,UNIFORM:A}=GPUBufferUsage,h=e.createBuffer({label:"Stereo readback",size:S*4,usage:_|x}),C=[];function m(){for(const B of C)B.destroy();C.length=0}function D(B,z,v){const G=e.createBuffer({label:B,size:z,usage:v});return C.push(G),G}try{const B=e.createTexture({label:"Stereo photos",format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:[u.width,u.height,u.layers]});C.push(B);const z=e.createTexture({label:"Stereo luma",format:"r16float",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT,size:[u.width,u.height,u.layers]});C.push(z);const v=Ne*4,G=e.limits.minUniformBufferOffsetAlignment||256,Z=Math.ceil(v/G)*G,j=D("Stereo cameras",f.length*Z,A|x),F=D("Stereo sparse points",l.byteLength,y|x),te=D("Sparse coverage",g*4,y|x),le=D("Stereo depth and disparity",g*8,y|x),$=D("Stereo depth samples",S*4,y|L),N=D("Stereo forward candidates",g*20,y),R=D("Stereo candidate count",4,y|x),P=D("Stereo backward indirect",12,y|GPUBufferUsage.INDIRECT),w=[{buffer:j,size:v},B.createView({dimension:"2d-array"}),e.createSampler({magFilter:"linear",minFilter:"linear"}),{buffer:F},{buffer:te},{buffer:le},{buffer:$},z.createView({dimension:"2d-array"}),{buffer:N},{buffer:R},{buffer:P},{buffer:R},{buffer:N}],k=e.createShaderModule({label:"Calibrated stereo",code:`const STRIDE = ${Ee}u;
${Lr}`}),O=e.createShaderModule({label:"Stereo luma convert",code:Ur}),b=e.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{viewDimension:"2d"}}]}),ae=e.createRenderPipelineAsync({label:"convertLuma",layout:e.createPipelineLayout({bindGroupLayouts:[b]}),vertex:{module:O,entryPoint:"convertLumaVS"},fragment:{module:O,entryPoint:"convertLumaFS",targets:[{format:"r16float"}]},primitive:{topology:"triangle-list"}}),oe=Array.from({length:u.layers},(ee,ve)=>e.createBindGroup({layout:b,entries:[{binding:0,resource:B.createView({dimension:"2d",baseArrayLayer:ve,arrayLayerCount:1})}]})),de=Array.from({length:u.layers},(ee,ve)=>z.createView({dimension:"2d",baseArrayLayer:ve,arrayLayerCount:1}));async function V(ee,...ve){const ye=GPUShaderStage.COMPUTE,xe=ve.includes(0),ke=e.createBindGroupLayout({entries:ve.map(fe=>fe===0?{binding:fe,visibility:ye,buffer:{type:"uniform",hasDynamicOffset:!0}}:fe===1||fe===7?{binding:fe,visibility:ye,texture:{viewDimension:"2d-array"}}:fe===2?{binding:fe,visibility:ye,sampler:{type:"filtering"}}:{binding:fe,visibility:ye,buffer:{type:fe===3||fe===11||fe===12?"read-only-storage":"storage"}})}),ge=await e.createComputePipelineAsync({label:ee,layout:e.createPipelineLayout({bindGroupLayouts:[ke]}),compute:{module:k,entryPoint:ee}});i.throwIfAborted();const be=e.createBindGroup({layout:ke,entries:ve.map(fe=>({binding:fe,resource:w[fe]}))});return{dispatch(fe,Be,me,_e=1){fe.setPipeline(ge),xe?fe.setBindGroup(0,be,[Be]):fe.setBindGroup(0,be),fe.dispatchWorkgroups(me,_e)},dispatchIndirect(fe,Be,me){fe.setPipeline(ge),xe?fe.setBindGroup(0,be,[Be]):fe.setBindGroup(0,be),fe.dispatchWorkgroupsIndirect(me,0)}}}const[E,re,W,J,ne,T]=await Pe(Promise.all([ae,V("projectSparse",0,3,4),V("matchForward",0,1,2,5,7,8,9),V("prepareBackward",10,11),V("matchBackward",0,2,5,7,11,12),V("selectDepth",0,1,2,4,5,6)]),i);i.throwIfAborted();const U=new ArrayBuffer(f.length*Z),X=Fr(n),H=e.queue;H.writeBuffer(F,0,l.buffer,l.byteOffset,l.byteLength);let pe=0;for(let ee=0;ee<f.length;ee++){const ve=f[ee],{columns:ye,rows:xe,maxDepth:ke}=ve,ge=ee*Z,be=new Float32Array(U,ge,Ne),fe=new Uint32Array(U,ge,Ne);be.set(X,Se.length*Pn);for(let Be=0;Be<Se.length;Be++){const{layer:me}=u.uses[ee*Se.length+Be],{center:_e,view:{width:Le,height:Ge,camera:Ie}}=ve[Se[Be]],Ue=Be*Pn;be.set(Ie,Ue);for(let Fe=0;Fe<3;Fe++)be[Ue+4*Fe+3]=_e[Fe];be[Ue+16]=Le,be[Ue+17]=Ge,fe[Ue+18]=me}fe[Ne-4]=ye,fe[Ne-3]=xe,fe[Ne-2]=pe,be[Ne-1]=ke,pe+=ye*xe}H.writeBuffer(j,0,U);const M=Math.min(p,4*Se.length*u.width*u.height*4),I=Vr(H,M);let q=0,ie=0,ce,Q=0;const K=new Set,we=new Uint8Array(u.layers),Ae=new Uint32Array(u.layers),Y=new Uint32Array(u.layers),ue=[],se=(ee=!1)=>{ce&&(ee&&ce.copyBufferToBuffer($,0,h,0,$.size),H.submit([ce.finish()]),ce=void 0,Q=0,K.clear())};for(let ee=0;ee<f.length;ee++){i.throwIfAborted();const ve=f[ee],{columns:ye,rows:xe,maxDepth:ke}=ve,ge=ee*Z;let be=s&&Q>=2;if(!be)for(let me=0;me<Se.length;me++){const{layer:_e,upload:Le}=u.uses[ee*Se.length+me];if(Le&&K.has(_e)){be=!0;break}}be&&se();for(let me=0;me<Se.length;me++){const{layer:_e,upload:Le}=u.uses[ee*Se.length+me],{view:{width:Ge,height:Ie,rgba:Ue}}=ve[Se[me]];if(!Le)continue;const Fe=Ge*Ie*4;await I.pace(Fe,se,i),H.writeTexture({texture:B,origin:[0,0,_e]},Ue.buffer,{offset:Ue.byteOffset,bytesPerRow:Ge*4},[Ge,Ie]),we[_e]=0,Ae[_e]=Ge,Y[_e]=Ie,q+=Fe,ie++}ce??=e.createCommandEncoder({label:"Stereo batch"});for(let me=0;me<Se.length;me++){const{layer:_e}=u.uses[ee*Se.length+me];K.add(_e),ke>0&&!we[_e]&&(ue.push({layer:_e,width:Ae[_e],height:Y[_e]}),we[_e]=1)}if(ue.length){for(let me=0;me<ue.length;me++){const{layer:_e,width:Le,height:Ge}=ue[me],Ie=ce.beginRenderPass({label:"Convert stereo luma",colorAttachments:[{view:de[_e],loadOp:"clear",clearValue:{r:0,g:0,b:0,a:0},storeOp:"store"}]});Ie.setPipeline(E),Ie.setBindGroup(0,oe[_e]),Ie.setViewport(0,0,Le,Ge,0,1),Ie.setScissorRect(0,0,Le,Ge),Ie.draw(3),Ie.end()}ue.length=0}ce.clearBuffer(te,0,ye*xe*4);const fe=Math.ceil(ye/8),Be=Math.ceil(xe/8);if(ke===0){ce.clearBuffer(le,0,ye*xe*8);const me=ce.beginComputePass();re.dispatch(me,ge,Math.ceil(l.length/768)),T.dispatch(me,ge,fe,Be),me.end()}else{ce.clearBuffer(R,0,4);const me=ce.beginComputePass();re.dispatch(me,ge,Math.ceil(l.length/768)),W.dispatch(me,ge,fe,Be),J.dispatch(me,ge,1),ne.dispatchIndirect(me,ge,P),T.dispatch(me,ge,fe,Be),me.end()}Q++}se(!0),await Pe(h.mapAsync(GPUMapMode.READ),i),i.throwIfAborted(),m();const he=await Nr(l,f,new Float32Array(h.getMappedRange()),n.extent,X,i,d);return i.throwIfAborted(),performance.measure(Qn,{start:o,detail:{triplets:f.length,uniquePhotos:u.uniquePhotos,uploads:ie,uploadedBytes:q,fences:I.fences,layers:u.layers,textureBytes:u.layers*u.layerBytes}}),he}finally{h.destroy(),m()}}const tt="colmap-gaussian-photos",En="Load the registered photos with the reconstruction or provide an image mapping.",Xr=48e4;async function Yr(e,n,t){async function i(r){let s=0,d=0;for(const o of e.images.values())n.isImageKnownMissing(o.name)||r(o,d++),++s%8192===0&&(await Ke(),t.throwIfAborted());return d}const a=[],l=await i((r,s)=>{s<nn&&a.push(r)});if(!l)throw new Error(En);if(l>nn){let r=0,s=0;await i((d,o)=>{o===s&&(a[r++]=d,r<nn&&(s=De(r,l,nn)))})}return a}class In extends Error{}function rt(e,n,t,i){return tr(e,n,t,{onMessage:(a,l,r)=>{"error"in a?r(a.fallbackMainThread?new In(a.error):new Error(a.error)):l(a)},onMessageError:(a,l)=>l(new Error("Unable to receive the decoded photo.")),onError:(a,l)=>l(new Error(a.message||"Unable to start the photo decoder worker."))},i)}async function at(e,n,t,i,a,l,r,s){const d=await Wt(e);s.throwIfAborted();const{size:o,orientation:c,canScaleJpeg:f}=d;if(!o)throw new Error("Unreadable photo header. Use JPEG, PNG or WebP photos.");if(o.width*o.height>64e6)throw new Error("Photo exceeds 64 megapixels. Downsample it without cropping.");if(c!==1)throw new Error("Normalize the EXIF orientation and match the calibrated pixel coordinates before training.");const p=`${n.cameraId}:${o.width}x${o.height}`;let u=r.get(p);u||(u=An(n,o,a,l),r.set(p,u));const g=Bn({qvec:t,tvec:i},u),S=Dt(u.width,u.height,"training photo decode");try{const y=S.getContext("2d",{alpha:!1,willReadFrequently:!0})??S.getContext("2d",{willReadFrequently:!0});if(!y)throw new Error("Could not initialize 2D canvas context for training.");const x=await Ut(e);s.throwIfAborted();const L=x?await Ht(e,{imageOrientation:"none"}):await Ft(e,o,u,f);let _;try{y.fillStyle="#000",y.fillRect(0,0,u.width,u.height),x&&(y.imageSmoothingEnabled=!0,y.imageSmoothingQuality="high"),y.drawImage(L,0,0,u.width,u.height),_=y.getImageData(0,0,u.width,u.height).data}finally{L.close()}const A=mt(u,_);return await Ke(),{width:u.width,height:u.height,camera:g,rgba:A}}finally{Nt(S)}}function Zr(e,n){const t=n.slice();let i=0;for(let a=0;a<e;a++)a===n[i]?i++:t.push(a);return t}async function $r(e,n,t,i=gt.maxImageSize,a,l=0){const r=yn.getState(),{wasmReconstruction:s,loadedFiles:d,sceneVfs:o,mediaLayer:c}=r,f=Fn(),p=Ot(),u=new AbortController,g=en([n,u.signal]);function S(){const L=yn.getState(),_=Fn();(L.reconstruction!==e||L.wasmReconstruction!==s||L.mediaLayer!==f.mediaLayer||!Tt(f,_)||Gt(s)&&s.reconstruction!==e)&&u.abort(new DOMException("Training cancelled or reconstruction changed.","AbortError"))}function y(){S(),g.throwIfAborted()}const x=yn.subscribe(S);try{let L=function(){de?.abort(),E=void 0},_=function(){X?.resolve(),X=void 0},A=function(){const M=R&&T<m.length,I=ne;for(;ne<T;){const q=M?ne:R?.[ne]??ne;if(!P[q])break;ne++,!M&&(ae(ne),y(),ne===N?.indices.length&&!de.signal.aborted&&(V=re()))}if(ne===T&&T<m.length)throw U;(ne!==I||M)&&_()};if(y(),Qt(),!e.images.size)throw new Error("Training needs registered camera poses. Load a COLMAP reconstruction.");if(!p.hasImages())throw new Error(En);p.hasMasks?.()&&Mt.getState().addNotification("warning","Active photo masks detected, but 3DGS training does not mask the loss yet. Masked regions will be trained as part of the scene."),t({stage:"Reading sparse points",completed:0,total:1});const h=await gr(e,s,g);performance.clearMeasures(tt);const C=performance.now(),m=await Yr(e,p,g),D=Te(),B=D?Math.min(Nn,Xr):Nn,z=Math.min(B,Math.floor(gn()/(4*m.length))),G=(d?.cameraImport??d?.nativeMedia)?.source.kind??p.getSourceType(),Z=!d?.videoFrames&&(G==="local"||G===null&&!!o),j=m.every(M=>{if(!Zn(c,M.name))return!1;const I=e.cameras.get(M.cameraId);if(!I||I.width<=0||I.height<=0)return!1;try{const q=qn({width:I.width,height:I.height},z,i);return!jn(I,q.width,q.height)}catch{return!1}}),F=D?1:j?Math.min(4,m.length):Z?await Pe(Lt(m,e.cameras,z,i),g):Math.min(4,m.length);y();const te=Math.floor(h.length/6),le=l>0?Math.min(ln(),l):ln(),$=Math.max(0,Math.floor(le*.7)-te),N=a&&F>1?qr(m,h,$):void 0,R=N&&Zr(m.length,N.indices),P=new Array(m.length),w=[];let k=typeof Worker>"u";const O=new Map,b=m.length===e.images.size?"Preparing photos":`Preparing ${m.length} of ${e.images.size} photos`,ae=M=>t({stage:b,completed:M,total:m.length,splats:te});async function oe(M,I){y();const{name:q,cameraId:ie,qvec:ce,tvec:Q}=m[M],K=e.cameras.get(ie);if(!K)throw new Error(`Registered photo “${q}” refers to missing camera ${ie}. Check the reconstruction.`);if(K.width>0&&K.height>0&&Zn(c,q)){let Y=!1;try{const ue=qn({width:K.width,height:K.height},z,i),se=er(c,q,ue.width,ue.height,z,i,K.width,K.height);if(se){if(jn(K,ue.width,ue.height)){const ve=`${ie}:${se.width}x${se.height}`,ye=async()=>{let ge=O.get(ve);ge||(ge=An(K,{width:se.width,height:se.height},z,i),O.set(ve,ge));const be=new Uint8ClampedArray(se.rgba.buffer,se.rgba.byteOffset,se.rgba.byteLength),fe=mt(ge,be);return await Ke(),{width:ge.width,height:ge.height,camera:Bn(m[M],ge),rgba:fe}};if(k)return await ye();const xe=w[I]??=new Worker(new URL("/v0.28.4/assets/trainingPhoto.worker-PoYBFajG.js",import.meta.url),{type:"module",name:"training-photos"}),ke=en([g,Vn(9e4)]);Y=!0;try{return await rt(xe,{mode:"rectify",camera:K,qvec:ce,tvec:Q,sourceWidth:se.width,sourceHeight:se.height,maxPixels:z,maxImageSize:i,rgba:se.rgba},ke,[se.rgba.buffer])}catch(ge){throw ge instanceof In&&(k=!0,w[I]?.terminate(),w[I]=void 0),ge}}const he=`${ie}:${se.width}x${se.height}`;let ee=O.get(he);return ee||(ee=An(K,{width:se.width,height:se.height},z,i,!0),O.set(he,ee)),{width:ee.width,height:ee.height,camera:Bn(m[M],ee),rgba:se.rgba}}}catch{y(),Y&&(w[I]?.terminate(),w[I]=void 0)}}const we=en([g,Vn(9e4)]);let Ae;try{const Y=await Pe(p.getOriginalImage(q,{priority:"metric",signal:we,maxBytes:Xn,onError:se=>{Ae=se.message}}),we);if(y(),we.throwIfAborted(),!Y)throw new Error(Ae??En);if(Y.size>Xn)throw new Error("Photo exceeds 64 MiB. Downsample it without cropping.");if(k)return await at(Y,K,ce,Q,z,i,O,we);const ue=w[I]??=new Worker(new URL("/v0.28.4/assets/trainingPhoto.worker-PoYBFajG.js",import.meta.url),{type:"module",name:"training-photos"});try{return await rt(ue,{file:Y,camera:K,qvec:ce,tvec:Q,maxPixels:z,maxImageSize:i},we)}catch(se){if(se instanceof In)return k=!0,w[I]?.terminate(),w[I]=void 0,await at(Y,K,ce,Q,z,i,O,we);throw se}}catch(Y){y();const ue=we.aborted?"Reading the photo timed out. Check the photo source.":Y instanceof Error?Y.message:String(Y);throw new Error(`Cannot prepare registered photo “${q}”. ${ue}`,{cause:Y})}}const de=N&&new AbortController;let V,E;async function re(){const M=en([g,de.signal]);try{const I=await Pe(a,M);M.throwIfAborted();const q=await N.run(I,ie=>P[ie],M);M.aborted||(E=q)}catch(I){M.aborted||u.abort(I)}}const W=F===1?1:2*F;let J=0,ne=0,T=m.length,U,X;async function H(M){for(;J<m.length;){const I=R?.[J]??J;if(I>=T)return;if((T<m.length?I:J)>=ne+W){await(X??=Promise.withResolvers()).promise,y();continue}J++;try{const ie=await oe(I,M);P[I]=ie,N&&!_t(ie)&&L()}catch(ie){y(),I<T&&(N&&T===m.length&&(J=Math.max(J,N.indices.length),ne=0),T=I,U=ie),L(),w[M]?.terminate(),w[M]=void 0}y(),A()}}ae(0);try{await Promise.all(Array.from({length:F},(q,ie)=>H(ie))),y();let M=0,I=0;for(const q of P)q.width*q.height>M*I&&(M=q.width,I=q.height);performance.measure(tt,{start:C,detail:{workers:w.length,views:P.length,width:M,height:I}})}finally{_();for(const M of w)M?.terminate()}const pe={seeds:h,extent:N?.extent??mr(h,P),views:P};if(!a)return pe;if(!E&&(t({stage:"Matching stereo views",completed:0,total:1,splats:h.length/6}),y(),V&&await Pe(V,g),y(),!E)){const M=await Pe(a,g);y(),E=await Pe(jr(M,pe,g,$),g)}return y(),Object.assign(pe,E)}finally{nr(),x(),u.abort()}}const Jr=`struct FilterCamera {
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
`,it=20;async function Kr({device:e,frame:n,params:t,createBuffer:i},a){const l=i({label:"Training camera frusta",size:a.length*it*4,usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),r=new Float32Array(l.getMappedRange());for(let u=0;u<a.length;u++){const{camera:g,width:S,height:y}=a[u],x=it*u;for(let C=0;C<12;C++)r[x+C]=g[C];const L=g[12],_=g[13],A=g[14],h=g[15];r[x+12]=(-.15*S-A)/L,r[x+13]=(-.15*y-h)/_,r[x+14]=(1.15*S-A)/L,r[x+15]=(1.15*y-h)/_,r[x+16]=1/Math.max(L,_)}l.unmap();const s="3D Gaussian camera filter",d=[{binding:0,buffer:l,type:"read-only-storage"},{binding:1,buffer:t,type:"storage"},{binding:2,buffer:n,type:"uniform",dynamic:!0,size:Oe}],o=e.createShaderModule({label:s,code:`${He}
${Jr}`}),c=await Un(e,o,"smoothGaussians",d,n,{sigmaScale:Math.sqrt(.02)},s),f=(u,g,S)=>{c(u,S),Je(u,g)},p=((u,g)=>{const S=u.beginComputePass({label:s});f(S,g),S.end()});return p.dispatchInPass=f,p}async function Qr(e,n,t,i,a=!1,l,r){if(t.throwIfAborted(),e.length<=4096*6||typeof Worker>"u")return ur(e,n,i,l,r);const s=new Worker(new URL("/v0.28.4/assets/seed.worker-B4xR73JP.js",import.meta.url),{type:"module",name:"gaussian-seeds"});try{const{promise:d,resolve:o,reject:c}=Promise.withResolvers();s.onmessage=({data:p})=>o(p),s.onerror=p=>c(new Error(p.message||"Could not initialize Gaussians.")),s.onmessageerror=()=>c(new Error("Could not receive Gaussian seeds."));const f=[];return a&&(e.buffer instanceof ArrayBuffer&&e.byteOffset===0&&e.byteLength===e.buffer.byteLength&&f.push(e.buffer),i?.buffer instanceof ArrayBuffer&&i.byteOffset===0&&i.byteLength===i.buffer.byteLength&&f.push(i.buffer)),s.postMessage({seeds:e,extent:n,stereoRadii:i,sceneCenter:l,shellCount:r},f),await Pe(d,t)}finally{s.terminate()}}const an=1/rr;function je(e,n){const t=n-e;return Math.max(0,t)+.5*Math.log1p(Math.exp(-2*Math.abs(t)))}function ea(e="interleaved",n=Wn){const t=ht(n),i=e==="planar",a=Ce+mn(n),l=i&&n===0?Ce:a,r=[];let s,d=0;function o(c,f){const p=c.length/l;if(!p||!Number.isInteger(p))throw new Error("Expected complete, non-empty Gaussian records.");const u=p*t.stride;if((!s||s.byteLength<u)&&(s=new ArrayBuffer(u)),qt){const S=new Float32Array(s,0,u/4);return na(c,S,p,i,n,f),d+=p,new Uint8Array(s,0,u)}const g=new DataView(s,0,u);return ta(c,g,p,i,n,f),d+=p,g}return{append(c){r.push(new Blob([o(c)]))},encodeChunk(c,f=!1){const p=f?[1/0,1/0,1/0,-1/0,-1/0,-1/0]:void 0;return{blob:new Blob([o(c,p)]),bounds:p}},finish(c){const f=o(c);return new File([t.header(d),...r,f],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}}}function na(e,n,t,i,a,l){const r=mn(a),s=Ce+r,d=i?Ce:s,o=i?r:s,c=i?t*Ce:Ce,u=14+((a+1)**2-1)*3;let g=1/0,S=1/0,y=1/0,x=-1/0,L=-1/0,_=-1/0,A=0;for(let h=0;h<t;h++,A+=u){const C=h*d,m=c+h*o,D=e[C],B=e[C+1],z=e[C+2];D<g&&(g=D),D>x&&(x=D),B<S&&(S=B),B>L&&(L=B),z<y&&(y=z),z>_&&(_=z),n[A]=D,n[A+1]=B,n[A+2]=z,n[A+3]=(e[C+12]-.5)*an,n[A+4]=(e[C+13]-.5)*an,n[A+5]=(e[C+14]-.5)*an;let v=A+6;if(a===3)for(let w=0;w<3;w++)for(let k=0;k<15;k++)n[v++]=e[m+k*3+w];else a===2?(n[v]=e[m],n[v+1]=e[m+3],n[v+2]=e[m+6],n[v+3]=e[m+9],n[v+4]=e[m+12],n[v+5]=e[m+15],n[v+6]=e[m+18],n[v+7]=e[m+21],n[v+8]=e[m+1],n[v+9]=e[m+4],n[v+10]=e[m+7],n[v+11]=e[m+10],n[v+12]=e[m+13],n[v+13]=e[m+16],n[v+14]=e[m+19],n[v+15]=e[m+22],n[v+16]=e[m+2],n[v+17]=e[m+5],n[v+18]=e[m+8],n[v+19]=e[m+11],n[v+20]=e[m+14],n[v+21]=e[m+17],n[v+22]=e[m+20],n[v+23]=e[m+23],v+=24):a===1&&(n[v]=e[m],n[v+1]=e[m+3],n[v+2]=e[m+6],n[v+3]=e[m+1],n[v+4]=e[m+4],n[v+5]=e[m+7],n[v+6]=e[m+2],n[v+7]=e[m+5],n[v+8]=e[m+8],v+=9);const G=e[C+3],Z=e[C+7],j=e[C+4],F=e[C+5],te=e[C+6];if(Z===0)n[v]=G,n[v+1]=j,n[v+2]=F,n[v+3]=te;else{if(!Number.isFinite(Z)||!Number.isFinite(G))throw new Error("Non-finite trained Gaussian attribute.");if(Z<0)throw new Error("Invalid Gaussian mip filter.");const w=Math.log(Z),k=je(j,w),O=je(F,w),b=je(te,w),ae=Math.min(G,0)-Math.log1p(Math.exp(-Math.abs(G)))-(k+O+b);n[v]=ae===0?G:ae-Math.log(-Math.expm1(ae)),n[v+1]=j+k,n[v+2]=F+O,n[v+3]=te+b}const le=e[C+8],$=e[C+9],N=e[C+10],R=e[C+11];if(!(le||$||N||R))throw new Error("Invalid zero Gaussian quaternion.");n[v+4]=le,n[v+5]=$,n[v+6]=N,n[v+7]=R;let P=0;for(let w=0;w<u;w++)P+=n[A+w];if(!Number.isFinite(P))throw new Error("Non-finite trained Gaussian attribute.")}l&&(l[0]=g,l[1]=S,l[2]=y,l[3]=x,l[4]=L,l[5]=_)}function ta(e,n,t,i,a,l){const r=mn(a),s=Ce+r,d=i?Ce:s,o=i?r:s,c=i?t*Ce:Ce,f=(a+1)**2-1;let p=1/0,u=1/0,g=1/0,S=-1/0,y=-1/0,x=-1/0,L=0;function _(A){if(!Number.isFinite(Math.fround(A)))throw new Error("Non-finite trained Gaussian attribute.");n.setFloat32(L,A,!0),L+=4}for(let A=0;A<t;A++){const h=A*d,C=c+A*o,m=e[h],D=e[h+1],B=e[h+2];m<p&&(p=m),m>S&&(S=m),D<u&&(u=D),D>y&&(y=D),B<g&&(g=B),B>x&&(x=B),_(m),_(D),_(B);for(let F=0;F<3;F++)_((e[h+12+F]-.5)*an);if(f>0)for(let F=0;F<3;F++)for(let te=0;te<f;te++)_(e[C+te*3+F]);const z=e[h+3],v=e[h+7],G=e[h+4],Z=e[h+5],j=e[h+6];if(v===0)_(z),_(G),_(Z),_(j);else{if(!Number.isFinite(v)||!Number.isFinite(z))throw new Error("Non-finite trained Gaussian attribute.");if(v<0)throw new Error("Invalid Gaussian mip filter.");const F=Math.log(v),te=je(G,F),le=je(Z,F),$=je(j,F),N=Math.min(z,0)-Math.log1p(Math.exp(-Math.abs(z)))-(te+le+$);_(N===0?z:N-Math.log(-Math.expm1(N))),_(G+te),_(Z+le),_(j+$)}if(!(e[h+8]||e[h+9]||e[h+10]||e[h+11]))throw new Error("Invalid zero Gaussian quaternion.");_(e[h+8]),_(e[h+9]),_(e[h+10]),_(e[h+11])}l&&(l[0]=p,l[1]=u,l[2]=g,l[3]=S,l[4]=y,l[5]=x)}function ra(e,n){const t=globalThis.navigator?.hardwareConcurrency,i=Number.isFinite(t)&&t>0?Math.floor(t):1;return Math.min(e,n?2:6,Math.max(1,i-1))}function aa({device:e,params:n,bands:t},i,a,l,r=Wn){const s=r>0,d=Ve(r),o=s?Dn(r):Me,c=e.createCommandEncoder({label:"Read Gaussian parameter planes"}),f=l*Me;return c.copyBufferToBuffer(n,a*Me,i,0,f),s&&c.copyBufferToBuffer(t,a*d,i,f,l*d),e.queue.submit([c.finish()]),i.mapAsync(GPUMapMode.READ,0,l*o)}async function ia(e,n,t,i,a=Wn){t.throwIfAborted();const l=a>0,r=Ve(a);if(!Number.isInteger(n)||n<1||n*Me>e.params.size||l&&n*r>e.bands.size)throw new Error("Invalid Gaussian count for PLY export.");const s=Te(),d=l?Dn(a):Me,o=(s?4:16)*1024*1024,c=Math.max(1,Math.floor(o/d)),f=Math.ceil(n/c),p=typeof Worker<"u",u=p?ra(f,s):0,g=Math.min(n,c)*d,S=f>1?2:1,y=Array.from({length:S},(R,P)=>e.device.createBuffer({label:`Gaussian PLY readback ${P}`,size:g,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));async function x(R,P){const w=Math.min(c,n-P);return await aa(e,y[R],P,w,a),w}const L=[],_=new Array(f),A=[],h=[],C=new Set;let m=1/0,D=1/0,B=1/0,z=-1/0,v=-1/0,G=-1/0,Z,j,F=!1;const te=!!i;function le(){Z?.resolve(),Z=void 0}function $(R){F||(F=!0,j=R),le()}function N(R,P,w,k){const O=new Float32Array(w,0,k/4),{promise:b,resolve:ae,reject:oe}=Promise.withResolvers();R.onmessage=({data:V})=>ae(V),R.onerror=V=>{V.preventDefault(),oe(new Error(V.message||"Could not encode Gaussian PLY."))},R.onmessageerror=()=>oe(new Error("Could not receive Gaussian PLY.")),R.postMessage({index:P,params:O,computeBounds:te,shDegree:a},[w]);const de=b.then(V=>{_[V.index]=V.blob,V.bounds&&(V.bounds[0]<m&&(m=V.bounds[0]),V.bounds[1]<D&&(D=V.bounds[1]),V.bounds[2]<B&&(B=V.bounds[2]),V.bounds[3]>z&&(z=V.bounds[3]),V.bounds[4]>v&&(v=V.bounds[4]),V.bounds[5]>G&&(G=V.bounds[5])),A.push(V.buffer),h.push(R),le()},V=>{$(V)}).finally(()=>{C.delete(de)});C.add(de)}try{const R=p?void 0:ea("planar",a);for(let O=0;O<u;O++){const b=new Worker(new URL("/v0.28.4/assets/plyExport.worker-BI86UytQ.js",import.meta.url),{type:"module",name:"gaussian-ply"});L.push(b),h.push(b)}let P=x(0,0);P.catch(()=>{});let w=0;for(let O=0;O<f;O++){const b=O%S,ae=await Pe(P,t);if(t.throwIfAborted(),F)throw j;const oe=ae*d;if(w+=ae,w<n&&(P=x((O+1)%S,w),P.catch(()=>{})),R){const re=new Float32Array(y[b].getMappedRange(0,oe)),{blob:W,bounds:J}=R.encodeChunk(re,te);y[b].unmap(),_[O]=W,J&&(J[0]<m&&(m=J[0]),J[1]<D&&(D=J[1]),J[2]<B&&(B=J[2]),J[3]>z&&(z=J[3]),J[4]>v&&(v=J[4]),J[5]>G&&(G=J[5]));continue}const de=A.pop()??new ArrayBuffer(g),V=new Float32Array(de,0,oe/4),E=new Float32Array(y[b].getMappedRange(0,oe));for(V.set(E),y[b].unmap();!h.length&&!F;)await Pe((Z??=Promise.withResolvers()).promise,t),t.throwIfAborted();if(F)throw j;N(h.pop(),O,de,oe)}if(C.size&&(await Pe(Promise.all(C),t),t.throwIfAborted()),F)throw j;if(i&&Number.isFinite(m)){const O=[m,D,B],b=[z,v,G],ae=[(m+z)*.5,(D+v)*.5,(B+G)*.5],oe=Math.max(z-m,v-D,G-B);i({min:O,max:b,center:ae,size:oe})}const k=ht(a);return new File([k.header(n),..._],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}finally{le();for(const R of L)R.terminate();for(const R of y)R.destroy()}}const st=`// The viewer reads four vec4s per Gaussian, then a separate tightly packed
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
`;function oa({seeds:e,extent:n}){const t=[1/0,1/0,1/0],i=[-1/0,-1/0,-1/0];for(let s=0;s<e.length;s+=6)for(let d=0;d<3;d++){const o=e[s+d];t[d]=Math.min(t[d],o),i[d]=Math.max(i[d],o)}const a=[0,0,0],l=n*.1;let r=0;for(let s=0;s<3;s++)a[s]=(t[s]+i[s])*.5,t[s]-=l,i[s]+=l,r=Math.max(r,i[s]-t[s]);return{min:t,max:i,center:a,size:r}}async function la(e,n=2){const t="Gaussian training preview",i=e.createShaderModule({label:t,code:`${un(2)}
const PREVIEW_GROUP = ${On}u;
${st}`}),a=n===3?e.createShaderModule({label:`${t} (SH3)`,code:`${un(3)}
const PREVIEW_GROUP = ${On}u;
${st}
${sa}`}):void 0,[l,r,s,d]=await Promise.all([e.createComputePipelineAsync({label:t,layout:"auto",compute:{module:i,entryPoint:"packPreview"}}),e.createComputePipelineAsync({label:`${t} (SH1)`,layout:"auto",compute:{module:i,entryPoint:"packPreviewSh1"}}),e.createComputePipelineAsync({label:`${t} (core)`,layout:"auto",compute:{module:i,entryPoint:"packPreviewCore"}}),a?e.createComputePipelineAsync({label:`${t} (SH3)`,layout:"auto",compute:{module:a,entryPoint:"packPreviewSh3"}}):Promise.resolve(void 0)]);return{full:l,sh1:r,core:s,...d?{sh3:d}:{}}}async function ca(e,n,t,i){const{device:a,params:l,bands:r}=e;t.throwIfAborted();const s=e.shDegree,d=jt({count:e.capacity,shDegree:s});Vt(a,d);const o="Gaussian training preview",c=await la(a,s);t.throwIfAborted();const f=`training:${crypto.randomUUID()}`,p=a.createBuffer({label:"Preview Gaussians",size:d.gaussianBufferBytes,usage:GPUBufferUsage.STORAGE});let u;try{u=a.createBuffer({label:s===0?"Preview SH (unused)":s===1?"Preview SH1":s===3?"Preview SH3":"Preview SH2",size:Math.max(16,d.shBufferBytes),usage:GPUBufferUsage.STORAGE})}catch(_){throw p.destroy(),_}const g=new Xt({sceneId:f,device:a,shDegree:s,bounds:n,gaussianBuffer:p,shBuffer:u},t);let S,y,x;function L(_,A,h=s>=1){t.throwIfAborted();const C=s>=1&&h,m=C&&s===1,D=C&&s===3;g.scene?.count!==_&&(S=void 0,y=void 0,x=void 0);const B=C?D?c.sh3:m?c.sh1:c.full:c.core;let z=C?m?y:S:x;z||(z=a.createBindGroup({label:o,layout:B.getBindGroupLayout(0),entries:C?[{binding:0,resource:{buffer:l,size:_*Me}},{binding:1,resource:{buffer:r,size:_*Ve(s)}},{binding:2,resource:{buffer:p}},{binding:D?5:m?4:3,resource:{buffer:u}}]:[{binding:0,resource:{buffer:l,size:_*Me}},{binding:2,resource:{buffer:p}}]}),m?y=z:C?S=z:x=z);const v=a.createCommandEncoder({label:o}),G=v.beginComputePass({label:o});G.setPipeline(B),G.setBindGroup(0,z),G.dispatchWorkgroups(Math.ceil(_/On)),G.end(),a.queue.submit([v.finish()]),g.publish(_,A)}return{pack:L,retain:(_,A)=>g.retain(_,void 0,A),dispose:g.dispose}}const At=`struct History {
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
`,ot=256,va=40,ya=64,ba=24,lt=128;function rn(e,n){const t=Math.min(25,Math.min(zn,Math.max(1,Math.floor(n/30))));return e<=t||e%t===0||e%zn===0||e===n}function wn(e){return(n,t,i)=>{const a=n.beginComputePass(i);e(a,t),a.end()}}async function xa(e){const{device:n,capacity:t,frame:i,params:a,projected:l,gradients:r,activeIds:s,activeDispatch:d}=e,o=e.batchViews>1,c=e.shDegree===3,f=Ve(e.shDegree),p=n.createShaderModule({label:"Gaussian projection, Adam and density control",code:`${un(e.shDegree)}
      const SCORE_BINS = ${ot}u;
      ${At}
      ${c?da:ga}
      ${ua}
      ${o?`${c?ha:ma}
${fa}`:""}
      ${pa}`}),u=e.createBuffer({label:"Gaussian packed Adam moments",size:t*Me,usage:GPUBufferUsage.STORAGE}),g=e.createBuffer({label:e.shDegree===0?"Gaussian SH packed Adam moments (unused)":"Gaussian SH packed Adam moments",size:e.shDegree===0?Rn:t*f,usage:GPUBufferUsage.STORAGE}),S=e.createBuffer({label:"Gaussian optimization and growth history",size:t*va,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),y=e.createBuffer({label:"Gaussian growth counts and score histogram",size:(6+ot*3)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),x=e.createBuffer({label:"Lazy-Adam coast lookup table",size:ba*ya,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.UNIFORM}),L=Math.ceil(t/lt)*lt,_=o?e.createBuffer({label:"Batch world-space core gradients",size:t*Me,usage:GPUBufferUsage.STORAGE}):void 0,A=o?e.createBuffer({label:e.shDegree===0?"Batch world-space SH gradients (unused)":"Batch world-space SH gradients",size:e.shDegree===0?Rn:t*f,usage:GPUBufferUsage.STORAGE}):void 0,h=o?e.createBuffer({label:"Batch active Gaussian indices",size:L*4,usage:GPUBufferUsage.STORAGE}):void 0,C=o?e.createBuffer({label:"Batch active Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST}):void 0,m={0:i,1:a,2:l,3:r,4:u,5:S,6:y,7:l,8:r,9:e.stats,13:e.bands,14:g,15:x,16:s,17:d,18:x};o&&(m[19]=_,m[20]=A,m[21]=h,m[22]=C);async function D(T,...U){return Un(n,p,T,U.map(X=>{const H=m[X];if(!H)throw new Error(`Missing projection buffer for binding ${X}`);return{binding:X,buffer:H,type:X===0||X===18?"uniform":"storage",dynamic:X===0,size:X===0?Oe:void 0}}),i)}async function B(T,...U){const X=await D(T,...U);return(H,pe,M)=>{X(H,M),pe===void 0?H.dispatchWorkgroups(1):Je(H,pe)}}const[z,v,G,Z,j,F,te,le,$,N,R,P,w]=await Promise.all([B("projectGaussians",0,1,2,3,13,16,17),B("prepareCoast",0,15,17),B("finalizeActiveDispatch",0,16,17),B("updateGaussians",0,1,2,3,4,5,13,14,18),D("updateActiveGaussians",0,1,2,3,4,5,13,14,16,18),B("resetOpacity",0,1,4,5),B("classifyGaussians",0,1,5,6,7),B("budgetGrowth",0,6),B("collectVacancies",0,1,6,7,8),B("compactGaussians",0,1,4,5,6,7,8,13,14),B("splitGaussians",0,1,4,5,6,7,13,14),B("publishGrowth",0,6,9),o?Promise.all([B("clearActiveDispatch",17),B("clearBatchActive",22),B("finalizeBatchActiveDispatch",0,21,22),D("accumulateWorldGrads",0,1,2,3,5,13,16,19,20,21,22),D("applyBatchAdam",0,1,4,5,13,14,18,19,20,21),B("applyBatchAdamFull",0,1,4,5,13,14,18,19,20)]):Promise.resolve(void 0)]),k=()=>{},O=w?(T,U)=>w[0](T,void 0,U):(T,U)=>v(T,void 0,U),b=w?(T,U)=>w[1](T,void 0,U):k,ae=(T,U)=>{G(T,void 0,U)},oe=w?(T,U,X=!1)=>{X||G(T,void 0,U),w[3](T,U),T.dispatchWorkgroupsIndirect(d,0)}:k,de=w?(T,U)=>{w[2](T,void 0,U),w[4](T,U),T.dispatchWorkgroupsIndirect(C,0)}:k,V=w?(T,U,X)=>{w[5](T,U,X)}:k,E=(T,U,X,H)=>{v(T,void 0,H)},re=(T,U,X=!1)=>{X||G(T,void 0,U),j(T,U),T.dispatchWorkgroupsIndirect(d,0)},W=(T,U,X,H,pe=!1,M)=>{pe||E(T,X,H,M),Z(T,U,M)},J=T=>{T.clearBuffer(y)},ne=(T,U,X)=>(te(T,U,X),le(T,void 0,X),$(T,U,X),N(T,U,X),R(T,U,X),P(T,void 0,X),e.stats);return{project:wn(z),projectInPass:(T,U,X)=>z(T,U,X),finalizeActiveInPass:ae,clearActiveInPass:O,prepareCoastInPass:E,update:wn((T,U)=>{U!==void 0&&W(T,U)}),updateInPass:(T,U,X,H,pe,M)=>W(T,U,X,H,pe,M),updateActiveInPass:re,clearBatchActiveInPass:b,accumulateWorldGradsInPass:oe,applyBatchAdamInPass:de,applyBatchAdamFullInPass:V,reset:wn(F),resetInPass:(T,U,X)=>F(T,U,X),history:S,clearGrowth:J,growInPass:ne,grow(T,U){J(T);const X=T.beginComputePass();return ne(X,U),X.end(),T.copyBufferToBuffer(e.stats,We-4,i,qe,4),e.stats}}}const wa=`struct TileCursors {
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
`,Xe=1024,_a=256,ka=256,Ye=16;async function Aa(e){const{device:n,capacity:t,maxTiles:i,frame:a,projected:l,stats:r,activeIds:s}=e,d=Math.min(n.limits.maxStorageBufferBindingSize,n.limits.maxBufferSize),o=Math.max(1,Math.floor(d/8)),c=Te()?1<<22:1<<24,f=Math.min(t*i,Math.max(131072,t*24),c,o),p=1+Math.ceil(Math.log2(Math.ceil(t/Xe))),u=n.createShaderModule({label:"Gaussian tile binning and segmented depth sort",code:`${He}
      const GROUP_SIZE = PROJECTION_GROUP;
      const ALLOC_GROUP = ${_a}u;
      const SORT_GROUP = ${ka}u;
      const RUN_SIZE = ${Xe}u;
      const LEVELS = ${p}u;
      const MAX_PAIRS = ${f}u;
      ${wa}
      ${Sa}`}),g=(R,P,w=0)=>e.createBuffer({label:R,size:P,usage:GPUBufferUsage.STORAGE|w}),S=g("Tile cursors",(1+i)*4,GPUBufferUsage.COPY_DST),y=g("Depth-sorted Gaussian pairs",f*8,GPUBufferUsage.COPY_SRC),x=g("Tile ranges",i*8,GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST),L=g("Tile sort dispatches",p*Ye,GPUBufferUsage.INDIRECT),_=g("Tile sort jobs",(i+Math.floor(f/Xe))*16),A=g("Tile merge scratch",(t>64?f:t)*8),h=g("Tile schedule order",i*4),C=g("Raster indirect dispatch",2*Ye,GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),m=[a,l,S,y,x,r,L,_,A,h,C,s],D=["uniform","read-only-storage","storage","storage","storage","storage","storage","storage","storage","storage","storage","read-only-storage"],B=(R,P,w=u)=>Un(n,w,R,P.map(k=>({binding:k,buffer:m[k],type:D[k],dynamic:D[k]==="uniform",size:D[k]==="uniform"?Oe:void 0})),a),[z,v,G,Z,j,F,te]=await Promise.all([B("clearFrame",[0,2,5]),e.batchViews>1?B("clearCursors",[0,2]):Promise.resolve(void 0),B("visitTiles",[0,1,2,3,8]),B("visitTilesActive",[0,1,2,3,8,11]),B("allocateTiles",[0,2,4,5,6,7,9,10]),B("sortRuns",[3,7,8]),B("mergeRuns",[3,7,8])]);function le(R,P,w,k){const O=Math.ceil(w/16)*Math.ceil(k/16);if(!P){R.clearBuffer(x,0,O*8),R.clearBuffer(C,0,2*Ye);return}R.clearBuffer(S,0,(1+O)*4)}function $(R,P,w=!0){!w&&v?v(R,P):z(R,P),R.dispatchWorkgroups(1)}function N(R,P,w,k){if(!P)return;k&&k.ids===s?(Z(R,w),R.dispatchWorkgroupsIndirect(k.dispatch,0),j(R,w),R.dispatchWorkgroups(1),Z(R,w),R.dispatchWorkgroupsIndirect(k.dispatch,0)):(G(R,w),Je(R,P),j(R,w),R.dispatchWorkgroups(1),G(R,w),Je(R,P));const O=typeof P=="number"?P:t;if(O>1&&(F(R),R.dispatchWorkgroupsIndirect(L,0),O>Xe)){te(R);let b=Ye;for(let ae=Xe;ae<O;ae*=2)R.dispatchWorkgroupsIndirect(L,b),b+=Ye}}return{pairs:y,ranges:x,scratch:A,tileOrder:h,rasterDispatch:C,clear:le,clearInPass:$,dispatch:N,bin(R,P,w,k){if(le(R,P,w,k),!P)return;const O=R.beginComputePass();N(O,P),O.end()}}}const Mn=`const BATCH = 64u;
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
      let s0 = subgroupAdd(gv.x);
      let s1 = subgroupAdd(gv.y);
      let s2 = subgroupAdd(gv.z);
      let s3 = subgroupAdd(gv.w);
      if (subgroupElect()) {
        let f0 = i32(round(clamp(s0 * pxScale, -134217728.0, 134217728.0)));
        let f1 = i32(round(clamp(s1 * pxScale, -134217728.0, 134217728.0)));
        let f2 = i32(round(clamp(s2 * pxScale, -134217728.0, 134217728.0)));
        let f3 = i32(round(clamp(s3 * pxScale, -134217728.0, 134217728.0)));
        let base = row * 4u;
        if (f0 != 0) { atomicAdd(&exposureGrad[base], f0); }
        if (f1 != 0) { atomicAdd(&exposureGrad[base + 1u], f1); }
        if (f2 != 0) { atomicAdd(&exposureGrad[base + 2u], f2); }
        if (f3 != 0) { atomicAdd(&exposureGrad[base + 3u], f3); }
      }
    }
  }
}
`,Ba=`${He}
${Mn}`,za=`enable subgroups;
${He}
${Bt}`;function fn(e,n,t){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replace(n,t)}function ze(e,n,t){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replaceAll(n,t)}function Ra(){const e=Mn.indexOf("// Fused single-pass 7x7 separable SSIM");if(e<0)throw new Error("f16 WGSL transform could not find render section boundary");let n=Mn.slice(0,e);return n=fn(n,`struct TileSplat {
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
}`),n=fn(n,`fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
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
${n}`}function Pa(){let e=Bt;return e=fn(e,`struct TileSplat {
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
}`),e=fn(e,"cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);","cache[lane] = TileSplat(p.center.xy, vec4<f16>(clamp(p.color, vec4f(-65500.0), vec4f(65500.0))), p.conic.x, p.conic.y, p.conic.z, id);"),e=ze(e,`let g = cache[k];
          let d = pixel0 - g.center;`,`let g = cache[k];
          let gColor = vec4f(g.color);
          let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);
          let d = pixel0 - g.center;`),e=ze(e,"g.color.w","gColor.w"),e=ze(e,"g.color.rgb","gColor.rgb"),e=ze(e,"g.lower.xy","gLower.xy"),e=ze(e,"g.lower.yz","gLower.yz"),e=ze(e,"g.lower.x","gLower.x"),e=ze(e,"g.lower.y","gLower.y"),e=ze(e,"g.lower.z","gLower.z"),`enable subgroups;
enable f16;
${He}
${e}`}async function Ca(e){const{device:n}=e,t="3DGS tile raster and gradients";let i;const a=()=>(i??=n.createShaderModule({label:t,code:Ba}),i),l=e.photoBytes/4,r=(Y,ue)=>e.createBuffer({label:Y,size:ue,usage:GPUBufferUsage.STORAGE}),s=Aa(e),d=r("Rendered RGB",l*12),o=r("Supervised rays",e.maxTiles*64*96),c=["uniform","read-only-storage","read-only-storage","read-only-storage","read-only-storage","storage","storage","storage","storage","storage","read-only-storage","storage","read-only-storage","storage","storage"],f=(Y,ue,se=!1,he=!1)=>ue.map(ee=>({binding:ee,buffer:Y[ee],type:se&&(ee===7||ee===9)||he&&ee===8?"read-only-storage":c[ee],dynamic:ee===0||ee===4,size:ee===0?Oe:ee===4?e.photoBytes:void 0})),p=await s,u=!!e.exposureCompensation,g=Math.max(1,e.viewCount??1),S=u?g*12*4:64,y=e.createBuffer({label:"Per-view affine exposures",size:S,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,...u?{mappedAtCreation:!0}:{}});if(u){const Y=new Float32Array(y.getMappedRange());for(let ue=0;ue<g;ue++){const se=ue*12;Y[se]=1,Y[se+5]=1,Y[se+10]=1}y.unmap()}const x=r("Exposure gradient accumulator",64),L=r("Exposure Adam moments",u?g*28*4:64),_=[e.frame,e.projected,p.ranges,p.pairs,e.target,e.gradients,e.stats,p.scratch,d,o,p.tileOrder,o,y,x,L],A=(Y,ue,se,he=!1,ee=!1,ve)=>$e(n,Y,se??a(),Y,f(_,ue,he,ee),ve);function h(Y,ue,se,he,ee,ve=!1){let ye=!1;n.pushErrorScope("validation");let xe;try{const ge=n.createShaderModule({label:Y,code:ue()});xe=A(se,he,ge,ve).catch(be=>{if(!(be instanceof GPUPipelineError))throw be;return ye=!0,ee()})}catch{ye=!0,xe=ee()}const ke=n.popErrorScope();return xe.then(async ge=>await ke&&!ye?ee():ge,async ge=>{throw await ke,ge})}const C=!!n.features?.has("subgroups"),m=C,D=C,B=m&&e.subgroupMinSize>=32,z=m&&!!n.features?.has("shader-f16"),v=[0,1,2,3,7,8,9,10],G=[0,4,6,8,9,12,13],Z=[0,4,6,8,11,12,13],j=[0,1,2,3,5,7,9,10];let F=!1;const te=z?(F=!0,h(`${t} render (f16)`,Ra,"render",v,()=>(F=!1,A("render",v)))):A("render",v);let le,$;const N=Y=>Y?(le??=n.createShaderModule({label:`${t} (subgroups f16)`,code:Pa()}),le):($??=n.createShaderModule({label:`${t} (subgroups)`,code:za}),$);function R(Y,ue,se,he,ee=!1,ve=!1,ye){let xe=!1;n.pushErrorScope("validation");let ke;try{const be=Y();ke=A(ue,se,be,ee,ve,ye).catch(fe=>{if(!(fe instanceof GPUPipelineError))throw fe;return xe=!0,he()})}catch{xe=!0,ke=he()}const ge=n.popErrorScope();return ke.then(async be=>await ge&&!xe?he():be,async be=>{throw await ge,be})}const P=e.subgroupMinSize>=12?1:0;let w=!1,k=!1,O=!1;const b=(Y=2)=>R(()=>N(!1),"backward",j,()=>(w=!1,O=!1,A("backward",j)),!0,!1,{SG_WIDE:P,TRACK_MODE:Y}),ae=(Y=2)=>R(()=>N(!1),"backwardWarp32",j,()=>(O=!1,b(Y)),!0,!1,{SG_WIDE:P,TRACK_MODE:Y});let oe,de=null;B?(w=!0,O=!0,oe=z?(k=!0,R(()=>N(!0),"backwardWarp32",j,()=>(k=!1,ae(1)),!0,!1,{SG_WIDE:P,TRACK_MODE:1})):ae(1),de=z?R(()=>N(!0),"backwardWarp32",j,()=>ae(0),!0,!1,{SG_WIDE:P,TRACK_MODE:0}):ae(0)):m?(w=!0,oe=z?(k=!0,R(()=>N(!0),"backward",j,()=>(k=!1,b(1)),!0,!1,{SG_WIDE:P,TRACK_MODE:1})):b(1),de=z?R(()=>N(!0),"backward",j,()=>b(0),!0,!1,{SG_WIDE:P,TRACK_MODE:0}):b(0)):oe=A("backward",j);let V=G,E=!1,re;if(D){V=Z,E=!0;const Y=()=>R(()=>N(!1),"lossSubgroups",Z,()=>(V=G,E=!1,A("loss",G)),!1,!0);re=z&&m?R(()=>N(!0),"lossSubgroups",Z,Y,!1,!0):Y()}else re=A("loss",G);const W=u?(()=>{const Y=n.createShaderModule({label:"Per-view exposure Adam update",code:`${He}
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
}`});return $e(n,"updateExposure",Y,"updateExposure",[{binding:0,buffer:e.frame,type:"uniform",dynamic:!0,size:Oe},{binding:12,buffer:y,type:"storage"},{binding:13,buffer:x,type:"storage"},{binding:14,buffer:L,type:"storage"}])})():Promise.resolve(null),J=await Promise.all([te,re,oe,de??Promise.resolve(null),W]);let ne=J[0];const T=J[1];let U=J[2],X=J[3];const H=J[4];F!==k&&(F?(ne=await A("render",v),F=!1):k&&(U=await b(1),X=await b(0),k=!1));function pe(Y,ue,se=!1,he=!1){const ee=f(_,ue,se,he),ve=ue.includes(4),ye=dn(n,Y,ee,Y.label);return(xe,ke,ge,be,fe)=>{const Be=be?.buffer??e.frame,me=be?.offset??0;if(xe.setPipeline(Y),ve){const _e=fe?.buffer??e.target,Le=fe?.offset??0;xe.setBindGroup(0,ye.get(Be,_e),[me,Le])}else xe.setBindGroup(0,ye.get(Be),[me]);xe.dispatchWorkgroups(ke,ge)}}function M(Y,ue,se=!1,he=0){const ee=f(_,ue,se),ve=dn(n,Y,ee,Y.label);return(ye,xe,ke)=>{const ge=ke?.buffer??e.frame,be=ke?.offset??0;ye.setPipeline(Y),ye.setBindGroup(0,ve.get(ge),[be]),ye.dispatchWorkgroupsIndirect(xe,he)}}const I=O?16:0,q=pe(ne,v),ie=pe(T,V,!1,E),ce=M(U,j,w,I),Q=X&&w?M(X,j,w,I):ce,K=H?pe(H,[0,12,13,14]):void 0;function we(Y,ue,se,he,ee,ve){const ye=Math.ceil(ue/16),xe=Math.ceil(se/16);q(Y,ye*xe,1,he),ie(Y,ye,xe*2,he,ee),K&&K(Y,1,1,he),(ve===!1?Q:ce)(Y,p.rasterDispatch,he)}const Ae=((Y,ue,se,he)=>{p.bin(Y,ue,se,he);const ee=Y.beginComputePass({label:t});we(ee,se,he),ee.end()});return Ae.clearBins=p.clear,Ae.clearBinsInPass=p.clearInPass,Ae.dispatchInPass=(Y,ue,se,he,ee,ve,ye,xe)=>{p.dispatch(Y,ue,ee,ye),we(Y,se,he,ee,ve,xe)},Ae}const Ea=`struct StructureFilter {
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
`,pn=4,Ln=1.5,sn=3,zt=1+Math.round(4*sn*Ln**(pn-1)),Rt=1,Ia=Math.round(4*Rt),Sn=256,_n=4,Tn=1,on=2,Ze=3;function Oa({device:e,createBuffer:n}){const t=(1+zt)*16,i=e.limits.minUniformBufferOffsetAlignment,a=Math.ceil(t/i)*i,l=1+2*pn,r=new Uint32Array(l),s=new Uint8Array(l),d=n({label:"Structure filters",size:r.length*a,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0}),o=new Float32Array(d.getMappedRange()),c=new Uint32Array(o.buffer);function f(x,L){const _=Math.round(4*L);let A=1;o[x]=1;for(let h=1;h<=_;h++){const C=Math.exp(-.5*h*h/(L*L));o[x+h*4]=C,A+=2*C}for(let h=0;h<=_;h++)o[x+h*4]/=A;return _}let p=0;function u(x,L,_=0,A=0){const h=p*a;s[p]=x,r[p++]=h;const C=h/4;c[C]=x,c[C+1]=f(C+4,L),c[C+2]=_,x===Ze&&(o[C+3]=1/(A*A),f(C+5,_===0?0:2*A))}const g=1,S=Ln;u(on,g,0),u(on,Math.sqrt(S*S-g*g),1),u(Tn,Rt),u(Ze,sn*g,0,g),u(Ze,sn*S,1,S);let y=S;for(let x=2;x<pn;x++){const L=Ln**x;u(on,Math.sqrt(L*L-y*y),x),u(Ze,sn*L,x,L),y=L}return d.unmap(),{buffer:d,size:t,offsets:r,stages:s}}async function Ma(e,n){const{device:t,frame:i,target:a}=e,l=t.createShaderModule({label:"Structure tensor and anisotropic split votes",code:`${He}
      const ST_LANES = ${Sn}u;
      const ST_COLUMNS = ${_n}u;
      const ST_TAPS = ${zt}u;
      const ST_BASE_RADIUS = ${Ia}u;
      const ST_LEVELS = ${pn}u;
      const ST_BASE = ${Tn}u;
      const ST_CASCADE = ${on}u;
      const ST_INTEGRATE = ${Ze}u;
      ${At}
      ${Ea}`}),r=P=>e.createBuffer({label:P,size:e.photoBytes*4,usage:GPUBufferUsage.STORAGE}),s=r("Structure field"),d=e.createBuffer({label:"Peak structure trace",size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),o=Oa(e),c=GPUShaderStage.COMPUTE,f=t.createBindGroupLayout({entries:[{binding:0,visibility:c,buffer:{type:"uniform",hasDynamicOffset:!0}},{binding:6,visibility:c,buffer:{type:"read-only-storage",hasDynamicOffset:!0}},{binding:7,visibility:c,buffer:{type:"storage"}},{binding:8,visibility:c,buffer:{type:"storage"}},{binding:9,visibility:c,buffer:{type:"storage"}},{binding:10,visibility:c,buffer:{type:"storage"}},{binding:11,visibility:c,buffer:{type:"storage"}},{binding:12,visibility:c,buffer:{type:"uniform",hasDynamicOffset:!0}}]}),p=[r("Structure RGB cascade"),r("Structure base and band"),r("Structure horizontal pass"),s,d],u=new WeakMap;function g(P,w){let k=u.get(P);k||(k=new WeakMap,u.set(P,k));let O=k.get(w);return O||(O=t.createBindGroup({layout:f,entries:[{binding:0,resource:{buffer:P,offset:0,size:Oe}},{binding:6,resource:{buffer:w,offset:0,size:e.photoBytes}},{binding:7,resource:{buffer:p[0]}},{binding:8,resource:{buffer:p[1]}},{binding:9,resource:{buffer:p[2]}},{binding:10,resource:{buffer:p[3]}},{binding:11,resource:{buffer:p[4]}},{binding:12,resource:{buffer:o.buffer,size:o.size}}]}),k.set(w,O)),O}const S=t.createPipelineLayout({bindGroupLayouts:[f]}),y=[{binding:0,buffer:i,type:"uniform",dynamic:!0,size:Oe},{binding:1,buffer:e.params,type:"read-only-storage"},{binding:2,buffer:e.projected,type:"read-only-storage"},{binding:3,buffer:e.gradients,type:"read-only-storage"},{binding:5,buffer:n,type:"storage"},{binding:10,buffer:s,type:"storage"}],x=[...y,{binding:13,buffer:e.activeIds,type:"read-only-storage"}],L=(P,w=S)=>t.createComputePipelineAsync({label:P,layout:w,compute:{module:l,entryPoint:P}}),[_,A,h,C,m,D,B]=await Promise.all([L("clearPeak","auto"),L("structureRows"),L("structureRowsBase"),L("structureColumns"),L("structureColumnsBase"),$e(t,"scoreStructure",l,"scoreStructure",y),$e(t,"scoreStructureActive",l,"scoreStructureActive",x)]),z=t.createBindGroup({layout:_.getBindGroupLayout(0),entries:[{binding:11,resource:{buffer:d}}]}),v=dn(t,D,y,"scoreStructure"),G=B.getBindGroupLayout(0),Z=new WeakMap;function j(P,w){let k=Z.get(P);k||(k=new WeakMap,Z.set(P,k));let O=k.get(w);return O||(O=t.createBindGroup({layout:G,entries:x.map(b=>({binding:b.binding,resource:{buffer:b.binding===0?P:b.binding===13?w:b.buffer,...b.size!==void 0?{offset:0,size:b.size}:{}}}))}),k.set(w,O)),O}const F=new Uint32Array(3);let te=!1;const le=()=>{if(!te){te=!0;for(const P of p)P.destroy();o.buffer.destroy()}},$=P=>{te||P.clearBuffer(d)},N=(P,w,k,O,b,ae,oe)=>{if(!w||te)return;const de=b?.buffer??i,V=b?.offset??0,E=ae?.buffer??a,re=ae?.offset??0;P.setPipeline(_),P.setBindGroup(0,z),P.dispatchWorkgroups(1);const W=Math.ceil(k/Sn),J=Math.ceil(k/_n),ne=Math.ceil(O/(Sn/_n)),T=g(de,E);F[0]=V,F[1]=re;for(let U=0;U<o.offsets.length;U++){F[2]=o.offsets[U];const X=o.stages[U]===Tn;P.setPipeline(X?h:A),P.setBindGroup(0,T,F,0,3),P.dispatchWorkgroups(W,O),P.setPipeline(X?m:C),P.dispatchWorkgroups(J,ne)}oe?(P.setPipeline(B),P.setBindGroup(0,j(de,oe.ids),[V]),P.dispatchWorkgroupsIndirect(oe.dispatch,0)):(P.setPipeline(D),P.setBindGroup(0,v.get(de),[V]),Je(P,w))},R=((P,w,k,O)=>{if(!w||te)return;const b=P.beginComputePass({label:"Structure observation"});N(b,w,k,O),b.end()});return R.clear=$,R.dispose=le,R.dispatchInPass=N,R}const La=20,Ta=50,Ga=100,ct=4*1024*1024,ut="colmap-gaussian-device",dt="colmap-gaussian-optimization";function Gn(e,n,t){const i=t??Qe(n);return i.resetEvery>0&&e>i.densifyFrom&&e<=i.densifyTo&&e<n&&e%i.resetEvery===0}function Wa(e,n){if(n.structureEvery<=0||n.densifyTo<=n.densifyFrom)return 0;const t=Math.min(e,n.densifyTo);for(let i=Math.floor(t/n.structureEvery)*n.structureEvery;i>n.densifyFrom;i-=n.structureEvery)if(!Gn(i,e,n))return i;return 0}function Da(e){if(!Number.isInteger(e)||e<1||e>4294967295)throw new RangeError("Invalid training step count.")}async function Ja(e,n,t,i=gt){const a=pt(i),{steps:l,maxImageSize:r}=a;Da(l);const s=Qe(l,a);return Fa(n,async(d,o,c)=>{const[f,p,u]=await Promise.all([d,c,$r(e,o,t,r,d,a.maxGaussians)]);o.throwIfAborted();const g=hr(u,l,a.maxGaussians),S=g.seeds.length/6;t({stage:"Initializing Gaussians",completed:0,total:1,splats:S}),o.throwIfAborted();const y=Ar(f,S,g.views,l,a,p.info),x=$t()?void 0:await ft(f,()=>ca(y,oa(g),o)),{count:L,loss:_}=await qa(y,g,o,t,l,!0,x?.pack,s,!!a.earlyStop);o.throwIfAborted(),y.destroyScratch(),g.views.length=0;const A=x&&await ft(f,()=>(x.pack(L,l,s.shDegree>=1&&l>=s.sh1Start),x),x);o.throwIfAborted(),t({stage:"Preparing PLY",completed:l,total:l,splats:L,loss:_}),o.throwIfAborted();let h;const C=await ia(y,L,o,m=>{h=m},s.shDegree);return o.throwIfAborted(),y.params.destroy(),y.bands.destroy(),Jt(C,L,s.shDegree,p)||!A?{value:C}:{value:C,handoff:()=>A.retain(C,h)}})}async function ft(e,n,t){e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"),e.pushErrorScope("internal");let i,a=!1;try{i=await n()}catch(l){if(a=!0,!(l instanceof GPUPipelineError))throw t?.dispose(),l}finally{const[l,r,s]=await Promise.all([e.popErrorScope(),e.popErrorScope(),e.popErrorScope()]);(a||l||r||s)&&((i??t)?.dispose(),i=void 0)}return i}function Ua(e){return e instanceof TypeError||e instanceof DOMException&&(e.name==="OperationError"||e.name==="NotSupportedError")}function Ha(e){const n=globalThis.navigator?.wakeLock;if(!n?.request||e.aborted)return()=>{};let t,i=!1;const a=()=>{i||e.aborted||t||n.request("screen").then(r=>{if(i||e.aborted){r.release().catch(()=>{});return}t=r,r.addEventListener?.("release",()=>{t===r&&(t=void 0)},{once:!0})}).catch(()=>{})},l=()=>{typeof document<"u"&&document.visibilityState==="visible"&&a()};return a(),typeof document<"u"&&document.addEventListener("visibilitychange",l),()=>{if(i)return;i=!0,typeof document<"u"&&document.removeEventListener("visibilitychange",l);const r=t;t=void 0,r?.release().catch(()=>{})}}async function Fa(e,n){if(e.aborted)throw new DOMException("Training cancelled","AbortError");const t=Zt();if(!t)throw new Error("WebGPU is not supported by this browser.");const i=new AbortController,a=()=>i.abort();e.addEventListener("abort",a,{once:!0});const l=Ha(i.signal);let r,s=!1;try{performance.clearMeasures(ut);const d=performance.now(),o=Yt(t,{signal:i.signal}).then(p=>{if(p.adapter)return p.adapter;if(p.reason==="timeout")throw new Error(`WebGPU adapter request timed out after ${p.timeoutMs/1e3} seconds. Close other GPU-intensive apps or tabs and retry.`);if(p.reason==="rejected"){const u=p.errorName?` (${p.errorName})`:"";throw new Error(`The browser rejected the WebGPU adapter request${u}. Check WebGPU access or try another browser.`)}throw new Error("The browser returned no WebGPU adapter. Try an up-to-date browser or another device with WebGPU support.")}),c=o.then(async p=>{i.signal.throwIfAborted();const u=kr(p.limits),{features:g}=p,y=[["timestamp-query","subgroups","shader-f16"].filter(h=>g?.has(h)),["subgroups","shader-f16"],["subgroups"],["shader-f16"],[]],x=new Set,L=[];for(const h of y){if(!h.every(m=>g?.has(m)))continue;const C=h.join(",");x.has(C)||(x.add(C),L.push([...h]))}let _,A;for(const h of L){const C=h.length?{...u,requiredFeatures:h}:u;try{_=await Yn(p,C);break}catch(m){if(i.signal.aborted||!Ua(m))throw m;A=m}}if(!_)if(u.requiredLimits)_=await Yn(p,void 0);else throw A;return i.signal.aborted&&_.destroy(),i.signal.throwIfAborted(),r=_,r.onuncapturederror=h=>{h.preventDefault(),i.abort(new Error(`WebGPU training failed: ${h.error.message}`))},r.lost.then(h=>{i.signal.aborted||i.abort(new Error(`WebGPU device lost during training: ${h.message||h.reason}`))}),performance.measure(ut,{start:d}),r}),f=await Pe(n(c,i.signal,o),i.signal);return i.signal.throwIfAborted(),f.handoff&&(f.handoff(),s=!0),f.value}finally{e.removeEventListener("abort",a),i.abort(),l(),r&&(r.onuncapturederror=null,s||r.destroy())}}async function Na(e,n,t,i){const a=n.views.length>1?vn(n.views):void 0,l=cr(n.seeds,n.stereoRadii,n.shellCount),r=Qr(l.seeds,n.extent,t,l.stereoRadii,i,a,n.shellCount);i&&(n.seeds=new Float32Array(0),n.stereoRadii=void 0,n.shellCount=void 0);const s=await r;t.throwIfAborted();const d=e.device.queue;for(let o=0;o<s.byteLength;o+=ct){const c=Math.min(ct,s.byteLength-o);d.writeBuffer(e.params,o,s.buffer,s.byteOffset+o,c),o+c<s.byteLength&&d.submit([])}}async function qa(e,n,t,i,a,l=!1,r,s=Qe(a),d=!1){t.throwIfAborted();const{device:o}=e;let c=n.seeds.length/6;const f=Wa(a,s),p=xa(e),[u,g,S,y]=await Promise.all([p,Ca(e),Kr(e,n.views),f>0?p.then(({history:N})=>Ma(e,N)):void 0,Na(e,n,t,l)]);let x=y;t.throwIfAborted();const L=Rr(e,n,a,l,s,{initialCount:c}),_=[],A=Or(L.maxBatchSteps,!!r,Te()),h=Mr(o),C=We+(h?.bytes??0);let m=0,D=-1/0;function B(N,R,P=!1){const w=Math.min(N+R,a);let k=!1;const O=o.createCommandEncoder({label:"Gaussian training batch"});let b,ae=!1;const oe=W=>{const J=h&&(!ae||W)?{timestampWrites:{querySet:h.begin.timestampWrites.querySet,...ae?{}:{beginningOfPassWriteIndex:0},...W?{endOfPassWriteIndex:1}:{}}}:void 0;return ae=!0,O.beginComputePass(J)},de=(W,J)=>{for(let ne=W;ne<=J;ne++){const T=s.densifyTo>0&&ne>s.densifyFrom&&ne<=s.densifyTo;if(ne<a&&!Gn(ne,a,s)&&T&&(ne-s.densifyFrom)%s.densifyEvery===0)return!0}return!1};for(let W=N+1;W<=w;W++){const J=s.densifyTo>0&&W>s.densifyFrom&&W<=s.densifyTo,ne=!!(x&&J&&W<=f&&W%La===0),T=Gn(W,a,s),U=W<a&&!T&&J&&(W-s.densifyFrom)%s.densifyEvery===0,X=!T&&!U&&W>s.densifyTo&&W%100===0&&W<=Math.min(a-1,s.densifyTo+100);(U||typeof c!="number")&&b&&(b.end(),b=void 0);const pe=W>s.densifyFrom&&W<=s.densifyTo,M=e.batchViews;let I;if(M>1&&typeof c=="number"){const q=(W-N-1)*M;let ie;const ce=[];for(let Q=0;Q<M;Q++)ie=L.beginMicroStep(O,q+Q,W,Q,M,c),ce.push(ie);if(I=ie,U&&(u.clearGrowth(O),I.frame.buffer!==e.frame&&O.copyBufferToBuffer(I.frame.buffer,I.frame.offset,e.frame,0,Oe)),!b){const Q=!de(W,w);b=oe(Q)}u.clearBatchActiveInPass(b,I.frame);for(let Q=0;Q<M;Q++){const K=ce[Q];g.clearBinsInPass(b,K.frame,Q===0),Q===0?u.prepareCoastInPass(b,W,a,K.frame):u.clearActiveInPass(b,K.frame),W===1&&Q===0&&S.dispatchInPass(b,c,K.frame),u.projectInPass(b,c,K.frame),u.finalizeActiveInPass(b,K.frame),g.dispatchInPass(b,c,K.width,K.height,K.frame,K.photo,{ids:e.activeIds,dispatch:e.activeDispatch},pe),ne&&Q===M-1&&x.dispatchInPass(b,c,K.width,K.height,K.frame,K.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),u.accumulateWorldGradsInPass(b,K.frame,!0)}rn(W,a)||P&&W===w?u.applyBatchAdamFullInPass(b,c,I.frame):u.applyBatchAdamInPass(b,I.frame)}else if(M>1){const q=(W-N-1)*M;let ie;for(let ce=0;ce<M;ce++){const Q=L.beginMicroStep(O,q+ce,W,ce,M,c);ie=Q;const K=oe(!1);ce===0&&u.clearBatchActiveInPass(K,Q.frame),g.clearBinsInPass(K,Q.frame,ce===0),ce===0?u.prepareCoastInPass(K,W,a,Q.frame):u.clearActiveInPass(K,Q.frame),W===1&&ce===0&&S.dispatchInPass(K,c,Q.frame),u.projectInPass(K,c,Q.frame),u.finalizeActiveInPass(K,Q.frame),g.dispatchInPass(K,c,Q.width,Q.height,Q.frame,Q.photo,{ids:e.activeIds,dispatch:e.activeDispatch},pe),ne&&ce===M-1&&x.dispatchInPass(K,c,Q.width,Q.height,Q.frame,Q.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),u.accumulateWorldGradsInPass(K,Q.frame,!0),K.end()}I=ie,U&&u.clearGrowth(O),b=oe(W===w&&!U),rn(W,a)||P&&W===w?u.applyBatchAdamFullInPass(b,c,I.frame):u.applyBatchAdamInPass(b,I.frame)}else{if(I=L.beginStep(O,W-N-1,W,c,!0),U&&(u.clearGrowth(O),I.frame.buffer!==e.frame&&O.copyBufferToBuffer(I.frame.buffer,I.frame.offset,e.frame,0,Oe)),!b){const q=typeof c=="number"?!de(W,w):W===w&&!U;b=oe(q)}g.clearBinsInPass(b,I.frame),u.prepareCoastInPass(b,W,a,I.frame),W===1&&S.dispatchInPass(b,c,I.frame),u.projectInPass(b,c,I.frame),u.finalizeActiveInPass(b,I.frame),g.dispatchInPass(b,c,I.width,I.height,I.frame,I.photo,{ids:e.activeIds,dispatch:e.activeDispatch},pe),ne&&x.dispatchInPass(b,c,I.width,I.height,I.frame,I.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),rn(W,a)||P&&W===w?u.updateInPass(b,c,W,a,!0,I.frame):u.updateActiveInPass(b,I.frame,!0)}if(T?u.resetInPass(b,c,I.frame):X&&S.dispatchInPass(b,c,I.frame),U){const q={buffer:e.frame,offset:0};c=u.growInPass(b,c,q),b.end(),b=void 0,O.copyBufferToBuffer(e.stats,We-4,e.frame,qe,4);const ie=oe(W===w);S.dispatchInPass(ie,c),ie.end(),k=!0}}b&&(b.end(),b=void 0);const V=_.pop()??e.createBuffer({label:"Training progress",size:C,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});O.copyBufferToBuffer(e.stats,0,V,0,We),h?.resolve(O,V);const E=O.finish();L.flushUniforms((w-N)*e.batchViews),o.queue.submit([E]);const re=V.mapAsync(GPUMapMode.READ).catch(W=>({error:W}));return{end:w,steps:w-N,grew:k,readback:V,ready:re}}const z=performance.now();let v=z,G,Z=0,j=1/0,F=0,te=!1,le=!1,$;try{let N=B(0,1);for(;;){const{end:R,readback:P}=N,w=await N.ready;if(w)throw t.throwIfAborted(),w.error;const k=performance.now(),O=R===a;let b,ae=!1;try{t.throwIfAborted();const oe=P.getMappedRange(),de=new Uint32Array(oe,0,We/4);if(de[2])throw new Error("Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.");if(!de[1])throw new Error("Training sampled no valid photo pixels.");const V=de[3];if(!V||V>e.capacity)throw new Error("Training returned an invalid Gaussian count.");$?.grew||(c=V),R>f&&x&&(x.dispose(),x=void 0);const E=de[0]/(1024*de[1]);d&&!te&&R>=s.densifyTo+400&&!O&&!$?.grew&&(G=G===void 0?E:.9*G+.1*E,R-Z>=400&&(Z>0&&j>1e-9&&(F=(j-G)/j<.003?F+1:0),Z=R,j=G)),d&&F>=3&&!$?.grew&&(te=!0);const re=te&&!$;re&&!le&&!rn(R,a)&&R<a&&(ae=!0,le=!0);const W=re&&!ae;if(R===1||O||W||N.grew||k-m>=Ta){const T=E;if(i({stage:"Training",completed:O||W?a:R,total:a,loss:T,splats:V}),t.throwIfAborted(),O||W)return performance.clearMeasures(dt),performance.measure(dt,{start:z,end:k}),{count:V,loss:T};m=k}const J=$?.end??R,ne=s.shDegree>=1&&J>=s.sh1Start;r&&!te&&!$?.grew&&J<a&&!Kt()&&k-D>=Ga&&(r(V,J,ne),t.throwIfAborted(),D=k),b=A(N.steps,k-v,h?.elapsedMs(oe)),v=k}finally{P.unmap(),O||_.push(P)}ae?(N=B(R,1,!0),$=void 0):te?(N=$,$=void 0):(N=$??B(R,b),$=N.end<a?B(N.end,b):void 0)}}finally{$&&await $.ready.catch(()=>{}),h?.destroy()}}export{Gn as shouldResetOpacity,Ja as trainGaussians};
