function Do(n){return n.buffer instanceof ArrayBuffer&&n.byteOffset===0&&n.byteLength===n.buffer.byteLength}function pt(n,e){if(Do(n))return e.add(n.buffer),n;const s=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),c=s instanceof ArrayBuffer?s:(()=>{const o=new Uint8Array(n.byteLength);return o.set(new Uint8Array(n.buffer,n.byteOffset,n.byteLength)),o.buffer})();e.add(c);const r=n.constructor;return new r(c)}function zo(n){return n instanceof Error?n.message:String(n)}const Go=new Float32Array(1);new Uint32Array(Go.buffer);const $n={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const eo={[$n.SIMPLE_PINHOLE]:{id:$n.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[$n.PINHOLE]:{id:$n.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[$n.SIMPLE_RADIAL]:{id:$n.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[$n.RADIAL]:{id:$n.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[$n.OPENCV]:{id:$n.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[$n.OPENCV_FISHEYE]:{id:$n.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[$n.FULL_OPENCV]:{id:$n.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[$n.FOV]:{id:$n.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[$n.SIMPLE_RADIAL_FISHEYE]:{id:$n.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[$n.RADIAL_FISHEYE]:{id:$n.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[$n.THIN_PRISM_FISHEYE]:{id:$n.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[$n.RAD_TAN_THIN_PRISM_FISHEYE]:{id:$n.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[$n.SIMPLE_DIVISION]:{id:$n.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[$n.DIVISION]:{id:$n.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[$n.SIMPLE_FISHEYE]:{id:$n.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[$n.FISHEYE]:{id:$n.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[$n.EUCM]:{id:$n.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[$n.EQUIRECTANGULAR]:{id:$n.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(eo).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(eo);new Map(Object.values(eo).map(n=>[n.colmapName,n.id]));const Qr={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function to(n,e,s,c,r,o,l=0,p=0,i=0,u=0,t=Qr){const a=n*n+e*e,m=a*a,f=m*a,g=p!==0||i!==0||u!==0,d=1+s*a+c*m+l*f,b=g?1+p*a+i*m+u*f:1;if(!Number.isFinite(b)||Math.abs(b)<1e-12)return t.x=NaN,t.y=NaN,t.j11=NaN,t.j12=NaN,t.j22=NaN,t.det=NaN,t.valid=!1,!1;const v=g?d/b:d,h=s+2*c*a+3*l*m,w=g?(h*b-d*(p+2*i*a+3*u*m))/(b*b):h,y=2*n*e,B=2*r*e,F=2*o*n;return t.x=n*v+r*y+o*(a+2*n*n),t.y=e*v+r*(a+2*e*e)+o*y,t.j11=v+2*n*n*w+B+6*o*n,t.j12=y*w+2*r*n+o*e*2,t.j22=v+2*e*e*w+6*r*e+F,t.det=t.j11*t.j22-t.j12*t.j12,t.valid=Number.isFinite(t.x)&&Number.isFinite(t.y)&&t.det>0&&t.j11>0&&t.j22>0,t.valid}function Po(n,e,s,c,r,o,l=0,p=0,i=0,u=0,t=Qr,a=20,m=1e-20,f=Vo){if(s===0&&c===0&&r===0&&o===0&&l===0&&p===0&&i===0&&u===0)return t.x=n,t.y=e,t.valid=!0,!0;let g=n,d=e,b=!1;const v=Qr;for(let B=0;B<a;B++){const F=g*g+d*d,P=F*F,O=P*F,N=p!==0||i!==0||u!==0,L=1+s*F+c*P+l*O,A=N?1+p*F+i*P+u*O:1;if(!Number.isFinite(A)||Math.abs(A)<1e-12){b=!0;break}const k=N?L/A:L,E=s+2*c*F+3*l*P,_=N?(E*A-L*(p+2*i*F+3*u*P))/(A*A):E,D=2*g*d,z=g*k+r*D+o*(F+2*g*g)-n,x=d*k+r*(F+2*d*d)+o*D-e,I=k+2*g*g*_+2*r*d+6*o*g,j=D*_+2*r*g+2*o*d,S=k+2*d*d*_+6*r*d+2*o*g,M=I*S-j*j;if(!Number.isFinite(M)||Math.abs(M)<1e-15)break;const R=(S*z-j*x)/M,H=(I*x-j*z)/M;if(g-=R,d-=H,R*R+H*H<m)break}if(b||!Number.isFinite(g)||!Number.isFinite(d))return t.x=n,t.y=e,t.valid=!1,!1;const h=to(g,d,s,c,r,o,l,p,i,u,v),w=Math.hypot(v.x-n,v.y-e),y=h&&w<=f;return y?(t.x=g,t.y=d,t.valid=!0):(t.x=n,t.y=e,t.valid=!1),y}const Vo=.001,tt={numRounds:5,numInnerIterations:5,minObservationChange:.001,baMaxIterations:100,baFunctionTolerance:1e-4,maxAngleErrorDeg:2,maxReprojectionErrorPx:4,minTriangulationAngleDeg:1.5,refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,registerUnposed:!0},Yn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},Ln=12,Ee=1e-9;function ro(n){return n?{numRounds:n.numRounds??tt.numRounds,numInnerIterations:n.numInnerIterations??tt.numInnerIterations,minObservationChange:n.minObservationChange??tt.minObservationChange,baMaxIterations:n.baMaxIterations??tt.baMaxIterations,baFunctionTolerance:n.baFunctionTolerance??tt.baFunctionTolerance,maxAngleErrorDeg:n.maxAngleErrorDeg??tt.maxAngleErrorDeg,maxReprojectionErrorPx:n.maxReprojectionErrorPx??tt.maxReprojectionErrorPx,minTriangulationAngleDeg:n.minTriangulationAngleDeg??tt.minTriangulationAngleDeg,refineFocalLength:n.refineFocalLength??tt.refineFocalLength,refinePrincipalPoint:n.refinePrincipalPoint??tt.refinePrincipalPoint,refineExtraParams:n.refineExtraParams??tt.refineExtraParams,registerUnposed:n.registerUnposed??tt.registerUnposed}:{...tt}}function Yo(n,e){const s=ro(e);return{...n,rays:new Float64Array(n.numKeypoints*3),raysDirty:!0,maxAngleErrorRad:s.maxAngleErrorDeg*Math.PI/180,minTriangulationAngleRad:s.minTriangulationAngleDeg*Math.PI/180,maxReprojectionErrorPx:s.maxReprojectionErrorPx}}const So=[{kind:Yn.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:Yn.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:Yn.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:Yn.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:Yn.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:Yn.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],be={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function oo(n,e,s){const c=e*Ln;if(s===Yn.PINHOLE||s===Yn.OPENCV||s===Yn.FULL_OPENCV)return[n[c],n[c+1],n[c+2],n[c+3]];const r=n[c];return[r,r,n[c+1],n[c+2]]}function Nr(n,e,s,c){const r=So[n],o=[];if(e)for(let l=0;l<r.numFocal;l++)o.push(l);if(s&&o.push(r.numFocal,r.numFocal+1),c)for(let l=0;l<r.numExtra;l++)o.push(r.numFocal+2+l);return o}function Lt(n,e,s,c,r,o,l,p){if(!(o>Ee))return!1;const i=1/o,u=c*i,t=r*i,a=e*Ln;let m=u,f=t,g,d,b,v;if(s===Yn.SIMPLE_PINHOLE){if(g=n[a],!(g>0))return!1;d=g,b=n[a+1],v=n[a+2]}else if(s===Yn.PINHOLE){if(g=n[a],d=n[a+1],!(g>0)||!(d>0))return!1;b=n[a+2],v=n[a+3]}else if(s===Yn.SIMPLE_RADIAL){if(g=n[a],!(g>0))return!1;d=g,b=n[a+1],v=n[a+2];const y=n[a+3],B=u*u+t*t,F=1+y*B;m=u*F,f=t*F;const P=F+2*u*u*y,O=2*u*t*y,N=F+2*t*t*y,L=P*N-O*O;if(!Number.isFinite(m)||!Number.isFinite(f)||!(L>0)||!(P>0)||!(N>0))return!1}else if(s===Yn.RADIAL){if(g=n[a],!(g>0))return!1;d=g,b=n[a+1],v=n[a+2];const y=n[a+3],B=n[a+4],F=u*u+t*t,P=F*F,O=1+y*F+B*P,N=y+2*B*F;m=u*O,f=t*O;const L=O+2*u*u*N,A=2*u*t*N,k=O+2*t*t*N,E=L*k-A*A;if(!Number.isFinite(m)||!Number.isFinite(f)||!(E>0)||!(L>0)||!(k>0))return!1}else{let y=0,B=0,F=0,P=0,O=0,N=0,L=0,A=0;if(s===Yn.OPENCV){if(g=n[a],d=n[a+1],!(g>0)||!(d>0))return!1;b=n[a+2],v=n[a+3],y=n[a+4],B=n[a+5],F=n[a+6],P=n[a+7]}else{if(g=n[a],d=n[a+1],!(g>0)||!(d>0))return!1;b=n[a+2],v=n[a+3],y=n[a+4],B=n[a+5],F=n[a+6],P=n[a+7],O=n[a+8],N=n[a+9],L=n[a+10],A=n[a+11]}if(!to(u,t,y,B,F,P,O,N,L,A,be)||!be.valid)return!1;m=be.x,f=be.y}const h=g*m+b,w=d*f+v;return!Number.isFinite(h)||!Number.isFinite(w)?!1:(l[p]=h,l[p+1]=w,!0)}function Io(n,e,s,c,r,o,l,p,i){if(!(o>Ee))return!1;const u=1/o,t=c*u,a=r*u,m=e*Ln,f=Ln;let g=t,d=a,b=1,v=0,h=0,w=1,y,B,F,P;if(s===Yn.SIMPLE_PINHOLE){if(y=n[m],!(y>0))return!1;B=y,F=n[m+1],P=n[m+2],i[0]=g,i[1]=1,i[2]=0,i[f]=d,i[f+1]=0,i[f+2]=1}else if(s===Yn.PINHOLE){if(y=n[m],B=n[m+1],!(y>0)||!(B>0))return!1;F=n[m+2],P=n[m+3],i[0]=g,i[1]=0,i[2]=1,i[3]=0,i[f]=0,i[f+1]=d,i[f+2]=0,i[f+3]=1}else if(s===Yn.SIMPLE_RADIAL){if(y=n[m],!(y>0))return!1;B=y,F=n[m+1],P=n[m+2];const _=n[m+3],D=t*t+a*a,z=1+_*D;g=t*z,d=a*z,b=z+2*t*t*_,v=2*t*a*_,h=v,w=z+2*a*a*_;const x=b*w-v*v;if(!Number.isFinite(g)||!Number.isFinite(d)||!(x>0)||!(b>0)||!(w>0))return!1;i[0]=g,i[1]=1,i[2]=0,i[3]=y*t*D,i[f]=d,i[f+1]=0,i[f+2]=1,i[f+3]=B*a*D}else if(s===Yn.RADIAL){if(y=n[m],!(y>0))return!1;B=y,F=n[m+1],P=n[m+2];const _=n[m+3],D=n[m+4],z=t*t+a*a,x=z*z,I=1+_*z+D*x,j=_+2*D*z;g=t*I,d=a*I,b=I+2*t*t*j,v=2*t*a*j,h=v,w=I+2*a*a*j;const S=b*w-v*v;if(!Number.isFinite(g)||!Number.isFinite(d)||!(S>0)||!(b>0)||!(w>0))return!1;i[0]=g,i[1]=1,i[2]=0,i[3]=y*t*z,i[4]=y*t*x,i[f]=d,i[f+1]=0,i[f+2]=1,i[f+3]=B*a*z,i[f+4]=B*a*x}else{i.fill(0);let _=0,D=0,z=0,x=0,I=0,j=0,S=0,M=0;if(s===Yn.OPENCV){if(y=n[m],B=n[m+1],!(y>0)||!(B>0))return!1;F=n[m+2],P=n[m+3],_=n[m+4],D=n[m+5],z=n[m+6],x=n[m+7]}else{if(y=n[m],B=n[m+1],!(y>0)||!(B>0))return!1;F=n[m+2],P=n[m+3],_=n[m+4],D=n[m+5],z=n[m+6],x=n[m+7],I=n[m+8],j=n[m+9],S=n[m+10],M=n[m+11]}if(!to(t,a,_,D,z,x,I,j,S,M,be)||!be.valid)return!1;g=be.x,d=be.y,b=be.j11,v=be.j12,h=be.j12,w=be.j22;const R=t*t+a*a,H=R*R;if(s===Yn.OPENCV){const U=2*t*a;i[0]=g,i[2]=1,i[4]=y*t*R,i[5]=y*t*H,i[6]=y*U,i[7]=y*(R+2*t*t),i[f+1]=d,i[f+3]=1,i[f+4]=B*a*R,i[f+5]=B*a*H,i[f+6]=B*(R+2*a*a),i[f+7]=B*U}else{const U=H*R,X=1+_*R+D*H+I*U,C=1/(1+j*R+S*H+M*U),G=X*C*C,Z=2*t*a;i[0]=g,i[2]=1,i[4]=y*t*R*C,i[5]=y*t*H*C,i[6]=y*Z,i[7]=y*(R+2*t*t),i[8]=y*t*U*C,i[9]=-y*t*R*G,i[10]=-y*t*H*G,i[11]=-y*t*U*G,i[f+1]=d,i[f+3]=1,i[f+4]=B*a*R*C,i[f+5]=B*a*H*C,i[f+6]=B*(R+2*a*a),i[f+7]=B*Z,i[f+8]=B*a*U*C,i[f+9]=-B*a*R*G,i[f+10]=-B*a*H*G,i[f+11]=-B*a*U*G}}const O=y*g+F,N=B*d+P;if(!Number.isFinite(O)||!Number.isFinite(N))return!1;l[0]=O,l[1]=N;const L=y*b,A=y*v,k=B*h,E=B*w;return p[0]=L*u,p[1]=A*u,p[2]=-(L*t+A*a)*u,p[3]=k*u,p[4]=E*u,p[5]=-(k*t+E*a)*u,!0}function Xo(n,e,s,c,r,o,l){if(s===Yn.SIMPLE_PINHOLE||s===Yn.PINHOLE)return o[l]=c,o[l+1]=r,!0;const p=e*Ln;let i=0,u=0,t=0,a=0,m=0,f=0,g=0,d=0;return s===Yn.SIMPLE_RADIAL?i=n[p+3]:s===Yn.RADIAL?(i=n[p+3],u=n[p+4]):s===Yn.OPENCV?(i=n[p+4],u=n[p+5],t=n[p+6],a=n[p+7]):s===Yn.FULL_OPENCV&&(i=n[p+4],u=n[p+5],t=n[p+6],a=n[p+7],m=n[p+8],f=n[p+9],g=n[p+10],d=n[p+11]),Po(c,r,i,u,t,a,m,f,g,d,be,20,1e-20,.001)&&be.x*be.x+be.y*be.y<=100?(o[l]=be.x,o[l+1]=be.y,!0):(o[l]=c,o[l+1]=r,!1)}function ho(n,e){const{imageOffset:s,imageCamera:c,cameraModel:r,cameraParams:o,corrPtr:l,xy:p,rays:i}=n,u=s[e],t=s[e+1];if(u===t)return;const a=c[e],m=r[a],f=a*Ln;let g,d,b,v,h=0,w=0,y=0,B=0,F=0,P=0,O=0,N=0;m===Yn.SIMPLE_PINHOLE?(g=o[f],d=g,b=o[f+1],v=o[f+2]):m===Yn.PINHOLE?(g=o[f],d=o[f+1],b=o[f+2],v=o[f+3]):m===Yn.SIMPLE_RADIAL?(g=o[f],d=g,b=o[f+1],v=o[f+2],h=o[f+3]):m===Yn.RADIAL?(g=o[f],d=g,b=o[f+1],v=o[f+2],h=o[f+3],w=o[f+4]):m===Yn.OPENCV?(g=o[f],d=o[f+1],b=o[f+2],v=o[f+3],h=o[f+4],w=o[f+5],y=o[f+6],B=o[f+7]):(g=o[f],d=o[f+1],b=o[f+2],v=o[f+3],h=o[f+4],w=o[f+5],y=o[f+6],B=o[f+7],F=o[f+8],P=o[f+9],O=o[f+10],N=o[f+11]);const L=g>1e-9?1/g:0,A=d>1e-9?1/d:0,k=h!==0||w!==0||y!==0||B!==0||F!==0||P!==0||O!==0||N!==0;for(let E=u;E<t;E++){if(l[E]===l[E+1])continue;const _=E*3,D=(p[E*2]-b)*L,z=(p[E*2+1]-v)*A;let x=D,I=z;if(k)if(Po(D,z,h,w,y,B,F,P,O,N,be,20,1e-20,.001)&&be.x*be.x+be.y*be.y<=100)x=be.x,I=be.y;else{i[_]=0,i[_+1]=0,i[_+2]=0;continue}const j=1/Math.sqrt(x*x+I*I+1);i[_]=x*j,i[_+1]=I*j,i[_+2]=j}}function Ao(n){if(!n.raysDirty)return;const{numImages:e,registered:s}=n;for(let c=0;c<e;c++)s[c]&&ho(n,c);n.raysDirty=!1}function Vt(n,e,s,c,r,o=.1,l=10,p=1){const i=e*Ln,u=So[s];for(let d=0;d<u.numParams;d++)if(!Number.isFinite(n[i+d]))return!0;const t=Math.max(1,c,r),[a,m,f,g]=oo(n,e,s);if(a<o*t||a>l*t||m<o*t||m>l*t||c>0&&(f<-c*.5||f>c*1.5)||r>0&&(g<-r*.5||g>r*1.5))return!0;for(let d=0;d<u.numExtra;d++)if(Math.abs(n[i+u.numFocal+2+d])>p)return!0;return!1}const Gr=new Float64Array(2);function pr(n,e,s,c,r){const o=n.imageOf[e],l=o*9,p=o*3,i=n.rotation,u=n.translation,t=i[l]*s+i[l+1]*c+i[l+2]*r+u[p],a=i[l+3]*s+i[l+4]*c+i[l+5]*r+u[p+1],m=i[l+6]*s+i[l+7]*c+i[l+8]*r+u[p+2];if(!(m>Ee))return 1/0;const f=n.imageCamera[o];if(!Lt(n.cameraParams,f,n.cameraModel[f],t,a,m,Gr,0))return 1/0;const d=Gr[0]-n.xy[e*2],b=Gr[1]-n.xy[e*2+1];return d*d+b*b}function Qt(n,e,s,c,r){const o=n.imageOf[e],l=o*9,p=o*3,i=n.rotation,u=n.translation,t=i[l]*s+i[l+1]*c+i[l+2]*r+u[p],a=i[l+3]*s+i[l+4]*c+i[l+5]*r+u[p+1],m=i[l+6]*s+i[l+7]*c+i[l+8]*r+u[p+2];if(!(m>Ee))return Math.PI;const f=Math.hypot(t,a,m);if(!(f>1e-18))return Math.PI;const g=e*3,d=n.rays[g],b=n.rays[g+1],v=n.rays[g+2];if(d*d+b*b+v*v<=1e-12)return Math.PI;const h=(d*t+b*a+v*m)/f,w=h>1?1:h<-1?-1:h;return Math.acos(w)}function io(n,e,s,c,r,o,l){const p=n*n+e*e+s*s;let i,u;if(p<1e-12)i=1-p/6,u=.5-p/24;else{const I=Math.sqrt(p);i=Math.sin(I)/I,u=(1-Math.cos(I))/p}const t=n*n,a=e*e,m=s*s,f=n*e,g=n*s,d=e*s,b=1-u*(a+m),v=u*f-i*s,h=u*g+i*e,w=u*f+i*s,y=1-u*(t+m),B=u*d-i*n,F=u*g-i*e,P=u*d+i*n,O=1-u*(t+a),N=c[r],L=c[r+1],A=c[r+2],k=c[r+3],E=c[r+4],_=c[r+5],D=c[r+6],z=c[r+7],x=c[r+8];o[l]=b*N+v*k+h*D,o[l+1]=b*L+v*E+h*z,o[l+2]=b*A+v*_+h*x,o[l+3]=w*N+y*k+B*D,o[l+4]=w*L+y*E+B*z,o[l+5]=w*A+y*_+B*x,o[l+6]=F*N+P*k+O*D,o[l+7]=F*L+P*E+O*z,o[l+8]=F*A+P*_+O*x}function Bo(n,e,s,c,r,o,l,p){if(!(n>0)||!(c>0)||!(o>0)||!Number.isFinite(n)||!Number.isFinite(c)||!Number.isFinite(o)||!Number.isFinite(e)||!Number.isFinite(s)||!Number.isFinite(r))return!1;const i=1/Math.sqrt(n),u=1/Math.sqrt(c),t=1/Math.sqrt(o),a=e*i*u,m=s*i*t,f=r*u*t,g=1-f*f,d=-(a-f*m),b=a*f-m,v=1-m*m,h=-(f-a*m),w=1-a*a,y=g+a*d+m*b;if(!Number.isFinite(y)||!(y>1e-12)||!(g>0)||!(v>0)||!(w>0))return!1;const B=1/y,F=g*B*i*i,P=d*B*i*u,O=b*B*i*t,N=v*B*u*u,L=h*B*u*t,A=w*B*t*t;return!Number.isFinite(F)||!Number.isFinite(P)||!Number.isFinite(O)||!Number.isFinite(N)||!Number.isFinite(L)||!Number.isFinite(A)?!1:(l[p]=F,l[p+1]=P,l[p+2]=O,l[p+3]=P,l[p+4]=N,l[p+5]=L,l[p+6]=O,l[p+7]=L,l[p+8]=A,!0)}const Sr=32;let Vr=new Int32Array(0),Yr=new Int32Array(0);function qo(n){return Vr.length<n&&(Vr=new Int32Array(n)),Yr.length<n&&(Yr=new Int32Array(n)),{firstNz:Vr,active:Yr}}function Co(n,e,s,c,r){if(c===0)return!0;const o=r&&r.length>=c?r:new Float64Array(c);if(c<=Sr){for(let i=0;i<c;i++){const u=i*c;for(let t=0;t<=i;t++){const a=t*c;let m=n[u+t],f=0,g=0,d=0,b=0,v=0;for(;f+3<t;f+=4)g+=n[u+f]*n[a+f],d+=n[u+f+1]*n[a+f+1],b+=n[u+f+2]*n[a+f+2],v+=n[u+f+3]*n[a+f+3];for(m-=g+d+(b+v);f<t;f++)m-=n[u+f]*n[a+f];if(i===t){if(!(m>0)||!Number.isFinite(m))return!1;const h=Math.sqrt(m);n[u+i]=h,o[i]=1/h}else n[u+t]=m*o[t]}}for(let i=0;i<c;i++){const u=i*c;let t=e[i],a=0;for(;a+3<i;a+=4)t-=n[u+a]*s[a]+n[u+a+1]*s[a+1]+n[u+a+2]*s[a+2]+n[u+a+3]*s[a+3];for(;a<i;a++)t-=n[u+a]*s[a];s[i]=t*o[i]}for(let i=c-1;i>=0;i--){const u=s[i]*o[i];if(!Number.isFinite(u))return!1;s[i]=u;const t=i*c;for(let a=0;a<i;a++)s[a]-=n[t+a]*u}return!0}const{firstNz:l,active:p}=qo(c);for(let i=0;i<c;i++){const u=i*c;let t=i;for(let a=0;a<i;a++)if(n[u+a]!==0){t=a;break}l[i]=t}for(let i=0;i<c;i+=Sr){const u=i+Sr<c?i+Sr:c;for(let m=i;m<u;m++){const f=m*c;for(let g=i;g<=m;g++){const d=g*c;let b=n[f+g],v=i;for(;v+3<g;v+=4)b-=n[f+v]*n[d+v]+n[f+v+1]*n[d+v+1]+n[f+v+2]*n[d+v+2]+n[f+v+3]*n[d+v+3];for(;v<g;v++)b-=n[f+v]*n[d+v];if(m===g){if(!(b>0)||!Number.isFinite(b))return!1;const h=Math.sqrt(b);n[f+m]=h,o[m]=1/h}else n[f+g]=b*o[g]}}if(u>=c)break;let t=0;for(let m=u;m<c;m++){const f=l[m];if(f>=u)continue;const g=m*c;let d=!1;const b=f>i?f:i;for(let v=b;v<u;v++)if(n[g+v]!==0){d=!0;break}d&&(p[t++]=m)}if(t===0)continue;for(let m=0;m<t;m++){const f=p[m],g=f*c,d=l[f],b=d>i?d:i;for(let v=b;v<u;v++){const h=v*c;let w=n[g+v],y=b;for(;y+3<v;y+=4)w-=n[g+y]*n[h+y]+n[g+y+1]*n[h+y+1]+n[g+y+2]*n[h+y+2]+n[g+y+3]*n[h+y+3];for(;y<v;y++)w-=n[g+y]*n[h+y];n[g+v]=w*o[v]}}let a=0;for(;a+3<t;a+=4){const m=p[a]*c,f=p[a+1]*c,g=p[a+2]*c,d=p[a+3]*c;let b=0;for(;b+3<a;b+=4){const v=p[b],h=p[b+1],w=p[b+2],y=p[b+3],B=v*c,F=h*c,P=w*c,O=y*c;let N=0,L=0,A=0,k=0,E=0,_=0,D=0,z=0,x=0,I=0,j=0,S=0,M=0,R=0,H=0,U=0;for(let X=i;X<u;X++){const V=n[m+X],C=n[f+X],G=n[g+X],Z=n[d+X],J=n[B+X],wn=n[F+X],Bn=n[P+X],rn=n[O+X];N+=V*J,L+=V*wn,A+=V*Bn,k+=V*rn,E+=C*J,_+=C*wn,D+=C*Bn,z+=C*rn,x+=G*J,I+=G*wn,j+=G*Bn,S+=G*rn,M+=Z*J,R+=Z*wn,H+=Z*Bn,U+=Z*rn}n[m+v]-=N,n[m+h]-=L,n[m+w]-=A,n[m+y]-=k,n[f+v]-=E,n[f+h]-=_,n[f+w]-=D,n[f+y]-=z,n[g+v]-=x,n[g+h]-=I,n[g+w]-=j,n[g+y]-=S,n[d+v]-=M,n[d+h]-=R,n[d+w]-=H,n[d+y]-=U}for(;b<a;b++){const v=p[b],h=v*c;let w=0,y=0,B=0,F=0;for(let P=i;P<u;P++){const O=n[h+P];w+=n[m+P]*O,y+=n[f+P]*O,B+=n[g+P]*O,F+=n[d+P]*O}n[m+v]-=w,n[f+v]-=y,n[g+v]-=B,n[d+v]-=F}for(let v=0;v<4;v++){const h=p[a+v]*c;for(let w=0;w<=v;w++){const y=p[a+w],B=y*c;let F=0;for(let P=i;P<u;P++)F+=n[h+P]*n[B+P];n[h+y]-=F}}}for(;a<t;a++){const m=p[a]*c;for(let f=0;f<=a;f++){const g=p[f],d=g*c;let b=0;for(let v=i;v<u;v++)b+=n[m+v]*n[d+v];n[m+g]-=b}}}for(let i=0;i<c;i++){const u=i*c;let t=e[i],a=l[i];for(;a+3<i;a+=4)t-=n[u+a]*s[a]+n[u+a+1]*s[a+1]+n[u+a+2]*s[a+2]+n[u+a+3]*s[a+3];for(;a<i;a++)t-=n[u+a]*s[a];s[i]=t*o[i]}for(let i=c-1;i>=0;i--){const u=s[i]*o[i];if(!Number.isFinite(u))return!1;s[i]=u;const t=i*c;let m=l[i];for(;m+3<i;m+=4)s[m]-=n[t+m]*u,s[m+1]-=n[t+m+1]*u,s[m+2]-=n[t+m+2]*u,s[m+3]-=n[t+m+3]*u;for(;m<i;m++)s[m]-=n[t+m]*u}return!0}function mr(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}const Wo=new Float64Array(9);function Ho(n){const e=Wo;for(let f=0;f<8;f++){const g=n[0],d=n[1],b=n[2],v=n[3],h=n[4],w=n[5],y=n[6],B=n[7],F=n[8],P=h*F-w*B,O=-(v*F-w*y),N=v*B-h*y,L=g*P+d*O+b*N;if(Math.abs(L)<1e-18||!Number.isFinite(L))return!1;const A=1/L;e[0]=P*A,e[1]=O*A,e[2]=N*A,e[3]=-(d*F-b*B)*A,e[4]=(g*F-b*y)*A,e[5]=-(g*B-d*y)*A,e[6]=(d*w-b*h)*A,e[7]=-(g*w-b*v)*A,e[8]=(g*h-d*v)*A;for(let k=0;k<9;k++)n[k]=.5*(n[k]+e[k])}for(let f=0;f<9;f++)if(!Number.isFinite(n[f]))return!1;const s=n[0],c=n[1],r=n[2],o=n[3],l=n[4],p=n[5],i=n[6],u=n[7],t=n[8],a=s*(l*t-p*u)-c*(o*t-p*i)+r*(o*u-l*i);if(!Number.isFinite(a)||!(a>.99))return!1;let m=0;for(let f=0;f<3;f++)for(let g=0;g<3;g++){const d=n[f]*n[g]+n[3+f]*n[3+g]+n[6+f]*n[6+g],b=f===g?d-1:d;m+=b*b}return Number.isFinite(m)&&m<1e-12}function Ko(n,e,s,c,r){const o=e*e,l=s&&s.length>=o?s:new Float64Array(o);l.set(n.subarray(0,o));const p=c&&c.length>=o?c:new Float64Array(o);p.fill(0,0,o);for(let a=0;a<e;a++)p[a*e+a]=1;for(let a=0;a<25;a++){let m=0,f=0;for(let g=0;g<e;g++){f+=l[g*e+g]*l[g*e+g];for(let d=g+1;d<e;d++){const b=l[g*e+d];m+=b*b}}if(m<=1e-24*(f+m)||m===0)break;for(let g=0;g<e-1;g++)for(let d=g+1;d<e;d++){const b=l[g*e+d];if(Math.abs(b)<=1e-24)continue;const v=l[g*e+g],h=l[d*e+d],w=(h-v)/(2*b),y=w===0?1:(w>0?1:-1)/(Math.abs(w)+Math.sqrt(w*w+1)),B=1/Math.sqrt(y*y+1),F=y*B;l[g*e+g]=v-y*b,l[d*e+d]=h+y*b,l[g*e+d]=0,l[d*e+g]=0;for(let P=0;P<e;P++){if(P===g||P===d)continue;const O=l[P*e+g],N=l[P*e+d],L=B*O-F*N,A=F*O+B*N;l[P*e+g]=L,l[g*e+P]=L,l[P*e+d]=A,l[d*e+P]=A}for(let P=0;P<e;P++){const O=p[P*e+g],N=p[P*e+d];p[P*e+g]=B*O-F*N,p[P*e+d]=F*O+B*N}}}let i=0,u=l[0];for(let a=1;a<e;a++){const m=l[a*e+a];m<u&&(u=m,i=a)}const t=r&&r.length>=e?r:new Float64Array(e);for(let a=0;a<e;a++)t[a]=p[a*e+i];return t}let Fr=null,fo=!1;async function Zo(){if(Fr)return!0;if(fo)return!1;fo=!0;try{const n=await import("./reconstruction-6aVF08-8.js");return typeof n.default=="function"&&await n.default(),Fr=n,!0}catch{return!1}}function uo(n,e,s,c,r,o,l,p=100){const i=n.imageCamera[e],u=n.cameraModel[i],t=Nr(u,o,!1,l),a=6+t.length,m=n.rotation.slice(e*9,e*9+9),f=n.translation.slice(e*3,e*3+3),g=n.cameraParams.slice(i*Ln,(i+1)*Ln),d=new Float64Array(9),b=new Float64Array(3),v=new Float64Array(Ln),h=new Float64Array(Ln),w=new Float64Array(2),y=new Float64Array(6),B=new Float64Array(2*Ln),F=new Float64Array(a),P=new Float64Array(a),O=new Float64Array(a*a),N=new Float64Array(a*a),L=new Float64Array(a),A=new Float64Array(a),k=new Float64Array(a),E=new Uint8Array(r),_=(x,I,j,S)=>{let M=0,R=0,H=0;S&&(O.fill(0),L.fill(0),E.fill(0));for(let U=0;U<r;U++){const X=s[U*3],V=s[U*3+1],C=s[U*3+2],G=x[0]*X+x[1]*V+x[2]*C,Z=x[3]*X+x[4]*V+x[5]*C,J=x[6]*X+x[7]*V+x[8]*C,wn=G+I[0],Bn=Z+I[1],rn=J+I[2];if(!S&&!E[U])continue;if(!(rn>Ee)){if(!S)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(S?Io(j,0,u,wn,Bn,rn,w,y,B):Lt(j,0,u,wn,Bn,rn,w,0))){if(!S)return{cost:1/0,meanErr:1/0,valid:0};continue}S&&(E[U]=1);const Hn=w[0]-c[U*2],fe=w[1]-c[U*2+1],le=Hn*Hn+fe*fe;if(M+=Math.log1p(le),R+=Math.sqrt(le),H+=1,!S)continue;const Un=1/Math.sqrt(1+le),he=Hn*Un,me=fe*Un,ee=y[0],Se=y[1],hn=y[2],q=y[3],K=y[4],Tn=y[5];F[0]=(-Se*J+hn*Z)*Un,F[1]=(ee*J-hn*G)*Un,F[2]=(-ee*Z+Se*G)*Un,F[3]=ee*Un,F[4]=Se*Un,F[5]=hn*Un,P[0]=(-K*J+Tn*Z)*Un,P[1]=(q*J-Tn*G)*Un,P[2]=(-q*Z+K*G)*Un,P[3]=q*Un,P[4]=K*Un,P[5]=Tn*Un;for(let Vn=0;Vn<t.length;Vn++){const ie=t[Vn];F[6+Vn]=B[ie]*Un,P[6+Vn]=B[Ln+ie]*Un}for(let Vn=0;Vn<a;Vn++){L[Vn]+=F[Vn]*he+P[Vn]*me;for(let ie=Vn;ie<a;ie++){const Qn=F[Vn]*F[ie]+P[Vn]*P[ie];O[Vn*a+ie]+=Qn,Vn!==ie&&(O[ie*a+Vn]+=Qn)}}}return{cost:M,meanErr:H>0?R/H:1/0,valid:H}};let D=1e-4,z=_(m,f,g,!0);if(z.valid<4)return{ok:!1,meanErrPx:1/0};for(let x=0;x<p;x++){N.set(O);for(let j=0;j<a;j++){const S=Math.max(O[j*a+j],1e-12);N[j*a+j]+=D*S,A[j]=-L[j]}if(!Co(N,A,k,a)){if(D*=10,D>1e8)break;continue}io(k[0],k[1],k[2],m,0,d,0),b[0]=f[0]+k[3],b[1]=f[1]+k[4],b[2]=f[2]+k[5],v.set(g);for(let j=0;j<t.length;j++)v[t[j]]+=k[6+j];const I=_(d,b,v,!1);if(I.valid>=4&&I.valid>=z.valid&&I.cost<z.cost){const j=z.cost-I.cost<=1e-10*Math.max(1e-12,z.cost);if(m.set(d),f.set(b),g.set(v),j||x+1>=p){z=I;break}z=_(m,f,g,!0),D=Math.max(D/10,1e-12)}else if(D*=10,D>1e8)break}for(let x=0;x<9;x++)if(!Number.isFinite(m[x]))return{ok:!1,meanErrPx:1/0};for(let x=0;x<3;x++)if(!Number.isFinite(f[x]))return{ok:!1,meanErrPx:1/0};for(let x=0;x<Ln;x++)if(!Number.isFinite(g[x]))return{ok:!1,meanErrPx:1/0};return h.set(g),n.rotation.set(m,e*9),n.translation.set(f,e*3),t.length>0&&(n.cameraParams.set(h,i*Ln),n.raysDirty=!0),{ok:!0,meanErrPx:z.meanErr}}function Jo(n,e,s,c,r,o,l=12,p=500,i=0){if(s<6)return null;const[u,t,a,m]=oo(c,r,o),f=u>1e-9?1/u:1,g=t>1e-9?1/t:1,d=l*l,b=new Float64Array(2),v=new Uint8Array(s),h=(C,G)=>{let Z=0;for(let J=0;J<s;J++){const wn=n[J*3],Bn=n[J*3+1],rn=n[J*3+2],yn=C[0]*wn+C[1]*Bn+C[2]*rn+G[0],Hn=C[3]*wn+C[4]*Bn+C[5]*rn+G[1],fe=C[6]*wn+C[7]*Bn+C[8]*rn+G[2];if(!(fe>Ee)){v[J]=0;continue}if(!Lt(c,r,o,yn,Hn,fe,b,0)){v[J]=0;continue}const le=b[0]-e[J*2],Un=b[1]-e[J*2+1];le*le+Un*Un<=d?(v[J]=1,Z+=1):v[J]=0}return Z},w=new Float64Array(2),y=[],B=new Int32Array(s).fill(-1),F=new Float64Array(s*2);for(let C=0;C<s;C++){const G=(e[C*2]-a)*f,Z=(e[C*2+1]-m)*g;if(Xo(c,r,o,G,Z,w,0)){const J=y.length;B[C]=J,y.push(C),F[J*2]=w[0],F[J*2+1]=w[1]}}const P=y.length;if(P<6)return null;if(Fr?.solve_pnp){let C=0,G=0,Z=0;for(let rn=0;rn<P;rn++){const yn=y[rn]*3;C+=n[yn],G+=n[yn+1],Z+=n[yn+2]}C/=P,G/=P,Z/=P;const J=new Float32Array(P*3),wn=new Float32Array(P*2);for(let rn=0;rn<P;rn++){const yn=y[rn];J[rn*3]=n[yn*3]-C,J[rn*3+1]=n[yn*3+1]-G,J[rn*3+2]=n[yn*3+2]-Z,wn[rn*2]=u*F[rn*2]+a,wn[rn*2+1]=t*F[rn*2+1]+m}const Bn=Fr.solve_pnp(J,wn,u,t,a,m,l,p,i>>>0);if(Bn&&Bn.length>=12+P){const rn=new Float64Array(9);for(let fe=0;fe<9;fe++)rn[fe]=Bn[fe];const yn=new Float64Array([Bn[9]-(rn[0]*C+rn[1]*G+rn[2]*Z),Bn[10]-(rn[3]*C+rn[4]*G+rn[5]*Z),Bn[11]-(rn[6]*C+rn[7]*G+rn[8]*Z)]),Hn=h(rn,yn);if(Hn>=6)return{R:rn,t:yn,inliers:v.slice(),inlierCount:Hn}}}const O=new Float64Array(144),N=new Float64Array(144),L=new Float64Array(144),A=new Float64Array(12),k=new Float64Array(12),E=new Float64Array(9),_=new Float64Array(9),D=new Float64Array(3),z=C=>{const G=C.length;if(G<6)return!1;let Z=0,J=0,wn=0;for(let q=0;q<G;q++){const K=C[q]*3;Z+=n[K],J+=n[K+1],wn+=n[K+2]}Z/=G,J/=G,wn/=G;let Bn=0;for(let q=0;q<G;q++){const K=C[q]*3;Bn+=Math.hypot(n[K]-Z,n[K+1]-J,n[K+2]-wn)}const rn=Bn>1e-12?Math.sqrt(3)*G/Bn:1;O.fill(0);for(let q=0;q<G;q++){const K=C[q],Tn=B[K];if(Tn<0)continue;const Vn=(n[K*3]-Z)*rn,ie=(n[K*3+1]-J)*rn,Qn=(n[K*3+2]-wn)*rn,je=F[Tn*2],De=F[Tn*2+1];k[0]=Vn,k[1]=ie,k[2]=Qn,k[3]=1,k[4]=0,k[5]=0,k[6]=0,k[7]=0,k[8]=-je*Vn,k[9]=-je*ie,k[10]=-je*Qn,k[11]=-je;for(let Jn=0;Jn<12;Jn++){const Ye=k[Jn];for(let Oe=Jn;Oe<12;Oe++)O[Jn*12+Oe]+=Ye*k[Oe]}k[0]=0,k[1]=0,k[2]=0,k[3]=0,k[4]=Vn,k[5]=ie,k[6]=Qn,k[7]=1,k[8]=-De*Vn,k[9]=-De*ie,k[10]=-De*Qn,k[11]=-De;for(let Jn=0;Jn<12;Jn++){const Ye=k[Jn];for(let Oe=Jn;Oe<12;Oe++)O[Jn*12+Oe]+=Ye*k[Oe]}}for(let q=0;q<12;q++)for(let K=q+1;K<12;K++)O[K*12+q]=O[q*12+K];const yn=Ko(O,12,N,L,A);if(!yn)return!1;E[0]=yn[0],E[1]=yn[1],E[2]=yn[2],E[3]=yn[4],E[4]=yn[5],E[5]=yn[6],E[6]=yn[8],E[7]=yn[9],E[8]=yn[10];let Hn=yn[3],fe=yn[7],le=yn[11];if(le<0){for(let q=0;q<9;q++)E[q]=-E[q];Hn=-Hn,fe=-fe,le=-le}const Un=Math.hypot(E[0],E[1],E[2],E[3],E[4],E[5],E[6],E[7],E[8])/Math.sqrt(3);if(!(Un>1e-12)||!Number.isFinite(Un))return!1;for(let q=0;q<9;q++)_[q]=E[q]/Un;let he=Hn/Un,me=fe/Un,ee=le/Un;if(_[0]*(_[4]*_[8]-_[5]*_[7])-_[1]*(_[3]*_[8]-_[5]*_[6])+_[2]*(_[3]*_[7]-_[4]*_[6])<0){for(let q=0;q<9;q++)_[q]=-_[q];he=-he,me=-me,ee=-ee}if(!Ho(_))return!1;D[0]=he/rn-(_[0]*Z+_[1]*J+_[2]*wn),D[1]=me/rn-(_[3]*Z+_[4]*J+_[5]*wn),D[2]=ee/rn-(_[6]*Z+_[7]*J+_[8]*wn);let hn=0;for(let q=0;q<G;q++){const K=C[q]*3;_[6]*n[K]+_[7]*n[K+1]+_[8]*n[K+2]+D[2]>Ee&&(hn+=1)}return!(hn<G*.5)},x=new Float64Array(9),I=new Float64Array(3);let j=!1;const S=new Uint8Array(s);let M=0,R=(i^2654435769)>>>0||12345;const H=C=>(R^=R<<13,R^=R>>>17,R^=R<<5,(R>>>0)%C),U=Math.max(0,p),X=[];if(z(y)){const C=h(_,D);C>M&&(M=C,j=!0,x.set(_),I.set(D),S.set(v))}for(let C=0;C<U&&M<s*.9;C++){for(X.length=0;X.length<6;){const Z=y[H(P)];X.includes(Z)||X.push(Z)}if(!z(X))continue;const G=h(_,D);G>M&&(M=G,j=!0,x.set(_),I.set(D),S.set(v))}if(!j||M<6)return null;const V=[];for(let C=0;C<s;C++)S[C]&&B[C]>=0&&V.push(C);if(z(V)){const C=h(_,D);C>=M&&(M=C,x.set(_),I.set(D),S.set(v))}return{R:x,t:I,inliers:S,inlierCount:M}}const $o=15,Qo=256,ni=10,ei=3,Ir=new Float64Array(3),hr=new Float64Array(3),lt=new Float64Array(3),vt=new Float64Array(9);let Ar=new Uint8Array(32),Br=new Float64Array(96),mo=new Float64Array(96),Jt=new Int32Array(32),Cr=new Int32Array(32),ur=new Float64Array(32),Xr=0;function ti(n,e,s,c,r){const o=s*9,l=s*3,p=e[l],i=e[l+1],u=e[l+2];c[r]=-(n[o]*p+n[o+3]*i+n[o+6]*u),c[r+1]=-(n[o+1]*p+n[o+4]*i+n[o+7]*u),c[r+2]=-(n[o+2]*p+n[o+5]*i+n[o+8]*u)}function kr(n,e,s,c,r,o,l,p,i,u,t){if(t<=0)return!0;if(t>Math.PI*.5)return!1;const a=l-n,m=p-e,f=i-s,g=l-c,d=p-r,b=i-o,v=a*a+m*m+f*f,h=g*g+d*d+b*b;if(!(v>1e-36)||!(h>1e-36))return!1;const w=a*g+m*d+f*b;return w*w<=u*v*h}function Eo(n,e,s,c,r,o,l,p,i,u,t,a){const m=s*9,f=l*9,g=n[m]*c+n[m+3]*r+n[m+6]*o,d=n[m+1]*c+n[m+4]*r+n[m+7]*o,b=n[m+2]*c+n[m+5]*r+n[m+8]*o,v=n[f]*p+n[f+3]*i+n[f+6]*u,h=n[f+1]*p+n[f+4]*i+n[f+7]*u,w=n[f+2]*p+n[f+5]*i+n[f+8]*u,y=s*3,B=l*3,F=e[y],P=e[y+1],O=e[y+2],N=e[B],L=e[B+1],A=e[B+2],k=F-N,E=P-L,_=O-A,D=g*g+d*d+b*b,z=g*v+d*h+b*w,x=v*v+h*h+w*w,I=D*x-z*z;if(!(I>1e-12)||!Number.isFinite(I))return!1;const j=g*k+d*E+b*_,S=v*k+h*E+w*_,M=1/I,R=(z*S-x*j)*M,H=(D*S-z*j)*M;if(!(R>Ee&&H>Ee)||!Number.isFinite(R)||!Number.isFinite(H))return!1;const U=.5*(F+R*g+N+H*v),X=.5*(P+R*d+L+H*h),V=.5*(O+R*b+A+H*w);return!Number.isFinite(U)||!Number.isFinite(X)||!Number.isFinite(V)?!1:(t[a]=U,t[a+1]=X,t[a+2]=V,!0)}function ri(n,e,s,c,r,o,l,p,i){const u=l*3;if(Br.length<u){let E=Br.length;for(;E<u;)E*=2;Br=new Float64Array(E),mo=new Float64Array(E)}const t=Br,a=mo;let m=0,f=0,g=0,d=0;for(let E=0;E<l;E++){if(!o[E])continue;const _=r[E],D=_*3,z=e[D],x=e[D+1],I=e[D+2];if(z*z+x*x+I*I<=1e-12)continue;const j=s[_],S=j*9;let M=n[S]*z+n[S+3]*x+n[S+6]*I,R=n[S+1]*z+n[S+4]*x+n[S+7]*I,H=n[S+2]*z+n[S+5]*x+n[S+8]*I;const U=Math.hypot(M,R,H);if(!(U>1e-12)||!Number.isFinite(U))continue;const X=1/U;M*=X,R*=X,H*=X;const V=j*3,C=c[V],G=c[V+1],Z=c[V+2],J=m*3;t[J]=C,t[J+1]=G,t[J+2]=Z,a[J]=M,a[J+1]=R,a[J+2]=H,f+=C,g+=G,d+=Z,m+=1}if(m<2)return!1;const b=1/m;f*=b,g*=b,d*=b;let v=0,h=0,w=0,y=0,B=0,F=0,P=0,O=0,N=0;for(let E=0;E<m;E++){const _=E*3,D=a[_],z=a[_+1],x=a[_+2];v+=1-D*D,h-=D*z,w-=D*x,y+=1-z*z,B-=z*x,F+=1-x*x;const I=t[_]-f,j=t[_+1]-g,S=t[_+2]-d,M=D*I+z*j+x*S;P+=I-D*M,O+=j-z*M,N+=S-x*M}if(!Bo(v,h,w,y,B,F,vt,0))return!1;const L=f+(vt[0]*P+vt[1]*O+vt[2]*N),A=g+(vt[3]*P+vt[4]*O+vt[5]*N),k=d+(vt[6]*P+vt[7]*O+vt[8]*N);return!Number.isFinite(L)||!Number.isFinite(A)||!Number.isFinite(k)?!1:(p[i]=L,p[i+1]=A,p[i+2]=k,!0)}function qr(n,e,s,c,r,o){const l=s*9,p=s*3;return n[l+6]*c+n[l+7]*r+n[l+8]*o+e[p+2]>Ee}function oi(n,e,s,c,r,o,l,p,i){const u=s*9,t=s*3,a=n[u]*l+n[u+1]*p+n[u+2]*i+e[t],m=n[u+3]*l+n[u+4]*p+n[u+5]*i+e[t+1],f=n[u+6]*l+n[u+7]*p+n[u+8]*i+e[t+2];if(!(f>Ee))return Math.PI;const g=Math.hypot(a,m,f);if(!(g>1e-18))return Math.PI;const d=(c*a+r*m+o*f)/g,b=d>1?1:d<-1?-1:d;return Math.acos(b)}function ii(n,e,s,c,r,o,l,p,i,u,t=0){if(l<2)return{ok:!1,x:0,y:0,z:0,inlierCount:0};const a=p>0&&p<Math.PI*.5,m=a?Math.cos(p):0,f=m*m,g=a?1-f:p*p,d=p*p,b=l*(a?g:d)+1,v=i>0&&i<=Math.PI*.5?Math.cos(i):1,h=v*v;let w=!1,y=-1,B=0;const F=(L,A,k,E)=>{let _=0,D=0;E&&E.fill(0,0,l);const z=r.length/3;if(Jt.length<z){let I=Jt.length;for(;I<z;)I*=2;Jt=new Int32Array(I),Cr=new Int32Array(I),ur=new Float64Array(I),Xr=0}let x=Xr+1;x===2147483647&&(Jt.fill(0),x=1),Xr=x;for(let I=0;I<l;I++){const j=o[I],S=c[j],M=j*3,R=s[M],H=s[M+1],U=s[M+2];if(R*R+H*H+U*U<=1e-12)continue;let X=-1;if(a){const V=S*9,C=S*3,G=n[V]*L+n[V+1]*A+n[V+2]*k+e[C],Z=n[V+3]*L+n[V+4]*A+n[V+5]*k+e[C+1],J=n[V+6]*L+n[V+7]*A+n[V+8]*k+e[C+2];if(J>Ee){const wn=G*G+Z*Z+J*J,Bn=R*G+H*Z+U*J,rn=Bn*Bn;if(wn>1e-36&&Bn>0&&rn>=f*wn){const yn=1-rn/wn;X=yn>0?yn:0}}}else{const V=oi(n,e,S,R,H,U,L,A,k),C=V*V;C<=d&&(X=C)}if(!(X<0)){if(Jt[S]!==x)Jt[S]=x,Cr[S]=I,ur[S]=X,_+=1,D+=X,E&&(E[I]=1);else if(X<ur[S]){const V=Cr[S];D+=X-ur[S],Cr[S]=I,ur[S]=X,E&&(E[V]=0,E[I]=1)}}}return _-D/b},P=(L,A,k,E)=>{for(let _=0;_<l;_++){if(!E[_])continue;const D=c[o[_]]*3,z=r[D],x=r[D+1],I=r[D+2];for(let j=_+1;j<l;j++){if(!E[j])continue;const S=c[o[j]]*3;if(kr(z,x,I,r[S],r[S+1],r[S+2],L,A,k,h,i))return!0}}return!1},O=(L,A)=>{const k=o[L],E=o[A],_=c[k],D=c[E];if(_===D)return;const z=k*3,x=E*3,I=s[z],j=s[z+1],S=s[z+2],M=s[x],R=s[x+1],H=s[x+2];if(I*I+j*j+S*S<=1e-12||M*M+R*R+H*H<=1e-12||!Eo(n,r,_,I,j,S,D,M,R,H,Ir,0))return;const U=Ir[0],X=Ir[1],V=Ir[2];if(!qr(n,e,_,U,X,V)||!qr(n,e,D,U,X,V))return;const C=_*3,G=D*3;if(!kr(r[C],r[C+1],r[C+2],r[G],r[G+1],r[G+2],U,X,V,h,i))return;const Z=F(U,X,V,null);Z>y&&(y=Z,lt[0]=U,lt[1]=X,lt[2]=V,w=!0)};if(l<=$o)for(let L=1;L<l;L++)for(let A=0;A<L;A++)O(A,L);else{let L=t+l*131>>>0||2654435769;const A=l-1;for(let k=0;k<Qo;k++){L^=L<<13,L^=L>>>17,L^=L<<5;const E=(L>>>0)%l;L^=L<<13,L^=L>>>17,L^=L<<5;let _=(L>>>0)%A;_>=E&&(_+=1),O(E,_)}}if(!w)return u.fill(0,0,l),{ok:!1,x:0,y:0,z:0,inlierCount:0};y=F(lt[0],lt[1],lt[2],u),B=0;for(let L=0;L<l;L++)B+=u[L];Ar.length<l&&(Ar=new Uint8Array(Math.max(l,Ar.length*2)));const N=Ar;for(let L=0;L<ni&&B>2&&ri(n,s,c,r,o,u,l,hr,0);L++){const A=hr[0],k=hr[1],E=hr[2];let _=!0;for(let x=0;x<l;x++)if(u[x]&&!qr(n,e,c[o[x]],A,k,E)){_=!1;break}if(!_)break;const D=F(A,k,E,N);if(D<=y+1e-12||!P(A,k,E,N))break;y=D,lt[0]=A,lt[1]=k,lt[2]=E;let z=0;for(let x=0;x<l;x++){const I=N[x];u[x]=I,z+=I}B=z}return B<2?(u.fill(0,0,l),{ok:!1,x:0,y:0,z:0,inlierCount:0}):{ok:!0,x:lt[0],y:lt[1],z:lt[2],inlierCount:B}}const si=5*Math.PI/180,ai=.2,ci=5,li=64;function fi(n,e){if(e<=n.alive.length)return;let s=Math.max(64,n.alive.length);for(;s<e;)s*=2;const c=new Float64Array(s*3);c.set(n.xyz.subarray(0,n.pointCount*3)),n.xyz=c;const r=new Uint8Array(s*3);r.set(n.rgb.subarray(0,n.pointCount*3)),n.rgb=r;const o=new Uint8Array(s);o.set(n.hasColor.subarray(0,n.pointCount)),n.hasColor=o;const l=new Uint8Array(s);l.set(n.alive.subarray(0,n.pointCount)),n.alive=l}function Fo(n,e,s,c,r=200,o=200,l=200,p=0){const i=n.pointCount;return fi(n,i+1),n.xyz[i*3]=e,n.xyz[i*3+1]=s,n.xyz[i*3+2]=c,n.rgb[i*3]=r,n.rgb[i*3+1]=o,n.rgb[i*3+2]=l,n.hasColor[i]=p,n.alive[i]=1,n.pointCount=i+1,i}function Ke(n){let e=0;for(let c=0;c<n.pointCount;c++)n.alive[c]&&(e+=1);let s=0;for(let c=0;c<n.numKeypoints;c++){const r=n.pointOf[c];r>=0&&n.alive[r]&&(s+=1)}return{numPoints:e,numObservations:s}}function rt(n){const{pointCount:e,alive:s,numKeypoints:c,pointOf:r}=n,o=new Int32Array(e);let l=0;for(let m=0;m<e;m++)s[m]&&(l+=1);for(let m=0;m<c;m++){const f=r[m];f>=0&&s[f]&&(o[f]+=1)}const p=new Int32Array(e+1);for(let m=0;m<e;m++)p[m+1]=p[m]+o[m];const i=p[e],u=new Int32Array(i),t=new Int32Array(i),a=new Int32Array(p.subarray(0,e));for(let m=0;m<c;m++){const f=r[m];if(f>=0&&s[f]){const g=a[f]++;u[g]=m,t[g]=f}}return{numLivePoints:l,obsKp:u,obsPt:t,ptPtr:p}}function so(n){const e=new Float64Array(n.numImages*3);for(let s=0;s<n.numImages;s++)n.registered[s]&&ti(n.rotation,n.translation,s,e,s*3);return e}function jr(n,e){const s=e*3,c=n[s],r=n[s+1],o=n[s+2];return c*c+r*r+o*o>1e-12}function ao(n){const{pointCount:e,alive:s,numKeypoints:c,pointOf:r,imageOf:o}=n,l=new Int32Array(e);for(let g=0;g<c;g++){const d=r[g];d>=0&&s[d]&&(l[d]+=1)}const p=new Int32Array(e+1);for(let g=0;g<e;g++)p[g+1]=p[g]+l[g];const i=new Int32Array(p[e]),u=new Int32Array(p.subarray(0,e));for(let g=0;g<c;g++){const d=r[g];d>=0&&s[d]&&(i[u[d]++]=o[g])}let t=new Int32Array(Math.max(64,e,s.length));t.fill(-1);let a=new Int32Array(256),m=new Int32Array(256),f=0;return{has(g,d){if(g<e){const b=p[g],v=p[g+1];for(let h=b;h<v;h++)if(i[h]===d)return!0}if(g<t.length){let b=t[g];for(;b!==-1;){if(m[b]===d)return!0;b=a[b]}}return!1},add(g,d){if(g>=t.length){const v=Math.max(g+1,t.length*2),h=new Int32Array(v);h.fill(-1),h.set(t),t=h}if(f>=m.length){const v=m.length*2,h=new Int32Array(v);h.set(a),a=h;const w=new Int32Array(v);w.set(m),m=w}const b=f++;m[b]=d,a[b]=t[g],t[g]=b}}}function ui(n,e){let s=new Uint8Array(Math.max(64,n.pointCount,n.alive.length));const{imageOffset:c,pointOf:r,alive:o}=n,l=c[e],p=c[e+1];for(let i=l;i<p;i++){const u=r[i];if(u>=0&&o[u]){if(u>=s.length){const t=new Uint8Array(Math.max(u+1,s.length*2));t.set(s),s=t}s[u]=1}}return{has(i,u){return u===e&&i<s.length&&s[i]===1},add(i,u){if(u===e){if(i>=s.length){const t=new Uint8Array(Math.max(i+1,s.length*2));t.set(s),s=t}s[i]=1}}}}function go(n,e,s,c,r,o,l){c!==void 0&&(r[c]=1);const{corrPtr:p,corrTarget:i,imageOf:u,registered:t,pointOf:a,rays:m}=n;for(let f=0;f<s;f++){const g=e[f];if(r[g])continue;const d=p[g],b=p[g+1];let v=!1;for(let h=d;h<b;h++){const w=i[h];if(o[w]!==l&&t[u[w]]&&!(a[w]>=0)&&jr(m,w)){v=!0;break}}v||(r[g]=1)}}function mi(n,e,s,c,r,o,l,p,i,u,t=0){let a=0,m=s,f=c;const g=new Uint8Array(Math.max(2,c));let d=0;for(;f>=2;){const b=ii(n.rotation,n.translation,n.rays,n.imageOf,e,m,f,n.maxAngleErrorRad,n.minTriangulationAngleRad,g,r+d*97);if(!b.ok){if(p&&d===0)if(u&&t>0)go(n,m,f,l,p,u,t);else{for(let P=0;P<f;P++)p[m[P]]=1;l!==void 0&&(p[l]=1)}break}let v=o.curStamp+1;v===2147483647&&(o.stamp.fill(0),v=1),o.curStamp=v;let h=0;for(let P=0;P<f;P++){if(!g[P])continue;const O=m[P],N=n.imageOf[O];if(o.stamp[N]!==v)o.stamp[N]=v,o.slot[N]=P,o.err[N]=-1,h+=1;else{const L=o.slot[N];let A=o.err[N];A<0&&(A=Qt(n,m[L],b.x,b.y,b.z),o.err[N]=A);const k=Qt(n,O,b.x,b.y,b.z);k<A?(g[L]=0,o.slot[N]=P,o.err[N]=k):g[P]=0}}if(h<2){if(p&&d===0)if(u&&t>0)go(n,m,f,l,p,u,t);else{for(let P=0;P<f;P++)p[m[P]]=1;l!==void 0&&(p[l]=1)}break}const w=Fo(n,b.x,b.y,b.z);let y=0;for(let P=0;P<f;P++)if(g[P]){const O=m[P];n.pointOf[O]=w,i&&i.add(w,n.imageOf[O]),a+=1}else y+=1;if(y<ei)break;const B=new Int32Array(y);let F=0;for(let P=0;P<f;P++)g[P]||(B[F++]=m[P]);m=B,f=y,d+=1}return a}function co(n,e){Ao(n);const s=so(n),{registered:c,corrPtr:r,corrTarget:o,imageOf:l,pointOf:p,imageOffset:i,numImages:u,rays:t}=n;let a=-1;if(e){let w=0;for(let y=0;y<u;y++)if(e[y]&&(w+=1,a=y,w>1)){a=-1;break}if(w===0)return 0}const m=a>=0?ui(n,a):ao(n),f={stamp:new Int32Array(u),slot:new Int32Array(u),err:new Float64Array(u),curStamp:0};let g=0,d=new Int32Array(32);const b=new Uint8Array(n.numKeypoints),v=new Int32Array(n.numKeypoints);let h=0;for(let w=0;w<u;w++){if(!c[w]||e&&!e[w])continue;const y=i[w],B=i[w+1];for(let F=y;F<B;F++){const P=r[F],O=r[F+1];if(P===O||!jr(t,F))continue;if(p[F]<0){let k=-1,E=n.maxAngleErrorRad;for(let _=P;_<O;_++){const D=o[_],z=l[D];if(!c[z])continue;const x=p[D];if(x<0||!n.alive[x]||m.has(x,w))continue;const I=x*3,j=Qt(n,F,n.xyz[I],n.xyz[I+1],n.xyz[I+2]);j<=E&&(E=j,k=x)}k>=0&&(p[F]=k,m.add(k,w),g+=1)}if(b[F])continue;h+=1,h===2147483647&&(v.fill(0),h=1);let N=0;const L=p[F]<0,A=O-P+(L?1:0);d.length<A&&(d=new Int32Array(Math.max(A,d.length*2))),L&&(d[N++]=F,v[F]=h);for(let k=P;k<O;k++){const E=o[k],_=l[E];c[_]&&(p[E]>=0||jr(t,E)&&v[E]!==h&&(v[E]=h,d[N++]=E))}N>=2&&(g+=mi(n,s,d,N,F,f,F,b,m,v,h))}}return g}function ko(n){Ao(n);const e=so(n),{pairImages:s,matchPtr:c,matchKpA:r,matchKpB:o,registered:l,pointOf:p,alive:i,imageOf:u,rays:t,rotation:a,translation:m,maxAngleErrorRad:f,minTriangulationAngleRad:g}=n,d=ao(n),b=s.length>>>1,v=new Float64Array(3),h=f>0&&f<Math.PI*.5,w=h?Math.cos(f):0,y=w*w,B=g>0&&g<=Math.PI*.5?Math.cos(g):1,F=B*B;let P=0;for(let O=0;O<b;O++){const N=s[O*2],L=s[O*2+1];if(!l[N]||!l[L])continue;const A=c[O],k=c[O+1],E=k-A;if(E===0)continue;let _=0;for(let X=A;X<k;X++){const V=p[r[X]];V>=0&&i[V]&&V===p[o[X]]&&(_+=1)}if(_>=ai*E)continue;const D=N*9,z=N*3,x=L*9,I=L*3,j=e[z],S=e[z+1],M=e[z+2],R=e[I],H=e[I+1],U=e[I+2];for(let X=A;X<k;X++){const V=r[X],C=o[X],G=p[V]>=0&&i[p[V]]?p[V]:-1,Z=p[C]>=0&&i[p[C]]?p[C]:-1;if(!(G>=0&&Z>=0))if(G>=0||Z>=0){const J=G>=0?G:Z,wn=G>=0?C:V;if(!jr(t,wn))continue;const Bn=u[wn];if(d.has(J,Bn))continue;const rn=J*3;Qt(n,wn,n.xyz[rn],n.xyz[rn+1],n.xyz[rn+2])<=si&&(p[wn]=J,d.add(J,Bn),P+=1)}else{const J=u[V],wn=u[C];if(J===wn)continue;const Bn=t[V*3],rn=t[V*3+1],yn=t[V*3+2],Hn=t[C*3],fe=t[C*3+1],le=t[C*3+2];if(Bn*Bn+rn*rn+yn*yn<=1e-12||Hn*Hn+fe*fe+le*le<=1e-12||!Eo(a,e,J,Bn,rn,yn,wn,Hn,fe,le,v,0))continue;const Un=v[0],he=v[1],me=v[2],ee=J===N&&wn===L,Se=ee?D:J*9,hn=ee?z:J*3,q=ee?x:wn*9,K=ee?I:wn*3,Tn=a[Se+6]*Un+a[Se+7]*he+a[Se+8]*me+m[hn+2],Vn=a[q+6]*Un+a[q+7]*he+a[q+8]*me+m[K+2];if(!(Tn>Ee&&Vn>Ee)||!kr(ee?j:e[hn],ee?S:e[hn+1],ee?M:e[hn+2],ee?R:e[K],ee?H:e[K+1],ee?U:e[K+2],Un,he,me,F,g))continue;if(h){const Qn=a[Se]*Un+a[Se+1]*he+a[Se+2]*me+m[hn],je=a[Se+3]*Un+a[Se+4]*he+a[Se+5]*me+m[hn+1],De=Qn*Qn+je*je+Tn*Tn,Jn=Bn*Qn+rn*je+yn*Tn;if(!(De>1e-36&&Jn>0&&Jn*Jn>=y*De))continue;const Ye=a[q]*Un+a[q+1]*he+a[q+2]*me+m[K],Oe=a[q+3]*Un+a[q+4]*he+a[q+5]*me+m[K+1],Ze=Ye*Ye+Oe*Oe+Vn*Vn,Je=Hn*Ye+fe*Oe+le*Vn;if(!(Ze>1e-36&&Je>0&&Je*Je>=y*Ze))continue}else if(Qt(n,V,Un,he,me)>f||Qt(n,C,Un,he,me)>f)continue;const ie=Fo(n,Un,he,me);p[V]=ie,p[C]=ie,d.add(ie,J),d.add(ie,wn),P+=2}}}return P}function _r(n){const{corrPtr:e,corrTarget:s,imageOf:c,registered:r,pointOf:o,alive:l,xyz:p,numKeypoints:i,numImages:u}=n,t=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,a=ao(n);let m=[],f=[];for(let w=0;w<i;w++){const y=o[w];y>=0&&l[y]&&r[c[w]]&&(m.push(w),f.push(y))}const g=new Int32Array(i),d=new Int32Array(i),b=new Float64Array(i),v=[];let h=0;for(let w=0;w<ci&&m.length>0;w++){const y=w+1;v.length=0;for(let O=0;O<m.length;O++){const N=m[O],L=f[O],A=L*3,k=p[A],E=p[A+1],_=p[A+2],D=e[N],z=e[N+1];for(let x=D;x<z;x++){const I=s[x];if(o[I]>=0)continue;const j=c[I];if(!r[j]||a.has(L,j))continue;const S=pr(n,I,k,E,_);S>t||(g[I]!==y?(g[I]=y,d[I]=L,b[I]=S,v.push(I)):S<b[I]&&(b[I]=S,d[I]=L))}}if(v.length===0)break;const B=new Map;for(let O=0;O<v.length;O++){const N=v[O],L=d[N],A=c[N];if(a.has(L,A))continue;const k=L*u+A,E=B.get(k);(E===void 0||b[N]<b[E])&&B.set(k,N)}const F=[],P=[];for(const O of B.values()){const N=d[O];o[O]=N,a.add(N,c[O]),F.push(O),P.push(N)}if(F.length===0)break;h+=F.length,m=F,f=P}return h}function Or(n,e){const{corrPtr:s,corrTarget:c,pointOf:r,alive:o,xyz:l,imageOf:p}=n,i=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,u=e??rt(n);if(u.numLivePoints<2)return 0;const{obsKp:t,ptPtr:a}=u,m=n.pointCount+1,f=new Set,g=new Uint8Array(n.pointCount),d=new Int32Array(n.numImages);let b=0;const v=new Map;let h=0;const w=F=>{const P=v.get(F);if(P!==void 0)return P;const O=a[F],N=a[F+1];if(!e)return t.subarray(O,N);let L=0;for(let E=O;E<N;E++)r[t[E]]!==F&&(L+=1);if(L===0)return t.subarray(O,N);const A=new Int32Array(N-O-L);let k=0;for(let E=O;E<N;E++){const _=t[E];r[_]===F&&(A[k++]=_)}return v.set(F,A),A};let y=null,B=u.numLivePoints;for(let F=0;F<li&&B>=2;F++){const P=F+1,O=[],N=A=>{if(A<0||!o[A]||g[A]===P)return;const k=w(A),E=k.length;if(E!==0)for(let _=0;_<E;_++){const D=k[_],z=s[D],x=s[D+1];for(let I=z;I<x;I++){const j=c[I],S=r[j];if(S<0||S===A||!o[S]||g[S]===P)continue;const M=A<S?A:S,R=A<S?S:A,H=M*m+R;if(f.has(H))continue;f.add(H);const U=M===A?k:w(M),X=R===A?k:w(R),V=U.length,C=X.length;if(V===0||C===0)continue;b+=1,b===2147483647&&(d.fill(0),b=1);let G=!1;for(let yn=0;yn<V;yn++){const Hn=p[U[yn]];if(d[Hn]===b){G=!0;break}d[Hn]=b}if(!G)for(let yn=0;yn<C;yn++){const Hn=p[X[yn]];if(d[Hn]===b){G=!0;break}d[Hn]=b}if(G)continue;const Z=1/(V+C),J=(V*l[M*3]+C*l[R*3])*Z,wn=(V*l[M*3+1]+C*l[R*3+1])*Z,Bn=(V*l[M*3+2]+C*l[R*3+2])*Z;let rn=!0;for(let yn=0;yn<V;yn++)if(pr(n,U[yn],J,wn,Bn)>i){rn=!1;break}if(rn){for(let yn=0;yn<C;yn++)if(pr(n,X[yn],J,wn,Bn)>i){rn=!1;break}}if(rn){g[M]=P,g[R]=P,O.push({a:M,b:R,mx:J,my:wn,mz:Bn,lenSum:V+C});return}}}};if(y===null)for(let A=0;A<n.pointCount;A++)N(A);else for(let A=0;A<y.length;A++)N(y[A]);if(O.length===0)break;const L=new Array(O.length);for(let A=0;A<O.length;A++){const{a:k,b:E,mx:_,my:D,mz:z,lenSum:x}=O[A],I=w(k),j=w(E),S=new Int32Array(I.length+j.length);S.set(I,0),S.set(j,I.length),v.set(k,S),v.delete(E),n.xyz[k*3]=_,n.xyz[k*3+1]=D,n.xyz[k*3+2]=z,!n.hasColor[k]&&n.hasColor[E]&&(n.rgb[k*3]=n.rgb[E*3],n.rgb[k*3+1]=n.rgb[E*3+1],n.rgb[k*3+2]=n.rgb[E*3+2],n.hasColor[k]=1);for(let M=0;M<j.length;M++)n.pointOf[j[M]]=k;n.alive[E]=0,B-=1,h+=x,L[A]=k}y=L}return h}function nr(n,e){const s=e??rt(n),{obsKp:c,ptPtr:r}=s,{rotation:o,translation:l,imageOf:p,xyz:i,pointOf:u,alive:t}=n;let a=0;for(let m=0;m<n.pointCount;m++){if(!t[m])continue;const f=r[m],g=r[m+1],d=g-f;if(d<2){for(let y=f;y<g;y++)u[c[y]]=-1;t[m]=0,a+=d;continue}const b=i[m*3],v=i[m*3+1],h=i[m*3+2];let w=0;for(let y=f;y<g;y++){const B=c[y],F=p[B],P=F*9,O=F*3;o[P+6]*b+o[P+7]*v+o[P+8]*h+l[O+2]>Ee||(w+=1)}if(w!==0)if(d-w<2){for(let y=f;y<g;y++)u[c[y]]=-1;t[m]=0,a+=d}else for(let y=f;y<g;y++){const B=c[y],F=p[B],P=F*9,O=F*3;o[P+6]*b+o[P+7]*v+o[P+8]*h+l[O+2]>Ee||(u[B]=-1,a+=1)}}return a}function er(n,e,s,c){const r=n.maxReprojectionErrorPx,o=n.minTriangulationAngleRad,l=r*r,p=o>0&&o<=Math.PI*.5?Math.cos(o):1,i=p*p,u=c??rt(n),{obsKp:t,ptPtr:a}=u,{xyz:m,pointOf:f,alive:g,imageOf:d}=n,b=so(n),v=new Int32Array(n.numImages),h=new Int32Array(n.numImages),w=new Float64Array(n.numImages);let y=0,B=new Int32Array(32),F=0;for(let P=0;P<n.pointCount;P++){if(!g[P])continue;const O=a[P],N=a[P+1],L=N-O;if(!c&&L<2){for(let x=O;x<N;x++)f[t[x]]=-1;g[P]=0,F+=L;continue}const A=m[P*3],k=m[P*3+1],E=m[P*3+2];if(!Number.isFinite(A)||!Number.isFinite(k)||!Number.isFinite(E)){let x=0;for(let I=O;I<N;I++){const j=t[I];(!c||f[j]===P)&&(f[j]=-1,x+=1)}g[P]=0,F+=x;continue}B.length<L&&(B=new Int32Array(Math.max(L,B.length*2))),y+=1,y===2147483647&&(v.fill(0),y=1);let _=0,D=0;for(let x=O;x<N;x++){const I=t[x];if(c&&f[I]!==P)continue;_+=1;const j=pr(n,I,A,k,E);if(j<=l){const S=d[I];v[S]!==y?(v[S]=y,h[S]=D,w[S]=j,B[D++]=I):j<w[S]?(f[B[h[S]]]=-1,B[h[S]]=I,w[S]=j):f[I]=-1}else f[I]=-1}if(D<2){for(let x=0;x<D;x++)f[B[x]]=-1;g[P]=0,F+=_;continue}F+=_-D;let z=!1;for(let x=0;x<D&&!z;x++){const I=d[B[x]]*3,j=b[I],S=b[I+1],M=b[I+2];for(let R=x+1;R<D;R++){const H=d[B[R]]*3;if(kr(j,S,M,b[H],b[H+1],b[H+2],A,k,E,i,o)){z=!0;break}}}if(!z){for(let x=0;x<D;x++)f[B[x]]=-1;g[P]=0,F+=D}}return F}function Mt(n){const{numKeypoints:e,pointOf:s,alive:c,xyz:r}=n;let o=0,l=0;for(let p=0;p<e;p++){const i=s[p];if(i<0||!c[i])continue;const u=pr(n,p,r[i*3],r[i*3+1],r[i*3+2]);Number.isFinite(u)&&(o+=Math.sqrt(u),l+=1)}return l>0?o/l:0}const gi=900,di=2e6;function pi(n,e,s){const{obsKp:c,ptPtr:r}=s.existingCsr??rt(n),o=s.existingCsr!==void 0,l=s.maxObsPerPoint!==void 0&&s.maxObsPerPoint>=4?Math.floor(s.maxObsPerPoint):0;let p=null;if(l>0){p=new Uint32Array(n.numImages);for(let x=0;x<n.pointCount;x++){if(!n.alive[x])continue;const I=r[x],j=r[x+1];for(let S=I;S<j;S++){const M=c[S];if(o&&n.pointOf[M]!==x)continue;const R=n.imageOf[M];n.registered[R]&&(s.includeImages&&!s.includeImages[R]||(p[R]+=1))}}}const i=[],u=[],t=[],a=[0],m=[];let f=new Uint8Array(0);for(let x=0;x<n.pointCount;x++){if(!n.alive[x])continue;const I=r[x],j=r[x+1];m.length=0;let S=!0,M=-1;for(let H=I;H<j;H++){const U=c[H];if(o&&n.pointOf[U]!==x)continue;const X=n.imageOf[U];n.registered[X]&&(s.includeImages&&!s.includeImages[X]||(X<M&&(S=!1),M=X,m.push(U)))}if(m.length<2)continue;S||m.sort((H,U)=>n.imageOf[H]-n.imageOf[U]);const R=i.length;if(i.push(x),l>0&&p&&m.length>l){const H=m.length;f.length<H?f=new Uint8Array(H):f.fill(0,0,H),f[0]=1,f[H-1]=1;for(let U=1;U<l-1;U++)f[Math.round(U*(H-1)/(l-1))]=1;for(let U=0;U<H;U++){const X=m[U];(f[U]||p[n.imageOf[X]]<24)&&(u.push(X),t.push(R))}}else for(let H=0;H<m.length;H++)u.push(m[H]),t.push(R);a.push(u.length)}const g=i.length,d=u.length,b=Int32Array.from(u),v=Int32Array.from(t),h=Int32Array.from(a),w=new Int32Array(d),y=new Int32Array(d),B=new Uint8Array(n.numImages),F=new Uint8Array(n.numCameras);for(let x=0;x<d;x++){const I=n.imageOf[b[x]];w[x]=I;const j=n.imageCamera[I];y[x]=j,B[I]=1,F[j]=1}const P=new Uint8Array(n.numImages*6);for(let x=0;x<n.numImages;x++)if(!B[x]||e.constantPose[x])for(let I=0;I<6;I++)P[x*6+I]=1;for(const x of e.fixedTranslation)x.image>=0&&x.image<n.numImages&&(P[x.image*6+3+x.axis]=1);let O=0;const N=new Int32Array(n.numImages*6).fill(-1),L=new Int32Array(n.numImages).fill(-1),A=new Int32Array(n.numImages);for(let x=0;x<n.numImages;x++){let I=0;for(let j=0;j<6;j++)P[x*6+j]||(I===0&&(L[x]=O),N[x*6+j]=O++,I+=1);A[x]=I}const k=O,E=new Array(n.numCameras),_=new Int32Array(n.numCameras*Ln).fill(-1);for(let x=0;x<n.numCameras;x++){if(!F[x]||s.constantCamera?.[x]){E[x]=[];continue}const I=Nr(n.cameraModel[x],s.refineFocalLength,s.refinePrincipalPoint,s.refineExtraParams);E[x]=I;for(let j=0;j<I.length;j++)_[x*Ln+I[j]]=O++}const D=new Int32Array(O).fill(-1);for(let x=0;x<n.numImages;x++){const I=L[x],j=A[x];for(let S=0;S<j;S++)D[I+S]=x}const z=new Int32Array(d+1);for(let x=0;x<d;x++)z[x+1]=z[x]+A[w[x]]+E[y[x]].length;return{activePts:i,numPts:g,numObs:d,numPoseY:k,numY:O,obsKp:b,obsPt:v,obsImg:w,obsCam:y,activePtPtr:h,usedImg:B,poseParamIdx:N,imgPoseStart:L,imgPoseLen:A,yToImg:D,camFreeCols:E,camParamIdx:_,obsPtr:z}}function $t(n,e,s){const c=s.gradientTolerance??1e-4,r=pi(n,e,s),{activePts:o,numPts:l,numObs:p,numPoseY:i,numY:u,obsKp:t,obsPt:a,obsImg:m,obsCam:f,activePtPtr:g,usedImg:d,poseParamIdx:b,imgPoseStart:v,imgPoseLen:h,yToImg:w,camFreeCols:y,camParamIdx:B,obsPtr:F}=r;if(l===0||p===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const P=new Float64Array(n.rotation),O=new Float64Array(n.translation),N=new Float64Array(n.cameraParams),L=new Float64Array(l*3);for(let T=0;T<l;T++){const $=o[T]*3;L[T*3]=n.xyz[$],L[T*3+1]=n.xyz[$+1],L[T*3+2]=n.xyz[$+2]}const A=new Float64Array(n.rotation.length),k=new Float64Array(n.translation.length),E=new Float64Array(n.cameraParams.length),_=new Float64Array(l*3),D=F[p],z=new Int32Array(p),x=new Uint8Array(p),I=new Int32Array(D),j=new Float64Array(p*2),S=new Float64Array(D),M=new Float64Array(D),R=new Float64Array(p*6);let H=0;for(let T=0;T<l;T++){const $=g[T+1]-g[T];H+=$*($+1)*.5}const U=u<=gi&&H<=di,X=U?new Float64Array(D*3):new Float64Array(0),V=U?new Float64Array(u*u):new Float64Array(0),C=U?new Int32Array(0):new Int32Array(n.numImages),G=U?new Uint8Array(0):new Uint8Array(n.numImages);let Z=0;const J=U?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),wn=U?new Int32Array(0):new Int32Array(n.numCameras),Bn=U?new Uint8Array(0):new Uint8Array(n.numCameras);let rn=0;if(!U){for(let T=0;T<n.numImages;T++){C[T]=Z;const $=h[T];Z+=$*$}for(let T=0;T<n.numCameras;T++){wn[T]=rn;const $=y[T];$.length>0&&(J[T]=B[T*Ln+$[0]],rn+=$.length*$.length)}}const yn=U?new Float64Array(0):new Float64Array(Z),Hn=U?new Float64Array(0):new Float64Array(Z),fe=U?new Float64Array(0):new Float64Array(n.numImages*6),le=U?new Float64Array(0):new Float64Array(rn),Un=U?new Float64Array(0):new Float64Array(rn),he=U?new Float64Array(0):new Float64Array(n.numCameras*Ln),me=new Float64Array(u),ee=new Float64Array(l*3),Se=new Float64Array(u),hn=new Float64Array(l*3),q=new Float64Array(l*9),K=new Float64Array(l*9),Tn=new Float64Array(2),Vn=new Float64Array(6),ie=new Float64Array(2*Ln),Qn=new Float64Array(12),je=(T,$,tn,vn)=>{let bn=0,an=0;for(let Pn=0;Pn<p;Pn++){const _n=t[Pn],gn=m[Pn],On=f[Pn],Y=a[Pn],en=n.cameraModel[On],nn=gn*9,mn=gn*3,sn=Y*3,kn=vn[sn],dn=vn[sn+1],In=vn[sn+2],En=T[nn]*kn+T[nn+1]*dn+T[nn+2]*In+$[mn],zn=T[nn+3]*kn+T[nn+4]*dn+T[nn+5]*In+$[mn+1],Xn=T[nn+6]*kn+T[nn+7]*dn+T[nn+8]*In+$[mn+2];if(!(Xn>Ee)||!Lt(tn,On,en,En,zn,Xn,Tn,0))continue;const on=Tn[0]-n.xy[_n*2],An=Tn[1]-n.xy[_n*2+1];bn+=Math.hypot(on,An),an+=1}return an>0?bn/an:0},De=(T,$,tn,vn,bn)=>{let an=0,Pn=0,_n=0;bn&&(me.fill(0),ee.fill(0),Se.fill(0),hn.fill(0),q.fill(0),x.fill(0),U?V.fill(0):(yn.fill(0),le.fill(0)));for(let gn=0;gn<p;gn++){if(!bn&&!x[gn])continue;const On=t[gn],Y=m[gn],en=f[gn],nn=a[gn],mn=n.cameraModel[en],sn=Y*9,kn=Y*3,dn=nn*3,In=vn[dn],En=vn[dn+1],zn=vn[dn+2],Xn=T[sn]*In+T[sn+1]*En+T[sn+2]*zn,on=T[sn+3]*In+T[sn+4]*En+T[sn+5]*zn,An=T[sn+6]*In+T[sn+7]*En+T[sn+8]*zn,Wn=Xn+$[kn],qn=on+$[kn+1],Dn=An+$[kn+2];if(!(Dn>Ee)){if(!bn)return{cost:1/0,meanErr:1/0};z[gn]=0,j[gn*2]=0,j[gn*2+1]=0,R.fill(0,gn*6,gn*6+6);continue}if(!(bn?Io(tn,en,mn,Wn,qn,Dn,Tn,Vn,ie):Lt(tn,en,mn,Wn,qn,Dn,Tn,0))){if(!bn)return{cost:1/0,meanErr:1/0};z[gn]=0,j[gn*2]=0,j[gn*2+1]=0,R.fill(0,gn*6,gn*6+6);continue}const Fn=Tn[0]-n.xy[On*2],Nn=Tn[1]-n.xy[On*2+1],pn=Fn*Fn+Nn*Nn,Cn=Math.sqrt(1+pn);if(an+=pn/(Cn+1),_n+=1,!bn)continue;Pn+=Math.sqrt(pn),x[gn]=1;const fn=1/Math.sqrt(Cn),te=Fn*fn,Be=Nn*fn;j[gn*2]=te,j[gn*2+1]=Be;const Ne=Vn[0],qe=Vn[1],We=Vn[2],Q=Vn[3],ln=Vn[4],Mn=Vn[5],re=(Ne*T[sn]+qe*T[sn+3]+We*T[sn+6])*fn,Gn=(Ne*T[sn+1]+qe*T[sn+4]+We*T[sn+7])*fn,Pe=(Ne*T[sn+2]+qe*T[sn+5]+We*T[sn+8])*fn,ve=(Q*T[sn]+ln*T[sn+3]+Mn*T[sn+6])*fn,Rn=(Q*T[sn+1]+ln*T[sn+4]+Mn*T[sn+7])*fn,xn=(Q*T[sn+2]+ln*T[sn+5]+Mn*T[sn+8])*fn,oe=gn*6;R[oe]=re,R[oe+1]=Gn,R[oe+2]=Pe,R[oe+3]=ve,R[oe+4]=Rn,R[oe+5]=xn,ee[dn]+=re*te+ve*Be,ee[dn+1]+=Gn*te+Rn*Be,ee[dn+2]+=Pe*te+xn*Be;const jn=nn*9,_e=re*re+ve*ve,Ve=re*Gn+ve*Rn,ct=re*Pe+ve*xn,cn=Gn*Gn+Rn*Rn,de=Gn*Pe+Rn*xn,Me=Pe*Pe+xn*xn;q[jn]+=_e,q[jn+1]+=Ve,q[jn+2]+=ct,q[jn+3]+=Ve,q[jn+4]+=cn,q[jn+5]+=de,q[jn+6]+=ct,q[jn+7]+=de,q[jn+8]+=Me,hn[dn]+=_e,hn[dn+1]+=cn,hn[dn+2]+=Me,Qn[0]=-qe*An+We*on,Qn[1]=Ne*An-We*Xn,Qn[2]=-Ne*on+qe*Xn,Qn[3]=Ne,Qn[4]=qe,Qn[5]=We,Qn[6]=-ln*An+Mn*on,Qn[7]=Q*An-Mn*Xn,Qn[8]=-Q*on+ln*Xn,Qn[9]=Q,Qn[10]=ln,Qn[11]=Mn;let pe=0;const Kn=F[gn],ke=Kn*3;for(let Ce=0;Ce<6;Ce++){const ne=b[Y*6+Ce];if(ne<0)continue;const ce=Qn[Ce]*fn,Zn=Qn[6+Ce]*fn,se=Kn+pe;I[se]=ne,S[se]=ce,M[se]=Zn,me[ne]+=ce*te+Zn*Be,Se[ne]+=ce*ce+Zn*Zn,U&&(X[ke+pe*3]=ce*re+Zn*ve,X[ke+pe*3+1]=ce*Gn+Zn*Rn,X[ke+pe*3+2]=ce*Pe+Zn*xn),pe+=1}const ht=y[en];for(let Ce=0;Ce<ht.length;Ce++){const ne=ht[Ce],ce=B[en*Ln+ne];if(ce<0)continue;const Zn=ie[ne]*fn,se=ie[Ln+ne]*fn,Ie=Kn+pe;I[Ie]=ce,S[Ie]=Zn,M[Ie]=se,me[ce]+=Zn*te+se*Be,Se[ce]+=Zn*Zn+se*se,U&&(X[ke+pe*3]=Zn*re+se*ve,X[ke+pe*3+1]=Zn*Gn+se*Rn,X[ke+pe*3+2]=Zn*Pe+se*xn),pe+=1}if(z[gn]=pe,U&&pe>0)if(h[Y]===6){const ne=v[Y],ce=S[Kn],Zn=M[Kn],se=S[Kn+1],Ie=M[Kn+1],et=S[Kn+2],$e=M[Kn+2],He=S[Kn+3],dt=M[Kn+3],Ft=S[Kn+4],kt=M[Kn+4],jt=S[Kn+5],_t=M[Kn+5];let ye=ne*u+ne;V[ye]+=ce*ce+Zn*Zn,ye+=u,V[ye]+=se*ce+Ie*Zn,V[ye+1]+=se*se+Ie*Ie,ye+=u,V[ye]+=et*ce+$e*Zn,V[ye+1]+=et*se+$e*Ie,V[ye+2]+=et*et+$e*$e,ye+=u,V[ye]+=He*ce+dt*Zn,V[ye+1]+=He*se+dt*Ie,V[ye+2]+=He*et+dt*$e,V[ye+3]+=He*He+dt*dt,ye+=u,V[ye]+=Ft*ce+kt*Zn,V[ye+1]+=Ft*se+kt*Ie,V[ye+2]+=Ft*et+kt*$e,V[ye+3]+=Ft*He+kt*dt,V[ye+4]+=Ft*Ft+kt*kt,ye+=u,V[ye]+=jt*ce+_t*Zn,V[ye+1]+=jt*se+_t*Ie,V[ye+2]+=jt*et+_t*$e,V[ye+3]+=jt*He+_t*dt,V[ye+4]+=jt*Ft+_t*kt,V[ye+5]+=jt*jt+_t*_t;for(let Zt=6;Zt<pe;Zt++){const Dt=I[Kn+Zt]*u,zt=S[Kn+Zt],Gt=M[Kn+Zt];V[Dt+ne]+=zt*ce+Gt*Zn,V[Dt+ne+1]+=zt*se+Gt*Ie,V[Dt+ne+2]+=zt*et+Gt*$e,V[Dt+ne+3]+=zt*He+Gt*dt,V[Dt+ne+4]+=zt*Ft+Gt*kt,V[Dt+ne+5]+=zt*jt+Gt*_t;for(let fr=6;fr<=Zt;fr++)V[Dt+I[Kn+fr]]+=zt*S[Kn+fr]+Gt*M[Kn+fr]}}else for(let ne=0;ne<pe;ne++){const ce=I[Kn+ne],Zn=S[Kn+ne],se=M[Kn+ne];for(let Ie=ne;Ie<pe;Ie++){const et=I[Kn+Ie];V[et*u+ce]+=Zn*S[Kn+Ie]+se*M[Kn+Ie]}}else if(!U&&pe>0){const Ce=h[Y];if(Ce>0){const ce=C[Y];for(let Zn=0;Zn<Ce;Zn++){const se=Kn+Zn,Ie=S[se],et=M[se];for(let $e=Zn;$e<Ce;$e++){const He=Kn+$e;yn[ce+$e*Ce+Zn]+=Ie*S[He]+et*M[He]}}}const ne=ht.length;if(ne>0){const ce=wn[en],Zn=Kn+Ce;for(let se=0;se<ne;se++){const Ie=Zn+se,et=S[Ie],$e=M[Ie];for(let He=se;He<ne;He++){const dt=Zn+He;le[ce+He*ne+se]+=et*S[dt]+$e*M[dt]}}}}}return{cost:an,meanErr:_n>0?Pn/_n:0}};let Jn=De(P,O,N,L,!0);const Ye=Jn.cost,Oe=()=>{let T=0;for(let $=0;$<u;$++){const tn=Math.abs(me[$]);tn>T&&(T=tn)}for(let $=0;$<l*3;$++){const tn=Math.abs(ee[$]);tn>T&&(T=tn)}return T};if(Oe()<=c)return{iterations:0,initialCost:Ye,finalCost:Jn.cost,numObservations:p,meanReprojErrorPx:Jn.meanErr,converged:!0};const Ze=new Float64Array(u),Je=new Float64Array(l*3),yt=new Float64Array(u),Fe=new Float64Array(u),ot=new Float64Array(l*3),Xe=new Float64Array(l*3),we=U?new Float64Array(u*u):new Float64Array(0),yr=U?new Float64Array(u):new Float64Array(0);let xe=U?new Float64Array(216):new Float64Array(0);const Yt=U?new Int32Array(u):new Int32Array(0),Nt=U?new Int32Array(u):new Int32Array(0);let ze=U?new Int32Array(Math.min(u,128)):new Int32Array(0),un=U?new Float64Array(216):new Float64Array(0),it=U?new Int32Array(32):new Int32Array(0),Bt=U?new Int32Array(32):new Int32Array(0),Ct=U?new Int32Array(32):new Int32Array(0),bt=0;const st=U?new Float64Array(0):new Float64Array(u),xt=U?new Float64Array(0):new Float64Array(u),Qe=U?new Float64Array(0):new Float64Array(u),at=U?new Float64Array(0):new Float64Array(u),ut=U?new Float64Array(0):new Float64Array(u);let Ge=U?new Float64Array(0):new Float64Array(32),Tt=U?new Float64Array(0):new Float64Array(32);const Pt=U?new Float64Array(0):new Float64Array(18),St=U?new Float64Array(0):new Float64Array(18),Xt=U?new Int32Array(0):new Int32Array(n.numCameras),nt=U?new Int32Array(0):new Int32Array(n.numCameras),ue=U?new Float64Array(0):new Float64Array(n.numCameras*Ln*3),Et=U?new Float64Array(0):new Float64Array(Ln*3);let It=0;const qt=(T,$)=>{$.fill(0);for(let tn=0;tn<l;tn++){const vn=g[tn],bn=g[tn+1],an=bn-vn;if(an>Ge.length){let mn=Ge.length;for(;mn<an;)mn*=2;Ge=new Float64Array(mn),Tt=new Float64Array(mn)}let Pn=0,_n=0,gn=0;for(let mn=vn;mn<bn;mn++){const sn=z[mn],kn=mn-vn;if(sn===0){Ge[kn]=0,Tt[kn]=0;continue}const dn=F[mn];let In=0,En=0;for(let Xn=0;Xn<sn;Xn++){const on=dn+Xn,An=T[I[on]];In+=S[on]*An,En+=M[on]*An}Ge[kn]=In,Tt[kn]=En;const zn=mn*6;Pn+=R[zn]*In+R[zn+3]*En,_n+=R[zn+1]*In+R[zn+4]*En,gn+=R[zn+2]*In+R[zn+5]*En}const On=tn*9,Y=K[On]*Pn+K[On+1]*_n+K[On+2]*gn,en=K[On+3]*Pn+K[On+4]*_n+K[On+5]*gn,nn=K[On+6]*Pn+K[On+7]*_n+K[On+8]*gn;for(let mn=vn;mn<bn;mn++){const sn=z[mn];if(sn===0)continue;const kn=mn-vn,dn=mn*6,In=Ge[kn]-(R[dn]*Y+R[dn+1]*en+R[dn+2]*nn),En=Tt[kn]-(R[dn+3]*Y+R[dn+4]*en+R[dn+5]*nn),zn=F[mn];for(let Xn=0;Xn<sn;Xn++){const on=zn+Xn;$[I[on]]+=S[on]*In+M[on]*En}}}for(let tn=0;tn<u;tn++)$[tn]+=Ze[tn]*T[tn]},Re=u-i,Wt=U&&Re>0?new Int32Array(Re):new Int32Array(0),ir=U&&Re>0?new Int32Array(Re):new Int32Array(0);let ae=U&&Re>0?new Int32Array(Math.min(Re,16)):new Int32Array(0),ge=U&&Re>0?new Float64Array(Math.min(Re,16)*3):new Float64Array(0),Ut=0;const sr=T=>{if(T>ze.length){let $=ze.length;for(;$<T;)$*=2;const tn=new Int32Array($);tn.set(ze),ze=tn}if(T*3>un.length){let $=un.length;for(;$<T*3;)$*=2;const tn=new Float64Array($);tn.set(un),un=tn,xe=new Float64Array($)}},Ur=T=>{if(T>ae.length){let $=ae.length;for(;$<T;)$*=2;const tn=new Int32Array($);tn.set(ae),ae=tn}if(T*3>ge.length){let $=ge.length;for(;$<T*3;)$*=2;const tn=new Float64Array($);tn.set(ge),ge=tn}},Dr=()=>{we.set(V);for(let T=0;T<u;T++)we[T*u+T]+=Ze[T];for(let T=0;T<l;T++){const $=g[T],tn=g[T+1];let vn=0,bn=-1,an=!0,Pn=0;Ut+=1,Ut===2147483647&&(Wt.fill(0),Ut=1);let _n=0;const gn=tn-$;for(let on=$;on<tn;on++)_n+=z[on];if(_n===0)continue;if(sr(_n),gn>it.length){let on=it.length;for(;on<gn;)on*=2;it=new Int32Array(on),Bt=new Int32Array(on),Ct=new Int32Array(on)}Re>0&&Ur(Math.min(Re,_n));let On=0;for(let on=$;on<tn;on++){const An=z[on];if(An===0)continue;const Wn=F[on],qn=Wn*3,Dn=m[on],Sn=h[Dn];if(Sn>0){const Fn=v[Dn];if(Fn<=bn){an=!1;break}bn=Fn+Sn-1,it[On]=Fn,Bt[On]=Sn,Ct[On]=vn*3,On+=1;for(let Nn=0;Nn<Sn;Nn++){const pn=(vn+Nn)*3,Cn=qn+Nn*3;un[pn]=X[Cn],un[pn+1]=X[Cn+1],un[pn+2]=X[Cn+2]}vn+=Sn}for(let Fn=Sn;Fn<An;Fn++){const Nn=I[Wn+Fn],pn=qn+Fn*3,Cn=Nn-i;let fn;if(Wt[Cn]===Ut)fn=ir[Cn];else{fn=Pn++,Wt[Cn]=Ut,ir[Cn]=fn,ae[fn]=Nn;const Be=fn*3;ge[Be]=0,ge[Be+1]=0,ge[Be+2]=0}const te=fn*3;ge[te]+=X[pn],ge[te+1]+=X[pn+1],ge[te+2]+=X[pn+2]}}const Y=vn;if(an){if(Pn>0){for(let on=1;on<Pn;on++){const An=ae[on],Wn=ge[on*3],qn=ge[on*3+1],Dn=ge[on*3+2];let Sn=on-1;for(;Sn>=0&&ae[Sn]>An;)ae[Sn+1]=ae[Sn],ge[(Sn+1)*3]=ge[Sn*3],ge[(Sn+1)*3+1]=ge[Sn*3+1],ge[(Sn+1)*3+2]=ge[Sn*3+2],Sn-=1;ae[Sn+1]=An,ge[(Sn+1)*3]=Wn,ge[(Sn+1)*3+1]=qn,ge[(Sn+1)*3+2]=Dn}sr(vn+Pn);for(let on=0;on<Pn;on++){const An=vn++;ze[An]=ae[on],un[An*3]=ge[on*3],un[An*3+1]=ge[on*3+1],un[An*3+2]=ge[on*3+2]}}}else{bt+=1,bt===2147483647&&(Yt.fill(0),bt=1),vn=0;for(let on=$;on<tn;on++){const An=z[on];if(An===0)continue;const Wn=F[on],qn=Wn*3;for(let Dn=0;Dn<An;Dn++){const Sn=I[Wn+Dn];let Fn;Yt[Sn]===bt?Fn=Nt[Sn]:(Fn=vn++,Yt[Sn]=bt,Nt[Sn]=Fn,sr(vn),ze[Fn]=Sn,un[Fn*3]=0,un[Fn*3+1]=0,un[Fn*3+2]=0),un[Fn*3]+=X[qn+Dn*3],un[Fn*3+1]+=X[qn+Dn*3+1],un[Fn*3+2]+=X[qn+Dn*3+2]}}}if(vn===0)continue;const en=T*9,nn=K[en],mn=K[en+1],sn=K[en+2],kn=K[en+3],dn=K[en+4],In=K[en+5],En=K[en+6],zn=K[en+7],Xn=K[en+8];for(let on=0;on<vn;on++){const An=on*3,Wn=un[An],qn=un[An+1],Dn=un[An+2];xe[An]=Wn*nn+qn*kn+Dn*En,xe[An+1]=Wn*mn+qn*dn+Dn*zn,xe[An+2]=Wn*sn+qn*In+Dn*Xn}if(an){for(let on=0;on<On;on++){const An=it[on],Wn=Bt[on],qn=Ct[on];for(let Sn=0;Sn<on;Sn++){const Fn=it[Sn],Nn=Bt[Sn],pn=Ct[Sn];if(Nn===6){const Cn=un[pn],fn=un[pn+1],te=un[pn+2],Be=un[pn+3],Ne=un[pn+4],qe=un[pn+5],We=un[pn+6],Q=un[pn+7],ln=un[pn+8],Mn=un[pn+9],re=un[pn+10],Gn=un[pn+11],Pe=un[pn+12],ve=un[pn+13],Rn=un[pn+14],xn=un[pn+15],oe=un[pn+16],jn=un[pn+17];let _e=An*u+Fn;for(let Ve=0;Ve<Wn;Ve++){const ct=qn+Ve*3,cn=xe[ct],de=xe[ct+1],Me=xe[ct+2];we[_e]-=cn*Cn+de*fn+Me*te,we[_e+1]-=cn*Be+de*Ne+Me*qe,we[_e+2]-=cn*We+de*Q+Me*ln,we[_e+3]-=cn*Mn+de*re+Me*Gn,we[_e+4]-=cn*Pe+de*ve+Me*Rn,we[_e+5]-=cn*xn+de*oe+Me*jn,_e+=u}}else{let Cn=An*u+Fn;for(let fn=0;fn<Wn;fn++){const te=qn+fn*3,Be=xe[te],Ne=xe[te+1],qe=xe[te+2];for(let We=0;We<Nn;We++){const Q=pn+We*3;we[Cn+We]-=Be*un[Q]+Ne*un[Q+1]+qe*un[Q+2]}Cn+=u}}}let Dn=An*u+An;for(let Sn=0;Sn<Wn;Sn++){const Fn=qn+Sn*3,Nn=xe[Fn],pn=xe[Fn+1],Cn=xe[Fn+2];for(let fn=0;fn<=Sn;fn++){const te=qn+fn*3;we[Dn+fn]-=Nn*un[te]+pn*un[te+1]+Cn*un[te+2]}Dn+=u}}for(let on=0;on<Pn;on++){const An=Y+on,Wn=An*3,qn=ze[An]*u,Dn=xe[Wn],Sn=xe[Wn+1],Fn=xe[Wn+2];for(let Nn=0;Nn<On;Nn++){const pn=it[Nn],Cn=Bt[Nn],fn=Ct[Nn],te=qn+pn;if(Cn===6)we[te]-=Dn*un[fn]+Sn*un[fn+1]+Fn*un[fn+2],we[te+1]-=Dn*un[fn+3]+Sn*un[fn+4]+Fn*un[fn+5],we[te+2]-=Dn*un[fn+6]+Sn*un[fn+7]+Fn*un[fn+8],we[te+3]-=Dn*un[fn+9]+Sn*un[fn+10]+Fn*un[fn+11],we[te+4]-=Dn*un[fn+12]+Sn*un[fn+13]+Fn*un[fn+14],we[te+5]-=Dn*un[fn+15]+Sn*un[fn+16]+Fn*un[fn+17];else for(let Be=0;Be<Cn;Be++){const Ne=fn+Be*3;we[te+Be]-=Dn*un[Ne]+Sn*un[Ne+1]+Fn*un[Ne+2]}}for(let Nn=0;Nn<=on;Nn++){const pn=Y+Nn,Cn=pn*3;we[qn+ze[pn]]-=Dn*un[Cn]+Sn*un[Cn+1]+Fn*un[Cn+2]}}}else for(let on=0;on<vn;on++){const An=on*3,Wn=ze[on],qn=Wn*u,Dn=xe[An],Sn=xe[An+1],Fn=xe[An+2];for(let Nn=on;Nn<vn;Nn++){const pn=Nn*3,Cn=ze[Nn],fn=Dn*un[pn]+Sn*un[pn+1]+Fn*un[pn+2];Wn>=Cn?we[qn+Cn]-=fn:we[Cn*u+Wn]-=fn}}}return Co(we,yt,Fe,u,yr)},br=(T,$,tn,vn,bn,an)=>{for(let Pn=0;Pn<bn;Pn++)T[$+Pn*bn+Pn]+=Ze[an+Pn];for(let Pn=0;Pn<bn;Pn++)for(let _n=0;_n<=Pn;_n++){let gn=T[$+Pn*bn+_n];for(let On=0;On<_n;On++)gn-=T[$+Pn*bn+On]*T[$+_n*bn+On];if(Pn===_n){if(!(gn>1e-18)||!Number.isFinite(gn))return!1;const On=Math.sqrt(gn);T[$+Pn*bn+Pn]=On,tn[vn+Pn]=1/On}else T[$+Pn*bn+_n]=gn*tn[vn+_n]}return!0},ar=()=>{Hn.set(yn),le.length>0&&Un.set(le);for(let T=0;T<l;T++){const $=g[T],tn=g[T+1],vn=T*9,bn=K[vn],an=K[vn+1],Pn=K[vn+2],_n=K[vn+4],gn=K[vn+5],On=K[vn+8];It+=1,It===2147483647&&(Xt.fill(0),It=1);let Y=0;for(let en=$;en<tn;en++){if(!x[en]||z[en]===0)continue;const mn=F[en],sn=en*6,kn=R[sn],dn=R[sn+1],In=R[sn+2],En=R[sn+3],zn=R[sn+4],Xn=R[sn+5],on=m[en],An=h[on];if(An>0){for(let qn=0;qn<An;qn++){const Dn=mn+qn,Sn=S[Dn],Fn=M[Dn],Nn=Sn*kn+Fn*En,pn=Sn*dn+Fn*zn,Cn=Sn*In+Fn*Xn,fn=qn*3;Pt[fn]=Nn,Pt[fn+1]=pn,Pt[fn+2]=Cn,St[fn]=Nn*bn+pn*an+Cn*Pn,St[fn+1]=Nn*an+pn*_n+Cn*gn,St[fn+2]=Nn*Pn+pn*gn+Cn*On}const Wn=C[on];for(let qn=0;qn<An;qn++){const Dn=qn*3,Sn=St[Dn],Fn=St[Dn+1],Nn=St[Dn+2],pn=Wn+qn*An;for(let Cn=0;Cn<=qn;Cn++){const fn=Cn*3;Hn[pn+Cn]-=Sn*Pt[fn]+Fn*Pt[fn+1]+Nn*Pt[fn+2]}}}if(le.length>0){const Wn=f[en],qn=y[Wn].length;if(qn>0){const Dn=Wn*Ln*3;Xt[Wn]!==It&&(Xt[Wn]=It,nt[Y++]=Wn,ue.fill(0,Dn,Dn+qn*3));const Sn=mn+An;for(let Fn=0;Fn<qn;Fn++){const Nn=Sn+Fn,pn=S[Nn],Cn=M[Nn],fn=Dn+Fn*3;ue[fn]+=pn*kn+Cn*En,ue[fn+1]+=pn*dn+Cn*zn,ue[fn+2]+=pn*In+Cn*Xn}}}}if(Y>0)for(let en=0;en<Y;en++){const nn=nt[en],mn=y[nn].length,sn=nn*Ln*3;for(let dn=0;dn<mn;dn++){const In=dn*3,En=ue[sn+In],zn=ue[sn+In+1],Xn=ue[sn+In+2];Et[In]=En*bn+zn*an+Xn*Pn,Et[In+1]=En*an+zn*_n+Xn*gn,Et[In+2]=En*Pn+zn*gn+Xn*On}const kn=wn[nn];for(let dn=0;dn<mn;dn++){const In=dn*3,En=Et[In],zn=Et[In+1],Xn=Et[In+2],on=kn+dn*mn;for(let An=0;An<=dn;An++){const Wn=An*3;Un[on+An]-=En*ue[sn+Wn]+zn*ue[sn+Wn+1]+Xn*ue[sn+Wn+2]}}}}for(let T=0;T<n.numImages;T++){const $=h[T];if($===0)continue;const tn=v[T],vn=C[T];for(let bn=0;bn<$;bn++){const an=Hn[vn+bn*$+bn]+Ze[tn+bn];ut[tn+bn]=an>1e-12&&Number.isFinite(an)?1/an:ut[tn+bn]}G[T]=br(Hn,vn,fe,T*6,$,tn)?1:0}if(le.length>0)for(let T=0;T<n.numCameras;T++){const $=y[T].length;if($===0)continue;const tn=J[T],vn=wn[T];for(let bn=0;bn<$;bn++){const an=Un[vn+bn*$+bn]+Ze[tn+bn];ut[tn+bn]=an>1e-12&&Number.isFinite(an)?1/an:ut[tn+bn]}Bn[T]=br(Un,vn,he,T*Ln,$,tn)?1:0}},Ht=(T,$,tn,vn,bn,an,Pn,_n)=>{for(let gn=0;gn<bn;gn++){let On=Pn[an+gn];for(let Y=0;Y<gn;Y++)On-=T[$+gn*bn+Y]*_n[an+Y];_n[an+gn]=On*tn[vn+gn]}for(let gn=bn-1;gn>=0;gn--){const On=_n[an+gn]*tn[vn+gn];_n[an+gn]=On;for(let Y=0;Y<gn;Y++)_n[an+Y]-=T[$+gn*bn+Y]*On}},vr=(T,$)=>{for(let tn=0;tn<n.numImages;tn++){const vn=h[tn];if(vn===0)continue;const bn=v[tn];if(!G[tn]){for(let an=0;an<vn;an++)$[bn+an]=T[bn+an]*ut[bn+an];continue}Ht(Hn,C[tn],fe,tn*6,vn,bn,T,$)}if(le.length>0)for(let tn=0;tn<n.numCameras;tn++){const vn=y[tn].length;if(vn===0)continue;const bn=J[tn];if(!Bn[tn]){for(let an=0;an<vn;an++)$[bn+an]=T[bn+an]*ut[bn+an];continue}Ht(Un,wn[tn],he,tn*Ln,vn,bn,T,$)}else for(let tn=0;tn<u;tn++)w[tn]<0&&($[tn]=T[tn]*ut[tn])},zr=()=>{let T=!0,$=0;for(let an=0;an<u;an++){const Pn=Se[an]+Ze[an];ut[an]=Pn>1e-12?1/Pn:1,Fe[an]=0;const _n=yt[an];st[an]=_n,$+=_n*_n}if($<=1e-24)return!0;ar(),vr(st,xt),Qe.set(xt);const tn=Math.max(1e-20,1e-16*$);let vn=0;for(let an=0;an<u;an++)vn+=st[an]*xt[an];if(!Number.isFinite(vn)||!(vn>0))return!1;let bn=0;for(let an=1;an<=200;an++){qt(Qe,at);let Pn=0;for(let nn=0;nn<u;nn++)Pn+=Qe[nn]*at[nn];if(!(Pn>1e-30)||!Number.isFinite(Pn)){T=an>1;break}const _n=vn/Pn;if(!Number.isFinite(_n))return!1;let gn=0,On=0;for(let nn=0;nn<u;nn++)Fe[nn]+=_n*Qe[nn],st[nn]-=_n*at[nn],gn-=Fe[nn]*(yt[nn]+st[nn]),On+=st[nn]*st[nn];if(!Number.isFinite(On))return!1;if(On<=tn||an>=2&&gn!==0&&an*(gn-bn)/gn<.1)break;bn=gn,vr(st,xt);let Y=0;for(let nn=0;nn<u;nn++)Y+=st[nn]*xt[nn];if(!Number.isFinite(Y)||!(Y>=0))return!1;const en=Y/Math.max(vn,1e-30);if(!Number.isFinite(en)||en<0)return!1;for(let nn=0;nn<u;nn++)Qe[nn]=xt[nn]+en*Qe[nn];vn=Y}if(!T)return!1;for(let an=0;an<u;an++)if(!Number.isFinite(Fe[an]))return!1;return!0},cr=s.refineFocalLength||s.refinePrincipalPoint||s.refineExtraParams,wr=new Uint8Array(n.numCameras);if(cr)for(let T=0;T<n.numCameras;T++)y[T].length===0||s.constantCamera?.[T]||Vt(N,T,n.cameraModel[T],n.cameraWidth[T],n.cameraHeight[T])&&(wr[T]=1);let Ae=1e4,Le=2,mt=0,Kt=0,xr=0,lr=!0,gt=!1;for(;Kt<s.maxIterations;){Kt+=1;let T=!0;for(let Y=0;Y<l;Y++){const en=Y*9,nn=Y*3,mn=mr(hn[nn])/Ae,sn=mr(hn[nn+1])/Ae,kn=mr(hn[nn+2])/Ae;if(!Bo(q[en]+mn,q[en+1],q[en+2],q[en+4]+sn,q[en+5],q[en+8]+kn,K,en)){T=!1;break}const dn=ee[nn],In=ee[nn+1],En=ee[nn+2];Je[nn]=K[en]*dn+K[en+1]*In+K[en+2]*En,Je[nn+1]=K[en+3]*dn+K[en+4]*In+K[en+5]*En,Je[nn+2]=K[en+6]*dn+K[en+7]*In+K[en+8]*En}if(!T){if(mt+=1,Ae/=Le,Le*=2,mt>=10||Ae<1e-32)break;continue}for(let Y=0;Y<u;Y++)Ze[Y]=mr(Se[Y])/Ae,yt[Y]=-me[Y];for(let Y=0;Y<p;Y++){const en=z[Y];if(en===0)continue;const nn=F[Y],mn=a[Y]*3,sn=Je[mn],kn=Je[mn+1],dn=Je[mn+2];if(U){const In=nn*3;for(let En=0;En<en;En++)yt[I[nn+En]]+=X[In+En*3]*sn+X[In+En*3+1]*kn+X[In+En*3+2]*dn}else{const In=Y*6,En=R[In]*sn+R[In+1]*kn+R[In+2]*dn,zn=R[In+3]*sn+R[In+4]*kn+R[In+5]*dn;for(let Xn=0;Xn<en;Xn++){const on=nn+Xn;yt[I[on]]+=S[on]*En+M[on]*zn}}}if(!(u===0?!0:U?Dr():zr())){if(mt+=1,Ae/=Le,Le*=2,mt>=10||Ae<1e-32)break;continue}let tn=!0;for(let Y=0;Y<u;Y++)if(!Number.isFinite(Fe[Y])){tn=!1;break}if(!tn){if(mt+=1,Ae/=Le,Le*=2,mt>=10||Ae<1e-32)break;continue}Xe.fill(0);for(let Y=0;Y<p;Y++){const en=z[Y];if(en===0)continue;const nn=F[Y],mn=a[Y]*3;if(U){const sn=nn*3;for(let kn=0;kn<en;kn++){const dn=Fe[I[nn+kn]];Xe[mn]+=X[sn+kn*3]*dn,Xe[mn+1]+=X[sn+kn*3+1]*dn,Xe[mn+2]+=X[sn+kn*3+2]*dn}}else{let sn=0,kn=0;for(let In=0;In<en;In++){const En=nn+In,zn=Fe[I[En]];sn+=S[En]*zn,kn+=M[En]*zn}const dn=Y*6;Xe[mn]+=R[dn]*sn+R[dn+3]*kn,Xe[mn+1]+=R[dn+1]*sn+R[dn+4]*kn,Xe[mn+2]+=R[dn+2]*sn+R[dn+5]*kn}}for(let Y=0;Y<l;Y++){const en=Y*9,nn=Y*3,mn=-ee[nn]-Xe[nn],sn=-ee[nn+1]-Xe[nn+1],kn=-ee[nn+2]-Xe[nn+2],dn=K[en]*mn+K[en+1]*sn+K[en+2]*kn,In=K[en+3]*mn+K[en+4]*sn+K[en+5]*kn,En=K[en+6]*mn+K[en+7]*sn+K[en+8]*kn;if(!Number.isFinite(dn)||!Number.isFinite(In)||!Number.isFinite(En)){tn=!1;break}ot[nn]=dn,ot[nn+1]=In,ot[nn+2]=En}if(!tn){if(mt+=1,Ae/=Le,Le*=2,mt>=10||Ae<1e-32)break;continue}mt=0;let vn=0,bn=0;for(let Y=0;Y<p;Y++){if(!x[Y])continue;const en=z[Y],nn=F[Y],mn=Y*6,sn=a[Y]*3,kn=ot[sn],dn=ot[sn+1],In=ot[sn+2];let En=R[mn]*kn+R[mn+1]*dn+R[mn+2]*In,zn=R[mn+3]*kn+R[mn+4]*dn+R[mn+5]*In;for(let Xn=0;Xn<en;Xn++){const on=nn+Xn,An=Fe[I[on]];En+=S[on]*An,zn+=M[on]*An}vn+=j[Y*2]*En+j[Y*2+1]*zn,bn+=En*En+zn*zn}const an=-(vn+.5*bn);A.set(P),k.set(O),E.set(N);for(let Y=0;Y<n.numImages;Y++){if(!d[Y])continue;const en=Y*6,nn=b[en],mn=b[en+1],sn=b[en+2],kn=nn>=0?Fe[nn]:0,dn=mn>=0?Fe[mn]:0,In=sn>=0?Fe[sn]:0;(kn!==0||dn!==0||In!==0)&&io(kn,dn,In,P,Y*9,A,Y*9);const En=b[en+3],zn=b[en+4],Xn=b[en+5];En>=0&&(k[Y*3]+=Fe[En]),zn>=0&&(k[Y*3+1]+=Fe[zn]),Xn>=0&&(k[Y*3+2]+=Fe[Xn])}for(let Y=0;Y<n.numCameras;Y++){const en=y[Y];for(let nn=0;nn<en.length;nn++){const mn=en[nn],sn=B[Y*Ln+mn];sn>=0&&(E[Y*Ln+mn]+=Fe[sn])}}for(let Y=0;Y<l*3;Y++)_[Y]=L[Y]+ot[Y];let Pn=!1;if(cr){for(let Y=0;Y<n.numCameras;Y++)if(!(y[Y].length===0||s.constantCamera?.[Y]||wr[Y])&&Vt(E,Y,n.cameraModel[Y],n.cameraWidth[Y],n.cameraHeight[Y])){Pn=!0;break}}if(Pn){if(Ae/=Le,Le*=2,Ae<1e-32)break;continue}const _n=De(A,k,E,_,!1);if(!Number.isFinite(_n.cost)){if(Ae/=Le,Le*=2,Ae<1e-32)break;continue}const gn=Jn.cost-_n.cost,On=an>0?gn/an:-1;if(On>.001){xr+=1,P.set(A),O.set(k),N.set(E),L.set(_);const Y=Math.abs(gn)<=s.functionTolerance*Math.max(1e-12,Jn.cost);if(Y||Kt>=s.maxIterations){Jn=_n,lr=!1,Y&&(gt=!0);break}Jn=De(P,O,N,L,!0),lr=!0;const en=2*On-1,nn=Math.max(1/3,1-en*en*en);if(Ae=Math.min(Ae/nn,1e16),Le=2,Oe()<=c){gt=!0;break}}else if(Ae/=Le,Le*=2,Ae<1e-32)break}if(xr>0){n.rotation.set(P),n.translation.set(O),cr&&(n.cameraParams.set(N),n.raysDirty=!0);for(let T=0;T<l;T++){const $=o[T]*3;n.xyz[$]=L[T*3],n.xyz[$+1]=L[T*3+1],n.xyz[$+2]=L[T*3+2]}}const Pr=lr?Jn.meanErr:je(P,O,N,L);return{iterations:Kt,initialCost:Ye,finalCost:Jn.cost,numObservations:p,meanReprojErrorPx:Pr,converged:gt}}var yi=`// ---------------------------------------------------------------------------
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
`;const po=new WeakMap;function W(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function Te(n,e,s,c){const r=n.createBindGroupLayout({label:`keystone-ba:${s}:bgl`,entries:c}),o=n.createPipelineLayout({label:`keystone-ba:${s}:pl`,bindGroupLayouts:[r]}),l=await n.createComputePipelineAsync({label:`keystone-ba:${s}`,layout:o,compute:{module:e,entryPoint:s}});return{layout:r,pipeline:l}}function bi(n){const e=po.get(n);if(e)return e;const s=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const c=n.createShaderModule({label:"keystone-gpu-schur-ba",code:yi}),r=W(0,"uniform"),o=W(31,"uniform"),[l,p,i,u,t,a,m,f,g,d,b,v,h,w,y,B,F,P]=await Promise.all([Te(n,c,"evalObs",[r,W(1,"read-only-storage"),W(2,"read-only-storage"),W(3,"read-only-storage"),W(4,"read-only-storage"),W(5,"storage"),W(7,"storage"),W(11,"storage")]),Te(n,c,"reducePoints",[r,W(12,"read-only-storage"),W(6,"read-only-storage"),W(13,"storage"),W(9,"storage"),W(11,"storage")]),Te(n,c,"invertPointsAndRhsObs",[r,W(12,"read-only-storage"),W(14,"read-only-storage"),W(6,"read-only-storage"),W(15,"storage"),W(9,"storage"),W(11,"storage")]),Te(n,c,"buildPoseBlocks",[r,W(2,"read-only-storage"),W(17,"read-only-storage"),W(1,"read-only-storage"),W(8,"read-only-storage"),W(23,"storage")]),Te(n,c,"buildPoseSchurBlocks",[r,W(2,"read-only-storage"),W(17,"read-only-storage"),W(1,"read-only-storage"),W(6,"read-only-storage"),W(8,"read-only-storage"),W(16,"read-only-storage"),W(22,"storage")]),Te(n,c,"buildCamBlocksChunked",[r,W(19,"read-only-storage"),W(2,"read-only-storage"),W(18,"read-only-storage"),W(1,"read-only-storage"),W(8,"read-only-storage"),W(26,"storage")]),Te(n,c,"reducePoses",[r,W(2,"read-only-storage"),W(17,"read-only-storage"),W(1,"read-only-storage"),W(10,"read-only-storage"),W(8,"read-only-storage"),W(20,"storage")]),Te(n,c,"reduceCamsChunked",[r,W(19,"read-only-storage"),W(18,"read-only-storage"),W(2,"read-only-storage"),W(1,"read-only-storage"),W(10,"read-only-storage"),W(8,"read-only-storage"),W(24,"storage")]),Te(n,c,"schurMatVecPoints",[r,W(12,"read-only-storage"),W(1,"read-only-storage"),W(2,"read-only-storage"),W(8,"read-only-storage"),W(6,"read-only-storage"),W(16,"read-only-storage"),W(27,"read-only-storage"),W(9,"storage")]),Te(n,c,"backSubstituteX",[r,W(12,"read-only-storage"),W(1,"read-only-storage"),W(2,"read-only-storage"),W(8,"read-only-storage"),W(6,"read-only-storage"),W(16,"read-only-storage"),W(35,"read-only-storage"),W(29,"storage")]),Te(n,c,"evalModelChange",[r,W(1,"read-only-storage"),W(2,"read-only-storage"),W(6,"read-only-storage"),W(8,"read-only-storage"),W(30,"read-only-storage"),W(35,"read-only-storage"),W(11,"storage")]),Te(n,c,"evalTrialCost",[r,W(1,"read-only-storage"),W(2,"read-only-storage"),W(3,"read-only-storage"),W(4,"read-only-storage"),W(30,"read-only-storage"),W(6,"read-only-storage"),W(11,"storage")]),Te(n,c,"pcgInitSetup",[o,W(32,"storage"),W(34,"storage"),W(39,"storage")]),Te(n,c,"pcgApplyBlocks",[o,W(33,"read-only-storage"),W(34,"storage"),W(36,"read-only-storage"),W(37,"read-only-storage")]),Te(n,c,"pcgInitDot",[o,W(32,"storage"),W(34,"storage"),W(28,"storage"),W(39,"storage")]),Te(n,c,"pcgFoldApAndDot",[o,W(2,"read-only-storage"),W(19,"read-only-storage"),W(27,"read-only-storage"),W(32,"storage"),W(34,"storage"),W(21,"read-only-storage"),W(25,"read-only-storage"),W(39,"storage")]),Te(n,c,"pcgStepPrimal",[o,W(32,"storage"),W(34,"storage"),W(27,"read-only-storage"),W(38,"read-only-storage"),W(39,"storage")]),Te(n,c,"pcgStepBeta",[o,W(32,"storage"),W(35,"read-only-storage"),W(28,"storage"),W(39,"storage")])]),O=await n.popErrorScope(),N=await n.popErrorScope();return O||N?null:{evalObs:l,reducePoints:p,invertPointsAndRhsObs:i,buildPoseBlocks:u,buildPoseSchurBlocks:t,buildCamBlocksChunked:a,reducePoses:m,reduceCamsChunked:f,schurMatVecPoints:g,backSubstituteX:d,evalModelChange:b,evalTrialCost:v,pcgInitSetup:h,pcgApplyBlocks:w,pcgInitDot:y,pcgFoldApAndDot:B,pcgStepPrimal:F,pcgStepBeta:P}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return po.set(n,s),s}function vi(n,e,s,c,r){const o=n.createBuffer({label:`keystone-ba:${s}`,size:c,usage:r});return e.push(o),o}function ft(n,e,s){s instanceof ArrayBuffer?n.queue.writeBuffer(e,0,s):n.queue.writeBuffer(e,0,s.buffer,s.byteOffset,s.byteLength)}function wi(n,e,s){return n.createBindGroup({layout:e.layout,entries:s.map(([c,r])=>({binding:c,resource:{buffer:r}}))})}const Wr=64,no=12,Ot=8,gr=36,yo=2048,xi=1e4,Pi=900,Hr=128,bo=1e-6,vo=32;function jo(n){for(let e=0;e<n.numCameras;e++){const s=n.cameraModel[e];if(s!==Yn.SIMPLE_PINHOLE&&s!==Yn.PINHOLE&&s!==Yn.SIMPLE_RADIAL&&s!==Yn.RADIAL&&s!==Yn.OPENCV)return!1}return!0}function Si(n,e){return n>=xi||e>Pi}function Ii(n,e,s){const{obsKp:c,ptPtr:r}=s.existingCsr??rt(n),o=s.existingCsr!==void 0,l=[],p=[],i=[],u=[0],t=[];for(let C=0;C<n.pointCount;C++){if(!n.alive[C])continue;const G=r[C],Z=r[C+1];t.length=0;let J=!0,wn=-1;for(let rn=G;rn<Z;rn++){const yn=c[rn];if(o&&n.pointOf[yn]!==C)continue;const Hn=n.imageOf[yn];n.registered[Hn]&&(s.includeImages&&!s.includeImages[Hn]||(Hn<wn&&(J=!1),wn=Hn,t.push(yn)))}if(t.length<2)continue;J||t.sort((rn,yn)=>n.imageOf[rn]-n.imageOf[yn]);const Bn=l.length;l.push(C);for(let rn=0;rn<t.length;rn++)p.push(t[rn]),i.push(Bn);u.push(p.length)}const a=l.length,m=p.length,f=Int32Array.from(p),g=Int32Array.from(i),d=Int32Array.from(u),b=new Int32Array(m),v=new Int32Array(m),h=new Uint8Array(n.numImages),w=new Uint8Array(n.numCameras),y=new Uint32Array(n.numImages),B=new Uint32Array(n.numCameras);for(let C=0;C<m;C++){const G=n.imageOf[f[C]];b[C]=G;const Z=n.imageCamera[G];v[C]=Z,h[G]=1,w[Z]=1,y[G]+=1,B[Z]+=1}const F=new Uint8Array(n.numImages*6);for(let C=0;C<n.numImages;C++)if(!h[C]||e.constantPose[C])for(let G=0;G<6;G++)F[C*6+G]=1;for(const C of e.fixedTranslation)C.image>=0&&C.image<n.numImages&&(F[C.image*6+3+C.axis]=1);let P=0;const O=new Int32Array(n.numImages*6).fill(-1),N=new Int32Array(n.numImages).fill(-1),L=new Int32Array(n.numImages),A=new Int32Array(n.numImages);let k=0;for(let C=0;C<n.numImages;C++){let G=0;for(let Z=0;Z<6;Z++)F[C*6+Z]||(G===0&&(N[C]=P),O[C*6+Z]=P++,G+=1);L[C]=G,A[C]=k,k+=G*G}const E=new Array(n.numCameras),_=new Int32Array(n.numCameras*Ln).fill(-1),D=new Int32Array(n.numCameras).fill(-1),z=new Int32Array(n.numCameras);let x=0;for(let C=0;C<n.numCameras;C++){if(!w[C]||s.constantCamera?.[C]){E[C]=[],z[C]=x;continue}const G=Nr(n.cameraModel[C],s.refineFocalLength,s.refinePrincipalPoint,s.refineExtraParams);if(E[C]=G,z[C]=x,G.length>0){D[C]=P;for(let Z=0;Z<G.length;Z++)_[C*Ln+G[Z]]=P++;x+=G.length*G.length}}const I=new Int32Array(n.numImages+1);for(let C=0;C<n.numImages;C++)I[C+1]=I[C]+y[C];const j=new Uint32Array(m),S=new Uint32Array(n.numImages);for(let C=0;C<n.numImages;C++)S[C]=I[C];const M=new Int32Array(n.numCameras+1);for(let C=0;C<n.numCameras;C++)M[C+1]=M[C]+B[C];const R=new Uint32Array(m),H=new Uint32Array(n.numCameras);for(let C=0;C<n.numCameras;C++)H[C]=M[C];const U=new Int32Array(m+1);for(let C=0;C<m;C++){const G=b[C],Z=v[C];j[S[G]++]=C,R[H[Z]++]=C,U[C+1]=U[C]+L[G]+E[Z].length}const X=[],V=[];for(let C=0;C<n.numCameras;C++){if(E[C].length===0)continue;const G=M[C],Z=M[C+1];for(let J=G;J<Z;J+=yo){const wn=Math.min(J+yo,Z),Bn=X.length;X.push(C),V.push(C,J,wn,Bn)}}return{activePts:l,numPts:a,numObs:m,numY:P,obsKp:f,obsPt:g,obsImg:b,obsCam:v,activePtPtr:d,usedImg:h,usedCam:w,poseParamIdx:O,imgPoseStart:N,imgPoseLen:L,poseBlockOff:A,totalPoseBlockCells:k,imgObsPtr:I,imgObsList:j,camFreeCols:E,camParamIdx:_,camBlockStart:D,camBlockOff:z,totalCamBlockCells:x,camObsPtr:M,camObsList:R,camChunks:Uint32Array.from(V),camChunkCam:Int32Array.from(X),numCamChunks:X.length,obsPtr:U}}function hi(n,e,s,c,r,o,l,p,i,u,t){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(c*12+r*28)*4),sceneParamsBytes:Math.max(48,(c+r)*no*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,l*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,i*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,o*16),vecYBytes:Math.max(16,s*4),poseBlocksBytes:Math.max(16,p*4),camPartialsBytes:Math.max(16,o*Ot*4),camBlockPartialsBytes:Math.max(16,o*gr*4),deltaXBytes:Math.max(16,e*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,s*16),pcgBlocksBytes:Math.max(16,u*16),pcgBlockDataBytes:Math.max(16,t*4),rhsYBytes:Math.max(16,s*4),pcgIndirectBytes:64}}function Ai(n,e,s,c,r,o=0){const l=n.maxStorageBufferBindingSize,p=n.maxBufferSize,i=n.maxComputeWorkgroupsPerDimension;if(s>i||c>i||r>i||o>i)return!1;const u=Object.values(e);for(const t of u)if(t>l||t>p)return!1;return!0}function Bi(n,e,s,c,r){const{numPts:o,numObs:l,numY:p,obsKp:i,obsPt:u,obsImg:t,obsCam:a,activePtPtr:m,poseParamIdx:f,imgPoseStart:g,imgPoseLen:d,poseBlockOff:b,imgObsPtr:v,camFreeCols:h,camParamIdx:w,camBlockStart:y,camBlockOff:B,camObsPtr:F,numCamChunks:P,obsPtr:O}=e,N=new ArrayBuffer(s.obsStaticBytes),L=new Uint32Array(N),A=new Float32Array(N);for(let I=0;I<l;I++){const j=I*8,S=i[I],M=a[I];L[j]=u[I],L[j+1]=t[I],L[j+2]=M,L[j+3]=O[I],A[j+4]=n.xy[S*2]-c[M],A[j+5]=n.xy[S*2+1]-r[M],L[j+6]=O[I+1]-O[I],L[j+7]=0}const k=new Int32Array(s.entityStaticBytes/4);for(let I=0;I<n.numImages;I++){const j=I*12,S=I*6;k[j]=f[S],k[j+1]=f[S+1],k[j+2]=f[S+2],k[j+3]=f[S+3],k[j+4]=f[S+4],k[j+5]=f[S+5],k[j+6]=v[I],k[j+7]=v[I+1],k[j+8]=g[I],k[j+9]=d[I],k[j+10]=b[I],k[j+11]=0}const E=n.numImages*12;for(let I=0;I<n.numCameras;I++){const j=E+I*28,S=h[I];k[j]=n.cameraModel[I],k[j+1]=F[I],k[j+2]=F[I+1],k[j+3]=B[I],k[j+4]=S.length,k[j+5]=y[I],k[j+6]=0,k[j+7]=0;const M=I*Ln;for(let R=0;R<Ln;R++)k[j+8+R]=w[M+R];for(let R=0;R<S.length&&R<Ot;R++)k[j+20+R]=S[R]}const _=new ArrayBuffer(48),D=new Uint32Array(_),z=new Float32Array(_);D[0]=l,D[1]=o,D[2]=p,D[3]=n.numImages,D[4]=n.numCameras,D[5]=P,z[6]=1e-4,z[7]=Ee,z[8]=1;const x=new Uint32Array(m.buffer,m.byteOffset,m.length);return{obsStaticBufData:N,entityStaticData:k,uniformsData:_,uniformsU32:D,uniformsF32:z,ptPtrU32:x}}function Ci(n,e,s,c){let r=0,o=0;for(let l=0;l<n;l++){const p=s[l];p>0&&(r+=1,o+=p*p+p)}for(let l=0;l<e;l++){const p=c[l].length;p>0&&(r+=1,o+=p*p+p)}return{pcgBlockCount:r,pcgDataLen:o}}function Ei(n,e,s,c,r,o,l,p,i,u,t,a){const{imgPoseLen:m,imgPoseStart:f,poseBlockOff:g,camFreeCols:d,camBlockStart:b,camBlockOff:v}=s;let h=0,w=0;for(let y=0;y<n;y++){const B=m[y];if(B===0)continue;const F=f[y],P=h*4;if(c[y]){const O=w,N=g[y];for(let A=0;A<B*B;A++)a[O+A]=r[N+A];w+=B*B;const L=w;for(let A=0;A<B;A++)a[L+A]=o[y*6+A];w+=B,t[P]=F,t[P+1]=B,t[P+2]=O,t[P+3]=L}else{t[P]=F,t[P+1]=B,t[P+2]=4294967295,t[P+3]=w;for(let O=0;O<B;O++)a[w+O]=u[F+O];w+=B}h+=1}for(let y=0;y<e;y++){const B=d[y].length;if(B===0)continue;const F=b[y],P=h*4;if(l[y]){const O=w,N=v[y];for(let A=0;A<B*B;A++)a[O+A]=p[N+A];w+=B*B;const L=w;for(let A=0;A<B;A++)a[L+A]=i[y*Ln+A];w+=B,t[P]=F,t[P+1]=B,t[P+2]=O,t[P+3]=L}else{t[P]=F,t[P+1]=B,t[P+2]=4294967295,t[P+3]=w;for(let O=0;O<B;O++)a[w+O]=u[F+O];w+=B}h+=1}return w}function Fi(n,e){if(e===0)return[0,0,0];const s=new Float64Array(e),c=new Float64Array(e),r=new Float64Array(e);for(let l=0;l<e;l++)s[l]=n[l*3],c[l]=n[l*3+1],r[l]=n[l*3+2];s.sort(),c.sort(),r.sort();const o=e>>1;return[Number.isFinite(s[o])?s[o]:0,Number.isFinite(c[o])?c[o]:0,Number.isFinite(r[o])?r[o]:0]}function _o(n){return n===Yn.PINHOLE||n===Yn.OPENCV?[2,3]:[1,2]}function wo(n,e,s,c,r,o,l){for(let p=0;p<r;p++)n[e+p*r+p]+=o[l+p];for(let p=0;p<r;p++)for(let i=0;i<=p;i++){let u=n[e+p*r+i];for(let t=0;t<i;t++)u-=n[e+p*r+t]*n[e+i*r+t];if(p===i){if(!(u>1e-18)||!Number.isFinite(u))return!1;const t=Math.sqrt(u);n[e+p*r+p]=t,s[c+p]=1/t}else n[e+p*r+i]=u*s[c+i]}return!0}function xo(n,e,s,c,r,o){const l=new Float64Array(2);let p=0,i=0,u=0;for(let t=0;t<e.numObs;t++){const a=e.obsKp[t],m=e.obsImg[t],f=e.obsCam[t],g=e.obsPt[t],d=m*9,b=m*3,v=g*3,h=o[v],w=o[v+1],y=o[v+2],B=s[d]*h+s[d+1]*w+s[d+2]*y+c[b],F=s[d+3]*h+s[d+4]*w+s[d+5]*y+c[b+1],P=s[d+6]*h+s[d+7]*w+s[d+8]*y+c[b+2];if(!(P>Ee)||!Lt(r,f,n.cameraModel[f],B,F,P,l,0))continue;const O=l[0]-n.xy[a*2],N=l[1]-n.xy[a*2+1],L=O*O+N*N;p+=L/(Math.sqrt(1+L)+1),i+=Math.sqrt(L),u+=1}return{cost:p,meanErr:u>0?i/u:0}}function Oo(n,e,s,c,r,o,l){const p=n.numImages;for(let u=0;u<p;u++){const t=u*9,a=u*3,m=u*no;l[m]=e[t],l[m+1]=e[t+1],l[m+2]=e[t+2],l[m+3]=e[t+3],l[m+4]=e[t+4],l[m+5]=e[t+5],l[m+6]=e[t+6],l[m+7]=e[t+7],l[m+8]=e[t+8],l[m+9]=s[a],l[m+10]=s[a+1],l[m+11]=s[a+2]}const i=p*no;for(let u=0;u<n.numCameras;u++){const t=u*Ln,a=i+u*Ln,[m,f]=_o(n.cameraModel[u]);for(let g=0;g<Ln;g++)l[a+g]=c[t+g];l[a+m]=c[t+m]-r[u],l[a+f]=c[t+f]-o[u]}}function ki(n,e,s,c,r,o,l,p,i,u,t,a,m){Oo(n,e,s,c,r,o,l);for(let f=0;f<i;f++){const g=f*3,d=f*4;m[d]=p[g]-u,m[d+1]=p[g+1]-t,m[d+2]=p[g+2]-a,m[d+3]=0}}async function ji(n,e,s,c){if(!n||!jo(e))return null;const r=await bi(n);if(!r)return null;const o=c.gradientTolerance??1e-4,l=Ii(e,s,c),{activePts:p,numPts:i,numObs:u,numY:t,usedImg:a,usedCam:m,poseParamIdx:f,imgPoseStart:g,imgPoseLen:d,poseBlockOff:b,totalPoseBlockCells:v,imgObsList:h,camFreeCols:w,camParamIdx:y,camBlockStart:B,camBlockOff:F,totalCamBlockCells:P,camObsList:O,camChunks:N,camChunkCam:L,numCamChunks:A,obsPtr:k}=l;if(i===0||u===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let q=0;q<e.numCameras;q++)if(m[q]&&e.cameraModel[q]>Yn.OPENCV)return null;const E=Math.ceil(u/Wr),_=Math.ceil(i/Wr),D=Math.max(E,_),z=k[u],{pcgBlockCount:x,pcgDataLen:I}=Ci(e.numImages,e.numCameras,d,w),j=Math.ceil(x/Wr),S=hi(u,i,t,e.numImages,e.numCameras,A,z,v,D,x,I);if(!Ai(n.limits,S,D,e.numImages,A,j))return null;const M=new Float64Array(e.rotation),R=new Float64Array(e.translation),H=new Float64Array(e.cameraParams),U=new Float64Array(i*3);for(let q=0;q<i;q++){const K=p[q]*3,Tn=e.xyz[K],Vn=e.xyz[K+1],ie=e.xyz[K+2];if(!Number.isFinite(Tn)||!Number.isFinite(Vn)||!Number.isFinite(ie))return null;U[q*3]=Tn,U[q*3+1]=Vn,U[q*3+2]=ie}const[X,V,C]=Fi(U,i),G=new Float64Array(e.numImages*3);for(let q=0;q<e.numImages;q++){const K=q*9,Tn=q*3;G[Tn]=R[Tn]+M[K]*X+M[K+1]*V+M[K+2]*C,G[Tn+1]=R[Tn+1]+M[K+3]*X+M[K+4]*V+M[K+5]*C,G[Tn+2]=R[Tn+2]+M[K+6]*X+M[K+7]*V+M[K+8]*C}const Z=new Float64Array(e.numCameras),J=new Float64Array(e.numCameras);for(let q=0;q<e.numCameras;q++){const[K,Tn]=_o(e.cameraModel[q]);Z[q]=H[q*Ln+K],J[q]=H[q*Ln+Tn]}const wn=xo(e,l,M,R,H,U),Bn=wn.cost;if(!Number.isFinite(Bn))return null;const rn=new Float64Array(M.length),yn=new Float64Array(G.length),Hn=new Float64Array(H.length),fe=new Float64Array(U.length),le=Bi(e,l,S,Z,J),{uniformsData:Un,uniformsF32:he}=le,me=new Float32Array(S.sceneParamsBytes/4),ee=new Float32Array(S.ptXyzBytes/4),Se=[],hn=(q,K,Tn)=>vi(n,Se,q,K,Tn);try{const q=hn("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),K=hn("obsStatic",S.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Tn=hn("entityStatic",S.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Vn=hn("sceneParams",S.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ie=hn("ptXyz",S.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Qn=hn("obsEval",S.obsEvalBytes,GPUBufferUsage.STORAGE),je=hn("obsJy",S.obsJyBytes,GPUBufferUsage.STORAGE),De=hn("obsS",S.obsSBytes,GPUBufferUsage.STORAGE),Jn=hn("wgStats",S.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ye=hn("ptPtr",S.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Oe=hn("ptNormal",S.ptNormalBytes,GPUBufferUsage.STORAGE),Ze=hn("ptVinv",S.ptVinvBytes,GPUBufferUsage.STORAGE),Je=hn("imgObsList",S.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),yt=hn("camObsList",S.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Fe=hn("camChunks",S.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ot=hn("outY",S.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Xe=hn("inY",S.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),we=hn("poseBlocks",S.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),yr=hn("diagY",S.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),xe=hn("camPartials",S.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Yt=hn("camBlockPartials",S.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Nt=hn("deltaX",S.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ze=hn("wgStatsStage",S.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),un=hn("wgStatsStage2",S.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),it=hn("outYStage",S.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Bt=hn("poseBlocksStage",S.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ct=hn("diagYStage",S.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),bt=hn("camPartialsStage",S.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),st=hn("camBlockPartialsStage",S.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),xt=hn("deltaXStage",S.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Qe=hn("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),at=hn("pcgScalars",S.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ut=hn("pcgScalarsStage",S.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ge=hn("pcgXRZ",S.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Tt=hn("pcgXRZStage",S.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Pt=hn("pcgBlocks",S.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),St=hn("pcgBlockData",S.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Xt=hn("rhsY",S.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),nt=hn("pcgIndirect",S.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),ue=new Uint32Array(16),Et=new Uint32Array([t,x,A,Hr]),It=new Float32Array(8),qt=new Float32Array(8),Re=new Float32Array(Math.max(4,t*4)),Wt=new Uint32Array(Math.max(4,x*4)),ir=new Float32Array(Math.max(4,I));n.queue.writeBuffer(Qe,0,Et),ft(n,K,le.obsStaticBufData),ft(n,Tn,le.entityStaticData),ft(n,Ye,le.ptPtrU32),ft(n,Je,h),ft(n,yt,O),A>0&&ft(n,Fe,N);const ae=(Q,ln)=>wi(n,Q,ln),ge=ae(r.evalObs,[[0,q],[1,K],[2,Tn],[3,Vn],[4,ie],[5,Qn],[7,je],[11,Jn]]),Ut=ae(r.reducePoints,[[0,q],[12,Ye],[6,Qn],[13,Oe],[9,De],[11,Jn]]),sr=ae(r.invertPointsAndRhsObs,[[0,q],[12,Ye],[14,Oe],[6,Qn],[15,Ze],[9,De],[11,Jn]]),Ur=ae(r.buildPoseBlocks,[[0,q],[2,Tn],[17,Je],[1,K],[8,je],[23,yr]]),Dr=ae(r.buildPoseSchurBlocks,[[0,q],[2,Tn],[17,Je],[1,K],[6,Qn],[8,je],[16,Ze],[22,we]]),br=ae(r.buildCamBlocksChunked,[[0,q],[19,Fe],[2,Tn],[18,yt],[1,K],[8,je],[26,Yt]]),ar=ae(r.reducePoses,[[0,q],[2,Tn],[17,Je],[1,K],[10,De],[8,je],[20,ot]]),Ht=ae(r.reduceCamsChunked,[[0,q],[19,Fe],[18,yt],[2,Tn],[1,K],[10,De],[8,je],[24,xe]]),vr=ae(r.schurMatVecPoints,[[0,q],[12,Ye],[1,K],[2,Tn],[8,je],[6,Qn],[16,Ze],[27,Xe],[9,De]]),zr=ae(r.backSubstituteX,[[0,q],[12,Ye],[1,K],[2,Tn],[8,je],[6,Qn],[16,Ze],[35,Ge],[29,Nt]]),cr=ae(r.evalModelChange,[[0,q],[1,K],[2,Tn],[6,Qn],[8,je],[30,Nt],[35,Ge],[11,Jn]]),wr=ae(r.evalTrialCost,[[0,q],[1,K],[2,Tn],[3,Vn],[4,ie],[30,Nt],[6,Qn],[11,Jn]]),Ae=ae(r.pcgInitSetup,[[31,Qe],[32,at],[34,Ge],[39,nt]]),Le=ae(r.pcgApplyBlocks,[[31,Qe],[33,at],[34,Ge],[36,Pt],[37,St]]),mt=ae(r.pcgInitDot,[[31,Qe],[32,at],[34,Ge],[28,Xe],[39,nt]]),Kt=ae(r.pcgFoldApAndDot,[[31,Qe],[2,Tn],[19,Fe],[27,Xe],[32,at],[34,Ge],[21,ot],[25,xe],[39,nt]]),xr=ae(r.pcgStepPrimal,[[31,Qe],[32,at],[34,Ge],[27,Xe],[38,Xt],[39,nt]]),lr=ae(r.pcgStepBeta,[[31,Qe],[32,at],[35,Ge],[28,Xe],[39,nt]]),gt=async Q=>{if(Q.length===0)return;const ln=Q.map(Gn=>Gn.buf.mapAsync(GPUMapMode.READ,0,Gn.bytes)),re=(await Promise.allSettled(ln)).find(Gn=>Gn.status==="rejected");try{if(re)throw re.reason;for(const Gn of Q)Gn.dst.set(new Float32Array(Gn.buf.getMappedRange(0,Gn.bytes)))}finally{for(const Gn of Q)try{Gn.buf.unmap()}catch{}}},Pr=Q=>{if(t!==0){for(let ln=0;ln<t;ln++)Q[ln]=T[ln];if(A>0){for(let ln=0;ln<e.numCameras;ln++){const Mn=w[ln].length;if(Mn===0)continue;const re=B[ln];for(let Gn=0;Gn<Mn;Gn++)Q[re+Gn]=0}for(let ln=0;ln<A;ln++){const Mn=L[ln],re=w[Mn].length,Gn=B[Mn],Pe=ln*Ot;for(let ve=0;ve<re;ve++)Q[Gn+ve]+=tn[Pe+ve]}}}},T=new Float32Array(Math.max(1,t)),$=new Float32Array(Math.max(1,t)),tn=new Float32Array(Math.max(1,A*Ot)),vn=new Float32Array(Math.max(1,A*gr)),bn=new Float32Array(Math.max(1,v)),an=new Float32Array(D*4),Pn=new Float32Array(D*4),_n=new Float32Array(i*4),gn=new Float64Array(t),On=new Float64Array(t),Y=new Float64Array(t),en=new Float64Array(t),nn=new Float64Array(t),mn=new Float64Array(t),sn=new Float64Array(t),kn=new Float64Array(v),dn=new Float64Array(v),In=new Float64Array(e.numImages*6),En=new Uint8Array(e.numImages),zn=new Float64Array(P),Xn=new Float64Array(P),on=new Float64Array(e.numCameras*Ln),An=new Uint8Array(e.numCameras),Wn=async()=>{ki(e,M,G,H,Z,J,me,U,i,X,V,C,ee),n.queue.writeBuffer(Vn,0,me),n.queue.writeBuffer(ie,0,ee),n.queue.writeBuffer(q,0,Un);const Q=n.createCommandEncoder(),ln=Q.beginComputePass();ln.setPipeline(r.evalObs.pipeline),ln.setBindGroup(0,ge),ln.dispatchWorkgroups(E),ln.end(),Q.copyBufferToBuffer(Jn,0,ze,0,E*16);const Mn=Q.beginComputePass();Mn.setPipeline(r.reducePoints.pipeline),Mn.setBindGroup(0,Ut),Mn.dispatchWorkgroups(_),t>0&&e.numImages>0&&(Mn.setPipeline(r.buildPoseBlocks.pipeline),Mn.setBindGroup(0,Ur),Mn.dispatchWorkgroups(e.numImages)),t>0&&A>0&&(Mn.setPipeline(r.buildCamBlocksChunked.pipeline),Mn.setBindGroup(0,br),Mn.dispatchWorkgroups(A)),Mn.end(),Q.copyBufferToBuffer(Jn,0,un,0,_*16);const re=[{buf:ze,bytes:E*16,dst:an},{buf:un,bytes:_*16,dst:Pn}];if(t>0){const xn=Q.beginComputePass();e.numImages>0&&(xn.setPipeline(r.reducePoses.pipeline),xn.setBindGroup(0,ar),xn.dispatchWorkgroups(e.numImages)),A>0&&(xn.setPipeline(r.reduceCamsChunked.pipeline),xn.setBindGroup(0,Ht),xn.dispatchWorkgroups(A)),xn.end(),Q.copyBufferToBuffer(yr,0,Ct,0,t*4),re.push({buf:Ct,bytes:t*4,dst:$}),Q.copyBufferToBuffer(ot,0,it,0,t*4),re.push({buf:it,bytes:t*4,dst:T}),A>0&&(Q.copyBufferToBuffer(Yt,0,st,0,A*gr*4),re.push({buf:st,bytes:A*gr*4,dst:vn}),Q.copyBufferToBuffer(xe,0,bt,0,A*Ot*4),re.push({buf:bt,bytes:A*Ot*4,dst:tn}))}n.queue.submit([Q.finish()]),await gt(re);let Gn=0,Pe=0,ve=0;for(let xn=0;xn<E;xn++)Gn+=an[xn*4],Pe+=an[xn*4+1],ve+=an[xn*4+3];if(!Number.isFinite(Gn))return null;let Rn=0;for(let xn=0;xn<_;xn++){const oe=Pn[xn*4+2];oe>Rn&&(Rn=oe)}if(t>0){for(let xn=0;xn<t;xn++)On[xn]=$[xn];if(A>0){zn.fill(0);for(let xn=0;xn<A;xn++){const oe=L[xn],jn=w[oe].length,_e=F[oe],Ve=xn*gr;let ct=0;for(let cn=0;cn<jn;cn++)for(let de=0;de<=cn;de++)zn[_e+cn*jn+de]+=vn[Ve+ct],ct+=1}for(let xn=0;xn<e.numCameras;xn++){const oe=w[xn].length;if(oe===0)continue;const jn=B[xn],_e=F[xn];for(let Ve=0;Ve<oe;Ve++)On[jn+Ve]=zn[_e+Ve*oe+Ve]}}Pr(gn);for(let xn=0;xn<t;xn++){const oe=Math.abs(gn[xn]);oe>Rn&&(Rn=oe)}}return{cost:Gn,meanErr:ve>0?Pe/ve:0,maxGrad:Rn}},qn=()=>{dn.set(kn);for(let Q=0;Q<e.numImages;Q++){const ln=d[Q];if(ln===0)continue;const Mn=g[Q],re=b[Q];for(let Gn=0;Gn<ln;Gn++){const Pe=dn[re+Gn*ln+Gn]+Y[Mn+Gn];sn[Mn+Gn]=Pe>1e-12&&Number.isFinite(Pe)?1/Pe:sn[Mn+Gn]}En[Q]=wo(dn,re,In,Q*6,ln,Y,Mn)?1:0}if(zn.length>0){Xn.set(zn);for(let Q=0;Q<e.numCameras;Q++){const ln=w[Q].length;if(ln===0)continue;const Mn=B[Q],re=F[Q];An[Q]=wo(Xn,re,on,Q*Ln,ln,Y,Mn)?1:0}}},Dn=async()=>{let Q=0;for(let Rn=0;Rn<t;Rn++){const xn=On[Rn]+Y[Rn];sn[Rn]=xn>1e-12?1/xn:1;const oe=Math.abs(nn[Rn]);if(!Number.isFinite(oe))return-1;oe>Q&&(Q=oe)}if(Q===0)return mn.fill(0),0;let ln=0;for(let Rn=0;Rn<t;Rn++){const xn=nn[Rn]/Q;ln+=xn*xn}const Mn=Q*Math.sqrt(ln);if(!Number.isFinite(Mn)||Mn<=1e-12)return mn.fill(0),0;const re=1/Mn;for(let Rn=0;Rn<t;Rn++){const xn=nn[Rn]*re;T[Rn]=xn,Re[Rn*4]=0,Re[Rn*4+1]=xn,Re[Rn*4+2]=0,Re[Rn*4+3]=Y[Rn]}qn();const Gn=Ei(e.numImages,e.numCameras,l,En,dn,In,An,Xn,on,sn,Wt,ir);x>0&&(ft(n,Pt,Wt.subarray(0,x*4)),ft(n,St,ir.subarray(0,Math.max(4,Gn))));const Pe=bo*bo;It.fill(0),It[3]=Pe,ft(n,at,It),ft(n,Ge,Re.subarray(0,t*4)),ft(n,Xt,T.subarray(0,t)),ue[0]=_,ue[1]=1,ue[2]=1,ue[3]=0,ue[4]=e.numImages,ue[5]=1,ue[6]=1,ue[7]=0,ue[8]=A,ue[9]=1,ue[10]=1,ue[11]=0,ue[12]=j,ue[13]=1,ue[14]=1,ue[15]=e.numImages,ft(n,nt,ue);for(let Rn=0;Rn<Hr;Rn+=vo){const xn=Math.min(vo,Hr-Rn),oe=n.createCommandEncoder(),jn=oe.beginComputePass();Rn===0&&(jn.setPipeline(r.pcgInitSetup.pipeline),jn.setBindGroup(0,Ae),jn.dispatchWorkgroups(1),j>0&&(jn.setPipeline(r.pcgApplyBlocks.pipeline),jn.setBindGroup(0,Le),jn.dispatchWorkgroupsIndirect(nt,48)),jn.setPipeline(r.pcgInitDot.pipeline),jn.setBindGroup(0,mt),jn.dispatchWorkgroups(1));for(let _e=0;_e<xn;_e++)jn.setPipeline(r.schurMatVecPoints.pipeline),jn.setBindGroup(0,vr),jn.dispatchWorkgroupsIndirect(nt,0),e.numImages>0&&(jn.setPipeline(r.reducePoses.pipeline),jn.setBindGroup(0,ar),jn.dispatchWorkgroupsIndirect(nt,16)),A>0&&(jn.setPipeline(r.reduceCamsChunked.pipeline),jn.setBindGroup(0,Ht),jn.dispatchWorkgroupsIndirect(nt,32)),jn.setPipeline(r.pcgFoldApAndDot.pipeline),jn.setBindGroup(0,Kt),jn.dispatchWorkgroups(1),jn.setPipeline(r.pcgStepPrimal.pipeline),jn.setBindGroup(0,xr),jn.dispatchWorkgroups(1),j>0&&(jn.setPipeline(r.pcgApplyBlocks.pipeline),jn.setBindGroup(0,Le),jn.dispatchWorkgroupsIndirect(nt,48)),jn.setPipeline(r.pcgStepBeta.pipeline),jn.setBindGroup(0,lr),jn.dispatchWorkgroups(1);if(jn.end(),oe.copyBufferToBuffer(at,0,ut,0,32),n.queue.submit([oe.finish()]),await gt([{buf:ut,bytes:32,dst:qt}]),qt[4]>.5)break}if(!Number.isFinite(qt[7])||qt[7]>.5)return-1;const ve=n.createCommandEncoder();ve.copyBufferToBuffer(Ge,0,Tt,0,t*16),n.queue.submit([ve.finish()]),await gt([{buf:Tt,bytes:t*16,dst:Re}]);for(let Rn=0;Rn<t;Rn++){const xn=Re[Rn*4]*Mn;if(!Number.isFinite(xn))return-1;mn[Rn]=xn}return Mn},Sn=c.refineFocalLength||c.refinePrincipalPoint||c.refineExtraParams,Fn=new Uint8Array(e.numCameras);if(Sn)for(let Q=0;Q<e.numCameras;Q++)w[Q].length===0||c.constantCamera?.[Q]||Vt(H,Q,e.cameraModel[Q],e.cameraWidth[Q],e.cameraHeight[Q])&&(Fn[Q]=1);let Nn=await Wn();if(!Nn)return null;if(Nn.maxGrad<=o)return{iterations:0,initialCost:Bn,finalCost:Bn,numObservations:u,meanReprojErrorPx:wn.meanErr,converged:!0};let pn=1e4,Cn=2,fn=0,te=0,Be=0,Ne=!1;for(;te<c.maxIterations;){te+=1,he[6]=1/pn,n.queue.writeBuffer(q,0,Un);let Q=n.createCommandEncoder(),ln=Q.beginComputePass();ln.setPipeline(r.invertPointsAndRhsObs.pipeline),ln.setBindGroup(0,sr),ln.dispatchWorkgroups(_),ln.end(),Q.copyBufferToBuffer(Jn,0,ze,0,_*16);const Mn=[{buf:ze,bytes:_*16,dst:an}];if(t>0){const cn=Q.beginComputePass();e.numImages>0&&(cn.setPipeline(r.buildPoseSchurBlocks.pipeline),cn.setBindGroup(0,Dr),cn.dispatchWorkgroups(e.numImages),cn.setPipeline(r.reducePoses.pipeline),cn.setBindGroup(0,ar),cn.dispatchWorkgroups(e.numImages)),A>0&&(cn.setPipeline(r.reduceCamsChunked.pipeline),cn.setBindGroup(0,Ht),cn.dispatchWorkgroups(A)),cn.end(),v>0&&(Q.copyBufferToBuffer(we,0,Bt,0,v*4),Mn.push({buf:Bt,bytes:v*4,dst:bn})),Q.copyBufferToBuffer(ot,0,it,0,t*4),Mn.push({buf:it,bytes:t*4,dst:T}),A>0&&(Q.copyBufferToBuffer(xe,0,bt,0,A*Ot*4),Mn.push({buf:bt,bytes:A*Ot*4,dst:tn}))}n.queue.submit([Q.finish()]),await gt(Mn);let re=!1;for(let cn=0;cn<_;cn++)if(an[cn*4+3]>.5){re=!0;break}if(re){if(fn+=1,pn/=Cn,Cn*=2,fn>=10||pn<1e-32)break;continue}if(t>0){if(v>0)for(let cn=0;cn<v;cn++)kn[cn]=bn[cn];Pr(en);for(let cn=0;cn<t;cn++)Y[cn]=mr(On[cn])/pn,nn[cn]=-gn[cn]+en[cn]}const Gn=t===0?0:await Dn();if(Gn<0){if(fn+=1,pn/=Cn,Cn*=2,fn>=10||pn<1e-32)break;continue}he[8]=Gn,n.queue.writeBuffer(q,0,Un),Q=n.createCommandEncoder(),ln=Q.beginComputePass(),ln.setPipeline(r.backSubstituteX.pipeline),ln.setBindGroup(0,zr),ln.dispatchWorkgroups(_),ln.end(),ln=Q.beginComputePass(),ln.setPipeline(r.evalModelChange.pipeline),ln.setBindGroup(0,cr),ln.dispatchWorkgroups(E),ln.end(),Q.copyBufferToBuffer(Jn,0,un,0,E*16),n.queue.submit([Q.finish()]),await gt([{buf:un,bytes:E*16,dst:Pn}]);let Pe=!1,ve=0,Rn=0;for(let cn=0;cn<E;cn++){if(Pn[cn*4+3]>.5){Pe=!0;break}ve+=Pn[cn*4],Rn+=Pn[cn*4+1]}if(Pe){if(fn+=1,pn/=Cn,Cn*=2,fn>=10||pn<1e-32)break;continue}fn=0;const xn=-(ve+.5*Rn);rn.set(M),yn.set(G),Hn.set(H);for(let cn=0;cn<e.numImages;cn++){if(!a[cn])continue;const de=cn*6,Me=f[de],pe=f[de+1],Kn=f[de+2],ke=Me>=0?mn[Me]:0,ht=pe>=0?mn[pe]:0,Ce=Kn>=0?mn[Kn]:0;(ke!==0||ht!==0||Ce!==0)&&io(ke,ht,Ce,M,cn*9,rn,cn*9);const ne=f[de+3],ce=f[de+4],Zn=f[de+5];ne>=0&&(yn[cn*3]+=mn[ne]),ce>=0&&(yn[cn*3+1]+=mn[ce]),Zn>=0&&(yn[cn*3+2]+=mn[Zn])}for(let cn=0;cn<e.numCameras;cn++){const de=w[cn];for(let Me=0;Me<de.length;Me++){const pe=de[Me],Kn=y[cn*Ln+pe];Kn>=0&&(Hn[cn*Ln+pe]+=mn[Kn])}}let oe=!1;if(Sn){for(let cn=0;cn<e.numCameras;cn++)if(!(w[cn].length===0||c.constantCamera?.[cn]||Fn[cn])&&Vt(Hn,cn,e.cameraModel[cn],e.cameraWidth[cn],e.cameraHeight[cn])){oe=!0;break}}if(oe){if(pn/=Cn,Cn*=2,pn<1e-32)break;continue}Oo(e,rn,yn,Hn,Z,J,me),n.queue.writeBuffer(Vn,0,me),Q=n.createCommandEncoder(),ln=Q.beginComputePass(),ln.setPipeline(r.evalTrialCost.pipeline),ln.setBindGroup(0,wr),ln.dispatchWorkgroups(E),ln.end(),Q.copyBufferToBuffer(Jn,0,ze,0,E*16),n.queue.submit([Q.finish()]),await gt([{buf:ze,bytes:E*16,dst:an}]);let jn=0,_e=!1;for(let cn=0;cn<E;cn++){if(an[cn*4+3]>.5){_e=!0;break}jn+=an[cn*4]}if(_e||!Number.isFinite(jn)){if(pn/=Cn,Cn*=2,pn<1e-32)break;continue}const Ve=Nn.cost-jn,ct=xn>0?Ve/xn:-1;if(ct>.001){const cn=n.createCommandEncoder();cn.copyBufferToBuffer(Nt,0,xt,0,i*16),n.queue.submit([cn.finish()]),await gt([{buf:xt,bytes:i*16,dst:_n}]);let de=!0;for(let ke=0;ke<i;ke++){const ht=U[ke*3]+_n[ke*4],Ce=U[ke*3+1]+_n[ke*4+1],ne=U[ke*3+2]+_n[ke*4+2];if(!Number.isFinite(ht)||!Number.isFinite(Ce)||!Number.isFinite(ne)){de=!1;break}fe[ke*3]=ht,fe[ke*3+1]=Ce,fe[ke*3+2]=ne}if(!de)return null;Be+=1,M.set(rn),G.set(yn),H.set(Hn),U.set(fe);const Me=Math.abs(Ve)<=c.functionTolerance*Math.max(1e-12,Nn.cost);if(Me||te>=c.maxIterations){Me&&(Ne=!0);break}if(Nn=await Wn(),!Nn)return null;const pe=2*ct-1,Kn=Math.max(1/3,1-pe*pe*pe);if(pn=Math.min(pn/Kn,1e16),Cn=2,Nn.maxGrad<=o){Ne=!0;break}}else if(pn/=Cn,Cn*=2,pn<1e-32)break}const qe=new Float64Array(R);if(Be>0){for(let Q=0;Q<e.numImages;Q++){if(!a[Q])continue;const ln=Q*9,Mn=Q*3;qe[Mn]=G[Mn]-(M[ln]*X+M[ln+1]*V+M[ln+2]*C),qe[Mn+1]=G[Mn+1]-(M[ln+3]*X+M[ln+4]*V+M[ln+5]*C),qe[Mn+2]=G[Mn+2]-(M[ln+6]*X+M[ln+7]*V+M[ln+8]*C)}e.rotation.set(M),e.translation.set(qe),Sn&&(e.cameraParams.set(H),e.raysDirty=!0);for(let Q=0;Q<i;Q++){const ln=p[Q]*3;e.xyz[ln]=U[Q*3],e.xyz[ln+1]=U[Q*3+1],e.xyz[ln+2]=U[Q*3+2]}}const We=xo(e,l,M,qe,H,U);return{iterations:te,initialCost:Bn,finalCost:We.cost,numObservations:u,meanReprojErrorPx:We.meanErr,converged:Ne}}catch{return null}finally{for(const q of Se)try{q.destroy()}catch{}}}function Kr(n,e,s,c){const r=s*9,o=c*9,l=s*3,p=c*3,i=n[o]*e[p]+n[o+3]*e[p+1]+n[o+6]*e[p+2],u=n[o+1]*e[p]+n[o+4]*e[p+1]+n[o+7]*e[p+2],t=n[o+2]*e[p]+n[o+5]*e[p+1]+n[o+8]*e[p+2],a=e[l]-(n[r]*i+n[r+1]*u+n[r+2]*t),m=e[l+1]-(n[r+3]*i+n[r+4]*u+n[r+5]*t),f=e[l+2]-(n[r+6]*i+n[r+7]*u+n[r+8]*t),g=Math.abs(a),d=Math.abs(m),b=Math.abs(f);let v=0,h=g;return d>h&&(h=d,v=1),b>h&&(h=b,v=2),{maxAbs:h,argMax:v,norm:Math.hypot(a,m,f)}}function At(n,e,s,c,r,o){const l=new Uint8Array(n),p=[],i=new Map;for(let f=0;f<n;f++){if(!s[f])continue;const g=e[f];if(g<0)continue;let d=i.get(g);d||(d=[],i.set(g,d)),d.push(f)}const u=o instanceof Int32Array,t=o!==void 0&&(u?o.length>0:o.size>0),a=f=>{if(f.length===0)return null;let g=f[0].norm;if(f.length>1){const h=f.map(y=>y.norm).sort((y,B)=>y-B),w=h.length>>>1;g=(h.length&1)===1?h[w]:.5*(h[w-1]+h[w])}const d=Math.max(1e-6,g*.25);let b=f[0],v=b.cov*Math.min(1,b.norm/d);for(let h=1;h<f.length;h++){const w=f[h],y=w.cov*Math.min(1,w.norm/d);y>v&&(v=y,b=w)}return{first:b.first,second:b.second,axis:b.axis}},m=new Map;if(t&&!u)for(const[f,g]of o.entries()){if(g<=0)continue;const d=Math.floor(f/n),b=f-d*n;if(d<0||b<0||d>=n||b>=n||d===b||!s[d]||!s[b])continue;const v=e[d];if(v<0||e[b]!==v)continue;const h=Kr(c,r,b,d);if(h.maxAbs<=1e-9)continue;let w=m.get(v);w||(w=[],m.set(v,w)),w.push({first:d,second:b,axis:h.argMax,cov:g,norm:h.norm})}for(const[f,g]of i.entries()){if(g.length<2)continue;let d=g[0],b=-1,v=0,h=-1;if(t)if(u){const w=[];for(let B=0;B<g.length;B++){const F=g[B];for(let P=B+1;P<g.length;P++){const O=g[P],N=Kr(c,r,O,F);if(N.maxAbs<=1e-9)continue;const L=F*n+O,A=o[L];A>0?w.push({first:F,second:O,axis:N.argMax,cov:A,norm:N.norm}):N.norm*1e-6>h&&(h=N.norm*1e-6,d=F,b=O,v=N.argMax)}}const y=a(w);y&&(d=y.first,b=y.second,v=y.axis)}else{const w=m.get(f),y=w?a(w):null;y&&(d=y.first,b=y.second,v=y.axis)}if(b<0){d=g[0];for(let w=1;w<g.length;w++){const y=g[w],B=Kr(c,r,y,d);if(B.maxAbs>1e-9){b=y,v=B.argMax;break}}}l[d]=1,b>=0&&p.push({image:b,axis:v})}return{constantPose:l,fixedTranslation:p}}function Mo(n,e,s,c,r,o){return At(n,e,s,c,r,o)}const _i=6,Oi=3,Zr=12,Tr=12;function Mr(n){return{cameraParams:n.cameraParams.slice(),registered:n.registered.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),pointOf:n.pointOf.slice(),pointCount:n.pointCount,xyz:n.xyz.slice(),rgb:n.rgb.slice(),hasColor:n.hasColor.slice(),alive:n.alive.slice()}}function Rt(n,e){n.cameraParams=e.cameraParams.slice(),n.registered=e.registered.slice(),n.rotation=e.rotation.slice(),n.translation=e.translation.slice(),n.pointOf=e.pointOf.slice(),n.pointCount=e.pointCount,n.xyz=e.xyz.slice(),n.rgb=e.rgb.slice(),n.hasColor=e.hasColor.slice(),n.alive=e.alive.slice(),n.raysDirty=!0}function Mi(n,e,s){const c=e*Ln;if(s===Yn.SIMPLE_RADIAL){const r=n[c+3];return r===0||!Number.isFinite(r)?null:{k1:r}}if(s===Yn.RADIAL){const r=n[c+3],o=n[c+4];return r===0&&o===0||!Number.isFinite(r)||!Number.isFinite(o)?null:{k1:r,k2:o}}if(s===Yn.OPENCV){const r=n[c+4],o=n[c+5],l=n[c+6],p=n[c+7];return r===0&&o===0&&l===0&&p===0||!Number.isFinite(r)||!Number.isFinite(o)||!Number.isFinite(l)||!Number.isFinite(p)?null:{k1:r,k2:o,p1:l,p2:p}}if(s===Yn.FULL_OPENCV){const r=n[c+4],o=n[c+5],l=n[c+6],p=n[c+7],i=n[c+8],u=n[c+9],t=n[c+10],a=n[c+11];return r===0&&o===0&&l===0&&p===0&&i===0&&u===0&&t===0&&a===0||!Number.isFinite(r)||!Number.isFinite(o)||!Number.isFinite(l)||!Number.isFinite(p)||!Number.isFinite(i)||!Number.isFinite(u)||!Number.isFinite(t)||!Number.isFinite(a)?null:{k1:r,k2:o,p1:l,p2:p,k3:i,k4:u,k5:t,k6:a}}return null}function lo(n){const e=[],s=n.pixelCenterOffset;for(let c=0;c<n.numImages;c++){if(!n.registered[c])continue;const r=c*9,o=c*3,l=n.imageCamera[c],p=n.cameraModel[l],[i,u,t,a]=oo(n.cameraParams,l,p),m=Mi(n.cameraParams,l,p),f=n.cameraWidth[l],g=n.cameraHeight[l];e.push({uuid:n.imageUuids[c],...f>0&&g>0?{width:f,height:g}:{},R:[[n.rotation[r],n.rotation[r+1],n.rotation[r+2]],[n.rotation[r+3],n.rotation[r+4],n.rotation[r+5]],[n.rotation[r+6],n.rotation[r+7],n.rotation[r+8]]],t:[n.translation[o],n.translation[o+1],n.translation[o+2]],K:{fx:i,fy:u,cx:t-s,cy:a-s},groupKey:String(n.cameraIds[l]),modelKind:p,...m?{distortion:m}:{}})}return e}function Ro(n){const e=rt(n),{obsKp:s,ptPtr:c}=e,r=n.pixelCenterOffset,o=new Int32Array(n.numImages).fill(-1),l=[];for(let A=0;A<n.numImages;A++)n.registered[A]&&(o[A]=l.length,l.push(n.imageUuids[A]));let p=0,i=0;for(let A=0;A<n.pointCount;A++){if(!n.alive[A])continue;let k=0;for(let E=c[A];E<c[A+1];E++)o[n.imageOf[s[E]]]>=0&&(k+=1);k<2||(p+=1,i+=k)}const u=new Float64Array(p*3),t=new Uint8Array(p*3),a=new Uint8Array(p),m=new Float32Array(p),f=new Uint32Array(p),g=new Uint32Array(i),d=new Uint32Array(i),b=new Float32Array(i),v=new Float32Array(i),h=new Float64Array(2),{rotation:w,translation:y,cameraParams:B,cameraModel:F,imageCamera:P,xy:O}=n;let N=0,L=0;for(let A=0;A<n.pointCount;A++){if(!n.alive[A])continue;const k=c[A],E=c[A+1];let _=0;for(let S=k;S<E;S++)o[n.imageOf[s[S]]]>=0&&(_+=1);if(_<2)continue;const D=n.xyz[A*3],z=n.xyz[A*3+1],x=n.xyz[A*3+2];u[N*3]=D,u[N*3+1]=z,u[N*3+2]=x,t[N*3]=n.rgb[A*3],t[N*3+1]=n.rgb[A*3+1],t[N*3+2]=n.rgb[A*3+2],a[N]=n.hasColor[A],f[N]=_;let I=0,j=0;for(let S=k;S<E;S++){const M=s[S],R=n.imageOf[M],H=o[R];if(H<0)continue;g[L]=H,d[L]=M-n.imageOffset[R];const U=O[M*2],X=O[M*2+1];b[L]=U-r,v[L]=X-r,L+=1;const V=R*9,C=R*3,G=w[V]*D+w[V+1]*z+w[V+2]*x+y[C],Z=w[V+3]*D+w[V+4]*z+w[V+5]*x+y[C+1],J=w[V+6]*D+w[V+7]*z+w[V+8]*x+y[C+2];if(J>Ee){const wn=P[R];if(Lt(B,wn,F[wn],G,Z,J,h,0)){const Bn=Math.hypot(h[0]-U,h[1]-X);Number.isFinite(Bn)&&(I+=Bn,j+=1)}}}m[N]=j>0?I/j:0,N+=1}return{pos:u,col:t,colorMask:a,errors:m,viewUuids:l,vcount:f,vcam:g,vkp:d,vx:b,vy:v}}function Lo(n){const e=lo(n);let s=0;for(let l=0;l<n.pointCount;l++)n.alive[l]&&(s+=1);const c=new Float64Array(s*3),r=new Uint8Array(s*3);let o=0;for(let l=0;l<n.pointCount;l++)n.alive[l]&&(c[o*3]=n.xyz[l*3],c[o*3+1]=n.xyz[l*3+1],c[o*3+2]=n.xyz[l*3+2],r[o*3]=n.rgb[l*3],r[o*3+1]=n.rgb[l*3+1],r[o*3+2]=n.rgb[l*3+2],o+=1);return{cameras:e,pos:c,col:r}}function Ue(n){let e=0;for(let s=0;s<n.numImages;s++)e+=n.registered[s];return e}function wt(n,e){const s=new Uint8Array(n.numImages);for(let c=0;c<n.numKeypoints;c++){const r=n.pointOf[c];if(r<0||!n.alive[r])continue;const o=n.imageOf[c];n.registered[o]&&(e&&!e[o]||(s[o]=1))}return s}const Er=64;function tr(n,e){const s=e??rt(n),{obsKp:c,ptPtr:r}=s,{imageOf:o,registered:l,alive:p,pointOf:i}=n,u=n.numImages,t=u<=1024,a=t?new Int32Array(u*u):null,m=t?null:new Map,f=[];for(let g=0;g<n.pointCount;g++){if(!p[g])continue;const d=r[g],b=r[g+1];f.length=0;for(let h=d;h<b;h++){const w=c[h];if(e&&i[w]!==g)continue;const y=o[w];l[y]&&f.push(y)}const v=f.length;if(!(v<2)){if(v>Er){const h=v/Er;for(let w=0;w<Er;w++){const y=f[Math.floor(w*h)];for(let B=w+1;B<Er;B++){const F=f[Math.floor(B*h)];if(y===F)continue;const P=y<F?y:F,O=y<F?F:y,N=P*u+O;a!==null?a[N]+=1:m.set(N,(m.get(N)??0)+1)}}continue}for(let h=0;h<v;h++){const w=f[h];for(let y=h+1;y<v;y++){const B=f[y];if(w===B)continue;const F=w<B?w:B,P=w<B?B:w,O=F*u+P;a!==null?a[O]+=1:m.set(O,(m.get(O)??0)+1)}}}}return a??m}function rr(n,e){const s=new Int32Array(n.numCameras);for(let o=0;o<n.numImages;o++)n.registered[o]&&(e&&!e[o]||(s[n.imageCamera[o]]+=1));let c=!1;for(let o=0;o<n.numCameras;o++)if(s[o]<3){c=!0;break}if(!c)return;const r=new Uint8Array(n.numCameras);for(let o=0;o<n.numCameras;o++)s[o]<3&&(r[o]=1);return r}function or(n){for(let e=0;e<n.numCameras;e++)if(Vt(n.cameraParams,e,n.cameraModel[e],n.cameraWidth[e],n.cameraHeight[e]))return!0;return!1}function Rr(n){for(let e=0;e<n.cameraParams.length;e++)if(!Number.isFinite(n.cameraParams[e]))return!0;for(let e=0;e<n.numImages;e++){if(!n.registered[e])continue;const s=e*9;for(let r=0;r<9;r++)if(!Number.isFinite(n.rotation[s+r]))return!0;const c=e*3;for(let r=0;r<3;r++)if(!Number.isFinite(n.translation[c+r]))return!0}for(let e=0;e<n.pointCount;e++){if(!n.alive[e])continue;const s=e*3;if(!Number.isFinite(n.xyz[s])||!Number.isFinite(n.xyz[s+1])||!Number.isFinite(n.xyz[s+2]))return!0}return!1}function Ri(n,e,s){const c=n.imageOffset[e],r=n.imageOffset[e+1],o=[],l=[];s.stamp.length<n.pointCount?(s.stamp=new Int32Array(Math.max(n.pointCount,s.stamp.length*2)),s.lastStamp=0):c<r&&c+1<=s.lastStamp&&(s.stamp.fill(0,0,n.pointCount),s.lastStamp=0);const p=s.stamp;for(let i=c;i<r;i++){const u=i+1,t=n.corrPtr[i],a=n.corrPtr[i+1];for(let m=t;m<a;m++){const f=n.corrTarget[m],g=n.imageOf[f];if(!n.registered[g])continue;const d=n.pointOf[f];d<0||!n.alive[d]||p[d]!==u&&(p[d]=u,o.push(i),l.push(d))}}return r>c&&(s.lastStamp=r),{kpIdx:o,ptId:l}}function Jr(n){let e=n-(n>>>1&1431655765);return e=(e&858993459)+(e>>>2&858993459),(e+(e>>>4)&252645135)*16843009>>>24}function $r(n){let e=(n|n>>>1)&1431655765;return e=(e|e>>>1)&858993459,e=(e|e>>>2)&252645135,e=(e|e>>>4)&16711935,e=(e|e>>>8)&65535,e}function Li(n,e,s=Tr){const c=1<<_i,r=new Uint32Array(128),o=[];for(let l=0;l<n.numImages;l++){if(n.registered[l]||e[l]>=Oi)continue;const p=n.imageOffset[l],i=n.imageOffset[l+1],u=n.imageCamera[l],t=Math.max(1,n.cameraWidth[u]||1e3),a=Math.max(1,n.cameraHeight[u]||1e3);let m=0;r.fill(0);for(let d=p;d<i;d++){const b=n.corrPtr[d],v=n.corrPtr[d+1];let h=!1;for(let w=b;w<v;w++){const y=n.corrTarget[w];if(!n.registered[n.imageOf[y]])continue;const B=n.pointOf[y];if(B>=0&&n.alive[B]){h=!0;break}}if(h){m+=1;const w=Math.max(0,Math.min(c-1,Math.floor(c*n.xy[d*2]/t))),y=Math.max(0,Math.min(c-1,Math.floor(c*n.xy[d*2+1]/a)));r[(y<<1)+(w>>>5)]|=1<<(w&31)}}if(m<s)continue;let f=0;for(let d=0;d<128;d++)f+=Jr(r[d]);let g=f*4096;f=0;for(let d=0;d<32;d++){const b=d*4,v=r[b]|r[b+2],h=r[b+1]|r[b+3],w=$r(v)|$r(h)<<16;r[d]=w,f+=Jr(w)}g+=f*1024;for(let d=16;d>=2;d>>>=1){f=0;for(let b=0;b<d;b++){const v=$r(r[b*2]|r[b*2+1]);r[b]=v,f+=Jr(v)}g+=f*d*d}o.push({img:l,tried:e[l]>0,score:g})}return o.sort((l,p)=>l.tried!==p.tried?l.tried?1:-1:p.score-l.score),o.map(l=>l.img)}function No(n,e,s,c=Tr){const r=new Int32Array(n.numImages),o=new Int32Array(n.numCameras);for(let i=0;i<n.numImages;i++)n.registered[i]&&(o[n.imageCamera[i]]+=1);const l={stamp:new Int32Array(Math.max(64,n.pointCount)),lastStamp:0};let p=0;for(;;){const i=Li(n,r,c);let u=!1;for(const t of i){r[t]+=1;const{kpIdx:a,ptId:m}=Ri(n,t,l);if(a.length<c)continue;const f=a.length,g=new Float64Array(f*3),d=new Float64Array(f*2);for(let M=0;M<f;M++){const R=m[M]*3;g[M*3]=n.xyz[R],g[M*3+1]=n.xyz[R+1],g[M*3+2]=n.xyz[R+2];const H=a[M]*2;d[M*2]=n.xy[H],d[M*2+1]=n.xy[H+1]}const b=n.imageCamera[t],v=n.cameraModel[b],h=Jo(g,d,f,n.cameraParams,b,v,Zr,500,t);if(!h||h.inlierCount<c)continue;const w=n.rotation.slice(t*9,t*9+9),y=n.translation.slice(t*3,t*3+3),B=n.cameraParams.slice(b*Ln,(b+1)*Ln);n.rotation.set(h.R,t*9),n.translation.set(h.t,t*3);const F=new Float64Array(h.inlierCount*3),P=new Float64Array(h.inlierCount*2);let O=0;for(let M=0;M<f;M++)h.inliers[M]&&(F[O*3]=g[M*3],F[O*3+1]=g[M*3+1],F[O*3+2]=g[M*3+2],P[O*2]=d[M*2],P[O*2+1]=d[M*2+1],O+=1);const N=o[b]===0||Vt(n.cameraParams,b,v,n.cameraWidth[b],n.cameraHeight[b]);let L=uo(n,t,F,P,h.inlierCount,N&&e,N&&s,100);if(!L.ok||N&&Vt(n.cameraParams,b,v,n.cameraWidth[b],n.cameraHeight[b]))if(n.rotation.set(w,t*9),n.translation.set(y,t*3),n.cameraParams.set(B,b*Ln),N&&(e||s)){if(n.rotation.set(h.R,t*9),n.translation.set(h.t,t*3),L=uo(n,t,F,P,h.inlierCount,!1,!1,100),!L.ok){n.rotation.set(w,t*9),n.translation.set(y,t*3),n.cameraParams.set(B,b*Ln);continue}}else continue;const A=new Set;for(let M=n.imageOffset[t];M<n.imageOffset[t+1];M++){const R=n.pointOf[M];R>=0&&n.alive[R]&&A.add(R)}const k=Zr*Zr,E=t*9,_=t*3,D=new Float64Array(2),z=[];for(let M=0;M<f;M++){const R=g[M*3],H=g[M*3+1],U=g[M*3+2],X=n.rotation[E]*R+n.rotation[E+1]*H+n.rotation[E+2]*U+n.translation[_],V=n.rotation[E+3]*R+n.rotation[E+4]*H+n.rotation[E+5]*U+n.translation[_+1],C=n.rotation[E+6]*R+n.rotation[E+7]*H+n.rotation[E+8]*U+n.translation[_+2];if(!(C>Ee)||!Lt(n.cameraParams,b,v,X,V,C,D,0))continue;const G=D[0]-d[M*2],Z=D[1]-d[M*2+1],J=G*G+Z*Z;J>k||z.push({kp:a[M],p:m[M],errSq:J})}z.sort((M,R)=>M.errSq-R.errSq);const x=new Set,I=new Set(A),j=[];for(let M=0;M<z.length;M++){const R=z[M];n.pointOf[R.kp]>=0||x.has(R.kp)||I.has(R.p)||(x.add(R.kp),I.add(R.p),j.push({kp:R.kp,p:R.p}))}if(j.length<c){n.rotation.set(w,t*9),n.translation.set(y,t*3),n.cameraParams.set(B,b*Ln);continue}n.registered[t]=1,o[b]+=1,n.raysDirty||ho(n,t);for(let M=0;M<j.length;M++){const R=j[M];n.pointOf[R.kp]=R.p}const S=new Uint8Array(n.numImages);S[t]=1,co(n,S),p+=1,u=!0;break}if(!u)break}return p}function To(n){const e=new Map;for(let s=0;s<n.numImages;s++){const c=n.component[s];if(c<0)continue;let r=e.get(c);r||(r=[],e.set(c,r)),r.push(s)}return[...e.values()]}function Uo(n){const e=new Map;for(let s=0;s<n.numImages;s++){const c=n.component[s];if(c<0)continue;const r=n.imageCamera[s];let o=e.get(r);o||(o=new Set,e.set(r,o)),o.add(c)}for(const s of e.values())if(s.size>1)return!0;return!1}function Lr(n,e,s,c,r,o,l){if(!(n<50)){if(c<Math.floor(s*.5))return`lost over 50% of registered cameras (${s} -> ${c})`;if(e<Math.floor(n*.25))return`lost over 75% of 3D points (${n} -> ${e})`;if(c<=s&&Number.isFinite(r)&&r>0&&Number.isFinite(o)&&o>Math.max(r*2.5+1,l*2))return`reprojection error exploded (${r.toFixed(2)}px -> ${o.toFixed(2)}px)`}}function Ni(n,e,s={}){const c=typeof performance<"u"?performance.now():Date.now(),r=ro(e);n.maxAngleErrorRad=r.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=r.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=r.maxReprojectionErrorPx;const o=Ue(n),l=Ke(n).numPoints,p=Mt(n),i=or(n),u=Mr(n),t=To(n),a=(r.refineFocalLength||r.refinePrincipalPoint||r.refineExtraParams)&&Uo(n),m=a?!1:r.refineFocalLength,f=a?!1:r.refinePrincipalPoint,g=a?!1:r.refineExtraParams,d=Math.max(1,r.numRounds);let b=0,v=!1,h=null,w=0,y;const B=()=>{const k=rt(n);if(k.numLivePoints===0)return;nr(n,k);const E=tr(n,k);if(t.length===0){const _=wt(n),D=new Int32Array(n.numImages).fill(0),z=At(n.numImages,D,_,n.rotation,n.translation,E),x={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,existingCsr:k};$t(n,z,x)}else for(const _ of t){const D=new Uint8Array(n.numImages);let z=0;for(const S of _)n.registered[S]&&(D[S]=1,z+=1);if(z<2)continue;const x=wt(n,D),I=At(n.numImages,n.component,x,n.rotation,n.translation,E),j={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,includeImages:D,existingCsr:k};$t(n,I,j)}er(n,void 0,void 0,k)};for(let k=0;k<d;k++){if(s.signal?.aborted){v=!0;break}const E=k/d,_=1/d;if(s.onProgress?.({phase:"triangulation",round:k+1,totalRounds:d,progress:E+_*.1,message:`Round ${k+1}/${d}: triangulating tracks…`,registeredCameras:Ue(n),pointCount:Ke(n).numPoints}),n.corrTarget.length>0&&co(n),Ke(n).numPoints>0){n.corrTarget.length>0&&(_r(n),Or(n),ko(n));for(let I=0;I<r.numInnerIterations;I++){if(s.signal?.aborted){v=!0;break}const j=rt(n),S=j.numLivePoints,M=j.obsKp.length;nr(n,j),s.onProgress?.({phase:"refinement",round:k+1,totalRounds:d,progress:E+_*(.2+.6*((I+1)/Math.max(1,r.numInnerIterations))),message:`Round ${k+1}/${d}: bundle adjustment (${I+1}/${r.numInnerIterations})…`,registeredCameras:Ue(n),pointCount:S});const R=tr(n,j);if(t.length===0){const V=wt(n),C=new Int32Array(n.numImages).fill(0),G=At(n.numImages,C,V,n.rotation,n.translation,R),Z=rr(n),J={refineFocalLength:m,refinePrincipalPoint:f,refineExtraParams:g,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...Z?{constantCamera:Z}:{},existingCsr:j};$t(n,G,J)}else for(const V of t){const C=new Uint8Array(n.numImages);let G=0;for(const rn of V)n.registered[rn]&&(C[rn]=1,G+=1);if(G<2)continue;const Z=wt(n,C),J=At(n.numImages,n.component,Z,n.rotation,n.translation,R),wn=rr(n,C),Bn={refineFocalLength:m,refinePrincipalPoint:f,refineExtraParams:g,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...wn?{constantCamera:wn}:{},includeImages:C,existingCsr:j};$t(n,J,Bn)}let H=0,U=0;n.corrTarget.length>0&&(H=_r(n),U=Or(n,H===0?j:void 0));const X=H+U+er(n,void 0,void 0,H===0&&U===0?j:void 0);if(M===0||X/M<r.minObservationChange)break}}if(v)break;if(r.registerUnposed&&n.corrTarget.length>0&&Ue(n)<n.numImages&&(d===1||k<d-1)){s.onProgress?.({phase:"registration",round:k+1,totalRounds:d,progress:E+_*.85,message:"Registering unposed images…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const I=No(n,r.refineFocalLength,r.refineExtraParams,s.minRegInliers??Tr);d===1&&I>0&&B()}if(a){const I=rt(n);if(I.numLivePoints>0){nr(n,I);const j=wt(n),S=tr(n,I),M=Mo(n.numImages,n.component,j,n.rotation,n.translation,S),R=rr(n),H={refineFocalLength:r.refineFocalLength,refinePrincipalPoint:r.refinePrincipalPoint,refineExtraParams:r.refineExtraParams,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...R?{constantCamera:R}:{},existingCsr:I};$t(n,M,H),er(n,void 0,void 0,I)}}const z=Ke(n),x=z.numPoints===0?"0 triangulated 3D points":Rr(n)?"non-finite pose or point coordinates":!i&&or(n)?"diverged camera intrinsics":Lr(l,z.numPoints,o,Ue(n),p,Mt(n),r.maxReprojectionErrorPx);if(!x)h=Mr(n),w=k+1,b=k+1,s.onLiveSnapshot?.(Lo(n));else{h!==null?(Rt(n,h),b=w):(y=x,b=k+1);break}}s.onProgress?.({phase:"finalize",round:b,totalRounds:d,progress:1,message:v?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const F=Ke(n);let P=!1;v?Rt(n,u):(y||(F.numPoints===0?y="0 triangulated 3D points":Rr(n)?y="non-finite pose or point coordinates":!i&&or(n)?y="diverged camera intrinsics":y=Lr(l,F.numPoints,o,Ue(n),p,Mt(n),r.maxReprojectionErrorPx)),y&&(h!==null?(Rt(n,h),b=w,y=void 0):(Rt(n,u),P=!0)));const O=Ke(n),N=Mt(n),L=(typeof performance<"u"?performance.now():Date.now())-c,A={roundsCompleted:b,initialRegistered:o,finalRegistered:Ue(n),initialPoints:l,finalPoints:O.numPoints,initialReprojErrorPx:p,meanReprojErrorPx:N,rolledBack:P,...y?{rollbackReason:y}:{},elapsedMs:L};return{status:v?"aborted":P?"rollback":"ok",cameras:lo(n),points:Ro(n),report:A}}async function Ti(n,e,s={}){const c=s.gpuDevice??null;if(!c||!jo(n))return Ni(n,e,s);const r=typeof performance<"u"?performance.now():Date.now(),o=ro(e);n.maxAngleErrorRad=o.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=o.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=o.maxReprojectionErrorPx;const l=Ue(n),p=Ke(n).numPoints,i=Mt(n),u=or(n),t=Mr(n),a=To(n),m=(o.refineFocalLength||o.refinePrincipalPoint||o.refineExtraParams)&&Uo(n),f=m?!1:o.refineFocalLength,g=m?!1:o.refinePrincipalPoint,d=m?!1:o.refineExtraParams,b=Math.max(1,o.numRounds);let v=0,h=!1,w=null,y=0,B;const F=async(E,_)=>{let D=0;const z=new Uint8Array(n.numCameras);for(let S=0;S<n.numImages;S++)n.registered[S]&&(_.includeImages&&!_.includeImages[S]||(D+=1,z[n.imageCamera[S]]=1));let x=0;if(_.refineFocalLength||_.refinePrincipalPoint||_.refineExtraParams)for(let S=0;S<n.numCameras;S++)!z[S]||_.constantCamera?.[S]||(x+=Nr(n.cameraModel[S],_.refineFocalLength,_.refinePrincipalPoint,_.refineExtraParams).length);const I=Math.max(0,D*6-7)+x;let j=0;if(_.existingCsr)if(!_.includeImages)j=_.existingCsr.obsKp.length;else{const{obsKp:S}=_.existingCsr;for(let M=0;M<S.length;M++){const R=n.imageOf[S[M]];n.registered[R]&&_.includeImages[R]&&(j+=1)}}Si(j,I)&&await ji(c,n,E,_)||$t(n,E,_)},P=async()=>{const E=rt(n);if(E.numLivePoints===0)return;nr(n,E);const _=tr(n,E);if(a.length===0){const D=wt(n),z=new Int32Array(n.numImages).fill(0),x=At(n.numImages,z,D,n.rotation,n.translation,_);await F(x,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:o.baMaxIterations,functionTolerance:o.baFunctionTolerance,existingCsr:E})}else for(const D of a){const z=new Uint8Array(n.numImages);let x=0;for(const S of D)n.registered[S]&&(z[S]=1,x+=1);if(x<2)continue;const I=wt(n,z),j=At(n.numImages,n.component,I,n.rotation,n.translation,_);await F(j,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:o.baMaxIterations,functionTolerance:o.baFunctionTolerance,includeImages:z,existingCsr:E})}er(n,void 0,void 0,E)};for(let E=0;E<b;E++){if(s.signal?.aborted){h=!0;break}const _=E/b,D=1/b;if(s.onProgress?.({phase:"triangulation",round:E+1,totalRounds:b,progress:_+D*.1,message:`Round ${E+1}/${b}: triangulating tracks…`,registeredCameras:Ue(n),pointCount:Ke(n).numPoints}),n.corrTarget.length>0&&co(n),Ke(n).numPoints>0){n.corrTarget.length>0&&(_r(n),Or(n),ko(n));for(let j=0;j<o.numInnerIterations;j++){if(s.signal?.aborted){h=!0;break}const S=rt(n),M=S.numLivePoints,R=S.obsKp.length;nr(n,S),s.onProgress?.({phase:"refinement",round:E+1,totalRounds:b,progress:_+D*(.2+.6*((j+1)/Math.max(1,o.numInnerIterations))),message:`Round ${E+1}/${b}: bundle adjustment (${j+1}/${o.numInnerIterations})…`,registeredCameras:Ue(n),pointCount:M});const H=tr(n,S);if(a.length===0){const C=wt(n),G=new Int32Array(n.numImages).fill(0),Z=At(n.numImages,G,C,n.rotation,n.translation,H),J=rr(n);await F(Z,{refineFocalLength:f,refinePrincipalPoint:g,refineExtraParams:d,maxIterations:o.baMaxIterations,functionTolerance:o.baFunctionTolerance,...J?{constantCamera:J}:{},existingCsr:S})}else for(const C of a){const G=new Uint8Array(n.numImages);let Z=0;for(const rn of C)n.registered[rn]&&(G[rn]=1,Z+=1);if(Z<2)continue;const J=wt(n,G),wn=At(n.numImages,n.component,J,n.rotation,n.translation,H),Bn=rr(n,G);await F(wn,{refineFocalLength:f,refinePrincipalPoint:g,refineExtraParams:d,maxIterations:o.baMaxIterations,functionTolerance:o.baFunctionTolerance,...Bn?{constantCamera:Bn}:{},includeImages:G,existingCsr:S})}let U=0,X=0;n.corrTarget.length>0&&(U=_r(n),X=Or(n,U===0?S:void 0));const V=U+X+er(n,void 0,void 0,U===0&&X===0?S:void 0);if(R===0||V/R<o.minObservationChange)break}}if(h)break;if(o.registerUnposed&&n.corrTarget.length>0&&Ue(n)<n.numImages&&(b===1||E<b-1)){s.onProgress?.({phase:"registration",round:E+1,totalRounds:b,progress:_+D*.85,message:"Registering unposed images…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const j=No(n,o.refineFocalLength,o.refineExtraParams,s.minRegInliers??Tr);b===1&&j>0&&await P()}if(m){const j=rt(n);if(j.numLivePoints>0){nr(n,j);const S=wt(n),M=tr(n,j),R=Mo(n.numImages,n.component,S,n.rotation,n.translation,M),H=rr(n);await F(R,{refineFocalLength:o.refineFocalLength,refinePrincipalPoint:o.refinePrincipalPoint,refineExtraParams:o.refineExtraParams,maxIterations:o.baMaxIterations,functionTolerance:o.baFunctionTolerance,...H?{constantCamera:H}:{},existingCsr:j}),er(n,void 0,void 0,j)}}const x=Ke(n),I=x.numPoints===0?"0 triangulated 3D points":Rr(n)?"non-finite pose or point coordinates":!u&&or(n)?"diverged camera intrinsics":Lr(p,x.numPoints,l,Ue(n),i,Mt(n),o.maxReprojectionErrorPx);if(!I)w=Mr(n),y=E+1,v=E+1,s.onLiveSnapshot?.(Lo(n));else{w!==null?(Rt(n,w),v=y):(B=I,v=E+1);break}}s.onProgress?.({phase:"finalize",round:v,totalRounds:b,progress:1,message:h?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const O=Ke(n);let N=!1;h?Rt(n,t):(B||(O.numPoints===0?B="0 triangulated 3D points":Rr(n)?B="non-finite pose or point coordinates":!u&&or(n)?B="diverged camera intrinsics":B=Lr(p,O.numPoints,l,Ue(n),i,Mt(n),o.maxReprojectionErrorPx)),B&&(w!==null?(Rt(n,w),v=y,B=void 0):(Rt(n,t),N=!0)));const L=Ke(n),A=Mt(n),k=(typeof performance<"u"?performance.now():Date.now())-r;return{status:h?"aborted":N?"rollback":"ok",cameras:lo(n),points:Ro(n),report:{roundsCompleted:v,initialRegistered:l,finalRegistered:Ue(n),initialPoints:p,finalPoints:L.numPoints,initialReprojErrorPx:i,meanReprojErrorPx:A,rolledBack:N,...B?{rollbackReason:B}:{},elapsedMs:k}}}const dr=self;dr.onmessage=n=>{Ui(n.data)};async function Ui(n){if(!n||n.type!=="refine")return;let e=null;try{if(await Zo(),typeof navigator<"u"&&navigator.gpu)try{const p=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});p&&(e=await p.requestDevice())}catch{e=null}const s=Yo(n.state,n.options),c=await Ti(s,n.options,{gpuDevice:e,minRegInliers:n.minRegInliers,onProgress:p=>{dr.postMessage({id:n.id,type:"progress",progress:p})},onLiveSnapshot:p=>{const i=new Set,u=pt(p.pos,i),t=p.col?pt(p.col,i):null;dr.postMessage({id:n.id,type:"snapshot",snapshot:{cameras:p.cameras,pos:u,col:t}},[...i])}}),r=new Set,o=c.points,l={status:c.status,cameras:c.cameras,points:{pos:pt(o.pos,r),col:o.col?pt(o.col,r):null,colorMask:o.colorMask?pt(o.colorMask,r):null,errors:o.errors?pt(o.errors,r):null,viewUuids:[...o.viewUuids],vcount:pt(o.vcount,r),vcam:pt(o.vcam,r),vkp:pt(o.vkp,r),vx:o.vx?pt(o.vx,r):null,vy:o.vy?pt(o.vy,r):null},report:c.report};dr.postMessage({id:n.id,ok:!0,type:"refine",result:l},[...r])}catch(s){dr.postMessage({id:n.id,ok:!1,error:zo(s)})}finally{try{e?.destroy()}catch{}}}
