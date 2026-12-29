function No(n){return n.buffer instanceof ArrayBuffer&&n.byteOffset===0&&n.byteLength===n.buffer.byteLength}function pt(n,e){if(No(n))return e.add(n.buffer),n;const i=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),l=i instanceof ArrayBuffer?i:(()=>{const r=new Uint8Array(n.byteLength);return r.set(new Uint8Array(n.buffer,n.byteOffset,n.byteLength)),r.buffer})();e.add(l);const t=n.constructor;return new t(l)}function To(n){return n instanceof Error?n.message:String(n)}const Uo=new Float32Array(1);new Uint32Array(Uo.buffer);const $n={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const $r={[$n.SIMPLE_PINHOLE]:{id:$n.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[$n.PINHOLE]:{id:$n.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[$n.SIMPLE_RADIAL]:{id:$n.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[$n.RADIAL]:{id:$n.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[$n.OPENCV]:{id:$n.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[$n.OPENCV_FISHEYE]:{id:$n.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[$n.FULL_OPENCV]:{id:$n.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[$n.FOV]:{id:$n.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[$n.SIMPLE_RADIAL_FISHEYE]:{id:$n.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[$n.RADIAL_FISHEYE]:{id:$n.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[$n.THIN_PRISM_FISHEYE]:{id:$n.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[$n.RAD_TAN_THIN_PRISM_FISHEYE]:{id:$n.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[$n.SIMPLE_DIVISION]:{id:$n.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[$n.DIVISION]:{id:$n.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[$n.SIMPLE_FISHEYE]:{id:$n.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[$n.FISHEYE]:{id:$n.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[$n.EUCM]:{id:$n.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[$n.EQUIRECTANGULAR]:{id:$n.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values($r).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze($r);new Map(Object.values($r).map(n=>[n.colmapName,n.id]));const Zr={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Qr(n,e,i,l,t,r,s=0,f=0,a=0,c=0,o=Zr){const u=n*n+e*e,p=u*u,m=p*u,g=f!==0||a!==0||c!==0,d=1+i*u+l*p+s*m,b=g?1+f*u+a*p+c*m:1;if(!Number.isFinite(b)||Math.abs(b)<1e-12)return o.x=NaN,o.y=NaN,o.j11=NaN,o.j12=NaN,o.j22=NaN,o.det=NaN,o.valid=!1,!1;const h=g?d/b:d,E=i+2*l*u+3*s*p,w=g?(E*b-d*(f+2*a*u+3*c*p))/(b*b):E,y=2*n*e,A=2*t*e,k=2*r*n;return o.x=n*h+t*y+r*(u+2*n*n),o.y=e*h+t*(u+2*e*e)+r*y,o.j11=h+2*n*n*w+A+6*r*n,o.j12=y*w+2*t*n+r*e*2,o.j22=h+2*e*e*w+6*t*e+k,o.det=o.j11*o.j22-o.j12*o.j12,o.valid=Number.isFinite(o.x)&&Number.isFinite(o.y)&&o.det>0&&o.j11>0&&o.j22>0,o.valid}function vo(n,e,i,l,t,r,s=0,f=0,a=0,c=0,o=Zr,u=20,p=1e-20,m=Do){if(i===0&&l===0&&t===0&&r===0&&s===0&&f===0&&a===0&&c===0)return o.x=n,o.y=e,o.valid=!0,!0;let g=n,d=e,b=!1;const h=Zr;for(let A=0;A<u;A++){const k=g*g+d*d,P=k*k,M=P*k,N=f!==0||a!==0||c!==0,L=1+i*k+l*P+s*M,I=N?1+f*k+a*P+c*M:1;if(!Number.isFinite(I)||Math.abs(I)<1e-12){b=!0;break}const F=N?L/I:L,C=i+2*l*k+3*s*P,_=N?(C*I-L*(f+2*a*k+3*c*P))/(I*I):C,D=2*g*d,z=g*F+t*D+r*(k+2*g*g)-n,v=d*F+t*(k+2*d*d)+r*D-e,S=F+2*g*g*_+2*t*d+6*r*g,j=D*_+2*t*g+2*r*d,x=F+2*d*d*_+6*t*d+2*r*g,O=S*x-j*j;if(!Number.isFinite(O)||Math.abs(O)<1e-15)break;const R=(x*z-j*v)/O,H=(S*v-j*z)/O;if(g-=R,d-=H,R*R+H*H<p)break}if(b||!Number.isFinite(g)||!Number.isFinite(d))return o.x=n,o.y=e,o.valid=!1,!1;const E=Qr(g,d,i,l,t,r,s,f,a,c,h),w=Math.hypot(h.x-n,h.y-e),y=E&&w<=m;return y?(o.x=g,o.y=d,o.valid=!0):(o.x=n,o.y=e,o.valid=!1),y}const Do=.001,tt={numRounds:5,numInnerIterations:5,minObservationChange:.001,baMaxIterations:100,baFunctionTolerance:1e-4,maxAngleErrorDeg:2,maxReprojectionErrorPx:4,minTriangulationAngleDeg:1.5,refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,registerUnposed:!0},Yn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},Ln=12,Ee=1e-9;function no(n){return n?{numRounds:n.numRounds??tt.numRounds,numInnerIterations:n.numInnerIterations??tt.numInnerIterations,minObservationChange:n.minObservationChange??tt.minObservationChange,baMaxIterations:n.baMaxIterations??tt.baMaxIterations,baFunctionTolerance:n.baFunctionTolerance??tt.baFunctionTolerance,maxAngleErrorDeg:n.maxAngleErrorDeg??tt.maxAngleErrorDeg,maxReprojectionErrorPx:n.maxReprojectionErrorPx??tt.maxReprojectionErrorPx,minTriangulationAngleDeg:n.minTriangulationAngleDeg??tt.minTriangulationAngleDeg,refineFocalLength:n.refineFocalLength??tt.refineFocalLength,refinePrincipalPoint:n.refinePrincipalPoint??tt.refinePrincipalPoint,refineExtraParams:n.refineExtraParams??tt.refineExtraParams,registerUnposed:n.registerUnposed??tt.registerUnposed}:{...tt}}function zo(n,e){const i=no(e);return{...n,rays:new Float64Array(n.numKeypoints*3),raysDirty:!0,maxAngleErrorRad:i.maxAngleErrorDeg*Math.PI/180,minTriangulationAngleRad:i.minTriangulationAngleDeg*Math.PI/180,maxReprojectionErrorPx:i.maxReprojectionErrorPx}}const xo=[{kind:Yn.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:Yn.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:Yn.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:Yn.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:Yn.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:Yn.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],be={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function eo(n,e,i){const l=e*Ln;if(i===Yn.PINHOLE||i===Yn.OPENCV||i===Yn.FULL_OPENCV)return[n[l],n[l+1],n[l+2],n[l+3]];const t=n[l];return[t,t,n[l+1],n[l+2]]}function Lr(n,e,i,l){const t=xo[n],r=[];if(e)for(let s=0;s<t.numFocal;s++)r.push(s);if(i&&r.push(t.numFocal,t.numFocal+1),l)for(let s=0;s<t.numExtra;s++)r.push(t.numFocal+2+s);return r}function Lt(n,e,i,l,t,r,s,f){if(!(r>Ee))return!1;const a=1/r,c=l*a,o=t*a,u=e*Ln;let p=c,m=o,g,d,b,h;if(i===Yn.SIMPLE_PINHOLE){if(g=n[u],!(g>0))return!1;d=g,b=n[u+1],h=n[u+2]}else if(i===Yn.PINHOLE){if(g=n[u],d=n[u+1],!(g>0)||!(d>0))return!1;b=n[u+2],h=n[u+3]}else if(i===Yn.SIMPLE_RADIAL){if(g=n[u],!(g>0))return!1;d=g,b=n[u+1],h=n[u+2];const y=n[u+3],A=c*c+o*o,k=1+y*A;p=c*k,m=o*k;const P=k+2*c*c*y,M=2*c*o*y,N=k+2*o*o*y,L=P*N-M*M;if(!Number.isFinite(p)||!Number.isFinite(m)||!(L>0)||!(P>0)||!(N>0))return!1}else if(i===Yn.RADIAL){if(g=n[u],!(g>0))return!1;d=g,b=n[u+1],h=n[u+2];const y=n[u+3],A=n[u+4],k=c*c+o*o,P=k*k,M=1+y*k+A*P,N=y+2*A*k;p=c*M,m=o*M;const L=M+2*c*c*N,I=2*c*o*N,F=M+2*o*o*N,C=L*F-I*I;if(!Number.isFinite(p)||!Number.isFinite(m)||!(C>0)||!(L>0)||!(F>0))return!1}else{let y=0,A=0,k=0,P=0,M=0,N=0,L=0,I=0;if(i===Yn.OPENCV){if(g=n[u],d=n[u+1],!(g>0)||!(d>0))return!1;b=n[u+2],h=n[u+3],y=n[u+4],A=n[u+5],k=n[u+6],P=n[u+7]}else{if(g=n[u],d=n[u+1],!(g>0)||!(d>0))return!1;b=n[u+2],h=n[u+3],y=n[u+4],A=n[u+5],k=n[u+6],P=n[u+7],M=n[u+8],N=n[u+9],L=n[u+10],I=n[u+11]}if(!Qr(c,o,y,A,k,P,M,N,L,I,be)||!be.valid)return!1;p=be.x,m=be.y}const E=g*p+b,w=d*m+h;return!Number.isFinite(E)||!Number.isFinite(w)?!1:(s[f]=E,s[f+1]=w,!0)}function wo(n,e,i,l,t,r,s,f,a){if(!(r>Ee))return!1;const c=1/r,o=l*c,u=t*c,p=e*Ln,m=Ln;let g=o,d=u,b=1,h=0,E=0,w=1,y,A,k,P;if(i===Yn.SIMPLE_PINHOLE){if(y=n[p],!(y>0))return!1;A=y,k=n[p+1],P=n[p+2],a[0]=g,a[1]=1,a[2]=0,a[m]=d,a[m+1]=0,a[m+2]=1}else if(i===Yn.PINHOLE){if(y=n[p],A=n[p+1],!(y>0)||!(A>0))return!1;k=n[p+2],P=n[p+3],a[0]=g,a[1]=0,a[2]=1,a[3]=0,a[m]=0,a[m+1]=d,a[m+2]=0,a[m+3]=1}else if(i===Yn.SIMPLE_RADIAL){if(y=n[p],!(y>0))return!1;A=y,k=n[p+1],P=n[p+2];const _=n[p+3],D=o*o+u*u,z=1+_*D;g=o*z,d=u*z,b=z+2*o*o*_,h=2*o*u*_,E=h,w=z+2*u*u*_;const v=b*w-h*h;if(!Number.isFinite(g)||!Number.isFinite(d)||!(v>0)||!(b>0)||!(w>0))return!1;a[0]=g,a[1]=1,a[2]=0,a[3]=y*o*D,a[m]=d,a[m+1]=0,a[m+2]=1,a[m+3]=A*u*D}else if(i===Yn.RADIAL){if(y=n[p],!(y>0))return!1;A=y,k=n[p+1],P=n[p+2];const _=n[p+3],D=n[p+4],z=o*o+u*u,v=z*z,S=1+_*z+D*v,j=_+2*D*z;g=o*S,d=u*S,b=S+2*o*o*j,h=2*o*u*j,E=h,w=S+2*u*u*j;const x=b*w-h*h;if(!Number.isFinite(g)||!Number.isFinite(d)||!(x>0)||!(b>0)||!(w>0))return!1;a[0]=g,a[1]=1,a[2]=0,a[3]=y*o*z,a[4]=y*o*v,a[m]=d,a[m+1]=0,a[m+2]=1,a[m+3]=A*u*z,a[m+4]=A*u*v}else{a.fill(0);let _=0,D=0,z=0,v=0,S=0,j=0,x=0,O=0;if(i===Yn.OPENCV){if(y=n[p],A=n[p+1],!(y>0)||!(A>0))return!1;k=n[p+2],P=n[p+3],_=n[p+4],D=n[p+5],z=n[p+6],v=n[p+7]}else{if(y=n[p],A=n[p+1],!(y>0)||!(A>0))return!1;k=n[p+2],P=n[p+3],_=n[p+4],D=n[p+5],z=n[p+6],v=n[p+7],S=n[p+8],j=n[p+9],x=n[p+10],O=n[p+11]}if(!Qr(o,u,_,D,z,v,S,j,x,O,be)||!be.valid)return!1;g=be.x,d=be.y,b=be.j11,h=be.j12,E=be.j12,w=be.j22;const R=o*o+u*u,H=R*R;if(i===Yn.OPENCV){const U=2*o*u;a[0]=g,a[2]=1,a[4]=y*o*R,a[5]=y*o*H,a[6]=y*U,a[7]=y*(R+2*o*o),a[m+1]=d,a[m+3]=1,a[m+4]=A*u*R,a[m+5]=A*u*H,a[m+6]=A*(R+2*u*u),a[m+7]=A*U}else{const U=H*R,K=1+_*R+D*H+S*U,B=1/(1+j*R+x*H+O*U),V=K*B*B,$=2*o*u;a[0]=g,a[2]=1,a[4]=y*o*R*B,a[5]=y*o*H*B,a[6]=y*$,a[7]=y*(R+2*o*o),a[8]=y*o*U*B,a[9]=-y*o*R*V,a[10]=-y*o*H*V,a[11]=-y*o*U*V,a[m+1]=d,a[m+3]=1,a[m+4]=A*u*R*B,a[m+5]=A*u*H*B,a[m+6]=A*(R+2*u*u),a[m+7]=A*$,a[m+8]=A*u*U*B,a[m+9]=-A*u*R*V,a[m+10]=-A*u*H*V,a[m+11]=-A*u*U*V}}const M=y*g+k,N=A*d+P;if(!Number.isFinite(M)||!Number.isFinite(N))return!1;s[0]=M,s[1]=N;const L=y*b,I=y*h,F=A*E,C=A*w;return f[0]=L*c,f[1]=I*c,f[2]=-(L*o+I*u)*c,f[3]=F*c,f[4]=C*c,f[5]=-(F*o+C*u)*c,!0}function Go(n,e,i,l,t,r,s){if(i===Yn.SIMPLE_PINHOLE||i===Yn.PINHOLE)return r[s]=l,r[s+1]=t,!0;const f=e*Ln;let a=0,c=0,o=0,u=0,p=0,m=0,g=0,d=0;return i===Yn.SIMPLE_RADIAL?a=n[f+3]:i===Yn.RADIAL?(a=n[f+3],c=n[f+4]):i===Yn.OPENCV?(a=n[f+4],c=n[f+5],o=n[f+6],u=n[f+7]):i===Yn.FULL_OPENCV&&(a=n[f+4],c=n[f+5],o=n[f+6],u=n[f+7],p=n[f+8],m=n[f+9],g=n[f+10],d=n[f+11]),vo(l,t,a,c,o,u,p,m,g,d,be,20,1e-20,.001)&&be.x*be.x+be.y*be.y<=100?(r[s]=be.x,r[s+1]=be.y,!0):(r[s]=l,r[s+1]=t,!1)}function Po(n,e){const{imageOffset:i,imageCamera:l,cameraModel:t,cameraParams:r,corrPtr:s,xy:f,rays:a}=n,c=i[e],o=i[e+1];if(c===o)return;const u=l[e],p=t[u],m=u*Ln;let g,d,b,h,E=0,w=0,y=0,A=0,k=0,P=0,M=0,N=0;p===Yn.SIMPLE_PINHOLE?(g=r[m],d=g,b=r[m+1],h=r[m+2]):p===Yn.PINHOLE?(g=r[m],d=r[m+1],b=r[m+2],h=r[m+3]):p===Yn.SIMPLE_RADIAL?(g=r[m],d=g,b=r[m+1],h=r[m+2],E=r[m+3]):p===Yn.RADIAL?(g=r[m],d=g,b=r[m+1],h=r[m+2],E=r[m+3],w=r[m+4]):p===Yn.OPENCV?(g=r[m],d=r[m+1],b=r[m+2],h=r[m+3],E=r[m+4],w=r[m+5],y=r[m+6],A=r[m+7]):(g=r[m],d=r[m+1],b=r[m+2],h=r[m+3],E=r[m+4],w=r[m+5],y=r[m+6],A=r[m+7],k=r[m+8],P=r[m+9],M=r[m+10],N=r[m+11]);const L=g>1e-9?1/g:0,I=d>1e-9?1/d:0,F=E!==0||w!==0||y!==0||A!==0||k!==0||P!==0||M!==0||N!==0;for(let C=c;C<o;C++){if(s[C]===s[C+1])continue;const _=C*3,D=(f[C*2]-b)*L,z=(f[C*2+1]-h)*I;let v=D,S=z;if(F)if(vo(D,z,E,w,y,A,k,P,M,N,be,20,1e-20,.001)&&be.x*be.x+be.y*be.y<=100)v=be.x,S=be.y;else{a[_]=0,a[_+1]=0,a[_+2]=0;continue}const j=1/Math.sqrt(v*v+S*S+1);a[_]=v*j,a[_+1]=S*j,a[_+2]=j}}function So(n){if(!n.raysDirty)return;const{numImages:e,registered:i}=n;for(let l=0;l<e;l++)i[l]&&Po(n,l);n.raysDirty=!1}function Vt(n,e,i,l,t,r=.1,s=10,f=1){const a=e*Ln,c=xo[i];for(let d=0;d<c.numParams;d++)if(!Number.isFinite(n[a+d]))return!0;const o=Math.max(1,l,t),[u,p,m,g]=eo(n,e,i);if(u<r*o||u>s*o||p<r*o||p>s*o||l>0&&(m<-l*.5||m>l*1.5)||t>0&&(g<-t*.5||g>t*1.5))return!0;for(let d=0;d<c.numExtra;d++)if(Math.abs(n[a+c.numFocal+2+d])>f)return!0;return!1}const zr=new Float64Array(2);function pr(n,e,i,l,t){const r=n.imageOf[e],s=r*9,f=r*3,a=n.rotation,c=n.translation,o=a[s]*i+a[s+1]*l+a[s+2]*t+c[f],u=a[s+3]*i+a[s+4]*l+a[s+5]*t+c[f+1],p=a[s+6]*i+a[s+7]*l+a[s+8]*t+c[f+2];if(!(p>Ee))return 1/0;const m=n.imageCamera[r];if(!Lt(n.cameraParams,m,n.cameraModel[m],o,u,p,zr,0))return 1/0;const d=zr[0]-n.xy[e*2],b=zr[1]-n.xy[e*2+1];return d*d+b*b}function Qt(n,e,i,l,t){const r=n.imageOf[e],s=r*9,f=r*3,a=n.rotation,c=n.translation,o=a[s]*i+a[s+1]*l+a[s+2]*t+c[f],u=a[s+3]*i+a[s+4]*l+a[s+5]*t+c[f+1],p=a[s+6]*i+a[s+7]*l+a[s+8]*t+c[f+2];if(!(p>Ee))return Math.PI;const m=Math.hypot(o,u,p);if(!(m>1e-18))return Math.PI;const g=e*3,d=n.rays[g],b=n.rays[g+1],h=n.rays[g+2];if(d*d+b*b+h*h<=1e-12)return Math.PI;const E=(d*o+b*u+h*p)/m,w=E>1?1:E<-1?-1:E;return Math.acos(w)}function to(n,e,i,l,t,r,s){const f=n*n+e*e+i*i;let a,c;if(f<1e-12)a=1-f/6,c=.5-f/24;else{const S=Math.sqrt(f);a=Math.sin(S)/S,c=(1-Math.cos(S))/f}const o=n*n,u=e*e,p=i*i,m=n*e,g=n*i,d=e*i,b=1-c*(u+p),h=c*m-a*i,E=c*g+a*e,w=c*m+a*i,y=1-c*(o+p),A=c*d-a*n,k=c*g-a*e,P=c*d+a*n,M=1-c*(o+u),N=l[t],L=l[t+1],I=l[t+2],F=l[t+3],C=l[t+4],_=l[t+5],D=l[t+6],z=l[t+7],v=l[t+8];r[s]=b*N+h*F+E*D,r[s+1]=b*L+h*C+E*z,r[s+2]=b*I+h*_+E*v,r[s+3]=w*N+y*F+A*D,r[s+4]=w*L+y*C+A*z,r[s+5]=w*I+y*_+A*v,r[s+6]=k*N+P*F+M*D,r[s+7]=k*L+P*C+M*z,r[s+8]=k*I+P*_+M*v}function Io(n,e,i,l,t,r,s,f){if(!(n>0)||!(l>0)||!(r>0)||!Number.isFinite(n)||!Number.isFinite(l)||!Number.isFinite(r)||!Number.isFinite(e)||!Number.isFinite(i)||!Number.isFinite(t))return!1;const a=1/Math.sqrt(n),c=1/Math.sqrt(l),o=1/Math.sqrt(r),u=e*a*c,p=i*a*o,m=t*c*o,g=1-m*m,d=-(u-m*p),b=u*m-p,h=1-p*p,E=-(m-u*p),w=1-u*u,y=g+u*d+p*b;if(!Number.isFinite(y)||!(y>1e-12)||!(g>0)||!(h>0)||!(w>0))return!1;const A=1/y,k=g*A*a*a,P=d*A*a*c,M=b*A*a*o,N=h*A*c*c,L=E*A*c*o,I=w*A*o*o;return!Number.isFinite(k)||!Number.isFinite(P)||!Number.isFinite(M)||!Number.isFinite(N)||!Number.isFinite(L)||!Number.isFinite(I)?!1:(s[f]=k,s[f+1]=P,s[f+2]=M,s[f+3]=P,s[f+4]=N,s[f+5]=L,s[f+6]=M,s[f+7]=L,s[f+8]=I,!0)}function ho(n,e,i,l,t){if(l===0)return!0;const r=t&&t.length>=l?t:new Float64Array(l);for(let s=0;s<l;s++){const f=s*l;for(let a=0;a<=s;a++){const c=a*l;let o=n[f+a],u=0;for(;u+3<a;u+=4)o-=n[f+u]*n[c+u]+n[f+u+1]*n[c+u+1]+n[f+u+2]*n[c+u+2]+n[f+u+3]*n[c+u+3];for(;u<a;u++)o-=n[f+u]*n[c+u];if(s===a){if(!(o>0)||!Number.isFinite(o))return!1;const p=Math.sqrt(o);n[f+s]=p,r[s]=1/p}else n[f+a]=o*r[a]}}for(let s=0;s<l;s++){const f=s*l;let a=e[s],c=0;for(;c+3<s;c+=4)a-=n[f+c]*i[c]+n[f+c+1]*i[c+1]+n[f+c+2]*i[c+2]+n[f+c+3]*i[c+3];for(;c<s;c++)a-=n[f+c]*i[c];i[s]=a*r[s]}for(let s=l-1;s>=0;s--){const f=i[s]*r[s];if(!Number.isFinite(f))return!1;i[s]=f;const a=s*l;for(let c=0;c<s;c++)i[c]-=n[a+c]*f}return!0}function mr(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}const Vo=new Float64Array(9);function Yo(n){const e=Vo;for(let m=0;m<8;m++){const g=n[0],d=n[1],b=n[2],h=n[3],E=n[4],w=n[5],y=n[6],A=n[7],k=n[8],P=E*k-w*A,M=-(h*k-w*y),N=h*A-E*y,L=g*P+d*M+b*N;if(Math.abs(L)<1e-18||!Number.isFinite(L))return!1;const I=1/L;e[0]=P*I,e[1]=M*I,e[2]=N*I,e[3]=-(d*k-b*A)*I,e[4]=(g*k-b*y)*I,e[5]=-(g*A-d*y)*I,e[6]=(d*w-b*E)*I,e[7]=-(g*w-b*h)*I,e[8]=(g*E-d*h)*I;for(let F=0;F<9;F++)n[F]=.5*(n[F]+e[F])}for(let m=0;m<9;m++)if(!Number.isFinite(n[m]))return!1;const i=n[0],l=n[1],t=n[2],r=n[3],s=n[4],f=n[5],a=n[6],c=n[7],o=n[8],u=i*(s*o-f*c)-l*(r*o-f*a)+t*(r*c-s*a);if(!Number.isFinite(u)||!(u>.99))return!1;let p=0;for(let m=0;m<3;m++)for(let g=0;g<3;g++){const d=n[m]*n[g]+n[3+m]*n[3+g]+n[6+m]*n[6+g],b=m===g?d-1:d;p+=b*b}return Number.isFinite(p)&&p<1e-12}function Xo(n,e,i,l,t){const r=e*e,s=i&&i.length>=r?i:new Float64Array(r);s.set(n.subarray(0,r));const f=l&&l.length>=r?l:new Float64Array(r);f.fill(0,0,r);for(let u=0;u<e;u++)f[u*e+u]=1;for(let u=0;u<25;u++){let p=0,m=0;for(let g=0;g<e;g++){m+=s[g*e+g]*s[g*e+g];for(let d=g+1;d<e;d++){const b=s[g*e+d];p+=b*b}}if(p<=1e-24*(m+p)||p===0)break;for(let g=0;g<e-1;g++)for(let d=g+1;d<e;d++){const b=s[g*e+d];if(Math.abs(b)<=1e-24)continue;const h=s[g*e+g],E=s[d*e+d],w=(E-h)/(2*b),y=w===0?1:(w>0?1:-1)/(Math.abs(w)+Math.sqrt(w*w+1)),A=1/Math.sqrt(y*y+1),k=y*A;s[g*e+g]=h-y*b,s[d*e+d]=E+y*b,s[g*e+d]=0,s[d*e+g]=0;for(let P=0;P<e;P++){if(P===g||P===d)continue;const M=s[P*e+g],N=s[P*e+d],L=A*M-k*N,I=k*M+A*N;s[P*e+g]=L,s[g*e+P]=L,s[P*e+d]=I,s[d*e+P]=I}for(let P=0;P<e;P++){const M=f[P*e+g],N=f[P*e+d];f[P*e+g]=A*M-k*N,f[P*e+d]=k*M+A*N}}}let a=0,c=s[0];for(let u=1;u<e;u++){const p=s[u*e+u];p<c&&(c=p,a=u)}const o=t&&t.length>=e?t:new Float64Array(e);for(let u=0;u<e;u++)o[u]=f[u*e+a];return o}let Er=null,ao=!1;async function qo(){if(Er)return!0;if(ao)return!1;ao=!0;try{const n=await import("./reconstruction-WwwdHlth.js");return typeof n.default=="function"&&await n.default(),Er=n,!0}catch{return!1}}function co(n,e,i,l,t,r,s,f=100){const a=n.imageCamera[e],c=n.cameraModel[a],o=Lr(c,r,!1,s),u=6+o.length,p=n.rotation.slice(e*9,e*9+9),m=n.translation.slice(e*3,e*3+3),g=n.cameraParams.slice(a*Ln,(a+1)*Ln),d=new Float64Array(9),b=new Float64Array(3),h=new Float64Array(Ln),E=new Float64Array(Ln),w=new Float64Array(2),y=new Float64Array(6),A=new Float64Array(2*Ln),k=new Float64Array(u),P=new Float64Array(u),M=new Float64Array(u*u),N=new Float64Array(u*u),L=new Float64Array(u),I=new Float64Array(u),F=new Float64Array(u),C=new Uint8Array(t),_=(v,S,j,x)=>{let O=0,R=0,H=0;x&&(M.fill(0),L.fill(0),C.fill(0));for(let U=0;U<t;U++){const K=i[U*3],Y=i[U*3+1],B=i[U*3+2],V=v[0]*K+v[1]*Y+v[2]*B,$=v[3]*K+v[4]*Y+v[5]*B,Q=v[6]*K+v[7]*Y+v[8]*B,hn=V+S[0],Fn=$+S[1],sn=Q+S[2];if(!x&&!C[U])continue;if(!(sn>Ee)){if(!x)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(x?wo(j,0,c,hn,Fn,sn,w,y,A):Lt(j,0,c,hn,Fn,sn,w,0))){if(!x)return{cost:1/0,meanErr:1/0,valid:0};continue}x&&(C[U]=1);const Hn=w[0]-l[U*2],fe=w[1]-l[U*2+1],le=Hn*Hn+fe*fe;if(O+=Math.log1p(le),R+=Math.sqrt(le),H+=1,!x)continue;const Un=1/Math.sqrt(1+le),he=Hn*Un,me=fe*Un,ee=y[0],Se=y[1],In=y[2],X=y[3],W=y[4],Tn=y[5];k[0]=(-Se*Q+In*$)*Un,k[1]=(ee*Q-In*V)*Un,k[2]=(-ee*$+Se*V)*Un,k[3]=ee*Un,k[4]=Se*Un,k[5]=In*Un,P[0]=(-W*Q+Tn*$)*Un,P[1]=(X*Q-Tn*V)*Un,P[2]=(-X*$+W*V)*Un,P[3]=X*Un,P[4]=W*Un,P[5]=Tn*Un;for(let Vn=0;Vn<o.length;Vn++){const ie=o[Vn];k[6+Vn]=A[ie]*Un,P[6+Vn]=A[Ln+ie]*Un}for(let Vn=0;Vn<u;Vn++){L[Vn]+=k[Vn]*he+P[Vn]*me;for(let ie=Vn;ie<u;ie++){const Qn=k[Vn]*k[ie]+P[Vn]*P[ie];M[Vn*u+ie]+=Qn,Vn!==ie&&(M[ie*u+Vn]+=Qn)}}}return{cost:O,meanErr:H>0?R/H:1/0,valid:H}};let D=1e-4,z=_(p,m,g,!0);if(z.valid<4)return{ok:!1,meanErrPx:1/0};for(let v=0;v<f;v++){N.set(M);for(let j=0;j<u;j++){const x=Math.max(M[j*u+j],1e-12);N[j*u+j]+=D*x,I[j]=-L[j]}if(!ho(N,I,F,u)){if(D*=10,D>1e8)break;continue}to(F[0],F[1],F[2],p,0,d,0),b[0]=m[0]+F[3],b[1]=m[1]+F[4],b[2]=m[2]+F[5],h.set(g);for(let j=0;j<o.length;j++)h[o[j]]+=F[6+j];const S=_(d,b,h,!1);if(S.valid>=4&&S.valid>=z.valid&&S.cost<z.cost){const j=z.cost-S.cost<=1e-10*Math.max(1e-12,z.cost);if(p.set(d),m.set(b),g.set(h),j||v+1>=f){z=S;break}z=_(p,m,g,!0),D=Math.max(D/10,1e-12)}else if(D*=10,D>1e8)break}for(let v=0;v<9;v++)if(!Number.isFinite(p[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<3;v++)if(!Number.isFinite(m[v]))return{ok:!1,meanErrPx:1/0};for(let v=0;v<Ln;v++)if(!Number.isFinite(g[v]))return{ok:!1,meanErrPx:1/0};return E.set(g),n.rotation.set(p,e*9),n.translation.set(m,e*3),o.length>0&&(n.cameraParams.set(E,a*Ln),n.raysDirty=!0),{ok:!0,meanErrPx:z.meanErr}}function Wo(n,e,i,l,t,r,s=12,f=500,a=0){if(i<6)return null;const[c,o,u,p]=eo(l,t,r),m=c>1e-9?1/c:1,g=o>1e-9?1/o:1,d=s*s,b=new Float64Array(2),h=new Uint8Array(i),E=(B,V)=>{let $=0;for(let Q=0;Q<i;Q++){const hn=n[Q*3],Fn=n[Q*3+1],sn=n[Q*3+2],pn=B[0]*hn+B[1]*Fn+B[2]*sn+V[0],Hn=B[3]*hn+B[4]*Fn+B[5]*sn+V[1],fe=B[6]*hn+B[7]*Fn+B[8]*sn+V[2];if(!(fe>Ee)){h[Q]=0;continue}if(!Lt(l,t,r,pn,Hn,fe,b,0)){h[Q]=0;continue}const le=b[0]-e[Q*2],Un=b[1]-e[Q*2+1];le*le+Un*Un<=d?(h[Q]=1,$+=1):h[Q]=0}return $},w=new Float64Array(2),y=[],A=new Int32Array(i).fill(-1),k=new Float64Array(i*2);for(let B=0;B<i;B++){const V=(e[B*2]-u)*m,$=(e[B*2+1]-p)*g;if(Go(l,t,r,V,$,w,0)){const Q=y.length;A[B]=Q,y.push(B),k[Q*2]=w[0],k[Q*2+1]=w[1]}}const P=y.length;if(P<6)return null;if(Er?.solve_pnp){let B=0,V=0,$=0;for(let sn=0;sn<P;sn++){const pn=y[sn]*3;B+=n[pn],V+=n[pn+1],$+=n[pn+2]}B/=P,V/=P,$/=P;const Q=new Float32Array(P*3),hn=new Float32Array(P*2);for(let sn=0;sn<P;sn++){const pn=y[sn];Q[sn*3]=n[pn*3]-B,Q[sn*3+1]=n[pn*3+1]-V,Q[sn*3+2]=n[pn*3+2]-$,hn[sn*2]=c*k[sn*2]+u,hn[sn*2+1]=o*k[sn*2+1]+p}const Fn=Er.solve_pnp(Q,hn,c,o,u,p,s,f,a>>>0);if(Fn&&Fn.length>=12+P){const sn=new Float64Array(9);for(let fe=0;fe<9;fe++)sn[fe]=Fn[fe];const pn=new Float64Array([Fn[9]-(sn[0]*B+sn[1]*V+sn[2]*$),Fn[10]-(sn[3]*B+sn[4]*V+sn[5]*$),Fn[11]-(sn[6]*B+sn[7]*V+sn[8]*$)]),Hn=E(sn,pn);if(Hn>=6)return{R:sn,t:pn,inliers:h.slice(),inlierCount:Hn}}}const M=new Float64Array(144),N=new Float64Array(144),L=new Float64Array(144),I=new Float64Array(12),F=new Float64Array(12),C=new Float64Array(9),_=new Float64Array(9),D=new Float64Array(3),z=B=>{const V=B.length;if(V<6)return!1;let $=0,Q=0,hn=0;for(let X=0;X<V;X++){const W=B[X]*3;$+=n[W],Q+=n[W+1],hn+=n[W+2]}$/=V,Q/=V,hn/=V;let Fn=0;for(let X=0;X<V;X++){const W=B[X]*3;Fn+=Math.hypot(n[W]-$,n[W+1]-Q,n[W+2]-hn)}const sn=Fn>1e-12?Math.sqrt(3)*V/Fn:1;M.fill(0);for(let X=0;X<V;X++){const W=B[X],Tn=A[W];if(Tn<0)continue;const Vn=(n[W*3]-$)*sn,ie=(n[W*3+1]-Q)*sn,Qn=(n[W*3+2]-hn)*sn,je=k[Tn*2],ze=k[Tn*2+1];F[0]=Vn,F[1]=ie,F[2]=Qn,F[3]=1,F[4]=0,F[5]=0,F[6]=0,F[7]=0,F[8]=-je*Vn,F[9]=-je*ie,F[10]=-je*Qn,F[11]=-je;for(let Jn=0;Jn<12;Jn++){const Ye=F[Jn];for(let Oe=Jn;Oe<12;Oe++)M[Jn*12+Oe]+=Ye*F[Oe]}F[0]=0,F[1]=0,F[2]=0,F[3]=0,F[4]=Vn,F[5]=ie,F[6]=Qn,F[7]=1,F[8]=-ze*Vn,F[9]=-ze*ie,F[10]=-ze*Qn,F[11]=-ze;for(let Jn=0;Jn<12;Jn++){const Ye=F[Jn];for(let Oe=Jn;Oe<12;Oe++)M[Jn*12+Oe]+=Ye*F[Oe]}}for(let X=0;X<12;X++)for(let W=X+1;W<12;W++)M[W*12+X]=M[X*12+W];const pn=Xo(M,12,N,L,I);if(!pn)return!1;C[0]=pn[0],C[1]=pn[1],C[2]=pn[2],C[3]=pn[4],C[4]=pn[5],C[5]=pn[6],C[6]=pn[8],C[7]=pn[9],C[8]=pn[10];let Hn=pn[3],fe=pn[7],le=pn[11];if(le<0){for(let X=0;X<9;X++)C[X]=-C[X];Hn=-Hn,fe=-fe,le=-le}const Un=Math.hypot(C[0],C[1],C[2],C[3],C[4],C[5],C[6],C[7],C[8])/Math.sqrt(3);if(!(Un>1e-12)||!Number.isFinite(Un))return!1;for(let X=0;X<9;X++)_[X]=C[X]/Un;let he=Hn/Un,me=fe/Un,ee=le/Un;if(_[0]*(_[4]*_[8]-_[5]*_[7])-_[1]*(_[3]*_[8]-_[5]*_[6])+_[2]*(_[3]*_[7]-_[4]*_[6])<0){for(let X=0;X<9;X++)_[X]=-_[X];he=-he,me=-me,ee=-ee}if(!Yo(_))return!1;D[0]=he/sn-(_[0]*$+_[1]*Q+_[2]*hn),D[1]=me/sn-(_[3]*$+_[4]*Q+_[5]*hn),D[2]=ee/sn-(_[6]*$+_[7]*Q+_[8]*hn);let In=0;for(let X=0;X<V;X++){const W=B[X]*3;_[6]*n[W]+_[7]*n[W+1]+_[8]*n[W+2]+D[2]>Ee&&(In+=1)}return!(In<V*.5)},v=new Float64Array(9),S=new Float64Array(3);let j=!1;const x=new Uint8Array(i);let O=0,R=(a^2654435769)>>>0||12345;const H=B=>(R^=R<<13,R^=R>>>17,R^=R<<5,(R>>>0)%B),U=Math.max(0,f),K=[];if(z(y)){const B=E(_,D);B>O&&(O=B,j=!0,v.set(_),S.set(D),x.set(h))}for(let B=0;B<U&&O<i*.9;B++){for(K.length=0;K.length<6;){const $=y[H(P)];K.includes($)||K.push($)}if(!z(K))continue;const V=E(_,D);V>O&&(O=V,j=!0,v.set(_),S.set(D),x.set(h))}if(!j||O<6)return null;const Y=[];for(let B=0;B<i;B++)x[B]&&A[B]>=0&&Y.push(B);if(z(Y)){const B=E(_,D);B>=O&&(O=B,v.set(_),S.set(D),x.set(h))}return{R:v,t:S,inliers:x,inlierCount:O}}const Ho=15,Ko=256,Zo=10,Jo=3,Sr=new Float64Array(3),Ir=new Float64Array(3),lt=new Float64Array(3),vt=new Float64Array(9);let hr=new Uint8Array(32),Ar=new Float64Array(96),lo=new Float64Array(96),Jt=new Int32Array(32),Br=new Int32Array(32),ur=new Float64Array(32),Gr=0;function $o(n,e,i,l,t){const r=i*9,s=i*3,f=e[s],a=e[s+1],c=e[s+2];l[t]=-(n[r]*f+n[r+3]*a+n[r+6]*c),l[t+1]=-(n[r+1]*f+n[r+4]*a+n[r+7]*c),l[t+2]=-(n[r+2]*f+n[r+5]*a+n[r+8]*c)}function Fr(n,e,i,l,t,r,s,f,a,c,o){if(o<=0)return!0;if(o>Math.PI*.5)return!1;const u=s-n,p=f-e,m=a-i,g=s-l,d=f-t,b=a-r,h=u*u+p*p+m*m,E=g*g+d*d+b*b;if(!(h>1e-36)||!(E>1e-36))return!1;const w=u*g+p*d+m*b;return w*w<=c*h*E}function Ao(n,e,i,l,t,r,s,f,a,c,o,u){const p=i*9,m=s*9,g=n[p]*l+n[p+3]*t+n[p+6]*r,d=n[p+1]*l+n[p+4]*t+n[p+7]*r,b=n[p+2]*l+n[p+5]*t+n[p+8]*r,h=n[m]*f+n[m+3]*a+n[m+6]*c,E=n[m+1]*f+n[m+4]*a+n[m+7]*c,w=n[m+2]*f+n[m+5]*a+n[m+8]*c,y=i*3,A=s*3,k=e[y],P=e[y+1],M=e[y+2],N=e[A],L=e[A+1],I=e[A+2],F=k-N,C=P-L,_=M-I,D=g*g+d*d+b*b,z=g*h+d*E+b*w,v=h*h+E*E+w*w,S=D*v-z*z;if(!(S>1e-12)||!Number.isFinite(S))return!1;const j=g*F+d*C+b*_,x=h*F+E*C+w*_,O=1/S,R=(z*x-v*j)*O,H=(D*x-z*j)*O;if(!(R>Ee&&H>Ee)||!Number.isFinite(R)||!Number.isFinite(H))return!1;const U=.5*(k+R*g+N+H*h),K=.5*(P+R*d+L+H*E),Y=.5*(M+R*b+I+H*w);return!Number.isFinite(U)||!Number.isFinite(K)||!Number.isFinite(Y)?!1:(o[u]=U,o[u+1]=K,o[u+2]=Y,!0)}function Qo(n,e,i,l,t,r,s,f,a){const c=s*3;if(Ar.length<c){let C=Ar.length;for(;C<c;)C*=2;Ar=new Float64Array(C),lo=new Float64Array(C)}const o=Ar,u=lo;let p=0,m=0,g=0,d=0;for(let C=0;C<s;C++){if(!r[C])continue;const _=t[C],D=_*3,z=e[D],v=e[D+1],S=e[D+2];if(z*z+v*v+S*S<=1e-12)continue;const j=i[_],x=j*9;let O=n[x]*z+n[x+3]*v+n[x+6]*S,R=n[x+1]*z+n[x+4]*v+n[x+7]*S,H=n[x+2]*z+n[x+5]*v+n[x+8]*S;const U=Math.hypot(O,R,H);if(!(U>1e-12)||!Number.isFinite(U))continue;const K=1/U;O*=K,R*=K,H*=K;const Y=j*3,B=l[Y],V=l[Y+1],$=l[Y+2],Q=p*3;o[Q]=B,o[Q+1]=V,o[Q+2]=$,u[Q]=O,u[Q+1]=R,u[Q+2]=H,m+=B,g+=V,d+=$,p+=1}if(p<2)return!1;const b=1/p;m*=b,g*=b,d*=b;let h=0,E=0,w=0,y=0,A=0,k=0,P=0,M=0,N=0;for(let C=0;C<p;C++){const _=C*3,D=u[_],z=u[_+1],v=u[_+2];h+=1-D*D,E-=D*z,w-=D*v,y+=1-z*z,A-=z*v,k+=1-v*v;const S=o[_]-m,j=o[_+1]-g,x=o[_+2]-d,O=D*S+z*j+v*x;P+=S-D*O,M+=j-z*O,N+=x-v*O}if(!Io(h,E,w,y,A,k,vt,0))return!1;const L=m+(vt[0]*P+vt[1]*M+vt[2]*N),I=g+(vt[3]*P+vt[4]*M+vt[5]*N),F=d+(vt[6]*P+vt[7]*M+vt[8]*N);return!Number.isFinite(L)||!Number.isFinite(I)||!Number.isFinite(F)?!1:(f[a]=L,f[a+1]=I,f[a+2]=F,!0)}function Vr(n,e,i,l,t,r){const s=i*9,f=i*3;return n[s+6]*l+n[s+7]*t+n[s+8]*r+e[f+2]>Ee}function ni(n,e,i,l,t,r,s,f,a){const c=i*9,o=i*3,u=n[c]*s+n[c+1]*f+n[c+2]*a+e[o],p=n[c+3]*s+n[c+4]*f+n[c+5]*a+e[o+1],m=n[c+6]*s+n[c+7]*f+n[c+8]*a+e[o+2];if(!(m>Ee))return Math.PI;const g=Math.hypot(u,p,m);if(!(g>1e-18))return Math.PI;const d=(l*u+t*p+r*m)/g,b=d>1?1:d<-1?-1:d;return Math.acos(b)}function ei(n,e,i,l,t,r,s,f,a,c,o=0){if(s<2)return{ok:!1,x:0,y:0,z:0,inlierCount:0};const u=f>0&&f<Math.PI*.5,p=u?Math.cos(f):0,m=p*p,g=u?1-m:f*f,d=f*f,b=s*(u?g:d)+1,h=a>0&&a<=Math.PI*.5?Math.cos(a):1,E=h*h;let w=!1,y=-1,A=0;const k=(L,I,F,C)=>{let _=0,D=0;C&&C.fill(0,0,s);const z=t.length/3;if(Jt.length<z){let S=Jt.length;for(;S<z;)S*=2;Jt=new Int32Array(S),Br=new Int32Array(S),ur=new Float64Array(S),Gr=0}let v=Gr+1;v===2147483647&&(Jt.fill(0),v=1),Gr=v;for(let S=0;S<s;S++){const j=r[S],x=l[j],O=j*3,R=i[O],H=i[O+1],U=i[O+2];if(R*R+H*H+U*U<=1e-12)continue;let K=-1;if(u){const Y=x*9,B=x*3,V=n[Y]*L+n[Y+1]*I+n[Y+2]*F+e[B],$=n[Y+3]*L+n[Y+4]*I+n[Y+5]*F+e[B+1],Q=n[Y+6]*L+n[Y+7]*I+n[Y+8]*F+e[B+2];if(Q>Ee){const hn=V*V+$*$+Q*Q,Fn=R*V+H*$+U*Q,sn=Fn*Fn;if(hn>1e-36&&Fn>0&&sn>=m*hn){const pn=1-sn/hn;K=pn>0?pn:0}}}else{const Y=ni(n,e,x,R,H,U,L,I,F),B=Y*Y;B<=d&&(K=B)}if(!(K<0)){if(Jt[x]!==v)Jt[x]=v,Br[x]=S,ur[x]=K,_+=1,D+=K,C&&(C[S]=1);else if(K<ur[x]){const Y=Br[x];D+=K-ur[x],Br[x]=S,ur[x]=K,C&&(C[Y]=0,C[S]=1)}}}return _-D/b},P=(L,I,F,C)=>{for(let _=0;_<s;_++){if(!C[_])continue;const D=l[r[_]]*3,z=t[D],v=t[D+1],S=t[D+2];for(let j=_+1;j<s;j++){if(!C[j])continue;const x=l[r[j]]*3;if(Fr(z,v,S,t[x],t[x+1],t[x+2],L,I,F,E,a))return!0}}return!1},M=(L,I)=>{const F=r[L],C=r[I],_=l[F],D=l[C];if(_===D)return;const z=F*3,v=C*3,S=i[z],j=i[z+1],x=i[z+2],O=i[v],R=i[v+1],H=i[v+2];if(S*S+j*j+x*x<=1e-12||O*O+R*R+H*H<=1e-12||!Ao(n,t,_,S,j,x,D,O,R,H,Sr,0))return;const U=Sr[0],K=Sr[1],Y=Sr[2];if(!Vr(n,e,_,U,K,Y)||!Vr(n,e,D,U,K,Y))return;const B=_*3,V=D*3;if(!Fr(t[B],t[B+1],t[B+2],t[V],t[V+1],t[V+2],U,K,Y,E,a))return;const $=k(U,K,Y,null);$>y&&(y=$,lt[0]=U,lt[1]=K,lt[2]=Y,w=!0)};if(s<=Ho)for(let L=1;L<s;L++)for(let I=0;I<L;I++)M(I,L);else{let L=o+s*131>>>0||2654435769;const I=s-1;for(let F=0;F<Ko;F++){L^=L<<13,L^=L>>>17,L^=L<<5;const C=(L>>>0)%s;L^=L<<13,L^=L>>>17,L^=L<<5;let _=(L>>>0)%I;_>=C&&(_+=1),M(C,_)}}if(!w)return c.fill(0,0,s),{ok:!1,x:0,y:0,z:0,inlierCount:0};y=k(lt[0],lt[1],lt[2],c),A=0;for(let L=0;L<s;L++)A+=c[L];hr.length<s&&(hr=new Uint8Array(Math.max(s,hr.length*2)));const N=hr;for(let L=0;L<Zo&&A>2&&Qo(n,i,l,t,r,c,s,Ir,0);L++){const I=Ir[0],F=Ir[1],C=Ir[2];let _=!0;for(let v=0;v<s;v++)if(c[v]&&!Vr(n,e,l[r[v]],I,F,C)){_=!1;break}if(!_)break;const D=k(I,F,C,N);if(D<=y+1e-12||!P(I,F,C,N))break;y=D,lt[0]=I,lt[1]=F,lt[2]=C;let z=0;for(let v=0;v<s;v++){const S=N[v];c[v]=S,z+=S}A=z}return A<2?(c.fill(0,0,s),{ok:!1,x:0,y:0,z:0,inlierCount:0}):{ok:!0,x:lt[0],y:lt[1],z:lt[2],inlierCount:A}}const ti=5*Math.PI/180,ri=.2,oi=5,ii=64;function si(n,e){if(e<=n.alive.length)return;let i=Math.max(64,n.alive.length);for(;i<e;)i*=2;const l=new Float64Array(i*3);l.set(n.xyz.subarray(0,n.pointCount*3)),n.xyz=l;const t=new Uint8Array(i*3);t.set(n.rgb.subarray(0,n.pointCount*3)),n.rgb=t;const r=new Uint8Array(i);r.set(n.hasColor.subarray(0,n.pointCount)),n.hasColor=r;const s=new Uint8Array(i);s.set(n.alive.subarray(0,n.pointCount)),n.alive=s}function Bo(n,e,i,l,t=200,r=200,s=200,f=0){const a=n.pointCount;return si(n,a+1),n.xyz[a*3]=e,n.xyz[a*3+1]=i,n.xyz[a*3+2]=l,n.rgb[a*3]=t,n.rgb[a*3+1]=r,n.rgb[a*3+2]=s,n.hasColor[a]=f,n.alive[a]=1,n.pointCount=a+1,a}function Ke(n){let e=0;for(let l=0;l<n.pointCount;l++)n.alive[l]&&(e+=1);let i=0;for(let l=0;l<n.numKeypoints;l++){const t=n.pointOf[l];t>=0&&n.alive[t]&&(i+=1)}return{numPoints:e,numObservations:i}}function rt(n){const{pointCount:e,alive:i,numKeypoints:l,pointOf:t}=n,r=new Int32Array(e);let s=0;for(let p=0;p<e;p++)i[p]&&(s+=1);for(let p=0;p<l;p++){const m=t[p];m>=0&&i[m]&&(r[m]+=1)}const f=new Int32Array(e+1);for(let p=0;p<e;p++)f[p+1]=f[p]+r[p];const a=f[e],c=new Int32Array(a),o=new Int32Array(a),u=new Int32Array(f.subarray(0,e));for(let p=0;p<l;p++){const m=t[p];if(m>=0&&i[m]){const g=u[m]++;c[g]=p,o[g]=m}}return{numLivePoints:s,obsKp:c,obsPt:o,ptPtr:f}}function ro(n){const e=new Float64Array(n.numImages*3);for(let i=0;i<n.numImages;i++)n.registered[i]&&$o(n.rotation,n.translation,i,e,i*3);return e}function kr(n,e){const i=e*3,l=n[i],t=n[i+1],r=n[i+2];return l*l+t*t+r*r>1e-12}function oo(n){const{pointCount:e,alive:i,numKeypoints:l,pointOf:t,imageOf:r}=n,s=new Int32Array(e);for(let g=0;g<l;g++){const d=t[g];d>=0&&i[d]&&(s[d]+=1)}const f=new Int32Array(e+1);for(let g=0;g<e;g++)f[g+1]=f[g]+s[g];const a=new Int32Array(f[e]),c=new Int32Array(f.subarray(0,e));for(let g=0;g<l;g++){const d=t[g];d>=0&&i[d]&&(a[c[d]++]=r[g])}let o=new Int32Array(Math.max(64,e,i.length));o.fill(-1);let u=new Int32Array(256),p=new Int32Array(256),m=0;return{has(g,d){if(g<e){const b=f[g],h=f[g+1];for(let E=b;E<h;E++)if(a[E]===d)return!0}if(g<o.length){let b=o[g];for(;b!==-1;){if(p[b]===d)return!0;b=u[b]}}return!1},add(g,d){if(g>=o.length){const h=Math.max(g+1,o.length*2),E=new Int32Array(h);E.fill(-1),E.set(o),o=E}if(m>=p.length){const h=p.length*2,E=new Int32Array(h);E.set(u),u=E;const w=new Int32Array(h);w.set(p),p=w}const b=m++;p[b]=d,u[b]=o[g],o[g]=b}}}function ai(n,e){let i=new Uint8Array(Math.max(64,n.pointCount,n.alive.length));const{imageOffset:l,pointOf:t,alive:r}=n,s=l[e],f=l[e+1];for(let a=s;a<f;a++){const c=t[a];if(c>=0&&r[c]){if(c>=i.length){const o=new Uint8Array(Math.max(c+1,i.length*2));o.set(i),i=o}i[c]=1}}return{has(a,c){return c===e&&a<i.length&&i[a]===1},add(a,c){if(c===e){if(a>=i.length){const o=new Uint8Array(Math.max(a+1,i.length*2));o.set(i),i=o}i[a]=1}}}}function fo(n,e,i,l,t,r,s){l!==void 0&&(t[l]=1);const{corrPtr:f,corrTarget:a,imageOf:c,registered:o,pointOf:u,rays:p}=n;for(let m=0;m<i;m++){const g=e[m];if(t[g])continue;const d=f[g],b=f[g+1];let h=!1;for(let E=d;E<b;E++){const w=a[E];if(r[w]!==s&&o[c[w]]&&!(u[w]>=0)&&kr(p,w)){h=!0;break}}h||(t[g]=1)}}function ci(n,e,i,l,t,r,s,f,a,c,o=0){let u=0,p=i,m=l;const g=new Uint8Array(Math.max(2,l));let d=0;for(;m>=2;){const b=ei(n.rotation,n.translation,n.rays,n.imageOf,e,p,m,n.maxAngleErrorRad,n.minTriangulationAngleRad,g,t+d*97);if(!b.ok){if(f&&d===0)if(c&&o>0)fo(n,p,m,s,f,c,o);else{for(let P=0;P<m;P++)f[p[P]]=1;s!==void 0&&(f[s]=1)}break}let h=r.curStamp+1;h===2147483647&&(r.stamp.fill(0),h=1),r.curStamp=h;let E=0;for(let P=0;P<m;P++){if(!g[P])continue;const M=p[P],N=n.imageOf[M];if(r.stamp[N]!==h)r.stamp[N]=h,r.slot[N]=P,r.err[N]=-1,E+=1;else{const L=r.slot[N];let I=r.err[N];I<0&&(I=Qt(n,p[L],b.x,b.y,b.z),r.err[N]=I);const F=Qt(n,M,b.x,b.y,b.z);F<I?(g[L]=0,r.slot[N]=P,r.err[N]=F):g[P]=0}}if(E<2){if(f&&d===0)if(c&&o>0)fo(n,p,m,s,f,c,o);else{for(let P=0;P<m;P++)f[p[P]]=1;s!==void 0&&(f[s]=1)}break}const w=Bo(n,b.x,b.y,b.z);let y=0;for(let P=0;P<m;P++)if(g[P]){const M=p[P];n.pointOf[M]=w,a&&a.add(w,n.imageOf[M]),u+=1}else y+=1;if(y<Jo)break;const A=new Int32Array(y);let k=0;for(let P=0;P<m;P++)g[P]||(A[k++]=p[P]);p=A,m=y,d+=1}return u}function io(n,e){So(n);const i=ro(n),{registered:l,corrPtr:t,corrTarget:r,imageOf:s,pointOf:f,imageOffset:a,numImages:c,rays:o}=n;let u=-1;if(e){let w=0;for(let y=0;y<c;y++)if(e[y]&&(w+=1,u=y,w>1)){u=-1;break}if(w===0)return 0}const p=u>=0?ai(n,u):oo(n),m={stamp:new Int32Array(c),slot:new Int32Array(c),err:new Float64Array(c),curStamp:0};let g=0,d=new Int32Array(32);const b=new Uint8Array(n.numKeypoints),h=new Int32Array(n.numKeypoints);let E=0;for(let w=0;w<c;w++){if(!l[w]||e&&!e[w])continue;const y=a[w],A=a[w+1];for(let k=y;k<A;k++){const P=t[k],M=t[k+1];if(P===M||!kr(o,k))continue;if(f[k]<0){let F=-1,C=n.maxAngleErrorRad;for(let _=P;_<M;_++){const D=r[_],z=s[D];if(!l[z])continue;const v=f[D];if(v<0||!n.alive[v]||p.has(v,w))continue;const S=v*3,j=Qt(n,k,n.xyz[S],n.xyz[S+1],n.xyz[S+2]);j<=C&&(C=j,F=v)}F>=0&&(f[k]=F,p.add(F,w),g+=1)}if(b[k])continue;E+=1,E===2147483647&&(h.fill(0),E=1);let N=0;const L=f[k]<0,I=M-P+(L?1:0);d.length<I&&(d=new Int32Array(Math.max(I,d.length*2))),L&&(d[N++]=k,h[k]=E);for(let F=P;F<M;F++){const C=r[F],_=s[C];l[_]&&(f[C]>=0||kr(o,C)&&h[C]!==E&&(h[C]=E,d[N++]=C))}N>=2&&(g+=ci(n,i,d,N,k,m,k,b,p,h,E))}}return g}function Co(n){So(n);const e=ro(n),{pairImages:i,matchPtr:l,matchKpA:t,matchKpB:r,registered:s,pointOf:f,alive:a,imageOf:c,rays:o,rotation:u,translation:p,maxAngleErrorRad:m,minTriangulationAngleRad:g}=n,d=oo(n),b=i.length>>>1,h=new Float64Array(3),E=m>0&&m<Math.PI*.5,w=E?Math.cos(m):0,y=w*w,A=g>0&&g<=Math.PI*.5?Math.cos(g):1,k=A*A;let P=0;for(let M=0;M<b;M++){const N=i[M*2],L=i[M*2+1];if(!s[N]||!s[L])continue;const I=l[M],F=l[M+1],C=F-I;if(C===0)continue;let _=0;for(let K=I;K<F;K++){const Y=f[t[K]];Y>=0&&a[Y]&&Y===f[r[K]]&&(_+=1)}if(_>=ri*C)continue;const D=N*9,z=N*3,v=L*9,S=L*3,j=e[z],x=e[z+1],O=e[z+2],R=e[S],H=e[S+1],U=e[S+2];for(let K=I;K<F;K++){const Y=t[K],B=r[K],V=f[Y]>=0&&a[f[Y]]?f[Y]:-1,$=f[B]>=0&&a[f[B]]?f[B]:-1;if(!(V>=0&&$>=0))if(V>=0||$>=0){const Q=V>=0?V:$,hn=V>=0?B:Y;if(!kr(o,hn))continue;const Fn=c[hn];if(d.has(Q,Fn))continue;const sn=Q*3;Qt(n,hn,n.xyz[sn],n.xyz[sn+1],n.xyz[sn+2])<=ti&&(f[hn]=Q,d.add(Q,Fn),P+=1)}else{const Q=c[Y],hn=c[B];if(Q===hn)continue;const Fn=o[Y*3],sn=o[Y*3+1],pn=o[Y*3+2],Hn=o[B*3],fe=o[B*3+1],le=o[B*3+2];if(Fn*Fn+sn*sn+pn*pn<=1e-12||Hn*Hn+fe*fe+le*le<=1e-12||!Ao(u,e,Q,Fn,sn,pn,hn,Hn,fe,le,h,0))continue;const Un=h[0],he=h[1],me=h[2],ee=Q===N&&hn===L,Se=ee?D:Q*9,In=ee?z:Q*3,X=ee?v:hn*9,W=ee?S:hn*3,Tn=u[Se+6]*Un+u[Se+7]*he+u[Se+8]*me+p[In+2],Vn=u[X+6]*Un+u[X+7]*he+u[X+8]*me+p[W+2];if(!(Tn>Ee&&Vn>Ee)||!Fr(ee?j:e[In],ee?x:e[In+1],ee?O:e[In+2],ee?R:e[W],ee?H:e[W+1],ee?U:e[W+2],Un,he,me,k,g))continue;if(E){const Qn=u[Se]*Un+u[Se+1]*he+u[Se+2]*me+p[In],je=u[Se+3]*Un+u[Se+4]*he+u[Se+5]*me+p[In+1],ze=Qn*Qn+je*je+Tn*Tn,Jn=Fn*Qn+sn*je+pn*Tn;if(!(ze>1e-36&&Jn>0&&Jn*Jn>=y*ze))continue;const Ye=u[X]*Un+u[X+1]*he+u[X+2]*me+p[W],Oe=u[X+3]*Un+u[X+4]*he+u[X+5]*me+p[W+1],Ze=Ye*Ye+Oe*Oe+Vn*Vn,Je=Hn*Ye+fe*Oe+le*Vn;if(!(Ze>1e-36&&Je>0&&Je*Je>=y*Ze))continue}else if(Qt(n,Y,Un,he,me)>m||Qt(n,B,Un,he,me)>m)continue;const ie=Bo(n,Un,he,me);f[Y]=ie,f[B]=ie,d.add(ie,Q),d.add(ie,hn),P+=2}}}return P}function jr(n){const{corrPtr:e,corrTarget:i,imageOf:l,registered:t,pointOf:r,alive:s,xyz:f,numKeypoints:a,numImages:c}=n,o=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,u=oo(n);let p=[],m=[];for(let w=0;w<a;w++){const y=r[w];y>=0&&s[y]&&t[l[w]]&&(p.push(w),m.push(y))}const g=new Int32Array(a),d=new Int32Array(a),b=new Float64Array(a),h=[];let E=0;for(let w=0;w<oi&&p.length>0;w++){const y=w+1;h.length=0;for(let M=0;M<p.length;M++){const N=p[M],L=m[M],I=L*3,F=f[I],C=f[I+1],_=f[I+2],D=e[N],z=e[N+1];for(let v=D;v<z;v++){const S=i[v];if(r[S]>=0)continue;const j=l[S];if(!t[j]||u.has(L,j))continue;const x=pr(n,S,F,C,_);x>o||(g[S]!==y?(g[S]=y,d[S]=L,b[S]=x,h.push(S)):x<b[S]&&(b[S]=x,d[S]=L))}}if(h.length===0)break;const A=new Map;for(let M=0;M<h.length;M++){const N=h[M],L=d[N],I=l[N];if(u.has(L,I))continue;const F=L*c+I,C=A.get(F);(C===void 0||b[N]<b[C])&&A.set(F,N)}const k=[],P=[];for(const M of A.values()){const N=d[M];r[M]=N,u.add(N,l[M]),k.push(M),P.push(N)}if(k.length===0)break;E+=k.length,p=k,m=P}return E}function _r(n,e){const{corrPtr:i,corrTarget:l,pointOf:t,alive:r,xyz:s,imageOf:f}=n,a=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,c=e??rt(n);if(c.numLivePoints<2)return 0;const{obsKp:o,ptPtr:u}=c,p=n.pointCount+1,m=new Set,g=new Uint8Array(n.pointCount),d=new Int32Array(n.numImages);let b=0;const h=new Map;let E=0;const w=k=>{const P=h.get(k);if(P!==void 0)return P;const M=u[k],N=u[k+1];if(!e)return o.subarray(M,N);let L=0;for(let C=M;C<N;C++)t[o[C]]!==k&&(L+=1);if(L===0)return o.subarray(M,N);const I=new Int32Array(N-M-L);let F=0;for(let C=M;C<N;C++){const _=o[C];t[_]===k&&(I[F++]=_)}return h.set(k,I),I};let y=null,A=c.numLivePoints;for(let k=0;k<ii&&A>=2;k++){const P=k+1,M=[],N=I=>{if(I<0||!r[I]||g[I]===P)return;const F=w(I),C=F.length;if(C!==0)for(let _=0;_<C;_++){const D=F[_],z=i[D],v=i[D+1];for(let S=z;S<v;S++){const j=l[S],x=t[j];if(x<0||x===I||!r[x]||g[x]===P)continue;const O=I<x?I:x,R=I<x?x:I,H=O*p+R;if(m.has(H))continue;m.add(H);const U=O===I?F:w(O),K=R===I?F:w(R),Y=U.length,B=K.length;if(Y===0||B===0)continue;b+=1,b===2147483647&&(d.fill(0),b=1);let V=!1;for(let pn=0;pn<Y;pn++){const Hn=f[U[pn]];if(d[Hn]===b){V=!0;break}d[Hn]=b}if(!V)for(let pn=0;pn<B;pn++){const Hn=f[K[pn]];if(d[Hn]===b){V=!0;break}d[Hn]=b}if(V)continue;const $=1/(Y+B),Q=(Y*s[O*3]+B*s[R*3])*$,hn=(Y*s[O*3+1]+B*s[R*3+1])*$,Fn=(Y*s[O*3+2]+B*s[R*3+2])*$;let sn=!0;for(let pn=0;pn<Y;pn++)if(pr(n,U[pn],Q,hn,Fn)>a){sn=!1;break}if(sn){for(let pn=0;pn<B;pn++)if(pr(n,K[pn],Q,hn,Fn)>a){sn=!1;break}}if(sn){g[O]=P,g[R]=P,M.push({a:O,b:R,mx:Q,my:hn,mz:Fn,lenSum:Y+B});return}}}};if(y===null)for(let I=0;I<n.pointCount;I++)N(I);else for(let I=0;I<y.length;I++)N(y[I]);if(M.length===0)break;const L=new Array(M.length);for(let I=0;I<M.length;I++){const{a:F,b:C,mx:_,my:D,mz:z,lenSum:v}=M[I],S=w(F),j=w(C),x=new Int32Array(S.length+j.length);x.set(S,0),x.set(j,S.length),h.set(F,x),h.delete(C),n.xyz[F*3]=_,n.xyz[F*3+1]=D,n.xyz[F*3+2]=z,!n.hasColor[F]&&n.hasColor[C]&&(n.rgb[F*3]=n.rgb[C*3],n.rgb[F*3+1]=n.rgb[C*3+1],n.rgb[F*3+2]=n.rgb[C*3+2],n.hasColor[F]=1);for(let O=0;O<j.length;O++)n.pointOf[j[O]]=F;n.alive[C]=0,A-=1,E+=v,L[I]=F}y=L}return E}function nr(n,e){const i=e??rt(n),{obsKp:l,ptPtr:t}=i,{rotation:r,translation:s,imageOf:f,xyz:a,pointOf:c,alive:o}=n;let u=0;for(let p=0;p<n.pointCount;p++){if(!o[p])continue;const m=t[p],g=t[p+1],d=g-m;if(d<2){for(let y=m;y<g;y++)c[l[y]]=-1;o[p]=0,u+=d;continue}const b=a[p*3],h=a[p*3+1],E=a[p*3+2];let w=0;for(let y=m;y<g;y++){const A=l[y],k=f[A],P=k*9,M=k*3;r[P+6]*b+r[P+7]*h+r[P+8]*E+s[M+2]>Ee||(w+=1)}if(w!==0)if(d-w<2){for(let y=m;y<g;y++)c[l[y]]=-1;o[p]=0,u+=d}else for(let y=m;y<g;y++){const A=l[y],k=f[A],P=k*9,M=k*3;r[P+6]*b+r[P+7]*h+r[P+8]*E+s[M+2]>Ee||(c[A]=-1,u+=1)}}return u}function er(n,e,i,l){const t=n.maxReprojectionErrorPx,r=n.minTriangulationAngleRad,s=t*t,f=r>0&&r<=Math.PI*.5?Math.cos(r):1,a=f*f,c=l??rt(n),{obsKp:o,ptPtr:u}=c,{xyz:p,pointOf:m,alive:g,imageOf:d}=n,b=ro(n),h=new Int32Array(n.numImages),E=new Int32Array(n.numImages),w=new Float64Array(n.numImages);let y=0,A=new Int32Array(32),k=0;for(let P=0;P<n.pointCount;P++){if(!g[P])continue;const M=u[P],N=u[P+1],L=N-M;if(!l&&L<2){for(let v=M;v<N;v++)m[o[v]]=-1;g[P]=0,k+=L;continue}const I=p[P*3],F=p[P*3+1],C=p[P*3+2];if(!Number.isFinite(I)||!Number.isFinite(F)||!Number.isFinite(C)){let v=0;for(let S=M;S<N;S++){const j=o[S];(!l||m[j]===P)&&(m[j]=-1,v+=1)}g[P]=0,k+=v;continue}A.length<L&&(A=new Int32Array(Math.max(L,A.length*2))),y+=1,y===2147483647&&(h.fill(0),y=1);let _=0,D=0;for(let v=M;v<N;v++){const S=o[v];if(l&&m[S]!==P)continue;_+=1;const j=pr(n,S,I,F,C);if(j<=s){const x=d[S];h[x]!==y?(h[x]=y,E[x]=D,w[x]=j,A[D++]=S):j<w[x]?(m[A[E[x]]]=-1,A[E[x]]=S,w[x]=j):m[S]=-1}else m[S]=-1}if(D<2){for(let v=0;v<D;v++)m[A[v]]=-1;g[P]=0,k+=_;continue}k+=_-D;let z=!1;for(let v=0;v<D&&!z;v++){const S=d[A[v]]*3,j=b[S],x=b[S+1],O=b[S+2];for(let R=v+1;R<D;R++){const H=d[A[R]]*3;if(Fr(j,x,O,b[H],b[H+1],b[H+2],I,F,C,a,r)){z=!0;break}}}if(!z){for(let v=0;v<D;v++)m[A[v]]=-1;g[P]=0,k+=D}}return k}function Mt(n){const{numKeypoints:e,pointOf:i,alive:l,xyz:t}=n;let r=0,s=0;for(let f=0;f<e;f++){const a=i[f];if(a<0||!l[a])continue;const c=pr(n,f,t[a*3],t[a*3+1],t[a*3+2]);Number.isFinite(c)&&(r+=Math.sqrt(c),s+=1)}return s>0?r/s:0}const li=900,fi=2e6;function ui(n,e,i){const{obsKp:l,ptPtr:t}=i.existingCsr??rt(n),r=i.existingCsr!==void 0,s=i.maxObsPerPoint!==void 0&&i.maxObsPerPoint>=4?Math.floor(i.maxObsPerPoint):0;let f=null;if(s>0){f=new Uint32Array(n.numImages);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const S=t[v],j=t[v+1];for(let x=S;x<j;x++){const O=l[x];if(r&&n.pointOf[O]!==v)continue;const R=n.imageOf[O];n.registered[R]&&(i.includeImages&&!i.includeImages[R]||(f[R]+=1))}}}const a=[],c=[],o=[],u=[0],p=[];let m=new Uint8Array(0);for(let v=0;v<n.pointCount;v++){if(!n.alive[v])continue;const S=t[v],j=t[v+1];p.length=0;let x=!0,O=-1;for(let H=S;H<j;H++){const U=l[H];if(r&&n.pointOf[U]!==v)continue;const K=n.imageOf[U];n.registered[K]&&(i.includeImages&&!i.includeImages[K]||(K<O&&(x=!1),O=K,p.push(U)))}if(p.length<2)continue;x||p.sort((H,U)=>n.imageOf[H]-n.imageOf[U]);const R=a.length;if(a.push(v),s>0&&f&&p.length>s){const H=p.length;m.length<H?m=new Uint8Array(H):m.fill(0,0,H),m[0]=1,m[H-1]=1;for(let U=1;U<s-1;U++)m[Math.round(U*(H-1)/(s-1))]=1;for(let U=0;U<H;U++){const K=p[U];(m[U]||f[n.imageOf[K]]<24)&&(c.push(K),o.push(R))}}else for(let H=0;H<p.length;H++)c.push(p[H]),o.push(R);u.push(c.length)}const g=a.length,d=c.length,b=Int32Array.from(c),h=Int32Array.from(o),E=Int32Array.from(u),w=new Int32Array(d),y=new Int32Array(d),A=new Uint8Array(n.numImages),k=new Uint8Array(n.numCameras);for(let v=0;v<d;v++){const S=n.imageOf[b[v]];w[v]=S;const j=n.imageCamera[S];y[v]=j,A[S]=1,k[j]=1}const P=new Uint8Array(n.numImages*6);for(let v=0;v<n.numImages;v++)if(!A[v]||e.constantPose[v])for(let S=0;S<6;S++)P[v*6+S]=1;for(const v of e.fixedTranslation)v.image>=0&&v.image<n.numImages&&(P[v.image*6+3+v.axis]=1);let M=0;const N=new Int32Array(n.numImages*6).fill(-1),L=new Int32Array(n.numImages).fill(-1),I=new Int32Array(n.numImages);for(let v=0;v<n.numImages;v++){let S=0;for(let j=0;j<6;j++)P[v*6+j]||(S===0&&(L[v]=M),N[v*6+j]=M++,S+=1);I[v]=S}const F=M,C=new Array(n.numCameras),_=new Int32Array(n.numCameras*Ln).fill(-1);for(let v=0;v<n.numCameras;v++){if(!k[v]||i.constantCamera?.[v]){C[v]=[];continue}const S=Lr(n.cameraModel[v],i.refineFocalLength,i.refinePrincipalPoint,i.refineExtraParams);C[v]=S;for(let j=0;j<S.length;j++)_[v*Ln+S[j]]=M++}const D=new Int32Array(M).fill(-1);for(let v=0;v<n.numImages;v++){const S=L[v],j=I[v];for(let x=0;x<j;x++)D[S+x]=v}const z=new Int32Array(d+1);for(let v=0;v<d;v++)z[v+1]=z[v]+I[w[v]]+C[y[v]].length;return{activePts:a,numPts:g,numObs:d,numPoseY:F,numY:M,obsKp:b,obsPt:h,obsImg:w,obsCam:y,activePtPtr:E,usedImg:A,poseParamIdx:N,imgPoseStart:L,imgPoseLen:I,yToImg:D,camFreeCols:C,camParamIdx:_,obsPtr:z}}function $t(n,e,i){const l=i.gradientTolerance??1e-4,t=ui(n,e,i),{activePts:r,numPts:s,numObs:f,numPoseY:a,numY:c,obsKp:o,obsPt:u,obsImg:p,obsCam:m,activePtPtr:g,usedImg:d,poseParamIdx:b,imgPoseStart:h,imgPoseLen:E,yToImg:w,camFreeCols:y,camParamIdx:A,obsPtr:k}=t;if(s===0||f===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const P=new Float64Array(n.rotation),M=new Float64Array(n.translation),N=new Float64Array(n.cameraParams),L=new Float64Array(s*3);for(let T=0;T<s;T++){const Z=r[T]*3;L[T*3]=n.xyz[Z],L[T*3+1]=n.xyz[Z+1],L[T*3+2]=n.xyz[Z+2]}const I=new Float64Array(n.rotation.length),F=new Float64Array(n.translation.length),C=new Float64Array(n.cameraParams.length),_=new Float64Array(s*3),D=k[f],z=new Int32Array(f),v=new Uint8Array(f),S=new Int32Array(D),j=new Float64Array(f*2),x=new Float64Array(D),O=new Float64Array(D),R=new Float64Array(f*6);let H=0;for(let T=0;T<s;T++){const Z=g[T+1]-g[T];H+=Z*(Z+1)*.5}const U=c<=li&&H<=fi,K=U?new Float64Array(D*3):new Float64Array(0),Y=U?new Float64Array(c*c):new Float64Array(0),B=U?new Int32Array(0):new Int32Array(n.numImages),V=U?new Uint8Array(0):new Uint8Array(n.numImages);let $=0;const Q=U?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),hn=U?new Int32Array(0):new Int32Array(n.numCameras),Fn=U?new Uint8Array(0):new Uint8Array(n.numCameras);let sn=0;if(!U){for(let T=0;T<n.numImages;T++){B[T]=$;const Z=E[T];$+=Z*Z}for(let T=0;T<n.numCameras;T++){hn[T]=sn;const Z=y[T];Z.length>0&&(Q[T]=A[T*Ln+Z[0]],sn+=Z.length*Z.length)}}const pn=U?new Float64Array(0):new Float64Array($),Hn=U?new Float64Array(0):new Float64Array($),fe=U?new Float64Array(0):new Float64Array(n.numImages*6),le=U?new Float64Array(0):new Float64Array(sn),Un=U?new Float64Array(0):new Float64Array(sn),he=U?new Float64Array(0):new Float64Array(n.numCameras*Ln),me=new Float64Array(c),ee=new Float64Array(s*3),Se=new Float64Array(c),In=new Float64Array(s*3),X=new Float64Array(s*9),W=new Float64Array(s*9),Tn=new Float64Array(2),Vn=new Float64Array(6),ie=new Float64Array(2*Ln),Qn=new Float64Array(12),je=(T,Z,tn,vn)=>{let bn=0,an=0;for(let wn=0;wn<f;wn++){const _n=o[wn],gn=p[wn],On=m[wn],G=u[wn],en=n.cameraModel[On],nn=gn*9,mn=gn*3,on=G*3,kn=vn[on],dn=vn[on+1],Pn=vn[on+2],En=T[nn]*kn+T[nn+1]*dn+T[nn+2]*Pn+Z[mn],zn=T[nn+3]*kn+T[nn+4]*dn+T[nn+5]*Pn+Z[mn+1],Xn=T[nn+6]*kn+T[nn+7]*dn+T[nn+8]*Pn+Z[mn+2];if(!(Xn>Ee)||!Lt(tn,On,en,En,zn,Xn,Tn,0))continue;const rn=Tn[0]-n.xy[_n*2],An=Tn[1]-n.xy[_n*2+1];bn+=Math.hypot(rn,An),an+=1}return an>0?bn/an:0},ze=(T,Z,tn,vn,bn)=>{let an=0,wn=0,_n=0;bn&&(me.fill(0),ee.fill(0),Se.fill(0),In.fill(0),X.fill(0),v.fill(0),U?Y.fill(0):(pn.fill(0),le.fill(0)));for(let gn=0;gn<f;gn++){if(!bn&&!v[gn])continue;const On=o[gn],G=p[gn],en=m[gn],nn=u[gn],mn=n.cameraModel[en],on=G*9,kn=G*3,dn=nn*3,Pn=vn[dn],En=vn[dn+1],zn=vn[dn+2],Xn=T[on]*Pn+T[on+1]*En+T[on+2]*zn,rn=T[on+3]*Pn+T[on+4]*En+T[on+5]*zn,An=T[on+6]*Pn+T[on+7]*En+T[on+8]*zn,Wn=Xn+Z[kn],qn=rn+Z[kn+1],Dn=An+Z[kn+2];if(!(Dn>Ee)){if(!bn)return{cost:1/0,meanErr:1/0};z[gn]=0,j[gn*2]=0,j[gn*2+1]=0,R.fill(0,gn*6,gn*6+6);continue}if(!(bn?wo(tn,en,mn,Wn,qn,Dn,Tn,Vn,ie):Lt(tn,en,mn,Wn,qn,Dn,Tn,0))){if(!bn)return{cost:1/0,meanErr:1/0};z[gn]=0,j[gn*2]=0,j[gn*2+1]=0,R.fill(0,gn*6,gn*6+6);continue}const Cn=Tn[0]-n.xy[On*2],Nn=Tn[1]-n.xy[On*2+1],yn=Cn*Cn+Nn*Nn,Bn=Math.sqrt(1+yn);if(an+=yn/(Bn+1),_n+=1,!bn)continue;wn+=Math.sqrt(yn),v[gn]=1;const ln=1/Math.sqrt(Bn),te=Cn*ln,Be=Nn*ln;j[gn*2]=te,j[gn*2+1]=Be;const Te=Vn[0],qe=Vn[1],We=Vn[2],J=Vn[3],fn=Vn[4],Mn=Vn[5],re=(Te*T[on]+qe*T[on+3]+We*T[on+6])*ln,Gn=(Te*T[on+1]+qe*T[on+4]+We*T[on+7])*ln,Pe=(Te*T[on+2]+qe*T[on+5]+We*T[on+8])*ln,ve=(J*T[on]+fn*T[on+3]+Mn*T[on+6])*ln,Rn=(J*T[on+1]+fn*T[on+4]+Mn*T[on+7])*ln,xn=(J*T[on+2]+fn*T[on+5]+Mn*T[on+8])*ln,oe=gn*6;R[oe]=re,R[oe+1]=Gn,R[oe+2]=Pe,R[oe+3]=ve,R[oe+4]=Rn,R[oe+5]=xn,ee[dn]+=re*te+ve*Be,ee[dn+1]+=Gn*te+Rn*Be,ee[dn+2]+=Pe*te+xn*Be;const jn=nn*9,_e=re*re+ve*ve,Ve=re*Gn+ve*Rn,ct=re*Pe+ve*xn,cn=Gn*Gn+Rn*Rn,de=Gn*Pe+Rn*xn,Me=Pe*Pe+xn*xn;X[jn]+=_e,X[jn+1]+=Ve,X[jn+2]+=ct,X[jn+3]+=Ve,X[jn+4]+=cn,X[jn+5]+=de,X[jn+6]+=ct,X[jn+7]+=de,X[jn+8]+=Me,In[dn]+=_e,In[dn+1]+=cn,In[dn+2]+=Me,Qn[0]=-qe*An+We*rn,Qn[1]=Te*An-We*Xn,Qn[2]=-Te*rn+qe*Xn,Qn[3]=Te,Qn[4]=qe,Qn[5]=We,Qn[6]=-fn*An+Mn*rn,Qn[7]=J*An-Mn*Xn,Qn[8]=-J*rn+fn*Xn,Qn[9]=J,Qn[10]=fn,Qn[11]=Mn;let pe=0;const Kn=k[gn],ke=Kn*3;for(let Ce=0;Ce<6;Ce++){const ne=b[G*6+Ce];if(ne<0)continue;const ce=Qn[Ce]*ln,Zn=Qn[6+Ce]*ln,se=Kn+pe;S[se]=ne,x[se]=ce,O[se]=Zn,me[ne]+=ce*te+Zn*Be,Se[ne]+=ce*ce+Zn*Zn,U&&(K[ke+pe*3]=ce*re+Zn*ve,K[ke+pe*3+1]=ce*Gn+Zn*Rn,K[ke+pe*3+2]=ce*Pe+Zn*xn),pe+=1}const ht=y[en];for(let Ce=0;Ce<ht.length;Ce++){const ne=ht[Ce],ce=A[en*Ln+ne];if(ce<0)continue;const Zn=ie[ne]*ln,se=ie[Ln+ne]*ln,Ie=Kn+pe;S[Ie]=ce,x[Ie]=Zn,O[Ie]=se,me[ce]+=Zn*te+se*Be,Se[ce]+=Zn*Zn+se*se,U&&(K[ke+pe*3]=Zn*re+se*ve,K[ke+pe*3+1]=Zn*Gn+se*Rn,K[ke+pe*3+2]=Zn*Pe+se*xn),pe+=1}if(z[gn]=pe,U&&pe>0)if(E[G]===6){const ne=h[G],ce=x[Kn],Zn=O[Kn],se=x[Kn+1],Ie=O[Kn+1],et=x[Kn+2],$e=O[Kn+2],He=x[Kn+3],dt=O[Kn+3],Ft=x[Kn+4],kt=O[Kn+4],jt=x[Kn+5],_t=O[Kn+5];let ye=ne*c+ne;Y[ye]+=ce*ce+Zn*Zn,ye+=c,Y[ye]+=se*ce+Ie*Zn,Y[ye+1]+=se*se+Ie*Ie,ye+=c,Y[ye]+=et*ce+$e*Zn,Y[ye+1]+=et*se+$e*Ie,Y[ye+2]+=et*et+$e*$e,ye+=c,Y[ye]+=He*ce+dt*Zn,Y[ye+1]+=He*se+dt*Ie,Y[ye+2]+=He*et+dt*$e,Y[ye+3]+=He*He+dt*dt,ye+=c,Y[ye]+=Ft*ce+kt*Zn,Y[ye+1]+=Ft*se+kt*Ie,Y[ye+2]+=Ft*et+kt*$e,Y[ye+3]+=Ft*He+kt*dt,Y[ye+4]+=Ft*Ft+kt*kt,ye+=c,Y[ye]+=jt*ce+_t*Zn,Y[ye+1]+=jt*se+_t*Ie,Y[ye+2]+=jt*et+_t*$e,Y[ye+3]+=jt*He+_t*dt,Y[ye+4]+=jt*Ft+_t*kt,Y[ye+5]+=jt*jt+_t*_t;for(let Zt=6;Zt<pe;Zt++){const Dt=S[Kn+Zt]*c,zt=x[Kn+Zt],Gt=O[Kn+Zt];Y[Dt+ne]+=zt*ce+Gt*Zn,Y[Dt+ne+1]+=zt*se+Gt*Ie,Y[Dt+ne+2]+=zt*et+Gt*$e,Y[Dt+ne+3]+=zt*He+Gt*dt,Y[Dt+ne+4]+=zt*Ft+Gt*kt,Y[Dt+ne+5]+=zt*jt+Gt*_t;for(let fr=6;fr<=Zt;fr++)Y[Dt+S[Kn+fr]]+=zt*x[Kn+fr]+Gt*O[Kn+fr]}}else for(let ne=0;ne<pe;ne++){const ce=S[Kn+ne],Zn=x[Kn+ne],se=O[Kn+ne];for(let Ie=ne;Ie<pe;Ie++){const et=S[Kn+Ie];Y[et*c+ce]+=Zn*x[Kn+Ie]+se*O[Kn+Ie]}}else if(!U&&pe>0){const Ce=E[G];if(Ce>0){const ce=B[G];for(let Zn=0;Zn<Ce;Zn++){const se=Kn+Zn,Ie=x[se],et=O[se];for(let $e=Zn;$e<Ce;$e++){const He=Kn+$e;pn[ce+$e*Ce+Zn]+=Ie*x[He]+et*O[He]}}}const ne=ht.length;if(ne>0){const ce=hn[en],Zn=Kn+Ce;for(let se=0;se<ne;se++){const Ie=Zn+se,et=x[Ie],$e=O[Ie];for(let He=se;He<ne;He++){const dt=Zn+He;le[ce+He*ne+se]+=et*x[dt]+$e*O[dt]}}}}}return{cost:an,meanErr:_n>0?wn/_n:0}};let Jn=ze(P,M,N,L,!0);const Ye=Jn.cost,Oe=()=>{let T=0;for(let Z=0;Z<c;Z++){const tn=Math.abs(me[Z]);tn>T&&(T=tn)}for(let Z=0;Z<s*3;Z++){const tn=Math.abs(ee[Z]);tn>T&&(T=tn)}return T};if(Oe()<=l)return{iterations:0,initialCost:Ye,finalCost:Jn.cost,numObservations:f,meanReprojErrorPx:Jn.meanErr,converged:!0};const Ze=new Float64Array(c),Je=new Float64Array(s*3),yt=new Float64Array(c),Fe=new Float64Array(c),ot=new Float64Array(s*3),Xe=new Float64Array(s*3),xe=U?new Float64Array(c*c):new Float64Array(0),yr=U?new Float64Array(c):new Float64Array(0);let we=U?new Float64Array(216):new Float64Array(0);const Yt=U?new Int32Array(c):new Int32Array(0),Nt=U?new Int32Array(c):new Int32Array(0);let Re=U?new Int32Array(Math.min(c,128)):new Int32Array(0),un=U?new Float64Array(216):new Float64Array(0),it=U?new Int32Array(32):new Int32Array(0),Bt=U?new Int32Array(32):new Int32Array(0),Ct=U?new Int32Array(32):new Int32Array(0),bt=0;const st=U?new Float64Array(0):new Float64Array(c),wt=U?new Float64Array(0):new Float64Array(c),Qe=U?new Float64Array(0):new Float64Array(c),at=U?new Float64Array(0):new Float64Array(c),ut=U?new Float64Array(0):new Float64Array(c);let Ge=U?new Float64Array(0):new Float64Array(32),Tt=U?new Float64Array(0):new Float64Array(32);const Pt=U?new Float64Array(0):new Float64Array(18),St=U?new Float64Array(0):new Float64Array(18),Xt=U?new Int32Array(0):new Int32Array(n.numCameras),nt=U?new Int32Array(0):new Int32Array(n.numCameras),ue=U?new Float64Array(0):new Float64Array(n.numCameras*Ln*3),Et=U?new Float64Array(0):new Float64Array(Ln*3);let It=0;const qt=(T,Z)=>{Z.fill(0);for(let tn=0;tn<s;tn++){const vn=g[tn],bn=g[tn+1],an=bn-vn;if(an>Ge.length){let mn=Ge.length;for(;mn<an;)mn*=2;Ge=new Float64Array(mn),Tt=new Float64Array(mn)}let wn=0,_n=0,gn=0;for(let mn=vn;mn<bn;mn++){const on=z[mn],kn=mn-vn;if(on===0){Ge[kn]=0,Tt[kn]=0;continue}const dn=k[mn];let Pn=0,En=0;for(let Xn=0;Xn<on;Xn++){const rn=dn+Xn,An=T[S[rn]];Pn+=x[rn]*An,En+=O[rn]*An}Ge[kn]=Pn,Tt[kn]=En;const zn=mn*6;wn+=R[zn]*Pn+R[zn+3]*En,_n+=R[zn+1]*Pn+R[zn+4]*En,gn+=R[zn+2]*Pn+R[zn+5]*En}const On=tn*9,G=W[On]*wn+W[On+1]*_n+W[On+2]*gn,en=W[On+3]*wn+W[On+4]*_n+W[On+5]*gn,nn=W[On+6]*wn+W[On+7]*_n+W[On+8]*gn;for(let mn=vn;mn<bn;mn++){const on=z[mn];if(on===0)continue;const kn=mn-vn,dn=mn*6,Pn=Ge[kn]-(R[dn]*G+R[dn+1]*en+R[dn+2]*nn),En=Tt[kn]-(R[dn+3]*G+R[dn+4]*en+R[dn+5]*nn),zn=k[mn];for(let Xn=0;Xn<on;Xn++){const rn=zn+Xn;Z[S[rn]]+=x[rn]*Pn+O[rn]*En}}}for(let tn=0;tn<c;tn++)Z[tn]+=Ze[tn]*T[tn]},Le=c-a,Wt=U&&Le>0?new Int32Array(Le):new Int32Array(0),ir=U&&Le>0?new Int32Array(Le):new Int32Array(0);let ae=U&&Le>0?new Int32Array(Math.min(Le,16)):new Int32Array(0),ge=U&&Le>0?new Float64Array(Math.min(Le,16)*3):new Float64Array(0),Ut=0;const sr=T=>{if(T>Re.length){let Z=Re.length;for(;Z<T;)Z*=2;const tn=new Int32Array(Z);tn.set(Re),Re=tn}if(T*3>un.length){let Z=un.length;for(;Z<T*3;)Z*=2;const tn=new Float64Array(Z);tn.set(un),un=tn,we=new Float64Array(Z)}},Tr=T=>{if(T>ae.length){let Z=ae.length;for(;Z<T;)Z*=2;const tn=new Int32Array(Z);tn.set(ae),ae=tn}if(T*3>ge.length){let Z=ge.length;for(;Z<T*3;)Z*=2;const tn=new Float64Array(Z);tn.set(ge),ge=tn}},Ur=()=>{xe.set(Y);for(let T=0;T<c;T++)xe[T*c+T]+=Ze[T];for(let T=0;T<s;T++){const Z=g[T],tn=g[T+1];let vn=0,bn=-1,an=!0,wn=0;Ut+=1,Ut===2147483647&&(Wt.fill(0),Ut=1);let _n=0;const gn=tn-Z;for(let rn=Z;rn<tn;rn++)_n+=z[rn];if(_n===0)continue;if(sr(_n),gn>it.length){let rn=it.length;for(;rn<gn;)rn*=2;it=new Int32Array(rn),Bt=new Int32Array(rn),Ct=new Int32Array(rn)}Le>0&&Tr(Math.min(Le,_n));let On=0;for(let rn=Z;rn<tn;rn++){const An=z[rn];if(An===0)continue;const Wn=k[rn],qn=Wn*3,Dn=p[rn],Sn=E[Dn];if(Sn>0){const Cn=h[Dn];if(Cn<=bn){an=!1;break}bn=Cn+Sn-1,it[On]=Cn,Bt[On]=Sn,Ct[On]=vn*3,On+=1;for(let Nn=0;Nn<Sn;Nn++){const yn=vn++;Re[yn]=Cn+Nn;const Bn=yn*3,ln=qn+Nn*3;un[Bn]=K[ln],un[Bn+1]=K[ln+1],un[Bn+2]=K[ln+2]}}for(let Cn=Sn;Cn<An;Cn++){const Nn=S[Wn+Cn],yn=qn+Cn*3,Bn=Nn-a;let ln;if(Wt[Bn]===Ut)ln=ir[Bn];else{ln=wn++,Wt[Bn]=Ut,ir[Bn]=ln,ae[ln]=Nn;const Be=ln*3;ge[Be]=0,ge[Be+1]=0,ge[Be+2]=0}const te=ln*3;ge[te]+=K[yn],ge[te+1]+=K[yn+1],ge[te+2]+=K[yn+2]}}const G=vn;if(an){if(wn>0){for(let rn=1;rn<wn;rn++){const An=ae[rn],Wn=ge[rn*3],qn=ge[rn*3+1],Dn=ge[rn*3+2];let Sn=rn-1;for(;Sn>=0&&ae[Sn]>An;)ae[Sn+1]=ae[Sn],ge[(Sn+1)*3]=ge[Sn*3],ge[(Sn+1)*3+1]=ge[Sn*3+1],ge[(Sn+1)*3+2]=ge[Sn*3+2],Sn-=1;ae[Sn+1]=An,ge[(Sn+1)*3]=Wn,ge[(Sn+1)*3+1]=qn,ge[(Sn+1)*3+2]=Dn}sr(vn+wn);for(let rn=0;rn<wn;rn++){const An=vn++;Re[An]=ae[rn],un[An*3]=ge[rn*3],un[An*3+1]=ge[rn*3+1],un[An*3+2]=ge[rn*3+2]}}}else{bt+=1,bt===2147483647&&(Yt.fill(0),bt=1),vn=0;for(let rn=Z;rn<tn;rn++){const An=z[rn];if(An===0)continue;const Wn=k[rn],qn=Wn*3;for(let Dn=0;Dn<An;Dn++){const Sn=S[Wn+Dn];let Cn;Yt[Sn]===bt?Cn=Nt[Sn]:(Cn=vn++,Yt[Sn]=bt,Nt[Sn]=Cn,sr(vn),Re[Cn]=Sn,un[Cn*3]=0,un[Cn*3+1]=0,un[Cn*3+2]=0),un[Cn*3]+=K[qn+Dn*3],un[Cn*3+1]+=K[qn+Dn*3+1],un[Cn*3+2]+=K[qn+Dn*3+2]}}}if(vn===0)continue;const en=T*9,nn=W[en],mn=W[en+1],on=W[en+2],kn=W[en+3],dn=W[en+4],Pn=W[en+5],En=W[en+6],zn=W[en+7],Xn=W[en+8];for(let rn=0;rn<vn;rn++){const An=rn*3,Wn=un[An],qn=un[An+1],Dn=un[An+2];we[An]=Wn*nn+qn*kn+Dn*En,we[An+1]=Wn*mn+qn*dn+Dn*zn,we[An+2]=Wn*on+qn*Pn+Dn*Xn}if(an){for(let rn=0;rn<On;rn++){const An=it[rn],Wn=Bt[rn],qn=Ct[rn];for(let Sn=0;Sn<rn;Sn++){const Cn=it[Sn],Nn=Bt[Sn],yn=Ct[Sn];if(Nn===6){const Bn=un[yn],ln=un[yn+1],te=un[yn+2],Be=un[yn+3],Te=un[yn+4],qe=un[yn+5],We=un[yn+6],J=un[yn+7],fn=un[yn+8],Mn=un[yn+9],re=un[yn+10],Gn=un[yn+11],Pe=un[yn+12],ve=un[yn+13],Rn=un[yn+14],xn=un[yn+15],oe=un[yn+16],jn=un[yn+17];let _e=An*c+Cn;for(let Ve=0;Ve<Wn;Ve++){const ct=qn+Ve*3,cn=we[ct],de=we[ct+1],Me=we[ct+2];xe[_e]-=cn*Bn+de*ln+Me*te,xe[_e+1]-=cn*Be+de*Te+Me*qe,xe[_e+2]-=cn*We+de*J+Me*fn,xe[_e+3]-=cn*Mn+de*re+Me*Gn,xe[_e+4]-=cn*Pe+de*ve+Me*Rn,xe[_e+5]-=cn*xn+de*oe+Me*jn,_e+=c}}else{let Bn=An*c+Cn;for(let ln=0;ln<Wn;ln++){const te=qn+ln*3,Be=we[te],Te=we[te+1],qe=we[te+2];for(let We=0;We<Nn;We++){const J=yn+We*3;xe[Bn+We]-=Be*un[J]+Te*un[J+1]+qe*un[J+2]}Bn+=c}}}let Dn=An*c+An;for(let Sn=0;Sn<Wn;Sn++){const Cn=qn+Sn*3,Nn=we[Cn],yn=we[Cn+1],Bn=we[Cn+2];for(let ln=0;ln<=Sn;ln++){const te=qn+ln*3;xe[Dn+ln]-=Nn*un[te]+yn*un[te+1]+Bn*un[te+2]}Dn+=c}}for(let rn=0;rn<wn;rn++){const An=G+rn,Wn=An*3,qn=Re[An]*c,Dn=we[Wn],Sn=we[Wn+1],Cn=we[Wn+2];for(let Nn=0;Nn<On;Nn++){const yn=it[Nn],Bn=Bt[Nn],ln=Ct[Nn],te=qn+yn;if(Bn===6)xe[te]-=Dn*un[ln]+Sn*un[ln+1]+Cn*un[ln+2],xe[te+1]-=Dn*un[ln+3]+Sn*un[ln+4]+Cn*un[ln+5],xe[te+2]-=Dn*un[ln+6]+Sn*un[ln+7]+Cn*un[ln+8],xe[te+3]-=Dn*un[ln+9]+Sn*un[ln+10]+Cn*un[ln+11],xe[te+4]-=Dn*un[ln+12]+Sn*un[ln+13]+Cn*un[ln+14],xe[te+5]-=Dn*un[ln+15]+Sn*un[ln+16]+Cn*un[ln+17];else for(let Be=0;Be<Bn;Be++){const Te=ln+Be*3;xe[te+Be]-=Dn*un[Te]+Sn*un[Te+1]+Cn*un[Te+2]}}for(let Nn=0;Nn<=rn;Nn++){const yn=G+Nn,Bn=yn*3;xe[qn+Re[yn]]-=Dn*un[Bn]+Sn*un[Bn+1]+Cn*un[Bn+2]}}}else for(let rn=0;rn<vn;rn++){const An=rn*3,Wn=Re[rn],qn=Wn*c,Dn=we[An],Sn=we[An+1],Cn=we[An+2];for(let Nn=rn;Nn<vn;Nn++){const yn=Nn*3,Bn=Re[Nn],ln=Dn*un[yn]+Sn*un[yn+1]+Cn*un[yn+2];Wn>=Bn?xe[qn+Bn]-=ln:xe[Bn*c+Wn]-=ln}}}return ho(xe,yt,Fe,c,yr)},br=(T,Z,tn,vn,bn,an)=>{for(let wn=0;wn<bn;wn++)T[Z+wn*bn+wn]+=Ze[an+wn];for(let wn=0;wn<bn;wn++)for(let _n=0;_n<=wn;_n++){let gn=T[Z+wn*bn+_n];for(let On=0;On<_n;On++)gn-=T[Z+wn*bn+On]*T[Z+_n*bn+On];if(wn===_n){if(!(gn>1e-18)||!Number.isFinite(gn))return!1;const On=Math.sqrt(gn);T[Z+wn*bn+wn]=On,tn[vn+wn]=1/On}else T[Z+wn*bn+_n]=gn*tn[vn+_n]}return!0},ar=()=>{Hn.set(pn),le.length>0&&Un.set(le);for(let T=0;T<s;T++){const Z=g[T],tn=g[T+1],vn=T*9,bn=W[vn],an=W[vn+1],wn=W[vn+2],_n=W[vn+4],gn=W[vn+5],On=W[vn+8];It+=1,It===2147483647&&(Xt.fill(0),It=1);let G=0;for(let en=Z;en<tn;en++){if(!v[en]||z[en]===0)continue;const mn=k[en],on=en*6,kn=R[on],dn=R[on+1],Pn=R[on+2],En=R[on+3],zn=R[on+4],Xn=R[on+5],rn=p[en],An=E[rn];if(An>0){for(let qn=0;qn<An;qn++){const Dn=mn+qn,Sn=x[Dn],Cn=O[Dn],Nn=Sn*kn+Cn*En,yn=Sn*dn+Cn*zn,Bn=Sn*Pn+Cn*Xn,ln=qn*3;Pt[ln]=Nn,Pt[ln+1]=yn,Pt[ln+2]=Bn,St[ln]=Nn*bn+yn*an+Bn*wn,St[ln+1]=Nn*an+yn*_n+Bn*gn,St[ln+2]=Nn*wn+yn*gn+Bn*On}const Wn=B[rn];for(let qn=0;qn<An;qn++){const Dn=qn*3,Sn=St[Dn],Cn=St[Dn+1],Nn=St[Dn+2],yn=Wn+qn*An;for(let Bn=0;Bn<=qn;Bn++){const ln=Bn*3;Hn[yn+Bn]-=Sn*Pt[ln]+Cn*Pt[ln+1]+Nn*Pt[ln+2]}}}if(le.length>0){const Wn=m[en],qn=y[Wn].length;if(qn>0){const Dn=Wn*Ln*3;Xt[Wn]!==It&&(Xt[Wn]=It,nt[G++]=Wn,ue.fill(0,Dn,Dn+qn*3));const Sn=mn+An;for(let Cn=0;Cn<qn;Cn++){const Nn=Sn+Cn,yn=x[Nn],Bn=O[Nn],ln=Dn+Cn*3;ue[ln]+=yn*kn+Bn*En,ue[ln+1]+=yn*dn+Bn*zn,ue[ln+2]+=yn*Pn+Bn*Xn}}}}if(G>0)for(let en=0;en<G;en++){const nn=nt[en],mn=y[nn].length,on=nn*Ln*3;for(let dn=0;dn<mn;dn++){const Pn=dn*3,En=ue[on+Pn],zn=ue[on+Pn+1],Xn=ue[on+Pn+2];Et[Pn]=En*bn+zn*an+Xn*wn,Et[Pn+1]=En*an+zn*_n+Xn*gn,Et[Pn+2]=En*wn+zn*gn+Xn*On}const kn=hn[nn];for(let dn=0;dn<mn;dn++){const Pn=dn*3,En=Et[Pn],zn=Et[Pn+1],Xn=Et[Pn+2],rn=kn+dn*mn;for(let An=0;An<=dn;An++){const Wn=An*3;Un[rn+An]-=En*ue[on+Wn]+zn*ue[on+Wn+1]+Xn*ue[on+Wn+2]}}}}for(let T=0;T<n.numImages;T++){const Z=E[T];if(Z===0)continue;const tn=h[T],vn=B[T];for(let bn=0;bn<Z;bn++){const an=Hn[vn+bn*Z+bn]+Ze[tn+bn];ut[tn+bn]=an>1e-12&&Number.isFinite(an)?1/an:ut[tn+bn]}V[T]=br(Hn,vn,fe,T*6,Z,tn)?1:0}if(le.length>0)for(let T=0;T<n.numCameras;T++){const Z=y[T].length;if(Z===0)continue;const tn=Q[T],vn=hn[T];for(let bn=0;bn<Z;bn++){const an=Un[vn+bn*Z+bn]+Ze[tn+bn];ut[tn+bn]=an>1e-12&&Number.isFinite(an)?1/an:ut[tn+bn]}Fn[T]=br(Un,vn,he,T*Ln,Z,tn)?1:0}},Ht=(T,Z,tn,vn,bn,an,wn,_n)=>{for(let gn=0;gn<bn;gn++){let On=wn[an+gn];for(let G=0;G<gn;G++)On-=T[Z+gn*bn+G]*_n[an+G];_n[an+gn]=On*tn[vn+gn]}for(let gn=bn-1;gn>=0;gn--){const On=_n[an+gn]*tn[vn+gn];_n[an+gn]=On;for(let G=0;G<gn;G++)_n[an+G]-=T[Z+gn*bn+G]*On}},vr=(T,Z)=>{for(let tn=0;tn<n.numImages;tn++){const vn=E[tn];if(vn===0)continue;const bn=h[tn];if(!V[tn]){for(let an=0;an<vn;an++)Z[bn+an]=T[bn+an]*ut[bn+an];continue}Ht(Hn,B[tn],fe,tn*6,vn,bn,T,Z)}if(le.length>0)for(let tn=0;tn<n.numCameras;tn++){const vn=y[tn].length;if(vn===0)continue;const bn=Q[tn];if(!Fn[tn]){for(let an=0;an<vn;an++)Z[bn+an]=T[bn+an]*ut[bn+an];continue}Ht(Un,hn[tn],he,tn*Ln,vn,bn,T,Z)}else for(let tn=0;tn<c;tn++)w[tn]<0&&(Z[tn]=T[tn]*ut[tn])},Dr=()=>{let T=!0,Z=0;for(let an=0;an<c;an++){const wn=Se[an]+Ze[an];ut[an]=wn>1e-12?1/wn:1,Fe[an]=0;const _n=yt[an];st[an]=_n,Z+=_n*_n}if(Z<=1e-24)return!0;ar(),vr(st,wt),Qe.set(wt);const tn=Math.max(1e-20,1e-16*Z);let vn=0;for(let an=0;an<c;an++)vn+=st[an]*wt[an];if(!Number.isFinite(vn)||!(vn>0))return!1;let bn=0;for(let an=1;an<=200;an++){qt(Qe,at);let wn=0;for(let nn=0;nn<c;nn++)wn+=Qe[nn]*at[nn];if(!(wn>1e-30)||!Number.isFinite(wn)){T=an>1;break}const _n=vn/wn;if(!Number.isFinite(_n))return!1;let gn=0,On=0;for(let nn=0;nn<c;nn++)Fe[nn]+=_n*Qe[nn],st[nn]-=_n*at[nn],gn-=Fe[nn]*(yt[nn]+st[nn]),On+=st[nn]*st[nn];if(!Number.isFinite(On))return!1;if(On<=tn||an>=2&&gn!==0&&an*(gn-bn)/gn<.1)break;bn=gn,vr(st,wt);let G=0;for(let nn=0;nn<c;nn++)G+=st[nn]*wt[nn];if(!Number.isFinite(G)||!(G>=0))return!1;const en=G/Math.max(vn,1e-30);if(!Number.isFinite(en)||en<0)return!1;for(let nn=0;nn<c;nn++)Qe[nn]=wt[nn]+en*Qe[nn];vn=G}if(!T)return!1;for(let an=0;an<c;an++)if(!Number.isFinite(Fe[an]))return!1;return!0},cr=i.refineFocalLength||i.refinePrincipalPoint||i.refineExtraParams,xr=new Uint8Array(n.numCameras);if(cr)for(let T=0;T<n.numCameras;T++)y[T].length===0||i.constantCamera?.[T]||Vt(N,T,n.cameraModel[T],n.cameraWidth[T],n.cameraHeight[T])&&(xr[T]=1);let Ae=1e4,Ne=2,mt=0,Kt=0,wr=0,lr=!0,gt=!1;for(;Kt<i.maxIterations;){Kt+=1;let T=!0;for(let G=0;G<s;G++){const en=G*9,nn=G*3,mn=mr(In[nn])/Ae,on=mr(In[nn+1])/Ae,kn=mr(In[nn+2])/Ae;if(!Io(X[en]+mn,X[en+1],X[en+2],X[en+4]+on,X[en+5],X[en+8]+kn,W,en)){T=!1;break}const dn=ee[nn],Pn=ee[nn+1],En=ee[nn+2];Je[nn]=W[en]*dn+W[en+1]*Pn+W[en+2]*En,Je[nn+1]=W[en+3]*dn+W[en+4]*Pn+W[en+5]*En,Je[nn+2]=W[en+6]*dn+W[en+7]*Pn+W[en+8]*En}if(!T){if(mt+=1,Ae/=Ne,Ne*=2,mt>=10||Ae<1e-32)break;continue}for(let G=0;G<c;G++)Ze[G]=mr(Se[G])/Ae,yt[G]=-me[G];for(let G=0;G<f;G++){const en=z[G];if(en===0)continue;const nn=k[G],mn=u[G]*3,on=Je[mn],kn=Je[mn+1],dn=Je[mn+2];if(U){const Pn=nn*3;for(let En=0;En<en;En++)yt[S[nn+En]]+=K[Pn+En*3]*on+K[Pn+En*3+1]*kn+K[Pn+En*3+2]*dn}else{const Pn=G*6,En=R[Pn]*on+R[Pn+1]*kn+R[Pn+2]*dn,zn=R[Pn+3]*on+R[Pn+4]*kn+R[Pn+5]*dn;for(let Xn=0;Xn<en;Xn++){const rn=nn+Xn;yt[S[rn]]+=x[rn]*En+O[rn]*zn}}}if(!(c===0?!0:U?Ur():Dr())){if(mt+=1,Ae/=Ne,Ne*=2,mt>=10||Ae<1e-32)break;continue}let tn=!0;for(let G=0;G<c;G++)if(!Number.isFinite(Fe[G])){tn=!1;break}if(!tn){if(mt+=1,Ae/=Ne,Ne*=2,mt>=10||Ae<1e-32)break;continue}Xe.fill(0);for(let G=0;G<f;G++){const en=z[G];if(en===0)continue;const nn=k[G],mn=u[G]*3;if(U){const on=nn*3;for(let kn=0;kn<en;kn++){const dn=Fe[S[nn+kn]];Xe[mn]+=K[on+kn*3]*dn,Xe[mn+1]+=K[on+kn*3+1]*dn,Xe[mn+2]+=K[on+kn*3+2]*dn}}else{let on=0,kn=0;for(let Pn=0;Pn<en;Pn++){const En=nn+Pn,zn=Fe[S[En]];on+=x[En]*zn,kn+=O[En]*zn}const dn=G*6;Xe[mn]+=R[dn]*on+R[dn+3]*kn,Xe[mn+1]+=R[dn+1]*on+R[dn+4]*kn,Xe[mn+2]+=R[dn+2]*on+R[dn+5]*kn}}for(let G=0;G<s;G++){const en=G*9,nn=G*3,mn=-ee[nn]-Xe[nn],on=-ee[nn+1]-Xe[nn+1],kn=-ee[nn+2]-Xe[nn+2],dn=W[en]*mn+W[en+1]*on+W[en+2]*kn,Pn=W[en+3]*mn+W[en+4]*on+W[en+5]*kn,En=W[en+6]*mn+W[en+7]*on+W[en+8]*kn;if(!Number.isFinite(dn)||!Number.isFinite(Pn)||!Number.isFinite(En)){tn=!1;break}ot[nn]=dn,ot[nn+1]=Pn,ot[nn+2]=En}if(!tn){if(mt+=1,Ae/=Ne,Ne*=2,mt>=10||Ae<1e-32)break;continue}mt=0;let vn=0,bn=0;for(let G=0;G<f;G++){if(!v[G])continue;const en=z[G],nn=k[G],mn=G*6,on=u[G]*3,kn=ot[on],dn=ot[on+1],Pn=ot[on+2];let En=R[mn]*kn+R[mn+1]*dn+R[mn+2]*Pn,zn=R[mn+3]*kn+R[mn+4]*dn+R[mn+5]*Pn;for(let Xn=0;Xn<en;Xn++){const rn=nn+Xn,An=Fe[S[rn]];En+=x[rn]*An,zn+=O[rn]*An}vn+=j[G*2]*En+j[G*2+1]*zn,bn+=En*En+zn*zn}const an=-(vn+.5*bn);I.set(P),F.set(M),C.set(N);for(let G=0;G<n.numImages;G++){if(!d[G])continue;const en=G*6,nn=b[en],mn=b[en+1],on=b[en+2],kn=nn>=0?Fe[nn]:0,dn=mn>=0?Fe[mn]:0,Pn=on>=0?Fe[on]:0;(kn!==0||dn!==0||Pn!==0)&&to(kn,dn,Pn,P,G*9,I,G*9);const En=b[en+3],zn=b[en+4],Xn=b[en+5];En>=0&&(F[G*3]+=Fe[En]),zn>=0&&(F[G*3+1]+=Fe[zn]),Xn>=0&&(F[G*3+2]+=Fe[Xn])}for(let G=0;G<n.numCameras;G++){const en=y[G];for(let nn=0;nn<en.length;nn++){const mn=en[nn],on=A[G*Ln+mn];on>=0&&(C[G*Ln+mn]+=Fe[on])}}for(let G=0;G<s*3;G++)_[G]=L[G]+ot[G];let wn=!1;if(cr){for(let G=0;G<n.numCameras;G++)if(!(y[G].length===0||i.constantCamera?.[G]||xr[G])&&Vt(C,G,n.cameraModel[G],n.cameraWidth[G],n.cameraHeight[G])){wn=!0;break}}if(wn){if(Ae/=Ne,Ne*=2,Ae<1e-32)break;continue}const _n=ze(I,F,C,_,!1);if(!Number.isFinite(_n.cost)){if(Ae/=Ne,Ne*=2,Ae<1e-32)break;continue}const gn=Jn.cost-_n.cost,On=an>0?gn/an:-1;if(On>.001){wr+=1,P.set(I),M.set(F),N.set(C),L.set(_);const G=Math.abs(gn)<=i.functionTolerance*Math.max(1e-12,Jn.cost);if(G||Kt>=i.maxIterations){Jn=_n,lr=!1,G&&(gt=!0);break}Jn=ze(P,M,N,L,!0),lr=!0;const en=2*On-1,nn=Math.max(1/3,1-en*en*en);if(Ae=Math.min(Ae/nn,1e16),Ne=2,Oe()<=l){gt=!0;break}}else if(Ae/=Ne,Ne*=2,Ae<1e-32)break}if(wr>0){n.rotation.set(P),n.translation.set(M),cr&&(n.cameraParams.set(N),n.raysDirty=!0);for(let T=0;T<s;T++){const Z=r[T]*3;n.xyz[Z]=L[T*3],n.xyz[Z+1]=L[T*3+1],n.xyz[Z+2]=L[T*3+2]}}const Pr=lr?Jn.meanErr:je(P,M,N,L);return{iterations:Kt,initialCost:Ye,finalCost:Jn.cost,numObservations:f,meanReprojErrorPx:Pr,converged:gt}}var mi=`// ---------------------------------------------------------------------------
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
`;const uo=new WeakMap;function q(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function Ue(n,e,i,l){const t=n.createBindGroupLayout({label:`keystone-ba:${i}:bgl`,entries:l}),r=n.createPipelineLayout({label:`keystone-ba:${i}:pl`,bindGroupLayouts:[t]}),s=await n.createComputePipelineAsync({label:`keystone-ba:${i}`,layout:r,compute:{module:e,entryPoint:i}});return{layout:t,pipeline:s}}function gi(n){const e=uo.get(n);if(e)return e;const i=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const l=n.createShaderModule({label:"keystone-gpu-schur-ba",code:mi}),t=q(0,"uniform"),r=q(31,"uniform"),[s,f,a,c,o,u,p,m,g,d,b,h,E,w,y,A,k,P]=await Promise.all([Ue(n,l,"evalObs",[t,q(1,"read-only-storage"),q(2,"read-only-storage"),q(3,"read-only-storage"),q(4,"read-only-storage"),q(5,"storage"),q(7,"storage"),q(11,"storage")]),Ue(n,l,"reducePoints",[t,q(12,"read-only-storage"),q(6,"read-only-storage"),q(13,"storage"),q(9,"storage"),q(11,"storage")]),Ue(n,l,"invertPointsAndRhsObs",[t,q(12,"read-only-storage"),q(14,"read-only-storage"),q(6,"read-only-storage"),q(15,"storage"),q(9,"storage"),q(11,"storage")]),Ue(n,l,"buildPoseBlocks",[t,q(2,"read-only-storage"),q(17,"read-only-storage"),q(1,"read-only-storage"),q(8,"read-only-storage"),q(23,"storage")]),Ue(n,l,"buildPoseSchurBlocks",[t,q(2,"read-only-storage"),q(17,"read-only-storage"),q(1,"read-only-storage"),q(6,"read-only-storage"),q(8,"read-only-storage"),q(16,"read-only-storage"),q(22,"storage")]),Ue(n,l,"buildCamBlocksChunked",[t,q(19,"read-only-storage"),q(2,"read-only-storage"),q(18,"read-only-storage"),q(1,"read-only-storage"),q(8,"read-only-storage"),q(26,"storage")]),Ue(n,l,"reducePoses",[t,q(2,"read-only-storage"),q(17,"read-only-storage"),q(1,"read-only-storage"),q(10,"read-only-storage"),q(8,"read-only-storage"),q(20,"storage")]),Ue(n,l,"reduceCamsChunked",[t,q(19,"read-only-storage"),q(18,"read-only-storage"),q(2,"read-only-storage"),q(1,"read-only-storage"),q(10,"read-only-storage"),q(8,"read-only-storage"),q(24,"storage")]),Ue(n,l,"schurMatVecPoints",[t,q(12,"read-only-storage"),q(1,"read-only-storage"),q(2,"read-only-storage"),q(8,"read-only-storage"),q(6,"read-only-storage"),q(16,"read-only-storage"),q(27,"read-only-storage"),q(9,"storage")]),Ue(n,l,"backSubstituteX",[t,q(12,"read-only-storage"),q(1,"read-only-storage"),q(2,"read-only-storage"),q(8,"read-only-storage"),q(6,"read-only-storage"),q(16,"read-only-storage"),q(35,"read-only-storage"),q(29,"storage")]),Ue(n,l,"evalModelChange",[t,q(1,"read-only-storage"),q(2,"read-only-storage"),q(6,"read-only-storage"),q(8,"read-only-storage"),q(30,"read-only-storage"),q(35,"read-only-storage"),q(11,"storage")]),Ue(n,l,"evalTrialCost",[t,q(1,"read-only-storage"),q(2,"read-only-storage"),q(3,"read-only-storage"),q(4,"read-only-storage"),q(30,"read-only-storage"),q(6,"read-only-storage"),q(11,"storage")]),Ue(n,l,"pcgInitSetup",[r,q(32,"storage"),q(34,"storage"),q(39,"storage")]),Ue(n,l,"pcgApplyBlocks",[r,q(33,"read-only-storage"),q(34,"storage"),q(36,"read-only-storage"),q(37,"read-only-storage")]),Ue(n,l,"pcgInitDot",[r,q(32,"storage"),q(34,"storage"),q(28,"storage"),q(39,"storage")]),Ue(n,l,"pcgFoldApAndDot",[r,q(2,"read-only-storage"),q(19,"read-only-storage"),q(27,"read-only-storage"),q(32,"storage"),q(34,"storage"),q(21,"read-only-storage"),q(25,"read-only-storage"),q(39,"storage")]),Ue(n,l,"pcgStepPrimal",[r,q(32,"storage"),q(34,"storage"),q(27,"read-only-storage"),q(38,"read-only-storage"),q(39,"storage")]),Ue(n,l,"pcgStepBeta",[r,q(32,"storage"),q(35,"read-only-storage"),q(28,"storage"),q(39,"storage")])]),M=await n.popErrorScope(),N=await n.popErrorScope();return M||N?null:{evalObs:s,reducePoints:f,invertPointsAndRhsObs:a,buildPoseBlocks:c,buildPoseSchurBlocks:o,buildCamBlocksChunked:u,reducePoses:p,reduceCamsChunked:m,schurMatVecPoints:g,backSubstituteX:d,evalModelChange:b,evalTrialCost:h,pcgInitSetup:E,pcgApplyBlocks:w,pcgInitDot:y,pcgFoldApAndDot:A,pcgStepPrimal:k,pcgStepBeta:P}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return uo.set(n,i),i}function di(n,e,i,l,t){const r=n.createBuffer({label:`keystone-ba:${i}`,size:l,usage:t});return e.push(r),r}function ft(n,e,i){i instanceof ArrayBuffer?n.queue.writeBuffer(e,0,i):n.queue.writeBuffer(e,0,i.buffer,i.byteOffset,i.byteLength)}function pi(n,e,i){return n.createBindGroup({layout:e.layout,entries:i.map(([l,t])=>({binding:l,resource:{buffer:t}}))})}const Yr=64,Jr=12,Ot=8,gr=36,mo=2048,yi=1e4,bi=900,Xr=128,go=1e-6,po=32;function Eo(n){for(let e=0;e<n.numCameras;e++){const i=n.cameraModel[e];if(i!==Yn.SIMPLE_PINHOLE&&i!==Yn.PINHOLE&&i!==Yn.SIMPLE_RADIAL&&i!==Yn.RADIAL&&i!==Yn.OPENCV)return!1}return!0}function vi(n,e){return n>=yi||e>bi}function xi(n,e,i){const{obsKp:l,ptPtr:t}=i.existingCsr??rt(n),r=i.existingCsr!==void 0,s=[],f=[],a=[],c=[0],o=[];for(let B=0;B<n.pointCount;B++){if(!n.alive[B])continue;const V=t[B],$=t[B+1];o.length=0;let Q=!0,hn=-1;for(let sn=V;sn<$;sn++){const pn=l[sn];if(r&&n.pointOf[pn]!==B)continue;const Hn=n.imageOf[pn];n.registered[Hn]&&(i.includeImages&&!i.includeImages[Hn]||(Hn<hn&&(Q=!1),hn=Hn,o.push(pn)))}if(o.length<2)continue;Q||o.sort((sn,pn)=>n.imageOf[sn]-n.imageOf[pn]);const Fn=s.length;s.push(B);for(let sn=0;sn<o.length;sn++)f.push(o[sn]),a.push(Fn);c.push(f.length)}const u=s.length,p=f.length,m=Int32Array.from(f),g=Int32Array.from(a),d=Int32Array.from(c),b=new Int32Array(p),h=new Int32Array(p),E=new Uint8Array(n.numImages),w=new Uint8Array(n.numCameras),y=new Uint32Array(n.numImages),A=new Uint32Array(n.numCameras);for(let B=0;B<p;B++){const V=n.imageOf[m[B]];b[B]=V;const $=n.imageCamera[V];h[B]=$,E[V]=1,w[$]=1,y[V]+=1,A[$]+=1}const k=new Uint8Array(n.numImages*6);for(let B=0;B<n.numImages;B++)if(!E[B]||e.constantPose[B])for(let V=0;V<6;V++)k[B*6+V]=1;for(const B of e.fixedTranslation)B.image>=0&&B.image<n.numImages&&(k[B.image*6+3+B.axis]=1);let P=0;const M=new Int32Array(n.numImages*6).fill(-1),N=new Int32Array(n.numImages).fill(-1),L=new Int32Array(n.numImages),I=new Int32Array(n.numImages);let F=0;for(let B=0;B<n.numImages;B++){let V=0;for(let $=0;$<6;$++)k[B*6+$]||(V===0&&(N[B]=P),M[B*6+$]=P++,V+=1);L[B]=V,I[B]=F,F+=V*V}const C=new Array(n.numCameras),_=new Int32Array(n.numCameras*Ln).fill(-1),D=new Int32Array(n.numCameras).fill(-1),z=new Int32Array(n.numCameras);let v=0;for(let B=0;B<n.numCameras;B++){if(!w[B]||i.constantCamera?.[B]){C[B]=[],z[B]=v;continue}const V=Lr(n.cameraModel[B],i.refineFocalLength,i.refinePrincipalPoint,i.refineExtraParams);if(C[B]=V,z[B]=v,V.length>0){D[B]=P;for(let $=0;$<V.length;$++)_[B*Ln+V[$]]=P++;v+=V.length*V.length}}const S=new Int32Array(n.numImages+1);for(let B=0;B<n.numImages;B++)S[B+1]=S[B]+y[B];const j=new Uint32Array(p),x=new Uint32Array(n.numImages);for(let B=0;B<n.numImages;B++)x[B]=S[B];const O=new Int32Array(n.numCameras+1);for(let B=0;B<n.numCameras;B++)O[B+1]=O[B]+A[B];const R=new Uint32Array(p),H=new Uint32Array(n.numCameras);for(let B=0;B<n.numCameras;B++)H[B]=O[B];const U=new Int32Array(p+1);for(let B=0;B<p;B++){const V=b[B],$=h[B];j[x[V]++]=B,R[H[$]++]=B,U[B+1]=U[B]+L[V]+C[$].length}const K=[],Y=[];for(let B=0;B<n.numCameras;B++){if(C[B].length===0)continue;const V=O[B],$=O[B+1];for(let Q=V;Q<$;Q+=mo){const hn=Math.min(Q+mo,$),Fn=K.length;K.push(B),Y.push(B,Q,hn,Fn)}}return{activePts:s,numPts:u,numObs:p,numY:P,obsKp:m,obsPt:g,obsImg:b,obsCam:h,activePtPtr:d,usedImg:E,usedCam:w,poseParamIdx:M,imgPoseStart:N,imgPoseLen:L,poseBlockOff:I,totalPoseBlockCells:F,imgObsPtr:S,imgObsList:j,camFreeCols:C,camParamIdx:_,camBlockStart:D,camBlockOff:z,totalCamBlockCells:v,camObsPtr:O,camObsList:R,camChunks:Uint32Array.from(Y),camChunkCam:Int32Array.from(K),numCamChunks:K.length,obsPtr:U}}function wi(n,e,i,l,t,r,s,f,a,c,o){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(l*12+t*28)*4),sceneParamsBytes:Math.max(48,(l+t)*Jr*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,s*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,a*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,r*16),vecYBytes:Math.max(16,i*4),poseBlocksBytes:Math.max(16,f*4),camPartialsBytes:Math.max(16,r*Ot*4),camBlockPartialsBytes:Math.max(16,r*gr*4),deltaXBytes:Math.max(16,e*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,i*16),pcgBlocksBytes:Math.max(16,c*16),pcgBlockDataBytes:Math.max(16,o*4),rhsYBytes:Math.max(16,i*4),pcgIndirectBytes:64}}function Pi(n,e,i,l,t,r=0){const s=n.maxStorageBufferBindingSize,f=n.maxBufferSize,a=n.maxComputeWorkgroupsPerDimension;if(i>a||l>a||t>a||r>a)return!1;const c=Object.values(e);for(const o of c)if(o>s||o>f)return!1;return!0}function Si(n,e,i,l,t){const{numPts:r,numObs:s,numY:f,obsKp:a,obsPt:c,obsImg:o,obsCam:u,activePtPtr:p,poseParamIdx:m,imgPoseStart:g,imgPoseLen:d,poseBlockOff:b,imgObsPtr:h,camFreeCols:E,camParamIdx:w,camBlockStart:y,camBlockOff:A,camObsPtr:k,numCamChunks:P,obsPtr:M}=e,N=new ArrayBuffer(i.obsStaticBytes),L=new Uint32Array(N),I=new Float32Array(N);for(let S=0;S<s;S++){const j=S*8,x=a[S],O=u[S];L[j]=c[S],L[j+1]=o[S],L[j+2]=O,L[j+3]=M[S],I[j+4]=n.xy[x*2]-l[O],I[j+5]=n.xy[x*2+1]-t[O],L[j+6]=M[S+1]-M[S],L[j+7]=0}const F=new Int32Array(i.entityStaticBytes/4);for(let S=0;S<n.numImages;S++){const j=S*12,x=S*6;F[j]=m[x],F[j+1]=m[x+1],F[j+2]=m[x+2],F[j+3]=m[x+3],F[j+4]=m[x+4],F[j+5]=m[x+5],F[j+6]=h[S],F[j+7]=h[S+1],F[j+8]=g[S],F[j+9]=d[S],F[j+10]=b[S],F[j+11]=0}const C=n.numImages*12;for(let S=0;S<n.numCameras;S++){const j=C+S*28,x=E[S];F[j]=n.cameraModel[S],F[j+1]=k[S],F[j+2]=k[S+1],F[j+3]=A[S],F[j+4]=x.length,F[j+5]=y[S],F[j+6]=0,F[j+7]=0;const O=S*Ln;for(let R=0;R<Ln;R++)F[j+8+R]=w[O+R];for(let R=0;R<x.length&&R<Ot;R++)F[j+20+R]=x[R]}const _=new ArrayBuffer(48),D=new Uint32Array(_),z=new Float32Array(_);D[0]=s,D[1]=r,D[2]=f,D[3]=n.numImages,D[4]=n.numCameras,D[5]=P,z[6]=1e-4,z[7]=Ee,z[8]=1;const v=new Uint32Array(p.buffer,p.byteOffset,p.length);return{obsStaticBufData:N,entityStaticData:F,uniformsData:_,uniformsU32:D,uniformsF32:z,ptPtrU32:v}}function Ii(n,e,i,l){let t=0,r=0;for(let s=0;s<n;s++){const f=i[s];f>0&&(t+=1,r+=f*f+f)}for(let s=0;s<e;s++){const f=l[s].length;f>0&&(t+=1,r+=f*f+f)}return{pcgBlockCount:t,pcgDataLen:r}}function hi(n,e,i,l,t,r,s,f,a,c,o,u){const{imgPoseLen:p,imgPoseStart:m,poseBlockOff:g,camFreeCols:d,camBlockStart:b,camBlockOff:h}=i;let E=0,w=0;for(let y=0;y<n;y++){const A=p[y];if(A===0)continue;const k=m[y],P=E*4;if(l[y]){const M=w,N=g[y];for(let I=0;I<A*A;I++)u[M+I]=t[N+I];w+=A*A;const L=w;for(let I=0;I<A;I++)u[L+I]=r[y*6+I];w+=A,o[P]=k,o[P+1]=A,o[P+2]=M,o[P+3]=L}else{o[P]=k,o[P+1]=A,o[P+2]=4294967295,o[P+3]=w;for(let M=0;M<A;M++)u[w+M]=c[k+M];w+=A}E+=1}for(let y=0;y<e;y++){const A=d[y].length;if(A===0)continue;const k=b[y],P=E*4;if(s[y]){const M=w,N=h[y];for(let I=0;I<A*A;I++)u[M+I]=f[N+I];w+=A*A;const L=w;for(let I=0;I<A;I++)u[L+I]=a[y*Ln+I];w+=A,o[P]=k,o[P+1]=A,o[P+2]=M,o[P+3]=L}else{o[P]=k,o[P+1]=A,o[P+2]=4294967295,o[P+3]=w;for(let M=0;M<A;M++)u[w+M]=c[k+M];w+=A}E+=1}return w}function Ai(n,e){if(e===0)return[0,0,0];const i=new Float64Array(e),l=new Float64Array(e),t=new Float64Array(e);for(let s=0;s<e;s++)i[s]=n[s*3],l[s]=n[s*3+1],t[s]=n[s*3+2];i.sort(),l.sort(),t.sort();const r=e>>1;return[Number.isFinite(i[r])?i[r]:0,Number.isFinite(l[r])?l[r]:0,Number.isFinite(t[r])?t[r]:0]}function Fo(n){return n===Yn.PINHOLE||n===Yn.OPENCV?[2,3]:[1,2]}function yo(n,e,i,l,t,r,s){for(let f=0;f<t;f++)n[e+f*t+f]+=r[s+f];for(let f=0;f<t;f++)for(let a=0;a<=f;a++){let c=n[e+f*t+a];for(let o=0;o<a;o++)c-=n[e+f*t+o]*n[e+a*t+o];if(f===a){if(!(c>1e-18)||!Number.isFinite(c))return!1;const o=Math.sqrt(c);n[e+f*t+f]=o,i[l+f]=1/o}else n[e+f*t+a]=c*i[l+a]}return!0}function bo(n,e,i,l,t,r){const s=new Float64Array(2);let f=0,a=0,c=0;for(let o=0;o<e.numObs;o++){const u=e.obsKp[o],p=e.obsImg[o],m=e.obsCam[o],g=e.obsPt[o],d=p*9,b=p*3,h=g*3,E=r[h],w=r[h+1],y=r[h+2],A=i[d]*E+i[d+1]*w+i[d+2]*y+l[b],k=i[d+3]*E+i[d+4]*w+i[d+5]*y+l[b+1],P=i[d+6]*E+i[d+7]*w+i[d+8]*y+l[b+2];if(!(P>Ee)||!Lt(t,m,n.cameraModel[m],A,k,P,s,0))continue;const M=s[0]-n.xy[u*2],N=s[1]-n.xy[u*2+1],L=M*M+N*N;f+=L/(Math.sqrt(1+L)+1),a+=Math.sqrt(L),c+=1}return{cost:f,meanErr:c>0?a/c:0}}function ko(n,e,i,l,t,r,s){const f=n.numImages;for(let c=0;c<f;c++){const o=c*9,u=c*3,p=c*Jr;s[p]=e[o],s[p+1]=e[o+1],s[p+2]=e[o+2],s[p+3]=e[o+3],s[p+4]=e[o+4],s[p+5]=e[o+5],s[p+6]=e[o+6],s[p+7]=e[o+7],s[p+8]=e[o+8],s[p+9]=i[u],s[p+10]=i[u+1],s[p+11]=i[u+2]}const a=f*Jr;for(let c=0;c<n.numCameras;c++){const o=c*Ln,u=a+c*Ln,[p,m]=Fo(n.cameraModel[c]);for(let g=0;g<Ln;g++)s[u+g]=l[o+g];s[u+p]=l[o+p]-t[c],s[u+m]=l[o+m]-r[c]}}function Bi(n,e,i,l,t,r,s,f,a,c,o,u,p){ko(n,e,i,l,t,r,s);for(let m=0;m<a;m++){const g=m*3,d=m*4;p[d]=f[g]-c,p[d+1]=f[g+1]-o,p[d+2]=f[g+2]-u,p[d+3]=0}}async function Ci(n,e,i,l){if(!n||!Eo(e))return null;const t=await gi(n);if(!t)return null;const r=l.gradientTolerance??1e-4,s=xi(e,i,l),{activePts:f,numPts:a,numObs:c,numY:o,usedImg:u,usedCam:p,poseParamIdx:m,imgPoseStart:g,imgPoseLen:d,poseBlockOff:b,totalPoseBlockCells:h,imgObsList:E,camFreeCols:w,camParamIdx:y,camBlockStart:A,camBlockOff:k,totalCamBlockCells:P,camObsList:M,camChunks:N,camChunkCam:L,numCamChunks:I,obsPtr:F}=s;if(a===0||c===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let X=0;X<e.numCameras;X++)if(p[X]&&e.cameraModel[X]>Yn.OPENCV)return null;const C=Math.ceil(c/Yr),_=Math.ceil(a/Yr),D=Math.max(C,_),z=F[c],{pcgBlockCount:v,pcgDataLen:S}=Ii(e.numImages,e.numCameras,d,w),j=Math.ceil(v/Yr),x=wi(c,a,o,e.numImages,e.numCameras,I,z,h,D,v,S);if(!Pi(n.limits,x,D,e.numImages,I,j))return null;const O=new Float64Array(e.rotation),R=new Float64Array(e.translation),H=new Float64Array(e.cameraParams),U=new Float64Array(a*3);for(let X=0;X<a;X++){const W=f[X]*3,Tn=e.xyz[W],Vn=e.xyz[W+1],ie=e.xyz[W+2];if(!Number.isFinite(Tn)||!Number.isFinite(Vn)||!Number.isFinite(ie))return null;U[X*3]=Tn,U[X*3+1]=Vn,U[X*3+2]=ie}const[K,Y,B]=Ai(U,a),V=new Float64Array(e.numImages*3);for(let X=0;X<e.numImages;X++){const W=X*9,Tn=X*3;V[Tn]=R[Tn]+O[W]*K+O[W+1]*Y+O[W+2]*B,V[Tn+1]=R[Tn+1]+O[W+3]*K+O[W+4]*Y+O[W+5]*B,V[Tn+2]=R[Tn+2]+O[W+6]*K+O[W+7]*Y+O[W+8]*B}const $=new Float64Array(e.numCameras),Q=new Float64Array(e.numCameras);for(let X=0;X<e.numCameras;X++){const[W,Tn]=Fo(e.cameraModel[X]);$[X]=H[X*Ln+W],Q[X]=H[X*Ln+Tn]}const hn=bo(e,s,O,R,H,U),Fn=hn.cost;if(!Number.isFinite(Fn))return null;const sn=new Float64Array(O.length),pn=new Float64Array(V.length),Hn=new Float64Array(H.length),fe=new Float64Array(U.length),le=Si(e,s,x,$,Q),{uniformsData:Un,uniformsF32:he}=le,me=new Float32Array(x.sceneParamsBytes/4),ee=new Float32Array(x.ptXyzBytes/4),Se=[],In=(X,W,Tn)=>di(n,Se,X,W,Tn);try{const X=In("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),W=In("obsStatic",x.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Tn=In("entityStatic",x.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Vn=In("sceneParams",x.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ie=In("ptXyz",x.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Qn=In("obsEval",x.obsEvalBytes,GPUBufferUsage.STORAGE),je=In("obsJy",x.obsJyBytes,GPUBufferUsage.STORAGE),ze=In("obsS",x.obsSBytes,GPUBufferUsage.STORAGE),Jn=In("wgStats",x.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ye=In("ptPtr",x.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Oe=In("ptNormal",x.ptNormalBytes,GPUBufferUsage.STORAGE),Ze=In("ptVinv",x.ptVinvBytes,GPUBufferUsage.STORAGE),Je=In("imgObsList",x.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),yt=In("camObsList",x.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Fe=In("camChunks",x.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ot=In("outY",x.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Xe=In("inY",x.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),xe=In("poseBlocks",x.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),yr=In("diagY",x.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),we=In("camPartials",x.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Yt=In("camBlockPartials",x.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Nt=In("deltaX",x.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Re=In("wgStatsStage",x.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),un=In("wgStatsStage2",x.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),it=In("outYStage",x.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Bt=In("poseBlocksStage",x.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ct=In("diagYStage",x.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),bt=In("camPartialsStage",x.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),st=In("camBlockPartialsStage",x.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),wt=In("deltaXStage",x.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Qe=In("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),at=In("pcgScalars",x.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ut=In("pcgScalarsStage",x.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ge=In("pcgXRZ",x.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Tt=In("pcgXRZStage",x.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Pt=In("pcgBlocks",x.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),St=In("pcgBlockData",x.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Xt=In("rhsY",x.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),nt=In("pcgIndirect",x.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),ue=new Uint32Array(16),Et=new Uint32Array([o,v,I,Xr]),It=new Float32Array(8),qt=new Float32Array(8),Le=new Float32Array(Math.max(4,o*4)),Wt=new Uint32Array(Math.max(4,v*4)),ir=new Float32Array(Math.max(4,S));n.queue.writeBuffer(Qe,0,Et),ft(n,W,le.obsStaticBufData),ft(n,Tn,le.entityStaticData),ft(n,Ye,le.ptPtrU32),ft(n,Je,E),ft(n,yt,M),I>0&&ft(n,Fe,N);const ae=(J,fn)=>pi(n,J,fn),ge=ae(t.evalObs,[[0,X],[1,W],[2,Tn],[3,Vn],[4,ie],[5,Qn],[7,je],[11,Jn]]),Ut=ae(t.reducePoints,[[0,X],[12,Ye],[6,Qn],[13,Oe],[9,ze],[11,Jn]]),sr=ae(t.invertPointsAndRhsObs,[[0,X],[12,Ye],[14,Oe],[6,Qn],[15,Ze],[9,ze],[11,Jn]]),Tr=ae(t.buildPoseBlocks,[[0,X],[2,Tn],[17,Je],[1,W],[8,je],[23,yr]]),Ur=ae(t.buildPoseSchurBlocks,[[0,X],[2,Tn],[17,Je],[1,W],[6,Qn],[8,je],[16,Ze],[22,xe]]),br=ae(t.buildCamBlocksChunked,[[0,X],[19,Fe],[2,Tn],[18,yt],[1,W],[8,je],[26,Yt]]),ar=ae(t.reducePoses,[[0,X],[2,Tn],[17,Je],[1,W],[10,ze],[8,je],[20,ot]]),Ht=ae(t.reduceCamsChunked,[[0,X],[19,Fe],[18,yt],[2,Tn],[1,W],[10,ze],[8,je],[24,we]]),vr=ae(t.schurMatVecPoints,[[0,X],[12,Ye],[1,W],[2,Tn],[8,je],[6,Qn],[16,Ze],[27,Xe],[9,ze]]),Dr=ae(t.backSubstituteX,[[0,X],[12,Ye],[1,W],[2,Tn],[8,je],[6,Qn],[16,Ze],[35,Ge],[29,Nt]]),cr=ae(t.evalModelChange,[[0,X],[1,W],[2,Tn],[6,Qn],[8,je],[30,Nt],[35,Ge],[11,Jn]]),xr=ae(t.evalTrialCost,[[0,X],[1,W],[2,Tn],[3,Vn],[4,ie],[30,Nt],[6,Qn],[11,Jn]]),Ae=ae(t.pcgInitSetup,[[31,Qe],[32,at],[34,Ge],[39,nt]]),Ne=ae(t.pcgApplyBlocks,[[31,Qe],[33,at],[34,Ge],[36,Pt],[37,St]]),mt=ae(t.pcgInitDot,[[31,Qe],[32,at],[34,Ge],[28,Xe],[39,nt]]),Kt=ae(t.pcgFoldApAndDot,[[31,Qe],[2,Tn],[19,Fe],[27,Xe],[32,at],[34,Ge],[21,ot],[25,we],[39,nt]]),wr=ae(t.pcgStepPrimal,[[31,Qe],[32,at],[34,Ge],[27,Xe],[38,Xt],[39,nt]]),lr=ae(t.pcgStepBeta,[[31,Qe],[32,at],[35,Ge],[28,Xe],[39,nt]]),gt=async J=>{if(J.length===0)return;const fn=J.map(Gn=>Gn.buf.mapAsync(GPUMapMode.READ,0,Gn.bytes)),re=(await Promise.allSettled(fn)).find(Gn=>Gn.status==="rejected");try{if(re)throw re.reason;for(const Gn of J)Gn.dst.set(new Float32Array(Gn.buf.getMappedRange(0,Gn.bytes)))}finally{for(const Gn of J)try{Gn.buf.unmap()}catch{}}},Pr=J=>{if(o!==0){for(let fn=0;fn<o;fn++)J[fn]=T[fn];if(I>0){for(let fn=0;fn<e.numCameras;fn++){const Mn=w[fn].length;if(Mn===0)continue;const re=A[fn];for(let Gn=0;Gn<Mn;Gn++)J[re+Gn]=0}for(let fn=0;fn<I;fn++){const Mn=L[fn],re=w[Mn].length,Gn=A[Mn],Pe=fn*Ot;for(let ve=0;ve<re;ve++)J[Gn+ve]+=tn[Pe+ve]}}}},T=new Float32Array(Math.max(1,o)),Z=new Float32Array(Math.max(1,o)),tn=new Float32Array(Math.max(1,I*Ot)),vn=new Float32Array(Math.max(1,I*gr)),bn=new Float32Array(Math.max(1,h)),an=new Float32Array(D*4),wn=new Float32Array(D*4),_n=new Float32Array(a*4),gn=new Float64Array(o),On=new Float64Array(o),G=new Float64Array(o),en=new Float64Array(o),nn=new Float64Array(o),mn=new Float64Array(o),on=new Float64Array(o),kn=new Float64Array(h),dn=new Float64Array(h),Pn=new Float64Array(e.numImages*6),En=new Uint8Array(e.numImages),zn=new Float64Array(P),Xn=new Float64Array(P),rn=new Float64Array(e.numCameras*Ln),An=new Uint8Array(e.numCameras),Wn=async()=>{Bi(e,O,V,H,$,Q,me,U,a,K,Y,B,ee),n.queue.writeBuffer(Vn,0,me),n.queue.writeBuffer(ie,0,ee),n.queue.writeBuffer(X,0,Un);const J=n.createCommandEncoder(),fn=J.beginComputePass();fn.setPipeline(t.evalObs.pipeline),fn.setBindGroup(0,ge),fn.dispatchWorkgroups(C),fn.end(),J.copyBufferToBuffer(Jn,0,Re,0,C*16);const Mn=J.beginComputePass();Mn.setPipeline(t.reducePoints.pipeline),Mn.setBindGroup(0,Ut),Mn.dispatchWorkgroups(_),o>0&&e.numImages>0&&(Mn.setPipeline(t.buildPoseBlocks.pipeline),Mn.setBindGroup(0,Tr),Mn.dispatchWorkgroups(e.numImages)),o>0&&I>0&&(Mn.setPipeline(t.buildCamBlocksChunked.pipeline),Mn.setBindGroup(0,br),Mn.dispatchWorkgroups(I)),Mn.end(),J.copyBufferToBuffer(Jn,0,un,0,_*16);const re=[{buf:Re,bytes:C*16,dst:an},{buf:un,bytes:_*16,dst:wn}];if(o>0){const xn=J.beginComputePass();e.numImages>0&&(xn.setPipeline(t.reducePoses.pipeline),xn.setBindGroup(0,ar),xn.dispatchWorkgroups(e.numImages)),I>0&&(xn.setPipeline(t.reduceCamsChunked.pipeline),xn.setBindGroup(0,Ht),xn.dispatchWorkgroups(I)),xn.end(),J.copyBufferToBuffer(yr,0,Ct,0,o*4),re.push({buf:Ct,bytes:o*4,dst:Z}),J.copyBufferToBuffer(ot,0,it,0,o*4),re.push({buf:it,bytes:o*4,dst:T}),I>0&&(J.copyBufferToBuffer(Yt,0,st,0,I*gr*4),re.push({buf:st,bytes:I*gr*4,dst:vn}),J.copyBufferToBuffer(we,0,bt,0,I*Ot*4),re.push({buf:bt,bytes:I*Ot*4,dst:tn}))}n.queue.submit([J.finish()]),await gt(re);let Gn=0,Pe=0,ve=0;for(let xn=0;xn<C;xn++)Gn+=an[xn*4],Pe+=an[xn*4+1],ve+=an[xn*4+3];if(!Number.isFinite(Gn))return null;let Rn=0;for(let xn=0;xn<_;xn++){const oe=wn[xn*4+2];oe>Rn&&(Rn=oe)}if(o>0){for(let xn=0;xn<o;xn++)On[xn]=Z[xn];if(I>0){zn.fill(0);for(let xn=0;xn<I;xn++){const oe=L[xn],jn=w[oe].length,_e=k[oe],Ve=xn*gr;let ct=0;for(let cn=0;cn<jn;cn++)for(let de=0;de<=cn;de++)zn[_e+cn*jn+de]+=vn[Ve+ct],ct+=1}for(let xn=0;xn<e.numCameras;xn++){const oe=w[xn].length;if(oe===0)continue;const jn=A[xn],_e=k[xn];for(let Ve=0;Ve<oe;Ve++)On[jn+Ve]=zn[_e+Ve*oe+Ve]}}Pr(gn);for(let xn=0;xn<o;xn++){const oe=Math.abs(gn[xn]);oe>Rn&&(Rn=oe)}}return{cost:Gn,meanErr:ve>0?Pe/ve:0,maxGrad:Rn}},qn=()=>{dn.set(kn);for(let J=0;J<e.numImages;J++){const fn=d[J];if(fn===0)continue;const Mn=g[J],re=b[J];for(let Gn=0;Gn<fn;Gn++){const Pe=dn[re+Gn*fn+Gn]+G[Mn+Gn];on[Mn+Gn]=Pe>1e-12&&Number.isFinite(Pe)?1/Pe:on[Mn+Gn]}En[J]=yo(dn,re,Pn,J*6,fn,G,Mn)?1:0}if(zn.length>0){Xn.set(zn);for(let J=0;J<e.numCameras;J++){const fn=w[J].length;if(fn===0)continue;const Mn=A[J],re=k[J];An[J]=yo(Xn,re,rn,J*Ln,fn,G,Mn)?1:0}}},Dn=async()=>{let J=0;for(let Rn=0;Rn<o;Rn++){const xn=On[Rn]+G[Rn];on[Rn]=xn>1e-12?1/xn:1;const oe=Math.abs(nn[Rn]);if(!Number.isFinite(oe))return-1;oe>J&&(J=oe)}if(J===0)return mn.fill(0),0;let fn=0;for(let Rn=0;Rn<o;Rn++){const xn=nn[Rn]/J;fn+=xn*xn}const Mn=J*Math.sqrt(fn);if(!Number.isFinite(Mn)||Mn<=1e-12)return mn.fill(0),0;const re=1/Mn;for(let Rn=0;Rn<o;Rn++){const xn=nn[Rn]*re;T[Rn]=xn,Le[Rn*4]=0,Le[Rn*4+1]=xn,Le[Rn*4+2]=0,Le[Rn*4+3]=G[Rn]}qn();const Gn=hi(e.numImages,e.numCameras,s,En,dn,Pn,An,Xn,rn,on,Wt,ir);v>0&&(ft(n,Pt,Wt.subarray(0,v*4)),ft(n,St,ir.subarray(0,Math.max(4,Gn))));const Pe=go*go;It.fill(0),It[3]=Pe,ft(n,at,It),ft(n,Ge,Le.subarray(0,o*4)),ft(n,Xt,T.subarray(0,o)),ue[0]=_,ue[1]=1,ue[2]=1,ue[3]=0,ue[4]=e.numImages,ue[5]=1,ue[6]=1,ue[7]=0,ue[8]=I,ue[9]=1,ue[10]=1,ue[11]=0,ue[12]=j,ue[13]=1,ue[14]=1,ue[15]=e.numImages,ft(n,nt,ue);for(let Rn=0;Rn<Xr;Rn+=po){const xn=Math.min(po,Xr-Rn),oe=n.createCommandEncoder(),jn=oe.beginComputePass();Rn===0&&(jn.setPipeline(t.pcgInitSetup.pipeline),jn.setBindGroup(0,Ae),jn.dispatchWorkgroups(1),j>0&&(jn.setPipeline(t.pcgApplyBlocks.pipeline),jn.setBindGroup(0,Ne),jn.dispatchWorkgroupsIndirect(nt,48)),jn.setPipeline(t.pcgInitDot.pipeline),jn.setBindGroup(0,mt),jn.dispatchWorkgroups(1));for(let _e=0;_e<xn;_e++)jn.setPipeline(t.schurMatVecPoints.pipeline),jn.setBindGroup(0,vr),jn.dispatchWorkgroupsIndirect(nt,0),e.numImages>0&&(jn.setPipeline(t.reducePoses.pipeline),jn.setBindGroup(0,ar),jn.dispatchWorkgroupsIndirect(nt,16)),I>0&&(jn.setPipeline(t.reduceCamsChunked.pipeline),jn.setBindGroup(0,Ht),jn.dispatchWorkgroupsIndirect(nt,32)),jn.setPipeline(t.pcgFoldApAndDot.pipeline),jn.setBindGroup(0,Kt),jn.dispatchWorkgroups(1),jn.setPipeline(t.pcgStepPrimal.pipeline),jn.setBindGroup(0,wr),jn.dispatchWorkgroups(1),j>0&&(jn.setPipeline(t.pcgApplyBlocks.pipeline),jn.setBindGroup(0,Ne),jn.dispatchWorkgroupsIndirect(nt,48)),jn.setPipeline(t.pcgStepBeta.pipeline),jn.setBindGroup(0,lr),jn.dispatchWorkgroups(1);if(jn.end(),oe.copyBufferToBuffer(at,0,ut,0,32),n.queue.submit([oe.finish()]),await gt([{buf:ut,bytes:32,dst:qt}]),qt[4]>.5)break}if(!Number.isFinite(qt[7])||qt[7]>.5)return-1;const ve=n.createCommandEncoder();ve.copyBufferToBuffer(Ge,0,Tt,0,o*16),n.queue.submit([ve.finish()]),await gt([{buf:Tt,bytes:o*16,dst:Le}]);for(let Rn=0;Rn<o;Rn++){const xn=Le[Rn*4]*Mn;if(!Number.isFinite(xn))return-1;mn[Rn]=xn}return Mn},Sn=l.refineFocalLength||l.refinePrincipalPoint||l.refineExtraParams,Cn=new Uint8Array(e.numCameras);if(Sn)for(let J=0;J<e.numCameras;J++)w[J].length===0||l.constantCamera?.[J]||Vt(H,J,e.cameraModel[J],e.cameraWidth[J],e.cameraHeight[J])&&(Cn[J]=1);let Nn=await Wn();if(!Nn)return null;if(Nn.maxGrad<=r)return{iterations:0,initialCost:Fn,finalCost:Fn,numObservations:c,meanReprojErrorPx:hn.meanErr,converged:!0};let yn=1e4,Bn=2,ln=0,te=0,Be=0,Te=!1;for(;te<l.maxIterations;){te+=1,he[6]=1/yn,n.queue.writeBuffer(X,0,Un);let J=n.createCommandEncoder(),fn=J.beginComputePass();fn.setPipeline(t.invertPointsAndRhsObs.pipeline),fn.setBindGroup(0,sr),fn.dispatchWorkgroups(_),fn.end(),J.copyBufferToBuffer(Jn,0,Re,0,_*16);const Mn=[{buf:Re,bytes:_*16,dst:an}];if(o>0){const cn=J.beginComputePass();e.numImages>0&&(cn.setPipeline(t.buildPoseSchurBlocks.pipeline),cn.setBindGroup(0,Ur),cn.dispatchWorkgroups(e.numImages),cn.setPipeline(t.reducePoses.pipeline),cn.setBindGroup(0,ar),cn.dispatchWorkgroups(e.numImages)),I>0&&(cn.setPipeline(t.reduceCamsChunked.pipeline),cn.setBindGroup(0,Ht),cn.dispatchWorkgroups(I)),cn.end(),h>0&&(J.copyBufferToBuffer(xe,0,Bt,0,h*4),Mn.push({buf:Bt,bytes:h*4,dst:bn})),J.copyBufferToBuffer(ot,0,it,0,o*4),Mn.push({buf:it,bytes:o*4,dst:T}),I>0&&(J.copyBufferToBuffer(we,0,bt,0,I*Ot*4),Mn.push({buf:bt,bytes:I*Ot*4,dst:tn}))}n.queue.submit([J.finish()]),await gt(Mn);let re=!1;for(let cn=0;cn<_;cn++)if(an[cn*4+3]>.5){re=!0;break}if(re){if(ln+=1,yn/=Bn,Bn*=2,ln>=10||yn<1e-32)break;continue}if(o>0){if(h>0)for(let cn=0;cn<h;cn++)kn[cn]=bn[cn];Pr(en);for(let cn=0;cn<o;cn++)G[cn]=mr(On[cn])/yn,nn[cn]=-gn[cn]+en[cn]}const Gn=o===0?0:await Dn();if(Gn<0){if(ln+=1,yn/=Bn,Bn*=2,ln>=10||yn<1e-32)break;continue}he[8]=Gn,n.queue.writeBuffer(X,0,Un),J=n.createCommandEncoder(),fn=J.beginComputePass(),fn.setPipeline(t.backSubstituteX.pipeline),fn.setBindGroup(0,Dr),fn.dispatchWorkgroups(_),fn.end(),fn=J.beginComputePass(),fn.setPipeline(t.evalModelChange.pipeline),fn.setBindGroup(0,cr),fn.dispatchWorkgroups(C),fn.end(),J.copyBufferToBuffer(Jn,0,un,0,C*16),n.queue.submit([J.finish()]),await gt([{buf:un,bytes:C*16,dst:wn}]);let Pe=!1,ve=0,Rn=0;for(let cn=0;cn<C;cn++){if(wn[cn*4+3]>.5){Pe=!0;break}ve+=wn[cn*4],Rn+=wn[cn*4+1]}if(Pe){if(ln+=1,yn/=Bn,Bn*=2,ln>=10||yn<1e-32)break;continue}ln=0;const xn=-(ve+.5*Rn);sn.set(O),pn.set(V),Hn.set(H);for(let cn=0;cn<e.numImages;cn++){if(!u[cn])continue;const de=cn*6,Me=m[de],pe=m[de+1],Kn=m[de+2],ke=Me>=0?mn[Me]:0,ht=pe>=0?mn[pe]:0,Ce=Kn>=0?mn[Kn]:0;(ke!==0||ht!==0||Ce!==0)&&to(ke,ht,Ce,O,cn*9,sn,cn*9);const ne=m[de+3],ce=m[de+4],Zn=m[de+5];ne>=0&&(pn[cn*3]+=mn[ne]),ce>=0&&(pn[cn*3+1]+=mn[ce]),Zn>=0&&(pn[cn*3+2]+=mn[Zn])}for(let cn=0;cn<e.numCameras;cn++){const de=w[cn];for(let Me=0;Me<de.length;Me++){const pe=de[Me],Kn=y[cn*Ln+pe];Kn>=0&&(Hn[cn*Ln+pe]+=mn[Kn])}}let oe=!1;if(Sn){for(let cn=0;cn<e.numCameras;cn++)if(!(w[cn].length===0||l.constantCamera?.[cn]||Cn[cn])&&Vt(Hn,cn,e.cameraModel[cn],e.cameraWidth[cn],e.cameraHeight[cn])){oe=!0;break}}if(oe){if(yn/=Bn,Bn*=2,yn<1e-32)break;continue}ko(e,sn,pn,Hn,$,Q,me),n.queue.writeBuffer(Vn,0,me),J=n.createCommandEncoder(),fn=J.beginComputePass(),fn.setPipeline(t.evalTrialCost.pipeline),fn.setBindGroup(0,xr),fn.dispatchWorkgroups(C),fn.end(),J.copyBufferToBuffer(Jn,0,Re,0,C*16),n.queue.submit([J.finish()]),await gt([{buf:Re,bytes:C*16,dst:an}]);let jn=0,_e=!1;for(let cn=0;cn<C;cn++){if(an[cn*4+3]>.5){_e=!0;break}jn+=an[cn*4]}if(_e||!Number.isFinite(jn)){if(yn/=Bn,Bn*=2,yn<1e-32)break;continue}const Ve=Nn.cost-jn,ct=xn>0?Ve/xn:-1;if(ct>.001){const cn=n.createCommandEncoder();cn.copyBufferToBuffer(Nt,0,wt,0,a*16),n.queue.submit([cn.finish()]),await gt([{buf:wt,bytes:a*16,dst:_n}]);let de=!0;for(let ke=0;ke<a;ke++){const ht=U[ke*3]+_n[ke*4],Ce=U[ke*3+1]+_n[ke*4+1],ne=U[ke*3+2]+_n[ke*4+2];if(!Number.isFinite(ht)||!Number.isFinite(Ce)||!Number.isFinite(ne)){de=!1;break}fe[ke*3]=ht,fe[ke*3+1]=Ce,fe[ke*3+2]=ne}if(!de)return null;Be+=1,O.set(sn),V.set(pn),H.set(Hn),U.set(fe);const Me=Math.abs(Ve)<=l.functionTolerance*Math.max(1e-12,Nn.cost);if(Me||te>=l.maxIterations){Me&&(Te=!0);break}if(Nn=await Wn(),!Nn)return null;const pe=2*ct-1,Kn=Math.max(1/3,1-pe*pe*pe);if(yn=Math.min(yn/Kn,1e16),Bn=2,Nn.maxGrad<=r){Te=!0;break}}else if(yn/=Bn,Bn*=2,yn<1e-32)break}const qe=new Float64Array(R);if(Be>0){for(let J=0;J<e.numImages;J++){if(!u[J])continue;const fn=J*9,Mn=J*3;qe[Mn]=V[Mn]-(O[fn]*K+O[fn+1]*Y+O[fn+2]*B),qe[Mn+1]=V[Mn+1]-(O[fn+3]*K+O[fn+4]*Y+O[fn+5]*B),qe[Mn+2]=V[Mn+2]-(O[fn+6]*K+O[fn+7]*Y+O[fn+8]*B)}e.rotation.set(O),e.translation.set(qe),Sn&&(e.cameraParams.set(H),e.raysDirty=!0);for(let J=0;J<a;J++){const fn=f[J]*3;e.xyz[fn]=U[J*3],e.xyz[fn+1]=U[J*3+1],e.xyz[fn+2]=U[J*3+2]}}const We=bo(e,s,O,qe,H,U);return{iterations:te,initialCost:Fn,finalCost:We.cost,numObservations:c,meanReprojErrorPx:We.meanErr,converged:Te}}catch{return null}finally{for(const X of Se)try{X.destroy()}catch{}}}function qr(n,e,i,l){const t=i*9,r=l*9,s=i*3,f=l*3,a=n[r]*e[f]+n[r+3]*e[f+1]+n[r+6]*e[f+2],c=n[r+1]*e[f]+n[r+4]*e[f+1]+n[r+7]*e[f+2],o=n[r+2]*e[f]+n[r+5]*e[f+1]+n[r+8]*e[f+2],u=e[s]-(n[t]*a+n[t+1]*c+n[t+2]*o),p=e[s+1]-(n[t+3]*a+n[t+4]*c+n[t+5]*o),m=e[s+2]-(n[t+6]*a+n[t+7]*c+n[t+8]*o),g=Math.abs(u),d=Math.abs(p),b=Math.abs(m);let h=0,E=g;return d>E&&(E=d,h=1),b>E&&(E=b,h=2),{maxAbs:E,argMax:h,norm:Math.hypot(u,p,m)}}function At(n,e,i,l,t,r){const s=new Uint8Array(n),f=[],a=new Map;for(let m=0;m<n;m++){if(!i[m])continue;const g=e[m];if(g<0)continue;let d=a.get(g);d||(d=[],a.set(g,d)),d.push(m)}const c=r instanceof Int32Array,o=r!==void 0&&(c?r.length>0:r.size>0),u=m=>{if(m.length===0)return null;let g=m[0].norm;if(m.length>1){const E=m.map(y=>y.norm).sort((y,A)=>y-A),w=E.length>>>1;g=(E.length&1)===1?E[w]:.5*(E[w-1]+E[w])}const d=Math.max(1e-6,g*.25);let b=m[0],h=b.cov*Math.min(1,b.norm/d);for(let E=1;E<m.length;E++){const w=m[E],y=w.cov*Math.min(1,w.norm/d);y>h&&(h=y,b=w)}return{first:b.first,second:b.second,axis:b.axis}},p=new Map;if(o&&!c)for(const[m,g]of r.entries()){if(g<=0)continue;const d=Math.floor(m/n),b=m-d*n;if(d<0||b<0||d>=n||b>=n||d===b||!i[d]||!i[b])continue;const h=e[d];if(h<0||e[b]!==h)continue;const E=qr(l,t,b,d);if(E.maxAbs<=1e-9)continue;let w=p.get(h);w||(w=[],p.set(h,w)),w.push({first:d,second:b,axis:E.argMax,cov:g,norm:E.norm})}for(const[m,g]of a.entries()){if(g.length<2)continue;let d=g[0],b=-1,h=0,E=-1;if(o)if(c){const w=[];for(let A=0;A<g.length;A++){const k=g[A];for(let P=A+1;P<g.length;P++){const M=g[P],N=qr(l,t,M,k);if(N.maxAbs<=1e-9)continue;const L=k*n+M,I=r[L];I>0?w.push({first:k,second:M,axis:N.argMax,cov:I,norm:N.norm}):N.norm*1e-6>E&&(E=N.norm*1e-6,d=k,b=M,h=N.argMax)}}const y=u(w);y&&(d=y.first,b=y.second,h=y.axis)}else{const w=p.get(m),y=w?u(w):null;y&&(d=y.first,b=y.second,h=y.axis)}if(b<0){d=g[0];for(let w=1;w<g.length;w++){const y=g[w],A=qr(l,t,y,d);if(A.maxAbs>1e-9){b=y,h=A.argMax;break}}}s[d]=1,b>=0&&f.push({image:b,axis:h})}return{constantPose:s,fixedTranslation:f}}function jo(n,e,i,l,t,r){return At(n,e,i,l,t,r)}const Ei=6,Fi=3,Wr=12,Nr=12;function Or(n){return{cameraParams:n.cameraParams.slice(),registered:n.registered.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),pointOf:n.pointOf.slice(),pointCount:n.pointCount,xyz:n.xyz.slice(),rgb:n.rgb.slice(),hasColor:n.hasColor.slice(),alive:n.alive.slice()}}function Rt(n,e){n.cameraParams=e.cameraParams.slice(),n.registered=e.registered.slice(),n.rotation=e.rotation.slice(),n.translation=e.translation.slice(),n.pointOf=e.pointOf.slice(),n.pointCount=e.pointCount,n.xyz=e.xyz.slice(),n.rgb=e.rgb.slice(),n.hasColor=e.hasColor.slice(),n.alive=e.alive.slice(),n.raysDirty=!0}function ki(n,e,i){const l=e*Ln;if(i===Yn.SIMPLE_RADIAL){const t=n[l+3];return t===0||!Number.isFinite(t)?null:{k1:t}}if(i===Yn.RADIAL){const t=n[l+3],r=n[l+4];return t===0&&r===0||!Number.isFinite(t)||!Number.isFinite(r)?null:{k1:t,k2:r}}if(i===Yn.OPENCV){const t=n[l+4],r=n[l+5],s=n[l+6],f=n[l+7];return t===0&&r===0&&s===0&&f===0||!Number.isFinite(t)||!Number.isFinite(r)||!Number.isFinite(s)||!Number.isFinite(f)?null:{k1:t,k2:r,p1:s,p2:f}}if(i===Yn.FULL_OPENCV){const t=n[l+4],r=n[l+5],s=n[l+6],f=n[l+7],a=n[l+8],c=n[l+9],o=n[l+10],u=n[l+11];return t===0&&r===0&&s===0&&f===0&&a===0&&c===0&&o===0&&u===0||!Number.isFinite(t)||!Number.isFinite(r)||!Number.isFinite(s)||!Number.isFinite(f)||!Number.isFinite(a)||!Number.isFinite(c)||!Number.isFinite(o)||!Number.isFinite(u)?null:{k1:t,k2:r,p1:s,p2:f,k3:a,k4:c,k5:o,k6:u}}return null}function so(n){const e=[],i=n.pixelCenterOffset;for(let l=0;l<n.numImages;l++){if(!n.registered[l])continue;const t=l*9,r=l*3,s=n.imageCamera[l],f=n.cameraModel[s],[a,c,o,u]=eo(n.cameraParams,s,f),p=ki(n.cameraParams,s,f),m=n.cameraWidth[s],g=n.cameraHeight[s];e.push({uuid:n.imageUuids[l],...m>0&&g>0?{width:m,height:g}:{},R:[[n.rotation[t],n.rotation[t+1],n.rotation[t+2]],[n.rotation[t+3],n.rotation[t+4],n.rotation[t+5]],[n.rotation[t+6],n.rotation[t+7],n.rotation[t+8]]],t:[n.translation[r],n.translation[r+1],n.translation[r+2]],K:{fx:a,fy:c,cx:o-i,cy:u-i},groupKey:String(n.cameraIds[s]),modelKind:f,...p?{distortion:p}:{}})}return e}function _o(n){const e=rt(n),{obsKp:i,ptPtr:l}=e,t=n.pixelCenterOffset,r=new Int32Array(n.numImages).fill(-1),s=[];for(let I=0;I<n.numImages;I++)n.registered[I]&&(r[I]=s.length,s.push(n.imageUuids[I]));let f=0,a=0;for(let I=0;I<n.pointCount;I++){if(!n.alive[I])continue;let F=0;for(let C=l[I];C<l[I+1];C++)r[n.imageOf[i[C]]]>=0&&(F+=1);F<2||(f+=1,a+=F)}const c=new Float64Array(f*3),o=new Uint8Array(f*3),u=new Uint8Array(f),p=new Float32Array(f),m=new Uint32Array(f),g=new Uint32Array(a),d=new Uint32Array(a),b=new Float32Array(a),h=new Float32Array(a),E=new Float64Array(2),{rotation:w,translation:y,cameraParams:A,cameraModel:k,imageCamera:P,xy:M}=n;let N=0,L=0;for(let I=0;I<n.pointCount;I++){if(!n.alive[I])continue;const F=l[I],C=l[I+1];let _=0;for(let x=F;x<C;x++)r[n.imageOf[i[x]]]>=0&&(_+=1);if(_<2)continue;const D=n.xyz[I*3],z=n.xyz[I*3+1],v=n.xyz[I*3+2];c[N*3]=D,c[N*3+1]=z,c[N*3+2]=v,o[N*3]=n.rgb[I*3],o[N*3+1]=n.rgb[I*3+1],o[N*3+2]=n.rgb[I*3+2],u[N]=n.hasColor[I],m[N]=_;let S=0,j=0;for(let x=F;x<C;x++){const O=i[x],R=n.imageOf[O],H=r[R];if(H<0)continue;g[L]=H,d[L]=O-n.imageOffset[R];const U=M[O*2],K=M[O*2+1];b[L]=U-t,h[L]=K-t,L+=1;const Y=R*9,B=R*3,V=w[Y]*D+w[Y+1]*z+w[Y+2]*v+y[B],$=w[Y+3]*D+w[Y+4]*z+w[Y+5]*v+y[B+1],Q=w[Y+6]*D+w[Y+7]*z+w[Y+8]*v+y[B+2];if(Q>Ee){const hn=P[R];if(Lt(A,hn,k[hn],V,$,Q,E,0)){const Fn=Math.hypot(E[0]-U,E[1]-K);Number.isFinite(Fn)&&(S+=Fn,j+=1)}}}p[N]=j>0?S/j:0,N+=1}return{pos:c,col:o,colorMask:u,errors:p,viewUuids:s,vcount:m,vcam:g,vkp:d,vx:b,vy:h}}function Oo(n){const e=so(n);let i=0;for(let s=0;s<n.pointCount;s++)n.alive[s]&&(i+=1);const l=new Float64Array(i*3),t=new Uint8Array(i*3);let r=0;for(let s=0;s<n.pointCount;s++)n.alive[s]&&(l[r*3]=n.xyz[s*3],l[r*3+1]=n.xyz[s*3+1],l[r*3+2]=n.xyz[s*3+2],t[r*3]=n.rgb[s*3],t[r*3+1]=n.rgb[s*3+1],t[r*3+2]=n.rgb[s*3+2],r+=1);return{cameras:e,pos:l,col:t}}function De(n){let e=0;for(let i=0;i<n.numImages;i++)e+=n.registered[i];return e}function xt(n,e){const i=new Uint8Array(n.numImages);for(let l=0;l<n.numKeypoints;l++){const t=n.pointOf[l];if(t<0||!n.alive[t])continue;const r=n.imageOf[l];n.registered[r]&&(e&&!e[r]||(i[r]=1))}return i}const Cr=64;function tr(n,e){const i=e??rt(n),{obsKp:l,ptPtr:t}=i,{imageOf:r,registered:s,alive:f,pointOf:a}=n,c=n.numImages,o=c<=1024,u=o?new Int32Array(c*c):null,p=o?null:new Map,m=[];for(let g=0;g<n.pointCount;g++){if(!f[g])continue;const d=t[g],b=t[g+1];m.length=0;for(let E=d;E<b;E++){const w=l[E];if(e&&a[w]!==g)continue;const y=r[w];s[y]&&m.push(y)}const h=m.length;if(!(h<2)){if(h>Cr){const E=h/Cr;for(let w=0;w<Cr;w++){const y=m[Math.floor(w*E)];for(let A=w+1;A<Cr;A++){const k=m[Math.floor(A*E)];if(y===k)continue;const P=y<k?y:k,M=y<k?k:y,N=P*c+M;u!==null?u[N]+=1:p.set(N,(p.get(N)??0)+1)}}continue}for(let E=0;E<h;E++){const w=m[E];for(let y=E+1;y<h;y++){const A=m[y];if(w===A)continue;const k=w<A?w:A,P=w<A?A:w,M=k*c+P;u!==null?u[M]+=1:p.set(M,(p.get(M)??0)+1)}}}}return u??p}function rr(n,e){const i=new Int32Array(n.numCameras);for(let r=0;r<n.numImages;r++)n.registered[r]&&(e&&!e[r]||(i[n.imageCamera[r]]+=1));let l=!1;for(let r=0;r<n.numCameras;r++)if(i[r]<3){l=!0;break}if(!l)return;const t=new Uint8Array(n.numCameras);for(let r=0;r<n.numCameras;r++)i[r]<3&&(t[r]=1);return t}function or(n){for(let e=0;e<n.numCameras;e++)if(Vt(n.cameraParams,e,n.cameraModel[e],n.cameraWidth[e],n.cameraHeight[e]))return!0;return!1}function Mr(n){for(let e=0;e<n.cameraParams.length;e++)if(!Number.isFinite(n.cameraParams[e]))return!0;for(let e=0;e<n.numImages;e++){if(!n.registered[e])continue;const i=e*9;for(let t=0;t<9;t++)if(!Number.isFinite(n.rotation[i+t]))return!0;const l=e*3;for(let t=0;t<3;t++)if(!Number.isFinite(n.translation[l+t]))return!0}for(let e=0;e<n.pointCount;e++){if(!n.alive[e])continue;const i=e*3;if(!Number.isFinite(n.xyz[i])||!Number.isFinite(n.xyz[i+1])||!Number.isFinite(n.xyz[i+2]))return!0}return!1}function ji(n,e,i){const l=n.imageOffset[e],t=n.imageOffset[e+1],r=[],s=[];i.stamp.length<n.pointCount?(i.stamp=new Int32Array(Math.max(n.pointCount,i.stamp.length*2)),i.lastStamp=0):l<t&&l+1<=i.lastStamp&&(i.stamp.fill(0,0,n.pointCount),i.lastStamp=0);const f=i.stamp;for(let a=l;a<t;a++){const c=a+1,o=n.corrPtr[a],u=n.corrPtr[a+1];for(let p=o;p<u;p++){const m=n.corrTarget[p],g=n.imageOf[m];if(!n.registered[g])continue;const d=n.pointOf[m];d<0||!n.alive[d]||f[d]!==c&&(f[d]=c,r.push(a),s.push(d))}}return t>l&&(i.lastStamp=t),{kpIdx:r,ptId:s}}function Hr(n){let e=n-(n>>>1&1431655765);return e=(e&858993459)+(e>>>2&858993459),(e+(e>>>4)&252645135)*16843009>>>24}function Kr(n){let e=(n|n>>>1)&1431655765;return e=(e|e>>>1)&858993459,e=(e|e>>>2)&252645135,e=(e|e>>>4)&16711935,e=(e|e>>>8)&65535,e}function _i(n,e,i=Nr){const l=1<<Ei,t=new Uint32Array(128),r=[];for(let s=0;s<n.numImages;s++){if(n.registered[s]||e[s]>=Fi)continue;const f=n.imageOffset[s],a=n.imageOffset[s+1],c=n.imageCamera[s],o=Math.max(1,n.cameraWidth[c]||1e3),u=Math.max(1,n.cameraHeight[c]||1e3);let p=0;t.fill(0);for(let d=f;d<a;d++){const b=n.corrPtr[d],h=n.corrPtr[d+1];let E=!1;for(let w=b;w<h;w++){const y=n.corrTarget[w];if(!n.registered[n.imageOf[y]])continue;const A=n.pointOf[y];if(A>=0&&n.alive[A]){E=!0;break}}if(E){p+=1;const w=Math.max(0,Math.min(l-1,Math.floor(l*n.xy[d*2]/o))),y=Math.max(0,Math.min(l-1,Math.floor(l*n.xy[d*2+1]/u)));t[(y<<1)+(w>>>5)]|=1<<(w&31)}}if(p<i)continue;let m=0;for(let d=0;d<128;d++)m+=Hr(t[d]);let g=m*4096;m=0;for(let d=0;d<32;d++){const b=d*4,h=t[b]|t[b+2],E=t[b+1]|t[b+3],w=Kr(h)|Kr(E)<<16;t[d]=w,m+=Hr(w)}g+=m*1024;for(let d=16;d>=2;d>>>=1){m=0;for(let b=0;b<d;b++){const h=Kr(t[b*2]|t[b*2+1]);t[b]=h,m+=Hr(h)}g+=m*d*d}r.push({img:s,tried:e[s]>0,score:g})}return r.sort((s,f)=>s.tried!==f.tried?s.tried?1:-1:f.score-s.score),r.map(s=>s.img)}function Mo(n,e,i,l=Nr){const t=new Int32Array(n.numImages),r=new Int32Array(n.numCameras);for(let a=0;a<n.numImages;a++)n.registered[a]&&(r[n.imageCamera[a]]+=1);const s={stamp:new Int32Array(Math.max(64,n.pointCount)),lastStamp:0};let f=0;for(;;){const a=_i(n,t,l);let c=!1;for(const o of a){t[o]+=1;const{kpIdx:u,ptId:p}=ji(n,o,s);if(u.length<l)continue;const m=u.length,g=new Float64Array(m*3),d=new Float64Array(m*2);for(let O=0;O<m;O++){const R=p[O]*3;g[O*3]=n.xyz[R],g[O*3+1]=n.xyz[R+1],g[O*3+2]=n.xyz[R+2];const H=u[O]*2;d[O*2]=n.xy[H],d[O*2+1]=n.xy[H+1]}const b=n.imageCamera[o],h=n.cameraModel[b],E=Wo(g,d,m,n.cameraParams,b,h,Wr,500,o);if(!E||E.inlierCount<l)continue;const w=n.rotation.slice(o*9,o*9+9),y=n.translation.slice(o*3,o*3+3),A=n.cameraParams.slice(b*Ln,(b+1)*Ln);n.rotation.set(E.R,o*9),n.translation.set(E.t,o*3);const k=new Float64Array(E.inlierCount*3),P=new Float64Array(E.inlierCount*2);let M=0;for(let O=0;O<m;O++)E.inliers[O]&&(k[M*3]=g[O*3],k[M*3+1]=g[O*3+1],k[M*3+2]=g[O*3+2],P[M*2]=d[O*2],P[M*2+1]=d[O*2+1],M+=1);const N=r[b]===0||Vt(n.cameraParams,b,h,n.cameraWidth[b],n.cameraHeight[b]);let L=co(n,o,k,P,E.inlierCount,N&&e,N&&i,100);if(!L.ok||N&&Vt(n.cameraParams,b,h,n.cameraWidth[b],n.cameraHeight[b]))if(n.rotation.set(w,o*9),n.translation.set(y,o*3),n.cameraParams.set(A,b*Ln),N&&(e||i)){if(n.rotation.set(E.R,o*9),n.translation.set(E.t,o*3),L=co(n,o,k,P,E.inlierCount,!1,!1,100),!L.ok){n.rotation.set(w,o*9),n.translation.set(y,o*3),n.cameraParams.set(A,b*Ln);continue}}else continue;const I=new Set;for(let O=n.imageOffset[o];O<n.imageOffset[o+1];O++){const R=n.pointOf[O];R>=0&&n.alive[R]&&I.add(R)}const F=Wr*Wr,C=o*9,_=o*3,D=new Float64Array(2),z=[];for(let O=0;O<m;O++){const R=g[O*3],H=g[O*3+1],U=g[O*3+2],K=n.rotation[C]*R+n.rotation[C+1]*H+n.rotation[C+2]*U+n.translation[_],Y=n.rotation[C+3]*R+n.rotation[C+4]*H+n.rotation[C+5]*U+n.translation[_+1],B=n.rotation[C+6]*R+n.rotation[C+7]*H+n.rotation[C+8]*U+n.translation[_+2];if(!(B>Ee)||!Lt(n.cameraParams,b,h,K,Y,B,D,0))continue;const V=D[0]-d[O*2],$=D[1]-d[O*2+1],Q=V*V+$*$;Q>F||z.push({kp:u[O],p:p[O],errSq:Q})}z.sort((O,R)=>O.errSq-R.errSq);const v=new Set,S=new Set(I),j=[];for(let O=0;O<z.length;O++){const R=z[O];n.pointOf[R.kp]>=0||v.has(R.kp)||S.has(R.p)||(v.add(R.kp),S.add(R.p),j.push({kp:R.kp,p:R.p}))}if(j.length<l){n.rotation.set(w,o*9),n.translation.set(y,o*3),n.cameraParams.set(A,b*Ln);continue}n.registered[o]=1,r[b]+=1,n.raysDirty||Po(n,o);for(let O=0;O<j.length;O++){const R=j[O];n.pointOf[R.kp]=R.p}const x=new Uint8Array(n.numImages);x[o]=1,io(n,x),f+=1,c=!0;break}if(!c)break}return f}function Ro(n){const e=new Map;for(let i=0;i<n.numImages;i++){const l=n.component[i];if(l<0)continue;let t=e.get(l);t||(t=[],e.set(l,t)),t.push(i)}return[...e.values()]}function Lo(n){const e=new Map;for(let i=0;i<n.numImages;i++){const l=n.component[i];if(l<0)continue;const t=n.imageCamera[i];let r=e.get(t);r||(r=new Set,e.set(t,r)),r.add(l)}for(const i of e.values())if(i.size>1)return!0;return!1}function Rr(n,e,i,l,t,r,s){if(!(n<50)){if(l<Math.floor(i*.5))return`lost over 50% of registered cameras (${i} -> ${l})`;if(e<Math.floor(n*.25))return`lost over 75% of 3D points (${n} -> ${e})`;if(l<=i&&Number.isFinite(t)&&t>0&&Number.isFinite(r)&&r>Math.max(t*2.5+1,s*2))return`reprojection error exploded (${t.toFixed(2)}px -> ${r.toFixed(2)}px)`}}function Oi(n,e,i={}){const l=typeof performance<"u"?performance.now():Date.now(),t=no(e);n.maxAngleErrorRad=t.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=t.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=t.maxReprojectionErrorPx;const r=De(n),s=Ke(n).numPoints,f=Mt(n),a=or(n),c=Or(n),o=Ro(n),u=(t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams)&&Lo(n),p=u?!1:t.refineFocalLength,m=u?!1:t.refinePrincipalPoint,g=u?!1:t.refineExtraParams,d=Math.max(1,t.numRounds);let b=0,h=!1,E=null,w=0,y;const A=()=>{const F=rt(n);if(F.numLivePoints===0)return;nr(n,F);const C=tr(n,F);if(o.length===0){const _=xt(n),D=new Int32Array(n.numImages).fill(0),z=At(n.numImages,D,_,n.rotation,n.translation,C),v={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,existingCsr:F};$t(n,z,v)}else for(const _ of o){const D=new Uint8Array(n.numImages);let z=0;for(const x of _)n.registered[x]&&(D[x]=1,z+=1);if(z<2)continue;const v=xt(n,D),S=At(n.numImages,n.component,v,n.rotation,n.translation,C),j={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,includeImages:D,existingCsr:F};$t(n,S,j)}er(n,void 0,void 0,F)};for(let F=0;F<d;F++){if(i.signal?.aborted){h=!0;break}const C=F/d,_=1/d;if(i.onProgress?.({phase:"triangulation",round:F+1,totalRounds:d,progress:C+_*.1,message:`Round ${F+1}/${d}: triangulating tracks…`,registeredCameras:De(n),pointCount:Ke(n).numPoints}),n.corrTarget.length>0&&io(n),Ke(n).numPoints>0){n.corrTarget.length>0&&(jr(n),_r(n),Co(n));for(let S=0;S<t.numInnerIterations;S++){if(i.signal?.aborted){h=!0;break}const j=rt(n),x=j.numLivePoints,O=j.obsKp.length;nr(n,j),i.onProgress?.({phase:"refinement",round:F+1,totalRounds:d,progress:C+_*(.2+.6*((S+1)/Math.max(1,t.numInnerIterations))),message:`Round ${F+1}/${d}: bundle adjustment (${S+1}/${t.numInnerIterations})…`,registeredCameras:De(n),pointCount:x});const R=tr(n,j);if(o.length===0){const Y=xt(n),B=new Int32Array(n.numImages).fill(0),V=At(n.numImages,B,Y,n.rotation,n.translation,R),$=rr(n),Q={refineFocalLength:p,refinePrincipalPoint:m,refineExtraParams:g,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...$?{constantCamera:$}:{},existingCsr:j};$t(n,V,Q)}else for(const Y of o){const B=new Uint8Array(n.numImages);let V=0;for(const sn of Y)n.registered[sn]&&(B[sn]=1,V+=1);if(V<2)continue;const $=xt(n,B),Q=At(n.numImages,n.component,$,n.rotation,n.translation,R),hn=rr(n,B),Fn={refineFocalLength:p,refinePrincipalPoint:m,refineExtraParams:g,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...hn?{constantCamera:hn}:{},includeImages:B,existingCsr:j};$t(n,Q,Fn)}let H=0,U=0;n.corrTarget.length>0&&(H=jr(n),U=_r(n,H===0?j:void 0));const K=H+U+er(n,void 0,void 0,H===0&&U===0?j:void 0);if(O===0||K/O<t.minObservationChange)break}}if(h)break;if(t.registerUnposed&&n.corrTarget.length>0&&De(n)<n.numImages&&(d===1||F<d-1)){i.onProgress?.({phase:"registration",round:F+1,totalRounds:d,progress:C+_*.85,message:"Registering unposed images…",registeredCameras:De(n),pointCount:Ke(n).numPoints});const S=Mo(n,t.refineFocalLength,t.refineExtraParams,i.minRegInliers??Nr);d===1&&S>0&&A()}if(u){const S=rt(n);if(S.numLivePoints>0){nr(n,S);const j=xt(n),x=tr(n,S),O=jo(n.numImages,n.component,j,n.rotation,n.translation,x),R=rr(n),H={refineFocalLength:t.refineFocalLength,refinePrincipalPoint:t.refinePrincipalPoint,refineExtraParams:t.refineExtraParams,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...R?{constantCamera:R}:{},existingCsr:S};$t(n,O,H),er(n,void 0,void 0,S)}}const z=Ke(n),v=z.numPoints===0?"0 triangulated 3D points":Mr(n)?"non-finite pose or point coordinates":!a&&or(n)?"diverged camera intrinsics":Rr(s,z.numPoints,r,De(n),f,Mt(n),t.maxReprojectionErrorPx);if(!v)E=Or(n),w=F+1,b=F+1,i.onLiveSnapshot?.(Oo(n));else{E!==null?(Rt(n,E),b=w):(y=v,b=F+1);break}}i.onProgress?.({phase:"finalize",round:b,totalRounds:d,progress:1,message:h?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:De(n),pointCount:Ke(n).numPoints});const k=Ke(n);let P=!1;h?Rt(n,c):(y||(k.numPoints===0?y="0 triangulated 3D points":Mr(n)?y="non-finite pose or point coordinates":!a&&or(n)?y="diverged camera intrinsics":y=Rr(s,k.numPoints,r,De(n),f,Mt(n),t.maxReprojectionErrorPx)),y&&(E!==null?(Rt(n,E),b=w,y=void 0):(Rt(n,c),P=!0)));const M=Ke(n),N=Mt(n),L=(typeof performance<"u"?performance.now():Date.now())-l,I={roundsCompleted:b,initialRegistered:r,finalRegistered:De(n),initialPoints:s,finalPoints:M.numPoints,initialReprojErrorPx:f,meanReprojErrorPx:N,rolledBack:P,...y?{rollbackReason:y}:{},elapsedMs:L};return{status:h?"aborted":P?"rollback":"ok",cameras:so(n),points:_o(n),report:I}}async function Mi(n,e,i={}){const l=i.gpuDevice??null;if(!l||!Eo(n))return Oi(n,e,i);const t=typeof performance<"u"?performance.now():Date.now(),r=no(e);n.maxAngleErrorRad=r.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=r.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=r.maxReprojectionErrorPx;const s=De(n),f=Ke(n).numPoints,a=Mt(n),c=or(n),o=Or(n),u=Ro(n),p=(r.refineFocalLength||r.refinePrincipalPoint||r.refineExtraParams)&&Lo(n),m=p?!1:r.refineFocalLength,g=p?!1:r.refinePrincipalPoint,d=p?!1:r.refineExtraParams,b=Math.max(1,r.numRounds);let h=0,E=!1,w=null,y=0,A;const k=async(C,_)=>{let D=0;const z=new Uint8Array(n.numCameras);for(let x=0;x<n.numImages;x++)n.registered[x]&&(_.includeImages&&!_.includeImages[x]||(D+=1,z[n.imageCamera[x]]=1));let v=0;if(_.refineFocalLength||_.refinePrincipalPoint||_.refineExtraParams)for(let x=0;x<n.numCameras;x++)!z[x]||_.constantCamera?.[x]||(v+=Lr(n.cameraModel[x],_.refineFocalLength,_.refinePrincipalPoint,_.refineExtraParams).length);const S=Math.max(0,D*6-7)+v;let j=0;if(_.existingCsr)if(!_.includeImages)j=_.existingCsr.obsKp.length;else{const{obsKp:x}=_.existingCsr;for(let O=0;O<x.length;O++){const R=n.imageOf[x[O]];n.registered[R]&&_.includeImages[R]&&(j+=1)}}vi(j,S)&&await Ci(l,n,C,_)||$t(n,C,_)},P=async()=>{const C=rt(n);if(C.numLivePoints===0)return;nr(n,C);const _=tr(n,C);if(u.length===0){const D=xt(n),z=new Int32Array(n.numImages).fill(0),v=At(n.numImages,z,D,n.rotation,n.translation,_);await k(v,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,existingCsr:C})}else for(const D of u){const z=new Uint8Array(n.numImages);let v=0;for(const x of D)n.registered[x]&&(z[x]=1,v+=1);if(v<2)continue;const S=xt(n,z),j=At(n.numImages,n.component,S,n.rotation,n.translation,_);await k(j,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,includeImages:z,existingCsr:C})}er(n,void 0,void 0,C)};for(let C=0;C<b;C++){if(i.signal?.aborted){E=!0;break}const _=C/b,D=1/b;if(i.onProgress?.({phase:"triangulation",round:C+1,totalRounds:b,progress:_+D*.1,message:`Round ${C+1}/${b}: triangulating tracks…`,registeredCameras:De(n),pointCount:Ke(n).numPoints}),n.corrTarget.length>0&&io(n),Ke(n).numPoints>0){n.corrTarget.length>0&&(jr(n),_r(n),Co(n));for(let j=0;j<r.numInnerIterations;j++){if(i.signal?.aborted){E=!0;break}const x=rt(n),O=x.numLivePoints,R=x.obsKp.length;nr(n,x),i.onProgress?.({phase:"refinement",round:C+1,totalRounds:b,progress:_+D*(.2+.6*((j+1)/Math.max(1,r.numInnerIterations))),message:`Round ${C+1}/${b}: bundle adjustment (${j+1}/${r.numInnerIterations})…`,registeredCameras:De(n),pointCount:O});const H=tr(n,x);if(u.length===0){const B=xt(n),V=new Int32Array(n.numImages).fill(0),$=At(n.numImages,V,B,n.rotation,n.translation,H),Q=rr(n);await k($,{refineFocalLength:m,refinePrincipalPoint:g,refineExtraParams:d,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...Q?{constantCamera:Q}:{},existingCsr:x})}else for(const B of u){const V=new Uint8Array(n.numImages);let $=0;for(const sn of B)n.registered[sn]&&(V[sn]=1,$+=1);if($<2)continue;const Q=xt(n,V),hn=At(n.numImages,n.component,Q,n.rotation,n.translation,H),Fn=rr(n,V);await k(hn,{refineFocalLength:m,refinePrincipalPoint:g,refineExtraParams:d,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...Fn?{constantCamera:Fn}:{},includeImages:V,existingCsr:x})}let U=0,K=0;n.corrTarget.length>0&&(U=jr(n),K=_r(n,U===0?x:void 0));const Y=U+K+er(n,void 0,void 0,U===0&&K===0?x:void 0);if(R===0||Y/R<r.minObservationChange)break}}if(E)break;if(r.registerUnposed&&n.corrTarget.length>0&&De(n)<n.numImages&&(b===1||C<b-1)){i.onProgress?.({phase:"registration",round:C+1,totalRounds:b,progress:_+D*.85,message:"Registering unposed images…",registeredCameras:De(n),pointCount:Ke(n).numPoints});const j=Mo(n,r.refineFocalLength,r.refineExtraParams,i.minRegInliers??Nr);b===1&&j>0&&await P()}if(p){const j=rt(n);if(j.numLivePoints>0){nr(n,j);const x=xt(n),O=tr(n,j),R=jo(n.numImages,n.component,x,n.rotation,n.translation,O),H=rr(n);await k(R,{refineFocalLength:r.refineFocalLength,refinePrincipalPoint:r.refinePrincipalPoint,refineExtraParams:r.refineExtraParams,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...H?{constantCamera:H}:{},existingCsr:j}),er(n,void 0,void 0,j)}}const v=Ke(n),S=v.numPoints===0?"0 triangulated 3D points":Mr(n)?"non-finite pose or point coordinates":!c&&or(n)?"diverged camera intrinsics":Rr(f,v.numPoints,s,De(n),a,Mt(n),r.maxReprojectionErrorPx);if(!S)w=Or(n),y=C+1,h=C+1,i.onLiveSnapshot?.(Oo(n));else{w!==null?(Rt(n,w),h=y):(A=S,h=C+1);break}}i.onProgress?.({phase:"finalize",round:h,totalRounds:b,progress:1,message:E?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:De(n),pointCount:Ke(n).numPoints});const M=Ke(n);let N=!1;E?Rt(n,o):(A||(M.numPoints===0?A="0 triangulated 3D points":Mr(n)?A="non-finite pose or point coordinates":!c&&or(n)?A="diverged camera intrinsics":A=Rr(f,M.numPoints,s,De(n),a,Mt(n),r.maxReprojectionErrorPx)),A&&(w!==null?(Rt(n,w),h=y,A=void 0):(Rt(n,o),N=!0)));const L=Ke(n),I=Mt(n),F=(typeof performance<"u"?performance.now():Date.now())-t;return{status:E?"aborted":N?"rollback":"ok",cameras:so(n),points:_o(n),report:{roundsCompleted:h,initialRegistered:s,finalRegistered:De(n),initialPoints:f,finalPoints:L.numPoints,initialReprojErrorPx:a,meanReprojErrorPx:I,rolledBack:N,...A?{rollbackReason:A}:{},elapsedMs:F}}}const dr=self;dr.onmessage=n=>{Ri(n.data)};async function Ri(n){if(!n||n.type!=="refine")return;let e=null;try{if(await qo(),typeof navigator<"u"&&navigator.gpu)try{const f=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});f&&(e=await f.requestDevice())}catch{e=null}const i=zo(n.state,n.options),l=await Mi(i,n.options,{gpuDevice:e,minRegInliers:n.minRegInliers,onProgress:f=>{dr.postMessage({id:n.id,type:"progress",progress:f})},onLiveSnapshot:f=>{const a=new Set,c=pt(f.pos,a),o=f.col?pt(f.col,a):null;dr.postMessage({id:n.id,type:"snapshot",snapshot:{cameras:f.cameras,pos:c,col:o}},[...a])}}),t=new Set,r=l.points,s={status:l.status,cameras:l.cameras,points:{pos:pt(r.pos,t),col:r.col?pt(r.col,t):null,colorMask:r.colorMask?pt(r.colorMask,t):null,errors:r.errors?pt(r.errors,t):null,viewUuids:[...r.viewUuids],vcount:pt(r.vcount,t),vcam:pt(r.vcam,t),vkp:pt(r.vkp,t),vx:r.vx?pt(r.vx,t):null,vy:r.vy?pt(r.vy,t):null},report:l.report};dr.postMessage({id:n.id,ok:!0,type:"refine",result:s},[...t])}catch(i){dr.postMessage({id:n.id,ok:!1,error:To(i)})}finally{try{e?.destroy()}catch{}}}
