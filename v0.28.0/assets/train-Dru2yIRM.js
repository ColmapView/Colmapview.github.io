import{ac as Oe,ad as Me,eu as $e,ev as St,aa as ln,bm as En,ew as kt,ex as Je,ey as rt,ez as _t,n as Se,ab as at,aN as fn,eA as Ln,U as Ke,eB as At,aO as Bt,ae as On,eC as Tn,eD as Pt,eE as yn,eF as it,eG as bn,V as Gn,af as Wn,dc as zt,bJ as Rt,ee as It,x as Mt,em as Ct,cM as Et,eH as Lt,v as Ot,eI as st,eJ as Tt,eK as Gt,ba as Wt,eL as Ut,eM as Dt,bj as Nt,d9 as Qe,eN as Ft,eO as Ht,eP as qt}from"./index-2Nb2t9MT.js";import{stopTrainingPhotoPrewarmWorkers as jt,MAX_RASTER_PIXELS as Vt,hasPrewarmedPhoto as Un,takePrewarmedPhotoEntry as Yt,clearTrainingPhotoPrewarm as Xt,MAX_TRAINING_VIEWS as en,sendTrainingPhotoRequest as Zt}from"./photoPrewarm-BpYEl4bM.js";import{S as $t}from"./ply-streaming-CuL6j0ls.js";import"./three-vendor-mO3_NbCu.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-0g_xFlzx.js";const He=40,Re=16,Rn=He-Re,In=2,we=6,Jt=Math.log(.1/.9),Kt=Math.log(.85/.15),Dn=16;function Qt(e,n,a){let r=Math.max(16,Math.ceil(a/(Dn/4))),s=new Float32Array(r*6),l=new Int32Array(r),t=new Int32Array(r),o=0;function u(d){if(d<r)return;const f=r*2,p=new Float32Array(f*6);p.set(s),s=p;const c=new Int32Array(f);c.set(l),l=c;const g=new Int32Array(f);g.set(t),t=g,r=f}function i(d,f){let p=1/0,c=1/0,g=1/0,h=-1/0,y=-1/0,v=-1/0;for(let M=d;M<f;M++){const E=n[M],I=e[E],A=e[E+1],J=e[E+2];I<p&&(p=I),I>h&&(h=I),A<c&&(c=A),A>y&&(y=A),J<g&&(g=J),J>v&&(v=J)}const S=o++;u(S);const k=S*6;if(s[k]=p,s[k+1]=c,s[k+2]=g,s[k+3]=h,s[k+4]=y,s[k+5]=v,f-d<=Dn)return l[S]=~d,t[S]=f,S;const C=h-p,m=y-c,B=v-g;if(C===0&&m===0&&B===0)return l[S]=~d,t[S]=d+4,S;const R=C>=m&&C>=B?0:m>=B?1:2,D=.5*(R===0?p+h:R===1?c+y:g+v);let b=d;for(let M=d;M<f;M++){const E=n[M];e[E+R]<D&&(n[M]=n[b],n[b++]=E)}(b===d||b===f)&&(b=d+f>>1);const w=i(d,b),L=i(b,f);return l[S]=w,t[S]=L,S}return i(0,a),{bounds:s,nodeA:l,nodeB:t}}function dn(e){let n=e&1023;return n=(n|n<<16)&50331903,n=(n|n<<8)&50393103,n=(n|n<<4)&51130563,n=(n|n<<2)&153391689,n>>>0}function Nn(e,n,a){let r=1/0,s=1/0,l=1/0,t=-1/0,o=-1/0,u=-1/0;for(let v=0;v<a;v++){const S=(n+v)*we,k=e[S],C=e[S+1],m=e[S+2];k<r&&(r=k),k>t&&(t=k),C<s&&(s=C),C>o&&(o=C),m<l&&(l=m),m>u&&(u=m)}const i=t-r,d=o-s,f=u-l,p=i>0&&Number.isFinite(i)?1023.999999/i:0,c=d>0&&Number.isFinite(d)?1023.999999/d:0,g=f>0&&Number.isFinite(f)?1023.999999/f:0,h=new Uint32Array(a),y=new Uint32Array(a);for(let v=0;v<a;v++){const S=(n+v)*we,k=Math.min(1023,Math.max(0,Math.floor((e[S]-r)*p))),C=Math.min(1023,Math.max(0,Math.floor((e[S+1]-s)*c))),m=Math.min(1023,Math.max(0,Math.floor((e[S+2]-l)*g)));h[v]=(dn(k)<<2|dn(C)<<1|dn(m))>>>0,y[v]=v}return y.sort((v,S)=>h[v]-h[S]),y}function er(e,n,a=0){const r=e.length/we;if(!r||!Number.isInteger(r)||r<=1)return{seeds:e,stereoRadii:n};const s=n?.length??0,l=r-s;if(l<0)return{seeds:e,stereoRadii:n};const t=Math.min(s,Math.max(0,a)),o=s-t;if(l<=1&&o<=1)return{seeds:e,stereoRadii:n};const u=new Float32Array(e.length),i=n?new Float32Array(n.length):void 0;if(l>1){const d=Nn(e,0,l);for(let f=0;f<l;f++){const p=d[f]*we,c=f*we;u[c]=e[p],u[c+1]=e[p+1],u[c+2]=e[p+2],u[c+3]=e[p+3],u[c+4]=e[p+4],u[c+5]=e[p+5]}}else l===1&&u.set(e.subarray(0,we),0);if(n&&i){if(o>1){const d=Nn(e,l,o);for(let f=0;f<o;f++){const p=d[f],c=(l+p)*we,g=(l+f)*we;u[g]=e[c],u[g+1]=e[c+1],u[g+2]=e[c+2],u[g+3]=e[c+3],u[g+4]=e[c+4],u[g+5]=e[c+5],i[f]=n[p]}}else if(o===1){const d=l*we;u.set(e.subarray(d,d+we),d),i[0]=n[0]}if(t>0){const d=(r-t)*we;u.set(e.subarray(d),d),i.set(n.subarray(o),o)}}return{seeds:u,stereoRadii:i}}function nr(e,n,a,r,s=0){const l=e.length/we;if(!l||!Number.isInteger(l))throw new Error("Expected non-empty XYZRGB seed records.");if(!Number.isInteger(s)||s<0)throw new Error("Invalid background shell count.");const t=l-(a?.length??0);if(t<0)throw new Error("More stereo radii than Gaussian seeds.");const o=Math.min(a?.length??0,s),u=l-o;if(!(n>0&&Number.isFinite(n)))throw new Error("Invalid training scene extent.");for(let w=0;w<e.length;w++)if(!Number.isFinite(e[w]))throw new Error("Non-finite Gaussian seed.");const i=new Uint32Array(t);for(let w=0;w<t;w++)i[w]=w*we;const d=t>1?Qt(e,i,t):null,f=d?.bounds,p=d?.nodeA,c=d?.nodeB;let g=new Int32Array(64),h=new Float64Array(64);const y=new Float32Array(l*Re),v=r?.15:.1,S=r?.45:.5,k=n*1e-6,C=n*v,m=n*S,B=n*16,R=r?.[0]??0,D=r?.[1]??0,b=r?.[2]??0;for(let w=0;w<l;w++){const L=w<t?i[w]:w*we,M=e[L],E=e[L+1],I=e[L+2],A=r?Math.hypot(M-R,E-D,I-b):0,J=r?Math.min(B,Math.max(C,.08*A)):C,V=r?Math.min(B,Math.max(m,.12*A)):m;let K;if(a&&w>=t){if(K=a[w-t],!(K>0&&Number.isFinite(K)))throw new Error("Invalid stereo seed radius.");K=Math.min(V,Math.max(k,K))}else{let $=1/0,z=1/0,N=1/0;if(d){let ee=0;for(g[ee]=0,h[ee++]=0;ee>0;){const ne=h[--ee],x=g[ee];if(ne>=N)continue;const W=p[x];if(W<0){const ae=~W,ce=c[x];for(let oe=ae;oe<ce;oe++){const re=i[oe];if(re===L)continue;const he=e[re]-M,ke=e[re+1]-E,ue=e[re+2]-I,ge=he*he+ke*ke+ue*ue;ge>=N||(ge<$?(N=z,z=$,$=ge):ge<z?(N=z,z=ge):N=ge)}continue}const F=W,H=c[x],j=F*6,_=Math.max(0,f[j]-M,M-f[j+3]),O=Math.max(0,f[j+1]-E,E-f[j+4]),P=Math.max(0,f[j+2]-I,I-f[j+5]),T=_*_+O*O+P*P,Q=H*6,U=Math.max(0,f[Q]-M,M-f[Q+3]),Z=Math.max(0,f[Q+1]-E,E-f[Q+4]),Y=Math.max(0,f[Q+2]-I,I-f[Q+5]),te=U*U+Z*Z+Y*Y;if(ee+2>g.length){const ae=g.length*2,ce=new Int32Array(ae);ce.set(g),g=ce;const oe=new Float64Array(ae);oe.set(h),h=oe}T<=te?(te<N&&(g[ee]=H,h[ee++]=te),T<N&&(g[ee]=F,h[ee++]=T)):(T<N&&(g[ee]=F,h[ee++]=T),te<N&&(g[ee]=H,h[ee++]=te))}}const X=t>=4?Math.sqrt(($+z+N)/3):t===3?Math.sqrt(($+z)/2):t===2?Math.sqrt($):n*.01;K=Math.min(J,Math.max(k,X))}const q=Math.log(K),G=L/we*Re;y[G]=M,y[G+1]=E,y[G+2]=I,y[G+3]=w>=u?Kt:Jt,y[G+4]=y[G+5]=y[G+6]=q,y[G+8]=1,y[G+12]=e[L+3],y[G+13]=e[L+4],y[G+14]=e[L+5]}return y}const tr=16e4,rr=3072,ar=Math.PI*(3-Math.sqrt(5));async function ir(e,n,a){a.throwIfAborted();const r=n?.hasPoints()?n:null,s=r?.pointCount??e.points3D?.size??0;if(!s)throw new Error("Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.");const l=Math.min(Me()?8e4:tr,s),t=new Float32Array(6*l);if(r){const o=r.getPositions(),u=r.getColors();if(!o||!u)throw new Error("The sparse point buffers are unavailable. Reload the reconstruction.");for(let i=0;i<l;i++){const d=Oe(i,s,l)*3,f=i*6;t[f]=o[d],t[f+1]=o[d+1],t[f+2]=o[d+2],t[f+3]=u[d],t[f+4]=u[d+1],t[f+5]=u[d+2]}}else{let o=0,u=0,i=0;for(const d of e.points3D.values()){if(o===i){const f=u*6;if(t.set(d.xyz,f),t[f+3]=d.rgb[0]/255,t[f+4]=d.rgb[1]/255,t[f+5]=d.rgb[2]/255,++u===l)break;i=Oe(u,s,l)}++o%32768===0&&(await $e(),a.throwIfAborted())}}for(let o=0;o<t.length;o+=6)for(let u=0;u<3;u++){const i=t[o+u+3];if(!Number.isFinite(t[o+u])||!(i>=0&&i<=1))throw new Error("Invalid sparse point coordinates or color. Check the loaded point cloud.")}return t}function cn(e){return St(e)}function un(e){if(!e.length)return[0,0,0];const n=e.map(({camera:l,center:t})=>t??cn(l));if(n.length>=8){const l=new Float64Array(n.length),t=new Float64Array(n.length),o=new Float64Array(n.length);for(let d=0;d<n.length;d++)l[d]=n[d][0],t[d]=n[d][1],o[d]=n[d][2];l.sort(),t.sort(),o.sort();const u=n.length>>1,i=d=>d.length&1?d[u]:.5*(d[u-1]+d[u]);return[i(l),i(t),i(o)]}let a=0,r=0,s=0;for(const[l,t,o]of n)a+=l,r+=t,s+=o;return[a/n.length,r/n.length,s/n.length]}function ot(e,n){const a=Math.floor(e.length/6);if(n.length>1){const t=n.map(({camera:p,center:c})=>c??cn(p)),[o,u,i]=un(n);let d=0;if(t.length>=8){const p=new Float64Array(t.length);for(let c=0;c<t.length;c++)p[c]=Math.hypot(t[c][0]-o,t[c][1]-u,t[c][2]-i);p.sort(),d=p[Math.min(p.length-1,Math.floor(.95*(p.length-1)))]}else for(const[p,c,g]of t)d=Math.max(d,Math.hypot(p-o,c-u,g-i));let f=1e-6*Math.hypot(o,u,i);if(a>0){const p=new Float64Array(Math.min(4096,a));for(let g=0;g<p.length;g++){const h=6*Oe(g,a,p.length);p[g]=Math.hypot(e[h]-o,e[h+1]-u,e[h+2]-i)}p.sort();const c=p[p.length-1>>1];c>0&&(f=Math.max(f,.02*c))}if(d>f)return 1.1*d}if(a>0){const t=new Float32Array(Math.min(4096,a)),o=t.length>=4?Math.max(1,Math.floor(t.length*.05)):0;let u=0;for(let i=0;i<3;i++){for(let f=0;f<t.length;f++)t[f]=e[6*Oe(f,a,t.length)+i];t.sort();const d=t[t.length-1-o]-t[o];u+=d*d}if(u>0)return .5*Math.sqrt(u)}const[r,s,l]=e;for(const{camera:t}of n){const o=Math.hypot(t[0]*r+t[1]*s+t[2]*l+t[3],t[4]*r+t[5]*s+t[6]*l+t[7],t[8]*r+t[9]*s+t[10]*l+t[11]);if(o>0)return o}}function sr(e,n){const a=ot(e,n);if(a!==void 0)return a;throw new Error("The points and cameras coincide. Load a reconstruction with nonzero scene extent.")}function or(e,n,a){if(e.views.length<4||n<200||!(e.extent>0&&Number.isFinite(e.extent))||e.seeds.length<6)return e;for(const x of e.views)if(x.width<=0||x.height<=0||x.rgba.byteLength<x.width*x.height*4)return e;const r=Math.floor(e.seeds.length/6),s=rr;if(a&&a>0&&r+s>a)return e;const[l,t,o]=un(e.views),u=new Float64Array(Math.min(4096,r));for(let x=0;x<u.length;x++){const W=6*Oe(x,r,u.length);u[x]=Math.hypot(e.seeds[W]-l,e.seeds[W+1]-t,e.seeds[W+2]-o)}u.sort();const i=u[Math.min(u.length-1,Math.floor(.95*(u.length-1)))],d=u[Math.min(u.length-1,Math.floor(.99*(u.length-1)))];if(d<2.8*e.extent||i<2*e.extent)return e;const f=Math.max(8*e.extent,Math.min(24*e.extent,1.15*d)),p=.078*f,c=Math.max(1e-4,.005*e.extent),g=32,h=24,y=24,v=new Uint32Array(e.views.length*y),S=.5*f,k=Math.min(8192,r);for(let x=0;x<e.views.length;x++){const W=e.views[x],F=W.camera,H=x*y,j=g/W.width,_=h/W.height;for(let O=0;O<k;O++){const P=6*Oe(O,r,k),T=e.seeds[P],Q=e.seeds[P+1],U=e.seeds[P+2];if(Math.hypot(T-l,Q-t,U-o)>=S)continue;const Z=F[8]*T+F[9]*Q+F[10]*U+F[11];if(Z<=c)continue;const Y=F[0]*T+F[1]*Q+F[2]*U+F[3],te=F[4]*T+F[5]*Q+F[6]*U+F[7],ae=F[12]*(Y/Z)+F[14],ce=F[13]*(te/Z)+F[15];if(ae>=0&&ae<W.width&&ce>=0&&ce<W.height){const oe=Math.min(g-1,Math.floor(ae*j)),re=Math.min(h-1,Math.floor(ce*_));v[H+re]|=1<<oe>>>0}}}const C=x=>{x.sort((F,H)=>F-H);const W=x.length>>1;return x.length&1?x[W]:.5*(x[W-1]+x[W])},m=new Float64Array(s*3),B=new Float32Array(s*3),R=new Uint8Array(s);let D=0;const b=[],w=[],L=[],M=[],E=[],I=[],A=[],J=[],V=[],K=[],q=[];for(let x=0;x<s;x++){const W=1-2*(x+.5)/s,F=Math.sqrt(Math.max(0,1-W*W)),H=ar*x,j=Math.cos(H)*F,_=W,O=Math.sin(H)*F;m[x*3]=j,m[x*3+1]=_,m[x*3+2]=O;const P=l+f*j,T=t+f*_,Q=o+f*O;b.length=0,w.length=0,L.length=0,M.length=0,E.length=0,I.length=0,A.length=0,J.length=0;for(let U=0;U<e.views.length;U++){const Z=e.views[U],Y=Z.camera,te=Y[8]*P+Y[9]*T+Y[10]*Q+Y[11];if(te<=c)continue;const ae=Y[0]*P+Y[1]*T+Y[2]*Q+Y[3],ce=Y[4]*P+Y[5]*T+Y[6]*Q+Y[7],oe=Y[12]*(ae/te)+Y[14],re=Y[13]*(ce/te)+Y[15];if(oe>=0&&oe<Z.width&&re>=0&&re<Z.height){const ke=(Math.floor(re)*Z.width+Math.floor(oe))*4,ue=Z.rgba[ke],ge=Z.rgba[ke+1],le=Z.rgba[ke+2],de=Math.min(g-1,Math.floor(oe*(g/Z.width))),me=Math.min(h-1,Math.floor(re*(h/Z.height)));(v[U*y+me]&1<<de>>>0)!==0||(b.push(ue),w.push(ge),L.push(le)),J.push(M.length),M.push(ue),E.push(ge),I.push(le),A.push(.2126*ue+.7152*ge+.0722*le)}}if(b.length>0){const U=.00392156862745098;B[x*3]=Math.min(.995,Math.max(.005,C(b)*U)),B[x*3+1]=Math.min(.995,Math.max(.005,C(w)*U)),B[x*3+2]=Math.min(.995,Math.max(.005,C(L)*U)),R[x]=1,D++}else if(J.length>0){J.sort((Y,te)=>A[te]-A[Y]);const U=Math.max(1,Math.ceil(J.length*.5));V.length=0,K.length=0,q.length=0;for(let Y=0;Y<U;Y++){const te=J[Y];V.push(M[te]),K.push(E[te]),q.push(I[te])}const Z=1/255;B[x*3]=Math.min(.995,Math.max(.005,C(V)*Z)),B[x*3+1]=Math.min(.995,Math.max(.005,C(K)*Z)),B[x*3+2]=Math.min(.995,Math.max(.005,C(q)*Z)),R[x]=1,D++}}const G=5,$=new Float64Array(G),z=new Int32Array(G);for(let x=0;x<s;x++){if(R[x])continue;if(D===0){B[x*3]=.5,B[x*3+1]=.5,B[x*3+2]=.5;continue}const W=m[x*3],F=m[x*3+1],H=m[x*3+2],j=Math.min(G,D);for(let T=0;T<j;T++)$[T]=-1/0,z[T]=0;for(let T=0;T<s;T++){if(!R[T])continue;const Q=W*m[T*3]+F*m[T*3+1]+H*m[T*3+2];if(Q<=$[j-1])continue;let U=j-1;for(;U>0&&Q>$[U-1];)$[U]=$[U-1],z[U]=z[U-1],U--;$[U]=Q,z[U]=T}let _=0,O=0,P=0;for(let T=0;T<j;T++){const Q=z[T]*3;_+=B[Q],O+=B[Q+1],P+=B[Q+2]}B[x*3]=_/j,B[x*3+1]=O/j,B[x*3+2]=P/j}const N=new Float32Array((r+s)*6);N.set(e.seeds.subarray(0,r*6),0);let X=r*6;for(let x=0;x<s;x++,X+=6)N[X]=l+f*m[x*3],N[X+1]=t+f*m[x*3+1],N[X+2]=o+f*m[x*3+2],N[X+3]=B[x*3],N[X+4]=B[x*3+1],N[X+5]=B[x*3+2];const ee=e.stereoRadii?.length??0,ne=new Float32Array(ee+s);return e.stereoRadii&&ne.set(e.stereoRadii,0),ne.fill(p,ee),{...e,seeds:N,stereoRadii:ne,shellCount:s}}const lr=1600,wn=100,lt=16,rn=128,Te=`
const DENSIFY_EVERY = ${wn}u;
const PROJECTION_GROUP = ${rn}u;

struct Frame {
  row0: vec4f, row1: vec4f, row2: vec4f, intrinsics: vec4f,
  width: u32, height: u32, capacity: u32, step: u32,
  steps: u32, phase: u32, extent: f32, count: u32,
  densifyFrom: u32, densifyTo: u32, resetEvery: u32, structureEvery: u32,
  blendPruneFrom: u32, sh1Start: u32, sh2Start: u32, maxShDegree: u32,
  lrScale: f32, densifyGradThresh: f32, ssimWeight: f32, growthBudget: u32,
  sceneCenter: vec4f, bgColor: vec4f,
}
struct Gaussian {
  position: vec4f, scale: vec4f, rotation: vec4f, color: vec4f,
}
// Eight RGB degree-1/2 SH coefficients packed tightly into six vec4s (96 B).
alias Bands = array<vec4f, 6>;
// conic.xyz stores the subtraction-free Cholesky factor L of Q = L * L^T.
struct Projected { center: vec4f, conic: vec4f, color: vec4f }
const GRADIENT_WORDS = ${lt}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = clamp((f32(step) / f32(steps) - 0.65) / 0.35, 0.0, 1.0);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`,Ce=Re*4,ze=Rn*4,Xe=He*4,Le=16,cr=12,Ie=176,qe=92,ur=lt*4,an=185e4,ct=25e4,fr=8,dr=8,pr=8,gr=50;function Mn(e,n,a,r,s,l){const t=e.createPipelineLayout({label:n,bindGroupLayouts:[e.createBindGroupLayout({label:n,entries:s.map(({binding:o,type:u,dynamic:i})=>({binding:o,visibility:GPUShaderStage.COMPUTE,buffer:{type:u,hasDynamicOffset:!!i}}))})]});return e.createComputePipelineAsync({label:n,layout:t,compute:{module:a,entryPoint:r,...l?{constants:l}:{}}})}function sn(e,n,a,r){const s=n.getBindGroupLayout(0),l=new WeakMap,t=new WeakMap,o=a.findIndex(p=>p.type==="uniform"&&p.dynamic),u=a.findIndex(p=>p.dynamic&&p.type!=="uniform"),i=o>=0?a[o]:void 0,d=u>=0?a[u]:void 0;function f(p,c){return e.createBindGroup({label:r,layout:s,entries:a.map(g=>{const h=g===i?p:c&&g===d?c:g.buffer,y=g.size!==void 0?{buffer:h,offset:0,size:g.size}:{buffer:h};return{binding:g.binding,resource:y}})})}return{get(p,c){if(u<0||!c){const y=o>=0?p:a[0].buffer;let v=l.get(y);return v||(v=f(p),l.set(y,v)),v}let g=t.get(p);g||(g=new WeakMap,t.set(p,g));let h=g.get(c);return h||(h=f(p,c),g.set(c,h)),h}}}async function Cn(e,n,a,r,s,l,t=a){const o=r.some(f=>f.type==="uniform"&&f.dynamic),u=o?await Mn(e,t,n,a,r,l):await e.createComputePipelineAsync({label:t,layout:"auto",compute:{module:n,entryPoint:a,...l?{constants:l}:{}}}),i=o?sn(e,u,r,t):void 0,d=o?void 0:e.createBindGroup({layout:u.getBindGroupLayout(0),entries:r.map(f=>({binding:f.binding,resource:{buffer:f.buffer}}))});return(f,p)=>{f.setPipeline(u),i?f.setBindGroup(0,i.get(p?.buffer??s),[p?.offset??0]):f.setBindGroup(0,d)}}function Ze(e,n){typeof n=="number"?e.dispatchWorkgroups(Math.ceil(n/rn)):e.dispatchWorkgroupsIndirect(n,Le)}function Fn(e=Me()){return e?ct:an}function ut(){return Me()?ct*Xe:Math.min(an*Xe,4*kt().cacheBytes)}function mr(e){const n=ut(),a={},r=Math.min(e.maxBufferSize,Math.max(ln(),n));r>En.maxBufferSize&&(a.maxBufferSize=r);const s=Math.min(e.maxStorageBufferBindingSize,n);return s>En.maxStorageBufferBindingSize&&(a.maxStorageBufferBindingSize=s),!Me()&&typeof e.maxStorageBuffersPerShaderStage=="number"&&e.maxStorageBuffersPerShaderStage>=10&&e.maxStorageBuffersPerShaderStage>pr&&(a.maxStorageBuffersPerShaderStage=Math.min(e.maxStorageBuffersPerShaderStage,12)),Object.keys(a).length>0?{requiredLimits:a}:{}}function hr(e,n,a,r=lr,s,l){if(!Number.isInteger(n)||n<1||!a.length)throw new Error("Training requires a sparse point cloud and registered photos.");let t=0,o=0,u=0;for(const{width:I,height:A,rgba:J}of a){if(Math.ceil(I/2)*Math.ceil(A/2)>=511.5*2048)throw new Error("Training photos exceed the gradient range. Downsample them without cropping.");t=Math.max(t,Math.ceil(I/16)*Math.ceil(A/16)),o=Math.max(o,J.byteLength),u+=I*A}const i=rt(s?{...s,steps:r}:{steps:r}),d=Je(r,i),f=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize);if(t*64*96>f)throw new Error("Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.");const p=Math.min(r,d.densifyTo)<d.densifyFrom+d.densifyEvery?n:n+2*u,c=i.maxGaussians>0?Math.min(an,i.maxGaussians):an,g=Math.min(ut(),f),h=Math.min(p,c,Math.floor(g/Xe));if(n>h)throw new Error(`This GPU can train at most ${h} Gaussians. Reduce the initial point cloud.`);const v=(e.limits?.maxStorageBuffersPerShaderStage??8)>=10&&h*ze<=f,S=i.batchViews??0;let k=1;v&&(S===0?k=1:S>1&&a.length>=S&&(k=S));const C=[];function m(I){const A=e.createBuffer(I);return C.push(A),A}const B=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,R=(I,A)=>m({label:I,size:A,usage:B}),D=i.shDegree===0?ze:h*ze,b=l??e.adapterInfo,w=typeof b?.subgroupMinSize=="number"?b.subgroupMinSize:0,L=typeof b?.subgroupMaxSize=="number"?b.subgroupMaxSize:0,M=Math.ceil(h/rn)*rn,E=a.length>1&&r*k>a.length;return{device:e,capacity:h,maxTiles:t,shDegree:i.shDegree,ssimWeight:d.ssimWeight,batchViews:k,photoBytes:o,createBuffer:m,subgroupMinSize:w,subgroupMaxSize:L,destroyScratch(){for(const I of C)I.destroy();C.length=0},frame:m({label:"Training frame",size:Ie,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),params:e.createBuffer({label:"Training Gaussians",size:h*Ce,usage:B}),bands:e.createBuffer({label:i.shDegree===0?"Training SH (unused)":"Training SH2",size:D,usage:B}),projected:R("Projected Gaussians",h*48),gradients:R("Screen gradients",h*ur),target:R(E?"Training target (unused)":"Training target",E?64:o),stats:m({label:"Training statistics and live dispatch",size:Le+cr,usage:B|GPUBufferUsage.INDIRECT}),activeIds:m({label:"Active projected Gaussian indices",size:M*4,usage:GPUBufferUsage.STORAGE}),activeDispatch:m({label:"Active projected Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST})}}function vr(e){const n=Uint32Array.from({length:e},(r,s)=>s);let a=42;return r=>{const s=(r-1)%e;if(s===0)for(let l=e-1;l>0;l--){a=Math.imul(a,1664525)+1013904223>>>0;const t=Math.floor(a*(l+1)/4294967296),o=n[l];n[l]=n[t],n[t]=o}return n[s]}}function nn(e,n){return Math.ceil(e/n)*n}function yr({device:e,target:n,photoBytes:a,createBuffer:r,batchViews:s},l,t){const o=ln(),u=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize),i=Math.max(256,e.limits.minStorageBufferOffsetAlignment);let d=t>l.length?l.length:0,f=0;for(let C=0;C<d;C++)f+=nn(l[C].rgba.byteLength,i);const p=!d||f>o,c=nn(a,i),g=Me()?dr:gr,h=Math.max(1,Math.floor((p?Math.min(t*s,fr,Math.max(1,Math.floor(o/c))):Math.min(t*s,g))/s)),y=p?h*s:0;for(;d&&f+y*c>o;)f-=nn(l[--d].rgba.byteLength,i);const v=d+y,S=new Array(v),k=new Uint32Array(v);if(v===1&&n.size>=a)S[0]=n;else{let C=0;for(;C<v;){let m=C,B=0;for(;m<v;){const w=m<d?l[m].rgba.byteLength:a,L=nn(B,i);if(L+Math.max(w,a)>u)break;k[m++]=L,B=L+w}const R=m-1<d?l[m-1].rgba.byteLength:a,D=k[m-1]+Math.max(R,a),b=r({label:"Training photos",size:D,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});S.fill(b,C,m),C=m}}return{cached:d,maxBatchSteps:h,pages:S,offsets:k}}function pn(e){let n=e>>>0;return n=(n^61^n>>>16)>>>0,n=Math.imul(n,9)>>>0,n=(n^n>>>4)>>>0,n=Math.imul(n,668265261)>>>0,n=(n^n>>>15)>>>0,n}function br(e,{views:n,extent:a,seeds:r},s,l=!1,t=Je(s),o){const{device:u,target:i}=e,d=Math.floor(r.length/6),f=n.length>1,p=f?un(n):[0,0,0],c=f&&s>=200,g=n.reduce((z,N)=>z+N.width*N.height,0)/Math.max(1,n.length),h=Math.min(s>=5e3?4.8:3.4,.35+.34*Math.sqrt(n.length)),y=Math.min(e.capacity,Math.max(d,d+Math.round(g*h))),v=vr(n.length),{cached:S,maxBatchSteps:k,pages:C,offsets:m}=yr(e,n,s),B=Math.max(256,u.limits.minUniformBufferOffsetAlignment),R=l?new Uint8Array(0):void 0,D=e.batchViews,b=new ArrayBuffer(B*k*D),w=new Float32Array(b),L=new Uint32Array(b),M=GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,E=e.createBuffer({label:"Frame batch",size:b.byteLength,usage:M});let I=-1,A={buffer:i,offset:0};function J(z,N,X,ee,ne=!1){return K(z,N,X,(X-1)*D+1,1,ee,ne)}function V(z,N,X,ee,ne,x){return K(z,N,X,(X-1)*ne+ee+1,1/ne,x,!0)}function K(z,N,X,ee,ne,x,W){if(!W&&i.size<e.photoBytes)throw new Error("Non-batched beginStep requires a full-size target buffer.");const F=v(ee),H=n[F],{width:j,height:_,camera:O,rgba:P}=H,T=F<S;if(F!==I||!W||!T){const ae=T?F:S+N,ce=C[ae],oe=m[ae];(!T||F!==I&&ee<=n.length)&&(u.queue.writeBuffer(ce,oe,P.buffer,P.byteOffset,P.byteLength),R&&T&&(H.rgba=R)),!W&&ce!==i&&(!T||F!==I)&&z.copyBufferToBuffer(ce,oe,i,0,j*_*4),A={buffer:ce,offset:oe},I=F}const Q=N*B,U=Q/4;w.set(O,U),L[U+16]=j,L[U+17]=_,L[U+18]=e.capacity,L[U+19]=X,L[U+20]=s,L[U+21]=Math.floor((ee-1)/n.length)+F&3,w[U+22]=a,L[U+24]=t.densifyFrom,L[U+25]=t.densifyTo,L[U+26]=t.resetEvery,L[U+27]=t.structureEvery,L[U+28]=t.blendPruneFrom,L[U+29]=t.sh1Start,L[U+30]=t.sh2Start,L[U+31]=t.shDegree,w[U+32]=t.effectiveLrScale,w[U+33]=t.densifyGradThreshold,w[U+34]=t.ssimWeight;let Z=0;if(e.capacity>4096&&t.densifyTo>t.densifyFrom&&X>t.densifyFrom&&X<=t.densifyTo){const ae=Math.max(1,Math.floor((t.densifyTo-t.densifyFrom)/t.densifyEvery)),oe=Math.min(ae,Math.max(1,Math.ceil((X-t.densifyFrom)/t.densifyEvery)))/ae,re=1-(1-oe)*(1-oe),he=.5*oe+.5*re;Z=Math.min(e.capacity,Math.max(d,Math.round(d+(y-d)*he)))}L[U+35]=Z,w[U+36]=p[0],w[U+37]=p[1],w[U+38]=p[2],w[U+39]=f?1:0,c&&X<=Math.max(t.densifyTo,Math.floor(s*.8))?(w[U+40]=pn(X*3+1)/4294967296,w[U+41]=pn(X*3+2)/4294967296,w[U+42]=pn(X*3+3)/4294967296):(w[U+40]=0,w[U+41]=0,w[U+42]=0),w[U+43]=ne;const Y=typeof x=="number";if(Y?(L[U+23]=x,W||z.copyBufferToBuffer(E,Q,e.frame,0,Ie)):(z.copyBufferToBuffer(E,Q,e.frame,0,qe),z.copyBufferToBuffer(E,Q+qe+4,e.frame,qe+4,Ie-qe-4)),!W)return z.clearBuffer(e.stats,0,8),H;const te=Y?{buffer:E,offset:Q}:{buffer:e.frame,offset:0};return{...H,frame:te,photo:A}}function q(z){u.queue.writeBuffer(E,0,b,0,z*B)}function G(z,N){q(N),u.queue.submit([z])}function $(z,N){G(z.finish(),N)}return{beginStep:J,beginMicroStep:V,submit:$,submitCommands:G,flushUniforms:q,maxBatchSteps:k}}const wr=24,xr=120,Sr=200,kr=60;function _r(e,n=!1,a=!1){const r=n||a?wr:xr,s=a?kr:Sr;let l=1,t=0,o=0;return(u,i,d)=>{const f=i+o,p=d!==void 0&&d>0&&d<=f+1,c=p?d/u:Math.max(1,f)/(u+t);t=u,o=i;const g=Math.round((p?r:s)/c),h=Math.max(1,Math.floor(l/2));return l=Math.min(e,l*(p&&!a?4:2),Math.max(h,g)),l}}function Ar(e){if(!e.features.has("timestamp-query"))return;const n=2*BigUint64Array.BYTES_PER_ELEMENT,a=e.createQuerySet({type:"timestamp",count:2}),r=e.createBuffer({label:"Training timestamps",size:n,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});return{bytes:n,begin:{timestampWrites:{querySet:a,beginningOfPassWriteIndex:0}},end:{timestampWrites:{querySet:a,endOfPassWriteIndex:1}},resolve(s,l){s.resolveQuerySet(a,0,2,r,0),s.copyBufferToBuffer(r,0,l,Le,n)},elapsedMs(s){const l=new BigUint64Array(s,Le,2);if(l[0]!==0n)return Number(l[1]-l[0])/1e6},destroy(){r.destroy(),a.destroy()}}}const Br=`// Rows of the world-to-camera rotation; the three w lanes hold the world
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
    // Compare distinct valid local minima, then fit a subpixel parabola.
    if (d >= 2u && older < 10.0 && previous < 10.0 && cost < 10.0
      && previous <= older && previous < cost) {
      if (d > 3u && previous < best) {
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
  let z = (sqrt(max(0.0, b * b - a * c)) - b) / max(a, 1e-8);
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
`,Pr=28,zr=16,Rr=256e3,Ir=12e4,_e=3,xn=20,pe=["anchor","partner","witness"],Ne=pe.length*xn+8,Hn="colmap-gaussian-stereo",Mr=`
@group(0) @binding(0) var lumaSrc: texture_2d<f32>;
@vertex fn convertLumaVS(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4f {
  let x = f32((idx << 1u) & 2u);
  let y = f32(idx & 2u);
  return vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}
@fragment fn convertLumaFS(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(lumaSrc, vec2i(pos.xy), 0).rgb;
  return vec4f(dot(c, vec3f(0.299, 0.587, 0.114)), 0.0, 0.0, 1.0);
}`;function Cr(e,n,a){const r=new Map,s=new Uint32Array(e.length*pe.length);let l=0,t=0;for(let f=e.length-1;f>=0;f--)for(let p=0;p<pe.length;p++){const{view:c}=e[f][pe[p]];l=Math.max(l,c.width),t=Math.max(t,c.height);const g=f*pe.length+p;s[g]=r.get(c)??s.length,r.set(c,g)}const o=l*t*6,u=Math.min(a,Math.floor(n/o));if(u<pe.length)throw new Error("Stereo photos exceed the GPU cache budget. Downsample them without cropping.");const i=[],d=[];for(let f=0;f<s.length;f+=pe.length){const p=f+pe.length;for(let c=f;c<p;c++){let g=i.indexOf(c);const h=g<0;if(h){const y=Math.max(...i);g=i.length<u&&y<s.length?i.length:i.indexOf(y)}i[g]=-1,d.push({layer:g,upload:h})}for(let c=f;c<p;c++)i[d[c].layer]=s[c]}return{width:l,height:t,layerBytes:o,layers:i.length,uniquePhotos:r.size,uses:d}}function Sn(e,n,a){const r=e.camera,s=n.camera,l=e.center[0]-n.center[0],t=e.center[1]-n.center[1],o=e.center[2]-n.center[2];return(l*l+t*t+o*o)/(a*a)+(r[8]-s[8])**2+(r[9]-s[9])**2+(r[10]-s[10])**2}function qn(e,n,a,r){let s,l=1/0,t=!1,o=!1;const u=n.camera;for(const i of e){const d=i.camera,f=u[8]*d[8]+u[9]*d[9]+u[10]*d[10];if(f<.5||Sn(n,i,a)<1e-8||r&&Sn(r,i,a)<1e-8)continue;const p=(i.center[0]-n.center[0])/a,c=(i.center[1]-n.center[1])/a,g=(i.center[2]-n.center[2])/a,h=Math.max(Math.abs(u[0]*p+u[1]*c+u[2]*g),Math.abs(u[4]*p+u[5]*c+u[6]*g)),y=h>.01&&h>Math.abs(u[8]*p+u[9]*c+u[10]*g),v=f>=.78,S=y&&v?2:y?1:0,k=t&&o?2:t?1:0,C=Math.abs(h-.06)+2*(1-f);(S===k?C<l:S>k)&&(s=i,l=C,t=y,o=v)}return s&&{pose:s,transverse:t,stereoAlign:o}}function ft(e,n){const a=[];if(e.length<pe.length)return a;for(const o of e){const u=qn(e,o,n);if(!u)continue;const i=qn(e,o,n,u.pose);if(!i)continue;const d=u.transverse&&i.transverse&&u.stereoAlign&&i.stereoAlign?20*n:0;a.push({anchor:o,partner:u.pose,witness:i.pose,maxDepth:d})}const r=Me()?zr:Pr;if(a.length<=r)return a;const s=[],l=new Float64Array(a.length).fill(1/0);let t=0;for(;s.length<r;){const o=a[t];s.push(o);let u=0;for(let i=0;i<a.length;i++)l[i]=Math.min(l[i],Sn(o.anchor,a[i].anchor,n)),l[i]>u&&(u=l[i],t=i);if(u<1e-8)break}return s}function Er({poses:e,seeds:n,extent:a}){let r=0,s=0,l=0;for(const{center:i}of e)r+=i[0],s+=i[1],l+=i[2];r/=e.length,s/=e.length,l/=e.length;const t=new Float32Array(Math.min(4096,n.length/6));for(let i=0;i<t.length;i++){const d=6*Oe(i,n.length/6,t.length);t[i]=Math.hypot(n[d]-r,n[d+1]-s,n[d+2]-l)}t.sort();const o=t[t.length>>1],u=t[Math.floor(.99*t.length)];return[r,s,l,Math.max(4*a,Math.min(1.25*u,Math.max(10*a,2*o)))]}function jn(e,n){let a=0,r=0,s=n?0:e;return()=>a++!==s?!1:(s=++r<n?Oe(r,e,n):e,!0)}async function Lr(e,n,a,r,s,l,t){if(t<=0)return{seeds:e};let o=0,u=0;for(let m=0;m<a.length;m++)a[m]>0?o++:a[m]<0&&u++;const i=Math.min(o,Math.max(Math.floor(t*.55),t-u)),d=Math.min(u,t-i);if(!i&&!d)return{seeds:e};const f=jn(o,i),p=jn(u,d),c=new Float32Array(e.length+6*(i+d));c.set(e);const g=new Float32Array(i+d),h=.45*r,y=16*r,v=d?Math.min(8,Math.max(2.5,1.8*Math.sqrt(u/d))):0;let S=0,k=e.length,C=0;for(let m=0;m<n.length;m++){m&&m%8===0&&(await $e(),l.throwIfAborted());const{anchor:{view:B,center:R},columns:D,rows:b}=n[m],{camera:w,width:L,rgba:M}=B,E=Math.sqrt(w[12]*w[13]);for(let I=_e;I<=b*_e;I+=_e){const A=(I+.5-w[15])/w[13];for(let J=_e;J<=D*_e;J+=_e){const V=a[S++];if(!V||!(V>0?f():p()))continue;const K=(J+.5-w[14])/w[12],q=Math.abs(V),G=(I*L+J)*4;for(let N=0;N<3;N++)c[k+N]=R[N]+q*(w[N]*K+w[4+N]*A+w[8+N]),c[k+3+N]=M[G+N]/255;const $=Math.hypot(c[k]-s[0],c[k+1]-s[1],c[k+2]-s[2]),z=Math.min(y,Math.max(h,.12*$));g[C++]=Math.min(z,Math.max(r*1e-6,(V>0?1.5:v)*q/E)),k+=6}}}return{seeds:c,stereoRadii:g}}function dt(e){return e.width>_e*2&&e.height>_e*2}function Or(e,n,a){if(e.length<=pe.length||!n.length||a!==void 0&&a<=0)return;const r=[];for(let o=0;o<e.length;o++){const u=_t(e[o]);if(!u)return;r.push({index:o,camera:u,center:cn(u)})}const s=ot(n,r);if(s===void 0)return;const l=ft(r,s);if(!l.length||l.length===e.length)return;const t=new Set;for(const o of l)for(const u of pe)t.add(o[u].index);if(t.size!==e.length)return{indices:[...t].sort((o,u)=>o-u),extent:s,run(o,u,i){return pt(o,{seeds:n,extent:s,poses:r,selected:l},u,i,a)}}}async function Tr(e,n,a,r){a.throwIfAborted();const{views:s,seeds:l,extent:t}=n;if(r!==void 0&&r<=0)return{seeds:l};const o=[];if(s.length>=pe.length&&l.length)for(let i=0;i<s.length;i++){if(!dt(s[i]))continue;const{camera:d}=s[i];o.push({index:i,camera:d,center:cn(d)})}const u=ft(o,t);return pt(e,{seeds:l,extent:t,poses:o,selected:u},i=>s[i],a,r)}function Gr(e,n){let a=0,r=0,s;return{get fences(){return r},async pace(l,t,o){if(a+l>n){t(),s&&(await Se(s,o),o.throwIfAborted());const u=e.onSubmittedWorkDone();u.catch(()=>{}),s=u,a=0,r++}a+=l}}}async function pt(e,n,a,r,s){r.throwIfAborted(),performance.clearMeasures(Hn);const{seeds:l,selected:t}=n,o=Me(),u=Math.max(0,Math.min(o?Ir:Rr,s??1/0));if(!t.length||u<=0)return{seeds:l};const i=performance.now(),d=({index:b,center:w})=>({view:a(b),center:w}),f=t.map(({anchor:b,partner:w,witness:L,maxDepth:M})=>{const E=d(b),I=Math.floor((E.view.width-_e-1)/_e),A=Math.floor((E.view.height-_e-1)/_e);return{anchor:E,partner:d(w),witness:d(L),columns:I,rows:A,maxDepth:M}}),p=ln(),c=Cr(f,p,e.limits.maxTextureArrayLayers);let g=0,h=0;for(const{columns:b,rows:w}of f)g=Math.max(g,b*w),h+=b*w;const{STORAGE:y,COPY_DST:v,COPY_SRC:S,MAP_READ:k,UNIFORM:C}=GPUBufferUsage,m=e.createBuffer({label:"Stereo readback",size:h*4,usage:k|v}),B=[];function R(){for(const b of B)b.destroy();B.length=0}function D(b,w,L){const M=e.createBuffer({label:b,size:w,usage:L});return B.push(M),M}try{const b=e.createTexture({label:"Stereo photos",format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:[c.width,c.height,c.layers]});B.push(b);const w=e.createTexture({label:"Stereo luma",format:"r16float",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT,size:[c.width,c.height,c.layers]});B.push(w);const L=Ne*4,M=e.limits.minUniformBufferOffsetAlignment||256,E=Math.ceil(L/M)*M,I=D("Stereo cameras",f.length*E,C|v),A=D("Stereo sparse points",l.byteLength,y|v),J=D("Sparse coverage",g*4,y|v),V=D("Stereo depth and disparity",g*8,y|v),K=D("Stereo depth samples",h*4,y|S),q=D("Stereo forward candidates",g*20,y),G=D("Stereo candidate count",4,y|v),$=D("Stereo backward indirect",12,y|GPUBufferUsage.INDIRECT),z=[{buffer:I,size:L},b.createView({dimension:"2d-array"}),e.createSampler({magFilter:"linear",minFilter:"linear"}),{buffer:A},{buffer:J},{buffer:V},{buffer:K},w.createView({dimension:"2d-array"}),{buffer:q},{buffer:G},{buffer:$},{buffer:G},{buffer:q}],N=e.createShaderModule({label:"Calibrated stereo",code:`const STRIDE = ${_e}u;
${Br}`}),X=e.createShaderModule({label:"Stereo luma convert",code:Mr}),ee=e.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{viewDimension:"2d"}}]}),ne=e.createRenderPipelineAsync({label:"convertLuma",layout:e.createPipelineLayout({bindGroupLayouts:[ee]}),vertex:{module:X,entryPoint:"convertLumaVS"},fragment:{module:X,entryPoint:"convertLumaFS",targets:[{format:"r16float"}]},primitive:{topology:"triangle-list"}}),x=Array.from({length:c.layers},(de,me)=>e.createBindGroup({layout:ee,entries:[{binding:0,resource:b.createView({dimension:"2d",baseArrayLayer:me,arrayLayerCount:1})}]})),W=Array.from({length:c.layers},(de,me)=>w.createView({dimension:"2d",baseArrayLayer:me,arrayLayerCount:1}));async function F(de,...me){const ye=GPUShaderStage.COMPUTE,Be=me.includes(0),Ge=e.createBindGroupLayout({entries:me.map(ie=>ie===0?{binding:ie,visibility:ye,buffer:{type:"uniform",hasDynamicOffset:!0}}:ie===1||ie===7?{binding:ie,visibility:ye,texture:{viewDimension:"2d-array"}}:ie===2?{binding:ie,visibility:ye,sampler:{type:"filtering"}}:{binding:ie,visibility:ye,buffer:{type:ie===3||ie===11||ie===12?"read-only-storage":"storage"}})}),be=await e.createComputePipelineAsync({label:de,layout:e.createPipelineLayout({bindGroupLayouts:[Ge]}),compute:{module:N,entryPoint:de}});r.throwIfAborted();const fe=e.createBindGroup({layout:Ge,entries:me.map(ie=>({binding:ie,resource:z[ie]}))});return{dispatch(ie,ve,se,Pe=1){ie.setPipeline(be),Be?ie.setBindGroup(0,fe,[ve]):ie.setBindGroup(0,fe),ie.dispatchWorkgroups(se,Pe)},dispatchIndirect(ie,ve,se){ie.setPipeline(be),Be?ie.setBindGroup(0,fe,[ve]):ie.setBindGroup(0,fe),ie.dispatchWorkgroupsIndirect(se,0)}}}const[H,j,_,O,P,T]=await Se(Promise.all([ne,F("projectSparse",0,3,4),F("matchForward",0,1,2,5,7,8,9),F("prepareBackward",10,11),F("matchBackward",0,2,5,7,11,12),F("selectDepth",0,1,2,4,5,6)]),r);r.throwIfAborted();const Q=new ArrayBuffer(f.length*E),U=Er(n),Z=e.queue;Z.writeBuffer(A,0,l.buffer,l.byteOffset,l.byteLength);let Y=0;for(let de=0;de<f.length;de++){const me=f[de],{columns:ye,rows:Be,maxDepth:Ge}=me,be=de*E,fe=new Float32Array(Q,be,Ne),ie=new Uint32Array(Q,be,Ne);fe.set(U,pe.length*xn);for(let ve=0;ve<pe.length;ve++){const{layer:se}=c.uses[de*pe.length+ve],{center:Pe,view:{width:We,height:Ee,camera:Ae}}=me[pe[ve]],Ue=ve*xn;fe.set(Ae,Ue);for(let De=0;De<3;De++)fe[Ue+4*De+3]=Pe[De];fe[Ue+16]=We,fe[Ue+17]=Ee,ie[Ue+18]=se}ie[Ne-4]=ye,ie[Ne-3]=Be,ie[Ne-2]=Y,fe[Ne-1]=Ge,Y+=ye*Be}Z.writeBuffer(I,0,Q);const te=Math.min(p,4*pe.length*c.width*c.height*4),ae=Gr(Z,te);let ce=0,oe=0,re,he=0;const ke=new Set,ue=[],ge=(de=!1)=>{re&&(de&&re.copyBufferToBuffer(K,0,m,0,K.size),Z.submit([re.finish()]),re=void 0,he=0,ke.clear())};for(let de=0;de<f.length;de++){r.throwIfAborted();const me=f[de],{columns:ye,rows:Be,maxDepth:Ge}=me,be=de*E;let fe=o&&he>=2;if(!fe)for(let se=0;se<pe.length;se++){const{layer:Pe,upload:We}=c.uses[de*pe.length+se];if(We&&ke.has(Pe)){fe=!0;break}}fe&&ge();for(let se=0;se<pe.length;se++){const{layer:Pe,upload:We}=c.uses[de*pe.length+se],{view:{width:Ee,height:Ae,rgba:Ue}}=me[pe[se]];if(!We)continue;const De=Ee*Ae*4;await ae.pace(De,ge,r),Z.writeTexture({texture:b,origin:[0,0,Pe]},Ue.buffer,{offset:Ue.byteOffset,bytesPerRow:Ee*4},[Ee,Ae]),ue.push({layer:Pe,width:Ee,height:Ae}),ce+=De,oe++}re??=e.createCommandEncoder({label:"Stereo batch"});for(let se=0;se<pe.length;se++)ke.add(c.uses[de*pe.length+se].layer);if(ue.length){for(let se=0;se<ue.length;se++){const{layer:Pe,width:We,height:Ee}=ue[se],Ae=re.beginRenderPass({label:"Convert stereo luma",colorAttachments:[{view:W[Pe],loadOp:"clear",clearValue:{r:0,g:0,b:0,a:0},storeOp:"store"}]});Ae.setPipeline(H),Ae.setBindGroup(0,x[Pe]),Ae.setViewport(0,0,We,Ee,0,1),Ae.setScissorRect(0,0,We,Ee),Ae.draw(3),Ae.end()}ue.length=0}re.clearBuffer(J,0,ye*Be*4);const ie=Math.ceil(ye/8),ve=Math.ceil(Be/8);if(Ge===0){re.clearBuffer(V,0,ye*Be*8);const se=re.beginComputePass();j.dispatch(se,be,Math.ceil(l.length/768)),T.dispatch(se,be,ie,ve),se.end()}else{re.clearBuffer(G,0,4);const se=re.beginComputePass();j.dispatch(se,be,Math.ceil(l.length/768)),_.dispatch(se,be,ie,ve),O.dispatch(se,be,1),P.dispatchIndirect(se,be,$),T.dispatch(se,be,ie,ve),se.end()}he++}ge(!0),await Se(m.mapAsync(GPUMapMode.READ),r),r.throwIfAborted(),R();const le=await Lr(l,f,new Float32Array(m.getMappedRange()),n.extent,U,r,u);return r.throwIfAborted(),performance.measure(Hn,{start:i,detail:{triplets:f.length,uniquePhotos:c.uniquePhotos,uploads:oe,uploadedBytes:ce,fences:ae.fences,layers:c.layers,textureBytes:c.layers*c.layerBytes}}),le}finally{m.destroy(),R()}}const Vn="colmap-gaussian-photos",kn="Load the registered photos with the reconstruction or provide an image mapping.";async function Wr(e,n,a){async function r(t){let o=0,u=0;for(const i of e.images.values())n.isImageKnownMissing(i.name)||t(i,u++),++o%8192===0&&(await $e(),a.throwIfAborted());return u}const s=[],l=await r((t,o)=>{o<en&&s.push(t)});if(!l)throw new Error(kn);if(l>en){let t=0,o=0;await r((u,i)=>{i===o&&(s[t++]=u,t<en&&(o=Oe(t,l,en)))})}return s}class _n extends Error{}function Yn(e,n,a,r){return Zt(e,n,a,{onMessage:(s,l,t)=>{"error"in s?t(s.fallbackMainThread?new _n(s.error):new Error(s.error)):l(s)},onMessageError:(s,l)=>l(new Error("Unable to receive the decoded photo.")),onError:(s,l)=>l(new Error(s.message||"Unable to start the photo decoder worker."))},r)}async function Xn(e,n,a,r,s,l,t,o){const u=await It(e);o.throwIfAborted();const{size:i,orientation:d,canScaleJpeg:f}=u;if(!i)throw new Error("Unreadable photo header. Use JPEG, PNG or WebP photos.");if(i.width*i.height>64e6)throw new Error("Photo exceeds 64 megapixels. Downsample it without cropping.");if(d!==1)throw new Error("Normalize the EXIF orientation and match the calibrated pixel coordinates before training.");const p=`${n.cameraId}:${i.width}x${i.height}`;let c=t.get(p);c||(c=yn(n,i,s,l),t.set(p,c));const g=bn({qvec:a,tvec:r},c),h=Mt(c.width,c.height,"training photo decode");try{const y=h.getContext("2d",{alpha:!1,willReadFrequently:!0})??h.getContext("2d",{willReadFrequently:!0});if(!y)throw new Error("Could not initialize 2D canvas context for training.");const v=await Ct(e);o.throwIfAborted();const S=v?await Et(e,{imageOrientation:"none"}):await Lt(e,i,c,f);let k;try{y.fillStyle="#000",y.fillRect(0,0,c.width,c.height),v&&(y.imageSmoothingEnabled=!0,y.imageSmoothingQuality="high"),y.drawImage(S,0,0,c.width,c.height),k=y.getImageData(0,0,c.width,c.height).data}finally{S.close()}const C=it(c,k);return await $e(),{width:c.width,height:c.height,camera:g,rgba:C}}finally{Ot(h)}}function Ur(e,n){const a=n.slice();let r=0;for(let s=0;s<e;s++)s===n[r]?r++:a.push(s);return a}async function Dr(e,n,a,r=at.maxImageSize,s,l=0){const t=fn.getState(),{wasmReconstruction:o,loadedFiles:u,sceneVfs:i,mediaLayer:d}=t,f=Ln(),p=At(),c=new AbortController,g=Ke([n,c.signal]);function h(){const S=fn.getState(),k=Ln();(S.reconstruction!==e||S.wasmReconstruction!==o||S.mediaLayer!==f.mediaLayer||!zt(f,k)||Rt(o)&&o.reconstruction!==e)&&c.abort(new DOMException("Training cancelled or reconstruction changed.","AbortError"))}function y(){h(),g.throwIfAborted()}const v=fn.subscribe(h);try{let S=function(){ne?.abort(),W=void 0},k=function(){T?.resolve(),T=void 0},C=function(){const Z=K&&O<R.length,Y=_;for(;_<O;){const te=Z?_:K?.[_]??_;if(!q[te])break;_++,!Z&&(X(_),y(),_===V?.indices.length&&!ne.signal.aborted&&(x=F()))}if(_===O&&O<R.length)throw P;(_!==Y||Z)&&k()};if(y(),jt(),!e.images.size)throw new Error("Training needs registered camera poses. Load a COLMAP reconstruction.");if(!p.hasImages())throw new Error(kn);p.hasMasks?.()&&Bt.getState().addNotification("warning","Active photo masks detected, but 3DGS training does not mask the loss yet. Masked regions will be trained as part of the scene."),a({stage:"Reading sparse points",completed:0,total:1});const m=await ir(e,o,g);performance.clearMeasures(Vn);const B=performance.now(),R=await Wr(e,p,g),D=Math.min(Vt,Math.floor(ln()/(4*R.length))),w=(u?.cameraImport??u?.nativeMedia)?.source.kind??p.getSourceType(),L=!u?.videoFrames&&(w==="local"||w===null&&!!i),M=R.every(Z=>{if(!Un(d,Z.name))return!1;const Y=e.cameras.get(Z.cameraId);if(!Y||Y.width<=0||Y.height<=0)return!1;try{const te=On({width:Y.width,height:Y.height},D,r);return!Tn(Y,te.width,te.height)}catch{return!1}}),E=Me()?1:M?Math.min(4,R.length):L?await Se(Pt(R,e.cameras,D,r),g):Math.min(4,R.length);y();const I=Math.floor(m.length/6),A=l>0?Math.min(Fn(),l):Fn(),J=Math.max(0,Math.floor(A*.7)-I),V=s&&E>1?Or(R,m,J):void 0,K=V&&Ur(R.length,V.indices),q=new Array(R.length),G=[];let $=typeof Worker>"u";const z=new Map,N=R.length===e.images.size?"Preparing photos":`Preparing ${R.length} of ${e.images.size} photos`,X=Z=>a({stage:N,completed:Z,total:R.length,splats:I});async function ee(Z,Y){y();const{name:te,cameraId:ae,qvec:ce,tvec:oe}=R[Z],re=e.cameras.get(ae);if(!re)throw new Error(`Registered photo “${te}” refers to missing camera ${ae}. Check the reconstruction.`);if(re.width>0&&re.height>0&&Un(d,te)){let ue=!1;try{const ge=On({width:re.width,height:re.height},D,r),le=Yt(d,te,ge.width,ge.height,D,r,re.width,re.height);if(le){if(Tn(re,ge.width,ge.height)){const ye=`${ae}:${le.width}x${le.height}`,Be=async()=>{let fe=z.get(ye);fe||(fe=yn(re,{width:le.width,height:le.height},D,r),z.set(ye,fe));const ie=new Uint8ClampedArray(le.rgba.buffer,le.rgba.byteOffset,le.rgba.byteLength),ve=it(fe,ie);return await $e(),{width:fe.width,height:fe.height,camera:bn(R[Z],fe),rgba:ve}};if($)return await Be();const Ge=G[Y]??=new Worker(new URL("/v0.28.0/assets/trainingPhoto.worker-DVnvXD0j.js",import.meta.url),{type:"module",name:"training-photos"}),be=Ke([g,Gn(9e4)]);ue=!0;try{return await Yn(Ge,{mode:"rectify",camera:re,qvec:ce,tvec:oe,sourceWidth:le.width,sourceHeight:le.height,maxPixels:D,maxImageSize:r,rgba:le.rgba},be,[le.rgba.buffer])}catch(fe){throw fe instanceof _n&&($=!0,G[Y]?.terminate(),G[Y]=void 0),fe}}const de=`${ae}:${le.width}x${le.height}`;let me=z.get(de);return me||(me=yn(re,{width:le.width,height:le.height},D,r,!0),z.set(de,me)),{width:me.width,height:me.height,camera:bn(R[Z],me),rgba:le.rgba}}}catch{y(),ue&&(G[Y]?.terminate(),G[Y]=void 0)}}const he=Ke([g,Gn(9e4)]);let ke;try{const ue=await Se(p.getOriginalImage(te,{priority:"metric",signal:he,maxBytes:Wn,onError:le=>{ke=le.message}}),he);if(y(),he.throwIfAborted(),!ue)throw new Error(ke??kn);if(ue.size>Wn)throw new Error("Photo exceeds 64 MiB. Downsample it without cropping.");if($)return await Xn(ue,re,ce,oe,D,r,z,he);const ge=G[Y]??=new Worker(new URL("/v0.28.0/assets/trainingPhoto.worker-DVnvXD0j.js",import.meta.url),{type:"module",name:"training-photos"});try{return await Yn(ge,{file:ue,camera:re,qvec:ce,tvec:oe,maxPixels:D,maxImageSize:r},he)}catch(le){if(le instanceof _n)return $=!0,G[Y]?.terminate(),G[Y]=void 0,await Xn(ue,re,ce,oe,D,r,z,he);throw le}}catch(ue){y();const ge=he.aborted?"Reading the photo timed out. Check the photo source.":ue instanceof Error?ue.message:String(ue);throw new Error(`Cannot prepare registered photo “${te}”. ${ge}`,{cause:ue})}}const ne=V&&new AbortController;let x,W;async function F(){const Z=Ke([g,ne.signal]);try{const Y=await Se(s,Z);Z.throwIfAborted();const te=await V.run(Y,ae=>q[ae],Z);Z.aborted||(W=te)}catch(Y){Z.aborted||c.abort(Y)}}const H=E===1?1:2*E;let j=0,_=0,O=R.length,P,T;async function Q(Z){for(;j<R.length;){const Y=K?.[j]??j;if(Y>=O)return;if((O<R.length?Y:j)>=_+H){await(T??=Promise.withResolvers()).promise,y();continue}j++;try{const ae=await ee(Y,Z);q[Y]=ae,V&&!dt(ae)&&S()}catch(ae){y(),Y<O&&(V&&O===R.length&&(j=Math.max(j,V.indices.length),_=0),O=Y,P=ae),S(),G[Z]?.terminate(),G[Z]=void 0}y(),C()}}X(0);try{await Promise.all(Array.from({length:E},(te,ae)=>Q(ae))),y();let Z=0,Y=0;for(const te of q)te.width*te.height>Z*Y&&(Z=te.width,Y=te.height);performance.measure(Vn,{start:B,detail:{workers:G.length,views:q.length,width:Z,height:Y}})}finally{k();for(const Z of G)Z?.terminate()}const U={seeds:m,extent:V?.extent??sr(m,q),views:q};if(!s)return U;if(!W&&(a({stage:"Matching stereo views",completed:0,total:1,splats:m.length/6}),y(),x&&await Se(x,g),y(),!W)){const Z=await Se(s,g);y(),W=await Se(Tr(Z,U,g,J),g)}return y(),Object.assign(U,W)}finally{Xt(),v(),c.abort()}}const Nr=`struct FilterCamera {
  rowX: vec4f,
  rowY: vec4f,
  rowZ: vec4f,
  slopes: vec4f,
  invFocal: vec4f, // x = 1 / max(fx, fy)
}

override sigmaScale: f32;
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
    if (frame.step > 1u && oldW > 0.0 && newW != oldW) {
      let clampedW = select(oldW * 0.8, clamp(newW, oldW * 0.8, oldW * 1.25), newW > 0.0);
      let delta2 = oldW * oldW - clampedW * clampedW;
      let s2 = exp(2.0 * params[id.x].scale.xyz) + vec3f(delta2);
      params[id.x].scale = vec4f(0.5 * log(max(vec3f(1e-12), s2)), clampedW);
    } else {
      params[id.x].scale.w = newW;
    }
  }
}
`,Zn=20;async function Fr({device:e,frame:n,params:a,createBuffer:r},s){const l=r({label:"Training camera frusta",size:s.length*Zn*4,usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),t=new Float32Array(l.getMappedRange());for(let c=0;c<s.length;c++){const{camera:g,width:h,height:y}=s[c],v=Zn*c;for(let B=0;B<12;B++)t[v+B]=g[B];const S=g[12],k=g[13],C=g[14],m=g[15];t[v+12]=(-.15*h-C)/S,t[v+13]=(-.15*y-m)/k,t[v+14]=(1.15*h-C)/S,t[v+15]=(1.15*y-m)/k,t[v+16]=1/Math.max(S,k)}l.unmap();const o="3D Gaussian camera filter",u=[{binding:0,buffer:l,type:"read-only-storage"},{binding:1,buffer:a,type:"storage"},{binding:2,buffer:n,type:"uniform",dynamic:!0,size:Ie}],i=e.createShaderModule({label:o,code:`${Te}
${Nr}`}),d=await Cn(e,i,"smoothGaussians",u,n,{sigmaScale:Math.sqrt(.02)},o),f=(c,g,h)=>{d(c,h),Ze(c,g)},p=((c,g)=>{const h=c.beginComputePass({label:o});f(h,g),h.end()});return p.dispatchInPass=f,p}async function Hr(e,n,a,r,s=!1,l,t){if(a.throwIfAborted(),e.length<=4096*6||typeof Worker>"u")return nr(e,n,r,l,t);const o=new Worker(new URL("/v0.28.0/assets/seed.worker-BITeGkce.js",import.meta.url),{type:"module",name:"gaussian-seeds"});try{const{promise:u,resolve:i,reject:d}=Promise.withResolvers();o.onmessage=({data:p})=>i(p),o.onerror=p=>d(new Error(p.message||"Could not initialize Gaussians.")),o.onmessageerror=()=>d(new Error("Could not receive Gaussian seeds."));const f=[];return s&&(e.buffer instanceof ArrayBuffer&&e.byteOffset===0&&e.byteLength===e.buffer.byteLength&&f.push(e.buffer),r?.buffer instanceof ArrayBuffer&&r.byteOffset===0&&r.byteLength===r.buffer.byteLength&&f.push(r.buffer)),o.postMessage({seeds:e,extent:n,stereoRadii:r,sceneCenter:l,shellCount:t},f),await Se(u,a)}finally{o.terminate()}}const tn=1/$t;function je(e,n){const a=n-e;return Math.max(0,a)+.5*Math.log1p(Math.exp(-2*Math.abs(a)))}function qr(e="interleaved",n=In){const a=st(n),r=e==="planar",s=r&&n===0?Re:He,l=[];let t,o=0;function u(i,d){const f=i.length/s;if(!f||!Number.isInteger(f))throw new Error("Expected complete, non-empty Gaussian records.");const p=f*a.stride;if((!t||t.byteLength<p)&&(t=new ArrayBuffer(p)),Tt){const g=new Float32Array(t,0,p/4);return jr(i,g,f,r,n,d),o+=f,new Uint8Array(t,0,p)}const c=new DataView(t,0,p);return Vr(i,c,f,r,n,d),o+=f,c}return{append(i){l.push(new Blob([u(i)]))},encodeChunk(i,d=!1){const f=d?[1/0,1/0,1/0,-1/0,-1/0,-1/0]:void 0;return{blob:new Blob([u(i,f)]),bounds:f}},finish(i){const d=u(i);return new File([a.header(o),...l,d],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}}}function jr(e,n,a,r,s,l){const t=r?Re:He,o=r?Rn:He,u=r?a*Re:Re,f=14+((s+1)**2-1)*3;let p=1/0,c=1/0,g=1/0,h=-1/0,y=-1/0,v=-1/0,S=0;for(let k=0;k<a;k++,S+=f){const C=k*t,m=u+k*o,B=e[C],R=e[C+1],D=e[C+2];B<p&&(p=B),B>h&&(h=B),R<c&&(c=R),R>y&&(y=R),D<g&&(g=D),D>v&&(v=D),n[S]=B,n[S+1]=R,n[S+2]=D,n[S+3]=(e[C+12]-.5)*tn,n[S+4]=(e[C+13]-.5)*tn,n[S+5]=(e[C+14]-.5)*tn;let b=S+6;s===2?(n[b]=e[m],n[b+1]=e[m+3],n[b+2]=e[m+6],n[b+3]=e[m+9],n[b+4]=e[m+12],n[b+5]=e[m+15],n[b+6]=e[m+18],n[b+7]=e[m+21],n[b+8]=e[m+1],n[b+9]=e[m+4],n[b+10]=e[m+7],n[b+11]=e[m+10],n[b+12]=e[m+13],n[b+13]=e[m+16],n[b+14]=e[m+19],n[b+15]=e[m+22],n[b+16]=e[m+2],n[b+17]=e[m+5],n[b+18]=e[m+8],n[b+19]=e[m+11],n[b+20]=e[m+14],n[b+21]=e[m+17],n[b+22]=e[m+20],n[b+23]=e[m+23],b+=24):s===1&&(n[b]=e[m],n[b+1]=e[m+3],n[b+2]=e[m+6],n[b+3]=e[m+1],n[b+4]=e[m+4],n[b+5]=e[m+7],n[b+6]=e[m+2],n[b+7]=e[m+5],n[b+8]=e[m+8],b+=9);const w=e[C+3],L=e[C+7],M=e[C+4],E=e[C+5],I=e[C+6];if(L===0)n[b]=w,n[b+1]=M,n[b+2]=E,n[b+3]=I;else{if(!Number.isFinite(L)||!Number.isFinite(w))throw new Error("Non-finite trained Gaussian attribute.");if(L<0)throw new Error("Invalid Gaussian mip filter.");const G=Math.log(L),$=je(M,G),z=je(E,G),N=je(I,G),X=Math.min(w,0)-Math.log1p(Math.exp(-Math.abs(w)))-($+z+N);n[b]=X===0?w:X-Math.log(-Math.expm1(X)),n[b+1]=M+$,n[b+2]=E+z,n[b+3]=I+N}const A=e[C+8],J=e[C+9],V=e[C+10],K=e[C+11];if(!(A||J||V||K))throw new Error("Invalid zero Gaussian quaternion.");n[b+4]=A,n[b+5]=J,n[b+6]=V,n[b+7]=K;let q=0;for(let G=0;G<f;G++)q+=n[S+G];if(!Number.isFinite(q))throw new Error("Non-finite trained Gaussian attribute.")}l&&(l[0]=p,l[1]=c,l[2]=g,l[3]=h,l[4]=y,l[5]=v)}function Vr(e,n,a,r,s,l){const t=r?Re:He,o=r?Rn:He,u=r?a*Re:Re,i=(s+1)**2-1;let d=1/0,f=1/0,p=1/0,c=-1/0,g=-1/0,h=-1/0,y=0;function v(S){if(!Number.isFinite(Math.fround(S)))throw new Error("Non-finite trained Gaussian attribute.");n.setFloat32(y,S,!0),y+=4}for(let S=0;S<a;S++){const k=S*t,C=u+S*o,m=e[k],B=e[k+1],R=e[k+2];m<d&&(d=m),m>c&&(c=m),B<f&&(f=B),B>g&&(g=B),R<p&&(p=R),R>h&&(h=R),v(m),v(B),v(R);for(let E=0;E<3;E++)v((e[k+12+E]-.5)*tn);if(i>0)for(let E=0;E<3;E++)for(let I=0;I<i;I++)v(e[C+I*3+E]);const D=e[k+3],b=e[k+7],w=e[k+4],L=e[k+5],M=e[k+6];if(b===0)v(D),v(w),v(L),v(M);else{if(!Number.isFinite(b)||!Number.isFinite(D))throw new Error("Non-finite trained Gaussian attribute.");if(b<0)throw new Error("Invalid Gaussian mip filter.");const E=Math.log(b),I=je(w,E),A=je(L,E),J=je(M,E),V=Math.min(D,0)-Math.log1p(Math.exp(-Math.abs(D)))-(I+A+J);v(V===0?D:V-Math.log(-Math.expm1(V))),v(w+I),v(L+A),v(M+J)}if(!(e[k+8]||e[k+9]||e[k+10]||e[k+11]))throw new Error("Invalid zero Gaussian quaternion.");v(e[k+8]),v(e[k+9]),v(e[k+10]),v(e[k+11])}l&&(l[0]=d,l[1]=f,l[2]=p,l[3]=c,l[4]=g,l[5]=h)}function Yr(e,n){const a=globalThis.navigator?.hardwareConcurrency,r=Number.isFinite(a)&&a>0?Math.floor(a):1;return Math.min(e,n?2:6,Math.max(1,r-1))}function Xr({device:e,params:n,bands:a},r,s,l,t=In){const o=t>0,u=o?Xe:Ce,i=e.createCommandEncoder({label:"Read Gaussian parameter planes"}),d=l*Ce;return i.copyBufferToBuffer(n,s*Ce,r,0,d),o&&i.copyBufferToBuffer(a,s*ze,r,d,l*ze),e.queue.submit([i.finish()]),r.mapAsync(GPUMapMode.READ,0,l*u)}async function Zr(e,n,a,r,s=In){a.throwIfAborted();const l=s>0;if(!Number.isInteger(n)||n<1||n*Ce>e.params.size||l&&n*ze>e.bands.size)throw new Error("Invalid Gaussian count for PLY export.");const t=Me(),o=l?Xe:Ce,u=(t?4:16)*1024*1024,i=Math.max(1,Math.floor(u/o)),d=Math.ceil(n/i),f=typeof Worker<"u",p=f?Yr(d,t):0,c=Math.min(n,i)*o,g=d>1?2:1,h=Array.from({length:g},(q,G)=>e.device.createBuffer({label:`Gaussian PLY readback ${G}`,size:c,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));async function y(q,G){const $=Math.min(i,n-G);return await Xr(e,h[q],G,$,s),$}const v=[],S=new Array(d),k=[],C=[],m=new Set;let B=1/0,R=1/0,D=1/0,b=-1/0,w=-1/0,L=-1/0,M,E,I=!1;const A=!!r;function J(){M?.resolve(),M=void 0}function V(q){I||(I=!0,E=q),J()}function K(q,G,$,z){const N=new Float32Array($,0,z/4),{promise:X,resolve:ee,reject:ne}=Promise.withResolvers();q.onmessage=({data:W})=>ee(W),q.onerror=W=>{W.preventDefault(),ne(new Error(W.message||"Could not encode Gaussian PLY."))},q.onmessageerror=()=>ne(new Error("Could not receive Gaussian PLY.")),q.postMessage({index:G,params:N,computeBounds:A,shDegree:s},[$]);const x=X.then(W=>{S[W.index]=W.blob,W.bounds&&(W.bounds[0]<B&&(B=W.bounds[0]),W.bounds[1]<R&&(R=W.bounds[1]),W.bounds[2]<D&&(D=W.bounds[2]),W.bounds[3]>b&&(b=W.bounds[3]),W.bounds[4]>w&&(w=W.bounds[4]),W.bounds[5]>L&&(L=W.bounds[5])),k.push(W.buffer),C.push(q),J()},W=>{V(W)}).finally(()=>{m.delete(x)});m.add(x)}try{const q=f?void 0:qr("planar",s);for(let N=0;N<p;N++){const X=new Worker(new URL("/v0.28.0/assets/plyExport.worker-CYqLQIfW.js",import.meta.url),{type:"module",name:"gaussian-ply"});v.push(X),C.push(X)}let G=y(0,0);G.catch(()=>{});let $=0;for(let N=0;N<d;N++){const X=N%g,ee=await Se(G,a);if(a.throwIfAborted(),I)throw E;const ne=ee*o;if($+=ee,$<n&&(G=y((N+1)%g,$),G.catch(()=>{})),q){const H=new Float32Array(h[X].getMappedRange(0,ne)),{blob:j,bounds:_}=q.encodeChunk(H,A);h[X].unmap(),S[N]=j,_&&(_[0]<B&&(B=_[0]),_[1]<R&&(R=_[1]),_[2]<D&&(D=_[2]),_[3]>b&&(b=_[3]),_[4]>w&&(w=_[4]),_[5]>L&&(L=_[5]));continue}const x=k.pop()??new ArrayBuffer(c),W=new Float32Array(x,0,ne/4),F=new Float32Array(h[X].getMappedRange(0,ne));for(W.set(F),h[X].unmap();!C.length&&!I;)await Se((M??=Promise.withResolvers()).promise,a),a.throwIfAborted();if(I)throw E;K(C.pop(),N,x,ne)}if(m.size&&(await Se(Promise.all(m),a),a.throwIfAborted()),I)throw E;if(r&&Number.isFinite(B)){const N=[B,R,D],X=[b,w,L],ee=[(B+b)*.5,(R+w)*.5,(D+L)*.5],ne=Math.max(b-B,w-R,L-D);r({min:N,max:X,center:ee,size:ne})}const z=st(s);return new File([z.header(n),...S],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}finally{J();for(const q of v)q.terminate();for(const q of h)q.destroy()}}const $r=`// The viewer reads four vec4s per Gaussian, then a separate tightly packed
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
@group(0) @binding(3) var<storage, read_write> sh: array<array<vec4f, 6>>;
@group(0) @binding(4) var<storage, read_write> sh1: array<f32>;

fn packCore(i: u32) {
  let g = params[i];

  // Bake only the world-space mip filter, as in the final PLY. The viewer
  // applies its own screen-space blur and corresponding opacity correction.
  let s = exp(g.scale.xyz);
  var sigma = s;
  var mass = 1.0;
  if (g.scale.w != 0.0) {
    sigma = sqrt(s * s + vec3f(g.scale.w * g.scale.w));
    let ratio = s / sigma;
    mass = ratio.x * ratio.y * ratio.z;
  }
  let alpha = mass / (1.0 + exp(-g.position.w));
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
`,gt=128;function Jr({seeds:e,extent:n}){const a=[1/0,1/0,1/0],r=[-1/0,-1/0,-1/0];for(let o=0;o<e.length;o+=6)for(let u=0;u<3;u++){const i=e[o+u];a[u]=Math.min(a[u],i),r[u]=Math.max(r[u],i)}const s=[0,0,0],l=n*.1;let t=0;for(let o=0;o<3;o++)s[o]=(a[o]+r[o])*.5,a[o]-=l,r[o]+=l,t=Math.max(t,r[o]-a[o]);return{min:a,max:r,center:s,size:t}}async function Kr(e){const n="Gaussian training preview",a=e.createShaderModule({label:n,code:`${Te}
const PREVIEW_GROUP = ${gt}u;
${$r}`}),[r,s,l]=await Promise.all([e.createComputePipelineAsync({label:n,layout:"auto",compute:{module:a,entryPoint:"packPreview"}}),e.createComputePipelineAsync({label:`${n} (SH1)`,layout:"auto",compute:{module:a,entryPoint:"packPreviewSh1"}}),e.createComputePipelineAsync({label:`${n} (core)`,layout:"auto",compute:{module:a,entryPoint:"packPreviewCore"}})]);return{full:r,sh1:s,core:l}}async function Qr(e,n,a,r){const{device:s,params:l,bands:t}=e;a.throwIfAborted();const o=e.shDegree,u=Gt({count:e.capacity,shDegree:o});Wt(s,u);const i="Gaussian training preview",d=await Kr(s);a.throwIfAborted();const f=`training:${crypto.randomUUID()}`,p=s.createBuffer({label:"Preview Gaussians",size:u.gaussianBufferBytes,usage:GPUBufferUsage.STORAGE});let c;try{c=s.createBuffer({label:o===0?"Preview SH (unused)":o===1?"Preview SH1":"Preview SH2",size:Math.max(16,u.shBufferBytes),usage:GPUBufferUsage.STORAGE})}catch(k){throw p.destroy(),k}const g=new Ut({sceneId:f,device:s,shDegree:o,bounds:n,gaussianBuffer:p,shBuffer:c},a);let h,y,v;function S(k,C,m=o>=1){a.throwIfAborted();const B=o>=1&&m,R=B&&o===1;g.scene?.count!==k&&(h=void 0,y=void 0,v=void 0);const D=B?R?d.sh1:d.full:d.core;let b=B?R?y:h:v;b||(b=s.createBindGroup({label:i,layout:D.getBindGroupLayout(0),entries:B?[{binding:0,resource:{buffer:l,size:k*Ce}},{binding:1,resource:{buffer:t,size:k*ze}},{binding:2,resource:{buffer:p}},{binding:R?4:3,resource:{buffer:c}}]:[{binding:0,resource:{buffer:l,size:k*Ce}},{binding:2,resource:{buffer:p}}]}),R?y=b:B?h=b:v=b);const w=s.createCommandEncoder({label:i}),L=w.beginComputePass({label:i});L.setPipeline(D),L.setBindGroup(0,b),L.dispatchWorkgroups(Math.ceil(k/gt)),L.end(),s.queue.submit([w.finish()]),g.publish(k,C)}return{pack:S,retain:(k,C)=>g.retain(k,void 0,C),dispose:g.dispose}}const mt=`struct History {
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
`,ea=`// Each u32 stores the high halves of two floats: first moment in bits
// 31..16, second in 15..0. Arithmetic, parameters and gradients stay f32.
struct Moments {
  position: vec4u,
  scale: vec4u,
  rotation: vec4u,
  color: vec4u,
}

// Tightly packed BF16 moments matching Bands (96 B): 6 vec4u slots.
alias BandMoments = array<vec4u, 6>;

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

struct CoastTable {
  entries: array<Coast, 99>,
}

@group(0) @binding(1) var<storage, read_write> gaussians: array<Gaussian>;
@group(0) @binding(2) var<storage, read_write> projected: array<Projected>;
@group(0) @binding(3) var<storage, read_write> derivatives: array<PackedGradient>;
@group(0) @binding(4) var<storage, read_write> moments: array<Moments>;
@group(0) @binding(5) var<storage, read_write> history: array<History>;
@group(0) @binding(13) var<storage, read_write> bands: array<Bands>;
@group(0) @binding(14) var<storage, read_write> bandMoments: array<BandMoments>;
@group(0) @binding(15) var<storage, read_write> coastTable: array<Coast, 99>;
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
        let j = jacobian(clamp(ray, centerRay - lim, centerRay + lim), invZ);
        let qLen = max(1e-8, length(gaussians[i].rotation));
        let r = axes(gaussians[i].rotation / qLen);
        let shape = footprint(j, r, gaussians[i].scale);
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
    if (!visible) {
      projected[i].center.z = 0.0;
    }
  }
  if (lane == 0u) { atomicStore(&wgActiveCount, 0u); }
  workgroupBarrier();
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
  let invNorm = inverseSqrt(dot(g.rotation, g.rotation));
  let q = g.rotation * invNorm;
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
  let shapePolish = bias * pow(0.55, ramp) * resetDamp;
  let posLr = 0.00032 * frame.extent * pow(0.01, progress) * bias * resetDamp;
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

// Precompute the 99-entry lazy-Adam coast lookup and clear activeDispatch once per step.
@compute @workgroup_size(PROJECTION_GROUP)
fn prepareCoast(@builtin(local_invocation_index) lane: u32) {
  if (lane == 0u) {
    atomicStore(&activeDispatch[0], 0u);
    atomicStore(&activeDispatch[1], 1u);
    atomicStore(&activeDispatch[2], 1u);
    atomicStore(&activeDispatch[3], 0u);
  }
  let flushEvery = min(25u, min(DENSIFY_EVERY, max(1u, frame.steps / 30u)));
  let maxGap = select(0u, frame.step - 1u, frame.step > 0u) % flushEvery;
  let gap = lane + 1u;
  if (gap >= DENSIFY_EVERY || gap + 1u >= frame.step || gap > maxGap) { return; }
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

fn updateBandSlot(i: u32, slot: u32, value: vec4f, grad: vec4f, rate: vec4f, missedRate: vec4f,
                  epsilon: f32, missed: Coast, seed: u32, vFloor: vec4f) {
  let packed = bandMoments[i][slot];
  // Skip zero-grad zero-momentum writes; the variance floor is re-applied on load.
  if (all(grad == vec4f(0.0)) && all(packed == vec4u(0u))) { return; }
  let s = adamBand(value, grad, packed, rate, missedRate, epsilon, missed, seed, vFloor);
  bands[i][slot] = s.value;
  bandMoments[i][slot] = s.packed;
}

fn updateBands(i: u32, sh: Bands, a: Appearance, dc: vec4f, rates: AdamRates, missed: Coast, seed: u32) {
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
  updateBandSlot(i, 0u, sh[0], vec4f(g1, g2.x), r1, mr1, rates.epsilon, missed, seed + 16u, f1);
  updateBandSlot(i, 1u, sh[1], vec4f(g2.yz, g3.xy), r1, mr1, rates.epsilon, missed, seed + 20u, f1);
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) {
    let packed2 = bandMoments[i][2];
    if (!(g3.z == 0.0 && packed2.x == 0u)) {
      let s2 = adamBand(sh[2], vec4f(g3.z, 0.0, 0.0, 0.0), packed2, r1, mr1, rates.epsilon,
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
  updateBandSlot(i, 2u, sh[2], vec4f(g3.z, g4), vec4f(r1.x, r2.yzw), vec4f(mr1.x, mr2.yzw),
    rates.epsilon, missed, seed + 24u, vec4f(v1, v2, v2, v2));
  updateBandSlot(i, 3u, sh[3], vec4f(g5, g6.x), r2, mr2, rates.epsilon, missed, seed + 28u, f2);
  updateBandSlot(i, 4u, sh[4], vec4f(g6.yz, g7.xy), r2, mr2, rates.epsilon, missed, seed + 32u, f2);
  updateBandSlot(i, 5u, sh[5], vec4f(g7.z, g8), r2, mr2, rates.epsilon, missed, seed + 36u, f2);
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
  if (!observed && previous == 0u) { return; }

  // Load Gaussian once so Tint/DXC does not reload across read_write stores.
  var g = gaussians[i];
  let sh1Active = frame.maxShDegree >= 1u && frame.step >= frame.sh1Start;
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
        let sh = bands[i];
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
    if (gap < DENSIFY_EVERY) {
      missed = coastTableRead.entries[gap - 1u];
    } else {
      missed = missedSteps(previous);
    }
  }
  history[i].updates = frame.step;
  // Keep stochastic rounding indexed by the original interleaved parameter order.
  let seed = frame.step * 0x9e3779b9u + i * 48u;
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
  if (frame.resetEvery == 0u && frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
    let decayStart = select(frame.step - 1u, max(previous, frame.densifyFrom), previous > 0u);
    let decaySteps = f32(frame.step - decayStart);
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
    let distScale = max(frame.extent, length(g.position.xyz - frame.sceneCenter.xyz));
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
  if (sh1Active) { updateBands(i, bands[i], a, colorGrad, rates, missed, seed); }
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
`,na=`// InstantGS-style multi-view mini-batching (B = 2 or 4 views / optimizer step).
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

// Dispatched indirectly over each micro-view's activeIds. Accumulates (1 / B)
// world-space gradients using micro-view camera frame, with zero-clear
// generation-stamped deduplication (safe because micro-views run sequentially
// in one compute pass).
@compute @workgroup_size(PROJECTION_GROUP)
fn accumulateWorldGrads(@builtin(global_invocation_id) id: vec3u) {
  let i = activeIds[id.x];
  if (i == 0xffffffffu || i >= frame.count) { return; }
  let p = projected[i];
  if (p.center.z == 0.0) { return; }

  let d = derivatives[i];
  if (frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
    recordObservation(i, vec4i(d.peakStats.yzw, d.carries.w));
  }
  let observed = any((d.centerConic | d.conicRgb | vec4i(d.peakStats.x, d.carries.xyz)) != vec4i(0));
  if (!observed) { return; }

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

  if (!all(abs(geometry.position) < vec3f(1e8)) || !all(abs(geometry.scale) < vec3f(1e8))
      || !all(abs(geometry.rotation) < vec4f(1e8))
      || !(abs(dLogit) < 1e8) || !all(abs(dc) < vec3f(1e8))) {
    return;
  }

  let w = frame.bgColor.w;
  let corePos = vec4f(w * geometry.position, w * dLogit);
  let coreScale = w * geometry.scale;
  let coreRot = w * geometry.rotation;
  let coreDc = vec4f(w * dc, 0.0);

  let stamp = frame.step;
  let isFirst = bitcast<u32>(worldGradCore[i].scale.w) != stamp;
  if (isFirst) {
    worldGradCore[i] = WorldGradCore(corePos, vec4f(coreScale, bitcast<f32>(stamp)), coreRot, coreDc);
    let slot = atomicAdd(&batchActiveDispatch[3], 1u);
    if (slot < frame.capacity) {
      batchActiveIds[slot] = i;
    }
  } else {
    let prev = worldGradCore[i];
    worldGradCore[i] = WorldGradCore(
      prev.posLogit + corePos,
      vec4f(prev.scale.xyz + coreScale, prev.scale.w),
      prev.rot + coreRot,
      prev.dc + coreDc,
    );
  }

  if (sh1Active) {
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
        worldGradBands[i] = Bands(s0, s1, s2, s3, s4, s5);
      } else {
        let pb = worldGradBands[i];
        worldGradBands[i] = Bands(pb[0] + s0, pb[1] + s1, pb[2] + s2, pb[3] + s3, pb[4] + s4, pb[5] + s5);
      }
    } else if (isFirst) {
      worldGradBands[i] = Bands(s0, s1, vec4f(g3.z, 0.0, 0.0, 0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
    } else {
      let pb = worldGradBands[i];
      worldGradBands[i][0] = pb[0] + s0;
      worldGradBands[i][1] = pb[1] + s1;
      worldGradBands[i][2].x = pb[2].x + g3.z;
    }
  }
}

fn updateBandsFromWorld(i: u32, sh: Bands, bg: Bands, rates: AdamRates, missed: Coast, seed: u32) {
  let stepF = f32(frame.step);
  let w1 = bandWarmup(stepF, frame.sh1Start);
  let mw1 = select(1.0, bandWarmup(missed.meanStep, frame.sh1Start), missed.meanStep > 0.0);
  let r1 = vec4f(rates.rest * w1);
  let mr1 = vec4f(missed.rates.rest * mw1);
  let v1 = select(0.0, 1e-15, frame.maxShDegree >= 1u && frame.step > frame.sh1Start);
  let f1 = vec4f(v1);
  updateBandSlot(i, 0u, sh[0], bg[0], r1, mr1, rates.epsilon, missed, seed + 16u, f1);
  updateBandSlot(i, 1u, sh[1], bg[1], r1, mr1, rates.epsilon, missed, seed + 20u, f1);
  if (frame.maxShDegree < 2u || frame.step < frame.sh2Start) {
    let packed2 = bandMoments[i][2];
    if (!(bg[2].x == 0.0 && packed2.x == 0u)) {
      let s2 = adamBand(sh[2], vec4f(bg[2].x, 0.0, 0.0, 0.0), packed2, r1, mr1, rates.epsilon,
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
  updateBandSlot(i, 2u, sh[2], bg[2], vec4f(r1.x, r2.yzw), vec4f(mr1.x, mr2.yzw),
    rates.epsilon, missed, seed + 24u, vec4f(v1, v2, v2, v2));
  updateBandSlot(i, 3u, sh[3], bg[3], r2, mr2, rates.epsilon, missed, seed + 28u, f2);
  updateBandSlot(i, 4u, sh[4], bg[4], r2, mr2, rates.epsilon, missed, seed + 32u, f2);
  updateBandSlot(i, 5u, sh[5], bg[5], r2, mr2, rates.epsilon, missed, seed + 36u, f2);
}

fn applyBatchAdamOne(i: u32, rates: AdamRates, flush: bool) {
  let wg = worldGradCore[i];
  let observed = bitcast<u32>(wg.scale.w) == frame.step;
  if (!observed && !flush) { return; }
  let previous = history[i].updates;
  if (!observed && previous == 0u) { return; }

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
    if (gap < DENSIFY_EVERY) {
      missed = coastTableRead.entries[gap - 1u];
    } else {
      missed = missedSteps(previous);
    }
  }
  history[i].updates = frame.step;
  let seed = frame.step * 0x9e3779b9u + i * 48u;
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
  if (frame.resetEvery == 0u && frame.step > frame.densifyFrom && frame.step <= frame.densifyTo) {
    let decayStart = select(frame.step - 1u, max(previous, frame.densifyFrom), previous > 0u);
    let decaySteps = f32(frame.step - decayStart);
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
    let distScale = max(frame.extent, length(g.position.xyz - frame.sceneCenter.xyz));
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
  if (sh1Active) { updateBandsFromWorld(i, bands[i], bg, rates, missed, seed); }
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
`,ta=`struct Growth {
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
  let floorAlpha = select(0.005, 0.03, onStructure && !resetRecovery);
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

  let score = average / threshold;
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
    for (var k = 0u; k < 6u; k++) {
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
  let rotation = axes(normalize(g.rotation));
  let scaleBounds = log(frame.extent * vec2f(MIN_SCALE, MAX_SCALE));
  let loScale = vec3f(scaleBounds.x);
  let hiScale = vec3f(scaleBounds.y);
  if (c.action == JITTER) {
    g.scale = vec4f(clamp(g.scale.xyz - vec3f(log(1.6)), loScale, hiScale), g.scale.w);
    let seed = c.seed ^ (frame.step * 0x9e3779b9u);
    g.position = vec4f(center + rotation * (sigma * splitNoise(seed)), g.position.w);
    newGaussian(i, i, g, baseMoments, shActive);
    g.position = vec4f(center + rotation * (sigma * splitNoise(seed + 1u)), g.position.w);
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
`,$n=256,ra=40,aa=64,Jn=128;function gn(e,n){const a=Math.min(25,Math.min(wn,Math.max(1,Math.floor(n/30))));return e<=a||e%a===0||e%wn===0||e===n}function mn(e){return(n,a,r)=>{const s=n.beginComputePass(r);e(s,a),s.end()}}async function ia(e){const{device:n,capacity:a,frame:r,params:s,projected:l,gradients:t,activeIds:o,activeDispatch:u}=e,i=e.batchViews>1,d=n.createShaderModule({label:"Gaussian projection, Adam and density control",code:`${Te}
      const SCORE_BINS = ${$n}u;
      ${mt}
      ${ea}
      ${i?na:""}
      ${ta}`}),f=e.createBuffer({label:"Gaussian packed Adam moments",size:a*Ce,usage:GPUBufferUsage.STORAGE}),p=e.createBuffer({label:e.shDegree===0?"Gaussian SH packed Adam moments (unused)":"Gaussian SH packed Adam moments",size:e.shDegree===0?ze:a*ze,usage:GPUBufferUsage.STORAGE}),c=e.createBuffer({label:"Gaussian optimization and growth history",size:a*ra,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),g=e.createBuffer({label:"Gaussian growth counts and score histogram",size:(6+$n*3)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),h=e.createBuffer({label:"Lazy-Adam coast lookup table",size:99*aa,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.UNIFORM}),y=Math.ceil(a/Jn)*Jn,v=i?e.createBuffer({label:"Batch world-space core gradients",size:a*Ce,usage:GPUBufferUsage.STORAGE}):void 0,S=i?e.createBuffer({label:e.shDegree===0?"Batch world-space SH gradients (unused)":"Batch world-space SH gradients",size:e.shDegree===0?ze:a*ze,usage:GPUBufferUsage.STORAGE}):void 0,k=i?e.createBuffer({label:"Batch active Gaussian indices",size:y*4,usage:GPUBufferUsage.STORAGE}):void 0,C=i?e.createBuffer({label:"Batch active Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST}):void 0,m={0:r,1:s,2:l,3:t,4:f,5:c,6:g,7:l,8:t,9:e.stats,13:e.bands,14:p,15:h,16:o,17:u,18:h};i&&(m[19]=v,m[20]=S,m[21]=k,m[22]=C);async function B(_,...O){return Cn(n,d,_,O.map(P=>{const T=m[P];if(!T)throw new Error(`Missing projection buffer for binding ${P}`);return{binding:P,buffer:T,type:P===0||P===18?"uniform":"storage",dynamic:P===0,size:P===0?Ie:void 0}}),r)}async function R(_,...O){const P=await B(_,...O);return(T,Q,U)=>{P(T,U),Q===void 0?T.dispatchWorkgroups(1):Ze(T,Q)}}const[D,b,w,L,M,E,I,A,J,V,K,q,G]=await Promise.all([R("projectGaussians",0,1,2,3,13,16,17),R("prepareCoast",0,15,17),R("finalizeActiveDispatch",0,16,17),R("updateGaussians",0,1,2,3,4,5,13,14,18),B("updateActiveGaussians",0,1,2,3,4,5,13,14,16,18),R("resetOpacity",0,1,4,5),R("classifyGaussians",0,1,5,6,7),R("budgetGrowth",0,6),R("collectVacancies",0,1,6,7,8),R("compactGaussians",0,1,4,5,6,7,8,13,14),R("splitGaussians",0,1,4,5,6,7,13,14),R("publishGrowth",0,6,9),i?Promise.all([R("clearBatchActive",22),R("finalizeBatchActiveDispatch",0,21,22),B("accumulateWorldGrads",0,1,2,3,5,13,16,19,20,21,22),B("applyBatchAdam",0,1,4,5,13,14,18,19,20,21),R("applyBatchAdamFull",0,1,4,5,13,14,18,19,20)]):Promise.resolve(void 0)]),$=()=>{},z=G?(_,O)=>G[0](_,void 0,O):$,N=(_,O)=>{w(_,void 0,O)},X=G?(_,O,P=!1)=>{P||w(_,void 0,O),G[2](_,O),_.dispatchWorkgroupsIndirect(u,0)}:$,ee=G?(_,O)=>{G[1](_,void 0,O),G[3](_,O),_.dispatchWorkgroupsIndirect(C,0)}:$,ne=G?(_,O,P)=>{G[4](_,O,P)}:$,x=(_,O,P,T)=>{b(_,void 0,T)},W=(_,O,P=!1)=>{P||w(_,void 0,O),M(_,O),_.dispatchWorkgroupsIndirect(u,0)},F=(_,O,P,T,Q=!1,U)=>{Q||x(_,P,T,U),L(_,O,U)},H=_=>{_.clearBuffer(g)},j=(_,O,P)=>(I(_,O,P),A(_,void 0,P),J(_,O,P),V(_,O,P),K(_,O,P),q(_,void 0,P),e.stats);return{project:mn(D),projectInPass:(_,O,P)=>D(_,O,P),finalizeActiveInPass:N,prepareCoastInPass:x,update:mn((_,O)=>{O!==void 0&&F(_,O)}),updateInPass:(_,O,P,T,Q,U)=>F(_,O,P,T,Q,U),updateActiveInPass:W,clearBatchActiveInPass:z,accumulateWorldGradsInPass:X,applyBatchAdamInPass:ee,applyBatchAdamFullInPass:ne,reset:mn(E),resetInPass:(_,O,P)=>E(_,O,P),history:c,clearGrowth:H,growInPass:j,grow(_,O){H(_);const P=_.beginComputePass();return j(P,O),P.end(),_.copyBufferToBuffer(e.stats,Le-4,r,qe,4),e.stats}}}const sa=`struct TileCursors {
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
  if (emit) {
    let cached = scratch[id];
    let base = cached.y >> 16u;
    if (base != WIDE_TAG) {
      var hits = cached.y & 0xffffu;
      if (hits == 1u) {
        visitTile(base, vec2u(cached.x, id), true);
        return;
      }
      while (hits != 0u) {
        let bit = firstTrailingBit(hits);
        let tile = base + (bit >> 2u) * columns + (bit & 3u);
        visitTile(tile, vec2u(cached.x, id), true);
        hits &= hits - 1u;
      }
      return;
    }
  }
  let coverage = countOrDefer(id, size, columns);
  if (!emit) { scratch[id] = coverage; }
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
      var y = local / w;
      var x = local - y * w;
      while (y < h) {
        let tile = f.first + vec2u(x, y);
        if (testTile(f, tile, size)) {
          visitTile(tile.y * columns + tile.x, f.key, emit);
        }
        x += TEAM_SIZE;
        while (x >= w) {
          x -= w;
          y++;
        }
      }
    }
  }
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
`,oa=`var<workgroup> currentJob: SortJob;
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
`,Ve=1024,la=256,ca=256,Ye=16;async function ua(e){const{device:n,capacity:a,maxTiles:r,frame:s,projected:l,stats:t}=e,o=Math.min(n.limits.maxStorageBufferBindingSize,n.limits.maxBufferSize),u=Math.max(1,Math.floor(o/8)),i=Me()?1<<22:1<<24,d=Math.min(a*r,Math.max(131072,a*24),i,u),f=1+Math.ceil(Math.log2(Math.ceil(a/Ve))),p=n.createShaderModule({label:"Gaussian tile binning and segmented depth sort",code:`${Te}
      const GROUP_SIZE = PROJECTION_GROUP;
      const ALLOC_GROUP = ${la}u;
      const SORT_GROUP = ${ca}u;
      const RUN_SIZE = ${Ve}u;
      const LEVELS = ${f}u;
      const MAX_PAIRS = ${d}u;
      ${sa}
      ${oa}`}),c=(V,K,q=0)=>e.createBuffer({label:V,size:K,usage:GPUBufferUsage.STORAGE|q}),g=c("Tile cursors",(1+r)*4,GPUBufferUsage.COPY_DST),h=c("Depth-sorted Gaussian pairs",d*8,GPUBufferUsage.COPY_SRC),y=c("Tile ranges",r*8,GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST),v=c("Tile sort dispatches",f*Ye,GPUBufferUsage.INDIRECT),S=c("Tile sort jobs",(r+Math.floor(d/Ve))*16),k=c("Tile merge scratch",(a>64?d:a)*8),C=c("Tile schedule order",r*4),m=c("Raster indirect dispatch",Ye,GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),B=[s,l,g,h,y,t,v,S,k,C,m],R=["uniform","read-only-storage","storage","storage","storage","storage","storage","storage","storage","storage","storage"],D=(V,...K)=>Cn(n,p,V,K.map(q=>({binding:q,buffer:B[q],type:R[q],dynamic:R[q]==="uniform",size:R[q]==="uniform"?Ie:void 0})),s),[b,w,L,M,E]=await Promise.all([D("clearFrame",0,2,5),D("visitTiles",0,1,2,3,8),D("allocateTiles",0,2,4,5,6,7,9,10),D("sortRuns",3,7,8),D("mergeRuns",3,7,8)]);function I(V,K,q,G){const $=Math.ceil(q/16)*Math.ceil(G/16);if(!K){V.clearBuffer(y,0,$*8),V.clearBuffer(m,0,Ye);return}V.clearBuffer(g,0,(1+$)*4)}function A(V,K){b(V,K),V.dispatchWorkgroups(1)}function J(V,K,q){if(!K)return;w(V,q),Ze(V,K),L(V,q),V.dispatchWorkgroups(1),w(V,q),Ze(V,K);const G=typeof K=="number"?K:a;if(G>1&&(M(V),V.dispatchWorkgroupsIndirect(v,0),G>Ve)){E(V);let $=Ye;for(let z=Ve;z<G;z*=2)V.dispatchWorkgroupsIndirect(v,$),$+=Ye}}return{pairs:h,ranges:y,scratch:k,tileOrder:C,rasterDispatch:m,clear:I,clearInPass:A,dispatch:J,bin(V,K,q,G){if(I(V,K,q,G),!K)return;const $=V.beginComputePass();J($,K),$.end()}}}const An=`const BATCH = 64u;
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

// Q = L L^T. Use ||L^T d||² instead of d^T Q d to avoid subtracting
// large nearly equal terms for thin, obliquely oriented ellipses.
fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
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
  var x = vec3f(0.0);
  var y = vec3f(0.0);
  if (valid) {
    let i = xy.y * dims.x + xy.x;
    x = loadRgb(i, pixels);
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
          xv = image[planeBase + u32(px.y) * dims.x + u32(px.x)];
        }
        slWorkB[idx] = xv;
        lx += 16u;
        ly += 4u;
        if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
      }
      workgroupBarrier();
      // 1) Horizontal 7-tap moment pass: 28x20 -> 22x20 (440 vec4f in slWorkA).
      for (var row = lane; row < LOSS_HM; row += 128u) {
        let hy = row / LOSS_HM_W;
        let hx = row - hy * LOSS_HM_W;
        let center = hy * LOSS_IN_W + hx + 3u;
        slWorkA[row] = GW0 * products(slWorkB[center], unpackChannel(slPhoto[center], shift))
          + GW1 * (products(slWorkB[center - 1u], unpackChannel(slPhoto[center - 1u], shift))
                 + products(slWorkB[center + 1u], unpackChannel(slPhoto[center + 1u], shift)))
          + GW2 * (products(slWorkB[center - 2u], unpackChannel(slPhoto[center - 2u], shift))
                 + products(slWorkB[center + 2u], unpackChannel(slPhoto[center + 2u], shift)))
          + GW3 * (products(slWorkB[center - 3u], unpackChannel(slPhoto[center - 3u], shift))
                 + products(slWorkB[center + 3u], unpackChannel(slPhoto[center + 3u], shift)));
      }
      workgroupBarrier();
      // 2) Vertical 7-tap moment pass + ssimCoefficients: 22x20 -> 22x14 (308 triples in slWorkB).
      // Zero-pad (b, r, p) outside [0, dims) to match exact image-border SSIM derivatives.
      for (var idx = lane; idx < LOSS_BRP; idx += 128u) {
        let cy = idx / LOSS_BRP_W;
        let cx = idx - cy * LOSS_BRP_W;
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
  let cellSlot = (tileRow * tileCols + tileCol) * BATCH + halfIdx * 32u + (local.y >> 1u) * 8u + (local.x >> 1u);
  let sub = ((local.y & 1u) << 1u) | (local.x & 1u);
  if (valid) {
    let diff = x - y;
    let clampedSsim = clamp(dSsim, vec3f(-25.0), vec3f(25.0));
    // Stationary Charbonnier L1 + D-SSIM + constant L2 (0.5; no late-stage surge).
    // Average RGB here; projection normalizes by the full pixel count.
    let charb = diff * inverseSqrt(diff * diff + 1e-4);
    let grad = ((1.0 - frame.ssimWeight) * charb - frame.ssimWeight * clampedSsim + diff) / 3.0;
    switch sub {
      case 0u: { rays[cellSlot].g0_t0 = vec4f(grad, rays[cellSlot].g0_t0.w); }
      case 1u: { rays[cellSlot].g1_t1 = vec4f(grad, rays[cellSlot].g1_t1.w); }
      case 2u: { rays[cellSlot].g2_t2 = vec4f(grad, rays[cellSlot].g2_t2.w); }
      default: { rays[cellSlot].g3_t3 = vec4f(grad, rays[cellSlot].g3_t3.w); }
    }
    err = u32(round(dot(abs(diff), vec3f(1024.0 / 3.0))));
    cnt = 1u;
  } else if (tileValid) {
    switch sub {
      case 0u: { rays[cellSlot].g0_t0 = vec4f(0.0); }
      case 1u: { rays[cellSlot].g1_t1 = vec4f(0.0); }
      case 2u: { rays[cellSlot].g2_t2 = vec4f(0.0); }
      default: { rays[cellSlot].g3_t3 = vec4f(0.0); }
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
      let density = exp2(-0.7213475204444817 * q);
      let raw = g.color.w * density;
      let sIdx = base + k;
      let hitPx = (vec4u(sIdx) < lastHitPlus1) & (raw >= vec4f(MIN_ALPHA));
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
`,ht=`const BATCH = 64u;
const MIN_ALPHA = 1.0 / 255.0;
const MAX_ALPHA = 0.99;
const STRIDE = 13u;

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
var<workgroup> batchHitUnion: vec2u;

fn stageSplat(lane: u32, pairIndex: u32) {
  let id = pairs[pairIndex].y;
  let p = projected[id];
  cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);
}

fn whiten(g: TileSplat, pixel: vec2f) -> vec2f {
  let d = pixel - g.center;
  return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);
}

fn unpackPixel(p: u32) -> vec2u { return vec2u(p & 65535u, p >> 16u); }

fn toFixedCell(value: f32) -> i32 {
  return i32(round(clamp(value * 65536.0, -8388606.0, 8388606.0)));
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
  let track = frame.step > frame.densifyFrom && frame.step <= frame.densifyTo;
  let word = lane >> 5u;
  let local = lane & 31u;
  var curBuf = 0u;
  var curMask = ray.mask;
  var subMask = vec2u(subgroupOr(curMask.x), subgroupOr(curMask.y));
  if (subgroupElect()) {
    if (subMask.x != 0u) { atomicOr(&batchHits[0][0], subMask.x); }
    if (subMask.y != 0u) { atomicOr(&batchHits[0][1], subMask.y); }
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
    if (lane == 0u) { batchHitUnion = vec2u(hit0, hit1); }
    let hasNext = base != span.x;
    let nextBuf = curBuf ^ 1u;
    var nextMask = vec2u(0u);
    if (hasNext) {
      nextMask = masks[base - BATCH + lane];
      let nextSubMask = vec2u(subgroupOr(nextMask.x), subgroupOr(nextMask.y));
      if (subgroupElect()) {
        if (nextSubMask.x != 0u) { atomicOr(&batchHits[nextBuf][0], nextSubMask.x); }
        if (nextSubMask.y != 0u) { atomicOr(&batchHits[nextBuf][1], nextSubMask.y); }
      }
    }
    let hits = select(hit0, hit1, word != 0u);
    let myHit = (hits & (1u << local)) != 0u;
    if (myHit) { stageSplat(lane, base + lane); }
    // workgroupUniformLoad enforces both leading and trailing barriers, ensuring
    // cache[]/batchHitUnion writes and batchHits[curBuf] reads finish before reuse.
    var walkMask = workgroupUniformLoad(&batchHitUnion);
    if (lane == 0u && anyHit) {
      atomicStore(&batchHits[curBuf][0], 0u);
      atomicStore(&batchHits[curBuf][1], 0u);
    }
    while (any(walkMask != vec2u(0u))) {
      let upper = walkMask.y != 0u;
      let j = firstLeadingBit(select(walkMask.x, walkMask.y, upper));
      let k = j + select(0u, 32u, upper);
      let bit = 1u << j;
      walkMask ^= select(vec2u(bit, 0u), vec2u(0u, bit), upper);
      let laneHit = (select(curMask.x, curMask.y, upper) & bit) != 0u;
      var f0 = 0; var f1 = 0; var f2 = 0; var f3 = 0;
      var f4 = 0; var f5 = 0; var f6 = 0; var f7 = 0;
      var f8 = 0; var f9 = 0; var f10 = 0; var f11 = 0;
      if (laneHit) {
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
        let density = exp2(-0.7213475204444817 * q);
        let raw = g.color.w * density;
        let sIdx = base + k;
        let hitPx = (vec4u(sIdx) < lastHitPlus1) & (raw >= vec4f(MIN_ALPHA));
        if (any(hitPx)) {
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
          f0 = toFixedCell(dCenter.x);
          f1 = toFixedCell(dCenter.y);
          f2 = toFixedCell(dShape.x);
          f3 = toFixedCell(dShape.y);
          f4 = toFixedCell(dShape.z);
          f5 = toFixedCell(dColor.r);
          f6 = toFixedCell(dColor.g);
          f7 = toFixedCell(dColor.b);
          f8 = toFixedCell(dPeak);
          if (track) {
            f9 = toFixedCell(dAbs.x);
            f10 = toFixedCell(dAbs.y);
            f11 = toFixedCell(dBlend);
          }
        }
      }
      // Branch-free select keeps every subgroupAdd in uniform control flow and kills each sum immediately.
      let baseIdx = k * STRIDE;
      if (sgSize >= 12u) {
        var laneVal = 0;
        laneVal = select(laneVal, subgroupAdd(f0), sgLane == 0u);
        laneVal = select(laneVal, subgroupAdd(f1), sgLane == 1u);
        laneVal = select(laneVal, subgroupAdd(f2), sgLane == 2u);
        laneVal = select(laneVal, subgroupAdd(f3), sgLane == 3u);
        laneVal = select(laneVal, subgroupAdd(f4), sgLane == 4u);
        laneVal = select(laneVal, subgroupAdd(f5), sgLane == 5u);
        laneVal = select(laneVal, subgroupAdd(f6), sgLane == 6u);
        laneVal = select(laneVal, subgroupAdd(f7), sgLane == 7u);
        laneVal = select(laneVal, subgroupAdd(f8), sgLane == 8u);
        if (track) {
          laneVal = select(laneVal, subgroupAdd(f9), sgLane == 9u);
          laneVal = select(laneVal, subgroupAdd(f10), sgLane == 10u);
          laneVal = select(laneVal, subgroupAdd(f11), sgLane == 11u);
        }
        if (sgLane < activeWords && laneVal != 0) {
          atomicAdd(&partials[baseIdx + sgLane], laneVal);
        }
      } else {
        let s0 = subgroupAdd(f0);
        let s1 = subgroupAdd(f1);
        let s2 = subgroupAdd(f2);
        let s3 = subgroupAdd(f3);
        let s4 = subgroupAdd(f4);
        let s5 = subgroupAdd(f5);
        let s6 = subgroupAdd(f6);
        let s7 = subgroupAdd(f7);
        let s8 = subgroupAdd(f8);
        var s9 = 0; var s10 = 0; var s11 = 0;
        if (track) {
          s9 = subgroupAdd(f9);
          s10 = subgroupAdd(f10);
          s11 = subgroupAdd(f11);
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
    // Barrier 3: partials[] writes finished; batchHits[curBuf] reset visible before next reuse.
    workgroupBarrier();
    if (myHit) {
      publishSplat(lane, cache[lane].id, track);
    }
    if (!hasNext) { break; }
    base -= BATCH;
    curMask = nextMask;
    curBuf = nextBuf;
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
  var x = vec3f(0.0);
  var y = vec3f(0.0);
  if (valid) {
    let i = xy.y * dims.x + xy.x;
    x = loadRgb(i, pixels);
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
    for (var channel = 0u; channel < 3u; channel++) {
      let planeBase = channel * pixels;
      let shift = channel * 8u;
      lx = initInX;
      ly = initInY;
      for (var idx = lane; idx < LOSS_IN; idx += 128u) {
        let px = inOrigin + vec2i(i32(lx), i32(ly));
        var xv = 0.0;
        if (all(px >= vec2i(0)) && all(px < dimsI)) {
          xv = image[planeBase + u32(px.y) * dims.x + u32(px.x)];
        }
        slWorkB[idx] = xv;
        lx += 16u;
        ly += 4u;
        if (lx >= LOSS_IN_W) { lx -= LOSS_IN_W; ly += 1u; }
      }
      workgroupBarrier();
      for (var row = lane; row < LOSS_HM; row += 128u) {
        let hy = row / LOSS_HM_W;
        let hx = row - hy * LOSS_HM_W;
        let center = hy * LOSS_IN_W + hx + 3u;
        slWorkA[row] = GW0 * products(slWorkB[center], unpackChannel(slPhoto[center], shift))
          + GW1 * (products(slWorkB[center - 1u], unpackChannel(slPhoto[center - 1u], shift))
                 + products(slWorkB[center + 1u], unpackChannel(slPhoto[center + 1u], shift)))
          + GW2 * (products(slWorkB[center - 2u], unpackChannel(slPhoto[center - 2u], shift))
                 + products(slWorkB[center + 2u], unpackChannel(slPhoto[center + 2u], shift)))
          + GW3 * (products(slWorkB[center - 3u], unpackChannel(slPhoto[center - 3u], shift))
                 + products(slWorkB[center + 3u], unpackChannel(slPhoto[center + 3u], shift)));
      }
      workgroupBarrier();
      for (var idx = lane; idx < LOSS_BRP; idx += 128u) {
        let cy = idx / LOSS_BRP_W;
        let cx = idx - cy * LOSS_BRP_W;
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
  let cellSlot = (tileRow * tileCols + tileCol) * BATCH + halfIdx * 32u + (local.y >> 1u) * 8u + (local.x >> 1u);
  let sub = ((local.y & 1u) << 1u) | (local.x & 1u);
  if (valid) {
    let diff = x - y;
    let clampedSsim = clamp(dSsim, vec3f(-25.0), vec3f(25.0));
    let charb = diff * inverseSqrt(diff * diff + 1e-4);
    let grad = ((1.0 - frame.ssimWeight) * charb - frame.ssimWeight * clampedSsim + diff) / 3.0;
    switch sub {
      case 0u: { raysOut[cellSlot].g0_t0 = vec4f(grad, raysOut[cellSlot].g0_t0.w); }
      case 1u: { raysOut[cellSlot].g1_t1 = vec4f(grad, raysOut[cellSlot].g1_t1.w); }
      case 2u: { raysOut[cellSlot].g2_t2 = vec4f(grad, raysOut[cellSlot].g2_t2.w); }
      default: { raysOut[cellSlot].g3_t3 = vec4f(grad, raysOut[cellSlot].g3_t3.w); }
    }
    err = u32(round(dot(abs(diff), vec3f(1024.0 / 3.0))));
    cnt = 1u;
  } else if (tileValid) {
    switch sub {
      case 0u: { raysOut[cellSlot].g0_t0 = vec4f(0.0); }
      case 1u: { raysOut[cellSlot].g1_t1 = vec4f(0.0); }
      case 2u: { raysOut[cellSlot].g2_t2 = vec4f(0.0); }
      default: { raysOut[cellSlot].g3_t3 = vec4f(0.0); }
    }
  }
  let sErr = subgroupAdd(err);
  let sCnt = subgroupAdd(cnt);
  if (subgroupElect()) {
    if (sErr != 0u) { atomicAdd(&stats[0], sErr); }
    if (sCnt != 0u) { atomicAdd(&stats[1], sCnt); }
  }
  if (lane == 0u && all(block.xy == vec2u(0u))) {
    atomicStore(&stats[3], frame.count);
  }
}
`,fa=`${Te}
${An}`,da=`enable subgroups;
${Te}
${ht}`;function Fe(e,n,a){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replace(n,a)}function xe(e,n,a){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replaceAll(n,a)}function pa(){const e=An.indexOf("// Fused single-pass 7x7 separable SSIM");if(e<0)throw new Error("f16 WGSL transform could not find render section boundary");let n=An.slice(0,e);return n=Fe(n,`struct TileSplat {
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
}`),n=Fe(n,`fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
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
}`),n=Fe(n,"return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);","return vec2f(g.lowerX * d.x + g.lowerY * d.y, g.lowerZ * d.y);"),n=xe(n,"if (abs(g.center.y - halfY) > g.halfLimit) { continue; }","if (abs(g.center.y - halfY) > f32(g.halfLimit)) { continue; }"),n=xe(n,"let u0 = dot(g.lower.xy, d);",`let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);
        let u0 = dot(gLower.xy, d);`),n=xe(n,"let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));",`let gColor = vec4f(g.color);
        let alpha = min(vec4f(MAX_ALPHA), gColor.w * exp2(-0.7213475204444817 * q));`),n=xe(n,"g.lower.x","gLower.x"),n=xe(n,"g.lower.y","gLower.y"),n=xe(n,"g.lower.z","gLower.z"),n=xe(n,"g.qLimit","f32(g.qLimit)"),n=xe(n,"g.color.rgb","gColor.rgb"),`enable f16;
${Te}
${n}`}function ga(){let e=ht;return e=Fe(e,`struct TileSplat {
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
}`),e=Fe(e,"cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);","cache[lane] = TileSplat(p.center.xy, vec4<f16>(clamp(p.color, vec4f(-65500.0), vec4f(65500.0))), p.conic.x, p.conic.y, p.conic.z, id);"),e=Fe(e,"return vec2f(dot(g.lower.xy, d), g.lower.z * d.y);","return vec2f(g.lowerX * d.x + g.lowerY * d.y, g.lowerZ * d.y);"),e=Fe(e,`let g = cache[k];
        let d = pixel0 - g.center;`,`let g = cache[k];
        let gColor = vec4f(g.color);
        let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);
        let d = pixel0 - g.center;`),e=xe(e,"g.color.w","gColor.w"),e=xe(e,"g.color.rgb","gColor.rgb"),e=xe(e,"g.lower.xy","gLower.xy"),e=xe(e,"g.lower.yz","gLower.yz"),e=xe(e,"g.lower.x","gLower.x"),e=xe(e,"g.lower.y","gLower.y"),e=xe(e,"g.lower.z","gLower.z"),`enable subgroups;
enable f16;
${Te}
${e}`}async function ma(e){const{device:n}=e,a="3DGS tile raster and gradients",r=n.createShaderModule({label:a,code:fa}),s=e.photoBytes/4,l=(x,W)=>e.createBuffer({label:x,size:W,usage:GPUBufferUsage.STORAGE}),t=ua(e),o=l("Rendered RGB",s*12),u=l("Supervised rays",e.maxTiles*64*96),i=["uniform","read-only-storage","read-only-storage","read-only-storage","read-only-storage","storage","storage","storage","storage","storage","read-only-storage","storage"],d=(x,W,F=!1,H=!1)=>W.map(j=>({binding:j,buffer:x[j],type:F&&(j===7||j===9)||H&&j===8?"read-only-storage":i[j],dynamic:j===0||j===4,size:j===0?Ie:j===4?e.photoBytes:void 0})),f=await t,p=[e.frame,e.projected,f.ranges,f.pairs,e.target,e.gradients,e.stats,f.scratch,o,u,f.tileOrder,u],c=(x,W,F=r,H=!1,j=!1)=>Mn(n,x,F,x,d(p,W,H,j));function g(x,W,F,H,j,_=!1){let O=!1;n.pushErrorScope("validation");let P;try{const Q=n.createShaderModule({label:x,code:W()});P=c(F,H,Q,_).catch(U=>{if(!(U instanceof GPUPipelineError))throw U;return O=!0,j()})}catch{O=!0,P=j()}const T=n.popErrorScope();return P.then(async Q=>await T&&!O?j():Q,async Q=>{throw await T,Q})}const h=!!n.features?.has("subgroups"),y=h,v=h,S=!!n.features?.has("shader-f16"),k=[0,1,2,3,7,8,9,10],C=[0,4,6,8,9],m=[0,4,6,8,11],B=[0,1,2,3,5,7,9,10],R=S?g(`${a} render (f16)`,pa,"render",k,()=>c("render",k,r)):c("render",k,r);let D,b;const w=x=>x?(D??=n.createShaderModule({label:`${a} (subgroups f16)`,code:ga()}),D):(b??=n.createShaderModule({label:`${a} (subgroups)`,code:da}),b);function L(x,W,F,H,j=!1,_=!1){let O=!1;n.pushErrorScope("validation");let P;try{const Q=x();P=c(W,F,Q,j,_).catch(U=>{if(!(U instanceof GPUPipelineError))throw U;return O=!0,H()})}catch{O=!0,P=H()}const T=n.popErrorScope();return P.then(async Q=>await T&&!O?H():Q,async Q=>{throw await T,Q})}let M=!1,E;if(y){M=!0;const x=()=>L(()=>w(!1),"backward",B,()=>(M=!1,c("backward",B,r)),!0);E=S?L(()=>w(!0),"backward",B,x,!0):x()}else E=c("backward",B,r);let I=C,A=!1,J;if(v){I=m,A=!0;const x=()=>L(()=>w(!1),"lossSubgroups",m,()=>(I=C,A=!1,c("loss",C,r)),!1,!0);J=S&&y?L(()=>w(!0),"lossSubgroups",m,x,!1,!0):x()}else J=c("loss",C,r);const[V,K,q]=await Promise.all([R,J,E]);function G(x,W,F=!1,H=!1){const j=d(p,W,F,H),_=W.includes(4),O=sn(n,x,j,x.label);return(P,T,Q,U,Z)=>{const Y=U?.buffer??e.frame,te=U?.offset??0;if(P.setPipeline(x),_){const ae=Z?.buffer??e.target,ce=Z?.offset??0;P.setBindGroup(0,O.get(Y,ae),[te,ce])}else P.setBindGroup(0,O.get(Y),[te]);P.dispatchWorkgroups(T,Q)}}function $(x,W,F=!1){const H=d(p,W,F),j=sn(n,x,H,x.label);return(_,O,P)=>{const T=P?.buffer??e.frame,Q=P?.offset??0;_.setPipeline(x),_.setBindGroup(0,j.get(T),[Q]),_.dispatchWorkgroupsIndirect(O,0)}}const z=G(V,k),N=G(K,I,!1,A),X=$(q,B,M);function ee(x,W,F,H,j){const _=Math.ceil(W/16),O=Math.ceil(F/16);z(x,_*O,1,H),N(x,_,O*2,H,j),X(x,f.rasterDispatch,H)}const ne=((x,W,F,H)=>{f.bin(x,W,F,H);const j=x.beginComputePass({label:a});ee(j,F,H),j.end()});return ne.clearBins=f.clear,ne.clearBinsInPass=f.clearInPass,ne.dispatchInPass=(x,W,F,H,j,_)=>{f.dispatch(x,W,j),ee(x,F,H,j,_)},ne}const ha=`struct StructureFilter {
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

// Cooperative strips including repeated edge pixels. Even the largest
// vertical halo (ST_COLUMNS = 4, radius = 41) uses only 584 * 16 = 9,344 B.
const ST_ROWS = ST_LANES / ST_COLUMNS;
const ROW_STRIP = ST_LANES + 2u * (ST_TAPS - 1u); // 338 vec4f (5,408 B)
var<workgroup> strip: array<vec4f, ST_LANES + 2u * ST_COLUMNS * (ST_TAPS - 1u)>; // 584 (9,344 B)
var<workgroup> rowStrip: array<vec4f, ROW_STRIP>;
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
fn structureRows(@builtin(workgroup_id) group: vec3u, @builtin(local_invocation_index) lane: u32) {
  let start = group.x * ST_LANES;
  let row = group.y * frame.width;
  let radius = stBlur.radius;
  if (stBlur.stage == ST_BASE) {
    // Fuse Sobel structure tensor directly into the BASE horizontal pass (-1 dispatch, -32.8 MB/obs, bit-exact).
    let maxX = i32(frame.width) - 1;
    let maxY = i32(frame.height) - 1;
    let y0 = u32(clamp(i32(group.y) - 1, 0, maxY)) * frame.width;
    let y1 = row;
    let y2 = u32(clamp(i32(group.y) + 1, 0, maxY)) * frame.width;
    for (var k = lane; k < ST_LANES + 2u * radius; k += ST_LANES) {
      let cx = clamp(i32(start + k) - i32(radius), 0, maxX);
      let xl = u32(max(cx - 1, 0));
      let xm = u32(cx);
      let xr = u32(min(cx + 1, maxX));
      let tl = stImage[y0 + xl].rgb;
      let tm = stImage[y0 + xm].rgb;
      let tr = stImage[y0 + xr].rgb;
      let ml = stImage[y1 + xl].rgb;
      let mr = stImage[y1 + xr].rgb;
      let bl = stImage[y2 + xl].rgb;
      let bm = stImage[y2 + xm].rgb;
      let br = stImage[y2 + xr].rgb;
      let diagonal = br - tl;
      let opposite = tr - bl;
      let dx = diagonal + opposite + 2.0 * (mr - ml);
      let dy = diagonal - opposite + 2.0 * (bm - tm);
      rowStrip[k] = vec4f(dot(dx, dx), dot(dx, dy), dot(dy, dy), 0.0);
    }
  } else {
    for (var k = lane; k < ST_LANES + 2u * radius; k += ST_LANES) {
      let x = clamp(i32(start + k) - i32(radius), 0, i32(frame.width) - 1);
      let i = row + u32(x);
      if (stBlur.stage == ST_PREBLUR || stBlur.stage == ST_CASCADE) {
        rowStrip[k] = cascadeInput(i);
      } else {
        rowStrip[k] = stBase[i];
      }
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
  if (stBlur.level != 0u) { sum += stField[i]; }
  if (stBlur.level + 1u == ST_LEVELS) {
    sum = vec4f(sum.xyz / (sum.w + 1e-6), sum.w);
  }
  stField[i] = sum;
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
  let valid = x < frame.width && y < frame.height;
  var value = vec4f(0.0);
  if (valid) { value = stConvolve(halo + lane, ST_COLUMNS); }
  if (valid && stBlur.stage == ST_BASE) {
    // The trace is nonnegative, so its bit pattern preserves ordering.
    atomicMax(&groupPeak, bitcast<u32>(value.x + value.z));
  }
  workgroupBarrier();
  if (stBlur.stage == ST_BASE && lane == 0u) {
    atomicMax(&stPeak, atomicLoad(&groupPeak));
  }
  if (!valid) { return; }
  let i = y * frame.width + x;
  switch stBlur.stage {
    case ST_PREBLUR: { stImage[i] = value; }
    case ST_BASE: { stBase[i] = value; }
    case ST_CASCADE: {
      // The preceding horizontal pass consumed the old image. Only the
      // same pixel is needed now, so the RGB cascade can advance in place.
      stBase[i].w = length(cascadeInput(i).xyz - value.xyz);
      if (stBlur.level + 1u < ST_LEVELS) { stImage[i] = value; }
    }
    default: { integrateBand(i, value); }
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

@compute @workgroup_size(PROJECTION_GROUP)
fn scoreStructure(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= frame.count) { return; }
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
  let rotation = axes(normalize(gaussians[i].rotation));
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
`,on=4,Bn=1.5,vt=3,yt=1+Math.round(4*vt*Bn**(on-1)),hn=256,vn=4,bt=0,wt=1,xt=2,Pn=3;function va({device:e,createBuffer:n}){const a=(1+yt)*16,r=e.limits.minUniformBufferOffsetAlignment,s=Math.ceil(a/r)*r,l=new Uint32Array(2+2*on),t=n({label:"Structure filters",size:l.length*s,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0}),o=new Float32Array(t.getMappedRange()),u=new Uint32Array(o.buffer);function i(c,g){const h=Math.round(4*g);let y=1;o[c]=1;for(let v=1;v<=h;v++){const S=Math.exp(-.5*v*v/(g*g));o[c+v*4]=S,y+=2*S}for(let v=0;v<=h;v++)o[c+v*4]/=y;return h}let d=0;function f(c,g,h=0,y=0){const v=d*s;l[d++]=v;const S=v/4;u[S]=c,u[S+1]=i(S+4,g),u[S+2]=h,c===Pn&&(o[S+3]=1/(y*y),i(S+5,h===0?0:2*y))}f(bt,Bn),f(wt,1);let p=0;for(let c=0;c<on;c++){const g=Bn**c;f(xt,Math.sqrt(g*g-p*p),c),f(Pn,vt*g,c,g),p=g}return t.unmap(),{buffer:t,size:a,offsets:l}}async function ya(e,n){const{device:a,frame:r,target:s}=e,l=a.createShaderModule({label:"Structure tensor and anisotropic split votes",code:`${Te}
      const ST_LANES = ${hn}u;
      const ST_COLUMNS = ${vn}u;
      const ST_TAPS = ${yt}u;
      const ST_LEVELS = ${on}u;
      const ST_PREBLUR = ${bt}u;
      const ST_BASE = ${wt}u;
      const ST_CASCADE = ${xt}u;
      const ST_INTEGRATE = ${Pn}u;
      ${mt}
      ${ha}`}),t=M=>e.createBuffer({label:M,size:e.photoBytes*4,usage:GPUBufferUsage.STORAGE}),o=t("Structure field"),u=e.createBuffer({label:"Peak structure trace",size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),i=va(e),d=GPUShaderStage.COMPUTE,f=a.createBindGroupLayout({entries:[{binding:0,visibility:d,buffer:{type:"uniform",hasDynamicOffset:!0}},{binding:6,visibility:d,buffer:{type:"read-only-storage",hasDynamicOffset:!0}},{binding:7,visibility:d,buffer:{type:"storage"}},{binding:8,visibility:d,buffer:{type:"storage"}},{binding:9,visibility:d,buffer:{type:"storage"}},{binding:10,visibility:d,buffer:{type:"storage"}},{binding:11,visibility:d,buffer:{type:"storage"}},{binding:12,visibility:d,buffer:{type:"uniform",hasDynamicOffset:!0}}]}),p=[t("Structure RGB cascade"),t("Structure base and band"),t("Structure horizontal pass"),o,u],c=new WeakMap;function g(M,E){let I=c.get(M);I||(I=new WeakMap,c.set(M,I));let A=I.get(E);return A||(A=a.createBindGroup({layout:f,entries:[{binding:0,resource:{buffer:M,offset:0,size:Ie}},{binding:6,resource:{buffer:E,offset:0,size:e.photoBytes}},{binding:7,resource:{buffer:p[0]}},{binding:8,resource:{buffer:p[1]}},{binding:9,resource:{buffer:p[2]}},{binding:10,resource:{buffer:p[3]}},{binding:11,resource:{buffer:p[4]}},{binding:12,resource:{buffer:i.buffer,size:i.size}}]}),I.set(E,A)),A}const h=a.createPipelineLayout({bindGroupLayouts:[f]}),y=[{binding:0,buffer:r,type:"uniform",dynamic:!0,size:Ie},{binding:1,buffer:e.params,type:"read-only-storage"},{binding:2,buffer:e.projected,type:"read-only-storage"},{binding:3,buffer:e.gradients,type:"read-only-storage"},{binding:5,buffer:n,type:"storage"},{binding:10,buffer:o,type:"storage"}],v=(M,E=h)=>a.createComputePipelineAsync({label:M,layout:E,compute:{module:l,entryPoint:M}}),[S,k,C,m]=await Promise.all([v("clearPeak","auto"),v("structureRows"),v("structureColumns"),Mn(a,"scoreStructure",l,"scoreStructure",y)]),B=a.createBindGroup({layout:S.getBindGroupLayout(0),entries:[{binding:11,resource:{buffer:u}}]}),R=sn(a,m,y,"scoreStructure"),D=new Uint32Array(3),b=M=>{M.clearBuffer(u)},w=(M,E,I,A,J,V)=>{if(!E)return;const K=J?.buffer??r,q=J?.offset??0,G=V?.buffer??s,$=V?.offset??0;M.setPipeline(S),M.setBindGroup(0,B),M.dispatchWorkgroups(1);const z=Math.ceil(I/hn),N=Math.ceil(I/vn),X=Math.ceil(A/(hn/vn)),ee=g(K,G);D[0]=q,D[1]=$;for(let ne=0;ne<i.offsets.length;ne++)D[2]=i.offsets[ne],M.setPipeline(k),M.setBindGroup(0,ee,D,0,3),M.dispatchWorkgroups(z,A),M.setPipeline(C),M.dispatchWorkgroups(N,X);M.setPipeline(m),M.setBindGroup(0,R.get(K),[q]),Ze(M,E)},L=((M,E,I,A)=>{if(!E)return;const J=M.beginComputePass({label:"Structure observation"});w(J,E,I,A),J.end()});return L.clear=b,L.dispatchInPass=w,L}const ba=10,wa=50,xa=100,Kn=4*1024*1024,Qn="colmap-gaussian-device",et="colmap-gaussian-optimization";function zn(e,n,a){const r=a??Je(n);return r.resetEvery>0&&e>r.densifyFrom&&e<=r.densifyTo&&e<n&&e%r.resetEvery===0}function Sa(e,n){if(n.structureEvery<=0||n.densifyTo<=n.densifyFrom)return 0;const a=Math.min(e,n.densifyTo);for(let r=Math.floor(a/n.structureEvery)*n.structureEvery;r>n.densifyFrom;r-=n.structureEvery)if(!zn(r,e,n))return r;return 0}function ka(e){if(!Number.isInteger(e)||e<1||e>4294967295)throw new RangeError("Invalid training step count.")}async function La(e,n,a,r=at){const s=rt(r),{steps:l,maxImageSize:t}=s;ka(l);const o=Je(l,s);return Aa(n,async(u,i,d)=>{const[f,p,c]=await Promise.all([u,d,Dr(e,i,a,t,u,s.maxGaussians)]);i.throwIfAborted();const g=or(c,l,s.maxGaussians),h=g.seeds.length/6;a({stage:"Initializing Gaussians",completed:0,total:1,splats:h}),i.throwIfAborted();const y=hr(f,h,g.views,l,s,p.info),v=Ft()?void 0:await nt(f,()=>Qr(y,Jr(g),i)),{count:S,loss:k}=await Pa(y,g,i,a,l,!0,v?.pack,o);i.throwIfAborted(),y.destroyScratch(),g.views.length=0;const C=v&&await nt(f,()=>(v.pack(S,l,o.shDegree>=1&&l>=o.sh1Start),v),v);i.throwIfAborted(),a({stage:"Preparing PLY",completed:l,total:l,splats:S,loss:k}),i.throwIfAborted();let m;const B=await Zr(y,S,i,R=>{m=R},o.shDegree);return i.throwIfAborted(),y.params.destroy(),y.bands.destroy(),Ht(B,S,o.shDegree,p)||!C?{value:B}:{value:B,handoff:()=>C.retain(B,m)}})}async function nt(e,n,a){e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"),e.pushErrorScope("internal");let r,s=!1;try{r=await n()}catch(l){if(s=!0,!(l instanceof GPUPipelineError))throw a?.dispose(),l}finally{const[l,t,o]=await Promise.all([e.popErrorScope(),e.popErrorScope(),e.popErrorScope()]);(s||l||t||o)&&((r??a)?.dispose(),r=void 0)}return r}function tt(e){return e instanceof TypeError||e instanceof DOMException&&(e.name==="OperationError"||e.name==="NotSupportedError")}function _a(e){const n=globalThis.navigator?.wakeLock;if(!n?.request||e.aborted)return()=>{};let a,r=!1;const s=()=>{r||e.aborted||a||n.request("screen").then(t=>{if(r||e.aborted){t.release().catch(()=>{});return}a=t,t.addEventListener?.("release",()=>{a===t&&(a=void 0)},{once:!0})}).catch(()=>{})},l=()=>{typeof document<"u"&&document.visibilityState==="visible"&&s()};return s(),typeof document<"u"&&document.addEventListener("visibilitychange",l),()=>{if(r)return;r=!0,typeof document<"u"&&document.removeEventListener("visibilitychange",l);const t=a;a=void 0,t?.release().catch(()=>{})}}async function Aa(e,n){if(e.aborted)throw new DOMException("Training cancelled","AbortError");const a=Nt();if(!a)throw new Error("WebGPU is not supported by this browser.");const r=new AbortController,s=()=>r.abort();e.addEventListener("abort",s,{once:!0});const l=_a(r.signal);let t,o=!1;try{performance.clearMeasures(Qn);const u=performance.now(),i=Dt(a,{signal:r.signal}).then(p=>{if(p.adapter)return p.adapter;if(p.reason==="timeout")throw new Error(`WebGPU adapter request timed out after ${p.timeoutMs/1e3} seconds. Close other GPU-intensive apps or tabs and retry.`);if(p.reason==="rejected"){const c=p.errorName?` (${p.errorName})`:"";throw new Error(`The browser rejected the WebGPU adapter request${c}. Check WebGPU access or try another browser.`)}throw new Error("The browser returned no WebGPU adapter. Try an up-to-date browser or another device with WebGPU support.")}),d=i.then(async p=>{r.signal.throwIfAborted();const c=mr(p.limits),{features:g}=p,h=[];g?.has("timestamp-query")&&h.push("timestamp-query"),g?.has("subgroups")&&h.push("subgroups"),g?.has("shader-f16")&&h.push("shader-f16");const y=h.length?{...c,requiredFeatures:h}:c;let v;try{v=await Qe(p,y)}catch(S){if(r.signal.aborted||!tt(S))throw S;if(h.length)try{v=await Qe(p,c)}catch(k){if(r.signal.aborted||!c.requiredLimits||!tt(k))throw k;v=await Qe(p,void 0)}else if(c.requiredLimits)v=await Qe(p,void 0);else throw S}return r.signal.aborted&&v.destroy(),r.signal.throwIfAborted(),t=v,t.onuncapturederror=S=>{S.preventDefault(),r.abort(new Error(`WebGPU training failed: ${S.error.message}`))},t.lost.then(S=>{r.signal.aborted||r.abort(new Error(`WebGPU device lost during training: ${S.message||S.reason}`))}),performance.measure(Qn,{start:u}),t}),f=await Se(n(d,r.signal,i),r.signal);return r.signal.throwIfAborted(),f.handoff&&(f.handoff(),o=!0),f.value}finally{e.removeEventListener("abort",s),r.abort(),l(),t&&(t.onuncapturederror=null,o||t.destroy())}}async function Ba(e,n,a,r){const s=n.views.length>1?un(n.views):void 0,l=er(n.seeds,n.stereoRadii,n.shellCount),t=Hr(l.seeds,n.extent,a,l.stereoRadii,r,s,n.shellCount);r&&(n.seeds=new Float32Array(0),n.stereoRadii=void 0,n.shellCount=void 0);const o=await t;a.throwIfAborted();const u=e.device.queue;for(let i=0;i<o.byteLength;i+=Kn){const d=Math.min(Kn,o.byteLength-i);u.writeBuffer(e.params,i,o.buffer,o.byteOffset+i,d),i+d<o.byteLength&&u.submit([])}}async function Pa(e,n,a,r,s,l=!1,t,o=Je(s)){a.throwIfAborted();const{device:u}=e;let i=n.seeds.length/6;const d=Sa(s,o),f=ia(e),[p,c,g,h]=await Promise.all([f,ma(e),Fr(e,n.views),d>0?f.then(({history:w})=>ya(e,w)):void 0,Ba(e,n,a,l)]);a.throwIfAborted();const y=br(e,n,s,l,o),v=[],S=_r(y.maxBatchSteps,!!t,Me()),k=Ar(u),C=Le+(k?.bytes??0);let m=0,B=-1/0;function R(w,L){const M=Math.min(w+L,s);let E=!1;const I=u.createCommandEncoder({label:"Gaussian training batch"});let A,J=!1;const V=z=>{const N=k&&(!J||z)?{timestampWrites:{querySet:k.begin.timestampWrites.querySet,...J?{}:{beginningOfPassWriteIndex:0},...z?{endOfPassWriteIndex:1}:{}}}:void 0;return J=!0,I.beginComputePass(N)},K=(z,N)=>{for(let X=z;X<=N;X++){const ee=o.densifyTo>0&&X>o.densifyFrom&&X<=o.densifyTo;if(X<s&&!zn(X,s,o)&&ee&&(X-o.densifyFrom)%o.densifyEvery===0)return!0}return!1};for(let z=w+1;z<=M;z++){const N=o.densifyTo>0&&z>o.densifyFrom&&z<=o.densifyTo,X=!!(h&&N&&z<=d&&z%ba===0),ee=zn(z,s,o),ne=z<s&&!ee&&N&&(z-o.densifyFrom)%o.densifyEvery===0,x=!ee&&!ne&&z>o.densifyTo&&z%100===0&&z<=Math.min(s-1,o.densifyTo+100);(ne||typeof i!="number")&&A&&(A.end(),A=void 0);const F=e.batchViews;let H;if(F>1&&typeof i=="number"){const j=(z-w-1)*F;let _;const O=[];for(let P=0;P<F;P++)_=y.beginMicroStep(I,j+P,z,P,F,i),O.push(_);if(H=_,ne&&(p.clearGrowth(I),H.frame.buffer!==e.frame&&I.copyBufferToBuffer(H.frame.buffer,H.frame.offset,e.frame,0,Ie)),!A){const P=!K(z,M);A=V(P)}p.clearBatchActiveInPass(A,H.frame);for(let P=0;P<F;P++){const T=O[P];c.clearBinsInPass(A,T.frame),p.prepareCoastInPass(A,z,s,T.frame),z===1&&P===0&&g.dispatchInPass(A,i,T.frame),p.projectInPass(A,i,T.frame),c.dispatchInPass(A,i,T.width,T.height,T.frame,T.photo),X&&P===F-1&&h.dispatchInPass(A,i,T.width,T.height,T.frame,T.photo),p.accumulateWorldGradsInPass(A,T.frame)}gn(z,s)?p.applyBatchAdamFullInPass(A,i,H.frame):p.applyBatchAdamInPass(A,H.frame)}else if(F>1){const j=(z-w-1)*F;let _;for(let O=0;O<F;O++){const P=y.beginMicroStep(I,j+O,z,O,F,i);_=P;const T=V(!1);O===0&&p.clearBatchActiveInPass(T,P.frame),c.clearBinsInPass(T,P.frame),p.prepareCoastInPass(T,z,s,P.frame),z===1&&O===0&&g.dispatchInPass(T,i,P.frame),p.projectInPass(T,i,P.frame),c.dispatchInPass(T,i,P.width,P.height,P.frame,P.photo),X&&O===F-1&&h.dispatchInPass(T,i,P.width,P.height,P.frame,P.photo),p.accumulateWorldGradsInPass(T,P.frame),T.end()}H=_,ne&&p.clearGrowth(I),A=V(z===M&&!ne),gn(z,s)?p.applyBatchAdamFullInPass(A,i,H.frame):p.applyBatchAdamInPass(A,H.frame)}else{if(H=y.beginStep(I,z-w-1,z,i,!0),ne&&(p.clearGrowth(I),H.frame.buffer!==e.frame&&I.copyBufferToBuffer(H.frame.buffer,H.frame.offset,e.frame,0,Ie)),!A){const j=typeof i=="number"?!K(z,M):z===M&&!ne;A=V(j)}c.clearBinsInPass(A,H.frame),p.prepareCoastInPass(A,z,s,H.frame),z===1&&g.dispatchInPass(A,i,H.frame),p.projectInPass(A,i,H.frame),c.dispatchInPass(A,i,H.width,H.height,H.frame,H.photo),X&&h.dispatchInPass(A,i,H.width,H.height,H.frame,H.photo),gn(z,s)?p.updateInPass(A,i,z,s,!0,H.frame):p.updateActiveInPass(A,H.frame)}if(ee?p.resetInPass(A,i,H.frame):x&&g.dispatchInPass(A,i,H.frame),ne){const j={buffer:e.frame,offset:0};i=p.growInPass(A,i,j),A.end(),A=void 0,I.copyBufferToBuffer(e.stats,Le-4,e.frame,qe,4);const _=V(z===M);g.dispatchInPass(_,i),_.end(),E=!0}}A&&(A.end(),A=void 0);const q=v.pop()??e.createBuffer({label:"Training progress",size:C,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});I.copyBufferToBuffer(e.stats,0,q,0,Le),k?.resolve(I,q);const G=I.finish();y.flushUniforms((M-w)*e.batchViews),u.queue.submit([G]);const $=q.mapAsync(GPUMapMode.READ).catch(z=>({error:z}));return{end:M,steps:M-w,grew:E,readback:q,ready:$}}const D=performance.now();let b=D;try{let w=R(0,1),L;for(;;){const{end:M,readback:E}=w,I=await w.ready;if(I)throw a.throwIfAborted(),I.error;const A=performance.now(),J=M===s;let V;try{a.throwIfAborted();const K=E.getMappedRange(),q=new Uint32Array(K,0,Le/4);if(q[2])throw new Error("Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.");if(!q[1])throw new Error("Training sampled no valid photo pixels.");const G=q[3];if(!G||G>e.capacity)throw new Error("Training returned an invalid Gaussian count.");if(L?.grew||(i=G),M===1||J||w.grew||A-m>=wa){const N=q[0]/(1024*q[1]);if(r({stage:"Training",completed:M,total:s,loss:N,splats:G}),a.throwIfAborted(),J)return performance.clearMeasures(et),performance.measure(et,{start:D,end:A}),{count:G,loss:N};m=A}const $=L?.end??M,z=o.shDegree>=1&&$>=o.sh1Start;t&&!L?.grew&&$<s&&!qt()&&A-B>=xa&&(t(G,$,z),a.throwIfAborted(),B=A),V=S(w.steps,A-b,k?.elapsedMs(K)),b=A}finally{E.unmap(),J||v.push(E)}w=L??R(M,V),L=w.end<s?R(w.end,V):void 0}}finally{k?.destroy()}}export{zn as shouldResetOpacity,La as trainGaussians};
