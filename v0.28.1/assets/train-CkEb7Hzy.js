import{ep as cn,eq as We,er as Oe,es as en,et as kt,eu as gn,bg as Dn,ev as At,ew as kn,ex as Bt,ey as nn,ez as ct,eA as Rt,n as Be,eB as ut,aH as vn,eC as Un,U as tn,eD as zt,eE as Pt,aI as It,eF as Nn,eG as Fn,eH as Hn,eI as qn,eJ as Et,eK as Ct,eL as An,eM as ft,eN as Bn,V as jn,e8 as Xn,eO as Mt,d6 as Ot,bD as Lt,eP as rn,eQ as Tt,e9 as Gt,x as Wt,eh as Dt,cG as Ut,eR as Nt,v as Ft,eS as dt,eT as Ht,eU as qt,b4 as jt,eV as Xt,eW as Yt,bd as Vt,d3 as Yn,eX as Zt,eY as $t,eZ as Jt}from"./index-DrFZkUJQ.js";import{S as Kt}from"./ply-streaming-t45gt2aV.js";import"./three-vendor-_LJxnvOU.js";import"./react-vendor-Cgg2GOmP.js";import"./ui-vendor-Bb9pVnQb.js";const je=40,Ee=16,Tn=je-Ee,Gn=2,Se=6,Qt=Math.log(.1/.9),er=Math.log(.85/.15),Vn=16;function nr(e,n,t){let i=Math.max(16,Math.ceil(t/(Vn/4))),s=new Float32Array(i*6),l=new Int32Array(i),a=new Int32Array(i),o=0;function c(d){if(d<i)return;const p=i*2,f=new Float32Array(p*6);f.set(s),s=f;const u=new Int32Array(p);u.set(l),l=u;const g=new Int32Array(p);g.set(a),a=g,i=p}function r(d,p){let f=1/0,u=1/0,g=1/0,x=-1/0,y=-1/0,w=-1/0;for(let H=d;H<p;H++){const N=n[H],Y=e[N],Z=e[N+1],E=e[N+2];Y<f&&(f=Y),Y>x&&(x=Y),Z<u&&(u=Z),Z>y&&(y=Z),E<g&&(g=E),E>w&&(w=E)}const k=o++;c(k);const _=k*6;if(s[_]=f,s[_+1]=u,s[_+2]=g,s[_+3]=x,s[_+4]=y,s[_+5]=w,p-d<=Vn)return l[k]=~d,a[k]=p,k;const A=x-f,m=y-u,B=w-g;if(A===0&&m===0&&B===0)return l[k]=~d,a[k]=d+4,k;const b=A>=m&&A>=B?0:m>=B?1:2,W=.5*(b===0?f+x:b===1?u+y:g+w);let v=d;for(let H=d;H<p;H++){const N=n[H];e[N+b]<W&&(n[H]=n[v],n[v++]=N)}(v===d||v===p)&&(v=d+p>>1);const I=r(d,v),P=r(v,p);return l[k]=I,a[k]=P,k}return r(0,t),{bounds:s,nodeA:l,nodeB:a}}function yn(e){let n=e&1023;return n=(n|n<<16)&50331903,n=(n|n<<8)&50393103,n=(n|n<<4)&51130563,n=(n|n<<2)&153391689,n>>>0}function Zn(e,n,t){let i=1/0,s=1/0,l=1/0,a=-1/0,o=-1/0,c=-1/0;for(let A=0;A<t;A++){const m=(n+A)*Se,B=e[m],b=e[m+1],W=e[m+2];B<i&&(i=B),B>a&&(a=B),b<s&&(s=b),b>o&&(o=b),W<l&&(l=W),W>c&&(c=W)}const r=a-i,d=o-s,p=c-l,f=r>0&&Number.isFinite(r)?1023.999999/r:0,u=d>0&&Number.isFinite(d)?1023.999999/d:0,g=p>0&&Number.isFinite(p)?1023.999999/p:0,x=new Uint32Array(t),y=new Uint32Array(t);for(let A=0;A<t;A++){const m=(n+A)*Se,B=Math.min(1023,Math.max(0,Math.floor((e[m]-i)*f))),b=Math.min(1023,Math.max(0,Math.floor((e[m+1]-s)*u))),W=Math.min(1023,Math.max(0,Math.floor((e[m+2]-l)*g)));x[A]=(yn(B)<<2|yn(b)<<1|yn(W))>>>0,y[A]=A}let w=y,k=new Uint32Array(t);const _=new Uint32Array(1024);for(let A=0;A<30;A+=10){_.fill(0);for(let b=0;b<t;b++)_[x[w[b]]>>>A&1023]++;let m=0;for(let b=0;b<1024;b++){const W=_[b];_[b]=m,m+=W}for(let b=0;b<t;b++){const W=w[b];k[_[x[W]>>>A&1023]++]=W}const B=w;w=k,k=B}return w}function tr(e,n,t=0){const i=e.length/Se;if(!i||!Number.isInteger(i)||i<=1)return{seeds:e,stereoRadii:n};const s=n?.length??0,l=i-s;if(l<0)return{seeds:e,stereoRadii:n};const a=Math.min(s,Math.max(0,t)),o=s-a;if(l<=1&&o<=1)return{seeds:e,stereoRadii:n};const c=new Float32Array(e.length),r=n?new Float32Array(n.length):void 0;if(l>1){const d=Zn(e,0,l);for(let p=0;p<l;p++){const f=d[p]*Se,u=p*Se;c[u]=e[f],c[u+1]=e[f+1],c[u+2]=e[f+2],c[u+3]=e[f+3],c[u+4]=e[f+4],c[u+5]=e[f+5]}}else l===1&&c.set(e.subarray(0,Se),0);if(n&&r){if(o>1){const d=Zn(e,l,o);for(let p=0;p<o;p++){const f=d[p],u=(l+f)*Se,g=(l+p)*Se;c[g]=e[u],c[g+1]=e[u+1],c[g+2]=e[u+2],c[g+3]=e[u+3],c[g+4]=e[u+4],c[g+5]=e[u+5],r[p]=n[f]}}else if(o===1){const d=l*Se;c.set(e.subarray(d,d+Se),d),r[0]=n[0]}if(a>0){const d=(i-a)*Se;c.set(e.subarray(d),d),r.set(n.subarray(o),o)}}return{seeds:c,stereoRadii:r}}function rr(e,n,t,i,s=0){const l=e.length/Se;if(!l||!Number.isInteger(l))throw new Error("Expected non-empty XYZRGB seed records.");if(!Number.isInteger(s)||s<0)throw new Error("Invalid background shell count.");const a=l-(t?.length??0);if(a<0)throw new Error("More stereo radii than Gaussian seeds.");const o=Math.min(t?.length??0,s),c=l-o;if(!(n>0&&Number.isFinite(n)))throw new Error("Invalid training scene extent.");for(let I=0;I<e.length;I++)if(!Number.isFinite(e[I]))throw new Error("Non-finite Gaussian seed.");const r=new Uint32Array(a);for(let I=0;I<a;I++)r[I]=I*Se;const d=a>1?nr(e,r,a):null,p=d?.bounds,f=d?.nodeA,u=d?.nodeB;let g=new Int32Array(64),x=new Float64Array(64);const y=new Float32Array(l*Ee),w=i?.15:.1,k=i?.45:.5,_=n*1e-6,A=n*w,m=n*k,B=n*16,b=i?.[0]??0,W=i?.[1]??0,v=i?.[2]??0;for(let I=0;I<l;I++){const P=I<a?r[I]:I*Se,H=e[P],N=e[P+1],Y=e[P+2],Z=i?Math.hypot(H-b,N-W,Y-v):0,E=i?Math.min(B,Math.max(A,.08*Z)):A,ie=i?Math.min(B,Math.max(m,.12*Z)):m;let re;if(t&&I>=a){if(re=t[I-a],!(re>0&&Number.isFinite(re)))throw new Error("Invalid stereo seed radius.");re=Math.min(ie,Math.max(_,re))}else{let z=1/0,j=1/0,h=1/0;if(d){let V=0;for(g[V]=0,x[V++]=0;V>0;){const ne=x[--V],ae=g[V];if(ne>=h)continue;const K=f[ae];if(K<0){const q=~K,U=u[ae];for(let ee=q;ee<U;ee++){const te=r[ee];if(te===P)continue;const ue=e[te]-H,se=e[te+1]-N,pe=e[te+2]-Y,xe=ue*ue+se*se+pe*pe;xe>=h||(xe<z?(h=j,j=z,z=xe):xe<j?(h=j,j=xe):h=xe)}continue}const le=K,M=u[ae],J=le*6,G=Math.max(0,p[J]-H,H-p[J+3]),T=Math.max(0,p[J+1]-N,N-p[J+4]),L=Math.max(0,p[J+2]-Y,Y-p[J+5]),S=G*G+T*T+L*L,C=M*6,X=Math.max(0,p[C]-H,H-p[C+3]),F=Math.max(0,p[C+1]-N,N-p[C+4]),Q=Math.max(0,p[C+2]-Y,Y-p[C+5]),O=X*X+F*F+Q*Q;if(V+2>g.length){const q=g.length*2,U=new Int32Array(q);U.set(g),g=U;const ee=new Float64Array(q);ee.set(x),x=ee}S<=O?(O<h&&(g[V]=M,x[V++]=O),S<h&&(g[V]=le,x[V++]=S)):(S<h&&(g[V]=le,x[V++]=S),O<h&&(g[V]=M,x[V++]=O))}}const D=a>=4?Math.sqrt((z+j+h)/3):a===3?Math.sqrt((z+j)/2):a===2?Math.sqrt(z):n*.01;re=Math.min(E,Math.max(_,D))}const $=Math.log(re),R=P/Se*Ee;y[R]=H,y[R+1]=N,y[R+2]=Y,y[R+3]=I>=c?er:Qt,y[R+4]=y[R+5]=y[R+6]=$,y[R+8]=1,y[R+12]=e[P+3],y[R+13]=e[P+4],y[R+14]=e[P+5]}return y}const ar=16e4,ir=3072,sr=Math.PI*(3-Math.sqrt(5));async function or(e,n,t){t.throwIfAborted();const i=n?.hasPoints()?n:null,s=i?.pointCount??e.points3D?.size??0;if(!s)throw new Error("Training needs sparse 3D points. Load points3D.bin or points3D.txt with the registered photos.");const l=Math.min(Oe()?8e4:ar,s),a=new Float32Array(6*l);if(i){const o=i.getPositions(),c=i.getColors();if(!o||!c)throw new Error("The sparse point buffers are unavailable. Reload the reconstruction.");for(let r=0;r<l;r++){const d=We(r,s,l)*3,p=r*6;a[p]=o[d],a[p+1]=o[d+1],a[p+2]=o[d+2],a[p+3]=c[d],a[p+4]=c[d+1],a[p+5]=c[d+2]}}else{let o=0,c=0,r=0;for(const d of e.points3D.values()){if(o===r){const p=c*6;if(a.set(d.xyz,p),a[p+3]=d.rgb[0]/255,a[p+4]=d.rgb[1]/255,a[p+5]=d.rgb[2]/255,++c===l)break;r=We(c,s,l)}++o%32768===0&&(await en(),t.throwIfAborted())}}for(let o=0;o<a.length;o+=6)for(let c=0;c<3;c++){const r=a[o+c+3];if(!Number.isFinite(a[o+c])||!(r>=0&&r<=1))throw new Error("Invalid sparse point coordinates or color. Check the loaded point cloud.")}return a}function mn(e){return kt(e)}function hn(e){if(!e.length)return[0,0,0];const n=e.map(({camera:l,center:a})=>a??mn(l));if(n.length>=8){const l=new Float64Array(n.length),a=new Float64Array(n.length),o=new Float64Array(n.length);for(let d=0;d<n.length;d++)l[d]=n[d][0],a[d]=n[d][1],o[d]=n[d][2];l.sort(),a.sort(),o.sort();const c=n.length>>1,r=d=>d.length&1?d[c]:.5*(d[c-1]+d[c]);return[r(l),r(a),r(o)]}let t=0,i=0,s=0;for(const[l,a,o]of n)t+=l,i+=a,s+=o;return[t/n.length,i/n.length,s/n.length]}function pt(e,n){const t=Math.floor(e.length/6);if(n.length>1){const a=n.map(({camera:f,center:u})=>u??mn(f)),[o,c,r]=hn(n);let d=0;if(a.length>=8){const f=new Float64Array(a.length);for(let u=0;u<a.length;u++)f[u]=Math.hypot(a[u][0]-o,a[u][1]-c,a[u][2]-r);f.sort(),d=f[Math.min(f.length-1,Math.floor(.95*(f.length-1)))]}else for(const[f,u,g]of a)d=Math.max(d,Math.hypot(f-o,u-c,g-r));let p=1e-6*Math.hypot(o,c,r);if(t>0){const f=new Float64Array(Math.min(4096,t));for(let g=0;g<f.length;g++){const x=6*We(g,t,f.length);f[g]=Math.hypot(e[x]-o,e[x+1]-c,e[x+2]-r)}f.sort();const u=f[f.length-1>>1];u>0&&(p=Math.max(p,.02*u))}if(d>p)return 1.1*d}if(t>0){const a=new Float32Array(Math.min(4096,t)),o=a.length>=4?Math.max(1,Math.floor(a.length*.05)):0;let c=0;for(let r=0;r<3;r++){for(let p=0;p<a.length;p++)a[p]=e[6*We(p,t,a.length)+r];a.sort();const d=a[a.length-1-o]-a[o];c+=d*d}if(c>0)return .5*Math.sqrt(c)}const[i,s,l]=e;for(const{camera:a}of n){const o=Math.hypot(a[0]*i+a[1]*s+a[2]*l+a[3],a[4]*i+a[5]*s+a[6]*l+a[7],a[8]*i+a[9]*s+a[10]*l+a[11]);if(o>0)return o}}function lr(e,n){const t=pt(e,n);if(t!==void 0)return t;throw new Error("The points and cameras coincide. Load a reconstruction with nonzero scene extent.")}function cr(e,n,t){if(e.views.length<4||n<200||!(e.extent>0&&Number.isFinite(e.extent))||e.seeds.length<6)return e;for(const M of e.views)if(M.width<=0||M.height<=0||M.rgba.byteLength<M.width*M.height*4)return e;const i=Math.floor(e.seeds.length/6),s=ir,l=t&&t>0?Math.min(cn(),t):cn();if(i+s>l)return e;const[a,o,c]=hn(e.views),r=new Float64Array(Math.min(4096,i));for(let M=0;M<r.length;M++){const J=6*We(M,i,r.length);r[M]=Math.hypot(e.seeds[J]-a,e.seeds[J+1]-o,e.seeds[J+2]-c)}r.sort();const d=r[Math.min(r.length-1,Math.floor(.95*(r.length-1)))],p=r[Math.min(r.length-1,Math.floor(.99*(r.length-1)))];if(p<2.8*e.extent||d<2*e.extent)return e;const f=Math.max(8*e.extent,Math.min(24*e.extent,1.15*p)),u=.078*f,g=Math.max(1e-4,.005*e.extent),x=32,y=24,w=24,k=new Uint32Array(e.views.length*w),_=.5*f,A=Math.min(8192,i),m=new Float32Array(A*3);let B=0;for(let M=0;M<A;M++){const J=6*We(M,i,A),G=e.seeds[J],T=e.seeds[J+1],L=e.seeds[J+2];if(Math.hypot(G-a,T-o,L-c)>=_)continue;const S=B*3;m[S]=G,m[S+1]=T,m[S+2]=L,B++}for(let M=0;M<e.views.length;M++){const J=e.views[M],G=J.camera,T=M*w,L=x/J.width,S=y/J.height;for(let C=0;C<B;C++){const X=C*3,F=m[X],Q=m[X+1],O=m[X+2],q=G[8]*F+G[9]*Q+G[10]*O+G[11];if(q<=g)continue;const U=G[0]*F+G[1]*Q+G[2]*O+G[3],ee=G[4]*F+G[5]*Q+G[6]*O+G[7],te=G[12]*(U/q)+G[14],ue=G[13]*(ee/q)+G[15];if(te>=0&&te<J.width&&ue>=0&&ue<J.height){const se=Math.min(x-1,Math.floor(te*L)),pe=Math.min(y-1,Math.floor(ue*S));k[T+pe]|=1<<se>>>0}}}const b=M=>{M.sort((G,T)=>G-T);const J=M.length>>1;return M.length&1?M[J]:.5*(M[J-1]+M[J])},W=new Float64Array(s*3),v=new Float32Array(s*3),I=new Uint8Array(s);let P=0;const H=[],N=[],Y=[],Z=[],E=[],ie=[],re=[],$=[],R=[],z=[],j=[];for(let M=0;M<s;M++){const J=1-2*(M+.5)/s,G=Math.sqrt(Math.max(0,1-J*J)),T=sr*M,L=Math.cos(T)*G,S=J,C=Math.sin(T)*G;W[M*3]=L,W[M*3+1]=S,W[M*3+2]=C;const X=a+f*L,F=o+f*S,Q=c+f*C;H.length=0,N.length=0,Y.length=0,Z.length=0,E.length=0,ie.length=0,re.length=0,$.length=0;for(let O=0;O<e.views.length;O++){const q=e.views[O],U=q.camera,ee=U[8]*X+U[9]*F+U[10]*Q+U[11];if(ee<=g)continue;const te=U[0]*X+U[1]*F+U[2]*Q+U[3],ue=U[4]*X+U[5]*F+U[6]*Q+U[7],se=U[12]*(te/ee)+U[14],pe=U[13]*(ue/ee)+U[15];if(se>=0&&se<q.width&&pe>=0&&pe<q.height){const he=(Math.floor(pe)*q.width+Math.floor(se))*4,ve=q.rgba[he],fe=q.rgba[he+1],Ue=q.rgba[he+2],de=Math.min(x-1,Math.floor(se*(x/q.width))),be=Math.min(y-1,Math.floor(pe*(y/q.height)));(k[O*w+be]&1<<de>>>0)!==0||(H.push(ve),N.push(fe),Y.push(Ue)),$.push(Z.length),Z.push(ve),E.push(fe),ie.push(Ue),re.push(.2126*ve+.7152*fe+.0722*Ue)}}if(H.length>0){const O=.00392156862745098;v[M*3]=Math.min(.995,Math.max(.005,b(H)*O)),v[M*3+1]=Math.min(.995,Math.max(.005,b(N)*O)),v[M*3+2]=Math.min(.995,Math.max(.005,b(Y)*O)),I[M]=1,P++}else if($.length>0){$.sort((U,ee)=>re[ee]-re[U]);const O=Math.max(1,Math.ceil($.length*.5));R.length=0,z.length=0,j.length=0;for(let U=0;U<O;U++){const ee=$[U];R.push(Z[ee]),z.push(E[ee]),j.push(ie[ee])}const q=1/255;v[M*3]=Math.min(.995,Math.max(.005,b(R)*q)),v[M*3+1]=Math.min(.995,Math.max(.005,b(z)*q)),v[M*3+2]=Math.min(.995,Math.max(.005,b(j)*q)),I[M]=1,P++}}const h=5,D=new Float64Array(h),V=new Int32Array(h);for(let M=0;M<s;M++){if(I[M])continue;if(P===0){v[M*3]=.5,v[M*3+1]=.5,v[M*3+2]=.5;continue}const J=W[M*3],G=W[M*3+1],T=W[M*3+2],L=Math.min(h,P);for(let O=0;O<L;O++)D[O]=-1/0,V[O]=0;let S=2;const C=O=>{if(!I[O])return;const q=J*W[O*3]+G*W[O*3+1]+T*W[O*3+2];if(q<=D[L-1])return;let U=L-1;for(;U>0&&q>D[U-1];)D[U]=D[U-1],V[U]=V[U-1],U--;D[U]=q,V[U]=O,D[L-1]>=-1&&(S=Math.sqrt(Math.max(0,2*(1-D[L-1])))+1e-12)};for(let O=M-1;O>=0&&!(W[O*3+1]-G>S);O--)C(O);for(let O=M+1;O<s&&!(G-W[O*3+1]>S);O++)C(O);let X=0,F=0,Q=0;for(let O=0;O<L;O++){const q=V[O]*3;X+=v[q],F+=v[q+1],Q+=v[q+2]}v[M*3]=X/L,v[M*3+1]=F/L,v[M*3+2]=Q/L}const ne=new Float32Array((i+s)*6);ne.set(e.seeds.subarray(0,i*6),0);let ae=i*6;for(let M=0;M<s;M++,ae+=6)ne[ae]=a+f*W[M*3],ne[ae+1]=o+f*W[M*3+1],ne[ae+2]=c+f*W[M*3+2],ne[ae+3]=v[M*3],ne[ae+4]=v[M*3+1],ne[ae+5]=v[M*3+2];const K=e.stereoRadii?.length??0,le=new Float32Array(K+s);return e.stereoRadii&&le.set(e.stereoRadii,0),le.fill(u,K),{...e,seeds:ne,stereoRadii:le,shellCount:s}}const ur=1600,Rn=100,gt=16,un=128,De=`
const DENSIFY_EVERY = ${Rn}u;
const PROJECTION_GROUP = ${un}u;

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
const GRADIENT_WORDS = ${gt}u;
struct Gradient { values: array<atomic<i32>, GRADIENT_WORDS> }

fn shortRamp(step: u32, steps: u32) -> f32 {
  let t = clamp((f32(step) / f32(steps) - 0.65) / 0.35, 0.0, 1.0);
  return 0.5 - 0.5 * cos(3.14159265359 * t);
}
`,Me=Ee*4,Ie=Tn*4,Ke=je*4,Ge=16,fr=12,Ce=176,Xe=92,dr=gt*4,pr=8,gr=8,mr=8,hr=50;function fn(e,n,t,i,s,l){const a=e.createPipelineLayout({label:n,bindGroupLayouts:[e.createBindGroupLayout({label:n,entries:s.map(({binding:o,type:c,dynamic:r})=>({binding:o,visibility:GPUShaderStage.COMPUTE,buffer:{type:c,hasDynamicOffset:!!r}}))})]});return e.createComputePipelineAsync({label:n,layout:a,compute:{module:t,entryPoint:i,...l?{constants:l}:{}}})}function dn(e,n,t,i){const s=n.getBindGroupLayout(0),l=new WeakMap,a=new WeakMap,o=t.findIndex(f=>f.type==="uniform"&&f.dynamic),c=t.findIndex(f=>f.dynamic&&f.type!=="uniform"),r=o>=0?t[o]:void 0,d=c>=0?t[c]:void 0;function p(f,u){return e.createBindGroup({label:i,layout:s,entries:t.map(g=>{const x=g===r?f:u&&g===d?u:g.buffer,y=g.size!==void 0?{buffer:x,offset:0,size:g.size}:{buffer:x};return{binding:g.binding,resource:y}})})}return{get(f,u){if(c<0||!u){const y=o>=0?f:t[0].buffer;let w=l.get(y);return w||(w=p(f),l.set(y,w)),w}let g=a.get(f);g||(g=new WeakMap,a.set(f,g));let x=g.get(u);return x||(x=p(f,u),g.set(u,x)),x}}}async function Wn(e,n,t,i,s,l,a=t){const o=i.some(p=>p.type==="uniform"&&p.dynamic),c=o?await fn(e,a,n,t,i,l):await e.createComputePipelineAsync({label:a,layout:"auto",compute:{module:n,entryPoint:t,...l?{constants:l}:{}}}),r=o?dn(e,c,i,a):void 0,d=o?void 0:e.createBindGroup({layout:c.getBindGroupLayout(0),entries:i.map(p=>({binding:p.binding,resource:{buffer:p.buffer}}))});return(p,f)=>{p.setPipeline(c),r?p.setBindGroup(0,r.get(f?.buffer??s),[f?.offset??0]):p.setBindGroup(0,d)}}function Qe(e,n){typeof n=="number"?e.dispatchWorkgroups(Math.ceil(n/un)):e.dispatchWorkgroupsIndirect(n,Ge)}function mt(){return Oe()?At*Ke:Math.min(kn*Ke,4*Bt().cacheBytes)}function vr(e){const n=mt(),t={},i=Math.min(e.maxBufferSize,Math.max(gn(),n));i>Dn.maxBufferSize&&(t.maxBufferSize=i);const s=Math.min(e.maxStorageBufferBindingSize,n);return s>Dn.maxStorageBufferBindingSize&&(t.maxStorageBufferBindingSize=s),!Oe()&&typeof e.maxStorageBuffersPerShaderStage=="number"&&e.maxStorageBuffersPerShaderStage>=10&&e.maxStorageBuffersPerShaderStage>mr&&(t.maxStorageBuffersPerShaderStage=Math.min(e.maxStorageBuffersPerShaderStage,12)),Object.keys(t).length>0?{requiredLimits:t}:{}}function yr(e,n,t,i=ur,s,l){if(!Number.isInteger(n)||n<1||!t.length)throw new Error("Training requires a sparse point cloud and registered photos.");let a=0,o=0,c=0;for(const{width:Y,height:Z,rgba:E}of t){if(Math.ceil(Y/2)*Math.ceil(Z/2)>=511.5*2048)throw new Error("Training photos exceed the gradient range. Downsample them without cropping.");a=Math.max(a,Math.ceil(Y/16)*Math.ceil(Z/16)),o=Math.max(o,E.byteLength),c+=Y*Z}const r=ct(s?{...s,steps:i}:{steps:i}),d=nn(i,r),p=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize);if(a*64*96>p)throw new Error("Training photos exceed this GPU’s raster buffer limit. Downsample them without cropping.");const f=Math.min(i,d.densifyTo)<d.densifyFrom+d.densifyEvery?n:n+2*c,u=r.maxGaussians>0?Math.min(kn,r.maxGaussians):kn,g=Math.min(mt(),p),x=Math.min(f,u,Math.floor(g/Ke));if(n>x)throw new Error(`This GPU can train at most ${x} Gaussians. Reduce the initial point cloud.`);const w=(e.limits?.maxStorageBuffersPerShaderStage??8)>=10&&x*Ie<=p,k=r.batchViews??0;let _=1;w&&(k===0?_=1:k>1&&t.length>=k&&(_=k));const A=[];function m(Y){const Z=e.createBuffer(Y);return A.push(Z),Z}const B=GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,b=(Y,Z)=>m({label:Y,size:Z,usage:B}),W=r.shDegree===0?Ie:x*Ie,v=l??e.adapterInfo,I=typeof v?.subgroupMinSize=="number"?v.subgroupMinSize:0,P=typeof v?.subgroupMaxSize=="number"?v.subgroupMaxSize:0,H=Math.ceil(x/un)*un,N=t.length>1&&i*_>t.length;return{device:e,capacity:x,maxTiles:a,shDegree:r.shDegree,ssimWeight:d.ssimWeight,batchViews:_,photoBytes:o,createBuffer:m,subgroupMinSize:I,subgroupMaxSize:P,destroyScratch(){for(const Y of A)Y.destroy();A.length=0},frame:m({label:"Training frame",size:Ce,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST}),params:e.createBuffer({label:"Training Gaussians",size:x*Me,usage:B}),bands:e.createBuffer({label:r.shDegree===0?"Training SH (unused)":"Training SH2",size:W,usage:B}),projected:b("Projected Gaussians",x*48),gradients:b("Screen gradients",x*dr),target:b(N?"Training target (unused)":"Training target",N?64:o),stats:m({label:"Training statistics and live dispatch",size:Ge+fr,usage:B|GPUBufferUsage.INDIRECT}),activeIds:m({label:"Active projected Gaussian indices",size:H*4,usage:GPUBufferUsage.STORAGE}),activeDispatch:m({label:"Active projected Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST})}}function br(e){const n=Uint32Array.from({length:e},(i,s)=>s);let t=42;return i=>{const s=(i-1)%e;if(s===0)for(let l=e-1;l>0;l--){t=Math.imul(t,1664525)+1013904223>>>0;const a=Math.floor(t*(l+1)/4294967296),o=n[l];n[l]=n[a],n[a]=o}return n[s]}}function an(e,n){return Math.ceil(e/n)*n}function wr({device:e,target:n,photoBytes:t,createBuffer:i,batchViews:s},l,a){const o=gn(),c=Math.min(e.limits.maxStorageBufferBindingSize,e.limits.maxBufferSize),r=Math.max(256,e.limits.minStorageBufferOffsetAlignment);let d=a*s>l.length?l.length:0,p=0;for(let A=0;A<d;A++)p+=an(l[A].rgba.byteLength,r);const f=!d||p>o,u=an(t,r),g=Oe()?gr:hr,x=Math.max(1,Math.floor((f?Math.min(a*s,pr,Math.max(1,Math.floor(o/u))):Math.min(a*s,g))/s)),y=f?x*s:0;for(;d&&p+y*u>o;)p-=an(l[--d].rgba.byteLength,r);const w=d+y,k=new Array(w),_=new Uint32Array(w);if(w===1&&n.size>=t)k[0]=n;else{let A=0;for(;A<w;){let m=A,B=0;for(;m<w;){const I=m<d?l[m].rgba.byteLength:t,P=an(B,r);if(P+Math.max(I,t)>c)break;_[m++]=P,B=P+I}const b=m-1<d?l[m-1].rgba.byteLength:t,W=_[m-1]+Math.max(b,t),v=i({label:"Training photos",size:W,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST});k.fill(v,A,m),A=m}}return{cached:d,maxBatchSteps:x,pages:k,offsets:_}}function bn(e){let n=e>>>0;return n=(n^61^n>>>16)>>>0,n=Math.imul(n,9)>>>0,n=(n^n>>>4)>>>0,n=Math.imul(n,668265261)>>>0,n=(n^n>>>15)>>>0,n}function xr(e,{views:n,extent:t,seeds:i},s,l=!1,a=nn(s),o){const{device:c,target:r}=e,d=o?.initialCount??Math.floor(i.length/6),p=n.length>1,f=p?hn(n):[0,0,0],u=p&&s>=200,g=o?.bgColorOverride,x=n.reduce((h,D)=>h+D.width*D.height,0)/Math.max(1,n.length),y=Math.min(s>=5e3?4.8:3.4,.35+.34*Math.sqrt(n.length)),w=Math.min(e.capacity,Math.max(d,d+Math.round(x*y))),k=br(n.length),{cached:_,maxBatchSteps:A,pages:m,offsets:B}=wr(e,n,s),b=Math.max(256,c.limits.minUniformBufferOffsetAlignment),W=l?new Uint8Array(0):void 0,v=e.batchViews,I=new ArrayBuffer(b*A*v),P=new Float32Array(I),H=new Uint32Array(I),N=GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST,Y=e.createBuffer({label:"Frame batch",size:I.byteLength,usage:N});let Z=-1,E={buffer:r,offset:0};function ie(h,D,V,ne,ae=!1){return $(h,D,V,(V-1)*v+1,1,ne,ae)}function re(h,D,V,ne,ae,K){return $(h,D,V,(V-1)*ae+ne+1,1/ae,K,!0)}function $(h,D,V,ne,ae,K,le){if(!le&&r.size<e.photoBytes)throw new Error("Non-batched beginStep requires a full-size target buffer.");const M=k(ne),J=n[M],{width:G,height:T,camera:L,rgba:S}=J,C=M<_;if(M!==Z||!le||!C){const U=C?M:_+D,ee=m[U],te=B[U];(!C||M!==Z&&ne<=n.length)&&(c.queue.writeBuffer(ee,te,S.buffer,S.byteOffset,S.byteLength),W&&C&&(J.rgba=W)),!le&&ee!==r&&(!C||M!==Z)&&h.copyBufferToBuffer(ee,te,r,0,G*T*4),E={buffer:ee,offset:te},Z=M}const X=D*b,F=X/4;P.set(L,F),H[F+16]=G,H[F+17]=T,H[F+18]=e.capacity,H[F+19]=V,H[F+20]=s,P[F+22]=t,H[F+24]=a.densifyFrom,H[F+25]=a.densifyTo,H[F+26]=a.resetEvery,H[F+27]=a.structureEvery,H[F+28]=a.blendPruneFrom,H[F+29]=a.sh1Start,H[F+30]=a.sh2Start,H[F+31]=a.shDegree,P[F+32]=a.effectiveLrScale,P[F+33]=a.densifyGradThreshold,P[F+34]=a.ssimWeight;let Q=0;if(e.capacity>4096&&a.densifyTo>a.densifyFrom&&V>a.densifyFrom&&V<=a.densifyTo){const U=Math.max(1,Math.floor((a.densifyTo-a.densifyFrom)/a.densifyEvery)),te=Math.min(U,Math.max(1,Math.ceil((V-a.densifyFrom)/a.densifyEvery)))/U,ue=1-(1-te)*(1-te),se=.5*te+.5*ue;Q=Math.min(e.capacity,Math.max(d,Math.round(d+(w-d)*se)))}H[F+35]=Q,P[F+36]=f[0],P[F+37]=f[1],P[F+38]=f[2],P[F+39]=p?1:0,g?(P[F+40]=g[0],P[F+41]=g[1],P[F+42]=g[2]):u&&V<=Math.max(a.densifyTo,Math.floor(s*.8))?(P[F+40]=bn(V*3+1)/4294967296,P[F+41]=bn(V*3+2)/4294967296,P[F+42]=bn(V*3+3)/4294967296):(P[F+40]=0,P[F+41]=0,P[F+42]=0),P[F+43]=ae;const O=typeof K=="number";if(O?(H[F+23]=K,le||h.copyBufferToBuffer(Y,X,e.frame,0,Ce)):(h.copyBufferToBuffer(Y,X,e.frame,0,Xe),h.copyBufferToBuffer(Y,X+Xe+4,e.frame,Xe+4,Ce-Xe-4)),!le)return h.clearBuffer(e.stats,0,8),J;const q=O?{buffer:Y,offset:X}:{buffer:e.frame,offset:0};return{...J,frame:q,photo:E}}function R(h){c.queue.writeBuffer(Y,0,I,0,h*b)}function z(h,D){R(D),c.queue.submit([h])}function j(h,D){z(h.finish(),D)}return{beginStep:ie,beginMicroStep:re,submit:j,submitCommands:z,flushUniforms:R,maxBatchSteps:A}}const Sr=24,_r=120,kr=200,Ar=60;function Br(e,n=!1,t=!1){const i=n||t?Sr:_r,s=t?Ar:kr;let l=1,a=0,o=0;return(c,r,d)=>{const p=r+o,f=d!==void 0&&d>0&&d<=p+1,u=f?d/c:Math.max(1,p)/(c+a);a=c,o=r;const g=Math.round((f?i:s)/u),x=Math.max(1,Math.floor(l/2));return l=Math.min(e,l*(f&&!t?4:2),Math.max(x,g)),l}}function Rr(e){if(!e.features.has("timestamp-query"))return;const n=2*BigUint64Array.BYTES_PER_ELEMENT,t=e.createQuerySet({type:"timestamp",count:2}),i=e.createBuffer({label:"Training timestamps",size:n,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC});return{bytes:n,begin:{timestampWrites:{querySet:t,beginningOfPassWriteIndex:0}},resolve(s,l){s.resolveQuerySet(t,0,2,i,0),s.copyBufferToBuffer(i,0,l,Ge,n)},elapsedMs(s){const l=new BigUint64Array(s,Ge,2);if(l[0]!==0n)return Number(l[1]-l[0])/1e6},destroy(){i.destroy(),t.destroy()}}}const zr=`// Rows of the world-to-camera rotation; the three w lanes hold the world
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
`,Pr=28,Ir=16,Er=256e3,Cr=12e4,Re=3,zn=20,me=["anchor","partner","witness"],qe=me.length*zn+8,$n="colmap-gaussian-stereo",Mr=`
@group(0) @binding(0) var lumaSrc: texture_2d<f32>;
@vertex fn convertLumaVS(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4f {
  let x = f32((idx << 1u) & 2u);
  let y = f32(idx & 2u);
  return vec4f(x * 2.0 - 1.0, 1.0 - y * 2.0, 0.0, 1.0);
}
@fragment fn convertLumaFS(@builtin(position) pos: vec4f) -> @location(0) vec4f {
  let c = textureLoad(lumaSrc, vec2i(pos.xy), 0).rgb;
  return vec4f(dot(c, vec3f(0.299, 0.587, 0.114)), 0.0, 0.0, 1.0);
}`;function Or(e,n,t){const i=new Map,s=new Uint32Array(e.length*me.length);let l=0,a=0;for(let p=e.length-1;p>=0;p--)for(let f=0;f<me.length;f++){const{view:u}=e[p][me[f]];l=Math.max(l,u.width),a=Math.max(a,u.height);const g=p*me.length+f;s[g]=i.get(u)??s.length,i.set(u,g)}const o=l*a*6,c=Math.min(t,Math.floor(n/o));if(c<me.length)throw new Error("Stereo photos exceed the GPU cache budget. Downsample them without cropping.");const r=[],d=[];for(let p=0;p<s.length;p+=me.length){const f=p+me.length;for(let u=p;u<f;u++){let g=r.indexOf(u);const x=g<0;if(x){const y=Math.max(...r);g=r.length<c&&y<s.length?r.length:r.indexOf(y)}r[g]=-1,d.push({layer:g,upload:x})}for(let u=p;u<f;u++)r[d[u].layer]=s[u]}return{width:l,height:a,layerBytes:o,layers:r.length,uniquePhotos:i.size,uses:d}}function Pn(e,n,t){const i=e.camera,s=n.camera,l=e.center[0]-n.center[0],a=e.center[1]-n.center[1],o=e.center[2]-n.center[2];return(l*l+a*a+o*o)/(t*t)+(i[8]-s[8])**2+(i[9]-s[9])**2+(i[10]-s[10])**2}function Jn(e,n,t,i){let s,l=1/0,a=!1,o=!1;const c=n.camera;for(const r of e){const d=r.camera,p=c[8]*d[8]+c[9]*d[9]+c[10]*d[10];if(p<.5||Pn(n,r,t)<1e-8||i&&Pn(i,r,t)<1e-8)continue;const f=(r.center[0]-n.center[0])/t,u=(r.center[1]-n.center[1])/t,g=(r.center[2]-n.center[2])/t,x=Math.max(Math.abs(c[0]*f+c[1]*u+c[2]*g),Math.abs(c[4]*f+c[5]*u+c[6]*g)),y=x>.01&&x>Math.abs(c[8]*f+c[9]*u+c[10]*g),w=p>=.78,k=y&&w?2:y?1:0,_=a&&o?2:a?1:0,A=Math.abs(x-.06)+2*(1-p);(k===_?A<l:k>_)&&(s=r,l=A,a=y,o=w)}return s&&{pose:s,transverse:a,stereoAlign:o}}function ht(e,n){const t=[];if(e.length<me.length)return t;for(const o of e){const c=Jn(e,o,n);if(!c)continue;const r=Jn(e,o,n,c.pose);if(!r)continue;const d=c.transverse&&r.transverse&&c.stereoAlign&&r.stereoAlign?20*n:0;t.push({anchor:o,partner:c.pose,witness:r.pose,maxDepth:d})}const i=Oe()?Ir:Pr;if(t.length<=i)return t;const s=[],l=new Float64Array(t.length).fill(1/0);let a=0;for(;s.length<i;){const o=t[a];s.push(o);let c=0;for(let r=0;r<t.length;r++)l[r]=Math.min(l[r],Pn(o.anchor,t[r].anchor,n)),l[r]>c&&(c=l[r],a=r);if(c<1e-8)break}return s}function Lr({poses:e,seeds:n,extent:t}){let i=0,s=0,l=0;for(const{center:r}of e)i+=r[0],s+=r[1],l+=r[2];i/=e.length,s/=e.length,l/=e.length;const a=new Float32Array(Math.min(4096,n.length/6));for(let r=0;r<a.length;r++){const d=6*We(r,n.length/6,a.length);a[r]=Math.hypot(n[d]-i,n[d+1]-s,n[d+2]-l)}a.sort();const o=a[a.length>>1],c=a[Math.floor(.99*a.length)];return[i,s,l,Math.max(4*t,Math.min(1.25*c,Math.max(10*t,2*o)))]}function Kn(e,n){let t=0,i=0,s=n?0:e;return()=>t++!==s?!1:(s=++i<n?We(i,e,n):e,!0)}async function Tr(e,n,t,i,s,l,a){if(a<=0)return{seeds:e};let o=0,c=0;for(let m=0;m<t.length;m++)t[m]>0?o++:t[m]<0&&c++;const r=Math.min(o,Math.max(Math.floor(a*.55),a-c)),d=Math.min(c,a-r);if(!r&&!d)return{seeds:e};const p=Kn(o,r),f=Kn(c,d),u=new Float32Array(e.length+6*(r+d));u.set(e);const g=new Float32Array(r+d),x=.45*i,y=16*i,w=d?Math.min(8,Math.max(2.5,1.8*Math.sqrt(c/d))):0;let k=0,_=e.length,A=0;for(let m=0;m<n.length;m++){m&&m%8===0&&(await en(),l.throwIfAborted());const{anchor:{view:B,center:b},columns:W,rows:v}=n[m],{camera:I,width:P,rgba:H}=B,N=Math.sqrt(I[12]*I[13]);for(let Y=Re;Y<=v*Re;Y+=Re){const Z=(Y+.5-I[15])/I[13];for(let E=Re;E<=W*Re;E+=Re){const ie=t[k++];if(!ie||!(ie>0?p():f()))continue;const re=(E+.5-I[14])/I[12],$=Math.abs(ie),R=(Y*P+E)*4;for(let h=0;h<3;h++)u[_+h]=b[h]+$*(I[h]*re+I[4+h]*Z+I[8+h]),u[_+3+h]=H[R+h]/255;const z=Math.hypot(u[_]-s[0],u[_+1]-s[1],u[_+2]-s[2]),j=Math.min(y,Math.max(x,.12*z));g[A++]=Math.min(j,Math.max(i*1e-6,(ie>0?1.5:w)*$/N)),_+=6}}}return{seeds:u,stereoRadii:g}}function vt(e){return e.width>Re*2&&e.height>Re*2}function Gr(e,n,t){if(e.length<=me.length||!n.length||t!==void 0&&t<=0)return;const i=[];for(let o=0;o<e.length;o++){const c=Rt(e[o]);if(!c)return;i.push({index:o,camera:c,center:mn(c)})}const s=pt(n,i);if(s===void 0)return;const l=ht(i,s);if(!l.length||l.length===e.length)return;const a=new Set;for(const o of l)for(const c of me)a.add(o[c].index);if(a.size!==e.length)return{indices:[...a].sort((o,c)=>o-c),extent:s,run(o,c,r){return yt(o,{seeds:n,extent:s,poses:i,selected:l},c,r,t)}}}async function Wr(e,n,t,i){t.throwIfAborted();const{views:s,seeds:l,extent:a}=n;if(i!==void 0&&i<=0)return{seeds:l};const o=[];if(s.length>=me.length&&l.length)for(let r=0;r<s.length;r++){if(!vt(s[r]))continue;const{camera:d}=s[r];o.push({index:r,camera:d,center:mn(d)})}const c=ht(o,a);return yt(e,{seeds:l,extent:a,poses:o,selected:c},r=>s[r],t,i)}function Dr(e,n){let t=0,i=0,s;return{get fences(){return i},async pace(l,a,o){if(t+l>n){a(),s&&(await Be(s,o),o.throwIfAborted());const c=e.onSubmittedWorkDone();c.catch(()=>{}),s=c,t=0,i++}t+=l}}}async function yt(e,n,t,i,s){i.throwIfAborted(),performance.clearMeasures($n);const{seeds:l,selected:a}=n,o=Oe(),c=Math.max(0,Math.min(o?Cr:Er,s??1/0));if(!a.length||c<=0)return{seeds:l};const r=performance.now(),d=({index:v,center:I})=>({view:t(v),center:I}),p=a.map(({anchor:v,partner:I,witness:P,maxDepth:H})=>{const N=d(v),Y=Math.floor((N.view.width-Re-1)/Re),Z=Math.floor((N.view.height-Re-1)/Re);return{anchor:N,partner:d(I),witness:d(P),columns:Y,rows:Z,maxDepth:H}}),f=gn(),u=Or(p,f,e.limits.maxTextureArrayLayers);let g=0,x=0;for(const{columns:v,rows:I}of p)g=Math.max(g,v*I),x+=v*I;const{STORAGE:y,COPY_DST:w,COPY_SRC:k,MAP_READ:_,UNIFORM:A}=GPUBufferUsage,m=e.createBuffer({label:"Stereo readback",size:x*4,usage:_|w}),B=[];function b(){for(const v of B)v.destroy();B.length=0}function W(v,I,P){const H=e.createBuffer({label:v,size:I,usage:P});return B.push(H),H}try{const v=e.createTexture({label:"Stereo photos",format:"rgba8unorm",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.COPY_DST,size:[u.width,u.height,u.layers]});B.push(v);const I=e.createTexture({label:"Stereo luma",format:"r16float",usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.RENDER_ATTACHMENT,size:[u.width,u.height,u.layers]});B.push(I);const P=qe*4,H=e.limits.minUniformBufferOffsetAlignment||256,N=Math.ceil(P/H)*H,Y=W("Stereo cameras",p.length*N,A|w),Z=W("Stereo sparse points",l.byteLength,y|w),E=W("Sparse coverage",g*4,y|w),ie=W("Stereo depth and disparity",g*8,y|w),re=W("Stereo depth samples",x*4,y|k),$=W("Stereo forward candidates",g*20,y),R=W("Stereo candidate count",4,y|w),z=W("Stereo backward indirect",12,y|GPUBufferUsage.INDIRECT),j=[{buffer:Y,size:P},v.createView({dimension:"2d-array"}),e.createSampler({magFilter:"linear",minFilter:"linear"}),{buffer:Z},{buffer:E},{buffer:ie},{buffer:re},I.createView({dimension:"2d-array"}),{buffer:$},{buffer:R},{buffer:z},{buffer:R},{buffer:$}],h=e.createShaderModule({label:"Calibrated stereo",code:`const STRIDE = ${Re}u;
${zr}`}),D=e.createShaderModule({label:"Stereo luma convert",code:Mr}),V=e.createBindGroupLayout({entries:[{binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{viewDimension:"2d"}}]}),ne=e.createRenderPipelineAsync({label:"convertLuma",layout:e.createPipelineLayout({bindGroupLayouts:[V]}),vertex:{module:D,entryPoint:"convertLumaVS"},fragment:{module:D,entryPoint:"convertLumaFS",targets:[{format:"r16float"}]},primitive:{topology:"triangle-list"}}),ae=Array.from({length:u.layers},(de,be)=>e.createBindGroup({layout:V,entries:[{binding:0,resource:v.createView({dimension:"2d",baseArrayLayer:be,arrayLayerCount:1})}]})),K=Array.from({length:u.layers},(de,be)=>I.createView({dimension:"2d",baseArrayLayer:be,arrayLayerCount:1}));async function le(de,...be){const ke=GPUShaderStage.COMPUTE,Pe=be.includes(0),Le=e.createBindGroupLayout({entries:be.map(oe=>oe===0?{binding:oe,visibility:ke,buffer:{type:"uniform",hasDynamicOffset:!0}}:oe===1||oe===7?{binding:oe,visibility:ke,texture:{viewDimension:"2d-array"}}:oe===2?{binding:oe,visibility:ke,sampler:{type:"filtering"}}:{binding:oe,visibility:ke,buffer:{type:oe===3||oe===11||oe===12?"read-only-storage":"storage"}})}),ge=await e.createComputePipelineAsync({label:de,layout:e.createPipelineLayout({bindGroupLayouts:[Le]}),compute:{module:h,entryPoint:de}});i.throwIfAborted();const we=e.createBindGroup({layout:Le,entries:be.map(oe=>({binding:oe,resource:j[oe]}))});return{dispatch(oe,Ae,ce,ye=1){oe.setPipeline(ge),Pe?oe.setBindGroup(0,we,[Ae]):oe.setBindGroup(0,we),oe.dispatchWorkgroups(ce,ye)},dispatchIndirect(oe,Ae,ce){oe.setPipeline(ge),Pe?oe.setBindGroup(0,we,[Ae]):oe.setBindGroup(0,we),oe.dispatchWorkgroupsIndirect(ce,0)}}}const[M,J,G,T,L,S]=await Be(Promise.all([ne,le("projectSparse",0,3,4),le("matchForward",0,1,2,5,7,8,9),le("prepareBackward",10,11),le("matchBackward",0,2,5,7,11,12),le("selectDepth",0,1,2,4,5,6)]),i);i.throwIfAborted();const C=new ArrayBuffer(p.length*N),X=Lr(n),F=e.queue;F.writeBuffer(Z,0,l.buffer,l.byteOffset,l.byteLength);let Q=0;for(let de=0;de<p.length;de++){const be=p[de],{columns:ke,rows:Pe,maxDepth:Le}=be,ge=de*N,we=new Float32Array(C,ge,qe),oe=new Uint32Array(C,ge,qe);we.set(X,me.length*zn);for(let Ae=0;Ae<me.length;Ae++){const{layer:ce}=u.uses[de*me.length+Ae],{center:ye,view:{width:Ne,height:Te,camera:ze}}=be[me[Ae]],Fe=Ae*zn;we.set(ze,Fe);for(let He=0;He<3;He++)we[Fe+4*He+3]=ye[He];we[Fe+16]=Ne,we[Fe+17]=Te,oe[Fe+18]=ce}oe[qe-4]=ke,oe[qe-3]=Pe,oe[qe-2]=Q,we[qe-1]=Le,Q+=ke*Pe}F.writeBuffer(Y,0,C);const O=Math.min(f,4*me.length*u.width*u.height*4),q=Dr(F,O);let U=0,ee=0,te,ue=0;const se=new Set,pe=new Uint8Array(u.layers),xe=new Uint32Array(u.layers),he=new Uint32Array(u.layers),ve=[],fe=(de=!1)=>{te&&(de&&te.copyBufferToBuffer(re,0,m,0,re.size),F.submit([te.finish()]),te=void 0,ue=0,se.clear())};for(let de=0;de<p.length;de++){i.throwIfAborted();const be=p[de],{columns:ke,rows:Pe,maxDepth:Le}=be,ge=de*N;let we=o&&ue>=2;if(!we)for(let ce=0;ce<me.length;ce++){const{layer:ye,upload:Ne}=u.uses[de*me.length+ce];if(Ne&&se.has(ye)){we=!0;break}}we&&fe();for(let ce=0;ce<me.length;ce++){const{layer:ye,upload:Ne}=u.uses[de*me.length+ce],{view:{width:Te,height:ze,rgba:Fe}}=be[me[ce]];if(!Ne)continue;const He=Te*ze*4;await q.pace(He,fe,i),F.writeTexture({texture:v,origin:[0,0,ye]},Fe.buffer,{offset:Fe.byteOffset,bytesPerRow:Te*4},[Te,ze]),pe[ye]=0,xe[ye]=Te,he[ye]=ze,U+=He,ee++}te??=e.createCommandEncoder({label:"Stereo batch"});for(let ce=0;ce<me.length;ce++){const{layer:ye}=u.uses[de*me.length+ce];se.add(ye),Le>0&&!pe[ye]&&(ve.push({layer:ye,width:xe[ye],height:he[ye]}),pe[ye]=1)}if(ve.length){for(let ce=0;ce<ve.length;ce++){const{layer:ye,width:Ne,height:Te}=ve[ce],ze=te.beginRenderPass({label:"Convert stereo luma",colorAttachments:[{view:K[ye],loadOp:"clear",clearValue:{r:0,g:0,b:0,a:0},storeOp:"store"}]});ze.setPipeline(M),ze.setBindGroup(0,ae[ye]),ze.setViewport(0,0,Ne,Te,0,1),ze.setScissorRect(0,0,Ne,Te),ze.draw(3),ze.end()}ve.length=0}te.clearBuffer(E,0,ke*Pe*4);const oe=Math.ceil(ke/8),Ae=Math.ceil(Pe/8);if(Le===0){te.clearBuffer(ie,0,ke*Pe*8);const ce=te.beginComputePass();J.dispatch(ce,ge,Math.ceil(l.length/768)),S.dispatch(ce,ge,oe,Ae),ce.end()}else{te.clearBuffer(R,0,4);const ce=te.beginComputePass();J.dispatch(ce,ge,Math.ceil(l.length/768)),G.dispatch(ce,ge,oe,Ae),T.dispatch(ce,ge,1),L.dispatchIndirect(ce,ge,z),S.dispatch(ce,ge,oe,Ae),ce.end()}ue++}fe(!0),await Be(m.mapAsync(GPUMapMode.READ),i),i.throwIfAborted(),b();const Ue=await Tr(l,p,new Float32Array(m.getMappedRange()),n.extent,X,i,c);return i.throwIfAborted(),performance.measure($n,{start:r,detail:{triplets:p.length,uniquePhotos:u.uniquePhotos,uploads:ee,uploadedBytes:U,fences:q.fences,layers:u.layers,textureBytes:u.layers*u.layerBytes}}),Ue}finally{m.destroy(),b()}}const Qn="colmap-gaussian-photos",In="Load the registered photos with the reconstruction or provide an image mapping.",Ur=48e4;async function Nr(e,n,t){async function i(a){let o=0,c=0;for(const r of e.images.values())n.isImageKnownMissing(r.name)||a(r,c++),++o%8192===0&&(await en(),t.throwIfAborted());return c}const s=[],l=await i((a,o)=>{o<rn&&s.push(a)});if(!l)throw new Error(In);if(l>rn){let a=0,o=0;await i((c,r)=>{r===o&&(s[a++]=c,a<rn&&(o=We(a,l,rn)))})}return s}class En extends Error{}function et(e,n,t,i){return Tt(e,n,t,{onMessage:(s,l,a)=>{"error"in s?a(s.fallbackMainThread?new En(s.error):new Error(s.error)):l(s)},onMessageError:(s,l)=>l(new Error("Unable to receive the decoded photo.")),onError:(s,l)=>l(new Error(s.message||"Unable to start the photo decoder worker."))},i)}async function nt(e,n,t,i,s,l,a,o){const c=await Gt(e);o.throwIfAborted();const{size:r,orientation:d,canScaleJpeg:p}=c;if(!r)throw new Error("Unreadable photo header. Use JPEG, PNG or WebP photos.");if(r.width*r.height>64e6)throw new Error("Photo exceeds 64 megapixels. Downsample it without cropping.");if(d!==1)throw new Error("Normalize the EXIF orientation and match the calibrated pixel coordinates before training.");const f=`${n.cameraId}:${r.width}x${r.height}`;let u=a.get(f);u||(u=An(n,r,s,l),a.set(f,u));const g=Bn({qvec:t,tvec:i},u),x=Wt(u.width,u.height,"training photo decode");try{const y=x.getContext("2d",{alpha:!1,willReadFrequently:!0})??x.getContext("2d",{willReadFrequently:!0});if(!y)throw new Error("Could not initialize 2D canvas context for training.");const w=await Dt(e);o.throwIfAborted();const k=w?await Ut(e,{imageOrientation:"none"}):await Nt(e,r,u,p);let _;try{y.fillStyle="#000",y.fillRect(0,0,u.width,u.height),w&&(y.imageSmoothingEnabled=!0,y.imageSmoothingQuality="high"),y.drawImage(k,0,0,u.width,u.height),_=y.getImageData(0,0,u.width,u.height).data}finally{k.close()}const A=ft(u,_);return await en(),{width:u.width,height:u.height,camera:g,rgba:A}}finally{Ft(x)}}function Fr(e,n){const t=n.slice();let i=0;for(let s=0;s<e;s++)s===n[i]?i++:t.push(s);return t}async function Hr(e,n,t,i=ut.maxImageSize,s,l=0){const a=vn.getState(),{wasmReconstruction:o,loadedFiles:c,sceneVfs:r,mediaLayer:d}=a,p=Un(),f=Pt(),u=new AbortController,g=tn([n,u.signal]);function x(){const k=vn.getState(),_=Un();(k.reconstruction!==e||k.wasmReconstruction!==o||k.mediaLayer!==p.mediaLayer||!Ot(p,_)||Lt(o)&&o.reconstruction!==e)&&u.abort(new DOMException("Training cancelled or reconstruction changed.","AbortError"))}function y(){x(),g.throwIfAborted()}const w=vn.subscribe(x);try{let k=function(){K?.abort(),M=void 0},_=function(){X?.resolve(),X=void 0},A=function(){const O=R&&S<b.length,q=L;for(;L<S;){const U=O?L:R?.[L]??L;if(!z[U])break;L++,!O&&(ne(L),y(),L===$?.indices.length&&!K.signal.aborted&&(le=J()))}if(L===S&&S<b.length)throw C;(L!==q||O)&&_()};if(y(),zt(),!e.images.size)throw new Error("Training needs registered camera poses. Load a COLMAP reconstruction.");if(!f.hasImages())throw new Error(In);f.hasMasks?.()&&It.getState().addNotification("warning","Active photo masks detected, but 3DGS training does not mask the loss yet. Masked regions will be trained as part of the scene."),t({stage:"Reading sparse points",completed:0,total:1});const m=await or(e,o,g);performance.clearMeasures(Qn);const B=performance.now(),b=await Nr(e,f,g),W=Oe(),v=W?Math.min(Nn,Ur):Nn,I=Math.min(v,Math.floor(gn()/(4*b.length))),H=(c?.cameraImport??c?.nativeMedia)?.source.kind??f.getSourceType(),N=!c?.videoFrames&&(H==="local"||H===null&&!!r),Y=b.every(O=>{if(!Fn(d,O.name))return!1;const q=e.cameras.get(O.cameraId);if(!q||q.width<=0||q.height<=0)return!1;try{const U=Hn({width:q.width,height:q.height},I,i);return!qn(q,U.width,U.height)}catch{return!1}}),Z=W?1:Y?Math.min(4,b.length):N?await Be(Et(b,e.cameras,I,i),g):Math.min(4,b.length);y();const E=Math.floor(m.length/6),ie=l>0?Math.min(cn(),l):cn(),re=Math.max(0,Math.floor(ie*.7)-E),$=s&&Z>1?Gr(b,m,re):void 0,R=$&&Fr(b.length,$.indices),z=new Array(b.length),j=[];let h=typeof Worker>"u";const D=new Map,V=b.length===e.images.size?"Preparing photos":`Preparing ${b.length} of ${e.images.size} photos`,ne=O=>t({stage:V,completed:O,total:b.length,splats:E});async function ae(O,q){y();const{name:U,cameraId:ee,qvec:te,tvec:ue}=b[O],se=e.cameras.get(ee);if(!se)throw new Error(`Registered photo “${U}” refers to missing camera ${ee}. Check the reconstruction.`);if(se.width>0&&se.height>0&&Fn(d,U)){let he=!1;try{const ve=Hn({width:se.width,height:se.height},I,i),fe=Ct(d,U,ve.width,ve.height,I,i,se.width,se.height);if(fe){if(qn(se,ve.width,ve.height)){const be=`${ee}:${fe.width}x${fe.height}`,ke=async()=>{let ge=D.get(be);ge||(ge=An(se,{width:fe.width,height:fe.height},I,i),D.set(be,ge));const we=new Uint8ClampedArray(fe.rgba.buffer,fe.rgba.byteOffset,fe.rgba.byteLength),oe=ft(ge,we);return await en(),{width:ge.width,height:ge.height,camera:Bn(b[O],ge),rgba:oe}};if(h)return await ke();const Pe=j[q]??=new Worker(new URL("/v0.28.1/assets/trainingPhoto.worker-DO1HWpYD.js",import.meta.url),{type:"module",name:"training-photos"}),Le=tn([g,jn(9e4)]);he=!0;try{return await et(Pe,{mode:"rectify",camera:se,qvec:te,tvec:ue,sourceWidth:fe.width,sourceHeight:fe.height,maxPixels:I,maxImageSize:i,rgba:fe.rgba},Le,[fe.rgba.buffer])}catch(ge){throw ge instanceof En&&(h=!0,j[q]?.terminate(),j[q]=void 0),ge}}const Ue=`${ee}:${fe.width}x${fe.height}`;let de=D.get(Ue);return de||(de=An(se,{width:fe.width,height:fe.height},I,i,!0),D.set(Ue,de)),{width:de.width,height:de.height,camera:Bn(b[O],de),rgba:fe.rgba}}}catch{y(),he&&(j[q]?.terminate(),j[q]=void 0)}}const pe=tn([g,jn(9e4)]);let xe;try{const he=await Be(f.getOriginalImage(U,{priority:"metric",signal:pe,maxBytes:Xn,onError:fe=>{xe=fe.message}}),pe);if(y(),pe.throwIfAborted(),!he)throw new Error(xe??In);if(he.size>Xn)throw new Error("Photo exceeds 64 MiB. Downsample it without cropping.");if(h)return await nt(he,se,te,ue,I,i,D,pe);const ve=j[q]??=new Worker(new URL("/v0.28.1/assets/trainingPhoto.worker-DO1HWpYD.js",import.meta.url),{type:"module",name:"training-photos"});try{return await et(ve,{file:he,camera:se,qvec:te,tvec:ue,maxPixels:I,maxImageSize:i},pe)}catch(fe){if(fe instanceof En)return h=!0,j[q]?.terminate(),j[q]=void 0,await nt(he,se,te,ue,I,i,D,pe);throw fe}}catch(he){y();const ve=pe.aborted?"Reading the photo timed out. Check the photo source.":he instanceof Error?he.message:String(he);throw new Error(`Cannot prepare registered photo “${U}”. ${ve}`,{cause:he})}}const K=$&&new AbortController;let le,M;async function J(){const O=tn([g,K.signal]);try{const q=await Be(s,O);O.throwIfAborted();const U=await $.run(q,ee=>z[ee],O);O.aborted||(M=U)}catch(q){O.aborted||u.abort(q)}}const G=Z===1?1:2*Z;let T=0,L=0,S=b.length,C,X;async function F(O){for(;T<b.length;){const q=R?.[T]??T;if(q>=S)return;if((S<b.length?q:T)>=L+G){await(X??=Promise.withResolvers()).promise,y();continue}T++;try{const ee=await ae(q,O);z[q]=ee,$&&!vt(ee)&&k()}catch(ee){y(),q<S&&($&&S===b.length&&(T=Math.max(T,$.indices.length),L=0),S=q,C=ee),k(),j[O]?.terminate(),j[O]=void 0}y(),A()}}ne(0);try{await Promise.all(Array.from({length:Z},(U,ee)=>F(ee))),y();let O=0,q=0;for(const U of z)U.width*U.height>O*q&&(O=U.width,q=U.height);performance.measure(Qn,{start:B,detail:{workers:j.length,views:z.length,width:O,height:q}})}finally{_();for(const O of j)O?.terminate()}const Q={seeds:m,extent:$?.extent??lr(m,z),views:z};if(!s)return Q;if(!M&&(t({stage:"Matching stereo views",completed:0,total:1,splats:m.length/6}),y(),le&&await Be(le,g),y(),!M)){const O=await Be(s,g);y(),M=await Be(Wr(O,Q,g,re),g)}return y(),Object.assign(Q,M)}finally{Mt(),w(),u.abort()}}const qr=`struct FilterCamera {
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
`,tt=20;async function jr({device:e,frame:n,params:t,createBuffer:i},s){const l=i({label:"Training camera frusta",size:s.length*tt*4,usage:GPUBufferUsage.STORAGE,mappedAtCreation:!0}),a=new Float32Array(l.getMappedRange());for(let u=0;u<s.length;u++){const{camera:g,width:x,height:y}=s[u],w=tt*u;for(let B=0;B<12;B++)a[w+B]=g[B];const k=g[12],_=g[13],A=g[14],m=g[15];a[w+12]=(-.15*x-A)/k,a[w+13]=(-.15*y-m)/_,a[w+14]=(1.15*x-A)/k,a[w+15]=(1.15*y-m)/_,a[w+16]=1/Math.max(k,_)}l.unmap();const o="3D Gaussian camera filter",c=[{binding:0,buffer:l,type:"read-only-storage"},{binding:1,buffer:t,type:"storage"},{binding:2,buffer:n,type:"uniform",dynamic:!0,size:Ce}],r=e.createShaderModule({label:o,code:`${De}
${qr}`}),d=await Wn(e,r,"smoothGaussians",c,n,{sigmaScale:Math.sqrt(.02)},o),p=(u,g,x)=>{d(u,x),Qe(u,g)},f=((u,g)=>{const x=u.beginComputePass({label:o});p(x,g),x.end()});return f.dispatchInPass=p,f}async function Xr(e,n,t,i,s=!1,l,a){if(t.throwIfAborted(),e.length<=4096*6||typeof Worker>"u")return rr(e,n,i,l,a);const o=new Worker(new URL("/v0.28.1/assets/seed.worker-B4xR73JP.js",import.meta.url),{type:"module",name:"gaussian-seeds"});try{const{promise:c,resolve:r,reject:d}=Promise.withResolvers();o.onmessage=({data:f})=>r(f),o.onerror=f=>d(new Error(f.message||"Could not initialize Gaussians.")),o.onmessageerror=()=>d(new Error("Could not receive Gaussian seeds."));const p=[];return s&&(e.buffer instanceof ArrayBuffer&&e.byteOffset===0&&e.byteLength===e.buffer.byteLength&&p.push(e.buffer),i?.buffer instanceof ArrayBuffer&&i.byteOffset===0&&i.byteLength===i.buffer.byteLength&&p.push(i.buffer)),o.postMessage({seeds:e,extent:n,stereoRadii:i,sceneCenter:l,shellCount:a},p),await Be(c,t)}finally{o.terminate()}}const sn=1/Kt;function Ye(e,n){const t=n-e;return Math.max(0,t)+.5*Math.log1p(Math.exp(-2*Math.abs(t)))}function Yr(e="interleaved",n=Gn){const t=dt(n),i=e==="planar",s=i&&n===0?Ee:je,l=[];let a,o=0;function c(r,d){const p=r.length/s;if(!p||!Number.isInteger(p))throw new Error("Expected complete, non-empty Gaussian records.");const f=p*t.stride;if((!a||a.byteLength<f)&&(a=new ArrayBuffer(f)),Ht){const g=new Float32Array(a,0,f/4);return Vr(r,g,p,i,n,d),o+=p,new Uint8Array(a,0,f)}const u=new DataView(a,0,f);return Zr(r,u,p,i,n,d),o+=p,u}return{append(r){l.push(new Blob([c(r)]))},encodeChunk(r,d=!1){const p=d?[1/0,1/0,1/0,-1/0,-1/0,-1/0]:void 0;return{blob:new Blob([c(r,p)]),bounds:p}},finish(r){const d=c(r);return new File([t.header(o),...l,d],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}}}function Vr(e,n,t,i,s,l){const a=i?Ee:je,o=i?Tn:je,c=i?t*Ee:Ee,p=14+((s+1)**2-1)*3;let f=1/0,u=1/0,g=1/0,x=-1/0,y=-1/0,w=-1/0,k=0;for(let _=0;_<t;_++,k+=p){const A=_*a,m=c+_*o,B=e[A],b=e[A+1],W=e[A+2];B<f&&(f=B),B>x&&(x=B),b<u&&(u=b),b>y&&(y=b),W<g&&(g=W),W>w&&(w=W),n[k]=B,n[k+1]=b,n[k+2]=W,n[k+3]=(e[A+12]-.5)*sn,n[k+4]=(e[A+13]-.5)*sn,n[k+5]=(e[A+14]-.5)*sn;let v=k+6;s===2?(n[v]=e[m],n[v+1]=e[m+3],n[v+2]=e[m+6],n[v+3]=e[m+9],n[v+4]=e[m+12],n[v+5]=e[m+15],n[v+6]=e[m+18],n[v+7]=e[m+21],n[v+8]=e[m+1],n[v+9]=e[m+4],n[v+10]=e[m+7],n[v+11]=e[m+10],n[v+12]=e[m+13],n[v+13]=e[m+16],n[v+14]=e[m+19],n[v+15]=e[m+22],n[v+16]=e[m+2],n[v+17]=e[m+5],n[v+18]=e[m+8],n[v+19]=e[m+11],n[v+20]=e[m+14],n[v+21]=e[m+17],n[v+22]=e[m+20],n[v+23]=e[m+23],v+=24):s===1&&(n[v]=e[m],n[v+1]=e[m+3],n[v+2]=e[m+6],n[v+3]=e[m+1],n[v+4]=e[m+4],n[v+5]=e[m+7],n[v+6]=e[m+2],n[v+7]=e[m+5],n[v+8]=e[m+8],v+=9);const I=e[A+3],P=e[A+7],H=e[A+4],N=e[A+5],Y=e[A+6];if(P===0)n[v]=I,n[v+1]=H,n[v+2]=N,n[v+3]=Y;else{if(!Number.isFinite(P)||!Number.isFinite(I))throw new Error("Non-finite trained Gaussian attribute.");if(P<0)throw new Error("Invalid Gaussian mip filter.");const R=Math.log(P),z=Ye(H,R),j=Ye(N,R),h=Ye(Y,R),D=Math.min(I,0)-Math.log1p(Math.exp(-Math.abs(I)))-(z+j+h);n[v]=D===0?I:D-Math.log(-Math.expm1(D)),n[v+1]=H+z,n[v+2]=N+j,n[v+3]=Y+h}const Z=e[A+8],E=e[A+9],ie=e[A+10],re=e[A+11];if(!(Z||E||ie||re))throw new Error("Invalid zero Gaussian quaternion.");n[v+4]=Z,n[v+5]=E,n[v+6]=ie,n[v+7]=re;let $=0;for(let R=0;R<p;R++)$+=n[k+R];if(!Number.isFinite($))throw new Error("Non-finite trained Gaussian attribute.")}l&&(l[0]=f,l[1]=u,l[2]=g,l[3]=x,l[4]=y,l[5]=w)}function Zr(e,n,t,i,s,l){const a=i?Ee:je,o=i?Tn:je,c=i?t*Ee:Ee,r=(s+1)**2-1;let d=1/0,p=1/0,f=1/0,u=-1/0,g=-1/0,x=-1/0,y=0;function w(k){if(!Number.isFinite(Math.fround(k)))throw new Error("Non-finite trained Gaussian attribute.");n.setFloat32(y,k,!0),y+=4}for(let k=0;k<t;k++){const _=k*a,A=c+k*o,m=e[_],B=e[_+1],b=e[_+2];m<d&&(d=m),m>u&&(u=m),B<p&&(p=B),B>g&&(g=B),b<f&&(f=b),b>x&&(x=b),w(m),w(B),w(b);for(let N=0;N<3;N++)w((e[_+12+N]-.5)*sn);if(r>0)for(let N=0;N<3;N++)for(let Y=0;Y<r;Y++)w(e[A+Y*3+N]);const W=e[_+3],v=e[_+7],I=e[_+4],P=e[_+5],H=e[_+6];if(v===0)w(W),w(I),w(P),w(H);else{if(!Number.isFinite(v)||!Number.isFinite(W))throw new Error("Non-finite trained Gaussian attribute.");if(v<0)throw new Error("Invalid Gaussian mip filter.");const N=Math.log(v),Y=Ye(I,N),Z=Ye(P,N),E=Ye(H,N),ie=Math.min(W,0)-Math.log1p(Math.exp(-Math.abs(W)))-(Y+Z+E);w(ie===0?W:ie-Math.log(-Math.expm1(ie))),w(I+Y),w(P+Z),w(H+E)}if(!(e[_+8]||e[_+9]||e[_+10]||e[_+11]))throw new Error("Invalid zero Gaussian quaternion.");w(e[_+8]),w(e[_+9]),w(e[_+10]),w(e[_+11])}l&&(l[0]=d,l[1]=p,l[2]=f,l[3]=u,l[4]=g,l[5]=x)}function $r(e,n){const t=globalThis.navigator?.hardwareConcurrency,i=Number.isFinite(t)&&t>0?Math.floor(t):1;return Math.min(e,n?2:6,Math.max(1,i-1))}function Jr({device:e,params:n,bands:t},i,s,l,a=Gn){const o=a>0,c=o?Ke:Me,r=e.createCommandEncoder({label:"Read Gaussian parameter planes"}),d=l*Me;return r.copyBufferToBuffer(n,s*Me,i,0,d),o&&r.copyBufferToBuffer(t,s*Ie,i,d,l*Ie),e.queue.submit([r.finish()]),i.mapAsync(GPUMapMode.READ,0,l*c)}async function Kr(e,n,t,i,s=Gn){t.throwIfAborted();const l=s>0;if(!Number.isInteger(n)||n<1||n*Me>e.params.size||l&&n*Ie>e.bands.size)throw new Error("Invalid Gaussian count for PLY export.");const a=Oe(),o=l?Ke:Me,c=(a?4:16)*1024*1024,r=Math.max(1,Math.floor(c/o)),d=Math.ceil(n/r),p=typeof Worker<"u",f=p?$r(d,a):0,u=Math.min(n,r)*o,g=d>1?2:1,x=Array.from({length:g},($,R)=>e.device.createBuffer({label:`Gaussian PLY readback ${R}`,size:u,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}));async function y($,R){const z=Math.min(r,n-R);return await Jr(e,x[$],R,z,s),z}const w=[],k=new Array(d),_=[],A=[],m=new Set;let B=1/0,b=1/0,W=1/0,v=-1/0,I=-1/0,P=-1/0,H,N,Y=!1;const Z=!!i;function E(){H?.resolve(),H=void 0}function ie($){Y||(Y=!0,N=$),E()}function re($,R,z,j){const h=new Float32Array(z,0,j/4),{promise:D,resolve:V,reject:ne}=Promise.withResolvers();$.onmessage=({data:K})=>V(K),$.onerror=K=>{K.preventDefault(),ne(new Error(K.message||"Could not encode Gaussian PLY."))},$.onmessageerror=()=>ne(new Error("Could not receive Gaussian PLY.")),$.postMessage({index:R,params:h,computeBounds:Z,shDegree:s},[z]);const ae=D.then(K=>{k[K.index]=K.blob,K.bounds&&(K.bounds[0]<B&&(B=K.bounds[0]),K.bounds[1]<b&&(b=K.bounds[1]),K.bounds[2]<W&&(W=K.bounds[2]),K.bounds[3]>v&&(v=K.bounds[3]),K.bounds[4]>I&&(I=K.bounds[4]),K.bounds[5]>P&&(P=K.bounds[5])),_.push(K.buffer),A.push($),E()},K=>{ie(K)}).finally(()=>{m.delete(ae)});m.add(ae)}try{const $=p?void 0:Yr("planar",s);for(let h=0;h<f;h++){const D=new Worker(new URL("/v0.28.1/assets/plyExport.worker-CYqLQIfW.js",import.meta.url),{type:"module",name:"gaussian-ply"});w.push(D),A.push(D)}let R=y(0,0);R.catch(()=>{});let z=0;for(let h=0;h<d;h++){const D=h%g,V=await Be(R,t);if(t.throwIfAborted(),Y)throw N;const ne=V*o;if(z+=V,z<n&&(R=y((h+1)%g,z),R.catch(()=>{})),$){const M=new Float32Array(x[D].getMappedRange(0,ne)),{blob:J,bounds:G}=$.encodeChunk(M,Z);x[D].unmap(),k[h]=J,G&&(G[0]<B&&(B=G[0]),G[1]<b&&(b=G[1]),G[2]<W&&(W=G[2]),G[3]>v&&(v=G[3]),G[4]>I&&(I=G[4]),G[5]>P&&(P=G[5]));continue}const ae=_.pop()??new ArrayBuffer(u),K=new Float32Array(ae,0,ne/4),le=new Float32Array(x[D].getMappedRange(0,ne));for(K.set(le),x[D].unmap();!A.length&&!Y;)await Be((H??=Promise.withResolvers()).promise,t),t.throwIfAborted();if(Y)throw N;re(A.pop(),h,ae,ne)}if(m.size&&(await Be(Promise.all(m),t),t.throwIfAborted()),Y)throw N;if(i&&Number.isFinite(B)){const h=[B,b,W],D=[v,I,P],V=[(B+v)*.5,(b+I)*.5,(W+P)*.5],ne=Math.max(v-B,I-b,P-W);i({min:h,max:D,center:V,size:ne})}const j=dt(s);return new File([j.header(n),...k],`trained-${crypto.randomUUID()}.ply`,{type:"application/octet-stream"})}finally{E();for(const $ of w)$.terminate();for(const $ of x)$.destroy()}}const Qr=`// The viewer reads four vec4s per Gaussian, then a separate tightly packed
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
`,bt=128;function ea({seeds:e,extent:n}){const t=[1/0,1/0,1/0],i=[-1/0,-1/0,-1/0];for(let o=0;o<e.length;o+=6)for(let c=0;c<3;c++){const r=e[o+c];t[c]=Math.min(t[c],r),i[c]=Math.max(i[c],r)}const s=[0,0,0],l=n*.1;let a=0;for(let o=0;o<3;o++)s[o]=(t[o]+i[o])*.5,t[o]-=l,i[o]+=l,a=Math.max(a,i[o]-t[o]);return{min:t,max:i,center:s,size:a}}async function na(e){const n="Gaussian training preview",t=e.createShaderModule({label:n,code:`${De}
const PREVIEW_GROUP = ${bt}u;
${Qr}`}),[i,s,l]=await Promise.all([e.createComputePipelineAsync({label:n,layout:"auto",compute:{module:t,entryPoint:"packPreview"}}),e.createComputePipelineAsync({label:`${n} (SH1)`,layout:"auto",compute:{module:t,entryPoint:"packPreviewSh1"}}),e.createComputePipelineAsync({label:`${n} (core)`,layout:"auto",compute:{module:t,entryPoint:"packPreviewCore"}})]);return{full:i,sh1:s,core:l}}async function ta(e,n,t,i){const{device:s,params:l,bands:a}=e;t.throwIfAborted();const o=e.shDegree,c=qt({count:e.capacity,shDegree:o});jt(s,c);const r="Gaussian training preview",d=await na(s);t.throwIfAborted();const p=`training:${crypto.randomUUID()}`,f=s.createBuffer({label:"Preview Gaussians",size:c.gaussianBufferBytes,usage:GPUBufferUsage.STORAGE});let u;try{u=s.createBuffer({label:o===0?"Preview SH (unused)":o===1?"Preview SH1":"Preview SH2",size:Math.max(16,c.shBufferBytes),usage:GPUBufferUsage.STORAGE})}catch(_){throw f.destroy(),_}const g=new Xt({sceneId:p,device:s,shDegree:o,bounds:n,gaussianBuffer:f,shBuffer:u},t);let x,y,w;function k(_,A,m=o>=1){t.throwIfAborted();const B=o>=1&&m,b=B&&o===1;g.scene?.count!==_&&(x=void 0,y=void 0,w=void 0);const W=B?b?d.sh1:d.full:d.core;let v=B?b?y:x:w;v||(v=s.createBindGroup({label:r,layout:W.getBindGroupLayout(0),entries:B?[{binding:0,resource:{buffer:l,size:_*Me}},{binding:1,resource:{buffer:a,size:_*Ie}},{binding:2,resource:{buffer:f}},{binding:b?4:3,resource:{buffer:u}}]:[{binding:0,resource:{buffer:l,size:_*Me}},{binding:2,resource:{buffer:f}}]}),b?y=v:B?x=v:w=v);const I=s.createCommandEncoder({label:r}),P=I.beginComputePass({label:r});P.setPipeline(W),P.setBindGroup(0,v),P.dispatchWorkgroups(Math.ceil(_/bt)),P.end(),s.queue.submit([I.finish()]),g.publish(_,A)}return{pack:k,retain:(_,A)=>g.retain(_,void 0,A),dispose:g.dispose}}const wt=`struct History {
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
`,ra=`// Each u32 stores the high halves of two floats: first moment in bits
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
`,aa=`// InstantGS-style multi-view mini-batching (B = 2 or 4 views / optimizer step).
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
              worldGradBands[i] = Bands(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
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
  let emptySh = Bands(vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0), vec4f(0.0));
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
`,ia=`struct Growth {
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
`,rt=256,sa=40,oa=64,la=24,at=128;function wn(e,n){const t=Math.min(25,Math.min(Rn,Math.max(1,Math.floor(n/30))));return e<=t||e%t===0||e%Rn===0||e===n}function xn(e){return(n,t,i)=>{const s=n.beginComputePass(i);e(s,t),s.end()}}async function ca(e){const{device:n,capacity:t,frame:i,params:s,projected:l,gradients:a,activeIds:o,activeDispatch:c}=e,r=e.batchViews>1,d=n.createShaderModule({label:"Gaussian projection, Adam and density control",code:`${De}
      const SCORE_BINS = ${rt}u;
      ${wt}
      ${ra}
      ${r?aa:""}
      ${ia}`}),p=e.createBuffer({label:"Gaussian packed Adam moments",size:t*Me,usage:GPUBufferUsage.STORAGE}),f=e.createBuffer({label:e.shDegree===0?"Gaussian SH packed Adam moments (unused)":"Gaussian SH packed Adam moments",size:e.shDegree===0?Ie:t*Ie,usage:GPUBufferUsage.STORAGE}),u=e.createBuffer({label:"Gaussian optimization and growth history",size:t*sa,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST}),g=e.createBuffer({label:"Gaussian growth counts and score histogram",size:(6+rt*3)*4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),x=e.createBuffer({label:"Lazy-Adam coast lookup table",size:la*oa,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.UNIFORM}),y=Math.ceil(t/at)*at,w=r?e.createBuffer({label:"Batch world-space core gradients",size:t*Me,usage:GPUBufferUsage.STORAGE}):void 0,k=r?e.createBuffer({label:e.shDegree===0?"Batch world-space SH gradients (unused)":"Batch world-space SH gradients",size:e.shDegree===0?Ie:t*Ie,usage:GPUBufferUsage.STORAGE}):void 0,_=r?e.createBuffer({label:"Batch active Gaussian indices",size:y*4,usage:GPUBufferUsage.STORAGE}):void 0,A=r?e.createBuffer({label:"Batch active Gaussian indirect dispatch",size:16,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST}):void 0,m={0:i,1:s,2:l,3:a,4:p,5:u,6:g,7:l,8:a,9:e.stats,13:e.bands,14:f,15:x,16:o,17:c,18:x};r&&(m[19]=w,m[20]=k,m[21]=_,m[22]=A);async function B(T,...L){return Wn(n,d,T,L.map(S=>{const C=m[S];if(!C)throw new Error(`Missing projection buffer for binding ${S}`);return{binding:S,buffer:C,type:S===0||S===18?"uniform":"storage",dynamic:S===0,size:S===0?Ce:void 0}}),i)}async function b(T,...L){const S=await B(T,...L);return(C,X,F)=>{S(C,F),X===void 0?C.dispatchWorkgroups(1):Qe(C,X)}}const[W,v,I,P,H,N,Y,Z,E,ie,re,$,R]=await Promise.all([b("projectGaussians",0,1,2,3,13,16,17),b("prepareCoast",0,15,17),b("finalizeActiveDispatch",0,16,17),b("updateGaussians",0,1,2,3,4,5,13,14,18),B("updateActiveGaussians",0,1,2,3,4,5,13,14,16,18),b("resetOpacity",0,1,4,5),b("classifyGaussians",0,1,5,6,7),b("budgetGrowth",0,6),b("collectVacancies",0,1,6,7,8),b("compactGaussians",0,1,4,5,6,7,8,13,14),b("splitGaussians",0,1,4,5,6,7,13,14),b("publishGrowth",0,6,9),r?Promise.all([b("clearActiveDispatch",17),b("clearBatchActive",22),b("finalizeBatchActiveDispatch",0,21,22),B("accumulateWorldGrads",0,1,2,3,5,13,16,19,20,21,22),B("applyBatchAdam",0,1,4,5,13,14,18,19,20,21),b("applyBatchAdamFull",0,1,4,5,13,14,18,19,20)]):Promise.resolve(void 0)]),z=()=>{},j=R?(T,L)=>R[0](T,void 0,L):(T,L)=>v(T,void 0,L),h=R?(T,L)=>R[1](T,void 0,L):z,D=(T,L)=>{I(T,void 0,L)},V=R?(T,L,S=!1)=>{S||I(T,void 0,L),R[3](T,L),T.dispatchWorkgroupsIndirect(c,0)}:z,ne=R?(T,L)=>{R[2](T,void 0,L),R[4](T,L),T.dispatchWorkgroupsIndirect(A,0)}:z,ae=R?(T,L,S)=>{R[5](T,L,S)}:z,K=(T,L,S,C)=>{v(T,void 0,C)},le=(T,L,S=!1)=>{S||I(T,void 0,L),H(T,L),T.dispatchWorkgroupsIndirect(c,0)},M=(T,L,S,C,X=!1,F)=>{X||K(T,S,C,F),P(T,L,F)},J=T=>{T.clearBuffer(g)},G=(T,L,S)=>(Y(T,L,S),Z(T,void 0,S),E(T,L,S),ie(T,L,S),re(T,L,S),$(T,void 0,S),e.stats);return{project:xn(W),projectInPass:(T,L,S)=>W(T,L,S),finalizeActiveInPass:D,clearActiveInPass:j,prepareCoastInPass:K,update:xn((T,L)=>{L!==void 0&&M(T,L)}),updateInPass:(T,L,S,C,X,F)=>M(T,L,S,C,X,F),updateActiveInPass:le,clearBatchActiveInPass:h,accumulateWorldGradsInPass:V,applyBatchAdamInPass:ne,applyBatchAdamFullInPass:ae,reset:xn(N),resetInPass:(T,L,S)=>N(T,L,S),history:u,clearGrowth:J,growInPass:G,grow(T,L){J(T);const S=T.beginComputePass();return G(S,L),S.end(),T.copyBufferToBuffer(e.stats,Ge-4,i,Xe,4),e.stats}}}const ua=`struct TileCursors {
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
`,fa=`var<workgroup> currentJob: SortJob;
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
`,Ve=1024,da=256,pa=256,Ze=16;async function ga(e){const{device:n,capacity:t,maxTiles:i,frame:s,projected:l,stats:a,activeIds:o}=e,c=Math.min(n.limits.maxStorageBufferBindingSize,n.limits.maxBufferSize),r=Math.max(1,Math.floor(c/8)),d=Oe()?1<<22:1<<24,p=Math.min(t*i,Math.max(131072,t*24),d,r),f=1+Math.ceil(Math.log2(Math.ceil(t/Ve))),u=n.createShaderModule({label:"Gaussian tile binning and segmented depth sort",code:`${De}
      const GROUP_SIZE = PROJECTION_GROUP;
      const ALLOC_GROUP = ${da}u;
      const SORT_GROUP = ${pa}u;
      const RUN_SIZE = ${Ve}u;
      const LEVELS = ${f}u;
      const MAX_PAIRS = ${p}u;
      ${ua}
      ${fa}`}),g=(R,z,j=0)=>e.createBuffer({label:R,size:z,usage:GPUBufferUsage.STORAGE|j}),x=g("Tile cursors",(1+i)*4,GPUBufferUsage.COPY_DST),y=g("Depth-sorted Gaussian pairs",p*8,GPUBufferUsage.COPY_SRC),w=g("Tile ranges",i*8,GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST),k=g("Tile sort dispatches",f*Ze,GPUBufferUsage.INDIRECT),_=g("Tile sort jobs",(i+Math.floor(p/Ve))*16),A=g("Tile merge scratch",(t>64?p:t)*8),m=g("Tile schedule order",i*4),B=g("Raster indirect dispatch",Ze,GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),b=[s,l,x,y,w,a,k,_,A,m,B,o],W=["uniform","read-only-storage","storage","storage","storage","storage","storage","storage","storage","storage","storage","read-only-storage"],v=(R,z,j=u)=>Wn(n,j,R,z.map(h=>({binding:h,buffer:b[h],type:W[h],dynamic:W[h]==="uniform",size:W[h]==="uniform"?Ce:void 0})),s),[I,P,H,N,Y,Z,E]=await Promise.all([v("clearFrame",[0,2,5]),e.batchViews>1?v("clearCursors",[0,2]):Promise.resolve(void 0),v("visitTiles",[0,1,2,3,8]),v("visitTilesActive",[0,1,2,3,8,11]),v("allocateTiles",[0,2,4,5,6,7,9,10]),v("sortRuns",[3,7,8]),v("mergeRuns",[3,7,8])]);function ie(R,z,j,h){const D=Math.ceil(j/16)*Math.ceil(h/16);if(!z){R.clearBuffer(w,0,D*8),R.clearBuffer(B,0,Ze);return}R.clearBuffer(x,0,(1+D)*4)}function re(R,z,j=!0){!j&&P?P(R,z):I(R,z),R.dispatchWorkgroups(1)}function $(R,z,j,h){if(!z)return;h&&h.ids===o?(N(R,j),R.dispatchWorkgroupsIndirect(h.dispatch,0),Y(R,j),R.dispatchWorkgroups(1),N(R,j),R.dispatchWorkgroupsIndirect(h.dispatch,0)):(H(R,j),Qe(R,z),Y(R,j),R.dispatchWorkgroups(1),H(R,j),Qe(R,z));const D=typeof z=="number"?z:t;if(D>1&&(Z(R),R.dispatchWorkgroupsIndirect(k,0),D>Ve)){E(R);let V=Ze;for(let ne=Ve;ne<D;ne*=2)R.dispatchWorkgroupsIndirect(k,V),V+=Ze}}return{pairs:y,ranges:w,scratch:A,tileOrder:m,rasterDispatch:B,clear:ie,clearInPass:re,dispatch:$,bin(R,z,j,h){if(ie(R,z,j,h),!z)return;const D=R.beginComputePass();$(D,z),D.end()}}}const Cn=`const BATCH = 64u;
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
      case 0u: {
        rays[cellSlot].g0_t0.x = grad.x;
        rays[cellSlot].g0_t0.y = grad.y;
        rays[cellSlot].g0_t0.z = grad.z;
      }
      case 1u: {
        rays[cellSlot].g1_t1.x = grad.x;
        rays[cellSlot].g1_t1.y = grad.y;
        rays[cellSlot].g1_t1.z = grad.z;
      }
      case 2u: {
        rays[cellSlot].g2_t2.x = grad.x;
        rays[cellSlot].g2_t2.y = grad.y;
        rays[cellSlot].g2_t2.z = grad.z;
      }
      default: {
        rays[cellSlot].g3_t3.x = grad.x;
        rays[cellSlot].g3_t3.y = grad.y;
        rays[cellSlot].g3_t3.z = grad.z;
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
`,xt=`const BATCH = 64u;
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
          xv = image[planeBase + u32(px.y) * dims.x + u32(px.x)];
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
  let cellSlot = (tileRow * tileCols + tileCol) * BATCH + halfIdx * 32u + (local.y >> 1u) * 8u + (local.x >> 1u);
  let sub = ((local.y & 1u) << 1u) | (local.x & 1u);
  if (valid) {
    let diff = x - y;
    let clampedSsim = clamp(dSsim, vec3f(-25.0), vec3f(25.0));
    let charb = diff * inverseSqrt(diff * diff + 1e-4);
    let grad = ((1.0 - frame.ssimWeight) * charb - frame.ssimWeight * clampedSsim + diff) / 3.0;
    switch sub {
      case 0u: {
        raysOut[cellSlot].g0_t0.x = grad.x;
        raysOut[cellSlot].g0_t0.y = grad.y;
        raysOut[cellSlot].g0_t0.z = grad.z;
      }
      case 1u: {
        raysOut[cellSlot].g1_t1.x = grad.x;
        raysOut[cellSlot].g1_t1.y = grad.y;
        raysOut[cellSlot].g1_t1.z = grad.z;
      }
      case 2u: {
        raysOut[cellSlot].g2_t2.x = grad.x;
        raysOut[cellSlot].g2_t2.y = grad.y;
        raysOut[cellSlot].g2_t2.z = grad.z;
      }
      default: {
        raysOut[cellSlot].g3_t3.x = grad.x;
        raysOut[cellSlot].g3_t3.y = grad.y;
        raysOut[cellSlot].g3_t3.z = grad.z;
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
}
`,ma=`${De}
${Cn}`,ha=`enable subgroups;
${De}
${xt}`;function Je(e,n,t){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replace(n,t)}function _e(e,n,t){if(!e.includes(n))throw new Error(`f16 WGSL transform missed target: ${n.slice(0,64)}`);return e.replaceAll(n,t)}function va(){const e=Cn.indexOf("// Fused single-pass 7x7 separable SSIM");if(e<0)throw new Error("f16 WGSL transform could not find render section boundary");let n=Cn.slice(0,e);return n=Je(n,`struct TileSplat {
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
}`),n=Je(n,`fn stageSplat(lane: u32, pairIndex: u32, forward: bool) {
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
}`),n=_e(n,"if (abs(g.center.y - halfY) > g.halfLimit) { continue; }","if (abs(g.center.y - halfY) > f32(g.halfLimit)) { continue; }"),n=_e(n,"let u0 = dot(g.lower.xy, d);",`let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);
        let u0 = dot(gLower.xy, d);`),n=_e(n,"let alpha = min(vec4f(MAX_ALPHA), g.color.w * exp2(-0.7213475204444817 * q));",`let gColor = vec4f(g.color);
        let alpha = min(vec4f(MAX_ALPHA), gColor.w * exp2(-0.7213475204444817 * q));`),n=_e(n,"g.lower.x","gLower.x"),n=_e(n,"g.lower.y","gLower.y"),n=_e(n,"g.lower.z","gLower.z"),n=_e(n,"g.qLimit","f32(g.qLimit)"),n=_e(n,"g.color.rgb","gColor.rgb"),`enable f16;
${De}
${n}`}function ya(){let e=xt;return e=Je(e,`struct TileSplat {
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
}`),e=Je(e,"cache[lane] = TileSplat(p.conic.xyz, id, p.color, p.center.xy);","cache[lane] = TileSplat(p.center.xy, vec4<f16>(clamp(p.color, vec4f(-65500.0), vec4f(65500.0))), p.conic.x, p.conic.y, p.conic.z, id);"),e=Je(e,`let g = cache[k];
          let d = pixel0 - g.center;`,`let g = cache[k];
          let gColor = vec4f(g.color);
          let gLower = vec3f(g.lowerX, g.lowerY, g.lowerZ);
          let d = pixel0 - g.center;`),e=_e(e,"g.color.w","gColor.w"),e=_e(e,"g.color.rgb","gColor.rgb"),e=_e(e,"g.lower.xy","gLower.xy"),e=_e(e,"g.lower.yz","gLower.yz"),e=_e(e,"g.lower.x","gLower.x"),e=_e(e,"g.lower.y","gLower.y"),e=_e(e,"g.lower.z","gLower.z"),`enable subgroups;
enable f16;
${De}
${e}`}async function ba(e){const{device:n}=e,t="3DGS tile raster and gradients",i=n.createShaderModule({label:t,code:ma}),s=e.photoBytes/4,l=(S,C)=>e.createBuffer({label:S,size:C,usage:GPUBufferUsage.STORAGE}),a=ga(e),o=l("Rendered RGB",s*12),c=l("Supervised rays",e.maxTiles*64*96),r=["uniform","read-only-storage","read-only-storage","read-only-storage","read-only-storage","storage","storage","storage","storage","storage","read-only-storage","storage"],d=(S,C,X=!1,F=!1)=>C.map(Q=>({binding:Q,buffer:S[Q],type:X&&(Q===7||Q===9)||F&&Q===8?"read-only-storage":r[Q],dynamic:Q===0||Q===4,size:Q===0?Ce:Q===4?e.photoBytes:void 0})),p=await a,f=[e.frame,e.projected,p.ranges,p.pairs,e.target,e.gradients,e.stats,p.scratch,o,c,p.tileOrder,c],u=(S,C,X=i,F=!1,Q=!1,O)=>fn(n,S,X,S,d(f,C,F,Q),O);function g(S,C,X,F,Q,O=!1){let q=!1;n.pushErrorScope("validation");let U;try{const te=n.createShaderModule({label:S,code:C()});U=u(X,F,te,O).catch(ue=>{if(!(ue instanceof GPUPipelineError))throw ue;return q=!0,Q()})}catch{q=!0,U=Q()}const ee=n.popErrorScope();return U.then(async te=>await ee&&!q?Q():te,async te=>{throw await ee,te})}const x=!!n.features?.has("subgroups"),y=x,w=x,k=y&&!!n.features?.has("shader-f16"),_=[0,1,2,3,7,8,9,10],A=[0,4,6,8,9],m=[0,4,6,8,11],B=[0,1,2,3,5,7,9,10];let b=!1;const W=k?(b=!0,g(`${t} render (f16)`,va,"render",_,()=>(b=!1,u("render",_,i)))):u("render",_,i);let v,I;const P=S=>S?(v??=n.createShaderModule({label:`${t} (subgroups f16)`,code:ya()}),v):(I??=n.createShaderModule({label:`${t} (subgroups)`,code:ha}),I);function H(S,C,X,F,Q=!1,O=!1,q){let U=!1;n.pushErrorScope("validation");let ee;try{const ue=S();ee=u(C,X,ue,Q,O,q).catch(se=>{if(!(se instanceof GPUPipelineError))throw se;return U=!0,F()})}catch{U=!0,ee=F()}const te=n.popErrorScope();return ee.then(async ue=>await te&&!U?F():ue,async ue=>{throw await te,ue})}const N=e.subgroupMinSize>=12?1:0;let Y=!1,Z=!1;const E=(S=2)=>H(()=>P(!1),"backward",B,()=>(Y=!1,u("backward",B,i)),!0,!1,{SG_WIDE:N,TRACK_MODE:S});let ie,re=null;y?(Y=!0,ie=k?(Z=!0,H(()=>P(!0),"backward",B,()=>(Z=!1,E(1)),!0,!1,{SG_WIDE:N,TRACK_MODE:1})):E(1),re=k?H(()=>P(!0),"backward",B,()=>E(0),!0,!1,{SG_WIDE:N,TRACK_MODE:0}):E(0)):ie=u("backward",B,i);let $=A,R=!1,z;if(w){$=m,R=!0;const S=()=>H(()=>P(!1),"lossSubgroups",m,()=>($=A,R=!1,u("loss",A,i)),!1,!0);z=k&&y?H(()=>P(!0),"lossSubgroups",m,S,!1,!0):S()}else z=u("loss",A,i);const j=await Promise.all([W,z,ie,re??Promise.resolve(null)]);let h=j[0];const D=j[1];let V=j[2],ne=j[3];b!==Z&&(b?(h=await u("render",_,i),b=!1):Z&&(V=await E(1),ne=await E(0),Z=!1));function ae(S,C,X=!1,F=!1){const Q=d(f,C,X,F),O=C.includes(4),q=dn(n,S,Q,S.label);return(U,ee,te,ue,se)=>{const pe=ue?.buffer??e.frame,xe=ue?.offset??0;if(U.setPipeline(S),O){const he=se?.buffer??e.target,ve=se?.offset??0;U.setBindGroup(0,q.get(pe,he),[xe,ve])}else U.setBindGroup(0,q.get(pe),[xe]);U.dispatchWorkgroups(ee,te)}}function K(S,C,X=!1){const F=d(f,C,X),Q=dn(n,S,F,S.label);return(O,q,U)=>{const ee=U?.buffer??e.frame,te=U?.offset??0;O.setPipeline(S),O.setBindGroup(0,Q.get(ee),[te]),O.dispatchWorkgroupsIndirect(q,0)}}const le=ae(h,_),M=ae(D,$,!1,R),J=K(V,B,Y),G=ne&&Y?K(ne,B,Y):J;function T(S,C,X,F,Q,O){const q=Math.ceil(C/16),U=Math.ceil(X/16);le(S,q*U,1,F),M(S,q,U*2,F,Q),(O===!1?G:J)(S,p.rasterDispatch,F)}const L=((S,C,X,F)=>{p.bin(S,C,X,F);const Q=S.beginComputePass({label:t});T(Q,X,F),Q.end()});return L.clearBins=p.clear,L.clearBinsInPass=p.clearInPass,L.dispatchInPass=(S,C,X,F,Q,O,q,U)=>{p.dispatch(S,C,Q,q),T(S,X,F,Q,O,U)},L}const wa=`struct StructureFilter {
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
`,pn=4,Mn=1.5,on=3,St=1+Math.round(4*on*Mn**(pn-1)),_t=1,xa=Math.round(4*_t),Sn=256,_n=4,On=1,ln=2,$e=3;function Sa({device:e,createBuffer:n}){const t=(1+St)*16,i=e.limits.minUniformBufferOffsetAlignment,s=Math.ceil(t/i)*i,l=1+2*pn,a=new Uint32Array(l),o=new Uint8Array(l),c=n({label:"Structure filters",size:a.length*s,usage:GPUBufferUsage.UNIFORM,mappedAtCreation:!0}),r=new Float32Array(c.getMappedRange()),d=new Uint32Array(r.buffer);function p(w,k){const _=Math.round(4*k);let A=1;r[w]=1;for(let m=1;m<=_;m++){const B=Math.exp(-.5*m*m/(k*k));r[w+m*4]=B,A+=2*B}for(let m=0;m<=_;m++)r[w+m*4]/=A;return _}let f=0;function u(w,k,_=0,A=0){const m=f*s;o[f]=w,a[f++]=m;const B=m/4;d[B]=w,d[B+1]=p(B+4,k),d[B+2]=_,w===$e&&(r[B+3]=1/(A*A),p(B+5,_===0?0:2*A))}const g=1,x=Mn;u(ln,g,0),u(ln,Math.sqrt(x*x-g*g),1),u(On,_t),u($e,on*g,0,g),u($e,on*x,1,x);let y=x;for(let w=2;w<pn;w++){const k=Mn**w;u(ln,Math.sqrt(k*k-y*y),w),u($e,on*k,w,k),y=k}return c.unmap(),{buffer:c,size:t,offsets:a,stages:o}}async function _a(e,n){const{device:t,frame:i,target:s}=e,l=t.createShaderModule({label:"Structure tensor and anisotropic split votes",code:`${De}
      const ST_LANES = ${Sn}u;
      const ST_COLUMNS = ${_n}u;
      const ST_TAPS = ${St}u;
      const ST_BASE_RADIUS = ${xa}u;
      const ST_LEVELS = ${pn}u;
      const ST_BASE = ${On}u;
      const ST_CASCADE = ${ln}u;
      const ST_INTEGRATE = ${$e}u;
      ${wt}
      ${wa}`}),a=z=>e.createBuffer({label:z,size:e.photoBytes*4,usage:GPUBufferUsage.STORAGE}),o=a("Structure field"),c=e.createBuffer({label:"Peak structure trace",size:4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST}),r=Sa(e),d=GPUShaderStage.COMPUTE,p=t.createBindGroupLayout({entries:[{binding:0,visibility:d,buffer:{type:"uniform",hasDynamicOffset:!0}},{binding:6,visibility:d,buffer:{type:"read-only-storage",hasDynamicOffset:!0}},{binding:7,visibility:d,buffer:{type:"storage"}},{binding:8,visibility:d,buffer:{type:"storage"}},{binding:9,visibility:d,buffer:{type:"storage"}},{binding:10,visibility:d,buffer:{type:"storage"}},{binding:11,visibility:d,buffer:{type:"storage"}},{binding:12,visibility:d,buffer:{type:"uniform",hasDynamicOffset:!0}}]}),f=[a("Structure RGB cascade"),a("Structure base and band"),a("Structure horizontal pass"),o,c],u=new WeakMap;function g(z,j){let h=u.get(z);h||(h=new WeakMap,u.set(z,h));let D=h.get(j);return D||(D=t.createBindGroup({layout:p,entries:[{binding:0,resource:{buffer:z,offset:0,size:Ce}},{binding:6,resource:{buffer:j,offset:0,size:e.photoBytes}},{binding:7,resource:{buffer:f[0]}},{binding:8,resource:{buffer:f[1]}},{binding:9,resource:{buffer:f[2]}},{binding:10,resource:{buffer:f[3]}},{binding:11,resource:{buffer:f[4]}},{binding:12,resource:{buffer:r.buffer,size:r.size}}]}),h.set(j,D)),D}const x=t.createPipelineLayout({bindGroupLayouts:[p]}),y=[{binding:0,buffer:i,type:"uniform",dynamic:!0,size:Ce},{binding:1,buffer:e.params,type:"read-only-storage"},{binding:2,buffer:e.projected,type:"read-only-storage"},{binding:3,buffer:e.gradients,type:"read-only-storage"},{binding:5,buffer:n,type:"storage"},{binding:10,buffer:o,type:"storage"}],w=[...y,{binding:13,buffer:e.activeIds,type:"read-only-storage"}],k=(z,j=x)=>t.createComputePipelineAsync({label:z,layout:j,compute:{module:l,entryPoint:z}}),[_,A,m,B,b,W,v]=await Promise.all([k("clearPeak","auto"),k("structureRows"),k("structureRowsBase"),k("structureColumns"),k("structureColumnsBase"),fn(t,"scoreStructure",l,"scoreStructure",y),fn(t,"scoreStructureActive",l,"scoreStructureActive",w)]),I=t.createBindGroup({layout:_.getBindGroupLayout(0),entries:[{binding:11,resource:{buffer:c}}]}),P=dn(t,W,y,"scoreStructure"),H=v.getBindGroupLayout(0),N=new WeakMap;function Y(z,j){let h=N.get(z);h||(h=new WeakMap,N.set(z,h));let D=h.get(j);return D||(D=t.createBindGroup({layout:H,entries:w.map(V=>({binding:V.binding,resource:{buffer:V.binding===0?z:V.binding===13?j:V.buffer,...V.size!==void 0?{offset:0,size:V.size}:{}}}))}),h.set(j,D)),D}const Z=new Uint32Array(3);let E=!1;const ie=()=>{if(!E){E=!0;for(const z of f)z.destroy();r.buffer.destroy()}},re=z=>{E||z.clearBuffer(c)},$=(z,j,h,D,V,ne,ae)=>{if(!j||E)return;const K=V?.buffer??i,le=V?.offset??0,M=ne?.buffer??s,J=ne?.offset??0;z.setPipeline(_),z.setBindGroup(0,I),z.dispatchWorkgroups(1);const G=Math.ceil(h/Sn),T=Math.ceil(h/_n),L=Math.ceil(D/(Sn/_n)),S=g(K,M);Z[0]=le,Z[1]=J;for(let C=0;C<r.offsets.length;C++){Z[2]=r.offsets[C];const X=r.stages[C]===On;z.setPipeline(X?m:A),z.setBindGroup(0,S,Z,0,3),z.dispatchWorkgroups(G,D),z.setPipeline(X?b:B),z.dispatchWorkgroups(T,L)}ae?(z.setPipeline(v),z.setBindGroup(0,Y(K,ae.ids),[le]),z.dispatchWorkgroupsIndirect(ae.dispatch,0)):(z.setPipeline(W),z.setBindGroup(0,P.get(K),[le]),Qe(z,j))},R=((z,j,h,D)=>{if(!j||E)return;const V=z.beginComputePass({label:"Structure observation"});$(V,j,h,D),V.end()});return R.clear=re,R.dispose=ie,R.dispatchInPass=$,R}const ka=20,Aa=50,Ba=100,it=4*1024*1024,st="colmap-gaussian-device",ot="colmap-gaussian-optimization";function Ln(e,n,t){const i=t??nn(n);return i.resetEvery>0&&e>i.densifyFrom&&e<=i.densifyTo&&e<n&&e%i.resetEvery===0}function Ra(e,n){if(n.structureEvery<=0||n.densifyTo<=n.densifyFrom)return 0;const t=Math.min(e,n.densifyTo);for(let i=Math.floor(t/n.structureEvery)*n.structureEvery;i>n.densifyFrom;i-=n.structureEvery)if(!Ln(i,e,n))return i;return 0}function za(e){if(!Number.isInteger(e)||e<1||e>4294967295)throw new RangeError("Invalid training step count.")}async function Da(e,n,t,i=ut){const s=ct(i),{steps:l,maxImageSize:a}=s;za(l);const o=nn(l,s);return Ea(n,async(c,r,d)=>{const[p,f,u]=await Promise.all([c,d,Hr(e,r,t,a,c,s.maxGaussians)]);r.throwIfAborted();const g=cr(u,l,s.maxGaussians),x=g.seeds.length/6;t({stage:"Initializing Gaussians",completed:0,total:1,splats:x}),r.throwIfAborted();const y=yr(p,x,g.views,l,s,f.info),w=Zt()?void 0:await lt(p,()=>ta(y,ea(g),r)),{count:k,loss:_}=await Ma(y,g,r,t,l,!0,w?.pack,o);r.throwIfAborted(),y.destroyScratch(),g.views.length=0;const A=w&&await lt(p,()=>(w.pack(k,l,o.shDegree>=1&&l>=o.sh1Start),w),w);r.throwIfAborted(),t({stage:"Preparing PLY",completed:l,total:l,splats:k,loss:_}),r.throwIfAborted();let m;const B=await Kr(y,k,r,b=>{m=b},o.shDegree);return r.throwIfAborted(),y.params.destroy(),y.bands.destroy(),$t(B,k,o.shDegree,f)||!A?{value:B}:{value:B,handoff:()=>A.retain(B,m)}})}async function lt(e,n,t){e.pushErrorScope("out-of-memory"),e.pushErrorScope("validation"),e.pushErrorScope("internal");let i,s=!1;try{i=await n()}catch(l){if(s=!0,!(l instanceof GPUPipelineError))throw t?.dispose(),l}finally{const[l,a,o]=await Promise.all([e.popErrorScope(),e.popErrorScope(),e.popErrorScope()]);(s||l||a||o)&&((i??t)?.dispose(),i=void 0)}return i}function Pa(e){return e instanceof TypeError||e instanceof DOMException&&(e.name==="OperationError"||e.name==="NotSupportedError")}function Ia(e){const n=globalThis.navigator?.wakeLock;if(!n?.request||e.aborted)return()=>{};let t,i=!1;const s=()=>{i||e.aborted||t||n.request("screen").then(a=>{if(i||e.aborted){a.release().catch(()=>{});return}t=a,a.addEventListener?.("release",()=>{t===a&&(t=void 0)},{once:!0})}).catch(()=>{})},l=()=>{typeof document<"u"&&document.visibilityState==="visible"&&s()};return s(),typeof document<"u"&&document.addEventListener("visibilitychange",l),()=>{if(i)return;i=!0,typeof document<"u"&&document.removeEventListener("visibilitychange",l);const a=t;t=void 0,a?.release().catch(()=>{})}}async function Ea(e,n){if(e.aborted)throw new DOMException("Training cancelled","AbortError");const t=Vt();if(!t)throw new Error("WebGPU is not supported by this browser.");const i=new AbortController,s=()=>i.abort();e.addEventListener("abort",s,{once:!0});const l=Ia(i.signal);let a,o=!1;try{performance.clearMeasures(st);const c=performance.now(),r=Yt(t,{signal:i.signal}).then(f=>{if(f.adapter)return f.adapter;if(f.reason==="timeout")throw new Error(`WebGPU adapter request timed out after ${f.timeoutMs/1e3} seconds. Close other GPU-intensive apps or tabs and retry.`);if(f.reason==="rejected"){const u=f.errorName?` (${f.errorName})`:"";throw new Error(`The browser rejected the WebGPU adapter request${u}. Check WebGPU access or try another browser.`)}throw new Error("The browser returned no WebGPU adapter. Try an up-to-date browser or another device with WebGPU support.")}),d=r.then(async f=>{i.signal.throwIfAborted();const u=vr(f.limits),{features:g}=f,y=[["timestamp-query","subgroups","shader-f16"].filter(m=>g?.has(m)),["subgroups","shader-f16"],["subgroups"],["shader-f16"],[]],w=new Set,k=[];for(const m of y){if(!m.every(b=>g?.has(b)))continue;const B=m.join(",");w.has(B)||(w.add(B),k.push([...m]))}let _,A;for(const m of k){const B=m.length?{...u,requiredFeatures:m}:u;try{_=await Yn(f,B);break}catch(b){if(i.signal.aborted||!Pa(b))throw b;A=b}}if(!_)if(u.requiredLimits)_=await Yn(f,void 0);else throw A;return i.signal.aborted&&_.destroy(),i.signal.throwIfAborted(),a=_,a.onuncapturederror=m=>{m.preventDefault(),i.abort(new Error(`WebGPU training failed: ${m.error.message}`))},a.lost.then(m=>{i.signal.aborted||i.abort(new Error(`WebGPU device lost during training: ${m.message||m.reason}`))}),performance.measure(st,{start:c}),a}),p=await Be(n(d,i.signal,r),i.signal);return i.signal.throwIfAborted(),p.handoff&&(p.handoff(),o=!0),p.value}finally{e.removeEventListener("abort",s),i.abort(),l(),a&&(a.onuncapturederror=null,o||a.destroy())}}async function Ca(e,n,t,i){const s=n.views.length>1?hn(n.views):void 0,l=tr(n.seeds,n.stereoRadii,n.shellCount),a=Xr(l.seeds,n.extent,t,l.stereoRadii,i,s,n.shellCount);i&&(n.seeds=new Float32Array(0),n.stereoRadii=void 0,n.shellCount=void 0);const o=await a;t.throwIfAborted();const c=e.device.queue;for(let r=0;r<o.byteLength;r+=it){const d=Math.min(it,o.byteLength-r);c.writeBuffer(e.params,r,o.buffer,o.byteOffset+r,d),r+d<o.byteLength&&c.submit([])}}async function Ma(e,n,t,i,s,l=!1,a,o=nn(s)){t.throwIfAborted();const{device:c}=e;let r=n.seeds.length/6;const d=Ra(s,o),p=ca(e),[f,u,g,x]=await Promise.all([p,ba(e),jr(e,n.views),d>0?p.then(({history:P})=>_a(e,P)):void 0,Ca(e,n,t,l)]);let y=x;t.throwIfAborted();const w=xr(e,n,s,l,o,{initialCount:r}),k=[],_=Br(w.maxBatchSteps,!!a,Oe()),A=Rr(c),m=Ge+(A?.bytes??0);let B=0,b=-1/0;function W(P,H){const N=Math.min(P+H,s);let Y=!1;const Z=c.createCommandEncoder({label:"Gaussian training batch"});let E,ie=!1;const re=h=>{const D=A&&(!ie||h)?{timestampWrites:{querySet:A.begin.timestampWrites.querySet,...ie?{}:{beginningOfPassWriteIndex:0},...h?{endOfPassWriteIndex:1}:{}}}:void 0;return ie=!0,Z.beginComputePass(D)},$=(h,D)=>{for(let V=h;V<=D;V++){const ne=o.densifyTo>0&&V>o.densifyFrom&&V<=o.densifyTo;if(V<s&&!Ln(V,s,o)&&ne&&(V-o.densifyFrom)%o.densifyEvery===0)return!0}return!1};for(let h=P+1;h<=N;h++){const D=o.densifyTo>0&&h>o.densifyFrom&&h<=o.densifyTo,V=!!(y&&D&&h<=d&&h%ka===0),ne=Ln(h,s,o),ae=h<s&&!ne&&D&&(h-o.densifyFrom)%o.densifyEvery===0,K=!ne&&!ae&&h>o.densifyTo&&h%100===0&&h<=Math.min(s-1,o.densifyTo+100);(ae||typeof r!="number")&&E&&(E.end(),E=void 0);const M=h>o.densifyFrom&&h<=o.densifyTo,J=e.batchViews;let G;if(J>1&&typeof r=="number"){const T=(h-P-1)*J;let L;const S=[];for(let C=0;C<J;C++)L=w.beginMicroStep(Z,T+C,h,C,J,r),S.push(L);if(G=L,ae&&(f.clearGrowth(Z),G.frame.buffer!==e.frame&&Z.copyBufferToBuffer(G.frame.buffer,G.frame.offset,e.frame,0,Ce)),!E){const C=!$(h,N);E=re(C)}f.clearBatchActiveInPass(E,G.frame);for(let C=0;C<J;C++){const X=S[C];u.clearBinsInPass(E,X.frame,C===0),C===0?f.prepareCoastInPass(E,h,s,X.frame):f.clearActiveInPass(E,X.frame),h===1&&C===0&&g.dispatchInPass(E,r,X.frame),f.projectInPass(E,r,X.frame),f.finalizeActiveInPass(E,X.frame),u.dispatchInPass(E,r,X.width,X.height,X.frame,X.photo,{ids:e.activeIds,dispatch:e.activeDispatch},M),V&&C===J-1&&y.dispatchInPass(E,r,X.width,X.height,X.frame,X.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),f.accumulateWorldGradsInPass(E,X.frame,!0)}wn(h,s)?f.applyBatchAdamFullInPass(E,r,G.frame):f.applyBatchAdamInPass(E,G.frame)}else if(J>1){const T=(h-P-1)*J;let L;for(let S=0;S<J;S++){const C=w.beginMicroStep(Z,T+S,h,S,J,r);L=C;const X=re(!1);S===0&&f.clearBatchActiveInPass(X,C.frame),u.clearBinsInPass(X,C.frame,S===0),S===0?f.prepareCoastInPass(X,h,s,C.frame):f.clearActiveInPass(X,C.frame),h===1&&S===0&&g.dispatchInPass(X,r,C.frame),f.projectInPass(X,r,C.frame),f.finalizeActiveInPass(X,C.frame),u.dispatchInPass(X,r,C.width,C.height,C.frame,C.photo,{ids:e.activeIds,dispatch:e.activeDispatch},M),V&&S===J-1&&y.dispatchInPass(X,r,C.width,C.height,C.frame,C.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),f.accumulateWorldGradsInPass(X,C.frame,!0),X.end()}G=L,ae&&f.clearGrowth(Z),E=re(h===N&&!ae),wn(h,s)?f.applyBatchAdamFullInPass(E,r,G.frame):f.applyBatchAdamInPass(E,G.frame)}else{if(G=w.beginStep(Z,h-P-1,h,r,!0),ae&&(f.clearGrowth(Z),G.frame.buffer!==e.frame&&Z.copyBufferToBuffer(G.frame.buffer,G.frame.offset,e.frame,0,Ce)),!E){const T=typeof r=="number"?!$(h,N):h===N&&!ae;E=re(T)}u.clearBinsInPass(E,G.frame),f.prepareCoastInPass(E,h,s,G.frame),h===1&&g.dispatchInPass(E,r,G.frame),f.projectInPass(E,r,G.frame),f.finalizeActiveInPass(E,G.frame),u.dispatchInPass(E,r,G.width,G.height,G.frame,G.photo,{ids:e.activeIds,dispatch:e.activeDispatch},M),V&&y.dispatchInPass(E,r,G.width,G.height,G.frame,G.photo,{ids:e.activeIds,dispatch:e.activeDispatch}),wn(h,s)?f.updateInPass(E,r,h,s,!0,G.frame):f.updateActiveInPass(E,G.frame,!0)}if(ne?f.resetInPass(E,r,G.frame):K&&g.dispatchInPass(E,r,G.frame),ae){const T={buffer:e.frame,offset:0};r=f.growInPass(E,r,T),E.end(),E=void 0,Z.copyBufferToBuffer(e.stats,Ge-4,e.frame,Xe,4);const L=re(h===N);g.dispatchInPass(L,r),L.end(),Y=!0}}E&&(E.end(),E=void 0);const R=k.pop()??e.createBuffer({label:"Training progress",size:m,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});Z.copyBufferToBuffer(e.stats,0,R,0,Ge),A?.resolve(Z,R);const z=Z.finish();w.flushUniforms((N-P)*e.batchViews),c.queue.submit([z]);const j=R.mapAsync(GPUMapMode.READ).catch(h=>({error:h}));return{end:N,steps:N-P,grew:Y,readback:R,ready:j}}const v=performance.now();let I=v;try{let P=W(0,1),H;for(;;){const{end:N,readback:Y}=P,Z=await P.ready;if(Z)throw t.throwIfAborted(),Z.error;const E=performance.now(),ie=N===s;let re;try{t.throwIfAborted();const $=Y.getMappedRange(),R=new Uint32Array($,0,Ge/4);if(R[2])throw new Error("Training exceeded GPU raster capacity. Too many Gaussians overlap in a view.");if(!R[1])throw new Error("Training sampled no valid photo pixels.");const z=R[3];if(!z||z>e.capacity)throw new Error("Training returned an invalid Gaussian count.");if(H?.grew||(r=z),N>d&&y&&(y.dispose(),y=void 0),N===1||ie||P.grew||E-B>=Aa){const D=R[0]/(1024*R[1]);if(i({stage:"Training",completed:N,total:s,loss:D,splats:z}),t.throwIfAborted(),ie)return performance.clearMeasures(ot),performance.measure(ot,{start:v,end:E}),{count:z,loss:D};B=E}const j=H?.end??N,h=o.shDegree>=1&&j>=o.sh1Start;a&&!H?.grew&&j<s&&!Jt()&&E-b>=Ba&&(a(z,j,h),t.throwIfAborted(),b=E),re=_(P.steps,E-I,A?.elapsedMs($)),I=E}finally{Y.unmap(),ie||k.push(Y)}P=H??W(N,re),H=P.end<s?W(P.end,re):void 0}}finally{A?.destroy()}}export{Ln as shouldResetOpacity,Da as trainGaussians};
