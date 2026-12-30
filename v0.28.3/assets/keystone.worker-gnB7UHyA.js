function $o(n){return n.buffer instanceof ArrayBuffer&&n.byteOffset===0&&n.byteLength===n.buffer.byteLength}function pt(n,e){if($o(n))return e.add(n.buffer),n;const i=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),a=i instanceof ArrayBuffer?i:(()=>{const r=new Uint8Array(n.byteLength);return r.set(new Uint8Array(n.buffer,n.byteOffset,n.byteLength)),r.buffer})();e.add(a);const t=n.constructor;return new t(a)}function Qo(n){return n instanceof Error?n.message:String(n)}const ni=new Float32Array(1);new Uint32Array(ni.buffer);const Wn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const go={[Wn.SIMPLE_PINHOLE]:{id:Wn.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[Wn.PINHOLE]:{id:Wn.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[Wn.SIMPLE_RADIAL]:{id:Wn.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[Wn.RADIAL]:{id:Wn.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[Wn.OPENCV]:{id:Wn.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[Wn.OPENCV_FISHEYE]:{id:Wn.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[Wn.FULL_OPENCV]:{id:Wn.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[Wn.FOV]:{id:Wn.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[Wn.SIMPLE_RADIAL_FISHEYE]:{id:Wn.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[Wn.RADIAL_FISHEYE]:{id:Wn.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[Wn.THIN_PRISM_FISHEYE]:{id:Wn.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[Wn.RAD_TAN_THIN_PRISM_FISHEYE]:{id:Wn.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[Wn.SIMPLE_DIVISION]:{id:Wn.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Wn.DIVISION]:{id:Wn.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Wn.SIMPLE_FISHEYE]:{id:Wn.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Wn.FISHEYE]:{id:Wn.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Wn.EUCM]:{id:Wn.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[Wn.EQUIRECTANGULAR]:{id:Wn.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(go).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(go);new Map(Object.values(go).map(n=>[n.colmapName,n.id]));const ao={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Vr(n,e,i,a,t,r,l=0,g=0,s=0,f=0,o=ao){const c=n*n+e*e,m=c*c,u=m*c,d=g!==0||s!==0||f!==0,p=1+i*c+a*m+l*u,y=d?1+g*c+s*m+f*u:1;if(!Number.isFinite(y)||Math.abs(y)<1e-12)return o.x=NaN,o.y=NaN,o.j11=NaN,o.j12=NaN,o.j22=NaN,o.det=NaN,o.valid=!1,!1;const v=d?p/y:p,S=i+2*a*c+3*l*m,P=d?(S*y-p*(g+2*s*c+3*f*m))/(y*y):S,b=2*n*e,C=2*t*e,k=2*r*n;return o.x=n*v+t*b+r*(c+2*n*n),o.y=e*v+t*(c+2*e*e)+r*b,o.j11=v+2*n*n*P+C+6*r*n,o.j12=b*P+2*t*n+r*e*2,o.j22=v+2*e*e*P+6*t*e+k,o.det=o.j11*o.j22-o.j12*o.j12,o.valid=Number.isFinite(o.x)&&Number.isFinite(o.y)&&o.det>0&&o.j11>0&&o.j22>0,o.valid}function _o(n,e,i,a,t,r,l=0,g=0,s=0,f=0,o=ao,c=20,m=1e-20,u=ei){if(i===0&&a===0&&t===0&&r===0&&l===0&&g===0&&s===0&&f===0)return o.x=n,o.y=e,o.valid=!0,!0;let d=n,p=e,y=!1;const v=ao;for(let C=0;C<c;C++){const k=d*d+p*p,h=k*k,R=h*k,U=g!==0||s!==0||f!==0,T=1+i*k+a*h+l*R,E=U?1+g*k+s*h+f*R:1;if(!Number.isFinite(E)||Math.abs(E)<1e-12){y=!0;break}const I=U?T/E:T,B=i+2*a*k+3*l*h,F=U?(B*E-T*(g+2*s*k+3*f*h))/(E*E):B,O=2*d*p,N=d*I+t*O+r*(k+2*d*d)-n,x=p*I+t*(k+2*p*p)+r*O-e,A=I+2*d*d*F+2*t*p+6*r*d,_=O*F+2*t*d+2*r*p,w=I+2*p*p*F+6*t*p+2*r*d,M=A*w-_*_;if(!Number.isFinite(M)||Math.abs(M)<1e-15)break;const L=(w*N-_*x)/M,q=(A*x-_*N)/M;if(d-=L,p-=q,L*L+q*q<m)break}if(y||!Number.isFinite(d)||!Number.isFinite(p))return o.x=n,o.y=e,o.valid=!1,!1;const S=Vr(d,p,i,a,t,r,l,g,s,f,v),P=Math.hypot(v.x-n,v.y-e),b=S&&P<=u;return b?(o.x=d,o.y=p,o.valid=!0):(o.x=n,o.y=e,o.valid=!1),b}const ei=.001,tt={numRounds:5,numInnerIterations:5,minObservationChange:.001,baMaxIterations:100,baFunctionTolerance:1e-4,maxAngleErrorDeg:2,maxReprojectionErrorPx:4,minTriangulationAngleDeg:1.5,refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,registerUnposed:!0,progressiveCameraModel:!1},sn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},jn=12,Se=1e-9;function po(n){return n?{numRounds:n.numRounds??tt.numRounds,numInnerIterations:n.numInnerIterations??tt.numInnerIterations,minObservationChange:n.minObservationChange??tt.minObservationChange,baMaxIterations:n.baMaxIterations??tt.baMaxIterations,baFunctionTolerance:n.baFunctionTolerance??tt.baFunctionTolerance,maxAngleErrorDeg:n.maxAngleErrorDeg??tt.maxAngleErrorDeg,maxReprojectionErrorPx:n.maxReprojectionErrorPx??tt.maxReprojectionErrorPx,minTriangulationAngleDeg:n.minTriangulationAngleDeg??tt.minTriangulationAngleDeg,refineFocalLength:n.refineFocalLength??tt.refineFocalLength,refinePrincipalPoint:n.refinePrincipalPoint??tt.refinePrincipalPoint,refineExtraParams:n.refineExtraParams??tt.refineExtraParams,registerUnposed:n.registerUnposed??tt.registerUnposed,progressiveCameraModel:n.progressiveCameraModel??tt.progressiveCameraModel}:{...tt}}function ti(n,e){const i=po(e);return{...n,rays:new Float64Array(n.numKeypoints*3),raysDirty:!0,maxAngleErrorRad:i.maxAngleErrorDeg*Math.PI/180,minTriangulationAngleRad:i.minTriangulationAngleDeg*Math.PI/180,maxReprojectionErrorPx:i.maxReprojectionErrorPx}}const Mr=[{kind:sn.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:sn.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:sn.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:sn.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:sn.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:sn.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],ie={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function ri(n){switch(n){case sn.SIMPLE_PINHOLE:return Wn.SIMPLE_PINHOLE;case sn.PINHOLE:return Wn.PINHOLE;case sn.SIMPLE_RADIAL:return Wn.SIMPLE_RADIAL;case sn.RADIAL:return Wn.RADIAL;case sn.OPENCV:return Wn.OPENCV;case sn.FULL_OPENCV:return Wn.FULL_OPENCV}}function Et(n,e,i){const a=e*jn;if(i===sn.PINHOLE||i===sn.OPENCV||i===sn.FULL_OPENCV)return[n[a],n[a+1],n[a+2],n[a+3]];const t=n[a];return[t,t,n[a+1],n[a+2]]}function Yr(n,e,i,a){const t=Mr[n],r=[];if(e)for(let l=0;l<t.numFocal;l++)r.push(l);if(i&&r.push(t.numFocal,t.numFocal+1),a)for(let l=0;l<t.numExtra;l++)r.push(t.numFocal+2+l);return r}function St(n,e,i,a,t,r,l,g){if(!(r>Se))return!1;const s=1/r,f=a*s,o=t*s,c=e*jn;let m=f,u=o,d,p,y,v;if(i===sn.SIMPLE_PINHOLE){if(d=n[c],!(d>0))return!1;p=d,y=n[c+1],v=n[c+2]}else if(i===sn.PINHOLE){if(d=n[c],p=n[c+1],!(d>0)||!(p>0))return!1;y=n[c+2],v=n[c+3]}else if(i===sn.SIMPLE_RADIAL){if(d=n[c],!(d>0))return!1;p=d,y=n[c+1],v=n[c+2];const b=n[c+3],C=f*f+o*o,k=1+b*C;m=f*k,u=o*k;const h=k+2*f*f*b,R=2*f*o*b,U=k+2*o*o*b,T=h*U-R*R;if(!Number.isFinite(m)||!Number.isFinite(u)||!(T>0)||!(h>0)||!(U>0))return!1}else if(i===sn.RADIAL){if(d=n[c],!(d>0))return!1;p=d,y=n[c+1],v=n[c+2];const b=n[c+3],C=n[c+4],k=f*f+o*o,h=k*k,R=1+b*k+C*h,U=b+2*C*k;m=f*R,u=o*R;const T=R+2*f*f*U,E=2*f*o*U,I=R+2*o*o*U,B=T*I-E*E;if(!Number.isFinite(m)||!Number.isFinite(u)||!(B>0)||!(T>0)||!(I>0))return!1}else{let b=0,C=0,k=0,h=0,R=0,U=0,T=0,E=0;if(i===sn.OPENCV){if(d=n[c],p=n[c+1],!(d>0)||!(p>0))return!1;y=n[c+2],v=n[c+3],b=n[c+4],C=n[c+5],k=n[c+6],h=n[c+7]}else{if(d=n[c],p=n[c+1],!(d>0)||!(p>0))return!1;y=n[c+2],v=n[c+3],b=n[c+4],C=n[c+5],k=n[c+6],h=n[c+7],R=n[c+8],U=n[c+9],T=n[c+10],E=n[c+11]}if(!Vr(f,o,b,C,k,h,R,U,T,E,ie)||!ie.valid)return!1;m=ie.x,u=ie.y}const S=d*m+y,P=p*u+v;return!Number.isFinite(S)||!Number.isFinite(P)?!1:(l[g]=S,l[g+1]=P,!0)}function Ro(n,e,i,a,t,r,l,g,s){if(!(r>Se))return!1;const f=1/r,o=a*f,c=t*f,m=e*jn,u=jn;let d=o,p=c,y=1,v=0,S=0,P=1,b,C,k,h;if(i===sn.SIMPLE_PINHOLE){if(b=n[m],!(b>0))return!1;C=b,k=n[m+1],h=n[m+2],s[0]=d,s[1]=1,s[2]=0,s[u]=p,s[u+1]=0,s[u+2]=1}else if(i===sn.PINHOLE){if(b=n[m],C=n[m+1],!(b>0)||!(C>0))return!1;k=n[m+2],h=n[m+3],s[0]=d,s[1]=0,s[2]=1,s[3]=0,s[u]=0,s[u+1]=p,s[u+2]=0,s[u+3]=1}else if(i===sn.SIMPLE_RADIAL){if(b=n[m],!(b>0))return!1;C=b,k=n[m+1],h=n[m+2];const F=n[m+3],O=o*o+c*c,N=1+F*O;d=o*N,p=c*N,y=N+2*o*o*F,v=2*o*c*F,S=v,P=N+2*c*c*F;const x=y*P-v*v;if(!Number.isFinite(d)||!Number.isFinite(p)||!(x>0)||!(y>0)||!(P>0))return!1;s[0]=d,s[1]=1,s[2]=0,s[3]=b*o*O,s[u]=p,s[u+1]=0,s[u+2]=1,s[u+3]=C*c*O}else if(i===sn.RADIAL){if(b=n[m],!(b>0))return!1;C=b,k=n[m+1],h=n[m+2];const F=n[m+3],O=n[m+4],N=o*o+c*c,x=N*N,A=1+F*N+O*x,_=F+2*O*N;d=o*A,p=c*A,y=A+2*o*o*_,v=2*o*c*_,S=v,P=A+2*c*c*_;const w=y*P-v*v;if(!Number.isFinite(d)||!Number.isFinite(p)||!(w>0)||!(y>0)||!(P>0))return!1;s[0]=d,s[1]=1,s[2]=0,s[3]=b*o*N,s[4]=b*o*x,s[u]=p,s[u+1]=0,s[u+2]=1,s[u+3]=C*c*N,s[u+4]=C*c*x}else{s.fill(0);let F=0,O=0,N=0,x=0,A=0,_=0,w=0,M=0;if(i===sn.OPENCV){if(b=n[m],C=n[m+1],!(b>0)||!(C>0))return!1;k=n[m+2],h=n[m+3],F=n[m+4],O=n[m+5],N=n[m+6],x=n[m+7]}else{if(b=n[m],C=n[m+1],!(b>0)||!(C>0))return!1;k=n[m+2],h=n[m+3],F=n[m+4],O=n[m+5],N=n[m+6],x=n[m+7],A=n[m+8],_=n[m+9],w=n[m+10],M=n[m+11]}if(!Vr(o,c,F,O,N,x,A,_,w,M,ie)||!ie.valid)return!1;d=ie.x,p=ie.y,y=ie.j11,v=ie.j12,S=ie.j12,P=ie.j22;const L=o*o+c*c,q=L*L;if(i===sn.OPENCV){const z=2*o*c;s[0]=d,s[2]=1,s[4]=b*o*L,s[5]=b*o*q,s[6]=b*z,s[7]=b*(L+2*o*o),s[u+1]=p,s[u+3]=1,s[u+4]=C*c*L,s[u+5]=C*c*q,s[u+6]=C*(L+2*c*c),s[u+7]=C*z}else{const z=q*L,Y=1+F*L+O*q+A*z,j=1/(1+_*L+w*q+M*z),V=Y*j*j,K=2*o*c;s[0]=d,s[2]=1,s[4]=b*o*L*j,s[5]=b*o*q*j,s[6]=b*K,s[7]=b*(L+2*o*o),s[8]=b*o*z*j,s[9]=-b*o*L*V,s[10]=-b*o*q*V,s[11]=-b*o*z*V,s[u+1]=p,s[u+3]=1,s[u+4]=C*c*L*j,s[u+5]=C*c*q*j,s[u+6]=C*(L+2*c*c),s[u+7]=C*K,s[u+8]=C*c*z*j,s[u+9]=-C*c*L*V,s[u+10]=-C*c*q*V,s[u+11]=-C*c*z*V}}const R=b*d+k,U=C*p+h;if(!Number.isFinite(R)||!Number.isFinite(U))return!1;l[0]=R,l[1]=U;const T=b*y,E=b*v,I=C*S,B=C*P;return g[0]=T*f,g[1]=E*f,g[2]=-(T*o+E*c)*f,g[3]=I*f,g[4]=B*f,g[5]=-(I*o+B*c)*f,!0}function Lo(n,e,i,a,t,r,l){if(i===sn.SIMPLE_PINHOLE||i===sn.PINHOLE)return r[l]=a,r[l+1]=t,!0;const g=e*jn;let s=0,f=0,o=0,c=0,m=0,u=0,d=0,p=0;return i===sn.SIMPLE_RADIAL?s=n[g+3]:i===sn.RADIAL?(s=n[g+3],f=n[g+4]):i===sn.OPENCV?(s=n[g+4],f=n[g+5],o=n[g+6],c=n[g+7]):i===sn.FULL_OPENCV&&(s=n[g+4],f=n[g+5],o=n[g+6],c=n[g+7],m=n[g+8],u=n[g+9],d=n[g+10],p=n[g+11]),_o(a,t,s,f,o,c,m,u,d,p,ie,20,1e-20,.001)&&ie.x*ie.x+ie.y*ie.y<=100?(r[l]=ie.x,r[l+1]=ie.y,!0):(r[l]=a,r[l+1]=t,!1)}function No(n,e){const{imageOffset:i,imageCamera:a,cameraModel:t,cameraParams:r,corrPtr:l,xy:g,rays:s}=n,f=i[e],o=i[e+1];if(f===o)return;const c=a[e],m=t[c],u=c*jn;let d,p,y,v,S=0,P=0,b=0,C=0,k=0,h=0,R=0,U=0;m===sn.SIMPLE_PINHOLE?(d=r[u],p=d,y=r[u+1],v=r[u+2]):m===sn.PINHOLE?(d=r[u],p=r[u+1],y=r[u+2],v=r[u+3]):m===sn.SIMPLE_RADIAL?(d=r[u],p=d,y=r[u+1],v=r[u+2],S=r[u+3]):m===sn.RADIAL?(d=r[u],p=d,y=r[u+1],v=r[u+2],S=r[u+3],P=r[u+4]):m===sn.OPENCV?(d=r[u],p=r[u+1],y=r[u+2],v=r[u+3],S=r[u+4],P=r[u+5],b=r[u+6],C=r[u+7]):(d=r[u],p=r[u+1],y=r[u+2],v=r[u+3],S=r[u+4],P=r[u+5],b=r[u+6],C=r[u+7],k=r[u+8],h=r[u+9],R=r[u+10],U=r[u+11]);const T=d>1e-9?1/d:0,E=p>1e-9?1/p:0,I=S!==0||P!==0||b!==0||C!==0||k!==0||h!==0||R!==0||U!==0;for(let B=f;B<o;B++){if(l[B]===l[B+1])continue;const F=B*3,O=(g[B*2]-y)*T,N=(g[B*2+1]-v)*E;let x=O,A=N;if(I)if(_o(O,N,S,P,b,C,k,h,R,U,ie,20,1e-20,.001)&&ie.x*ie.x+ie.y*ie.y<=100)x=ie.x,A=ie.y;else{s[F]=0,s[F+1]=0,s[F+2]=0;continue}const _=1/Math.sqrt(x*x+A*A+1);s[F]=x*_,s[F+1]=A*_,s[F+2]=_}}function To(n){if(!n.raysDirty)return;const{numImages:e,registered:i}=n;for(let a=0;a<e;a++)i[a]&&No(n,a);n.raysDirty=!1}function Ut(n,e,i,a,t,r=.1,l=10,g=1){const s=e*jn,f=Mr[i];for(let p=0;p<f.numParams;p++)if(!Number.isFinite(n[s+p]))return!0;const o=Math.max(1,a,t),[c,m,u,d]=Et(n,e,i);if(c<r*o||c>l*o||m<r*o||m>l*o||a>0&&(u<-a*.5||u>a*1.5)||t>0&&(d<-t*.5||d>t*1.5))return!0;for(let p=0;p<f.numExtra;p++)if(Math.abs(n[s+f.numFocal+2+p])>g)return!0;return!1}function wo(n,e=sn.OPENCV){const i=e===sn.FULL_OPENCV?sn.OPENCV:e;if(n===i)return null;let a=null;switch(n){case sn.SIMPLE_PINHOLE:a=sn.SIMPLE_RADIAL;break;case sn.PINHOLE:a=sn.OPENCV;break;case sn.SIMPLE_RADIAL:a=sn.RADIAL;break;case sn.RADIAL:a=sn.OPENCV;break;default:return null}return a>i?null:a}function So(n,e,i,a){if(i===a)return;const t=e*jn,[r,l,g,s]=Et(n,e,i);let f=0,o=0,c=0,m=0;switch(i===sn.SIMPLE_RADIAL?f=n[t+3]:i===sn.RADIAL?(f=n[t+3],o=n[t+4]):(i===sn.OPENCV||i===sn.FULL_OPENCV)&&(f=n[t+4],o=n[t+5],c=n[t+6],m=n[t+7]),n.fill(0,t,t+jn),a){case sn.SIMPLE_PINHOLE:n[t]=r,n[t+1]=g,n[t+2]=s;break;case sn.PINHOLE:n[t]=r,n[t+1]=l,n[t+2]=g,n[t+3]=s;break;case sn.SIMPLE_RADIAL:n[t]=r,n[t+1]=g,n[t+2]=s,n[t+3]=f;break;case sn.RADIAL:n[t]=r,n[t+1]=g,n[t+2]=s,n[t+3]=f,n[t+4]=o;break;case sn.OPENCV:case sn.FULL_OPENCV:n[t]=r,n[t+1]=l,n[t+2]=g,n[t+3]=s,n[t+4]=f,n[t+5]=o,n[t+6]=c,n[t+7]=m;break}}const Kr=new Float64Array(2);function oi(n,e,i,a,t){const r=e*jn,[l,g,s,f]=Et(n,e,i);if(!Number.isFinite(l)||!Number.isFinite(g)||!Number.isFinite(s)||!Number.isFinite(f)||!(l>0)||!(g>0))return!1;if(i===sn.SIMPLE_PINHOLE||i===sn.PINHOLE)return!0;let o=0,c=0,m=0,u=0,d=0,p=0,y=0,v=0;if(i===sn.SIMPLE_RADIAL)o=n[r+3];else if(i===sn.RADIAL)o=n[r+3],c=n[r+4];else if(i===sn.OPENCV){if(o=n[r+4],c=n[r+5],m=n[r+6],u=n[r+7],Math.abs(m)>.03||Math.abs(u)>.03||Math.abs(l-g)/Math.max(l,g)>.03)return!1}else if(o=n[r+4],c=n[r+5],m=n[r+6],u=n[r+7],d=n[r+8],p=n[r+9],y=n[r+10],v=n[r+11],Math.abs(m)>.03||Math.abs(u)>.03||Math.abs(l-g)/Math.max(l,g)>.03)return!1;if(!Number.isFinite(o)||!Number.isFinite(c)||!Number.isFinite(m)||!Number.isFinite(u)||!Number.isFinite(d)||!Number.isFinite(p)||!Number.isFinite(y)||!Number.isFinite(v)||Math.abs(o)>.65||Math.abs(c)>.45||!(a>0)||!(t>0))return!1;const S=6,P=1/l,b=1/g;for(let C=0;C<=S;C++){const k=C/S*t,h=(k-f)*b;for(let R=0;R<=S;R++){const U=R/S*a,T=(U-s)*P;if(!Lo(n,e,i,T,h,Kr,0))return!1;const E=Kr[0],I=Kr[1];if(!Vr(E,I,o,c,m,u,d,p,y,v,ie)||!ie.valid||!(ie.det>.1)||!(ie.j11>.1)||!(ie.j22>.1))return!1;if((R===0||R===S)&&(C===0||C===S)){const F=l*ie.x+s,O=g*ie.y+f;if(!Number.isFinite(F)||!Number.isFinite(O)||Math.hypot(F-U,O-k)>.1)return!1}}}return!0}const Zr=new Float64Array(2);function vr(n,e,i,a,t){const r=n.imageOf[e],l=r*9,g=r*3,s=n.rotation,f=n.translation,o=s[l]*i+s[l+1]*a+s[l+2]*t+f[g],c=s[l+3]*i+s[l+4]*a+s[l+5]*t+f[g+1],m=s[l+6]*i+s[l+7]*a+s[l+8]*t+f[g+2];if(!(m>Se))return 1/0;const u=n.imageCamera[r];if(!St(n.cameraParams,u,n.cameraModel[u],o,c,m,Zr,0))return 1/0;const p=Zr[0]-n.xy[e*2],y=Zr[1]-n.xy[e*2+1];return p*p+y*y}function tr(n,e,i,a,t){const r=n.imageOf[e],l=r*9,g=r*3,s=n.rotation,f=n.translation,o=s[l]*i+s[l+1]*a+s[l+2]*t+f[g],c=s[l+3]*i+s[l+4]*a+s[l+5]*t+f[g+1],m=s[l+6]*i+s[l+7]*a+s[l+8]*t+f[g+2];if(!(m>Se))return Math.PI;const u=Math.hypot(o,c,m);if(!(u>1e-18))return Math.PI;const d=e*3,p=n.rays[d],y=n.rays[d+1],v=n.rays[d+2];if(p*p+y*y+v*v<=1e-12)return Math.PI;const S=(p*o+y*c+v*m)/u,P=S>1?1:S<-1?-1:S;return Math.acos(P)}function yo(n,e,i,a,t,r,l){const g=n*n+e*e+i*i;let s,f;if(g<1e-12)s=1-g/6,f=.5-g/24;else{const A=Math.sqrt(g);s=Math.sin(A)/A,f=(1-Math.cos(A))/g}const o=n*n,c=e*e,m=i*i,u=n*e,d=n*i,p=e*i,y=1-f*(c+m),v=f*u-s*i,S=f*d+s*e,P=f*u+s*i,b=1-f*(o+m),C=f*p-s*n,k=f*d-s*e,h=f*p+s*n,R=1-f*(o+c),U=a[t],T=a[t+1],E=a[t+2],I=a[t+3],B=a[t+4],F=a[t+5],O=a[t+6],N=a[t+7],x=a[t+8];r[l]=y*U+v*I+S*O,r[l+1]=y*T+v*B+S*N,r[l+2]=y*E+v*F+S*x,r[l+3]=P*U+b*I+C*O,r[l+4]=P*T+b*B+C*N,r[l+5]=P*E+b*F+C*x,r[l+6]=k*U+h*I+R*O,r[l+7]=k*T+h*B+R*N,r[l+8]=k*E+h*F+R*x}function Uo(n,e,i,a,t,r,l,g){if(!(n>0)||!(a>0)||!(r>0)||!Number.isFinite(n)||!Number.isFinite(a)||!Number.isFinite(r)||!Number.isFinite(e)||!Number.isFinite(i)||!Number.isFinite(t))return!1;const s=1/Math.sqrt(n),f=1/Math.sqrt(a),o=1/Math.sqrt(r),c=e*s*f,m=i*s*o,u=t*f*o,d=1-u*u,p=-(c-u*m),y=c*u-m,v=1-m*m,S=-(u-c*m),P=1-c*c,b=d+c*p+m*y;if(!Number.isFinite(b)||!(b>1e-12)||!(d>0)||!(v>0)||!(P>0))return!1;const C=1/b,k=d*C*s*s,h=p*C*s*f,R=y*C*s*o,U=v*C*f*f,T=S*C*f*o,E=P*C*o*o;return!Number.isFinite(k)||!Number.isFinite(h)||!Number.isFinite(R)||!Number.isFinite(U)||!Number.isFinite(T)||!Number.isFinite(E)?!1:(l[g]=k,l[g+1]=h,l[g+2]=R,l[g+3]=h,l[g+4]=U,l[g+5]=T,l[g+6]=R,l[g+7]=T,l[g+8]=E,!0)}const Ar=32;let Jr=new Int32Array(0),$r=new Int32Array(0);function ii(n){return Jr.length<n&&(Jr=new Int32Array(n)),$r.length<n&&($r=new Int32Array(n)),{firstNz:Jr,active:$r}}function Do(n,e,i,a,t){if(a===0)return!0;const r=t&&t.length>=a?t:new Float64Array(a);if(a<=Ar){for(let s=0;s<a;s++){const f=s*a;for(let o=0;o<=s;o++){const c=o*a;let m=n[f+o],u=0,d=0,p=0,y=0,v=0;for(;u+3<o;u+=4)d+=n[f+u]*n[c+u],p+=n[f+u+1]*n[c+u+1],y+=n[f+u+2]*n[c+u+2],v+=n[f+u+3]*n[c+u+3];for(m-=d+p+(y+v);u<o;u++)m-=n[f+u]*n[c+u];if(s===o){if(!(m>0)||!Number.isFinite(m))return!1;const S=Math.sqrt(m);n[f+s]=S,r[s]=1/S}else n[f+o]=m*r[o]}}for(let s=0;s<a;s++){const f=s*a;let o=e[s],c=0;for(;c+3<s;c+=4)o-=n[f+c]*i[c]+n[f+c+1]*i[c+1]+n[f+c+2]*i[c+2]+n[f+c+3]*i[c+3];for(;c<s;c++)o-=n[f+c]*i[c];i[s]=o*r[s]}for(let s=a-1;s>=0;s--){const f=i[s]*r[s];if(!Number.isFinite(f))return!1;i[s]=f;const o=s*a;for(let c=0;c<s;c++)i[c]-=n[o+c]*f}return!0}const{firstNz:l,active:g}=ii(a);for(let s=0;s<a;s++){const f=s*a;let o=s;for(let c=0;c<s;c++)if(n[f+c]!==0){o=c;break}l[s]=o}for(let s=0;s<a;s+=Ar){const f=s+Ar<a?s+Ar:a;for(let m=s;m<f;m++){const u=m*a;for(let d=s;d<=m;d++){const p=d*a;let y=n[u+d],v=s;for(;v+3<d;v+=4)y-=n[u+v]*n[p+v]+n[u+v+1]*n[p+v+1]+n[u+v+2]*n[p+v+2]+n[u+v+3]*n[p+v+3];for(;v<d;v++)y-=n[u+v]*n[p+v];if(m===d){if(!(y>0)||!Number.isFinite(y))return!1;const S=Math.sqrt(y);n[u+m]=S,r[m]=1/S}else n[u+d]=y*r[d]}}if(f>=a)break;let o=0;for(let m=f;m<a;m++){const u=l[m];if(u>=f)continue;const d=m*a;let p=!1;const y=u>s?u:s;for(let v=y;v<f;v++)if(n[d+v]!==0){p=!0;break}p&&(g[o++]=m)}if(o===0)continue;for(let m=0;m<o;m++){const u=g[m],d=u*a,p=l[u],y=p>s?p:s;for(let v=y;v<f;v++){const S=v*a;let P=n[d+v],b=y;for(;b+3<v;b+=4)P-=n[d+b]*n[S+b]+n[d+b+1]*n[S+b+1]+n[d+b+2]*n[S+b+2]+n[d+b+3]*n[S+b+3];for(;b<v;b++)P-=n[d+b]*n[S+b];n[d+v]=P*r[v]}}let c=0;for(;c+3<o;c+=4){const m=g[c]*a,u=g[c+1]*a,d=g[c+2]*a,p=g[c+3]*a;let y=0;for(;y+3<c;y+=4){const v=g[y],S=g[y+1],P=g[y+2],b=g[y+3],C=v*a,k=S*a,h=P*a,R=b*a;let U=0,T=0,E=0,I=0,B=0,F=0,O=0,N=0,x=0,A=0,_=0,w=0,M=0,L=0,q=0,z=0;for(let Y=s;Y<f;Y++){const G=n[m+Y],j=n[u+Y],V=n[d+Y],K=n[p+Y],J=n[C+Y],vn=n[k+Y],hn=n[h+Y],en=n[R+Y];U+=G*J,T+=G*vn,E+=G*hn,I+=G*en,B+=j*J,F+=j*vn,O+=j*hn,N+=j*en,x+=V*J,A+=V*vn,_+=V*hn,w+=V*en,M+=K*J,L+=K*vn,q+=K*hn,z+=K*en}n[m+v]-=U,n[m+S]-=T,n[m+P]-=E,n[m+b]-=I,n[u+v]-=B,n[u+S]-=F,n[u+P]-=O,n[u+b]-=N,n[d+v]-=x,n[d+S]-=A,n[d+P]-=_,n[d+b]-=w,n[p+v]-=M,n[p+S]-=L,n[p+P]-=q,n[p+b]-=z}for(;y<c;y++){const v=g[y],S=v*a;let P=0,b=0,C=0,k=0;for(let h=s;h<f;h++){const R=n[S+h];P+=n[m+h]*R,b+=n[u+h]*R,C+=n[d+h]*R,k+=n[p+h]*R}n[m+v]-=P,n[u+v]-=b,n[d+v]-=C,n[p+v]-=k}for(let v=0;v<4;v++){const S=g[c+v]*a;for(let P=0;P<=v;P++){const b=g[c+P],C=b*a;let k=0;for(let h=s;h<f;h++)k+=n[S+h]*n[C+h];n[S+b]-=k}}}for(;c<o;c++){const m=g[c]*a;for(let u=0;u<=c;u++){const d=g[u],p=d*a;let y=0;for(let v=s;v<f;v++)y+=n[m+v]*n[p+v];n[m+d]-=y}}}for(let s=0;s<a;s++){const f=s*a;let o=e[s],c=l[s];for(;c+3<s;c+=4)o-=n[f+c]*i[c]+n[f+c+1]*i[c+1]+n[f+c+2]*i[c+2]+n[f+c+3]*i[c+3];for(;c<s;c++)o-=n[f+c]*i[c];i[s]=o*r[s]}for(let s=a-1;s>=0;s--){const f=i[s]*r[s];if(!Number.isFinite(f))return!1;i[s]=f;const o=s*a;let m=l[s];for(;m+3<s;m+=4)i[m]-=n[o+m]*f,i[m+1]-=n[o+m+1]*f,i[m+2]-=n[o+m+2]*f,i[m+3]-=n[o+m+3]*f;for(;m<s;m++)i[m]-=n[o+m]*f}return!0}function pr(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}const si=new Float64Array(9);function ci(n){const e=si;for(let u=0;u<8;u++){const d=n[0],p=n[1],y=n[2],v=n[3],S=n[4],P=n[5],b=n[6],C=n[7],k=n[8],h=S*k-P*C,R=-(v*k-P*b),U=v*C-S*b,T=d*h+p*R+y*U;if(Math.abs(T)<1e-18||!Number.isFinite(T))return!1;const E=1/T;e[0]=h*E,e[1]=R*E,e[2]=U*E,e[3]=-(p*k-y*C)*E,e[4]=(d*k-y*b)*E,e[5]=-(d*C-p*b)*E,e[6]=(p*P-y*S)*E,e[7]=-(d*P-y*v)*E,e[8]=(d*S-p*v)*E;for(let I=0;I<9;I++)n[I]=.5*(n[I]+e[I])}for(let u=0;u<9;u++)if(!Number.isFinite(n[u]))return!1;const i=n[0],a=n[1],t=n[2],r=n[3],l=n[4],g=n[5],s=n[6],f=n[7],o=n[8],c=i*(l*o-g*f)-a*(r*o-g*s)+t*(r*f-l*s);if(!Number.isFinite(c)||!(c>.99))return!1;let m=0;for(let u=0;u<3;u++)for(let d=0;d<3;d++){const p=n[u]*n[d]+n[3+u]*n[3+d]+n[6+u]*n[6+d],y=u===d?p-1:p;m+=y*y}return Number.isFinite(m)&&m<1e-12}function ai(n,e,i,a,t){const r=e*e,l=i&&i.length>=r?i:new Float64Array(r);l.set(n.subarray(0,r));const g=a&&a.length>=r?a:new Float64Array(r);g.fill(0,0,r);for(let c=0;c<e;c++)g[c*e+c]=1;for(let c=0;c<25;c++){let m=0,u=0;for(let d=0;d<e;d++){u+=l[d*e+d]*l[d*e+d];for(let p=d+1;p<e;p++){const y=l[d*e+p];m+=y*y}}if(m<=1e-24*(u+m)||m===0)break;for(let d=0;d<e-1;d++)for(let p=d+1;p<e;p++){const y=l[d*e+p];if(Math.abs(y)<=1e-24)continue;const v=l[d*e+d],S=l[p*e+p],P=(S-v)/(2*y),b=P===0?1:(P>0?1:-1)/(Math.abs(P)+Math.sqrt(P*P+1)),C=1/Math.sqrt(b*b+1),k=b*C;l[d*e+d]=v-b*y,l[p*e+p]=S+b*y,l[d*e+p]=0,l[p*e+d]=0;for(let h=0;h<e;h++){if(h===d||h===p)continue;const R=l[h*e+d],U=l[h*e+p],T=C*R-k*U,E=k*R+C*U;l[h*e+d]=T,l[d*e+h]=T,l[h*e+p]=E,l[p*e+h]=E}for(let h=0;h<e;h++){const R=g[h*e+d],U=g[h*e+p];g[h*e+d]=C*R-k*U,g[h*e+p]=k*R+C*U}}}let s=0,f=l[0];for(let c=1;c<e;c++){const m=l[c*e+c];m<f&&(f=m,s=c)}const o=t&&t.length>=e?t:new Float64Array(e);for(let c=0;c<e;c++)o[c]=g[c*e+s];return o}let _r=null,Io=!1;async function li(){if(_r)return!0;if(Io)return!1;Io=!0;try{const n=await import("./reconstruction-DEoSdNDH.js");return typeof n.default=="function"&&await n.default(),_r=n,!0}catch{return!1}}function ho(n,e,i,a,t,r,l,g=100){const s=n.imageCamera[e],f=n.cameraModel[s],o=Yr(f,r,!1,l),c=6+o.length,m=n.rotation.slice(e*9,e*9+9),u=n.translation.slice(e*3,e*3+3),d=n.cameraParams.slice(s*jn,(s+1)*jn),p=new Float64Array(9),y=new Float64Array(3),v=new Float64Array(jn),S=new Float64Array(jn),P=new Float64Array(2),b=new Float64Array(6),C=new Float64Array(2*jn),k=new Float64Array(c),h=new Float64Array(c),R=new Float64Array(c*c),U=new Float64Array(c*c),T=new Float64Array(c),E=new Float64Array(c),I=new Float64Array(c),B=new Uint8Array(t),F=(x,A,_,w)=>{let M=0,L=0,q=0;w&&(R.fill(0),T.fill(0),B.fill(0));for(let z=0;z<t;z++){const Y=i[z*3],G=i[z*3+1],j=i[z*3+2],V=x[0]*Y+x[1]*G+x[2]*j,K=x[3]*Y+x[4]*G+x[5]*j,J=x[6]*Y+x[7]*G+x[8]*j,vn=V+A[0],hn=K+A[1],en=J+A[2];if(!w&&!B[z])continue;if(!(en>Se)){if(!w)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(w?Ro(_,0,f,vn,hn,en,P,b,C):St(_,0,f,vn,hn,en,P,0))){if(!w)return{cost:1/0,meanErr:1/0,valid:0};continue}w&&(B[z]=1);const Yn=P[0]-a[z*2],se=P[1]-a[z*2+1],ee=Yn*Yn+se*se;if(M+=Math.log1p(ee),L+=Math.sqrt(ee),q+=1,!w)continue;const Dn=1/Math.sqrt(1+ee),Ae=Yn*Dn,de=se*Dn,te=b[0],Ie=b[1],Cn=b[2],H=b[3],Z=b[4],Un=b[5];k[0]=(-Ie*J+Cn*K)*Dn,k[1]=(te*J-Cn*V)*Dn,k[2]=(-te*K+Ie*V)*Dn,k[3]=te*Dn,k[4]=Ie*Dn,k[5]=Cn*Dn,h[0]=(-Z*J+Un*K)*Dn,h[1]=(H*J-Un*V)*Dn,h[2]=(-H*K+Z*V)*Dn,h[3]=H*Dn,h[4]=Z*Dn,h[5]=Un*Dn;for(let Xn=0;Xn<o.length;Xn++){const ae=o[Xn];k[6+Xn]=C[ae]*Dn,h[6+Xn]=C[jn+ae]*Dn}for(let Xn=0;Xn<c;Xn++){T[Xn]+=k[Xn]*Ae+h[Xn]*de;for(let ae=Xn;ae<c;ae++){const Qn=k[Xn]*k[ae]+h[Xn]*h[ae];R[Xn*c+ae]+=Qn,Xn!==ae&&(R[ae*c+Xn]+=Qn)}}}return{cost:M,meanErr:q>0?L/q:1/0,valid:q}};let O=1e-4,N=F(m,u,d,!0);if(N.valid<4)return{ok:!1,meanErrPx:1/0};for(let x=0;x<g;x++){U.set(R);for(let _=0;_<c;_++){const w=Math.max(R[_*c+_],1e-12);U[_*c+_]+=O*w,E[_]=-T[_]}if(!Do(U,E,I,c)){if(O*=10,O>1e8)break;continue}yo(I[0],I[1],I[2],m,0,p,0),y[0]=u[0]+I[3],y[1]=u[1]+I[4],y[2]=u[2]+I[5],v.set(d);for(let _=0;_<o.length;_++)v[o[_]]+=I[6+_];const A=F(p,y,v,!1);if(A.valid>=4&&A.valid>=N.valid&&A.cost<N.cost){const _=N.cost-A.cost<=1e-10*Math.max(1e-12,N.cost);if(m.set(p),u.set(y),d.set(v),_||x+1>=g){N=A;break}N=F(m,u,d,!0),O=Math.max(O/10,1e-12)}else if(O*=10,O>1e8)break}for(let x=0;x<9;x++)if(!Number.isFinite(m[x]))return{ok:!1,meanErrPx:1/0};for(let x=0;x<3;x++)if(!Number.isFinite(u[x]))return{ok:!1,meanErrPx:1/0};for(let x=0;x<jn;x++)if(!Number.isFinite(d[x]))return{ok:!1,meanErrPx:1/0};return S.set(d),n.rotation.set(m,e*9),n.translation.set(u,e*3),o.length>0&&(n.cameraParams.set(S,s*jn),n.raysDirty=!0),{ok:!0,meanErrPx:N.meanErr}}function fi(n,e,i,a,t,r,l=12,g=500,s=0){if(i<6)return null;const[f,o,c,m]=Et(a,t,r),u=f>1e-9?1/f:1,d=o>1e-9?1/o:1,p=l*l,y=new Float64Array(2),v=new Uint8Array(i),S=(j,V)=>{let K=0;for(let J=0;J<i;J++){const vn=n[J*3],hn=n[J*3+1],en=n[J*3+2],pn=j[0]*vn+j[1]*hn+j[2]*en+V[0],Yn=j[3]*vn+j[4]*hn+j[5]*en+V[1],se=j[6]*vn+j[7]*hn+j[8]*en+V[2];if(!(se>Se)){v[J]=0;continue}if(!St(a,t,r,pn,Yn,se,y,0)){v[J]=0;continue}const ee=y[0]-e[J*2],Dn=y[1]-e[J*2+1];ee*ee+Dn*Dn<=p?(v[J]=1,K+=1):v[J]=0}return K},P=new Float64Array(2),b=[],C=new Int32Array(i).fill(-1),k=new Float64Array(i*2);for(let j=0;j<i;j++){const V=(e[j*2]-c)*u,K=(e[j*2+1]-m)*d;if(Lo(a,t,r,V,K,P,0)){const J=b.length;C[j]=J,b.push(j),k[J*2]=P[0],k[J*2+1]=P[1]}}const h=b.length;if(h<6)return null;if(_r?.solve_pnp){let j=0,V=0,K=0;for(let en=0;en<h;en++){const pn=b[en]*3;j+=n[pn],V+=n[pn+1],K+=n[pn+2]}j/=h,V/=h,K/=h;const J=new Float32Array(h*3),vn=new Float32Array(h*2);for(let en=0;en<h;en++){const pn=b[en];J[en*3]=n[pn*3]-j,J[en*3+1]=n[pn*3+1]-V,J[en*3+2]=n[pn*3+2]-K,vn[en*2]=f*k[en*2]+c,vn[en*2+1]=o*k[en*2+1]+m}const hn=_r.solve_pnp(J,vn,f,o,c,m,l,g,s>>>0);if(hn&&hn.length>=12+h){const en=new Float64Array(9);for(let se=0;se<9;se++)en[se]=hn[se];const pn=new Float64Array([hn[9]-(en[0]*j+en[1]*V+en[2]*K),hn[10]-(en[3]*j+en[4]*V+en[5]*K),hn[11]-(en[6]*j+en[7]*V+en[8]*K)]),Yn=S(en,pn);if(Yn>=6)return{R:en,t:pn,inliers:v.slice(),inlierCount:Yn}}}const R=new Float64Array(144),U=new Float64Array(144),T=new Float64Array(144),E=new Float64Array(12),I=new Float64Array(12),B=new Float64Array(9),F=new Float64Array(9),O=new Float64Array(3),N=j=>{const V=j.length;if(V<6)return!1;let K=0,J=0,vn=0;for(let H=0;H<V;H++){const Z=j[H]*3;K+=n[Z],J+=n[Z+1],vn+=n[Z+2]}K/=V,J/=V,vn/=V;let hn=0;for(let H=0;H<V;H++){const Z=j[H]*3;hn+=Math.hypot(n[Z]-K,n[Z+1]-J,n[Z+2]-vn)}const en=hn>1e-12?Math.sqrt(3)*V/hn:1;R.fill(0);for(let H=0;H<V;H++){const Z=j[H],Un=C[Z];if(Un<0)continue;const Xn=(n[Z*3]-K)*en,ae=(n[Z*3+1]-J)*en,Qn=(n[Z*3+2]-vn)*en,Oe=k[Un*2],De=k[Un*2+1];I[0]=Xn,I[1]=ae,I[2]=Qn,I[3]=1,I[4]=0,I[5]=0,I[6]=0,I[7]=0,I[8]=-Oe*Xn,I[9]=-Oe*ae,I[10]=-Oe*Qn,I[11]=-Oe;for(let $n=0;$n<12;$n++){const Ye=I[$n];for(let Me=$n;Me<12;Me++)R[$n*12+Me]+=Ye*I[Me]}I[0]=0,I[1]=0,I[2]=0,I[3]=0,I[4]=Xn,I[5]=ae,I[6]=Qn,I[7]=1,I[8]=-De*Xn,I[9]=-De*ae,I[10]=-De*Qn,I[11]=-De;for(let $n=0;$n<12;$n++){const Ye=I[$n];for(let Me=$n;Me<12;Me++)R[$n*12+Me]+=Ye*I[Me]}}for(let H=0;H<12;H++)for(let Z=H+1;Z<12;Z++)R[Z*12+H]=R[H*12+Z];const pn=ai(R,12,U,T,E);if(!pn)return!1;B[0]=pn[0],B[1]=pn[1],B[2]=pn[2],B[3]=pn[4],B[4]=pn[5],B[5]=pn[6],B[6]=pn[8],B[7]=pn[9],B[8]=pn[10];let Yn=pn[3],se=pn[7],ee=pn[11];if(ee<0){for(let H=0;H<9;H++)B[H]=-B[H];Yn=-Yn,se=-se,ee=-ee}const Dn=Math.hypot(B[0],B[1],B[2],B[3],B[4],B[5],B[6],B[7],B[8])/Math.sqrt(3);if(!(Dn>1e-12)||!Number.isFinite(Dn))return!1;for(let H=0;H<9;H++)F[H]=B[H]/Dn;let Ae=Yn/Dn,de=se/Dn,te=ee/Dn;if(F[0]*(F[4]*F[8]-F[5]*F[7])-F[1]*(F[3]*F[8]-F[5]*F[6])+F[2]*(F[3]*F[7]-F[4]*F[6])<0){for(let H=0;H<9;H++)F[H]=-F[H];Ae=-Ae,de=-de,te=-te}if(!ci(F))return!1;O[0]=Ae/en-(F[0]*K+F[1]*J+F[2]*vn),O[1]=de/en-(F[3]*K+F[4]*J+F[5]*vn),O[2]=te/en-(F[6]*K+F[7]*J+F[8]*vn);let Cn=0;for(let H=0;H<V;H++){const Z=j[H]*3;F[6]*n[Z]+F[7]*n[Z+1]+F[8]*n[Z+2]+O[2]>Se&&(Cn+=1)}return!(Cn<V*.5)},x=new Float64Array(9),A=new Float64Array(3);let _=!1;const w=new Uint8Array(i);let M=0,L=(s^2654435769)>>>0||12345;const q=j=>(L^=L<<13,L^=L>>>17,L^=L<<5,(L>>>0)%j),z=Math.max(0,g),Y=[];if(N(b)){const j=S(F,O);j>M&&(M=j,_=!0,x.set(F),A.set(O),w.set(v))}for(let j=0;j<z&&M<i*.9;j++){for(Y.length=0;Y.length<6;){const K=b[q(h)];Y.includes(K)||Y.push(K)}if(!N(Y))continue;const V=S(F,O);V>M&&(M=V,_=!0,x.set(F),A.set(O),w.set(v))}if(!_||M<6)return null;const G=[];for(let j=0;j<i;j++)w[j]&&C[j]>=0&&G.push(j);if(N(G)){const j=S(F,O);j>=M&&(M=j,x.set(F),A.set(O),w.set(v))}return{R:x,t:A,inliers:w,inlierCount:M}}const ui=15,mi=256,di=10,gi=3,Cr=new Float64Array(3),Br=new Float64Array(3),lt=new Float64Array(3),xt=new Float64Array(9);let Er=new Uint8Array(32),Fr=new Float64Array(96),Ao=new Float64Array(96),nr=new Int32Array(32),kr=new Int32Array(32),gr=new Float64Array(32),Qr=0;function pi(n,e,i,a,t){const r=i*9,l=i*3,g=e[l],s=e[l+1],f=e[l+2];a[t]=-(n[r]*g+n[r+3]*s+n[r+6]*f),a[t+1]=-(n[r+1]*g+n[r+4]*s+n[r+7]*f),a[t+2]=-(n[r+2]*g+n[r+5]*s+n[r+8]*f)}function Rr(n,e,i,a,t,r,l,g,s,f,o){if(o<=0)return!0;if(o>Math.PI*.5)return!1;const c=l-n,m=g-e,u=s-i,d=l-a,p=g-t,y=s-r,v=c*c+m*m+u*u,S=d*d+p*p+y*y;if(!(v>1e-36)||!(S>1e-36))return!1;const P=c*d+m*p+u*y;return P*P<=f*v*S}function zo(n,e,i,a,t,r,l,g,s,f,o,c){const m=i*9,u=l*9,d=n[m]*a+n[m+3]*t+n[m+6]*r,p=n[m+1]*a+n[m+4]*t+n[m+7]*r,y=n[m+2]*a+n[m+5]*t+n[m+8]*r,v=n[u]*g+n[u+3]*s+n[u+6]*f,S=n[u+1]*g+n[u+4]*s+n[u+7]*f,P=n[u+2]*g+n[u+5]*s+n[u+8]*f,b=i*3,C=l*3,k=e[b],h=e[b+1],R=e[b+2],U=e[C],T=e[C+1],E=e[C+2],I=k-U,B=h-T,F=R-E,O=d*d+p*p+y*y,N=d*v+p*S+y*P,x=v*v+S*S+P*P,A=O*x-N*N;if(!(A>1e-12)||!Number.isFinite(A))return!1;const _=d*I+p*B+y*F,w=v*I+S*B+P*F,M=1/A,L=(N*w-x*_)*M,q=(O*w-N*_)*M;if(!(L>Se&&q>Se)||!Number.isFinite(L)||!Number.isFinite(q))return!1;const z=.5*(k+L*d+U+q*v),Y=.5*(h+L*p+T+q*S),G=.5*(R+L*y+E+q*P);return!Number.isFinite(z)||!Number.isFinite(Y)||!Number.isFinite(G)?!1:(o[c]=z,o[c+1]=Y,o[c+2]=G,!0)}function yi(n,e,i,a,t,r,l,g,s){const f=l*3;if(Fr.length<f){let B=Fr.length;for(;B<f;)B*=2;Fr=new Float64Array(B),Ao=new Float64Array(B)}const o=Fr,c=Ao;let m=0,u=0,d=0,p=0;for(let B=0;B<l;B++){if(!r[B])continue;const F=t[B],O=F*3,N=e[O],x=e[O+1],A=e[O+2];if(N*N+x*x+A*A<=1e-12)continue;const _=i[F],w=_*9;let M=n[w]*N+n[w+3]*x+n[w+6]*A,L=n[w+1]*N+n[w+4]*x+n[w+7]*A,q=n[w+2]*N+n[w+5]*x+n[w+8]*A;const z=Math.hypot(M,L,q);if(!(z>1e-12)||!Number.isFinite(z))continue;const Y=1/z;M*=Y,L*=Y,q*=Y;const G=_*3,j=a[G],V=a[G+1],K=a[G+2],J=m*3;o[J]=j,o[J+1]=V,o[J+2]=K,c[J]=M,c[J+1]=L,c[J+2]=q,u+=j,d+=V,p+=K,m+=1}if(m<2)return!1;const y=1/m;u*=y,d*=y,p*=y;let v=0,S=0,P=0,b=0,C=0,k=0,h=0,R=0,U=0;for(let B=0;B<m;B++){const F=B*3,O=c[F],N=c[F+1],x=c[F+2];v+=1-O*O,S-=O*N,P-=O*x,b+=1-N*N,C-=N*x,k+=1-x*x;const A=o[F]-u,_=o[F+1]-d,w=o[F+2]-p,M=O*A+N*_+x*w;h+=A-O*M,R+=_-N*M,U+=w-x*M}if(!Uo(v,S,P,b,C,k,xt,0))return!1;const T=u+(xt[0]*h+xt[1]*R+xt[2]*U),E=d+(xt[3]*h+xt[4]*R+xt[5]*U),I=p+(xt[6]*h+xt[7]*R+xt[8]*U);return!Number.isFinite(T)||!Number.isFinite(E)||!Number.isFinite(I)?!1:(g[s]=T,g[s+1]=E,g[s+2]=I,!0)}function no(n,e,i,a,t,r){const l=i*9,g=i*3;return n[l+6]*a+n[l+7]*t+n[l+8]*r+e[g+2]>Se}function bi(n,e,i,a,t,r,l,g,s){const f=i*9,o=i*3,c=n[f]*l+n[f+1]*g+n[f+2]*s+e[o],m=n[f+3]*l+n[f+4]*g+n[f+5]*s+e[o+1],u=n[f+6]*l+n[f+7]*g+n[f+8]*s+e[o+2];if(!(u>Se))return Math.PI;const d=Math.hypot(c,m,u);if(!(d>1e-18))return Math.PI;const p=(a*c+t*m+r*u)/d,y=p>1?1:p<-1?-1:p;return Math.acos(y)}function vi(n,e,i,a,t,r,l,g,s,f,o=0){if(l<2)return{ok:!1,x:0,y:0,z:0,inlierCount:0};const c=g>0&&g<Math.PI*.5,m=c?Math.cos(g):0,u=m*m,d=c?1-u:g*g,p=g*g,y=l*(c?d:p)+1,v=s>0&&s<=Math.PI*.5?Math.cos(s):1,S=v*v;let P=!1,b=-1,C=0;const k=(T,E,I,B)=>{let F=0,O=0;B&&B.fill(0,0,l);const N=t.length/3;if(nr.length<N){let A=nr.length;for(;A<N;)A*=2;nr=new Int32Array(A),kr=new Int32Array(A),gr=new Float64Array(A),Qr=0}let x=Qr+1;x===2147483647&&(nr.fill(0),x=1),Qr=x;for(let A=0;A<l;A++){const _=r[A],w=a[_],M=_*3,L=i[M],q=i[M+1],z=i[M+2];if(L*L+q*q+z*z<=1e-12)continue;let Y=-1;if(c){const G=w*9,j=w*3,V=n[G]*T+n[G+1]*E+n[G+2]*I+e[j],K=n[G+3]*T+n[G+4]*E+n[G+5]*I+e[j+1],J=n[G+6]*T+n[G+7]*E+n[G+8]*I+e[j+2];if(J>Se){const vn=V*V+K*K+J*J,hn=L*V+q*K+z*J,en=hn*hn;if(vn>1e-36&&hn>0&&en>=u*vn){const pn=1-en/vn;Y=pn>0?pn:0}}}else{const G=bi(n,e,w,L,q,z,T,E,I),j=G*G;j<=p&&(Y=j)}if(!(Y<0)){if(nr[w]!==x)nr[w]=x,kr[w]=A,gr[w]=Y,F+=1,O+=Y,B&&(B[A]=1);else if(Y<gr[w]){const G=kr[w];O+=Y-gr[w],kr[w]=A,gr[w]=Y,B&&(B[G]=0,B[A]=1)}}}return F-O/y},h=(T,E,I,B)=>{for(let F=0;F<l;F++){if(!B[F])continue;const O=a[r[F]]*3,N=t[O],x=t[O+1],A=t[O+2];for(let _=F+1;_<l;_++){if(!B[_])continue;const w=a[r[_]]*3;if(Rr(N,x,A,t[w],t[w+1],t[w+2],T,E,I,S,s))return!0}}return!1},R=(T,E)=>{const I=r[T],B=r[E],F=a[I],O=a[B];if(F===O)return;const N=I*3,x=B*3,A=i[N],_=i[N+1],w=i[N+2],M=i[x],L=i[x+1],q=i[x+2];if(A*A+_*_+w*w<=1e-12||M*M+L*L+q*q<=1e-12||!zo(n,t,F,A,_,w,O,M,L,q,Cr,0))return;const z=Cr[0],Y=Cr[1],G=Cr[2];if(!no(n,e,F,z,Y,G)||!no(n,e,O,z,Y,G))return;const j=F*3,V=O*3;if(!Rr(t[j],t[j+1],t[j+2],t[V],t[V+1],t[V+2],z,Y,G,S,s))return;const K=k(z,Y,G,null);K>b&&(b=K,lt[0]=z,lt[1]=Y,lt[2]=G,P=!0)};if(l<=ui)for(let T=1;T<l;T++)for(let E=0;E<T;E++)R(E,T);else{let T=o+l*131>>>0||2654435769;const E=l-1;for(let I=0;I<mi;I++){T^=T<<13,T^=T>>>17,T^=T<<5;const B=(T>>>0)%l;T^=T<<13,T^=T>>>17,T^=T<<5;let F=(T>>>0)%E;F>=B&&(F+=1),R(B,F)}}if(!P)return f.fill(0,0,l),{ok:!1,x:0,y:0,z:0,inlierCount:0};b=k(lt[0],lt[1],lt[2],f),C=0;for(let T=0;T<l;T++)C+=f[T];Er.length<l&&(Er=new Uint8Array(Math.max(l,Er.length*2)));const U=Er;for(let T=0;T<di&&C>2&&yi(n,i,a,t,r,f,l,Br,0);T++){const E=Br[0],I=Br[1],B=Br[2];let F=!0;for(let x=0;x<l;x++)if(f[x]&&!no(n,e,a[r[x]],E,I,B)){F=!1;break}if(!F)break;const O=k(E,I,B,U);if(O<=b+1e-12||!h(E,I,B,U))break;b=O,lt[0]=E,lt[1]=I,lt[2]=B;let N=0;for(let x=0;x<l;x++){const A=U[x];f[x]=A,N+=A}C=N}return C<2?(f.fill(0,0,l),{ok:!1,x:0,y:0,z:0,inlierCount:0}):{ok:!0,x:lt[0],y:lt[1],z:lt[2],inlierCount:C}}const xi=5*Math.PI/180,Pi=.2,wi=5,Si=64;function Ii(n,e){if(e<=n.alive.length)return;let i=Math.max(64,n.alive.length);for(;i<e;)i*=2;const a=new Float64Array(i*3);a.set(n.xyz.subarray(0,n.pointCount*3)),n.xyz=a;const t=new Uint8Array(i*3);t.set(n.rgb.subarray(0,n.pointCount*3)),n.rgb=t;const r=new Uint8Array(i);r.set(n.hasColor.subarray(0,n.pointCount)),n.hasColor=r;const l=new Uint8Array(i);l.set(n.alive.subarray(0,n.pointCount)),n.alive=l}function Go(n,e,i,a,t=200,r=200,l=200,g=0){const s=n.pointCount;return Ii(n,s+1),n.xyz[s*3]=e,n.xyz[s*3+1]=i,n.xyz[s*3+2]=a,n.rgb[s*3]=t,n.rgb[s*3+1]=r,n.rgb[s*3+2]=l,n.hasColor[s]=g,n.alive[s]=1,n.pointCount=s+1,s}function Ke(n){let e=0;for(let a=0;a<n.pointCount;a++)n.alive[a]&&(e+=1);let i=0;for(let a=0;a<n.numKeypoints;a++){const t=n.pointOf[a];t>=0&&n.alive[t]&&(i+=1)}return{numPoints:e,numObservations:i}}function rt(n){const{pointCount:e,alive:i,numKeypoints:a,pointOf:t}=n,r=new Int32Array(e);let l=0;for(let m=0;m<e;m++)i[m]&&(l+=1);for(let m=0;m<a;m++){const u=t[m];u>=0&&i[u]&&(r[u]+=1)}const g=new Int32Array(e+1);for(let m=0;m<e;m++)g[m+1]=g[m]+r[m];const s=g[e],f=new Int32Array(s),o=new Int32Array(s),c=new Int32Array(g.subarray(0,e));for(let m=0;m<a;m++){const u=t[m];if(u>=0&&i[u]){const d=c[u]++;f[d]=m,o[d]=u}}return{numLivePoints:l,obsKp:f,obsPt:o,ptPtr:g}}function bo(n){const e=new Float64Array(n.numImages*3);for(let i=0;i<n.numImages;i++)n.registered[i]&&pi(n.rotation,n.translation,i,e,i*3);return e}function Lr(n,e){const i=e*3,a=n[i],t=n[i+1],r=n[i+2];return a*a+t*t+r*r>1e-12}function vo(n){const{pointCount:e,alive:i,numKeypoints:a,pointOf:t,imageOf:r}=n,l=new Int32Array(e);for(let d=0;d<a;d++){const p=t[d];p>=0&&i[p]&&(l[p]+=1)}const g=new Int32Array(e+1);for(let d=0;d<e;d++)g[d+1]=g[d]+l[d];const s=new Int32Array(g[e]),f=new Int32Array(g.subarray(0,e));for(let d=0;d<a;d++){const p=t[d];p>=0&&i[p]&&(s[f[p]++]=r[d])}let o=new Int32Array(Math.max(64,e,i.length));o.fill(-1);let c=new Int32Array(256),m=new Int32Array(256),u=0;return{has(d,p){if(d<e){const y=g[d],v=g[d+1];for(let S=y;S<v;S++)if(s[S]===p)return!0}if(d<o.length){let y=o[d];for(;y!==-1;){if(m[y]===p)return!0;y=c[y]}}return!1},add(d,p){if(d>=o.length){const v=Math.max(d+1,o.length*2),S=new Int32Array(v);S.fill(-1),S.set(o),o=S}if(u>=m.length){const v=m.length*2,S=new Int32Array(v);S.set(c),c=S;const P=new Int32Array(v);P.set(m),m=P}const y=u++;m[y]=p,c[y]=o[d],o[d]=y}}}function hi(n,e){let i=new Uint8Array(Math.max(64,n.pointCount,n.alive.length));const{imageOffset:a,pointOf:t,alive:r}=n,l=a[e],g=a[e+1];for(let s=l;s<g;s++){const f=t[s];if(f>=0&&r[f]){if(f>=i.length){const o=new Uint8Array(Math.max(f+1,i.length*2));o.set(i),i=o}i[f]=1}}return{has(s,f){return f===e&&s<i.length&&i[s]===1},add(s,f){if(f===e){if(s>=i.length){const o=new Uint8Array(Math.max(s+1,i.length*2));o.set(i),i=o}i[s]=1}}}}function Co(n,e,i,a,t,r,l){a!==void 0&&(t[a]=1);const{corrPtr:g,corrTarget:s,imageOf:f,registered:o,pointOf:c,rays:m}=n;for(let u=0;u<i;u++){const d=e[u];if(t[d])continue;const p=g[d],y=g[d+1];let v=!1;for(let S=p;S<y;S++){const P=s[S];if(r[P]!==l&&o[f[P]]&&!(c[P]>=0)&&Lr(m,P)){v=!0;break}}v||(t[d]=1)}}function Ai(n,e,i,a,t,r,l,g,s,f,o=0){let c=0,m=i,u=a;const d=new Uint8Array(Math.max(2,a));let p=0;for(;u>=2;){const y=vi(n.rotation,n.translation,n.rays,n.imageOf,e,m,u,n.maxAngleErrorRad,n.minTriangulationAngleRad,d,t+p*97);if(!y.ok){if(g&&p===0)if(f&&o>0)Co(n,m,u,l,g,f,o);else{for(let h=0;h<u;h++)g[m[h]]=1;l!==void 0&&(g[l]=1)}break}let v=r.curStamp+1;v===2147483647&&(r.stamp.fill(0),v=1),r.curStamp=v;let S=0;for(let h=0;h<u;h++){if(!d[h])continue;const R=m[h],U=n.imageOf[R];if(r.stamp[U]!==v)r.stamp[U]=v,r.slot[U]=h,r.err[U]=-1,S+=1;else{const T=r.slot[U];let E=r.err[U];E<0&&(E=tr(n,m[T],y.x,y.y,y.z),r.err[U]=E);const I=tr(n,R,y.x,y.y,y.z);I<E?(d[T]=0,r.slot[U]=h,r.err[U]=I):d[h]=0}}if(S<2){if(g&&p===0)if(f&&o>0)Co(n,m,u,l,g,f,o);else{for(let h=0;h<u;h++)g[m[h]]=1;l!==void 0&&(g[l]=1)}break}const P=Go(n,y.x,y.y,y.z);let b=0;for(let h=0;h<u;h++)if(d[h]){const R=m[h];n.pointOf[R]=P,s&&s.add(P,n.imageOf[R]),c+=1}else b+=1;if(b<gi)break;const C=new Int32Array(b);let k=0;for(let h=0;h<u;h++)d[h]||(C[k++]=m[h]);m=C,u=b,p+=1}return c}function xo(n,e){To(n);const i=bo(n),{registered:a,corrPtr:t,corrTarget:r,imageOf:l,pointOf:g,imageOffset:s,numImages:f,rays:o}=n;let c=-1;if(e){let P=0;for(let b=0;b<f;b++)if(e[b]&&(P+=1,c=b,P>1)){c=-1;break}if(P===0)return 0}const m=c>=0?hi(n,c):vo(n),u={stamp:new Int32Array(f),slot:new Int32Array(f),err:new Float64Array(f),curStamp:0};let d=0,p=new Int32Array(32);const y=new Uint8Array(n.numKeypoints),v=new Int32Array(n.numKeypoints);let S=0;for(let P=0;P<f;P++){if(!a[P]||e&&!e[P])continue;const b=s[P],C=s[P+1];for(let k=b;k<C;k++){const h=t[k],R=t[k+1];if(h===R||!Lr(o,k))continue;if(g[k]<0){let I=-1,B=n.maxAngleErrorRad;for(let F=h;F<R;F++){const O=r[F],N=l[O];if(!a[N])continue;const x=g[O];if(x<0||!n.alive[x]||m.has(x,P))continue;const A=x*3,_=tr(n,k,n.xyz[A],n.xyz[A+1],n.xyz[A+2]);_<=B&&(B=_,I=x)}I>=0&&(g[k]=I,m.add(I,P),d+=1)}if(y[k])continue;S+=1,S===2147483647&&(v.fill(0),S=1);let U=0;const T=g[k]<0,E=R-h+(T?1:0);p.length<E&&(p=new Int32Array(Math.max(E,p.length*2))),T&&(p[U++]=k,v[k]=S);for(let I=h;I<R;I++){const B=r[I],F=l[B];a[F]&&(g[B]>=0||Lr(o,B)&&v[B]!==S&&(v[B]=S,p[U++]=B))}U>=2&&(d+=Ai(n,i,p,U,k,u,k,y,m,v,S))}}return d}function Vo(n){To(n);const e=bo(n),{pairImages:i,matchPtr:a,matchKpA:t,matchKpB:r,registered:l,pointOf:g,alive:s,imageOf:f,rays:o,rotation:c,translation:m,maxAngleErrorRad:u,minTriangulationAngleRad:d}=n,p=vo(n),y=i.length>>>1,v=new Float64Array(3),S=u>0&&u<Math.PI*.5,P=S?Math.cos(u):0,b=P*P,C=d>0&&d<=Math.PI*.5?Math.cos(d):1,k=C*C;let h=0;for(let R=0;R<y;R++){const U=i[R*2],T=i[R*2+1];if(!l[U]||!l[T])continue;const E=a[R],I=a[R+1],B=I-E;if(B===0)continue;let F=0;for(let Y=E;Y<I;Y++){const G=g[t[Y]];G>=0&&s[G]&&G===g[r[Y]]&&(F+=1)}if(F>=Pi*B)continue;const O=U*9,N=U*3,x=T*9,A=T*3,_=e[N],w=e[N+1],M=e[N+2],L=e[A],q=e[A+1],z=e[A+2];for(let Y=E;Y<I;Y++){const G=t[Y],j=r[Y],V=g[G]>=0&&s[g[G]]?g[G]:-1,K=g[j]>=0&&s[g[j]]?g[j]:-1;if(!(V>=0&&K>=0))if(V>=0||K>=0){const J=V>=0?V:K,vn=V>=0?j:G;if(!Lr(o,vn))continue;const hn=f[vn];if(p.has(J,hn))continue;const en=J*3;tr(n,vn,n.xyz[en],n.xyz[en+1],n.xyz[en+2])<=xi&&(g[vn]=J,p.add(J,hn),h+=1)}else{const J=f[G],vn=f[j];if(J===vn)continue;const hn=o[G*3],en=o[G*3+1],pn=o[G*3+2],Yn=o[j*3],se=o[j*3+1],ee=o[j*3+2];if(hn*hn+en*en+pn*pn<=1e-12||Yn*Yn+se*se+ee*ee<=1e-12||!zo(c,e,J,hn,en,pn,vn,Yn,se,ee,v,0))continue;const Dn=v[0],Ae=v[1],de=v[2],te=J===U&&vn===T,Ie=te?O:J*9,Cn=te?N:J*3,H=te?x:vn*9,Z=te?A:vn*3,Un=c[Ie+6]*Dn+c[Ie+7]*Ae+c[Ie+8]*de+m[Cn+2],Xn=c[H+6]*Dn+c[H+7]*Ae+c[H+8]*de+m[Z+2];if(!(Un>Se&&Xn>Se)||!Rr(te?_:e[Cn],te?w:e[Cn+1],te?M:e[Cn+2],te?L:e[Z],te?q:e[Z+1],te?z:e[Z+2],Dn,Ae,de,k,d))continue;if(S){const Qn=c[Ie]*Dn+c[Ie+1]*Ae+c[Ie+2]*de+m[Cn],Oe=c[Ie+3]*Dn+c[Ie+4]*Ae+c[Ie+5]*de+m[Cn+1],De=Qn*Qn+Oe*Oe+Un*Un,$n=hn*Qn+en*Oe+pn*Un;if(!(De>1e-36&&$n>0&&$n*$n>=b*De))continue;const Ye=c[H]*Dn+c[H+1]*Ae+c[H+2]*de+m[Z],Me=c[H+3]*Dn+c[H+4]*Ae+c[H+5]*de+m[Z+1],Ze=Ye*Ye+Me*Me+Xn*Xn,Je=Yn*Ye+se*Me+ee*Xn;if(!(Ze>1e-36&&Je>0&&Je*Je>=b*Ze))continue}else if(tr(n,G,Dn,Ae,de)>u||tr(n,j,Dn,Ae,de)>u)continue;const ae=Go(n,Dn,Ae,de);g[G]=ae,g[j]=ae,p.add(ae,J),p.add(ae,vn),h+=2}}}return h}function Nr(n){const{corrPtr:e,corrTarget:i,imageOf:a,registered:t,pointOf:r,alive:l,xyz:g,numKeypoints:s,numImages:f}=n,o=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,c=vo(n);let m=[],u=[];for(let P=0;P<s;P++){const b=r[P];b>=0&&l[b]&&t[a[P]]&&(m.push(P),u.push(b))}const d=new Int32Array(s),p=new Int32Array(s),y=new Float64Array(s),v=[];let S=0;for(let P=0;P<wi&&m.length>0;P++){const b=P+1;v.length=0;for(let R=0;R<m.length;R++){const U=m[R],T=u[R],E=T*3,I=g[E],B=g[E+1],F=g[E+2],O=e[U],N=e[U+1];for(let x=O;x<N;x++){const A=i[x];if(r[A]>=0)continue;const _=a[A];if(!t[_]||c.has(T,_))continue;const w=vr(n,A,I,B,F);w>o||(d[A]!==b?(d[A]=b,p[A]=T,y[A]=w,v.push(A)):w<y[A]&&(y[A]=w,p[A]=T))}}if(v.length===0)break;const C=new Map;for(let R=0;R<v.length;R++){const U=v[R],T=p[U],E=a[U];if(c.has(T,E))continue;const I=T*f+E,B=C.get(I);(B===void 0||y[U]<y[B])&&C.set(I,U)}const k=[],h=[];for(const R of C.values()){const U=p[R];r[R]=U,c.add(U,a[R]),k.push(R),h.push(U)}if(k.length===0)break;S+=k.length,m=k,u=h}return S}function Tr(n,e){const{corrPtr:i,corrTarget:a,pointOf:t,alive:r,xyz:l,imageOf:g}=n,s=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,f=e??rt(n);if(f.numLivePoints<2)return 0;const{obsKp:o,ptPtr:c}=f,m=n.pointCount+1,u=new Set,d=new Uint8Array(n.pointCount),p=new Int32Array(n.numImages);let y=0;const v=new Map;let S=0;const P=k=>{const h=v.get(k);if(h!==void 0)return h;const R=c[k],U=c[k+1];if(!e)return o.subarray(R,U);let T=0;for(let B=R;B<U;B++)t[o[B]]!==k&&(T+=1);if(T===0)return o.subarray(R,U);const E=new Int32Array(U-R-T);let I=0;for(let B=R;B<U;B++){const F=o[B];t[F]===k&&(E[I++]=F)}return v.set(k,E),E};let b=null,C=f.numLivePoints;for(let k=0;k<Si&&C>=2;k++){const h=k+1,R=[],U=E=>{if(E<0||!r[E]||d[E]===h)return;const I=P(E),B=I.length;if(B!==0)for(let F=0;F<B;F++){const O=I[F],N=i[O],x=i[O+1];for(let A=N;A<x;A++){const _=a[A],w=t[_];if(w<0||w===E||!r[w]||d[w]===h)continue;const M=E<w?E:w,L=E<w?w:E,q=M*m+L;if(u.has(q))continue;u.add(q);const z=M===E?I:P(M),Y=L===E?I:P(L),G=z.length,j=Y.length;if(G===0||j===0)continue;y+=1,y===2147483647&&(p.fill(0),y=1);let V=!1;for(let pn=0;pn<G;pn++){const Yn=g[z[pn]];if(p[Yn]===y){V=!0;break}p[Yn]=y}if(!V)for(let pn=0;pn<j;pn++){const Yn=g[Y[pn]];if(p[Yn]===y){V=!0;break}p[Yn]=y}if(V)continue;const K=1/(G+j),J=(G*l[M*3]+j*l[L*3])*K,vn=(G*l[M*3+1]+j*l[L*3+1])*K,hn=(G*l[M*3+2]+j*l[L*3+2])*K;let en=!0;for(let pn=0;pn<G;pn++)if(vr(n,z[pn],J,vn,hn)>s){en=!1;break}if(en){for(let pn=0;pn<j;pn++)if(vr(n,Y[pn],J,vn,hn)>s){en=!1;break}}if(en){d[M]=h,d[L]=h,R.push({a:M,b:L,mx:J,my:vn,mz:hn,lenSum:G+j});return}}}};if(b===null)for(let E=0;E<n.pointCount;E++)U(E);else for(let E=0;E<b.length;E++)U(b[E]);if(R.length===0)break;const T=new Array(R.length);for(let E=0;E<R.length;E++){const{a:I,b:B,mx:F,my:O,mz:N,lenSum:x}=R[E],A=P(I),_=P(B),w=new Int32Array(A.length+_.length);w.set(A,0),w.set(_,A.length),v.set(I,w),v.delete(B),n.xyz[I*3]=F,n.xyz[I*3+1]=O,n.xyz[I*3+2]=N,!n.hasColor[I]&&n.hasColor[B]&&(n.rgb[I*3]=n.rgb[B*3],n.rgb[I*3+1]=n.rgb[B*3+1],n.rgb[I*3+2]=n.rgb[B*3+2],n.hasColor[I]=1);for(let M=0;M<_.length;M++)n.pointOf[_[M]]=I;n.alive[B]=0,C-=1,S+=x,T[E]=I}b=T}return S}function rr(n,e){const i=e??rt(n),{obsKp:a,ptPtr:t}=i,{rotation:r,translation:l,imageOf:g,xyz:s,pointOf:f,alive:o}=n;let c=0;for(let m=0;m<n.pointCount;m++){if(!o[m])continue;const u=t[m],d=t[m+1],p=d-u;if(p<2){for(let b=u;b<d;b++)f[a[b]]=-1;o[m]=0,c+=p;continue}const y=s[m*3],v=s[m*3+1],S=s[m*3+2];let P=0;for(let b=u;b<d;b++){const C=a[b],k=g[C],h=k*9,R=k*3;r[h+6]*y+r[h+7]*v+r[h+8]*S+l[R+2]>Se||(P+=1)}if(P!==0)if(p-P<2){for(let b=u;b<d;b++)f[a[b]]=-1;o[m]=0,c+=p}else for(let b=u;b<d;b++){const C=a[b],k=g[C],h=k*9,R=k*3;r[h+6]*y+r[h+7]*v+r[h+8]*S+l[R+2]>Se||(f[C]=-1,c+=1)}}return c}function or(n,e,i,a){const t=n.maxReprojectionErrorPx,r=n.minTriangulationAngleRad,l=t*t,g=r>0&&r<=Math.PI*.5?Math.cos(r):1,s=g*g,f=a??rt(n),{obsKp:o,ptPtr:c}=f,{xyz:m,pointOf:u,alive:d,imageOf:p}=n,y=bo(n),v=new Int32Array(n.numImages),S=new Int32Array(n.numImages),P=new Float64Array(n.numImages);let b=0,C=new Int32Array(32),k=0;for(let h=0;h<n.pointCount;h++){if(!d[h])continue;const R=c[h],U=c[h+1],T=U-R;if(!a&&T<2){for(let x=R;x<U;x++)u[o[x]]=-1;d[h]=0,k+=T;continue}const E=m[h*3],I=m[h*3+1],B=m[h*3+2];if(!Number.isFinite(E)||!Number.isFinite(I)||!Number.isFinite(B)){let x=0;for(let A=R;A<U;A++){const _=o[A];(!a||u[_]===h)&&(u[_]=-1,x+=1)}d[h]=0,k+=x;continue}C.length<T&&(C=new Int32Array(Math.max(T,C.length*2))),b+=1,b===2147483647&&(v.fill(0),b=1);let F=0,O=0;for(let x=R;x<U;x++){const A=o[x];if(a&&u[A]!==h)continue;F+=1;const _=vr(n,A,E,I,B);if(_<=l){const w=p[A];v[w]!==b?(v[w]=b,S[w]=O,P[w]=_,C[O++]=A):_<P[w]?(u[C[S[w]]]=-1,C[S[w]]=A,P[w]=_):u[A]=-1}else u[A]=-1}if(O<2){for(let x=0;x<O;x++)u[C[x]]=-1;d[h]=0,k+=F;continue}k+=F-O;let N=!1;for(let x=0;x<O&&!N;x++){const A=p[C[x]]*3,_=y[A],w=y[A+1],M=y[A+2];for(let L=x+1;L<O;L++){const q=p[C[L]]*3;if(Rr(_,w,M,y[q],y[q+1],y[q+2],E,I,B,s,r)){N=!0;break}}}if(!N){for(let x=0;x<O;x++)u[C[x]]=-1;d[h]=0,k+=O}}return k}function Nt(n){const{numKeypoints:e,pointOf:i,alive:a,xyz:t}=n;let r=0,l=0;for(let g=0;g<e;g++){const s=i[g];if(s<0||!a[s])continue;const f=vr(n,g,t[s*3],t[s*3+1],t[s*3+2]);Number.isFinite(f)&&(r+=Math.sqrt(f),l+=1)}return l>0?r/l:0}const Ci=900,Bi=2e6;function Ei(n,e,i){const{obsKp:a,ptPtr:t}=i.existingCsr??rt(n),r=i.existingCsr!==void 0,l=i.maxObsPerPoint!==void 0&&i.maxObsPerPoint>=4?Math.floor(i.maxObsPerPoint):0;let g=null;if(l>0){g=new Uint32Array(n.numImages);for(let x=0;x<n.pointCount;x++){if(!n.alive[x])continue;const A=t[x],_=t[x+1];for(let w=A;w<_;w++){const M=a[w];if(r&&n.pointOf[M]!==x)continue;const L=n.imageOf[M];n.registered[L]&&(i.includeImages&&!i.includeImages[L]||(g[L]+=1))}}}const s=[],f=[],o=[],c=[0],m=[];let u=new Uint8Array(0);for(let x=0;x<n.pointCount;x++){if(!n.alive[x])continue;const A=t[x],_=t[x+1];m.length=0;let w=!0,M=-1;for(let q=A;q<_;q++){const z=a[q];if(r&&n.pointOf[z]!==x)continue;const Y=n.imageOf[z];n.registered[Y]&&(i.includeImages&&!i.includeImages[Y]||(Y<M&&(w=!1),M=Y,m.push(z)))}if(m.length<2)continue;w||m.sort((q,z)=>n.imageOf[q]-n.imageOf[z]);const L=s.length;if(s.push(x),l>0&&g&&m.length>l){const q=m.length;u.length<q?u=new Uint8Array(q):u.fill(0,0,q),u[0]=1,u[q-1]=1;for(let z=1;z<l-1;z++)u[Math.round(z*(q-1)/(l-1))]=1;for(let z=0;z<q;z++){const Y=m[z];(u[z]||g[n.imageOf[Y]]<24)&&(f.push(Y),o.push(L))}}else for(let q=0;q<m.length;q++)f.push(m[q]),o.push(L);c.push(f.length)}const d=s.length,p=f.length,y=Int32Array.from(f),v=Int32Array.from(o),S=Int32Array.from(c),P=new Int32Array(p),b=new Int32Array(p),C=new Uint8Array(n.numImages),k=new Uint8Array(n.numCameras);for(let x=0;x<p;x++){const A=n.imageOf[y[x]];P[x]=A;const _=n.imageCamera[A];b[x]=_,C[A]=1,k[_]=1}const h=new Uint8Array(n.numImages*6);for(let x=0;x<n.numImages;x++)if(!C[x]||e.constantPose[x])for(let A=0;A<6;A++)h[x*6+A]=1;for(const x of e.fixedTranslation)x.image>=0&&x.image<n.numImages&&(h[x.image*6+3+x.axis]=1);let R=0;const U=new Int32Array(n.numImages*6).fill(-1),T=new Int32Array(n.numImages).fill(-1),E=new Int32Array(n.numImages);for(let x=0;x<n.numImages;x++){let A=0;for(let _=0;_<6;_++)h[x*6+_]||(A===0&&(T[x]=R),U[x*6+_]=R++,A+=1);E[x]=A}const I=R,B=new Array(n.numCameras),F=new Int32Array(n.numCameras*jn).fill(-1);for(let x=0;x<n.numCameras;x++){if(!k[x]||i.constantCamera?.[x]){B[x]=[];continue}const A=Yr(n.cameraModel[x],i.refineFocalLength,i.refinePrincipalPoint,i.refineExtraParams);B[x]=A;for(let _=0;_<A.length;_++)F[x*jn+A[_]]=R++}const O=new Int32Array(R).fill(-1);for(let x=0;x<n.numImages;x++){const A=T[x],_=E[x];for(let w=0;w<_;w++)O[A+w]=x}const N=new Int32Array(p+1);for(let x=0;x<p;x++)N[x+1]=N[x]+E[P[x]]+B[b[x]].length;return{activePts:s,numPts:d,numObs:p,numPoseY:I,numY:R,obsKp:y,obsPt:v,obsImg:P,obsCam:b,activePtPtr:S,usedImg:C,poseParamIdx:U,imgPoseStart:T,imgPoseLen:E,yToImg:O,camFreeCols:B,camParamIdx:F,obsPtr:N}}function er(n,e,i){const a=i.gradientTolerance??1e-4,t=Ei(n,e,i),{activePts:r,numPts:l,numObs:g,numPoseY:s,numY:f,obsKp:o,obsPt:c,obsImg:m,obsCam:u,activePtPtr:d,usedImg:p,poseParamIdx:y,imgPoseStart:v,imgPoseLen:S,yToImg:P,camFreeCols:b,camParamIdx:C,obsPtr:k}=t;if(l===0||g===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const h=new Float64Array(n.rotation),R=new Float64Array(n.translation),U=new Float64Array(n.cameraParams),T=new Float64Array(l*3);for(let D=0;D<l;D++){const $=r[D]*3;T[D*3]=n.xyz[$],T[D*3+1]=n.xyz[$+1],T[D*3+2]=n.xyz[$+2]}const E=new Float64Array(n.rotation.length),I=new Float64Array(n.translation.length),B=new Float64Array(n.cameraParams.length),F=new Float64Array(l*3),O=k[g],N=new Int32Array(g),x=new Uint8Array(g),A=new Int32Array(O),_=new Float64Array(g*2),w=new Float64Array(O),M=new Float64Array(O),L=new Float64Array(g*6);let q=0;for(let D=0;D<l;D++){const $=d[D+1]-d[D];q+=$*($+1)*.5}const z=f<=Ci&&q<=Bi,Y=z?new Float64Array(O*3):new Float64Array(0),G=z?new Float64Array(f*f):new Float64Array(0),j=z?new Int32Array(0):new Int32Array(n.numImages),V=z?new Uint8Array(0):new Uint8Array(n.numImages);let K=0;const J=z?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),vn=z?new Int32Array(0):new Int32Array(n.numCameras),hn=z?new Uint8Array(0):new Uint8Array(n.numCameras);let en=0;if(!z){for(let D=0;D<n.numImages;D++){j[D]=K;const $=S[D];K+=$*$}for(let D=0;D<n.numCameras;D++){vn[D]=en;const $=b[D];$.length>0&&(J[D]=C[D*jn+$[0]],en+=$.length*$.length)}}const pn=z?new Float64Array(0):new Float64Array(K),Yn=z?new Float64Array(0):new Float64Array(K),se=z?new Float64Array(0):new Float64Array(n.numImages*6),ee=z?new Float64Array(0):new Float64Array(en),Dn=z?new Float64Array(0):new Float64Array(en),Ae=z?new Float64Array(0):new Float64Array(n.numCameras*jn),de=new Float64Array(f),te=new Float64Array(l*3),Ie=new Float64Array(f),Cn=new Float64Array(l*3),H=new Float64Array(l*9),Z=new Float64Array(l*9),Un=new Float64Array(2),Xn=new Float64Array(6),ae=new Float64Array(2*jn),Qn=new Float64Array(12),Oe=(D,$,rn,Pn)=>{let xn=0,an=0;for(let Sn=0;Sn<g;Sn++){const _n=o[Sn],gn=m[Sn],Rn=u[Sn],X=c[Sn],tn=n.cameraModel[Rn],nn=gn*9,dn=gn*3,cn=X*3,On=Pn[cn],yn=Pn[cn+1],An=Pn[cn+2],Fn=D[nn]*On+D[nn+1]*yn+D[nn+2]*An+$[dn],Gn=D[nn+3]*On+D[nn+4]*yn+D[nn+5]*An+$[dn+1],qn=D[nn+6]*On+D[nn+7]*yn+D[nn+8]*An+$[dn+2];if(!(qn>Se)||!St(rn,Rn,tn,Fn,Gn,qn,Un,0))continue;const on=Un[0]-n.xy[_n*2],Bn=Un[1]-n.xy[_n*2+1];xn+=Math.hypot(on,Bn),an+=1}return an>0?xn/an:0},De=(D,$,rn,Pn,xn)=>{let an=0,Sn=0,_n=0;xn&&(de.fill(0),te.fill(0),Ie.fill(0),Cn.fill(0),H.fill(0),x.fill(0),z?G.fill(0):(pn.fill(0),ee.fill(0)));for(let gn=0;gn<g;gn++){if(!xn&&!x[gn])continue;const Rn=o[gn],X=m[gn],tn=u[gn],nn=c[gn],dn=n.cameraModel[tn],cn=X*9,On=X*3,yn=nn*3,An=Pn[yn],Fn=Pn[yn+1],Gn=Pn[yn+2],qn=D[cn]*An+D[cn+1]*Fn+D[cn+2]*Gn,on=D[cn+3]*An+D[cn+4]*Fn+D[cn+5]*Gn,Bn=D[cn+6]*An+D[cn+7]*Fn+D[cn+8]*Gn,Kn=qn+$[On],Hn=on+$[On+1],zn=Bn+$[On+2];if(!(zn>Se)){if(!xn)return{cost:1/0,meanErr:1/0};N[gn]=0,_[gn*2]=0,_[gn*2+1]=0,L.fill(0,gn*6,gn*6+6);continue}if(!(xn?Ro(rn,tn,dn,Kn,Hn,zn,Un,Xn,ae):St(rn,tn,dn,Kn,Hn,zn,Un,0))){if(!xn)return{cost:1/0,meanErr:1/0};N[gn]=0,_[gn*2]=0,_[gn*2+1]=0,L.fill(0,gn*6,gn*6+6);continue}const kn=Un[0]-n.xy[Rn*2],Tn=Un[1]-n.xy[Rn*2+1],bn=kn*kn+Tn*Tn,En=Math.sqrt(1+bn);if(an+=bn/(En+1),_n+=1,!xn)continue;Sn+=Math.sqrt(bn),x[gn]=1;const un=1/Math.sqrt(En),re=kn*un,Be=Tn*un;_[gn*2]=re,_[gn*2+1]=Be;const Ne=Xn[0],qe=Xn[1],He=Xn[2],Q=Xn[3],fn=Xn[4],Ln=Xn[5],oe=(Ne*D[cn]+qe*D[cn+3]+He*D[cn+6])*un,Vn=(Ne*D[cn+1]+qe*D[cn+4]+He*D[cn+7])*un,we=(Ne*D[cn+2]+qe*D[cn+5]+He*D[cn+8])*un,ve=(Q*D[cn]+fn*D[cn+3]+Ln*D[cn+6])*un,Nn=(Q*D[cn+1]+fn*D[cn+4]+Ln*D[cn+7])*un,wn=(Q*D[cn+2]+fn*D[cn+5]+Ln*D[cn+8])*un,ce=gn*6;L[ce]=oe,L[ce+1]=Vn,L[ce+2]=we,L[ce+3]=ve,L[ce+4]=Nn,L[ce+5]=wn,te[yn]+=oe*re+ve*Be,te[yn+1]+=Vn*re+Nn*Be,te[yn+2]+=we*re+wn*Be;const Mn=nn*9,je=oe*oe+ve*ve,Ve=oe*Vn+ve*Nn,at=oe*we+ve*wn,ln=Vn*Vn+Nn*Nn,pe=Vn*we+Nn*wn,_e=we*we+wn*wn;H[Mn]+=je,H[Mn+1]+=Ve,H[Mn+2]+=at,H[Mn+3]+=Ve,H[Mn+4]+=ln,H[Mn+5]+=pe,H[Mn+6]+=at,H[Mn+7]+=pe,H[Mn+8]+=_e,Cn[yn]+=je,Cn[yn+1]+=ln,Cn[yn+2]+=_e,Qn[0]=-qe*Bn+He*on,Qn[1]=Ne*Bn-He*qn,Qn[2]=-Ne*on+qe*qn,Qn[3]=Ne,Qn[4]=qe,Qn[5]=He,Qn[6]=-fn*Bn+Ln*on,Qn[7]=Q*Bn-Ln*qn,Qn[8]=-Q*on+fn*qn,Qn[9]=Q,Qn[10]=fn,Qn[11]=Ln;let ye=0;const Zn=k[gn],ke=Zn*3;for(let Ee=0;Ee<6;Ee++){const ne=y[X*6+Ee];if(ne<0)continue;const ue=Qn[Ee]*un,Jn=Qn[6+Ee]*un,le=Zn+ye;A[le]=ne,w[le]=ue,M[le]=Jn,de[ne]+=ue*re+Jn*Be,Ie[ne]+=ue*ue+Jn*Jn,z&&(Y[ke+ye*3]=ue*oe+Jn*ve,Y[ke+ye*3+1]=ue*Vn+Jn*Nn,Y[ke+ye*3+2]=ue*we+Jn*wn),ye+=1}const Bt=b[tn];for(let Ee=0;Ee<Bt.length;Ee++){const ne=Bt[Ee],ue=C[tn*jn+ne];if(ue<0)continue;const Jn=ae[ne]*un,le=ae[jn+ne]*un,he=Zn+ye;A[he]=ue,w[he]=Jn,M[he]=le,de[ue]+=Jn*re+le*Be,Ie[ue]+=Jn*Jn+le*le,z&&(Y[ke+ye*3]=Jn*oe+le*ve,Y[ke+ye*3+1]=Jn*Vn+le*Nn,Y[ke+ye*3+2]=Jn*we+le*wn),ye+=1}if(N[gn]=ye,z&&ye>0)if(S[X]===6){const ne=v[X],ue=w[Zn],Jn=M[Zn],le=w[Zn+1],he=M[Zn+1],et=w[Zn+2],$e=M[Zn+2],We=w[Zn+3],gt=M[Zn+3],jt=w[Zn+4],Mt=M[Zn+4],_t=w[Zn+5],Rt=M[Zn+5];let be=ne*f+ne;G[be]+=ue*ue+Jn*Jn,be+=f,G[be]+=le*ue+he*Jn,G[be+1]+=le*le+he*he,be+=f,G[be]+=et*ue+$e*Jn,G[be+1]+=et*le+$e*he,G[be+2]+=et*et+$e*$e,be+=f,G[be]+=We*ue+gt*Jn,G[be+1]+=We*le+gt*he,G[be+2]+=We*et+gt*$e,G[be+3]+=We*We+gt*gt,be+=f,G[be]+=jt*ue+Mt*Jn,G[be+1]+=jt*le+Mt*he,G[be+2]+=jt*et+Mt*$e,G[be+3]+=jt*We+Mt*gt,G[be+4]+=jt*jt+Mt*Mt,be+=f,G[be]+=_t*ue+Rt*Jn,G[be+1]+=_t*le+Rt*he,G[be+2]+=_t*et+Rt*$e,G[be+3]+=_t*We+Rt*gt,G[be+4]+=_t*jt+Rt*Mt,G[be+5]+=_t*_t+Rt*Rt;for(let Qt=6;Qt<ye;Qt++){const Vt=A[Zn+Qt]*f,Yt=w[Zn+Qt],Xt=M[Zn+Qt];G[Vt+ne]+=Yt*ue+Xt*Jn,G[Vt+ne+1]+=Yt*le+Xt*he,G[Vt+ne+2]+=Yt*et+Xt*$e,G[Vt+ne+3]+=Yt*We+Xt*gt,G[Vt+ne+4]+=Yt*jt+Xt*Mt,G[Vt+ne+5]+=Yt*_t+Xt*Rt;for(let dr=6;dr<=Qt;dr++)G[Vt+A[Zn+dr]]+=Yt*w[Zn+dr]+Xt*M[Zn+dr]}}else for(let ne=0;ne<ye;ne++){const ue=A[Zn+ne],Jn=w[Zn+ne],le=M[Zn+ne];for(let he=ne;he<ye;he++){const et=A[Zn+he];G[et*f+ue]+=Jn*w[Zn+he]+le*M[Zn+he]}}else if(!z&&ye>0){const Ee=S[X];if(Ee>0){const ue=j[X];for(let Jn=0;Jn<Ee;Jn++){const le=Zn+Jn,he=w[le],et=M[le];for(let $e=Jn;$e<Ee;$e++){const We=Zn+$e;pn[ue+$e*Ee+Jn]+=he*w[We]+et*M[We]}}}const ne=Bt.length;if(ne>0){const ue=vn[tn],Jn=Zn+Ee;for(let le=0;le<ne;le++){const he=Jn+le,et=w[he],$e=M[he];for(let We=le;We<ne;We++){const gt=Jn+We;ee[ue+We*ne+le]+=et*w[gt]+$e*M[gt]}}}}}return{cost:an,meanErr:_n>0?Sn/_n:0}};let $n=De(h,R,U,T,!0);const Ye=$n.cost,Me=()=>{let D=0;for(let $=0;$<f;$++){const rn=Math.abs(de[$]);rn>D&&(D=rn)}for(let $=0;$<l*3;$++){const rn=Math.abs(te[$]);rn>D&&(D=rn)}return D};if(Me()<=a)return{iterations:0,initialCost:Ye,finalCost:$n.cost,numObservations:g,meanReprojErrorPx:$n.meanErr,converged:!0};const Ze=new Float64Array(f),Je=new Float64Array(l*3),bt=new Float64Array(f),Fe=new Float64Array(f),ot=new Float64Array(l*3),Xe=new Float64Array(l*3),xe=z?new Float64Array(f*f):new Float64Array(0),xr=z?new Float64Array(f):new Float64Array(0);let Pe=z?new Float64Array(216):new Float64Array(0);const Ht=z?new Int32Array(f):new Int32Array(0),Dt=z?new Int32Array(f):new Int32Array(0);let ze=z?new Int32Array(Math.min(f,128)):new Int32Array(0),mn=z?new Float64Array(216):new Float64Array(0),it=z?new Int32Array(32):new Int32Array(0),Ft=z?new Int32Array(32):new Int32Array(0),kt=z?new Int32Array(32):new Int32Array(0),vt=0;const st=z?new Float64Array(0):new Float64Array(f),It=z?new Float64Array(0):new Float64Array(f),Qe=z?new Float64Array(0):new Float64Array(f),ct=z?new Float64Array(0):new Float64Array(f),ut=z?new Float64Array(0):new Float64Array(f);let Ge=z?new Float64Array(0):new Float64Array(32),zt=z?new Float64Array(0):new Float64Array(32);const ht=z?new Float64Array(0):new Float64Array(18),At=z?new Float64Array(0):new Float64Array(18),Wt=z?new Int32Array(0):new Int32Array(n.numCameras),nt=z?new Int32Array(0):new Int32Array(n.numCameras),me=z?new Float64Array(0):new Float64Array(n.numCameras*jn*3),Ot=z?new Float64Array(0):new Float64Array(jn*3);let Ct=0;const Kt=(D,$)=>{$.fill(0);for(let rn=0;rn<l;rn++){const Pn=d[rn],xn=d[rn+1],an=xn-Pn;if(an>Ge.length){let dn=Ge.length;for(;dn<an;)dn*=2;Ge=new Float64Array(dn),zt=new Float64Array(dn)}let Sn=0,_n=0,gn=0;for(let dn=Pn;dn<xn;dn++){const cn=N[dn],On=dn-Pn;if(cn===0){Ge[On]=0,zt[On]=0;continue}const yn=k[dn];let An=0,Fn=0;for(let qn=0;qn<cn;qn++){const on=yn+qn,Bn=D[A[on]];An+=w[on]*Bn,Fn+=M[on]*Bn}Ge[On]=An,zt[On]=Fn;const Gn=dn*6;Sn+=L[Gn]*An+L[Gn+3]*Fn,_n+=L[Gn+1]*An+L[Gn+4]*Fn,gn+=L[Gn+2]*An+L[Gn+5]*Fn}const Rn=rn*9,X=Z[Rn]*Sn+Z[Rn+1]*_n+Z[Rn+2]*gn,tn=Z[Rn+3]*Sn+Z[Rn+4]*_n+Z[Rn+5]*gn,nn=Z[Rn+6]*Sn+Z[Rn+7]*_n+Z[Rn+8]*gn;for(let dn=Pn;dn<xn;dn++){const cn=N[dn];if(cn===0)continue;const On=dn-Pn,yn=dn*6,An=Ge[On]-(L[yn]*X+L[yn+1]*tn+L[yn+2]*nn),Fn=zt[On]-(L[yn+3]*X+L[yn+4]*tn+L[yn+5]*nn),Gn=k[dn];for(let qn=0;qn<cn;qn++){const on=Gn+qn;$[A[on]]+=w[on]*An+M[on]*Fn}}}for(let rn=0;rn<f;rn++)$[rn]+=Ze[rn]*D[rn]},Re=f-s,Zt=z&&Re>0?new Int32Array(Re):new Int32Array(0),ar=z&&Re>0?new Int32Array(Re):new Int32Array(0);let fe=z&&Re>0?new Int32Array(Math.min(Re,16)):new Int32Array(0),ge=z&&Re>0?new Float64Array(Math.min(Re,16)*3):new Float64Array(0),Gt=0;const lr=D=>{if(D>ze.length){let $=ze.length;for(;$<D;)$*=2;const rn=new Int32Array($);rn.set(ze),ze=rn}if(D*3>mn.length){let $=mn.length;for(;$<D*3;)$*=2;const rn=new Float64Array($);rn.set(mn),mn=rn,Pe=new Float64Array($)}},qr=D=>{if(D>fe.length){let $=fe.length;for(;$<D;)$*=2;const rn=new Int32Array($);rn.set(fe),fe=rn}if(D*3>ge.length){let $=ge.length;for(;$<D*3;)$*=2;const rn=new Float64Array($);rn.set(ge),ge=rn}},Hr=()=>{xe.set(G);for(let D=0;D<f;D++)xe[D*f+D]+=Ze[D];for(let D=0;D<l;D++){const $=d[D],rn=d[D+1];let Pn=0,xn=-1,an=!0,Sn=0;Gt+=1,Gt===2147483647&&(Zt.fill(0),Gt=1);let _n=0;const gn=rn-$;for(let on=$;on<rn;on++)_n+=N[on];if(_n===0)continue;if(lr(_n),gn>it.length){let on=it.length;for(;on<gn;)on*=2;it=new Int32Array(on),Ft=new Int32Array(on),kt=new Int32Array(on)}Re>0&&qr(Math.min(Re,_n));let Rn=0;for(let on=$;on<rn;on++){const Bn=N[on];if(Bn===0)continue;const Kn=k[on],Hn=Kn*3,zn=m[on],In=S[zn];if(In>0){const kn=v[zn];if(kn<=xn){an=!1;break}xn=kn+In-1,it[Rn]=kn,Ft[Rn]=In,kt[Rn]=Pn*3,Rn+=1;for(let Tn=0;Tn<In;Tn++){const bn=(Pn+Tn)*3,En=Hn+Tn*3;mn[bn]=Y[En],mn[bn+1]=Y[En+1],mn[bn+2]=Y[En+2]}Pn+=In}for(let kn=In;kn<Bn;kn++){const Tn=A[Kn+kn],bn=Hn+kn*3,En=Tn-s;let un;if(Zt[En]===Gt)un=ar[En];else{un=Sn++,Zt[En]=Gt,ar[En]=un,fe[un]=Tn;const Be=un*3;ge[Be]=0,ge[Be+1]=0,ge[Be+2]=0}const re=un*3;ge[re]+=Y[bn],ge[re+1]+=Y[bn+1],ge[re+2]+=Y[bn+2]}}const X=Pn;if(an){if(Sn>0){for(let on=1;on<Sn;on++){const Bn=fe[on],Kn=ge[on*3],Hn=ge[on*3+1],zn=ge[on*3+2];let In=on-1;for(;In>=0&&fe[In]>Bn;)fe[In+1]=fe[In],ge[(In+1)*3]=ge[In*3],ge[(In+1)*3+1]=ge[In*3+1],ge[(In+1)*3+2]=ge[In*3+2],In-=1;fe[In+1]=Bn,ge[(In+1)*3]=Kn,ge[(In+1)*3+1]=Hn,ge[(In+1)*3+2]=zn}lr(Pn+Sn);for(let on=0;on<Sn;on++){const Bn=Pn++;ze[Bn]=fe[on],mn[Bn*3]=ge[on*3],mn[Bn*3+1]=ge[on*3+1],mn[Bn*3+2]=ge[on*3+2]}}}else{vt+=1,vt===2147483647&&(Ht.fill(0),vt=1),Pn=0;for(let on=$;on<rn;on++){const Bn=N[on];if(Bn===0)continue;const Kn=k[on],Hn=Kn*3;for(let zn=0;zn<Bn;zn++){const In=A[Kn+zn];let kn;Ht[In]===vt?kn=Dt[In]:(kn=Pn++,Ht[In]=vt,Dt[In]=kn,lr(Pn),ze[kn]=In,mn[kn*3]=0,mn[kn*3+1]=0,mn[kn*3+2]=0),mn[kn*3]+=Y[Hn+zn*3],mn[kn*3+1]+=Y[Hn+zn*3+1],mn[kn*3+2]+=Y[Hn+zn*3+2]}}}if(Pn===0)continue;const tn=D*9,nn=Z[tn],dn=Z[tn+1],cn=Z[tn+2],On=Z[tn+3],yn=Z[tn+4],An=Z[tn+5],Fn=Z[tn+6],Gn=Z[tn+7],qn=Z[tn+8];for(let on=0;on<Pn;on++){const Bn=on*3,Kn=mn[Bn],Hn=mn[Bn+1],zn=mn[Bn+2];Pe[Bn]=Kn*nn+Hn*On+zn*Fn,Pe[Bn+1]=Kn*dn+Hn*yn+zn*Gn,Pe[Bn+2]=Kn*cn+Hn*An+zn*qn}if(an){for(let on=0;on<Rn;on++){const Bn=it[on],Kn=Ft[on],Hn=kt[on];for(let In=0;In<on;In++){const kn=it[In],Tn=Ft[In],bn=kt[In];if(Tn===6){const En=mn[bn],un=mn[bn+1],re=mn[bn+2],Be=mn[bn+3],Ne=mn[bn+4],qe=mn[bn+5],He=mn[bn+6],Q=mn[bn+7],fn=mn[bn+8],Ln=mn[bn+9],oe=mn[bn+10],Vn=mn[bn+11],we=mn[bn+12],ve=mn[bn+13],Nn=mn[bn+14],wn=mn[bn+15],ce=mn[bn+16],Mn=mn[bn+17];let je=Bn*f+kn;for(let Ve=0;Ve<Kn;Ve++){const at=Hn+Ve*3,ln=Pe[at],pe=Pe[at+1],_e=Pe[at+2];xe[je]-=ln*En+pe*un+_e*re,xe[je+1]-=ln*Be+pe*Ne+_e*qe,xe[je+2]-=ln*He+pe*Q+_e*fn,xe[je+3]-=ln*Ln+pe*oe+_e*Vn,xe[je+4]-=ln*we+pe*ve+_e*Nn,xe[je+5]-=ln*wn+pe*ce+_e*Mn,je+=f}}else{let En=Bn*f+kn;for(let un=0;un<Kn;un++){const re=Hn+un*3,Be=Pe[re],Ne=Pe[re+1],qe=Pe[re+2];for(let He=0;He<Tn;He++){const Q=bn+He*3;xe[En+He]-=Be*mn[Q]+Ne*mn[Q+1]+qe*mn[Q+2]}En+=f}}}let zn=Bn*f+Bn;for(let In=0;In<Kn;In++){const kn=Hn+In*3,Tn=Pe[kn],bn=Pe[kn+1],En=Pe[kn+2];for(let un=0;un<=In;un++){const re=Hn+un*3;xe[zn+un]-=Tn*mn[re]+bn*mn[re+1]+En*mn[re+2]}zn+=f}}for(let on=0;on<Sn;on++){const Bn=X+on,Kn=Bn*3,Hn=ze[Bn]*f,zn=Pe[Kn],In=Pe[Kn+1],kn=Pe[Kn+2];for(let Tn=0;Tn<Rn;Tn++){const bn=it[Tn],En=Ft[Tn],un=kt[Tn],re=Hn+bn;if(En===6)xe[re]-=zn*mn[un]+In*mn[un+1]+kn*mn[un+2],xe[re+1]-=zn*mn[un+3]+In*mn[un+4]+kn*mn[un+5],xe[re+2]-=zn*mn[un+6]+In*mn[un+7]+kn*mn[un+8],xe[re+3]-=zn*mn[un+9]+In*mn[un+10]+kn*mn[un+11],xe[re+4]-=zn*mn[un+12]+In*mn[un+13]+kn*mn[un+14],xe[re+5]-=zn*mn[un+15]+In*mn[un+16]+kn*mn[un+17];else for(let Be=0;Be<En;Be++){const Ne=un+Be*3;xe[re+Be]-=zn*mn[Ne]+In*mn[Ne+1]+kn*mn[Ne+2]}}for(let Tn=0;Tn<=on;Tn++){const bn=X+Tn,En=bn*3;xe[Hn+ze[bn]]-=zn*mn[En]+In*mn[En+1]+kn*mn[En+2]}}}else for(let on=0;on<Pn;on++){const Bn=on*3,Kn=ze[on],Hn=Kn*f,zn=Pe[Bn],In=Pe[Bn+1],kn=Pe[Bn+2];for(let Tn=on;Tn<Pn;Tn++){const bn=Tn*3,En=ze[Tn],un=zn*mn[bn]+In*mn[bn+1]+kn*mn[bn+2];Kn>=En?xe[Hn+En]-=un:xe[En*f+Kn]-=un}}}return Do(xe,bt,Fe,f,xr)},Pr=(D,$,rn,Pn,xn,an)=>{for(let Sn=0;Sn<xn;Sn++)D[$+Sn*xn+Sn]+=Ze[an+Sn];for(let Sn=0;Sn<xn;Sn++)for(let _n=0;_n<=Sn;_n++){let gn=D[$+Sn*xn+_n];for(let Rn=0;Rn<_n;Rn++)gn-=D[$+Sn*xn+Rn]*D[$+_n*xn+Rn];if(Sn===_n){if(!(gn>1e-18)||!Number.isFinite(gn))return!1;const Rn=Math.sqrt(gn);D[$+Sn*xn+Sn]=Rn,rn[Pn+Sn]=1/Rn}else D[$+Sn*xn+_n]=gn*rn[Pn+_n]}return!0},fr=()=>{Yn.set(pn),ee.length>0&&Dn.set(ee);for(let D=0;D<l;D++){const $=d[D],rn=d[D+1],Pn=D*9,xn=Z[Pn],an=Z[Pn+1],Sn=Z[Pn+2],_n=Z[Pn+4],gn=Z[Pn+5],Rn=Z[Pn+8];Ct+=1,Ct===2147483647&&(Wt.fill(0),Ct=1);let X=0;for(let tn=$;tn<rn;tn++){if(!x[tn]||N[tn]===0)continue;const dn=k[tn],cn=tn*6,On=L[cn],yn=L[cn+1],An=L[cn+2],Fn=L[cn+3],Gn=L[cn+4],qn=L[cn+5],on=m[tn],Bn=S[on];if(Bn>0){for(let Hn=0;Hn<Bn;Hn++){const zn=dn+Hn,In=w[zn],kn=M[zn],Tn=In*On+kn*Fn,bn=In*yn+kn*Gn,En=In*An+kn*qn,un=Hn*3;ht[un]=Tn,ht[un+1]=bn,ht[un+2]=En,At[un]=Tn*xn+bn*an+En*Sn,At[un+1]=Tn*an+bn*_n+En*gn,At[un+2]=Tn*Sn+bn*gn+En*Rn}const Kn=j[on];for(let Hn=0;Hn<Bn;Hn++){const zn=Hn*3,In=At[zn],kn=At[zn+1],Tn=At[zn+2],bn=Kn+Hn*Bn;for(let En=0;En<=Hn;En++){const un=En*3;Yn[bn+En]-=In*ht[un]+kn*ht[un+1]+Tn*ht[un+2]}}}if(ee.length>0){const Kn=u[tn],Hn=b[Kn].length;if(Hn>0){const zn=Kn*jn*3;Wt[Kn]!==Ct&&(Wt[Kn]=Ct,nt[X++]=Kn,me.fill(0,zn,zn+Hn*3));const In=dn+Bn;for(let kn=0;kn<Hn;kn++){const Tn=In+kn,bn=w[Tn],En=M[Tn],un=zn+kn*3;me[un]+=bn*On+En*Fn,me[un+1]+=bn*yn+En*Gn,me[un+2]+=bn*An+En*qn}}}}if(X>0)for(let tn=0;tn<X;tn++){const nn=nt[tn],dn=b[nn].length,cn=nn*jn*3;for(let yn=0;yn<dn;yn++){const An=yn*3,Fn=me[cn+An],Gn=me[cn+An+1],qn=me[cn+An+2];Ot[An]=Fn*xn+Gn*an+qn*Sn,Ot[An+1]=Fn*an+Gn*_n+qn*gn,Ot[An+2]=Fn*Sn+Gn*gn+qn*Rn}const On=vn[nn];for(let yn=0;yn<dn;yn++){const An=yn*3,Fn=Ot[An],Gn=Ot[An+1],qn=Ot[An+2],on=On+yn*dn;for(let Bn=0;Bn<=yn;Bn++){const Kn=Bn*3;Dn[on+Bn]-=Fn*me[cn+Kn]+Gn*me[cn+Kn+1]+qn*me[cn+Kn+2]}}}}for(let D=0;D<n.numImages;D++){const $=S[D];if($===0)continue;const rn=v[D],Pn=j[D];for(let xn=0;xn<$;xn++){const an=Yn[Pn+xn*$+xn]+Ze[rn+xn];ut[rn+xn]=an>1e-12&&Number.isFinite(an)?1/an:ut[rn+xn]}V[D]=Pr(Yn,Pn,se,D*6,$,rn)?1:0}if(ee.length>0)for(let D=0;D<n.numCameras;D++){const $=b[D].length;if($===0)continue;const rn=J[D],Pn=vn[D];for(let xn=0;xn<$;xn++){const an=Dn[Pn+xn*$+xn]+Ze[rn+xn];ut[rn+xn]=an>1e-12&&Number.isFinite(an)?1/an:ut[rn+xn]}hn[D]=Pr(Dn,Pn,Ae,D*jn,$,rn)?1:0}},Jt=(D,$,rn,Pn,xn,an,Sn,_n)=>{for(let gn=0;gn<xn;gn++){let Rn=Sn[an+gn];for(let X=0;X<gn;X++)Rn-=D[$+gn*xn+X]*_n[an+X];_n[an+gn]=Rn*rn[Pn+gn]}for(let gn=xn-1;gn>=0;gn--){const Rn=_n[an+gn]*rn[Pn+gn];_n[an+gn]=Rn;for(let X=0;X<gn;X++)_n[an+X]-=D[$+gn*xn+X]*Rn}},wr=(D,$)=>{for(let rn=0;rn<n.numImages;rn++){const Pn=S[rn];if(Pn===0)continue;const xn=v[rn];if(!V[rn]){for(let an=0;an<Pn;an++)$[xn+an]=D[xn+an]*ut[xn+an];continue}Jt(Yn,j[rn],se,rn*6,Pn,xn,D,$)}if(ee.length>0)for(let rn=0;rn<n.numCameras;rn++){const Pn=b[rn].length;if(Pn===0)continue;const xn=J[rn];if(!hn[rn]){for(let an=0;an<Pn;an++)$[xn+an]=D[xn+an]*ut[xn+an];continue}Jt(Dn,vn[rn],Ae,rn*jn,Pn,xn,D,$)}else for(let rn=0;rn<f;rn++)P[rn]<0&&($[rn]=D[rn]*ut[rn])},Wr=()=>{let D=!0,$=0;for(let an=0;an<f;an++){const Sn=Ie[an]+Ze[an];ut[an]=Sn>1e-12?1/Sn:1,Fe[an]=0;const _n=bt[an];st[an]=_n,$+=_n*_n}if($<=1e-24)return!0;fr(),wr(st,It),Qe.set(It);const rn=Math.max(1e-20,1e-16*$);let Pn=0;for(let an=0;an<f;an++)Pn+=st[an]*It[an];if(!Number.isFinite(Pn)||!(Pn>0))return!1;let xn=0;for(let an=1;an<=200;an++){Kt(Qe,ct);let Sn=0;for(let nn=0;nn<f;nn++)Sn+=Qe[nn]*ct[nn];if(!(Sn>1e-30)||!Number.isFinite(Sn)){D=an>1;break}const _n=Pn/Sn;if(!Number.isFinite(_n))return!1;let gn=0,Rn=0;for(let nn=0;nn<f;nn++)Fe[nn]+=_n*Qe[nn],st[nn]-=_n*ct[nn],gn-=Fe[nn]*(bt[nn]+st[nn]),Rn+=st[nn]*st[nn];if(!Number.isFinite(Rn))return!1;if(Rn<=rn||an>=2&&gn!==0&&an*(gn-xn)/gn<.1)break;xn=gn,wr(st,It);let X=0;for(let nn=0;nn<f;nn++)X+=st[nn]*It[nn];if(!Number.isFinite(X)||!(X>=0))return!1;const tn=X/Math.max(Pn,1e-30);if(!Number.isFinite(tn)||tn<0)return!1;for(let nn=0;nn<f;nn++)Qe[nn]=It[nn]+tn*Qe[nn];Pn=X}if(!D)return!1;for(let an=0;an<f;an++)if(!Number.isFinite(Fe[an]))return!1;return!0},ur=i.refineFocalLength||i.refinePrincipalPoint||i.refineExtraParams,Sr=new Uint8Array(n.numCameras);if(ur)for(let D=0;D<n.numCameras;D++)b[D].length===0||i.constantCamera?.[D]||Ut(U,D,n.cameraModel[D],n.cameraWidth[D],n.cameraHeight[D])&&(Sr[D]=1);let Ce=1e4,Le=2,mt=0,$t=0,Ir=0,mr=!0,dt=!1;for(;$t<i.maxIterations;){$t+=1;let D=!0;for(let X=0;X<l;X++){const tn=X*9,nn=X*3,dn=pr(Cn[nn])/Ce,cn=pr(Cn[nn+1])/Ce,On=pr(Cn[nn+2])/Ce;if(!Uo(H[tn]+dn,H[tn+1],H[tn+2],H[tn+4]+cn,H[tn+5],H[tn+8]+On,Z,tn)){D=!1;break}const yn=te[nn],An=te[nn+1],Fn=te[nn+2];Je[nn]=Z[tn]*yn+Z[tn+1]*An+Z[tn+2]*Fn,Je[nn+1]=Z[tn+3]*yn+Z[tn+4]*An+Z[tn+5]*Fn,Je[nn+2]=Z[tn+6]*yn+Z[tn+7]*An+Z[tn+8]*Fn}if(!D){if(mt+=1,Ce/=Le,Le*=2,mt>=10||Ce<1e-32)break;continue}for(let X=0;X<f;X++)Ze[X]=pr(Ie[X])/Ce,bt[X]=-de[X];for(let X=0;X<g;X++){const tn=N[X];if(tn===0)continue;const nn=k[X],dn=c[X]*3,cn=Je[dn],On=Je[dn+1],yn=Je[dn+2];if(z){const An=nn*3;for(let Fn=0;Fn<tn;Fn++)bt[A[nn+Fn]]+=Y[An+Fn*3]*cn+Y[An+Fn*3+1]*On+Y[An+Fn*3+2]*yn}else{const An=X*6,Fn=L[An]*cn+L[An+1]*On+L[An+2]*yn,Gn=L[An+3]*cn+L[An+4]*On+L[An+5]*yn;for(let qn=0;qn<tn;qn++){const on=nn+qn;bt[A[on]]+=w[on]*Fn+M[on]*Gn}}}if(!(f===0?!0:z?Hr():Wr())){if(mt+=1,Ce/=Le,Le*=2,mt>=10||Ce<1e-32)break;continue}let rn=!0;for(let X=0;X<f;X++)if(!Number.isFinite(Fe[X])){rn=!1;break}if(!rn){if(mt+=1,Ce/=Le,Le*=2,mt>=10||Ce<1e-32)break;continue}Xe.fill(0);for(let X=0;X<g;X++){const tn=N[X];if(tn===0)continue;const nn=k[X],dn=c[X]*3;if(z){const cn=nn*3;for(let On=0;On<tn;On++){const yn=Fe[A[nn+On]];Xe[dn]+=Y[cn+On*3]*yn,Xe[dn+1]+=Y[cn+On*3+1]*yn,Xe[dn+2]+=Y[cn+On*3+2]*yn}}else{let cn=0,On=0;for(let An=0;An<tn;An++){const Fn=nn+An,Gn=Fe[A[Fn]];cn+=w[Fn]*Gn,On+=M[Fn]*Gn}const yn=X*6;Xe[dn]+=L[yn]*cn+L[yn+3]*On,Xe[dn+1]+=L[yn+1]*cn+L[yn+4]*On,Xe[dn+2]+=L[yn+2]*cn+L[yn+5]*On}}for(let X=0;X<l;X++){const tn=X*9,nn=X*3,dn=-te[nn]-Xe[nn],cn=-te[nn+1]-Xe[nn+1],On=-te[nn+2]-Xe[nn+2],yn=Z[tn]*dn+Z[tn+1]*cn+Z[tn+2]*On,An=Z[tn+3]*dn+Z[tn+4]*cn+Z[tn+5]*On,Fn=Z[tn+6]*dn+Z[tn+7]*cn+Z[tn+8]*On;if(!Number.isFinite(yn)||!Number.isFinite(An)||!Number.isFinite(Fn)){rn=!1;break}ot[nn]=yn,ot[nn+1]=An,ot[nn+2]=Fn}if(!rn){if(mt+=1,Ce/=Le,Le*=2,mt>=10||Ce<1e-32)break;continue}mt=0;let Pn=0,xn=0;for(let X=0;X<g;X++){if(!x[X])continue;const tn=N[X],nn=k[X],dn=X*6,cn=c[X]*3,On=ot[cn],yn=ot[cn+1],An=ot[cn+2];let Fn=L[dn]*On+L[dn+1]*yn+L[dn+2]*An,Gn=L[dn+3]*On+L[dn+4]*yn+L[dn+5]*An;for(let qn=0;qn<tn;qn++){const on=nn+qn,Bn=Fe[A[on]];Fn+=w[on]*Bn,Gn+=M[on]*Bn}Pn+=_[X*2]*Fn+_[X*2+1]*Gn,xn+=Fn*Fn+Gn*Gn}const an=-(Pn+.5*xn);E.set(h),I.set(R),B.set(U);for(let X=0;X<n.numImages;X++){if(!p[X])continue;const tn=X*6,nn=y[tn],dn=y[tn+1],cn=y[tn+2],On=nn>=0?Fe[nn]:0,yn=dn>=0?Fe[dn]:0,An=cn>=0?Fe[cn]:0;(On!==0||yn!==0||An!==0)&&yo(On,yn,An,h,X*9,E,X*9);const Fn=y[tn+3],Gn=y[tn+4],qn=y[tn+5];Fn>=0&&(I[X*3]+=Fe[Fn]),Gn>=0&&(I[X*3+1]+=Fe[Gn]),qn>=0&&(I[X*3+2]+=Fe[qn])}for(let X=0;X<n.numCameras;X++){const tn=b[X];for(let nn=0;nn<tn.length;nn++){const dn=tn[nn],cn=C[X*jn+dn];cn>=0&&(B[X*jn+dn]+=Fe[cn])}}for(let X=0;X<l*3;X++)F[X]=T[X]+ot[X];let Sn=!1;if(ur){for(let X=0;X<n.numCameras;X++)if(!(b[X].length===0||i.constantCamera?.[X]||Sr[X])&&Ut(B,X,n.cameraModel[X],n.cameraWidth[X],n.cameraHeight[X])){Sn=!0;break}}if(Sn){if(Ce/=Le,Le*=2,Ce<1e-32)break;continue}const _n=De(E,I,B,F,!1);if(!Number.isFinite(_n.cost)){if(Ce/=Le,Le*=2,Ce<1e-32)break;continue}const gn=$n.cost-_n.cost,Rn=an>0?gn/an:-1;if(Rn>.001){Ir+=1,h.set(E),R.set(I),U.set(B),T.set(F);const X=Math.abs(gn)<=i.functionTolerance*Math.max(1e-12,$n.cost);if(X||$t>=i.maxIterations){$n=_n,mr=!1,X&&(dt=!0);break}$n=De(h,R,U,T,!0),mr=!0;const tn=2*Rn-1,nn=Math.max(1/3,1-tn*tn*tn);if(Ce=Math.min(Ce/nn,1e16),Le=2,Me()<=a){dt=!0;break}}else if(Ce/=Le,Le*=2,Ce<1e-32)break}if(Ir>0){n.rotation.set(h),n.translation.set(R),ur&&(n.cameraParams.set(U),n.raysDirty=!0);for(let D=0;D<l;D++){const $=r[D]*3;n.xyz[$]=T[D*3],n.xyz[$+1]=T[D*3+1],n.xyz[$+2]=T[D*3+2]}}const hr=mr?$n.meanErr:Oe(h,R,U,T);return{iterations:$t,initialCost:Ye,finalCost:$n.cost,numObservations:g,meanReprojErrorPx:hr,converged:dt}}var Fi=`// ---------------------------------------------------------------------------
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
`;const Bo=new WeakMap;function W(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function Te(n,e,i,a){const t=n.createBindGroupLayout({label:`keystone-ba:${i}:bgl`,entries:a}),r=n.createPipelineLayout({label:`keystone-ba:${i}:pl`,bindGroupLayouts:[t]}),l=await n.createComputePipelineAsync({label:`keystone-ba:${i}`,layout:r,compute:{module:e,entryPoint:i}});return{layout:t,pipeline:l}}function ki(n){const e=Bo.get(n);if(e)return e;const i=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const a=n.createShaderModule({label:"keystone-gpu-schur-ba",code:Fi}),t=W(0,"uniform"),r=W(31,"uniform"),[l,g,s,f,o,c,m,u,d,p,y,v,S,P,b,C,k,h]=await Promise.all([Te(n,a,"evalObs",[t,W(1,"read-only-storage"),W(2,"read-only-storage"),W(3,"read-only-storage"),W(4,"read-only-storage"),W(5,"storage"),W(7,"storage"),W(11,"storage")]),Te(n,a,"reducePoints",[t,W(12,"read-only-storage"),W(6,"read-only-storage"),W(13,"storage"),W(9,"storage"),W(11,"storage")]),Te(n,a,"invertPointsAndRhsObs",[t,W(12,"read-only-storage"),W(14,"read-only-storage"),W(6,"read-only-storage"),W(15,"storage"),W(9,"storage"),W(11,"storage")]),Te(n,a,"buildPoseBlocks",[t,W(2,"read-only-storage"),W(17,"read-only-storage"),W(1,"read-only-storage"),W(8,"read-only-storage"),W(23,"storage")]),Te(n,a,"buildPoseSchurBlocks",[t,W(2,"read-only-storage"),W(17,"read-only-storage"),W(1,"read-only-storage"),W(6,"read-only-storage"),W(8,"read-only-storage"),W(16,"read-only-storage"),W(22,"storage")]),Te(n,a,"buildCamBlocksChunked",[t,W(19,"read-only-storage"),W(2,"read-only-storage"),W(18,"read-only-storage"),W(1,"read-only-storage"),W(8,"read-only-storage"),W(26,"storage")]),Te(n,a,"reducePoses",[t,W(2,"read-only-storage"),W(17,"read-only-storage"),W(1,"read-only-storage"),W(10,"read-only-storage"),W(8,"read-only-storage"),W(20,"storage")]),Te(n,a,"reduceCamsChunked",[t,W(19,"read-only-storage"),W(18,"read-only-storage"),W(2,"read-only-storage"),W(1,"read-only-storage"),W(10,"read-only-storage"),W(8,"read-only-storage"),W(24,"storage")]),Te(n,a,"schurMatVecPoints",[t,W(12,"read-only-storage"),W(1,"read-only-storage"),W(2,"read-only-storage"),W(8,"read-only-storage"),W(6,"read-only-storage"),W(16,"read-only-storage"),W(27,"read-only-storage"),W(9,"storage")]),Te(n,a,"backSubstituteX",[t,W(12,"read-only-storage"),W(1,"read-only-storage"),W(2,"read-only-storage"),W(8,"read-only-storage"),W(6,"read-only-storage"),W(16,"read-only-storage"),W(35,"read-only-storage"),W(29,"storage")]),Te(n,a,"evalModelChange",[t,W(1,"read-only-storage"),W(2,"read-only-storage"),W(6,"read-only-storage"),W(8,"read-only-storage"),W(30,"read-only-storage"),W(35,"read-only-storage"),W(11,"storage")]),Te(n,a,"evalTrialCost",[t,W(1,"read-only-storage"),W(2,"read-only-storage"),W(3,"read-only-storage"),W(4,"read-only-storage"),W(30,"read-only-storage"),W(6,"read-only-storage"),W(11,"storage")]),Te(n,a,"pcgInitSetup",[r,W(32,"storage"),W(34,"storage"),W(39,"storage")]),Te(n,a,"pcgApplyBlocks",[r,W(33,"read-only-storage"),W(34,"storage"),W(36,"read-only-storage"),W(37,"read-only-storage")]),Te(n,a,"pcgInitDot",[r,W(32,"storage"),W(34,"storage"),W(28,"storage"),W(39,"storage")]),Te(n,a,"pcgFoldApAndDot",[r,W(2,"read-only-storage"),W(19,"read-only-storage"),W(27,"read-only-storage"),W(32,"storage"),W(34,"storage"),W(21,"read-only-storage"),W(25,"read-only-storage"),W(39,"storage")]),Te(n,a,"pcgStepPrimal",[r,W(32,"storage"),W(34,"storage"),W(27,"read-only-storage"),W(38,"read-only-storage"),W(39,"storage")]),Te(n,a,"pcgStepBeta",[r,W(32,"storage"),W(35,"read-only-storage"),W(28,"storage"),W(39,"storage")])]),R=await n.popErrorScope(),U=await n.popErrorScope();return R||U?null:{evalObs:l,reducePoints:g,invertPointsAndRhsObs:s,buildPoseBlocks:f,buildPoseSchurBlocks:o,buildCamBlocksChunked:c,reducePoses:m,reduceCamsChunked:u,schurMatVecPoints:d,backSubstituteX:p,evalModelChange:y,evalTrialCost:v,pcgInitSetup:S,pcgApplyBlocks:P,pcgInitDot:b,pcgFoldApAndDot:C,pcgStepPrimal:k,pcgStepBeta:h}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return Bo.set(n,i),i}function Oi(n,e,i,a,t){const r=n.createBuffer({label:`keystone-ba:${i}`,size:a,usage:t});return e.push(r),r}function ft(n,e,i){i instanceof ArrayBuffer?n.queue.writeBuffer(e,0,i):n.queue.writeBuffer(e,0,i.buffer,i.byteOffset,i.byteLength)}function ji(n,e,i){return n.createBindGroup({layout:e.layout,entries:i.map(([a,t])=>({binding:a,resource:{buffer:t}}))})}const eo=64,lo=12,Lt=8,yr=36,Eo=2048,Mi=1e4,_i=900,to=128,Fo=1e-6,ko=32;function Yo(n){for(let e=0;e<n.numCameras;e++){const i=n.cameraModel[e];if(i!==sn.SIMPLE_PINHOLE&&i!==sn.PINHOLE&&i!==sn.SIMPLE_RADIAL&&i!==sn.RADIAL&&i!==sn.OPENCV)return!1}return!0}function Ri(n,e){return n>=Mi||e>_i}function Li(n,e,i){const{obsKp:a,ptPtr:t}=i.existingCsr??rt(n),r=i.existingCsr!==void 0,l=[],g=[],s=[],f=[0],o=[];for(let j=0;j<n.pointCount;j++){if(!n.alive[j])continue;const V=t[j],K=t[j+1];o.length=0;let J=!0,vn=-1;for(let en=V;en<K;en++){const pn=a[en];if(r&&n.pointOf[pn]!==j)continue;const Yn=n.imageOf[pn];n.registered[Yn]&&(i.includeImages&&!i.includeImages[Yn]||(Yn<vn&&(J=!1),vn=Yn,o.push(pn)))}if(o.length<2)continue;J||o.sort((en,pn)=>n.imageOf[en]-n.imageOf[pn]);const hn=l.length;l.push(j);for(let en=0;en<o.length;en++)g.push(o[en]),s.push(hn);f.push(g.length)}const c=l.length,m=g.length,u=Int32Array.from(g),d=Int32Array.from(s),p=Int32Array.from(f),y=new Int32Array(m),v=new Int32Array(m),S=new Uint8Array(n.numImages),P=new Uint8Array(n.numCameras),b=new Uint32Array(n.numImages),C=new Uint32Array(n.numCameras);for(let j=0;j<m;j++){const V=n.imageOf[u[j]];y[j]=V;const K=n.imageCamera[V];v[j]=K,S[V]=1,P[K]=1,b[V]+=1,C[K]+=1}const k=new Uint8Array(n.numImages*6);for(let j=0;j<n.numImages;j++)if(!S[j]||e.constantPose[j])for(let V=0;V<6;V++)k[j*6+V]=1;for(const j of e.fixedTranslation)j.image>=0&&j.image<n.numImages&&(k[j.image*6+3+j.axis]=1);let h=0;const R=new Int32Array(n.numImages*6).fill(-1),U=new Int32Array(n.numImages).fill(-1),T=new Int32Array(n.numImages),E=new Int32Array(n.numImages);let I=0;for(let j=0;j<n.numImages;j++){let V=0;for(let K=0;K<6;K++)k[j*6+K]||(V===0&&(U[j]=h),R[j*6+K]=h++,V+=1);T[j]=V,E[j]=I,I+=V*V}const B=new Array(n.numCameras),F=new Int32Array(n.numCameras*jn).fill(-1),O=new Int32Array(n.numCameras).fill(-1),N=new Int32Array(n.numCameras);let x=0;for(let j=0;j<n.numCameras;j++){if(!P[j]||i.constantCamera?.[j]){B[j]=[],N[j]=x;continue}const V=Yr(n.cameraModel[j],i.refineFocalLength,i.refinePrincipalPoint,i.refineExtraParams);if(B[j]=V,N[j]=x,V.length>0){O[j]=h;for(let K=0;K<V.length;K++)F[j*jn+V[K]]=h++;x+=V.length*V.length}}const A=new Int32Array(n.numImages+1);for(let j=0;j<n.numImages;j++)A[j+1]=A[j]+b[j];const _=new Uint32Array(m),w=new Uint32Array(n.numImages);for(let j=0;j<n.numImages;j++)w[j]=A[j];const M=new Int32Array(n.numCameras+1);for(let j=0;j<n.numCameras;j++)M[j+1]=M[j]+C[j];const L=new Uint32Array(m),q=new Uint32Array(n.numCameras);for(let j=0;j<n.numCameras;j++)q[j]=M[j];const z=new Int32Array(m+1);for(let j=0;j<m;j++){const V=y[j],K=v[j];_[w[V]++]=j,L[q[K]++]=j,z[j+1]=z[j]+T[V]+B[K].length}const Y=[],G=[];for(let j=0;j<n.numCameras;j++){if(B[j].length===0)continue;const V=M[j],K=M[j+1];for(let J=V;J<K;J+=Eo){const vn=Math.min(J+Eo,K),hn=Y.length;Y.push(j),G.push(j,J,vn,hn)}}return{activePts:l,numPts:c,numObs:m,numY:h,obsKp:u,obsPt:d,obsImg:y,obsCam:v,activePtPtr:p,usedImg:S,usedCam:P,poseParamIdx:R,imgPoseStart:U,imgPoseLen:T,poseBlockOff:E,totalPoseBlockCells:I,imgObsPtr:A,imgObsList:_,camFreeCols:B,camParamIdx:F,camBlockStart:O,camBlockOff:N,totalCamBlockCells:x,camObsPtr:M,camObsList:L,camChunks:Uint32Array.from(G),camChunkCam:Int32Array.from(Y),numCamChunks:Y.length,obsPtr:z}}function Ni(n,e,i,a,t,r,l,g,s,f,o){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(a*12+t*28)*4),sceneParamsBytes:Math.max(48,(a+t)*lo*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,l*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,s*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,r*16),vecYBytes:Math.max(16,i*4),poseBlocksBytes:Math.max(16,g*4),camPartialsBytes:Math.max(16,r*Lt*4),camBlockPartialsBytes:Math.max(16,r*yr*4),deltaXBytes:Math.max(16,e*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,i*16),pcgBlocksBytes:Math.max(16,f*16),pcgBlockDataBytes:Math.max(16,o*4),rhsYBytes:Math.max(16,i*4),pcgIndirectBytes:64}}function Ti(n,e,i,a,t,r=0){const l=n.maxStorageBufferBindingSize,g=n.maxBufferSize,s=n.maxComputeWorkgroupsPerDimension;if(i>s||a>s||t>s||r>s)return!1;const f=Object.values(e);for(const o of f)if(o>l||o>g)return!1;return!0}function Ui(n,e,i,a,t){const{numPts:r,numObs:l,numY:g,obsKp:s,obsPt:f,obsImg:o,obsCam:c,activePtPtr:m,poseParamIdx:u,imgPoseStart:d,imgPoseLen:p,poseBlockOff:y,imgObsPtr:v,camFreeCols:S,camParamIdx:P,camBlockStart:b,camBlockOff:C,camObsPtr:k,numCamChunks:h,obsPtr:R}=e,U=new ArrayBuffer(i.obsStaticBytes),T=new Uint32Array(U),E=new Float32Array(U);for(let A=0;A<l;A++){const _=A*8,w=s[A],M=c[A];T[_]=f[A],T[_+1]=o[A],T[_+2]=M,T[_+3]=R[A],E[_+4]=n.xy[w*2]-a[M],E[_+5]=n.xy[w*2+1]-t[M],T[_+6]=R[A+1]-R[A],T[_+7]=0}const I=new Int32Array(i.entityStaticBytes/4);for(let A=0;A<n.numImages;A++){const _=A*12,w=A*6;I[_]=u[w],I[_+1]=u[w+1],I[_+2]=u[w+2],I[_+3]=u[w+3],I[_+4]=u[w+4],I[_+5]=u[w+5],I[_+6]=v[A],I[_+7]=v[A+1],I[_+8]=d[A],I[_+9]=p[A],I[_+10]=y[A],I[_+11]=0}const B=n.numImages*12;for(let A=0;A<n.numCameras;A++){const _=B+A*28,w=S[A];I[_]=n.cameraModel[A],I[_+1]=k[A],I[_+2]=k[A+1],I[_+3]=C[A],I[_+4]=w.length,I[_+5]=b[A],I[_+6]=0,I[_+7]=0;const M=A*jn;for(let L=0;L<jn;L++)I[_+8+L]=P[M+L];for(let L=0;L<w.length&&L<Lt;L++)I[_+20+L]=w[L]}const F=new ArrayBuffer(48),O=new Uint32Array(F),N=new Float32Array(F);O[0]=l,O[1]=r,O[2]=g,O[3]=n.numImages,O[4]=n.numCameras,O[5]=h,N[6]=1e-4,N[7]=Se,N[8]=1;const x=new Uint32Array(m.buffer,m.byteOffset,m.length);return{obsStaticBufData:U,entityStaticData:I,uniformsData:F,uniformsU32:O,uniformsF32:N,ptPtrU32:x}}function Di(n,e,i,a){let t=0,r=0;for(let l=0;l<n;l++){const g=i[l];g>0&&(t+=1,r+=g*g+g)}for(let l=0;l<e;l++){const g=a[l].length;g>0&&(t+=1,r+=g*g+g)}return{pcgBlockCount:t,pcgDataLen:r}}function zi(n,e,i,a,t,r,l,g,s,f,o,c){const{imgPoseLen:m,imgPoseStart:u,poseBlockOff:d,camFreeCols:p,camBlockStart:y,camBlockOff:v}=i;let S=0,P=0;for(let b=0;b<n;b++){const C=m[b];if(C===0)continue;const k=u[b],h=S*4;if(a[b]){const R=P,U=d[b];for(let E=0;E<C*C;E++)c[R+E]=t[U+E];P+=C*C;const T=P;for(let E=0;E<C;E++)c[T+E]=r[b*6+E];P+=C,o[h]=k,o[h+1]=C,o[h+2]=R,o[h+3]=T}else{o[h]=k,o[h+1]=C,o[h+2]=4294967295,o[h+3]=P;for(let R=0;R<C;R++)c[P+R]=f[k+R];P+=C}S+=1}for(let b=0;b<e;b++){const C=p[b].length;if(C===0)continue;const k=y[b],h=S*4;if(l[b]){const R=P,U=v[b];for(let E=0;E<C*C;E++)c[R+E]=g[U+E];P+=C*C;const T=P;for(let E=0;E<C;E++)c[T+E]=s[b*jn+E];P+=C,o[h]=k,o[h+1]=C,o[h+2]=R,o[h+3]=T}else{o[h]=k,o[h+1]=C,o[h+2]=4294967295,o[h+3]=P;for(let R=0;R<C;R++)c[P+R]=f[k+R];P+=C}S+=1}return P}function Gi(n,e){if(e===0)return[0,0,0];const i=new Float64Array(e),a=new Float64Array(e),t=new Float64Array(e);for(let l=0;l<e;l++)i[l]=n[l*3],a[l]=n[l*3+1],t[l]=n[l*3+2];i.sort(),a.sort(),t.sort();const r=e>>1;return[Number.isFinite(i[r])?i[r]:0,Number.isFinite(a[r])?a[r]:0,Number.isFinite(t[r])?t[r]:0]}function Xo(n){return n===sn.PINHOLE||n===sn.OPENCV?[2,3]:[1,2]}function Oo(n,e,i,a,t,r,l){for(let g=0;g<t;g++)n[e+g*t+g]+=r[l+g];for(let g=0;g<t;g++)for(let s=0;s<=g;s++){let f=n[e+g*t+s];for(let o=0;o<s;o++)f-=n[e+g*t+o]*n[e+s*t+o];if(g===s){if(!(f>1e-18)||!Number.isFinite(f))return!1;const o=Math.sqrt(f);n[e+g*t+g]=o,i[a+g]=1/o}else n[e+g*t+s]=f*i[a+s]}return!0}function jo(n,e,i,a,t,r){const l=new Float64Array(2);let g=0,s=0,f=0;for(let o=0;o<e.numObs;o++){const c=e.obsKp[o],m=e.obsImg[o],u=e.obsCam[o],d=e.obsPt[o],p=m*9,y=m*3,v=d*3,S=r[v],P=r[v+1],b=r[v+2],C=i[p]*S+i[p+1]*P+i[p+2]*b+a[y],k=i[p+3]*S+i[p+4]*P+i[p+5]*b+a[y+1],h=i[p+6]*S+i[p+7]*P+i[p+8]*b+a[y+2];if(!(h>Se)||!St(t,u,n.cameraModel[u],C,k,h,l,0))continue;const R=l[0]-n.xy[c*2],U=l[1]-n.xy[c*2+1],T=R*R+U*U;g+=T/(Math.sqrt(1+T)+1),s+=Math.sqrt(T),f+=1}return{cost:g,meanErr:f>0?s/f:0}}function qo(n,e,i,a,t,r,l){const g=n.numImages;for(let f=0;f<g;f++){const o=f*9,c=f*3,m=f*lo;l[m]=e[o],l[m+1]=e[o+1],l[m+2]=e[o+2],l[m+3]=e[o+3],l[m+4]=e[o+4],l[m+5]=e[o+5],l[m+6]=e[o+6],l[m+7]=e[o+7],l[m+8]=e[o+8],l[m+9]=i[c],l[m+10]=i[c+1],l[m+11]=i[c+2]}const s=g*lo;for(let f=0;f<n.numCameras;f++){const o=f*jn,c=s+f*jn,[m,u]=Xo(n.cameraModel[f]);for(let d=0;d<jn;d++)l[c+d]=a[o+d];l[c+m]=a[o+m]-t[f],l[c+u]=a[o+u]-r[f]}}function Vi(n,e,i,a,t,r,l,g,s,f,o,c,m){qo(n,e,i,a,t,r,l);for(let u=0;u<s;u++){const d=u*3,p=u*4;m[p]=g[d]-f,m[p+1]=g[d+1]-o,m[p+2]=g[d+2]-c,m[p+3]=0}}async function Yi(n,e,i,a){if(!n||!Yo(e))return null;const t=await ki(n);if(!t)return null;const r=a.gradientTolerance??1e-4,l=Li(e,i,a),{activePts:g,numPts:s,numObs:f,numY:o,usedImg:c,usedCam:m,poseParamIdx:u,imgPoseStart:d,imgPoseLen:p,poseBlockOff:y,totalPoseBlockCells:v,imgObsList:S,camFreeCols:P,camParamIdx:b,camBlockStart:C,camBlockOff:k,totalCamBlockCells:h,camObsList:R,camChunks:U,camChunkCam:T,numCamChunks:E,obsPtr:I}=l;if(s===0||f===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let H=0;H<e.numCameras;H++)if(m[H]&&e.cameraModel[H]>sn.OPENCV)return null;const B=Math.ceil(f/eo),F=Math.ceil(s/eo),O=Math.max(B,F),N=I[f],{pcgBlockCount:x,pcgDataLen:A}=Di(e.numImages,e.numCameras,p,P),_=Math.ceil(x/eo),w=Ni(f,s,o,e.numImages,e.numCameras,E,N,v,O,x,A);if(!Ti(n.limits,w,O,e.numImages,E,_))return null;const M=new Float64Array(e.rotation),L=new Float64Array(e.translation),q=new Float64Array(e.cameraParams),z=new Float64Array(s*3);for(let H=0;H<s;H++){const Z=g[H]*3,Un=e.xyz[Z],Xn=e.xyz[Z+1],ae=e.xyz[Z+2];if(!Number.isFinite(Un)||!Number.isFinite(Xn)||!Number.isFinite(ae))return null;z[H*3]=Un,z[H*3+1]=Xn,z[H*3+2]=ae}const[Y,G,j]=Gi(z,s),V=new Float64Array(e.numImages*3);for(let H=0;H<e.numImages;H++){const Z=H*9,Un=H*3;V[Un]=L[Un]+M[Z]*Y+M[Z+1]*G+M[Z+2]*j,V[Un+1]=L[Un+1]+M[Z+3]*Y+M[Z+4]*G+M[Z+5]*j,V[Un+2]=L[Un+2]+M[Z+6]*Y+M[Z+7]*G+M[Z+8]*j}const K=new Float64Array(e.numCameras),J=new Float64Array(e.numCameras);for(let H=0;H<e.numCameras;H++){const[Z,Un]=Xo(e.cameraModel[H]);K[H]=q[H*jn+Z],J[H]=q[H*jn+Un]}const vn=jo(e,l,M,L,q,z),hn=vn.cost;if(!Number.isFinite(hn))return null;const en=new Float64Array(M.length),pn=new Float64Array(V.length),Yn=new Float64Array(q.length),se=new Float64Array(z.length),ee=Ui(e,l,w,K,J),{uniformsData:Dn,uniformsF32:Ae}=ee,de=new Float32Array(w.sceneParamsBytes/4),te=new Float32Array(w.ptXyzBytes/4),Ie=[],Cn=(H,Z,Un)=>Oi(n,Ie,H,Z,Un);try{const H=Cn("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),Z=Cn("obsStatic",w.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Un=Cn("entityStatic",w.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Xn=Cn("sceneParams",w.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ae=Cn("ptXyz",w.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Qn=Cn("obsEval",w.obsEvalBytes,GPUBufferUsage.STORAGE),Oe=Cn("obsJy",w.obsJyBytes,GPUBufferUsage.STORAGE),De=Cn("obsS",w.obsSBytes,GPUBufferUsage.STORAGE),$n=Cn("wgStats",w.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ye=Cn("ptPtr",w.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Me=Cn("ptNormal",w.ptNormalBytes,GPUBufferUsage.STORAGE),Ze=Cn("ptVinv",w.ptVinvBytes,GPUBufferUsage.STORAGE),Je=Cn("imgObsList",w.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),bt=Cn("camObsList",w.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Fe=Cn("camChunks",w.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ot=Cn("outY",w.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Xe=Cn("inY",w.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),xe=Cn("poseBlocks",w.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),xr=Cn("diagY",w.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Pe=Cn("camPartials",w.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ht=Cn("camBlockPartials",w.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Dt=Cn("deltaX",w.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ze=Cn("wgStatsStage",w.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),mn=Cn("wgStatsStage2",w.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),it=Cn("outYStage",w.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ft=Cn("poseBlocksStage",w.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),kt=Cn("diagYStage",w.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),vt=Cn("camPartialsStage",w.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),st=Cn("camBlockPartialsStage",w.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),It=Cn("deltaXStage",w.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Qe=Cn("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),ct=Cn("pcgScalars",w.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ut=Cn("pcgScalarsStage",w.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ge=Cn("pcgXRZ",w.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),zt=Cn("pcgXRZStage",w.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ht=Cn("pcgBlocks",w.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),At=Cn("pcgBlockData",w.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Wt=Cn("rhsY",w.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),nt=Cn("pcgIndirect",w.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),me=new Uint32Array(16),Ot=new Uint32Array([o,x,E,to]),Ct=new Float32Array(8),Kt=new Float32Array(8),Re=new Float32Array(Math.max(4,o*4)),Zt=new Uint32Array(Math.max(4,x*4)),ar=new Float32Array(Math.max(4,A));n.queue.writeBuffer(Qe,0,Ot),ft(n,Z,ee.obsStaticBufData),ft(n,Un,ee.entityStaticData),ft(n,Ye,ee.ptPtrU32),ft(n,Je,S),ft(n,bt,R),E>0&&ft(n,Fe,U);const fe=(Q,fn)=>ji(n,Q,fn),ge=fe(t.evalObs,[[0,H],[1,Z],[2,Un],[3,Xn],[4,ae],[5,Qn],[7,Oe],[11,$n]]),Gt=fe(t.reducePoints,[[0,H],[12,Ye],[6,Qn],[13,Me],[9,De],[11,$n]]),lr=fe(t.invertPointsAndRhsObs,[[0,H],[12,Ye],[14,Me],[6,Qn],[15,Ze],[9,De],[11,$n]]),qr=fe(t.buildPoseBlocks,[[0,H],[2,Un],[17,Je],[1,Z],[8,Oe],[23,xr]]),Hr=fe(t.buildPoseSchurBlocks,[[0,H],[2,Un],[17,Je],[1,Z],[6,Qn],[8,Oe],[16,Ze],[22,xe]]),Pr=fe(t.buildCamBlocksChunked,[[0,H],[19,Fe],[2,Un],[18,bt],[1,Z],[8,Oe],[26,Ht]]),fr=fe(t.reducePoses,[[0,H],[2,Un],[17,Je],[1,Z],[10,De],[8,Oe],[20,ot]]),Jt=fe(t.reduceCamsChunked,[[0,H],[19,Fe],[18,bt],[2,Un],[1,Z],[10,De],[8,Oe],[24,Pe]]),wr=fe(t.schurMatVecPoints,[[0,H],[12,Ye],[1,Z],[2,Un],[8,Oe],[6,Qn],[16,Ze],[27,Xe],[9,De]]),Wr=fe(t.backSubstituteX,[[0,H],[12,Ye],[1,Z],[2,Un],[8,Oe],[6,Qn],[16,Ze],[35,Ge],[29,Dt]]),ur=fe(t.evalModelChange,[[0,H],[1,Z],[2,Un],[6,Qn],[8,Oe],[30,Dt],[35,Ge],[11,$n]]),Sr=fe(t.evalTrialCost,[[0,H],[1,Z],[2,Un],[3,Xn],[4,ae],[30,Dt],[6,Qn],[11,$n]]),Ce=fe(t.pcgInitSetup,[[31,Qe],[32,ct],[34,Ge],[39,nt]]),Le=fe(t.pcgApplyBlocks,[[31,Qe],[33,ct],[34,Ge],[36,ht],[37,At]]),mt=fe(t.pcgInitDot,[[31,Qe],[32,ct],[34,Ge],[28,Xe],[39,nt]]),$t=fe(t.pcgFoldApAndDot,[[31,Qe],[2,Un],[19,Fe],[27,Xe],[32,ct],[34,Ge],[21,ot],[25,Pe],[39,nt]]),Ir=fe(t.pcgStepPrimal,[[31,Qe],[32,ct],[34,Ge],[27,Xe],[38,Wt],[39,nt]]),mr=fe(t.pcgStepBeta,[[31,Qe],[32,ct],[35,Ge],[28,Xe],[39,nt]]),dt=async Q=>{if(Q.length===0)return;const fn=Q.map(Vn=>Vn.buf.mapAsync(GPUMapMode.READ,0,Vn.bytes)),oe=(await Promise.allSettled(fn)).find(Vn=>Vn.status==="rejected");try{if(oe)throw oe.reason;for(const Vn of Q)Vn.dst.set(new Float32Array(Vn.buf.getMappedRange(0,Vn.bytes)))}finally{for(const Vn of Q)try{Vn.buf.unmap()}catch{}}},hr=Q=>{if(o!==0){for(let fn=0;fn<o;fn++)Q[fn]=D[fn];if(E>0){for(let fn=0;fn<e.numCameras;fn++){const Ln=P[fn].length;if(Ln===0)continue;const oe=C[fn];for(let Vn=0;Vn<Ln;Vn++)Q[oe+Vn]=0}for(let fn=0;fn<E;fn++){const Ln=T[fn],oe=P[Ln].length,Vn=C[Ln],we=fn*Lt;for(let ve=0;ve<oe;ve++)Q[Vn+ve]+=rn[we+ve]}}}},D=new Float32Array(Math.max(1,o)),$=new Float32Array(Math.max(1,o)),rn=new Float32Array(Math.max(1,E*Lt)),Pn=new Float32Array(Math.max(1,E*yr)),xn=new Float32Array(Math.max(1,v)),an=new Float32Array(O*4),Sn=new Float32Array(O*4),_n=new Float32Array(s*4),gn=new Float64Array(o),Rn=new Float64Array(o),X=new Float64Array(o),tn=new Float64Array(o),nn=new Float64Array(o),dn=new Float64Array(o),cn=new Float64Array(o),On=new Float64Array(v),yn=new Float64Array(v),An=new Float64Array(e.numImages*6),Fn=new Uint8Array(e.numImages),Gn=new Float64Array(h),qn=new Float64Array(h),on=new Float64Array(e.numCameras*jn),Bn=new Uint8Array(e.numCameras),Kn=async()=>{Vi(e,M,V,q,K,J,de,z,s,Y,G,j,te),n.queue.writeBuffer(Xn,0,de),n.queue.writeBuffer(ae,0,te),n.queue.writeBuffer(H,0,Dn);const Q=n.createCommandEncoder(),fn=Q.beginComputePass();fn.setPipeline(t.evalObs.pipeline),fn.setBindGroup(0,ge),fn.dispatchWorkgroups(B),fn.end(),Q.copyBufferToBuffer($n,0,ze,0,B*16);const Ln=Q.beginComputePass();Ln.setPipeline(t.reducePoints.pipeline),Ln.setBindGroup(0,Gt),Ln.dispatchWorkgroups(F),o>0&&e.numImages>0&&(Ln.setPipeline(t.buildPoseBlocks.pipeline),Ln.setBindGroup(0,qr),Ln.dispatchWorkgroups(e.numImages)),o>0&&E>0&&(Ln.setPipeline(t.buildCamBlocksChunked.pipeline),Ln.setBindGroup(0,Pr),Ln.dispatchWorkgroups(E)),Ln.end(),Q.copyBufferToBuffer($n,0,mn,0,F*16);const oe=[{buf:ze,bytes:B*16,dst:an},{buf:mn,bytes:F*16,dst:Sn}];if(o>0){const wn=Q.beginComputePass();e.numImages>0&&(wn.setPipeline(t.reducePoses.pipeline),wn.setBindGroup(0,fr),wn.dispatchWorkgroups(e.numImages)),E>0&&(wn.setPipeline(t.reduceCamsChunked.pipeline),wn.setBindGroup(0,Jt),wn.dispatchWorkgroups(E)),wn.end(),Q.copyBufferToBuffer(xr,0,kt,0,o*4),oe.push({buf:kt,bytes:o*4,dst:$}),Q.copyBufferToBuffer(ot,0,it,0,o*4),oe.push({buf:it,bytes:o*4,dst:D}),E>0&&(Q.copyBufferToBuffer(Ht,0,st,0,E*yr*4),oe.push({buf:st,bytes:E*yr*4,dst:Pn}),Q.copyBufferToBuffer(Pe,0,vt,0,E*Lt*4),oe.push({buf:vt,bytes:E*Lt*4,dst:rn}))}n.queue.submit([Q.finish()]),await dt(oe);let Vn=0,we=0,ve=0;for(let wn=0;wn<B;wn++)Vn+=an[wn*4],we+=an[wn*4+1],ve+=an[wn*4+3];if(!Number.isFinite(Vn))return null;let Nn=0;for(let wn=0;wn<F;wn++){const ce=Sn[wn*4+2];ce>Nn&&(Nn=ce)}if(o>0){for(let wn=0;wn<o;wn++)Rn[wn]=$[wn];if(E>0){Gn.fill(0);for(let wn=0;wn<E;wn++){const ce=T[wn],Mn=P[ce].length,je=k[ce],Ve=wn*yr;let at=0;for(let ln=0;ln<Mn;ln++)for(let pe=0;pe<=ln;pe++)Gn[je+ln*Mn+pe]+=Pn[Ve+at],at+=1}for(let wn=0;wn<e.numCameras;wn++){const ce=P[wn].length;if(ce===0)continue;const Mn=C[wn],je=k[wn];for(let Ve=0;Ve<ce;Ve++)Rn[Mn+Ve]=Gn[je+Ve*ce+Ve]}}hr(gn);for(let wn=0;wn<o;wn++){const ce=Math.abs(gn[wn]);ce>Nn&&(Nn=ce)}}return{cost:Vn,meanErr:ve>0?we/ve:0,maxGrad:Nn}},Hn=()=>{yn.set(On);for(let Q=0;Q<e.numImages;Q++){const fn=p[Q];if(fn===0)continue;const Ln=d[Q],oe=y[Q];for(let Vn=0;Vn<fn;Vn++){const we=yn[oe+Vn*fn+Vn]+X[Ln+Vn];cn[Ln+Vn]=we>1e-12&&Number.isFinite(we)?1/we:cn[Ln+Vn]}Fn[Q]=Oo(yn,oe,An,Q*6,fn,X,Ln)?1:0}if(Gn.length>0){qn.set(Gn);for(let Q=0;Q<e.numCameras;Q++){const fn=P[Q].length;if(fn===0)continue;const Ln=C[Q],oe=k[Q];Bn[Q]=Oo(qn,oe,on,Q*jn,fn,X,Ln)?1:0}}},zn=async()=>{let Q=0;for(let Nn=0;Nn<o;Nn++){const wn=Rn[Nn]+X[Nn];cn[Nn]=wn>1e-12?1/wn:1;const ce=Math.abs(nn[Nn]);if(!Number.isFinite(ce))return-1;ce>Q&&(Q=ce)}if(Q===0)return dn.fill(0),0;let fn=0;for(let Nn=0;Nn<o;Nn++){const wn=nn[Nn]/Q;fn+=wn*wn}const Ln=Q*Math.sqrt(fn);if(!Number.isFinite(Ln)||Ln<=1e-12)return dn.fill(0),0;const oe=1/Ln;for(let Nn=0;Nn<o;Nn++){const wn=nn[Nn]*oe;D[Nn]=wn,Re[Nn*4]=0,Re[Nn*4+1]=wn,Re[Nn*4+2]=0,Re[Nn*4+3]=X[Nn]}Hn();const Vn=zi(e.numImages,e.numCameras,l,Fn,yn,An,Bn,qn,on,cn,Zt,ar);x>0&&(ft(n,ht,Zt.subarray(0,x*4)),ft(n,At,ar.subarray(0,Math.max(4,Vn))));const we=Fo*Fo;Ct.fill(0),Ct[3]=we,ft(n,ct,Ct),ft(n,Ge,Re.subarray(0,o*4)),ft(n,Wt,D.subarray(0,o)),me[0]=F,me[1]=1,me[2]=1,me[3]=0,me[4]=e.numImages,me[5]=1,me[6]=1,me[7]=0,me[8]=E,me[9]=1,me[10]=1,me[11]=0,me[12]=_,me[13]=1,me[14]=1,me[15]=e.numImages,ft(n,nt,me);for(let Nn=0;Nn<to;Nn+=ko){const wn=Math.min(ko,to-Nn),ce=n.createCommandEncoder(),Mn=ce.beginComputePass();Nn===0&&(Mn.setPipeline(t.pcgInitSetup.pipeline),Mn.setBindGroup(0,Ce),Mn.dispatchWorkgroups(1),_>0&&(Mn.setPipeline(t.pcgApplyBlocks.pipeline),Mn.setBindGroup(0,Le),Mn.dispatchWorkgroupsIndirect(nt,48)),Mn.setPipeline(t.pcgInitDot.pipeline),Mn.setBindGroup(0,mt),Mn.dispatchWorkgroups(1));for(let je=0;je<wn;je++)Mn.setPipeline(t.schurMatVecPoints.pipeline),Mn.setBindGroup(0,wr),Mn.dispatchWorkgroupsIndirect(nt,0),e.numImages>0&&(Mn.setPipeline(t.reducePoses.pipeline),Mn.setBindGroup(0,fr),Mn.dispatchWorkgroupsIndirect(nt,16)),E>0&&(Mn.setPipeline(t.reduceCamsChunked.pipeline),Mn.setBindGroup(0,Jt),Mn.dispatchWorkgroupsIndirect(nt,32)),Mn.setPipeline(t.pcgFoldApAndDot.pipeline),Mn.setBindGroup(0,$t),Mn.dispatchWorkgroups(1),Mn.setPipeline(t.pcgStepPrimal.pipeline),Mn.setBindGroup(0,Ir),Mn.dispatchWorkgroups(1),_>0&&(Mn.setPipeline(t.pcgApplyBlocks.pipeline),Mn.setBindGroup(0,Le),Mn.dispatchWorkgroupsIndirect(nt,48)),Mn.setPipeline(t.pcgStepBeta.pipeline),Mn.setBindGroup(0,mr),Mn.dispatchWorkgroups(1);if(Mn.end(),ce.copyBufferToBuffer(ct,0,ut,0,32),n.queue.submit([ce.finish()]),await dt([{buf:ut,bytes:32,dst:Kt}]),Kt[4]>.5)break}if(!Number.isFinite(Kt[7])||Kt[7]>.5)return-1;const ve=n.createCommandEncoder();ve.copyBufferToBuffer(Ge,0,zt,0,o*16),n.queue.submit([ve.finish()]),await dt([{buf:zt,bytes:o*16,dst:Re}]);for(let Nn=0;Nn<o;Nn++){const wn=Re[Nn*4]*Ln;if(!Number.isFinite(wn))return-1;dn[Nn]=wn}return Ln},In=a.refineFocalLength||a.refinePrincipalPoint||a.refineExtraParams,kn=new Uint8Array(e.numCameras);if(In)for(let Q=0;Q<e.numCameras;Q++)P[Q].length===0||a.constantCamera?.[Q]||Ut(q,Q,e.cameraModel[Q],e.cameraWidth[Q],e.cameraHeight[Q])&&(kn[Q]=1);let Tn=await Kn();if(!Tn)return null;if(Tn.maxGrad<=r)return{iterations:0,initialCost:hn,finalCost:hn,numObservations:f,meanReprojErrorPx:vn.meanErr,converged:!0};let bn=1e4,En=2,un=0,re=0,Be=0,Ne=!1;for(;re<a.maxIterations;){re+=1,Ae[6]=1/bn,n.queue.writeBuffer(H,0,Dn);let Q=n.createCommandEncoder(),fn=Q.beginComputePass();fn.setPipeline(t.invertPointsAndRhsObs.pipeline),fn.setBindGroup(0,lr),fn.dispatchWorkgroups(F),fn.end(),Q.copyBufferToBuffer($n,0,ze,0,F*16);const Ln=[{buf:ze,bytes:F*16,dst:an}];if(o>0){const ln=Q.beginComputePass();e.numImages>0&&(ln.setPipeline(t.buildPoseSchurBlocks.pipeline),ln.setBindGroup(0,Hr),ln.dispatchWorkgroups(e.numImages),ln.setPipeline(t.reducePoses.pipeline),ln.setBindGroup(0,fr),ln.dispatchWorkgroups(e.numImages)),E>0&&(ln.setPipeline(t.reduceCamsChunked.pipeline),ln.setBindGroup(0,Jt),ln.dispatchWorkgroups(E)),ln.end(),v>0&&(Q.copyBufferToBuffer(xe,0,Ft,0,v*4),Ln.push({buf:Ft,bytes:v*4,dst:xn})),Q.copyBufferToBuffer(ot,0,it,0,o*4),Ln.push({buf:it,bytes:o*4,dst:D}),E>0&&(Q.copyBufferToBuffer(Pe,0,vt,0,E*Lt*4),Ln.push({buf:vt,bytes:E*Lt*4,dst:rn}))}n.queue.submit([Q.finish()]),await dt(Ln);let oe=!1;for(let ln=0;ln<F;ln++)if(an[ln*4+3]>.5){oe=!0;break}if(oe){if(un+=1,bn/=En,En*=2,un>=10||bn<1e-32)break;continue}if(o>0){if(v>0)for(let ln=0;ln<v;ln++)On[ln]=xn[ln];hr(tn);for(let ln=0;ln<o;ln++)X[ln]=pr(Rn[ln])/bn,nn[ln]=-gn[ln]+tn[ln]}const Vn=o===0?0:await zn();if(Vn<0){if(un+=1,bn/=En,En*=2,un>=10||bn<1e-32)break;continue}Ae[8]=Vn,n.queue.writeBuffer(H,0,Dn),Q=n.createCommandEncoder(),fn=Q.beginComputePass(),fn.setPipeline(t.backSubstituteX.pipeline),fn.setBindGroup(0,Wr),fn.dispatchWorkgroups(F),fn.end(),fn=Q.beginComputePass(),fn.setPipeline(t.evalModelChange.pipeline),fn.setBindGroup(0,ur),fn.dispatchWorkgroups(B),fn.end(),Q.copyBufferToBuffer($n,0,mn,0,B*16),n.queue.submit([Q.finish()]),await dt([{buf:mn,bytes:B*16,dst:Sn}]);let we=!1,ve=0,Nn=0;for(let ln=0;ln<B;ln++){if(Sn[ln*4+3]>.5){we=!0;break}ve+=Sn[ln*4],Nn+=Sn[ln*4+1]}if(we){if(un+=1,bn/=En,En*=2,un>=10||bn<1e-32)break;continue}un=0;const wn=-(ve+.5*Nn);en.set(M),pn.set(V),Yn.set(q);for(let ln=0;ln<e.numImages;ln++){if(!c[ln])continue;const pe=ln*6,_e=u[pe],ye=u[pe+1],Zn=u[pe+2],ke=_e>=0?dn[_e]:0,Bt=ye>=0?dn[ye]:0,Ee=Zn>=0?dn[Zn]:0;(ke!==0||Bt!==0||Ee!==0)&&yo(ke,Bt,Ee,M,ln*9,en,ln*9);const ne=u[pe+3],ue=u[pe+4],Jn=u[pe+5];ne>=0&&(pn[ln*3]+=dn[ne]),ue>=0&&(pn[ln*3+1]+=dn[ue]),Jn>=0&&(pn[ln*3+2]+=dn[Jn])}for(let ln=0;ln<e.numCameras;ln++){const pe=P[ln];for(let _e=0;_e<pe.length;_e++){const ye=pe[_e],Zn=b[ln*jn+ye];Zn>=0&&(Yn[ln*jn+ye]+=dn[Zn])}}let ce=!1;if(In){for(let ln=0;ln<e.numCameras;ln++)if(!(P[ln].length===0||a.constantCamera?.[ln]||kn[ln])&&Ut(Yn,ln,e.cameraModel[ln],e.cameraWidth[ln],e.cameraHeight[ln])){ce=!0;break}}if(ce){if(bn/=En,En*=2,bn<1e-32)break;continue}qo(e,en,pn,Yn,K,J,de),n.queue.writeBuffer(Xn,0,de),Q=n.createCommandEncoder(),fn=Q.beginComputePass(),fn.setPipeline(t.evalTrialCost.pipeline),fn.setBindGroup(0,Sr),fn.dispatchWorkgroups(B),fn.end(),Q.copyBufferToBuffer($n,0,ze,0,B*16),n.queue.submit([Q.finish()]),await dt([{buf:ze,bytes:B*16,dst:an}]);let Mn=0,je=!1;for(let ln=0;ln<B;ln++){if(an[ln*4+3]>.5){je=!0;break}Mn+=an[ln*4]}if(je||!Number.isFinite(Mn)){if(bn/=En,En*=2,bn<1e-32)break;continue}const Ve=Tn.cost-Mn,at=wn>0?Ve/wn:-1;if(at>.001){const ln=n.createCommandEncoder();ln.copyBufferToBuffer(Dt,0,It,0,s*16),n.queue.submit([ln.finish()]),await dt([{buf:It,bytes:s*16,dst:_n}]);let pe=!0;for(let ke=0;ke<s;ke++){const Bt=z[ke*3]+_n[ke*4],Ee=z[ke*3+1]+_n[ke*4+1],ne=z[ke*3+2]+_n[ke*4+2];if(!Number.isFinite(Bt)||!Number.isFinite(Ee)||!Number.isFinite(ne)){pe=!1;break}se[ke*3]=Bt,se[ke*3+1]=Ee,se[ke*3+2]=ne}if(!pe)return null;Be+=1,M.set(en),V.set(pn),q.set(Yn),z.set(se);const _e=Math.abs(Ve)<=a.functionTolerance*Math.max(1e-12,Tn.cost);if(_e||re>=a.maxIterations){_e&&(Ne=!0);break}if(Tn=await Kn(),!Tn)return null;const ye=2*at-1,Zn=Math.max(1/3,1-ye*ye*ye);if(bn=Math.min(bn/Zn,1e16),En=2,Tn.maxGrad<=r){Ne=!0;break}}else if(bn/=En,En*=2,bn<1e-32)break}const qe=new Float64Array(L);if(Be>0){for(let Q=0;Q<e.numImages;Q++){if(!c[Q])continue;const fn=Q*9,Ln=Q*3;qe[Ln]=V[Ln]-(M[fn]*Y+M[fn+1]*G+M[fn+2]*j),qe[Ln+1]=V[Ln+1]-(M[fn+3]*Y+M[fn+4]*G+M[fn+5]*j),qe[Ln+2]=V[Ln+2]-(M[fn+6]*Y+M[fn+7]*G+M[fn+8]*j)}e.rotation.set(M),e.translation.set(qe),In&&(e.cameraParams.set(q),e.raysDirty=!0);for(let Q=0;Q<s;Q++){const fn=g[Q]*3;e.xyz[fn]=z[Q*3],e.xyz[fn+1]=z[Q*3+1],e.xyz[fn+2]=z[Q*3+2]}}const He=jo(e,l,M,qe,q,z);return{iterations:re,initialCost:hn,finalCost:He.cost,numObservations:f,meanReprojErrorPx:He.meanErr,converged:Ne}}catch{return null}finally{for(const H of Ie)try{H.destroy()}catch{}}}const fo=.55,uo=.65,Mo=4,Ur=Mo*Mo,ir=new Float64Array(2);function Xi(n){return{cameraModel:n.cameraModel.slice(),cameraColmapModelId:n.cameraColmapModelId.slice(),cameraParams:n.cameraParams.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),xyz:n.xyz.slice()}}function Or(n,e){n.cameraModel.set(e.cameraModel),n.cameraColmapModelId.set(e.cameraColmapModelId),n.cameraParams.set(e.cameraParams),n.rotation.set(e.rotation),n.translation.set(e.translation),n.xyz.set(e.xyz),n.raysDirty=!0}function qi(n){const e=new Int32Array(n.numCameras),i=new Int32Array(n.numCameras),a=new Int32Array(n.numCameras);for(let c=0;c<n.numImages;c++)n.registered[c]&&(a[n.imageCamera[c]]+=1);let t=0;for(let c=0;c<n.numKeypoints;c++){const m=n.pointOf[c];if(m<0||!n.alive[m])continue;const u=n.imageOf[c];n.registered[u]&&(t+=1)}const r=new Int32Array(t),l=new Int32Array(t),g=new Int32Array(t),s=new Uint8Array(t),f=new Uint8Array(t);let o=0;for(let c=0;c<n.numKeypoints;c++){const m=n.pointOf[c];if(m<0||!n.alive[m])continue;const u=n.imageOf[c];if(!n.registered[u])continue;const d=n.imageCamera[u],p=n.cameraModel[d],[,,y,v]=Et(n.cameraParams,d,p),S=Math.max(1,n.cameraWidth[d]*.5),P=Math.max(1,n.cameraHeight[d]*.5),b=n.xy[c*2],C=n.xy[c*2+1],k=Math.hypot((b-y)/S,(C-v)/P),h=k<fo?1:0,R=k>=uo?1:0;r[o]=c,l[o]=m,g[o]=d,s[o]=h,f[o]=R,e[d]+=1,i[d]+=R,o+=1}return{kps:r,pts:l,cams:g,isInner:s,isOuter:f,camObsCount:e,camOuterCount:i,camRegCount:a}}function ro(n,e,i){const a=new Uint8Array(n.numCameras);for(const y of i)a[y]=1;const t=new Map,r=new Float64Array(n.numCameras),l=new Int32Array(n.numCameras),g=new Float64Array(n.numCameras),s=new Int32Array(n.numCameras),f=new Float64Array(n.numCameras),o=new Int32Array(n.numCameras);for(const y of i)t.set(y,[]);const c=n.rotation,m=n.translation,u=n.xyz,d=n.xy;for(let y=0;y<e.kps.length;y++){const v=e.cams[y];if(!a[v])continue;const S=e.kps[y],P=e.pts[y],b=n.imageOf[S],C=b*9,k=b*3,h=P*3,R=u[h],U=u[h+1],T=u[h+2],E=c[C]*R+c[C+1]*U+c[C+2]*T+m[k],I=c[C+3]*R+c[C+4]*U+c[C+5]*T+m[k+1],B=c[C+6]*R+c[C+7]*U+c[C+8]*T+m[k+2];if(!(B>Se)||!St(n.cameraParams,v,n.cameraModel[v],E,I,B,ir,0))continue;const F=ir[0]-d[S*2],O=ir[1]-d[S*2+1],N=F*F+O*O;if(!Number.isFinite(N))continue;const x=N>Ur?Ur:N;r[v]+=x,l[v]+=1,t.get(v).push(Math.sqrt(N)),e.isInner[y]&&(g[v]+=x,s[v]+=1),e.isOuter[y]&&(f[v]+=x,o[v]+=1)}const p=new Map;for(const y of i){const v=t.get(y),S=l[y],P=s[y],b=o[y];let C=1/0;v.length>0&&(v.sort((h,R)=>h-R),C=v[v.length>>1]);const k=r[y];p.set(y,{validObs:S,sse:k,rmsPx:S>0?Math.sqrt(k/S):1/0,medPx:C,innerValidObs:P,innerRmsPx:P>0?Math.sqrt(g[y]/P):1/0,outerValidObs:b,outerRmsPx:b>0?Math.sqrt(f[y]/b):1/0})}return p}function Hi(n,e,i){const a=[],t=n.rotation;for(let r=0;r<n.numImages;r++){if(!n.registered[r]||n.imageCamera[r]!==i)continue;const l=r*9;let g=0;for(let f=0;f<9;f++)g+=t[l+f]*e[l+f];const s=Math.max(-1,Math.min(1,.5*(g-1)));a.push(Math.acos(s)*180/Math.PI)}return a.length===0?0:(a.sort((r,l)=>r-l),a[a.length>>1])}function Pt(n){switch(n){case sn.SIMPLE_PINHOLE:return"SIMPLE_PINHOLE";case sn.PINHOLE:return"PINHOLE";case sn.SIMPLE_RADIAL:return"SIMPLE_RADIAL";case sn.RADIAL:return"RADIAL";case sn.OPENCV:return"OPENCV";case sn.FULL_OPENCV:return"FULL_OPENCV"}}function Wi(n){const e=n.numCameras,i=new Int32Array(e),a=new Int32Array(e),t=new Int32Array(e),r=new Int32Array(e),l=new Int32Array(e),g=new Int32Array(e),s=new Float64Array(e),f=new Float64Array(e),o=new Float64Array(e),c=new Float64Array(e),m=new Float64Array(e),u=new Float64Array(e),d=new Float64Array(e);for(let O=0;O<e;O++){const[,,N,x]=Et(n.cameraParams,O,n.cameraModel[O]);c[O]=N,m[O]=x,u[O]=1/Math.max(1,n.cameraWidth[O]*.5),d[O]=1/Math.max(1,n.cameraHeight[O]*.5)}for(let O=0;O<n.numImages;O++)n.registered[O]&&(i[n.imageCamera[O]]+=1);const p=n.rotation,y=n.translation,v=n.xyz,S=n.xy,P=n.alive,b=n.registered,C=n.pointOf,k=n.imageOf,h=n.imageCamera,R=n.cameraModel,U=n.cameraParams,T=fo*fo,E=uo*uo;for(let O=0;O<n.numKeypoints;O++){const N=C[O];if(N<0||!P[N])continue;const x=k[O];if(!b[x])continue;const A=h[x],_=S[O*2],w=S[O*2+1],M=(_-c[A])*u[A],L=(w-m[A])*d[A],q=M*M+L*L,z=q>=E;a[A]+=1,z&&(t[A]+=1);const Y=x*9,G=x*3,j=N*3,V=v[j],K=v[j+1],J=v[j+2],vn=p[Y]*V+p[Y+1]*K+p[Y+2]*J+y[G],hn=p[Y+3]*V+p[Y+4]*K+p[Y+5]*J+y[G+1],en=p[Y+6]*V+p[Y+7]*K+p[Y+8]*J+y[G+2];if(!(en>Se)||!St(U,A,R[A],vn,hn,en,ir,0))continue;const pn=ir[0]-_,Yn=ir[1]-w,se=pn*pn+Yn*Yn;if(!Number.isFinite(se))continue;const ee=se>Ur?Ur:se;s[A]+=ee,r[A]+=1,q<T?(f[A]+=ee,l[A]+=1):z&&(o[A]+=ee,g[A]+=1)}const I=new Float64Array(e),B=new Float64Array(e),F=new Float64Array(e);for(let O=0;O<e;O++)I[O]=r[O]>0?Math.sqrt(s[O]/r[O]):1/0,B[O]=l[O]>0?Math.sqrt(f[O]/l[O]):1/0,F[O]=g[O]>0?Math.sqrt(o[O]/g[O]):1/0;return{camRegCount:i,camObsCount:a,camOuterCount:t,validObs:r,rmsPx:I,innerValidObs:l,innerRmsPx:B,outerValidObs:g,outerRmsPx:F}}async function Ki(n,e,i,a={}){const t=a.maxModelKind??sn.OPENCV,r=a.minRegisteredImages??10,l=a.minObservations??500,g=a.allowPromoteFromPinhole??!1,s=a.maxTiers??2,f=a.minPreScreenOuterRmsPx??.2,o=a.minPreScreenOuterOverInner??1.25,c=a.forcePromoteUpTo,m=a.skipPreScreen??!1,u=a.onLog??(()=>{});let d=null;const p=[];let y=0;for(let v=0;v<s;v++){const S=[];if(d===null){const I=Wi(n);for(let B=0;B<n.numCameras;B++){const F=n.cameraModel[B];if(!g&&(F===sn.SIMPLE_PINHOLE||F===sn.PINHOLE))continue;const O=wo(F,t);if(O===null||I.camRegCount[B]<r||I.camObsCount[B]<l)continue;const N=Math.max(60,Math.ceil(.1*I.camObsCount[B]));if(!(I.camOuterCount[B]<N)){if(!m&&!(c!==void 0&&F<c)){const x=I.innerRmsPx[B],A=I.outerRmsPx[B],_=I.innerValidObs[B]>=30&&x>1e-9;if(!(A>=f&&(!_||A>=x*o))){const M=_?(A/x).toFixed(3):"n/a";u(`Progressive camera pre-screen skip cam ${B}: ${Pt(F)} -> ${Pt(O)} (rms=${I.rmsPx[B].toFixed(3)}px, inner=${x.toFixed(3)}px, outer=${A.toFixed(3)}px, ratio=${M})`);continue}}S.push({camIdx:B,fromKind:F,toKind:O})}}if(S.length===0)break;d=qi(n)}else{const I=[];for(let F=0;F<n.numCameras;F++){const O=n.cameraModel[F];if(!g&&(O===sn.SIMPLE_PINHOLE||O===sn.PINHOLE))continue;const N=wo(O,t);if(N===null||d.camRegCount[F]<r||d.camObsCount[F]<l)continue;const x=Math.max(60,Math.ceil(.1*d.camObsCount[F]));d.camOuterCount[F]<x||I.push({camIdx:F,fromKind:O,toKind:N})}if(I.length===0)break;const B=ro(n,d,I.map(F=>F.camIdx));for(const F of I){if(!m&&!(c!==void 0&&F.fromKind<c)){const O=B.get(F.camIdx),N=O.innerValidObs>=30&&O.innerRmsPx>1e-9;if(!(O.outerRmsPx>=f&&(!N||O.outerRmsPx>=O.innerRmsPx*o))){const A=N?(O.outerRmsPx/O.innerRmsPx).toFixed(3):"n/a";u(`Progressive camera pre-screen skip cam ${F.camIdx}: ${Pt(F.fromKind)} -> ${Pt(F.toKind)} (rms=${O.rmsPx.toFixed(3)}px, inner=${O.innerRmsPx.toFixed(3)}px, outer=${O.outerRmsPx.toFixed(3)}px, ratio=${A})`);continue}}S.push(F)}if(S.length===0)break}const P=d,b=ro(n,P,S.map(I=>I.camIdx));y+=1;const C=new Float64Array(n.numCameras);for(const I of S)C[I.camIdx]=Et(n.cameraParams,I.camIdx,I.fromKind)[0];const k=Xi(n);for(const I of S)So(n.cameraParams,I.camIdx,I.fromKind,I.toKind),n.cameraModel[I.camIdx]=I.toKind;n.raysDirty=!0;const h={refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,maxIterations:20,functionTolerance:1e-6,gradientTolerance:1e-5},U=await e(i,h)!==null,T=(I,B)=>{if(!B){for(const N of I){const x=b.get(N.camIdx);u(`Progressive camera reject cam ${N.camIdx}: ${Pt(N.fromKind)} -> ${Pt(N.toKind)} (baseRms=${x.rmsPx.toFixed(3)}, baseOuter=${x.outerRmsPx.toFixed(3)}, reason=ba-failed)`)}return[]}const F=ro(n,P,I.map(N=>N.camIdx)),O=[];for(const N of I){const x=N.camIdx,A=n.cameraWidth[x],_=n.cameraHeight[x],w=b.get(x),M=F.get(x),L=Hi(n,k.rotation,x),q=2*M.validObs,z=Mr[N.toKind].numParams-Mr[N.fromKind].numParams,Y=q>0?q*Math.log(Math.max(M.sse,1e-12)/Math.max(w.sse,1e-12))+z*Math.log(Math.max(2,q)):1/0,G=hn=>{u(`Progressive camera reject cam ${x}: ${Pt(N.fromKind)} -> ${Pt(N.toKind)} (rms ${w.rmsPx.toFixed(3)} -> ${M.rmsPx.toFixed(3)}px, outer ${w.outerRmsPx.toFixed(3)} -> ${M.outerRmsPx.toFixed(3)}px, dBIC=${Number.isFinite(Y)?Y.toFixed(1):"inf"}, poseShift=${Number.isFinite(L)?L.toFixed(3):"inf"}°, reason=${hn})`)};if(Ut(n.cameraParams,x,N.toKind,A,_,.25,5,.65)){G("bogus-params");continue}if(!oi(n.cameraParams,x,N.toKind,A,_)){G("non-monotonic-distortion");continue}if(w.validObs===0||M.validObs<w.validObs*.995){G("obs-retention");continue}const j=C[x],[V]=Et(n.cameraParams,x,N.toKind);if(!(j>0)||!Number.isFinite(V)||Math.abs(V-j)/j>.15){G("focal-drift");continue}if(!Number.isFinite(L)||L>1.5){G("pose-shift");continue}if(M.medPx>w.medPx*1.01){G("median-regression");continue}if(!(Y<-20)){G("bic");continue}const K=N.toKind===sn.OPENCV?.05:.04,J=M.rmsPx<=w.rmsPx*(1-K),vn=w.outerValidObs>0&&M.outerValidObs>=w.outerValidObs*.99&&M.outerRmsPx<=w.outerRmsPx*(1-.07)&&M.rmsPx<=w.rmsPx*(1-.025);if(!J&&!vn){G("rms-drop");continue}O.push({camIdx:x,fromKind:N.fromKind,toKind:N.toKind,baseRmsPx:w.rmsPx,afterRmsPx:M.rmsPx,baseOuterRmsPx:w.outerRmsPx,afterOuterRmsPx:M.outerRmsPx,deltaBic:Y,medianPoseShiftDeg:L})}return O};let E=T(S,U);if(E.length===0){Or(n,k);break}if(E.length<S.length){Or(n,k);const I=new Set(E.map(O=>O.camIdx)),B=S.filter(O=>I.has(O.camIdx));for(const O of B)So(n.cameraParams,O.camIdx,O.fromKind,O.toKind),n.cameraModel[O.camIdx]=O.toKind;n.raysDirty=!0;const F=await e(i,h);if(E=T(B,F!==null),E.length===0){Or(n,k);break}if(E.length<B.length){Or(n,k);break}}for(const I of E)n.cameraColmapModelId[I.camIdx]=ri(I.toKind),p.push(I),u(`Progressive camera upgrade cam ${I.camIdx}: ${Pt(I.fromKind)} -> ${Pt(I.toKind)} (rms ${I.baseRmsPx.toFixed(3)} -> ${I.afterRmsPx.toFixed(3)}px, outer ${I.baseOuterRmsPx.toFixed(3)} -> ${I.afterOuterRmsPx.toFixed(3)}px, dBIC=${I.deltaBic.toFixed(1)}, poseShift=${I.medianPoseShiftDeg.toFixed(3)}°)`);n.raysDirty=!0}return{promotions:p,tiersTried:y}}function oo(n,e,i,a){const t=i*9,r=a*9,l=i*3,g=a*3,s=n[r]*e[g]+n[r+3]*e[g+1]+n[r+6]*e[g+2],f=n[r+1]*e[g]+n[r+4]*e[g+1]+n[r+7]*e[g+2],o=n[r+2]*e[g]+n[r+5]*e[g+1]+n[r+8]*e[g+2],c=e[l]-(n[t]*s+n[t+1]*f+n[t+2]*o),m=e[l+1]-(n[t+3]*s+n[t+4]*f+n[t+5]*o),u=e[l+2]-(n[t+6]*s+n[t+7]*f+n[t+8]*o),d=Math.abs(c),p=Math.abs(m),y=Math.abs(u);let v=0,S=d;return p>S&&(S=p,v=1),y>S&&(S=y,v=2),{maxAbs:S,argMax:v,norm:Math.hypot(c,m,u)}}function wt(n,e,i,a,t,r){const l=new Uint8Array(n),g=[],s=new Map;for(let u=0;u<n;u++){if(!i[u])continue;const d=e[u];if(d<0)continue;let p=s.get(d);p||(p=[],s.set(d,p)),p.push(u)}const f=r instanceof Int32Array,o=r!==void 0&&(f?r.length>0:r.size>0),c=u=>{if(u.length===0)return null;let d=u[0].norm;if(u.length>1){const S=u.map(b=>b.norm).sort((b,C)=>b-C),P=S.length>>>1;d=(S.length&1)===1?S[P]:.5*(S[P-1]+S[P])}const p=Math.max(1e-6,d*.25);let y=u[0],v=y.cov*Math.min(1,y.norm/p);for(let S=1;S<u.length;S++){const P=u[S],b=P.cov*Math.min(1,P.norm/p);b>v&&(v=b,y=P)}return{first:y.first,second:y.second,axis:y.axis}},m=new Map;if(o&&!f)for(const[u,d]of r.entries()){if(d<=0)continue;const p=Math.floor(u/n),y=u-p*n;if(p<0||y<0||p>=n||y>=n||p===y||!i[p]||!i[y])continue;const v=e[p];if(v<0||e[y]!==v)continue;const S=oo(a,t,y,p);if(S.maxAbs<=1e-9)continue;let P=m.get(v);P||(P=[],m.set(v,P)),P.push({first:p,second:y,axis:S.argMax,cov:d,norm:S.norm})}for(const[u,d]of s.entries()){if(d.length<2)continue;let p=d[0],y=-1,v=0,S=-1;if(o)if(f){const P=[];for(let C=0;C<d.length;C++){const k=d[C];for(let h=C+1;h<d.length;h++){const R=d[h],U=oo(a,t,R,k);if(U.maxAbs<=1e-9)continue;const T=k*n+R,E=r[T];E>0?P.push({first:k,second:R,axis:U.argMax,cov:E,norm:U.norm}):U.norm*1e-6>S&&(S=U.norm*1e-6,p=k,y=R,v=U.argMax)}}const b=c(P);b&&(p=b.first,y=b.second,v=b.axis)}else{const P=m.get(u),b=P?c(P):null;b&&(p=b.first,y=b.second,v=b.axis)}if(y<0){p=d[0];for(let P=1;P<d.length;P++){const b=d[P],C=oo(a,t,b,p);if(C.maxAbs>1e-9){y=b,v=C.argMax;break}}}l[p]=1,y>=0&&g.push({image:y,axis:v})}return{constantPose:l,fixedTranslation:g}}function mo(n,e,i,a,t,r){return wt(n,e,i,a,t,r)}const Zi=6,Ji=3,io=12,Xr=12;function Dr(n){return{cameraModel:n.cameraModel.slice(),cameraColmapModelId:n.cameraColmapModelId.slice(),cameraParams:n.cameraParams.slice(),registered:n.registered.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),pointOf:n.pointOf.slice(),pointCount:n.pointCount,xyz:n.xyz.slice(),rgb:n.rgb.slice(),hasColor:n.hasColor.slice(),alive:n.alive.slice()}}function Tt(n,e){n.cameraModel.set(e.cameraModel),n.cameraColmapModelId.set(e.cameraColmapModelId),n.cameraParams=e.cameraParams.slice(),n.registered=e.registered.slice(),n.rotation=e.rotation.slice(),n.translation=e.translation.slice(),n.pointOf=e.pointOf.slice(),n.pointCount=e.pointCount,n.xyz=e.xyz.slice(),n.rgb=e.rgb.slice(),n.hasColor=e.hasColor.slice(),n.alive=e.alive.slice(),n.raysDirty=!0}function $i(n,e,i){const a=e*jn;if(i===sn.SIMPLE_RADIAL){const t=n[a+3];return t===0||!Number.isFinite(t)?null:{k1:t}}if(i===sn.RADIAL){const t=n[a+3],r=n[a+4];return t===0&&r===0||!Number.isFinite(t)||!Number.isFinite(r)?null:{k1:t,k2:r}}if(i===sn.OPENCV){const t=n[a+4],r=n[a+5],l=n[a+6],g=n[a+7];return t===0&&r===0&&l===0&&g===0||!Number.isFinite(t)||!Number.isFinite(r)||!Number.isFinite(l)||!Number.isFinite(g)?null:{k1:t,k2:r,p1:l,p2:g}}if(i===sn.FULL_OPENCV){const t=n[a+4],r=n[a+5],l=n[a+6],g=n[a+7],s=n[a+8],f=n[a+9],o=n[a+10],c=n[a+11];return t===0&&r===0&&l===0&&g===0&&s===0&&f===0&&o===0&&c===0||!Number.isFinite(t)||!Number.isFinite(r)||!Number.isFinite(l)||!Number.isFinite(g)||!Number.isFinite(s)||!Number.isFinite(f)||!Number.isFinite(o)||!Number.isFinite(c)?null:{k1:t,k2:r,p1:l,p2:g,k3:s,k4:f,k5:o,k6:c}}return null}function Po(n){const e=[],i=n.pixelCenterOffset;for(let a=0;a<n.numImages;a++){if(!n.registered[a])continue;const t=a*9,r=a*3,l=n.imageCamera[a],g=n.cameraModel[l],[s,f,o,c]=Et(n.cameraParams,l,g),m=$i(n.cameraParams,l,g),u=n.cameraWidth[l],d=n.cameraHeight[l];e.push({uuid:n.imageUuids[a],...u>0&&d>0?{width:u,height:d}:{},R:[[n.rotation[t],n.rotation[t+1],n.rotation[t+2]],[n.rotation[t+3],n.rotation[t+4],n.rotation[t+5]],[n.rotation[t+6],n.rotation[t+7],n.rotation[t+8]]],t:[n.translation[r],n.translation[r+1],n.translation[r+2]],K:{fx:s,fy:f,cx:o-i,cy:c-i},groupKey:String(n.cameraIds[l]),modelKind:g,...m?{distortion:m}:{}})}return e}function Ho(n){const e=rt(n),{obsKp:i,ptPtr:a}=e,t=n.pixelCenterOffset,r=new Int32Array(n.numImages).fill(-1),l=[];for(let E=0;E<n.numImages;E++)n.registered[E]&&(r[E]=l.length,l.push(n.imageUuids[E]));let g=0,s=0;for(let E=0;E<n.pointCount;E++){if(!n.alive[E])continue;let I=0;for(let B=a[E];B<a[E+1];B++)r[n.imageOf[i[B]]]>=0&&(I+=1);I<2||(g+=1,s+=I)}const f=new Float64Array(g*3),o=new Uint8Array(g*3),c=new Uint8Array(g),m=new Float32Array(g),u=new Uint32Array(g),d=new Uint32Array(s),p=new Uint32Array(s),y=new Float32Array(s),v=new Float32Array(s),S=new Float64Array(2),{rotation:P,translation:b,cameraParams:C,cameraModel:k,imageCamera:h,xy:R}=n;let U=0,T=0;for(let E=0;E<n.pointCount;E++){if(!n.alive[E])continue;const I=a[E],B=a[E+1];let F=0;for(let w=I;w<B;w++)r[n.imageOf[i[w]]]>=0&&(F+=1);if(F<2)continue;const O=n.xyz[E*3],N=n.xyz[E*3+1],x=n.xyz[E*3+2];f[U*3]=O,f[U*3+1]=N,f[U*3+2]=x,o[U*3]=n.rgb[E*3],o[U*3+1]=n.rgb[E*3+1],o[U*3+2]=n.rgb[E*3+2],c[U]=n.hasColor[E],u[U]=F;let A=0,_=0;for(let w=I;w<B;w++){const M=i[w],L=n.imageOf[M],q=r[L];if(q<0)continue;d[T]=q,p[T]=M-n.imageOffset[L];const z=R[M*2],Y=R[M*2+1];y[T]=z-t,v[T]=Y-t,T+=1;const G=L*9,j=L*3,V=P[G]*O+P[G+1]*N+P[G+2]*x+b[j],K=P[G+3]*O+P[G+4]*N+P[G+5]*x+b[j+1],J=P[G+6]*O+P[G+7]*N+P[G+8]*x+b[j+2];if(J>Se){const vn=h[L];if(St(C,vn,k[vn],V,K,J,S,0)){const hn=Math.hypot(S[0]-z,S[1]-Y);Number.isFinite(hn)&&(A+=hn,_+=1)}}}m[U]=_>0?A/_:0,U+=1}return{pos:f,col:o,colorMask:c,errors:m,viewUuids:l,vcount:u,vcam:d,vkp:p,vx:y,vy:v}}function Wo(n){const e=Po(n);let i=0;for(let l=0;l<n.pointCount;l++)n.alive[l]&&(i+=1);const a=new Float64Array(i*3),t=new Uint8Array(i*3);let r=0;for(let l=0;l<n.pointCount;l++)n.alive[l]&&(a[r*3]=n.xyz[l*3],a[r*3+1]=n.xyz[l*3+1],a[r*3+2]=n.xyz[l*3+2],t[r*3]=n.rgb[l*3],t[r*3+1]=n.rgb[l*3+1],t[r*3+2]=n.rgb[l*3+2],r+=1);return{cameras:e,pos:a,col:t}}function Ue(n){let e=0;for(let i=0;i<n.numImages;i++)e+=n.registered[i];return e}function yt(n,e){const i=new Uint8Array(n.numImages);for(let a=0;a<n.numKeypoints;a++){const t=n.pointOf[a];if(t<0||!n.alive[t])continue;const r=n.imageOf[a];n.registered[r]&&(e&&!e[r]||(i[r]=1))}return i}const jr=64;function qt(n,e){const i=e??rt(n),{obsKp:a,ptPtr:t}=i,{imageOf:r,registered:l,alive:g,pointOf:s}=n,f=n.numImages,o=f<=1024,c=o?new Int32Array(f*f):null,m=o?null:new Map,u=[];for(let d=0;d<n.pointCount;d++){if(!g[d])continue;const p=t[d],y=t[d+1];u.length=0;for(let S=p;S<y;S++){const P=a[S];if(e&&s[P]!==d)continue;const b=r[P];l[b]&&u.push(b)}const v=u.length;if(!(v<2)){if(v>jr){const S=v/jr;for(let P=0;P<jr;P++){const b=u[Math.floor(P*S)];for(let C=P+1;C<jr;C++){const k=u[Math.floor(C*S)];if(b===k)continue;const h=b<k?b:k,R=b<k?k:b,U=h*f+R;c!==null?c[U]+=1:m.set(U,(m.get(U)??0)+1)}}continue}for(let S=0;S<v;S++){const P=u[S];for(let b=S+1;b<v;b++){const C=u[b];if(P===C)continue;const k=P<C?P:C,h=P<C?C:P,R=k*f+h;c!==null?c[R]+=1:m.set(R,(m.get(R)??0)+1)}}}}return c??m}function sr(n,e){const i=new Int32Array(n.numCameras);for(let r=0;r<n.numImages;r++)n.registered[r]&&(e&&!e[r]||(i[n.imageCamera[r]]+=1));let a=!1;for(let r=0;r<n.numCameras;r++)if(i[r]<3){a=!0;break}if(!a)return;const t=new Uint8Array(n.numCameras);for(let r=0;r<n.numCameras;r++)i[r]<3&&(t[r]=1);return t}function cr(n){for(let e=0;e<n.numCameras;e++)if(Ut(n.cameraParams,e,n.cameraModel[e],n.cameraWidth[e],n.cameraHeight[e]))return!0;return!1}function zr(n){for(let e=0;e<n.cameraParams.length;e++)if(!Number.isFinite(n.cameraParams[e]))return!0;for(let e=0;e<n.numImages;e++){if(!n.registered[e])continue;const i=e*9;for(let t=0;t<9;t++)if(!Number.isFinite(n.rotation[i+t]))return!0;const a=e*3;for(let t=0;t<3;t++)if(!Number.isFinite(n.translation[a+t]))return!0}for(let e=0;e<n.pointCount;e++){if(!n.alive[e])continue;const i=e*3;if(!Number.isFinite(n.xyz[i])||!Number.isFinite(n.xyz[i+1])||!Number.isFinite(n.xyz[i+2]))return!0}return!1}function Qi(n,e,i){const a=n.imageOffset[e],t=n.imageOffset[e+1],r=[],l=[];i.stamp.length<n.pointCount?(i.stamp=new Int32Array(Math.max(n.pointCount,i.stamp.length*2)),i.lastStamp=0):a<t&&a+1<=i.lastStamp&&(i.stamp.fill(0,0,n.pointCount),i.lastStamp=0);const g=i.stamp;for(let s=a;s<t;s++){const f=s+1,o=n.corrPtr[s],c=n.corrPtr[s+1];for(let m=o;m<c;m++){const u=n.corrTarget[m],d=n.imageOf[u];if(!n.registered[d])continue;const p=n.pointOf[u];p<0||!n.alive[p]||g[p]!==f&&(g[p]=f,r.push(s),l.push(p))}}return t>a&&(i.lastStamp=t),{kpIdx:r,ptId:l}}function so(n){let e=n-(n>>>1&1431655765);return e=(e&858993459)+(e>>>2&858993459),(e+(e>>>4)&252645135)*16843009>>>24}function co(n){let e=(n|n>>>1)&1431655765;return e=(e|e>>>1)&858993459,e=(e|e>>>2)&252645135,e=(e|e>>>4)&16711935,e=(e|e>>>8)&65535,e}function ns(n,e,i=Xr){const a=1<<Zi,t=new Uint32Array(128),r=[];for(let l=0;l<n.numImages;l++){if(n.registered[l]||e[l]>=Ji)continue;const g=n.imageOffset[l],s=n.imageOffset[l+1],f=n.imageCamera[l],o=Math.max(1,n.cameraWidth[f]||1e3),c=Math.max(1,n.cameraHeight[f]||1e3);let m=0;t.fill(0);for(let p=g;p<s;p++){const y=n.corrPtr[p],v=n.corrPtr[p+1];let S=!1;for(let P=y;P<v;P++){const b=n.corrTarget[P];if(!n.registered[n.imageOf[b]])continue;const C=n.pointOf[b];if(C>=0&&n.alive[C]){S=!0;break}}if(S){m+=1;const P=Math.max(0,Math.min(a-1,Math.floor(a*n.xy[p*2]/o))),b=Math.max(0,Math.min(a-1,Math.floor(a*n.xy[p*2+1]/c)));t[(b<<1)+(P>>>5)]|=1<<(P&31)}}if(m<i)continue;let u=0;for(let p=0;p<128;p++)u+=so(t[p]);let d=u*4096;u=0;for(let p=0;p<32;p++){const y=p*4,v=t[y]|t[y+2],S=t[y+1]|t[y+3],P=co(v)|co(S)<<16;t[p]=P,u+=so(P)}d+=u*1024;for(let p=16;p>=2;p>>>=1){u=0;for(let y=0;y<p;y++){const v=co(t[y*2]|t[y*2+1]);t[y]=v,u+=so(v)}d+=u*p*p}r.push({img:l,tried:e[l]>0,score:d})}return r.sort((l,g)=>l.tried!==g.tried?l.tried?1:-1:g.score-l.score),r.map(l=>l.img)}function Ko(n,e,i,a=Xr){const t=new Int32Array(n.numImages),r=new Int32Array(n.numCameras);for(let s=0;s<n.numImages;s++)n.registered[s]&&(r[n.imageCamera[s]]+=1);const l={stamp:new Int32Array(Math.max(64,n.pointCount)),lastStamp:0};let g=0;for(;;){const s=ns(n,t,a);let f=!1;for(const o of s){t[o]+=1;const{kpIdx:c,ptId:m}=Qi(n,o,l);if(c.length<a)continue;const u=c.length,d=new Float64Array(u*3),p=new Float64Array(u*2);for(let M=0;M<u;M++){const L=m[M]*3;d[M*3]=n.xyz[L],d[M*3+1]=n.xyz[L+1],d[M*3+2]=n.xyz[L+2];const q=c[M]*2;p[M*2]=n.xy[q],p[M*2+1]=n.xy[q+1]}const y=n.imageCamera[o],v=n.cameraModel[y],S=fi(d,p,u,n.cameraParams,y,v,io,500,o);if(!S||S.inlierCount<a)continue;const P=n.rotation.slice(o*9,o*9+9),b=n.translation.slice(o*3,o*3+3),C=n.cameraParams.slice(y*jn,(y+1)*jn);n.rotation.set(S.R,o*9),n.translation.set(S.t,o*3);const k=new Float64Array(S.inlierCount*3),h=new Float64Array(S.inlierCount*2);let R=0;for(let M=0;M<u;M++)S.inliers[M]&&(k[R*3]=d[M*3],k[R*3+1]=d[M*3+1],k[R*3+2]=d[M*3+2],h[R*2]=p[M*2],h[R*2+1]=p[M*2+1],R+=1);const U=r[y]===0||Ut(n.cameraParams,y,v,n.cameraWidth[y],n.cameraHeight[y]);let T=ho(n,o,k,h,S.inlierCount,U&&e,U&&i,100);if(!T.ok||U&&Ut(n.cameraParams,y,v,n.cameraWidth[y],n.cameraHeight[y]))if(n.rotation.set(P,o*9),n.translation.set(b,o*3),n.cameraParams.set(C,y*jn),U&&(e||i)){if(n.rotation.set(S.R,o*9),n.translation.set(S.t,o*3),T=ho(n,o,k,h,S.inlierCount,!1,!1,100),!T.ok){n.rotation.set(P,o*9),n.translation.set(b,o*3),n.cameraParams.set(C,y*jn);continue}}else continue;const E=new Set;for(let M=n.imageOffset[o];M<n.imageOffset[o+1];M++){const L=n.pointOf[M];L>=0&&n.alive[L]&&E.add(L)}const I=io*io,B=o*9,F=o*3,O=new Float64Array(2),N=[];for(let M=0;M<u;M++){const L=d[M*3],q=d[M*3+1],z=d[M*3+2],Y=n.rotation[B]*L+n.rotation[B+1]*q+n.rotation[B+2]*z+n.translation[F],G=n.rotation[B+3]*L+n.rotation[B+4]*q+n.rotation[B+5]*z+n.translation[F+1],j=n.rotation[B+6]*L+n.rotation[B+7]*q+n.rotation[B+8]*z+n.translation[F+2];if(!(j>Se)||!St(n.cameraParams,y,v,Y,G,j,O,0))continue;const V=O[0]-p[M*2],K=O[1]-p[M*2+1],J=V*V+K*K;J>I||N.push({kp:c[M],p:m[M],errSq:J})}N.sort((M,L)=>M.errSq-L.errSq);const x=new Set,A=new Set(E),_=[];for(let M=0;M<N.length;M++){const L=N[M];n.pointOf[L.kp]>=0||x.has(L.kp)||A.has(L.p)||(x.add(L.kp),A.add(L.p),_.push({kp:L.kp,p:L.p}))}if(_.length<a){n.rotation.set(P,o*9),n.translation.set(b,o*3),n.cameraParams.set(C,y*jn);continue}n.registered[o]=1,r[y]+=1,n.raysDirty||No(n,o);for(let M=0;M<_.length;M++){const L=_[M];n.pointOf[L.kp]=L.p}const w=new Uint8Array(n.numImages);w[o]=1,xo(n,w),g+=1,f=!0;break}if(!f)break}return g}function Zo(n){const e=new Map;for(let i=0;i<n.numImages;i++){const a=n.component[i];if(a<0)continue;let t=e.get(a);t||(t=[],e.set(a,t)),t.push(i)}return[...e.values()]}function Jo(n){const e=new Map;for(let i=0;i<n.numImages;i++){const a=n.component[i];if(a<0)continue;const t=n.imageCamera[i];let r=e.get(t);r||(r=new Set,e.set(t,r)),r.add(a)}for(const i of e.values())if(i.size>1)return!0;return!1}function Gr(n,e,i,a,t,r,l){if(!(n<50)){if(a<Math.floor(i*.5))return`lost over 50% of registered cameras (${i} -> ${a})`;if(e<Math.floor(n*.25))return`lost over 75% of 3D points (${n} -> ${e})`;if(a<=i&&Number.isFinite(t)&&t>0&&Number.isFinite(r)&&r>Math.max(t*2.5+1,l*2))return`reprojection error exploded (${t.toFixed(2)}px -> ${r.toFixed(2)}px)`}}function es(n,e,i={}){const a=typeof performance<"u"?performance.now():Date.now(),t=po(e);n.maxAngleErrorRad=t.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=t.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=t.maxReprojectionErrorPx;const r=Ue(n),l=Ke(n).numPoints,g=Nt(n),s=cr(n),f=Dr(n),o=Zo(n),c=(t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams)&&Jo(n),m=c?!1:t.refineFocalLength,u=c?!1:t.refinePrincipalPoint,d=c?!1:t.refineExtraParams,p=Math.max(1,t.numRounds);let y=0,v=!1,S=null,P=0,b;const C=()=>{const I=rt(n);if(I.numLivePoints===0)return;rr(n,I);const B=qt(n,I);if(o.length===0){const F=yt(n),O=new Int32Array(n.numImages).fill(0),N=wt(n.numImages,O,F,n.rotation,n.translation,B),x={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,existingCsr:I};er(n,N,x)}else for(const F of o){const O=new Uint8Array(n.numImages);let N=0;for(const w of F)n.registered[w]&&(O[w]=1,N+=1);if(N<2)continue;const x=yt(n,O),A=wt(n.numImages,n.component,x,n.rotation,n.translation,B),_={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,includeImages:O,existingCsr:I};er(n,A,_)}or(n,void 0,void 0,I)};for(let I=0;I<p;I++){if(i.signal?.aborted){v=!0;break}const B=I/p,F=1/p;if(i.onProgress?.({phase:"triangulation",round:I+1,totalRounds:p,progress:B+F*.1,message:`Round ${I+1}/${p}: triangulating tracks…`,registeredCameras:Ue(n),pointCount:Ke(n).numPoints}),n.corrTarget.length>0&&xo(n),Ke(n).numPoints>0){n.corrTarget.length>0&&(Nr(n),Tr(n),Vo(n));for(let A=0;A<t.numInnerIterations;A++){if(i.signal?.aborted){v=!0;break}const _=rt(n),w=_.numLivePoints,M=_.obsKp.length;rr(n,_),i.onProgress?.({phase:"refinement",round:I+1,totalRounds:p,progress:B+F*(.2+.6*((A+1)/Math.max(1,t.numInnerIterations))),message:`Round ${I+1}/${p}: bundle adjustment (${A+1}/${t.numInnerIterations})…`,registeredCameras:Ue(n),pointCount:w});const L=qt(n,_);if(o.length===0){const G=yt(n),j=new Int32Array(n.numImages).fill(0),V=wt(n.numImages,j,G,n.rotation,n.translation,L),K=sr(n),J={refineFocalLength:m,refinePrincipalPoint:u,refineExtraParams:d,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...K?{constantCamera:K}:{},existingCsr:_};er(n,V,J)}else for(const G of o){const j=new Uint8Array(n.numImages);let V=0;for(const en of G)n.registered[en]&&(j[en]=1,V+=1);if(V<2)continue;const K=yt(n,j),J=wt(n.numImages,n.component,K,n.rotation,n.translation,L),vn=sr(n,j),hn={refineFocalLength:m,refinePrincipalPoint:u,refineExtraParams:d,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...vn?{constantCamera:vn}:{},includeImages:j,existingCsr:_};er(n,J,hn)}let q=0,z=0;n.corrTarget.length>0&&(q=Nr(n),z=Tr(n,q===0?_:void 0));const Y=q+z+or(n,void 0,void 0,q===0&&z===0?_:void 0);if(M===0||Y/M<t.minObservationChange)break}}if(v)break;if(t.registerUnposed&&n.corrTarget.length>0&&Ue(n)<n.numImages&&(p===1||I<p-1)){i.onProgress?.({phase:"registration",round:I+1,totalRounds:p,progress:B+F*.85,message:"Registering unposed images…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const A=Ko(n,t.refineFocalLength,t.refineExtraParams,i.minRegInliers??Xr);p===1&&A>0&&C()}if(c){const A=rt(n);if(A.numLivePoints>0){rr(n,A);const _=yt(n),w=qt(n,A),M=mo(n.numImages,n.component,_,n.rotation,n.translation,w),L=sr(n),q={refineFocalLength:t.refineFocalLength,refinePrincipalPoint:t.refinePrincipalPoint,refineExtraParams:t.refineExtraParams,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...L?{constantCamera:L}:{},existingCsr:A};er(n,M,q),or(n,void 0,void 0,A)}}const N=Ke(n),x=N.numPoints===0?"0 triangulated 3D points":zr(n)?"non-finite pose or point coordinates":!s&&cr(n)?"diverged camera intrinsics":Gr(l,N.numPoints,r,Ue(n),g,Nt(n),t.maxReprojectionErrorPx);if(!x)S=Dr(n),P=I+1,y=I+1,i.onLiveSnapshot?.(Wo(n));else{S!==null?(Tt(n,S),y=P):(b=x,y=I+1);break}}i.onProgress?.({phase:"finalize",round:y,totalRounds:p,progress:1,message:v?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const k=Ke(n);let h=!1;v?Tt(n,f):(b||(k.numPoints===0?b="0 triangulated 3D points":zr(n)?b="non-finite pose or point coordinates":!s&&cr(n)?b="diverged camera intrinsics":b=Gr(l,k.numPoints,r,Ue(n),g,Nt(n),t.maxReprojectionErrorPx)),b&&(S!==null?(Tt(n,S),y=P,b=void 0):(Tt(n,f),h=!0)));const R=Ke(n),U=Nt(n),T=(typeof performance<"u"?performance.now():Date.now())-a,E={roundsCompleted:y,initialRegistered:r,finalRegistered:Ue(n),initialPoints:l,finalPoints:R.numPoints,initialReprojErrorPx:g,meanReprojErrorPx:U,rolledBack:h,...b?{rollbackReason:b}:{},elapsedMs:T};return{status:v?"aborted":h?"rollback":"ok",cameras:Po(n),points:Ho(n),report:E}}async function ts(n,e,i={}){const a=i.gpuDevice??null;if(!a||!Yo(n))return es(n,e,i);const t=typeof performance<"u"?performance.now():Date.now(),r=po(e);n.maxAngleErrorRad=r.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=r.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=r.maxReprojectionErrorPx;const l=Ue(n),g=Ke(n).numPoints,s=Nt(n),f=cr(n),o=Dr(n),c=Zo(n),m=(r.refineFocalLength||r.refinePrincipalPoint||r.refineExtraParams)&&Jo(n),u=m?!1:r.refineFocalLength,d=m?!1:r.refinePrincipalPoint,p=m?!1:r.refineExtraParams,y=Math.max(1,r.numRounds);let v=0,S=!1,P=null,b=0,C;const k=async(B,F)=>{let O=0;const N=new Uint8Array(n.numCameras);for(let w=0;w<n.numImages;w++)n.registered[w]&&(F.includeImages&&!F.includeImages[w]||(O+=1,N[n.imageCamera[w]]=1));let x=0;if(F.refineFocalLength||F.refinePrincipalPoint||F.refineExtraParams)for(let w=0;w<n.numCameras;w++)!N[w]||F.constantCamera?.[w]||(x+=Yr(n.cameraModel[w],F.refineFocalLength,F.refinePrincipalPoint,F.refineExtraParams).length);const A=Math.max(0,O*6-7)+x;let _=0;if(F.existingCsr)if(!F.includeImages)_=F.existingCsr.obsKp.length;else{const{obsKp:w}=F.existingCsr;for(let M=0;M<w.length;M++){const L=n.imageOf[w[M]];n.registered[L]&&F.includeImages[L]&&(_+=1)}}Ri(_,A)&&await Yi(a,n,B,F)||er(n,B,F)},h=async()=>{const B=rt(n);if(B.numLivePoints===0)return;rr(n,B);const F=qt(n,B);if(c.length===0){const O=yt(n),N=new Int32Array(n.numImages).fill(0),x=wt(n.numImages,N,O,n.rotation,n.translation,F);await k(x,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,existingCsr:B})}else for(const O of c){const N=new Uint8Array(n.numImages);let x=0;for(const w of O)n.registered[w]&&(N[w]=1,x+=1);if(x<2)continue;const A=yt(n,N),_=wt(n.numImages,n.component,A,n.rotation,n.translation,F);await k(_,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,includeImages:N,existingCsr:B})}or(n,void 0,void 0,B)};for(let B=0;B<y;B++){if(i.signal?.aborted){S=!0;break}const F=B/y,O=1/y;if(i.onProgress?.({phase:"triangulation",round:B+1,totalRounds:y,progress:F+O*.1,message:`Round ${B+1}/${y}: triangulating tracks…`,registeredCameras:Ue(n),pointCount:Ke(n).numPoints}),n.corrTarget.length>0&&xo(n),Ke(n).numPoints>0){n.corrTarget.length>0&&(Nr(n),Tr(n),Vo(n));for(let _=0;_<r.numInnerIterations;_++){if(i.signal?.aborted){S=!0;break}const w=rt(n),M=w.numLivePoints,L=w.obsKp.length;rr(n,w),i.onProgress?.({phase:"refinement",round:B+1,totalRounds:y,progress:F+O*(.2+.6*((_+1)/Math.max(1,r.numInnerIterations))),message:`Round ${B+1}/${y}: bundle adjustment (${_+1}/${r.numInnerIterations})…`,registeredCameras:Ue(n),pointCount:M});const q=qt(n,w);if(c.length===0){const j=yt(n),V=new Int32Array(n.numImages).fill(0),K=wt(n.numImages,V,j,n.rotation,n.translation,q),J=sr(n);await k(K,{refineFocalLength:u,refinePrincipalPoint:d,refineExtraParams:p,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...J?{constantCamera:J}:{},existingCsr:w})}else for(const j of c){const V=new Uint8Array(n.numImages);let K=0;for(const en of j)n.registered[en]&&(V[en]=1,K+=1);if(K<2)continue;const J=yt(n,V),vn=wt(n.numImages,n.component,J,n.rotation,n.translation,q),hn=sr(n,V);await k(vn,{refineFocalLength:u,refinePrincipalPoint:d,refineExtraParams:p,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...hn?{constantCamera:hn}:{},includeImages:V,existingCsr:w})}let z=0,Y=0;n.corrTarget.length>0&&(z=Nr(n),Y=Tr(n,z===0?w:void 0));const G=z+Y+or(n,void 0,void 0,z===0&&Y===0?w:void 0);if(L===0||G/L<r.minObservationChange)break}}if(S)break;if(r.registerUnposed&&n.corrTarget.length>0&&Ue(n)<n.numImages&&(y===1||B<y-1)){i.onProgress?.({phase:"registration",round:B+1,totalRounds:y,progress:F+O*.85,message:"Registering unposed images…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const _=Ko(n,r.refineFocalLength,r.refineExtraParams,i.minRegInliers??Xr);y===1&&_>0&&await h()}if(m){const _=rt(n);if(_.numLivePoints>0){rr(n,_);const w=yt(n),M=qt(n,_),L=mo(n.numImages,n.component,w,n.rotation,n.translation,M),q=sr(n);await k(L,{refineFocalLength:r.refineFocalLength,refinePrincipalPoint:r.refinePrincipalPoint,refineExtraParams:r.refineExtraParams,maxIterations:r.baMaxIterations,functionTolerance:r.baFunctionTolerance,...q?{constantCamera:q}:{},existingCsr:_}),or(n,void 0,void 0,_)}}const x=Ke(n),A=x.numPoints===0?"0 triangulated 3D points":zr(n)?"non-finite pose or point coordinates":!f&&cr(n)?"diverged camera intrinsics":Gr(g,x.numPoints,l,Ue(n),s,Nt(n),r.maxReprojectionErrorPx);if(A){P!==null?(Tt(n,P),v=b):(C=A,v=B+1);break}else{if(B===0&&r.progressiveCameraModel&&r.refineFocalLength&&r.refineExtraParams&&!S&&c.length<=1){const _=rt(n);if(_.numLivePoints>0){const w=yt(n),M=qt(n,_),L=m?mo(n.numImages,n.component,w,n.rotation,n.translation,M):wt(n.numImages,new Int32Array(n.numImages),w,n.rotation,n.translation,M);await Ki(n,(q,z)=>k(q,{...z,existingCsr:_}),L,{maxModelKind:sn.OPENCV,allowPromoteFromPinhole:!1})}}P=Dr(n),b=B+1,v=B+1,i.onLiveSnapshot?.(Wo(n))}}i.onProgress?.({phase:"finalize",round:v,totalRounds:y,progress:1,message:S?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:Ue(n),pointCount:Ke(n).numPoints});const R=Ke(n);let U=!1;S?Tt(n,o):(C||(R.numPoints===0?C="0 triangulated 3D points":zr(n)?C="non-finite pose or point coordinates":!f&&cr(n)?C="diverged camera intrinsics":C=Gr(g,R.numPoints,l,Ue(n),s,Nt(n),r.maxReprojectionErrorPx)),C&&(P!==null?(Tt(n,P),v=b,C=void 0):(Tt(n,o),U=!0)));const T=Ke(n),E=Nt(n),I=(typeof performance<"u"?performance.now():Date.now())-t;return{status:S?"aborted":U?"rollback":"ok",cameras:Po(n),points:Ho(n),report:{roundsCompleted:v,initialRegistered:l,finalRegistered:Ue(n),initialPoints:g,finalPoints:T.numPoints,initialReprojErrorPx:s,meanReprojErrorPx:E,rolledBack:U,...C?{rollbackReason:C}:{},elapsedMs:I}}}const br=self;br.onmessage=n=>{rs(n.data)};async function rs(n){if(!n||n.type!=="refine")return;let e=null;try{if(await li(),typeof navigator<"u"&&navigator.gpu)try{const g=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});g&&(e=await g.requestDevice())}catch{e=null}const i=ti(n.state,n.options),a=await ts(i,n.options,{gpuDevice:e,minRegInliers:n.minRegInliers,onProgress:g=>{br.postMessage({id:n.id,type:"progress",progress:g})},onLiveSnapshot:g=>{const s=new Set,f=pt(g.pos,s),o=g.col?pt(g.col,s):null;br.postMessage({id:n.id,type:"snapshot",snapshot:{cameras:g.cameras,pos:f,col:o}},[...s])}}),t=new Set,r=a.points,l={status:a.status,cameras:a.cameras,points:{pos:pt(r.pos,t),col:r.col?pt(r.col,t):null,colorMask:r.colorMask?pt(r.colorMask,t):null,errors:r.errors?pt(r.errors,t):null,viewUuids:[...r.viewUuids],vcount:pt(r.vcount,t),vcam:pt(r.vcam,t),vkp:pt(r.vkp,t),vx:r.vx?pt(r.vx,t):null,vy:r.vy?pt(r.vy,t):null},report:a.report};br.postMessage({id:n.id,ok:!0,type:"refine",result:l},[...t])}catch(i){br.postMessage({id:n.id,ok:!1,error:Qo(i)})}finally{try{e?.destroy()}catch{}}}
