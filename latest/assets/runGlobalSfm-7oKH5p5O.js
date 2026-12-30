const ct={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const co={[ct.SIMPLE_PINHOLE]:{id:ct.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[ct.PINHOLE]:{id:ct.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[ct.SIMPLE_RADIAL]:{id:ct.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[ct.RADIAL]:{id:ct.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[ct.OPENCV]:{id:ct.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[ct.OPENCV_FISHEYE]:{id:ct.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[ct.FULL_OPENCV]:{id:ct.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[ct.FOV]:{id:ct.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[ct.SIMPLE_RADIAL_FISHEYE]:{id:ct.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[ct.RADIAL_FISHEYE]:{id:ct.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[ct.THIN_PRISM_FISHEYE]:{id:ct.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[ct.RAD_TAN_THIN_PRISM_FISHEYE]:{id:ct.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[ct.SIMPLE_DIVISION]:{id:ct.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[ct.DIVISION]:{id:ct.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[ct.SIMPLE_FISHEYE]:{id:ct.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[ct.FISHEYE]:{id:ct.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[ct.EUCM]:{id:ct.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[ct.EQUIRECTANGULAR]:{id:ct.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(co).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(co);new Map(Object.values(co).map(n=>[n.colmapName,n.id]));const eo={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function zr(n,t,e,r,i,g,l=0,m=0,c=0,f=0,o=eo){const a=n*n+t*t,s=a*a,x=s*a,y=m!==0||c!==0||f!==0,p=1+e*a+r*s+l*x,v=y?1+m*a+c*s+f*x:1;if(!Number.isFinite(v)||Math.abs(v)<1e-12)return o.x=NaN,o.y=NaN,o.j11=NaN,o.j12=NaN,o.j22=NaN,o.det=NaN,o.valid=!1,!1;const d=y?p/v:p,u=e+2*r*a+3*l*s,b=y?(u*v-p*(m+2*c*a+3*f*s))/(v*v):u,h=2*n*t,w=2*i*t,A=2*g*n;return o.x=n*d+i*h+g*(a+2*n*n),o.y=t*d+i*(a+2*t*t)+g*h,o.j11=d+2*n*n*b+w+6*g*n,o.j12=h*b+2*i*n+g*t*2,o.j22=d+2*t*t*b+6*i*t+A,o.det=o.j11*o.j22-o.j12*o.j12,o.valid=Number.isFinite(o.x)&&Number.isFinite(o.y)&&o.det>0&&o.j11>0&&o.j22>0,o.valid}function aa(n,t,e,r,i,g,l=0,m=0,c=0,f=0,o=eo,a=20,s=1e-20,x=ia){if(e===0&&r===0&&i===0&&g===0&&l===0&&m===0&&c===0&&f===0)return o.x=n,o.y=t,o.valid=!0,!0;let y=n,p=t,v=!1;const d=eo;for(let w=0;w<a;w++){const A=y*y+p*p,P=A*A,S=P*A,I=m!==0||c!==0||f!==0,R=1+e*A+r*P+l*S,B=I?1+m*A+c*P+f*S:1;if(!Number.isFinite(B)||Math.abs(B)<1e-12){v=!0;break}const F=I?R/B:R,_=e+2*r*A+3*l*P,j=I?(_*B-R*(m+2*c*A+3*f*P))/(B*B):_,M=2*y*p,k=y*F+i*M+g*(A+2*y*y)-n,C=p*F+i*(A+2*p*p)+g*M-t,L=F+2*y*y*j+2*i*p+6*g*y,T=M*j+2*i*y+2*g*p,U=F+2*p*p*j+6*i*p+2*g*y,O=L*U-T*T;if(!Number.isFinite(O)||Math.abs(O)<1e-15)break;const N=(U*k-T*C)/O,G=(L*C-T*k)/O;if(y-=N,p-=G,N*N+G*G<s)break}if(v||!Number.isFinite(y)||!Number.isFinite(p))return o.x=n,o.y=t,o.valid=!1,!1;const u=zr(y,p,e,r,i,g,l,m,c,f,d),b=Math.hypot(d.x-n,d.y-t),h=u&&b<=x;return h?(o.x=y,o.y=p,o.valid=!0):(o.x=n,o.y=t,o.valid=!1),h}const ia=.001,dn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},Wn=12,Te=1e-9;function Go(n){switch(n){case dn.SIMPLE_PINHOLE:return ct.SIMPLE_PINHOLE;case dn.PINHOLE:return ct.PINHOLE;case dn.SIMPLE_RADIAL:return ct.SIMPLE_RADIAL;case dn.RADIAL:return ct.RADIAL;case dn.OPENCV:return ct.OPENCV;case dn.FULL_OPENCV:return ct.FULL_OPENCV}}const Or=[{kind:dn.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:dn.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:dn.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:dn.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:dn.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:dn.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],Et={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function xe(n,t,e){const r=t*Wn;if(e===dn.PINHOLE||e===dn.OPENCV||e===dn.FULL_OPENCV)return[n[r],n[r+1],n[r+2],n[r+3]];const i=n[r];return[i,i,n[r+1],n[r+2]]}function lo(n,t,e,r){const i=Or[n],g=[];if(t)for(let l=0;l<i.numFocal;l++)g.push(l);if(e&&g.push(i.numFocal,i.numFocal+1),r)for(let l=0;l<i.numExtra;l++)g.push(i.numFocal+2+l);return g}function Ie(n,t,e,r,i,g,l,m){if(!(g>Te))return!1;const c=1/g,f=r*c,o=i*c,a=t*Wn;let s=f,x=o,y,p,v,d;if(e===dn.SIMPLE_PINHOLE){if(y=n[a],!(y>0))return!1;p=y,v=n[a+1],d=n[a+2]}else if(e===dn.PINHOLE){if(y=n[a],p=n[a+1],!(y>0)||!(p>0))return!1;v=n[a+2],d=n[a+3]}else if(e===dn.SIMPLE_RADIAL){if(y=n[a],!(y>0))return!1;p=y,v=n[a+1],d=n[a+2];const h=n[a+3],w=f*f+o*o,A=1+h*w;s=f*A,x=o*A;const P=A+2*f*f*h,S=2*f*o*h,I=A+2*o*o*h,R=P*I-S*S;if(!Number.isFinite(s)||!Number.isFinite(x)||!(R>0)||!(P>0)||!(I>0))return!1}else if(e===dn.RADIAL){if(y=n[a],!(y>0))return!1;p=y,v=n[a+1],d=n[a+2];const h=n[a+3],w=n[a+4],A=f*f+o*o,P=A*A,S=1+h*A+w*P,I=h+2*w*A;s=f*S,x=o*S;const R=S+2*f*f*I,B=2*f*o*I,F=S+2*o*o*I,_=R*F-B*B;if(!Number.isFinite(s)||!Number.isFinite(x)||!(_>0)||!(R>0)||!(F>0))return!1}else{let h=0,w=0,A=0,P=0,S=0,I=0,R=0,B=0;if(e===dn.OPENCV){if(y=n[a],p=n[a+1],!(y>0)||!(p>0))return!1;v=n[a+2],d=n[a+3],h=n[a+4],w=n[a+5],A=n[a+6],P=n[a+7]}else{if(y=n[a],p=n[a+1],!(y>0)||!(p>0))return!1;v=n[a+2],d=n[a+3],h=n[a+4],w=n[a+5],A=n[a+6],P=n[a+7],S=n[a+8],I=n[a+9],R=n[a+10],B=n[a+11]}if(!zr(f,o,h,w,A,P,S,I,R,B,Et)||!Et.valid)return!1;s=Et.x,x=Et.y}const u=y*s+v,b=p*x+d;return!Number.isFinite(u)||!Number.isFinite(b)?!1:(l[m]=u,l[m+1]=b,!0)}function zo(n,t,e,r,i,g,l,m,c){if(!(g>Te))return!1;const f=1/g,o=r*f,a=i*f,s=t*Wn,x=Wn;let y=o,p=a,v=1,d=0,u=0,b=1,h,w,A,P;if(e===dn.SIMPLE_PINHOLE){if(h=n[s],!(h>0))return!1;w=h,A=n[s+1],P=n[s+2],c[0]=y,c[1]=1,c[2]=0,c[x]=p,c[x+1]=0,c[x+2]=1}else if(e===dn.PINHOLE){if(h=n[s],w=n[s+1],!(h>0)||!(w>0))return!1;A=n[s+2],P=n[s+3],c[0]=y,c[1]=0,c[2]=1,c[3]=0,c[x]=0,c[x+1]=p,c[x+2]=0,c[x+3]=1}else if(e===dn.SIMPLE_RADIAL){if(h=n[s],!(h>0))return!1;w=h,A=n[s+1],P=n[s+2];const j=n[s+3],M=o*o+a*a,k=1+j*M;y=o*k,p=a*k,v=k+2*o*o*j,d=2*o*a*j,u=d,b=k+2*a*a*j;const C=v*b-d*d;if(!Number.isFinite(y)||!Number.isFinite(p)||!(C>0)||!(v>0)||!(b>0))return!1;c[0]=y,c[1]=1,c[2]=0,c[3]=h*o*M,c[x]=p,c[x+1]=0,c[x+2]=1,c[x+3]=w*a*M}else if(e===dn.RADIAL){if(h=n[s],!(h>0))return!1;w=h,A=n[s+1],P=n[s+2];const j=n[s+3],M=n[s+4],k=o*o+a*a,C=k*k,L=1+j*k+M*C,T=j+2*M*k;y=o*L,p=a*L,v=L+2*o*o*T,d=2*o*a*T,u=d,b=L+2*a*a*T;const U=v*b-d*d;if(!Number.isFinite(y)||!Number.isFinite(p)||!(U>0)||!(v>0)||!(b>0))return!1;c[0]=y,c[1]=1,c[2]=0,c[3]=h*o*k,c[4]=h*o*C,c[x]=p,c[x+1]=0,c[x+2]=1,c[x+3]=w*a*k,c[x+4]=w*a*C}else{c.fill(0);let j=0,M=0,k=0,C=0,L=0,T=0,U=0,O=0;if(e===dn.OPENCV){if(h=n[s],w=n[s+1],!(h>0)||!(w>0))return!1;A=n[s+2],P=n[s+3],j=n[s+4],M=n[s+5],k=n[s+6],C=n[s+7]}else{if(h=n[s],w=n[s+1],!(h>0)||!(w>0))return!1;A=n[s+2],P=n[s+3],j=n[s+4],M=n[s+5],k=n[s+6],C=n[s+7],L=n[s+8],T=n[s+9],U=n[s+10],O=n[s+11]}if(!zr(o,a,j,M,k,C,L,T,U,O,Et)||!Et.valid)return!1;y=Et.x,p=Et.y,v=Et.j11,d=Et.j12,u=Et.j12,b=Et.j22;const N=o*o+a*a,G=N*N;if(e===dn.OPENCV){const z=2*o*a;c[0]=y,c[2]=1,c[4]=h*o*N,c[5]=h*o*G,c[6]=h*z,c[7]=h*(N+2*o*o),c[x+1]=p,c[x+3]=1,c[x+4]=w*a*N,c[x+5]=w*a*G,c[x+6]=w*(N+2*a*a),c[x+7]=w*z}else{const z=G*N,D=1+j*N+M*G+L*z,E=1/(1+T*N+U*G+O*z),q=D*E*E,K=2*o*a;c[0]=y,c[2]=1,c[4]=h*o*N*E,c[5]=h*o*G*E,c[6]=h*K,c[7]=h*(N+2*o*o),c[8]=h*o*z*E,c[9]=-h*o*N*q,c[10]=-h*o*G*q,c[11]=-h*o*z*q,c[x+1]=p,c[x+3]=1,c[x+4]=w*a*N*E,c[x+5]=w*a*G*E,c[x+6]=w*(N+2*a*a),c[x+7]=w*K,c[x+8]=w*a*z*E,c[x+9]=-w*a*N*q,c[x+10]=-w*a*G*q,c[x+11]=-w*a*z*q}}const S=h*y+A,I=w*p+P;if(!Number.isFinite(S)||!Number.isFinite(I))return!1;l[0]=S,l[1]=I;const R=h*v,B=h*d,F=w*u,_=w*b;return m[0]=R*f,m[1]=B*f,m[2]=-(R*o+B*a)*f,m[3]=F*f,m[4]=_*f,m[5]=-(F*o+_*a)*f,!0}function qr(n,t,e,r,i,g,l){if(e===dn.SIMPLE_PINHOLE||e===dn.PINHOLE)return g[l]=r,g[l+1]=i,!0;const m=t*Wn;let c=0,f=0,o=0,a=0,s=0,x=0,y=0,p=0;return e===dn.SIMPLE_RADIAL?c=n[m+3]:e===dn.RADIAL?(c=n[m+3],f=n[m+4]):e===dn.OPENCV?(c=n[m+4],f=n[m+5],o=n[m+6],a=n[m+7]):e===dn.FULL_OPENCV&&(c=n[m+4],f=n[m+5],o=n[m+6],a=n[m+7],s=n[m+8],x=n[m+9],y=n[m+10],p=n[m+11]),aa(r,i,c,f,o,a,s,x,y,p,Et,20,1e-20,.001)&&Et.x*Et.x+Et.y*Et.y<=100?(g[l]=Et.x,g[l+1]=Et.y,!0):(g[l]=r,g[l+1]=i,!1)}function sr(n,t,e,r,i,g=.1,l=10,m=1){const c=t*Wn,f=Or[e];for(let p=0;p<f.numParams;p++)if(!Number.isFinite(n[c+p]))return!0;const o=Math.max(1,r,i),[a,s,x,y]=xe(n,t,e);if(a<g*o||a>l*o||s<g*o||s>l*o||r>0&&(x<-r*.5||x>r*1.5)||i>0&&(y<-i*.5||y>i*1.5))return!0;for(let p=0;p<f.numExtra;p++)if(Math.abs(n[c+f.numFocal+2+p])>m)return!0;return!1}function wo(n,t=dn.OPENCV){const e=t===dn.FULL_OPENCV?dn.OPENCV:t;if(n===e)return null;let r=null;switch(n){case dn.SIMPLE_PINHOLE:r=dn.SIMPLE_RADIAL;break;case dn.PINHOLE:r=dn.OPENCV;break;case dn.SIMPLE_RADIAL:r=dn.RADIAL;break;case dn.RADIAL:r=dn.OPENCV;break;default:return null}return r>e?null:r}function vo(n,t,e,r){if(e===r)return;const i=t*Wn,[g,l,m,c]=xe(n,t,e);let f=0,o=0,a=0,s=0;switch(e===dn.SIMPLE_RADIAL?f=n[i+3]:e===dn.RADIAL?(f=n[i+3],o=n[i+4]):(e===dn.OPENCV||e===dn.FULL_OPENCV)&&(f=n[i+4],o=n[i+5],a=n[i+6],s=n[i+7]),n.fill(0,i,i+Wn),r){case dn.SIMPLE_PINHOLE:n[i]=g,n[i+1]=m,n[i+2]=c;break;case dn.PINHOLE:n[i]=g,n[i+1]=l,n[i+2]=m,n[i+3]=c;break;case dn.SIMPLE_RADIAL:n[i]=g,n[i+1]=m,n[i+2]=c,n[i+3]=f;break;case dn.RADIAL:n[i]=g,n[i+1]=m,n[i+2]=c,n[i+3]=f,n[i+4]=o;break;case dn.OPENCV:case dn.FULL_OPENCV:n[i]=g,n[i+1]=l,n[i+2]=m,n[i+3]=c,n[i+4]=f,n[i+5]=o,n[i+6]=a,n[i+7]=s;break}}const Vr=new Float64Array(2);function sa(n,t,e,r,i){const g=t*Wn,[l,m,c,f]=xe(n,t,e);if(!Number.isFinite(l)||!Number.isFinite(m)||!Number.isFinite(c)||!Number.isFinite(f)||!(l>0)||!(m>0))return!1;if(e===dn.SIMPLE_PINHOLE||e===dn.PINHOLE)return!0;let o=0,a=0,s=0,x=0,y=0,p=0,v=0,d=0;if(e===dn.SIMPLE_RADIAL)o=n[g+3];else if(e===dn.RADIAL)o=n[g+3],a=n[g+4];else if(e===dn.OPENCV){if(o=n[g+4],a=n[g+5],s=n[g+6],x=n[g+7],Math.abs(s)>.03||Math.abs(x)>.03||Math.abs(l-m)/Math.max(l,m)>.03)return!1}else if(o=n[g+4],a=n[g+5],s=n[g+6],x=n[g+7],y=n[g+8],p=n[g+9],v=n[g+10],d=n[g+11],Math.abs(s)>.03||Math.abs(x)>.03||Math.abs(l-m)/Math.max(l,m)>.03)return!1;if(!Number.isFinite(o)||!Number.isFinite(a)||!Number.isFinite(s)||!Number.isFinite(x)||!Number.isFinite(y)||!Number.isFinite(p)||!Number.isFinite(v)||!Number.isFinite(d)||Math.abs(o)>.65||Math.abs(a)>.45||!(r>0)||!(i>0))return!1;const u=6,b=1/l,h=1/m;for(let w=0;w<=u;w++){const A=w/u*i,P=(A-f)*h;for(let S=0;S<=u;S++){const I=S/u*r,R=(I-c)*b;if(!qr(n,t,e,R,P,Vr,0))return!1;const B=Vr[0],F=Vr[1];if(!zr(B,F,o,a,s,x,y,p,v,d,Et)||!Et.valid||!(Et.det>.1)||!(Et.j11>.1)||!(Et.j22>.1))return!1;if((S===0||S===u)&&(w===0||w===u)){const j=l*Et.x+c,M=m*Et.y+f;if(!Number.isFinite(j)||!Number.isFinite(M)||Math.hypot(j-I,M-A)>.1)return!1}}}return!0}var ca=`// ---------------------------------------------------------------------------
// Matrix-free Schur-complement Levenberg-Marquardt Bundle Adjustment (Soft-L1)
//
// Atomic-free, fully deterministic WebGPU compute kernels supporting COLMAP
// camera models:
//   0: SIMPLE_PINHOLE  [f, cx, cy]
//   1: PINHOLE         [fx, fy, cx, cy]
//   2: SIMPLE_RADIAL   [f, cx, cy, k1]
//   3: RADIAL          [f, cx, cy, k1, k2]
//   4: OPENCV          [fx, fy, cx, cy, k1, k2, p1, p2]
//
// Memory layout optimizations:
//   - \`obsJy\`: compacted \`vec2f\` (8 B/entry); global indices derived from \`entityStatic\`.
//   - \`obsEval\`: compacted 32 B (\`jx0, wrx, jx1, wry\`).
//   - \`obsS\`: split \`vec2f\` (8 B/obs) for low-bandwidth gathers in reducePoses/reduceCamsChunked.
//   - \`entityStatic\`: unified \`[imgStatic (12*numImages), camStatic (28*numCameras)]\`.
//   - Shared-memory tree reductions (~7 barriers) in strictly uniform control flow.
//   - Parallel \`pcgApplyBlocks\` across \`ceil(numBlocks/64)\` workgroups with exact k-bounded loops.
//
// NOTE: Each entry point uses its own explicit GPUBindGroupLayout in
// \`gpuSchurBaPipelines.ts\`, binds at most 8 storage buffers, and avoids atomics.
// ---------------------------------------------------------------------------

const WG_SIZE: u32 = 64u;
const CAM_PARAM_STRIDE: u32 = 12u;
const IMG_POSE_STRIDE: u32 = 12u;
const IMG_STATIC_STRIDE: u32 = 12u;
const CAM_STATIC_STRIDE: u32 = 28u;

const MODEL_SIMPLE_PINHOLE: u32 = 0u;
const MODEL_PINHOLE: u32 = 1u;
const MODEL_SIMPLE_RADIAL: u32 = 2u;
const MODEL_RADIAL: u32 = 3u;
const MODEL_OPENCV: u32 = 4u;

const CAM_BLOCK_STRIDE: u32 = 36u; // 8 * 9 / 2 lower-triangle entries
const MAX_POSE_FREE: u32 = 6u;
const MAX_CAM_FREE: u32 = 8u;
const MAX_POSE_TRI: u32 = 21u; // 6 * 7 / 2

struct BaUniforms {
  numObs: u32,
  numPts: u32,
  numY: u32,
  numImages: u32,
  numCameras: u32,
  numCamChunks: u32,
  invRadius: f32,
  depthEps: f32,
  pcgScale: f32,
  _p0: u32,
  _p1: u32,
  _p2: u32,
};

struct ObsStatic {
  pt: u32,
  img: u32,
  cam: u32,
  csrStart: u32,
  u: f32,       // obs_u - cx0[cam]
  v: f32,       // obs_v - cy0[cam]
  csrLen: u32,
  _pad: u32,
};

struct ObsEval {
  jx0: vec3f,
  wrx: f32,
  jx1: vec3f,
  wry: f32,
};

struct PtNormal {
  v00: f32,
  v01: f32,
  v02: f32,
  v11: f32,
  v12: f32,
  v22: f32,
  gx0: f32,
  gx1: f32,
  gx2: f32,
  _p0: f32,
  _p1: f32,
  _p2: f32,
};

struct PtVinv {
  v00: f32,
  v01: f32,
  v02: f32,
  v11: f32,
  v12: f32,
  v22: f32,
  vgx0: f32,
  vgx1: f32,
  vgx2: f32,
  ok: f32,
  _p0: f32,
  _p1: f32,
};

// Shared group-0 binding declarations. Each entry point only statically
// references the bindings listed in its dedicated GPUBindGroupLayout.
@group(0) @binding(0)  var<uniform> uniforms: BaUniforms;
@group(0) @binding(1)  var<storage, read> obsStatic: array<ObsStatic>;
@group(0) @binding(2)  var<storage, read> entityStatic: array<i32>; // [imgStatic (12*numImages), camStatic (28*numCameras)]
@group(0) @binding(3)  var<storage, read> sceneParams: array<f32>;  // [imgPose (12*numImages), camParams (12*numCameras)]
@group(0) @binding(4)  var<storage, read> ptXyz: array<vec4f>;
@group(0) @binding(5)  var<storage, read_write> obsEvalRW: array<ObsEval>;
@group(0) @binding(6)  var<storage, read> obsEvalR: array<ObsEval>;
@group(0) @binding(7)  var<storage, read_write> obsJyRW: array<vec2f>;
@group(0) @binding(8)  var<storage, read> obsJyR: array<vec2f>;
@group(0) @binding(9)  var<storage, read_write> obsSRW: array<vec2f>;
@group(0) @binding(10) var<storage, read> obsSR: array<vec2f>;
@group(0) @binding(11) var<storage, read_write> wgStats: array<vec4f>;
@group(0) @binding(12) var<storage, read> ptPtr: array<u32>;
@group(0) @binding(13) var<storage, read_write> ptNormalRW: array<PtNormal>;
@group(0) @binding(14) var<storage, read> ptNormalR: array<PtNormal>;
@group(0) @binding(15) var<storage, read_write> ptVinvRW: array<PtVinv>;
@group(0) @binding(16) var<storage, read> ptVinvR: array<PtVinv>;
@group(0) @binding(17) var<storage, read> imgObsList: array<u32>;
@group(0) @binding(18) var<storage, read> camObsList: array<u32>;
@group(0) @binding(19) var<storage, read> camChunks: array<vec4u>; // (cam, start, end, outOff)
@group(0) @binding(20) var<storage, read_write> outY: array<f32>;
@group(0) @binding(21) var<storage, read> outYR: array<f32>;
@group(0) @binding(22) var<storage, read_write> poseBlocks: array<f32>;
@group(0) @binding(23) var<storage, read_write> diagY: array<f32>;
@group(0) @binding(24) var<storage, read_write> camPartials: array<f32>;
@group(0) @binding(25) var<storage, read> camPartialsR: array<f32>;
@group(0) @binding(26) var<storage, read_write> camBlockPartials: array<f32>;
@group(0) @binding(27) var<storage, read> inY: array<f32>;
@group(0) @binding(28) var<storage, read_write> inYRW: array<f32>;
@group(0) @binding(29) var<storage, read_write> deltaXRW: array<vec4f>;
@group(0) @binding(30) var<storage, read> deltaXR: array<vec4f>;
// Resident-GPU batched PCG bindings (explicit per-entry layouts in gpuSchurBaPipelines.ts).
@group(0) @binding(31) var<uniform> pcgParams: vec4u; // (numY, numBlocks, numCamChunks, maxIters)
@group(0) @binding(32) var<storage, read_write> pcgScalars: array<f32>; // [rz, pAp, rNormSq, tolSq, done, qPrev, iter, failFlag]
@group(0) @binding(33) var<storage, read> pcgScalarsR: array<f32>;
@group(0) @binding(34) var<storage, read_write> pcgXRZ: array<vec4f>; // (xY, rY, zOrApY, dampY)
@group(0) @binding(35) var<storage, read> pcgXRZR: array<vec4f>;
@group(0) @binding(36) var<storage, read> pcgBlocks: array<vec4u>; // (start, len, lOff, invDOff)
@group(0) @binding(37) var<storage, read> pcgBlockData: array<f32>;
@group(0) @binding(38) var<storage, read> rhsYR: array<f32>;
@group(0) @binding(39) var<storage, read_write> pcgIndirect: array<u32>; // 4 x vec4u (pts, imgs, camChunks, blockWg)

var<workgroup> wgBuf0: array<f32, 64>;
var<workgroup> wgBuf1: array<f32, 64>;
var<workgroup> wgU32: array<u32, 64>;
var<workgroup> wgVec: array<f32, 64u * 8u>;
var<workgroup> wgTri: array<f32, 64u * 36u>; // 9 KiB, fits well under 16 KiB limit

fn isFiniteF32(v: f32) -> bool {
  return (v == v) && (abs(v) < 3.4e38);
}

fn obsIsValid(ev: ObsEval) -> bool {
  return dot(ev.jx0, ev.jx0) + dot(ev.jx1, ev.jx1) > 0.0;
}

fn lmDampDiagonal(diag: f32) -> f32 {
  var safeDiag = 0.0;
  if (diag > 0.0 && isFiniteF32(diag)) {
    safeDiag = diag;
  }
  return clamp(safeDiag, 1e-6, 1e32);
}

fn safeNorm2(rx: f32, ry: f32) -> f32 {
  let ax = abs(rx);
  let ay = abs(ry);
  let m = max(ax, ay);
  if (m == 0.0) { return 0.0; }
  if (!isFiniteF32(m)) { return m; }
  let sx = ax / m;
  let sy = ay / m;
  return m * sqrt(sx * sx + sy * sy);
}

fn softL1CostNorm(r: f32) -> f32 {
  if (!isFiniteF32(r)) {
    return 3.4e38;
  }
  // Avoid r^2 overflow in f32 for large residuals.
  if (r > 1e4) {
    return r - 1.0;
  }
  let sq = r * r;
  // Numerically stable form of sqrt(1 + sq) - 1 (avoids cancellation for small sq).
  return sq / (sqrt(1.0 + sq) + 1.0);
}

fn imgBaseOf(imgIdx: u32) -> u32 {
  return imgIdx * IMG_STATIC_STRIDE;
}

fn camBaseOf(camIdx: u32, numImages: u32) -> u32 {
  return numImages * IMG_STATIC_STRIDE + camIdx * CAM_STATIC_STRIDE;
}

fn neumaierAdd(sum: ptr<function, f32>, comp: ptr<function, f32>, x: f32) {
  let s = *sum;
  let t = s + x;
  if (abs(s) >= abs(x)) {
    *comp += (s - t) + x;
  } else {
    *comp += (x - t) + s;
  }
  *sum = t;
}

fn zeroPcgIndirect() {
  pcgIndirect[0] = 0u;
  pcgIndirect[4] = 0u;
  pcgIndirect[8] = 0u;
  pcgIndirect[12] = 0u;
}

fn wgReduceSum(tid: u32, val: f32) -> f32 {
  wgBuf0[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgBuf0[tid] += wgBuf0[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgBuf0[tid] += wgBuf0[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgBuf0[tid] += wgBuf0[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgBuf0[tid] += wgBuf0[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgBuf0[tid] += wgBuf0[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgBuf0[tid] += wgBuf0[tid + 1u]; }
  workgroupBarrier();
  let res = wgBuf0[0];
  workgroupBarrier();
  return res;
}

fn wgReduceSumPair(tid: u32, v0: f32, v1: f32) -> vec2f {
  wgBuf0[tid] = v0;
  wgBuf1[tid] = v1;
  workgroupBarrier();
  if (tid < 32u) {
    wgBuf0[tid] += wgBuf0[tid + 32u];
    wgBuf1[tid] += wgBuf1[tid + 32u];
  }
  workgroupBarrier();
  if (tid < 16u) {
    wgBuf0[tid] += wgBuf0[tid + 16u];
    wgBuf1[tid] += wgBuf1[tid + 16u];
  }
  workgroupBarrier();
  if (tid < 8u) {
    wgBuf0[tid] += wgBuf0[tid + 8u];
    wgBuf1[tid] += wgBuf1[tid + 8u];
  }
  workgroupBarrier();
  if (tid < 4u) {
    wgBuf0[tid] += wgBuf0[tid + 4u];
    wgBuf1[tid] += wgBuf1[tid + 4u];
  }
  workgroupBarrier();
  if (tid < 2u) {
    wgBuf0[tid] += wgBuf0[tid + 2u];
    wgBuf1[tid] += wgBuf1[tid + 2u];
  }
  workgroupBarrier();
  if (tid < 1u) {
    wgBuf0[tid] += wgBuf0[tid + 1u];
    wgBuf1[tid] += wgBuf1[tid + 1u];
  }
  workgroupBarrier();
  let res = vec2f(wgBuf0[0], wgBuf1[0]);
  workgroupBarrier();
  return res;
}

fn wgReduceMax(tid: u32, val: f32) -> f32 {
  wgBuf0[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 32u]); }
  workgroupBarrier();
  if (tid < 16u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 16u]); }
  workgroupBarrier();
  if (tid < 8u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 8u]); }
  workgroupBarrier();
  if (tid < 4u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 4u]); }
  workgroupBarrier();
  if (tid < 2u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 2u]); }
  workgroupBarrier();
  if (tid < 1u) { wgBuf0[tid] = max(wgBuf0[tid], wgBuf0[tid + 1u]); }
  workgroupBarrier();
  let res = wgBuf0[0];
  workgroupBarrier();
  return res;
}

fn wgReduceOrU32(tid: u32, val: u32) -> u32 {
  wgU32[tid] = val;
  workgroupBarrier();
  if (tid < 32u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 32u]; }
  workgroupBarrier();
  if (tid < 16u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 16u]; }
  workgroupBarrier();
  if (tid < 8u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 8u]; }
  workgroupBarrier();
  if (tid < 4u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 4u]; }
  workgroupBarrier();
  if (tid < 2u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 2u]; }
  workgroupBarrier();
  if (tid < 1u) { wgU32[tid] = wgU32[tid] | wgU32[tid + 1u]; }
  workgroupBarrier();
  let res = wgU32[0];
  workgroupBarrier();
  return res;
}

struct ProjResult {
  u: f32,
  v: f32,
  ok: bool,
  dPoint0: vec3f,
  dPoint1: vec3f,
  dParam0: array<f32, 8>,
  dParam1: array<f32, 8>,
};

fn projectOnly(camOff: u32, kind: u32, xc: f32, yc: f32, zc: f32) -> vec3f {
  // Returns vec3f(u_centered, v_centered, ok ? 1.0 : 0.0).
  // Enforces strict orientation-preserving Jacobian guard matching projectWithJacobian.
  if (!(zc > uniforms.depthEps)) {
    return vec3f(0.0, 0.0, 0.0);
  }
  let invZ = 1.0 / zc;
  let a = xc * invZ;
  let b = yc * invZ;
  var mx = a;
  var my = b;
  var fx = 0.0;
  var fy = 0.0;
  var dcx = 0.0;
  var dcy = 0.0;

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
  } else if (kind == MODEL_SIMPLE_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
    let j00 = radial + 2.0 * a * a * k1;
    let j01 = 2.0 * a * b * k1;
    let j11 = radial + 2.0 * b * b * k1;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return vec3f(0.0, 0.0, 0.0);
    }
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    mx = a * radial;
    my = b * radial;
    let j00 = radial + 2.0 * a * a * rp;
    let j01 = 2.0 * a * b * rp;
    let j11 = radial + 2.0 * b * b * rp;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return vec3f(0.0, 0.0, 0.0);
    }
  } else if (kind == MODEL_OPENCV) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    let k1 = sceneParams[camOff + 4u];
    let k2 = sceneParams[camOff + 5u];
    let p1 = sceneParams[camOff + 6u];
    let p2 = sceneParams[camOff + 7u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
    let j00 = radial + 2.0 * a * a * rp + 2.0 * p1 * b + 6.0 * p2 * a;
    let j01 = ab2 * rp + 2.0 * p1 * a + 2.0 * p2 * b;
    let j11 = radial + 2.0 * b * b * rp + 6.0 * p1 * b + 2.0 * p2 * a;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return vec3f(0.0, 0.0, 0.0);
    }
  } else {
    return vec3f(0.0, 0.0, 0.0);
  }

  let u = fx * mx + dcx;
  let v = fy * my + dcy;
  if (!isFiniteF32(u) || !isFiniteF32(v)) {
    return vec3f(0.0, 0.0, 0.0);
  }
  return vec3f(u, v, 1.0);
}

fn projectWithJacobian(camOff: u32, kind: u32, xc: f32, yc: f32, zc: f32) -> ProjResult {
  var res: ProjResult;
  res.u = 0.0;
  res.v = 0.0;
  res.ok = false;
  res.dPoint0 = vec3f(0.0);
  res.dPoint1 = vec3f(0.0);
  for (var i = 0u; i < 8u; i++) {
    res.dParam0[i] = 0.0;
    res.dParam1[i] = 0.0;
  }

  if (!(zc > uniforms.depthEps)) { return res; }
  let invZ = 1.0 / zc;
  let a = xc * invZ;
  let b = yc * invZ;

  var mx = a;
  var my = b;
  var j00 = 1.0;
  var j01 = 0.0;
  var j10 = 0.0;
  var j11 = 1.0;
  var fx = 0.0;
  var fy = 0.0;
  var dcx = 0.0;
  var dcy = 0.0;
  var numParams = 0u;

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    numParams = 3u;
    res.dParam0[0] = mx;  res.dParam1[0] = my;
    res.dParam0[1] = 1.0; res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0; res.dParam1[2] = 1.0;
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    numParams = 4u;
    res.dParam0[0] = mx;  res.dParam1[0] = 0.0;
    res.dParam0[1] = 0.0; res.dParam1[1] = my;
    res.dParam0[2] = 1.0; res.dParam1[2] = 0.0;
    res.dParam0[3] = 0.0; res.dParam1[3] = 1.0;
  } else if (kind == MODEL_SIMPLE_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * k1;
    j01 = 2.0 * a * b * k1;
    j10 = j01;
    j11 = radial + 2.0 * b * b * k1;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    numParams = 4u;
    res.dParam0[0] = mx;          res.dParam1[0] = my;
    res.dParam0[1] = 1.0;         res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0;         res.dParam1[2] = 1.0;
    res.dParam0[3] = fx * a * r2; res.dParam1[3] = fy * b * r2;
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    mx = a * radial;
    my = b * radial;
    j00 = radial + 2.0 * a * a * rp;
    j01 = 2.0 * a * b * rp;
    j10 = j01;
    j11 = radial + 2.0 * b * b * rp;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    numParams = 5u;
    res.dParam0[0] = mx;          res.dParam1[0] = my;
    res.dParam0[1] = 1.0;         res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0;         res.dParam1[2] = 1.0;
    res.dParam0[3] = fx * a * r2; res.dParam1[3] = fy * b * r2;
    res.dParam0[4] = fx * a * r4; res.dParam1[4] = fy * b * r4;
  } else if (kind == MODEL_OPENCV) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
    let k1 = sceneParams[camOff + 4u];
    let k2 = sceneParams[camOff + 5u];
    let p1 = sceneParams[camOff + 6u];
    let p2 = sceneParams[camOff + 7u];
    let r2 = a * a + b * b;
    let r4 = r2 * r2;
    let radial = 1.0 + k1 * r2 + k2 * r4;
    let rp = k1 + 2.0 * k2 * r2;
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
    j00 = radial + 2.0 * a * a * rp + 2.0 * p1 * b + 6.0 * p2 * a;
    j01 = ab2 * rp + 2.0 * p1 * a + 2.0 * p2 * b;
    j10 = j01;
    j11 = radial + 2.0 * b * b * rp + 6.0 * p1 * b + 2.0 * p2 * a;
    let det = j00 * j11 - j01 * j01;
    if (!isFiniteF32(mx) || !isFiniteF32(my) || !(det > 0.0) || !(j00 > 0.0) || !(j11 > 0.0)) {
      return res;
    }
    numParams = 8u;
    res.dParam0[0] = mx;                        res.dParam1[0] = 0.0;
    res.dParam0[1] = 0.0;                       res.dParam1[1] = my;
    res.dParam0[2] = 1.0;                       res.dParam1[2] = 0.0;
    res.dParam0[3] = 0.0;                       res.dParam1[3] = 1.0;
    res.dParam0[4] = fx * a * r2;               res.dParam1[4] = fy * b * r2;
    res.dParam0[5] = fx * a * r4;               res.dParam1[5] = fy * b * r4;
    res.dParam0[6] = fx * ab2;                  res.dParam1[6] = fy * (r2 + 2.0 * b * b);
    res.dParam0[7] = fx * (r2 + 2.0 * a * a);   res.dParam1[7] = fy * ab2;
  } else {
    return res;
  }

  let u = fx * mx + dcx;
  let v = fy * my + dcy;
  if (!isFiniteF32(u) || !isFiniteF32(v)) { return res; }
  res.u = u;
  res.v = v;

  let fxJ00 = fx * j00;
  let fxJ01 = fx * j01;
  let fyJ10 = fy * j10;
  let fyJ11 = fy * j11;
  let dp0 = vec3f(fxJ00 * invZ, fxJ01 * invZ, -(fxJ00 * a + fxJ01 * b) * invZ);
  let dp1 = vec3f(fyJ10 * invZ, fyJ11 * invZ, -(fyJ10 * a + fyJ11 * b) * invZ);
  if (!isFiniteF32(dp0.x) || !isFiniteF32(dp0.y) || !isFiniteF32(dp0.z) ||
      !isFiniteF32(dp1.x) || !isFiniteF32(dp1.y) || !isFiniteF32(dp1.z)) {
    return res;
  }
  for (var i = 0u; i < numParams; i++) {
    if (!isFiniteF32(res.dParam0[i]) || !isFiniteF32(res.dParam1[i])) {
      return res;
    }
  }
  res.dPoint0 = dp0;
  res.dPoint1 = dp1;
  res.ok = true;
  return res;
}

// ---------------------------------------------------------------------------
// 1. evalObs: per-observation Soft-L1 residual, cost, J_p (32 B), J_y (vec2f)
// Bindings: U0, S1..S4 (r), S5, S7, S11 (rw)  [7 storage buffers]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalObs(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var localCost = 0.0;
  var localErr = 0.0;
  var localValid = 0.0;

  if (o < uniforms.numObs) {
    let obs = obsStatic[o];
    let imgBase = imgBaseOf(obs.img);
    let camBase = camBaseOf(obs.cam, uniforms.numImages);
    let camKind = bitcast<u32>(entityStatic[camBase]);
    let camNumFree = bitcast<u32>(entityStatic[camBase + 4u]);
    let po = obs.img * IMG_POSE_STRIDE;
    let camOff = uniforms.numImages * IMG_POSE_STRIDE + obs.cam * CAM_PARAM_STRIDE;

    let p = ptXyz[obs.pt].xyz;
    let r0 = vec3f(sceneParams[po], sceneParams[po + 1u], sceneParams[po + 2u]);
    let r1 = vec3f(sceneParams[po + 3u], sceneParams[po + 4u], sceneParams[po + 5u]);
    let r2 = vec3f(sceneParams[po + 6u], sceneParams[po + 7u], sceneParams[po + 8u]);
    let t = vec3f(sceneParams[po + 9u], sceneParams[po + 10u], sceneParams[po + 11u]);

    let rotX = dot(r0, p);
    let rotY = dot(r1, p);
    let rotZ = dot(r2, p);
    let xc = rotX + t.x;
    let yc = rotY + t.y;
    let zc = rotZ + t.z;

    let pr = projectWithJacobian(camOff, camKind, xc, yc, zc);
    var ev: ObsEval;
    ev.jx0 = vec3f(0.0);
    ev.wrx = 0.0;
    ev.jx1 = vec3f(0.0);
    ev.wry = 0.0;

    var obsOk = false;
    if (pr.ok) {
      let rx = pr.u - obs.u;
      let ry = pr.v - obs.v;
      let r = safeNorm2(rx, ry);
      if (isFiniteF32(r)) {
        let s1 = select(sqrt(1.0 + r * r), r, r > 1e4);
        let w = select(1.0 / sqrt(s1), 0.0, !(s1 > 0.0) || !isFiniteF32(s1));
        let wrx = rx * w;
        let wry = ry * w;
        let p0 = pr.dPoint0;
        let p1 = pr.dPoint1;

        let jx0 = vec3f(
          (p0.x * r0.x + p0.y * r1.x + p0.z * r2.x) * w,
          (p0.x * r0.y + p0.y * r1.y + p0.z * r2.y) * w,
          (p0.x * r0.z + p0.y * r1.z + p0.z * r2.z) * w,
        );
        let jx1 = vec3f(
          (p1.x * r0.x + p1.y * r1.x + p1.z * r2.x) * w,
          (p1.x * r0.y + p1.y * r1.y + p1.z * r2.y) * w,
          (p1.x * r0.z + p1.y * r1.z + p1.z * r2.z) * w,
        );

        let finiteOk =
          isFiniteF32(w) && isFiniteF32(wrx) && isFiniteF32(wry) &&
          isFiniteF32(jx0.x) && isFiniteF32(jx0.y) && isFiniteF32(jx0.z) &&
          isFiniteF32(jx1.x) && isFiniteF32(jx1.y) && isFiniteF32(jx1.z) &&
          (dot(jx0, jx0) + dot(jx1, jx1) > 0.0);

        if (finiteOk) {
          ev.jx0 = jx0;
          ev.wrx = wrx;
          ev.jx1 = jx1;
          ev.wry = wry;

          var dPose0: array<f32, 6>;
          var dPose1: array<f32, 6>;
          dPose0[0] = -p0.y * rotZ + p0.z * rotY;
          dPose0[1] =  p0.x * rotZ - p0.z * rotX;
          dPose0[2] = -p0.x * rotY + p0.y * rotX;
          dPose0[3] =  p0.x;
          dPose0[4] =  p0.y;
          dPose0[5] =  p0.z;
          dPose1[0] = -p1.y * rotZ + p1.z * rotY;
          dPose1[1] =  p1.x * rotZ - p1.z * rotX;
          dPose1[2] = -p1.x * rotY + p1.y * rotX;
          dPose1[3] =  p1.x;
          dPose1[4] =  p1.y;
          dPose1[5] =  p1.z;

          var jyFinite = true;
          for (var d = 0u; d < 6u; d++) {
            if (entityStatic[imgBase + d] < 0) { continue; }
            if (!isFiniteF32(dPose0[d] * w) || !isFiniteF32(dPose1[d] * w)) {
              jyFinite = false;
              break;
            }
          }
          if (jyFinite) {
            var localLen = 0u;
            let csrBase = obs.csrStart;
            for (var d = 0u; d < 6u; d++) {
              if (entityStatic[imgBase + d] < 0) { continue; }
              obsJyRW[csrBase + localLen] = vec2f(dPose0[d] * w, dPose1[d] * w);
              localLen += 1u;
            }
            for (var j = 0u; j < camNumFree; j++) {
              let col = bitcast<u32>(entityStatic[camBase + 20u + j]);
              if (entityStatic[camBase + 8u + col] < 0) { continue; }
              obsJyRW[csrBase + localLen] = vec2f(pr.dParam0[col] * w, pr.dParam1[col] * w);
              localLen += 1u;
            }
            localCost = softL1CostNorm(r);
            localErr = r;
            localValid = 1.0;
            obsOk = true;
          }
        }
      }
    }

    if (!obsOk) {
      ev.jx0 = vec3f(0.0);
      ev.wrx = 0.0;
      ev.jx1 = vec3f(0.0);
      ev.wry = 0.0;
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        obsJyRW[csrBase + i] = vec2f(0.0);
      }
    }

    obsEvalRW[o] = ev;
  }

  let pairSum = wgReduceSumPair(lid.x, localCost, localErr);
  let validSum = wgReduceSum(lid.x, localValid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, validSum);
  }
}

// ---------------------------------------------------------------------------
// 2a. reducePoints: deterministic point-grouped V_p (sym 3x3), gX_p, and init obsS
// Bindings: U0, S12 (r), S6 (r), S13 (rw), S9 (rw), S11 (rw)  [5 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reducePoints(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var localMaxGx = 0.0;

  if (p < uniforms.numPts) {
    let start = ptPtr[p];
    let end = ptPtr[p + 1u];

    var v00 = 0.0; var c00 = 0.0;
    var v01 = 0.0; var c01 = 0.0;
    var v02 = 0.0; var c02 = 0.0;
    var v11 = 0.0; var c11 = 0.0;
    var v12 = 0.0; var c12 = 0.0;
    var v22 = 0.0; var c22 = 0.0;
    var gx0 = 0.0; var cg0 = 0.0;
    var gx1 = 0.0; var cg1 = 0.0;
    var gx2 = 0.0; var cg2 = 0.0;

    for (var o = start; o < end; o++) {
      let ev = obsEvalR[o];
      if (!obsIsValid(ev)) {
        obsSRW[o] = vec2f(0.0);
        continue;
      }
      obsSRW[o] = vec2f(ev.wrx, ev.wry);
      let j0 = ev.jx0;
      let j1 = ev.jx1;
      neumaierAdd(&v00, &c00, j0.x * j0.x + j1.x * j1.x);
      neumaierAdd(&v01, &c01, j0.x * j0.y + j1.x * j1.y);
      neumaierAdd(&v02, &c02, j0.x * j0.z + j1.x * j1.z);
      neumaierAdd(&v11, &c11, j0.y * j0.y + j1.y * j1.y);
      neumaierAdd(&v12, &c12, j0.y * j0.z + j1.y * j1.z);
      neumaierAdd(&v22, &c22, j0.z * j0.z + j1.z * j1.z);
      neumaierAdd(&gx0, &cg0, j0.x * ev.wrx + j1.x * ev.wry);
      neumaierAdd(&gx1, &cg1, j0.y * ev.wrx + j1.y * ev.wry);
      neumaierAdd(&gx2, &cg2, j0.z * ev.wrx + j1.z * ev.wry);
    }

    var n: PtNormal;
    n.v00 = v00 + c00;
    n.v01 = v01 + c01;
    n.v02 = v02 + c02;
    n.v11 = v11 + c11;
    n.v12 = v12 + c12;
    n.v22 = v22 + c22;
    n.gx0 = gx0 + cg0;
    n.gx1 = gx1 + cg1;
    n.gx2 = gx2 + cg2;
    n._p0 = 0.0;
    n._p1 = 0.0;
    n._p2 = 0.0;
    ptNormalRW[p] = n;

    localMaxGx = max(abs(n.gx0), max(abs(n.gx1), abs(n.gx2)));
  }

  let maxGx = wgReduceMax(lid.x, localMaxGx);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, maxGx, 0.0);
  }
}

// ---------------------------------------------------------------------------
// 2b. invertPointsAndRhsObs: damp V_p, diagonally equilibrated SPD 3x3 inverse,
//     compute vInvGx, and write obsS[o] = Jx_o * vInvGx for rhsY.
// Bindings: U0, S12 (r), S14 (r), S6 (r), S15 (rw), S9 (rw), S11 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn invertPointsAndRhsObs(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var singular = 0u;

  if (p < uniforms.numPts) {
    let n = ptNormalR[p];
    let a00 = n.v00 + lmDampDiagonal(n.v00) * uniforms.invRadius;
    let a11 = n.v11 + lmDampDiagonal(n.v11) * uniforms.invRadius;
    let a22 = n.v22 + lmDampDiagonal(n.v22) * uniforms.invRadius;

    var out: PtVinv;
    out.v00 = 0.0; out.v01 = 0.0; out.v02 = 0.0;
    out.v11 = 0.0; out.v12 = 0.0; out.v22 = 0.0;
    out.vgx0 = 0.0; out.vgx1 = 0.0; out.vgx2 = 0.0;
    out.ok = 0.0; out._p0 = 0.0; out._p1 = 0.0;

    if (!(a00 > 0.0) || !(a11 > 0.0) || !(a22 > 0.0) ||
        !isFiniteF32(a00) || !isFiniteF32(a11) || !isFiniteF32(a22)) {
      singular = 1u;
    } else {
      // Diagonal equilibration prevents f32 underflow/overflow in cofactor det.
      let s0 = 1.0 / sqrt(a00);
      let s1 = 1.0 / sqrt(a11);
      let s2 = 1.0 / sqrt(a22);
      let b01 = n.v01 * s0 * s1;
      let b02 = n.v02 * s0 * s2;
      let b12 = n.v12 * s1 * s2;

      let c00 = 1.0 - b12 * b12;
      let c01 = -(b01 - b12 * b02);
      let c02 = b01 * b12 - b02;
      let c11 = 1.0 - b02 * b02;
      let c12 = -(b12 - b01 * b02);
      let c22 = 1.0 - b01 * b01;
      let det = c00 + b01 * c01 + b02 * c02;

      // Strict SPD check matching CPU invertSym3x3: det > tol and positive diagonal cofactors.
      if (!isFiniteF32(det) || !(det > 1e-12) || !(c00 > 0.0) || !(c11 > 0.0) || !(c22 > 0.0)) {
        singular = 1u;
      } else {
        let invDet = 1.0 / det;
        let i00 = c00 * invDet * s0 * s0;
        let i01 = c01 * invDet * s0 * s1;
        let i02 = c02 * invDet * s0 * s2;
        let i11 = c11 * invDet * s1 * s1;
        let i12 = c12 * invDet * s1 * s2;
        let i22 = c22 * invDet * s2 * s2;
        let vgx0 = i00 * n.gx0 + i01 * n.gx1 + i02 * n.gx2;
        let vgx1 = i01 * n.gx0 + i11 * n.gx1 + i12 * n.gx2;
        let vgx2 = i02 * n.gx0 + i12 * n.gx1 + i22 * n.gx2;
        if (!isFiniteF32(i00) || !isFiniteF32(i01) || !isFiniteF32(i02) ||
            !isFiniteF32(i11) || !isFiniteF32(i12) || !isFiniteF32(i22) ||
            !isFiniteF32(vgx0) || !isFiniteF32(vgx1) || !isFiniteF32(vgx2)) {
          singular = 1u;
        } else {
          out.v00 = i00; out.v01 = i01; out.v02 = i02;
          out.v11 = i11; out.v12 = i12; out.v22 = i22;
          out.vgx0 = vgx0;
          out.vgx1 = vgx1;
          out.vgx2 = vgx2;
          out.ok = 1.0;

          let start = ptPtr[p];
          let end = ptPtr[p + 1u];
          let vg = vec3f(vgx0, vgx1, vgx2);
          for (var o = start; o < end; o++) {
            let ev = obsEvalR[o];
            if (!obsIsValid(ev)) {
              obsSRW[o] = vec2f(0.0);
            } else {
              obsSRW[o] = vec2f(dot(ev.jx0, vg), dot(ev.jx1, vg));
            }
          }
        }
      }
    }
    ptVinvRW[p] = out;
  }

  let anySingular = wgReduceOrU32(lid.x, singular);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, 0.0, f32(anySingular));
  }
}

// ---------------------------------------------------------------------------
// 3a. buildPoseBlocks: 1 workgroup per image -> diagY (LM damping diagonal)
//     Shared-memory tree reduction: 7 barriers total (strictly uniform).
// Bindings: U0, S2, S17, S1, S8 (r), S23 (rw)  [5 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildPoseBlocks(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var pStart = 0u;
  if (validImg) {
    let ib = imgBaseOf(imgIdx);
    k = min(bitcast<u32>(entityStatic[ib + 9u]), MAX_POSE_FREE);
    obsStart = bitcast<u32>(entityStatic[ib + 6u]);
    obsEnd = bitcast<u32>(entityStatic[ib + 7u]);
    if (k > 0u) {
      pStart = u32(entityStatic[ib + 8u]);
    }
  }
  let isActive = validImg && (k > 0u);

  var diag: array<f32, MAX_POSE_FREE>;
  var comp: array<f32, MAX_POSE_FREE>;
  for (var i = 0u; i < MAX_POSE_FREE; i++) {
    diag[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      let csrBase = obsStatic[o].csrStart;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        neumaierAdd(&diag[i], &comp[i], e.x * e.x + e.y * e.y);
      }
    }
  }

  let base = tid * 8u;
  for (var i = 0u; i < MAX_POSE_FREE; i++) {
    wgVec[base + i] = diag[i] + comp[i];
  }
  workgroupBarrier();
  if (tid < 32u) {
    let d = tid * 8u;
    let s = (tid + 32u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let d = tid * 8u;
    let s = (tid + 16u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let d = tid * 8u;
    let s = (tid + 8u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let d = tid * 8u;
    let s = (tid + 4u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let d = tid * 8u;
    let s = (tid + 2u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let d = tid * 8u;
    let s = (tid + 1u) * 8u;
    for (var j = 0u; j < MAX_POSE_FREE; j++) { wgVec[d + j] += wgVec[s + j]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    for (var j = 0u; j < k; j++) {
      diagY[pStart + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 3b. buildPoseSchurBlocks: 1 WG per image -> exact Schur-Jacobi pose blocks
//     S_ii - D_y,i = U_ii - sum_p W_ip V_p^-1 W_ip^T (unique image per point!).
//     Shared-memory tree reduction: 7 barriers total (vs 88).
// Bindings: U0, S2, S17, S1, S6, S8, S16 (r), S22 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildPoseSchurBlocks(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var blockOff = 0u;
  if (validImg) {
    let ib = imgBaseOf(imgIdx);
    k = min(bitcast<u32>(entityStatic[ib + 9u]), MAX_POSE_FREE);
    obsStart = bitcast<u32>(entityStatic[ib + 6u]);
    obsEnd = bitcast<u32>(entityStatic[ib + 7u]);
    blockOff = bitcast<u32>(entityStatic[ib + 10u]);
  }
  let isActive = validImg && (k > 0u);

  var tri: array<f32, MAX_POSE_TRI>;
  var comp: array<f32, MAX_POSE_TRI>;
  for (var t = 0u; t < MAX_POSE_TRI; t++) {
    tri[t] = 0.0;
    comp[t] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      let ev = obsEvalR[o];
      if (!obsIsValid(ev)) { continue; }
      let obs = obsStatic[o];
      let csrBase = obs.csrStart;
      let jx0 = ev.jx0;
      let jx1 = ev.jx1;
      let vi = ptVinvR[obs.pt];

      var j0: array<f32, MAX_POSE_FREE>;
      var j1: array<f32, MAX_POSE_FREE>;
      var w0: array<f32, MAX_POSE_FREE>;
      var w1: array<f32, MAX_POSE_FREE>;
      var w2: array<f32, MAX_POSE_FREE>;
      var tv0: array<f32, MAX_POSE_FREE>;
      var tv1: array<f32, MAX_POSE_FREE>;
      var tv2: array<f32, MAX_POSE_FREE>;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
        let wi0 = e.x * jx0.x + e.y * jx1.x;
        let wi1 = e.x * jx0.y + e.y * jx1.y;
        let wi2 = e.x * jx0.z + e.y * jx1.z;
        w0[i] = wi0;
        w1[i] = wi1;
        w2[i] = wi2;
        tv0[i] = vi.v00 * wi0 + vi.v01 * wi1 + vi.v02 * wi2;
        tv1[i] = vi.v01 * wi0 + vi.v11 * wi1 + vi.v12 * wi2;
        tv2[i] = vi.v02 * wi0 + vi.v12 * wi1 + vi.v22 * wi2;
      }

      var tIdx = 0u;
      for (var j = 0u; j < k; j++) {
        let jx = j0[j];
        let jy = j1[j];
        let tj0 = tv0[j];
        let tj1 = tv1[j];
        let tj2 = tv2[j];
        for (var i = 0u; i <= j; i++) {
          let x = (j0[i] * jx + j1[i] * jy) - (w0[i] * tj0 + w1[i] * tj1 + w2[i] * tj2);
          neumaierAdd(&tri[tIdx], &comp[tIdx], x);
          tIdx += 1u;
        }
      }
    }
  }

  let base = tid * MAX_POSE_TRI;
  for (var t = 0u; t < MAX_POSE_TRI; t++) {
    wgTri[base + t] = tri[t] + comp[t];
  }
  workgroupBarrier();
  if (tid < 32u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 32u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 16u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 8u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 4u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 2u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let d = tid * MAX_POSE_TRI;
    let s = (tid + 1u) * MAX_POSE_TRI;
    for (var t = 0u; t < MAX_POSE_TRI; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    var tIdx = 0u;
    for (var j = 0u; j < k; j++) {
      let rowOff = blockOff + j * k;
      for (var i = 0u; i <= j; i++) {
        poseBlocks[rowOff + i] = wgTri[tIdx];
        tIdx += 1u;
      }
    }
  }
}

// ---------------------------------------------------------------------------
// 3c. buildCamBlocksChunked: 1 workgroup per cam chunk -> partial lower-tri
//     Shared-memory tree reduction: 7 barriers total (vs 144).
// Bindings: U0, S19, S2, S18, S1, S8 (r), S26 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn buildCamBlocksChunked(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let chIdx = wid.x;
  let tid = lid.x;
  let validCh = chIdx < uniforms.numCamChunks;
  var cLen = 0u;
  var chStart = 0u;
  var chEnd = 0u;
  var outOff = 0u;
  if (validCh) {
    let ch = camChunks[chIdx];
    let cb = camBaseOf(ch.x, uniforms.numImages);
    cLen = min(bitcast<u32>(entityStatic[cb + 4u]), MAX_CAM_FREE);
    chStart = ch.y;
    chEnd = ch.z;
    outOff = ch.w * CAM_BLOCK_STRIDE;
  }
  let isActive = validCh && (cLen > 0u);

  var tri: array<f32, CAM_BLOCK_STRIDE>;
  var comp: array<f32, CAM_BLOCK_STRIDE>;
  for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) {
    tri[t] = 0.0;
    comp[t] = 0.0;
  }

  if (isActive) {
    for (var idx = chStart + tid; idx < chEnd; idx += WG_SIZE) {
      let o = camObsList[idx];
      let obs = obsStatic[o];
      let pLen = bitcast<u32>(entityStatic[imgBaseOf(obs.img) + 9u]);
      let cBase = obs.csrStart + pLen;
      var j0: array<f32, MAX_CAM_FREE>;
      var j1: array<f32, MAX_CAM_FREE>;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
      }
      var tIdx = 0u;
      for (var j = 0u; j < cLen; j++) {
        let jx = j0[j];
        let jy = j1[j];
        for (var i = 0u; i <= j; i++) {
          neumaierAdd(&tri[tIdx], &comp[tIdx], j0[i] * jx + j1[i] * jy);
          tIdx += 1u;
        }
      }
    }
  }

  let base = tid * CAM_BLOCK_STRIDE;
  for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) {
    wgTri[base + t] = tri[t] + comp[t];
  }
  workgroupBarrier();
  if (tid < 32u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 32u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 16u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 8u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 4u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 2u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let d = tid * CAM_BLOCK_STRIDE;
    let s = (tid + 1u) * CAM_BLOCK_STRIDE;
    for (var t = 0u; t < CAM_BLOCK_STRIDE; t++) { wgTri[d + t] += wgTri[s + t]; }
  }
  workgroupBarrier();
  let cTri = (cLen * (cLen + 1u)) >> 1u;
  if (tid == 0u && isActive) {
    for (var t = 0u; t < cTri; t++) {
      camBlockPartials[outOff + t] = wgTri[t];
    }
  }
}

// ---------------------------------------------------------------------------
// 4a. reducePoses: 1 WG per image -> outY[poseStart..+k] = sum Jy^T * obsS
//     Reads split 8 B obsS + 8 B obsJyR; unrolled 7 barriers (strictly uniform).
// Bindings: U0, S2, S17, S1, S10, S8 (r), S20 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reducePoses(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let imgIdx = wid.x;
  let tid = lid.x;
  let validImg = imgIdx < uniforms.numImages;
  var k = 0u;
  var obsStart = 0u;
  var obsEnd = 0u;
  var pStart = 0u;
  if (validImg) {
    let ib = imgBaseOf(imgIdx);
    k = min(bitcast<u32>(entityStatic[ib + 9u]), MAX_POSE_FREE);
    obsStart = bitcast<u32>(entityStatic[ib + 6u]);
    obsEnd = bitcast<u32>(entityStatic[ib + 7u]);
    if (k > 0u) {
      pStart = u32(entityStatic[ib + 8u]);
    }
  }
  let isActive = validImg && (k > 0u);

  var acc: array<f32, MAX_POSE_FREE>;
  var comp: array<f32, MAX_POSE_FREE>;
  for (var i = 0u; i < MAX_POSE_FREE; i++) {
    acc[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = obsStart + tid; idx < obsEnd; idx += WG_SIZE) {
      let o = imgObsList[idx];
      let sv = obsSR[o];
      if (sv.x == 0.0 && sv.y == 0.0) { continue; }
      let csrBase = obsStatic[o].csrStart;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        neumaierAdd(&acc[i], &comp[i], e.x * sv.x + e.y * sv.y);
      }
    }
  }

  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  workgroupBarrier();
  if (tid < 32u) {
    let dst = tid * 8u;
    let src = (tid + 32u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let dst = tid * 8u;
    let src = (tid + 16u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let dst = tid * 8u;
    let src = (tid + 8u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let dst = tid * 8u;
    let src = (tid + 4u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let dst = tid * 8u;
    let src = (tid + 2u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let dst = tid * 8u;
    let src = (tid + 1u) * 8u;
    for (var j = 0u; j < 6u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    for (var j = 0u; j < k; j++) {
      outY[pStart + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 4b. reduceCamsChunked: 1 WG per cam chunk -> camPartials[outOff*8+i]
//     Reads split 8 B obsS + 8 B obsJyR; unrolled 7 barriers (strictly uniform).
// Bindings: U0, S19, S18, S2, S1, S10, S8 (r), S24 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn reduceCamsChunked(
  @builtin(workgroup_id) wid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
) {
  let chIdx = wid.x;
  let tid = lid.x;
  let validCh = chIdx < uniforms.numCamChunks;
  var cLen = 0u;
  var chStart = 0u;
  var chEnd = 0u;
  var outOff = 0u;
  if (validCh) {
    let ch = camChunks[chIdx];
    let cb = camBaseOf(ch.x, uniforms.numImages);
    cLen = min(bitcast<u32>(entityStatic[cb + 4u]), MAX_CAM_FREE);
    chStart = ch.y;
    chEnd = ch.z;
    outOff = ch.w * MAX_CAM_FREE;
  }
  let isActive = validCh && (cLen > 0u);

  var acc: array<f32, MAX_CAM_FREE>;
  var comp: array<f32, MAX_CAM_FREE>;
  for (var i = 0u; i < MAX_CAM_FREE; i++) {
    acc[i] = 0.0;
    comp[i] = 0.0;
  }

  if (isActive) {
    for (var idx = chStart + tid; idx < chEnd; idx += WG_SIZE) {
      let o = camObsList[idx];
      let sv = obsSR[o];
      if (sv.x == 0.0 && sv.y == 0.0) { continue; }
      let obs = obsStatic[o];
      let pLen = bitcast<u32>(entityStatic[imgBaseOf(obs.img) + 9u]);
      let cBase = obs.csrStart + pLen;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        neumaierAdd(&acc[i], &comp[i], e.x * sv.x + e.y * sv.y);
      }
    }
  }

  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  wgVec[base + 6u] = acc[6] + comp[6];
  wgVec[base + 7u] = acc[7] + comp[7];
  workgroupBarrier();
  if (tid < 32u) {
    let dst = tid * 8u;
    let src = (tid + 32u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 16u) {
    let dst = tid * 8u;
    let src = (tid + 16u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 8u) {
    let dst = tid * 8u;
    let src = (tid + 8u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 4u) {
    let dst = tid * 8u;
    let src = (tid + 4u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 2u) {
    let dst = tid * 8u;
    let src = (tid + 2u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid < 1u) {
    let dst = tid * 8u;
    let src = (tid + 1u) * 8u;
    for (var j = 0u; j < 8u; j++) { wgVec[dst + j] += wgVec[src + j]; }
  }
  workgroupBarrier();
  if (tid == 0u && isActive) {
    for (var j = 0u; j < cLen; j++) {
      camPartials[outOff + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 5. schurMatVecPoints: 1 thread per point -> obsS = Jy*inY - Jx*Vinv*b
// Bindings: U0, S12, S1, S2, S8, S6, S16, S27 (r), S9 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn schurMatVecPoints(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= uniforms.numPts) { return; }

  let start = ptPtr[p];
  let end = ptPtr[p + 1u];
  var b = vec3f(0.0);

  for (var o = start; o < end; o++) {
    let ev = obsEvalR[o];
    if (!obsIsValid(ev)) {
      obsSRW[o] = vec2f(0.0);
      continue;
    }
    let obs = obsStatic[o];
    let ib = imgBaseOf(obs.img);
    let pLen = bitcast<u32>(entityStatic[ib + 9u]);
    let cb = camBaseOf(obs.cam, uniforms.numImages);
    let cLen = bitcast<u32>(entityStatic[cb + 4u]);
    let csrBase = obs.csrStart;
    var jv0 = 0.0;
    var jv1 = 0.0;
    if (pLen > 0u) {
      let pStart = u32(entityStatic[ib + 8u]);
      for (var i = 0u; i < pLen; i++) {
        let e = obsJyR[csrBase + i];
        let vi = inY[pStart + i];
        jv0 += e.x * vi;
        jv1 += e.y * vi;
      }
    }
    if (cLen > 0u) {
      let cStart = u32(entityStatic[cb + 5u]);
      let cBase = csrBase + pLen;
      for (var j = 0u; j < cLen; j++) {
        let e = obsJyR[cBase + j];
        let vi = inY[cStart + j];
        jv0 += e.x * vi;
        jv1 += e.y * vi;
      }
    }
    obsSRW[o] = vec2f(jv0, jv1);
    b += ev.jx0 * jv0 + ev.jx1 * jv1;
  }

  let vi = ptVinvR[p];
  let t = vec3f(
    vi.v00 * b.x + vi.v01 * b.y + vi.v02 * b.z,
    vi.v01 * b.x + vi.v11 * b.y + vi.v12 * b.z,
    vi.v02 * b.x + vi.v12 * b.y + vi.v22 * b.z,
  );

  for (var o = start; o < end; o++) {
    let ev = obsEvalR[o];
    if (!obsIsValid(ev)) { continue; }
    let cur = obsSRW[o];
    obsSRW[o] = vec2f(cur.x - dot(ev.jx0, t), cur.y - dot(ev.jx1, t));
  }
}

// ---------------------------------------------------------------------------
// 6. backSubstituteX: reads pcgXRZR[i].x * uniforms.pcgScale directly (no inY upload).
//    Stores finiteness validity in deltaXRW[p].w (1.0 valid, 0.0 bad).
// Bindings: U0, S12, S1, S2, S8, S6, S16, S35 (r), S29 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn backSubstituteX(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= uniforms.numPts) { return; }

  let start = ptPtr[p];
  let end = ptPtr[p + 1u];
  let scale = uniforms.pcgScale;
  var wt0 = 0.0;
  var wt1 = 0.0;
  var wt2 = 0.0;

  for (var o = start; o < end; o++) {
    let ev = obsEvalR[o];
    if (!obsIsValid(ev)) { continue; }
    let obs = obsStatic[o];
    let ib = imgBaseOf(obs.img);
    let pLen = bitcast<u32>(entityStatic[ib + 9u]);
    let cb = camBaseOf(obs.cam, uniforms.numImages);
    let cLen = bitcast<u32>(entityStatic[cb + 4u]);
    let csrBase = obs.csrStart;
    var jv0 = 0.0;
    var jv1 = 0.0;
    if (pLen > 0u) {
      let pStart = u32(entityStatic[ib + 8u]);
      for (var i = 0u; i < pLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = pcgXRZR[pStart + i].x * scale;
        jv0 += e.x * dyi;
        jv1 += e.y * dyi;
      }
    }
    if (cLen > 0u) {
      let cStart = u32(entityStatic[cb + 5u]);
      let cBase = csrBase + pLen;
      for (var j = 0u; j < cLen; j++) {
        let e = obsJyR[cBase + j];
        let dyi = pcgXRZR[cStart + j].x * scale;
        jv0 += e.x * dyi;
        jv1 += e.y * dyi;
      }
    }
    wt0 += ev.jx0.x * jv0 + ev.jx1.x * jv1;
    wt1 += ev.jx0.y * jv0 + ev.jx1.y * jv1;
    wt2 += ev.jx0.z * jv0 + ev.jx1.z * jv1;
  }

  let vi = ptVinvR[p];
  let dx0 = -vi.vgx0 - (vi.v00 * wt0 + vi.v01 * wt1 + vi.v02 * wt2);
  let dx1 = -vi.vgx1 - (vi.v01 * wt0 + vi.v11 * wt1 + vi.v12 * wt2);
  let dx2 = -vi.vgx2 - (vi.v02 * wt0 + vi.v12 * wt1 + vi.v22 * wt2);
  if (!isFiniteF32(dx0) || !isFiniteF32(dx1) || !isFiniteF32(dx2)) {
    deltaXRW[p] = vec4f(0.0, 0.0, 0.0, 0.0);
  } else {
    deltaXRW[p] = vec4f(dx0, dx1, dx2, 1.0);
  }
}

// ---------------------------------------------------------------------------
// 7. evalModelChange: predicted decrease -(r^T J d + 0.5 ||J d||^2).
//    Reads pcgXRZR[i].x * uniforms.pcgScale directly; propagates dxBad via wgStats.w.
// Bindings: U0, S1, S2, S6, S8, S30, S35 (r), S11 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalModelChange(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var rJd = 0.0;
  var jdSq = 0.0;
  var bad = 0u;

  if (o < uniforms.numObs) {
    let obs = obsStatic[o];
    let dx4 = deltaXR[obs.pt];
    if (dx4.w < 0.5) {
      bad = 1u;
    } else {
      let ev = obsEvalR[o];
      if (obsIsValid(ev)) {
        let scale = uniforms.pcgScale;
        var jd0 = dot(ev.jx0, dx4.xyz);
        var jd1 = dot(ev.jx1, dx4.xyz);
        let ib = imgBaseOf(obs.img);
        let pLen = bitcast<u32>(entityStatic[ib + 9u]);
        let cb = camBaseOf(obs.cam, uniforms.numImages);
        let cLen = bitcast<u32>(entityStatic[cb + 4u]);
        let csrBase = obs.csrStart;
        if (pLen > 0u) {
          let pStart = u32(entityStatic[ib + 8u]);
          for (var i = 0u; i < pLen; i++) {
            let e = obsJyR[csrBase + i];
            let dyi = pcgXRZR[pStart + i].x * scale;
            jd0 += e.x * dyi;
            jd1 += e.y * dyi;
          }
        }
        if (cLen > 0u) {
          let cStart = u32(entityStatic[cb + 5u]);
          let cBase = csrBase + pLen;
          for (var j = 0u; j < cLen; j++) {
            let e = obsJyR[cBase + j];
            let dyi = pcgXRZR[cStart + j].x * scale;
            jd0 += e.x * dyi;
            jd1 += e.y * dyi;
          }
        }
        rJd = ev.wrx * jd0 + ev.wry * jd1;
        jdSq = jd0 * jd0 + jd1 * jd1;
      }
    }
  }

  let pairSum = wgReduceSumPair(lid.x, rJd, jdSq);
  let anyBad = wgReduceOrU32(lid.x, bad);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, f32(anyBad));
  }
}

// ---------------------------------------------------------------------------
// 8. evalTrialCost: Soft-L1 cost & validity strictly over active obsIsValid set.
// Bindings: U0, S1, S2, S3, S4, S30, S6 (r), S11 (rw)  [7 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn evalTrialCost(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let o = gid.x;
  var localCost = 0.0;
  var invalid = 0u;

  if (o < uniforms.numObs) {
    if (obsIsValid(obsEvalR[o])) {
      let obs = obsStatic[o];
      let camKind = bitcast<u32>(entityStatic[camBaseOf(obs.cam, uniforms.numImages)]);
      let po = obs.img * IMG_POSE_STRIDE;
      let camOff = uniforms.numImages * IMG_POSE_STRIDE + obs.cam * CAM_PARAM_STRIDE;

      let p = ptXyz[obs.pt].xyz + deltaXR[obs.pt].xyz;
      let r0 = vec3f(sceneParams[po], sceneParams[po + 1u], sceneParams[po + 2u]);
      let r1 = vec3f(sceneParams[po + 3u], sceneParams[po + 4u], sceneParams[po + 5u]);
      let r2 = vec3f(sceneParams[po + 6u], sceneParams[po + 7u], sceneParams[po + 8u]);
      let t = vec3f(sceneParams[po + 9u], sceneParams[po + 10u], sceneParams[po + 11u]);

      let xc = dot(r0, p) + t.x;
      let yc = dot(r1, p) + t.y;
      let zc = dot(r2, p) + t.z;

      let pr = projectOnly(camOff, camKind, xc, yc, zc);
      if (pr.z > 0.5) {
        let r = safeNorm2(pr.x - obs.u, pr.y - obs.v);
        localCost = softL1CostNorm(r);
      } else {
        invalid = 1u;
      }
    }
  }

  let costSum = wgReduceSum(lid.x, localCost);
  let anyInvalid = wgReduceOrU32(lid.x, invalid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(costSum, 0.0, 0.0, f32(anyInvalid));
  }
}

// ---------------------------------------------------------------------------
// 9. Resident-GPU Batched PCG (Schur-Jacobi preconditioned, parallel blocks)
// ---------------------------------------------------------------------------

// 9a. pcgInitSetup (1 WG): U31, S32(rw), S34(rw), S39(rw)  [3 storage]
@compute @workgroup_size(64)
fn pcgInitSetup(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;

  var rNormLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    pcgXRZ[i].x = 0.0;
    pcgXRZ[i].z = 0.0;
    rNormLocal += ri * ri;
  }
  let rNormSq = wgReduceSum(tid, rNormLocal);

  if (tid == 0u) {
    let tolSq = pcgScalars[3];
    let finiteR = isFiniteF32(rNormSq);
    let trivialDone = finiteR && (rNormSq <= tolSq || rNormSq <= 1e-24);
    let done = select(0.0, 1.0, trivialDone || !finiteR);
    pcgScalars[0] = 0.0;
    pcgScalars[1] = 0.0;
    pcgScalars[2] = rNormSq;
    pcgScalars[4] = done;
    pcgScalars[5] = 0.0;
    pcgScalars[6] = 0.0;
    pcgScalars[7] = select(0.0, 1.0, !finiteR);
    if (done > 0.5) {
      zeroPcgIndirect();
    }
  }
}

// 9b. pcgApplyBlocks (ceil(numBlocks/64) WGs): exact k-bounded block Cholesky solve.
//     U31, S33(r), S34(rw), S36(r), S37(r)  [4 storage]
@compute @workgroup_size(64)
fn pcgApplyBlocks(@builtin(global_invocation_id) gid: vec3u) {
  let b = gid.x;
  if (b >= pcgParams.y || pcgScalarsR[4] > 0.5) {
    return;
  }
  let blk = pcgBlocks[b];
  let start = blk.x;
  let k = min(blk.y, MAX_CAM_FREE);
  let lOff = blk.z;
  let dOff = blk.w;
  let xrzLen = arrayLength(&pcgXRZ);
  let dataLen = arrayLength(&pcgBlockData);
  if (k == 0u || start > xrzLen || k > xrzLen - start || dOff > dataLen || k > dataLen - dOff) {
    return;
  }
  if (lOff == 0xffffffffu) {
    for (var i = 0u; i < k; i++) {
      pcgXRZ[start + i].z = pcgXRZ[start + i].y * pcgBlockData[dOff + i];
    }
    return;
  }
  let kk = k * k;
  if (lOff > dataLen || kk > dataLen - lOff) {
    return;
  }
  // Forward substitution: L * y = r (store y in .z)
  for (var i = 0u; i < k; i++) {
    var s = pcgXRZ[start + i].y;
    let rowOff = lOff + i * k;
    for (var j = 0u; j < i; j++) {
      s -= pcgBlockData[rowOff + j] * pcgXRZ[start + j].z;
    }
    pcgXRZ[start + i].z = s * pcgBlockData[dOff + i];
  }
  // Backward substitution: L^T * z = y
  for (var rev = 0u; rev < k; rev++) {
    let i = k - 1u - rev;
    let val = pcgXRZ[start + i].z * pcgBlockData[dOff + i];
    pcgXRZ[start + i].z = val;
    let rowOff = lOff + i * k;
    for (var j = 0u; j < i; j++) {
      pcgXRZ[start + j].z -= pcgBlockData[rowOff + j] * val;
    }
  }
}

// 9c. pcgInitDot (1 WG): p = z, rz = r^T z, verify rz > 0 and finite.
//     U31, S32(rw), S34(rw), S28(rw), S39(rw)  [4 storage]
@compute @workgroup_size(64)
fn pcgInitDot(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let wasDone = pcgScalars[4] > 0.5;

  var rzLocal = 0.0;
  if (!wasDone) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      let ri = pcgXRZ[i].y;
      let zi = pcgXRZ[i].z;
      inYRW[i] = zi;
      rzLocal += ri * zi;
    }
  }
  let rz = wgReduceSum(tid, rzLocal);

  if (tid == 0u && !wasDone) {
    let rzValid = isFiniteF32(rz) && rz > 0.0;
    pcgScalars[0] = rz;
    if (!rzValid) {
      pcgScalars[4] = 1.0;
      pcgScalars[7] = 1.0;
      zeroPcgIndirect();
    }
  }
}

// 9d. pcgFoldApAndDot (1 WG): fold Ap + camPartialsR, compute pAp.
//     U31, S2(r), S19(r), S27(r), S32(rw), S34(rw), S21(r), S25(r), S39(rw)  [8 storage]
@compute @workgroup_size(64)
fn pcgFoldApAndDot(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numCamChunks = pcgParams.z;
  let done = pcgScalars[4] > 0.5;

  if (!done) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      pcgXRZ[i].z = outYR[i] + pcgXRZ[i].w * inY[i];
    }
  }
  workgroupBarrier();

  if (!done && tid == 0u && numCamChunks > 0u) {
    // Infer numImages from entityStatic length vs numCamChunks? Derive cam base via loop isn't needed:
    // cam chunks have camIdx in ch.x and outOff in ch.w; wait, entityStatic starts with images!
    // Use pcgParams.w high bits? No — pass numImages via pcgIndirect[15]!
    let numImages = pcgIndirect[15];
    for (var ch = 0u; ch < numCamChunks; ch++) {
      let cInfo = camChunks[ch];
      let cb = camBaseOf(cInfo.x, numImages);
      let cLen = bitcast<u32>(entityStatic[cb + 4u]);
      if (cLen == 0u) { continue; }
      let start = u32(entityStatic[cb + 5u]);
      let off = cInfo.w * MAX_CAM_FREE;
      for (var j = 0u; j < cLen; j++) {
        pcgXRZ[start + j].z += camPartialsR[off + j];
      }
    }
  }
  workgroupBarrier();

  var pApLocal = 0.0;
  if (!done) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      pApLocal += inY[i] * pcgXRZ[i].z;
    }
  }
  let pAp = wgReduceSum(tid, pApLocal);
  if (tid == 0u) {
    if (done) {
      pcgScalars[1] = 0.0;
    } else {
      pcgScalars[1] = pAp;
      if (!(pAp > 1e-30) || !isFiniteF32(pAp)) {
        pcgScalars[4] = 1.0;
        zeroPcgIndirect();
        if (!isFiniteF32(pAp) || pcgScalars[6] < 0.5) {
          pcgScalars[7] = 1.0;
        }
      }
    }
  }
}

// 9e. pcgStepPrimal (1 WG): update x and r, evaluate convergence.
//     U31, S32(rw), S34(rw), S27(r), S38(r), S39(rw)  [5 storage]
@compute @workgroup_size(64)
fn pcgStepPrimal(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let maxIters = f32(pcgParams.w);

  let doneFlag = pcgScalars[4];
  let wasDone = doneFlag > 0.5;
  let rz = pcgScalars[0];
  let pAp = pcgScalars[1];
  let tolSq = pcgScalars[3];
  let qPrev = pcgScalars[5];
  let iter = pcgScalars[6] + 1.0;
  let alpha = rz / max(pAp, 1e-30);
  let badAlpha = !isFiniteF32(alpha);

  var qLocal = 0.0;
  var rNormLocal = 0.0;
  if (!wasDone) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      let pi = inY[i];
      let api = pcgXRZ[i].z;
      let xi = pcgXRZ[i].x + select(alpha, 0.0, badAlpha) * pi;
      let ri = pcgXRZ[i].y - select(alpha, 0.0, badAlpha) * api;
      pcgXRZ[i].x = xi;
      pcgXRZ[i].y = ri;
      qLocal -= xi * (rhsYR[i] + ri);
      rNormLocal += ri * ri;
    }
  }
  let qr = wgReduceSumPair(tid, qLocal, rNormLocal);
  let qCur = qr.x;
  let rNormSq = qr.y;

  if (tid == 0u && !wasDone) {
    let convergedEarly =
      badAlpha ||
      !isFiniteF32(rNormSq) ||
      rNormSq <= tolSq ||
      iter >= maxIters ||
      (iter >= 2.0 && qCur != 0.0 && (iter * (qCur - qPrev)) / qCur < 0.1);

    pcgScalars[2] = rNormSq;
    pcgScalars[5] = qCur;
    pcgScalars[6] = iter;
    if (convergedEarly) {
      pcgScalars[4] = 1.0;
      zeroPcgIndirect();
      if (badAlpha || !isFiniteF32(rNormSq)) {
        pcgScalars[7] = 1.0;
      }
    }
  }
}

// 9f. pcgStepBeta (1 WG): compute rzNew = r^T z, guard overflow/sign, update p = z + beta * p.
//     U31, S32(rw), S35(r), S28(rw), S39(rw)  [4 storage]
@compute @workgroup_size(64)
fn pcgStepBeta(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let wasDone = pcgScalars[4] > 0.5;
  let rz = pcgScalars[0];

  var rzNewLocal = 0.0;
  if (!wasDone) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      rzNewLocal += pcgXRZR[i].y * pcgXRZR[i].z;
    }
  }
  let rzNew = wgReduceSum(tid, rzNewLocal);
  let rawBeta = rzNew / max(rz, 1e-30);
  let badBeta =
    !isFiniteF32(rzNew) ||
    !(rz > 0.0) ||
    !(rzNew >= 0.0) ||
    !isFiniteF32(rawBeta) ||
    rawBeta < 0.0;

  if (!wasDone && !badBeta) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      inYRW[i] = pcgXRZR[i].z + rawBeta * inYRW[i];
    }
  }

  if (tid == 0u && !wasDone) {
    if (badBeta) {
      pcgScalars[4] = 1.0;
      pcgScalars[7] = 1.0;
      zeroPcgIndirect();
    } else {
      pcgScalars[0] = rzNew;
    }
  }
}
`;const Po=new WeakMap;function Q(n,t){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:t}}}async function te(n,t,e,r){const i=n.createBindGroupLayout({label:`keystone-ba:${e}:bgl`,entries:r}),g=n.createPipelineLayout({label:`keystone-ba:${e}:pl`,bindGroupLayouts:[i]}),l=await n.createComputePipelineAsync({label:`keystone-ba:${e}`,layout:g,compute:{module:t,entryPoint:e}});return{layout:i,pipeline:l}}function la(n){const t=Po.get(n);if(t)return t;const e=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const r=n.createShaderModule({label:"keystone-gpu-schur-ba",code:ca}),i=Q(0,"uniform"),g=Q(31,"uniform"),[l,m,c,f,o,a,s,x,y,p,v,d,u,b,h,w,A,P]=await Promise.all([te(n,r,"evalObs",[i,Q(1,"read-only-storage"),Q(2,"read-only-storage"),Q(3,"read-only-storage"),Q(4,"read-only-storage"),Q(5,"storage"),Q(7,"storage"),Q(11,"storage")]),te(n,r,"reducePoints",[i,Q(12,"read-only-storage"),Q(6,"read-only-storage"),Q(13,"storage"),Q(9,"storage"),Q(11,"storage")]),te(n,r,"invertPointsAndRhsObs",[i,Q(12,"read-only-storage"),Q(14,"read-only-storage"),Q(6,"read-only-storage"),Q(15,"storage"),Q(9,"storage"),Q(11,"storage")]),te(n,r,"buildPoseBlocks",[i,Q(2,"read-only-storage"),Q(17,"read-only-storage"),Q(1,"read-only-storage"),Q(8,"read-only-storage"),Q(23,"storage")]),te(n,r,"buildPoseSchurBlocks",[i,Q(2,"read-only-storage"),Q(17,"read-only-storage"),Q(1,"read-only-storage"),Q(6,"read-only-storage"),Q(8,"read-only-storage"),Q(16,"read-only-storage"),Q(22,"storage")]),te(n,r,"buildCamBlocksChunked",[i,Q(19,"read-only-storage"),Q(2,"read-only-storage"),Q(18,"read-only-storage"),Q(1,"read-only-storage"),Q(8,"read-only-storage"),Q(26,"storage")]),te(n,r,"reducePoses",[i,Q(2,"read-only-storage"),Q(17,"read-only-storage"),Q(1,"read-only-storage"),Q(10,"read-only-storage"),Q(8,"read-only-storage"),Q(20,"storage")]),te(n,r,"reduceCamsChunked",[i,Q(19,"read-only-storage"),Q(18,"read-only-storage"),Q(2,"read-only-storage"),Q(1,"read-only-storage"),Q(10,"read-only-storage"),Q(8,"read-only-storage"),Q(24,"storage")]),te(n,r,"schurMatVecPoints",[i,Q(12,"read-only-storage"),Q(1,"read-only-storage"),Q(2,"read-only-storage"),Q(8,"read-only-storage"),Q(6,"read-only-storage"),Q(16,"read-only-storage"),Q(27,"read-only-storage"),Q(9,"storage")]),te(n,r,"backSubstituteX",[i,Q(12,"read-only-storage"),Q(1,"read-only-storage"),Q(2,"read-only-storage"),Q(8,"read-only-storage"),Q(6,"read-only-storage"),Q(16,"read-only-storage"),Q(35,"read-only-storage"),Q(29,"storage")]),te(n,r,"evalModelChange",[i,Q(1,"read-only-storage"),Q(2,"read-only-storage"),Q(6,"read-only-storage"),Q(8,"read-only-storage"),Q(30,"read-only-storage"),Q(35,"read-only-storage"),Q(11,"storage")]),te(n,r,"evalTrialCost",[i,Q(1,"read-only-storage"),Q(2,"read-only-storage"),Q(3,"read-only-storage"),Q(4,"read-only-storage"),Q(30,"read-only-storage"),Q(6,"read-only-storage"),Q(11,"storage")]),te(n,r,"pcgInitSetup",[g,Q(32,"storage"),Q(34,"storage"),Q(39,"storage")]),te(n,r,"pcgApplyBlocks",[g,Q(33,"read-only-storage"),Q(34,"storage"),Q(36,"read-only-storage"),Q(37,"read-only-storage")]),te(n,r,"pcgInitDot",[g,Q(32,"storage"),Q(34,"storage"),Q(28,"storage"),Q(39,"storage")]),te(n,r,"pcgFoldApAndDot",[g,Q(2,"read-only-storage"),Q(19,"read-only-storage"),Q(27,"read-only-storage"),Q(32,"storage"),Q(34,"storage"),Q(21,"read-only-storage"),Q(25,"read-only-storage"),Q(39,"storage")]),te(n,r,"pcgStepPrimal",[g,Q(32,"storage"),Q(34,"storage"),Q(27,"read-only-storage"),Q(38,"read-only-storage"),Q(39,"storage")]),te(n,r,"pcgStepBeta",[g,Q(32,"storage"),Q(35,"read-only-storage"),Q(28,"storage"),Q(39,"storage")])]),S=await n.popErrorScope(),I=await n.popErrorScope();return S||I?null:{evalObs:l,reducePoints:m,invertPointsAndRhsObs:c,buildPoseBlocks:f,buildPoseSchurBlocks:o,buildCamBlocksChunked:a,reducePoses:s,reduceCamsChunked:x,schurMatVecPoints:y,backSubstituteX:p,evalModelChange:v,evalTrialCost:d,pcgInitSetup:u,pcgApplyBlocks:b,pcgInitDot:h,pcgFoldApAndDot:w,pcgStepPrimal:A,pcgStepBeta:P}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return Po.set(n,e),e}function fa(n,t,e,r,i){const g=n.createBuffer({label:`keystone-ba:${e}`,size:r,usage:i});return t.push(g),g}function je(n,t,e){e instanceof ArrayBuffer?n.queue.writeBuffer(t,0,e):n.queue.writeBuffer(t,0,e.buffer,e.byteOffset,e.byteLength)}function ua(n,t,e){return n.createBindGroup({layout:t.layout,entries:e.map(([r,i])=>({binding:r,resource:{buffer:i}}))})}function fo(n,t,e,r,i,g,l){const m=n*n+t*t+e*e;let c,f;if(m<1e-12)c=1-m/6,f=.5-m/24;else{const L=Math.sqrt(m);c=Math.sin(L)/L,f=(1-Math.cos(L))/m}const o=n*n,a=t*t,s=e*e,x=n*t,y=n*e,p=t*e,v=1-f*(a+s),d=f*x-c*e,u=f*y+c*t,b=f*x+c*e,h=1-f*(o+s),w=f*p-c*n,A=f*y-c*t,P=f*p+c*n,S=1-f*(o+a),I=r[i],R=r[i+1],B=r[i+2],F=r[i+3],_=r[i+4],j=r[i+5],M=r[i+6],k=r[i+7],C=r[i+8];g[l]=v*I+d*F+u*M,g[l+1]=v*R+d*_+u*k,g[l+2]=v*B+d*j+u*C,g[l+3]=b*I+h*F+w*M,g[l+4]=b*R+h*_+w*k,g[l+5]=b*B+h*j+w*C,g[l+6]=A*I+P*F+S*M,g[l+7]=A*R+P*_+S*k,g[l+8]=A*B+P*j+S*C}function ma(n,t,e,r,i,g,l,m){if(!(n>0)||!(r>0)||!(g>0)||!Number.isFinite(n)||!Number.isFinite(r)||!Number.isFinite(g)||!Number.isFinite(t)||!Number.isFinite(e)||!Number.isFinite(i))return!1;const c=1/Math.sqrt(n),f=1/Math.sqrt(r),o=1/Math.sqrt(g),a=t*c*f,s=e*c*o,x=i*f*o,y=1-x*x,p=-(a-x*s),v=a*x-s,d=1-s*s,u=-(x-a*s),b=1-a*a,h=y+a*p+s*v;if(!Number.isFinite(h)||!(h>1e-12)||!(y>0)||!(d>0)||!(b>0))return!1;const w=1/h,A=y*w*c*c,P=p*w*c*f,S=v*w*c*o,I=d*w*f*f,R=u*w*f*o,B=b*w*o*o;return!Number.isFinite(A)||!Number.isFinite(P)||!Number.isFinite(S)||!Number.isFinite(I)||!Number.isFinite(R)||!Number.isFinite(B)?!1:(l[m]=A,l[m+1]=P,l[m+2]=S,l[m+3]=P,l[m+4]=I,l[m+5]=R,l[m+6]=S,l[m+7]=R,l[m+8]=B,!0)}const Ar=32;let Yr=new Int32Array(0),Xr=new Int32Array(0);function da(n){return Yr.length<n&&(Yr=new Int32Array(n)),Xr.length<n&&(Xr=new Int32Array(n)),{firstNz:Yr,active:Xr}}function qo(n,t,e,r,i){if(r===0)return!0;const g=i&&i.length>=r?i:new Float64Array(r);if(r<=Ar){for(let c=0;c<r;c++){const f=c*r;for(let o=0;o<=c;o++){const a=o*r;let s=n[f+o],x=0,y=0,p=0,v=0,d=0;for(;x+3<o;x+=4)y+=n[f+x]*n[a+x],p+=n[f+x+1]*n[a+x+1],v+=n[f+x+2]*n[a+x+2],d+=n[f+x+3]*n[a+x+3];for(s-=y+p+(v+d);x<o;x++)s-=n[f+x]*n[a+x];if(c===o){if(!(s>0)||!Number.isFinite(s))return!1;const u=Math.sqrt(s);n[f+c]=u,g[c]=1/u}else n[f+o]=s*g[o]}}for(let c=0;c<r;c++){const f=c*r;let o=t[c],a=0;for(;a+3<c;a+=4)o-=n[f+a]*e[a]+n[f+a+1]*e[a+1]+n[f+a+2]*e[a+2]+n[f+a+3]*e[a+3];for(;a<c;a++)o-=n[f+a]*e[a];e[c]=o*g[c]}for(let c=r-1;c>=0;c--){const f=e[c]*g[c];if(!Number.isFinite(f))return!1;e[c]=f;const o=c*r;for(let a=0;a<c;a++)e[a]-=n[o+a]*f}return!0}const{firstNz:l,active:m}=da(r);for(let c=0;c<r;c++){const f=c*r;let o=c;for(let a=0;a<c;a++)if(n[f+a]!==0){o=a;break}l[c]=o}for(let c=0;c<r;c+=Ar){const f=c+Ar<r?c+Ar:r;for(let s=c;s<f;s++){const x=s*r;for(let y=c;y<=s;y++){const p=y*r;let v=n[x+y],d=c;for(;d+3<y;d+=4)v-=n[x+d]*n[p+d]+n[x+d+1]*n[p+d+1]+n[x+d+2]*n[p+d+2]+n[x+d+3]*n[p+d+3];for(;d<y;d++)v-=n[x+d]*n[p+d];if(s===y){if(!(v>0)||!Number.isFinite(v))return!1;const u=Math.sqrt(v);n[x+s]=u,g[s]=1/u}else n[x+y]=v*g[y]}}if(f>=r)break;let o=0;for(let s=f;s<r;s++){const x=l[s];if(x>=f)continue;const y=s*r;let p=!1;const v=x>c?x:c;for(let d=v;d<f;d++)if(n[y+d]!==0){p=!0;break}p&&(m[o++]=s)}if(o===0)continue;for(let s=0;s<o;s++){const x=m[s],y=x*r,p=l[x],v=p>c?p:c;for(let d=v;d<f;d++){const u=d*r;let b=n[y+d],h=v;for(;h+3<d;h+=4)b-=n[y+h]*n[u+h]+n[y+h+1]*n[u+h+1]+n[y+h+2]*n[u+h+2]+n[y+h+3]*n[u+h+3];for(;h<d;h++)b-=n[y+h]*n[u+h];n[y+d]=b*g[d]}}let a=0;for(;a+3<o;a+=4){const s=m[a]*r,x=m[a+1]*r,y=m[a+2]*r,p=m[a+3]*r;let v=0;for(;v+3<a;v+=4){const d=m[v],u=m[v+1],b=m[v+2],h=m[v+3],w=d*r,A=u*r,P=b*r,S=h*r;let I=0,R=0,B=0,F=0,_=0,j=0,M=0,k=0,C=0,L=0,T=0,U=0,O=0,N=0,G=0,z=0;for(let D=c;D<f;D++){const W=n[s+D],E=n[x+D],q=n[y+D],K=n[p+D],$=n[w+D],an=n[A+D],en=n[P+D],J=n[S+D];I+=W*$,R+=W*an,B+=W*en,F+=W*J,_+=E*$,j+=E*an,M+=E*en,k+=E*J,C+=q*$,L+=q*an,T+=q*en,U+=q*J,O+=K*$,N+=K*an,G+=K*en,z+=K*J}n[s+d]-=I,n[s+u]-=R,n[s+b]-=B,n[s+h]-=F,n[x+d]-=_,n[x+u]-=j,n[x+b]-=M,n[x+h]-=k,n[y+d]-=C,n[y+u]-=L,n[y+b]-=T,n[y+h]-=U,n[p+d]-=O,n[p+u]-=N,n[p+b]-=G,n[p+h]-=z}for(;v<a;v++){const d=m[v],u=d*r;let b=0,h=0,w=0,A=0;for(let P=c;P<f;P++){const S=n[u+P];b+=n[s+P]*S,h+=n[x+P]*S,w+=n[y+P]*S,A+=n[p+P]*S}n[s+d]-=b,n[x+d]-=h,n[y+d]-=w,n[p+d]-=A}for(let d=0;d<4;d++){const u=m[a+d]*r;for(let b=0;b<=d;b++){const h=m[a+b],w=h*r;let A=0;for(let P=c;P<f;P++)A+=n[u+P]*n[w+P];n[u+h]-=A}}}for(;a<o;a++){const s=m[a]*r;for(let x=0;x<=a;x++){const y=m[x],p=y*r;let v=0;for(let d=c;d<f;d++)v+=n[s+d]*n[p+d];n[s+y]-=v}}}for(let c=0;c<r;c++){const f=c*r;let o=t[c],a=l[c];for(;a+3<c;a+=4)o-=n[f+a]*e[a]+n[f+a+1]*e[a+1]+n[f+a+2]*e[a+2]+n[f+a+3]*e[a+3];for(;a<c;a++)o-=n[f+a]*e[a];e[c]=o*g[c]}for(let c=r-1;c>=0;c--){const f=e[c]*g[c];if(!Number.isFinite(f))return!1;e[c]=f;const o=c*r;let s=l[c];for(;s+3<c;s+=4)e[s]-=n[o+s]*f,e[s+1]-=n[o+s+1]*f,e[s+2]-=n[o+s+2]*f,e[s+3]-=n[o+s+3]*f;for(;s<c;s++)e[s]-=n[o+s]*f}return!0}function xr(n){const t=n>0&&Number.isFinite(n)?n:0;return t<1e-6?1e-6:t>1e32?1e32:t}const ga=new Float64Array(9);function pa(n){const t=ga;for(let x=0;x<8;x++){const y=n[0],p=n[1],v=n[2],d=n[3],u=n[4],b=n[5],h=n[6],w=n[7],A=n[8],P=u*A-b*w,S=-(d*A-b*h),I=d*w-u*h,R=y*P+p*S+v*I;if(Math.abs(R)<1e-18||!Number.isFinite(R))return!1;const B=1/R;t[0]=P*B,t[1]=S*B,t[2]=I*B,t[3]=-(p*A-v*w)*B,t[4]=(y*A-v*h)*B,t[5]=-(y*w-p*h)*B,t[6]=(p*b-v*u)*B,t[7]=-(y*b-v*d)*B,t[8]=(y*u-p*d)*B;for(let F=0;F<9;F++)n[F]=.5*(n[F]+t[F])}for(let x=0;x<9;x++)if(!Number.isFinite(n[x]))return!1;const e=n[0],r=n[1],i=n[2],g=n[3],l=n[4],m=n[5],c=n[6],f=n[7],o=n[8],a=e*(l*o-m*f)-r*(g*o-m*c)+i*(g*f-l*c);if(!Number.isFinite(a)||!(a>.99))return!1;let s=0;for(let x=0;x<3;x++)for(let y=0;y<3;y++){const p=n[x]*n[y]+n[3+x]*n[3+y]+n[6+x]*n[6+y],v=x===y?p-1:p;s+=v*v}return Number.isFinite(s)&&s<1e-12}function ya(n,t,e,r,i){const g=t*t,l=e&&e.length>=g?e:new Float64Array(g);l.set(n.subarray(0,g));const m=r&&r.length>=g?r:new Float64Array(g);m.fill(0,0,g);for(let a=0;a<t;a++)m[a*t+a]=1;for(let a=0;a<25;a++){let s=0,x=0;for(let y=0;y<t;y++){x+=l[y*t+y]*l[y*t+y];for(let p=y+1;p<t;p++){const v=l[y*t+p];s+=v*v}}if(s<=1e-24*(x+s)||s===0)break;for(let y=0;y<t-1;y++)for(let p=y+1;p<t;p++){const v=l[y*t+p];if(Math.abs(v)<=1e-24)continue;const d=l[y*t+y],u=l[p*t+p],b=(u-d)/(2*v),h=b===0?1:(b>0?1:-1)/(Math.abs(b)+Math.sqrt(b*b+1)),w=1/Math.sqrt(h*h+1),A=h*w;l[y*t+y]=d-h*v,l[p*t+p]=u+h*v,l[y*t+p]=0,l[p*t+y]=0;for(let P=0;P<t;P++){if(P===y||P===p)continue;const S=l[P*t+y],I=l[P*t+p],R=w*S-A*I,B=A*S+w*I;l[P*t+y]=R,l[y*t+P]=R,l[P*t+p]=B,l[p*t+P]=B}for(let P=0;P<t;P++){const S=m[P*t+y],I=m[P*t+p];m[P*t+y]=w*S-A*I,m[P*t+p]=A*S+w*I}}}let c=0,f=l[0];for(let a=1;a<t;a++){const s=l[a*t+a];s<f&&(f=s,c=a)}const o=i&&i.length>=t?i:new Float64Array(t);for(let a=0;a<t;a++)o[a]=m[a*t+c];return o}function Vo(n){const{pointCount:t,alive:e,numKeypoints:r,pointOf:i}=n,g=new Int32Array(t);let l=0;for(let s=0;s<t;s++)e[s]&&(l+=1);for(let s=0;s<r;s++){const x=i[s];x>=0&&e[x]&&(g[x]+=1)}const m=new Int32Array(t+1);for(let s=0;s<t;s++)m[s+1]=m[s]+g[s];const c=m[t],f=new Int32Array(c),o=new Int32Array(c),a=new Int32Array(m.subarray(0,t));for(let s=0;s<r;s++){const x=i[s];if(x>=0&&e[x]){const y=a[x]++;f[y]=s,o[y]=x}}return{numLivePoints:l,obsKp:f,obsPt:o,ptPtr:m}}const Wr=64,ro=12,nr=8,wr=36,Ao=2048,Kr=128,So=1e-6,Io=32;function ba(n){for(let t=0;t<n.numCameras;t++){const e=n.cameraModel[t];if(e!==dn.SIMPLE_PINHOLE&&e!==dn.PINHOLE&&e!==dn.SIMPLE_RADIAL&&e!==dn.RADIAL&&e!==dn.OPENCV)return!1}return!0}function ha(n,t,e){const{obsKp:r,ptPtr:i}=e.existingCsr??Vo(n),g=e.existingCsr!==void 0,l=[],m=[],c=[],f=[0],o=[];for(let E=0;E<n.pointCount;E++){if(!n.alive[E])continue;const q=i[E],K=i[E+1];o.length=0;let $=!0,an=-1;for(let J=q;J<K;J++){const H=r[J];if(g&&n.pointOf[H]!==E)continue;const sn=n.imageOf[H];n.registered[sn]&&(e.includeImages&&!e.includeImages[sn]||(sn<an&&($=!1),an=sn,o.push(H)))}if(o.length<2)continue;$||o.sort((J,H)=>n.imageOf[J]-n.imageOf[H]);const en=l.length;l.push(E);for(let J=0;J<o.length;J++)m.push(o[J]),c.push(en);f.push(m.length)}const a=l.length,s=m.length,x=Int32Array.from(m),y=Int32Array.from(c),p=Int32Array.from(f),v=new Int32Array(s),d=new Int32Array(s),u=new Uint8Array(n.numImages),b=new Uint8Array(n.numCameras),h=new Uint32Array(n.numImages),w=new Uint32Array(n.numCameras);for(let E=0;E<s;E++){const q=n.imageOf[x[E]];v[E]=q;const K=n.imageCamera[q];d[E]=K,u[q]=1,b[K]=1,h[q]+=1,w[K]+=1}const A=new Uint8Array(n.numImages*6);for(let E=0;E<n.numImages;E++)if(!u[E]||t.constantPose[E])for(let q=0;q<6;q++)A[E*6+q]=1;for(const E of t.fixedTranslation)E.image>=0&&E.image<n.numImages&&(A[E.image*6+3+E.axis]=1);let P=0;const S=new Int32Array(n.numImages*6).fill(-1),I=new Int32Array(n.numImages).fill(-1),R=new Int32Array(n.numImages),B=new Int32Array(n.numImages);let F=0;for(let E=0;E<n.numImages;E++){let q=0;for(let K=0;K<6;K++)A[E*6+K]||(q===0&&(I[E]=P),S[E*6+K]=P++,q+=1);R[E]=q,B[E]=F,F+=q*q}const _=new Array(n.numCameras),j=new Int32Array(n.numCameras*Wn).fill(-1),M=new Int32Array(n.numCameras).fill(-1),k=new Int32Array(n.numCameras);let C=0;for(let E=0;E<n.numCameras;E++){if(!b[E]||e.constantCamera?.[E]){_[E]=[],k[E]=C;continue}const q=lo(n.cameraModel[E],e.refineFocalLength,e.refinePrincipalPoint,e.refineExtraParams);if(_[E]=q,k[E]=C,q.length>0){M[E]=P;for(let K=0;K<q.length;K++)j[E*Wn+q[K]]=P++;C+=q.length*q.length}}const L=new Int32Array(n.numImages+1);for(let E=0;E<n.numImages;E++)L[E+1]=L[E]+h[E];const T=new Uint32Array(s),U=new Uint32Array(n.numImages);for(let E=0;E<n.numImages;E++)U[E]=L[E];const O=new Int32Array(n.numCameras+1);for(let E=0;E<n.numCameras;E++)O[E+1]=O[E]+w[E];const N=new Uint32Array(s),G=new Uint32Array(n.numCameras);for(let E=0;E<n.numCameras;E++)G[E]=O[E];const z=new Int32Array(s+1);for(let E=0;E<s;E++){const q=v[E],K=d[E];T[U[q]++]=E,N[G[K]++]=E,z[E+1]=z[E]+R[q]+_[K].length}const D=[],W=[];for(let E=0;E<n.numCameras;E++){if(_[E].length===0)continue;const q=O[E],K=O[E+1];for(let $=q;$<K;$+=Ao){const an=Math.min($+Ao,K),en=D.length;D.push(E),W.push(E,$,an,en)}}return{activePts:l,numPts:a,numObs:s,numY:P,obsKp:x,obsPt:y,obsImg:v,obsCam:d,activePtPtr:p,usedImg:u,usedCam:b,poseParamIdx:S,imgPoseStart:I,imgPoseLen:R,poseBlockOff:B,totalPoseBlockCells:F,imgObsPtr:L,imgObsList:T,camFreeCols:_,camParamIdx:j,camBlockStart:M,camBlockOff:k,totalCamBlockCells:C,camObsPtr:O,camObsList:N,camChunks:Uint32Array.from(W),camChunkCam:Int32Array.from(D),numCamChunks:D.length,obsPtr:z}}function xa(n,t,e,r,i,g,l,m,c,f,o){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(r*12+i*28)*4),sceneParamsBytes:Math.max(48,(r+i)*ro*4),ptXyzBytes:Math.max(16,t*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,l*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,c*16),ptPtrBytes:Math.max(16,(t+1)*4),ptNormalBytes:Math.max(48,t*48),ptVinvBytes:Math.max(48,t*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,g*16),vecYBytes:Math.max(16,e*4),poseBlocksBytes:Math.max(16,m*4),camPartialsBytes:Math.max(16,g*nr*4),camBlockPartialsBytes:Math.max(16,g*wr*4),deltaXBytes:Math.max(16,t*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,e*16),pcgBlocksBytes:Math.max(16,f*16),pcgBlockDataBytes:Math.max(16,o*4),rhsYBytes:Math.max(16,e*4),pcgIndirectBytes:64}}function wa(n,t,e,r,i,g=0){const l=n.maxStorageBufferBindingSize,m=n.maxBufferSize,c=n.maxComputeWorkgroupsPerDimension;if(e>c||r>c||i>c||g>c)return!1;const f=Object.values(t);for(const o of f)if(o>l||o>m)return!1;return!0}function va(n,t,e,r,i){const{numPts:g,numObs:l,numY:m,obsKp:c,obsPt:f,obsImg:o,obsCam:a,activePtPtr:s,poseParamIdx:x,imgPoseStart:y,imgPoseLen:p,poseBlockOff:v,imgObsPtr:d,camFreeCols:u,camParamIdx:b,camBlockStart:h,camBlockOff:w,camObsPtr:A,numCamChunks:P,obsPtr:S}=t,I=new ArrayBuffer(e.obsStaticBytes),R=new Uint32Array(I),B=new Float32Array(I);for(let L=0;L<l;L++){const T=L*8,U=c[L],O=a[L];R[T]=f[L],R[T+1]=o[L],R[T+2]=O,R[T+3]=S[L],B[T+4]=n.xy[U*2]-r[O],B[T+5]=n.xy[U*2+1]-i[O],R[T+6]=S[L+1]-S[L],R[T+7]=0}const F=new Int32Array(e.entityStaticBytes/4);for(let L=0;L<n.numImages;L++){const T=L*12,U=L*6;F[T]=x[U],F[T+1]=x[U+1],F[T+2]=x[U+2],F[T+3]=x[U+3],F[T+4]=x[U+4],F[T+5]=x[U+5],F[T+6]=d[L],F[T+7]=d[L+1],F[T+8]=y[L],F[T+9]=p[L],F[T+10]=v[L],F[T+11]=0}const _=n.numImages*12;for(let L=0;L<n.numCameras;L++){const T=_+L*28,U=u[L];F[T]=n.cameraModel[L],F[T+1]=A[L],F[T+2]=A[L+1],F[T+3]=w[L],F[T+4]=U.length,F[T+5]=h[L],F[T+6]=0,F[T+7]=0;const O=L*Wn;for(let N=0;N<Wn;N++)F[T+8+N]=b[O+N];for(let N=0;N<U.length&&N<nr;N++)F[T+20+N]=U[N]}const j=new ArrayBuffer(48),M=new Uint32Array(j),k=new Float32Array(j);M[0]=l,M[1]=g,M[2]=m,M[3]=n.numImages,M[4]=n.numCameras,M[5]=P,k[6]=1e-4,k[7]=Te,k[8]=1;const C=new Uint32Array(s.buffer,s.byteOffset,s.length);return{obsStaticBufData:I,entityStaticData:F,uniformsData:j,uniformsU32:M,uniformsF32:k,ptPtrU32:C}}function Pa(n,t,e,r){let i=0,g=0;for(let l=0;l<n;l++){const m=e[l];m>0&&(i+=1,g+=m*m+m)}for(let l=0;l<t;l++){const m=r[l].length;m>0&&(i+=1,g+=m*m+m)}return{pcgBlockCount:i,pcgDataLen:g}}function Aa(n,t,e,r,i,g,l,m,c,f,o,a){const{imgPoseLen:s,imgPoseStart:x,poseBlockOff:y,camFreeCols:p,camBlockStart:v,camBlockOff:d}=e;let u=0,b=0;for(let h=0;h<n;h++){const w=s[h];if(w===0)continue;const A=x[h],P=u*4;if(r[h]){const S=b,I=y[h];for(let B=0;B<w*w;B++)a[S+B]=i[I+B];b+=w*w;const R=b;for(let B=0;B<w;B++)a[R+B]=g[h*6+B];b+=w,o[P]=A,o[P+1]=w,o[P+2]=S,o[P+3]=R}else{o[P]=A,o[P+1]=w,o[P+2]=4294967295,o[P+3]=b;for(let S=0;S<w;S++)a[b+S]=f[A+S];b+=w}u+=1}for(let h=0;h<t;h++){const w=p[h].length;if(w===0)continue;const A=v[h],P=u*4;if(l[h]){const S=b,I=d[h];for(let B=0;B<w*w;B++)a[S+B]=m[I+B];b+=w*w;const R=b;for(let B=0;B<w;B++)a[R+B]=c[h*Wn+B];b+=w,o[P]=A,o[P+1]=w,o[P+2]=S,o[P+3]=R}else{o[P]=A,o[P+1]=w,o[P+2]=4294967295,o[P+3]=b;for(let S=0;S<w;S++)a[b+S]=f[A+S];b+=w}u+=1}return b}function Sa(n,t){if(t===0)return[0,0,0];const e=new Float64Array(t),r=new Float64Array(t),i=new Float64Array(t);for(let l=0;l<t;l++)e[l]=n[l*3],r[l]=n[l*3+1],i[l]=n[l*3+2];e.sort(),r.sort(),i.sort();const g=t>>1;return[Number.isFinite(e[g])?e[g]:0,Number.isFinite(r[g])?r[g]:0,Number.isFinite(i[g])?i[g]:0]}function Yo(n){return n===dn.PINHOLE||n===dn.OPENCV?[2,3]:[1,2]}function Bo(n,t,e,r,i,g,l){for(let m=0;m<i;m++)n[t+m*i+m]+=g[l+m];for(let m=0;m<i;m++)for(let c=0;c<=m;c++){let f=n[t+m*i+c];for(let o=0;o<c;o++)f-=n[t+m*i+o]*n[t+c*i+o];if(m===c){if(!(f>1e-18)||!Number.isFinite(f))return!1;const o=Math.sqrt(f);n[t+m*i+m]=o,e[r+m]=1/o}else n[t+m*i+c]=f*e[r+c]}return!0}function Mo(n,t,e,r,i,g){const l=new Float64Array(2);let m=0,c=0,f=0;for(let o=0;o<t.numObs;o++){const a=t.obsKp[o],s=t.obsImg[o],x=t.obsCam[o],y=t.obsPt[o],p=s*9,v=s*3,d=y*3,u=g[d],b=g[d+1],h=g[d+2],w=e[p]*u+e[p+1]*b+e[p+2]*h+r[v],A=e[p+3]*u+e[p+4]*b+e[p+5]*h+r[v+1],P=e[p+6]*u+e[p+7]*b+e[p+8]*h+r[v+2];if(!(P>Te)||!Ie(i,x,n.cameraModel[x],w,A,P,l,0))continue;const S=l[0]-n.xy[a*2],I=l[1]-n.xy[a*2+1],R=S*S+I*I;m+=R/(Math.sqrt(1+R)+1),c+=Math.sqrt(R),f+=1}return{cost:m,meanErr:f>0?c/f:0}}function Xo(n,t,e,r,i,g,l){const m=n.numImages;for(let f=0;f<m;f++){const o=f*9,a=f*3,s=f*ro;l[s]=t[o],l[s+1]=t[o+1],l[s+2]=t[o+2],l[s+3]=t[o+3],l[s+4]=t[o+4],l[s+5]=t[o+5],l[s+6]=t[o+6],l[s+7]=t[o+7],l[s+8]=t[o+8],l[s+9]=e[a],l[s+10]=e[a+1],l[s+11]=e[a+2]}const c=m*ro;for(let f=0;f<n.numCameras;f++){const o=f*Wn,a=c+f*Wn,[s,x]=Yo(n.cameraModel[f]);for(let y=0;y<Wn;y++)l[a+y]=r[o+y];l[a+s]=r[o+s]-i[f],l[a+x]=r[o+x]-g[f]}}function Ia(n,t,e,r,i,g,l,m,c,f,o,a,s){Xo(n,t,e,r,i,g,l);for(let x=0;x<c;x++){const y=x*3,p=x*4;s[p]=m[y]-f,s[p+1]=m[y+1]-o,s[p+2]=m[y+2]-a,s[p+3]=0}}async function Ba(n,t,e,r){if(!n||!ba(t))return null;const i=await la(n);if(!i)return null;const g=r.gradientTolerance??1e-4,l=ha(t,e,r),{activePts:m,numPts:c,numObs:f,numY:o,usedImg:a,usedCam:s,poseParamIdx:x,imgPoseStart:y,imgPoseLen:p,poseBlockOff:v,totalPoseBlockCells:d,imgObsList:u,camFreeCols:b,camParamIdx:h,camBlockStart:w,camBlockOff:A,totalCamBlockCells:P,camObsList:S,camChunks:I,camChunkCam:R,numCamChunks:B,obsPtr:F}=l;if(c===0||f===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let Y=0;Y<t.numCameras;Y++)if(s[Y]&&t.cameraModel[Y]>dn.OPENCV)return null;const _=Math.ceil(f/Wr),j=Math.ceil(c/Wr),M=Math.max(_,j),k=F[f],{pcgBlockCount:C,pcgDataLen:L}=Pa(t.numImages,t.numCameras,p,b),T=Math.ceil(C/Wr),U=xa(f,c,o,t.numImages,t.numCameras,B,k,d,M,C,L);if(!wa(n.limits,U,M,t.numImages,B,T))return null;const O=new Float64Array(t.rotation),N=new Float64Array(t.translation),G=new Float64Array(t.cameraParams),z=new Float64Array(c*3);for(let Y=0;Y<c;Y++){const pn=m[Y]*3,An=t.xyz[pn],_n=t.xyz[pn+1],Dn=t.xyz[pn+2];if(!Number.isFinite(An)||!Number.isFinite(_n)||!Number.isFinite(Dn))return null;z[Y*3]=An,z[Y*3+1]=_n,z[Y*3+2]=Dn}const[D,W,E]=Sa(z,c),q=new Float64Array(t.numImages*3);for(let Y=0;Y<t.numImages;Y++){const pn=Y*9,An=Y*3;q[An]=N[An]+O[pn]*D+O[pn+1]*W+O[pn+2]*E,q[An+1]=N[An+1]+O[pn+3]*D+O[pn+4]*W+O[pn+5]*E,q[An+2]=N[An+2]+O[pn+6]*D+O[pn+7]*W+O[pn+8]*E}const K=new Float64Array(t.numCameras),$=new Float64Array(t.numCameras);for(let Y=0;Y<t.numCameras;Y++){const[pn,An]=Yo(t.cameraModel[Y]);K[Y]=G[Y*Wn+pn],$[Y]=G[Y*Wn+An]}const an=Mo(t,l,O,N,G,z),en=an.cost;if(!Number.isFinite(en))return null;const J=new Float64Array(O.length),H=new Float64Array(q.length),sn=new Float64Array(G.length),V=new Float64Array(z.length),yn=va(t,l,U,K,$),{uniformsData:nn,uniformsF32:In}=yn,En=new Float32Array(U.sceneParamsBytes/4),qn=new Float32Array(U.ptXyzBytes/4),tt=[],tn=(Y,pn,An)=>fa(n,tt,Y,pn,An);try{const Y=tn("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),pn=tn("obsStatic",U.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),An=tn("entityStatic",U.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),_n=tn("sceneParams",U.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Dn=tn("ptXyz",U.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ht=tn("obsEval",U.obsEvalBytes,GPUBufferUsage.STORAGE),ut=tn("obsJy",U.obsJyBytes,GPUBufferUsage.STORAGE),pt=tn("obsS",U.obsSBytes,GPUBufferUsage.STORAGE),lt=tn("wgStats",U.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),zt=tn("ptPtr",U.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),wt=tn("ptNormal",U.ptNormalBytes,GPUBufferUsage.STORAGE),qt=tn("ptVinv",U.ptVinvBytes,GPUBufferUsage.STORAGE),It=tn("imgObsList",U.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Bt=tn("camObsList",U.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Wt=tn("camChunks",U.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ut=tn("outY",U.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),gt=tn("inY",U.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Be=tn("poseBlocks",U.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),St=tn("diagY",U.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Me=tn("camPartials",U.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Le=tn("camBlockPartials",U.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Tt=tn("deltaX",U.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),un=tn("wgStatsStage",U.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),le=tn("wgStatsStage2",U.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Oe=tn("outYStage",U.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Re=tn("poseBlocksStage",U.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ne=tn("diagYStage",U.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Dt=tn("camPartialsStage",U.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),fe=tn("camBlockPartialsStage",U.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),re=tn("deltaXStage",U.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),we=tn("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),oe=tn("pcgScalars",U.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ve=tn("pcgScalarsStage",U.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Kt=tn("pcgXRZ",U.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Nt=tn("pcgXRZStage",U.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Zt=tn("pcgBlocks",U.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),qe=tn("pcgBlockData",U.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ye=tn("rhsY",U.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Mt=tn("pcgIndirect",U.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),vt=new Uint32Array(16),ke=new Uint32Array([o,C,B,Kr]),kt=new Float32Array(8),Vt=new Float32Array(8),Ce=new Float32Array(Math.max(4,o*4)),on=new Uint32Array(Math.max(4,C*4)),Hn=new Float32Array(Math.max(4,L));n.queue.writeBuffer(we,0,ke),je(n,pn,yn.obsStaticBufData),je(n,An,yn.entityStaticData),je(n,zt,yn.ptPtrU32),je(n,It,u),je(n,Bt,S),B>0&&je(n,Wt,I);const On=(gn,hn)=>ua(n,gn,hn),Pt=On(i.evalObs,[[0,Y],[1,pn],[2,An],[3,_n],[4,Dn],[5,ht],[7,ut],[11,lt]]),Jt=On(i.reducePoints,[[0,Y],[12,zt],[6,ht],[13,wt],[9,pt],[11,lt]]),Yt=On(i.invertPointsAndRhsObs,[[0,Y],[12,zt],[14,wt],[6,ht],[15,qt],[9,pt],[11,lt]]),Qt=On(i.buildPoseBlocks,[[0,Y],[2,An],[17,It],[1,pn],[8,ut],[23,St]]),Xt=On(i.buildPoseSchurBlocks,[[0,Y],[2,An],[17,It],[1,pn],[6,ht],[8,ut],[16,qt],[22,Be]]),Pe=On(i.buildCamBlocksChunked,[[0,Y],[19,Wt],[2,An],[18,Bt],[1,pn],[8,ut],[26,Le]]),ue=On(i.reducePoses,[[0,Y],[2,An],[17,It],[1,pn],[10,pt],[8,ut],[20,Ut]]),Ht=On(i.reduceCamsChunked,[[0,Y],[19,Wt],[18,Bt],[2,An],[1,pn],[10,pt],[8,ut],[24,Me]]),Ot=On(i.schurMatVecPoints,[[0,Y],[12,zt],[1,pn],[2,An],[8,ut],[6,ht],[16,qt],[27,gt],[9,pt]]),Ae=On(i.backSubstituteX,[[0,Y],[12,zt],[1,pn],[2,An],[8,ut],[6,ht],[16,qt],[35,Kt],[29,Tt]]),Ue=On(i.evalModelChange,[[0,Y],[1,pn],[2,An],[6,ht],[8,ut],[30,Tt],[35,Kt],[11,lt]]),Rt=On(i.evalTrialCost,[[0,Y],[1,pn],[2,An],[3,_n],[4,Dn],[30,Tt],[6,ht],[11,lt]]),ae=On(i.pcgInitSetup,[[31,we],[32,oe],[34,Kt],[39,Mt]]),_e=On(i.pcgApplyBlocks,[[31,we],[33,oe],[34,Kt],[36,Zt],[37,qe]]),lr=On(i.pcgInitDot,[[31,we],[32,oe],[34,Kt],[28,gt],[39,Mt]]),Pr=On(i.pcgFoldApAndDot,[[31,we],[2,An],[19,Wt],[27,gt],[32,oe],[34,Kt],[21,Ut],[25,Me],[39,Mt]]),gr=On(i.pcgStepPrimal,[[31,we],[32,oe],[34,Kt],[27,gt],[38,Ye],[39,Mt]]),pr=On(i.pcgStepBeta,[[31,we],[32,oe],[35,Kt],[28,gt],[39,Mt]]),Xe=async gn=>{if(gn.length===0)return;const hn=gn.map(rt=>rt.buf.mapAsync(GPUMapMode.READ,0,rt.bytes)),yt=(await Promise.allSettled(hn)).find(rt=>rt.status==="rejected");try{if(yt)throw yt.reason;for(const rt of gn)rt.dst.set(new Float32Array(rt.buf.getMappedRange(0,rt.bytes)))}finally{for(const rt of gn)try{rt.buf.unmap()}catch{}}},X=gn=>{if(o!==0){for(let hn=0;hn<o;hn++)gn[hn]=rn[hn];if(B>0){for(let hn=0;hn<t.numCameras;hn++){const zn=b[hn].length;if(zn===0)continue;const yt=w[hn];for(let rt=0;rt<zn;rt++)gn[yt+rt]=0}for(let hn=0;hn<B;hn++){const zn=R[hn],yt=b[zn].length,rt=w[zn],jt=hn*nr;for(let Jn=0;Jn<yt;Jn++)gn[rt+Jn]+=Cn[jt+Jn]}}}},rn=new Float32Array(Math.max(1,o)),xn=new Float32Array(Math.max(1,o)),Cn=new Float32Array(Math.max(1,B*nr)),Fn=new Float32Array(Math.max(1,B*wr)),Pn=new Float32Array(Math.max(1,d)),Rn=new Float32Array(M*4),Xn=new Float32Array(M*4),Sn=new Float32Array(c*4),Kn=new Float64Array(o),Z=new Float64Array(o),cn=new Float64Array(o),mn=new Float64Array(o),Mn=new Float64Array(o),ln=new Float64Array(o),Yn=new Float64Array(o),bn=new Float64Array(d),Bn=new Float64Array(d),jn=new Float64Array(t.numImages*6),Nn=new Uint8Array(t.numImages),Qn=new Float64Array(P),fn=new Float64Array(P),kn=new Float64Array(t.numCameras*Wn),at=new Uint8Array(t.numCameras),et=async()=>{Ia(t,O,q,G,K,$,En,z,c,D,W,E,qn),n.queue.writeBuffer(_n,0,En),n.queue.writeBuffer(Dn,0,qn),n.queue.writeBuffer(Y,0,nn);const gn=n.createCommandEncoder(),hn=gn.beginComputePass();hn.setPipeline(i.evalObs.pipeline),hn.setBindGroup(0,Pt),hn.dispatchWorkgroups(_),hn.end(),gn.copyBufferToBuffer(lt,0,un,0,_*16);const zn=gn.beginComputePass();zn.setPipeline(i.reducePoints.pipeline),zn.setBindGroup(0,Jt),zn.dispatchWorkgroups(j),o>0&&t.numImages>0&&(zn.setPipeline(i.buildPoseBlocks.pipeline),zn.setBindGroup(0,Qt),zn.dispatchWorkgroups(t.numImages)),o>0&&B>0&&(zn.setPipeline(i.buildCamBlocksChunked.pipeline),zn.setBindGroup(0,Pe),zn.dispatchWorkgroups(B)),o>0&&(t.numImages>0&&(zn.setPipeline(i.reducePoses.pipeline),zn.setBindGroup(0,ue),zn.dispatchWorkgroups(t.numImages)),B>0&&(zn.setPipeline(i.reduceCamsChunked.pipeline),zn.setBindGroup(0,Ht),zn.dispatchWorkgroups(B))),zn.end(),gn.copyBufferToBuffer(lt,0,le,0,j*16);const yt=[{buf:un,bytes:_*16,dst:Rn},{buf:le,bytes:j*16,dst:Xn}];o>0&&(gn.copyBufferToBuffer(St,0,Ne,0,o*4),yt.push({buf:Ne,bytes:o*4,dst:xn}),gn.copyBufferToBuffer(Ut,0,Oe,0,o*4),yt.push({buf:Oe,bytes:o*4,dst:rn}),B>0&&(gn.copyBufferToBuffer(Le,0,fe,0,B*wr*4),yt.push({buf:fe,bytes:B*wr*4,dst:Fn}),gn.copyBufferToBuffer(Me,0,Dt,0,B*nr*4),yt.push({buf:Dt,bytes:B*nr*4,dst:Cn}))),n.queue.submit([gn.finish()]),await Xe(yt);let rt=0,jt=0,Jn=0;for(let Zn=0;Zn<_;Zn++)rt+=Rn[Zn*4],jt+=Rn[Zn*4+1],Jn+=Rn[Zn*4+3];if(!Number.isFinite(rt))return null;let xt=0;for(let Zn=0;Zn<j;Zn++){const Gn=Xn[Zn*4+2];Gn>xt&&(xt=Gn)}if(o>0){for(let Zn=0;Zn<o;Zn++)Z[Zn]=xn[Zn];if(B>0){Qn.fill(0);for(let Zn=0;Zn<B;Zn++){const Gn=R[Zn],Gt=b[Gn].length,Fe=A[Gn],ne=Zn*wr;let ye=0;for(let se=0;se<Gt;se++)for(let me=0;me<=se;me++)Qn[Fe+se*Gt+me]+=Fn[ne+ye],ye+=1}for(let Zn=0;Zn<t.numCameras;Zn++){const Gn=b[Zn].length;if(Gn===0)continue;const Gt=w[Zn],Fe=A[Zn];for(let ne=0;ne<Gn;ne++)Z[Gt+ne]=Qn[Fe+ne*Gn+ne]}}X(Kn);for(let Zn=0;Zn<o;Zn++){const Gn=Math.abs(Kn[Zn]);Gn>xt&&(xt=Gn)}}return{cost:rt,meanErr:Jn>0?jt/Jn:0,maxGrad:xt}},$n=()=>{Bn.set(bn);for(let gn=0;gn<t.numImages;gn++){const hn=p[gn];if(hn===0)continue;const zn=y[gn],yt=v[gn];for(let rt=0;rt<hn;rt++){const jt=Bn[yt+rt*hn+rt]+cn[zn+rt];Yn[zn+rt]=jt>1e-12&&Number.isFinite(jt)?1/jt:Yn[zn+rt]}Nn[gn]=Bo(Bn,yt,jn,gn*6,hn,cn,zn)?1:0}if(Qn.length>0){fn.set(Qn);for(let gn=0;gn<t.numCameras;gn++){const hn=b[gn].length;if(hn===0)continue;const zn=w[gn],yt=A[gn];at[gn]=Bo(fn,yt,kn,gn*Wn,hn,cn,zn)?1:0}}},Ln=async()=>{let gn=0;for(let Jn=0;Jn<o;Jn++){const xt=Z[Jn]+cn[Jn];Yn[Jn]=xt>1e-12?1/xt:1;const Zn=Math.abs(Mn[Jn]);if(!Number.isFinite(Zn))return-1;Zn>gn&&(gn=Zn)}if(gn===0)return ln.fill(0),0;let hn=0;for(let Jn=0;Jn<o;Jn++){const xt=Mn[Jn]/gn;hn+=xt*xt}const zn=gn*Math.sqrt(hn);if(!Number.isFinite(zn)||zn<=1e-12)return ln.fill(0),0;const yt=1/zn;for(let Jn=0;Jn<o;Jn++){const xt=Mn[Jn]*yt;rn[Jn]=xt,Ce[Jn*4]=0,Ce[Jn*4+1]=xt,Ce[Jn*4+2]=0,Ce[Jn*4+3]=cn[Jn]}$n();const rt=Aa(t.numImages,t.numCameras,l,Nn,Bn,jn,at,fn,kn,Yn,on,Hn);C>0&&(je(n,Zt,on.subarray(0,C*4)),je(n,qe,Hn.subarray(0,Math.max(4,rt))));const jt=So*So;kt.fill(0),kt[3]=jt,je(n,oe,kt),je(n,Kt,Ce.subarray(0,o*4)),je(n,Ye,rn.subarray(0,o)),vt[0]=j,vt[1]=1,vt[2]=1,vt[3]=0,vt[4]=t.numImages,vt[5]=1,vt[6]=1,vt[7]=0,vt[8]=B,vt[9]=1,vt[10]=1,vt[11]=0,vt[12]=T,vt[13]=1,vt[14]=1,vt[15]=t.numImages,je(n,Mt,vt);for(let Jn=0;Jn<Kr;Jn+=Io){const xt=Math.min(Io,Kr-Jn),Zn=n.createCommandEncoder(),Gn=Zn.beginComputePass();Jn===0&&(Gn.setPipeline(i.pcgInitSetup.pipeline),Gn.setBindGroup(0,ae),Gn.dispatchWorkgroups(1),T>0&&(Gn.setPipeline(i.pcgApplyBlocks.pipeline),Gn.setBindGroup(0,_e),Gn.dispatchWorkgroupsIndirect(Mt,48)),Gn.setPipeline(i.pcgInitDot.pipeline),Gn.setBindGroup(0,lr),Gn.dispatchWorkgroups(1));for(let Gt=0;Gt<xt;Gt++)Gn.setPipeline(i.schurMatVecPoints.pipeline),Gn.setBindGroup(0,Ot),Gn.dispatchWorkgroupsIndirect(Mt,0),t.numImages>0&&(Gn.setPipeline(i.reducePoses.pipeline),Gn.setBindGroup(0,ue),Gn.dispatchWorkgroupsIndirect(Mt,16)),B>0&&(Gn.setPipeline(i.reduceCamsChunked.pipeline),Gn.setBindGroup(0,Ht),Gn.dispatchWorkgroupsIndirect(Mt,32)),Gn.setPipeline(i.pcgFoldApAndDot.pipeline),Gn.setBindGroup(0,Pr),Gn.dispatchWorkgroups(1),Gn.setPipeline(i.pcgStepPrimal.pipeline),Gn.setBindGroup(0,gr),Gn.dispatchWorkgroups(1),T>0&&(Gn.setPipeline(i.pcgApplyBlocks.pipeline),Gn.setBindGroup(0,_e),Gn.dispatchWorkgroupsIndirect(Mt,48)),Gn.setPipeline(i.pcgStepBeta.pipeline),Gn.setBindGroup(0,pr),Gn.dispatchWorkgroups(1);if(Gn.end(),Zn.copyBufferToBuffer(oe,0,ve,0,32),n.queue.submit([Zn.finish()]),await Xe([{buf:ve,bytes:32,dst:Vt}]),Vt[4]>.5)break}return!Number.isFinite(Vt[7])||Vt[7]>.5?-1:zn},Vn=r.refineFocalLength||r.refinePrincipalPoint||r.refineExtraParams,it=new Uint8Array(t.numCameras);if(Vn)for(let gn=0;gn<t.numCameras;gn++)b[gn].length===0||r.constantCamera?.[gn]||sr(G,gn,t.cameraModel[gn],t.cameraWidth[gn],t.cameraHeight[gn])&&(it[gn]=1);let Un=await et();if(!Un)return null;if(Un.maxGrad<=g)return{iterations:0,initialCost:en,finalCost:en,numObservations:f,meanReprojErrorPx:an.meanErr,converged:!0};let Tn=1e4,wn=2,dt=0,_t=0,ie=0,Se=!1;for(;_t<r.maxIterations;){_t+=1,In[6]=1/Tn,n.queue.writeBuffer(Y,0,nn);let gn=n.createCommandEncoder(),hn=gn.beginComputePass();hn.setPipeline(i.invertPointsAndRhsObs.pipeline),hn.setBindGroup(0,Yt),hn.dispatchWorkgroups(j),o>0&&(t.numImages>0&&(hn.setPipeline(i.buildPoseSchurBlocks.pipeline),hn.setBindGroup(0,Xt),hn.dispatchWorkgroups(t.numImages),hn.setPipeline(i.reducePoses.pipeline),hn.setBindGroup(0,ue),hn.dispatchWorkgroups(t.numImages)),B>0&&(hn.setPipeline(i.reduceCamsChunked.pipeline),hn.setBindGroup(0,Ht),hn.dispatchWorkgroups(B))),hn.end(),gn.copyBufferToBuffer(lt,0,un,0,j*16);const zn=[{buf:un,bytes:j*16,dst:Rn}];o>0&&(d>0&&(gn.copyBufferToBuffer(Be,0,Re,0,d*4),zn.push({buf:Re,bytes:d*4,dst:Pn})),gn.copyBufferToBuffer(Ut,0,Oe,0,o*4),zn.push({buf:Oe,bytes:o*4,dst:rn}),B>0&&(gn.copyBufferToBuffer(Me,0,Dt,0,B*nr*4),zn.push({buf:Dt,bytes:B*nr*4,dst:Cn}))),n.queue.submit([gn.finish()]),await Xe(zn);let yt=!1;for(let vn=0;vn<j;vn++)if(Rn[vn*4+3]>.5){yt=!0;break}if(yt){if(dt+=1,Tn/=wn,wn*=2,dt>=10||Tn<1e-32)break;continue}if(o>0){if(d>0)for(let vn=0;vn<d;vn++)bn[vn]=Pn[vn];X(mn);for(let vn=0;vn<o;vn++)cn[vn]=xr(Z[vn])/Tn,Mn[vn]=-Kn[vn]+mn[vn]}const rt=o===0?0:await Ln();if(rt<0){if(dt+=1,Tn/=wn,wn*=2,dt>=10||Tn<1e-32)break;continue}In[8]=rt,n.queue.writeBuffer(Y,0,nn),gn=n.createCommandEncoder(),hn=gn.beginComputePass(),hn.setPipeline(i.backSubstituteX.pipeline),hn.setBindGroup(0,Ae),hn.dispatchWorkgroups(j),hn.setPipeline(i.evalModelChange.pipeline),hn.setBindGroup(0,Ue),hn.dispatchWorkgroups(_),hn.end(),gn.copyBufferToBuffer(lt,0,le,0,_*16);const jt=[{buf:le,bytes:_*16,dst:Xn}],Jn=o>0&&rt>0;Jn&&(gn.copyBufferToBuffer(Kt,0,Nt,0,o*16),jt.push({buf:Nt,bytes:o*16,dst:Ce})),n.queue.submit([gn.finish()]),await Xe(jt);let xt=!1;if(Jn)for(let vn=0;vn<o;vn++){const ot=Ce[vn*4]*rt;if(!Number.isFinite(ot)){xt=!0;break}ln[vn]=ot}else o>0&&ln.fill(0);let Zn=0,Gn=0;if(!xt)for(let vn=0;vn<_;vn++){if(Xn[vn*4+3]>.5){xt=!0;break}Zn+=Xn[vn*4],Gn+=Xn[vn*4+1]}if(xt){if(dt+=1,Tn/=wn,wn*=2,dt>=10||Tn<1e-32)break;continue}dt=0;const Gt=-(Zn+.5*Gn);J.set(O),H.set(q),sn.set(G);for(let vn=0;vn<t.numImages;vn++){if(!a[vn])continue;const ot=vn*6,de=x[ot],Ee=x[ot+1],Lt=x[ot+2],st=de>=0?ln[de]:0,bt=Ee>=0?ln[Ee]:0,ft=Lt>=0?ln[Lt]:0;(st!==0||bt!==0||ft!==0)&&fo(st,bt,ft,O,vn*9,J,vn*9);const mt=x[ot+3],Ct=x[ot+4],ce=x[ot+5];mt>=0&&(H[vn*3]+=ln[mt]),Ct>=0&&(H[vn*3+1]+=ln[Ct]),ce>=0&&(H[vn*3+2]+=ln[ce])}for(let vn=0;vn<t.numCameras;vn++){const ot=b[vn];for(let de=0;de<ot.length;de++){const Ee=ot[de],Lt=h[vn*Wn+Ee];Lt>=0&&(sn[vn*Wn+Ee]+=ln[Lt])}}let Fe=!1;if(Vn){for(let vn=0;vn<t.numCameras;vn++)if(!(b[vn].length===0||r.constantCamera?.[vn]||it[vn])&&sr(sn,vn,t.cameraModel[vn],t.cameraWidth[vn],t.cameraHeight[vn])){Fe=!0;break}}if(Fe){if(Tn/=wn,wn*=2,Tn<1e-32)break;continue}Xo(t,J,H,sn,K,$,En),n.queue.writeBuffer(_n,0,En),gn=n.createCommandEncoder(),hn=gn.beginComputePass(),hn.setPipeline(i.evalTrialCost.pipeline),hn.setBindGroup(0,Rt),hn.dispatchWorkgroups(_),hn.end(),gn.copyBufferToBuffer(lt,0,un,0,_*16),n.queue.submit([gn.finish()]),await Xe([{buf:un,bytes:_*16,dst:Rn}]);let ne=0,ye=!1;for(let vn=0;vn<_;vn++){if(Rn[vn*4+3]>.5){ye=!0;break}ne+=Rn[vn*4]}if(ye||!Number.isFinite(ne)){if(Tn/=wn,wn*=2,Tn<1e-32)break;continue}const se=Un.cost-ne,me=Gt>0?se/Gt:-1;if(me>.001){const vn=n.createCommandEncoder();vn.copyBufferToBuffer(Tt,0,re,0,c*16),n.queue.submit([vn.finish()]),await Xe([{buf:re,bytes:c*16,dst:Sn}]);let ot=!0;for(let st=0;st<c;st++){const bt=z[st*3]+Sn[st*4],ft=z[st*3+1]+Sn[st*4+1],mt=z[st*3+2]+Sn[st*4+2];if(!Number.isFinite(bt)||!Number.isFinite(ft)||!Number.isFinite(mt)){ot=!1;break}V[st*3]=bt,V[st*3+1]=ft,V[st*3+2]=mt}if(!ot)return null;ie+=1,O.set(J),q.set(H),G.set(sn),z.set(V);const de=Math.abs(se)<=r.functionTolerance*Math.max(1e-12,Un.cost);if(de||_t>=r.maxIterations){de&&(Se=!0);break}if(Un=await et(),!Un)return null;const Ee=2*me-1,Lt=Math.max(1/3,1-Ee*Ee*Ee);if(Tn=Math.min(Tn/Lt,1e16),wn=2,Un.maxGrad<=g){Se=!0;break}}else if(Tn/=wn,wn*=2,Tn<1e-32)break}const $t=new Float64Array(N);if(ie>0){for(let gn=0;gn<t.numImages;gn++){if(!a[gn])continue;const hn=gn*9,zn=gn*3;$t[zn]=q[zn]-(O[hn]*D+O[hn+1]*W+O[hn+2]*E),$t[zn+1]=q[zn+1]-(O[hn+3]*D+O[hn+4]*W+O[hn+5]*E),$t[zn+2]=q[zn+2]-(O[hn+6]*D+O[hn+7]*W+O[hn+8]*E)}t.rotation.set(O),t.translation.set($t),Vn&&(t.cameraParams.set(G),t.raysDirty=!0);for(let gn=0;gn<c;gn++){const hn=m[gn]*3;t.xyz[hn]=z[gn*3],t.xyz[hn+1]=z[gn*3+1],t.xyz[hn+2]=z[gn*3+2]}}const pe=Mo(t,l,O,$t,G,z);return{iterations:_t,initialCost:en,finalCost:pe.cost,numObservations:f,meanReprojErrorPx:pe.meanErr,converged:Se}}catch{return null}finally{for(const Y of tt)try{Y.destroy()}catch{}}}const Rr=.55,kr=.65,Co=4,_r=Co*Co,dr=new Float64Array(2);function Ma(n){return{cameraModel:n.cameraModel.slice(),cameraColmapModelId:n.cameraColmapModelId.slice(),cameraParams:n.cameraParams.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),xyz:n.xyz.slice()}}function Sr(n,t){n.cameraModel.set(t.cameraModel),n.cameraColmapModelId.set(t.cameraColmapModelId),n.cameraParams.set(t.cameraParams),n.rotation.set(t.rotation),n.translation.set(t.translation),n.xyz.set(t.xyz),n.raysDirty=!0}function Ca(n){const t=new Int32Array(n.numCameras),e=new Int32Array(n.numCameras),r=new Int32Array(n.numCameras);for(let u=0;u<n.numImages;u++)n.registered[u]&&(r[n.imageCamera[u]]+=1);let i=0;for(let u=0;u<n.numKeypoints;u++){const b=n.pointOf[u];if(b<0||!n.alive[b])continue;const h=n.imageOf[u];n.registered[h]&&(i+=1)}const g=n.numCameras,l=new Float64Array(g),m=new Float64Array(g),c=new Float64Array(g),f=new Float64Array(g);for(let u=0;u<g;u++){const[,,b,h]=xe(n.cameraParams,u,n.cameraModel[u]);l[u]=b,m[u]=h,c[u]=1/Math.max(1,n.cameraWidth[u]*.5),f[u]=1/Math.max(1,n.cameraHeight[u]*.5)}const o=Rr*Rr,a=kr*kr,s=new Int32Array(i),x=new Int32Array(i),y=new Int32Array(i),p=new Uint8Array(i),v=new Uint8Array(i);let d=0;for(let u=0;u<n.numKeypoints;u++){const b=n.pointOf[u];if(b<0||!n.alive[b])continue;const h=n.imageOf[u];if(!n.registered[h])continue;const w=n.imageCamera[h],A=(n.xy[u*2]-l[w])*c[w],P=(n.xy[u*2+1]-m[w])*f[w],S=A*A+P*P,I=S<o?1:0,R=S>=a?1:0;s[d]=u,x[d]=b,y[d]=w,p[d]=I,v[d]=R,t[w]+=1,e[w]+=R,d+=1}return{kps:s,pts:x,cams:y,isInner:p,isOuter:v,camObsCount:t,camOuterCount:e,camRegCount:r}}function Hr(n,t,e){const r=new Uint8Array(n.numCameras);for(const v of e)r[v]=1;const i=new Map,g=new Float64Array(n.numCameras),l=new Int32Array(n.numCameras),m=new Float64Array(n.numCameras),c=new Int32Array(n.numCameras),f=new Float64Array(n.numCameras),o=new Int32Array(n.numCameras);for(const v of e)i.set(v,[]);const a=n.rotation,s=n.translation,x=n.xyz,y=n.xy;for(let v=0;v<t.kps.length;v++){const d=t.cams[v];if(!r[d])continue;const u=t.kps[v],b=t.pts[v],h=n.imageOf[u],w=h*9,A=h*3,P=b*3,S=x[P],I=x[P+1],R=x[P+2],B=a[w]*S+a[w+1]*I+a[w+2]*R+s[A],F=a[w+3]*S+a[w+4]*I+a[w+5]*R+s[A+1],_=a[w+6]*S+a[w+7]*I+a[w+8]*R+s[A+2];if(!(_>Te)||!Ie(n.cameraParams,d,n.cameraModel[d],B,F,_,dr,0))continue;const j=dr[0]-y[u*2],M=dr[1]-y[u*2+1],k=j*j+M*M;if(!Number.isFinite(k))continue;const C=k>_r?_r:k;g[d]+=C,l[d]+=1,i.get(d).push(Math.sqrt(k)),t.isInner[v]&&(m[d]+=C,c[d]+=1),t.isOuter[v]&&(f[d]+=C,o[d]+=1)}const p=new Map;for(const v of e){const d=i.get(v),u=l[v],b=c[v],h=o[v];let w=1/0;d.length>0&&(d.sort((P,S)=>P-S),w=d[d.length>>1]);const A=g[v];p.set(v,{validObs:u,sse:A,rmsPx:u>0?Math.sqrt(A/u):1/0,medPx:w,innerValidObs:b,innerRmsPx:b>0?Math.sqrt(m[v]/b):1/0,outerValidObs:h,outerRmsPx:h>0?Math.sqrt(f[v]/h):1/0})}return p}function Fa(n,t,e){const r=[],i=n.rotation;for(let g=0;g<n.numImages;g++){if(!n.registered[g]||n.imageCamera[g]!==e)continue;const l=g*9;let m=0;for(let f=0;f<9;f++)m+=i[l+f]*t[l+f];const c=Math.max(-1,Math.min(1,.5*(m-1)));r.push(Math.acos(c)*180/Math.PI)}return r.length===0?0:(r.sort((g,l)=>g-l),r[r.length>>1])}function Ge(n){switch(n){case dn.SIMPLE_PINHOLE:return"SIMPLE_PINHOLE";case dn.PINHOLE:return"PINHOLE";case dn.SIMPLE_RADIAL:return"SIMPLE_RADIAL";case dn.RADIAL:return"RADIAL";case dn.OPENCV:return"OPENCV";case dn.FULL_OPENCV:return"FULL_OPENCV"}}function Ea(n){const t=n.numCameras,e=new Int32Array(t),r=new Int32Array(t),i=new Int32Array(t),g=new Int32Array(t),l=new Int32Array(t),m=new Int32Array(t),c=new Float64Array(t),f=new Float64Array(t),o=new Float64Array(t),a=new Float64Array(t),s=new Float64Array(t),x=new Float64Array(t),y=new Float64Array(t);for(let M=0;M<t;M++){const[,,k,C]=xe(n.cameraParams,M,n.cameraModel[M]);a[M]=k,s[M]=C,x[M]=1/Math.max(1,n.cameraWidth[M]*.5),y[M]=1/Math.max(1,n.cameraHeight[M]*.5)}for(let M=0;M<n.numImages;M++)n.registered[M]&&(e[n.imageCamera[M]]+=1);const p=n.rotation,v=n.translation,d=n.xyz,u=n.xy,b=n.alive,h=n.registered,w=n.pointOf,A=n.imageOf,P=n.imageCamera,S=n.cameraModel,I=n.cameraParams,R=Rr*Rr,B=kr*kr;for(let M=0;M<n.numKeypoints;M++){const k=w[M];if(k<0||!b[k])continue;const C=A[M];if(!h[C])continue;const L=P[C],T=u[M*2],U=u[M*2+1],O=(T-a[L])*x[L],N=(U-s[L])*y[L],G=O*O+N*N,z=G>=B;r[L]+=1,z&&(i[L]+=1);const D=C*9,W=C*3,E=k*3,q=d[E],K=d[E+1],$=d[E+2],an=p[D]*q+p[D+1]*K+p[D+2]*$+v[W],en=p[D+3]*q+p[D+4]*K+p[D+5]*$+v[W+1],J=p[D+6]*q+p[D+7]*K+p[D+8]*$+v[W+2];if(!(J>Te)||!Ie(I,L,S[L],an,en,J,dr,0))continue;const H=dr[0]-T,sn=dr[1]-U,V=H*H+sn*sn;if(!Number.isFinite(V))continue;const yn=V>_r?_r:V;c[L]+=yn,g[L]+=1,G<R?(f[L]+=yn,l[L]+=1):z&&(o[L]+=yn,m[L]+=1)}const F=new Float64Array(t),_=new Float64Array(t),j=new Float64Array(t);for(let M=0;M<t;M++)F[M]=g[M]>0?Math.sqrt(c[M]/g[M]):1/0,_[M]=l[M]>0?Math.sqrt(f[M]/l[M]):1/0,j[M]=m[M]>0?Math.sqrt(o[M]/m[M]):1/0;return{camRegCount:e,camObsCount:r,camOuterCount:i,validObs:g,rmsPx:F,innerValidObs:l,innerRmsPx:_,outerValidObs:m,outerRmsPx:j}}async function Oa(n,t,e,r={}){const i=r.maxModelKind??dn.OPENCV,g=r.minRegisteredImages??10,l=r.minObservations??500,m=r.allowPromoteFromPinhole??!1,c=r.maxTiers??2,f=r.minPreScreenOuterRmsPx??.2,o=r.minPreScreenOuterOverInner??1.25,a=r.forcePromoteUpTo,s=r.skipPreScreen??!1,x=r.onLog??(()=>{});let y=null;const p=[];let v=0;for(let d=0;d<c;d++){const u=[];let b=null;if(y===null){const _=Ea(n);for(let j=0;j<n.numCameras;j++){const M=n.cameraModel[j];if(!m&&(M===dn.SIMPLE_PINHOLE||M===dn.PINHOLE))continue;const k=wo(M,i);if(k===null||_.camRegCount[j]<g||_.camObsCount[j]<l)continue;const C=Math.max(60,Math.ceil(.1*_.camObsCount[j]));if(!(_.camOuterCount[j]<C)){if(!s&&!(a!==void 0&&M<a)){const L=_.innerRmsPx[j],T=_.outerRmsPx[j],U=_.innerValidObs[j]>=30&&L>1e-9;if(!(T>=f&&(!U||T>=L*o))){const N=U?(T/L).toFixed(3):"n/a";x(`Progressive camera pre-screen skip cam ${j}: ${Ge(M)} -> ${Ge(k)} (rms=${_.rmsPx[j].toFixed(3)}px, inner=${L.toFixed(3)}px, outer=${T.toFixed(3)}px, ratio=${N})`);continue}}u.push({camIdx:j,fromKind:M,toKind:k})}}if(u.length===0)break;y=Ca(n)}else{const _=[];for(let M=0;M<n.numCameras;M++){const k=n.cameraModel[M];if(!m&&(k===dn.SIMPLE_PINHOLE||k===dn.PINHOLE))continue;const C=wo(k,i);if(C===null||y.camRegCount[M]<g||y.camObsCount[M]<l)continue;const L=Math.max(60,Math.ceil(.1*y.camObsCount[M]));y.camOuterCount[M]<L||_.push({camIdx:M,fromKind:k,toKind:C})}if(_.length===0)break;const j=Hr(n,y,_.map(M=>M.camIdx));for(const M of _){if(!s&&!(a!==void 0&&M.fromKind<a)){const k=j.get(M.camIdx),C=k.innerValidObs>=30&&k.innerRmsPx>1e-9;if(!(k.outerRmsPx>=f&&(!C||k.outerRmsPx>=k.innerRmsPx*o))){const T=C?(k.outerRmsPx/k.innerRmsPx).toFixed(3):"n/a";x(`Progressive camera pre-screen skip cam ${M.camIdx}: ${Ge(M.fromKind)} -> ${Ge(M.toKind)} (rms=${k.rmsPx.toFixed(3)}px, inner=${k.innerRmsPx.toFixed(3)}px, outer=${k.outerRmsPx.toFixed(3)}px, ratio=${T})`);continue}}u.push(M)}if(u.length===0)break;b=j}const h=y,w=b??Hr(n,h,u.map(_=>_.camIdx));v+=1;const A=new Float64Array(n.numCameras);for(const _ of u)A[_.camIdx]=xe(n.cameraParams,_.camIdx,_.fromKind)[0];const P=Ma(n);for(const _ of u)vo(n.cameraParams,_.camIdx,_.fromKind,_.toKind),n.cameraModel[_.camIdx]=_.toKind;n.raysDirty=!0;const S={refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,maxIterations:20,functionTolerance:1e-6,gradientTolerance:1e-5},R=await t(e,S)!==null,B=(_,j)=>{if(!j){for(const C of _){const L=w.get(C.camIdx);x(`Progressive camera reject cam ${C.camIdx}: ${Ge(C.fromKind)} -> ${Ge(C.toKind)} (baseRms=${L.rmsPx.toFixed(3)}, baseOuter=${L.outerRmsPx.toFixed(3)}, reason=ba-failed)`)}return[]}const M=Hr(n,h,_.map(C=>C.camIdx)),k=[];for(const C of _){const L=C.camIdx,T=n.cameraWidth[L],U=n.cameraHeight[L],O=w.get(L),N=M.get(L),G=Fa(n,P.rotation,L),z=2*N.validObs,D=Or[C.toKind].numParams-Or[C.fromKind].numParams,W=z>0?z*Math.log(Math.max(N.sse,1e-12)/Math.max(O.sse,1e-12))+D*Math.log(Math.max(2,z)):1/0,E=J=>{x(`Progressive camera reject cam ${L}: ${Ge(C.fromKind)} -> ${Ge(C.toKind)} (rms ${O.rmsPx.toFixed(3)} -> ${N.rmsPx.toFixed(3)}px, outer ${O.outerRmsPx.toFixed(3)} -> ${N.outerRmsPx.toFixed(3)}px, dBIC=${Number.isFinite(W)?W.toFixed(1):"inf"}, poseShift=${Number.isFinite(G)?G.toFixed(3):"inf"}°, reason=${J})`)};if(sr(n.cameraParams,L,C.toKind,T,U,.25,5,.65)){E("bogus-params");continue}if(!sa(n.cameraParams,L,C.toKind,T,U)){E("non-monotonic-distortion");continue}if(O.validObs===0||N.validObs<O.validObs*.995){E("obs-retention");continue}const q=A[L],[K]=xe(n.cameraParams,L,C.toKind);if(!(q>0)||!Number.isFinite(K)||Math.abs(K-q)/q>.15){E("focal-drift");continue}if(!Number.isFinite(G)||G>1.5){E("pose-shift");continue}if(N.medPx>O.medPx*1.01){E("median-regression");continue}if(!(W<-20)){E("bic");continue}const $=C.toKind===dn.OPENCV?.05:.04,an=N.rmsPx<=O.rmsPx*(1-$),en=O.outerValidObs>0&&N.outerValidObs>=O.outerValidObs*.99&&N.outerRmsPx<=O.outerRmsPx*(1-.07)&&N.rmsPx<=O.rmsPx*(1-.025);if(!an&&!en){E("rms-drop");continue}k.push({camIdx:L,fromKind:C.fromKind,toKind:C.toKind,baseRmsPx:O.rmsPx,afterRmsPx:N.rmsPx,baseOuterRmsPx:O.outerRmsPx,afterOuterRmsPx:N.outerRmsPx,deltaBic:W,medianPoseShiftDeg:G})}return k};let F=B(u,R);if(F.length===0){Sr(n,P);break}if(F.length<u.length){Sr(n,P);const _=new Set(F.map(k=>k.camIdx)),j=u.filter(k=>_.has(k.camIdx));for(const k of j)vo(n.cameraParams,k.camIdx,k.fromKind,k.toKind),n.cameraModel[k.camIdx]=k.toKind;n.raysDirty=!0;const M=await t(e,S);if(F=B(j,M!==null),F.length===0){Sr(n,P);break}if(F.length<j.length){Sr(n,P);break}}for(const _ of F)n.cameraColmapModelId[_.camIdx]=Go(_.toKind),p.push(_),x(`Progressive camera upgrade cam ${_.camIdx}: ${Ge(_.fromKind)} -> ${Ge(_.toKind)} (rms ${_.baseRmsPx.toFixed(3)} -> ${_.afterRmsPx.toFixed(3)}px, outer ${_.baseOuterRmsPx.toFixed(3)} -> ${_.afterOuterRmsPx.toFixed(3)}px, dBIC=${_.deltaBic.toFixed(1)}, poseShift=${_.medianPoseShiftDeg.toFixed(3)}°)`);n.raysDirty=!0}return{promotions:p,tiersTried:v}}let jr=null,Fo=!1;async function Ra(){if(jr)return!0;if(Fo)return!1;Fo=!0;try{const n=await import("./reconstruction-BfkeuJG-.js");return typeof n.default=="function"&&await n.default(),jr=n,!0}catch{return!1}}function ka(n,t,e,r,i,g,l,m=100){const c=n.imageCamera[t],f=n.cameraModel[c],o=lo(f,g,!1,l),a=6+o.length,s=n.rotation.slice(t*9,t*9+9),x=n.translation.slice(t*3,t*3+3),y=n.cameraParams.slice(c*Wn,(c+1)*Wn),p=new Float64Array(9),v=new Float64Array(3),d=new Float64Array(Wn),u=new Float64Array(Wn),b=new Float64Array(2),h=new Float64Array(6),w=new Float64Array(2*Wn),A=new Float64Array(a),P=new Float64Array(a),S=new Float64Array(a*a),I=new Float64Array(a*a),R=new Float64Array(a),B=new Float64Array(a),F=new Float64Array(a),_=new Uint8Array(i),j=(C,L,T,U)=>{let O=0,N=0,G=0;U&&(S.fill(0),R.fill(0),_.fill(0));for(let z=0;z<i;z++){const D=e[z*3],W=e[z*3+1],E=e[z*3+2],q=C[0]*D+C[1]*W+C[2]*E,K=C[3]*D+C[4]*W+C[5]*E,$=C[6]*D+C[7]*W+C[8]*E,an=q+L[0],en=K+L[1],J=$+L[2];if(!U&&!_[z])continue;if(!(J>Te)){if(!U)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(U?zo(T,0,f,an,en,J,b,h,w):Ie(T,0,f,an,en,J,b,0))){if(!U)return{cost:1/0,meanErr:1/0,valid:0};continue}U&&(_[z]=1);const sn=b[0]-r[z*2],V=b[1]-r[z*2+1],yn=sn*sn+V*V;if(O+=Math.log1p(yn),N+=Math.sqrt(yn),G+=1,!U)continue;const nn=1/Math.sqrt(1+yn),In=sn*nn,En=V*nn,qn=h[0],tt=h[1],tn=h[2],Y=h[3],pn=h[4],An=h[5];A[0]=(-tt*$+tn*K)*nn,A[1]=(qn*$-tn*q)*nn,A[2]=(-qn*K+tt*q)*nn,A[3]=qn*nn,A[4]=tt*nn,A[5]=tn*nn,P[0]=(-pn*$+An*K)*nn,P[1]=(Y*$-An*q)*nn,P[2]=(-Y*K+pn*q)*nn,P[3]=Y*nn,P[4]=pn*nn,P[5]=An*nn;for(let _n=0;_n<o.length;_n++){const Dn=o[_n];A[6+_n]=w[Dn]*nn,P[6+_n]=w[Wn+Dn]*nn}for(let _n=0;_n<a;_n++){R[_n]+=A[_n]*In+P[_n]*En;for(let Dn=_n;Dn<a;Dn++){const ht=A[_n]*A[Dn]+P[_n]*P[Dn];S[_n*a+Dn]+=ht,_n!==Dn&&(S[Dn*a+_n]+=ht)}}}return{cost:O,meanErr:G>0?N/G:1/0,valid:G}};let M=1e-4,k=j(s,x,y,!0);if(k.valid<4)return{ok:!1,meanErrPx:1/0};for(let C=0;C<m;C++){I.set(S);for(let T=0;T<a;T++){const U=Math.max(S[T*a+T],1e-12);I[T*a+T]+=M*U,B[T]=-R[T]}if(!qo(I,B,F,a)){if(M*=10,M>1e8)break;continue}fo(F[0],F[1],F[2],s,0,p,0),v[0]=x[0]+F[3],v[1]=x[1]+F[4],v[2]=x[2]+F[5],d.set(y);for(let T=0;T<o.length;T++)d[o[T]]+=F[6+T];const L=j(p,v,d,!1);if(L.valid>=4&&L.valid>=k.valid&&L.cost<k.cost){const T=k.cost-L.cost<=1e-10*Math.max(1e-12,k.cost);if(s.set(p),x.set(v),y.set(d),T||C+1>=m){k=L;break}k=j(s,x,y,!0),M=Math.max(M/10,1e-12)}else if(M*=10,M>1e8)break}for(let C=0;C<9;C++)if(!Number.isFinite(s[C]))return{ok:!1,meanErrPx:1/0};for(let C=0;C<3;C++)if(!Number.isFinite(x[C]))return{ok:!1,meanErrPx:1/0};for(let C=0;C<Wn;C++)if(!Number.isFinite(y[C]))return{ok:!1,meanErrPx:1/0};return u.set(y),n.rotation.set(s,t*9),n.translation.set(x,t*3),o.length>0&&(n.cameraParams.set(u,c*Wn),n.raysDirty=!0),{ok:!0,meanErrPx:k.meanErr}}function _a(n,t,e,r,i,g,l=12,m=500,c=0){if(e<6)return null;const[f,o,a,s]=xe(r,i,g),x=f>1e-9?1/f:1,y=o>1e-9?1/o:1,p=l*l,v=new Float64Array(2),d=new Uint8Array(e),u=(E,q)=>{let K=0;for(let $=0;$<e;$++){const an=n[$*3],en=n[$*3+1],J=n[$*3+2],H=E[0]*an+E[1]*en+E[2]*J+q[0],sn=E[3]*an+E[4]*en+E[5]*J+q[1],V=E[6]*an+E[7]*en+E[8]*J+q[2];if(!(V>Te)){d[$]=0;continue}if(!Ie(r,i,g,H,sn,V,v,0)){d[$]=0;continue}const yn=v[0]-t[$*2],nn=v[1]-t[$*2+1];yn*yn+nn*nn<=p?(d[$]=1,K+=1):d[$]=0}return K},b=new Float64Array(2),h=[],w=new Int32Array(e).fill(-1),A=new Float64Array(e*2);for(let E=0;E<e;E++){const q=(t[E*2]-a)*x,K=(t[E*2+1]-s)*y;if(qr(r,i,g,q,K,b,0)){const $=h.length;w[E]=$,h.push(E),A[$*2]=b[0],A[$*2+1]=b[1]}}const P=h.length;if(P<6)return null;if(jr?.solve_pnp){let E=0,q=0,K=0;for(let J=0;J<P;J++){const H=h[J]*3;E+=n[H],q+=n[H+1],K+=n[H+2]}E/=P,q/=P,K/=P;const $=new Float32Array(P*3),an=new Float32Array(P*2);for(let J=0;J<P;J++){const H=h[J];$[J*3]=n[H*3]-E,$[J*3+1]=n[H*3+1]-q,$[J*3+2]=n[H*3+2]-K,an[J*2]=f*A[J*2]+a,an[J*2+1]=o*A[J*2+1]+s}const en=jr.solve_pnp($,an,f,o,a,s,l,m,c>>>0);if(en&&en.length>=12+P){const J=new Float64Array(9);for(let V=0;V<9;V++)J[V]=en[V];const H=new Float64Array([en[9]-(J[0]*E+J[1]*q+J[2]*K),en[10]-(J[3]*E+J[4]*q+J[5]*K),en[11]-(J[6]*E+J[7]*q+J[8]*K)]),sn=u(J,H);if(sn>=6)return{R:J,t:H,inliers:d.slice(),inlierCount:sn}}}const S=new Float64Array(144),I=new Float64Array(144),R=new Float64Array(144),B=new Float64Array(12),F=new Float64Array(12),_=new Float64Array(9),j=new Float64Array(9),M=new Float64Array(3),k=E=>{const q=E.length;if(q<6)return!1;let K=0,$=0,an=0;for(let Y=0;Y<q;Y++){const pn=E[Y]*3;K+=n[pn],$+=n[pn+1],an+=n[pn+2]}K/=q,$/=q,an/=q;let en=0;for(let Y=0;Y<q;Y++){const pn=E[Y]*3;en+=Math.hypot(n[pn]-K,n[pn+1]-$,n[pn+2]-an)}const J=en>1e-12?Math.sqrt(3)*q/en:1;S.fill(0);for(let Y=0;Y<q;Y++){const pn=E[Y],An=w[pn];if(An<0)continue;const _n=(n[pn*3]-K)*J,Dn=(n[pn*3+1]-$)*J,ht=(n[pn*3+2]-an)*J,ut=A[An*2],pt=A[An*2+1];F[0]=_n,F[1]=Dn,F[2]=ht,F[3]=1,F[4]=0,F[5]=0,F[6]=0,F[7]=0,F[8]=-ut*_n,F[9]=-ut*Dn,F[10]=-ut*ht,F[11]=-ut;for(let lt=0;lt<12;lt++){const zt=F[lt];for(let wt=lt;wt<12;wt++)S[lt*12+wt]+=zt*F[wt]}F[0]=0,F[1]=0,F[2]=0,F[3]=0,F[4]=_n,F[5]=Dn,F[6]=ht,F[7]=1,F[8]=-pt*_n,F[9]=-pt*Dn,F[10]=-pt*ht,F[11]=-pt;for(let lt=0;lt<12;lt++){const zt=F[lt];for(let wt=lt;wt<12;wt++)S[lt*12+wt]+=zt*F[wt]}}for(let Y=0;Y<12;Y++)for(let pn=Y+1;pn<12;pn++)S[pn*12+Y]=S[Y*12+pn];const H=ya(S,12,I,R,B);if(!H)return!1;_[0]=H[0],_[1]=H[1],_[2]=H[2],_[3]=H[4],_[4]=H[5],_[5]=H[6],_[6]=H[8],_[7]=H[9],_[8]=H[10];let sn=H[3],V=H[7],yn=H[11];if(yn<0){for(let Y=0;Y<9;Y++)_[Y]=-_[Y];sn=-sn,V=-V,yn=-yn}const nn=Math.hypot(_[0],_[1],_[2],_[3],_[4],_[5],_[6],_[7],_[8])/Math.sqrt(3);if(!(nn>1e-12)||!Number.isFinite(nn))return!1;for(let Y=0;Y<9;Y++)j[Y]=_[Y]/nn;let In=sn/nn,En=V/nn,qn=yn/nn;if(j[0]*(j[4]*j[8]-j[5]*j[7])-j[1]*(j[3]*j[8]-j[5]*j[6])+j[2]*(j[3]*j[7]-j[4]*j[6])<0){for(let Y=0;Y<9;Y++)j[Y]=-j[Y];In=-In,En=-En,qn=-qn}if(!pa(j))return!1;M[0]=In/J-(j[0]*K+j[1]*$+j[2]*an),M[1]=En/J-(j[3]*K+j[4]*$+j[5]*an),M[2]=qn/J-(j[6]*K+j[7]*$+j[8]*an);let tn=0;for(let Y=0;Y<q;Y++){const pn=E[Y]*3;j[6]*n[pn]+j[7]*n[pn+1]+j[8]*n[pn+2]+M[2]>Te&&(tn+=1)}return!(tn<q*.5)},C=new Float64Array(9),L=new Float64Array(3);let T=!1;const U=new Uint8Array(e);let O=0,N=(c^2654435769)>>>0||12345;const G=E=>(N^=N<<13,N^=N>>>17,N^=N<<5,(N>>>0)%E),z=Math.max(0,m),D=[];if(k(h)){const E=u(j,M);E>O&&(O=E,T=!0,C.set(j),L.set(M),U.set(d))}for(let E=0;E<z&&O<e*.9;E++){for(D.length=0;D.length<6;){const K=h[G(P)];D.includes(K)||D.push(K)}if(!k(D))continue;const q=u(j,M);q>O&&(O=q,T=!0,C.set(j),L.set(M),U.set(d))}if(!T||O<6)return null;const W=[];for(let E=0;E<e;E++)U[E]&&w[E]>=0&&W.push(E);if(k(W)){const E=u(j,M);E>=O&&(O=E,C.set(j),L.set(M),U.set(d))}return{R:C,t:L,inliers:U,inlierCount:O}}const ja=900,La=2e6;function Ua(n,t){const e=new Uint32Array(n.pointCount);for(let i=0;i<n.numKeypoints;i++){const g=n.pointOf[i];if(g<0||!n.alive[g])continue;const l=n.imageOf[i];n.registered[l]&&(t&&!t[l]||(e[g]+=1))}let r=0;for(let i=0;i<n.pointCount;i++){const g=e[i];g>=2&&(r+=g*(g+1)*.5)}return r}function Da(n,t,e){const{obsKp:r,ptPtr:i}=e.existingCsr??Vo(n),g=e.existingCsr!==void 0,l=e.maxObsPerPoint!==void 0&&e.maxObsPerPoint>=4?Math.floor(e.maxObsPerPoint):0;let m=null;if(l>0){m=new Uint32Array(n.numImages);for(let k=0;k<n.pointCount;k++){if(!n.alive[k])continue;const C=i[k],L=i[k+1];for(let T=C;T<L;T++){const U=r[T];if(g&&n.pointOf[U]!==k)continue;const O=n.imageOf[U];n.registered[O]&&(e.includeImages&&!e.includeImages[O]||(m[O]+=1))}}}const c=[],f=[],o=[],a=[0],s=[];let x=new Uint8Array(0);for(let k=0;k<n.pointCount;k++){if(!n.alive[k])continue;const C=i[k],L=i[k+1];s.length=0;let T=!0,U=-1;for(let N=C;N<L;N++){const G=r[N];if(g&&n.pointOf[G]!==k)continue;const z=n.imageOf[G];n.registered[z]&&(e.includeImages&&!e.includeImages[z]||(z<U&&(T=!1),U=z,s.push(G)))}if(s.length<2)continue;T||s.sort((N,G)=>n.imageOf[N]-n.imageOf[G]);const O=c.length;if(c.push(k),l>0&&m&&s.length>l){const N=s.length;x.length<N?x=new Uint8Array(N):x.fill(0,0,N),x[0]=1,x[N-1]=1;for(let G=1;G<l-1;G++)x[Math.round(G*(N-1)/(l-1))]=1;for(let G=0;G<N;G++){const z=s[G];(x[G]||m[n.imageOf[z]]<24)&&(f.push(z),o.push(O))}}else for(let N=0;N<s.length;N++)f.push(s[N]),o.push(O);a.push(f.length)}const y=c.length,p=f.length,v=Int32Array.from(f),d=Int32Array.from(o),u=Int32Array.from(a),b=new Int32Array(p),h=new Int32Array(p),w=new Uint8Array(n.numImages),A=new Uint8Array(n.numCameras);for(let k=0;k<p;k++){const C=n.imageOf[v[k]];b[k]=C;const L=n.imageCamera[C];h[k]=L,w[C]=1,A[L]=1}const P=new Uint8Array(n.numImages*6);for(let k=0;k<n.numImages;k++)if(!w[k]||t.constantPose[k])for(let C=0;C<6;C++)P[k*6+C]=1;for(const k of t.fixedTranslation)k.image>=0&&k.image<n.numImages&&(P[k.image*6+3+k.axis]=1);let S=0;const I=new Int32Array(n.numImages*6).fill(-1),R=new Int32Array(n.numImages).fill(-1),B=new Int32Array(n.numImages);for(let k=0;k<n.numImages;k++){let C=0;for(let L=0;L<6;L++)P[k*6+L]||(C===0&&(R[k]=S),I[k*6+L]=S++,C+=1);B[k]=C}const F=S,_=new Array(n.numCameras),j=new Int32Array(n.numCameras*Wn).fill(-1);for(let k=0;k<n.numCameras;k++){if(!A[k]||e.constantCamera?.[k]){_[k]=[];continue}const C=lo(n.cameraModel[k],e.refineFocalLength,e.refinePrincipalPoint,e.refineExtraParams);_[k]=C;for(let L=0;L<C.length;L++)j[k*Wn+C[L]]=S++}const M=new Int32Array(p+1);for(let k=0;k<p;k++)M[k+1]=M[k]+B[b[k]]+_[h[k]].length;return{activePts:c,numPts:y,numObs:p,numPoseY:F,numY:S,obsKp:v,obsPt:d,obsImg:b,obsCam:h,activePtPtr:u,usedImg:w,poseParamIdx:I,imgPoseStart:R,imgPoseLen:B,camFreeCols:_,camParamIdx:j,obsPtr:M}}function Eo(n,t,e){const r=e.gradientTolerance??1e-4,i=Da(n,t,e),{activePts:g,numPts:l,numObs:m,numPoseY:c,numY:f,obsKp:o,obsPt:a,obsImg:s,obsCam:x,activePtPtr:y,usedImg:p,poseParamIdx:v,imgPoseStart:d,imgPoseLen:u,camFreeCols:b,camParamIdx:h,obsPtr:w}=i;if(l===0||m===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const A=new Float64Array(n.rotation),P=new Float64Array(n.translation),S=new Float64Array(n.cameraParams),I=new Float64Array(l*3);for(let X=0;X<l;X++){const rn=g[X]*3;I[X*3]=n.xyz[rn],I[X*3+1]=n.xyz[rn+1],I[X*3+2]=n.xyz[rn+2]}const R=new Float64Array(n.rotation.length),B=new Float64Array(n.translation.length),F=new Float64Array(n.cameraParams.length),_=new Float64Array(l*3),j=w[m],M=new Int32Array(m),k=new Uint8Array(m),C=new Int32Array(j),L=new Float64Array(m*2),T=new Float64Array(j),U=new Float64Array(j),O=new Float64Array(m*6);let N=0;for(let X=0;X<l;X++){const rn=y[X+1]-y[X];N+=rn*(rn+1)*.5}const G=f<=ja&&N<=La,z=G?new Float64Array(j*3):new Float64Array(0),D=G?new Float64Array(f*f):new Float64Array(0),W=G?new Int32Array(0):new Int32Array(n.numImages),E=G?new Uint8Array(0):new Uint8Array(n.numImages);let q=0;const K=G?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),$=G?new Int32Array(0):new Int32Array(n.numCameras),an=G?new Uint8Array(0):new Uint8Array(n.numCameras);let en=0;if(!G){for(let X=0;X<n.numImages;X++){W[X]=q;const rn=u[X];q+=rn*rn}for(let X=0;X<n.numCameras;X++){$[X]=en;const rn=b[X];rn.length>0&&(K[X]=h[X*Wn+rn[0]],en+=rn.length*rn.length)}}const J=G?new Float64Array(0):new Float64Array(q),H=G?new Float64Array(0):new Float64Array(q),sn=G?new Float64Array(0):new Float64Array(n.numImages*6),V=G?new Float64Array(0):new Float64Array(en),yn=G?new Float64Array(0):new Float64Array(en),nn=G?new Float64Array(0):new Float64Array(n.numCameras*Wn),In=new Float64Array(f),En=new Float64Array(l*3),qn=new Float64Array(f),tt=new Float64Array(l*3),tn=new Float64Array(l*9),Y=new Float64Array(l*9),pn=new Float64Array(2),An=new Float64Array(6),_n=new Float64Array(2*Wn),Dn=new Float64Array(12),ht=(X,rn,xn,Cn)=>{let Fn=0,Pn=0;for(let Rn=0;Rn<m;Rn++){const Xn=o[Rn],Sn=s[Rn],Kn=x[Rn],Z=a[Rn],cn=n.cameraModel[Kn],mn=Sn*9,Mn=Sn*3,ln=Z*3,Yn=Cn[ln],bn=Cn[ln+1],Bn=Cn[ln+2],jn=X[mn]*Yn+X[mn+1]*bn+X[mn+2]*Bn+rn[Mn],Nn=X[mn+3]*Yn+X[mn+4]*bn+X[mn+5]*Bn+rn[Mn+1],Qn=X[mn+6]*Yn+X[mn+7]*bn+X[mn+8]*Bn+rn[Mn+2];if(!(Qn>Te)||!Ie(xn,Kn,cn,jn,Nn,Qn,pn,0))continue;const fn=pn[0]-n.xy[Xn*2],kn=pn[1]-n.xy[Xn*2+1];Fn+=Math.hypot(fn,kn),Pn+=1}return Pn>0?Fn/Pn:0},ut=(X,rn,xn,Cn,Fn)=>{let Pn=0,Rn=0,Xn=0;Fn&&(In.fill(0),En.fill(0),qn.fill(0),tt.fill(0),tn.fill(0),k.fill(0),G?D.fill(0):(J.fill(0),V.fill(0)));for(let Sn=0;Sn<m;Sn++){if(!Fn&&!k[Sn])continue;const Kn=o[Sn],Z=s[Sn],cn=x[Sn],mn=a[Sn],Mn=n.cameraModel[cn],ln=Z*9,Yn=Z*3,bn=mn*3,Bn=Cn[bn],jn=Cn[bn+1],Nn=Cn[bn+2],Qn=X[ln]*Bn+X[ln+1]*jn+X[ln+2]*Nn,fn=X[ln+3]*Bn+X[ln+4]*jn+X[ln+5]*Nn,kn=X[ln+6]*Bn+X[ln+7]*jn+X[ln+8]*Nn,at=Qn+rn[Yn],et=fn+rn[Yn+1],$n=kn+rn[Yn+2];if(!($n>Te)){if(!Fn)return{cost:1/0,meanErr:1/0};M[Sn]=0,L[Sn*2]=0,L[Sn*2+1]=0,O.fill(0,Sn*6,Sn*6+6);continue}if(!(Fn?zo(xn,cn,Mn,at,et,$n,pn,An,_n):Ie(xn,cn,Mn,at,et,$n,pn,0))){if(!Fn)return{cost:1/0,meanErr:1/0};M[Sn]=0,L[Sn*2]=0,L[Sn*2+1]=0,O.fill(0,Sn*6,Sn*6+6);continue}const Vn=pn[0]-n.xy[Kn*2],it=pn[1]-n.xy[Kn*2+1],Un=Vn*Vn+it*it,Tn=Math.sqrt(1+Un);if(Pn+=Un/(Tn+1),Xn+=1,!Fn)continue;Rn+=Math.sqrt(Un),k[Sn]=1;const wn=1/Math.sqrt(Tn),dt=Vn*wn,_t=it*wn;L[Sn*2]=dt,L[Sn*2+1]=_t;const ie=An[0],Se=An[1],$t=An[2],pe=An[3],gn=An[4],hn=An[5],zn=(ie*X[ln]+Se*X[ln+3]+$t*X[ln+6])*wn,yt=(ie*X[ln+1]+Se*X[ln+4]+$t*X[ln+7])*wn,rt=(ie*X[ln+2]+Se*X[ln+5]+$t*X[ln+8])*wn,jt=(pe*X[ln]+gn*X[ln+3]+hn*X[ln+6])*wn,Jn=(pe*X[ln+1]+gn*X[ln+4]+hn*X[ln+7])*wn,xt=(pe*X[ln+2]+gn*X[ln+5]+hn*X[ln+8])*wn,Zn=Sn*6;O[Zn]=zn,O[Zn+1]=yt,O[Zn+2]=rt,O[Zn+3]=jt,O[Zn+4]=Jn,O[Zn+5]=xt,En[bn]+=zn*dt+jt*_t,En[bn+1]+=yt*dt+Jn*_t,En[bn+2]+=rt*dt+xt*_t;const Gn=mn*9,Gt=zn*zn+jt*jt,Fe=zn*yt+jt*Jn,ne=zn*rt+jt*xt,ye=yt*yt+Jn*Jn,se=yt*rt+Jn*xt,me=rt*rt+xt*xt;tn[Gn]+=Gt,tn[Gn+1]+=Fe,tn[Gn+2]+=ne,tn[Gn+3]+=Fe,tn[Gn+4]+=ye,tn[Gn+5]+=se,tn[Gn+6]+=ne,tn[Gn+7]+=se,tn[Gn+8]+=me,tt[bn]+=Gt,tt[bn+1]+=ye,tt[bn+2]+=me,Dn[0]=-Se*kn+$t*fn,Dn[1]=ie*kn-$t*Qn,Dn[2]=-ie*fn+Se*Qn,Dn[3]=ie,Dn[4]=Se,Dn[5]=$t,Dn[6]=-gn*kn+hn*fn,Dn[7]=pe*kn-hn*Qn,Dn[8]=-pe*fn+gn*Qn,Dn[9]=pe,Dn[10]=gn,Dn[11]=hn;let vn=0;const ot=w[Sn],de=ot*3;for(let Lt=0;Lt<6;Lt++){const st=v[Z*6+Lt];if(st<0)continue;const bt=Dn[Lt]*wn,ft=Dn[6+Lt]*wn,mt=ot+vn;C[mt]=st,T[mt]=bt,U[mt]=ft,In[st]+=bt*dt+ft*_t,qn[st]+=bt*bt+ft*ft,G&&(z[de+vn*3]=bt*zn+ft*jt,z[de+vn*3+1]=bt*yt+ft*Jn,z[de+vn*3+2]=bt*rt+ft*xt),vn+=1}const Ee=b[cn];for(let Lt=0;Lt<Ee.length;Lt++){const st=Ee[Lt],bt=h[cn*Wn+st];if(bt<0)continue;const ft=_n[st]*wn,mt=_n[Wn+st]*wn,Ct=ot+vn;C[Ct]=bt,T[Ct]=ft,U[Ct]=mt,In[bt]+=ft*dt+mt*_t,qn[bt]+=ft*ft+mt*mt,G&&(z[de+vn*3]=ft*zn+mt*jt,z[de+vn*3+1]=ft*yt+mt*Jn,z[de+vn*3+2]=ft*rt+mt*xt),vn+=1}if(M[Sn]=vn,G&&vn>0)if(u[Z]===6){const st=d[Z],bt=T[ot],ft=U[ot],mt=T[ot+1],Ct=U[ot+1],ce=T[ot+2],be=U[ot+2],ge=T[ot+3],De=U[ot+3],We=T[ot+4],Ke=U[ot+4],He=T[ot+5],$e=U[ot+5];let Ft=st*f+st;D[Ft]+=bt*bt+ft*ft,Ft+=f,D[Ft]+=mt*bt+Ct*ft,D[Ft+1]+=mt*mt+Ct*Ct,Ft+=f,D[Ft]+=ce*bt+be*ft,D[Ft+1]+=ce*mt+be*Ct,D[Ft+2]+=ce*ce+be*be,Ft+=f,D[Ft]+=ge*bt+De*ft,D[Ft+1]+=ge*mt+De*Ct,D[Ft+2]+=ge*ce+De*be,D[Ft+3]+=ge*ge+De*De,Ft+=f,D[Ft]+=We*bt+Ke*ft,D[Ft+1]+=We*mt+Ke*Ct,D[Ft+2]+=We*ce+Ke*be,D[Ft+3]+=We*ge+Ke*De,D[Ft+4]+=We*We+Ke*Ke,Ft+=f,D[Ft]+=He*bt+$e*ft,D[Ft+1]+=He*mt+$e*Ct,D[Ft+2]+=He*ce+$e*be,D[Ft+3]+=He*ge+$e*De,D[Ft+4]+=He*We+$e*Ke,D[Ft+5]+=He*He+$e*$e;for(let fr=6;fr<vn;fr++){const rr=C[ot+fr]*f,or=T[ot+fr],ar=U[ot+fr];D[rr+st]+=or*bt+ar*ft,D[rr+st+1]+=or*mt+ar*Ct,D[rr+st+2]+=or*ce+ar*be,D[rr+st+3]+=or*ge+ar*De,D[rr+st+4]+=or*We+ar*Ke,D[rr+st+5]+=or*He+ar*$e;for(let yr=6;yr<=fr;yr++)D[rr+C[ot+yr]]+=or*T[ot+yr]+ar*U[ot+yr]}}else for(let st=0;st<vn;st++){const bt=C[ot+st],ft=T[ot+st],mt=U[ot+st];for(let Ct=st;Ct<vn;Ct++){const ce=C[ot+Ct];D[ce*f+bt]+=ft*T[ot+Ct]+mt*U[ot+Ct]}}else if(!G&&vn>0){const Lt=u[Z];if(Lt>0){const bt=W[Z];for(let ft=0;ft<Lt;ft++){const mt=ot+ft,Ct=T[mt],ce=U[mt];for(let be=ft;be<Lt;be++){const ge=ot+be;J[bt+be*Lt+ft]+=Ct*T[ge]+ce*U[ge]}}}const st=Ee.length;if(st>0){const bt=$[cn],ft=ot+Lt;for(let mt=0;mt<st;mt++){const Ct=ft+mt,ce=T[Ct],be=U[Ct];for(let ge=mt;ge<st;ge++){const De=ft+ge;V[bt+ge*st+mt]+=ce*T[De]+be*U[De]}}}}}return{cost:Pn,meanErr:Xn>0?Rn/Xn:0}};let pt=ut(A,P,S,I,!0);const lt=pt.cost,zt=()=>{let X=0;for(let rn=0;rn<f;rn++){const xn=Math.abs(In[rn]);xn>X&&(X=xn)}for(let rn=0;rn<l*3;rn++){const xn=Math.abs(En[rn]);xn>X&&(X=xn)}return X};if(zt()<=r)return{iterations:0,initialCost:lt,finalCost:pt.cost,numObservations:m,meanReprojErrorPx:pt.meanErr,converged:!0};const wt=new Float64Array(f),qt=new Float64Array(l*3),It=new Float64Array(f),Bt=new Float64Array(f),Wt=new Float64Array(l*3),Ut=new Float64Array(l*3),gt=G?new Float64Array(f*f):new Float64Array(0),Be=G?new Float64Array(f):new Float64Array(0);let St=G?new Float64Array(216):new Float64Array(0);const Me=G?new Int32Array(f):new Int32Array(0),Le=G?new Int32Array(f):new Int32Array(0);let Tt=G?new Int32Array(Math.min(f,128)):new Int32Array(0),un=G?new Float64Array(216):new Float64Array(0),le=G?new Int32Array(32):new Int32Array(0),Oe=G?new Int32Array(32):new Int32Array(0),Re=G?new Int32Array(32):new Int32Array(0),Ne=0;const Dt=G?new Float64Array(0):new Float64Array(f),fe=G?new Float64Array(0):new Float64Array(f),re=G?new Float64Array(0):new Float64Array(f),we=G?new Float64Array(0):new Float64Array(f),oe=G?new Float64Array(0):new Float64Array(f);let ve=G?new Float64Array(0):new Float64Array(32),Kt=G?new Float64Array(0):new Float64Array(32);const Nt=G?new Float64Array(0):new Float64Array(18),Zt=G?new Float64Array(0):new Float64Array(18),qe=G?new Int32Array(0):new Int32Array(n.numCameras),Ye=G?new Int32Array(0):new Int32Array(n.numCameras),Mt=G?new Float64Array(0):new Float64Array(n.numCameras*Wn*3),vt=G?new Float64Array(0):new Float64Array(Wn*3);let ke=0;const kt=(X,rn)=>{rn.fill(0);for(let xn=0;xn<l;xn++){const Cn=y[xn],Fn=y[xn+1],Pn=Fn-Cn;if(Pn>ve.length){let Mn=ve.length;for(;Mn<Pn;)Mn*=2;ve=new Float64Array(Mn),Kt=new Float64Array(Mn)}let Rn=0,Xn=0,Sn=0;for(let Mn=Cn;Mn<Fn;Mn++){const ln=M[Mn],Yn=Mn-Cn;if(ln===0){ve[Yn]=0,Kt[Yn]=0;continue}const bn=w[Mn];let Bn=0,jn=0;if(ln===6){const Qn=X[C[bn]],fn=X[C[bn+1]],kn=X[C[bn+2]],at=X[C[bn+3]],et=X[C[bn+4]],$n=X[C[bn+5]];Bn=T[bn]*Qn+T[bn+1]*fn+T[bn+2]*kn+T[bn+3]*at+T[bn+4]*et+T[bn+5]*$n,jn=U[bn]*Qn+U[bn+1]*fn+U[bn+2]*kn+U[bn+3]*at+U[bn+4]*et+U[bn+5]*$n}else for(let Qn=0;Qn<ln;Qn++){const fn=bn+Qn,kn=X[C[fn]];Bn+=T[fn]*kn,jn+=U[fn]*kn}ve[Yn]=Bn,Kt[Yn]=jn;const Nn=Mn*6;Rn+=O[Nn]*Bn+O[Nn+3]*jn,Xn+=O[Nn+1]*Bn+O[Nn+4]*jn,Sn+=O[Nn+2]*Bn+O[Nn+5]*jn}const Kn=xn*9,Z=Y[Kn]*Rn+Y[Kn+1]*Xn+Y[Kn+2]*Sn,cn=Y[Kn+3]*Rn+Y[Kn+4]*Xn+Y[Kn+5]*Sn,mn=Y[Kn+6]*Rn+Y[Kn+7]*Xn+Y[Kn+8]*Sn;for(let Mn=Cn;Mn<Fn;Mn++){const ln=M[Mn];if(ln===0)continue;const Yn=Mn-Cn,bn=Mn*6,Bn=ve[Yn]-(O[bn]*Z+O[bn+1]*cn+O[bn+2]*mn),jn=Kt[Yn]-(O[bn+3]*Z+O[bn+4]*cn+O[bn+5]*mn),Nn=w[Mn];if(ln===6)rn[C[Nn]]+=T[Nn]*Bn+U[Nn]*jn,rn[C[Nn+1]]+=T[Nn+1]*Bn+U[Nn+1]*jn,rn[C[Nn+2]]+=T[Nn+2]*Bn+U[Nn+2]*jn,rn[C[Nn+3]]+=T[Nn+3]*Bn+U[Nn+3]*jn,rn[C[Nn+4]]+=T[Nn+4]*Bn+U[Nn+4]*jn,rn[C[Nn+5]]+=T[Nn+5]*Bn+U[Nn+5]*jn;else for(let Qn=0;Qn<ln;Qn++){const fn=Nn+Qn;rn[C[fn]]+=T[fn]*Bn+U[fn]*jn}}}for(let xn=0;xn<f;xn++)rn[xn]+=wt[xn]*X[xn]},Vt=f-c,Ce=G&&Vt>0?new Int32Array(Vt):new Int32Array(0),on=G&&Vt>0?new Int32Array(Vt):new Int32Array(0);let Hn=G&&Vt>0?new Int32Array(Math.min(Vt,16)):new Int32Array(0),On=G&&Vt>0?new Float64Array(Math.min(Vt,16)*3):new Float64Array(0),Pt=0;const Jt=X=>{if(X>Tt.length){let rn=Tt.length;for(;rn<X;)rn*=2;const xn=new Int32Array(rn);xn.set(Tt),Tt=xn}if(X*3>un.length){let rn=un.length;for(;rn<X*3;)rn*=2;const xn=new Float64Array(rn);xn.set(un),un=xn,St=new Float64Array(rn)}},Yt=X=>{if(X>Hn.length){let rn=Hn.length;for(;rn<X;)rn*=2;const xn=new Int32Array(rn);xn.set(Hn),Hn=xn}if(X*3>On.length){let rn=On.length;for(;rn<X*3;)rn*=2;const xn=new Float64Array(rn);xn.set(On),On=xn}},Qt=()=>{gt.set(D);for(let X=0;X<f;X++)gt[X*f+X]+=wt[X];for(let X=0;X<l;X++){const rn=y[X],xn=y[X+1];let Cn=0,Fn=-1,Pn=!0,Rn=0;Pt+=1,Pt===2147483647&&(Ce.fill(0),Pt=1);let Xn=0;const Sn=xn-rn;for(let fn=rn;fn<xn;fn++)Xn+=M[fn];if(Xn===0)continue;if(Jt(Xn),Sn>le.length){let fn=le.length;for(;fn<Sn;)fn*=2;le=new Int32Array(fn),Oe=new Int32Array(fn),Re=new Int32Array(fn)}Vt>0&&Yt(Math.min(Vt,Xn));let Kn=0;for(let fn=rn;fn<xn;fn++){const kn=M[fn];if(kn===0)continue;const at=w[fn],et=at*3,$n=s[fn],Ln=u[$n];if(Ln>0){const Vn=d[$n];if(Vn<=Fn){Pn=!1;break}Fn=Vn+Ln-1,le[Kn]=Vn,Oe[Kn]=Ln,Re[Kn]=Cn*3,Kn+=1;for(let it=0;it<Ln;it++){const Un=(Cn+it)*3,Tn=et+it*3;un[Un]=z[Tn],un[Un+1]=z[Tn+1],un[Un+2]=z[Tn+2]}Cn+=Ln}for(let Vn=Ln;Vn<kn;Vn++){const it=C[at+Vn],Un=et+Vn*3,Tn=it-c;let wn;if(Ce[Tn]===Pt)wn=on[Tn];else{wn=Rn++,Ce[Tn]=Pt,on[Tn]=wn,Hn[wn]=it;const _t=wn*3;On[_t]=0,On[_t+1]=0,On[_t+2]=0}const dt=wn*3;On[dt]+=z[Un],On[dt+1]+=z[Un+1],On[dt+2]+=z[Un+2]}}const Z=Cn;if(Pn){if(Rn>0){for(let fn=1;fn<Rn;fn++){const kn=Hn[fn],at=On[fn*3],et=On[fn*3+1],$n=On[fn*3+2];let Ln=fn-1;for(;Ln>=0&&Hn[Ln]>kn;)Hn[Ln+1]=Hn[Ln],On[(Ln+1)*3]=On[Ln*3],On[(Ln+1)*3+1]=On[Ln*3+1],On[(Ln+1)*3+2]=On[Ln*3+2],Ln-=1;Hn[Ln+1]=kn,On[(Ln+1)*3]=at,On[(Ln+1)*3+1]=et,On[(Ln+1)*3+2]=$n}Jt(Cn+Rn);for(let fn=0;fn<Rn;fn++){const kn=Cn++;Tt[kn]=Hn[fn],un[kn*3]=On[fn*3],un[kn*3+1]=On[fn*3+1],un[kn*3+2]=On[fn*3+2]}}}else{Ne+=1,Ne===2147483647&&(Me.fill(0),Ne=1),Cn=0;for(let fn=rn;fn<xn;fn++){const kn=M[fn];if(kn===0)continue;const at=w[fn],et=at*3;for(let $n=0;$n<kn;$n++){const Ln=C[at+$n];let Vn;Me[Ln]===Ne?Vn=Le[Ln]:(Vn=Cn++,Me[Ln]=Ne,Le[Ln]=Vn,Jt(Cn),Tt[Vn]=Ln,un[Vn*3]=0,un[Vn*3+1]=0,un[Vn*3+2]=0),un[Vn*3]+=z[et+$n*3],un[Vn*3+1]+=z[et+$n*3+1],un[Vn*3+2]+=z[et+$n*3+2]}}}if(Cn===0)continue;const cn=X*9,mn=Y[cn],Mn=Y[cn+1],ln=Y[cn+2],Yn=Y[cn+3],bn=Y[cn+4],Bn=Y[cn+5],jn=Y[cn+6],Nn=Y[cn+7],Qn=Y[cn+8];for(let fn=0;fn<Cn;fn++){const kn=fn*3,at=un[kn],et=un[kn+1],$n=un[kn+2];St[kn]=at*mn+et*Yn+$n*jn,St[kn+1]=at*Mn+et*bn+$n*Nn,St[kn+2]=at*ln+et*Bn+$n*Qn}if(Pn){for(let fn=0;fn<Kn;fn++){const kn=le[fn],at=Oe[fn],et=Re[fn];for(let Ln=0;Ln<fn;Ln++){const Vn=le[Ln],it=Oe[Ln],Un=Re[Ln];if(it===6){const Tn=un[Un],wn=un[Un+1],dt=un[Un+2],_t=un[Un+3],ie=un[Un+4],Se=un[Un+5],$t=un[Un+6],pe=un[Un+7],gn=un[Un+8],hn=un[Un+9],zn=un[Un+10],yt=un[Un+11],rt=un[Un+12],jt=un[Un+13],Jn=un[Un+14],xt=un[Un+15],Zn=un[Un+16],Gn=un[Un+17];let Gt=kn*f+Vn;for(let Fe=0;Fe<at;Fe++){const ne=et+Fe*3,ye=St[ne],se=St[ne+1],me=St[ne+2];gt[Gt]-=ye*Tn+se*wn+me*dt,gt[Gt+1]-=ye*_t+se*ie+me*Se,gt[Gt+2]-=ye*$t+se*pe+me*gn,gt[Gt+3]-=ye*hn+se*zn+me*yt,gt[Gt+4]-=ye*rt+se*jt+me*Jn,gt[Gt+5]-=ye*xt+se*Zn+me*Gn,Gt+=f}}else{let Tn=kn*f+Vn;for(let wn=0;wn<at;wn++){const dt=et+wn*3,_t=St[dt],ie=St[dt+1],Se=St[dt+2];for(let $t=0;$t<it;$t++){const pe=Un+$t*3;gt[Tn+$t]-=_t*un[pe]+ie*un[pe+1]+Se*un[pe+2]}Tn+=f}}}let $n=kn*f+kn;for(let Ln=0;Ln<at;Ln++){const Vn=et+Ln*3,it=St[Vn],Un=St[Vn+1],Tn=St[Vn+2];for(let wn=0;wn<=Ln;wn++){const dt=et+wn*3;gt[$n+wn]-=it*un[dt]+Un*un[dt+1]+Tn*un[dt+2]}$n+=f}}for(let fn=0;fn<Rn;fn++){const kn=Z+fn,at=kn*3,et=Tt[kn]*f,$n=St[at],Ln=St[at+1],Vn=St[at+2];for(let it=0;it<Kn;it++){const Un=le[it],Tn=Oe[it],wn=Re[it],dt=et+Un;if(Tn===6)gt[dt]-=$n*un[wn]+Ln*un[wn+1]+Vn*un[wn+2],gt[dt+1]-=$n*un[wn+3]+Ln*un[wn+4]+Vn*un[wn+5],gt[dt+2]-=$n*un[wn+6]+Ln*un[wn+7]+Vn*un[wn+8],gt[dt+3]-=$n*un[wn+9]+Ln*un[wn+10]+Vn*un[wn+11],gt[dt+4]-=$n*un[wn+12]+Ln*un[wn+13]+Vn*un[wn+14],gt[dt+5]-=$n*un[wn+15]+Ln*un[wn+16]+Vn*un[wn+17];else for(let _t=0;_t<Tn;_t++){const ie=wn+_t*3;gt[dt+_t]-=$n*un[ie]+Ln*un[ie+1]+Vn*un[ie+2]}}for(let it=0;it<=fn;it++){const Un=Z+it,Tn=Un*3;gt[et+Tt[Un]]-=$n*un[Tn]+Ln*un[Tn+1]+Vn*un[Tn+2]}}}else for(let fn=0;fn<Cn;fn++){const kn=fn*3,at=Tt[fn],et=at*f,$n=St[kn],Ln=St[kn+1],Vn=St[kn+2];for(let it=fn;it<Cn;it++){const Un=it*3,Tn=Tt[it],wn=$n*un[Un]+Ln*un[Un+1]+Vn*un[Un+2];at>=Tn?gt[et+Tn]-=wn:gt[Tn*f+at]-=wn}}}return qo(gt,It,Bt,f,Be)},Xt=(X,rn,xn,Cn,Fn,Pn)=>{for(let Rn=0;Rn<Fn;Rn++)X[rn+Rn*Fn+Rn]+=wt[Pn+Rn];for(let Rn=0;Rn<Fn;Rn++)for(let Xn=0;Xn<=Rn;Xn++){let Sn=X[rn+Rn*Fn+Xn];for(let Kn=0;Kn<Xn;Kn++)Sn-=X[rn+Rn*Fn+Kn]*X[rn+Xn*Fn+Kn];if(Rn===Xn){if(!(Sn>1e-18)||!Number.isFinite(Sn))return!1;const Kn=Math.sqrt(Sn);X[rn+Rn*Fn+Rn]=Kn,xn[Cn+Rn]=1/Kn}else X[rn+Rn*Fn+Xn]=Sn*xn[Cn+Xn]}return!0},Pe=()=>{H.set(J),V.length>0&&yn.set(V);for(let X=0;X<l;X++){const rn=y[X],xn=y[X+1],Cn=X*9,Fn=Y[Cn],Pn=Y[Cn+1],Rn=Y[Cn+2],Xn=Y[Cn+4],Sn=Y[Cn+5],Kn=Y[Cn+8];ke+=1,ke===2147483647&&(qe.fill(0),ke=1);let Z=0;for(let cn=rn;cn<xn;cn++){if(!k[cn]||M[cn]===0)continue;const Mn=w[cn],ln=cn*6,Yn=O[ln],bn=O[ln+1],Bn=O[ln+2],jn=O[ln+3],Nn=O[ln+4],Qn=O[ln+5],fn=s[cn],kn=u[fn];if(kn>0){for(let et=0;et<kn;et++){const $n=Mn+et,Ln=T[$n],Vn=U[$n],it=Ln*Yn+Vn*jn,Un=Ln*bn+Vn*Nn,Tn=Ln*Bn+Vn*Qn,wn=et*3;Nt[wn]=it,Nt[wn+1]=Un,Nt[wn+2]=Tn,Zt[wn]=it*Fn+Un*Pn+Tn*Rn,Zt[wn+1]=it*Pn+Un*Xn+Tn*Sn,Zt[wn+2]=it*Rn+Un*Sn+Tn*Kn}const at=W[fn];for(let et=0;et<kn;et++){const $n=et*3,Ln=Zt[$n],Vn=Zt[$n+1],it=Zt[$n+2],Un=at+et*kn;for(let Tn=0;Tn<=et;Tn++){const wn=Tn*3;H[Un+Tn]-=Ln*Nt[wn]+Vn*Nt[wn+1]+it*Nt[wn+2]}}}if(V.length>0){const at=x[cn],et=b[at].length;if(et>0){const $n=at*Wn*3;qe[at]!==ke&&(qe[at]=ke,Ye[Z++]=at,Mt.fill(0,$n,$n+et*3));const Ln=Mn+kn;for(let Vn=0;Vn<et;Vn++){const it=Ln+Vn,Un=T[it],Tn=U[it],wn=$n+Vn*3;Mt[wn]+=Un*Yn+Tn*jn,Mt[wn+1]+=Un*bn+Tn*Nn,Mt[wn+2]+=Un*Bn+Tn*Qn}}}}if(Z>0)for(let cn=0;cn<Z;cn++){const mn=Ye[cn],Mn=b[mn].length,ln=mn*Wn*3;for(let bn=0;bn<Mn;bn++){const Bn=bn*3,jn=Mt[ln+Bn],Nn=Mt[ln+Bn+1],Qn=Mt[ln+Bn+2];vt[Bn]=jn*Fn+Nn*Pn+Qn*Rn,vt[Bn+1]=jn*Pn+Nn*Xn+Qn*Sn,vt[Bn+2]=jn*Rn+Nn*Sn+Qn*Kn}const Yn=$[mn];for(let bn=0;bn<Mn;bn++){const Bn=bn*3,jn=vt[Bn],Nn=vt[Bn+1],Qn=vt[Bn+2],fn=Yn+bn*Mn;for(let kn=0;kn<=bn;kn++){const at=kn*3;yn[fn+kn]-=jn*Mt[ln+at]+Nn*Mt[ln+at+1]+Qn*Mt[ln+at+2]}}}}for(let X=0;X<n.numImages;X++){const rn=u[X];if(rn===0)continue;const xn=d[X],Cn=W[X];for(let Fn=0;Fn<rn;Fn++){const Pn=H[Cn+Fn*rn+Fn]+wt[xn+Fn];oe[xn+Fn]=Pn>1e-12&&Number.isFinite(Pn)?1/Pn:oe[xn+Fn]}E[X]=Xt(H,Cn,sn,X*6,rn,xn)?1:0}if(V.length>0)for(let X=0;X<n.numCameras;X++){const rn=b[X].length;if(rn===0)continue;const xn=K[X],Cn=$[X];for(let Fn=0;Fn<rn;Fn++){const Pn=yn[Cn+Fn*rn+Fn]+wt[xn+Fn];oe[xn+Fn]=Pn>1e-12&&Number.isFinite(Pn)?1/Pn:oe[xn+Fn]}an[X]=Xt(yn,Cn,nn,X*Wn,rn,xn)?1:0}},ue=(X,rn,xn,Cn,Fn,Pn,Rn,Xn)=>{for(let Sn=0;Sn<Fn;Sn++){let Kn=Rn[Pn+Sn];for(let Z=0;Z<Sn;Z++)Kn-=X[rn+Sn*Fn+Z]*Xn[Pn+Z];Xn[Pn+Sn]=Kn*xn[Cn+Sn]}for(let Sn=Fn-1;Sn>=0;Sn--){const Kn=Xn[Pn+Sn]*xn[Cn+Sn];Xn[Pn+Sn]=Kn;for(let Z=0;Z<Sn;Z++)Xn[Pn+Z]-=X[rn+Sn*Fn+Z]*Kn}},Ht=(X,rn)=>{for(let xn=0;xn<n.numImages;xn++){const Cn=u[xn];if(Cn===0)continue;const Fn=d[xn];if(!E[xn]){for(let Pn=0;Pn<Cn;Pn++)rn[Fn+Pn]=X[Fn+Pn]*oe[Fn+Pn];continue}ue(H,W[xn],sn,xn*6,Cn,Fn,X,rn)}if(V.length>0)for(let xn=0;xn<n.numCameras;xn++){const Cn=b[xn].length;if(Cn===0)continue;const Fn=K[xn];if(!an[xn]){for(let Pn=0;Pn<Cn;Pn++)rn[Fn+Pn]=X[Fn+Pn]*oe[Fn+Pn];continue}ue(yn,$[xn],nn,xn*Wn,Cn,Fn,X,rn)}},Ot=()=>{let X=!0,rn=0;for(let Pn=0;Pn<f;Pn++){const Rn=qn[Pn]+wt[Pn];oe[Pn]=Rn>1e-12?1/Rn:1,Bt[Pn]=0;const Xn=It[Pn];Dt[Pn]=Xn,rn+=Xn*Xn}if(rn<=1e-24)return!0;Pe(),Ht(Dt,fe),re.set(fe);const xn=Math.max(1e-20,1e-16*rn);let Cn=0;for(let Pn=0;Pn<f;Pn++)Cn+=Dt[Pn]*fe[Pn];if(!Number.isFinite(Cn)||!(Cn>0))return!1;let Fn=0;for(let Pn=1;Pn<=200;Pn++){kt(re,we);let Rn=0;for(let mn=0;mn<f;mn++)Rn+=re[mn]*we[mn];if(!(Rn>1e-30)||!Number.isFinite(Rn)){X=Pn>1;break}const Xn=Cn/Rn;if(!Number.isFinite(Xn))return!1;let Sn=0,Kn=0;for(let mn=0;mn<f;mn++)Bt[mn]+=Xn*re[mn],Dt[mn]-=Xn*we[mn],Sn-=Bt[mn]*(It[mn]+Dt[mn]),Kn+=Dt[mn]*Dt[mn];if(!Number.isFinite(Kn))return!1;if(Kn<=xn||Pn>=2&&Sn!==0&&Pn*(Sn-Fn)/Sn<.1)break;Fn=Sn,Ht(Dt,fe);let Z=0;for(let mn=0;mn<f;mn++)Z+=Dt[mn]*fe[mn];if(!Number.isFinite(Z)||!(Z>=0))return!1;const cn=Z/Math.max(Cn,1e-30);if(!Number.isFinite(cn)||cn<0)return!1;for(let mn=0;mn<f;mn++)re[mn]=fe[mn]+cn*re[mn];Cn=Z}if(!X)return!1;for(let Pn=0;Pn<f;Pn++)if(!Number.isFinite(Bt[Pn]))return!1;return!0},Ae=e.refineFocalLength||e.refinePrincipalPoint||e.refineExtraParams,Ue=new Uint8Array(n.numCameras);if(Ae)for(let X=0;X<n.numCameras;X++)b[X].length===0||e.constantCamera?.[X]||sr(S,X,n.cameraModel[X],n.cameraWidth[X],n.cameraHeight[X])&&(Ue[X]=1);let Rt=1e4,ae=2,_e=0,lr=0,Pr=0,gr=!0,pr=!1;for(;lr<e.maxIterations;){lr+=1;let X=!0;for(let Z=0;Z<l;Z++){const cn=Z*9,mn=Z*3,Mn=xr(tt[mn])/Rt,ln=xr(tt[mn+1])/Rt,Yn=xr(tt[mn+2])/Rt;if(!ma(tn[cn]+Mn,tn[cn+1],tn[cn+2],tn[cn+4]+ln,tn[cn+5],tn[cn+8]+Yn,Y,cn)){X=!1;break}const bn=En[mn],Bn=En[mn+1],jn=En[mn+2];qt[mn]=Y[cn]*bn+Y[cn+1]*Bn+Y[cn+2]*jn,qt[mn+1]=Y[cn+3]*bn+Y[cn+4]*Bn+Y[cn+5]*jn,qt[mn+2]=Y[cn+6]*bn+Y[cn+7]*Bn+Y[cn+8]*jn}if(!X){if(_e+=1,Rt/=ae,ae*=2,_e>=10||Rt<1e-32)break;continue}for(let Z=0;Z<f;Z++)wt[Z]=xr(qn[Z])/Rt,It[Z]=-In[Z];for(let Z=0;Z<m;Z++){const cn=M[Z];if(cn===0)continue;const mn=w[Z],Mn=a[Z]*3,ln=qt[Mn],Yn=qt[Mn+1],bn=qt[Mn+2];if(G){const Bn=mn*3;for(let jn=0;jn<cn;jn++)It[C[mn+jn]]+=z[Bn+jn*3]*ln+z[Bn+jn*3+1]*Yn+z[Bn+jn*3+2]*bn}else{const Bn=Z*6,jn=O[Bn]*ln+O[Bn+1]*Yn+O[Bn+2]*bn,Nn=O[Bn+3]*ln+O[Bn+4]*Yn+O[Bn+5]*bn;for(let Qn=0;Qn<cn;Qn++){const fn=mn+Qn;It[C[fn]]+=T[fn]*jn+U[fn]*Nn}}}if(!(f===0?!0:G?Qt():Ot())){if(_e+=1,Rt/=ae,ae*=2,_e>=10||Rt<1e-32)break;continue}let xn=!0;for(let Z=0;Z<f;Z++)if(!Number.isFinite(Bt[Z])){xn=!1;break}if(!xn){if(_e+=1,Rt/=ae,ae*=2,_e>=10||Rt<1e-32)break;continue}Ut.fill(0);for(let Z=0;Z<m;Z++){const cn=M[Z];if(cn===0)continue;const mn=w[Z],Mn=a[Z]*3;if(G){const ln=mn*3;for(let Yn=0;Yn<cn;Yn++){const bn=Bt[C[mn+Yn]];Ut[Mn]+=z[ln+Yn*3]*bn,Ut[Mn+1]+=z[ln+Yn*3+1]*bn,Ut[Mn+2]+=z[ln+Yn*3+2]*bn}}else{let ln=0,Yn=0;for(let Bn=0;Bn<cn;Bn++){const jn=mn+Bn,Nn=Bt[C[jn]];ln+=T[jn]*Nn,Yn+=U[jn]*Nn}const bn=Z*6;Ut[Mn]+=O[bn]*ln+O[bn+3]*Yn,Ut[Mn+1]+=O[bn+1]*ln+O[bn+4]*Yn,Ut[Mn+2]+=O[bn+2]*ln+O[bn+5]*Yn}}for(let Z=0;Z<l;Z++){const cn=Z*9,mn=Z*3,Mn=-En[mn]-Ut[mn],ln=-En[mn+1]-Ut[mn+1],Yn=-En[mn+2]-Ut[mn+2],bn=Y[cn]*Mn+Y[cn+1]*ln+Y[cn+2]*Yn,Bn=Y[cn+3]*Mn+Y[cn+4]*ln+Y[cn+5]*Yn,jn=Y[cn+6]*Mn+Y[cn+7]*ln+Y[cn+8]*Yn;if(!Number.isFinite(bn)||!Number.isFinite(Bn)||!Number.isFinite(jn)){xn=!1;break}Wt[mn]=bn,Wt[mn+1]=Bn,Wt[mn+2]=jn}if(!xn){if(_e+=1,Rt/=ae,ae*=2,_e>=10||Rt<1e-32)break;continue}_e=0;let Cn=0,Fn=0;for(let Z=0;Z<m;Z++){if(!k[Z])continue;const cn=M[Z],mn=w[Z],Mn=Z*6,ln=a[Z]*3,Yn=Wt[ln],bn=Wt[ln+1],Bn=Wt[ln+2];let jn=O[Mn]*Yn+O[Mn+1]*bn+O[Mn+2]*Bn,Nn=O[Mn+3]*Yn+O[Mn+4]*bn+O[Mn+5]*Bn;for(let Qn=0;Qn<cn;Qn++){const fn=mn+Qn,kn=Bt[C[fn]];jn+=T[fn]*kn,Nn+=U[fn]*kn}Cn+=L[Z*2]*jn+L[Z*2+1]*Nn,Fn+=jn*jn+Nn*Nn}const Pn=-(Cn+.5*Fn);R.set(A),B.set(P),F.set(S);for(let Z=0;Z<n.numImages;Z++){if(!p[Z])continue;const cn=Z*6,mn=v[cn],Mn=v[cn+1],ln=v[cn+2],Yn=mn>=0?Bt[mn]:0,bn=Mn>=0?Bt[Mn]:0,Bn=ln>=0?Bt[ln]:0;(Yn!==0||bn!==0||Bn!==0)&&fo(Yn,bn,Bn,A,Z*9,R,Z*9);const jn=v[cn+3],Nn=v[cn+4],Qn=v[cn+5];jn>=0&&(B[Z*3]+=Bt[jn]),Nn>=0&&(B[Z*3+1]+=Bt[Nn]),Qn>=0&&(B[Z*3+2]+=Bt[Qn])}for(let Z=0;Z<n.numCameras;Z++){const cn=b[Z];for(let mn=0;mn<cn.length;mn++){const Mn=cn[mn],ln=h[Z*Wn+Mn];ln>=0&&(F[Z*Wn+Mn]+=Bt[ln])}}for(let Z=0;Z<l*3;Z++)_[Z]=I[Z]+Wt[Z];let Rn=!1;if(Ae){for(let Z=0;Z<n.numCameras;Z++)if(!(b[Z].length===0||e.constantCamera?.[Z]||Ue[Z])&&sr(F,Z,n.cameraModel[Z],n.cameraWidth[Z],n.cameraHeight[Z])){Rn=!0;break}}if(Rn){if(Rt/=ae,ae*=2,Rt<1e-32)break;continue}const Xn=ut(R,B,F,_,!1);if(!Number.isFinite(Xn.cost)){if(Rt/=ae,ae*=2,Rt<1e-32)break;continue}const Sn=pt.cost-Xn.cost,Kn=Pn>0?Sn/Pn:-1;if(Kn>.001){Pr+=1,A.set(R),P.set(B),S.set(F),I.set(_);const Z=Math.abs(Sn)<=e.functionTolerance*Math.max(1e-12,pt.cost);if(Z||lr>=e.maxIterations){pt=Xn,gr=!1,Z&&(pr=!0);break}pt=ut(A,P,S,I,!0),gr=!0;const cn=2*Kn-1,mn=Math.max(1/3,1-cn*cn*cn);if(Rt=Math.min(Rt/mn,1e16),ae=2,zt()<=r){pr=!0;break}}else if(Rt/=ae,ae*=2,Rt<1e-32)break}if(Pr>0){n.rotation.set(A),n.translation.set(P),Ae&&(n.cameraParams.set(S),n.raysDirty=!0);for(let X=0;X<l;X++){const rn=g[X]*3;n.xyz[rn]=I[X*3],n.xyz[rn+1]=I[X*3+1],n.xyz[rn+2]=I[X*3+2]}}const Xe=gr?pt.meanErr:ht(A,P,S,I);return{iterations:lr,initialCost:lt,finalCost:pt.cost,numObservations:m,meanReprojErrorPx:Xe,converged:pr}}var Ta=`// ---------------------------------------------------------------------------
// FastMap WebGPU Global SfM Compute Shaders
//   G1: First-order Huber-weighted SO(3) rotation averaging
//   G2: Scale-invariant normalized coplanarity (epipolar) + cheirality-anchor alignment
//   G3: Parallel multi-view DLT triangulation (4x4 cyclic Jacobi in registers)
// ---------------------------------------------------------------------------

struct RowMat3 {
  r0: vec3f,
  r1: vec3f,
  r2: vec3f,
};

struct RotAvgParams {
  numCams: u32,
  numEdges: u32,
  anchorIdx: u32,
  _pad: u32,
  lr: f32,
  delta: f32,
  beta1: f32,
  beta2: f32,
  invBc1: f32,
  invBc2: f32,
  _p0: f32,
  _p1: f32,
};

struct EdgeRec {
  idxA: u32,
  idxB: u32,
  weight: f32,
  _pad: f32,
};

struct EpiParams {
  numCams: u32,
  numCorr: u32,
  numEdges: u32,
  anchorIdx: u32,
  lrC: f32,
  lrR: f32,
  delta: f32,
  lambdaDir: f32,
  beta1: f32,
  beta2: f32,
  invBc1: f32,
  invBc2: f32,
};

struct TriParams {
  numTracks: u32,
  numCams: u32,
  _p0: u32,
  _p1: u32,
  maxReprojPx: f32,
  minTriangCos: f32, // cos(minTriangAngleRad)
  _p2: f32,
  _p3: f32,
};

const GRAD_SCALE_ROT: f32 = 65536.0;
const GRAD_SCALE_EPI: f32 = 32768.0;
const MAX_ROT_EDGE_GRAD: f32 = 0.25;
const MAX_EPI_CORR_GRAD: f32 = 0.5;
const MAX_EPI_EDGE_GRAD: f32 = 16.0;

// Globally unique bindings across all entry points (max 7 storage buffers/stage).
@group(0) @binding(0) var<uniform> rotParams: RotAvgParams;
@group(0) @binding(1) var<storage, read_write> rotMats: array<vec4f>;
@group(0) @binding(2) var<storage, read> rotEdges: array<EdgeRec>;
@group(0) @binding(3) var<storage, read> rotEdgeR: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> gradOmega: array<atomic<i32>>;
@group(0) @binding(5) var<storage, read_write> rotAdamM: array<vec4f>;
@group(0) @binding(6) var<storage, read_write> rotAdamV: array<vec4f>;

@group(0) @binding(7) var<uniform> epiParams: EpiParams;
@group(0) @binding(8) var<storage, read_write> camCenters: array<vec4f>;
@group(0) @binding(9) var<storage, read_write> gradC: array<atomic<i32>>;
@group(0) @binding(10) var<storage, read> epiCorrMeta: array<vec4u>;
@group(0) @binding(11) var<storage, read> epiCorrRays: array<vec4f>;
@group(0) @binding(12) var<storage, read> epiEdgeT: array<vec4f>;
@group(0) @binding(13) var<storage, read_write> epiAdamM: array<vec4f>;
@group(0) @binding(14) var<storage, read_write> epiAdamV: array<vec4f>;

@group(0) @binding(15) var<uniform> triParams: TriParams;
@group(0) @binding(16) var<storage, read> triCamIntr: array<vec4f>;
@group(0) @binding(17) var<storage, read> triTrackPtr: array<u32>;
@group(0) @binding(18) var<storage, read> triObsMeta: array<u32>;
@group(0) @binding(19) var<storage, read> triObsData: array<vec2f>;
@group(0) @binding(20) var<storage, read_write> triOutPts: array<vec4f>;

// ---------------------------------------------------------------------------
// SO(3) / Row-Major 3x3 helpers
// ---------------------------------------------------------------------------

fn loadRot(cam: u32) -> RowMat3 {
  let b = cam * 3u;
  return RowMat3(rotMats[b].xyz, rotMats[b + 1u].xyz, rotMats[b + 2u].xyz);
}

fn loadEdgeRot(e: u32) -> RowMat3 {
  let b = e * 3u;
  return RowMat3(rotEdgeR[b].xyz, rotEdgeR[b + 1u].xyz, rotEdgeR[b + 2u].xyz);
}

fn storeRot(cam: u32, m: RowMat3) {
  let b = cam * 3u;
  rotMats[b] = vec4f(m.r0, 0.0);
  rotMats[b + 1u] = vec4f(m.r1, 0.0);
  rotMats[b + 2u] = vec4f(m.r2, 0.0);
}

fn transposeRot(m: RowMat3) -> RowMat3 {
  return RowMat3(
    vec3f(m.r0.x, m.r1.x, m.r2.x),
    vec3f(m.r0.y, m.r1.y, m.r2.y),
    vec3f(m.r0.z, m.r1.z, m.r2.z),
  );
}

fn mulRot(a: RowMat3, b: RowMat3) -> RowMat3 {
  let bt = transposeRot(b);
  return RowMat3(
    vec3f(dot(a.r0, bt.r0), dot(a.r0, bt.r1), dot(a.r0, bt.r2)),
    vec3f(dot(a.r1, bt.r0), dot(a.r1, bt.r1), dot(a.r1, bt.r2)),
    vec3f(dot(a.r2, bt.r0), dot(a.r2, bt.r1), dot(a.r2, bt.r2)),
  );
}

fn mulRotVec(m: RowMat3, v: vec3f) -> vec3f {
  return vec3f(dot(m.r0, v), dot(m.r1, v), dot(m.r2, v));
}

fn mulRotTVec(m: RowMat3, v: vec3f) -> vec3f {
  return m.r0 * v.x + m.r1 * v.y + m.r2 * v.z;
}

fn so3Exp(w: vec3f) -> RowMat3 {
  let t2 = dot(w, w);
  var a = 1.0 - t2 / 6.0;
  var b = 0.5 - t2 / 24.0;
  if (t2 >= 1e-8) {
    let t = max(sqrt(t2), 1e-4);
    a = sin(t) / t;
    b = (1.0 - cos(t)) / max(t2, 1e-8);
  }
  let wx2 = w.x * w.x;
  let wy2 = w.y * w.y;
  let wz2 = w.z * w.z;
  let wxy = w.x * w.y;
  let wxz = w.x * w.z;
  let wyz = w.y * w.z;
  return RowMat3(
    vec3f(1.0 - b * (wy2 + wz2), b * wxy - a * w.z, b * wxz + a * w.y),
    vec3f(b * wxy + a * w.z, 1.0 - b * (wx2 + wz2), b * wyz - a * w.x),
    vec3f(b * wxz - a * w.y, b * wyz + a * w.x, 1.0 - b * (wx2 + wy2)),
  );
}

fn so3Log(m: RowMat3) -> vec3f {
  let tr = m.r0.x + m.r1.y + m.r2.z;
  let cosTheta = clamp((tr - 1.0) * 0.5, -1.0, 1.0);
  let theta = acos(cosTheta);
  let v = vec3f(m.r2.y - m.r1.z, m.r0.z - m.r2.x, m.r1.x - m.r0.y);
  if (theta < 1e-4) {
    return 0.5 * v;
  }
  let s = sin(theta);
  if (abs(s) > 1e-4) {
    return (0.5 * theta / s) * v;
  }
  // Near pi: extract dominant axis from symmetric part (R + I) / 2.
  let d = vec3f(
    max(0.0, (m.r0.x + 1.0) * 0.5),
    max(0.0, (m.r1.y + 1.0) * 0.5),
    max(0.0, (m.r2.z + 1.0) * 0.5),
  );
  var axis = vec3f(1.0, 0.0, 0.0);
  if (d.x >= d.y && d.x >= d.z) {
    axis = normalize(vec3f(sqrt(d.x), (m.r0.y + m.r1.x) * 0.25 / max(1e-6, sqrt(d.x)), (m.r0.z + m.r2.x) * 0.25 / max(1e-6, sqrt(d.x))));
  } else if (d.y >= d.z) {
    axis = normalize(vec3f((m.r0.y + m.r1.x) * 0.25 / max(1e-6, sqrt(d.y)), sqrt(d.y), (m.r1.z + m.r2.y) * 0.25 / max(1e-6, sqrt(d.y))));
  } else {
    axis = normalize(vec3f((m.r0.z + m.r2.x) * 0.25 / max(1e-6, sqrt(d.z)), (m.r1.z + m.r2.y) * 0.25 / max(1e-6, sqrt(d.z)), sqrt(d.z)));
  }
  return axis * theta;
}

fn orthonormalize(m: RowMat3) -> RowMat3 {
  let l0 = max(1e-8, length(m.r0));
  let r0 = m.r0 / l0;
  let r1Raw = m.r1 - dot(m.r1, r0) * r0;
  let l1 = max(1e-8, length(r1Raw));
  let r1 = r1Raw / l1;
  let r2 = cross(r0, r1);
  return RowMat3(r0, r1, r2);
}

// ---------------------------------------------------------------------------
// G1: GPU SO(3) Rotation Averaging
// ---------------------------------------------------------------------------

@compute @workgroup_size(128)
fn rotAvgZeroGrad(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= rotParams.numCams) { return; }
  let b = cam * 3u;
  atomicStore(&gradOmega[b], 0);
  atomicStore(&gradOmega[b + 1u], 0);
  atomicStore(&gradOmega[b + 2u], 0);
  rotAdamM[cam] = vec4f(0.0);
  rotAdamV[cam] = vec4f(0.0);
}

@compute @workgroup_size(128)
fn rotAvgPairGrad(@builtin(global_invocation_id) gid: vec3u) {
  let e = gid.x;
  if (e >= rotParams.numEdges) { return; }
  let edge = rotEdges[e];
  let Ri = loadRot(edge.idxA);
  let Rj = loadRot(edge.idxB);
  let Rij = loadEdgeRot(e);

  // E = R_j^T * R_ij * R_i  (should equal I)
  let RjT = transposeRot(Rj);
  let E = mulRot(mulRot(RjT, Rij), Ri);
  let theta = so3Log(E);
  let r = length(theta);
  let hw = select(rotParams.delta / max(r, 1e-8), 1.0, r <= rotParams.delta);
  let g = clamp(edge.weight * hw * theta, vec3f(-MAX_ROT_EDGE_GRAD), vec3f(MAX_ROT_EDGE_GRAD));

  let gi = vec3i(round(g * GRAD_SCALE_ROT));
  let bi = edge.idxA * 3u;
  let bj = edge.idxB * 3u;
  // Right-perturbation R_k <- R_k exp(d_k): dE ~ d_i - d_j => +g on i, -g on j.
  atomicAdd(&gradOmega[bi], gi.x);
  atomicAdd(&gradOmega[bi + 1u], gi.y);
  atomicAdd(&gradOmega[bi + 2u], gi.z);
  atomicAdd(&gradOmega[bj], -gi.x);
  atomicAdd(&gradOmega[bj + 1u], -gi.y);
  atomicAdd(&gradOmega[bj + 2u], -gi.z);
}

@compute @workgroup_size(128)
fn rotAvgAdamStep(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= rotParams.numCams) { return; }
  let b = cam * 3u;
  let gx = f32(atomicExchange(&gradOmega[b], 0)) / GRAD_SCALE_ROT;
  let gy = f32(atomicExchange(&gradOmega[b + 1u], 0)) / GRAD_SCALE_ROT;
  let gz = f32(atomicExchange(&gradOmega[b + 2u], 0)) / GRAD_SCALE_ROT;
  if (cam == rotParams.anchorIdx) { return; }

  let g = vec3f(gx, gy, gz);
  let m = rotParams.beta1 * rotAdamM[cam].xyz + (1.0 - rotParams.beta1) * g;
  let v = rotParams.beta2 * rotAdamV[cam].xyz + (1.0 - rotParams.beta2) * (g * g);
  rotAdamM[cam] = vec4f(m, 0.0);
  rotAdamV[cam] = vec4f(v, 0.0);

  let mHat = m * rotParams.invBc1;
  let vHat = v * rotParams.invBc2;
  var step = -rotParams.lr * mHat / (sqrt(vHat) + vec3f(1e-8));
  let sLen = length(step);
  if (sLen > 0.15) {
    step = step * (0.15 / sLen);
  }
  let Rold = loadRot(cam);
  let Rnew = orthonormalize(mulRot(Rold, so3Exp(step)));
  storeRot(cam, Rnew);
}

// ---------------------------------------------------------------------------
// G2: FastMap Normalized Coplanarity (Epipolar) + Anchor Alignment
// ---------------------------------------------------------------------------

@compute @workgroup_size(128)
fn epipolarZeroGrad(@builtin(global_invocation_id) gid: vec3u) {
  let cam = gid.x;
  if (cam >= epiParams.numCams) { return; }
  let b = cam * 3u;
  atomicStore(&gradC[b], 0);
  atomicStore(&gradC[b + 1u], 0);
  atomicStore(&gradC[b + 2u], 0);
  atomicStore(&gradOmega[b], 0);
  atomicStore(&gradOmega[b + 1u], 0);
  atomicStore(&gradOmega[b + 2u], 0);
  let a = cam * 2u;
  epiAdamM[a] = vec4f(0.0);
  epiAdamM[a + 1u] = vec4f(0.0);
  epiAdamV[a] = vec4f(0.0);
  epiAdamV[a + 1u] = vec4f(0.0);
}

@compute @workgroup_size(128)
fn epipolarPairGrad(@builtin(global_invocation_id) gid: vec3u) {
  let m = gid.x;
  if (m >= epiParams.numCorr) { return; }
  let cMeta = epiCorrMeta[m];
  let camI = cMeta.x;
  let camJ = cMeta.y;
  let w = bitcast<f32>(cMeta.z);
  let rays = epiCorrRays[m];

  let Ri = loadRot(camI);
  let Rj = loadRot(camJ);
  let xi = normalize(vec3f(rays.x, rays.y, 1.0));
  let xj = normalize(vec3f(rays.z, rays.w, 1.0));
  let ui = mulRotTVec(Ri, xi);
  let uj = mulRotTVec(Rj, xj);

  let Ci = camCenters[camI].xyz;
  let Cj = camCenters[camJ].xyz;
  let bVec = Cj - Ci;
  let nb = sqrt(dot(bVec, bVec) + 1e-8);
  let bHat = bVec / nb;

  let eVec = cross(ui, uj);
  let ne = sqrt(dot(eVec, eVec) + 1e-4);
  let eHat = eVec / ne;
  let r = dot(bHat, eHat);
  let invD = 1.0 / max(1e-5, epiParams.delta);
  let u = r * invD;
  // Normalize Pseudo-Huber derivative by delta so fine-stage gradients do not
  // quantize to 0 under GRAD_SCALE_EPI = 32768.0. Floor ne with 1e-4 so
  // near-collinear rays (< 0.6 deg parallax) cannot blow up 1/ne.
  let dLdr = w * u * inverseSqrt(1.0 + u * u);

  let gb = clamp(dLdr * (eHat - r * bHat) / nb, vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));
  let ge = dLdr * (bHat - r * eHat) / ne;
  let gui = cross(uj, ge);
  let guj = cross(ge, ui);
  let gwi = clamp(cross(gui, ui), vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));
  let gwj = clamp(cross(guj, uj), vec3f(-MAX_EPI_CORR_GRAD), vec3f(MAX_EPI_CORR_GRAD));

  let qGb = vec3i(round(gb * GRAD_SCALE_EPI));
  let qGwi = vec3i(round(gwi * GRAD_SCALE_EPI));
  let qGwj = vec3i(round(gwj * GRAD_SCALE_EPI));
  let bi = camI * 3u;
  let bj = camJ * 3u;

  atomicAdd(&gradC[bi], -qGb.x);
  atomicAdd(&gradC[bi + 1u], -qGb.y);
  atomicAdd(&gradC[bi + 2u], -qGb.z);
  atomicAdd(&gradC[bj], qGb.x);
  atomicAdd(&gradC[bj + 1u], qGb.y);
  atomicAdd(&gradC[bj + 2u], qGb.z);

  atomicAdd(&gradOmega[bi], qGwi.x);
  atomicAdd(&gradOmega[bi + 1u], qGwi.y);
  atomicAdd(&gradOmega[bi + 2u], qGwi.z);
  atomicAdd(&gradOmega[bj], qGwj.x);
  atomicAdd(&gradOmega[bj + 1u], qGwj.y);
  atomicAdd(&gradOmega[bj + 2u], qGwj.z);
}

@compute @workgroup_size(128)
fn epipolarEdgeGrad(@builtin(global_invocation_id) gid: vec3u) {
  let e = gid.x;
  if (e >= epiParams.numEdges) { return; }
  let edge = rotEdges[e];
  let tw = epiEdgeT[e];
  let Rj = loadRot(edge.idxB);
  // World baseline direction from A to B: b_dir = -R_B^T * t_ab
  let bDir = -mulRotTVec(Rj, tw.xyz);

  let Ci = camCenters[edge.idxA].xyz;
  let Cj = camCenters[edge.idxB].xyz;
  let bVec = Cj - Ci;
  let nb = sqrt(dot(bVec, bVec) + 1e-6);
  let bHat = bVec / nb;

  let c = dot(bHat, bDir);
  let robustScale = inverseSqrt(1.0 + max(0.0, 1.0 - c) * 4.0);
  let coeff = -epiParams.lambdaDir * tw.w * robustScale;
  let gb = clamp(coeff * (bDir - c * bHat) / nb, vec3f(-MAX_EPI_EDGE_GRAD), vec3f(MAX_EPI_EDGE_GRAD));
  let qGb = vec3i(round(gb * GRAD_SCALE_EPI));
  let bi = edge.idxA * 3u;
  let bj = edge.idxB * 3u;
  atomicAdd(&gradC[bi], -qGb.x);
  atomicAdd(&gradC[bi + 1u], -qGb.y);
  atomicAdd(&gradC[bi + 2u], -qGb.z);
  atomicAdd(&gradC[bj], qGb.x);
  atomicAdd(&gradC[bj + 1u], qGb.y);
  atomicAdd(&gradC[bj + 2u], qGb.z);
}

var<workgroup> wgAnchorPos: vec3f;
var<workgroup> wgSumSq: array<f32, 256>;
var<workgroup> wgInvRms: f32;

@compute @workgroup_size(256)
fn epipolarAdamStep(@builtin(local_invocation_id) lidVec: vec3u) {
  let lid = lidVec.x;
  let n = epiParams.numCams;
  let anchor = epiParams.anchorIdx;

  // Phase 1: Per-camera Adam updates on C and R (grid-stride for any n).
  var cam = lid;
  loop {
    if (cam >= n) { break; }
    let b = cam * 3u;
    let gC = vec3f(
      f32(atomicExchange(&gradC[b], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradC[b + 1u], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradC[b + 2u], 0)) / GRAD_SCALE_EPI,
    );
    let gW = vec3f(
      f32(atomicExchange(&gradOmega[b], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradOmega[b + 1u], 0)) / GRAD_SCALE_EPI,
      f32(atomicExchange(&gradOmega[b + 2u], 0)) / GRAD_SCALE_EPI,
    );
    if (cam != anchor) {
      let mC = epiParams.beta1 * epiAdamM[cam].xyz + (1.0 - epiParams.beta1) * gC;
      let vC = epiParams.beta2 * epiAdamV[cam].xyz + (1.0 - epiParams.beta2) * (gC * gC);
      epiAdamM[cam] = vec4f(mC, 0.0);
      epiAdamV[cam] = vec4f(vC, 0.0);
      var stepC = -epiParams.lrC * (mC * epiParams.invBc1) / (sqrt(max(vec3f(0.0), vC * epiParams.invBc2)) + vec3f(1e-8));
      let lenC = length(stepC);
      if (lenC > 0.25) { stepC = stepC * (0.25 / max(lenC, 1e-8)); }
      camCenters[cam] = vec4f(camCenters[cam].xyz + stepC, 0.0);

      if (epiParams.lrR > 0.0) {
        let mW = epiParams.beta1 * epiAdamM[n + cam].xyz + (1.0 - epiParams.beta1) * gW;
        let vW = epiParams.beta2 * epiAdamV[n + cam].xyz + (1.0 - epiParams.beta2) * (gW * gW);
        epiAdamM[n + cam] = vec4f(mW, 0.0);
        epiAdamV[n + cam] = vec4f(vW, 0.0);
        var stepW = -epiParams.lrR * (mW * epiParams.invBc1) / (sqrt(max(vec3f(0.0), vW * epiParams.invBc2)) + vec3f(1e-8));
        let lenW = length(stepW);
        if (lenW > 0.05) { stepW = stepW * (0.05 / max(lenW, 1e-8)); }
        let Rold = loadRot(cam);
        storeRot(cam, orthonormalize(mulRot(Rold, so3Exp(stepW))));
      }
    }
    cam += 256u;
  }
  workgroupBarrier();

  // Phase 2: Pin anchor to origin.
  if (lid == 0u) {
    wgAnchorPos = camCenters[anchor].xyz;
  }
  workgroupBarrier();

  var localSq = 0.0;
  cam = lid;
  loop {
    if (cam >= n) { break; }
    let shifted = camCenters[cam].xyz - wgAnchorPos;
    camCenters[cam] = vec4f(shifted, 0.0);
    localSq += dot(shifted, shifted);
    cam += 256u;
  }
  wgSumSq[lid] = localSq;
  workgroupBarrier();

  // Uniform unrolled tree reduction for RMS scale (0 barriers inside loops).
  if (lid < 128u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 128u]; }
  workgroupBarrier();
  if (lid < 64u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 64u]; }
  workgroupBarrier();
  if (lid < 32u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 32u]; }
  workgroupBarrier();
  if (lid < 16u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 16u]; }
  workgroupBarrier();
  if (lid < 8u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 8u]; }
  workgroupBarrier();
  if (lid < 4u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 4u]; }
  workgroupBarrier();
  if (lid < 2u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 2u]; }
  workgroupBarrier();
  if (lid < 1u) { wgSumSq[lid] = wgSumSq[lid] + wgSumSq[lid + 1u]; }
  workgroupBarrier();

  if (lid == 0u) {
    let rms = sqrt(max(0.0, wgSumSq[0] / f32(max(1u, n))));
    wgInvRms = select(1.0, 1.0 / max(rms, 1e-6), rms > 1e-6);
  }
  workgroupBarrier();

  cam = lid;
  loop {
    if (cam >= n) { break; }
    camCenters[cam] = vec4f(camCenters[cam].xyz * wgInvRms, 0.0);
    cam += 256u;
  }
}

// ---------------------------------------------------------------------------
// G3: Parallel Multi-View DLT Triangulation (4x4 Cyclic Jacobi)
// ---------------------------------------------------------------------------

fn m4Get(m: ptr<function, array<f32, 16>>, r: u32, c: u32) -> f32 {
  return (*m)[r * 4u + c];
}

fn m4Set(m: ptr<function, array<f32, 16>>, r: u32, c: u32, val: f32) {
  (*m)[r * 4u + c] = val;
}

fn solveDlt4x4(mIn: array<f32, 16>) -> vec4f {
  var M = mIn;
  var diagMax = 1e-12;
  for (var i = 0u; i < 4u; i++) {
    diagMax = max(diagMax, abs(M[i * 4u + i]));
  }
  let invScale = 1.0 / diagMax;
  for (var r = 0u; r < 4u; r++) {
    for (var c = r; c < 4u; c++) {
      let val = M[r * 4u + c] * invScale;
      M[r * 4u + c] = val;
      M[c * 4u + r] = val;
    }
  }

  var V: array<f32, 16>;
  for (var i = 0u; i < 16u; i++) { V[i] = 0.0; }
  V[0] = 1.0; V[5] = 1.0; V[10] = 1.0; V[15] = 1.0;

  let pairP = array<u32, 6>(0u, 0u, 0u, 1u, 1u, 2u);
  let pairQ = array<u32, 6>(1u, 2u, 3u, 2u, 3u, 3u);

  for (var sweep = 0u; sweep < 14u; sweep++) {
    for (var idx = 0u; idx < 6u; idx++) {
      let p = pairP[idx];
      let q = pairQ[idx];
      let apq = m4Get(&M, p, q);
      if (abs(apq) <= 1e-11) { continue; }
      let app = m4Get(&M, p, p);
      let aqq = m4Get(&M, q, q);
      let tau = (aqq - app) / (2.0 * apq);
      let tStep = select(
        -1.0 / (-tau + sqrt(1.0 + tau * tau)),
        1.0 / (tau + sqrt(1.0 + tau * tau)),
        tau >= 0.0,
      );
      let cRot = inverseSqrt(1.0 + tStep * tStep);
      let sRot = tStep * cRot;

      m4Set(&M, p, p, app - tStep * apq);
      m4Set(&M, q, q, aqq + tStep * apq);
      m4Set(&M, p, q, 0.0);
      m4Set(&M, q, p, 0.0);

      for (var r = 0u; r < 4u; r++) {
        if (r == p || r == q) { continue; }
        let arp = m4Get(&M, r, p);
        let arq = m4Get(&M, r, q);
        let nrp = cRot * arp - sRot * arq;
        let nrq = sRot * arp + cRot * arq;
        m4Set(&M, r, p, nrp);
        m4Set(&M, p, r, nrp);
        m4Set(&M, r, q, nrq);
        m4Set(&M, q, r, nrq);
      }
      for (var r = 0u; r < 4u; r++) {
        let vrp = m4Get(&V, r, p);
        let vrq = m4Get(&V, r, q);
        m4Set(&V, r, p, cRot * vrp - sRot * vrq);
        m4Set(&V, r, q, sRot * vrp + cRot * vrq);
      }
    }
  }

  var minCol = 0u;
  var minEig = M[0];
  for (var i = 1u; i < 4u; i++) {
    let e = M[i * 4u + i];
    if (e < minEig) {
      minEig = e;
      minCol = i;
    }
  }

  let vw = m4Get(&V, 3u, minCol);
  if (abs(vw) < 1e-6) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  let X = vec3f(m4Get(&V, 0u, minCol), m4Get(&V, 1u, minCol), m4Get(&V, 2u, minCol)) / vw;
  if (!(all(X == X)) || length(X) > 1e5) {
    return vec4f(0.0, 0.0, 0.0, 0.0);
  }
  return vec4f(X, 1.0);
}

fn obsReprojErr(cam: u32, od: vec2f, X: vec3f) -> f32 {
  let R = loadRot(cam);
  let C = camCenters[cam].xyz;
  let xc = mulRotVec(R, X - C);
  if (!(xc.z > 1e-4)) {
    return 1e9;
  }
  let intr = triCamIntr[cam];
  // Compare directly in undistorted pixel space without redundant principal-point terms.
  return length(vec2f(intr.x * (xc.x / xc.z - od.x), intr.y * (xc.y / xc.z - od.y)));
}

@compute @workgroup_size(64)
fn triangulateTracks(@builtin(global_invocation_id) gid: vec3u) {
  let tIdx = gid.x;
  if (tIdx >= triParams.numTracks) { return; }

  let start = triTrackPtr[tIdx];
  let end = triTrackPtr[tIdx + 1u];
  let nObs = end - start;
  if (nObs < 2u) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }

  // Symmetric 4x4 normal matrix M = sum (a a^T + b b^T)
  var M: array<f32, 16>;
  for (var i = 0u; i < 16u; i++) { M[i] = 0.0; }

  for (var k = start; k < end; k++) {
    let cam = triObsMeta[k];
    let od = triObsData[k];
    let xn = od.x;
    let yn = od.y;

    let R = loadRot(cam);
    let C = camCenters[cam].xyz;
    let t = -mulRotVec(R, C);
    let p0 = vec4f(R.r0, t.x);
    let p1 = vec4f(R.r1, t.y);
    let p2 = vec4f(R.r2, t.z);

    let w = inverseSqrt(1.0 + xn * xn + yn * yn);
    let a = (xn * p2 - p0) * w;
    let b = (yn * p2 - p1) * w;

    for (var r = 0u; r < 4u; r++) {
      let ar = a[r];
      let br = b[r];
      for (var c = r; c < 4u; c++) {
        M[r * 4u + c] += ar * a[c] + br * b[c];
      }
    }
  }

  let sol1 = solveDlt4x4(M);
  if (sol1.w < 0.5) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }
  var X = sol1.xyz;

  // 2nd-pass inlier-only DLT refit when nObs >= 3 and some (not all) observations exceed 1.5x threshold.
  if (nObs >= 3u) {
    let refitThresh = triParams.maxReprojPx * 1.5;
    var inlierCount1 = 0u;
    for (var k = start; k < end; k++) {
      let err1 = obsReprojErr(triObsMeta[k], triObsData[k], X);
      if (err1 <= refitThresh) {
        inlierCount1 += 1u;
      }
    }
    if (inlierCount1 >= 2u && inlierCount1 < nObs) {
      var M2: array<f32, 16>;
      for (var i = 0u; i < 16u; i++) { M2[i] = 0.0; }
      for (var k = start; k < end; k++) {
        let cam = triObsMeta[k];
        let od = triObsData[k];
        let err1 = obsReprojErr(cam, od, X);
        if (err1 > refitThresh) { continue; }

        let xn = od.x;
        let yn = od.y;
        let R = loadRot(cam);
        let C = camCenters[cam].xyz;
        let t = -mulRotVec(R, C);
        let p0 = vec4f(R.r0, t.x);
        let p1 = vec4f(R.r1, t.y);
        let p2 = vec4f(R.r2, t.z);
        let w = inverseSqrt(1.0 + xn * xn + yn * yn);
        let a = (xn * p2 - p0) * w;
        let b = (yn * p2 - p1) * w;
        for (var r = 0u; r < 4u; r++) {
          let ar = a[r];
          let br = b[r];
          for (var c = r; c < 4u; c++) {
            M2[r * 4u + c] += ar * a[c] + br * b[c];
          }
        }
      }
      let sol2 = solveDlt4x4(M2);
      if (sol2.w > 0.5) {
        X = sol2.xyz;
      }
    }
  }

  // Verify positive depth, reprojection error, and minimum triangulation parallax angle over inliers.
  var errSum = 0.0;
  var inlierCount = 0u;
  var ray0 = vec3f(0.0, 0.0, 1.0);
  var rayFar = vec3f(0.0, 0.0, 1.0);
  var minDot = 1.0;

  for (var k = start; k < end; k++) {
    let cam = triObsMeta[k];
    let od = triObsData[k];
    let err = obsReprojErr(cam, od, X);
    if (!(err <= triParams.maxReprojPx)) {
      continue;
    }
    errSum += err;

    let dW = X - camCenters[cam].xyz;
    let dLen = length(dW);
    if (dLen > 1e-6) {
      let ray = dW / dLen;
      if (inlierCount == 0u) {
        ray0 = ray;
        rayFar = ray;
      } else {
        let d0 = dot(ray0, ray);
        let df = dot(rayFar, ray);
        if (d0 < minDot) {
          minDot = d0;
          rayFar = ray;
        }
        if (df < minDot) {
          minDot = df;
        }
      }
    }
    inlierCount += 1u;
  }

  if (inlierCount < 2u || minDot > triParams.minTriangCos) {
    triOutPts[tIdx] = vec4f(0.0, 0.0, 0.0, -1.0);
    return;
  }

  triOutPts[tIdx] = vec4f(X, errSum / f32(inlierCount));
}
`;const Ir=new WeakMap;function nt(n,t,e=!1){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:e?{type:t,hasDynamicOffset:!0}:{type:t}}}async function Ze(n,t,e,r){const i=n.createBindGroupLayout({label:`global-sfm:${e}:bgl`,entries:r}),g=n.createPipelineLayout({label:`global-sfm:${e}:pl`,bindGroupLayouts:[i]}),l=await n.createComputePipelineAsync({label:`global-sfm:${e}`,layout:g,compute:{module:t,entryPoint:e}});return{layout:i,pipeline:l}}function uo(n){const t=Ir.get(n);if(t)return t;const e=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const r=n.createShaderModule({label:"global-sfm-wgsl",code:Ta}),[i,g,l,m,c,f,o,a]=await Promise.all([Ze(n,r,"rotAvgZeroGrad",[nt(0,"uniform",!0),nt(4,"storage"),nt(5,"storage"),nt(6,"storage")]),Ze(n,r,"rotAvgPairGrad",[nt(0,"uniform",!0),nt(1,"storage"),nt(2,"read-only-storage"),nt(3,"read-only-storage"),nt(4,"storage")]),Ze(n,r,"rotAvgAdamStep",[nt(0,"uniform",!0),nt(1,"storage"),nt(4,"storage"),nt(5,"storage"),nt(6,"storage")]),Ze(n,r,"epipolarZeroGrad",[nt(7,"uniform",!0),nt(9,"storage"),nt(4,"storage"),nt(13,"storage"),nt(14,"storage")]),Ze(n,r,"epipolarPairGrad",[nt(7,"uniform",!0),nt(1,"storage"),nt(8,"storage"),nt(10,"read-only-storage"),nt(11,"read-only-storage"),nt(9,"storage"),nt(4,"storage")]),Ze(n,r,"epipolarEdgeGrad",[nt(7,"uniform",!0),nt(1,"storage"),nt(8,"storage"),nt(2,"read-only-storage"),nt(12,"read-only-storage"),nt(9,"storage")]),Ze(n,r,"epipolarAdamStep",[nt(7,"uniform",!0),nt(1,"storage"),nt(8,"storage"),nt(9,"storage"),nt(4,"storage"),nt(13,"storage"),nt(14,"storage")]),Ze(n,r,"triangulateTracks",[nt(15,"uniform"),nt(1,"storage"),nt(8,"storage"),nt(16,"read-only-storage"),nt(17,"read-only-storage"),nt(18,"read-only-storage"),nt(19,"read-only-storage"),nt(20,"storage")])]),s=await n.popErrorScope(),x=await n.popErrorScope();return s||x?(Ir.delete(n),null):{rotAvgZeroGrad:i,rotAvgPairGrad:g,rotAvgAdamStep:l,epipolarZeroGrad:m,epipolarPairGrad:c,epipolarEdgeGrad:f,epipolarAdamStep:o,triangulateTracks:a}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return Ir.delete(n),null}})();return Ir.set(n,e),e}function At(n,t,e,r,i){const g=Math.max(16,Math.ceil(r/16)*16),l=n.createBuffer({label:`global-sfm:${e}`,size:g,usage:i});return t.push(l),l}function ee(n,t,e){e.byteLength!==0&&n.queue.writeBuffer(t,0,e.buffer,e.byteOffset,e.byteLength)}function tr(n,t,e){return n.createBindGroup({layout:t.layout,entries:e.map(([r,i,g])=>({binding:r,resource:g!==void 0?{buffer:i,offset:0,size:g}:{buffer:i}}))})}async function Lr(n,t){await n.mapAsync(GPUMapMode.READ,0,t);const e=new Float32Array(n.getMappedRange(0,t).slice(0));return n.unmap(),e}function mo(n){const t=n.limits?.maxComputeWorkgroupsPerDimension;return typeof t=="number"&&Number.isFinite(t)&&t>0?t:65535}function go(n){if(!(typeof n.pushErrorScope=="function"&&typeof n.popErrorScope=="function"))return async()=>!1;n.pushErrorScope("out-of-memory"),n.pushErrorScope("validation");let e=!0;return async()=>{if(!e)return!1;e=!1;const r=await n.popErrorScope().catch(()=>null),i=await n.popErrorScope().catch(()=>null);return!!(r||i)}}function po(n,t){const e=new Float32Array(t*12);for(let r=0;r<t;r++){const i=r*9,g=r*12;e[g]=n[i],e[g+1]=n[i+1],e[g+2]=n[i+2],e[g+4]=n[i+3],e[g+5]=n[i+4],e[g+6]=n[i+5],e[g+8]=n[i+6],e[g+9]=n[i+7],e[g+10]=n[i+8]}return e}function Wo(n,t){const e=new Float64Array(t*9);for(let r=0;r<t;r++){const i=r*12,g=r*9;e[g]=n[i],e[g+1]=n[i+1],e[g+2]=n[i+2],e[g+3]=n[i+4],e[g+4]=n[i+5],e[g+5]=n[i+6],e[g+6]=n[i+8],e[g+7]=n[i+9],e[g+8]=n[i+10]}return e}function Ko(n,t){const e=new Float32Array(t*4);for(let r=0;r<t;r++)e[r*4]=n[r*3],e[r*4+1]=n[r*3+1],e[r*4+2]=n[r*3+2];return e}function Na(n,t){const e=new Float64Array(t*3);for(let r=0;r<t;r++)e[r*3]=n[r*4],e[r*3+1]=n[r*4+1],e[r*3+2]=n[r*4+2];return e}function Ho(n){const t=n.length,e=new ArrayBuffer(Math.max(16,t*16)),r=new Uint32Array(e),i=new Float32Array(e),g=new Float32Array(Math.max(16,t*12)),l=new Float32Array(Math.max(16,t*4));let m=0,c=0;for(let a=0;a<t;a++){const s=n[a];m+=s.weight;const x=s.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(s.parallaxDeg/2,2))):1;c+=s.weight*x}m=t>0?m/t:1,c=t>0?c/t:1;const f=m>1e-12?1/m:1,o=c>1e-12?1/c:1;for(let a=0;a<t;a++){const s=n[a],x=s.weight*f,y=s.parallaxDeg!==void 0?Math.max(.05,Math.min(1,Math.pow(s.parallaxDeg/2,2))):1,p=s.weight*y*o;r[a*4]=s.idxA,r[a*4+1]=s.idxB,i[a*4+2]=x,i[a*4+3]=0;const v=s.R_ab,d=a*12;g[d]=v[0],g[d+1]=v[1],g[d+2]=v[2],g[d+4]=v[3],g[d+5]=v[4],g[d+6]=v[5],g[d+8]=v[6],g[d+9]=v[7],g[d+10]=v[8];const u=s.t_ab,b=a*4;l[b]=u[0],l[b+1]=u[1],l[b+2]=u[2],l[b+3]=p}return{edgeRecs:e,edgeR:g,edgeT:l}}async function Ga(n,t,e,r,i=0,g=250){if(t<2||r.length===0||g<=0)return{rotations:new Float64Array(e)};const l=await uo(n);if(!l)return null;const m=Math.ceil(t/128),c=Math.ceil(r.length/128),f=mo(n);if(m>f||c>f)return null;const o=[],a=go(n);try{const s=po(e,t),{edgeRecs:x,edgeR:y}=Ho(r),p=s.byteLength,v=At(n,o,"rotMats",p,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),d=At(n,o,"rotEdges",x.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),u=At(n,o,"rotEdgeR",y.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),b=At(n,o,"gradOmega",t*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),h=At(n,o,"rotAdamM",t*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),w=At(n,o,"rotAdamV",t*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=At(n,o,"rotStage",p,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),P=48,S=Math.max(256,n.limits.minUniformBufferOffsetAlignment),I=new ArrayBuffer(g*S),R=.9,B=.999;for(let T=0;T<g;T++){const U=T*S,O=new Uint32Array(I,U,4),N=new Float32Array(I,U+16,8),G=T/Math.max(1,g-1),z=(15-12.5*G)*Math.PI/180,D=.002+.038*.5*(1+Math.cos(Math.PI*G));O[0]=t,O[1]=r.length,O[2]=i,O[3]=0,N[0]=D,N[1]=z,N[2]=R,N[3]=B,N[4]=1/(1-Math.pow(R,T+1)),N[5]=1/(1-Math.pow(B,T+1))}const F=At(n,o,"rotParamU",I.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);ee(n,v,s),ee(n,d,new Uint8Array(x)),ee(n,u,y),ee(n,F,new Uint8Array(I));const _=tr(n,l.rotAvgZeroGrad,[[0,F,P],[4,b],[5,h],[6,w]]),j=tr(n,l.rotAvgPairGrad,[[0,F,P],[1,v],[2,d],[3,u],[4,b]]),M=tr(n,l.rotAvgAdamStep,[[0,F,P],[1,v],[4,b],[5,h],[6,w]]),k=n.createCommandEncoder({label:"global-sfm:rotAvg"}),C=k.beginComputePass();for(let T=0;T<g;T++){const U=[T*S];T===0&&(C.setPipeline(l.rotAvgZeroGrad.pipeline),C.setBindGroup(0,_,U),C.dispatchWorkgroups(m)),C.setPipeline(l.rotAvgPairGrad.pipeline),C.setBindGroup(0,j,U),C.dispatchWorkgroups(c),C.setPipeline(l.rotAvgAdamStep.pipeline),C.setBindGroup(0,M,U),C.dispatchWorkgroups(m)}if(C.end(),k.copyBufferToBuffer(v,0,A,0,p),n.queue.submit([k.finish()]),await a())return null;const L=await Lr(A,p);return{rotations:Wo(L,t)}}catch{return await a(),null}finally{await a();for(const s of o)s.destroy()}}async function za(n,t,e,r,i,g,l,m=0,c=300){const f=l.length>>>2;if(t<2||i.length===0||f===0||c<=0)return{rotations:new Float64Array(e),centers:new Float64Array(r)};const o=await uo(n);if(!o)return null;const a=Math.ceil(t/128),s=Math.ceil(f/128),x=Math.ceil(i.length/128),y=mo(n);if(a>y||s>y||x>y)return null;const p=[],v=go(n);try{const d=po(e,t),u=Ko(r,t),{edgeRecs:b,edgeT:h}=Ho(i),w=d.byteLength,A=u.byteLength,P=At(n,p,"epiRot",w,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),S=At(n,p,"epiCenters",A,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),I=At(n,p,"epiEdges",b.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),R=At(n,p,"epiEdgeT",h.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),B=At(n,p,"epiCorrMeta",g.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),F=At(n,p,"epiCorrRays",l.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),_=At(n,p,"epiGradC",t*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),j=At(n,p,"epiGradO",t*12,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),M=At(n,p,"epiAdamM",t*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),k=At(n,p,"epiAdamV",t*2*16,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),C=At(n,p,"epiRotStage",w,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),L=At(n,p,"epiCenterStage",A,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),T=48,U=Math.max(256,n.limits.minUniformBufferOffsetAlignment),O=new ArrayBuffer(c*U),N=.9,G=.999,z=Math.floor(c*.5);for(let H=0;H<c;H++){const sn=H*U,V=new Uint32Array(O,sn,4),yn=new Float32Array(O,sn+16,8),nn=H<z,In=nn?H/Math.max(1,z-1):(H-z)/Math.max(1,c-z-1),En=nn?.03*(1-.5*In):.008*(1-.75*In),qn=nn?.004*(1-.5*In):.0015*(1-.75*In),tt=nn?.015:.004,tn=nn?12:2.5;V[0]=t,V[1]=f,V[2]=i.length,V[3]=m,yn[0]=En,yn[1]=qn,yn[2]=tt,yn[3]=tn,yn[4]=N,yn[5]=G,yn[6]=1/(1-Math.pow(N,H+1)),yn[7]=1/(1-Math.pow(G,H+1))}const D=At(n,p,"epiParamU",O.byteLength,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);ee(n,P,d),ee(n,S,u),ee(n,I,new Uint8Array(b)),ee(n,R,h),ee(n,B,g),ee(n,F,l),ee(n,D,new Uint8Array(O));const W=tr(n,o.epipolarZeroGrad,[[7,D,T],[9,_],[4,j],[13,M],[14,k]]),E=tr(n,o.epipolarPairGrad,[[7,D,T],[1,P],[8,S],[10,B],[11,F],[9,_],[4,j]]),q=tr(n,o.epipolarEdgeGrad,[[7,D,T],[1,P],[8,S],[2,I],[12,R],[9,_]]),K=tr(n,o.epipolarAdamStep,[[7,D,T],[1,P],[8,S],[9,_],[4,j],[13,M],[14,k]]),$=n.createCommandEncoder({label:"global-sfm:epipolar"}),an=$.beginComputePass();for(let H=0;H<c;H++){const sn=[H*U];H===0&&(an.setPipeline(o.epipolarZeroGrad.pipeline),an.setBindGroup(0,W,sn),an.dispatchWorkgroups(a)),an.setPipeline(o.epipolarPairGrad.pipeline),an.setBindGroup(0,E,sn),an.dispatchWorkgroups(s),an.setPipeline(o.epipolarEdgeGrad.pipeline),an.setBindGroup(0,q,sn),an.dispatchWorkgroups(x),an.setPipeline(o.epipolarAdamStep.pipeline),an.setBindGroup(0,K,sn),an.dispatchWorkgroups(1)}if(an.end(),$.copyBufferToBuffer(P,0,C,0,w),$.copyBufferToBuffer(S,0,L,0,A),n.queue.submit([$.finish()]),await v())return null;const[en,J]=await Promise.all([Lr(C,w),Lr(L,A)]);return{rotations:Wo(en,t),centers:Na(J,t)}}catch{return await v(),null}finally{await v();for(const d of p)d.destroy()}}async function $o(n,t,e,r,i,g,l,m){if(g.numTracks===0||t<2)return new Float32Array(0);const c=await uo(n);if(!c)return null;const f=Math.ceil(g.numTracks/64);if(f>mo(n))return null;const o=[],a=go(n);try{const s=po(e,t),x=Ko(r,t),y=g.obsNormXY,p=g.numTracks*16,v=new ArrayBuffer(32),d=new Uint32Array(v,0,4),u=new Float32Array(v,16,4);d[0]=g.numTracks,d[1]=t,u[0]=l,u[1]=Math.cos(m*Math.PI/180);const b=At(n,o,"triParams",32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),h=At(n,o,"triRot",s.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),w=At(n,o,"triCenters",x.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),A=At(n,o,"triIntr",i.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),P=At(n,o,"triPtr",g.trackPtr.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),S=At(n,o,"triObsMeta",g.obsImg.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),I=At(n,o,"triObsData",y.byteLength,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),R=At(n,o,"triOut",p,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),B=At(n,o,"triStage",p,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST);ee(n,b,new Uint8Array(v)),ee(n,h,s),ee(n,w,x),ee(n,A,i),ee(n,P,g.trackPtr),ee(n,S,g.obsImg),ee(n,I,y);const F=tr(n,c.triangulateTracks,[[15,b],[1,h],[8,w],[16,A],[17,P],[18,S],[19,I],[20,R]]),_=n.createCommandEncoder({label:"global-sfm:triangulate"}),j=_.beginComputePass();return j.setPipeline(c.triangulateTracks.pipeline),j.setBindGroup(0,F),j.dispatchWorkgroups(f),j.end(),_.copyBufferToBuffer(R,0,B,0,p),n.queue.submit([_.finish()]),await a()?null:await Lr(B,p)}catch{return await a(),null}finally{await a();for(const s of o)s.destroy()}}function Br(n){return n[0][0]*(n[1][1]*n[2][2]-n[1][2]*n[2][1])-n[0][1]*(n[1][0]*n[2][2]-n[1][2]*n[2][0])+n[0][2]*(n[1][0]*n[2][1]-n[1][1]*n[2][0])}function qa(n,t,e=1e-12){const r=Br(n);if(!(Math.abs(r)>e))return null;const i=g=>n.map((l,m)=>l.map((c,f)=>f===g?t[m]:c));return[Br(i(0))/r,Br(i(1))/r,Br(i(2))/r]}const Ur=[[3,0,0],[2,1,0],[2,0,1],[1,2,0],[1,1,1],[1,0,2],[0,3,0],[0,2,1],[0,1,2],[0,0,3],[2,0,0],[1,1,0],[1,0,1],[0,2,0],[0,1,1],[0,0,2],[1,0,0],[0,1,0],[0,0,1],[0,0,0]],yo=(n,t,e)=>n*16+t*4+e,Zo=new Map(Ur.map((n,t)=>[yo(...n),t])),Va=Ur.slice(10),Ya=new Int8Array(400).fill(-1);for(let n=0;n<20;n++){const[t,e,r]=Ur[n];for(let i=0;i<20;i++){const[g,l,m]=Ur[i],c=Zo.get(yo(t+g,e+l,r+m));c!==void 0&&(Ya[n*20+i]=c)}}const ze=[[0,0,0],[0,0,0],[0,0,0]],Mr=[0,0,0];function Xa(n,t,e,r){for(let i=0;i<6;i++){const g=t*t,l=e*e,m=r*r,c=t*e,f=t*r,o=e*r,a=g*t,s=g*e,x=g*r,y=t*l,p=c*r,v=t*m,d=l*e,u=l*r,b=e*m,h=m*r;let w=0,A=0,P=0,S=0,I=0,R=0,B=0,F=0,_=0,j=0;for(let k=0;k<10;k++){const C=n[k],L=C[0],T=C[1],U=C[2],O=C[3],N=C[4],G=C[5],z=C[6],D=C[7],W=C[8],E=C[9],q=C[10],K=C[11],$=C[12],an=C[13],en=C[14],J=C[15],H=C[16],sn=C[17],V=C[18],yn=C[19],nn=L*a+T*s+U*x+O*y+N*p+G*v+z*d+D*u+W*b+E*h+q*g+K*c+$*f+an*l+en*o+J*m+H*t+sn*e+V*r+yn,In=3*L*g+2*T*c+2*U*f+O*l+N*o+G*m+2*q*t+K*e+$*r+H,En=T*g+2*O*c+N*f+3*z*l+2*D*o+W*m+K*t+2*an*e+en*r+sn,qn=U*g+N*c+2*G*f+D*l+2*W*o+3*E*m+$*t+en*e+2*J*r+V;j+=nn*nn,B+=In*nn,F+=En*nn,_+=qn*nn,w+=In*In,A+=In*En,P+=In*qn,S+=En*En,I+=En*qn,R+=qn*qn}if(j<1e-30)break;ze[0][0]=w,ze[0][1]=A,ze[0][2]=P,ze[1][0]=A,ze[1][1]=S,ze[1][2]=I,ze[2][0]=P,ze[2][1]=I,ze[2][2]=R,Mr[0]=B,Mr[1]=F,Mr[2]=_;const M=qa(ze,Mr,1e-300);if(!M)break;t-=M[0],e-=M[1],r-=M[2]}return[t,e,r]}function Jo(n){const t=n.length,e=n.map(l=>Float64Array.from(l)),r=Array.from({length:t},(l,m)=>{const c=new Float64Array(t);return c[m]=1,c});for(let l=0;l<60;l++){let m=0;for(let c=0;c<t;c++)for(let f=c+1;f<t;f++)m+=e[c][f]*e[c][f];if(m<1e-30)break;for(let c=0;c<t;c++)for(let f=c+1;f<t;f++){if(Math.abs(e[c][f])<1e-300)continue;const o=(e[f][f]-e[c][c])/(2*e[c][f]),a=Math.sign(o||1)/(Math.abs(o)+Math.sqrt(o*o+1)),s=1/Math.sqrt(a*a+1),x=a*s;for(let y=0;y<t;y++){const p=e[y][c],v=e[y][f];e[y][c]=s*p-x*v,e[y][f]=x*p+s*v}for(let y=0;y<t;y++){const p=e[c][y],v=e[f][y];e[c][y]=s*p-x*v,e[f][y]=x*p+s*v}for(let y=0;y<t;y++){const p=r[y][c],v=r[y][f];r[y][c]=s*p-x*v,r[y][f]=x*p+s*v}}}const i=e.map((l,m)=>l[m]),g=i.map((l,m)=>m).sort((l,m)=>i[l]-i[m]);return{values:g.map(l=>i[l]),vectors:g.map(l=>r.map(m=>m[l]))}}function Wa(n){const t=n.length,e=n.map(f=>Float64Array.from(f));for(let f=1;f<t-1;f++){let o=0,a=f;for(let s=f;s<t;s++)Math.abs(e[s][f-1])>Math.abs(o)&&(o=e[s][f-1],a=s);if(a!==f){for(let s=f-1;s<t;s++){const x=e[a][s];e[a][s]=e[f][s],e[f][s]=x}for(let s=0;s<t;s++){const x=e[s][a];e[s][a]=e[s][f],e[s][f]=x}}if(o!==0)for(a=f+1;a<t;a++){let s=e[a][f-1];if(s!==0){s/=o,e[a][f-1]=s;for(let x=f;x<t;x++)e[a][x]-=s*e[f][x];for(let x=0;x<t;x++)e[x][f]+=s*e[x][a]}}}for(let f=2;f<t;f++)for(let o=0;o<f-1;o++)e[f][o]=0;const r=new Float64Array(t),i=new Float64Array(t);let g=0;for(let f=0;f<t;f++)for(let o=Math.max(f-1,0);o<t;o++)g+=Math.abs(e[f][o]);let l=t-1,m=0;for(;l>=0;){let f=0,o;do{for(o=l;o>=1;o--){const s=Math.abs(e[o-1][o-1])+Math.abs(e[o][o]);if(Math.abs(e[o][o-1])<=1e-15*(s||g)){e[o][o-1]=0;break}}const a=e[l][l];if(o===l)r[l]=a+m,i[l--]=0;else{const s=e[l-1][l-1],x=e[l][l-1]*e[l-1][l];if(o===l-1){const y=.5*(s-a),p=y*y+x,v=Math.sqrt(Math.abs(p)),d=a+m;if(p>=0){const u=y+(y>=0?Math.abs(v):-Math.abs(v));r[l-1]=r[l]=d+u,u&&(r[l]=d-x/u),i[l-1]=i[l]=0}else r[l-1]=r[l]=d+y,i[l-1]=-(i[l]=v);l-=2}else{if(f===60)throw new Error("five-point: QR did not converge");let y=a,p=s,v=x;if(f===10||f===20){m+=a;for(let P=0;P<=l;P++)e[P][P]-=a;const A=Math.abs(e[l][l-1])+Math.abs(e[l-1][l-2]);y=p=.75*A,v=-.4375*A*A}++f;let d,u,b,h,w;for(d=l-2;d>=o;d--){w=e[d][d],h=y-w;const A=p-w;u=(h*A-v)/e[d+1][d]+e[d][d+1],b=e[d+1][d+1]-w-h-A,h=e[d+2][d+1];const P=Math.abs(u)+Math.abs(b)+Math.abs(h);if(u/=P,b/=P,h/=P,d===o)break;const S=Math.abs(e[d][d-1])*(Math.abs(b)+Math.abs(h)),I=Math.abs(u)*(Math.abs(e[d-1][d-1])+Math.abs(w)+Math.abs(e[d+1][d+1]));if(S<=1e-15*I)break}for(let A=d+2;A<=l;A++)e[A][A-2]=0,A!==d+2&&(e[A][A-3]=0);for(let A=d;A<=l-1;A++)if(A!==d){u=e[A][A-1],b=e[A+1][A-1],h=0,A!==l-1&&(h=e[A+2][A-1]);const P=Math.abs(u)+Math.abs(b)+Math.abs(h);if(P!==0)u/=P,b/=P,h/=P;else continue;const S=(u>=0?1:-1)*Math.sqrt(u*u+b*b+h*h);if(S===0)continue;e[A][A-1]=-S*P,u+=S;const I=u/S,R=b/S,B=h/S;b/=u,h/=u;for(let _=A;_<=l;_++)u=e[A][_]+b*e[A+1][_],A!==l-1&&(u+=h*e[A+2][_],e[A+2][_]-=u*B),e[A+1][_]-=u*R,e[A][_]-=u*I;const F=l<A+3?l:A+3;for(let _=o;_<=F;_++)u=I*e[_][A]+R*e[_][A+1],A!==l-1&&(u+=B*e[_][A+2],e[_][A+2]-=u*h),e[_][A+1]-=u*b,e[_][A]-=u}else{const P=(u>=0?1:-1)*Math.sqrt(u*u+b*b+h*h);if(P===0)continue;o!==d&&(e[A][A-1]=-e[A][A-1]),u+=P;const S=u/P,I=b/P,R=h/P;b/=u,h/=u;for(let F=A;F<=l;F++)u=e[A][F]+b*e[A+1][F],A!==l-1&&(u+=h*e[A+2][F],e[A+2][F]-=u*R),e[A+1][F]-=u*I,e[A][F]-=u*S;const B=l<A+3?l:A+3;for(let F=o;F<=B;F++)u=S*e[F][A]+I*e[F][A+1],A!==l-1&&(u+=R*e[F][A+2],e[F][A+2]-=u*h),e[F][A+1]-=u*b,e[F][A]-=u}}}}while(o<l-1)}const c=[];for(let f=0;f<t;f++)Math.abs(i[f])<=1e-9*(1+Math.abs(r[f]))&&c.push(r[f]);return c}const Ka=Array.from({length:10},()=>new Float64Array(10)),Ha=new Int32Array(10),$a=new Float64Array(10),Za=new Float64Array(10);function Ja(n,t){const e=n.length,r=e===10,i=r?Ka:Array.from({length:e},()=>new Float64Array(e));for(let o=0;o<e;o++){const a=n[o],s=i[o];for(let x=0;x<e;x++)s[x]=a[x]-(o===x?t:0)}const g=r?Ha:new Int32Array(e);for(let o=0;o<e;o++)g[o]=o;const l=e-1;let m=!0;for(let o=0;o<l;o++){let a=o,s=o,x=0;for(let v=o;v<e;v++){const d=i[v];for(let u=o;u<e;u++){const b=Math.abs(d[u]);b>x&&(x=b,a=v,s=u)}}if(!(x>1e-14)||!Number.isFinite(x)){m=!1;break}if(a!==o){const v=i[o];i[o]=i[a],i[a]=v}if(s!==o){for(let d=0;d<e;d++){const u=i[d][o];i[d][o]=i[d][s],i[d][s]=u}const v=g[o];g[o]=g[s],g[s]=v}const y=i[o],p=y[o];for(let v=o+1;v<e;v++){const d=i[v],u=d[o]/p;if(u!==0){d[o]=0;for(let b=o+1;b<e;b++)d[b]-=u*y[b]}}}if(m){const o=r?$a:new Float64Array(e);o[l]=1;for(let x=l-1;x>=0;x--){const y=i[x];let p=0;for(let v=x+1;v<e;v++)p+=y[v]*o[v];o[x]=-p/y[x]}const a=r?Za:new Float64Array(e);let s=0;for(let x=0;x<e;x++){const y=o[x];if(!Number.isFinite(y)){m=!1;break}a[g[x]]=y,s+=y*y}if(m&&s>0&&Number.isFinite(s)){const x=1/Math.sqrt(s);for(let y=0;y<e;y++)a[y]*=x;return a}}const c=n.map((o,a)=>o.map((s,x)=>s-(a===x?t:0))),f=Array.from({length:e},(o,a)=>{const s=new Float64Array(e);for(let x=0;x<e;x++){let y=0;for(let p=0;p<e;p++)y+=c[p][a]*c[p][x];s[x]=y}return s});return Jo(f).vectors[0]}const Qa=new Float64Array(45),ni=new Int32Array(9),$r=[new Float64Array(9),new Float64Array(9),new Float64Array(9),new Float64Array(9)],ti=Array.from({length:9},()=>new Float64Array(4)),ei=Array.from({length:9},()=>new Float64Array(10)),ri=new Float64Array(10),oi=new Float64Array(10),ai=Array.from({length:10},()=>new Float64Array(20)),ii=Array.from({length:10},()=>new Float64Array(20)),si=Array.from({length:10},()=>new Float64Array(10));function Ve(n,t,e,r){const i=n[0]*e,g=n[1]*e,l=n[2]*e,m=n[3]*e,c=t[0],f=t[1],o=t[2],a=t[3];r[0]+=i*c,r[1]+=i*f+g*c,r[2]+=i*o+l*c,r[3]+=g*f,r[4]+=g*o+l*f,r[5]+=l*o,r[6]+=i*a+m*c,r[7]+=g*a+m*f,r[8]+=l*a+m*o,r[9]+=m*a}function ir(n,t,e,r){const i=n[0],g=n[1],l=n[2],m=n[3],c=n[4],f=n[5],o=n[6],a=n[7],s=n[8],x=n[9],y=t[0]*e,p=t[1]*e,v=t[2]*e,d=t[3]*e;r[0]+=i*y,r[1]+=i*p+g*y,r[2]+=i*v+l*y,r[3]+=g*p+m*y,r[4]+=g*v+l*p+c*y,r[5]+=l*v+f*y,r[6]+=m*p,r[7]+=m*v+c*p,r[8]+=c*v+f*p,r[9]+=f*v,r[10]+=i*d+o*y,r[11]+=g*d+o*p+a*y,r[12]+=l*d+o*v+s*y,r[13]+=m*d+a*p,r[14]+=c*d+a*v+s*p,r[15]+=f*d+s*v,r[16]+=o*d+x*y,r[17]+=a*d+x*p,r[18]+=s*d+x*v,r[19]+=x*d}function ci(n,t){const e=Qa;for(let i=0;i<5;i++){const g=n[i][0],l=n[i][1],m=t[i][0],c=t[i][1],f=i*9;e[f]=m*g,e[f+1]=m*l,e[f+2]=m,e[f+3]=c*g,e[f+4]=c*l,e[f+5]=c,e[f+6]=g,e[f+7]=l,e[f+8]=1}const r=ni;for(let i=0;i<9;i++)r[i]=i;for(let i=0;i<5;i++){let g=i,l=i,m=0;for(let o=i;o<5;o++){const a=o*9;for(let s=i;s<9;s++){const x=Math.abs(e[a+s]);x>m&&(m=x,g=o,l=s)}}if(!(m>1e-12)||!Number.isFinite(m))return null;if(g!==i){const o=i*9,a=g*9;for(let s=i;s<9;s++){const x=e[o+s];e[o+s]=e[a+s],e[a+s]=x}}if(l!==i){for(let a=0;a<5;a++){const s=a*9,x=e[s+i];e[s+i]=e[s+l],e[s+l]=x}const o=r[i];r[i]=r[l],r[l]=o}const c=i*9,f=1/e[c+i];e[c+i]=1;for(let o=i+1;o<9;o++)e[c+o]*=f;for(let o=0;o<5;o++){if(o===i)continue;const a=o*9,s=e[a+i];if(s!==0){e[a+i]=0;for(let x=i+1;x<9;x++)e[a+x]-=s*e[c+x]}}}for(let i=0;i<4;i++){const g=$r[i];g.fill(0),g[r[5+i]]=1;for(let c=0;c<5;c++)g[r[c]]=-e[c*9+5+i];for(let c=0;c<i;c++){const f=$r[c];let o=0;for(let a=0;a<9;a++)o+=f[a]*g[a];for(let a=0;a<9;a++)g[a]-=o*f[a]}let l=0;for(let c=0;c<9;c++)l+=g[c]*g[c];if(!(l>1e-24)||!Number.isFinite(l))return null;const m=1/Math.sqrt(l);for(let c=0;c<9;c++)g[c]*=m}return $r}function li(n,t){let e=ci(n,t);if(!e){const u=[];for(let h=0;h<5;h++){const[w,A]=n[h],[P,S]=t[h];u.push([P*w,P*A,P,S*w,S*A,S,w,A,1])}const b=Array.from({length:9},(h,w)=>Array.from({length:9},(A,P)=>{let S=0;for(let I=0;I<5;I++)S+=u[I][w]*u[I][P];return S}));e=Jo(b).vectors.slice(0,4)}const r=e[0],i=e[1],g=e[2],l=e[3],m=ti;for(let u=0;u<9;u++){const b=m[u];b[0]=r[u],b[1]=i[u],b[2]=g[u],b[3]=l[u]}const c=ai,f=c[0];f.fill(0);const o=oi;o.fill(0),Ve(m[4],m[8],1,o),Ve(m[5],m[7],-1,o),ir(o,m[0],1,f),o.fill(0),Ve(m[3],m[8],1,o),Ve(m[5],m[6],-1,o),ir(o,m[1],-1,f),o.fill(0),Ve(m[3],m[7],1,o),Ve(m[4],m[6],-1,o),ir(o,m[2],1,f);const a=ei;for(let u=0;u<3;u++)for(let b=u;b<3;b++){const h=a[u*3+b];h.fill(0),Ve(m[u*3],m[b*3],1,h),Ve(m[u*3+1],m[b*3+1],1,h),Ve(m[u*3+2],m[b*3+2],1,h),b!==u&&a[b*3+u].set(h)}const s=ri;for(let u=0;u<10;u++)s[u]=a[0][u]+a[4][u]+a[8][u];let x=1;for(let u=0;u<3;u++){const b=u*3;for(let h=0;h<3;h++){const w=c[x++];w.fill(0),ir(a[b],m[h],2,w),ir(a[b+1],m[3+h],2,w),ir(a[b+2],m[6+h],2,w),ir(s,m[b+h],-1,w)}}const y=ii;for(let u=0;u<10;u++)y[u].set(c[u]);for(let u=0;u<10;u++){let b=u,h=Math.abs(y[u][u]);for(let P=u+1;P<10;P++){const S=Math.abs(y[P][u]);S>h&&(h=S,b=P)}if(h<1e-14)return[];if(b!==u){const P=y[u];y[u]=y[b],y[b]=P}const w=y[u],A=1/w[u];for(let P=u;P<20;P++)w[P]*=A;for(let P=0;P<10;P++){if(P===u)continue;const S=y[P],I=S[u];if(I!==0)for(let R=u;R<20;R++)S[R]-=I*w[R]}}const p=si;for(let u=0;u<10;u++){const b=p[u];b.fill(0);const[h,w,A]=Va[u],P=Zo.get(yo(h+1,w,A));if(P>=10)b[P-10]=1;else{const S=y[P];for(let I=0;I<10;I++)b[I]=-S[10+I]}}const v=[];let d;try{d=Wa(p)}catch{return[]}for(let u=0;u<d.length;u++){const b=Ja(p,d[u]);if(Math.abs(b[9])<1e-12)continue;const h=1/b[9],[w,A,P]=Xa(c,b[6]*h,b[7]*h,b[8]*h),S=new Array(9);let I=0;for(let F=0;F<9;F++){const _=w*r[F]+A*i[F]+P*g[F]+l[F];S[F]=_,I+=_*_}const R=Math.sqrt(I);if(!(R>0)||!Number.isFinite(R))continue;const B=1/R;for(let F=0;F<9;F++)S[F]*=B;v.push(S)}return v}function Oo(n,t,e,r,i){const g=n[0],l=n[1],m=n[2],c=n[3],f=n[4],o=n[5],a=n[6],s=n[7],x=n[8],y=g*t+l*e+m,p=c*t+f*e+o,v=a*t+s*e+x,d=g*r+c*i+a,u=l*r+f*i+s,b=r*y+i*p+v,h=y*y+p*p+d*d+u*u;return h>0?b*b/h:1/0}function fi(n,t,{thresh:e=.001,maxIters:r=400,minIters:i=64,confidence:g=.999,altFrac:l=.9,maxAlternatives:m=4}={}){const c=Math.min(n.length,t.length);if(c<5)return null;const f=e*e,o=new Float64Array(c),a=new Float64Array(c),s=new Float64Array(c),x=new Float64Array(c);for(let B=0;B<c;B++)o[B]=n[B][0],a[B]=n[B][1],s[B]=t[B][0],x[B]=t[B][1];let y=(625341585^c)>>>0;const p=()=>(y=y*1664525+1013904223>>>0,y/2**32);let v=0,d=r;const u=[],b=(B,F)=>Math.abs(B.reduce((_,j,M)=>_+j*F[M],0))>.999,h=(B,F)=>{const _=u.findIndex(j=>b(j.E,B));_>=0?F>u[_].count&&(u[_]={E:B,count:F}):u.push({E:B,count:F}),u.sort((j,M)=>M.count-j.count),u.length>m*2&&(u.length=m*2)},w=new Int32Array(5),A=new Array(5),P=new Array(5);for(let B=0;B<d;B++){let F=0;for(;F<5;){const _=Math.floor(p()*c);let j=!1;for(let M=0;M<F;M++)if(w[M]===_){j=!0;break}j||(w[F]=_,A[F]=n[_],P[F]=t[_],F++)}for(const _ of li(A,P)){let j=0;for(let M=0;M<c;M++)Oo(_,o[M],a[M],s[M],x[M])<=f&&j++;if(j>=l*v&&h(_,j),j>v){v=j;const M=j/c,k=Math.log(1-g)/Math.log(Math.max(1e-12,1-M**5));d=Math.min(r,Math.max(B+1,i,Math.ceil(k)))}}}if(!u.length)return null;const S=u[0].E,I=new Uint8Array(c);for(let B=0;B<c;B++)I[B]=Oo(S,o[B],a[B],s[B],x[B])<=f?1:0;const R=u.filter(B=>B.count>=l*v).slice(0,m);return{E:S,inliers:I,count:v,alternatives:R}}function he(n,t,e){const r=e??new Float64Array(9),i=n[0],g=n[1],l=n[2],m=n[3],c=n[4],f=n[5],o=n[6],a=n[7],s=n[8],x=t[0],y=t[1],p=t[2],v=t[3],d=t[4],u=t[5],b=t[6],h=t[7],w=t[8];return r[0]=i*x+g*v+l*b,r[1]=i*y+g*d+l*h,r[2]=i*p+g*u+l*w,r[3]=m*x+c*v+f*b,r[4]=m*y+c*d+f*h,r[5]=m*p+c*u+f*w,r[6]=o*x+a*v+s*b,r[7]=o*y+a*d+s*h,r[8]=o*p+a*u+s*w,r}function ui(n,t,e){const r=n[0],i=n[1],g=n[2],l=n[3],m=n[4],c=n[5],f=n[6],o=n[7],a=n[8],s=t[0],x=t[1],y=t[2],p=t[3],v=t[4],d=t[5],u=t[6],b=t[7],h=t[8];e[0]=r*s+l*p+f*u,e[1]=r*x+l*v+f*b,e[2]=r*y+l*d+f*h,e[3]=i*s+m*p+o*u,e[4]=i*x+m*v+o*b,e[5]=i*y+m*d+o*h,e[6]=g*s+c*p+a*u,e[7]=g*x+c*v+a*b,e[8]=g*y+c*d+a*h}function Ro(n,t,e){const r=n[0],i=n[1],g=n[2],l=n[3],m=n[4],c=n[5],f=n[6],o=n[7],a=n[8],s=t[0],x=t[1],y=t[2],p=t[3],v=t[4],d=t[5],u=t[6],b=t[7],h=t[8];e[0]=r*s+i*x+g*y,e[1]=r*p+i*v+g*d,e[2]=r*u+i*b+g*h,e[3]=l*s+m*x+c*y,e[4]=l*p+m*v+c*d,e[5]=l*u+m*b+c*h,e[6]=f*s+o*x+a*y,e[7]=f*p+o*v+a*d,e[8]=f*u+o*b+a*h}function oo(n){return n[0]*(n[4]*n[8]-n[5]*n[7])-n[1]*(n[3]*n[8]-n[5]*n[6])+n[2]*(n[3]*n[7]-n[4]*n[6])}function cr(n,t){const e=n[0]*t[0]+n[1]*t[1]+n[2]*t[2]+n[3]*t[3]+n[4]*t[4]+n[5]*t[5]+n[6]*t[6]+n[7]*t[7]+n[8]*t[8],r=Math.max(-1,Math.min(1,(e-1)*.5));return Math.acos(r)}function ao(n,t,e,r,i,g,l,m){const c=m??new Float64Array(9),f=n[0],o=n[1],a=n[2],s=n[3],x=n[4],y=n[5],p=n[6],v=n[7],d=n[8],u=f*t,b=o*t,h=f*e+o*r+a,w=s*t,A=x*t,P=s*e+x*r+y,S=p*t,I=v*t,R=p*e+v*r+d;return c[0]=i*u,c[1]=i*b,c[2]=i*h,c[3]=i*w,c[4]=i*A,c[5]=i*P,c[6]=g*u+l*w+S,c[7]=g*b+l*A+I,c[8]=g*h+l*P+R,c}function bo(n){let t=0;for(let R=0;R<9;R++){const B=Math.abs(n[R]);B>t&&(t=B)}if(!(t>1e-30)||!Number.isFinite(t))return null;const e=1/t,r=new Float64Array(9);for(let R=0;R<9;R++)r[R]=n[R]*e;const i=new Float64Array(9);ui(r,r,i);const g=new Float64Array([1,0,0,0,1,0,0,0,1]);for(let R=0;R<30&&!(Math.abs(i[1])+Math.abs(i[2])+Math.abs(i[5])<=1e-15*(Math.abs(i[0])+Math.abs(i[4])+Math.abs(i[8])+1e-30));R++)for(let F=0;F<3;F++){const _=F===0||F===1?0:1,j=F===0?1:2,M=i[_*3+j];if(Math.abs(M)<=1e-18)continue;const k=i[_*3+_],C=i[j*3+j],L=(C-k)/(2*M),T=L>=0?1/(L+Math.sqrt(1+L*L)):-1/(-L+Math.sqrt(1+L*L)),U=1/Math.sqrt(1+T*T),O=T*U;i[_*3+_]=k-T*M,i[j*3+j]=C+T*M,i[_*3+j]=0,i[j*3+_]=0;const N=3-_-j,G=i[N*3+_],z=i[N*3+j];i[N*3+_]=i[_*3+N]=U*G-O*z,i[N*3+j]=i[j*3+N]=O*G+U*z;for(let D=0;D<3;D++){const W=g[D*3+_],E=g[D*3+j];g[D*3+_]=U*W-O*E,g[D*3+j]=O*W+U*E}}const l=[0,1,2],m=[Math.max(0,i[0]),Math.max(0,i[4]),Math.max(0,i[8])];l.sort((R,B)=>m[B]-m[R]);const c=new Float64Array([Math.sqrt(m[l[0]])*t,Math.sqrt(m[l[1]])*t,Math.sqrt(m[l[2]])*t]),f=new Float64Array(9);for(let R=0;R<3;R++){const B=l[R];f[R]=g[B],f[3+R]=g[3+B],f[6+R]=g[6+B]}oo(f)<0&&(f[2]=-f[2],f[5]=-f[5],f[8]=-f[8]);const o=new Float64Array(9),a=r[0]*f[0]+r[1]*f[3]+r[2]*f[6],s=r[3]*f[0]+r[4]*f[3]+r[5]*f[6],x=r[6]*f[0]+r[7]*f[3]+r[8]*f[6],y=Math.hypot(a,s,x);if(!(y>1e-12))return null;const p=a/y,v=s/y,d=x/y;let u=r[0]*f[1]+r[1]*f[4]+r[2]*f[7],b=r[3]*f[1]+r[4]*f[4]+r[5]*f[7],h=r[6]*f[1]+r[7]*f[4]+r[8]*f[7];const w=u*p+b*v+h*d;u-=w*p,b-=w*v,h-=w*d;const A=Math.hypot(u,b,h);if(!(A>1e-12))return null;u/=A,b/=A,h/=A;const P=v*h-d*b,S=d*u-p*h,I=p*b-v*u;return o[0]=p,o[1]=u,o[2]=P,o[3]=v,o[4]=b,o[5]=S,o[6]=d,o[7]=h,o[8]=I,{U:o,S:c,V:f}}const mi=new Float64Array(3),di=new Float64Array(9);function gi(n,t){let e=0;for(let E=0;E<9;E++){const q=Math.abs(n[E]);q>e&&(e=q)}if(!(e>1e-30)||!Number.isFinite(e))return!1;const r=1/e,i=n[0]*r,g=n[1]*r,l=n[2]*r,m=n[3]*r,c=n[4]*r,f=n[5]*r,o=n[6]*r,a=n[7]*r,s=n[8]*r,x=i*i+m*m+o*o,y=g*g+c*c+a*a,p=l*l+f*f+s*s,v=i*g+m*c+o*a,d=i*l+m*f+o*s,u=g*l+c*f+a*s,b=v*v+d*d+u*u;if(b<=1e-30){let E=Math.max(0,x),q=Math.max(0,y),K=Math.max(0,p);if(E<q){const $=E;E=q,q=$}if(q<K){const $=q;q=K,K=$}if(E<q){const $=E;E=q,q=$}return t[0]=Math.sqrt(E)*e,t[1]=Math.sqrt(q)*e,t[2]=Math.sqrt(K)*e,!0}const h=(x+y+p)/3,w=x-h,A=y-h,P=p-h,S=w*w+A*A+P*P+2*b,I=Math.sqrt(S/6);if(!(I>1e-30)||!Number.isFinite(I)){const E=Math.sqrt(Math.max(0,h))*e;return t[0]=E,t[1]=E,t[2]=E,!0}const R=1/I,B=w*R,F=A*R,_=P*R,j=v*R,M=d*R,k=u*R,C=.5*(B*(F*_-k*k)-j*(j*_-k*M)+M*(j*k-F*M)),L=C<=-1?-1:C>=1?1:C,T=Math.acos(L)/3,U=2*Math.PI/3,O=h+2*I*Math.cos(T),N=h+2*I*Math.cos(T+U),G=3*h-O-N;if(!Number.isFinite(O)||!Number.isFinite(G)||!Number.isFinite(N)){const E=bo(n);return E?(t[0]=E.S[0],t[1]=E.S[1],t[2]=E.S[2],!0):!1}let z=Math.max(0,O),D=Math.max(0,G),W=Math.max(0,N);if(z<D){const E=z;z=D,D=E}if(D<W){const E=D;D=W,W=E}if(z<D){const E=z;z=D,D=E}return t[0]=Math.sqrt(z)*e,t[1]=Math.sqrt(D)*e,t[2]=Math.sqrt(W)*e,!0}function vr(n,t,e){const r=Math.max(t,e,1);return Math.max(.3*r,Math.min(3*r,n))}function pi(n,t){const e=di,r=mi,i=[],g=[];for(let S=0;S<t.length;S++){const I=t[S];if(I.inlierCount<24||I.F.length!==9)continue;const R=n[I.idxA],B=n[I.idxB],F=vr(R.focalPriorPx,R.width,R.height),_=vr(B.focalPriorPx,B.width,B.height);ao(I.F,F,R.cx,R.cy,_,B.cx,B.cy,e);let j=0,M=0;for(let U=0;U<3;U++)for(let O=0;O<3;O++){const N=e[U*3+O];M+=N*N;const G=.5*(N+e[O*3+U]);j+=G*G}const k=M>1e-30?Math.sqrt(j/M):0;if(k<.04)continue;let C=1;const L=Math.min(I.inlierCount,I.inliers.length>>>1);if(L>=1){const U=Math.min(32,L);g.length=0;for(let N=0;N<U;N++){const G=U===L?N:Math.floor(N*L/U),z=I.inliers[G*2],D=I.inliers[G*2+1],W=R.xy[z*2]-B.xy[D*2],E=R.xy[z*2+1]-B.xy[D*2+1];g.push(Math.hypot(W,E))}g.sort((N,G)=>N-G);const O=Math.max(R.width,R.height,B.width,B.height,1);C=g[g.length>>1]/O}const T=Math.max(.01,C)*Math.sqrt(I.inlierCount);i.push({pair:I,pairScore:T,symFrac:k})}if(i.length<4)return 1;i.sort((S,I)=>I.pairScore-S.pairScore);const l=i.slice(0,48),m=S=>{let I=0,R=0;for(let B=0;B<l.length;B++){const F=l[B],_=F.pair,j=n[_.idxA],M=n[_.idxB],k=vr(j.focalPriorPx*S,j.width,j.height),C=vr(M.focalPriorPx*S,M.width,M.height);if(ao(_.F,k,j.cx,j.cy,C,M.cx,M.cy,e),!gi(e,r))continue;const L=r[0],T=r[1],U=L+T;if(!(U>1e-18))continue;const O=Math.abs(L-T)/U,N=_.inlierCount*Math.min(1,F.symFrac/.12);I+=N*O,R+=N}return R===0?1e9:I/R},c=S=>{const I=m(S);if(I>=1e9)return I;const R=Math.log(S);return I+.002*R*R},f=33,o=Math.log(.28),a=Math.log(2.2);let s=0,x=1/0,y=0,p=1/0;const v=new Float64Array(f);for(let S=0;S<f;S++){const I=Math.exp(o+(a-o)*(S/(f-1)));v[S]=I;const R=m(I);R<p&&(p=R,y=S);const B=Math.log(I),F=R>=1e9?R:R+.002*B*B;F<x&&(x=F,s=S)}if(y===0||y===f-1)return 1;let d=v[Math.max(0,s-1)],u=v[Math.min(f-1,s+1)];const b=.5*(Math.sqrt(5)-1);let h=u-b*(u-d),w=d+b*(u-d),A=c(h),P=c(w);for(let S=0;S<16;S++)A<P?(u=w,w=h,P=A,h=u-b*(u-d),A=c(h)):(d=h,h=w,A=P,w=d+b*(u-d),P=c(w));return A<P?h:w}function yi(n,t,e,r,i,g){const l=Math.hypot(n,t,1),m=n/l,c=t/l,f=1/l,o=Math.hypot(e,r,1),a=e/o,s=r/o,x=1/o,y=i[0]*a+i[3]*s+i[6]*x,p=i[1]*a+i[4]*s+i[7]*x,v=i[2]*a+i[5]*s+i[8]*x,d=-(i[0]*g[0]+i[3]*g[1]+i[6]*g[2]),u=-(i[1]*g[0]+i[4]*g[1]+i[7]*g[2]),b=-(i[2]*g[0]+i[5]*g[1]+i[8]*g[2]),h=m*y+c*p+f*v,w=1-h*h;if(!(w>1e-10))return null;const A=d*m+u*c+b*f,P=d*y+u*p+b*v,S=(A-h*P)/w,I=(h*A-P)/w;if(!Number.isFinite(S)||!Number.isFinite(I))return null;const R=S*f,B=I*x;return{zA:R,zB:B,cosAngle:h}}const bi=new Float64Array([0,-1,0,1,0,0,0,0,1]),hi=new Float64Array([0,1,0,-1,0,0,0,0,1]),ko=new Float64Array(9),_o=new Float64Array(9),xi=new Float64Array(9),wi=new Float64Array(9),Je=new Float64Array(3),br=new Float64Array(3);function jo(n,t,e,r,i,g,l,m,c,f,o){const a=o!==void 0?o:bo(n);if(!a)return null;const{U:s,S:x,V:y}=a;if(!(x[0]>1e-15)||x[1]<1e-6*x[0])return null;he(s,bi,ko),he(s,hi,_o);const p=xi,v=wi;if(Ro(ko,y,p),Ro(_o,y,v),oo(p)<0)for(let O=0;O<9;O++)p[O]=-p[O];if(oo(v)<0)for(let O=0;O<9;O++)v[O]=-v[O];const d=Math.hypot(s[2],s[5],s[8]);if(!(d>1e-12))return null;Je[0]=s[2]/d,Je[1]=s[5]/d,Je[2]=s[8]/d,br[0]=-Je[0],br[1]=-Je[1],br[2]=-Je[2];const u=[p,p,v,v],b=[Je,br,Je,br],h=r.length>>1;if(h===0)return null;const w=Math.min(64,h),A=1/i,P=1/m,S=Math.cos(.5*Math.PI/180),I=Math.cos(.1*Math.PI/180);let R=-1,B=-1,F=-1,_=0,j=!1,M=0;const k=new Float64Array(w),C=new Float64Array(w),L=new Float64Array(w),T=[],U=[];for(let O=0;O<4;O++){const N=u[O],G=b[O];let z=0,D=0,W=0;for(let sn=0;sn<w;sn++){const V=Math.floor(sn*h/w),yn=r[V*2],nn=r[V*2+1],In=(t[yn*2]-g)*A,En=(t[yn*2+1]-l)*A,qn=(e[nn*2]-c)*P,tt=(e[nn*2+1]-f)*P,tn=yi(In,En,qn,tt,N,G);if(!tn)continue;k[z]=tn.zA,C[z]=tn.zB,L[z]=tn.cosAngle,z+=1;const Y=Math.abs(tn.cosAngle);Y<=S&&(D+=1),Y<=I&&(W+=1)}const E=D>=8?S:W>0?I:1/0,q=E===S?2:E===I?1:0;let K=0,$=0;T.length=0,U.length=0;for(let sn=0;sn<z;sn++){if(E!==1/0&&Math.abs(L[sn])>E)continue;const V=k[sn],yn=C[sn];$+=1,T.push(V),E===1/0?V>1e-4&&yn>1e-4&&(K+=1,U.push(L[sn])):V>1e-4&&yn>1e-4&&V<1e6&&yn<1e6&&(K+=1,U.push(L[sn]))}const an=$>0?K/$:0,en=an>=.7,J=F>=.7;let H=!1;if(R<0?H=!0:en&&J?q!==R?H=q>R:Math.abs(an-F)<=.02?H=K>B||K===B&&an>F:H=an>F:en!==J?H=en:Math.abs(an-F)<=.02?H=K>B||K===B&&an>F:H=an>F,H)if(R=q,B=K,F=an,_=O,T.length>0?(T.sort((sn,V)=>sn-V),j=T[T.length>>1]>0):j=!1,U.length>0){U.sort((V,yn)=>V-yn);const sn=U[U.length>>1];M=Math.acos(Math.max(-1,Math.min(1,sn)))*180/Math.PI}else M=0}return{R:u[_].slice(),t:b[_].slice(),cheiralityScore:F,medianDepthOk:j,medianParallaxDeg:M}}function ho(n){const t=new Map,e=(r,i,g,l)=>{let m=t.get(r);m||(m=new Map,t.set(r,m)),m.set(i,{R:g,forward:l})};for(const r of n)e(r.idxA,r.idxB,r.R_ab,!0),e(r.idxB,r.idxA,r.R_ab,!1);return t}function er(n,t){if(n.forward)t.set(n.R);else{const e=n.R;t[0]=e[0],t[1]=e[3],t[2]=e[6],t[3]=e[1],t[4]=e[4],t[5]=e[7],t[6]=e[2],t[7]=e[5],t[8]=e[8]}}const Dr=new Float64Array(9),Tr=new Float64Array(9),Nr=new Float64Array(9),Gr=new Float64Array(9),Qo=new Float64Array([1,0,0,0,1,0,0,0,1]);function io(n,t,e,r,i=24){const g=n.get(t),l=n.get(e);if(!g||!l)return{count:0,medianRad:1/0};const m=g.size<l.size?g:l,c=g.size<l.size?l:g,f=[];for(const o of m.keys()){if(o===t||o===e||!c.has(o))continue;const a=l.get(o),s=n.get(o)?.get(t);if(!(!a||!s)&&(er(a,Dr),er(s,Tr),he(Dr,r,Gr),he(Tr,Gr,Nr),f.push(cr(Nr,Qo)),f.length>=i))break}return f.length===0?{count:0,medianRad:1/0}:(f.sort((o,a)=>o-a),{count:f.length,medianRad:f[f.length>>1]})}function vi(n,t,e){const r=()=>typeof performance<"u"?performance.now():Date.now(),i=r(),g=n.length,l=[],m=new Float64Array(9),c=[],f=[];for(let S=0;S<t.length;S++){const I=t[S];if(I.inlierCount<16||I.F.length!==9||I.idxA===I.idxB||I.idxA<0||I.idxB<0||I.idxA>=g||I.idxB>=g)continue;const R=n[I.idxA],B=n[I.idxB],F=e[I.idxA],_=e[I.idxB];ao(I.F,F,R.cx,R.cy,_,B.cx,B.cy,m);const j=bo(m),M=j&&j.S[0]>1e-15?j.S[1]/j.S[0]:0,k=I.inliers.subarray(0,I.inlierCount*2),C=M>1e-6?jo(m,R.xy,B.xy,k,F,R.cx,R.cy,_,B.cx,B.cy,j):null,L=!!(C&&C.medianDepthOk&&(C.cheiralityScore>=.65||M>=.92&&C.cheiralityScore>=.55&&C.medianParallaxDeg<1.5));c.push({pair:I,svRatio:M,decomp:C,pass1Ok:L}),L&&C&&M>=.85&&I.inlierCount>=24&&f.push({idxA:I.idxA,idxB:I.idxB,R_ab:C.R})}const o=ho(f),a=r()-i,s=r();let x=0;const y=5*Math.PI/180,p=96;for(let S=0;S<c.length;S++){const I=c[S],R=I.pair,B=n[R.idxA],F=n[R.idxB],_=e[R.idxA],j=e[R.idxB],M=R.inliers.subarray(0,R.inlierCount*2),k=I.pass1Ok&&I.decomp?io(o,R.idxA,R.idxB,I.decomp.R):{count:0,medianRad:1/0};let C=I.pass1Ok?I.decomp:null;if(!(I.pass1Ok&&I.svRatio>=.7&&k.count>=1&&k.medianRad<=y)&&(!I.pass1Ok||I.svRatio<.85||k.count>0&&k.medianRad>y||k.count===0&&R.inlierCount<30)){x+=1;const U=M.length>>>1,O=Math.min(p,U),N=new Array(O),G=new Array(O),z=1/_,D=1/j;for(let en=0;en<O;en++){const J=O===U?en:Math.floor(en*U/O),H=M[J*2],sn=M[J*2+1];N[en]=[(B.xy[H*2]-B.cx)*z,(B.xy[H*2+1]-B.cy)*z],G[en]=[(F.xy[sn*2]-F.cx)*D,(F.xy[sn*2+1]-F.cy)*D]}const W=B.detectScale,E=F.detectScale,q=en=>typeof en=="number"&&Number.isFinite(en)&&en>0?Math.min(1,en):1,K=Math.min(q(W),q(E)),$=K<1?Math.min(8,1/K):1,an=fi(N,G,{thresh:1.2*$/Math.min(_,j),maxIters:I.pass1Ok?40:60,minIters:I.pass1Ok?12:16,confidence:.99,maxAlternatives:3});if(an&&an.count>=12){const en=an.alternatives.length>0?an.alternatives.map(yn=>yn.E):[an.E];let J=null,H=0,sn=1/0,V=-1;for(const yn of en){const nn=jo(yn,B.xy,F.xy,M,_,B.cx,B.cy,j,F.cx,F.cy);if(!nn||nn.cheiralityScore<.65||!nn.medianDepthOk)continue;const In=io(o,R.idxA,R.idxB,nn.R);(!J||In.count>0&&H===0||In.count>0&&H>0&&(In.medianRad<sn-1e-9||Math.abs(In.medianRad-sn)<=1e-9&&nn.cheiralityScore>V)||In.count===0&&H===0&&nn.cheiralityScore>V)&&(J=nn,H=In.count,sn=In.medianRad,V=nn.cheiralityScore)}J&&(I.pass1Ok&&(k.count>0&&(H===0||k.medianRad<=sn)||I.svRatio>=.85&&!(k.count>0&&H>0&&sn<k.medianRad)||I.svRatio>=.92&&!(k.count>0&&H>0&&sn<k.medianRad-.001))||(C=J))}}C&&l.push({idxA:R.idxA,idxB:R.idxB,R_ab:C.R,t_ab:C.t,inliers:M,weight:R.inlierCount*C.cheiralityScore,cheiralityScore:C.cheiralityScore,parallaxDeg:C.medianParallaxDeg})}const v=r()-s,d=r(),u=Ii(g,l,10*Math.PI/180),b=r()-d,h=na(g,u),w=h.length>0?h[0]:[],A=new Uint8Array(g);for(const S of w)A[S]=1;return{edges:u.filter(S=>A[S.idxA]&&A[S.idxB]),componentImages:w,timing:{pass1Ms:a,pass2Ms:v,repairCount:x,pruneMs:b}}}function Lo(n,t,e,r){let i=n.get(t);i||(i=new Map,n.set(t,i)),i.set(e,{R:r,forward:!0});let g=n.get(e);g||(g=new Map,n.set(e,g)),g.set(t,{R:r,forward:!1})}function Pi(n,t,e,r,i=5){if(!n.get(t)||!n.has(e))return{found:!1,errRad:1/0};const l=new Map([[t,0]]),m=[{node:t,depth:0,R:new Float64Array([1,0,0,0,1,0,0,0,1])}],c=new Float64Array(9);let f=0,o=i+1,a=1/0;for(;f<m.length;){const s=m[f++];if(s.depth>=o||s.depth>=i)continue;const x=n.get(s.node);if(!x)continue;const y=s.depth+1;for(const[p,v]of x){if(p===s.node)continue;if(p===e){er(v,c);const u=he(c,s.R),b=cr(u,r);y<o?(o=y,a=b):b<a&&(a=b);continue}if(y>=i||y>=o)continue;const d=l.get(p);if(d===void 0)l.set(p,y),er(v,c),m.push({node:p,depth:y,R:he(c,s.R)});else if(d===y){const b=n.get(p)?.get(e);if(b&&y+1<=o&&y+1<=i){er(v,c);const h=he(c,s.R);er(b,c);const w=cr(he(c,h),r);y+1<o?(o=y+1,a=w):w<a&&(a=w)}}}}return a<1/0?{found:!0,errRad:a}:{found:!1,errRad:1/0}}function na(n,t){const e=Array.from({length:n},()=>[]);for(let g=0;g<t.length;g++){const l=t[g];l.idxA<0||l.idxB<0||l.idxA>=n||l.idxB>=n||(e[l.idxA].push(l.idxB),e[l.idxB].push(l.idxA))}const r=new Uint8Array(n),i=[];for(let g=0;g<n;g++){if(r[g]||e[g].length===0)continue;const l=[g];r[g]=1;const m=[];for(;l.length>0;){const c=l.pop();m.push(c);for(const f of e[c])r[f]||(r[f]=1,l.push(f))}m.sort((c,f)=>c-f),i.push(m)}return i.sort((g,l)=>l.length-g.length),i}function Ai(n){const t=new Map,e=(r,i,g,l,m)=>{let c=t.get(r);c||(c=new Map,t.set(r,c)),c.set(i,{R:g,forward:l,weight:m})};for(const r of n)e(r.idxA,r.idxB,r.R_ab,!0,r.weight),e(r.idxB,r.idxA,r.R_ab,!1,r.weight);return t}function Si(n,t,e){n.get(t)?.delete(e),n.get(e)?.delete(t)}function Zr(n,t,e){const r=n.get(t.idxA),i=n.get(t.idxB);if(!r||!i)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};const g=r.size<i.size?r:i,l=r.size<i.size?i:r,m=[];let c=0,f=0,o=0,a=1/0;for(const y of g.keys()){if(y===t.idxA||y===t.idxB||!l.has(y))continue;const p=i.get(y),v=n.get(y)?.get(t.idxA);if(!p||!v)continue;er(p,Dr),er(v,Tr),he(Dr,t.R_ab,Gr),he(Tr,Gr,Nr);const d=cr(Nr,Qo),u=Math.min(p.weight,v.weight);m.push({err:d,tw:u}),c+=u,d<=e&&(f+=u,o+=1),d<a&&(a=d)}if(m.length===0)return{count:0,wMed:1/0,goodCnt:0,goodFrac:0,minErr:1/0};m.sort((y,p)=>y.err-p.err);let s=0,x=m[m.length-1].err;for(let y=0;y<m.length;y++)if(s+=m[y].tw,s>=c*.5){x=m[y].err;break}return{count:m.length,wMed:x,goodCnt:o,goodFrac:f/Math.max(1e-9,c),minErr:a}}function Ii(n,t,e){if(t.length<3)return t;const r=22*Math.PI/180,i=[],g=[],l=[],m=new Map,c=new Int32Array(n);for(let u=0;u<n;u++)c[u]=u;const f=u=>{let b=u;for(;c[b]!==b;)b=c[b];let h=u;for(;c[h]!==b;){const w=c[h];c[h]=b,h=w}return b},o=(u,b)=>{const h=f(u),w=f(b);return h===w?!1:(c[w]=h,!0)},a=new Set(t),s=Ai(t),x=new Map,y=(u,b)=>u<b?u*n+b:b*n+u,p=new Map;for(const u of t)x.set(y(u.idxA,u.idxB),u),p.set(u,Zr(s,u,e));const v=e*1.2;for(let u=0;u<t.length;u++){let b=null,h=null;for(const B of a){const F=p.get(B);if(F.count===0||F.wMed<=e)continue;F.goodCnt===0&&F.minErr>v&&(!b||F.minErr>b.st.minErr+1e-9||Math.abs(F.minErr-b.st.minErr)<=1e-9&&B.weight<b.e.weight)&&(b={e:B,st:F});const _=(1-F.goodFrac)*100+F.wMed*180/Math.PI-Math.min(20,Math.log2(Math.max(1,B.weight)));(!h||_>h.score+1e-9||Math.abs(_-h.score)<=1e-9&&B.weight<h.e.weight)&&(h={e:B,st:F,score:_})}const w=b??h;if(!w)break;const A=w.e.idxA,P=w.e.idxB,S=[],I=s.get(A),R=s.get(P);if(I&&R){const B=I.size<R.size?I:R,F=I.size<R.size?R:I;for(const _ of B.keys())_!==A&&_!==P&&F.has(_)&&S.push(_)}a.delete(w.e),p.delete(w.e),Si(s,A,P),m.set(w.e,w.st.wMed),g.push(w.e);for(let B=0;B<S.length;B++){const F=S[B],_=x.get(y(A,F));_&&a.has(_)&&p.set(_,Zr(s,_,e));const j=x.get(y(P,F));j&&a.has(j)&&p.set(j,Zr(s,j,e))}}for(const u of a){const b=p.get(u);b.count>0?(m.set(u,b.wMed),i.push(u),o(u.idxA,u.idxB)):l.push(u)}const d=u=>{const b=u.inliers.length>>>1;return b===0||b>=40&&u.cheiralityScore>=.65||b>=24&&u.cheiralityScore>=.75};if(l.length>0){const u=ho(i);l.sort((h,w)=>w.weight-h.weight);const b=e*1.5;for(const h of l){const w=Pi(u,h.idxA,h.idxB,h.R_ab,5);w.found?(m.set(h,w.errRad),w.errRad<=b?(i.push(h),Lo(u,h.idxA,h.idxB,h.R_ab),o(h.idxA,h.idxB)):g.push(h)):d(h)?(i.push(h),Lo(u,h.idxA,h.idxB,h.R_ab),o(h.idxA,h.idxB)):(m.set(h,Math.PI),g.push(h))}}if(g.length>0){const u=g.filter(b=>(m.get(b)??1/0)<=r&&d(b));u.sort((b,h)=>{const w=Math.floor((m.get(b)??Math.PI)*180/Math.PI/3),A=Math.floor((m.get(h)??Math.PI)*180/Math.PI/3);return w!==A?w-A:h.weight-b.weight});for(const b of u)o(b.idxA,b.idxB)&&i.push(b)}return i.length>0?i:t}function Bi(n,t){const e=new Float64Array(n*9),r=new Float64Array(n*3),i=new Uint8Array(n);for(let P=0;P<n;P++)e[P*9]=1,e[P*9+4]=1,e[P*9+8]=1;if(t.length===0||n===0)return{rotations:e,centers:r,registered:i,componentImages:[],anchorIdx:0};const g=ho(t),l=Array.from({length:n},()=>[]),m=new Float64Array(n);for(const P of t){const S=io(g,P.idxA,P.idxB,P.R_ab),I=S.count>0?1/(1+S.medianRad*180/Math.PI/2):.35,R=P.parallaxDeg!==void 0?Math.max(.15,Math.min(1,P.parallaxDeg/2)):1,B=P.weight*I*R;l[P.idxA].push({to:P.idxB,edge:P,forward:!0,mstScore:B}),l[P.idxB].push({to:P.idxA,edge:P,forward:!1,mstScore:B}),m[P.idxA]+=B,m[P.idxB]+=B}let c=0,f=-1;for(let P=0;P<n;P++)m[P]>f&&(f=m[P],c=P);const o=[c];i[c]=1;const a=new Float64Array(n).fill(-1),s=new Array(n).fill(null),x=new Int32Array(n).fill(-1),y=P=>{for(const S of l[P])i[S.to]||S.mstScore>a[S.to]&&(a[S.to]=S.mstScore,s[S.to]=S,x[S.to]=P)};y(c);const p=new Float64Array(9),v=new Float64Array(9);for(;;){let P=-1,S=-1;for(let k=0;k<n;k++)!i[k]&&a[k]>S&&(S=a[k],P=k);if(P<0)break;const I=x[P],R=s[P],B=R.edge,F=e.subarray(I*9,I*9+9),_=r[I*3],j=r[I*3+1],M=r[I*3+2];if(R.forward){he(B.R_ab,F,p),e.set(p,P*9);const k=B.t_ab;r[P*3]=_-(p[0]*k[0]+p[3]*k[1]+p[6]*k[2]),r[P*3+1]=j-(p[1]*k[0]+p[4]*k[1]+p[7]*k[2]),r[P*3+2]=M-(p[2]*k[0]+p[5]*k[1]+p[8]*k[2])}else{const k=B.R_ab;v[0]=k[0],v[1]=k[3],v[2]=k[6],v[3]=k[1],v[4]=k[4],v[5]=k[7],v[6]=k[2],v[7]=k[5],v[8]=k[8],he(v,F,p),e.set(p,P*9);const C=B.t_ab;r[P*3]=_+(F[0]*C[0]+F[3]*C[1]+F[6]*C[2]),r[P*3+1]=j+(F[1]*C[0]+F[4]*C[1]+F[7]*C[2]),r[P*3+2]=M+(F[2]*C[0]+F[5]*C[1]+F[8]*C[2])}i[P]=1,o.push(P),y(P)}let d=0,u=0,b=0;for(const P of o)d+=r[P*3],u+=r[P*3+1],b+=r[P*3+2];const h=o.length;d/=h,u/=h,b/=h;let w=0;for(const P of o){const S=r[P*3]-d,I=r[P*3+1]-u,R=r[P*3+2]-b;r[P*3]=S,r[P*3+1]=I,r[P*3+2]=R,w+=S*S+I*I+R*R}const A=Math.sqrt(w/Math.max(1,h));if(A>1e-12){const P=1/A;for(const S of o)r[S*3]*=P,r[S*3+1]*=P,r[S*3+2]*=P}return{rotations:e,centers:r,registered:i,componentImages:o,anchorIdx:c}}const Mi=8e4;function ta(n,t,e,r,i=Mi,g){const l=n.length,m=new Uint32Array(l+1);for(let M=0;M<l;M++)m[M+1]=m[M]+(n[M].xy.length>>>1);const c=m[l];if(c===0||t.length===0)return Cr();const f=new Int32Array(c).fill(-1),o=new Uint8Array(c),a=[],s=M=>{f[M]===-1&&(f[M]=M,a.push(M))},x=M=>{let k=M;for(;f[k]!==k;)k=f[k];let C=M;for(;f[C]!==k;){const L=f[C];f[C]=k,C=L}return k},y=(M,k)=>{const C=x(M),L=x(k);C!==L&&(o[C]<o[L]?f[C]=L:o[C]>o[L]?f[L]=C:(f[L]=C,o[C]+=1))},p=new Uint32Array(c);for(let M=0;M<l;M++)p.fill(M,m[M],m[M+1]);for(let M=0;M<t.length;M++){const k=t[M];if(!r[k.idxA]||!r[k.idxB])continue;const C=m[k.idxA],L=m[k.idxB],T=n[k.idxA].xy.length>>>1,U=n[k.idxB].xy.length>>>1,O=k.inliers;for(let N=0;N<O.length;N+=2){const G=O[N],z=O[N+1];if(G>=T||z>=U)continue;const D=C+G,W=L+z;s(D),s(W),y(D,W)}}if(a.length===0)return Cr();const v=new Map;for(let M=0;M<a.length;M++){const k=a[M],C=x(k);let L=v.get(C);L?L.push(k):(L=[k],v.set(C,L))}const d=[],u=new Int32Array(l),b=new Int32Array(l);let h=0;for(const M of v.values()){if(M.length<2)continue;if(M.length===2){p[M[0]]!==p[M[1]]&&d.push(M);continue}h+=1;let k=!1;for(let L=0;L<M.length;L++){const T=p[M[L]];u[T]===h?(b[T]=h,k=!0):u[T]=h}if(!k){d.push(M);continue}const C=[];for(let L=0;L<M.length;L++)b[p[M[L]]]!==h&&C.push(M[L]);C.length>=2&&d.push(C)}if(d.length===0)return Cr();let w=d;if(d.length>i){const M=new Int32Array(d.length),k=new Int32Array(d.length);for(let C=0;C<d.length;C++){k[C]=C;const L=d[C];let T=p[L[0]],U=T;for(let O=1;O<L.length;O++){const N=p[L[O]];N<T&&(T=N),N>U&&(U=N)}M[C]=U-T}k.sort((C,L)=>{const T=d[L].length-d[C].length;return T!==0?T:M[L]-M[C]}),w=new Array(i);for(let C=0;C<i;C++)w[C]=d[k[C]]}let A=0;for(let M=0;M<w.length;M++)A+=w[M].length;const P=w.length,S=new Uint32Array(P+1),I=new Uint32Array(A),R=new Float32Array(A*2),B=new Float32Array(A*2),F=new Uint32Array(A);let _=0,j=0;for(let M=0;M<P;M++){const k=w[M],C=j;for(let L=0;L<k.length;L++){const T=k[L],U=p[T],O=T-m[U],N=n[U].xy,G=N[O*2],z=N[O*2+1];let D,W;if(g){const E=g(U,G,z);if(!E)continue;D=E[0],W=E[1]}else{const E=1/e[U];D=(G-n[U].cx)*E,W=(z-n[U].cy)*E}I[j]=U,F[j]=O,B[j*2]=G,B[j*2+1]=z,R[j*2]=D,R[j*2+1]=W,j+=1}j-C>=2?(S[_]=C,_+=1):j=C}return _===0?Cr():(S[_]=j,{numTracks:_,numObs:j,trackPtr:_===P?S:S.subarray(0,_+1),obsImg:j===A?I:I.subarray(0,j),obsNormXY:j===A?R:R.subarray(0,j*2),obsPxXY:j===A?B:B.subarray(0,j*2),obsKp:j===A?F:F.subarray(0,j)})}function Cr(){return{numTracks:0,numObs:0,trackPtr:new Uint32Array(1),obsImg:new Uint32Array(0),obsNormXY:new Float32Array(0),obsPxXY:new Float32Array(0),obsKp:new Uint32Array(0)}}const hr={rotAvgIters:250,epipolarIters:300,minTriangAngleDeg:1.5,maxReprojPx:4,focalSearch:!0};function Ci(n){const t=[];for(let r=0;r<n.length;r++){const i=n[r].detectScale;typeof i=="number"&&Number.isFinite(i)&&i>0&&t.push(Math.min(1,i))}if(t.length===0)return 1;t.sort((r,i)=>r-i);const e=t[t.length>>1];return e<.99?Math.min(4,1/e):1}function Uo(n){if(!n.allFinite)return{accepted:!1,reason:"Non-finite camera pose or 3D point"};if(n.covisComponents!==void 0&&n.covisComponents>1)return{accepted:!1,reason:`3D covisibility graph is disconnected into ${n.covisComponents} components`};if(n.multiViewScaleComponents!==void 0&&n.multiViewScaleComponents>1)return{accepted:!1,reason:`3+-view scale covisibility graph is disconnected into ${n.multiViewScaleComponents} multi-camera components`};if(n.hasBogusIntrinsics===!0)return{accepted:!1,reason:"Bogus camera intrinsics or excessive radial distortion"};if((n.wideBaselineChecked??0)>=10&&n.baselineAgreementFrac!==void 0&&!(n.baselineAgreementFrac>=.55))return{accepted:!1,reason:`Pose-graph baseline direction agreement too low (${(n.baselineAgreementFrac*100).toFixed(1)}% < 55%)`};if((n.checkedEdges??0)>=3){if(n.medianEdgeRotErrDeg!==void 0&&!(n.medianEdgeRotErrDeg<=6))return{accepted:!1,reason:`Pose-graph rotation residual too high (median=${n.medianEdgeRotErrDeg.toFixed(2)}°)`};if(n.edgeAgreementFrac!==void 0&&!(n.edgeAgreementFrac>=.7))return{accepted:!1,reason:`Pose-graph edge agreement too low (${(n.edgeAgreementFrac*100).toFixed(1)}% < 70%)`}}if(n.totalImages!==void 0&&n.totalImages>=6){const i=Math.floor(.5*n.totalImages);if(n.registered<i)return{accepted:!1,reason:`Primary model registered ${n.registered}/${n.totalImages} below 50% gate (${i})`};const g=Math.floor(.7*n.totalImages),l=n.totalRegisteredWithSecondary??n.registered;if(l<g)return{accepted:!1,reason:`Registered ${l}/${n.totalImages} below 70% total-image gate (${g})`}}const t=Math.max(3,Math.floor(.85*n.largestComponent));if(n.registered<t)return{accepted:!1,reason:`Registered ${n.registered}/${n.largestComponent} below 85% gate (${t})`};const e=Math.max(50,n.registered*25);if(n.points3D<e)return{accepted:!1,reason:`3D points ${n.points3D} below minimum gate (${e})`};const r=n.reprojScaleFactor&&n.reprojScaleFactor>1?n.reprojScaleFactor:1;return!(n.medianReprojPx<=2*r)||!(n.meanReprojPx<=3.5*r)?{accepted:!1,reason:`Reprojection error too high (median=${n.medianReprojPx.toFixed(2)}px, mean=${n.meanReprojPx.toFixed(2)}px)`}:{accepted:!0}}function Do(n){switch(n){case"pinhole":return dn.SIMPLE_PINHOLE;case"radial2":return dn.RADIAL;case"opencv":case"full_opencv":return dn.OPENCV;default:return dn.SIMPLE_RADIAL}}function Fi(n,t){const e=t??"auto",r=new Map,i=new Int32Array(n.length),g=[];for(let m=0;m<n.length;m++){const c=n[m],f=e==="per-image"?`img:${c.uuid}`:e==="shared"?c.cameraGroupKey??`dim:${c.width}x${c.height}`:c.cameraGroupKey??(c.sensorId!==null&&c.sensorId!==void 0?`sensor:${String(c.sensorId)}`:`dim:${c.width}x${c.height}`);let o=r.get(f);if(o===void 0)o=g.length,r.set(f,o),g.push({groupKey:f,sensorId:e==="per-image"?null:c.sensorId??null,width:c.width,height:c.height,cxSum:c.cx,cySum:c.cy,fSum:c.focalPriorPx,imageIndices:[m]});else{const a=g[o];a.sensorId!==(c.sensorId??null)&&(a.sensorId=null),a.cxSum+=c.cx,a.cySum+=c.cy,a.fSum+=c.focalPriorPx,a.imageIndices.push(m)}i[m]=o}const l=g.map(m=>{const c=m.imageIndices.length;return{groupKey:m.groupKey,sensorId:m.sensorId,width:m.width,height:m.height,cx:m.cxSum/c,cy:m.cySum/c,focalPriorPx:m.fSum/c,imageIndices:m.imageIndices}});return{numCameras:l.length,imageCamera:i,camMeta:l}}function Ei(n,t){const e=new Map;for(const i of t)i.sensorId!==null&&i.sensorId!==void 0&&e.set(i.sensorId,(e.get(i.sensorId)??0)+1);const r=[];for(let i=0;i<n.numCameras;i++){const g=n.cameraModel[i],l=i*Wn;let m=0,c=0,f=0,o=0;if(g===dn.SIMPLE_RADIAL)m=n.cameraParams[l+3];else if(g===dn.RADIAL)m=n.cameraParams[l+3],c=n.cameraParams[l+4];else if(g===dn.OPENCV)m=n.cameraParams[l+4],c=n.cameraParams[l+5],f=n.cameraParams[l+6],o=n.cameraParams[l+7];else continue;if(Math.abs(m)===0&&Math.abs(c)===0&&Math.abs(f)===0&&Math.abs(o)===0)continue;const a=t[i],s={...Number.isFinite(m)&&m!==0?{k1:m}:{},...Number.isFinite(c)&&c!==0?{k2:c}:{},...Number.isFinite(f)&&f!==0?{p1:f}:{},...Number.isFinite(o)&&o!==0?{p2:o}:{}};if(Object.keys(s).length===0)continue;const x=a&&a.sensorId!==null&&a.sensorId!==void 0&&(e.get(a.sensorId)??0)>1;if(a&&a.sensorId!==null&&a.sensorId!==void 0&&!x)r.push({sensorId:a.sensorId,...a.groupKey?{cameraGroupKey:a.groupKey}:{},full:!0,...s});else if(a)for(const y of a.imageIndices)n.registered[y]&&r.push({sensorId:a.sensorId??null,...a.groupKey?{cameraGroupKey:a.groupKey}:{},imageUuid:n.imageUuids[y],full:!0,...s})}return r}function so(n){return{status:"rejected",reason:n,cameras:[],points:{pos:new Float64Array(0),col:null,colorMask:null,viewUuids:[],vcount:new Uint32Array(0),vcam:new Uint32Array(0),vkp:new Uint32Array(0),vx:null,vy:null},summary:{solver:"fastmap-gpu",rejected:!0,reason:n},secondaryModels:[]}}function Qe(n,t){return{accepted:!1,rejectReason:n,result:so(n),stats:{registered:t.registered??0,largestComponent:t.largestComponent??0,points3D:t.points3D??0,medianReprojPx:t.medianReprojPx??1/0,meanReprojPx:t.meanReprojPx??1/0,focalScale:t.focalScale,stageMs:t.stageMs}}}function Oi(n,t,e,r,i,g){const l=t*Wn;n.fill(0,l,l+Wn),e===dn.OPENCV?(n[l]=r,n[l+1]=r,n[l+2]=i,n[l+3]=g):(n[l]=r,n[l+1]=i,n[l+2]=g)}function Ri(n,t,e,r,i,g,l,m,c,f,o){const a=n.length,{numCameras:s,imageCamera:x,camMeta:y}=Fi(n,o),p=new Int32Array(s),v=new Uint8Array(s),d=new Int32Array(s),u=new Int32Array(s),b=new Int32Array(s),h=new Float64Array(s*Wn),w=Go(f);for(let D=0;D<s;D++){const W=y[D];let E=0;for(const K of W.imageIndices)E+=t[K];const q=E/W.imageIndices.length;p[D]=D+1,v[D]=f,d[D]=w,u[D]=W.width,b[D]=W.height,Oi(h,D,f,q,W.cx,W.cy)}const A=new Int32Array(a),P=new Array(a),S=new Array(a),I=new Int32Array(a),R=new Float64Array(a*3),B=new Int32Array(a+1);for(let D=0;D<a;D++){const W=n[D];A[D]=D+1,P[D]=W.uuid,S[D]=W.uuid,I[D]=i[D]?0:-1;const E=D*9,q=D*3,K=r[q],$=r[q+1],an=r[q+2];R[q]=-(e[E]*K+e[E+1]*$+e[E+2]*an),R[q+1]=-(e[E+3]*K+e[E+4]*$+e[E+5]*an),R[q+2]=-(e[E+6]*K+e[E+7]*$+e[E+8]*an),B[D+1]=B[D]+(W.xy.length>>>1)}const F=B[a],_=new Float64Array(F*2),j=new Int32Array(F);for(let D=0;D<a;D++){const W=n[D].xy,E=B[D],q=W.length>>>1;for(let K=0;K<q;K++)_[(E+K)*2]=W[K*2],_[(E+K)*2+1]=W[K*2+1],j[E+K]=D}const M=new Int32Array(F).fill(-1),k=new Int32Array(g.numTracks).fill(-1),C=[],L=[],T=[],U=new Float64Array(2),O=m*2;for(let D=0;D<g.numTracks;D++){if(!(l[D*4+3]>=0))continue;const W=l[D*4],E=l[D*4+1],q=l[D*4+2];if(!Number.isFinite(W)||!Number.isFinite(E)||!Number.isFinite(q))continue;const K=g.trackPtr[D],$=g.trackPtr[D+1],an=[];let en=0,J=0,H=0,sn=0;for(let yn=K;yn<$;yn++){const nn=g.obsImg[yn],In=g.obsKp[yn],En=B[nn]+In,qn=nn*9,tt=nn*3,tn=e[qn]*W+e[qn+1]*E+e[qn+2]*q+R[tt],Y=e[qn+3]*W+e[qn+4]*E+e[qn+5]*q+R[tt+1],pn=e[qn+6]*W+e[qn+7]*E+e[qn+8]*q+R[tt+2],An=x[nn];if(!Ie(h,An,v[An],tn,Y,pn,U,0))continue;const _n=Math.hypot(U[0]-_[En*2],U[1]-_[En*2+1]);if(!Number.isFinite(_n)||_n>O)continue;an.push(yn);const Dn=n[nn].rgb;Dn&&In*3+2<Dn.length&&(en+=Dn[In*3],J+=Dn[In*3+1],H+=Dn[In*3+2],sn+=1)}if(an.length<2)continue;const V=C.length/3;k[D]=V,C.push(W,E,q);for(let yn=0;yn<an.length;yn++){const nn=an[yn];M[B[g.obsImg[nn]]+g.obsKp[nn]]=V}sn>0?(L.push(Math.round(en/sn),Math.round(J/sn),Math.round(H/sn)),T.push(1)):(L.push(180,180,180),T.push(0))}const N=C.length/3,G=new Uint8Array(N).fill(1);return{state:{numCameras:s,cameraIds:p,cameraModel:v,cameraColmapModelId:d,cameraWidth:u,cameraHeight:b,cameraParams:h,initialParams:new Float64Array(h),numImages:a,imageIds:A,imageNames:P,imageUuids:S,imageCamera:x,registered:new Uint8Array(i),rotation:new Float64Array(e),translation:R,component:I,imageOffset:B,numKeypoints:F,xy:_,imageOf:j,pointOf:M,rays:new Float64Array(F*3),raysDirty:!0,corrPtr:new Int32Array(F+1),corrTarget:new Int32Array(0),pairImages:new Int32Array(0),matchPtr:new Int32Array(1),matchKpA:new Int32Array(0),matchKpB:new Int32Array(0),pointCount:N,xyz:Float64Array.from(C),rgb:Uint8Array.from(L),hasColor:Uint8Array.from(T),alive:G,pixelCenterOffset:0,maxAngleErrorRad:2*Math.PI/180,minTriangulationAngleRad:c*Math.PI/180,maxReprojectionErrorPx:m},imgOffset:B,trackToPt:k,camMeta:y}}function Jr(n,t){const e=new Uint8Array(n.numImages);e[t]=1;const r=t*9,i=t*3,g=-(n.rotation[r]*n.translation[i]+n.rotation[r+3]*n.translation[i+1]+n.rotation[r+6]*n.translation[i+2]),l=-(n.rotation[r+1]*n.translation[i]+n.rotation[r+4]*n.translation[i+1]+n.rotation[r+7]*n.translation[i+2]),m=-(n.rotation[r+2]*n.translation[i]+n.rotation[r+5]*n.translation[i+1]+n.rotation[r+8]*n.translation[i+2]);let c=-1,f=-1,o=0;for(let a=0;a<n.numImages;a++){if(a===t||!n.registered[a])continue;const s=a*9,x=a*3,y=-(n.rotation[s]*n.translation[x]+n.rotation[s+3]*n.translation[x+1]+n.rotation[s+6]*n.translation[x+2]),p=-(n.rotation[s+1]*n.translation[x]+n.rotation[s+4]*n.translation[x+1]+n.rotation[s+7]*n.translation[x+2]),v=-(n.rotation[s+2]*n.translation[x]+n.rotation[s+5]*n.translation[x+1]+n.rotation[s+8]*n.translation[x+2]),d=y-g,u=p-l,b=v-m,h=d*d+u*u+b*b;if(h>f){f=h,c=a;const w=n.rotation[s]*d+n.rotation[s+1]*u+n.rotation[s+2]*b,A=n.rotation[s+3]*d+n.rotation[s+4]*u+n.rotation[s+5]*b,P=n.rotation[s+6]*d+n.rotation[s+7]*u+n.rotation[s+8]*b,S=Math.abs(w),I=Math.abs(A),R=Math.abs(P);o=S>=I&&S>=R?0:I>=R?1:2}}return{constantPose:e,fixedTranslation:c>=0?[{image:c,axis:o}]:[]}}function ur(n,t,e){const r=[];let i=!0;const g=new Float64Array(2);for(let a=0;a<n.numImages;a++){if(!n.registered[a])continue;for(let d=0;d<9;d++)Number.isFinite(n.rotation[a*9+d])||(i=!1);for(let d=0;d<3;d++)Number.isFinite(n.translation[a*3+d])||(i=!1);const s=n.imageCamera[a],[x,y,p,v]=xe(n.cameraParams,s,n.cameraModel[s]);(!Number.isFinite(x)||!(x>1)||!Number.isFinite(y)||!(y>1)||!Number.isFinite(p)||!Number.isFinite(v))&&(i=!1)}const l=new Uint32Array(n.pointCount),m=new Uint8Array(n.pointCount);for(let a=0;a<n.numKeypoints;a++){const s=n.pointOf[a];if(s<0)continue;if(!n.alive[s]){n.pointOf[a]=-1;continue}const x=n.imageOf[a];if(!n.registered[x])continue;const y=n.xyz[s*3],p=n.xyz[s*3+1],v=n.xyz[s*3+2];if(!Number.isFinite(y)||!Number.isFinite(p)||!Number.isFinite(v)){i=!1,m[s]=1,n.pointOf[a]=-1;continue}const d=x*9,u=x*3,b=n.rotation[d]*y+n.rotation[d+1]*p+n.rotation[d+2]*v+n.translation[u],h=n.rotation[d+3]*y+n.rotation[d+4]*p+n.rotation[d+5]*v+n.translation[u+1],w=n.rotation[d+6]*y+n.rotation[d+7]*p+n.rotation[d+8]*v+n.translation[u+2],A=n.imageCamera[x];if(!Ie(n.cameraParams,A,n.cameraModel[A],b,h,w,g,0)){n.pointOf[a]=-1;continue}const S=Math.hypot(g[0]-n.xy[a*2],g[1]-n.xy[a*2+1]);if(!Number.isFinite(S)||S>t){n.pointOf[a]=-1;continue}l[s]+=1,r.push(S)}let c=0,f=!1;for(let a=0;a<n.pointCount;a++)if(n.alive[a]){if(m[a]||l[a]<2){n.alive[a]=0,f=!0;continue}l[a]>=2&&(c+=1)}if(f)for(let a=0;a<n.numKeypoints;a++){const s=n.pointOf[a];s>=0&&!n.alive[s]&&(n.pointOf[a]=-1)}if(r.length===0)return{livePoints:c,medianPx:1/0,meanPx:1/0,allFinite:i};let o=0;for(let a=0;a<r.length;a++)o+=r[a];return r.sort((a,s)=>a-s),{livePoints:c,medianPx:r[r.length>>1],meanPx:o/r.length,allFinite:i}}function ki(n,t){const e=[],r=[],i=new Int32Array(n.numImages).fill(-1);for(let b=0;b<n.numImages;b++){if(!n.registered[b])continue;const h=e.length;i[b]=h;const w=b*9,A=b*3,P=n.imageCamera[b],[S,I,R,B]=xe(n.cameraParams,P,n.cameraModel[P]),F=n.cameraWidth[P],_=n.cameraHeight[P],j=t[b].uuid;r.push(j),e.push({uuid:j,...F>0&&_>0?{width:F,height:_}:{},R:[[n.rotation[w],n.rotation[w+1],n.rotation[w+2]],[n.rotation[w+3],n.rotation[w+4],n.rotation[w+5]],[n.rotation[w+6],n.rotation[w+7],n.rotation[w+8]]],t:[n.translation[A],n.translation[A+1],n.translation[A+2]],K:{fx:S,fy:I,cx:R,cy:B}})}const g=Array.from({length:n.pointCount},()=>[]);for(let b=0;b<n.numKeypoints;b++){const h=n.pointOf[b];h<0||!n.alive[h]||i[n.imageOf[b]]<0||g[h].push(b)}let l=0,m=0;for(let b=0;b<n.pointCount;b++)n.alive[b]&&g[b].length>=2&&(l+=1,m+=g[b].length);const c=new Float64Array(l*3),f=new Uint8Array(l*3),o=new Uint8Array(l),a=new Uint32Array(l),s=new Uint32Array(m),x=new Uint32Array(m),y=new Float32Array(m),p=new Float32Array(m);let v=0,d=0;const u=new Float64Array(2);for(let b=0;b<n.pointCount;b++){if(!n.alive[b]||g[b].length<2)continue;c[v*3]=n.xyz[b*3],c[v*3+1]=n.xyz[b*3+1],c[v*3+2]=n.xyz[b*3+2],f[v*3]=n.rgb[b*3],f[v*3+1]=n.rgb[b*3+1],f[v*3+2]=n.rgb[b*3+2],o[v]=n.hasColor[b];const h=g[b];a[v]=h.length;for(let w=0;w<h.length;w++){const A=h[w],P=n.imageOf[A],S=n.imageCamera[P],I=n.cameraModel[S],[R,B,F,_]=xe(n.cameraParams,S,I),j=n.xy[A*2],M=n.xy[A*2+1];s[d]=i[P],x[d]=A-n.imageOffset[P];const k=R>1e-9?(j-F)/R:0,C=B>1e-9?(M-_)/B:0;qr(n.cameraParams,S,I,k,C,u,0)?(y[d]=R*u[0]+F,p[d]=B*u[1]+_):(y[d]=j,p[d]=M),d+=1}v+=1}return{cameras:e,points:{pos:c,col:f,colorMask:o,viewUuids:r,vcount:a,vcam:s,vkp:x,vx:y,vy:p},registeredCount:e.length}}function ea(n){const t=[];for(let p=0;p<n.numImages;p++)n.registered[p]&&t.push(p);const e=t.length;if(e<8)return null;const r=new Float64Array(n.numImages*3),i=new Array(e),g=new Array(e),l=new Array(e);for(let p=0;p<e;p++){const v=t[p],d=v*9,u=v*3,b=-(n.rotation[d]*n.translation[u]+n.rotation[d+3]*n.translation[u+1]+n.rotation[d+6]*n.translation[u+2]),h=-(n.rotation[d+1]*n.translation[u]+n.rotation[d+4]*n.translation[u+1]+n.rotation[d+7]*n.translation[u+2]),w=-(n.rotation[d+2]*n.translation[u]+n.rotation[d+5]*n.translation[u+1]+n.rotation[d+8]*n.translation[u+2]);r[v*3]=b,r[v*3+1]=h,r[v*3+2]=w,i[p]=b,g[p]=h,l[p]=w}i.sort((p,v)=>p-v),g.sort((p,v)=>p-v),l.sort((p,v)=>p-v);const m=e>>1,c=[i[m],g[m],l[m]],f=new Float64Array(n.numImages),o=new Array(e),a=new Float64Array(n.numImages),s=new Array(e),x=e>1024?Math.ceil(e/512):1;for(let p=0;p<e;p++){const v=t[p],d=r[v*3],u=r[v*3+1],b=r[v*3+2],h=Math.hypot(d-c[0],u-c[1],b-c[2]);f[v]=h,o[p]=h;let w=1/0;for(let P=0;P<e;P+=x){const S=t[P];if(S===v)continue;const I=d-r[S*3],R=u-r[S*3+1],B=b-r[S*3+2],F=I*I+R*R+B*B;F<w&&(w=F)}const A=Math.sqrt(w);a[v]=A,s[p]=A}o.sort((p,v)=>p-v),s.sort((p,v)=>p-v);const y=Math.min(e-1,Math.floor(e*.9));return{numRegistered:e,centers:r,medCenter:c,nnDist:a,distCenter:f,medNN:s[m],p90Radius:o[y]}}function Qr(n,t,e,r=12,i=e*.75,g){const l=new Uint32Array(n.pointCount);for(let w=0;w<n.numKeypoints;w++){const A=n.pointOf[w];if(!(A<0)){if(!n.alive[A]){n.pointOf[w]=-1;continue}n.registered[n.imageOf[w]]&&(l[A]+=1)}}const m=Array.from({length:n.numImages},()=>[]),c=new Uint32Array(n.numImages),f=new Float64Array(2);for(let w=0;w<n.numKeypoints;w++){const A=n.pointOf[w];if(A<0||!n.alive[A])continue;const P=n.imageOf[w];if(!n.registered[P])continue;const S=n.xyz[A*3],I=n.xyz[A*3+1],R=n.xyz[A*3+2];if(!Number.isFinite(S)||!Number.isFinite(I)||!Number.isFinite(R))continue;const B=P*9,F=P*3,_=n.rotation[B]*S+n.rotation[B+1]*I+n.rotation[B+2]*R+n.translation[F],j=n.rotation[B+3]*S+n.rotation[B+4]*I+n.rotation[B+5]*R+n.translation[F+1],M=n.rotation[B+6]*S+n.rotation[B+7]*I+n.rotation[B+8]*R+n.translation[F+2],k=n.imageCamera[P];if(!Ie(n.cameraParams,k,n.cameraModel[k],_,j,M,f,0))continue;const C=Math.hypot(f[0]-n.xy[w*2],f[1]-n.xy[w*2+1]);Number.isFinite(C)&&C<=e*2&&(m[P].push(C),l[A]>=3&&(c[P]+=1))}let o=0;const a=[];for(let w=0;w<n.numImages;w++)n.registered[w]&&(o+=1,a.push(c[w]));let s=0;o>=6&&(a.sort((w,A)=>w-A),s=a[a.length>>1]);let x=null;const y=g?.maxCamEdgeRotDeg;if(g?.edges&&y!==void 0){x=Array.from({length:n.numImages},()=>[]);const w=new Float64Array(9),A=new Float64Array(9);for(let P=0;P<g.edges.length;P++){const S=g.edges[P];if(!n.registered[S.idxA]||!n.registered[S.idxB])continue;const I=n.rotation.subarray(S.idxA*9,S.idxA*9+9),R=n.rotation.subarray(S.idxB*9,S.idxB*9+9);w[0]=I[0],w[1]=I[3],w[2]=I[6],w[3]=I[1],w[4]=I[4],w[5]=I[7],w[6]=I[2],w[7]=I[5],w[8]=I[8],he(R,w,A);const B=cr(A,S.R_ab)*180/Math.PI;Number.isFinite(B)&&(x[S.idxA].push(B),x[S.idxB].push(B))}}const p=g?.checkSpatialOutliers?ea(n):null,v=s>0?Math.max(6,Math.min(40,Math.floor(.15*s))):6,d=s>0?Math.max(15,Math.min(80,Math.floor(.35*s))):15,u=s>0?Math.max(8,Math.min(50,Math.floor(.2*s))):8,b=s>0?Math.max(20,Math.min(100,Math.floor(.4*s))):20;let h=0;for(let w=0;w<n.numImages;w++){if(!n.registered[w]||w===t)continue;const A=m[w],P=A.length;let S=1/0;P>0&&(A.sort((R,B)=>R-B),S=A[P>>1]);let I=P<r||S>i;if(!I&&x&&y!==void 0){const R=x[w];if(R.length>=1){R.sort((_,j)=>_-j);const B=R[R.length>>1],F=c[w];(B>y&&F<v||R.length>=2&&B>Math.max(20,y*2.5)&&F<d)&&(I=!0)}}if(!I&&p&&p.medNN>1e-9&&p.p90Radius>1e-9){const R=p.nnDist[w],B=p.distCenter[w],F=c[w],{medNN:_,p90Radius:j}=p;((R>Math.max(6*_,1.2*j)||B>3.5*j)&&F<u||(R>Math.max(12*_,2.5*j)||B>6*j)&&F<b)&&(I=!0)}if(I){n.registered[w]=0,n.component[w]=-1;const R=n.imageOffset[w],B=n.imageOffset[w+1];for(let F=R;F<B;F++)n.pointOf[F]=-1;h+=1}}return h>0&&xo(n),h}function xo(n){const t=new Uint32Array(n.pointCount);for(let r=0;r<n.numKeypoints;r++){const i=n.pointOf[r];i>=0&&n.alive[i]&&n.registered[n.imageOf[r]]&&(t[i]+=1)}let e=!1;for(let r=0;r<n.pointCount;r++)n.alive[r]&&t[r]<2&&(n.alive[r]=0,e=!0);if(e)for(let r=0;r<n.numKeypoints;r++){const i=n.pointOf[r];i>=0&&!n.alive[i]&&(n.pointOf[r]=-1)}}function To(n,t=2,e=1.2){const r=Math.cos(t*Math.PI/180),i=Math.cos(e*Math.PI/180),g=new Float64Array(n.numImages*3);for(let a=0;a<n.numImages;a++){if(!n.registered[a])continue;const s=a*9,x=a*3;g[a*3]=-(n.rotation[s]*n.translation[x]+n.rotation[s+3]*n.translation[x+1]+n.rotation[s+6]*n.translation[x+2]),g[a*3+1]=-(n.rotation[s+1]*n.translation[x]+n.rotation[s+4]*n.translation[x+1]+n.rotation[s+7]*n.translation[x+2]),g[a*3+2]=-(n.rotation[s+2]*n.translation[x]+n.rotation[s+5]*n.translation[x+1]+n.rotation[s+8]*n.translation[x+2])}const l=Array.from({length:n.pointCount},()=>[]);for(let a=0;a<n.numKeypoints;a++){const s=n.pointOf[a];if(s<0||!n.alive[s])continue;const x=n.imageOf[a];n.registered[x]&&l[s].push(x)}let m=0,c=new Float64Array(16),f=new Float64Array(16),o=new Float64Array(16);for(let a=0;a<n.pointCount;a++){if(!n.alive[a])continue;const s=l[a],x=s.length;if(x<2){n.alive[a]=0,m+=1;continue}const y=n.xyz[a*3],p=n.xyz[a*3+1],v=n.xyz[a*3+2];if(x>c.length){let h=c.length;for(;h<x;)h*=2;c=new Float64Array(h),f=new Float64Array(h),o=new Float64Array(h)}let d=0;for(let h=0;h<x;h++){const w=s[h]*3,A=y-g[w],P=p-g[w+1],S=v-g[w+2],I=Math.hypot(A,P,S);I>1e-12&&Number.isFinite(I)&&(c[d]=A/I,f[d]=P/I,o[d]=S/I,d+=1)}if(d<2){n.alive[a]=0,m+=1;continue}let u=1;if(d<=8)for(let h=0;h<d;h++)for(let w=h+1;w<d;w++){const A=c[h]*c[w]+f[h]*f[w]+o[h]*o[w];A<u&&(u=A)}else{let h=1,w=1;for(let A=1;A<d;A++){const P=c[0]*c[A]+f[0]*f[A]+o[0]*o[A];P<w&&(w=P,h=A)}u=w;for(let A=0;A<d;A++){if(A===h)continue;const P=c[h]*c[A]+f[h]*f[A]+o[h]*o[A];P<u&&(u=P)}}u>(x===2?r:i)&&(n.alive[a]=0,m+=1)}if(m>0)for(let a=0;a<n.numKeypoints;a++){const s=n.pointOf[a];s>=0&&!n.alive[s]&&(n.pointOf[a]=-1)}return m}function Fr(n,t,e=6){const r=n.numImages,i=[],g=new Uint32Array(r);for(let p=0;p<r;p++)n.registered[p]&&i.push(p);if(i.length<=1)return{components:i.length===1?[i]:[],anchorIdx:t,demoted:0};const l=i.length>=8?e:Math.min(3,e),m=Array.from({length:n.pointCount},()=>[]);for(let p=0;p<n.numKeypoints;p++){const v=n.pointOf[p];if(v<0||!n.alive[v])continue;const d=n.imageOf[p];n.registered[d]&&(g[d]+=1,m[v].push(d))}const c=new Map;for(let p=0;p<n.pointCount;p++){if(!n.alive[p])continue;const v=m[p],d=v.length;if(!(d<2))for(let u=0;u<d;u++){const b=v[u];for(let h=u+1;h<d;h++){const w=v[h];if(b===w)continue;const A=b<w?b:w,P=b<w?w:b,S=A*r+P;c.set(S,(c.get(S)??0)+1)}}}const f=Array.from({length:r},()=>[]);for(const[p,v]of c){if(v<l)continue;const d=Math.floor(p/r),u=p-d*r;f[d].push(u),f[u].push(d)}const o=new Uint8Array(r),a=[];for(const p of i){if(o[p])continue;const v=[p];o[p]=1;const d=[];for(;v.length>0;){const u=v.pop();d.push(u);for(const b of f[u])!o[b]&&n.registered[b]&&(o[b]=1,v.push(b))}d.sort((u,b)=>u-b),a.push(d)}if(a.sort((p,v)=>v.length-p.length),a.length<=1)return{components:a,anchorIdx:t,demoted:0};const s=new Uint8Array(r);for(const p of a[0])s[p]=1;let x=0;for(const p of i){if(s[p])continue;n.registered[p]=0,n.component[p]=-1;const v=n.imageOffset[p],d=n.imageOffset[p+1];for(let u=v;u<d;u++)n.pointOf[u]=-1;x+=1}x>0&&xo(n);let y=t;if(!s[y]){let p=-1;for(const v of a[0])g[v]>p&&(p=g[v],y=v)}return{components:a,anchorIdx:y,demoted:x}}function no(n,t,e=6){const r=n.numImages,i=[],g=new Uint32Array(r);for(let u=0;u<r;u++)n.registered[u]&&i.push(u);if(i.length<=2)return{multiCamComponents:i.length>=2?1:0,anchorIdx:t,demoted:0};const l=Array.from({length:n.pointCount},()=>[]);for(let u=0;u<n.numKeypoints;u++){const b=n.pointOf[u];if(b<0||!n.alive[b])continue;const h=n.imageOf[u];n.registered[h]&&(g[h]+=1,l[b].push(h))}const m=new Int32Array(r);for(let u=0;u<r;u++)m[u]=u;const c=u=>{let b=u;for(;m[b]!==b;)b=m[b];let h=u;for(;m[h]!==b;){const w=m[h];m[h]=b,h=w}return b},f=(u,b)=>{const h=c(u),w=c(b);h!==w&&(m[w]=h)},o=new Map;for(let u=0;u<n.pointCount;u++){if(!n.alive[u])continue;const b=l[u],h=b.length;if(!(h<2))if(h>=3){const w=b[0];for(let A=1;A<h;A++)f(w,b[A])}else{const w=b[0],A=b[1];if(w===A)continue;const P=w<A?w:A,S=w<A?A:w,I=P*r+S;o.set(I,(o.get(I)??0)+1)}}const a=new Map;for(const u of i){const b=c(u);let h=a.get(b);h||(h=[],a.set(b,h)),h.push(u)}const s=[];for(const u of a.values())u.sort((b,h)=>b-h),s.push(u);const x=s.filter(u=>u.length>=2).sort((u,b)=>b.length-u.length);if(x.length<=1)return{multiCamComponents:x.length,anchorIdx:t,demoted:0};const y=x[0],p=new Uint8Array(r);for(const u of y)p[u]=1;for(const u of s){if(u.length!==1)continue;const b=u[0];let h=0;for(const w of y){const A=b<w?b:w,P=b<w?w:b;h+=o.get(A*r+P)??0}h>=e&&(p[b]=1)}let v=0;for(const u of i){if(p[u])continue;n.registered[u]=0,n.component[u]=-1;const b=n.imageOffset[u],h=n.imageOffset[u+1];for(let w=b;w<h;w++)n.pointOf[w]=-1;v+=1}v>0&&xo(n);let d=t;if(!p[d]){let u=-1;for(const b of y)g[b]>u&&(u=g[b],d=b)}return{multiCamComponents:1,anchorIdx:d,demoted:v}}function ra(n,t,e,r,i,g,l,m,c=.5){const f=n.length,o=[],a=new Set;if(m)for(const v of m){if(!g[v.idxA]||!g[v.idxB])continue;const d=v.idxA<v.idxB?v.idxA:v.idxB,u=v.idxA<v.idxB?v.idxB:v.idxA;a.add(d*f+u),o.push(v)}const s=new Float64Array([1,0,0,0,1,0,0,0,1]),x=new Float64Array(3),y=new Float64Array(9),p=new Float64Array(9);for(let v=0;v<t.length;v++){const d=t[v];if(!g[d.idxA]||!g[d.idxB]||d.idxA===d.idxB)continue;const u=d.idxA<d.idxB?d.idxA:d.idxB,b=d.idxA<d.idxB?d.idxB:d.idxA,h=u*f+b;if(a.has(h))continue;const w=Math.min(d.inlierCount,d.inliers.length>>>1);if(w<12)continue;const A=d.idxA,P=d.idxB,S=r.subarray(A*9,A*9+9),I=r.subarray(P*9,P*9+9),R=i[P*3]-i[A*3],B=i[P*3+1]-i[A*3+1],F=i[P*3+2]-i[A*3+2],_=-(I[0]*R+I[1]*B+I[2]*F),j=-(I[3]*R+I[4]*B+I[5]*F),M=-(I[6]*R+I[7]*B+I[8]*F),k=Math.hypot(_,j,M);if(!(k>1e-9))continue;const C=_/k,L=j/k,T=M/k;for(let en=0;en<3;en++)for(let J=0;J<3;J++)y[en*3+J]=I[en*3]*S[J*3]+I[en*3+1]*S[J*3+1]+I[en*3+2]*S[J*3+2];p[0]=-T*y[3]+L*y[6],p[1]=-T*y[4]+L*y[7],p[2]=-T*y[5]+L*y[8],p[3]=T*y[0]-C*y[6],p[4]=T*y[1]-C*y[7],p[5]=T*y[2]-C*y[8],p[6]=-L*y[0]+C*y[3],p[7]=-L*y[1]+C*y[4],p[8]=-L*y[2]+C*y[5];const U=n[A],O=n[P],N=e[A],G=e[P],z=1/N,D=1/G,W=l/Math.min(N,G),E=W*W,q=Math.min(64,w),K=Math.max(12,Math.ceil(c*q));let $=0,an=0;for(let en=0;en<q;en++){const J=q===w?en:Math.floor(en*w/q),H=d.inliers[J*2],sn=d.inliers[J*2+1],V=(U.xy[H*2]-U.cx)*z,yn=(U.xy[H*2+1]-U.cy)*z,nn=(O.xy[sn*2]-O.cx)*D,In=(O.xy[sn*2+1]-O.cy)*D,En=p[0]*V+p[1]*yn+p[2],qn=p[3]*V+p[4]*yn+p[5],tt=p[6]*V+p[7]*yn+p[8],tn=p[0]*nn+p[3]*In+p[6],Y=p[1]*nn+p[4]*In+p[7],pn=nn*En+In*qn+tt,An=En*En+qn*qn+tn*tn+Y*Y;if(!(An>1e-18)||pn*pn/An>E)continue;$+=1;const _n=Math.hypot(V,yn,1),Dn=V/_n,ht=yn/_n,ut=1/_n,pt=Math.hypot(nn,In,1),lt=nn/pt,zt=In/pt,wt=1/pt,qt=y[0]*lt+y[3]*zt+y[6]*wt,It=y[1]*lt+y[4]*zt+y[7]*wt,Bt=y[2]*lt+y[5]*zt+y[8]*wt,Wt=-(y[0]*C+y[3]*L+y[6]*T),Ut=-(y[1]*C+y[4]*L+y[7]*T),gt=-(y[2]*C+y[5]*L+y[8]*T),Be=Dn*qt+ht*It+ut*Bt,St=1-Be*Be;if(St>1e-10){const Me=Wt*Dn+Ut*ht+gt*ut,Le=Wt*qt+Ut*It+gt*Bt,Tt=(Me-Be*Le)/St,un=(Be*Me-Le)/St;Tt*ut>1e-4&&un*wt>1e-4&&(an+=1)}}$>=K&&an>=Math.max(8,Math.ceil(.5*$))&&(a.add(h),o.push({idxA:A,idxB:P,R_ab:s,t_ab:x,inliers:d.inliers.subarray(0,w*2),weight:w,cheiralityScore:an/Math.max(1,$)}))}return o}function No(n,t,e=.65){const r=new Uint8Array(n.numCameras);for(let i=0;i<n.numImages;i++)n.registered[i]&&(r[n.imageCamera[i]]=1);for(let i=0;i<n.numCameras;i++){if(!r[i])continue;const g=n.cameraModel[i],l=n.cameraWidth[i],m=n.cameraHeight[i];if(sr(n.cameraParams,i,g,l,m,.25,5,e))return!0;const c=t[i];if(c>0){const[f]=xe(n.cameraParams,i,g),o=f/c;if(o>2.5||o<.4){const a=i*Wn;let s=0;if(g===dn.SIMPLE_RADIAL)s=Math.abs(n.cameraParams[a+3]);else if(g===dn.RADIAL)s=Math.max(Math.abs(n.cameraParams[a+3]),Math.abs(n.cameraParams[a+4]));else if(g===dn.OPENCV)for(let x=4;x<8;x++){const y=Math.abs(n.cameraParams[a+x]);y>s&&(s=y)}else if(g===dn.FULL_OPENCV)for(let x=4;x<12;x++){const y=Math.abs(n.cameraParams[a+x]);y>s&&(s=y)}if(s>.35)return!0}}}return!1}function _i(n,t){const e=[],r=new Float64Array(9),i=new Float64Array(9);let g=0,l=0,m=0;for(let f=0;f<t.length;f++){const o=t[f];if(!n.registered[o.idxA]||!n.registered[o.idxB])continue;const a=n.rotation.subarray(o.idxA*9,o.idxA*9+9),s=n.rotation.subarray(o.idxB*9,o.idxB*9+9);r[0]=a[0],r[1]=a[3],r[2]=a[6],r[3]=a[1],r[4]=a[4],r[5]=a[7],r[6]=a[2],r[7]=a[5],r[8]=a[8],he(s,r,i);const x=cr(i,o.R_ab)*180/Math.PI;if(Number.isFinite(x)&&(e.push(x),x<=15&&(g+=1)),(o.parallaxDeg??0)>=2){const y=o.idxA*3,p=o.idxB*3,v=-(a[0]*n.translation[y]+a[3]*n.translation[y+1]+a[6]*n.translation[y+2]),d=-(a[1]*n.translation[y]+a[4]*n.translation[y+1]+a[7]*n.translation[y+2]),u=-(a[2]*n.translation[y]+a[5]*n.translation[y+1]+a[8]*n.translation[y+2]),b=-(s[0]*n.translation[p]+s[3]*n.translation[p+1]+s[6]*n.translation[p+2]),h=-(s[1]*n.translation[p]+s[4]*n.translation[p+1]+s[7]*n.translation[p+2]),w=-(s[2]*n.translation[p]+s[5]*n.translation[p+1]+s[8]*n.translation[p+2]),A=b-v,P=h-d,S=w-u,I=Math.hypot(A,P,S);if(I>1e-9&&Number.isFinite(I)){const R=o.t_ab,B=-(s[0]*R[0]+s[3]*R[1]+s[6]*R[2]),F=-(s[1]*R[0]+s[4]*R[1]+s[7]*R[2]),_=-(s[2]*R[0]+s[5]*R[1]+s[8]*R[2]);l+=1,(A*B+P*F+S*_)/I>0&&(m+=1)}}}const c=l>0?m/l:1;return e.length===0?{checkedEdges:0,medianEdgeRotErrDeg:0,edgeAgreementFrac:1,wideBaselineChecked:l,baselineAgreementFrac:c}:(e.sort((f,o)=>f-o),{checkedEdges:e.length,medianEdgeRotErrDeg:e[e.length>>1],edgeAgreementFrac:g/e.length,wideBaselineChecked:l,baselineAgreementFrac:c})}function to(n,t,e,r,i){const g=n.imageOffset,l=new Uint32Array(n.pointCount);for(let d=0;d<n.numKeypoints;d++){const u=n.pointOf[d];u>=0&&n.alive[u]&&n.registered[n.imageOf[d]]&&(l[u]+=1)}const m=ea(n),c=[];if(m)for(let d=0;d<n.numImages;d++)n.registered[d]&&c.push(d);const f=c.length>1024?Math.ceil(c.length/512):1,o=i?Array.from({length:t.length},()=>[]):null;if(i&&o)for(let d=0;d<i.length;d++){const u=i[d];u.idxA>=0&&u.idxA<t.length&&o[u.idxA].push(u),u.idxB>=0&&u.idxB<t.length&&o[u.idxB].push(u)}const a=Array.from({length:t.length},()=>[]);for(const d of e){const u=n.registered[d.idxA]!==0,b=n.registered[d.idxB]!==0;if(u===b)continue;const h=u?d.idxB:d.idxA,w=u?d.idxA:d.idxB,A=d.inliers,P=Math.min(d.inlierCount,A.length>>>1);for(let S=0;S<P;S++){const I=u?A[S*2]:A[S*2+1],R=u?A[S*2+1]:A[S*2],B=n.pointOf[g[w]+I];B>=0&&n.alive[B]&&a[h].push([R,B])}}const s=new Float64Array(9),x=new Float64Array(9),y=new Float64Array(9),p=new Float64Array(3);let v=0;for(let d=0;d<t.length;d++){if(n.registered[d])continue;const u=a[d];if(u.length<12)continue;const b=new Map;for(const[D,W]of u){const E=b.get(D);(E===void 0||l[W]>l[E])&&b.set(D,W)}if(b.size<12)continue;let h=0;for(const D of b.values())l[D]>=3&&(h+=1);const w=h>=24,A=[],P=[],S=[];for(const[D,W]of b)w&&l[W]<3||(A.push(n.xyz[W*3],n.xyz[W*3+1],n.xyz[W*3+2]),P.push(n.xy[(g[d]+D)*2],n.xy[(g[d]+D)*2+1]),S.push(D));const I=S.length;if(I<12)continue;const R=Float64Array.from(A),B=Float64Array.from(P),F=n.imageCamera[d],_=_a(R,B,I,n.cameraParams,F,n.cameraModel[F],r*2.5,150,d+1);if(!_||_.inlierCount<12)continue;const j=[],M=[];for(let D=0;D<I;D++)_.inliers[D]&&(j.push(A[D*3],A[D*3+1],A[D*3+2]),M.push(P[D*2],P[D*2+1]));const k=M.length>>>1;if(k<12)continue;const C=Float64Array.from(j),L=Float64Array.from(M);y.set(n.rotation.subarray(d*9,d*9+9)),p.set(n.translation.subarray(d*3,d*3+3)),n.rotation.set(_.R,d*9),n.translation.set(_.t,d*3);const T=ka(n,d,C,L,k,!1,!1,40);if(!T.ok||!(T.meanErrPx<=r*1.5)){n.rotation.set(y,d*9),n.translation.set(p,d*3);continue}let U=!0;if(o){const D=o[d],W=[];let E=1/0;const q=n.rotation.subarray(d*9,d*9+9);for(let K=0;K<D.length;K++){const $=D[K],an=$.idxA===d?$.idxB:$.idxA;if(!n.registered[an])continue;const en=$.idxA===d?q:n.rotation.subarray($.idxA*9,$.idxA*9+9),J=$.idxB===d?q:n.rotation.subarray($.idxB*9,$.idxB*9+9);s[0]=en[0],s[1]=en[3],s[2]=en[6],s[3]=en[1],s[4]=en[4],s[5]=en[7],s[6]=en[2],s[7]=en[5],s[8]=en[8],he(J,s,x);const H=cr(x,$.R_ab)*180/Math.PI;Number.isFinite(H)&&(W.push(H),H<E&&(E=H))}W.length>=1&&(W.sort(($,an)=>$-an),W[W.length>>1]>12&&E>8&&(U=!1))}if(U&&m&&m.medNN>1e-9&&m.p90Radius>1e-9){const D=d*9,W=d*3,E=-(n.rotation[D]*n.translation[W]+n.rotation[D+3]*n.translation[W+1]+n.rotation[D+6]*n.translation[W+2]),q=-(n.rotation[D+1]*n.translation[W]+n.rotation[D+4]*n.translation[W+1]+n.rotation[D+7]*n.translation[W+2]),K=-(n.rotation[D+2]*n.translation[W]+n.rotation[D+5]*n.translation[W+1]+n.rotation[D+8]*n.translation[W+2]);if(!Number.isFinite(E)||!Number.isFinite(q)||!Number.isFinite(K))U=!1;else{const $=Math.hypot(E-m.medCenter[0],q-m.medCenter[1],K-m.medCenter[2]);let an=1/0;for(let J=0;J<c.length;J+=f){const H=c[J],sn=E-m.centers[H*3],V=q-m.centers[H*3+1],yn=K-m.centers[H*3+2],nn=sn*sn+V*V+yn*yn;nn<an&&(an=nn)}(Math.sqrt(an)>Math.max(8*m.medNN,1.8*m.p90Radius)||$>4*m.p90Radius)&&(U=!1)}}if(!U){n.rotation.set(y,d*9),n.translation.set(p,d*3);continue}const O=new Float64Array(2),N=d*9,G=d*3,z=[];for(const[D,W]of b){const E=n.xyz[W*3],q=n.xyz[W*3+1],K=n.xyz[W*3+2],$=n.rotation[N]*E+n.rotation[N+1]*q+n.rotation[N+2]*K+n.translation[G],an=n.rotation[N+3]*E+n.rotation[N+4]*q+n.rotation[N+5]*K+n.translation[G+1],en=n.rotation[N+6]*E+n.rotation[N+7]*q+n.rotation[N+8]*K+n.translation[G+2];if(!Ie(n.cameraParams,F,n.cameraModel[F],$,an,en,O,0))continue;const J=n.xy[(g[d]+D)*2],H=n.xy[(g[d]+D)*2+1],sn=Math.hypot(O[0]-J,O[1]-H);Number.isFinite(sn)&&sn<=r*1.5&&z.push([D,W])}if(z.length<12){n.rotation.set(y,d*9),n.translation.set(p,d*3);continue}n.registered[d]=1,n.component[d]=0,v+=1;for(const[D,W]of z)n.pointOf[g[d]+D]=W}return v}async function Er(n,t,e,r,i,g,l){const m=new Int32Array(t.numImages).fill(-1),c=[];for(let O=0;O<t.numImages;O++)t.registered[O]&&(m[O]=c.length,c.push(O));const f=c.length;if(f<2)return{updated:0,added:0};const o=new Float64Array(t.numImages),a=new Float64Array(t.numImages*3),s=new Float64Array(t.numImages),x=new Float64Array(t.numImages),y=new Float64Array(t.numImages),p=new Float64Array(t.numImages);for(let O=0;O<t.numImages;O++){const N=t.imageCamera[O],[G,z,D,W]=xe(t.cameraParams,N,t.cameraModel[N]);o[O]=G,s[O]=G,x[O]=z,y[O]=D,p[O]=W;const E=O*9,q=O*3;a[O*3]=-(t.rotation[E]*t.translation[q]+t.rotation[E+3]*t.translation[q+1]+t.rotation[E+6]*t.translation[q+2]),a[O*3+1]=-(t.rotation[E+1]*t.translation[q]+t.rotation[E+4]*t.translation[q+1]+t.rotation[E+7]*t.translation[q+2]),a[O*3+2]=-(t.rotation[E+2]*t.translation[q]+t.rotation[E+5]*t.translation[q+1]+t.rotation[E+8]*t.translation[q+2])}const v=ra(e,r,o,t.rotation,a,t.registered,i*2,void 0,.35);if(v.length===0)return{updated:0,added:0};const d=new Float64Array(2),u=(O,N,G)=>{const z=t.imageCamera[O],D=(N-y[O])/s[O],W=(G-p[O])/x[O];return qr(t.cameraParams,z,t.cameraModel[z],D,W,d,0)?[d[0],d[1]]:null},b=ta(e,v,o,t.registered,8e4,u);if(b.numTracks===0)return{updated:0,added:0};const h=new Uint32Array(b.numObs);for(let O=0;O<b.numObs;O++)h[O]=m[b.obsImg[O]];const w={...b,obsImg:h},A=new Float64Array(f*9),P=new Float64Array(f*3),S=new Float32Array(f*4);for(let O=0;O<f;O++){const N=c[O],G=N*9,z=N*3;A.set(t.rotation.subarray(G,G+9),O*9),P[O*3]=-(t.rotation[G]*t.translation[z]+t.rotation[G+3]*t.translation[z+1]+t.rotation[G+6]*t.translation[z+2]),P[O*3+1]=-(t.rotation[G+1]*t.translation[z]+t.rotation[G+4]*t.translation[z+1]+t.rotation[G+7]*t.translation[z+2]),P[O*3+2]=-(t.rotation[G+2]*t.translation[z]+t.rotation[G+5]*t.translation[z+1]+t.rotation[G+8]*t.translation[z+2]),S[O*4]=s[N],S[O*4+1]=x[N],S[O*4+2]=y[N],S[O*4+3]=p[N]}const I=await $o(n,f,A,P,S,w,i,g);if(!I)return{updated:0,added:0};const R=new Float64Array(2),B=[],F=[],_=[],j=new Map,M=new Map;for(let O=0;O<t.numKeypoints;O++){const N=t.pointOf[O];if(N<0||!t.alive[N])continue;const G=t.imageOf[O];let z=j.get(N);z?(z.add(G),M.get(N).push(O)):(z=new Set([G]),j.set(N,z),M.set(N,[O]))}const k=O=>{const N=M.get(O);if(!N){t.alive[O]=0;return}const G=[];for(let z=0;z<N.length;z++){const D=N[z];t.pointOf[D]===O&&G.push(D)}if(G.length<2){t.alive[O]=0;for(let z=0;z<G.length;z++)t.pointOf[G[z]]=-1;M.delete(O),j.delete(O)}else M.set(O,G)},C=new Int32Array(t.numImages);let L=0,T=0,U=0;for(let O=0;O<b.numTracks;O++){if(!(I[O*4+3]>=0))continue;const N=I[O*4],G=I[O*4+1],z=I[O*4+2];if(!Number.isFinite(N)||!Number.isFinite(G)||!Number.isFinite(z))continue;const D=b.trackPtr[O],W=b.trackPtr[O+1],E=[],q=new Set;let K=0,$=0,an=0,en=0,J=0;for(let H=D;H<W;H++){const sn=b.obsImg[H],V=b.obsKp[H],yn=t.imageOffset[sn]+V,nn=sn*9,In=sn*3,En=t.rotation[nn]*N+t.rotation[nn+1]*G+t.rotation[nn+2]*z+t.translation[In],qn=t.rotation[nn+3]*N+t.rotation[nn+4]*G+t.rotation[nn+5]*z+t.translation[In+1],tt=t.rotation[nn+6]*N+t.rotation[nn+7]*G+t.rotation[nn+8]*z+t.translation[In+2],tn=t.imageCamera[sn];if(!Ie(t.cameraParams,tn,t.cameraModel[tn],En,qn,tt,R,0))continue;const Y=Math.hypot(R[0]-t.xy[yn*2],R[1]-t.xy[yn*2+1]);if(!Number.isFinite(Y)||Y>i)continue;Y>J&&(J=Y),E.push(H);const pn=t.pointOf[yn];pn>=0&&t.alive[pn]&&q.add(pn);const An=e[sn].rgb;An&&V*3+2<An.length&&(K+=An[V*3],$+=An[V*3+1],an+=An[V*3+2],en+=1)}if(!(E.length<2))if(q.size>0){let H=-1,sn=-1;for(const tt of q){const tn=M.get(tt)?.length??0;tn>sn&&(sn=tn,H=tt)}const V=t.xyz[H*3],yn=t.xyz[H*3+1],nn=t.xyz[H*3+2];let In=j.get(H);In||(In=new Set,j.set(H,In));let En=M.get(H);En||(En=[],M.set(H,En));let qn=0;for(const tt of q){if(tt===H||!t.alive[tt])continue;const tn=M.get(tt);if(!tn)continue;const Y=j.get(tt),pn=tn.slice(),An=[];for(let _n=0;_n<pn.length;_n++){const Dn=pn[_n];if(t.pointOf[Dn]!==tt)continue;const ht=t.imageOf[Dn];if(In.has(ht)){An.push(Dn);continue}const ut=ht*9,pt=ht*3,lt=t.rotation[ut]*V+t.rotation[ut+1]*yn+t.rotation[ut+2]*nn+t.translation[pt],zt=t.rotation[ut+3]*V+t.rotation[ut+4]*yn+t.rotation[ut+5]*nn+t.translation[pt+1],wt=t.rotation[ut+6]*V+t.rotation[ut+7]*yn+t.rotation[ut+8]*nn+t.translation[pt+2],qt=t.imageCamera[ht];if(!Ie(t.cameraParams,qt,t.cameraModel[qt],lt,zt,wt,R,0)){An.push(Dn);continue}const It=Math.hypot(R[0]-t.xy[Dn*2],R[1]-t.xy[Dn*2+1]);if(!Number.isFinite(It)||It>i){An.push(Dn);continue}t.pointOf[Dn]=H,In.add(ht),En.push(Dn),Y?.delete(ht),qn+=1}M.set(tt,An),k(tt)}for(let tt=0;tt<E.length;tt++){const tn=E[tt],Y=b.obsImg[tn],pn=t.imageOffset[Y]+b.obsKp[tn];if(t.pointOf[pn]>=0||In.has(Y))continue;const An=Y*9,_n=Y*3,Dn=t.rotation[An]*V+t.rotation[An+1]*yn+t.rotation[An+2]*nn+t.translation[_n],ht=t.rotation[An+3]*V+t.rotation[An+4]*yn+t.rotation[An+5]*nn+t.translation[_n+1],ut=t.rotation[An+6]*V+t.rotation[An+7]*yn+t.rotation[An+8]*nn+t.translation[_n+2],pt=t.imageCamera[Y];if(!Ie(t.cameraParams,pt,t.cameraModel[pt],Dn,ht,ut,R,0))continue;const lt=Math.hypot(R[0]-t.xy[pn*2],R[1]-t.xy[pn*2+1]);!Number.isFinite(lt)||lt>i||(t.pointOf[pn]=H,In.add(Y),En.push(pn),qn+=1)}qn>0&&(T+=1)}else{if(l)if(E.length>=3){if(J>l.maxMultiViewReprojPx)continue}else{const nn=b.obsImg[E[0]],In=b.obsImg[E[1]],En=N-a[nn*3],qn=G-a[nn*3+1],tt=z-a[nn*3+2],tn=N-a[In*3],Y=G-a[In*3+1],pn=z-a[In*3+2],An=Math.hypot(En,qn,tt)*Math.hypot(tn,Y,pn),_n=Math.cos(l.minTwoViewDeg*Math.PI/180);if(!(An>1e-12)||(En*tn+qn*Y+tt*pn)/An>_n)continue}L+=1;const H=t.pointCount+U,sn=new Set,V=[];let yn=0;for(let nn=0;nn<E.length;nn++){const In=E[nn],En=b.obsImg[In],qn=t.imageOffset[En]+b.obsKp[In];t.pointOf[qn]>=0||C[En]===L||(C[En]=L,t.pointOf[qn]=H,sn.add(En),V.push(qn),yn+=1)}if(yn<2){for(let nn=0;nn<E.length;nn++){const In=E[nn],En=t.imageOffset[b.obsImg[In]]+b.obsKp[In];t.pointOf[En]===H&&(t.pointOf[En]=-1)}continue}j.set(H,sn),M.set(H,V),B.push(N,G,z),en>0?(F.push(Math.round(K/en),Math.round($/en),Math.round(an/en)),_.push(1)):(F.push(180,180,180),_.push(0)),U+=1}}if(U>0){const O=t.pointCount,N=O+U,G=new Float64Array(N*3);G.set(t.xyz,0),G.set(B,O*3);const z=new Uint8Array(N*3);z.set(t.rgb,0),z.set(F,O*3);const D=new Uint8Array(N);D.set(t.hasColor,0),D.set(_,O);const W=new Uint8Array(N);W.set(t.alive,0),W.fill(1,O),t.xyz=G,t.rgb=z,t.hasColor=D,t.alive=W,t.pointCount=N}return{updated:T,added:U}}const ji=145,Li=12e5,Ui=12;async function mr(n,t,e,r){let i=0;for(let l=0;l<t.numImages;l++)t.registered[l]&&(i+=1);if(i<=ji){const m=Ua(t,r.includeImages)>Li&&r.maxObsPerPoint===void 0?{...r,maxObsPerPoint:Ui}:r;return Eo(t,e,m)}return await Ba(n,t,e,r)??Eo(t,e,r)}async function Di(n,t,e,r){return oa(n,t,e,r,!0)}async function oa(n,t,e,r,i){const g=Ci(t),l={},m={rotAvgIters:r?.rotAvgIters??hr.rotAvgIters,epipolarIters:r?.epipolarIters??hr.epipolarIters,minTriangAngleDeg:r?.minTriangAngleDeg??hr.minTriangAngleDeg,maxReprojPx:r?.maxReprojPx??hr.maxReprojPx*g,focalSearch:r?.focalSearch??hr.focalSearch,lensModel:r?.lensModel??"radial",cameraGrouping:r?.cameraGrouping??"auto",progressiveCameraModel:r?.progressiveCameraModel??!0},c=m.progressiveCameraModel&&(m.lensModel==="opencv"||m.lensModel==="full_opencv")?"radial":m.lensModel,f=Do(c),o=r?.onLog??(()=>{}),a=r?.onProgress??(()=>{});if(!n)return Qe("WebGPU device unavailable",{stageMs:l});if(t.length<3||e.length<2)return Qe("Too few images or verified pairs for Global SfM",{stageMs:l});const s=()=>typeof performance<"u"?performance.now():Date.now();a(0,6,"FastMap G0: Relative pose graph & MST init");const x=s(),y=s(),p=m.focalSearch?pi(t,e):1;l.g0Focal=s()-y;const v=new Float64Array(t.length);for(let on=0;on<t.length;on++)v[on]=vr(t[on].focalPriorPx*p,t[on].width,t[on].height);const d=s(),{edges:u,componentImages:b,timing:h}=vi(t,e,v);l.g0Graph=s()-d,h&&(l.g0Pass1=h.pass1Ms,l.g0Pass2=h.pass2Ms,l.g0RepairCount=h.repairCount,l.g0Prune=h.pruneMs);const w=b.length;if(w<3||u.length<2)return l.g0=s()-x,Qe(`Insufficient connected component (${w} images)`,{largestComponent:w,focalScale:p,stageMs:l});const A=s(),P=Bi(t.length,u);l.g0Mst=s()-A,l.g0=s()-x,o(`[FastMap] G0 done in ${l.g0.toFixed(1)} ms — focalScale=${p.toFixed(3)}, comp=${w}/${t.length}, edges=${u.length}`);const S=P.componentImages.length,I=new Int32Array(t.length).fill(-1),R=new Int32Array(S);let B=1;I[P.anchorIdx]=0,R[0]=P.anchorIdx;for(const on of P.componentImages)on!==P.anchorIdx&&(I[on]=B,R[B]=on,B+=1);const F=new Float64Array(S*9),_=new Float64Array(S*3),j=new Float32Array(S*4);for(let on=0;on<S;on++){const Hn=R[on];F.set(P.rotations.subarray(Hn*9,Hn*9+9),on*9),_.set(P.centers.subarray(Hn*3,Hn*3+3),on*3),j[on*4]=v[Hn],j[on*4+1]=v[Hn],j[on*4+2]=t[Hn].cx,j[on*4+3]=t[Hn].cy}const M=[];for(const on of u){const Hn=I[on.idxA],On=I[on.idxB];Hn<0||On<0||M.push({...on,idxA:Hn,idxB:On})}a(1,6,"FastMap G1: GPU global rotation averaging");const k=s(),C=await Ga(n,S,F,M,0,m.rotAvgIters);if(l.g1=s()-k,!C)return Qe("GPU rotation averaging failed",{largestComponent:w,focalScale:p,stageMs:l});a(2,6,"FastMap G2: GPU epipolar alignment");const L=s(),T=96;let U=0,O=0;for(const on of M){U+=Math.min(T,on.inliers.length>>>1);const Hn=on.parallaxDeg!==void 0?Math.max(.25,Math.min(1,on.parallaxDeg/1.5)):1;O+=on.weight*Hn}O=M.length>0?O/M.length:1;const N=O>1e-12?1/O:1,G=new Uint32Array(Math.max(4,U*4)),z=new Float32Array(Math.max(4,U*4)),D=new Float32Array(G.buffer);let W=0;for(const on of M){const Hn=on.inliers.length>>>1,On=Math.min(T,Hn);if(On===0)continue;const Pt=on.parallaxDeg!==void 0?Math.max(.25,Math.min(1,on.parallaxDeg/1.5)):1,Jt=on.weight*Pt*N/On,Yt=R[on.idxA],Qt=R[on.idxB],Xt=t[Yt],Pe=t[Qt],ue=1/v[Yt],Ht=1/v[Qt];for(let Ot=0;Ot<On;Ot++){const Ae=Math.floor(Ot*Hn/On),Ue=on.inliers[Ae*2],Rt=on.inliers[Ae*2+1];G[W*4]=on.idxA,G[W*4+1]=on.idxB,D[W*4+2]=Jt,G[W*4+3]=0,z[W*4]=(Xt.xy[Ue*2]-Xt.cx)*ue,z[W*4+1]=(Xt.xy[Ue*2+1]-Xt.cy)*ue,z[W*4+2]=(Pe.xy[Rt*2]-Pe.cx)*Ht,z[W*4+3]=(Pe.xy[Rt*2+1]-Pe.cy)*Ht,W+=1}}const E=await za(n,S,C.rotations,_,M,G,z,0,m.epipolarIters);if(l.g2=s()-L,!E)return Qe("GPU epipolar alignment failed",{largestComponent:w,focalScale:p,stageMs:l});a(3,6,"FastMap G3: GPU multi-view triangulation");const q=s(),K=new Float64Array(P.rotations),$=new Float64Array(P.centers);for(let on=0;on<S;on++){const Hn=R[on];K.set(E.rotations.subarray(on*9,on*9+9),Hn*9),$.set(E.centers.subarray(on*3,on*3+3),Hn*3)}const an=ra(t,e,v,K,$,P.registered,m.maxReprojPx*3,u),en=ta(t,an,v,P.registered);if(en.numTracks===0)return l.g3=s()-q,Qe("No valid feature tracks formed",{largestComponent:w,focalScale:p,stageMs:l});const J=new Uint32Array(en.numObs);for(let on=0;on<en.numObs;on++)J[on]=I[en.obsImg[on]];const H={...en,obsImg:J},sn=await $o(n,S,E.rotations,E.centers,j,H,m.maxReprojPx*2,m.minTriangAngleDeg);if(l.g3=s()-q,!sn)return Qe("GPU triangulation failed",{largestComponent:w,focalScale:p,stageMs:l});const{state:V,camMeta:yn}=Ri(t,v,K,$,P.registered,en,sn,m.maxReprojPx,m.minTriangAngleDeg,f,m.cameraGrouping),nn=Qr(V,P.anchorIdx,m.maxReprojPx,12,m.maxReprojPx*1.5,{edges:u,maxCamEdgeRotDeg:25,checkSpatialOutliers:!1});nn>0&&o(`[FastMap] Demoted ${nn} weak initial cameras for PnP re-localization`);const In=s();await Ra().catch(()=>!1);let En=0;(S<t.length||nn>0)&&(En+=to(V,t,e,m.maxReprojPx,u)),l.rescue=s()-In,En>0&&o(`[FastMap] PnP rescued ${En} additional images`),a(4,6,"FastMap G4: Bundle Adjustment polish");const qn=s();let tn=P.anchorIdx;const Y=t.length<=40?3:6,pn=Math.max(m.minTriangAngleDeg,1.5),An=Math.min(m.minTriangAngleDeg,1),_n=Math.min(m.maxReprojPx,3*g),Dn=Jr(V,tn),ht=s(),ut=await mr(n,V,Dn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:20,functionTolerance:5e-5,gradientTolerance:1e-4});if(l.g4Ba1=s()-ht,l.g4Ba1Iters=ut?.iterations??0,!ut)return l.g4=s()-qn,Qe("Bundle Adjustment polish failed",{largestComponent:w,focalScale:p,stageMs:l});ur(V,m.maxReprojPx),To(V,pn,An);const pt=s();let lt=0;const zt=await Er(n,V,t,e,m.maxReprojPx,m.minTriangAngleDeg);lt+=zt.added;const wt=Fr(V,tn,Y);tn=wt.anchorIdx,wt.demoted>0&&o(`[FastMap] Demoted ${wt.demoted} disconnected post-BA1 camera(s) for PnP re-localization`);const qt=Qr(V,tn,m.maxReprojPx,12,m.maxReprojPx*.75,{edges:u,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});qt>0&&o(`[FastMap] Demoted ${qt} post-BA1 outlier cameras for PnP re-localization`);for(let on=0;on<3;on++){const Hn=to(V,t,e,m.maxReprojPx,u);if(Hn>0){En+=Hn,o(`[FastMap] Post-BA pass ${on+1} PnP rescued ${Hn} images`);const On=await Er(n,V,t,e,m.maxReprojPx,m.minTriangAngleDeg);lt+=On.added}else break}l.g4Retri=s()-pt;let It=f!==dn.SIMPLE_PINHOLE;const Bt=Jr(V,tn);let Wt=null,Ut=null,gt=null,Be=null;const St=new Float64Array(V.numCameras);if(It){Wt=new Float64Array(V.rotation),Ut=new Float64Array(V.translation),gt=new Float64Array(V.cameraParams),Be=new Float64Array(V.xyz);for(let on=0;on<V.numCameras;on++)St[on]=xe(V.cameraParams,on,V.cameraModel[on])[0]}const Me=s(),Le=await mr(n,V,Bt,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:It,maxIterations:30,functionTolerance:5e-6,gradientTolerance:1e-5});l.g4Ba2=s()-Me,l.g4Ba2Iters=Le?.iterations??0,It&&(!Le||No(V,St,.65))&&(Wt&&Ut&&gt&&Be&&(V.rotation.set(Wt),V.translation.set(Ut),V.cameraParams.set(gt),V.xyz.set(Be),V.raysDirty=!0),It=!1,o("[FastMap] BA2 distortion/focal runaway detected — retrying without radial distortion refinement","warn"),await mr(n,V,Bt,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:25,functionTolerance:1e-5,gradientTolerance:1e-4}));const Tt=[];if(m.progressiveCameraModel&&m.lensModel!=="pinhole"&&It){const on=s(),Hn=m.lensModel==="radial2"||m.lensModel==="opencv"||m.lensModel==="full_opencv"?Do(m.lensModel):void 0,On=await Oa(V,(Pt,Jt)=>mr(n,V,Pt,Jt),Bt,{maxModelKind:dn.OPENCV,allowPromoteFromPinhole:!1,forcePromoteUpTo:Hn,onLog:(Pt,Jt)=>{Tt.push(Pt),o(`[FastMap] ${Pt}`,Jt)}});l.g4ProgCam=s()-on,On.promotions.length>0&&(It=!0)}else l.g4ProgCam=0;let un=ur(V,_n);const le=To(V,pn,An),Oe=s(),Re=await Er(n,V,t,e,_n,.75,{minTwoViewDeg:pn,maxMultiViewReprojPx:_n*.65});lt+=Re.added,l.g4PostRetri=s()-Oe;const Ne=Re.added>Math.max(100,Math.floor(V.pointCount*.08)),Dt=Fr(V,tn,Y);tn=Dt.anchorIdx,Dt.demoted>0&&o(`[FastMap] Demoted ${Dt.demoted} disconnected post-BA2 camera(s)`);const fe=Qr(V,tn,_n,8,_n,{edges:u,maxCamEdgeRotDeg:5,checkSpatialOutliers:!0});fe>0&&o(`[FastMap] Dropped ${fe} under-constrained/outlier cameras after final BA`);const re=no(V,tn,Y);if(tn=re.anchorIdx,re.demoted>0&&o(`[FastMap] Detached ${re.demoted} camera(s) lacking 3+-view scale lock to primary component`),Dt.demoted>0||fe>0||re.demoted>0){const on=to(V,t,e,m.maxReprojPx,u);if(on>0){En+=on,o(`[FastMap] Post-BA2 rescue re-localized ${on} camera(s)`);const Hn=await Er(n,V,t,e,_n,m.minTriangAngleDeg);lt+=Hn.added}}let we=0;for(let on=0;on<V.numImages;on++)V.registered[on]&&(we+=1);if((Dt.demoted>0||fe>0||re.demoted>0||Ne||le>Math.max(50,Math.floor(V.pointCount*.05)))&&we>=3){const on=s(),Hn=Jr(V,tn),On=Dt.demoted>0||fe>0||re.demoted>0?15:8;let Pt=null,Jt=null,Yt=null,Qt=null;const Xt=new Float64Array(V.numCameras);if(It){Pt=new Float64Array(V.rotation),Jt=new Float64Array(V.translation),Yt=new Float64Array(V.cameraParams),Qt=new Float64Array(V.xyz);for(let Ot=0;Ot<V.numCameras;Ot++)Xt[Ot]=xe(V.cameraParams,Ot,V.cameraModel[Ot])[0]}const Pe=await mr(n,V,Hn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:It,maxIterations:On,functionTolerance:1e-5,gradientTolerance:1e-4});It&&(!Pe||No(V,Xt,.65))&&(Pt&&Jt&&Yt&&Qt&&(V.rotation.set(Pt),V.translation.set(Jt),V.cameraParams.set(Yt),V.xyz.set(Qt),V.raysDirty=!0),It=!1,o("[FastMap] BA3 distortion/focal runaway detected — retrying without radial distortion refinement","warn"),await mr(n,V,Hn,{refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:On,functionTolerance:1e-5,gradientTolerance:1e-4})),l.g4Ba3=s()-on,un=ur(V,_n);const ue=Fr(V,tn,Y);tn=ue.anchorIdx;const Ht=no(V,tn,Y);tn=Ht.anchorIdx,(ue.demoted>0||Ht.demoted>0)&&(un=ur(V,_n))}else Re.added>0||le>0||Dt.demoted>0||fe>0||re.demoted>0?(l.g4Ba3=0,un=ur(V,_n)):l.g4Ba3=0;l.g4=s()-qn,a(5,6,"FastMap: Quality gate & packing");const ve=Fr(V,tn,Y),Kt=no(V,ve.anchorIdx,Y);(ve.demoted>0||Kt.demoted>0)&&(un=ur(V,_n));const Nt=_i(V,u),Zt=ki(V,t),qe=Ei(V,yn),Ye=new Uint8Array(V.numCameras);for(let on=0;on<V.numImages;on++)V.registered[on]&&(Ye[V.imageCamera[on]]=1);let Mt=!1;for(let on=0;on<V.numCameras;on++)if(Ye[on]&&sr(V.cameraParams,on,V.cameraModel[on],V.cameraWidth[on],V.cameraHeight[on],.25,5,.75)){Mt=!0;break}const vt=[];let ke=0;if(i){const on=Uo({registered:Zt.registeredCount,largestComponent:w,totalImages:t.length,totalRegisteredWithSecondary:t.length,points3D:Zt.points.vcount.length,medianReprojPx:un.medianPx,meanReprojPx:un.meanPx,allFinite:un.allFinite,covisComponents:ve.components.length,medianEdgeRotErrDeg:Nt.medianEdgeRotErrDeg,edgeAgreementFrac:Nt.edgeAgreementFrac,checkedEdges:Nt.checkedEdges,reprojScaleFactor:g,multiViewScaleComponents:Kt.multiCamComponents,hasBogusIntrinsics:Mt,wideBaselineChecked:Nt.wideBaselineChecked,baselineAgreementFrac:Nt.baselineAgreementFrac});if(!on.accepted){const Pt={registered:Zt.registeredCount,largestComponent:w,points3D:Zt.points.vcount.length,medianReprojPx:un.medianPx,meanReprojPx:un.meanPx,focalScale:p,stageMs:l};return o(`[FastMap] Rejected: ${on.reason}`,"warn"),{accepted:!1,rejectReason:on.reason,result:so(on.reason??"Quality gate failed"),stats:Pt}}const Hn=new Int32Array(t.length).fill(-1),On=[];for(let Pt=0;Pt<t.length;Pt++)V.registered[Pt]||(Hn[Pt]=On.length,On.push(Pt));if(On.length>=6){const Pt=[];for(const Yt of e){const Qt=Hn[Yt.idxA],Xt=Hn[Yt.idxB];Qt>=0&&Xt>=0&&Qt!==Xt&&Pt.push({idxA:Qt,idxB:Xt,pair:Yt})}const Jt=na(On.length,Pt).filter(Yt=>Yt.length>=6);for(let Yt=0;Yt<Math.min(4,Jt.length);Yt++){const Qt=Jt[Yt],Xt=new Int32Array(On.length).fill(-1),Pe=[];for(let Ot=0;Ot<Qt.length;Ot++){const Ae=On[Qt[Ot]];Xt[Qt[Ot]]=Ot,Pe.push(t[Ae])}const ue=[];for(const Ot of Pt){const Ae=Xt[Ot.idxA],Ue=Xt[Ot.idxB];Ae>=0&&Ue>=0&&Ae!==Ue&&ue.push({...Ot.pair,idxA:Ae,idxB:Ue})}if(ue.length<3)continue;const Ht=await oa(n,Pe,ue,{...m,onLog:void 0,onProgress:void 0},!1);Ht.accepted&&Ht.result.cameras.length>=6&&(ke+=Ht.result.cameras.length,vt.push({name:`Component ${vt.length+2}`,cameras:Ht.result.cameras,points:Ht.result.points,componentImageUuids:Pe.map(Ot=>Ot.uuid),summary:Ht.result.summary}))}}}const kt={registered:Zt.registeredCount,largestComponent:w,points3D:Zt.points.vcount.length,medianReprojPx:un.medianPx,meanReprojPx:un.meanPx,focalScale:p,stageMs:l},Vt=Uo({registered:kt.registered,largestComponent:kt.largestComponent,totalImages:t.length,totalRegisteredWithSecondary:kt.registered+ke,points3D:kt.points3D,medianReprojPx:kt.medianReprojPx,meanReprojPx:kt.meanReprojPx,allFinite:un.allFinite,covisComponents:ve.components.length,medianEdgeRotErrDeg:Nt.medianEdgeRotErrDeg,edgeAgreementFrac:Nt.edgeAgreementFrac,checkedEdges:Nt.checkedEdges,reprojScaleFactor:g,multiViewScaleComponents:Kt.multiCamComponents,hasBogusIntrinsics:Mt,wideBaselineChecked:Nt.wideBaselineChecked,baselineAgreementFrac:Nt.baselineAgreementFrac});if(!Vt.accepted)return o(`[FastMap] Rejected: ${Vt.reason}`,"warn"),{accepted:!1,rejectReason:Vt.reason,result:so(Vt.reason??"Quality gate failed"),stats:kt};const Ce=vt.length>0?`, +${vt.length} secondary (${ke} cams, ${kt.registered+ke}/${t.length} total)`:"";return o(`[FastMap] Accepted: ${kt.registered}/${t.length} cams (${V.numCameras} shared), ${kt.points3D} pts (+${lt} retri, -${le} low-par), median=${kt.medianReprojPx.toFixed(2)}px, mean=${kt.meanReprojPx.toFixed(2)}px, edgeMed=${Nt.medianEdgeRotErrDeg.toFixed(2)}°${Ce}`),{accepted:!0,result:{status:"done",cameras:Zt.cameras,points:Zt.points,summary:{solver:"fastmap-gpu",finalReprojMean:kt.meanReprojPx,finalReprojMedian:kt.medianReprojPx,registered:kt.registered,largestComponent:kt.largestComponent,uniqueCameras:V.numCameras,points3D:kt.points3D,focalScale:p,rescued:En,retriAdded:lt,...qe.length>0?{selfCalDistortion:qe}:{},...Tt.length>0?{progCamLogs:Tt}:{},stageMs:l},secondaryModels:vt},stats:kt}}export{Fi as buildCameraGroups,Jr as buildGauge,Ci as computeDetectScaleFactor,Qr as demoteWeakCameras,Fr as enforceCovisibilityComponent,no as enforceMultiViewScaleComponent,Uo as evaluateGlobalSfmQualityGate,Ei as extractSelfCalDistortion,No as hasExcessiveDistortionOrFocalRunaway,ur as pruneAndComputeReprojStats,To as pruneLowParallaxPoints,to as rescueUnregisteredImages,Do as resolveKeystoneModelKind,Di as runGlobalSfm};
