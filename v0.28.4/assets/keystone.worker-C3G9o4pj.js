function Jo(n){return n.buffer instanceof ArrayBuffer&&n.byteOffset===0&&n.byteLength===n.buffer.byteLength}function pt(n,e){if(Jo(n))return e.add(n.buffer),n;const o=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),c=o instanceof ArrayBuffer?o:(()=>{const s=new Uint8Array(n.byteLength);return s.set(new Uint8Array(n.buffer,n.byteOffset,n.byteLength)),s.buffer})();e.add(c);const t=n.constructor;return new t(c)}function $o(n){return n instanceof Error?n.message:String(n)}const Qo=new Float32Array(1);new Uint32Array(Qo.buffer);const Jn={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const mo={[Jn.SIMPLE_PINHOLE]:{id:Jn.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[Jn.PINHOLE]:{id:Jn.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[Jn.SIMPLE_RADIAL]:{id:Jn.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[Jn.RADIAL]:{id:Jn.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[Jn.OPENCV]:{id:Jn.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[Jn.OPENCV_FISHEYE]:{id:Jn.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[Jn.FULL_OPENCV]:{id:Jn.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[Jn.FOV]:{id:Jn.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[Jn.SIMPLE_RADIAL_FISHEYE]:{id:Jn.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[Jn.RADIAL_FISHEYE]:{id:Jn.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[Jn.THIN_PRISM_FISHEYE]:{id:Jn.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[Jn.RAD_TAN_THIN_PRISM_FISHEYE]:{id:Jn.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[Jn.SIMPLE_DIVISION]:{id:Jn.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Jn.DIVISION]:{id:Jn.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Jn.SIMPLE_FISHEYE]:{id:Jn.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Jn.FISHEYE]:{id:Jn.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Jn.EUCM]:{id:Jn.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[Jn.EQUIRECTANGULAR]:{id:Jn.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(mo).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(mo);new Map(Object.values(mo).map(n=>[n.colmapName,n.id]));const lo={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Vr(n,e,o,c,t,s,l=0,g=0,i=0,f=0,r=lo){const a=n*n+e*e,m=a*a,u=m*a,d=g!==0||i!==0||f!==0,p=1+o*a+c*m+l*u,y=d?1+g*a+i*m+f*u:1;if(!Number.isFinite(y)||Math.abs(y)<1e-12)return r.x=NaN,r.y=NaN,r.j11=NaN,r.j12=NaN,r.j22=NaN,r.det=NaN,r.valid=!1,!1;const b=d?p/y:p,x=o+2*c*a+3*l*m,P=d?(x*y-p*(g+2*i*a+3*f*m))/(y*y):x,v=2*n*e,A=2*t*e,_=2*s*n;return r.x=n*b+t*v+s*(a+2*n*n),r.y=e*b+t*(a+2*e*e)+s*v,r.j11=b+2*n*n*P+A+6*s*n,r.j12=v*P+2*t*n+s*e*2,r.j22=b+2*e*e*P+6*t*e+_,r.det=r.j11*r.j22-r.j12*r.j12,r.valid=Number.isFinite(r.x)&&Number.isFinite(r.y)&&r.det>0&&r.j11>0&&r.j22>0,r.valid}function Mo(n,e,o,c,t,s,l=0,g=0,i=0,f=0,r=lo,a=20,m=1e-20,u=ni){if(o===0&&c===0&&t===0&&s===0&&l===0&&g===0&&i===0&&f===0)return r.x=n,r.y=e,r.valid=!0,!0;let d=n,p=e,y=!1;const b=lo;for(let A=0;A<a;A++){const _=d*d+p*p,h=_*_,L=h*_,N=g!==0||i!==0||f!==0,T=1+o*_+c*h+l*L,F=N?1+g*_+i*h+f*L:1;if(!Number.isFinite(F)||Math.abs(F)<1e-12){y=!0;break}const R=N?T/F:T,w=o+2*c*_+3*l*h,O=N?(w*F-T*(g+2*i*_+3*f*h))/(F*F):w,j=2*d*p,E=d*R+t*j+s*(_+2*d*d)-n,S=p*R+t*(_+2*p*p)+s*j-e,C=R+2*d*d*O+2*t*p+6*s*d,k=j*O+2*t*d+2*s*p,I=R+2*p*p*O+6*t*p+2*s*d,B=C*I-k*k;if(!Number.isFinite(B)||Math.abs(B)<1e-15)break;const U=(I*E-k*S)/B,D=(C*S-k*E)/B;if(d-=U,p-=D,U*U+D*D<m)break}if(y||!Number.isFinite(d)||!Number.isFinite(p))return r.x=n,r.y=e,r.valid=!1,!1;const x=Vr(d,p,o,c,t,s,l,g,i,f,b),P=Math.hypot(b.x-n,b.y-e),v=x&&P<=u;return v?(r.x=d,r.y=p,r.valid=!0):(r.x=n,r.y=e,r.valid=!1),v}const ni=.001,rt={numRounds:5,numInnerIterations:5,minObservationChange:.001,baMaxIterations:100,baFunctionTolerance:1e-4,maxAngleErrorDeg:2,maxReprojectionErrorPx:4,minTriangulationAngleDeg:1.5,refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,registerUnposed:!0,progressiveCameraModel:!1},on={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},Rn=12,Se=1e-9;function ei(n){switch(n){case on.SIMPLE_PINHOLE:return Jn.SIMPLE_PINHOLE;case on.PINHOLE:return Jn.PINHOLE;case on.SIMPLE_RADIAL:return Jn.SIMPLE_RADIAL;case on.RADIAL:return Jn.RADIAL;case on.OPENCV:return Jn.OPENCV;case on.FULL_OPENCV:return Jn.FULL_OPENCV}}function go(n){return n?{numRounds:n.numRounds??rt.numRounds,numInnerIterations:n.numInnerIterations??rt.numInnerIterations,minObservationChange:n.minObservationChange??rt.minObservationChange,baMaxIterations:n.baMaxIterations??rt.baMaxIterations,baFunctionTolerance:n.baFunctionTolerance??rt.baFunctionTolerance,maxAngleErrorDeg:n.maxAngleErrorDeg??rt.maxAngleErrorDeg,maxReprojectionErrorPx:n.maxReprojectionErrorPx??rt.maxReprojectionErrorPx,minTriangulationAngleDeg:n.minTriangulationAngleDeg??rt.minTriangulationAngleDeg,refineFocalLength:n.refineFocalLength??rt.refineFocalLength,refinePrincipalPoint:n.refinePrincipalPoint??rt.refinePrincipalPoint,refineExtraParams:n.refineExtraParams??rt.refineExtraParams,registerUnposed:n.registerUnposed??rt.registerUnposed,progressiveCameraModel:n.progressiveCameraModel??rt.progressiveCameraModel}:{...rt}}function ti(n,e){const o=go(e);return{...n,rays:new Float64Array(n.numKeypoints*3),raysDirty:!0,maxAngleErrorRad:o.maxAngleErrorDeg*Math.PI/180,minTriangulationAngleRad:o.minTriangulationAngleDeg*Math.PI/180,maxReprojectionErrorPx:o.maxReprojectionErrorPx}}const Or=[{kind:on.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:on.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:on.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:on.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:on.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:on.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],ce={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Bt(n,e,o){const c=e*Rn;if(o===on.PINHOLE||o===on.OPENCV||o===on.FULL_OPENCV)return[n[c],n[c+1],n[c+2],n[c+3]];const t=n[c];return[t,t,n[c+1],n[c+2]]}function Yr(n,e,o,c){const t=Or[n],s=[];if(e)for(let l=0;l<t.numFocal;l++)s.push(l);if(o&&s.push(t.numFocal,t.numFocal+1),c)for(let l=0;l<t.numExtra;l++)s.push(t.numFocal+2+l);return s}function wt(n,e,o,c,t,s,l,g){if(!(s>Se))return!1;const i=1/s,f=c*i,r=t*i,a=e*Rn;let m=f,u=r,d,p,y,b;if(o===on.SIMPLE_PINHOLE){if(d=n[a],!(d>0))return!1;p=d,y=n[a+1],b=n[a+2]}else if(o===on.PINHOLE){if(d=n[a],p=n[a+1],!(d>0)||!(p>0))return!1;y=n[a+2],b=n[a+3]}else if(o===on.SIMPLE_RADIAL){if(d=n[a],!(d>0))return!1;p=d,y=n[a+1],b=n[a+2];const v=n[a+3],A=f*f+r*r,_=1+v*A;m=f*_,u=r*_;const h=_+2*f*f*v,L=2*f*r*v,N=_+2*r*r*v,T=h*N-L*L;if(!Number.isFinite(m)||!Number.isFinite(u)||!(T>0)||!(h>0)||!(N>0))return!1}else if(o===on.RADIAL){if(d=n[a],!(d>0))return!1;p=d,y=n[a+1],b=n[a+2];const v=n[a+3],A=n[a+4],_=f*f+r*r,h=_*_,L=1+v*_+A*h,N=v+2*A*_;m=f*L,u=r*L;const T=L+2*f*f*N,F=2*f*r*N,R=L+2*r*r*N,w=T*R-F*F;if(!Number.isFinite(m)||!Number.isFinite(u)||!(w>0)||!(T>0)||!(R>0))return!1}else{let v=0,A=0,_=0,h=0,L=0,N=0,T=0,F=0;if(o===on.OPENCV){if(d=n[a],p=n[a+1],!(d>0)||!(p>0))return!1;y=n[a+2],b=n[a+3],v=n[a+4],A=n[a+5],_=n[a+6],h=n[a+7]}else{if(d=n[a],p=n[a+1],!(d>0)||!(p>0))return!1;y=n[a+2],b=n[a+3],v=n[a+4],A=n[a+5],_=n[a+6],h=n[a+7],L=n[a+8],N=n[a+9],T=n[a+10],F=n[a+11]}if(!Vr(f,r,v,A,_,h,L,N,T,F,ce)||!ce.valid)return!1;m=ce.x,u=ce.y}const x=d*m+y,P=p*u+b;return!Number.isFinite(x)||!Number.isFinite(P)?!1:(l[g]=x,l[g+1]=P,!0)}function _o(n,e,o,c,t,s,l,g,i){if(!(s>Se))return!1;const f=1/s,r=c*f,a=t*f,m=e*Rn,u=Rn;let d=r,p=a,y=1,b=0,x=0,P=1,v,A,_,h;if(o===on.SIMPLE_PINHOLE){if(v=n[m],!(v>0))return!1;A=v,_=n[m+1],h=n[m+2],i[0]=d,i[1]=1,i[2]=0,i[u]=p,i[u+1]=0,i[u+2]=1}else if(o===on.PINHOLE){if(v=n[m],A=n[m+1],!(v>0)||!(A>0))return!1;_=n[m+2],h=n[m+3],i[0]=d,i[1]=0,i[2]=1,i[3]=0,i[u]=0,i[u+1]=p,i[u+2]=0,i[u+3]=1}else if(o===on.SIMPLE_RADIAL){if(v=n[m],!(v>0))return!1;A=v,_=n[m+1],h=n[m+2];const O=n[m+3],j=r*r+a*a,E=1+O*j;d=r*E,p=a*E,y=E+2*r*r*O,b=2*r*a*O,x=b,P=E+2*a*a*O;const S=y*P-b*b;if(!Number.isFinite(d)||!Number.isFinite(p)||!(S>0)||!(y>0)||!(P>0))return!1;i[0]=d,i[1]=1,i[2]=0,i[3]=v*r*j,i[u]=p,i[u+1]=0,i[u+2]=1,i[u+3]=A*a*j}else if(o===on.RADIAL){if(v=n[m],!(v>0))return!1;A=v,_=n[m+1],h=n[m+2];const O=n[m+3],j=n[m+4],E=r*r+a*a,S=E*E,C=1+O*E+j*S,k=O+2*j*E;d=r*C,p=a*C,y=C+2*r*r*k,b=2*r*a*k,x=b,P=C+2*a*a*k;const I=y*P-b*b;if(!Number.isFinite(d)||!Number.isFinite(p)||!(I>0)||!(y>0)||!(P>0))return!1;i[0]=d,i[1]=1,i[2]=0,i[3]=v*r*E,i[4]=v*r*S,i[u]=p,i[u+1]=0,i[u+2]=1,i[u+3]=A*a*E,i[u+4]=A*a*S}else{i.fill(0);let O=0,j=0,E=0,S=0,C=0,k=0,I=0,B=0;if(o===on.OPENCV){if(v=n[m],A=n[m+1],!(v>0)||!(A>0))return!1;_=n[m+2],h=n[m+3],O=n[m+4],j=n[m+5],E=n[m+6],S=n[m+7]}else{if(v=n[m],A=n[m+1],!(v>0)||!(A>0))return!1;_=n[m+2],h=n[m+3],O=n[m+4],j=n[m+5],E=n[m+6],S=n[m+7],C=n[m+8],k=n[m+9],I=n[m+10],B=n[m+11]}if(!Vr(r,a,O,j,E,S,C,k,I,B,ce)||!ce.valid)return!1;d=ce.x,p=ce.y,y=ce.j11,b=ce.j12,x=ce.j12,P=ce.j22;const U=r*r+a*a,D=U*U;if(o===on.OPENCV){const X=2*r*a;i[0]=d,i[2]=1,i[4]=v*r*U,i[5]=v*r*D,i[6]=v*X,i[7]=v*(U+2*r*r),i[u+1]=p,i[u+3]=1,i[u+4]=A*a*U,i[u+5]=A*a*D,i[u+6]=A*(U+2*a*a),i[u+7]=A*X}else{const X=D*U,Y=1+O*U+j*D+C*X,M=1/(1+k*U+I*D+B*X),V=Y*M*M,Z=2*r*a;i[0]=d,i[2]=1,i[4]=v*r*U*M,i[5]=v*r*D*M,i[6]=v*Z,i[7]=v*(U+2*r*r),i[8]=v*r*X*M,i[9]=-v*r*U*V,i[10]=-v*r*D*V,i[11]=-v*r*X*V,i[u+1]=p,i[u+3]=1,i[u+4]=A*a*U*M,i[u+5]=A*a*D*M,i[u+6]=A*(U+2*a*a),i[u+7]=A*Z,i[u+8]=A*a*X*M,i[u+9]=-A*a*U*V,i[u+10]=-A*a*D*V,i[u+11]=-A*a*X*V}}const L=v*d+_,N=A*p+h;if(!Number.isFinite(L)||!Number.isFinite(N))return!1;l[0]=L,l[1]=N;const T=v*y,F=v*b,R=A*x,w=A*P;return g[0]=T*f,g[1]=F*f,g[2]=-(T*r+F*a)*f,g[3]=R*f,g[4]=w*f,g[5]=-(R*r+w*a)*f,!0}function Ro(n,e,o,c,t,s,l){if(o===on.SIMPLE_PINHOLE||o===on.PINHOLE)return s[l]=c,s[l+1]=t,!0;const g=e*Rn;let i=0,f=0,r=0,a=0,m=0,u=0,d=0,p=0;return o===on.SIMPLE_RADIAL?i=n[g+3]:o===on.RADIAL?(i=n[g+3],f=n[g+4]):o===on.OPENCV?(i=n[g+4],f=n[g+5],r=n[g+6],a=n[g+7]):o===on.FULL_OPENCV&&(i=n[g+4],f=n[g+5],r=n[g+6],a=n[g+7],m=n[g+8],u=n[g+9],d=n[g+10],p=n[g+11]),Mo(c,t,i,f,r,a,m,u,d,p,ce,20,1e-20,.001)&&ce.x*ce.x+ce.y*ce.y<=100?(s[l]=ce.x,s[l+1]=ce.y,!0):(s[l]=c,s[l+1]=t,!1)}function Lo(n,e){const{imageOffset:o,imageCamera:c,cameraModel:t,cameraParams:s,corrPtr:l,xy:g,rays:i}=n,f=o[e],r=o[e+1];if(f===r)return;const a=c[e],m=t[a],u=a*Rn;let d,p,y,b,x=0,P=0,v=0,A=0,_=0,h=0,L=0,N=0;m===on.SIMPLE_PINHOLE?(d=s[u],p=d,y=s[u+1],b=s[u+2]):m===on.PINHOLE?(d=s[u],p=s[u+1],y=s[u+2],b=s[u+3]):m===on.SIMPLE_RADIAL?(d=s[u],p=d,y=s[u+1],b=s[u+2],x=s[u+3]):m===on.RADIAL?(d=s[u],p=d,y=s[u+1],b=s[u+2],x=s[u+3],P=s[u+4]):m===on.OPENCV?(d=s[u],p=s[u+1],y=s[u+2],b=s[u+3],x=s[u+4],P=s[u+5],v=s[u+6],A=s[u+7]):(d=s[u],p=s[u+1],y=s[u+2],b=s[u+3],x=s[u+4],P=s[u+5],v=s[u+6],A=s[u+7],_=s[u+8],h=s[u+9],L=s[u+10],N=s[u+11]);const T=d>1e-9?1/d:0,F=p>1e-9?1/p:0,R=x!==0||P!==0||v!==0||A!==0||_!==0||h!==0||L!==0||N!==0;for(let w=f;w<r;w++){if(l[w]===l[w+1])continue;const O=w*3,j=(g[w*2]-y)*T,E=(g[w*2+1]-b)*F;let S=j,C=E;if(R)if(Mo(j,E,x,P,v,A,_,h,L,N,ce,20,1e-20,.001)&&ce.x*ce.x+ce.y*ce.y<=100)S=ce.x,C=ce.y;else{i[O]=0,i[O+1]=0,i[O+2]=0;continue}const k=1/Math.sqrt(S*S+C*C+1);i[O]=S*k,i[O+1]=C*k,i[O+2]=k}}function No(n){if(!n.raysDirty)return;const{numImages:e,registered:o}=n;for(let c=0;c<e;c++)o[c]&&Lo(n,c);n.raysDirty=!1}function Ut(n,e,o,c,t,s=.1,l=10,g=1){const i=e*Rn,f=Or[o];for(let p=0;p<f.numParams;p++)if(!Number.isFinite(n[i+p]))return!0;const r=Math.max(1,c,t),[a,m,u,d]=Bt(n,e,o);if(a<s*r||a>l*r||m<s*r||m>l*r||c>0&&(u<-c*.5||u>c*1.5)||t>0&&(d<-t*.5||d>t*1.5))return!0;for(let p=0;p<f.numExtra;p++)if(Math.abs(n[i+f.numFocal+2+p])>g)return!0;return!1}function Po(n,e=on.OPENCV){const o=e===on.FULL_OPENCV?on.OPENCV:e;if(n===o)return null;let c=null;switch(n){case on.SIMPLE_PINHOLE:c=on.SIMPLE_RADIAL;break;case on.PINHOLE:c=on.OPENCV;break;case on.SIMPLE_RADIAL:c=on.RADIAL;break;case on.RADIAL:c=on.OPENCV;break;default:return null}return c>o?null:c}function wo(n,e,o,c){if(o===c)return;const t=e*Rn,[s,l,g,i]=Bt(n,e,o);let f=0,r=0,a=0,m=0;switch(o===on.SIMPLE_RADIAL?f=n[t+3]:o===on.RADIAL?(f=n[t+3],r=n[t+4]):(o===on.OPENCV||o===on.FULL_OPENCV)&&(f=n[t+4],r=n[t+5],a=n[t+6],m=n[t+7]),n.fill(0,t,t+Rn),c){case on.SIMPLE_PINHOLE:n[t]=s,n[t+1]=g,n[t+2]=i;break;case on.PINHOLE:n[t]=s,n[t+1]=l,n[t+2]=g,n[t+3]=i;break;case on.SIMPLE_RADIAL:n[t]=s,n[t+1]=g,n[t+2]=i,n[t+3]=f;break;case on.RADIAL:n[t]=s,n[t+1]=g,n[t+2]=i,n[t+3]=f,n[t+4]=r;break;case on.OPENCV:case on.FULL_OPENCV:n[t]=s,n[t+1]=l,n[t+2]=g,n[t+3]=i,n[t+4]=f,n[t+5]=r,n[t+6]=a,n[t+7]=m;break}}const Zr=new Float64Array(2);function ri(n,e,o,c,t){const s=e*Rn,[l,g,i,f]=Bt(n,e,o);if(!Number.isFinite(l)||!Number.isFinite(g)||!Number.isFinite(i)||!Number.isFinite(f)||!(l>0)||!(g>0))return!1;if(o===on.SIMPLE_PINHOLE||o===on.PINHOLE)return!0;let r=0,a=0,m=0,u=0,d=0,p=0,y=0,b=0;if(o===on.SIMPLE_RADIAL)r=n[s+3];else if(o===on.RADIAL)r=n[s+3],a=n[s+4];else if(o===on.OPENCV){if(r=n[s+4],a=n[s+5],m=n[s+6],u=n[s+7],Math.abs(m)>.03||Math.abs(u)>.03||Math.abs(l-g)/Math.max(l,g)>.03)return!1}else if(r=n[s+4],a=n[s+5],m=n[s+6],u=n[s+7],d=n[s+8],p=n[s+9],y=n[s+10],b=n[s+11],Math.abs(m)>.03||Math.abs(u)>.03||Math.abs(l-g)/Math.max(l,g)>.03)return!1;if(!Number.isFinite(r)||!Number.isFinite(a)||!Number.isFinite(m)||!Number.isFinite(u)||!Number.isFinite(d)||!Number.isFinite(p)||!Number.isFinite(y)||!Number.isFinite(b)||Math.abs(r)>.65||Math.abs(a)>.45||!(c>0)||!(t>0))return!1;const x=6,P=1/l,v=1/g;for(let A=0;A<=x;A++){const _=A/x*t,h=(_-f)*v;for(let L=0;L<=x;L++){const N=L/x*c,T=(N-i)*P;if(!Ro(n,e,o,T,h,Zr,0))return!1;const F=Zr[0],R=Zr[1];if(!Vr(F,R,r,a,m,u,d,p,y,b,ce)||!ce.valid||!(ce.det>.1)||!(ce.j11>.1)||!(ce.j22>.1))return!1;if((L===0||L===x)&&(A===0||A===x)){const O=l*ce.x+i,j=g*ce.y+f;if(!Number.isFinite(O)||!Number.isFinite(j)||Math.hypot(O-N,j-_)>.1)return!1}}}return!0}const Jr=new Float64Array(2);function vr(n,e,o,c,t){const s=n.imageOf[e],l=s*9,g=s*3,i=n.rotation,f=n.translation,r=i[l]*o+i[l+1]*c+i[l+2]*t+f[g],a=i[l+3]*o+i[l+4]*c+i[l+5]*t+f[g+1],m=i[l+6]*o+i[l+7]*c+i[l+8]*t+f[g+2];if(!(m>Se))return 1/0;const u=n.imageCamera[s];if(!wt(n.cameraParams,u,n.cameraModel[u],r,a,m,Jr,0))return 1/0;const p=Jr[0]-n.xy[e*2],y=Jr[1]-n.xy[e*2+1];return p*p+y*y}function nr(n,e,o,c,t){const s=n.imageOf[e],l=s*9,g=s*3,i=n.rotation,f=n.translation,r=i[l]*o+i[l+1]*c+i[l+2]*t+f[g],a=i[l+3]*o+i[l+4]*c+i[l+5]*t+f[g+1],m=i[l+6]*o+i[l+7]*c+i[l+8]*t+f[g+2];if(!(m>Se))return Math.PI;const u=Math.hypot(r,a,m);if(!(u>1e-18))return Math.PI;const d=e*3,p=n.rays[d],y=n.rays[d+1],b=n.rays[d+2];if(p*p+y*y+b*b<=1e-12)return Math.PI;const x=(p*r+y*a+b*m)/u,P=x>1?1:x<-1?-1:x;return Math.acos(P)}function po(n,e,o,c,t,s,l){const g=n*n+e*e+o*o;let i,f;if(g<1e-12)i=1-g/6,f=.5-g/24;else{const C=Math.sqrt(g);i=Math.sin(C)/C,f=(1-Math.cos(C))/g}const r=n*n,a=e*e,m=o*o,u=n*e,d=n*o,p=e*o,y=1-f*(a+m),b=f*u-i*o,x=f*d+i*e,P=f*u+i*o,v=1-f*(r+m),A=f*p-i*n,_=f*d-i*e,h=f*p+i*n,L=1-f*(r+a),N=c[t],T=c[t+1],F=c[t+2],R=c[t+3],w=c[t+4],O=c[t+5],j=c[t+6],E=c[t+7],S=c[t+8];s[l]=y*N+b*R+x*j,s[l+1]=y*T+b*w+x*E,s[l+2]=y*F+b*O+x*S,s[l+3]=P*N+v*R+A*j,s[l+4]=P*T+v*w+A*E,s[l+5]=P*F+v*O+A*S,s[l+6]=_*N+h*R+L*j,s[l+7]=_*T+h*w+L*E,s[l+8]=_*F+h*O+L*S}function To(n,e,o,c,t,s,l,g){if(!(n>0)||!(c>0)||!(s>0)||!Number.isFinite(n)||!Number.isFinite(c)||!Number.isFinite(s)||!Number.isFinite(e)||!Number.isFinite(o)||!Number.isFinite(t))return!1;const i=1/Math.sqrt(n),f=1/Math.sqrt(c),r=1/Math.sqrt(s),a=e*i*f,m=o*i*r,u=t*f*r,d=1-u*u,p=-(a-u*m),y=a*u-m,b=1-m*m,x=-(u-a*m),P=1-a*a,v=d+a*p+m*y;if(!Number.isFinite(v)||!(v>1e-12)||!(d>0)||!(b>0)||!(P>0))return!1;const A=1/v,_=d*A*i*i,h=p*A*i*f,L=y*A*i*r,N=b*A*f*f,T=x*A*f*r,F=P*A*r*r;return!Number.isFinite(_)||!Number.isFinite(h)||!Number.isFinite(L)||!Number.isFinite(N)||!Number.isFinite(T)||!Number.isFinite(F)?!1:(l[g]=_,l[g+1]=h,l[g+2]=L,l[g+3]=h,l[g+4]=N,l[g+5]=T,l[g+6]=L,l[g+7]=T,l[g+8]=F,!0)}const Ir=32;let $r=new Int32Array(0),Qr=new Int32Array(0);function oi(n){return $r.length<n&&($r=new Int32Array(n)),Qr.length<n&&(Qr=new Int32Array(n)),{firstNz:$r,active:Qr}}function Uo(n,e,o,c,t){if(c===0)return!0;const s=t&&t.length>=c?t:new Float64Array(c);if(c<=Ir){for(let i=0;i<c;i++){const f=i*c;for(let r=0;r<=i;r++){const a=r*c;let m=n[f+r],u=0,d=0,p=0,y=0,b=0;for(;u+3<r;u+=4)d+=n[f+u]*n[a+u],p+=n[f+u+1]*n[a+u+1],y+=n[f+u+2]*n[a+u+2],b+=n[f+u+3]*n[a+u+3];for(m-=d+p+(y+b);u<r;u++)m-=n[f+u]*n[a+u];if(i===r){if(!(m>0)||!Number.isFinite(m))return!1;const x=Math.sqrt(m);n[f+i]=x,s[i]=1/x}else n[f+r]=m*s[r]}}for(let i=0;i<c;i++){const f=i*c;let r=e[i],a=0;for(;a+3<i;a+=4)r-=n[f+a]*o[a]+n[f+a+1]*o[a+1]+n[f+a+2]*o[a+2]+n[f+a+3]*o[a+3];for(;a<i;a++)r-=n[f+a]*o[a];o[i]=r*s[i]}for(let i=c-1;i>=0;i--){const f=o[i]*s[i];if(!Number.isFinite(f))return!1;o[i]=f;const r=i*c;for(let a=0;a<i;a++)o[a]-=n[r+a]*f}return!0}const{firstNz:l,active:g}=oi(c);for(let i=0;i<c;i++){const f=i*c;let r=i;for(let a=0;a<i;a++)if(n[f+a]!==0){r=a;break}l[i]=r}for(let i=0;i<c;i+=Ir){const f=i+Ir<c?i+Ir:c;for(let m=i;m<f;m++){const u=m*c;for(let d=i;d<=m;d++){const p=d*c;let y=n[u+d],b=i;for(;b+3<d;b+=4)y-=n[u+b]*n[p+b]+n[u+b+1]*n[p+b+1]+n[u+b+2]*n[p+b+2]+n[u+b+3]*n[p+b+3];for(;b<d;b++)y-=n[u+b]*n[p+b];if(m===d){if(!(y>0)||!Number.isFinite(y))return!1;const x=Math.sqrt(y);n[u+m]=x,s[m]=1/x}else n[u+d]=y*s[d]}}if(f>=c)break;let r=0;for(let m=f;m<c;m++){const u=l[m];if(u>=f)continue;const d=m*c;let p=!1;const y=u>i?u:i;for(let b=y;b<f;b++)if(n[d+b]!==0){p=!0;break}p&&(g[r++]=m)}if(r===0)continue;for(let m=0;m<r;m++){const u=g[m],d=u*c,p=l[u],y=p>i?p:i;for(let b=y;b<f;b++){const x=b*c;let P=n[d+b],v=y;for(;v+3<b;v+=4)P-=n[d+v]*n[x+v]+n[d+v+1]*n[x+v+1]+n[d+v+2]*n[x+v+2]+n[d+v+3]*n[x+v+3];for(;v<b;v++)P-=n[d+v]*n[x+v];n[d+b]=P*s[b]}}let a=0;for(;a+3<r;a+=4){const m=g[a]*c,u=g[a+1]*c,d=g[a+2]*c,p=g[a+3]*c;let y=0;for(;y+3<a;y+=4){const b=g[y],x=g[y+1],P=g[y+2],v=g[y+3],A=b*c,_=x*c,h=P*c,L=v*c;let N=0,T=0,F=0,R=0,w=0,O=0,j=0,E=0,S=0,C=0,k=0,I=0,B=0,U=0,D=0,X=0;for(let Y=i;Y<f;Y++){const W=n[m+Y],M=n[u+Y],V=n[d+Y],Z=n[p+Y],K=n[A+Y],wn=n[_+Y],In=n[h+Y],nn=n[L+Y];N+=W*K,T+=W*wn,F+=W*In,R+=W*nn,w+=M*K,O+=M*wn,j+=M*In,E+=M*nn,S+=V*K,C+=V*wn,k+=V*In,I+=V*nn,B+=Z*K,U+=Z*wn,D+=Z*In,X+=Z*nn}n[m+b]-=N,n[m+x]-=T,n[m+P]-=F,n[m+v]-=R,n[u+b]-=w,n[u+x]-=O,n[u+P]-=j,n[u+v]-=E,n[d+b]-=S,n[d+x]-=C,n[d+P]-=k,n[d+v]-=I,n[p+b]-=B,n[p+x]-=U,n[p+P]-=D,n[p+v]-=X}for(;y<a;y++){const b=g[y],x=b*c;let P=0,v=0,A=0,_=0;for(let h=i;h<f;h++){const L=n[x+h];P+=n[m+h]*L,v+=n[u+h]*L,A+=n[d+h]*L,_+=n[p+h]*L}n[m+b]-=P,n[u+b]-=v,n[d+b]-=A,n[p+b]-=_}for(let b=0;b<4;b++){const x=g[a+b]*c;for(let P=0;P<=b;P++){const v=g[a+P],A=v*c;let _=0;for(let h=i;h<f;h++)_+=n[x+h]*n[A+h];n[x+v]-=_}}}for(;a<r;a++){const m=g[a]*c;for(let u=0;u<=a;u++){const d=g[u],p=d*c;let y=0;for(let b=i;b<f;b++)y+=n[m+b]*n[p+b];n[m+d]-=y}}}for(let i=0;i<c;i++){const f=i*c;let r=e[i],a=l[i];for(;a+3<i;a+=4)r-=n[f+a]*o[a]+n[f+a+1]*o[a+1]+n[f+a+2]*o[a+2]+n[f+a+3]*o[a+3];for(;a<i;a++)r-=n[f+a]*o[a];o[i]=r*s[i]}for(let i=c-1;i>=0;i--){const f=o[i]*s[i];if(!Number.isFinite(f))return!1;o[i]=f;const r=i*c;let m=l[i];for(;m+3<i;m+=4)o[m]-=n[r+m]*f,o[m+1]-=n[r+m+1]*f,o[m+2]-=n[r+m+2]*f,o[m+3]-=n[r+m+3]*f;for(;m<i;m++)o[m]-=n[r+m]*f}return!0}function pr(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}const ii=new Float64Array(9);function si(n){const e=ii;for(let u=0;u<8;u++){const d=n[0],p=n[1],y=n[2],b=n[3],x=n[4],P=n[5],v=n[6],A=n[7],_=n[8],h=x*_-P*A,L=-(b*_-P*v),N=b*A-x*v,T=d*h+p*L+y*N;if(Math.abs(T)<1e-18||!Number.isFinite(T))return!1;const F=1/T;e[0]=h*F,e[1]=L*F,e[2]=N*F,e[3]=-(p*_-y*A)*F,e[4]=(d*_-y*v)*F,e[5]=-(d*A-p*v)*F,e[6]=(p*P-y*x)*F,e[7]=-(d*P-y*b)*F,e[8]=(d*x-p*b)*F;for(let R=0;R<9;R++)n[R]=.5*(n[R]+e[R])}for(let u=0;u<9;u++)if(!Number.isFinite(n[u]))return!1;const o=n[0],c=n[1],t=n[2],s=n[3],l=n[4],g=n[5],i=n[6],f=n[7],r=n[8],a=o*(l*r-g*f)-c*(s*r-g*i)+t*(s*f-l*i);if(!Number.isFinite(a)||!(a>.99))return!1;let m=0;for(let u=0;u<3;u++)for(let d=0;d<3;d++){const p=n[u]*n[d]+n[3+u]*n[3+d]+n[6+u]*n[6+d],y=u===d?p-1:p;m+=y*y}return Number.isFinite(m)&&m<1e-12}function ci(n,e,o,c,t){const s=e*e,l=o&&o.length>=s?o:new Float64Array(s);l.set(n.subarray(0,s));const g=c&&c.length>=s?c:new Float64Array(s);g.fill(0,0,s);for(let a=0;a<e;a++)g[a*e+a]=1;for(let a=0;a<25;a++){let m=0,u=0;for(let d=0;d<e;d++){u+=l[d*e+d]*l[d*e+d];for(let p=d+1;p<e;p++){const y=l[d*e+p];m+=y*y}}if(m<=1e-24*(u+m)||m===0)break;for(let d=0;d<e-1;d++)for(let p=d+1;p<e;p++){const y=l[d*e+p];if(Math.abs(y)<=1e-24)continue;const b=l[d*e+d],x=l[p*e+p],P=(x-b)/(2*y),v=P===0?1:(P>0?1:-1)/(Math.abs(P)+Math.sqrt(P*P+1)),A=1/Math.sqrt(v*v+1),_=v*A;l[d*e+d]=b-v*y,l[p*e+p]=x+v*y,l[d*e+p]=0,l[p*e+d]=0;for(let h=0;h<e;h++){if(h===d||h===p)continue;const L=l[h*e+d],N=l[h*e+p],T=A*L-_*N,F=_*L+A*N;l[h*e+d]=T,l[d*e+h]=T,l[h*e+p]=F,l[p*e+h]=F}for(let h=0;h<e;h++){const L=g[h*e+d],N=g[h*e+p];g[h*e+d]=A*L-_*N,g[h*e+p]=_*L+A*N}}}let i=0,f=l[0];for(let a=1;a<e;a++){const m=l[a*e+a];m<f&&(f=m,i=a)}const r=t&&t.length>=e?t:new Float64Array(e);for(let a=0;a<e;a++)r[a]=g[a*e+i];return r}let jr=null,So=!1;async function ai(){if(jr)return!0;if(So)return!1;So=!0;try{const n=await import("./reconstruction-DCspT3Yv.js");return typeof n.default=="function"&&await n.default(),jr=n,!0}catch{return!1}}function Io(n,e,o,c,t,s,l,g=100){const i=n.imageCamera[e],f=n.cameraModel[i],r=Yr(f,s,!1,l),a=6+r.length,m=n.rotation.slice(e*9,e*9+9),u=n.translation.slice(e*3,e*3+3),d=n.cameraParams.slice(i*Rn,(i+1)*Rn),p=new Float64Array(9),y=new Float64Array(3),b=new Float64Array(Rn),x=new Float64Array(Rn),P=new Float64Array(2),v=new Float64Array(6),A=new Float64Array(2*Rn),_=new Float64Array(a),h=new Float64Array(a),L=new Float64Array(a*a),N=new Float64Array(a*a),T=new Float64Array(a),F=new Float64Array(a),R=new Float64Array(a),w=new Uint8Array(t),O=(S,C,k,I)=>{let B=0,U=0,D=0;I&&(L.fill(0),T.fill(0),w.fill(0));for(let X=0;X<t;X++){const Y=o[X*3],W=o[X*3+1],M=o[X*3+2],V=S[0]*Y+S[1]*W+S[2]*M,Z=S[3]*Y+S[4]*W+S[5]*M,K=S[6]*Y+S[7]*W+S[8]*M,wn=V+C[0],In=Z+C[1],nn=K+C[2];if(!I&&!w[X])continue;if(!(nn>Se)){if(!I)return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(I?_o(k,0,f,wn,In,nn,P,v,A):wt(k,0,f,wn,In,nn,P,0))){if(!I)return{cost:1/0,meanErr:1/0,valid:0};continue}I&&(w[X]=1);const Qn=P[0]-c[X*2],ee=P[1]-c[X*2+1],le=Qn*Qn+ee*ee;if(B+=Math.log1p(le),U+=Math.sqrt(le),D+=1,!I)continue;const Xn=1/Math.sqrt(1+le),pe=Qn*Xn,oe=ee*Xn,ue=v[0],ye=v[1],yn=v[2],G=v[3],bn=v[4],Un=v[5];_[0]=(-ye*K+yn*Z)*Xn,_[1]=(ue*K-yn*V)*Xn,_[2]=(-ue*Z+ye*V)*Xn,_[3]=ue*Xn,_[4]=ye*Xn,_[5]=yn*Xn,h[0]=(-bn*K+Un*Z)*Xn,h[1]=(G*K-Un*V)*Xn,h[2]=(-G*Z+bn*V)*Xn,h[3]=G*Xn,h[4]=bn*Xn,h[5]=Un*Xn;for(let ne=0;ne<r.length;ne++){const Zn=r[ne];_[6+ne]=A[Zn]*Xn,h[6+ne]=A[Rn+Zn]*Xn}for(let ne=0;ne<a;ne++){T[ne]+=_[ne]*pe+h[ne]*oe;for(let Zn=ne;Zn<a;Zn++){const he=_[ne]*_[Zn]+h[ne]*h[Zn];L[ne*a+Zn]+=he,ne!==Zn&&(L[Zn*a+ne]+=he)}}}return{cost:B,meanErr:D>0?U/D:1/0,valid:D}};let j=1e-4,E=O(m,u,d,!0);if(E.valid<4)return{ok:!1,meanErrPx:1/0};for(let S=0;S<g;S++){N.set(L);for(let k=0;k<a;k++){const I=Math.max(L[k*a+k],1e-12);N[k*a+k]+=j*I,F[k]=-T[k]}if(!Uo(N,F,R,a)){if(j*=10,j>1e8)break;continue}po(R[0],R[1],R[2],m,0,p,0),y[0]=u[0]+R[3],y[1]=u[1]+R[4],y[2]=u[2]+R[5],b.set(d);for(let k=0;k<r.length;k++)b[r[k]]+=R[6+k];const C=O(p,y,b,!1);if(C.valid>=4&&C.valid>=E.valid&&C.cost<E.cost){const k=E.cost-C.cost<=1e-10*Math.max(1e-12,E.cost);if(m.set(p),u.set(y),d.set(b),k||S+1>=g){E=C;break}E=O(m,u,d,!0),j=Math.max(j/10,1e-12)}else if(j*=10,j>1e8)break}for(let S=0;S<9;S++)if(!Number.isFinite(m[S]))return{ok:!1,meanErrPx:1/0};for(let S=0;S<3;S++)if(!Number.isFinite(u[S]))return{ok:!1,meanErrPx:1/0};for(let S=0;S<Rn;S++)if(!Number.isFinite(d[S]))return{ok:!1,meanErrPx:1/0};return x.set(d),n.rotation.set(m,e*9),n.translation.set(u,e*3),r.length>0&&(n.cameraParams.set(x,i*Rn),n.raysDirty=!0),{ok:!0,meanErrPx:E.meanErr}}function li(n,e,o,c,t,s,l=12,g=500,i=0){if(o<6)return null;const[f,r,a,m]=Bt(c,t,s),u=f>1e-9?1/f:1,d=r>1e-9?1/r:1,p=l*l,y=new Float64Array(2),b=new Uint8Array(o),x=(M,V)=>{let Z=0;for(let K=0;K<o;K++){const wn=n[K*3],In=n[K*3+1],nn=n[K*3+2],gn=M[0]*wn+M[1]*In+M[2]*nn+V[0],Qn=M[3]*wn+M[4]*In+M[5]*nn+V[1],ee=M[6]*wn+M[7]*In+M[8]*nn+V[2];if(!(ee>Se)){b[K]=0;continue}if(!wt(c,t,s,gn,Qn,ee,y,0)){b[K]=0;continue}const le=y[0]-e[K*2],Xn=y[1]-e[K*2+1];le*le+Xn*Xn<=p?(b[K]=1,Z+=1):b[K]=0}return Z},P=new Float64Array(2),v=[],A=new Int32Array(o).fill(-1),_=new Float64Array(o*2);for(let M=0;M<o;M++){const V=(e[M*2]-a)*u,Z=(e[M*2+1]-m)*d;if(Ro(c,t,s,V,Z,P,0)){const K=v.length;A[M]=K,v.push(M),_[K*2]=P[0],_[K*2+1]=P[1]}}const h=v.length;if(h<6)return null;if(jr?.solve_pnp){let M=0,V=0,Z=0;for(let nn=0;nn<h;nn++){const gn=v[nn]*3;M+=n[gn],V+=n[gn+1],Z+=n[gn+2]}M/=h,V/=h,Z/=h;const K=new Float32Array(h*3),wn=new Float32Array(h*2);for(let nn=0;nn<h;nn++){const gn=v[nn];K[nn*3]=n[gn*3]-M,K[nn*3+1]=n[gn*3+1]-V,K[nn*3+2]=n[gn*3+2]-Z,wn[nn*2]=f*_[nn*2]+a,wn[nn*2+1]=r*_[nn*2+1]+m}const In=jr.solve_pnp(K,wn,f,r,a,m,l,g,i>>>0);if(In&&In.length>=12+h){const nn=new Float64Array(9);for(let ee=0;ee<9;ee++)nn[ee]=In[ee];const gn=new Float64Array([In[9]-(nn[0]*M+nn[1]*V+nn[2]*Z),In[10]-(nn[3]*M+nn[4]*V+nn[5]*Z),In[11]-(nn[6]*M+nn[7]*V+nn[8]*Z)]),Qn=x(nn,gn);if(Qn>=6)return{R:nn,t:gn,inliers:b.slice(),inlierCount:Qn}}}const L=new Float64Array(144),N=new Float64Array(144),T=new Float64Array(144),F=new Float64Array(12),R=new Float64Array(12),w=new Float64Array(9),O=new Float64Array(9),j=new Float64Array(3),E=M=>{const V=M.length;if(V<6)return!1;let Z=0,K=0,wn=0;for(let G=0;G<V;G++){const bn=M[G]*3;Z+=n[bn],K+=n[bn+1],wn+=n[bn+2]}Z/=V,K/=V,wn/=V;let In=0;for(let G=0;G<V;G++){const bn=M[G]*3;In+=Math.hypot(n[bn]-Z,n[bn+1]-K,n[bn+2]-wn)}const nn=In>1e-12?Math.sqrt(3)*V/In:1;L.fill(0);for(let G=0;G<V;G++){const bn=M[G],Un=A[bn];if(Un<0)continue;const ne=(n[bn*3]-Z)*nn,Zn=(n[bn*3+1]-K)*nn,he=(n[bn*3+2]-wn)*nn,Ae=_[Un*2],Ie=_[Un*2+1];R[0]=ne,R[1]=Zn,R[2]=he,R[3]=1,R[4]=0,R[5]=0,R[6]=0,R[7]=0,R[8]=-Ae*ne,R[9]=-Ae*Zn,R[10]=-Ae*he,R[11]=-Ae;for(let fe=0;fe<12;fe++){const Ue=R[fe];for(let be=fe;be<12;be++)L[fe*12+be]+=Ue*R[be]}R[0]=0,R[1]=0,R[2]=0,R[3]=0,R[4]=ne,R[5]=Zn,R[6]=he,R[7]=1,R[8]=-Ie*ne,R[9]=-Ie*Zn,R[10]=-Ie*he,R[11]=-Ie;for(let fe=0;fe<12;fe++){const Ue=R[fe];for(let be=fe;be<12;be++)L[fe*12+be]+=Ue*R[be]}}for(let G=0;G<12;G++)for(let bn=G+1;bn<12;bn++)L[bn*12+G]=L[G*12+bn];const gn=ci(L,12,N,T,F);if(!gn)return!1;w[0]=gn[0],w[1]=gn[1],w[2]=gn[2],w[3]=gn[4],w[4]=gn[5],w[5]=gn[6],w[6]=gn[8],w[7]=gn[9],w[8]=gn[10];let Qn=gn[3],ee=gn[7],le=gn[11];if(le<0){for(let G=0;G<9;G++)w[G]=-w[G];Qn=-Qn,ee=-ee,le=-le}const Xn=Math.hypot(w[0],w[1],w[2],w[3],w[4],w[5],w[6],w[7],w[8])/Math.sqrt(3);if(!(Xn>1e-12)||!Number.isFinite(Xn))return!1;for(let G=0;G<9;G++)O[G]=w[G]/Xn;let pe=Qn/Xn,oe=ee/Xn,ue=le/Xn;if(O[0]*(O[4]*O[8]-O[5]*O[7])-O[1]*(O[3]*O[8]-O[5]*O[6])+O[2]*(O[3]*O[7]-O[4]*O[6])<0){for(let G=0;G<9;G++)O[G]=-O[G];pe=-pe,oe=-oe,ue=-ue}if(!si(O))return!1;j[0]=pe/nn-(O[0]*Z+O[1]*K+O[2]*wn),j[1]=oe/nn-(O[3]*Z+O[4]*K+O[5]*wn),j[2]=ue/nn-(O[6]*Z+O[7]*K+O[8]*wn);let yn=0;for(let G=0;G<V;G++){const bn=M[G]*3;O[6]*n[bn]+O[7]*n[bn+1]+O[8]*n[bn+2]+j[2]>Se&&(yn+=1)}return!(yn<V*.5)},S=new Float64Array(9),C=new Float64Array(3);let k=!1;const I=new Uint8Array(o);let B=0,U=(i^2654435769)>>>0||12345;const D=M=>(U^=U<<13,U^=U>>>17,U^=U<<5,(U>>>0)%M),X=Math.max(0,g),Y=[];if(E(v)){const M=x(O,j);M>B&&(B=M,k=!0,S.set(O),C.set(j),I.set(b))}for(let M=0;M<X&&B<o*.9;M++){for(Y.length=0;Y.length<6;){const Z=v[D(h)];Y.includes(Z)||Y.push(Z)}if(!E(Y))continue;const V=x(O,j);V>B&&(B=V,k=!0,S.set(O),C.set(j),I.set(b))}if(!k||B<6)return null;const W=[];for(let M=0;M<o;M++)I[M]&&A[M]>=0&&W.push(M);if(E(W)){const M=x(O,j);M>=B&&(B=M,S.set(O),C.set(j),I.set(b))}return{R:S,t:C,inliers:I,inlierCount:B}}const fi=15,ui=256,mi=10,di=3,hr=new Float64Array(3),Ar=new Float64Array(3),ft=new Float64Array(3),vt=new Float64Array(9);let Cr=new Uint8Array(32),Br=new Float64Array(96),ho=new Float64Array(96),$t=new Int32Array(32),Er=new Int32Array(32),gr=new Float64Array(32),no=0;function gi(n,e,o,c,t){const s=o*9,l=o*3,g=e[l],i=e[l+1],f=e[l+2];c[t]=-(n[s]*g+n[s+3]*i+n[s+6]*f),c[t+1]=-(n[s+1]*g+n[s+4]*i+n[s+7]*f),c[t+2]=-(n[s+2]*g+n[s+5]*i+n[s+8]*f)}function Mr(n,e,o,c,t,s,l,g,i,f,r){if(r<=0)return!0;if(r>Math.PI*.5)return!1;const a=l-n,m=g-e,u=i-o,d=l-c,p=g-t,y=i-s,b=a*a+m*m+u*u,x=d*d+p*p+y*y;if(!(b>1e-36)||!(x>1e-36))return!1;const P=a*d+m*p+u*y;return P*P<=f*b*x}function Do(n,e,o,c,t,s,l,g,i,f,r,a){const m=o*9,u=l*9,d=n[m]*c+n[m+3]*t+n[m+6]*s,p=n[m+1]*c+n[m+4]*t+n[m+7]*s,y=n[m+2]*c+n[m+5]*t+n[m+8]*s,b=n[u]*g+n[u+3]*i+n[u+6]*f,x=n[u+1]*g+n[u+4]*i+n[u+7]*f,P=n[u+2]*g+n[u+5]*i+n[u+8]*f,v=o*3,A=l*3,_=e[v],h=e[v+1],L=e[v+2],N=e[A],T=e[A+1],F=e[A+2],R=_-N,w=h-T,O=L-F,j=d*d+p*p+y*y,E=d*b+p*x+y*P,S=b*b+x*x+P*P,C=j*S-E*E;if(!(C>1e-12)||!Number.isFinite(C))return!1;const k=d*R+p*w+y*O,I=b*R+x*w+P*O,B=1/C,U=(E*I-S*k)*B,D=(j*I-E*k)*B;if(!(U>Se&&D>Se)||!Number.isFinite(U)||!Number.isFinite(D))return!1;const X=.5*(_+U*d+N+D*b),Y=.5*(h+U*p+T+D*x),W=.5*(L+U*y+F+D*P);return!Number.isFinite(X)||!Number.isFinite(Y)||!Number.isFinite(W)?!1:(r[a]=X,r[a+1]=Y,r[a+2]=W,!0)}function pi(n,e,o,c,t,s,l,g,i){const f=l*3;if(Br.length<f){let w=Br.length;for(;w<f;)w*=2;Br=new Float64Array(w),ho=new Float64Array(w)}const r=Br,a=ho;let m=0,u=0,d=0,p=0;for(let w=0;w<l;w++){if(!s[w])continue;const O=t[w],j=O*3,E=e[j],S=e[j+1],C=e[j+2];if(E*E+S*S+C*C<=1e-12)continue;const k=o[O],I=k*9;let B=n[I]*E+n[I+3]*S+n[I+6]*C,U=n[I+1]*E+n[I+4]*S+n[I+7]*C,D=n[I+2]*E+n[I+5]*S+n[I+8]*C;const X=Math.hypot(B,U,D);if(!(X>1e-12)||!Number.isFinite(X))continue;const Y=1/X;B*=Y,U*=Y,D*=Y;const W=k*3,M=c[W],V=c[W+1],Z=c[W+2],K=m*3;r[K]=M,r[K+1]=V,r[K+2]=Z,a[K]=B,a[K+1]=U,a[K+2]=D,u+=M,d+=V,p+=Z,m+=1}if(m<2)return!1;const y=1/m;u*=y,d*=y,p*=y;let b=0,x=0,P=0,v=0,A=0,_=0,h=0,L=0,N=0;for(let w=0;w<m;w++){const O=w*3,j=a[O],E=a[O+1],S=a[O+2];b+=1-j*j,x-=j*E,P-=j*S,v+=1-E*E,A-=E*S,_+=1-S*S;const C=r[O]-u,k=r[O+1]-d,I=r[O+2]-p,B=j*C+E*k+S*I;h+=C-j*B,L+=k-E*B,N+=I-S*B}if(!To(b,x,P,v,A,_,vt,0))return!1;const T=u+(vt[0]*h+vt[1]*L+vt[2]*N),F=d+(vt[3]*h+vt[4]*L+vt[5]*N),R=p+(vt[6]*h+vt[7]*L+vt[8]*N);return!Number.isFinite(T)||!Number.isFinite(F)||!Number.isFinite(R)?!1:(g[i]=T,g[i+1]=F,g[i+2]=R,!0)}function eo(n,e,o,c,t,s){const l=o*9,g=o*3;return n[l+6]*c+n[l+7]*t+n[l+8]*s+e[g+2]>Se}function yi(n,e,o,c,t,s,l,g,i){const f=o*9,r=o*3,a=n[f]*l+n[f+1]*g+n[f+2]*i+e[r],m=n[f+3]*l+n[f+4]*g+n[f+5]*i+e[r+1],u=n[f+6]*l+n[f+7]*g+n[f+8]*i+e[r+2];if(!(u>Se))return Math.PI;const d=Math.hypot(a,m,u);if(!(d>1e-18))return Math.PI;const p=(c*a+t*m+s*u)/d,y=p>1?1:p<-1?-1:p;return Math.acos(y)}function bi(n,e,o,c,t,s,l,g,i,f,r=0){if(l<2)return{ok:!1,x:0,y:0,z:0,inlierCount:0};const a=g>0&&g<Math.PI*.5,m=a?Math.cos(g):0,u=m*m,d=a?1-u:g*g,p=g*g,y=l*(a?d:p)+1,b=i>0&&i<=Math.PI*.5?Math.cos(i):1,x=b*b;let P=!1,v=-1,A=0;const _=(T,F,R,w)=>{let O=0,j=0;w&&w.fill(0,0,l);const E=t.length/3;if($t.length<E){let C=$t.length;for(;C<E;)C*=2;$t=new Int32Array(C),Er=new Int32Array(C),gr=new Float64Array(C),no=0}let S=no+1;S===2147483647&&($t.fill(0),S=1),no=S;for(let C=0;C<l;C++){const k=s[C],I=c[k],B=k*3,U=o[B],D=o[B+1],X=o[B+2];if(U*U+D*D+X*X<=1e-12)continue;let Y=-1;if(a){const W=I*9,M=I*3,V=n[W]*T+n[W+1]*F+n[W+2]*R+e[M],Z=n[W+3]*T+n[W+4]*F+n[W+5]*R+e[M+1],K=n[W+6]*T+n[W+7]*F+n[W+8]*R+e[M+2];if(K>Se){const wn=V*V+Z*Z+K*K,In=U*V+D*Z+X*K,nn=In*In;if(wn>1e-36&&In>0&&nn>=u*wn){const gn=1-nn/wn;Y=gn>0?gn:0}}}else{const W=yi(n,e,I,U,D,X,T,F,R),M=W*W;M<=p&&(Y=M)}if(!(Y<0)){if($t[I]!==S)$t[I]=S,Er[I]=C,gr[I]=Y,O+=1,j+=Y,w&&(w[C]=1);else if(Y<gr[I]){const W=Er[I];j+=Y-gr[I],Er[I]=C,gr[I]=Y,w&&(w[W]=0,w[C]=1)}}}return O-j/y},h=(T,F,R,w)=>{for(let O=0;O<l;O++){if(!w[O])continue;const j=c[s[O]]*3,E=t[j],S=t[j+1],C=t[j+2];for(let k=O+1;k<l;k++){if(!w[k])continue;const I=c[s[k]]*3;if(Mr(E,S,C,t[I],t[I+1],t[I+2],T,F,R,x,i))return!0}}return!1},L=(T,F)=>{const R=s[T],w=s[F],O=c[R],j=c[w];if(O===j)return;const E=R*3,S=w*3,C=o[E],k=o[E+1],I=o[E+2],B=o[S],U=o[S+1],D=o[S+2];if(C*C+k*k+I*I<=1e-12||B*B+U*U+D*D<=1e-12||!Do(n,t,O,C,k,I,j,B,U,D,hr,0))return;const X=hr[0],Y=hr[1],W=hr[2];if(!eo(n,e,O,X,Y,W)||!eo(n,e,j,X,Y,W))return;const M=O*3,V=j*3;if(!Mr(t[M],t[M+1],t[M+2],t[V],t[V+1],t[V+2],X,Y,W,x,i))return;const Z=_(X,Y,W,null);Z>v&&(v=Z,ft[0]=X,ft[1]=Y,ft[2]=W,P=!0)};if(l<=fi)for(let T=1;T<l;T++)for(let F=0;F<T;F++)L(F,T);else{let T=r+l*131>>>0||2654435769;const F=l-1;for(let R=0;R<ui;R++){T^=T<<13,T^=T>>>17,T^=T<<5;const w=(T>>>0)%l;T^=T<<13,T^=T>>>17,T^=T<<5;let O=(T>>>0)%F;O>=w&&(O+=1),L(w,O)}}if(!P)return f.fill(0,0,l),{ok:!1,x:0,y:0,z:0,inlierCount:0};v=_(ft[0],ft[1],ft[2],f),A=0;for(let T=0;T<l;T++)A+=f[T];Cr.length<l&&(Cr=new Uint8Array(Math.max(l,Cr.length*2)));const N=Cr;for(let T=0;T<mi&&A>2&&pi(n,o,c,t,s,f,l,Ar,0);T++){const F=Ar[0],R=Ar[1],w=Ar[2];let O=!0;for(let S=0;S<l;S++)if(f[S]&&!eo(n,e,c[s[S]],F,R,w)){O=!1;break}if(!O)break;const j=_(F,R,w,N);if(j<=v+1e-12||!h(F,R,w,N))break;v=j,ft[0]=F,ft[1]=R,ft[2]=w;let E=0;for(let S=0;S<l;S++){const C=N[S];f[S]=C,E+=C}A=E}return A<2?(f.fill(0,0,l),{ok:!1,x:0,y:0,z:0,inlierCount:0}):{ok:!0,x:ft[0],y:ft[1],z:ft[2],inlierCount:A}}const vi=5*Math.PI/180,xi=.2,Pi=5,wi=64;function Si(n,e){if(e<=n.alive.length)return;let o=Math.max(64,n.alive.length);for(;o<e;)o*=2;const c=new Float64Array(o*3);c.set(n.xyz.subarray(0,n.pointCount*3)),n.xyz=c;const t=new Uint8Array(o*3);t.set(n.rgb.subarray(0,n.pointCount*3)),n.rgb=t;const s=new Uint8Array(o);s.set(n.hasColor.subarray(0,n.pointCount)),n.hasColor=s;const l=new Uint8Array(o);l.set(n.alive.subarray(0,n.pointCount)),n.alive=l}function zo(n,e,o,c,t=200,s=200,l=200,g=0){const i=n.pointCount;return Si(n,i+1),n.xyz[i*3]=e,n.xyz[i*3+1]=o,n.xyz[i*3+2]=c,n.rgb[i*3]=t,n.rgb[i*3+1]=s,n.rgb[i*3+2]=l,n.hasColor[i]=g,n.alive[i]=1,n.pointCount=i+1,i}function Ye(n){let e=0;for(let c=0;c<n.pointCount;c++)n.alive[c]&&(e+=1);let o=0;for(let c=0;c<n.numKeypoints;c++){const t=n.pointOf[c];t>=0&&n.alive[t]&&(o+=1)}return{numPoints:e,numObservations:o}}function ot(n){const{pointCount:e,alive:o,numKeypoints:c,pointOf:t}=n,s=new Int32Array(e);let l=0;for(let m=0;m<e;m++)o[m]&&(l+=1);for(let m=0;m<c;m++){const u=t[m];u>=0&&o[u]&&(s[u]+=1)}const g=new Int32Array(e+1);for(let m=0;m<e;m++)g[m+1]=g[m]+s[m];const i=g[e],f=new Int32Array(i),r=new Int32Array(i),a=new Int32Array(g.subarray(0,e));for(let m=0;m<c;m++){const u=t[m];if(u>=0&&o[u]){const d=a[u]++;f[d]=m,r[d]=u}}return{numLivePoints:l,obsKp:f,obsPt:r,ptPtr:g}}function yo(n){const e=new Float64Array(n.numImages*3);for(let o=0;o<n.numImages;o++)n.registered[o]&&gi(n.rotation,n.translation,o,e,o*3);return e}function _r(n,e){const o=e*3,c=n[o],t=n[o+1],s=n[o+2];return c*c+t*t+s*s>1e-12}function bo(n){const{pointCount:e,alive:o,numKeypoints:c,pointOf:t,imageOf:s}=n,l=new Int32Array(e);for(let d=0;d<c;d++){const p=t[d];p>=0&&o[p]&&(l[p]+=1)}const g=new Int32Array(e+1);for(let d=0;d<e;d++)g[d+1]=g[d]+l[d];const i=new Int32Array(g[e]),f=new Int32Array(g.subarray(0,e));for(let d=0;d<c;d++){const p=t[d];p>=0&&o[p]&&(i[f[p]++]=s[d])}let r=new Int32Array(Math.max(64,e,o.length));r.fill(-1);let a=new Int32Array(256),m=new Int32Array(256),u=0;return{has(d,p){if(d<e){const y=g[d],b=g[d+1];for(let x=y;x<b;x++)if(i[x]===p)return!0}if(d<r.length){let y=r[d];for(;y!==-1;){if(m[y]===p)return!0;y=a[y]}}return!1},add(d,p){if(d>=r.length){const b=Math.max(d+1,r.length*2),x=new Int32Array(b);x.fill(-1),x.set(r),r=x}if(u>=m.length){const b=m.length*2,x=new Int32Array(b);x.set(a),a=x;const P=new Int32Array(b);P.set(m),m=P}const y=u++;m[y]=p,a[y]=r[d],r[d]=y}}}function Ii(n,e){let o=new Uint8Array(Math.max(64,n.pointCount,n.alive.length));const{imageOffset:c,pointOf:t,alive:s}=n,l=c[e],g=c[e+1];for(let i=l;i<g;i++){const f=t[i];if(f>=0&&s[f]){if(f>=o.length){const r=new Uint8Array(Math.max(f+1,o.length*2));r.set(o),o=r}o[f]=1}}return{has(i,f){return f===e&&i<o.length&&o[i]===1},add(i,f){if(f===e){if(i>=o.length){const r=new Uint8Array(Math.max(i+1,o.length*2));r.set(o),o=r}o[i]=1}}}}function Ao(n,e,o,c,t,s,l){c!==void 0&&(t[c]=1);const{corrPtr:g,corrTarget:i,imageOf:f,registered:r,pointOf:a,rays:m}=n;for(let u=0;u<o;u++){const d=e[u];if(t[d])continue;const p=g[d],y=g[d+1];let b=!1;for(let x=p;x<y;x++){const P=i[x];if(s[P]!==l&&r[f[P]]&&!(a[P]>=0)&&_r(m,P)){b=!0;break}}b||(t[d]=1)}}function hi(n,e,o,c,t,s,l,g,i,f,r=0){let a=0,m=o,u=c;const d=new Uint8Array(Math.max(2,c));let p=0;for(;u>=2;){const y=bi(n.rotation,n.translation,n.rays,n.imageOf,e,m,u,n.maxAngleErrorRad,n.minTriangulationAngleRad,d,t+p*97);if(!y.ok){if(g&&p===0)if(f&&r>0)Ao(n,m,u,l,g,f,r);else{for(let h=0;h<u;h++)g[m[h]]=1;l!==void 0&&(g[l]=1)}break}let b=s.curStamp+1;b===2147483647&&(s.stamp.fill(0),b=1),s.curStamp=b;let x=0;for(let h=0;h<u;h++){if(!d[h])continue;const L=m[h],N=n.imageOf[L];if(s.stamp[N]!==b)s.stamp[N]=b,s.slot[N]=h,s.err[N]=-1,x+=1;else{const T=s.slot[N];let F=s.err[N];F<0&&(F=nr(n,m[T],y.x,y.y,y.z),s.err[N]=F);const R=nr(n,L,y.x,y.y,y.z);R<F?(d[T]=0,s.slot[N]=h,s.err[N]=R):d[h]=0}}if(x<2){if(g&&p===0)if(f&&r>0)Ao(n,m,u,l,g,f,r);else{for(let h=0;h<u;h++)g[m[h]]=1;l!==void 0&&(g[l]=1)}break}const P=zo(n,y.x,y.y,y.z);let v=0;for(let h=0;h<u;h++)if(d[h]){const L=m[h];n.pointOf[L]=P,i&&i.add(P,n.imageOf[L]),a+=1}else v+=1;if(v<di)break;const A=new Int32Array(v);let _=0;for(let h=0;h<u;h++)d[h]||(A[_++]=m[h]);m=A,u=v,p+=1}return a}function vo(n,e){No(n);const o=yo(n),{registered:c,corrPtr:t,corrTarget:s,imageOf:l,pointOf:g,imageOffset:i,numImages:f,rays:r}=n;let a=-1;if(e){let P=0;for(let v=0;v<f;v++)if(e[v]&&(P+=1,a=v,P>1)){a=-1;break}if(P===0)return 0}const m=a>=0?Ii(n,a):bo(n),u={stamp:new Int32Array(f),slot:new Int32Array(f),err:new Float64Array(f),curStamp:0};let d=0,p=new Int32Array(32);const y=new Uint8Array(n.numKeypoints),b=new Int32Array(n.numKeypoints);let x=0;for(let P=0;P<f;P++){if(!c[P]||e&&!e[P])continue;const v=i[P],A=i[P+1];for(let _=v;_<A;_++){const h=t[_],L=t[_+1];if(h===L||!_r(r,_))continue;if(g[_]<0){let R=-1,w=n.maxAngleErrorRad;for(let O=h;O<L;O++){const j=s[O],E=l[j];if(!c[E])continue;const S=g[j];if(S<0||!n.alive[S]||m.has(S,P))continue;const C=S*3,k=nr(n,_,n.xyz[C],n.xyz[C+1],n.xyz[C+2]);k<=w&&(w=k,R=S)}R>=0&&(g[_]=R,m.add(R,P),d+=1)}if(y[_])continue;x+=1,x===2147483647&&(b.fill(0),x=1);let N=0;const T=g[_]<0,F=L-h+(T?1:0);p.length<F&&(p=new Int32Array(Math.max(F,p.length*2))),T&&(p[N++]=_,b[_]=x);for(let R=h;R<L;R++){const w=s[R],O=l[w];c[O]&&(g[w]>=0||_r(r,w)&&b[w]!==x&&(b[w]=x,p[N++]=w))}N>=2&&(d+=hi(n,o,p,N,_,u,_,y,m,b,x))}}return d}function Go(n){No(n);const e=yo(n),{pairImages:o,matchPtr:c,matchKpA:t,matchKpB:s,registered:l,pointOf:g,alive:i,imageOf:f,rays:r,rotation:a,translation:m,maxAngleErrorRad:u,minTriangulationAngleRad:d}=n,p=bo(n),y=o.length>>>1,b=new Float64Array(3),x=u>0&&u<Math.PI*.5,P=x?Math.cos(u):0,v=P*P,A=d>0&&d<=Math.PI*.5?Math.cos(d):1,_=A*A;let h=0;for(let L=0;L<y;L++){const N=o[L*2],T=o[L*2+1];if(!l[N]||!l[T])continue;const F=c[L],R=c[L+1],w=R-F;if(w===0)continue;let O=0;for(let Y=F;Y<R;Y++){const W=g[t[Y]];W>=0&&i[W]&&W===g[s[Y]]&&(O+=1)}if(O>=xi*w)continue;const j=N*9,E=N*3,S=T*9,C=T*3,k=e[E],I=e[E+1],B=e[E+2],U=e[C],D=e[C+1],X=e[C+2];for(let Y=F;Y<R;Y++){const W=t[Y],M=s[Y],V=g[W]>=0&&i[g[W]]?g[W]:-1,Z=g[M]>=0&&i[g[M]]?g[M]:-1;if(!(V>=0&&Z>=0))if(V>=0||Z>=0){const K=V>=0?V:Z,wn=V>=0?M:W;if(!_r(r,wn))continue;const In=f[wn];if(p.has(K,In))continue;const nn=K*3;nr(n,wn,n.xyz[nn],n.xyz[nn+1],n.xyz[nn+2])<=vi&&(g[wn]=K,p.add(K,In),h+=1)}else{const K=f[W],wn=f[M];if(K===wn)continue;const In=r[W*3],nn=r[W*3+1],gn=r[W*3+2],Qn=r[M*3],ee=r[M*3+1],le=r[M*3+2];if(In*In+nn*nn+gn*gn<=1e-12||Qn*Qn+ee*ee+le*le<=1e-12||!Do(a,e,K,In,nn,gn,wn,Qn,ee,le,b,0))continue;const Xn=b[0],pe=b[1],oe=b[2],ue=K===N&&wn===T,ye=ue?j:K*9,yn=ue?E:K*3,G=ue?S:wn*9,bn=ue?C:wn*3,Un=a[ye+6]*Xn+a[ye+7]*pe+a[ye+8]*oe+m[yn+2],ne=a[G+6]*Xn+a[G+7]*pe+a[G+8]*oe+m[bn+2];if(!(Un>Se&&ne>Se)||!Mr(ue?k:e[yn],ue?I:e[yn+1],ue?B:e[yn+2],ue?U:e[bn],ue?D:e[bn+1],ue?X:e[bn+2],Xn,pe,oe,_,d))continue;if(x){const he=a[ye]*Xn+a[ye+1]*pe+a[ye+2]*oe+m[yn],Ae=a[ye+3]*Xn+a[ye+4]*pe+a[ye+5]*oe+m[yn+1],Ie=he*he+Ae*Ae+Un*Un,fe=In*he+nn*Ae+gn*Un;if(!(Ie>1e-36&&fe>0&&fe*fe>=v*Ie))continue;const Ue=a[G]*Xn+a[G+1]*pe+a[G+2]*oe+m[bn],be=a[G+3]*Xn+a[G+4]*pe+a[G+5]*oe+m[bn+1],Qe=Ue*Ue+be*be+ne*ne,Xe=Qn*Ue+ee*be+le*ne;if(!(Qe>1e-36&&Xe>0&&Xe*Xe>=v*Qe))continue}else if(nr(n,W,Xn,pe,oe)>u||nr(n,M,Xn,pe,oe)>u)continue;const Zn=zo(n,Xn,pe,oe);g[W]=Zn,g[M]=Zn,p.add(Zn,K),p.add(Zn,wn),h+=2}}}return h}function Rr(n){const{corrPtr:e,corrTarget:o,imageOf:c,registered:t,pointOf:s,alive:l,xyz:g,numKeypoints:i,numImages:f}=n,r=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,a=bo(n);let m=[],u=[];for(let P=0;P<i;P++){const v=s[P];v>=0&&l[v]&&t[c[P]]&&(m.push(P),u.push(v))}const d=new Int32Array(i),p=new Int32Array(i),y=new Float64Array(i),b=[];let x=0;for(let P=0;P<Pi&&m.length>0;P++){const v=P+1;b.length=0;for(let L=0;L<m.length;L++){const N=m[L],T=u[L],F=T*3,R=g[F],w=g[F+1],O=g[F+2],j=e[N],E=e[N+1];for(let S=j;S<E;S++){const C=o[S];if(s[C]>=0)continue;const k=c[C];if(!t[k]||a.has(T,k))continue;const I=vr(n,C,R,w,O);I>r||(d[C]!==v?(d[C]=v,p[C]=T,y[C]=I,b.push(C)):I<y[C]&&(y[C]=I,p[C]=T))}}if(b.length===0)break;const A=new Map;for(let L=0;L<b.length;L++){const N=b[L],T=p[N],F=c[N];if(a.has(T,F))continue;const R=T*f+F,w=A.get(R);(w===void 0||y[N]<y[w])&&A.set(R,N)}const _=[],h=[];for(const L of A.values()){const N=p[L];s[L]=N,a.add(N,c[L]),_.push(L),h.push(N)}if(_.length===0)break;x+=_.length,m=_,u=h}return x}function Lr(n,e){const{corrPtr:o,corrTarget:c,pointOf:t,alive:s,xyz:l,imageOf:g}=n,i=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,f=e??ot(n);if(f.numLivePoints<2)return 0;const{obsKp:r,ptPtr:a}=f,m=n.pointCount+1,u=new Set,d=new Uint8Array(n.pointCount),p=new Int32Array(n.numImages);let y=0;const b=new Map;let x=0;const P=_=>{const h=b.get(_);if(h!==void 0)return h;const L=a[_],N=a[_+1];if(!e)return r.subarray(L,N);let T=0;for(let w=L;w<N;w++)t[r[w]]!==_&&(T+=1);if(T===0)return r.subarray(L,N);const F=new Int32Array(N-L-T);let R=0;for(let w=L;w<N;w++){const O=r[w];t[O]===_&&(F[R++]=O)}return b.set(_,F),F};let v=null,A=f.numLivePoints;for(let _=0;_<wi&&A>=2;_++){const h=_+1,L=[],N=F=>{if(F<0||!s[F]||d[F]===h)return;const R=P(F),w=R.length;if(w!==0)for(let O=0;O<w;O++){const j=R[O],E=o[j],S=o[j+1];for(let C=E;C<S;C++){const k=c[C],I=t[k];if(I<0||I===F||!s[I]||d[I]===h)continue;const B=F<I?F:I,U=F<I?I:F,D=B*m+U;if(u.has(D))continue;u.add(D);const X=B===F?R:P(B),Y=U===F?R:P(U),W=X.length,M=Y.length;if(W===0||M===0)continue;y+=1,y===2147483647&&(p.fill(0),y=1);let V=!1;for(let gn=0;gn<W;gn++){const Qn=g[X[gn]];if(p[Qn]===y){V=!0;break}p[Qn]=y}if(!V)for(let gn=0;gn<M;gn++){const Qn=g[Y[gn]];if(p[Qn]===y){V=!0;break}p[Qn]=y}if(V)continue;const Z=1/(W+M),K=(W*l[B*3]+M*l[U*3])*Z,wn=(W*l[B*3+1]+M*l[U*3+1])*Z,In=(W*l[B*3+2]+M*l[U*3+2])*Z;let nn=!0;for(let gn=0;gn<W;gn++)if(vr(n,X[gn],K,wn,In)>i){nn=!1;break}if(nn){for(let gn=0;gn<M;gn++)if(vr(n,Y[gn],K,wn,In)>i){nn=!1;break}}if(nn){d[B]=h,d[U]=h,L.push({a:B,b:U,mx:K,my:wn,mz:In,lenSum:W+M});return}}}};if(v===null)for(let F=0;F<n.pointCount;F++)N(F);else for(let F=0;F<v.length;F++)N(v[F]);if(L.length===0)break;const T=new Array(L.length);for(let F=0;F<L.length;F++){const{a:R,b:w,mx:O,my:j,mz:E,lenSum:S}=L[F],C=P(R),k=P(w),I=new Int32Array(C.length+k.length);I.set(C,0),I.set(k,C.length),b.set(R,I),b.delete(w),n.xyz[R*3]=O,n.xyz[R*3+1]=j,n.xyz[R*3+2]=E,!n.hasColor[R]&&n.hasColor[w]&&(n.rgb[R*3]=n.rgb[w*3],n.rgb[R*3+1]=n.rgb[w*3+1],n.rgb[R*3+2]=n.rgb[w*3+2],n.hasColor[R]=1);for(let B=0;B<k.length;B++)n.pointOf[k[B]]=R;n.alive[w]=0,A-=1,x+=S,T[F]=R}v=T}return x}function er(n,e){const o=e??ot(n),{obsKp:c,ptPtr:t}=o,{rotation:s,translation:l,imageOf:g,xyz:i,pointOf:f,alive:r}=n;let a=0;for(let m=0;m<n.pointCount;m++){if(!r[m])continue;const u=t[m],d=t[m+1],p=d-u;if(p<2){for(let v=u;v<d;v++)f[c[v]]=-1;r[m]=0,a+=p;continue}const y=i[m*3],b=i[m*3+1],x=i[m*3+2];let P=0;for(let v=u;v<d;v++){const A=c[v],_=g[A],h=_*9,L=_*3;s[h+6]*y+s[h+7]*b+s[h+8]*x+l[L+2]>Se||(P+=1)}if(P!==0)if(p-P<2){for(let v=u;v<d;v++)f[c[v]]=-1;r[m]=0,a+=p}else for(let v=u;v<d;v++){const A=c[v],_=g[A],h=_*9,L=_*3;s[h+6]*y+s[h+7]*b+s[h+8]*x+l[L+2]>Se||(f[A]=-1,a+=1)}}return a}function tr(n,e,o,c){const t=n.maxReprojectionErrorPx,s=n.minTriangulationAngleRad,l=t*t,g=s>0&&s<=Math.PI*.5?Math.cos(s):1,i=g*g,f=c??ot(n),{obsKp:r,ptPtr:a}=f,{xyz:m,pointOf:u,alive:d,imageOf:p}=n,y=yo(n),b=new Int32Array(n.numImages),x=new Int32Array(n.numImages),P=new Float64Array(n.numImages);let v=0,A=new Int32Array(32),_=0;for(let h=0;h<n.pointCount;h++){if(!d[h])continue;const L=a[h],N=a[h+1],T=N-L;if(!c&&T<2){for(let S=L;S<N;S++)u[r[S]]=-1;d[h]=0,_+=T;continue}const F=m[h*3],R=m[h*3+1],w=m[h*3+2];if(!Number.isFinite(F)||!Number.isFinite(R)||!Number.isFinite(w)){let S=0;for(let C=L;C<N;C++){const k=r[C];(!c||u[k]===h)&&(u[k]=-1,S+=1)}d[h]=0,_+=S;continue}A.length<T&&(A=new Int32Array(Math.max(T,A.length*2))),v+=1,v===2147483647&&(b.fill(0),v=1);let O=0,j=0;for(let S=L;S<N;S++){const C=r[S];if(c&&u[C]!==h)continue;O+=1;const k=vr(n,C,F,R,w);if(k<=l){const I=p[C];b[I]!==v?(b[I]=v,x[I]=j,P[I]=k,A[j++]=C):k<P[I]?(u[A[x[I]]]=-1,A[x[I]]=C,P[I]=k):u[C]=-1}else u[C]=-1}if(j<2){for(let S=0;S<j;S++)u[A[S]]=-1;d[h]=0,_+=O;continue}_+=O-j;let E=!1;for(let S=0;S<j&&!E;S++){const C=p[A[S]]*3,k=y[C],I=y[C+1],B=y[C+2];for(let U=S+1;U<j;U++){const D=p[A[U]]*3;if(Mr(k,I,B,y[D],y[D+1],y[D+2],F,R,w,i,s)){E=!0;break}}}if(!E){for(let S=0;S<j;S++)u[A[S]]=-1;d[h]=0,_+=j}}return _}function Nt(n){const{numKeypoints:e,pointOf:o,alive:c,xyz:t}=n;let s=0,l=0;for(let g=0;g<e;g++){const i=o[g];if(i<0||!c[i])continue;const f=vr(n,g,t[i*3],t[i*3+1],t[i*3+2]);Number.isFinite(f)&&(s+=Math.sqrt(f),l+=1)}return l>0?s/l:0}const Ai=900,Ci=2e6;function Bi(n,e,o){const{obsKp:c,ptPtr:t}=o.existingCsr??ot(n),s=o.existingCsr!==void 0,l=o.maxObsPerPoint!==void 0&&o.maxObsPerPoint>=4?Math.floor(o.maxObsPerPoint):0;let g=null;if(l>0){g=new Uint32Array(n.numImages);for(let E=0;E<n.pointCount;E++){if(!n.alive[E])continue;const S=t[E],C=t[E+1];for(let k=S;k<C;k++){const I=c[k];if(s&&n.pointOf[I]!==E)continue;const B=n.imageOf[I];n.registered[B]&&(o.includeImages&&!o.includeImages[B]||(g[B]+=1))}}}const i=[],f=[],r=[],a=[0],m=[];let u=new Uint8Array(0);for(let E=0;E<n.pointCount;E++){if(!n.alive[E])continue;const S=t[E],C=t[E+1];m.length=0;let k=!0,I=-1;for(let U=S;U<C;U++){const D=c[U];if(s&&n.pointOf[D]!==E)continue;const X=n.imageOf[D];n.registered[X]&&(o.includeImages&&!o.includeImages[X]||(X<I&&(k=!1),I=X,m.push(D)))}if(m.length<2)continue;k||m.sort((U,D)=>n.imageOf[U]-n.imageOf[D]);const B=i.length;if(i.push(E),l>0&&g&&m.length>l){const U=m.length;u.length<U?u=new Uint8Array(U):u.fill(0,0,U),u[0]=1,u[U-1]=1;for(let D=1;D<l-1;D++)u[Math.round(D*(U-1)/(l-1))]=1;for(let D=0;D<U;D++){const X=m[D];(u[D]||g[n.imageOf[X]]<24)&&(f.push(X),r.push(B))}}else for(let U=0;U<m.length;U++)f.push(m[U]),r.push(B);a.push(f.length)}const d=i.length,p=f.length,y=Int32Array.from(f),b=Int32Array.from(r),x=Int32Array.from(a),P=new Int32Array(p),v=new Int32Array(p),A=new Uint8Array(n.numImages),_=new Uint8Array(n.numCameras);for(let E=0;E<p;E++){const S=n.imageOf[y[E]];P[E]=S;const C=n.imageCamera[S];v[E]=C,A[S]=1,_[C]=1}const h=new Uint8Array(n.numImages*6);for(let E=0;E<n.numImages;E++)if(!A[E]||e.constantPose[E])for(let S=0;S<6;S++)h[E*6+S]=1;for(const E of e.fixedTranslation)E.image>=0&&E.image<n.numImages&&(h[E.image*6+3+E.axis]=1);let L=0;const N=new Int32Array(n.numImages*6).fill(-1),T=new Int32Array(n.numImages).fill(-1),F=new Int32Array(n.numImages);for(let E=0;E<n.numImages;E++){let S=0;for(let C=0;C<6;C++)h[E*6+C]||(S===0&&(T[E]=L),N[E*6+C]=L++,S+=1);F[E]=S}const R=L,w=new Array(n.numCameras),O=new Int32Array(n.numCameras*Rn).fill(-1);for(let E=0;E<n.numCameras;E++){if(!_[E]||o.constantCamera?.[E]){w[E]=[];continue}const S=Yr(n.cameraModel[E],o.refineFocalLength,o.refinePrincipalPoint,o.refineExtraParams);w[E]=S;for(let C=0;C<S.length;C++)O[E*Rn+S[C]]=L++}const j=new Int32Array(p+1);for(let E=0;E<p;E++)j[E+1]=j[E]+F[P[E]]+w[v[E]].length;return{activePts:i,numPts:d,numObs:p,numPoseY:R,numY:L,obsKp:y,obsPt:b,obsImg:P,obsCam:v,activePtPtr:x,usedImg:A,poseParamIdx:N,imgPoseStart:T,imgPoseLen:F,camFreeCols:w,camParamIdx:O,obsPtr:j}}function Qt(n,e,o){const c=o.gradientTolerance??1e-4,t=Bi(n,e,o),{activePts:s,numPts:l,numObs:g,numPoseY:i,numY:f,obsKp:r,obsPt:a,obsImg:m,obsCam:u,activePtPtr:d,usedImg:p,poseParamIdx:y,imgPoseStart:b,imgPoseLen:x,camFreeCols:P,camParamIdx:v,obsPtr:A}=t;if(l===0||g===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const _=new Float64Array(n.rotation),h=new Float64Array(n.translation),L=new Float64Array(n.cameraParams),N=new Float64Array(l*3);for(let z=0;z<l;z++){const J=s[z]*3;N[z*3]=n.xyz[J],N[z*3+1]=n.xyz[J+1],N[z*3+2]=n.xyz[J+2]}const T=new Float64Array(n.rotation.length),F=new Float64Array(n.translation.length),R=new Float64Array(n.cameraParams.length),w=new Float64Array(l*3),O=A[g],j=new Int32Array(g),E=new Uint8Array(g),S=new Int32Array(O),C=new Float64Array(g*2),k=new Float64Array(O),I=new Float64Array(O),B=new Float64Array(g*6);let U=0;for(let z=0;z<l;z++){const J=d[z+1]-d[z];U+=J*(J+1)*.5}const D=f<=Ai&&U<=Ci,X=D?new Float64Array(O*3):new Float64Array(0),Y=D?new Float64Array(f*f):new Float64Array(0),W=D?new Int32Array(0):new Int32Array(n.numImages),M=D?new Uint8Array(0):new Uint8Array(n.numImages);let V=0;const Z=D?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),K=D?new Int32Array(0):new Int32Array(n.numCameras),wn=D?new Uint8Array(0):new Uint8Array(n.numCameras);let In=0;if(!D){for(let z=0;z<n.numImages;z++){W[z]=V;const J=x[z];V+=J*J}for(let z=0;z<n.numCameras;z++){K[z]=In;const J=P[z];J.length>0&&(Z[z]=v[z*Rn+J[0]],In+=J.length*J.length)}}const nn=D?new Float64Array(0):new Float64Array(V),gn=D?new Float64Array(0):new Float64Array(V),Qn=D?new Float64Array(0):new Float64Array(n.numImages*6),ee=D?new Float64Array(0):new Float64Array(In),le=D?new Float64Array(0):new Float64Array(In),Xn=D?new Float64Array(0):new Float64Array(n.numCameras*Rn),pe=new Float64Array(f),oe=new Float64Array(l*3),ue=new Float64Array(f),ye=new Float64Array(l*3),yn=new Float64Array(l*9),G=new Float64Array(l*9),bn=new Float64Array(2),Un=new Float64Array(6),ne=new Float64Array(2*Rn),Zn=new Float64Array(12),he=(z,J,an,xn)=>{let Pn=0,mn=0;for(let Sn=0;Sn<g;Sn++){const _n=r[Sn],dn=m[Sn],Ln=u[Sn],q=a[Sn],$=n.cameraModel[Ln],tn=dn*9,vn=dn*3,Q=q*3,Mn=xn[Q],sn=xn[Q+1],pn=xn[Q+2],An=z[tn]*Mn+z[tn+1]*sn+z[tn+2]*pn+J[vn],Fn=z[tn+3]*Mn+z[tn+4]*sn+z[tn+5]*pn+J[vn+1],zn=z[tn+6]*Mn+z[tn+7]*sn+z[tn+8]*pn+J[vn+2];if(!(zn>Se)||!wt(an,Ln,$,An,Fn,zn,bn,0))continue;const en=bn[0]-n.xy[_n*2],hn=bn[1]-n.xy[_n*2+1];Pn+=Math.hypot(en,hn),mn+=1}return mn>0?Pn/mn:0},Ae=(z,J,an,xn,Pn)=>{let mn=0,Sn=0,_n=0;Pn&&(pe.fill(0),oe.fill(0),ue.fill(0),ye.fill(0),yn.fill(0),E.fill(0),D?Y.fill(0):(nn.fill(0),ee.fill(0)));for(let dn=0;dn<g;dn++){if(!Pn&&!E[dn])continue;const Ln=r[dn],q=m[dn],$=u[dn],tn=a[dn],vn=n.cameraModel[$],Q=q*9,Mn=q*3,sn=tn*3,pn=xn[sn],An=xn[sn+1],Fn=xn[sn+2],zn=z[Q]*pn+z[Q+1]*An+z[Q+2]*Fn,en=z[Q+3]*pn+z[Q+4]*An+z[Q+5]*Fn,hn=z[Q+6]*pn+z[Q+7]*An+z[Q+8]*Fn,Hn=zn+J[Mn],Gn=en+J[Mn+1],Nn=hn+J[Mn+2];if(!(Nn>Se)){if(!Pn)return{cost:1/0,meanErr:1/0};j[dn]=0,C[dn*2]=0,C[dn*2+1]=0,B.fill(0,dn*6,dn*6+6);continue}if(!(Pn?_o(an,$,vn,Hn,Gn,Nn,bn,Un,ne):wt(an,$,vn,Hn,Gn,Nn,bn,0))){if(!Pn)return{cost:1/0,meanErr:1/0};j[dn]=0,C[dn*2]=0,C[dn*2+1]=0,B.fill(0,dn*6,dn*6+6);continue}const jn=bn[0]-n.xy[Ln*2],Wn=bn[1]-n.xy[Ln*2+1],Bn=jn*jn+Wn*Wn,En=Math.sqrt(1+Bn);if(mn+=Bn/(En+1),_n+=1,!Pn)continue;Sn+=Math.sqrt(Bn),E[dn]=1;const ln=1/Math.sqrt(En),re=jn*ln,xe=Wn*ln;C[dn*2]=re,C[dn*2+1]=xe;const Le=Un[0],tt=Un[1],Oe=Un[2],Ze=Un[3],rn=Un[4],cn=Un[5],On=(Le*z[Q]+tt*z[Q+3]+Oe*z[Q+6])*ln,ie=(Le*z[Q+1]+tt*z[Q+4]+Oe*z[Q+7])*ln,Vn=(Le*z[Q+2]+tt*z[Q+5]+Oe*z[Q+8])*ln,Pe=(Ze*z[Q]+rn*z[Q+3]+cn*z[Q+6])*ln,Dn=(Ze*z[Q+1]+rn*z[Q+4]+cn*z[Q+7])*ln,ae=(Ze*z[Q+2]+rn*z[Q+5]+cn*z[Q+8])*ln,Tn=dn*6;B[Tn]=On,B[Tn+1]=ie,B[Tn+2]=Vn,B[Tn+3]=Pe,B[Tn+4]=Dn,B[Tn+5]=ae,oe[sn]+=On*re+Pe*xe,oe[sn+1]+=ie*re+Dn*xe,oe[sn+2]+=Vn*re+ae*xe;const kn=tn*9,Fe=On*On+Pe*Pe,it=On*ie+Pe*Dn,je=On*Vn+Pe*ae,Je=ie*ie+Dn*Dn,Ne=ie*Vn+Dn*ae,ze=Vn*Vn+ae*ae;yn[kn]+=Fe,yn[kn+1]+=it,yn[kn+2]+=je,yn[kn+3]+=it,yn[kn+4]+=Je,yn[kn+5]+=Ne,yn[kn+6]+=je,yn[kn+7]+=Ne,yn[kn+8]+=ze,ye[sn]+=Fe,ye[sn+1]+=Je,ye[sn+2]+=ze,Zn[0]=-tt*hn+Oe*en,Zn[1]=Le*hn-Oe*zn,Zn[2]=-Le*en+tt*zn,Zn[3]=Le,Zn[4]=tt,Zn[5]=Oe,Zn[6]=-rn*hn+cn*en,Zn[7]=Ze*hn-cn*zn,Zn[8]=-Ze*en+rn*zn,Zn[9]=Ze,Zn[10]=rn,Zn[11]=cn;let fn=0;const Yn=A[dn],Ge=Yn*3;for(let we=0;we<6;we++){const Kn=y[q*6+we];if(Kn<0)continue;const se=Zn[we]*ln,$n=Zn[6+we]*ln,te=Yn+fn;S[te]=Kn,k[te]=se,I[te]=$n,pe[Kn]+=se*re+$n*xe,ue[Kn]+=se*se+$n*$n,D&&(X[Ge+fn*3]=se*On+$n*Pe,X[Ge+fn*3+1]=se*ie+$n*Dn,X[Ge+fn*3+2]=se*Vn+$n*ae),fn+=1}const st=P[$];for(let we=0;we<st.length;we++){const Kn=st[we],se=v[$*Rn+Kn];if(se<0)continue;const $n=ne[Kn]*ln,te=ne[Rn+Kn]*ln,de=Yn+fn;S[de]=se,k[de]=$n,I[de]=te,pe[se]+=$n*re+te*xe,ue[se]+=$n*$n+te*te,D&&(X[Ge+fn*3]=$n*On+te*Pe,X[Ge+fn*3+1]=$n*ie+te*Dn,X[Ge+fn*3+2]=$n*Vn+te*ae),fn+=1}if(j[dn]=fn,D&&fn>0)if(x[q]===6){const Kn=b[q],se=k[Yn],$n=I[Yn],te=k[Yn+1],de=I[Yn+1],Te=k[Yn+2],$e=I[Yn+2],Ve=k[Yn+3],gt=I[Yn+3],jt=k[Yn+4],Mt=I[Yn+4],_t=k[Yn+5],Rt=I[Yn+5];let ge=Kn*f+Kn;Y[ge]+=se*se+$n*$n,ge+=f,Y[ge]+=te*se+de*$n,Y[ge+1]+=te*te+de*de,ge+=f,Y[ge]+=Te*se+$e*$n,Y[ge+1]+=Te*te+$e*de,Y[ge+2]+=Te*Te+$e*$e,ge+=f,Y[ge]+=Ve*se+gt*$n,Y[ge+1]+=Ve*te+gt*de,Y[ge+2]+=Ve*Te+gt*$e,Y[ge+3]+=Ve*Ve+gt*gt,ge+=f,Y[ge]+=jt*se+Mt*$n,Y[ge+1]+=jt*te+Mt*de,Y[ge+2]+=jt*Te+Mt*$e,Y[ge+3]+=jt*Ve+Mt*gt,Y[ge+4]+=jt*jt+Mt*Mt,ge+=f,Y[ge]+=_t*se+Rt*$n,Y[ge+1]+=_t*te+Rt*de,Y[ge+2]+=_t*Te+Rt*$e,Y[ge+3]+=_t*Ve+Rt*gt,Y[ge+4]+=_t*jt+Rt*Mt,Y[ge+5]+=_t*_t+Rt*Rt;for(let Jt=6;Jt<fn;Jt++){const Gt=S[Yn+Jt]*f,Vt=k[Yn+Jt],Yt=I[Yn+Jt];Y[Gt+Kn]+=Vt*se+Yt*$n,Y[Gt+Kn+1]+=Vt*te+Yt*de,Y[Gt+Kn+2]+=Vt*Te+Yt*$e,Y[Gt+Kn+3]+=Vt*Ve+Yt*gt,Y[Gt+Kn+4]+=Vt*jt+Yt*Mt,Y[Gt+Kn+5]+=Vt*_t+Yt*Rt;for(let dr=6;dr<=Jt;dr++)Y[Gt+S[Yn+dr]]+=Vt*k[Yn+dr]+Yt*I[Yn+dr]}}else for(let Kn=0;Kn<fn;Kn++){const se=S[Yn+Kn],$n=k[Yn+Kn],te=I[Yn+Kn];for(let de=Kn;de<fn;de++){const Te=S[Yn+de];Y[Te*f+se]+=$n*k[Yn+de]+te*I[Yn+de]}}else if(!D&&fn>0){const we=x[q];if(we>0){const se=W[q];for(let $n=0;$n<we;$n++){const te=Yn+$n,de=k[te],Te=I[te];for(let $e=$n;$e<we;$e++){const Ve=Yn+$e;nn[se+$e*we+$n]+=de*k[Ve]+Te*I[Ve]}}}const Kn=st.length;if(Kn>0){const se=K[$],$n=Yn+we;for(let te=0;te<Kn;te++){const de=$n+te,Te=k[de],$e=I[de];for(let Ve=te;Ve<Kn;Ve++){const gt=$n+Ve;ee[se+Ve*Kn+te]+=Te*k[gt]+$e*I[gt]}}}}}return{cost:mn,meanErr:_n>0?Sn/_n:0}};let Ie=Ae(_,h,L,N,!0);const fe=Ie.cost,Ue=()=>{let z=0;for(let J=0;J<f;J++){const an=Math.abs(pe[J]);an>z&&(z=an)}for(let J=0;J<l*3;J++){const an=Math.abs(oe[J]);an>z&&(z=an)}return z};if(Ue()<=c)return{iterations:0,initialCost:fe,finalCost:Ie.cost,numObservations:g,meanReprojErrorPx:Ie.meanErr,converged:!0};const be=new Float64Array(f),Qe=new Float64Array(l*3),Xe=new Float64Array(f),ke=new Float64Array(f),ct=new Float64Array(l*3),qe=new Float64Array(l*3),me=D?new Float64Array(f*f):new Float64Array(0),xr=D?new Float64Array(f):new Float64Array(0);let Ce=D?new Float64Array(216):new Float64Array(0);const Et=D?new Int32Array(f):new Int32Array(0),ir=D?new Int32Array(f):new Int32Array(0);let He=D?new Int32Array(Math.min(f,128)):new Int32Array(0),un=D?new Float64Array(216):new Float64Array(0),at=D?new Int32Array(32):new Int32Array(0),bt=D?new Int32Array(32):new Int32Array(0),Ft=D?new Int32Array(32):new Int32Array(0),kt=0;const nt=D?new Float64Array(0):new Float64Array(f),St=D?new Float64Array(0):new Float64Array(f),It=D?new Float64Array(0):new Float64Array(f),mt=D?new Float64Array(0):new Float64Array(f),De=D?new Float64Array(0):new Float64Array(f);let ht=D?new Float64Array(0):new Float64Array(32),We=D?new Float64Array(0):new Float64Array(32);const At=D?new Float64Array(0):new Float64Array(18),Ct=D?new Float64Array(0):new Float64Array(18),Ht=D?new Int32Array(0):new Int32Array(n.numCameras),sr=D?new Int32Array(0):new Int32Array(n.numCameras),Be=D?new Float64Array(0):new Float64Array(n.numCameras*Rn*3),ve=D?new Float64Array(0):new Float64Array(Rn*3);let Dt=0;const cr=(z,J)=>{J.fill(0);for(let an=0;an<l;an++){const xn=d[an],Pn=d[an+1],mn=Pn-xn;if(mn>ht.length){let vn=ht.length;for(;vn<mn;)vn*=2;ht=new Float64Array(vn),We=new Float64Array(vn)}let Sn=0,_n=0,dn=0;for(let vn=xn;vn<Pn;vn++){const Q=j[vn],Mn=vn-xn;if(Q===0){ht[Mn]=0,We[Mn]=0;continue}const sn=A[vn];let pn=0,An=0;if(Q===6){const zn=z[S[sn]],en=z[S[sn+1]],hn=z[S[sn+2]],Hn=z[S[sn+3]],Gn=z[S[sn+4]],Nn=z[S[sn+5]];pn=k[sn]*zn+k[sn+1]*en+k[sn+2]*hn+k[sn+3]*Hn+k[sn+4]*Gn+k[sn+5]*Nn,An=I[sn]*zn+I[sn+1]*en+I[sn+2]*hn+I[sn+3]*Hn+I[sn+4]*Gn+I[sn+5]*Nn}else for(let zn=0;zn<Q;zn++){const en=sn+zn,hn=z[S[en]];pn+=k[en]*hn,An+=I[en]*hn}ht[Mn]=pn,We[Mn]=An;const Fn=vn*6;Sn+=B[Fn]*pn+B[Fn+3]*An,_n+=B[Fn+1]*pn+B[Fn+4]*An,dn+=B[Fn+2]*pn+B[Fn+5]*An}const Ln=an*9,q=G[Ln]*Sn+G[Ln+1]*_n+G[Ln+2]*dn,$=G[Ln+3]*Sn+G[Ln+4]*_n+G[Ln+5]*dn,tn=G[Ln+6]*Sn+G[Ln+7]*_n+G[Ln+8]*dn;for(let vn=xn;vn<Pn;vn++){const Q=j[vn];if(Q===0)continue;const Mn=vn-xn,sn=vn*6,pn=ht[Mn]-(B[sn]*q+B[sn+1]*$+B[sn+2]*tn),An=We[Mn]-(B[sn+3]*q+B[sn+4]*$+B[sn+5]*tn),Fn=A[vn];if(Q===6)J[S[Fn]]+=k[Fn]*pn+I[Fn]*An,J[S[Fn+1]]+=k[Fn+1]*pn+I[Fn+1]*An,J[S[Fn+2]]+=k[Fn+2]*pn+I[Fn+2]*An,J[S[Fn+3]]+=k[Fn+3]*pn+I[Fn+3]*An,J[S[Fn+4]]+=k[Fn+4]*pn+I[Fn+4]*An,J[S[Fn+5]]+=k[Fn+5]*pn+I[Fn+5]*An;else for(let zn=0;zn<Q;zn++){const en=Fn+zn;J[S[en]]+=k[en]*pn+I[en]*An}}}for(let an=0;an<f;an++)J[an]+=be[an]*z[an]},Ke=f-i,dt=D&&Ke>0?new Int32Array(Ke):new Int32Array(0),ar=D&&Ke>0?new Int32Array(Ke):new Int32Array(0);let et=D&&Ke>0?new Int32Array(Math.min(Ke,16)):new Int32Array(0),qn=D&&Ke>0?new Float64Array(Math.min(Ke,16)*3):new Float64Array(0),zt=0;const lr=z=>{if(z>He.length){let J=He.length;for(;J<z;)J*=2;const an=new Int32Array(J);an.set(He),He=an}if(z*3>un.length){let J=un.length;for(;J<z*3;)J*=2;const an=new Float64Array(J);an.set(un),un=an,Ce=new Float64Array(J)}},qr=z=>{if(z>et.length){let J=et.length;for(;J<z;)J*=2;const an=new Int32Array(J);an.set(et),et=an}if(z*3>qn.length){let J=qn.length;for(;J<z*3;)J*=2;const an=new Float64Array(J);an.set(qn),qn=an}},Hr=()=>{me.set(Y);for(let z=0;z<f;z++)me[z*f+z]+=be[z];for(let z=0;z<l;z++){const J=d[z],an=d[z+1];let xn=0,Pn=-1,mn=!0,Sn=0;zt+=1,zt===2147483647&&(dt.fill(0),zt=1);let _n=0;const dn=an-J;for(let en=J;en<an;en++)_n+=j[en];if(_n===0)continue;if(lr(_n),dn>at.length){let en=at.length;for(;en<dn;)en*=2;at=new Int32Array(en),bt=new Int32Array(en),Ft=new Int32Array(en)}Ke>0&&qr(Math.min(Ke,_n));let Ln=0;for(let en=J;en<an;en++){const hn=j[en];if(hn===0)continue;const Hn=A[en],Gn=Hn*3,Nn=m[en],Cn=x[Nn];if(Cn>0){const jn=b[Nn];if(jn<=Pn){mn=!1;break}Pn=jn+Cn-1,at[Ln]=jn,bt[Ln]=Cn,Ft[Ln]=xn*3,Ln+=1;for(let Wn=0;Wn<Cn;Wn++){const Bn=(xn+Wn)*3,En=Gn+Wn*3;un[Bn]=X[En],un[Bn+1]=X[En+1],un[Bn+2]=X[En+2]}xn+=Cn}for(let jn=Cn;jn<hn;jn++){const Wn=S[Hn+jn],Bn=Gn+jn*3,En=Wn-i;let ln;if(dt[En]===zt)ln=ar[En];else{ln=Sn++,dt[En]=zt,ar[En]=ln,et[ln]=Wn;const xe=ln*3;qn[xe]=0,qn[xe+1]=0,qn[xe+2]=0}const re=ln*3;qn[re]+=X[Bn],qn[re+1]+=X[Bn+1],qn[re+2]+=X[Bn+2]}}const q=xn;if(mn){if(Sn>0){for(let en=1;en<Sn;en++){const hn=et[en],Hn=qn[en*3],Gn=qn[en*3+1],Nn=qn[en*3+2];let Cn=en-1;for(;Cn>=0&&et[Cn]>hn;)et[Cn+1]=et[Cn],qn[(Cn+1)*3]=qn[Cn*3],qn[(Cn+1)*3+1]=qn[Cn*3+1],qn[(Cn+1)*3+2]=qn[Cn*3+2],Cn-=1;et[Cn+1]=hn,qn[(Cn+1)*3]=Hn,qn[(Cn+1)*3+1]=Gn,qn[(Cn+1)*3+2]=Nn}lr(xn+Sn);for(let en=0;en<Sn;en++){const hn=xn++;He[hn]=et[en],un[hn*3]=qn[en*3],un[hn*3+1]=qn[en*3+1],un[hn*3+2]=qn[en*3+2]}}}else{kt+=1,kt===2147483647&&(Et.fill(0),kt=1),xn=0;for(let en=J;en<an;en++){const hn=j[en];if(hn===0)continue;const Hn=A[en],Gn=Hn*3;for(let Nn=0;Nn<hn;Nn++){const Cn=S[Hn+Nn];let jn;Et[Cn]===kt?jn=ir[Cn]:(jn=xn++,Et[Cn]=kt,ir[Cn]=jn,lr(xn),He[jn]=Cn,un[jn*3]=0,un[jn*3+1]=0,un[jn*3+2]=0),un[jn*3]+=X[Gn+Nn*3],un[jn*3+1]+=X[Gn+Nn*3+1],un[jn*3+2]+=X[Gn+Nn*3+2]}}}if(xn===0)continue;const $=z*9,tn=G[$],vn=G[$+1],Q=G[$+2],Mn=G[$+3],sn=G[$+4],pn=G[$+5],An=G[$+6],Fn=G[$+7],zn=G[$+8];for(let en=0;en<xn;en++){const hn=en*3,Hn=un[hn],Gn=un[hn+1],Nn=un[hn+2];Ce[hn]=Hn*tn+Gn*Mn+Nn*An,Ce[hn+1]=Hn*vn+Gn*sn+Nn*Fn,Ce[hn+2]=Hn*Q+Gn*pn+Nn*zn}if(mn){for(let en=0;en<Ln;en++){const hn=at[en],Hn=bt[en],Gn=Ft[en];for(let Cn=0;Cn<en;Cn++){const jn=at[Cn],Wn=bt[Cn],Bn=Ft[Cn];if(Wn===6){const En=un[Bn],ln=un[Bn+1],re=un[Bn+2],xe=un[Bn+3],Le=un[Bn+4],tt=un[Bn+5],Oe=un[Bn+6],Ze=un[Bn+7],rn=un[Bn+8],cn=un[Bn+9],On=un[Bn+10],ie=un[Bn+11],Vn=un[Bn+12],Pe=un[Bn+13],Dn=un[Bn+14],ae=un[Bn+15],Tn=un[Bn+16],kn=un[Bn+17];let Fe=hn*f+jn;for(let it=0;it<Hn;it++){const je=Gn+it*3,Je=Ce[je],Ne=Ce[je+1],ze=Ce[je+2];me[Fe]-=Je*En+Ne*ln+ze*re,me[Fe+1]-=Je*xe+Ne*Le+ze*tt,me[Fe+2]-=Je*Oe+Ne*Ze+ze*rn,me[Fe+3]-=Je*cn+Ne*On+ze*ie,me[Fe+4]-=Je*Vn+Ne*Pe+ze*Dn,me[Fe+5]-=Je*ae+Ne*Tn+ze*kn,Fe+=f}}else{let En=hn*f+jn;for(let ln=0;ln<Hn;ln++){const re=Gn+ln*3,xe=Ce[re],Le=Ce[re+1],tt=Ce[re+2];for(let Oe=0;Oe<Wn;Oe++){const Ze=Bn+Oe*3;me[En+Oe]-=xe*un[Ze]+Le*un[Ze+1]+tt*un[Ze+2]}En+=f}}}let Nn=hn*f+hn;for(let Cn=0;Cn<Hn;Cn++){const jn=Gn+Cn*3,Wn=Ce[jn],Bn=Ce[jn+1],En=Ce[jn+2];for(let ln=0;ln<=Cn;ln++){const re=Gn+ln*3;me[Nn+ln]-=Wn*un[re]+Bn*un[re+1]+En*un[re+2]}Nn+=f}}for(let en=0;en<Sn;en++){const hn=q+en,Hn=hn*3,Gn=He[hn]*f,Nn=Ce[Hn],Cn=Ce[Hn+1],jn=Ce[Hn+2];for(let Wn=0;Wn<Ln;Wn++){const Bn=at[Wn],En=bt[Wn],ln=Ft[Wn],re=Gn+Bn;if(En===6)me[re]-=Nn*un[ln]+Cn*un[ln+1]+jn*un[ln+2],me[re+1]-=Nn*un[ln+3]+Cn*un[ln+4]+jn*un[ln+5],me[re+2]-=Nn*un[ln+6]+Cn*un[ln+7]+jn*un[ln+8],me[re+3]-=Nn*un[ln+9]+Cn*un[ln+10]+jn*un[ln+11],me[re+4]-=Nn*un[ln+12]+Cn*un[ln+13]+jn*un[ln+14],me[re+5]-=Nn*un[ln+15]+Cn*un[ln+16]+jn*un[ln+17];else for(let xe=0;xe<En;xe++){const Le=ln+xe*3;me[re+xe]-=Nn*un[Le]+Cn*un[Le+1]+jn*un[Le+2]}}for(let Wn=0;Wn<=en;Wn++){const Bn=q+Wn,En=Bn*3;me[Gn+He[Bn]]-=Nn*un[En]+Cn*un[En+1]+jn*un[En+2]}}}else for(let en=0;en<xn;en++){const hn=en*3,Hn=He[en],Gn=Hn*f,Nn=Ce[hn],Cn=Ce[hn+1],jn=Ce[hn+2];for(let Wn=en;Wn<xn;Wn++){const Bn=Wn*3,En=He[Wn],ln=Nn*un[Bn]+Cn*un[Bn+1]+jn*un[Bn+2];Hn>=En?me[Gn+En]-=ln:me[En*f+Hn]-=ln}}}return Uo(me,Xe,ke,f,xr)},Pr=(z,J,an,xn,Pn,mn)=>{for(let Sn=0;Sn<Pn;Sn++)z[J+Sn*Pn+Sn]+=be[mn+Sn];for(let Sn=0;Sn<Pn;Sn++)for(let _n=0;_n<=Sn;_n++){let dn=z[J+Sn*Pn+_n];for(let Ln=0;Ln<_n;Ln++)dn-=z[J+Sn*Pn+Ln]*z[J+_n*Pn+Ln];if(Sn===_n){if(!(dn>1e-18)||!Number.isFinite(dn))return!1;const Ln=Math.sqrt(dn);z[J+Sn*Pn+Sn]=Ln,an[xn+Sn]=1/Ln}else z[J+Sn*Pn+_n]=dn*an[xn+_n]}return!0},Wr=()=>{gn.set(nn),ee.length>0&&le.set(ee);for(let z=0;z<l;z++){const J=d[z],an=d[z+1],xn=z*9,Pn=G[xn],mn=G[xn+1],Sn=G[xn+2],_n=G[xn+4],dn=G[xn+5],Ln=G[xn+8];Dt+=1,Dt===2147483647&&(Ht.fill(0),Dt=1);let q=0;for(let $=J;$<an;$++){if(!E[$]||j[$]===0)continue;const vn=A[$],Q=$*6,Mn=B[Q],sn=B[Q+1],pn=B[Q+2],An=B[Q+3],Fn=B[Q+4],zn=B[Q+5],en=m[$],hn=x[en];if(hn>0){for(let Gn=0;Gn<hn;Gn++){const Nn=vn+Gn,Cn=k[Nn],jn=I[Nn],Wn=Cn*Mn+jn*An,Bn=Cn*sn+jn*Fn,En=Cn*pn+jn*zn,ln=Gn*3;At[ln]=Wn,At[ln+1]=Bn,At[ln+2]=En,Ct[ln]=Wn*Pn+Bn*mn+En*Sn,Ct[ln+1]=Wn*mn+Bn*_n+En*dn,Ct[ln+2]=Wn*Sn+Bn*dn+En*Ln}const Hn=W[en];for(let Gn=0;Gn<hn;Gn++){const Nn=Gn*3,Cn=Ct[Nn],jn=Ct[Nn+1],Wn=Ct[Nn+2],Bn=Hn+Gn*hn;for(let En=0;En<=Gn;En++){const ln=En*3;gn[Bn+En]-=Cn*At[ln]+jn*At[ln+1]+Wn*At[ln+2]}}}if(ee.length>0){const Hn=u[$],Gn=P[Hn].length;if(Gn>0){const Nn=Hn*Rn*3;Ht[Hn]!==Dt&&(Ht[Hn]=Dt,sr[q++]=Hn,Be.fill(0,Nn,Nn+Gn*3));const Cn=vn+hn;for(let jn=0;jn<Gn;jn++){const Wn=Cn+jn,Bn=k[Wn],En=I[Wn],ln=Nn+jn*3;Be[ln]+=Bn*Mn+En*An,Be[ln+1]+=Bn*sn+En*Fn,Be[ln+2]+=Bn*pn+En*zn}}}}if(q>0)for(let $=0;$<q;$++){const tn=sr[$],vn=P[tn].length,Q=tn*Rn*3;for(let sn=0;sn<vn;sn++){const pn=sn*3,An=Be[Q+pn],Fn=Be[Q+pn+1],zn=Be[Q+pn+2];ve[pn]=An*Pn+Fn*mn+zn*Sn,ve[pn+1]=An*mn+Fn*_n+zn*dn,ve[pn+2]=An*Sn+Fn*dn+zn*Ln}const Mn=K[tn];for(let sn=0;sn<vn;sn++){const pn=sn*3,An=ve[pn],Fn=ve[pn+1],zn=ve[pn+2],en=Mn+sn*vn;for(let hn=0;hn<=sn;hn++){const Hn=hn*3;le[en+hn]-=An*Be[Q+Hn]+Fn*Be[Q+Hn+1]+zn*Be[Q+Hn+2]}}}}for(let z=0;z<n.numImages;z++){const J=x[z];if(J===0)continue;const an=b[z],xn=W[z];for(let Pn=0;Pn<J;Pn++){const mn=gn[xn+Pn*J+Pn]+be[an+Pn];De[an+Pn]=mn>1e-12&&Number.isFinite(mn)?1/mn:De[an+Pn]}M[z]=Pr(gn,xn,Qn,z*6,J,an)?1:0}if(ee.length>0)for(let z=0;z<n.numCameras;z++){const J=P[z].length;if(J===0)continue;const an=Z[z],xn=K[z];for(let Pn=0;Pn<J;Pn++){const mn=le[xn+Pn*J+Pn]+be[an+Pn];De[an+Pn]=mn>1e-12&&Number.isFinite(mn)?1/mn:De[an+Pn]}wn[z]=Pr(le,xn,Xn,z*Rn,J,an)?1:0}},Wt=(z,J,an,xn,Pn,mn,Sn,_n)=>{for(let dn=0;dn<Pn;dn++){let Ln=Sn[mn+dn];for(let q=0;q<dn;q++)Ln-=z[J+dn*Pn+q]*_n[mn+q];_n[mn+dn]=Ln*an[xn+dn]}for(let dn=Pn-1;dn>=0;dn--){const Ln=_n[mn+dn]*an[xn+dn];_n[mn+dn]=Ln;for(let q=0;q<dn;q++)_n[mn+q]-=z[J+dn*Pn+q]*Ln}},Kt=(z,J)=>{for(let an=0;an<n.numImages;an++){const xn=x[an];if(xn===0)continue;const Pn=b[an];if(!M[an]){for(let mn=0;mn<xn;mn++)J[Pn+mn]=z[Pn+mn]*De[Pn+mn];continue}Wt(gn,W[an],Qn,an*6,xn,Pn,z,J)}if(ee.length>0)for(let an=0;an<n.numCameras;an++){const xn=P[an].length;if(xn===0)continue;const Pn=Z[an];if(!wn[an]){for(let mn=0;mn<xn;mn++)J[Pn+mn]=z[Pn+mn]*De[Pn+mn];continue}Wt(le,K[an],Xn,an*Rn,xn,Pn,z,J)}},Kr=()=>{let z=!0,J=0;for(let mn=0;mn<f;mn++){const Sn=ue[mn]+be[mn];De[mn]=Sn>1e-12?1/Sn:1,ke[mn]=0;const _n=Xe[mn];nt[mn]=_n,J+=_n*_n}if(J<=1e-24)return!0;Wr(),Kt(nt,St),It.set(St);const an=Math.max(1e-20,1e-16*J);let xn=0;for(let mn=0;mn<f;mn++)xn+=nt[mn]*St[mn];if(!Number.isFinite(xn)||!(xn>0))return!1;let Pn=0;for(let mn=1;mn<=200;mn++){cr(It,mt);let Sn=0;for(let tn=0;tn<f;tn++)Sn+=It[tn]*mt[tn];if(!(Sn>1e-30)||!Number.isFinite(Sn)){z=mn>1;break}const _n=xn/Sn;if(!Number.isFinite(_n))return!1;let dn=0,Ln=0;for(let tn=0;tn<f;tn++)ke[tn]+=_n*It[tn],nt[tn]-=_n*mt[tn],dn-=ke[tn]*(Xe[tn]+nt[tn]),Ln+=nt[tn]*nt[tn];if(!Number.isFinite(Ln))return!1;if(Ln<=an||mn>=2&&dn!==0&&mn*(dn-Pn)/dn<.1)break;Pn=dn,Kt(nt,St);let q=0;for(let tn=0;tn<f;tn++)q+=nt[tn]*St[tn];if(!Number.isFinite(q)||!(q>=0))return!1;const $=q/Math.max(xn,1e-30);if(!Number.isFinite($)||$<0)return!1;for(let tn=0;tn<f;tn++)It[tn]=St[tn]+$*It[tn];xn=q}if(!z)return!1;for(let mn=0;mn<f;mn++)if(!Number.isFinite(ke[mn]))return!1;return!0},fr=o.refineFocalLength||o.refinePrincipalPoint||o.refineExtraParams,wr=new Uint8Array(n.numCameras);if(fr)for(let z=0;z<n.numCameras;z++)P[z].length===0||o.constantCamera?.[z]||Ut(L,z,n.cameraModel[z],n.cameraWidth[z],n.cameraHeight[z])&&(wr[z]=1);let Ee=1e4,Re=2,lt=0,Zt=0,Sr=0,ur=!0,mr=!1;for(;Zt<o.maxIterations;){Zt+=1;let z=!0;for(let q=0;q<l;q++){const $=q*9,tn=q*3,vn=pr(ye[tn])/Ee,Q=pr(ye[tn+1])/Ee,Mn=pr(ye[tn+2])/Ee;if(!To(yn[$]+vn,yn[$+1],yn[$+2],yn[$+4]+Q,yn[$+5],yn[$+8]+Mn,G,$)){z=!1;break}const sn=oe[tn],pn=oe[tn+1],An=oe[tn+2];Qe[tn]=G[$]*sn+G[$+1]*pn+G[$+2]*An,Qe[tn+1]=G[$+3]*sn+G[$+4]*pn+G[$+5]*An,Qe[tn+2]=G[$+6]*sn+G[$+7]*pn+G[$+8]*An}if(!z){if(lt+=1,Ee/=Re,Re*=2,lt>=10||Ee<1e-32)break;continue}for(let q=0;q<f;q++)be[q]=pr(ue[q])/Ee,Xe[q]=-pe[q];for(let q=0;q<g;q++){const $=j[q];if($===0)continue;const tn=A[q],vn=a[q]*3,Q=Qe[vn],Mn=Qe[vn+1],sn=Qe[vn+2];if(D){const pn=tn*3;for(let An=0;An<$;An++)Xe[S[tn+An]]+=X[pn+An*3]*Q+X[pn+An*3+1]*Mn+X[pn+An*3+2]*sn}else{const pn=q*6,An=B[pn]*Q+B[pn+1]*Mn+B[pn+2]*sn,Fn=B[pn+3]*Q+B[pn+4]*Mn+B[pn+5]*sn;for(let zn=0;zn<$;zn++){const en=tn+zn;Xe[S[en]]+=k[en]*An+I[en]*Fn}}}if(!(f===0?!0:D?Hr():Kr())){if(lt+=1,Ee/=Re,Re*=2,lt>=10||Ee<1e-32)break;continue}let an=!0;for(let q=0;q<f;q++)if(!Number.isFinite(ke[q])){an=!1;break}if(!an){if(lt+=1,Ee/=Re,Re*=2,lt>=10||Ee<1e-32)break;continue}qe.fill(0);for(let q=0;q<g;q++){const $=j[q];if($===0)continue;const tn=A[q],vn=a[q]*3;if(D){const Q=tn*3;for(let Mn=0;Mn<$;Mn++){const sn=ke[S[tn+Mn]];qe[vn]+=X[Q+Mn*3]*sn,qe[vn+1]+=X[Q+Mn*3+1]*sn,qe[vn+2]+=X[Q+Mn*3+2]*sn}}else{let Q=0,Mn=0;for(let pn=0;pn<$;pn++){const An=tn+pn,Fn=ke[S[An]];Q+=k[An]*Fn,Mn+=I[An]*Fn}const sn=q*6;qe[vn]+=B[sn]*Q+B[sn+3]*Mn,qe[vn+1]+=B[sn+1]*Q+B[sn+4]*Mn,qe[vn+2]+=B[sn+2]*Q+B[sn+5]*Mn}}for(let q=0;q<l;q++){const $=q*9,tn=q*3,vn=-oe[tn]-qe[tn],Q=-oe[tn+1]-qe[tn+1],Mn=-oe[tn+2]-qe[tn+2],sn=G[$]*vn+G[$+1]*Q+G[$+2]*Mn,pn=G[$+3]*vn+G[$+4]*Q+G[$+5]*Mn,An=G[$+6]*vn+G[$+7]*Q+G[$+8]*Mn;if(!Number.isFinite(sn)||!Number.isFinite(pn)||!Number.isFinite(An)){an=!1;break}ct[tn]=sn,ct[tn+1]=pn,ct[tn+2]=An}if(!an){if(lt+=1,Ee/=Re,Re*=2,lt>=10||Ee<1e-32)break;continue}lt=0;let xn=0,Pn=0;for(let q=0;q<g;q++){if(!E[q])continue;const $=j[q],tn=A[q],vn=q*6,Q=a[q]*3,Mn=ct[Q],sn=ct[Q+1],pn=ct[Q+2];let An=B[vn]*Mn+B[vn+1]*sn+B[vn+2]*pn,Fn=B[vn+3]*Mn+B[vn+4]*sn+B[vn+5]*pn;for(let zn=0;zn<$;zn++){const en=tn+zn,hn=ke[S[en]];An+=k[en]*hn,Fn+=I[en]*hn}xn+=C[q*2]*An+C[q*2+1]*Fn,Pn+=An*An+Fn*Fn}const mn=-(xn+.5*Pn);T.set(_),F.set(h),R.set(L);for(let q=0;q<n.numImages;q++){if(!p[q])continue;const $=q*6,tn=y[$],vn=y[$+1],Q=y[$+2],Mn=tn>=0?ke[tn]:0,sn=vn>=0?ke[vn]:0,pn=Q>=0?ke[Q]:0;(Mn!==0||sn!==0||pn!==0)&&po(Mn,sn,pn,_,q*9,T,q*9);const An=y[$+3],Fn=y[$+4],zn=y[$+5];An>=0&&(F[q*3]+=ke[An]),Fn>=0&&(F[q*3+1]+=ke[Fn]),zn>=0&&(F[q*3+2]+=ke[zn])}for(let q=0;q<n.numCameras;q++){const $=P[q];for(let tn=0;tn<$.length;tn++){const vn=$[tn],Q=v[q*Rn+vn];Q>=0&&(R[q*Rn+vn]+=ke[Q])}}for(let q=0;q<l*3;q++)w[q]=N[q]+ct[q];let Sn=!1;if(fr){for(let q=0;q<n.numCameras;q++)if(!(P[q].length===0||o.constantCamera?.[q]||wr[q])&&Ut(R,q,n.cameraModel[q],n.cameraWidth[q],n.cameraHeight[q])){Sn=!0;break}}if(Sn){if(Ee/=Re,Re*=2,Ee<1e-32)break;continue}const _n=Ae(T,F,R,w,!1);if(!Number.isFinite(_n.cost)){if(Ee/=Re,Re*=2,Ee<1e-32)break;continue}const dn=Ie.cost-_n.cost,Ln=mn>0?dn/mn:-1;if(Ln>.001){Sr+=1,_.set(T),h.set(F),L.set(R),N.set(w);const q=Math.abs(dn)<=o.functionTolerance*Math.max(1e-12,Ie.cost);if(q||Zt>=o.maxIterations){Ie=_n,ur=!1,q&&(mr=!0);break}Ie=Ae(_,h,L,N,!0),ur=!0;const $=2*Ln-1,tn=Math.max(1/3,1-$*$*$);if(Ee=Math.min(Ee/tn,1e16),Re=2,Ue()<=c){mr=!0;break}}else if(Ee/=Re,Re*=2,Ee<1e-32)break}if(Sr>0){n.rotation.set(_),n.translation.set(h),fr&&(n.cameraParams.set(L),n.raysDirty=!0);for(let z=0;z<l;z++){const J=s[z]*3;n.xyz[J]=N[z*3],n.xyz[J+1]=N[z*3+1],n.xyz[J+2]=N[z*3+2]}}const Ot=ur?Ie.meanErr:he(_,h,L,N);return{iterations:Zt,initialCost:fe,finalCost:Ie.cost,numObservations:g,meanReprojErrorPx:Ot,converged:mr}}var Ei=`// ---------------------------------------------------------------------------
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
`;const Co=new WeakMap;function H(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function Me(n,e,o,c){const t=n.createBindGroupLayout({label:`keystone-ba:${o}:bgl`,entries:c}),s=n.createPipelineLayout({label:`keystone-ba:${o}:pl`,bindGroupLayouts:[t]}),l=await n.createComputePipelineAsync({label:`keystone-ba:${o}`,layout:s,compute:{module:e,entryPoint:o}});return{layout:t,pipeline:l}}function Fi(n){const e=Co.get(n);if(e)return e;const o=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const c=n.createShaderModule({label:"keystone-gpu-schur-ba",code:Ei}),t=H(0,"uniform"),s=H(31,"uniform"),[l,g,i,f,r,a,m,u,d,p,y,b,x,P,v,A,_,h]=await Promise.all([Me(n,c,"evalObs",[t,H(1,"read-only-storage"),H(2,"read-only-storage"),H(3,"read-only-storage"),H(4,"read-only-storage"),H(5,"storage"),H(7,"storage"),H(11,"storage")]),Me(n,c,"reducePoints",[t,H(12,"read-only-storage"),H(6,"read-only-storage"),H(13,"storage"),H(9,"storage"),H(11,"storage")]),Me(n,c,"invertPointsAndRhsObs",[t,H(12,"read-only-storage"),H(14,"read-only-storage"),H(6,"read-only-storage"),H(15,"storage"),H(9,"storage"),H(11,"storage")]),Me(n,c,"buildPoseBlocks",[t,H(2,"read-only-storage"),H(17,"read-only-storage"),H(1,"read-only-storage"),H(8,"read-only-storage"),H(23,"storage")]),Me(n,c,"buildPoseSchurBlocks",[t,H(2,"read-only-storage"),H(17,"read-only-storage"),H(1,"read-only-storage"),H(6,"read-only-storage"),H(8,"read-only-storage"),H(16,"read-only-storage"),H(22,"storage")]),Me(n,c,"buildCamBlocksChunked",[t,H(19,"read-only-storage"),H(2,"read-only-storage"),H(18,"read-only-storage"),H(1,"read-only-storage"),H(8,"read-only-storage"),H(26,"storage")]),Me(n,c,"reducePoses",[t,H(2,"read-only-storage"),H(17,"read-only-storage"),H(1,"read-only-storage"),H(10,"read-only-storage"),H(8,"read-only-storage"),H(20,"storage")]),Me(n,c,"reduceCamsChunked",[t,H(19,"read-only-storage"),H(18,"read-only-storage"),H(2,"read-only-storage"),H(1,"read-only-storage"),H(10,"read-only-storage"),H(8,"read-only-storage"),H(24,"storage")]),Me(n,c,"schurMatVecPoints",[t,H(12,"read-only-storage"),H(1,"read-only-storage"),H(2,"read-only-storage"),H(8,"read-only-storage"),H(6,"read-only-storage"),H(16,"read-only-storage"),H(27,"read-only-storage"),H(9,"storage")]),Me(n,c,"backSubstituteX",[t,H(12,"read-only-storage"),H(1,"read-only-storage"),H(2,"read-only-storage"),H(8,"read-only-storage"),H(6,"read-only-storage"),H(16,"read-only-storage"),H(35,"read-only-storage"),H(29,"storage")]),Me(n,c,"evalModelChange",[t,H(1,"read-only-storage"),H(2,"read-only-storage"),H(6,"read-only-storage"),H(8,"read-only-storage"),H(30,"read-only-storage"),H(35,"read-only-storage"),H(11,"storage")]),Me(n,c,"evalTrialCost",[t,H(1,"read-only-storage"),H(2,"read-only-storage"),H(3,"read-only-storage"),H(4,"read-only-storage"),H(30,"read-only-storage"),H(6,"read-only-storage"),H(11,"storage")]),Me(n,c,"pcgInitSetup",[s,H(32,"storage"),H(34,"storage"),H(39,"storage")]),Me(n,c,"pcgApplyBlocks",[s,H(33,"read-only-storage"),H(34,"storage"),H(36,"read-only-storage"),H(37,"read-only-storage")]),Me(n,c,"pcgInitDot",[s,H(32,"storage"),H(34,"storage"),H(28,"storage"),H(39,"storage")]),Me(n,c,"pcgFoldApAndDot",[s,H(2,"read-only-storage"),H(19,"read-only-storage"),H(27,"read-only-storage"),H(32,"storage"),H(34,"storage"),H(21,"read-only-storage"),H(25,"read-only-storage"),H(39,"storage")]),Me(n,c,"pcgStepPrimal",[s,H(32,"storage"),H(34,"storage"),H(27,"read-only-storage"),H(38,"read-only-storage"),H(39,"storage")]),Me(n,c,"pcgStepBeta",[s,H(32,"storage"),H(35,"read-only-storage"),H(28,"storage"),H(39,"storage")])]),L=await n.popErrorScope(),N=await n.popErrorScope();return L||N?null:{evalObs:l,reducePoints:g,invertPointsAndRhsObs:i,buildPoseBlocks:f,buildPoseSchurBlocks:r,buildCamBlocksChunked:a,reducePoses:m,reduceCamsChunked:u,schurMatVecPoints:d,backSubstituteX:p,evalModelChange:y,evalTrialCost:b,pcgInitSetup:x,pcgApplyBlocks:P,pcgInitDot:v,pcgFoldApAndDot:A,pcgStepPrimal:_,pcgStepBeta:h}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return Co.set(n,o),o}function ki(n,e,o,c,t){const s=n.createBuffer({label:`keystone-ba:${o}`,size:c,usage:t});return e.push(s),s}function ut(n,e,o){o instanceof ArrayBuffer?n.queue.writeBuffer(e,0,o):n.queue.writeBuffer(e,0,o.buffer,o.byteOffset,o.byteLength)}function Oi(n,e,o){return n.createBindGroup({layout:e.layout,entries:o.map(([c,t])=>({binding:c,resource:{buffer:t}}))})}const to=64,fo=12,Lt=8,yr=36,Bo=2048,ji=1e4,Mi=900,ro=128,Eo=1e-6,Fo=32;function uo(n){for(let e=0;e<n.numCameras;e++){const o=n.cameraModel[e];if(o!==on.SIMPLE_PINHOLE&&o!==on.PINHOLE&&o!==on.SIMPLE_RADIAL&&o!==on.RADIAL&&o!==on.OPENCV)return!1}return!0}function _i(n,e){return n>=ji||e>Mi}function Ri(n,e,o){const{obsKp:c,ptPtr:t}=o.existingCsr??ot(n),s=o.existingCsr!==void 0,l=[],g=[],i=[],f=[0],r=[];for(let M=0;M<n.pointCount;M++){if(!n.alive[M])continue;const V=t[M],Z=t[M+1];r.length=0;let K=!0,wn=-1;for(let nn=V;nn<Z;nn++){const gn=c[nn];if(s&&n.pointOf[gn]!==M)continue;const Qn=n.imageOf[gn];n.registered[Qn]&&(o.includeImages&&!o.includeImages[Qn]||(Qn<wn&&(K=!1),wn=Qn,r.push(gn)))}if(r.length<2)continue;K||r.sort((nn,gn)=>n.imageOf[nn]-n.imageOf[gn]);const In=l.length;l.push(M);for(let nn=0;nn<r.length;nn++)g.push(r[nn]),i.push(In);f.push(g.length)}const a=l.length,m=g.length,u=Int32Array.from(g),d=Int32Array.from(i),p=Int32Array.from(f),y=new Int32Array(m),b=new Int32Array(m),x=new Uint8Array(n.numImages),P=new Uint8Array(n.numCameras),v=new Uint32Array(n.numImages),A=new Uint32Array(n.numCameras);for(let M=0;M<m;M++){const V=n.imageOf[u[M]];y[M]=V;const Z=n.imageCamera[V];b[M]=Z,x[V]=1,P[Z]=1,v[V]+=1,A[Z]+=1}const _=new Uint8Array(n.numImages*6);for(let M=0;M<n.numImages;M++)if(!x[M]||e.constantPose[M])for(let V=0;V<6;V++)_[M*6+V]=1;for(const M of e.fixedTranslation)M.image>=0&&M.image<n.numImages&&(_[M.image*6+3+M.axis]=1);let h=0;const L=new Int32Array(n.numImages*6).fill(-1),N=new Int32Array(n.numImages).fill(-1),T=new Int32Array(n.numImages),F=new Int32Array(n.numImages);let R=0;for(let M=0;M<n.numImages;M++){let V=0;for(let Z=0;Z<6;Z++)_[M*6+Z]||(V===0&&(N[M]=h),L[M*6+Z]=h++,V+=1);T[M]=V,F[M]=R,R+=V*V}const w=new Array(n.numCameras),O=new Int32Array(n.numCameras*Rn).fill(-1),j=new Int32Array(n.numCameras).fill(-1),E=new Int32Array(n.numCameras);let S=0;for(let M=0;M<n.numCameras;M++){if(!P[M]||o.constantCamera?.[M]){w[M]=[],E[M]=S;continue}const V=Yr(n.cameraModel[M],o.refineFocalLength,o.refinePrincipalPoint,o.refineExtraParams);if(w[M]=V,E[M]=S,V.length>0){j[M]=h;for(let Z=0;Z<V.length;Z++)O[M*Rn+V[Z]]=h++;S+=V.length*V.length}}const C=new Int32Array(n.numImages+1);for(let M=0;M<n.numImages;M++)C[M+1]=C[M]+v[M];const k=new Uint32Array(m),I=new Uint32Array(n.numImages);for(let M=0;M<n.numImages;M++)I[M]=C[M];const B=new Int32Array(n.numCameras+1);for(let M=0;M<n.numCameras;M++)B[M+1]=B[M]+A[M];const U=new Uint32Array(m),D=new Uint32Array(n.numCameras);for(let M=0;M<n.numCameras;M++)D[M]=B[M];const X=new Int32Array(m+1);for(let M=0;M<m;M++){const V=y[M],Z=b[M];k[I[V]++]=M,U[D[Z]++]=M,X[M+1]=X[M]+T[V]+w[Z].length}const Y=[],W=[];for(let M=0;M<n.numCameras;M++){if(w[M].length===0)continue;const V=B[M],Z=B[M+1];for(let K=V;K<Z;K+=Bo){const wn=Math.min(K+Bo,Z),In=Y.length;Y.push(M),W.push(M,K,wn,In)}}return{activePts:l,numPts:a,numObs:m,numY:h,obsKp:u,obsPt:d,obsImg:y,obsCam:b,activePtPtr:p,usedImg:x,usedCam:P,poseParamIdx:L,imgPoseStart:N,imgPoseLen:T,poseBlockOff:F,totalPoseBlockCells:R,imgObsPtr:C,imgObsList:k,camFreeCols:w,camParamIdx:O,camBlockStart:j,camBlockOff:E,totalCamBlockCells:S,camObsPtr:B,camObsList:U,camChunks:Uint32Array.from(W),camChunkCam:Int32Array.from(Y),numCamChunks:Y.length,obsPtr:X}}function Li(n,e,o,c,t,s,l,g,i,f,r){return{obsStaticBytes:Math.max(32,n*32),entityStaticBytes:Math.max(160,(c*12+t*28)*4),sceneParamsBytes:Math.max(48,(c+t)*fo*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(32,n*32),obsJyBytes:Math.max(8,l*8),obsSBytes:Math.max(8,n*8),wgStatsBytes:Math.max(16,i*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,s*16),vecYBytes:Math.max(16,o*4),poseBlocksBytes:Math.max(16,g*4),camPartialsBytes:Math.max(16,s*Lt*4),camBlockPartialsBytes:Math.max(16,s*yr*4),deltaXBytes:Math.max(16,e*16),pcgScalarsBytes:32,pcgXRZBytes:Math.max(16,o*16),pcgBlocksBytes:Math.max(16,f*16),pcgBlockDataBytes:Math.max(16,r*4),rhsYBytes:Math.max(16,o*4),pcgIndirectBytes:64}}function Ni(n,e,o,c,t,s=0){const l=n.maxStorageBufferBindingSize,g=n.maxBufferSize,i=n.maxComputeWorkgroupsPerDimension;if(o>i||c>i||t>i||s>i)return!1;const f=Object.values(e);for(const r of f)if(r>l||r>g)return!1;return!0}function Ti(n,e,o,c,t){const{numPts:s,numObs:l,numY:g,obsKp:i,obsPt:f,obsImg:r,obsCam:a,activePtPtr:m,poseParamIdx:u,imgPoseStart:d,imgPoseLen:p,poseBlockOff:y,imgObsPtr:b,camFreeCols:x,camParamIdx:P,camBlockStart:v,camBlockOff:A,camObsPtr:_,numCamChunks:h,obsPtr:L}=e,N=new ArrayBuffer(o.obsStaticBytes),T=new Uint32Array(N),F=new Float32Array(N);for(let C=0;C<l;C++){const k=C*8,I=i[C],B=a[C];T[k]=f[C],T[k+1]=r[C],T[k+2]=B,T[k+3]=L[C],F[k+4]=n.xy[I*2]-c[B],F[k+5]=n.xy[I*2+1]-t[B],T[k+6]=L[C+1]-L[C],T[k+7]=0}const R=new Int32Array(o.entityStaticBytes/4);for(let C=0;C<n.numImages;C++){const k=C*12,I=C*6;R[k]=u[I],R[k+1]=u[I+1],R[k+2]=u[I+2],R[k+3]=u[I+3],R[k+4]=u[I+4],R[k+5]=u[I+5],R[k+6]=b[C],R[k+7]=b[C+1],R[k+8]=d[C],R[k+9]=p[C],R[k+10]=y[C],R[k+11]=0}const w=n.numImages*12;for(let C=0;C<n.numCameras;C++){const k=w+C*28,I=x[C];R[k]=n.cameraModel[C],R[k+1]=_[C],R[k+2]=_[C+1],R[k+3]=A[C],R[k+4]=I.length,R[k+5]=v[C],R[k+6]=0,R[k+7]=0;const B=C*Rn;for(let U=0;U<Rn;U++)R[k+8+U]=P[B+U];for(let U=0;U<I.length&&U<Lt;U++)R[k+20+U]=I[U]}const O=new ArrayBuffer(48),j=new Uint32Array(O),E=new Float32Array(O);j[0]=l,j[1]=s,j[2]=g,j[3]=n.numImages,j[4]=n.numCameras,j[5]=h,E[6]=1e-4,E[7]=Se,E[8]=1;const S=new Uint32Array(m.buffer,m.byteOffset,m.length);return{obsStaticBufData:N,entityStaticData:R,uniformsData:O,uniformsU32:j,uniformsF32:E,ptPtrU32:S}}function Ui(n,e,o,c){let t=0,s=0;for(let l=0;l<n;l++){const g=o[l];g>0&&(t+=1,s+=g*g+g)}for(let l=0;l<e;l++){const g=c[l].length;g>0&&(t+=1,s+=g*g+g)}return{pcgBlockCount:t,pcgDataLen:s}}function Di(n,e,o,c,t,s,l,g,i,f,r,a){const{imgPoseLen:m,imgPoseStart:u,poseBlockOff:d,camFreeCols:p,camBlockStart:y,camBlockOff:b}=o;let x=0,P=0;for(let v=0;v<n;v++){const A=m[v];if(A===0)continue;const _=u[v],h=x*4;if(c[v]){const L=P,N=d[v];for(let F=0;F<A*A;F++)a[L+F]=t[N+F];P+=A*A;const T=P;for(let F=0;F<A;F++)a[T+F]=s[v*6+F];P+=A,r[h]=_,r[h+1]=A,r[h+2]=L,r[h+3]=T}else{r[h]=_,r[h+1]=A,r[h+2]=4294967295,r[h+3]=P;for(let L=0;L<A;L++)a[P+L]=f[_+L];P+=A}x+=1}for(let v=0;v<e;v++){const A=p[v].length;if(A===0)continue;const _=y[v],h=x*4;if(l[v]){const L=P,N=b[v];for(let F=0;F<A*A;F++)a[L+F]=g[N+F];P+=A*A;const T=P;for(let F=0;F<A;F++)a[T+F]=i[v*Rn+F];P+=A,r[h]=_,r[h+1]=A,r[h+2]=L,r[h+3]=T}else{r[h]=_,r[h+1]=A,r[h+2]=4294967295,r[h+3]=P;for(let L=0;L<A;L++)a[P+L]=f[_+L];P+=A}x+=1}return P}function zi(n,e){if(e===0)return[0,0,0];const o=new Float64Array(e),c=new Float64Array(e),t=new Float64Array(e);for(let l=0;l<e;l++)o[l]=n[l*3],c[l]=n[l*3+1],t[l]=n[l*3+2];o.sort(),c.sort(),t.sort();const s=e>>1;return[Number.isFinite(o[s])?o[s]:0,Number.isFinite(c[s])?c[s]:0,Number.isFinite(t[s])?t[s]:0]}function Vo(n){return n===on.PINHOLE||n===on.OPENCV?[2,3]:[1,2]}function ko(n,e,o,c,t,s,l){for(let g=0;g<t;g++)n[e+g*t+g]+=s[l+g];for(let g=0;g<t;g++)for(let i=0;i<=g;i++){let f=n[e+g*t+i];for(let r=0;r<i;r++)f-=n[e+g*t+r]*n[e+i*t+r];if(g===i){if(!(f>1e-18)||!Number.isFinite(f))return!1;const r=Math.sqrt(f);n[e+g*t+g]=r,o[c+g]=1/r}else n[e+g*t+i]=f*o[c+i]}return!0}function Oo(n,e,o,c,t,s){const l=new Float64Array(2);let g=0,i=0,f=0;for(let r=0;r<e.numObs;r++){const a=e.obsKp[r],m=e.obsImg[r],u=e.obsCam[r],d=e.obsPt[r],p=m*9,y=m*3,b=d*3,x=s[b],P=s[b+1],v=s[b+2],A=o[p]*x+o[p+1]*P+o[p+2]*v+c[y],_=o[p+3]*x+o[p+4]*P+o[p+5]*v+c[y+1],h=o[p+6]*x+o[p+7]*P+o[p+8]*v+c[y+2];if(!(h>Se)||!wt(t,u,n.cameraModel[u],A,_,h,l,0))continue;const L=l[0]-n.xy[a*2],N=l[1]-n.xy[a*2+1],T=L*L+N*N;g+=T/(Math.sqrt(1+T)+1),i+=Math.sqrt(T),f+=1}return{cost:g,meanErr:f>0?i/f:0}}function Yo(n,e,o,c,t,s,l){const g=n.numImages;for(let f=0;f<g;f++){const r=f*9,a=f*3,m=f*fo;l[m]=e[r],l[m+1]=e[r+1],l[m+2]=e[r+2],l[m+3]=e[r+3],l[m+4]=e[r+4],l[m+5]=e[r+5],l[m+6]=e[r+6],l[m+7]=e[r+7],l[m+8]=e[r+8],l[m+9]=o[a],l[m+10]=o[a+1],l[m+11]=o[a+2]}const i=g*fo;for(let f=0;f<n.numCameras;f++){const r=f*Rn,a=i+f*Rn,[m,u]=Vo(n.cameraModel[f]);for(let d=0;d<Rn;d++)l[a+d]=c[r+d];l[a+m]=c[r+m]-t[f],l[a+u]=c[r+u]-s[f]}}function Gi(n,e,o,c,t,s,l,g,i,f,r,a,m){Yo(n,e,o,c,t,s,l);for(let u=0;u<i;u++){const d=u*3,p=u*4;m[p]=g[d]-f,m[p+1]=g[d+1]-r,m[p+2]=g[d+2]-a,m[p+3]=0}}async function Vi(n,e,o,c){if(!n||!uo(e))return null;const t=await Fi(n);if(!t)return null;const s=c.gradientTolerance??1e-4,l=Ri(e,o,c),{activePts:g,numPts:i,numObs:f,numY:r,usedImg:a,usedCam:m,poseParamIdx:u,imgPoseStart:d,imgPoseLen:p,poseBlockOff:y,totalPoseBlockCells:b,imgObsList:x,camFreeCols:P,camParamIdx:v,camBlockStart:A,camBlockOff:_,totalCamBlockCells:h,camObsList:L,camChunks:N,camChunkCam:T,numCamChunks:F,obsPtr:R}=l;if(i===0||f===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let G=0;G<e.numCameras;G++)if(m[G]&&e.cameraModel[G]>on.OPENCV)return null;const w=Math.ceil(f/to),O=Math.ceil(i/to),j=Math.max(w,O),E=R[f],{pcgBlockCount:S,pcgDataLen:C}=Ui(e.numImages,e.numCameras,p,P),k=Math.ceil(S/to),I=Li(f,i,r,e.numImages,e.numCameras,F,E,b,j,S,C);if(!Ni(n.limits,I,j,e.numImages,F,k))return null;const B=new Float64Array(e.rotation),U=new Float64Array(e.translation),D=new Float64Array(e.cameraParams),X=new Float64Array(i*3);for(let G=0;G<i;G++){const bn=g[G]*3,Un=e.xyz[bn],ne=e.xyz[bn+1],Zn=e.xyz[bn+2];if(!Number.isFinite(Un)||!Number.isFinite(ne)||!Number.isFinite(Zn))return null;X[G*3]=Un,X[G*3+1]=ne,X[G*3+2]=Zn}const[Y,W,M]=zi(X,i),V=new Float64Array(e.numImages*3);for(let G=0;G<e.numImages;G++){const bn=G*9,Un=G*3;V[Un]=U[Un]+B[bn]*Y+B[bn+1]*W+B[bn+2]*M,V[Un+1]=U[Un+1]+B[bn+3]*Y+B[bn+4]*W+B[bn+5]*M,V[Un+2]=U[Un+2]+B[bn+6]*Y+B[bn+7]*W+B[bn+8]*M}const Z=new Float64Array(e.numCameras),K=new Float64Array(e.numCameras);for(let G=0;G<e.numCameras;G++){const[bn,Un]=Vo(e.cameraModel[G]);Z[G]=D[G*Rn+bn],K[G]=D[G*Rn+Un]}const wn=Oo(e,l,B,U,D,X),In=wn.cost;if(!Number.isFinite(In))return null;const nn=new Float64Array(B.length),gn=new Float64Array(V.length),Qn=new Float64Array(D.length),ee=new Float64Array(X.length),le=Ti(e,l,I,Z,K),{uniformsData:Xn,uniformsF32:pe}=le,oe=new Float32Array(I.sceneParamsBytes/4),ue=new Float32Array(I.ptXyzBytes/4),ye=[],yn=(G,bn,Un)=>ki(n,ye,G,bn,Un);try{const G=yn("uniforms",48,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),bn=yn("obsStatic",I.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Un=yn("entityStatic",I.entityStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ne=yn("sceneParams",I.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Zn=yn("ptXyz",I.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),he=yn("obsEval",I.obsEvalBytes,GPUBufferUsage.STORAGE),Ae=yn("obsJy",I.obsJyBytes,GPUBufferUsage.STORAGE),Ie=yn("obsS",I.obsSBytes,GPUBufferUsage.STORAGE),fe=yn("wgStats",I.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ue=yn("ptPtr",I.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),be=yn("ptNormal",I.ptNormalBytes,GPUBufferUsage.STORAGE),Qe=yn("ptVinv",I.ptVinvBytes,GPUBufferUsage.STORAGE),Xe=yn("imgObsList",I.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ke=yn("camObsList",I.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ct=yn("camChunks",I.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),qe=yn("outY",I.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),me=yn("inY",I.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),xr=yn("poseBlocks",I.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Ce=yn("diagY",I.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Et=yn("camPartials",I.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ir=yn("camBlockPartials",I.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),He=yn("deltaX",I.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),un=yn("wgStatsStage",I.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),at=yn("wgStatsStage2",I.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),bt=yn("outYStage",I.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ft=yn("poseBlocksStage",I.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),kt=yn("diagYStage",I.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),nt=yn("camPartialsStage",I.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),St=yn("camBlockPartialsStage",I.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),It=yn("deltaXStage",I.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),mt=yn("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),De=yn("pcgScalars",I.pcgScalarsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),ht=yn("pcgScalarsStage",I.pcgScalarsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),We=yn("pcgXRZ",I.pcgXRZBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),At=yn("pcgXRZStage",I.pcgXRZBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Ct=yn("pcgBlocks",I.pcgBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Ht=yn("pcgBlockData",I.pcgBlockDataBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),sr=yn("rhsY",I.rhsYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Be=yn("pcgIndirect",I.pcgIndirectBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),ve=new Uint32Array(16),Dt=new Uint32Array([r,S,F,ro]),cr=new Float32Array(8),Ke=new Float32Array(8),dt=new Float32Array(Math.max(4,r*4)),ar=new Uint32Array(Math.max(4,S*4)),et=new Float32Array(Math.max(4,C));n.queue.writeBuffer(mt,0,Dt),ut(n,bn,le.obsStaticBufData),ut(n,Un,le.entityStaticData),ut(n,Ue,le.ptPtrU32),ut(n,Xe,x),ut(n,ke,L),F>0&&ut(n,ct,N);const qn=(rn,cn)=>Oi(n,rn,cn),zt=qn(t.evalObs,[[0,G],[1,bn],[2,Un],[3,ne],[4,Zn],[5,he],[7,Ae],[11,fe]]),lr=qn(t.reducePoints,[[0,G],[12,Ue],[6,he],[13,be],[9,Ie],[11,fe]]),qr=qn(t.invertPointsAndRhsObs,[[0,G],[12,Ue],[14,be],[6,he],[15,Qe],[9,Ie],[11,fe]]),Hr=qn(t.buildPoseBlocks,[[0,G],[2,Un],[17,Xe],[1,bn],[8,Ae],[23,Ce]]),Pr=qn(t.buildPoseSchurBlocks,[[0,G],[2,Un],[17,Xe],[1,bn],[6,he],[8,Ae],[16,Qe],[22,xr]]),Wr=qn(t.buildCamBlocksChunked,[[0,G],[19,ct],[2,Un],[18,ke],[1,bn],[8,Ae],[26,ir]]),Wt=qn(t.reducePoses,[[0,G],[2,Un],[17,Xe],[1,bn],[10,Ie],[8,Ae],[20,qe]]),Kt=qn(t.reduceCamsChunked,[[0,G],[19,ct],[18,ke],[2,Un],[1,bn],[10,Ie],[8,Ae],[24,Et]]),Kr=qn(t.schurMatVecPoints,[[0,G],[12,Ue],[1,bn],[2,Un],[8,Ae],[6,he],[16,Qe],[27,me],[9,Ie]]),fr=qn(t.backSubstituteX,[[0,G],[12,Ue],[1,bn],[2,Un],[8,Ae],[6,he],[16,Qe],[35,We],[29,He]]),wr=qn(t.evalModelChange,[[0,G],[1,bn],[2,Un],[6,he],[8,Ae],[30,He],[35,We],[11,fe]]),Ee=qn(t.evalTrialCost,[[0,G],[1,bn],[2,Un],[3,ne],[4,Zn],[30,He],[6,he],[11,fe]]),Re=qn(t.pcgInitSetup,[[31,mt],[32,De],[34,We],[39,Be]]),lt=qn(t.pcgApplyBlocks,[[31,mt],[33,De],[34,We],[36,Ct],[37,Ht]]),Zt=qn(t.pcgInitDot,[[31,mt],[32,De],[34,We],[28,me],[39,Be]]),Sr=qn(t.pcgFoldApAndDot,[[31,mt],[2,Un],[19,ct],[27,me],[32,De],[34,We],[21,qe],[25,Et],[39,Be]]),ur=qn(t.pcgStepPrimal,[[31,mt],[32,De],[34,We],[27,me],[38,sr],[39,Be]]),mr=qn(t.pcgStepBeta,[[31,mt],[32,De],[35,We],[28,me],[39,Be]]),Ot=async rn=>{if(rn.length===0)return;const cn=rn.map(Vn=>Vn.buf.mapAsync(GPUMapMode.READ,0,Vn.bytes)),ie=(await Promise.allSettled(cn)).find(Vn=>Vn.status==="rejected");try{if(ie)throw ie.reason;for(const Vn of rn)Vn.dst.set(new Float32Array(Vn.buf.getMappedRange(0,Vn.bytes)))}finally{for(const Vn of rn)try{Vn.buf.unmap()}catch{}}},z=rn=>{if(r!==0){for(let cn=0;cn<r;cn++)rn[cn]=J[cn];if(F>0){for(let cn=0;cn<e.numCameras;cn++){const On=P[cn].length;if(On===0)continue;const ie=A[cn];for(let Vn=0;Vn<On;Vn++)rn[ie+Vn]=0}for(let cn=0;cn<F;cn++){const On=T[cn],ie=P[On].length,Vn=A[On],Pe=cn*Lt;for(let Dn=0;Dn<ie;Dn++)rn[Vn+Dn]+=xn[Pe+Dn]}}}},J=new Float32Array(Math.max(1,r)),an=new Float32Array(Math.max(1,r)),xn=new Float32Array(Math.max(1,F*Lt)),Pn=new Float32Array(Math.max(1,F*yr)),mn=new Float32Array(Math.max(1,b)),Sn=new Float32Array(j*4),_n=new Float32Array(j*4),dn=new Float32Array(i*4),Ln=new Float64Array(r),q=new Float64Array(r),$=new Float64Array(r),tn=new Float64Array(r),vn=new Float64Array(r),Q=new Float64Array(r),Mn=new Float64Array(r),sn=new Float64Array(b),pn=new Float64Array(b),An=new Float64Array(e.numImages*6),Fn=new Uint8Array(e.numImages),zn=new Float64Array(h),en=new Float64Array(h),hn=new Float64Array(e.numCameras*Rn),Hn=new Uint8Array(e.numCameras),Gn=async()=>{Gi(e,B,V,D,Z,K,oe,X,i,Y,W,M,ue),n.queue.writeBuffer(ne,0,oe),n.queue.writeBuffer(Zn,0,ue),n.queue.writeBuffer(G,0,Xn);const rn=n.createCommandEncoder(),cn=rn.beginComputePass();cn.setPipeline(t.evalObs.pipeline),cn.setBindGroup(0,zt),cn.dispatchWorkgroups(w),cn.end(),rn.copyBufferToBuffer(fe,0,un,0,w*16);const On=rn.beginComputePass();On.setPipeline(t.reducePoints.pipeline),On.setBindGroup(0,lr),On.dispatchWorkgroups(O),r>0&&e.numImages>0&&(On.setPipeline(t.buildPoseBlocks.pipeline),On.setBindGroup(0,Hr),On.dispatchWorkgroups(e.numImages)),r>0&&F>0&&(On.setPipeline(t.buildCamBlocksChunked.pipeline),On.setBindGroup(0,Wr),On.dispatchWorkgroups(F)),r>0&&(e.numImages>0&&(On.setPipeline(t.reducePoses.pipeline),On.setBindGroup(0,Wt),On.dispatchWorkgroups(e.numImages)),F>0&&(On.setPipeline(t.reduceCamsChunked.pipeline),On.setBindGroup(0,Kt),On.dispatchWorkgroups(F))),On.end(),rn.copyBufferToBuffer(fe,0,at,0,O*16);const ie=[{buf:un,bytes:w*16,dst:Sn},{buf:at,bytes:O*16,dst:_n}];r>0&&(rn.copyBufferToBuffer(Ce,0,kt,0,r*4),ie.push({buf:kt,bytes:r*4,dst:an}),rn.copyBufferToBuffer(qe,0,bt,0,r*4),ie.push({buf:bt,bytes:r*4,dst:J}),F>0&&(rn.copyBufferToBuffer(ir,0,St,0,F*yr*4),ie.push({buf:St,bytes:F*yr*4,dst:Pn}),rn.copyBufferToBuffer(Et,0,nt,0,F*Lt*4),ie.push({buf:nt,bytes:F*Lt*4,dst:xn}))),n.queue.submit([rn.finish()]),await Ot(ie);let Vn=0,Pe=0,Dn=0;for(let Tn=0;Tn<w;Tn++)Vn+=Sn[Tn*4],Pe+=Sn[Tn*4+1],Dn+=Sn[Tn*4+3];if(!Number.isFinite(Vn))return null;let ae=0;for(let Tn=0;Tn<O;Tn++){const kn=_n[Tn*4+2];kn>ae&&(ae=kn)}if(r>0){for(let Tn=0;Tn<r;Tn++)q[Tn]=an[Tn];if(F>0){zn.fill(0);for(let Tn=0;Tn<F;Tn++){const kn=T[Tn],Fe=P[kn].length,it=_[kn],je=Tn*yr;let Je=0;for(let Ne=0;Ne<Fe;Ne++)for(let ze=0;ze<=Ne;ze++)zn[it+Ne*Fe+ze]+=Pn[je+Je],Je+=1}for(let Tn=0;Tn<e.numCameras;Tn++){const kn=P[Tn].length;if(kn===0)continue;const Fe=A[Tn],it=_[Tn];for(let je=0;je<kn;je++)q[Fe+je]=zn[it+je*kn+je]}}z(Ln);for(let Tn=0;Tn<r;Tn++){const kn=Math.abs(Ln[Tn]);kn>ae&&(ae=kn)}}return{cost:Vn,meanErr:Dn>0?Pe/Dn:0,maxGrad:ae}},Nn=()=>{pn.set(sn);for(let rn=0;rn<e.numImages;rn++){const cn=p[rn];if(cn===0)continue;const On=d[rn],ie=y[rn];for(let Vn=0;Vn<cn;Vn++){const Pe=pn[ie+Vn*cn+Vn]+$[On+Vn];Mn[On+Vn]=Pe>1e-12&&Number.isFinite(Pe)?1/Pe:Mn[On+Vn]}Fn[rn]=ko(pn,ie,An,rn*6,cn,$,On)?1:0}if(zn.length>0){en.set(zn);for(let rn=0;rn<e.numCameras;rn++){const cn=P[rn].length;if(cn===0)continue;const On=A[rn],ie=_[rn];Hn[rn]=ko(en,ie,hn,rn*Rn,cn,$,On)?1:0}}},Cn=async()=>{let rn=0;for(let Dn=0;Dn<r;Dn++){const ae=q[Dn]+$[Dn];Mn[Dn]=ae>1e-12?1/ae:1;const Tn=Math.abs(vn[Dn]);if(!Number.isFinite(Tn))return-1;Tn>rn&&(rn=Tn)}if(rn===0)return Q.fill(0),0;let cn=0;for(let Dn=0;Dn<r;Dn++){const ae=vn[Dn]/rn;cn+=ae*ae}const On=rn*Math.sqrt(cn);if(!Number.isFinite(On)||On<=1e-12)return Q.fill(0),0;const ie=1/On;for(let Dn=0;Dn<r;Dn++){const ae=vn[Dn]*ie;J[Dn]=ae,dt[Dn*4]=0,dt[Dn*4+1]=ae,dt[Dn*4+2]=0,dt[Dn*4+3]=$[Dn]}Nn();const Vn=Di(e.numImages,e.numCameras,l,Fn,pn,An,Hn,en,hn,Mn,ar,et);S>0&&(ut(n,Ct,ar.subarray(0,S*4)),ut(n,Ht,et.subarray(0,Math.max(4,Vn))));const Pe=Eo*Eo;cr.fill(0),cr[3]=Pe,ut(n,De,cr),ut(n,We,dt.subarray(0,r*4)),ut(n,sr,J.subarray(0,r)),ve[0]=O,ve[1]=1,ve[2]=1,ve[3]=0,ve[4]=e.numImages,ve[5]=1,ve[6]=1,ve[7]=0,ve[8]=F,ve[9]=1,ve[10]=1,ve[11]=0,ve[12]=k,ve[13]=1,ve[14]=1,ve[15]=e.numImages,ut(n,Be,ve);for(let Dn=0;Dn<ro;Dn+=Fo){const ae=Math.min(Fo,ro-Dn),Tn=n.createCommandEncoder(),kn=Tn.beginComputePass();Dn===0&&(kn.setPipeline(t.pcgInitSetup.pipeline),kn.setBindGroup(0,Re),kn.dispatchWorkgroups(1),k>0&&(kn.setPipeline(t.pcgApplyBlocks.pipeline),kn.setBindGroup(0,lt),kn.dispatchWorkgroupsIndirect(Be,48)),kn.setPipeline(t.pcgInitDot.pipeline),kn.setBindGroup(0,Zt),kn.dispatchWorkgroups(1));for(let Fe=0;Fe<ae;Fe++)kn.setPipeline(t.schurMatVecPoints.pipeline),kn.setBindGroup(0,Kr),kn.dispatchWorkgroupsIndirect(Be,0),e.numImages>0&&(kn.setPipeline(t.reducePoses.pipeline),kn.setBindGroup(0,Wt),kn.dispatchWorkgroupsIndirect(Be,16)),F>0&&(kn.setPipeline(t.reduceCamsChunked.pipeline),kn.setBindGroup(0,Kt),kn.dispatchWorkgroupsIndirect(Be,32)),kn.setPipeline(t.pcgFoldApAndDot.pipeline),kn.setBindGroup(0,Sr),kn.dispatchWorkgroups(1),kn.setPipeline(t.pcgStepPrimal.pipeline),kn.setBindGroup(0,ur),kn.dispatchWorkgroups(1),k>0&&(kn.setPipeline(t.pcgApplyBlocks.pipeline),kn.setBindGroup(0,lt),kn.dispatchWorkgroupsIndirect(Be,48)),kn.setPipeline(t.pcgStepBeta.pipeline),kn.setBindGroup(0,mr),kn.dispatchWorkgroups(1);if(kn.end(),Tn.copyBufferToBuffer(De,0,ht,0,32),n.queue.submit([Tn.finish()]),await Ot([{buf:ht,bytes:32,dst:Ke}]),Ke[4]>.5)break}return!Number.isFinite(Ke[7])||Ke[7]>.5?-1:On},jn=c.refineFocalLength||c.refinePrincipalPoint||c.refineExtraParams,Wn=new Uint8Array(e.numCameras);if(jn)for(let rn=0;rn<e.numCameras;rn++)P[rn].length===0||c.constantCamera?.[rn]||Ut(D,rn,e.cameraModel[rn],e.cameraWidth[rn],e.cameraHeight[rn])&&(Wn[rn]=1);let Bn=await Gn();if(!Bn)return null;if(Bn.maxGrad<=s)return{iterations:0,initialCost:In,finalCost:In,numObservations:f,meanReprojErrorPx:wn.meanErr,converged:!0};let En=1e4,ln=2,re=0,xe=0,Le=0,tt=!1;for(;xe<c.maxIterations;){xe+=1,pe[6]=1/En,n.queue.writeBuffer(G,0,Xn);let rn=n.createCommandEncoder(),cn=rn.beginComputePass();cn.setPipeline(t.invertPointsAndRhsObs.pipeline),cn.setBindGroup(0,qr),cn.dispatchWorkgroups(O),r>0&&(e.numImages>0&&(cn.setPipeline(t.buildPoseSchurBlocks.pipeline),cn.setBindGroup(0,Pr),cn.dispatchWorkgroups(e.numImages),cn.setPipeline(t.reducePoses.pipeline),cn.setBindGroup(0,Wt),cn.dispatchWorkgroups(e.numImages)),F>0&&(cn.setPipeline(t.reduceCamsChunked.pipeline),cn.setBindGroup(0,Kt),cn.dispatchWorkgroups(F))),cn.end(),rn.copyBufferToBuffer(fe,0,un,0,O*16);const On=[{buf:un,bytes:O*16,dst:Sn}];r>0&&(b>0&&(rn.copyBufferToBuffer(xr,0,Ft,0,b*4),On.push({buf:Ft,bytes:b*4,dst:mn})),rn.copyBufferToBuffer(qe,0,bt,0,r*4),On.push({buf:bt,bytes:r*4,dst:J}),F>0&&(rn.copyBufferToBuffer(Et,0,nt,0,F*Lt*4),On.push({buf:nt,bytes:F*Lt*4,dst:xn}))),n.queue.submit([rn.finish()]),await Ot(On);let ie=!1;for(let fn=0;fn<O;fn++)if(Sn[fn*4+3]>.5){ie=!0;break}if(ie){if(re+=1,En/=ln,ln*=2,re>=10||En<1e-32)break;continue}if(r>0){if(b>0)for(let fn=0;fn<b;fn++)sn[fn]=mn[fn];z(tn);for(let fn=0;fn<r;fn++)$[fn]=pr(q[fn])/En,vn[fn]=-Ln[fn]+tn[fn]}const Vn=r===0?0:await Cn();if(Vn<0){if(re+=1,En/=ln,ln*=2,re>=10||En<1e-32)break;continue}pe[8]=Vn,n.queue.writeBuffer(G,0,Xn),rn=n.createCommandEncoder(),cn=rn.beginComputePass(),cn.setPipeline(t.backSubstituteX.pipeline),cn.setBindGroup(0,fr),cn.dispatchWorkgroups(O),cn.setPipeline(t.evalModelChange.pipeline),cn.setBindGroup(0,wr),cn.dispatchWorkgroups(w),cn.end(),rn.copyBufferToBuffer(fe,0,at,0,w*16);const Pe=[{buf:at,bytes:w*16,dst:_n}],Dn=r>0&&Vn>0;Dn&&(rn.copyBufferToBuffer(We,0,At,0,r*16),Pe.push({buf:At,bytes:r*16,dst:dt})),n.queue.submit([rn.finish()]),await Ot(Pe);let ae=!1;if(Dn)for(let fn=0;fn<r;fn++){const Yn=dt[fn*4]*Vn;if(!Number.isFinite(Yn)){ae=!0;break}Q[fn]=Yn}else r>0&&Q.fill(0);let Tn=0,kn=0;if(!ae)for(let fn=0;fn<w;fn++){if(_n[fn*4+3]>.5){ae=!0;break}Tn+=_n[fn*4],kn+=_n[fn*4+1]}if(ae){if(re+=1,En/=ln,ln*=2,re>=10||En<1e-32)break;continue}re=0;const Fe=-(Tn+.5*kn);nn.set(B),gn.set(V),Qn.set(D);for(let fn=0;fn<e.numImages;fn++){if(!a[fn])continue;const Yn=fn*6,Ge=u[Yn],st=u[Yn+1],we=u[Yn+2],Kn=Ge>=0?Q[Ge]:0,se=st>=0?Q[st]:0,$n=we>=0?Q[we]:0;(Kn!==0||se!==0||$n!==0)&&po(Kn,se,$n,B,fn*9,nn,fn*9);const te=u[Yn+3],de=u[Yn+4],Te=u[Yn+5];te>=0&&(gn[fn*3]+=Q[te]),de>=0&&(gn[fn*3+1]+=Q[de]),Te>=0&&(gn[fn*3+2]+=Q[Te])}for(let fn=0;fn<e.numCameras;fn++){const Yn=P[fn];for(let Ge=0;Ge<Yn.length;Ge++){const st=Yn[Ge],we=v[fn*Rn+st];we>=0&&(Qn[fn*Rn+st]+=Q[we])}}let it=!1;if(jn){for(let fn=0;fn<e.numCameras;fn++)if(!(P[fn].length===0||c.constantCamera?.[fn]||Wn[fn])&&Ut(Qn,fn,e.cameraModel[fn],e.cameraWidth[fn],e.cameraHeight[fn])){it=!0;break}}if(it){if(En/=ln,ln*=2,En<1e-32)break;continue}Yo(e,nn,gn,Qn,Z,K,oe),n.queue.writeBuffer(ne,0,oe),rn=n.createCommandEncoder(),cn=rn.beginComputePass(),cn.setPipeline(t.evalTrialCost.pipeline),cn.setBindGroup(0,Ee),cn.dispatchWorkgroups(w),cn.end(),rn.copyBufferToBuffer(fe,0,un,0,w*16),n.queue.submit([rn.finish()]),await Ot([{buf:un,bytes:w*16,dst:Sn}]);let je=0,Je=!1;for(let fn=0;fn<w;fn++){if(Sn[fn*4+3]>.5){Je=!0;break}je+=Sn[fn*4]}if(Je||!Number.isFinite(je)){if(En/=ln,ln*=2,En<1e-32)break;continue}const Ne=Bn.cost-je,ze=Fe>0?Ne/Fe:-1;if(ze>.001){const fn=n.createCommandEncoder();fn.copyBufferToBuffer(He,0,It,0,i*16),n.queue.submit([fn.finish()]),await Ot([{buf:It,bytes:i*16,dst:dn}]);let Yn=!0;for(let Kn=0;Kn<i;Kn++){const se=X[Kn*3]+dn[Kn*4],$n=X[Kn*3+1]+dn[Kn*4+1],te=X[Kn*3+2]+dn[Kn*4+2];if(!Number.isFinite(se)||!Number.isFinite($n)||!Number.isFinite(te)){Yn=!1;break}ee[Kn*3]=se,ee[Kn*3+1]=$n,ee[Kn*3+2]=te}if(!Yn)return null;Le+=1,B.set(nn),V.set(gn),D.set(Qn),X.set(ee);const Ge=Math.abs(Ne)<=c.functionTolerance*Math.max(1e-12,Bn.cost);if(Ge||xe>=c.maxIterations){Ge&&(tt=!0);break}if(Bn=await Gn(),!Bn)return null;const st=2*ze-1,we=Math.max(1/3,1-st*st*st);if(En=Math.min(En/we,1e16),ln=2,Bn.maxGrad<=s){tt=!0;break}}else if(En/=ln,ln*=2,En<1e-32)break}const Oe=new Float64Array(U);if(Le>0){for(let rn=0;rn<e.numImages;rn++){if(!a[rn])continue;const cn=rn*9,On=rn*3;Oe[On]=V[On]-(B[cn]*Y+B[cn+1]*W+B[cn+2]*M),Oe[On+1]=V[On+1]-(B[cn+3]*Y+B[cn+4]*W+B[cn+5]*M),Oe[On+2]=V[On+2]-(B[cn+6]*Y+B[cn+7]*W+B[cn+8]*M)}e.rotation.set(B),e.translation.set(Oe),jn&&(e.cameraParams.set(D),e.raysDirty=!0);for(let rn=0;rn<i;rn++){const cn=g[rn]*3;e.xyz[cn]=X[rn*3],e.xyz[cn+1]=X[rn*3+1],e.xyz[cn+2]=X[rn*3+2]}}const Ze=Oo(e,l,B,Oe,D,X);return{iterations:xe,initialCost:In,finalCost:Ze.cost,numObservations:f,meanReprojErrorPx:Ze.meanErr,converged:tt}}catch{return null}finally{for(const G of ye)try{G.destroy()}catch{}}}const Nr=.55,Tr=.65,jo=4,Ur=jo*jo,rr=new Float64Array(2);function Yi(n){return{cameraModel:n.cameraModel.slice(),cameraColmapModelId:n.cameraColmapModelId.slice(),cameraParams:n.cameraParams.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),xyz:n.xyz.slice()}}function Fr(n,e){n.cameraModel.set(e.cameraModel),n.cameraColmapModelId.set(e.cameraColmapModelId),n.cameraParams.set(e.cameraParams),n.rotation.set(e.rotation),n.translation.set(e.translation),n.xyz.set(e.xyz),n.raysDirty=!0}function Xi(n){const e=new Int32Array(n.numCameras),o=new Int32Array(n.numCameras),c=new Int32Array(n.numCameras);for(let x=0;x<n.numImages;x++)n.registered[x]&&(c[n.imageCamera[x]]+=1);let t=0;for(let x=0;x<n.numKeypoints;x++){const P=n.pointOf[x];if(P<0||!n.alive[P])continue;const v=n.imageOf[x];n.registered[v]&&(t+=1)}const s=n.numCameras,l=new Float64Array(s),g=new Float64Array(s),i=new Float64Array(s),f=new Float64Array(s);for(let x=0;x<s;x++){const[,,P,v]=Bt(n.cameraParams,x,n.cameraModel[x]);l[x]=P,g[x]=v,i[x]=1/Math.max(1,n.cameraWidth[x]*.5),f[x]=1/Math.max(1,n.cameraHeight[x]*.5)}const r=Nr*Nr,a=Tr*Tr,m=new Int32Array(t),u=new Int32Array(t),d=new Int32Array(t),p=new Uint8Array(t),y=new Uint8Array(t);let b=0;for(let x=0;x<n.numKeypoints;x++){const P=n.pointOf[x];if(P<0||!n.alive[P])continue;const v=n.imageOf[x];if(!n.registered[v])continue;const A=n.imageCamera[v],_=(n.xy[x*2]-l[A])*i[A],h=(n.xy[x*2+1]-g[A])*f[A],L=_*_+h*h,N=L<r?1:0,T=L>=a?1:0;m[b]=x,u[b]=P,d[b]=A,p[b]=N,y[b]=T,e[A]+=1,o[A]+=T,b+=1}return{kps:m,pts:u,cams:d,isInner:p,isOuter:y,camObsCount:e,camOuterCount:o,camRegCount:c}}function oo(n,e,o){const c=new Uint8Array(n.numCameras);for(const y of o)c[y]=1;const t=new Map,s=new Float64Array(n.numCameras),l=new Int32Array(n.numCameras),g=new Float64Array(n.numCameras),i=new Int32Array(n.numCameras),f=new Float64Array(n.numCameras),r=new Int32Array(n.numCameras);for(const y of o)t.set(y,[]);const a=n.rotation,m=n.translation,u=n.xyz,d=n.xy;for(let y=0;y<e.kps.length;y++){const b=e.cams[y];if(!c[b])continue;const x=e.kps[y],P=e.pts[y],v=n.imageOf[x],A=v*9,_=v*3,h=P*3,L=u[h],N=u[h+1],T=u[h+2],F=a[A]*L+a[A+1]*N+a[A+2]*T+m[_],R=a[A+3]*L+a[A+4]*N+a[A+5]*T+m[_+1],w=a[A+6]*L+a[A+7]*N+a[A+8]*T+m[_+2];if(!(w>Se)||!wt(n.cameraParams,b,n.cameraModel[b],F,R,w,rr,0))continue;const O=rr[0]-d[x*2],j=rr[1]-d[x*2+1],E=O*O+j*j;if(!Number.isFinite(E))continue;const S=E>Ur?Ur:E;s[b]+=S,l[b]+=1,t.get(b).push(Math.sqrt(E)),e.isInner[y]&&(g[b]+=S,i[b]+=1),e.isOuter[y]&&(f[b]+=S,r[b]+=1)}const p=new Map;for(const y of o){const b=t.get(y),x=l[y],P=i[y],v=r[y];let A=1/0;b.length>0&&(b.sort((h,L)=>h-L),A=b[b.length>>1]);const _=s[y];p.set(y,{validObs:x,sse:_,rmsPx:x>0?Math.sqrt(_/x):1/0,medPx:A,innerValidObs:P,innerRmsPx:P>0?Math.sqrt(g[y]/P):1/0,outerValidObs:v,outerRmsPx:v>0?Math.sqrt(f[y]/v):1/0})}return p}function qi(n,e,o){const c=[],t=n.rotation;for(let s=0;s<n.numImages;s++){if(!n.registered[s]||n.imageCamera[s]!==o)continue;const l=s*9;let g=0;for(let f=0;f<9;f++)g+=t[l+f]*e[l+f];const i=Math.max(-1,Math.min(1,.5*(g-1)));c.push(Math.acos(i)*180/Math.PI)}return c.length===0?0:(c.sort((s,l)=>s-l),c[c.length>>1])}function xt(n){switch(n){case on.SIMPLE_PINHOLE:return"SIMPLE_PINHOLE";case on.PINHOLE:return"PINHOLE";case on.SIMPLE_RADIAL:return"SIMPLE_RADIAL";case on.RADIAL:return"RADIAL";case on.OPENCV:return"OPENCV";case on.FULL_OPENCV:return"FULL_OPENCV"}}function Hi(n){const e=n.numCameras,o=new Int32Array(e),c=new Int32Array(e),t=new Int32Array(e),s=new Int32Array(e),l=new Int32Array(e),g=new Int32Array(e),i=new Float64Array(e),f=new Float64Array(e),r=new Float64Array(e),a=new Float64Array(e),m=new Float64Array(e),u=new Float64Array(e),d=new Float64Array(e);for(let j=0;j<e;j++){const[,,E,S]=Bt(n.cameraParams,j,n.cameraModel[j]);a[j]=E,m[j]=S,u[j]=1/Math.max(1,n.cameraWidth[j]*.5),d[j]=1/Math.max(1,n.cameraHeight[j]*.5)}for(let j=0;j<n.numImages;j++)n.registered[j]&&(o[n.imageCamera[j]]+=1);const p=n.rotation,y=n.translation,b=n.xyz,x=n.xy,P=n.alive,v=n.registered,A=n.pointOf,_=n.imageOf,h=n.imageCamera,L=n.cameraModel,N=n.cameraParams,T=Nr*Nr,F=Tr*Tr;for(let j=0;j<n.numKeypoints;j++){const E=A[j];if(E<0||!P[E])continue;const S=_[j];if(!v[S])continue;const C=h[S],k=x[j*2],I=x[j*2+1],B=(k-a[C])*u[C],U=(I-m[C])*d[C],D=B*B+U*U,X=D>=F;c[C]+=1,X&&(t[C]+=1);const Y=S*9,W=S*3,M=E*3,V=b[M],Z=b[M+1],K=b[M+2],wn=p[Y]*V+p[Y+1]*Z+p[Y+2]*K+y[W],In=p[Y+3]*V+p[Y+4]*Z+p[Y+5]*K+y[W+1],nn=p[Y+6]*V+p[Y+7]*Z+p[Y+8]*K+y[W+2];if(!(nn>Se)||!wt(N,C,L[C],wn,In,nn,rr,0))continue;const gn=rr[0]-k,Qn=rr[1]-I,ee=gn*gn+Qn*Qn;if(!Number.isFinite(ee))continue;const le=ee>Ur?Ur:ee;i[C]+=le,s[C]+=1,D<T?(f[C]+=le,l[C]+=1):X&&(r[C]+=le,g[C]+=1)}const R=new Float64Array(e),w=new Float64Array(e),O=new Float64Array(e);for(let j=0;j<e;j++)R[j]=s[j]>0?Math.sqrt(i[j]/s[j]):1/0,w[j]=l[j]>0?Math.sqrt(f[j]/l[j]):1/0,O[j]=g[j]>0?Math.sqrt(r[j]/g[j]):1/0;return{camRegCount:o,camObsCount:c,camOuterCount:t,validObs:s,rmsPx:R,innerValidObs:l,innerRmsPx:w,outerValidObs:g,outerRmsPx:O}}async function Wi(n,e,o,c={}){const t=c.maxModelKind??on.OPENCV,s=c.minRegisteredImages??10,l=c.minObservations??500,g=c.allowPromoteFromPinhole??!1,i=c.maxTiers??2,f=c.minPreScreenOuterRmsPx??.2,r=c.minPreScreenOuterOverInner??1.25,a=c.forcePromoteUpTo,m=c.skipPreScreen??!1,u=c.onLog??(()=>{});let d=null;const p=[];let y=0;for(let b=0;b<i;b++){const x=[];let P=null;if(d===null){const w=Hi(n);for(let O=0;O<n.numCameras;O++){const j=n.cameraModel[O];if(!g&&(j===on.SIMPLE_PINHOLE||j===on.PINHOLE))continue;const E=Po(j,t);if(E===null||w.camRegCount[O]<s||w.camObsCount[O]<l)continue;const S=Math.max(60,Math.ceil(.1*w.camObsCount[O]));if(!(w.camOuterCount[O]<S)){if(!m&&!(a!==void 0&&j<a)){const C=w.innerRmsPx[O],k=w.outerRmsPx[O],I=w.innerValidObs[O]>=30&&C>1e-9;if(!(k>=f&&(!I||k>=C*r))){const U=I?(k/C).toFixed(3):"n/a";u(`Progressive camera pre-screen skip cam ${O}: ${xt(j)} -> ${xt(E)} (rms=${w.rmsPx[O].toFixed(3)}px, inner=${C.toFixed(3)}px, outer=${k.toFixed(3)}px, ratio=${U})`);continue}}x.push({camIdx:O,fromKind:j,toKind:E})}}if(x.length===0)break;d=Xi(n)}else{const w=[];for(let j=0;j<n.numCameras;j++){const E=n.cameraModel[j];if(!g&&(E===on.SIMPLE_PINHOLE||E===on.PINHOLE))continue;const S=Po(E,t);if(S===null||d.camRegCount[j]<s||d.camObsCount[j]<l)continue;const C=Math.max(60,Math.ceil(.1*d.camObsCount[j]));d.camOuterCount[j]<C||w.push({camIdx:j,fromKind:E,toKind:S})}if(w.length===0)break;const O=oo(n,d,w.map(j=>j.camIdx));for(const j of w){if(!m&&!(a!==void 0&&j.fromKind<a)){const E=O.get(j.camIdx),S=E.innerValidObs>=30&&E.innerRmsPx>1e-9;if(!(E.outerRmsPx>=f&&(!S||E.outerRmsPx>=E.innerRmsPx*r))){const k=S?(E.outerRmsPx/E.innerRmsPx).toFixed(3):"n/a";u(`Progressive camera pre-screen skip cam ${j.camIdx}: ${xt(j.fromKind)} -> ${xt(j.toKind)} (rms=${E.rmsPx.toFixed(3)}px, inner=${E.innerRmsPx.toFixed(3)}px, outer=${E.outerRmsPx.toFixed(3)}px, ratio=${k})`);continue}}x.push(j)}if(x.length===0)break;P=O}const v=d,A=P??oo(n,v,x.map(w=>w.camIdx));y+=1;const _=new Float64Array(n.numCameras);for(const w of x)_[w.camIdx]=Bt(n.cameraParams,w.camIdx,w.fromKind)[0];const h=Yi(n);for(const w of x)wo(n.cameraParams,w.camIdx,w.fromKind,w.toKind),n.cameraModel[w.camIdx]=w.toKind;n.raysDirty=!0;const L={refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,maxIterations:20,functionTolerance:1e-6,gradientTolerance:1e-5},T=await e(o,L)!==null,F=(w,O)=>{if(!O){for(const S of w){const C=A.get(S.camIdx);u(`Progressive camera reject cam ${S.camIdx}: ${xt(S.fromKind)} -> ${xt(S.toKind)} (baseRms=${C.rmsPx.toFixed(3)}, baseOuter=${C.outerRmsPx.toFixed(3)}, reason=ba-failed)`)}return[]}const j=oo(n,v,w.map(S=>S.camIdx)),E=[];for(const S of w){const C=S.camIdx,k=n.cameraWidth[C],I=n.cameraHeight[C],B=A.get(C),U=j.get(C),D=qi(n,h.rotation,C),X=2*U.validObs,Y=Or[S.toKind].numParams-Or[S.fromKind].numParams,W=X>0?X*Math.log(Math.max(U.sse,1e-12)/Math.max(B.sse,1e-12))+Y*Math.log(Math.max(2,X)):1/0,M=nn=>{u(`Progressive camera reject cam ${C}: ${xt(S.fromKind)} -> ${xt(S.toKind)} (rms ${B.rmsPx.toFixed(3)} -> ${U.rmsPx.toFixed(3)}px, outer ${B.outerRmsPx.toFixed(3)} -> ${U.outerRmsPx.toFixed(3)}px, dBIC=${Number.isFinite(W)?W.toFixed(1):"inf"}, poseShift=${Number.isFinite(D)?D.toFixed(3):"inf"}°, reason=${nn})`)};if(Ut(n.cameraParams,C,S.toKind,k,I,.25,5,.65)){M("bogus-params");continue}if(!ri(n.cameraParams,C,S.toKind,k,I)){M("non-monotonic-distortion");continue}if(B.validObs===0||U.validObs<B.validObs*.995){M("obs-retention");continue}const V=_[C],[Z]=Bt(n.cameraParams,C,S.toKind);if(!(V>0)||!Number.isFinite(Z)||Math.abs(Z-V)/V>.15){M("focal-drift");continue}if(!Number.isFinite(D)||D>1.5){M("pose-shift");continue}if(U.medPx>B.medPx*1.01){M("median-regression");continue}if(!(W<-20)){M("bic");continue}const K=S.toKind===on.OPENCV?.05:.04,wn=U.rmsPx<=B.rmsPx*(1-K),In=B.outerValidObs>0&&U.outerValidObs>=B.outerValidObs*.99&&U.outerRmsPx<=B.outerRmsPx*(1-.07)&&U.rmsPx<=B.rmsPx*(1-.025);if(!wn&&!In){M("rms-drop");continue}E.push({camIdx:C,fromKind:S.fromKind,toKind:S.toKind,baseRmsPx:B.rmsPx,afterRmsPx:U.rmsPx,baseOuterRmsPx:B.outerRmsPx,afterOuterRmsPx:U.outerRmsPx,deltaBic:W,medianPoseShiftDeg:D})}return E};let R=F(x,T);if(R.length===0){Fr(n,h);break}if(R.length<x.length){Fr(n,h);const w=new Set(R.map(E=>E.camIdx)),O=x.filter(E=>w.has(E.camIdx));for(const E of O)wo(n.cameraParams,E.camIdx,E.fromKind,E.toKind),n.cameraModel[E.camIdx]=E.toKind;n.raysDirty=!0;const j=await e(o,L);if(R=F(O,j!==null),R.length===0){Fr(n,h);break}if(R.length<O.length){Fr(n,h);break}}for(const w of R)n.cameraColmapModelId[w.camIdx]=ei(w.toKind),p.push(w),u(`Progressive camera upgrade cam ${w.camIdx}: ${xt(w.fromKind)} -> ${xt(w.toKind)} (rms ${w.baseRmsPx.toFixed(3)} -> ${w.afterRmsPx.toFixed(3)}px, outer ${w.baseOuterRmsPx.toFixed(3)} -> ${w.afterOuterRmsPx.toFixed(3)}px, dBIC=${w.deltaBic.toFixed(1)}, poseShift=${w.medianPoseShiftDeg.toFixed(3)}°)`);n.raysDirty=!0}return{promotions:p,tiersTried:y}}function io(n,e,o,c){const t=o*9,s=c*9,l=o*3,g=c*3,i=n[s]*e[g]+n[s+3]*e[g+1]+n[s+6]*e[g+2],f=n[s+1]*e[g]+n[s+4]*e[g+1]+n[s+7]*e[g+2],r=n[s+2]*e[g]+n[s+5]*e[g+1]+n[s+8]*e[g+2],a=e[l]-(n[t]*i+n[t+1]*f+n[t+2]*r),m=e[l+1]-(n[t+3]*i+n[t+4]*f+n[t+5]*r),u=e[l+2]-(n[t+6]*i+n[t+7]*f+n[t+8]*r),d=Math.abs(a),p=Math.abs(m),y=Math.abs(u);let b=0,x=d;return p>x&&(x=p,b=1),y>x&&(x=y,b=2),{maxAbs:x,argMax:b,norm:Math.hypot(a,m,u)}}function Pt(n,e,o,c,t,s){const l=new Uint8Array(n),g=[],i=new Map;for(let u=0;u<n;u++){if(!o[u])continue;const d=e[u];if(d<0)continue;let p=i.get(d);p||(p=[],i.set(d,p)),p.push(u)}const f=s instanceof Int32Array,r=s!==void 0&&(f?s.length>0:s.size>0),a=u=>{if(u.length===0)return null;let d=u[0].norm;if(u.length>1){const x=u.map(v=>v.norm).sort((v,A)=>v-A),P=x.length>>>1;d=(x.length&1)===1?x[P]:.5*(x[P-1]+x[P])}const p=Math.max(1e-6,d*.25);let y=u[0],b=y.cov*Math.min(1,y.norm/p);for(let x=1;x<u.length;x++){const P=u[x],v=P.cov*Math.min(1,P.norm/p);v>b&&(b=v,y=P)}return{first:y.first,second:y.second,axis:y.axis}},m=new Map;if(r&&!f)for(const[u,d]of s.entries()){if(d<=0)continue;const p=Math.floor(u/n),y=u-p*n;if(p<0||y<0||p>=n||y>=n||p===y||!o[p]||!o[y])continue;const b=e[p];if(b<0||e[y]!==b)continue;const x=io(c,t,y,p);if(x.maxAbs<=1e-9)continue;let P=m.get(b);P||(P=[],m.set(b,P)),P.push({first:p,second:y,axis:x.argMax,cov:d,norm:x.norm})}for(const[u,d]of i.entries()){if(d.length<2)continue;let p=d[0],y=-1,b=0,x=-1;if(r)if(f){const P=[];for(let A=0;A<d.length;A++){const _=d[A];for(let h=A+1;h<d.length;h++){const L=d[h],N=io(c,t,L,_);if(N.maxAbs<=1e-9)continue;const T=_*n+L,F=s[T];F>0?P.push({first:_,second:L,axis:N.argMax,cov:F,norm:N.norm}):N.norm*1e-6>x&&(x=N.norm*1e-6,p=_,y=L,b=N.argMax)}}const v=a(P);v&&(p=v.first,y=v.second,b=v.axis)}else{const P=m.get(u),v=P?a(P):null;v&&(p=v.first,y=v.second,b=v.axis)}if(y<0){p=d[0];for(let P=1;P<d.length;P++){const v=d[P],A=io(c,t,v,p);if(A.maxAbs>1e-9){y=v,b=A.argMax;break}}}l[p]=1,y>=0&&g.push({image:y,axis:b})}return{constantPose:l,fixedTranslation:g}}function Xo(n,e,o,c,t,s){return Pt(n,e,o,c,t,s)}const Ki=6,Zi=3,so=12,Xr=12;function Dr(n){return{cameraModel:n.cameraModel.slice(),cameraColmapModelId:n.cameraColmapModelId.slice(),cameraParams:n.cameraParams.slice(),registered:n.registered.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),pointOf:n.pointOf.slice(),pointCount:n.pointCount,xyz:n.xyz.slice(),rgb:n.rgb.slice(),hasColor:n.hasColor.slice(),alive:n.alive.slice()}}function Tt(n,e){n.cameraModel.set(e.cameraModel),n.cameraColmapModelId.set(e.cameraColmapModelId),n.cameraParams=e.cameraParams.slice(),n.registered=e.registered.slice(),n.rotation=e.rotation.slice(),n.translation=e.translation.slice(),n.pointOf=e.pointOf.slice(),n.pointCount=e.pointCount,n.xyz=e.xyz.slice(),n.rgb=e.rgb.slice(),n.hasColor=e.hasColor.slice(),n.alive=e.alive.slice(),n.raysDirty=!0}function Ji(n,e,o){const c=e*Rn;if(o===on.SIMPLE_RADIAL){const t=n[c+3];return t===0||!Number.isFinite(t)?null:{k1:t}}if(o===on.RADIAL){const t=n[c+3],s=n[c+4];return t===0&&s===0||!Number.isFinite(t)||!Number.isFinite(s)?null:{k1:t,k2:s}}if(o===on.OPENCV){const t=n[c+4],s=n[c+5],l=n[c+6],g=n[c+7];return t===0&&s===0&&l===0&&g===0||!Number.isFinite(t)||!Number.isFinite(s)||!Number.isFinite(l)||!Number.isFinite(g)?null:{k1:t,k2:s,p1:l,p2:g}}if(o===on.FULL_OPENCV){const t=n[c+4],s=n[c+5],l=n[c+6],g=n[c+7],i=n[c+8],f=n[c+9],r=n[c+10],a=n[c+11];return t===0&&s===0&&l===0&&g===0&&i===0&&f===0&&r===0&&a===0||!Number.isFinite(t)||!Number.isFinite(s)||!Number.isFinite(l)||!Number.isFinite(g)||!Number.isFinite(i)||!Number.isFinite(f)||!Number.isFinite(r)||!Number.isFinite(a)?null:{k1:t,k2:s,p1:l,p2:g,k3:i,k4:f,k5:r,k6:a}}return null}function xo(n){const e=[],o=n.pixelCenterOffset;for(let c=0;c<n.numImages;c++){if(!n.registered[c])continue;const t=c*9,s=c*3,l=n.imageCamera[c],g=n.cameraModel[l],[i,f,r,a]=Bt(n.cameraParams,l,g),m=Ji(n.cameraParams,l,g),u=n.cameraWidth[l],d=n.cameraHeight[l];e.push({uuid:n.imageUuids[c],...u>0&&d>0?{width:u,height:d}:{},R:[[n.rotation[t],n.rotation[t+1],n.rotation[t+2]],[n.rotation[t+3],n.rotation[t+4],n.rotation[t+5]],[n.rotation[t+6],n.rotation[t+7],n.rotation[t+8]]],t:[n.translation[s],n.translation[s+1],n.translation[s+2]],K:{fx:i,fy:f,cx:r-o,cy:a-o},groupKey:String(n.cameraIds[l]),modelKind:g,...m?{distortion:m}:{}})}return e}function qo(n){const e=ot(n),{obsKp:o,ptPtr:c}=e,t=n.pixelCenterOffset,s=new Int32Array(n.numImages).fill(-1),l=[];for(let F=0;F<n.numImages;F++)n.registered[F]&&(s[F]=l.length,l.push(n.imageUuids[F]));let g=0,i=0;for(let F=0;F<n.pointCount;F++){if(!n.alive[F])continue;let R=0;for(let w=c[F];w<c[F+1];w++)s[n.imageOf[o[w]]]>=0&&(R+=1);R<2||(g+=1,i+=R)}const f=new Float64Array(g*3),r=new Uint8Array(g*3),a=new Uint8Array(g),m=new Float32Array(g),u=new Uint32Array(g),d=new Uint32Array(i),p=new Uint32Array(i),y=new Float32Array(i),b=new Float32Array(i),x=new Float64Array(2),{rotation:P,translation:v,cameraParams:A,cameraModel:_,imageCamera:h,xy:L}=n;let N=0,T=0;for(let F=0;F<n.pointCount;F++){if(!n.alive[F])continue;const R=c[F],w=c[F+1];let O=0;for(let I=R;I<w;I++)s[n.imageOf[o[I]]]>=0&&(O+=1);if(O<2)continue;const j=n.xyz[F*3],E=n.xyz[F*3+1],S=n.xyz[F*3+2];f[N*3]=j,f[N*3+1]=E,f[N*3+2]=S,r[N*3]=n.rgb[F*3],r[N*3+1]=n.rgb[F*3+1],r[N*3+2]=n.rgb[F*3+2],a[N]=n.hasColor[F],u[N]=O;let C=0,k=0;for(let I=R;I<w;I++){const B=o[I],U=n.imageOf[B],D=s[U];if(D<0)continue;d[T]=D,p[T]=B-n.imageOffset[U];const X=L[B*2],Y=L[B*2+1];y[T]=X-t,b[T]=Y-t,T+=1;const W=U*9,M=U*3,V=P[W]*j+P[W+1]*E+P[W+2]*S+v[M],Z=P[W+3]*j+P[W+4]*E+P[W+5]*S+v[M+1],K=P[W+6]*j+P[W+7]*E+P[W+8]*S+v[M+2];if(K>Se){const wn=h[U];if(wt(A,wn,_[wn],V,Z,K,x,0)){const In=Math.hypot(x[0]-X,x[1]-Y);Number.isFinite(In)&&(C+=In,k+=1)}}}m[N]=k>0?C/k:0,N+=1}return{pos:f,col:r,colorMask:a,errors:m,viewUuids:l,vcount:u,vcam:d,vkp:p,vx:y,vy:b}}function Ho(n){const e=xo(n);let o=0;for(let l=0;l<n.pointCount;l++)n.alive[l]&&(o+=1);const c=new Float64Array(o*3),t=new Uint8Array(o*3);let s=0;for(let l=0;l<n.pointCount;l++)n.alive[l]&&(c[s*3]=n.xyz[l*3],c[s*3+1]=n.xyz[l*3+1],c[s*3+2]=n.xyz[l*3+2],t[s*3]=n.rgb[l*3],t[s*3+1]=n.rgb[l*3+1],t[s*3+2]=n.rgb[l*3+2],s+=1);return{cameras:e,pos:c,col:t}}function _e(n){let e=0;for(let o=0;o<n.numImages;o++)e+=n.registered[o];return e}function yt(n,e){const o=new Uint8Array(n.numImages);for(let c=0;c<n.numKeypoints;c++){const t=n.pointOf[c];if(t<0||!n.alive[t])continue;const s=n.imageOf[c];n.registered[s]&&(e&&!e[s]||(o[s]=1))}return o}const kr=64;function Xt(n,e){const o=e??ot(n),{obsKp:c,ptPtr:t}=o,{imageOf:s,registered:l,alive:g,pointOf:i}=n,f=n.numImages,r=f<=1024,a=r?new Int32Array(f*f):null,m=r?null:new Map,u=[];for(let d=0;d<n.pointCount;d++){if(!g[d])continue;const p=t[d],y=t[d+1];u.length=0;for(let x=p;x<y;x++){const P=c[x];if(e&&i[P]!==d)continue;const v=s[P];l[v]&&u.push(v)}const b=u.length;if(!(b<2)){if(b>kr){const x=b/kr;for(let P=0;P<kr;P++){const v=u[Math.floor(P*x)];for(let A=P+1;A<kr;A++){const _=u[Math.floor(A*x)];if(v===_)continue;const h=v<_?v:_,L=v<_?_:v,N=h*f+L;a!==null?a[N]+=1:m.set(N,(m.get(N)??0)+1)}}continue}for(let x=0;x<b;x++){const P=u[x];for(let v=x+1;v<b;v++){const A=u[v];if(P===A)continue;const _=P<A?P:A,h=P<A?A:P,L=_*f+h;a!==null?a[L]+=1:m.set(L,(m.get(L)??0)+1)}}}}return a??m}function qt(n,e){const o=new Int32Array(n.numCameras);for(let s=0;s<n.numImages;s++)n.registered[s]&&(e&&!e[s]||(o[n.imageCamera[s]]+=1));let c=!1;for(let s=0;s<n.numCameras;s++)if(o[s]<3){c=!0;break}if(!c)return;const t=new Uint8Array(n.numCameras);for(let s=0;s<n.numCameras;s++)o[s]<3&&(t[s]=1);return t}function or(n){for(let e=0;e<n.numCameras;e++)if(Ut(n.cameraParams,e,n.cameraModel[e],n.cameraWidth[e],n.cameraHeight[e]))return!0;return!1}function zr(n){for(let e=0;e<n.cameraParams.length;e++)if(!Number.isFinite(n.cameraParams[e]))return!0;for(let e=0;e<n.numImages;e++){if(!n.registered[e])continue;const o=e*9;for(let t=0;t<9;t++)if(!Number.isFinite(n.rotation[o+t]))return!0;const c=e*3;for(let t=0;t<3;t++)if(!Number.isFinite(n.translation[c+t]))return!0}for(let e=0;e<n.pointCount;e++){if(!n.alive[e])continue;const o=e*3;if(!Number.isFinite(n.xyz[o])||!Number.isFinite(n.xyz[o+1])||!Number.isFinite(n.xyz[o+2]))return!0}return!1}function $i(n,e,o){const c=n.imageOffset[e],t=n.imageOffset[e+1],s=[],l=[];o.stamp.length<n.pointCount?(o.stamp=new Int32Array(Math.max(n.pointCount,o.stamp.length*2)),o.lastStamp=0):c<t&&c+1<=o.lastStamp&&(o.stamp.fill(0,0,n.pointCount),o.lastStamp=0);const g=o.stamp;for(let i=c;i<t;i++){const f=i+1,r=n.corrPtr[i],a=n.corrPtr[i+1];for(let m=r;m<a;m++){const u=n.corrTarget[m],d=n.imageOf[u];if(!n.registered[d])continue;const p=n.pointOf[u];p<0||!n.alive[p]||g[p]!==f&&(g[p]=f,s.push(i),l.push(p))}}return t>c&&(o.lastStamp=t),{kpIdx:s,ptId:l}}function co(n){let e=n-(n>>>1&1431655765);return e=(e&858993459)+(e>>>2&858993459),(e+(e>>>4)&252645135)*16843009>>>24}function ao(n){let e=(n|n>>>1)&1431655765;return e=(e|e>>>1)&858993459,e=(e|e>>>2)&252645135,e=(e|e>>>4)&16711935,e=(e|e>>>8)&65535,e}function Qi(n,e,o=Xr){const c=1<<Ki,t=new Uint32Array(128),s=[];for(let l=0;l<n.numImages;l++){if(n.registered[l]||e[l]>=Zi)continue;const g=n.imageOffset[l],i=n.imageOffset[l+1],f=n.imageCamera[l],r=Math.max(1,n.cameraWidth[f]||1e3),a=Math.max(1,n.cameraHeight[f]||1e3);let m=0;t.fill(0);for(let p=g;p<i;p++){const y=n.corrPtr[p],b=n.corrPtr[p+1];let x=!1;for(let P=y;P<b;P++){const v=n.corrTarget[P];if(!n.registered[n.imageOf[v]])continue;const A=n.pointOf[v];if(A>=0&&n.alive[A]){x=!0;break}}if(x){m+=1;const P=Math.max(0,Math.min(c-1,Math.floor(c*n.xy[p*2]/r))),v=Math.max(0,Math.min(c-1,Math.floor(c*n.xy[p*2+1]/a)));t[(v<<1)+(P>>>5)]|=1<<(P&31)}}if(m<o)continue;let u=0;for(let p=0;p<128;p++)u+=co(t[p]);let d=u*4096;u=0;for(let p=0;p<32;p++){const y=p*4,b=t[y]|t[y+2],x=t[y+1]|t[y+3],P=ao(b)|ao(x)<<16;t[p]=P,u+=co(P)}d+=u*1024;for(let p=16;p>=2;p>>>=1){u=0;for(let y=0;y<p;y++){const b=ao(t[y*2]|t[y*2+1]);t[y]=b,u+=co(b)}d+=u*p*p}s.push({img:l,tried:e[l]>0,score:d})}return s.sort((l,g)=>l.tried!==g.tried?l.tried?1:-1:g.score-l.score),s.map(l=>l.img)}function Wo(n,e,o,c=Xr){const t=new Int32Array(n.numImages),s=new Int32Array(n.numCameras);for(let i=0;i<n.numImages;i++)n.registered[i]&&(s[n.imageCamera[i]]+=1);const l={stamp:new Int32Array(Math.max(64,n.pointCount)),lastStamp:0};let g=0;for(;;){const i=Qi(n,t,c);let f=!1;for(const r of i){t[r]+=1;const{kpIdx:a,ptId:m}=$i(n,r,l);if(a.length<c)continue;const u=a.length,d=new Float64Array(u*3),p=new Float64Array(u*2);for(let B=0;B<u;B++){const U=m[B]*3;d[B*3]=n.xyz[U],d[B*3+1]=n.xyz[U+1],d[B*3+2]=n.xyz[U+2];const D=a[B]*2;p[B*2]=n.xy[D],p[B*2+1]=n.xy[D+1]}const y=n.imageCamera[r],b=n.cameraModel[y],x=li(d,p,u,n.cameraParams,y,b,so,500,r);if(!x||x.inlierCount<c)continue;const P=n.rotation.slice(r*9,r*9+9),v=n.translation.slice(r*3,r*3+3),A=n.cameraParams.slice(y*Rn,(y+1)*Rn);n.rotation.set(x.R,r*9),n.translation.set(x.t,r*3);const _=new Float64Array(x.inlierCount*3),h=new Float64Array(x.inlierCount*2);let L=0;for(let B=0;B<u;B++)x.inliers[B]&&(_[L*3]=d[B*3],_[L*3+1]=d[B*3+1],_[L*3+2]=d[B*3+2],h[L*2]=p[B*2],h[L*2+1]=p[B*2+1],L+=1);const N=s[y]===0||Ut(n.cameraParams,y,b,n.cameraWidth[y],n.cameraHeight[y]);let T=Io(n,r,_,h,x.inlierCount,N&&e,N&&o,100);if(!T.ok||N&&Ut(n.cameraParams,y,b,n.cameraWidth[y],n.cameraHeight[y]))if(n.rotation.set(P,r*9),n.translation.set(v,r*3),n.cameraParams.set(A,y*Rn),N&&(e||o)){if(n.rotation.set(x.R,r*9),n.translation.set(x.t,r*3),T=Io(n,r,_,h,x.inlierCount,!1,!1,100),!T.ok){n.rotation.set(P,r*9),n.translation.set(v,r*3),n.cameraParams.set(A,y*Rn);continue}}else continue;const F=new Set;for(let B=n.imageOffset[r];B<n.imageOffset[r+1];B++){const U=n.pointOf[B];U>=0&&n.alive[U]&&F.add(U)}const R=so*so,w=r*9,O=r*3,j=new Float64Array(2),E=[];for(let B=0;B<u;B++){const U=d[B*3],D=d[B*3+1],X=d[B*3+2],Y=n.rotation[w]*U+n.rotation[w+1]*D+n.rotation[w+2]*X+n.translation[O],W=n.rotation[w+3]*U+n.rotation[w+4]*D+n.rotation[w+5]*X+n.translation[O+1],M=n.rotation[w+6]*U+n.rotation[w+7]*D+n.rotation[w+8]*X+n.translation[O+2];if(!(M>Se)||!wt(n.cameraParams,y,b,Y,W,M,j,0))continue;const V=j[0]-p[B*2],Z=j[1]-p[B*2+1],K=V*V+Z*Z;K>R||E.push({kp:a[B],p:m[B],errSq:K})}E.sort((B,U)=>B.errSq-U.errSq);const S=new Set,C=new Set(F),k=[];for(let B=0;B<E.length;B++){const U=E[B];n.pointOf[U.kp]>=0||S.has(U.kp)||C.has(U.p)||(S.add(U.kp),C.add(U.p),k.push({kp:U.kp,p:U.p}))}if(k.length<c){n.rotation.set(P,r*9),n.translation.set(v,r*3),n.cameraParams.set(A,y*Rn);continue}n.registered[r]=1,s[y]+=1,n.raysDirty||Lo(n,r);for(let B=0;B<k.length;B++){const U=k[B];n.pointOf[U.kp]=U.p}const I=new Uint8Array(n.numImages);I[r]=1,vo(n,I),g+=1,f=!0;break}if(!f)break}return g}function Ko(n){const e=new Map;for(let o=0;o<n.numImages;o++){const c=n.component[o];if(c<0)continue;let t=e.get(c);t||(t=[],e.set(c,t)),t.push(o)}return[...e.values()]}function Zo(n){const e=new Map;for(let o=0;o<n.numImages;o++){const c=n.component[o];if(c<0)continue;const t=n.imageCamera[o];let s=e.get(t);s||(s=new Set,e.set(t,s)),s.add(c)}for(const o of e.values())if(o.size>1)return!0;return!1}function Gr(n,e,o,c,t,s,l){if(!(n<50)){if(c<Math.floor(o*.5))return`lost over 50% of registered cameras (${o} -> ${c})`;if(e<Math.floor(n*.25))return`lost over 75% of 3D points (${n} -> ${e})`;if(c<=o&&Number.isFinite(t)&&t>0&&Number.isFinite(s)&&s>Math.max(t*2.5+1,l*2))return`reprojection error exploded (${t.toFixed(2)}px -> ${s.toFixed(2)}px)`}}function ns(n,e,o={}){const c=typeof performance<"u"?performance.now():Date.now(),t=go(e);n.maxAngleErrorRad=t.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=t.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=t.maxReprojectionErrorPx;const s=_e(n),l=Ye(n).numPoints,g=Nt(n),i=or(n),f=Dr(n),r=Ko(n),a=(t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams)&&Zo(n),m=a?!1:t.refineFocalLength,u=a?!1:t.refinePrincipalPoint,d=a?!1:t.refineExtraParams,p=Math.max(1,t.numRounds);let y=0,b=!1,x=null,P=0,v;const A=()=>{const R=ot(n);if(R.numLivePoints===0)return;er(n,R);const w=Xt(n,R);if(r.length===0){const O=yt(n),j=new Int32Array(n.numImages).fill(0),E=Pt(n.numImages,j,O,n.rotation,n.translation,w),S={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,existingCsr:R};Qt(n,E,S)}else for(const O of r){const j=new Uint8Array(n.numImages);let E=0;for(const I of O)n.registered[I]&&(j[I]=1,E+=1);if(E<2)continue;const S=yt(n,j),C=Pt(n.numImages,n.component,S,n.rotation,n.translation,w),k={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,includeImages:j,existingCsr:R};Qt(n,C,k)}tr(n,void 0,void 0,R)};for(let R=0;R<p;R++){if(o.signal?.aborted){b=!0;break}const w=R/p,O=1/p;if(o.onProgress?.({phase:"triangulation",round:R+1,totalRounds:p,progress:w+O*.1,message:`Round ${R+1}/${p}: triangulating tracks…`,registeredCameras:_e(n),pointCount:Ye(n).numPoints}),n.corrTarget.length>0&&vo(n),Ye(n).numPoints>0){n.corrTarget.length>0&&(Rr(n),Lr(n),Go(n));for(let C=0;C<t.numInnerIterations;C++){if(o.signal?.aborted){b=!0;break}const k=ot(n),I=k.numLivePoints,B=k.obsKp.length;er(n,k),o.onProgress?.({phase:"refinement",round:R+1,totalRounds:p,progress:w+O*(.2+.6*((C+1)/Math.max(1,t.numInnerIterations))),message:`Round ${R+1}/${p}: bundle adjustment (${C+1}/${t.numInnerIterations})…`,registeredCameras:_e(n),pointCount:I});const U=Xt(n,k);if(r.length===0){const W=yt(n),M=new Int32Array(n.numImages).fill(0),V=Pt(n.numImages,M,W,n.rotation,n.translation,U),Z=qt(n),K={refineFocalLength:m,refinePrincipalPoint:u,refineExtraParams:d,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...Z?{constantCamera:Z}:{},existingCsr:k};Qt(n,V,K)}else for(const W of r){const M=new Uint8Array(n.numImages);let V=0;for(const nn of W)n.registered[nn]&&(M[nn]=1,V+=1);if(V<2)continue;const Z=yt(n,M),K=Pt(n.numImages,n.component,Z,n.rotation,n.translation,U),wn=qt(n,M),In={refineFocalLength:m,refinePrincipalPoint:u,refineExtraParams:d,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...wn?{constantCamera:wn}:{},includeImages:M,existingCsr:k};Qt(n,K,In)}let D=0,X=0;n.corrTarget.length>0&&(D=Rr(n),X=Lr(n,D===0?k:void 0));const Y=D+X+tr(n,void 0,void 0,D===0&&X===0?k:void 0);if(B===0||Y/B<t.minObservationChange)break}}if(b)break;if(t.registerUnposed&&n.corrTarget.length>0&&_e(n)<n.numImages&&(p===1||R<p-1)){o.onProgress?.({phase:"registration",round:R+1,totalRounds:p,progress:w+O*.85,message:"Registering unposed images…",registeredCameras:_e(n),pointCount:Ye(n).numPoints});const C=Wo(n,t.refineFocalLength,t.refineExtraParams,o.minRegInliers??Xr);p===1&&C>0&&A()}if(a){const C=ot(n);if(C.numLivePoints>0){er(n,C);const k=yt(n),I=Xt(n,C),B=Xo(n.numImages,n.component,k,n.rotation,n.translation,I),U=qt(n),D={refineFocalLength:t.refineFocalLength,refinePrincipalPoint:t.refinePrincipalPoint,refineExtraParams:t.refineExtraParams,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...U?{constantCamera:U}:{},existingCsr:C};Qt(n,B,D),tr(n,void 0,void 0,C)}}const E=Ye(n),S=E.numPoints===0?"0 triangulated 3D points":zr(n)?"non-finite pose or point coordinates":!i&&or(n)?"diverged camera intrinsics":Gr(l,E.numPoints,s,_e(n),g,Nt(n),t.maxReprojectionErrorPx);if(!S)x=Dr(n),P=R+1,y=R+1,o.onLiveSnapshot?.(Ho(n));else{x!==null?(Tt(n,x),y=P):(v=S,y=R+1);break}}o.onProgress?.({phase:"finalize",round:y,totalRounds:p,progress:1,message:b?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:_e(n),pointCount:Ye(n).numPoints});const _=Ye(n);let h=!1;b?Tt(n,f):(v||(_.numPoints===0?v="0 triangulated 3D points":zr(n)?v="non-finite pose or point coordinates":!i&&or(n)?v="diverged camera intrinsics":v=Gr(l,_.numPoints,s,_e(n),g,Nt(n),t.maxReprojectionErrorPx)),v&&(x!==null?(Tt(n,x),y=P,v=void 0):(Tt(n,f),h=!0)));const L=Ye(n),N=Nt(n),T=(typeof performance<"u"?performance.now():Date.now())-c,F={roundsCompleted:y,initialRegistered:s,finalRegistered:_e(n),initialPoints:l,finalPoints:L.numPoints,initialReprojErrorPx:g,meanReprojErrorPx:N,rolledBack:h,...v?{rollbackReason:v}:{},elapsedMs:T};return{status:b?"aborted":h?"rollback":"ok",cameras:xo(n),points:qo(n),report:F}}async function es(n,e,o={}){const c=o.gpuDevice??null,t=go(e);if((!c||!uo(n))&&!t.progressiveCameraModel)return ns(n,e,o);const s=typeof performance<"u"?performance.now():Date.now();n.maxAngleErrorRad=t.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=t.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=t.maxReprojectionErrorPx;const l=_e(n),g=Ye(n).numPoints,i=Nt(n),f=or(n),r=Dr(n),a=Ko(n),m=(t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams)&&Zo(n),u=m?!1:t.refineFocalLength,d=m?!1:t.refinePrincipalPoint,p=m?!1:t.refineExtraParams,y=Math.max(1,t.numRounds);let b=0,x=!1,P=null,v=0,A;const _=async(w,O)=>{let j=0;const E=new Uint8Array(n.numCameras);for(let I=0;I<n.numImages;I++)n.registered[I]&&(O.includeImages&&!O.includeImages[I]||(j+=1,E[n.imageCamera[I]]=1));let S=0;if(O.refineFocalLength||O.refinePrincipalPoint||O.refineExtraParams)for(let I=0;I<n.numCameras;I++)!E[I]||O.constantCamera?.[I]||(S+=Yr(n.cameraModel[I],O.refineFocalLength,O.refinePrincipalPoint,O.refineExtraParams).length);const C=Math.max(0,j*6-7)+S;let k=0;if(O.existingCsr)if(!O.includeImages)k=O.existingCsr.obsKp.length;else{const{obsKp:I}=O.existingCsr;for(let B=0;B<I.length;B++){const U=n.imageOf[I[B]];n.registered[U]&&O.includeImages[U]&&(k+=1)}}if(c&&uo(n)&&_i(k,C)){const I=await Vi(c,n,w,O);if(I)return I}return Qt(n,w,O)},h=async()=>{const w=ot(n);if(w.numLivePoints===0)return;er(n,w);const O=Xt(n,w);if(a.length===0){const j=yt(n),E=new Int32Array(n.numImages).fill(0),S=Pt(n.numImages,E,j,n.rotation,n.translation,O);await _(S,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,existingCsr:w})}else for(const j of a){const E=new Uint8Array(n.numImages);let S=0;for(const I of j)n.registered[I]&&(E[I]=1,S+=1);if(S<2)continue;const C=yt(n,E),k=Pt(n.numImages,n.component,C,n.rotation,n.translation,O);await _(k,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,includeImages:E,existingCsr:w})}tr(n,void 0,void 0,w)};for(let w=0;w<y;w++){if(o.signal?.aborted){x=!0;break}const O=w/y,j=1/y;if(o.onProgress?.({phase:"triangulation",round:w+1,totalRounds:y,progress:O+j*.1,message:`Round ${w+1}/${y}: triangulating tracks…`,registeredCameras:_e(n),pointCount:Ye(n).numPoints}),n.corrTarget.length>0&&vo(n),Ye(n).numPoints>0){n.corrTarget.length>0&&(Rr(n),Lr(n),Go(n));for(let k=0;k<t.numInnerIterations;k++){if(o.signal?.aborted){x=!0;break}const I=ot(n),B=I.numLivePoints,U=I.obsKp.length;er(n,I),o.onProgress?.({phase:"refinement",round:w+1,totalRounds:y,progress:O+j*(.2+.6*((k+1)/Math.max(1,t.numInnerIterations))),message:`Round ${w+1}/${y}: bundle adjustment (${k+1}/${t.numInnerIterations})…`,registeredCameras:_e(n),pointCount:B});const D=Xt(n,I);if(a.length===0){const M=yt(n),V=new Int32Array(n.numImages).fill(0),Z=Pt(n.numImages,V,M,n.rotation,n.translation,D),K=qt(n);await _(Z,{refineFocalLength:u,refinePrincipalPoint:d,refineExtraParams:p,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...K?{constantCamera:K}:{},existingCsr:I})}else for(const M of a){const V=new Uint8Array(n.numImages);let Z=0;for(const nn of M)n.registered[nn]&&(V[nn]=1,Z+=1);if(Z<2)continue;const K=yt(n,V),wn=Pt(n.numImages,n.component,K,n.rotation,n.translation,D),In=qt(n,V);await _(wn,{refineFocalLength:u,refinePrincipalPoint:d,refineExtraParams:p,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...In?{constantCamera:In}:{},includeImages:V,existingCsr:I})}let X=0,Y=0;n.corrTarget.length>0&&(X=Rr(n),Y=Lr(n,X===0?I:void 0));const W=X+Y+tr(n,void 0,void 0,X===0&&Y===0?I:void 0);if(U===0||W/U<t.minObservationChange)break}}if(x)break;if(t.registerUnposed&&n.corrTarget.length>0&&_e(n)<n.numImages&&(y===1||w<y-1)){o.onProgress?.({phase:"registration",round:w+1,totalRounds:y,progress:O+j*.85,message:"Registering unposed images…",registeredCameras:_e(n),pointCount:Ye(n).numPoints});const k=Wo(n,t.refineFocalLength,t.refineExtraParams,o.minRegInliers??Xr);y===1&&k>0&&await h()}if(m){const k=ot(n);if(k.numLivePoints>0){er(n,k);const I=yt(n),B=Xt(n,k),U=Xo(n.numImages,n.component,I,n.rotation,n.translation,B),D=qt(n);await _(U,{refineFocalLength:t.refineFocalLength,refinePrincipalPoint:t.refinePrincipalPoint,refineExtraParams:t.refineExtraParams,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...D?{constantCamera:D}:{},existingCsr:k}),tr(n,void 0,void 0,k)}}const S=Ye(n),C=S.numPoints===0?"0 triangulated 3D points":zr(n)?"non-finite pose or point coordinates":!f&&or(n)?"diverged camera intrinsics":Gr(g,S.numPoints,l,_e(n),i,Nt(n),t.maxReprojectionErrorPx);if(C){P!==null?(Tt(n,P),b=v):(A=C,b=w+1);break}else{if(w===0&&t.progressiveCameraModel&&t.refineFocalLength&&t.refineExtraParams&&!x&&a.length<=1){const k=ot(n);if(k.numLivePoints>0){const I=yt(n),B=Xt(n,k),U=Pt(n.numImages,new Int32Array(n.numImages),I,n.rotation,n.translation,B),D=qt(n);await Wi(n,(X,Y)=>_(X,{...Y,...D?{constantCamera:D}:{},existingCsr:k}),U,{maxModelKind:on.OPENCV,allowPromoteFromPinhole:!1})}}P=Dr(n),v=w+1,b=w+1,o.onLiveSnapshot?.(Ho(n))}}o.onProgress?.({phase:"finalize",round:b,totalRounds:y,progress:1,message:x?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:_e(n),pointCount:Ye(n).numPoints});const L=Ye(n);let N=!1;x?Tt(n,r):(A||(L.numPoints===0?A="0 triangulated 3D points":zr(n)?A="non-finite pose or point coordinates":!f&&or(n)?A="diverged camera intrinsics":A=Gr(g,L.numPoints,l,_e(n),i,Nt(n),t.maxReprojectionErrorPx)),A&&(P!==null?(Tt(n,P),b=v,A=void 0):(Tt(n,r),N=!0)));const T=Ye(n),F=Nt(n),R=(typeof performance<"u"?performance.now():Date.now())-s;return{status:x?"aborted":N?"rollback":"ok",cameras:xo(n),points:qo(n),report:{roundsCompleted:b,initialRegistered:l,finalRegistered:_e(n),initialPoints:g,finalPoints:T.numPoints,initialReprojErrorPx:i,meanReprojErrorPx:F,rolledBack:N,...A?{rollbackReason:A}:{},elapsedMs:R}}}const br=self;br.onmessage=n=>{ts(n.data)};async function ts(n){if(!n||n.type!=="refine")return;let e=null;try{if(await ai(),typeof navigator<"u"&&navigator.gpu)try{const g=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});g&&(e=await g.requestDevice())}catch{e=null}const o=ti(n.state,n.options),c=await es(o,n.options,{gpuDevice:e,minRegInliers:n.minRegInliers,onProgress:g=>{br.postMessage({id:n.id,type:"progress",progress:g})},onLiveSnapshot:g=>{const i=new Set,f=pt(g.pos,i),r=g.col?pt(g.col,i):null;br.postMessage({id:n.id,type:"snapshot",snapshot:{cameras:g.cameras,pos:f,col:r}},[...i])}}),t=new Set,s=c.points,l={status:c.status,cameras:c.cameras,points:{pos:pt(s.pos,t),col:s.col?pt(s.col,t):null,colorMask:s.colorMask?pt(s.colorMask,t):null,errors:s.errors?pt(s.errors,t):null,viewUuids:[...s.viewUuids],vcount:pt(s.vcount,t),vcam:pt(s.vcam,t),vkp:pt(s.vkp,t),vx:s.vx?pt(s.vx,t):null,vy:s.vy?pt(s.vy,t):null},report:c.report};br.postMessage({id:n.id,ok:!0,type:"refine",result:l},[...t])}catch(o){br.postMessage({id:n.id,ok:!1,error:$o(o)})}finally{try{e?.destroy()}catch{}}}
