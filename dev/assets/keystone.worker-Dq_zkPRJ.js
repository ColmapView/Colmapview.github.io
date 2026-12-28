function oo(n){return n.buffer instanceof ArrayBuffer&&n.byteOffset===0&&n.byteLength===n.buffer.byteLength}function $e(n,e){if(oo(n))return e.add(n.buffer),n;const o=n.buffer.slice(n.byteOffset,n.byteOffset+n.byteLength),a=o instanceof ArrayBuffer?o:(()=>{const i=new Uint8Array(n.byteLength);return i.set(new Uint8Array(n.buffer,n.byteOffset,n.byteLength)),i.buffer})();e.add(a);const t=n.constructor;return new t(a)}function io(n){return n instanceof Error?n.message:String(n)}const co=new Float32Array(1);new Uint32Array(co.buffer);const Un={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,OPENCV_FISHEYE:5,FULL_OPENCV:6,FOV:7,SIMPLE_RADIAL_FISHEYE:8,RADIAL_FISHEYE:9,THIN_PRISM_FISHEYE:10,RAD_TAN_THIN_PRISM_FISHEYE:11,SIMPLE_DIVISION:12,DIVISION:13,SIMPLE_FISHEYE:14,FISHEYE:15,EUCM:16,EQUIRECTANGULAR:17};BigInt(-1);const Pr={[Un.SIMPLE_PINHOLE]:{id:Un.SIMPLE_PINHOLE,colmapName:"SIMPLE_PINHOLE",displayName:"Simple Pinhole",paramNames:["f","cx","cy"],family:"pinhole",projectionClass:"none"},[Un.PINHOLE]:{id:Un.PINHOLE,colmapName:"PINHOLE",displayName:"Pinhole",paramNames:["fx","fy","cx","cy"],family:"pinhole",projectionClass:"none"},[Un.SIMPLE_RADIAL]:{id:Un.SIMPLE_RADIAL,colmapName:"SIMPLE_RADIAL",displayName:"Simple Radial",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"perspective-radial"},[Un.RADIAL]:{id:Un.RADIAL,colmapName:"RADIAL",displayName:"Radial",paramNames:["f","cx","cy","k1","k2"],family:"pinhole",projectionClass:"perspective-radial"},[Un.OPENCV]:{id:Un.OPENCV,colmapName:"OPENCV",displayName:"OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2"],family:"pinhole",projectionClass:"perspective-radial"},[Un.OPENCV_FISHEYE]:{id:Un.OPENCV_FISHEYE,colmapName:"OPENCV_FISHEYE",displayName:"OpenCV Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4"],family:"fisheye",projectionClass:"fisheye"},[Un.FULL_OPENCV]:{id:Un.FULL_OPENCV,colmapName:"FULL_OPENCV",displayName:"Full OpenCV",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","k5","k6"],family:"pinhole",projectionClass:"perspective-radial"},[Un.FOV]:{id:Un.FOV,colmapName:"FOV",displayName:"FOV",paramNames:["fx","fy","cx","cy","ω"],family:"pinhole",projectionClass:"fov"},[Un.SIMPLE_RADIAL_FISHEYE]:{id:Un.SIMPLE_RADIAL_FISHEYE,colmapName:"SIMPLE_RADIAL_FISHEYE",displayName:"Simple Radial Fisheye",paramNames:["f","cx","cy","k"],family:"fisheye",projectionClass:"fisheye"},[Un.RADIAL_FISHEYE]:{id:Un.RADIAL_FISHEYE,colmapName:"RADIAL_FISHEYE",displayName:"Radial Fisheye",paramNames:["f","cx","cy","k1","k2"],family:"fisheye",projectionClass:"fisheye"},[Un.THIN_PRISM_FISHEYE]:{id:Un.THIN_PRISM_FISHEYE,colmapName:"THIN_PRISM_FISHEYE",displayName:"Thin Prism Fisheye",paramNames:["fx","fy","cx","cy","k1","k2","p1","p2","k3","k4","sx1","sy1"],family:"fisheye",projectionClass:"fisheye"},[Un.RAD_TAN_THIN_PRISM_FISHEYE]:{id:Un.RAD_TAN_THIN_PRISM_FISHEYE,colmapName:"RAD_TAN_THIN_PRISM_FISHEYE",displayName:"Rad-Tan Thin Prism",paramNames:["fx","fy","cx","cy","k1","k2","k3","k4","k5","k6","p1","p2","sx1","sy1","sx2","sy2"],family:"fisheye",projectionClass:"fisheye-radtan"},[Un.SIMPLE_DIVISION]:{id:Un.SIMPLE_DIVISION,colmapName:"SIMPLE_DIVISION",displayName:"Simple Division",paramNames:["f","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Un.DIVISION]:{id:Un.DIVISION,colmapName:"DIVISION",displayName:"Division",paramNames:["fx","fy","cx","cy","k"],family:"pinhole",projectionClass:"division"},[Un.SIMPLE_FISHEYE]:{id:Un.SIMPLE_FISHEYE,colmapName:"SIMPLE_FISHEYE",displayName:"Simple Fisheye",paramNames:["f","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Un.FISHEYE]:{id:Un.FISHEYE,colmapName:"FISHEYE",displayName:"Fisheye",paramNames:["fx","fy","cx","cy"],family:"fisheye",projectionClass:"fisheye"},[Un.EUCM]:{id:Un.EUCM,colmapName:"EUCM",displayName:"EUCM",paramNames:["fx","fy","cx","cy","alpha","beta"],family:"pinhole",projectionClass:"eucm"},[Un.EQUIRECTANGULAR]:{id:Un.EQUIRECTANGULAR,colmapName:"EQUIRECTANGULAR",displayName:"Equirectangular",paramNames:["w","h"],family:"spherical",projectionClass:"spherical"}};Object.values(Pr).forEach(n=>{Object.freeze(n),Object.freeze(n.paramNames)});Object.freeze(Pr);new Map(Object.values(Pr).map(n=>[n.colmapName,n.id]));const nr={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function ao(n,e,o,a,t,i,c=0,s=0,l=0,f=0,r=nr){const u=n*n+e*e,p=u*u,g=p*u,d=s!==0||l!==0||f!==0,m=1+o*u+a*p+c*g,y=d?1+s*u+l*p+f*g:1;if(!Number.isFinite(y)||Math.abs(y)<1e-12)return r.x=NaN,r.y=NaN,!1;const P=d?m/y:m,I=2*n*e;return r.x=n*P+t*I+i*(u+2*n*n),r.y=e*P+t*(u+2*e*e)+i*I,Number.isFinite(r.x)&&Number.isFinite(r.y)}function Tr(n,e,o,a,t,i,c=0,s=0,l=0,f=0,r=nr){const u=n*n+e*e,p=u*u,g=p*u,d=s!==0||l!==0||f!==0,m=1+o*u+a*p+c*g,y=d?1+s*u+l*p+f*g:1;if(!Number.isFinite(y)||Math.abs(y)<1e-12)return r.x=NaN,r.y=NaN,r.j11=NaN,r.j12=NaN,r.j22=NaN,r.det=NaN,r.valid=!1,!1;const P=d?m/y:m,I=o+2*a*u+3*c*p,v=d?(I*y-m*(s+2*l*u+3*f*p))/(y*y):I,b=2*n*e,w=2*t*e,B=2*i*n;return r.x=n*P+t*b+i*(u+2*n*n),r.y=e*P+t*(u+2*e*e)+i*b,r.j11=P+2*n*n*v+w+6*i*n,r.j12=b*v+2*t*n+i*e*2,r.j22=P+2*e*e*v+6*t*e+B,r.det=r.j11*r.j22-r.j12*r.j12,r.valid=Number.isFinite(r.x)&&Number.isFinite(r.y)&&r.det>0&&r.j11>0&&r.j22>0,r.valid}function Dr(n,e,o,a,t,i,c=0,s=0,l=0,f=0,r=nr,u=20,p=1e-20,g=so){if(o===0&&a===0&&t===0&&i===0&&c===0&&s===0&&l===0&&f===0)return r.x=n,r.y=e,r.valid=!0,!0;let d=n,m=e,y=!1;const P=nr;for(let w=0;w<u;w++){const B=d*d+m*m,C=B*B,M=C*B,j=s!==0||l!==0||f!==0,F=1+o*B+a*C+c*M,x=j?1+s*B+l*C+f*M:1;if(!Number.isFinite(x)||Math.abs(x)<1e-12){y=!0;break}const _=j?F/x:F,O=o+2*a*B+3*c*C,A=j?(O*x-F*(s+2*l*B+3*f*C))/(x*x):O,U=2*d*m,T=d*_+t*U+i*(B+2*d*d)-n,k=m*_+t*(B+2*m*m)+i*U-e,S=_+2*d*d*A+2*t*m+6*i*d,h=U*A+2*t*d+2*i*m,R=_+2*m*m*A+6*t*m+2*i*d,G=S*R-h*h;if(!Number.isFinite(G)||Math.abs(G)<1e-15)break;const L=(R*T-h*k)/G,z=(S*k-h*T)/G;if(d-=L,m-=z,L*L+z*z<p)break}if(y||!Number.isFinite(d)||!Number.isFinite(m))return r.x=n,r.y=e,r.valid=!1,!1;const I=Tr(d,m,o,a,t,i,c,s,l,f,P),v=Math.hypot(P.x-n,P.y-e),b=I&&v<=g;return b?(r.x=d,r.y=m,r.valid=!0):(r.x=n,r.y=e,r.valid=!1),b}const so=.001,Ne={numRounds:5,numInnerIterations:5,minObservationChange:.001,baMaxIterations:100,baFunctionTolerance:1e-4,maxAngleErrorDeg:2,maxReprojectionErrorPx:4,minTriangulationAngleDeg:1.5,refineFocalLength:!0,refinePrincipalPoint:!1,refineExtraParams:!0,registerUnposed:!0},_n={SIMPLE_PINHOLE:0,PINHOLE:1,SIMPLE_RADIAL:2,RADIAL:3,OPENCV:4,FULL_OPENCV:5},Cn=12,ie=1e-9;function wr(n){return n?{numRounds:n.numRounds??Ne.numRounds,numInnerIterations:n.numInnerIterations??Ne.numInnerIterations,minObservationChange:n.minObservationChange??Ne.minObservationChange,baMaxIterations:n.baMaxIterations??Ne.baMaxIterations,baFunctionTolerance:n.baFunctionTolerance??Ne.baFunctionTolerance,maxAngleErrorDeg:n.maxAngleErrorDeg??Ne.maxAngleErrorDeg,maxReprojectionErrorPx:n.maxReprojectionErrorPx??Ne.maxReprojectionErrorPx,minTriangulationAngleDeg:n.minTriangulationAngleDeg??Ne.minTriangulationAngleDeg,refineFocalLength:n.refineFocalLength??Ne.refineFocalLength,refinePrincipalPoint:n.refinePrincipalPoint??Ne.refinePrincipalPoint,refineExtraParams:n.refineExtraParams??Ne.refineExtraParams,registerUnposed:n.registerUnposed??Ne.registerUnposed}:{...Ne}}function lo(n,e){const o=wr(e);return{...n,rays:new Float64Array(n.numKeypoints*3),raysDirty:!0,maxAngleErrorRad:o.maxAngleErrorDeg*Math.PI/180,minTriangulationAngleRad:o.minTriangulationAngleDeg*Math.PI/180,maxReprojectionErrorPx:o.maxReprojectionErrorPx}}const zr=[{kind:_n.SIMPLE_PINHOLE,numFocal:1,numExtra:0,numParams:3},{kind:_n.PINHOLE,numFocal:2,numExtra:0,numParams:4},{kind:_n.SIMPLE_RADIAL,numFocal:1,numExtra:1,numParams:4},{kind:_n.RADIAL,numFocal:1,numExtra:2,numParams:5},{kind:_n.OPENCV,numFocal:2,numExtra:4,numParams:8},{kind:_n.FULL_OPENCV,numFocal:2,numExtra:8,numParams:12}],Qn={x:0,y:0,j11:1,j12:0,j22:1,det:1,valid:!0};function Sr(n,e,o){const a=e*Cn;if(o===_n.PINHOLE||o===_n.OPENCV||o===_n.FULL_OPENCV)return[n[a],n[a+1],n[a+2],n[a+3]];const t=n[a];return[t,t,n[a+1],n[a+2]]}function hr(n,e,o,a){const t=zr[n],i=[];if(e)for(let c=0;c<t.numFocal;c++)i.push(c);if(o&&i.push(t.numFocal,t.numFocal+1),a)for(let c=0;c<t.numExtra;c++)i.push(t.numFocal+2+c);return i}function xt(n,e,o,a,t,i,c,s){if(!(i>ie))return!1;const l=1/i,f=a*l,r=t*l,u=e*Cn;let p=f,g=r,d,m,y,P;if(o===_n.SIMPLE_PINHOLE){if(d=n[u],!(d>0))return!1;m=d,y=n[u+1],P=n[u+2]}else if(o===_n.PINHOLE){if(d=n[u],m=n[u+1],!(d>0)||!(m>0))return!1;y=n[u+2],P=n[u+3]}else if(o===_n.SIMPLE_RADIAL){if(d=n[u],!(d>0))return!1;m=d,y=n[u+1],P=n[u+2];const b=n[u+3],w=f*f+r*r,B=1+b*w;p=f*B,g=r*B}else if(o===_n.RADIAL){if(d=n[u],!(d>0))return!1;m=d,y=n[u+1],P=n[u+2];const b=n[u+3],w=n[u+4],B=f*f+r*r,C=1+b*B+w*B*B;p=f*C,g=r*C}else{let b=0,w=0,B=0,C=0,M=0,j=0,F=0,x=0;if(o===_n.OPENCV){if(d=n[u],m=n[u+1],!(d>0)||!(m>0))return!1;y=n[u+2],P=n[u+3],b=n[u+4],w=n[u+5],B=n[u+6],C=n[u+7]}else{if(d=n[u],m=n[u+1],!(d>0)||!(m>0))return!1;y=n[u+2],P=n[u+3],b=n[u+4],w=n[u+5],B=n[u+6],C=n[u+7],M=n[u+8],j=n[u+9],F=n[u+10],x=n[u+11]}if(!ao(f,r,b,w,B,C,M,j,F,x,Qn))return!1;p=Qn.x,g=Qn.y}const I=d*p+y,v=m*g+P;return!Number.isFinite(I)||!Number.isFinite(v)?!1:(c[s]=I,c[s+1]=v,!0)}function Gr(n,e,o,a,t,i,c,s,l){if(!(i>ie))return!1;const f=1/i,r=a*f,u=t*f,p=e*Cn,g=Cn;let d=r,m=u,y=1,P=0,I=0,v=1,b,w,B,C;if(o===_n.SIMPLE_PINHOLE){if(b=n[p],!(b>0))return!1;w=b,B=n[p+1],C=n[p+2],l[0]=d,l[1]=1,l[2]=0,l[g]=m,l[g+1]=0,l[g+2]=1}else if(o===_n.PINHOLE){if(b=n[p],w=n[p+1],!(b>0)||!(w>0))return!1;B=n[p+2],C=n[p+3],l[0]=d,l[1]=0,l[2]=1,l[3]=0,l[g]=0,l[g+1]=m,l[g+2]=0,l[g+3]=1}else if(o===_n.SIMPLE_RADIAL){if(b=n[p],!(b>0))return!1;w=b,B=n[p+1],C=n[p+2];const A=n[p+3],U=r*r+u*u,T=1+A*U;d=r*T,m=u*T,y=T+2*r*r*A,P=2*r*u*A,I=P,v=T+2*u*u*A;const k=y*v-P*P;if(!Number.isFinite(d)||!Number.isFinite(m)||!(k>0)||!(y>0)||!(v>0))return!1;l[0]=d,l[1]=1,l[2]=0,l[3]=b*r*U,l[g]=m,l[g+1]=0,l[g+2]=1,l[g+3]=w*u*U}else if(o===_n.RADIAL){if(b=n[p],!(b>0))return!1;w=b,B=n[p+1],C=n[p+2];const A=n[p+3],U=n[p+4],T=r*r+u*u,k=T*T,S=1+A*T+U*k,h=A+2*U*T;d=r*S,m=u*S,y=S+2*r*r*h,P=2*r*u*h,I=P,v=S+2*u*u*h;const R=y*v-P*P;if(!Number.isFinite(d)||!Number.isFinite(m)||!(R>0)||!(y>0)||!(v>0))return!1;l[0]=d,l[1]=1,l[2]=0,l[3]=b*r*T,l[4]=b*r*k,l[g]=m,l[g+1]=0,l[g+2]=1,l[g+3]=w*u*T,l[g+4]=w*u*k}else{l.fill(0);let A=0,U=0,T=0,k=0,S=0,h=0,R=0,G=0;if(o===_n.OPENCV){if(b=n[p],w=n[p+1],!(b>0)||!(w>0))return!1;B=n[p+2],C=n[p+3],A=n[p+4],U=n[p+5],T=n[p+6],k=n[p+7]}else{if(b=n[p],w=n[p+1],!(b>0)||!(w>0))return!1;B=n[p+2],C=n[p+3],A=n[p+4],U=n[p+5],T=n[p+6],k=n[p+7],S=n[p+8],h=n[p+9],R=n[p+10],G=n[p+11]}if(!Tr(r,u,A,U,T,k,S,h,R,G,Qn)||!Qn.valid)return!1;d=Qn.x,m=Qn.y,y=Qn.j11,P=Qn.j12,I=Qn.j12,v=Qn.j22;const L=r*r+u*u,z=L*L;if(o===_n.OPENCV){const D=2*r*u;l[0]=d,l[2]=1,l[4]=b*r*L,l[5]=b*r*z,l[6]=b*D,l[7]=b*(L+2*r*r),l[g+1]=m,l[g+3]=1,l[g+4]=w*u*L,l[g+5]=w*u*z,l[g+6]=w*(L+2*u*u),l[g+7]=w*D}else{const D=z*L,K=1+A*L+U*z+S*D,E=1/(1+h*L+R*z+G*D),V=K*E*E,tn=2*r*u;l[0]=d,l[2]=1,l[4]=b*r*L*E,l[5]=b*r*z*E,l[6]=b*tn,l[7]=b*(L+2*r*r),l[8]=b*r*D*E,l[9]=-b*r*L*V,l[10]=-b*r*z*V,l[11]=-b*r*D*V,l[g+1]=m,l[g+3]=1,l[g+4]=w*u*L*E,l[g+5]=w*u*z*E,l[g+6]=w*(L+2*u*u),l[g+7]=w*tn,l[g+8]=w*u*D*E,l[g+9]=-w*u*L*V,l[g+10]=-w*u*z*V,l[g+11]=-w*u*D*V}}const M=b*d+B,j=w*m+C;if(!Number.isFinite(M)||!Number.isFinite(j))return!1;c[0]=M,c[1]=j;const F=b*y,x=b*P,_=w*I,O=w*v;return s[0]=F*f,s[1]=x*f,s[2]=-(F*r+x*u)*f,s[3]=_*f,s[4]=O*f,s[5]=-(_*r+O*u)*f,!0}function fo(n,e,o,a,t,i,c){if(o===_n.SIMPLE_PINHOLE||o===_n.PINHOLE)return i[c]=a,i[c+1]=t,!0;const s=e*Cn;let l=0,f=0,r=0,u=0,p=0,g=0,d=0,m=0;return o===_n.SIMPLE_RADIAL?l=n[s+3]:o===_n.RADIAL?(l=n[s+3],f=n[s+4]):o===_n.OPENCV?(l=n[s+4],f=n[s+5],r=n[s+6],u=n[s+7]):o===_n.FULL_OPENCV&&(l=n[s+4],f=n[s+5],r=n[s+6],u=n[s+7],p=n[s+8],g=n[s+9],d=n[s+10],m=n[s+11]),Dr(a,t,l,f,r,u,p,g,d,m,Qn,20,1e-20,.001)&&Qn.x*Qn.x+Qn.y*Qn.y<=100?(i[c]=Qn.x,i[c+1]=Qn.y,!0):(i[c]=a,i[c+1]=t,!1)}function Yr(n,e){const{imageOffset:o,imageCamera:a,cameraModel:t,cameraParams:i,corrPtr:c,xy:s,rays:l}=n,f=o[e],r=o[e+1];if(f===r)return;const u=a[e],p=t[u],g=u*Cn;let d,m,y,P,I=0,v=0,b=0,w=0,B=0,C=0,M=0,j=0;p===_n.SIMPLE_PINHOLE?(d=i[g],m=d,y=i[g+1],P=i[g+2]):p===_n.PINHOLE?(d=i[g],m=i[g+1],y=i[g+2],P=i[g+3]):p===_n.SIMPLE_RADIAL?(d=i[g],m=d,y=i[g+1],P=i[g+2],I=i[g+3]):p===_n.RADIAL?(d=i[g],m=d,y=i[g+1],P=i[g+2],I=i[g+3],v=i[g+4]):p===_n.OPENCV?(d=i[g],m=i[g+1],y=i[g+2],P=i[g+3],I=i[g+4],v=i[g+5],b=i[g+6],w=i[g+7]):(d=i[g],m=i[g+1],y=i[g+2],P=i[g+3],I=i[g+4],v=i[g+5],b=i[g+6],w=i[g+7],B=i[g+8],C=i[g+9],M=i[g+10],j=i[g+11]);const F=d>1e-9?1/d:0,x=m>1e-9?1/m:0,_=I!==0||v!==0||b!==0||w!==0||B!==0||C!==0||M!==0||j!==0;for(let O=f;O<r;O++){if(c[O]===c[O+1])continue;const A=O*3,U=(s[O*2]-y)*F,T=(s[O*2+1]-P)*x;let k=U,S=T;if(_)if(Dr(U,T,I,v,b,w,B,C,M,j,Qn,20,1e-20,.001)&&Qn.x*Qn.x+Qn.y*Qn.y<=100)k=Qn.x,S=Qn.y;else{l[A]=0,l[A+1]=0,l[A+2]=0;continue}const h=1/Math.sqrt(k*k+S*S+1);l[A]=k*h,l[A+1]=S*h,l[A+2]=h}}function qr(n){if(!n.raysDirty)return;const{numImages:e,registered:o}=n;for(let a=0;a<e;a++)o[a]&&Yr(n,a);n.raysDirty=!1}function It(n,e,o,a,t,i=.1,c=10,s=1){const l=e*Cn,f=zr[o];for(let m=0;m<f.numParams;m++)if(!Number.isFinite(n[l+m]))return!0;const r=Math.max(1,a,t),[u,p,g,d]=Sr(n,e,o);if(u<i*r||u>c*r||p<i*r||p>c*r||a>0&&(g<-a*.5||g>a*1.5)||t>0&&(d<-t*.5||d>t*1.5))return!0;for(let m=0;m<f.numExtra;m++)if(Math.abs(n[l+f.numFocal+2+m])>s)return!0;return!1}const ur=new Float64Array(2);function Vt(n,e,o,a,t){const i=n.imageOf[e],c=i*9,s=i*3,l=n.rotation,f=n.translation,r=l[c]*o+l[c+1]*a+l[c+2]*t+f[s],u=l[c+3]*o+l[c+4]*a+l[c+5]*t+f[s+1],p=l[c+6]*o+l[c+7]*a+l[c+8]*t+f[s+2];if(!(p>ie))return 1/0;const g=n.imageCamera[i];if(!xt(n.cameraParams,g,n.cameraModel[g],r,u,p,ur,0))return 1/0;const m=ur[0]-n.xy[e*2],y=ur[1]-n.xy[e*2+1];return m*m+y*y}function qt(n,e,o,a,t){const i=n.imageOf[e],c=i*9,s=i*3,l=n.rotation,f=n.translation,r=l[c]*o+l[c+1]*a+l[c+2]*t+f[s],u=l[c+3]*o+l[c+4]*a+l[c+5]*t+f[s+1],p=l[c+6]*o+l[c+7]*a+l[c+8]*t+f[s+2];if(!(p>ie))return Math.PI;const g=Math.hypot(r,u,p);if(!(g>1e-18))return Math.PI;const d=e*3,m=n.rays[d],y=n.rays[d+1],P=n.rays[d+2];if(m*m+y*y+P*P<=1e-12)return Math.PI;const I=(m*r+y*u+P*p)/g,v=I>1?1:I<-1?-1:I;return Math.acos(v)}function Ir(n,e,o,a,t,i,c){const s=n*n+e*e+o*o;let l,f;if(s<1e-12)l=1-s/6,f=.5-s/24;else{const S=Math.sqrt(s);l=Math.sin(S)/S,f=(1-Math.cos(S))/s}const r=n*n,u=e*e,p=o*o,g=n*e,d=n*o,m=e*o,y=1-f*(u+p),P=f*g-l*o,I=f*d+l*e,v=f*g+l*o,b=1-f*(r+p),w=f*m-l*n,B=f*d-l*e,C=f*m+l*n,M=1-f*(r+u),j=a[t],F=a[t+1],x=a[t+2],_=a[t+3],O=a[t+4],A=a[t+5],U=a[t+6],T=a[t+7],k=a[t+8];i[c]=y*j+P*_+I*U,i[c+1]=y*F+P*O+I*T,i[c+2]=y*x+P*A+I*k,i[c+3]=v*j+b*_+w*U,i[c+4]=v*F+b*O+w*T,i[c+5]=v*x+b*A+w*k,i[c+6]=B*j+C*_+M*U,i[c+7]=B*F+C*O+M*T,i[c+8]=B*x+C*A+M*k}function uo(n,e,o,a,t,i,c,s){const l=a*i-t*t,f=-(e*i-t*o),r=e*t-a*o,u=n*i-o*o,p=-(n*t-e*o),g=n*a-e*e,d=n*l+e*f+o*r;if(!Number.isFinite(d)||Math.abs(d)<=1e-30)return!1;const m=1/d;return c[s]=l*m,c[s+1]=f*m,c[s+2]=r*m,c[s+3]=f*m,c[s+4]=u*m,c[s+5]=p*m,c[s+6]=r*m,c[s+7]=p*m,c[s+8]=g*m,!0}function Vr(n,e,o,a,t){if(a===0)return!0;const i=t&&t.length>=a?t:new Float64Array(a);for(let c=0;c<a;c++){const s=c*a;for(let l=0;l<=c;l++){const f=l*a;let r=n[s+l],u=0;for(;u+3<l;u+=4)r-=n[s+u]*n[f+u]+n[s+u+1]*n[f+u+1]+n[s+u+2]*n[f+u+2]+n[s+u+3]*n[f+u+3];for(;u<l;u++)r-=n[s+u]*n[f+u];if(c===l){if(!(r>0)||!Number.isFinite(r))return!1;const p=Math.sqrt(r);n[s+c]=p,i[c]=1/p}else n[s+l]=r*i[l]}}for(let c=0;c<a;c++){const s=c*a;let l=e[c],f=0;for(;f+3<c;f+=4)l-=n[s+f]*o[f]+n[s+f+1]*o[f+1]+n[s+f+2]*o[f+2]+n[s+f+3]*o[f+3];for(;f<c;f++)l-=n[s+f]*o[f];o[c]=l*i[c]}for(let c=a-1;c>=0;c--){const s=o[c]*i[c];if(!Number.isFinite(s))return!1;o[c]=s;const l=c*a;for(let f=0;f<c;f++)o[f]-=n[l+f]*s}return!0}function zt(n){const e=n>0&&Number.isFinite(n)?n:0;return e<1e-6?1e-6:e>1e32?1e32:e}function mo(n){const e=new Float64Array(9);for(let o=0;o<8;o++){const a=n[0],t=n[1],i=n[2],c=n[3],s=n[4],l=n[5],f=n[6],r=n[7],u=n[8],p=s*u-l*r,g=-(c*u-l*f),d=c*r-s*f,m=a*p+t*g+i*d;if(Math.abs(m)<1e-18||!Number.isFinite(m))break;const y=1/m;e[0]=p*y,e[1]=g*y,e[2]=d*y,e[3]=-(t*u-i*r)*y,e[4]=(a*u-i*f)*y,e[5]=-(a*r-t*f)*y,e[6]=(t*l-i*s)*y,e[7]=-(a*l-i*c)*y,e[8]=(a*s-t*c)*y;for(let P=0;P<9;P++)n[P]=.5*(n[P]+e[P])}}function go(n,e){const o=new Float64Array(n),a=new Float64Array(e*e);for(let s=0;s<e;s++)a[s*e+s]=1;for(let s=0;s<25;s++){let l=0,f=0;for(let r=0;r<e;r++){f+=o[r*e+r]*o[r*e+r];for(let u=r+1;u<e;u++){const p=o[r*e+u];l+=p*p}}if(l<=1e-24*(f+l)||l===0)break;for(let r=0;r<e-1;r++)for(let u=r+1;u<e;u++){const p=o[r*e+u];if(Math.abs(p)<=1e-24)continue;const g=o[r*e+r],d=o[u*e+u],m=(d-g)/(2*p),y=m===0?1:(m>0?1:-1)/(Math.abs(m)+Math.sqrt(m*m+1)),P=1/Math.sqrt(y*y+1),I=y*P;o[r*e+r]=g-y*p,o[u*e+u]=d+y*p,o[r*e+u]=0,o[u*e+r]=0;for(let v=0;v<e;v++){if(v===r||v===u)continue;const b=o[v*e+r],w=o[v*e+u],B=P*b-I*w,C=I*b+P*w;o[v*e+r]=B,o[r*e+v]=B,o[v*e+u]=C,o[u*e+v]=C}for(let v=0;v<e;v++){const b=a[v*e+r],w=a[v*e+u];a[v*e+r]=P*b-I*w,a[v*e+u]=I*b+P*w}}}let t=0,i=o[0];for(let s=1;s<e;s++){const l=o[s*e+s];l<i&&(i=l,t=s)}const c=new Float64Array(e);for(let s=0;s<e;s++)c[s]=a[s*e+t];return c}let er=null,Or=!1;async function po(){if(er)return!0;if(Or)return!1;Or=!0;try{const n=await import("./reconstruction-6aVF08-8.js");return typeof n.default=="function"&&await n.default(),er=n,!0}catch{return!1}}function Fr(n,e,o,a,t,i,c,s=100){const l=n.imageCamera[e],f=n.cameraModel[l],r=hr(f,i,!1,c),u=6+r.length,p=n.rotation.slice(e*9,e*9+9),g=n.translation.slice(e*3,e*3+3),d=n.cameraParams.slice(l*Cn,(l+1)*Cn),m=new Float64Array(9),y=new Float64Array(3),P=new Float64Array(Cn),I=new Float64Array(Cn),v=new Float64Array(2),b=new Float64Array(6),w=new Float64Array(2*Cn),B=new Float64Array(u),C=new Float64Array(u),M=new Float64Array(u*u),j=new Float64Array(u*u),F=new Float64Array(u),x=new Float64Array(u),_=new Float64Array(u),O=new Uint8Array(t),A=(k,S,h,R)=>{let G=0,L=0,z=0;R&&(M.fill(0),F.fill(0),O.fill(0));for(let D=0;D<t;D++){const K=o[D*3],H=o[D*3+1],E=o[D*3+2],V=k[0]*K+k[1]*H+k[2]*E,tn=k[3]*K+k[4]*H+k[5]*E,Z=k[6]*K+k[7]*H+k[8]*E,an=V+S[0],An=tn+S[1],yn=Z+S[2];if(!(yn>ie)){if(!R&&O[D])return{cost:1/0,meanErr:1/0,valid:0};continue}if(!(R?Gr(h,0,f,an,An,yn,v,b,w):xt(h,0,f,an,An,yn,v,0))){if(!R&&O[D])return{cost:1/0,meanErr:1/0,valid:0};continue}R&&(O[D]=1);const Tn=v[0]-a[D*2],fe=v[1]-a[D*2+1],ce=Tn*Tn+fe*fe;if(G+=Math.log1p(ce),L+=Math.sqrt(ce),z+=1,!R)continue;const Nn=1/Math.sqrt(1+ce),te=Tn*Nn,un=fe*Nn,X=b[0],sn=b[1],vn=b[2],mn=b[3],Wn=b[4],Jn=b[5];B[0]=(-sn*Z+vn*tn)*Nn,B[1]=(X*Z-vn*V)*Nn,B[2]=(-X*tn+sn*V)*Nn,B[3]=X*Nn,B[4]=sn*Nn,B[5]=vn*Nn,C[0]=(-Wn*Z+Jn*tn)*Nn,C[1]=(mn*Z-Jn*V)*Nn,C[2]=(-mn*tn+Wn*V)*Nn,C[3]=mn*Nn,C[4]=Wn*Nn,C[5]=Jn*Nn;for(let Mn=0;Mn<r.length;Mn++){const On=r[Mn];B[6+Mn]=w[On]*Nn,C[6+Mn]=w[Cn+On]*Nn}for(let Mn=0;Mn<u;Mn++){F[Mn]+=B[Mn]*te+C[Mn]*un;for(let On=Mn;On<u;On++){const Gn=B[Mn]*B[On]+C[Mn]*C[On];M[Mn*u+On]+=Gn,Mn!==On&&(M[On*u+Mn]+=Gn)}}}return{cost:G,meanErr:z>0?L/z:1/0,valid:z}};let U=1e-4,T=A(p,g,d,!0);if(T.valid<4)return{ok:!1,meanErrPx:1/0};for(let k=0;k<s;k++){j.set(M);for(let h=0;h<u;h++){const R=Math.max(M[h*u+h],1e-12);j[h*u+h]+=U*R,x[h]=-F[h]}if(!Vr(j,x,_,u)){if(U*=10,U>1e8)break;continue}Ir(_[0],_[1],_[2],p,0,m,0),y[0]=g[0]+_[3],y[1]=g[1]+_[4],y[2]=g[2]+_[5],P.set(d);for(let h=0;h<r.length;h++)P[r[h]]+=_[6+h];const S=A(m,y,P,!1);if(S.valid>=4&&S.valid>=T.valid&&S.cost<T.cost){const h=T.cost-S.cost<=1e-10*Math.max(1e-12,T.cost);if(p.set(m),g.set(y),d.set(P),T=A(p,g,d,!0),U=Math.max(U/10,1e-12),h)break}else if(U*=10,U>1e8)break}for(let k=0;k<9;k++)if(!Number.isFinite(p[k]))return{ok:!1,meanErrPx:1/0};for(let k=0;k<3;k++)if(!Number.isFinite(g[k]))return{ok:!1,meanErrPx:1/0};for(let k=0;k<Cn;k++)if(!Number.isFinite(d[k]))return{ok:!1,meanErrPx:1/0};return I.set(d),n.rotation.set(p,e*9),n.translation.set(g,e*3),r.length>0&&(n.cameraParams.set(I,l*Cn),n.raysDirty=!0),{ok:!0,meanErrPx:T.meanErr}}function yo(n,e,o,a,t,i,c=12,s=500,l=0){if(o<6)return null;const[f,r,u,p]=Sr(a,t,i),g=f>1e-9?1/f:1,d=r>1e-9?1/r:1,m=c*c,y=new Float64Array(2),P=new Uint8Array(o),I=(D,K)=>{let H=0;for(let E=0;E<o;E++){const V=n[E*3],tn=n[E*3+1],Z=n[E*3+2],an=D[0]*V+D[1]*tn+D[2]*Z+K[0],An=D[3]*V+D[4]*tn+D[5]*Z+K[1],yn=D[6]*V+D[7]*tn+D[8]*Z+K[2];if(!(yn>ie)){P[E]=0;continue}if(!xt(a,t,i,an,An,yn,y,0)){P[E]=0;continue}const kn=y[0]-e[E*2],Tn=y[1]-e[E*2+1];kn*kn+Tn*Tn<=m?(P[E]=1,H+=1):P[E]=0}return H},v=new Float64Array(2),b=[],w=new Int32Array(o).fill(-1),B=new Float64Array(o*2);for(let D=0;D<o;D++){const K=(e[D*2]-u)*g,H=(e[D*2+1]-p)*d;if(fo(a,t,i,K,H,v,0)){const E=b.length;w[D]=E,b.push(D),B[E*2]=v[0],B[E*2+1]=v[1]}}const C=b.length;if(C<6)return null;if(er?.solve_pnp){let D=0,K=0,H=0;for(let Z=0;Z<C;Z++){const an=b[Z]*3;D+=n[an],K+=n[an+1],H+=n[an+2]}D/=C,K/=C,H/=C;const E=new Float32Array(C*3),V=new Float32Array(C*2);for(let Z=0;Z<C;Z++){const an=b[Z];E[Z*3]=n[an*3]-D,E[Z*3+1]=n[an*3+1]-K,E[Z*3+2]=n[an*3+2]-H,V[Z*2]=f*B[Z*2]+u,V[Z*2+1]=r*B[Z*2+1]+p}const tn=er.solve_pnp(E,V,f,r,u,p,c,s,l>>>0);if(tn&&tn.length>=12+C){const Z=new Float64Array(9);for(let yn=0;yn<9;yn++)Z[yn]=tn[yn];const an=new Float64Array([tn[9]-(Z[0]*D+Z[1]*K+Z[2]*H),tn[10]-(Z[3]*D+Z[4]*K+Z[5]*H),tn[11]-(Z[6]*D+Z[7]*K+Z[8]*H)]),An=I(Z,an);if(An>=6)return{R:Z,t:an,inliers:P.slice(),inlierCount:An}}}const M=new Float64Array(144),j=new Float64Array(12),F=new Float64Array(9),x=new Float64Array(9),_=new Float64Array(3),O=D=>{const K=D.length;if(K<6)return!1;let H=0,E=0,V=0;for(let X=0;X<K;X++){const sn=D[X]*3;H+=n[sn],E+=n[sn+1],V+=n[sn+2]}H/=K,E/=K,V/=K;let tn=0;for(let X=0;X<K;X++){const sn=D[X]*3;tn+=Math.hypot(n[sn]-H,n[sn+1]-E,n[sn+2]-V)}const Z=tn>1e-12?Math.sqrt(3)*K/tn:1;M.fill(0);for(let X=0;X<K;X++){const sn=D[X],vn=w[sn];if(vn<0)continue;const mn=(n[sn*3]-H)*Z,Wn=(n[sn*3+1]-E)*Z,Jn=(n[sn*3+2]-V)*Z,Mn=B[vn*2],On=B[vn*2+1];j[0]=mn,j[1]=Wn,j[2]=Jn,j[3]=1,j[4]=0,j[5]=0,j[6]=0,j[7]=0,j[8]=-Mn*mn,j[9]=-Mn*Wn,j[10]=-Mn*Jn,j[11]=-Mn;for(let Gn=0;Gn<12;Gn++){const de=j[Gn];for(let $n=Gn;$n<12;$n++)M[Gn*12+$n]+=de*j[$n]}j[0]=0,j[1]=0,j[2]=0,j[3]=0,j[4]=mn,j[5]=Wn,j[6]=Jn,j[7]=1,j[8]=-On*mn,j[9]=-On*Wn,j[10]=-On*Jn,j[11]=-On;for(let Gn=0;Gn<12;Gn++){const de=j[Gn];for(let $n=Gn;$n<12;$n++)M[Gn*12+$n]+=de*j[$n]}}for(let X=0;X<12;X++)for(let sn=X+1;sn<12;sn++)M[sn*12+X]=M[X*12+sn];const an=go(M,12);if(!an)return!1;F[0]=an[0],F[1]=an[1],F[2]=an[2],F[3]=an[4],F[4]=an[5],F[5]=an[6],F[6]=an[8],F[7]=an[9],F[8]=an[10];let An=an[3],yn=an[7],kn=an[11];if(kn<0){for(let X=0;X<9;X++)F[X]=-F[X];An=-An,yn=-yn,kn=-kn}const Tn=Math.hypot(F[0],F[1],F[2],F[3],F[4],F[5],F[6],F[7],F[8])/Math.sqrt(3);if(!(Tn>1e-12)||!Number.isFinite(Tn))return!1;for(let X=0;X<9;X++)x[X]=F[X]/Tn;let fe=An/Tn,ce=yn/Tn,Nn=kn/Tn;if(x[0]*(x[4]*x[8]-x[5]*x[7])-x[1]*(x[3]*x[8]-x[5]*x[6])+x[2]*(x[3]*x[7]-x[4]*x[6])<0){for(let X=0;X<9;X++)x[X]=-x[X];fe=-fe,ce=-ce,Nn=-Nn}mo(x),_[0]=fe/Z-(x[0]*H+x[1]*E+x[2]*V),_[1]=ce/Z-(x[3]*H+x[4]*E+x[5]*V),_[2]=Nn/Z-(x[6]*H+x[7]*E+x[8]*V);let un=0;for(let X=0;X<K;X++){const sn=D[X]*3;x[6]*n[sn]+x[7]*n[sn+1]+x[8]*n[sn+2]+_[2]>ie&&(un+=1)}return!(un<K*.5)},A=new Float64Array(9),U=new Float64Array(3);let T=!1;const k=new Uint8Array(o);let S=0,h=(l^2654435769)>>>0||12345;const R=D=>(h^=h<<13,h^=h>>>17,h^=h<<5,(h>>>0)%D),G=Math.min(s,C<=10?20:120),L=[];if(O(b)){const D=I(x,_);D>S&&(S=D,T=!0,A.set(x),U.set(_),k.set(P))}for(let D=0;D<G&&S<o*.9;D++){for(L.length=0;L.length<6;){const H=b[R(C)];L.includes(H)||L.push(H)}if(!O(L))continue;const K=I(x,_);K>S&&(S=K,T=!0,A.set(x),U.set(_),k.set(P))}if(!T||S<6)return null;const z=[];for(let D=0;D<o;D++)k[D]&&w[D]>=0&&z.push(D);if(O(z)){const D=I(x,_);D>=S&&(S=D,A.set(x),U.set(_),k.set(P))}return{R:A,t:U,inliers:k,inlierCount:S}}const bo=15,vo=256,xo=10,Po=3,wo=15,So=new Float64Array(16),ho=new Float64Array(16),Io=new Float64Array(16),Ao=new Float64Array(4),Kt=new Float64Array(3),Jt=new Float64Array(3),Ve=new Float64Array(3);let $t=new Uint8Array(32);function ko(n,e,o){const a=So,t=ho;let i=0;for(let g=0;g<16;g++){const d=n[g];if(!Number.isFinite(d))return!1;a[g]=d,t[g]=0}t[0]=1,t[5]=1,t[10]=1,t[15]=1;for(let g=0;g<wo;g++){let d=0;i=a[0]*a[0]+a[5]*a[5]+a[10]*a[10]+a[15]*a[15];for(let m=0;m<3;m++)for(let y=m+1;y<4;y++){const P=a[m*4+y];d+=P*P}if(d<=1e-30*(i+d)||d===0)break;for(let m=0;m<3;m++)for(let y=m+1;y<4;y++){const P=a[m*4+y];if(Math.abs(P)<=1e-30)continue;const I=a[m*4+m],v=a[y*4+y],b=(v-I)/(2*P),w=b===0?1:(b>0?1:-1)/(Math.abs(b)+Math.sqrt(b*b+1)),B=1/Math.sqrt(w*w+1),C=w*B;a[m*4+m]=I-w*P,a[y*4+y]=v+w*P,a[m*4+y]=0,a[y*4+m]=0;for(let M=0;M<4;M++){if(M===m||M===y)continue;const j=a[M*4+m],F=a[M*4+y],x=B*j-C*F,_=C*j+B*F;a[M*4+m]=x,a[m*4+M]=x,a[M*4+y]=_,a[y*4+M]=_}for(let M=0;M<4;M++){const j=t[M*4+m],F=t[M*4+y];t[M*4+m]=B*j-C*F,t[M*4+y]=C*j+B*F}}}let c=0,s=a[0];for(let g=1;g<4;g++){const d=a[g*4+g];d<s&&(s=d,c=g)}const l=t[12+c];if(Math.abs(l)<=1e-15||!Number.isFinite(l))return!1;const f=1/l,r=t[c]*f,u=t[4+c]*f,p=t[8+c]*f;return!Number.isFinite(r)||!Number.isFinite(u)||!Number.isFinite(p)?!1:(e[o]=r,e[o+1]=u,e[o+2]=p,!0)}function Bo(n,e,o,a,t){const i=o*9,c=o*3,s=e[c],l=e[c+1],f=e[c+2];a[t]=-(n[i]*s+n[i+3]*l+n[i+6]*f),a[t+1]=-(n[i+1]*s+n[i+4]*l+n[i+7]*f),a[t+2]=-(n[i+2]*s+n[i+5]*l+n[i+8]*f)}function tr(n,e,o,a,t,i,c,s,l,f,r){if(r<=0)return!0;if(r>Math.PI*.5)return!1;const u=c-n,p=s-e,g=l-o,d=c-a,m=s-t,y=l-i,P=u*u+p*p+g*g,I=d*d+m*m+y*y;if(!(P>1e-36)||!(I>1e-36))return!1;const v=u*d+p*m+g*y;return v*v<=f*P*I}function Xr(n,e,o,a,t,i,c,s,l,f,r,u){const p=o*9,g=c*9,d=n[p]*a+n[p+3]*t+n[p+6]*i,m=n[p+1]*a+n[p+4]*t+n[p+7]*i,y=n[p+2]*a+n[p+5]*t+n[p+8]*i,P=n[g]*s+n[g+3]*l+n[g+6]*f,I=n[g+1]*s+n[g+4]*l+n[g+7]*f,v=n[g+2]*s+n[g+5]*l+n[g+8]*f,b=o*3,w=c*3,B=e[b],C=e[b+1],M=e[b+2],j=e[w],F=e[w+1],x=e[w+2],_=B-j,O=C-F,A=M-x,U=d*d+m*m+y*y,T=d*P+m*I+y*v,k=P*P+I*I+v*v,S=U*k-T*T;if(!(S>1e-12)||!Number.isFinite(S))return!1;const h=d*_+m*O+y*A,R=P*_+I*O+v*A,G=1/S,L=(T*R-k*h)*G,z=(U*R-T*h)*G;if(!(L>ie&&z>ie)||!Number.isFinite(L)||!Number.isFinite(z))return!1;const D=.5*(B+L*d+j+z*P),K=.5*(C+L*m+F+z*I),H=.5*(M+L*y+x+z*v);return!Number.isFinite(D)||!Number.isFinite(K)||!Number.isFinite(H)?!1:(r[u]=D,r[u+1]=K,r[u+2]=H,!0)}function Co(n,e,o,a,t,i,c){const s=a*9,l=a*3,f=Ao,r=t*e[s]+i*e[s+3]+c*e[s+6],u=t*e[s+1]+i*e[s+4]+c*e[s+7],p=t*e[s+2]+i*e[s+5]+c*e[s+8],g=t*o[l]+i*o[l+1]+c*o[l+2];f[0]=e[s]-t*r,f[1]=e[s+1]-t*u,f[2]=e[s+2]-t*p,f[3]=o[l]-t*g;for(let d=0;d<4;d++){const m=f[d];for(let y=d;y<4;y++)n[d*4+y]+=m*f[y]}f[0]=e[s+3]-i*r,f[1]=e[s+4]-i*u,f[2]=e[s+5]-i*p,f[3]=o[l+1]-i*g;for(let d=0;d<4;d++){const m=f[d];for(let y=d;y<4;y++)n[d*4+y]+=m*f[y]}f[0]=e[s+6]-c*r,f[1]=e[s+7]-c*u,f[2]=e[s+8]-c*p,f[3]=o[l+2]-c*g;for(let d=0;d<4;d++){const m=f[d];for(let y=d;y<4;y++)n[d*4+y]+=m*f[y]}}function Eo(n){n[4]=n[1],n[8]=n[2],n[9]=n[6],n[12]=n[3],n[13]=n[7],n[14]=n[11]}function Oo(n,e,o,a,t,i,c,s,l){const f=Io;f.fill(0);let r=0;for(let u=0;u<c;u++){if(!i[u])continue;const p=t[u],g=p*3,d=o[g],m=o[g+1],y=o[g+2];d*d+m*m+y*y<=1e-12||(Co(f,n,e,a[p],d,m,y),r+=1)}return r<2?!1:(Eo(f),ko(f,s,l))}function mr(n,e,o,a,t,i){const c=o*9,s=o*3;return n[c+6]*a+n[c+7]*t+n[c+8]*i+e[s+2]>ie}function Fo(n,e,o,a,t,i,c,s,l){const f=o*9,r=o*3,u=n[f]*c+n[f+1]*s+n[f+2]*l+e[r],p=n[f+3]*c+n[f+4]*s+n[f+5]*l+e[r+1],g=n[f+6]*c+n[f+7]*s+n[f+8]*l+e[r+2];if(!(g>ie))return Math.PI;const d=Math.hypot(u,p,g);if(!(d>1e-18))return Math.PI;const m=(a*u+t*p+i*g)/d,y=m>1?1:m<-1?-1:m;return Math.acos(y)}function Mo(n,e,o,a,t,i,c,s,l,f,r=0){if(c<2)return{ok:!1,x:0,y:0,z:0,inlierCount:0};const u=s>0&&s<Math.PI*.5,p=u?Math.cos(s):0,g=p*p,d=u?1-g:s*s,m=s*s,y=c*(u?d:m)+1,P=l>0&&l<=Math.PI*.5?Math.cos(l):1,I=P*P;let v=!1,b=-1,w=0;const B=(F,x,_,O)=>{let A=0,U=0;for(let T=0;T<c;T++){const k=i[T],S=a[k],h=k*3,R=o[h],G=o[h+1],L=o[h+2];if(R*R+G*G+L*L<=1e-12){O&&(O[T]=0);continue}if(u){const z=S*9,D=S*3,K=n[z]*F+n[z+1]*x+n[z+2]*_+e[D],H=n[z+3]*F+n[z+4]*x+n[z+5]*_+e[D+1],E=n[z+6]*F+n[z+7]*x+n[z+8]*_+e[D+2];if(E>ie){const V=K*K+H*H+E*E,tn=R*K+G*H+L*E,Z=tn*tn;if(V>1e-36&&tn>0&&Z>=g*V){A+=1;const an=1-Z/V;an>0&&(U+=an),O&&(O[T]=1);continue}}O&&(O[T]=0)}else{const z=Fo(n,e,S,R,G,L,F,x,_),D=z*z;D<=m?(A+=1,U+=D,O&&(O[T]=1)):O&&(O[T]=0)}}return A-U/y},C=(F,x,_,O)=>{for(let A=0;A<c;A++){if(!O[A])continue;const U=a[i[A]]*3,T=t[U],k=t[U+1],S=t[U+2];for(let h=A+1;h<c;h++){if(!O[h])continue;const R=a[i[h]]*3;if(tr(T,k,S,t[R],t[R+1],t[R+2],F,x,_,I,l))return!0}}return!1},M=(F,x)=>{const _=i[F],O=i[x],A=a[_],U=a[O];if(A===U)return;const T=_*3,k=O*3,S=o[T],h=o[T+1],R=o[T+2],G=o[k],L=o[k+1],z=o[k+2];if(S*S+h*h+R*R<=1e-12||G*G+L*L+z*z<=1e-12||!Xr(n,t,A,S,h,R,U,G,L,z,Kt,0))return;const D=Kt[0],K=Kt[1],H=Kt[2];if(!mr(n,e,A,D,K,H)||!mr(n,e,U,D,K,H))return;const E=A*3,V=U*3;if(!tr(t[E],t[E+1],t[E+2],t[V],t[V+1],t[V+2],D,K,H,I,l))return;const tn=B(D,K,H,null);tn>b&&(b=tn,Ve[0]=D,Ve[1]=K,Ve[2]=H,v=!0)};if(c<=bo)for(let F=1;F<c;F++)for(let x=0;x<F;x++)M(x,F);else{let F=r+c*131>>>0||2654435769;const x=c-1;for(let _=0;_<vo;_++){F^=F<<13,F^=F>>>17,F^=F<<5;const O=(F>>>0)%c;F^=F<<13,F^=F>>>17,F^=F<<5;let A=(F>>>0)%x;A>=O&&(A+=1),M(O,A)}}if(!v)return f.fill(0,0,c),{ok:!1,x:0,y:0,z:0,inlierCount:0};b=B(Ve[0],Ve[1],Ve[2],f),w=0;for(let F=0;F<c;F++)w+=f[F];$t.length<c&&($t=new Uint8Array(Math.max(c,$t.length*2)));const j=$t;for(let F=0;F<xo&&w>2&&Oo(n,e,o,a,i,f,c,Jt,0);F++){const x=Jt[0],_=Jt[1],O=Jt[2];let A=!0;for(let k=0;k<c;k++)if(f[k]&&!mr(n,e,a[i[k]],x,_,O)){A=!1;break}if(!A)break;const U=B(x,_,O,j);if(U<=b+1e-12||!C(x,_,O,j))break;b=U,Ve[0]=x,Ve[1]=_,Ve[2]=O;let T=0;for(let k=0;k<c;k++){const S=j[k];f[k]=S,T+=S}w=T}return w<2?(f.fill(0,0,c),{ok:!1,x:0,y:0,z:0,inlierCount:0}):{ok:!0,x:Ve[0],y:Ve[1],z:Ve[2],inlierCount:w}}const _o=5*Math.PI/180,Ro=.2,jo=5,Lo=64;function No(n,e){if(e<=n.alive.length)return;let o=Math.max(64,n.alive.length);for(;o<e;)o*=2;const a=new Float64Array(o*3);a.set(n.xyz.subarray(0,n.pointCount*3)),n.xyz=a;const t=new Uint8Array(o*3);t.set(n.rgb.subarray(0,n.pointCount*3)),n.rgb=t;const i=new Uint8Array(o);i.set(n.hasColor.subarray(0,n.pointCount)),n.hasColor=i;const c=new Uint8Array(o);c.set(n.alive.subarray(0,n.pointCount)),n.alive=c}function Wr(n,e,o,a,t=200,i=200,c=200,s=0){const l=n.pointCount;return No(n,l+1),n.xyz[l*3]=e,n.xyz[l*3+1]=o,n.xyz[l*3+2]=a,n.rgb[l*3]=t,n.rgb[l*3+1]=i,n.rgb[l*3+2]=c,n.hasColor[l]=s,n.alive[l]=1,n.pointCount=l+1,l}function ve(n){let e=0;for(let a=0;a<n.pointCount;a++)n.alive[a]&&(e+=1);let o=0;for(let a=0;a<n.numKeypoints;a++){const t=n.pointOf[a];t>=0&&n.alive[t]&&(o+=1)}return{numPoints:e,numObservations:o}}function Te(n){const{pointCount:e,alive:o,numKeypoints:a,pointOf:t}=n,i=new Int32Array(e);let c=0;for(let p=0;p<e;p++)o[p]&&(c+=1);for(let p=0;p<a;p++){const g=t[p];g>=0&&o[g]&&(i[g]+=1)}const s=new Int32Array(e+1);for(let p=0;p<e;p++)s[p+1]=s[p]+i[p];const l=s[e],f=new Int32Array(l),r=new Int32Array(l),u=new Int32Array(s.subarray(0,e));for(let p=0;p<a;p++){const g=t[p];if(g>=0&&o[g]){const d=u[g]++;f[d]=p,r[d]=g}}return{numLivePoints:c,obsKp:f,obsPt:r,ptPtr:s}}function Ar(n){const e=new Float64Array(n.numImages*3);for(let o=0;o<n.numImages;o++)n.registered[o]&&Bo(n.rotation,n.translation,o,e,o*3);return e}function vr(n,e){const o=e*3,a=n[o],t=n[o+1],i=n[o+2];return a*a+t*t+i*i>1e-12}function kr(n){const{pointCount:e,alive:o,numKeypoints:a,pointOf:t,imageOf:i}=n,c=new Int32Array(e);for(let d=0;d<a;d++){const m=t[d];m>=0&&o[m]&&(c[m]+=1)}const s=new Int32Array(e+1);for(let d=0;d<e;d++)s[d+1]=s[d]+c[d];const l=new Int32Array(s[e]),f=new Int32Array(s.subarray(0,e));for(let d=0;d<a;d++){const m=t[d];m>=0&&o[m]&&(l[f[m]++]=i[d])}let r=new Int32Array(Math.max(64,e,o.length));r.fill(-1);let u=new Int32Array(256),p=new Int32Array(256),g=0;return{has(d,m){if(d<e){const y=s[d],P=s[d+1];for(let I=y;I<P;I++)if(l[I]===m)return!0}if(d<r.length){let y=r[d];for(;y!==-1;){if(p[y]===m)return!0;y=u[y]}}return!1},add(d,m){if(d>=r.length){const P=Math.max(d+1,r.length*2),I=new Int32Array(P);I.fill(-1),I.set(r),r=I}if(g>=p.length){const P=p.length*2,I=new Int32Array(P);I.set(u),u=I;const v=new Int32Array(P);v.set(p),p=v}const y=g++;p[y]=m,u[y]=r[d],r[d]=y}}}function Uo(n,e){let o=new Uint8Array(Math.max(64,n.pointCount,n.alive.length));const{imageOffset:a,pointOf:t,alive:i}=n,c=a[e],s=a[e+1];for(let l=c;l<s;l++){const f=t[l];if(f>=0&&i[f]){if(f>=o.length){const r=new Uint8Array(Math.max(f+1,o.length*2));r.set(o),o=r}o[f]=1}}return{has(l,f){return f===e&&l<o.length&&o[l]===1},add(l,f){if(f===e){if(l>=o.length){const r=new Uint8Array(Math.max(l+1,o.length*2));r.set(o),o=r}o[l]=1}}}}function To(n,e,o,a,t,i,c,s,l){let f=0,r=o,u=a;const p=new Uint8Array(Math.max(2,a));let g=0;for(;u>=2;){const d=Mo(n.rotation,n.translation,n.rays,n.imageOf,e,r,u,n.maxAngleErrorRad,n.minTriangulationAngleRad,p,t+g*97);if(!d.ok){s&&c!==void 0&&g===0&&(s[c]=1);break}let m=i.curStamp+1;m===2147483647&&(i.stamp.fill(0),m=1),i.curStamp=m;let y=0;for(let w=0;w<u;w++){if(!p[w])continue;const B=r[w],C=n.imageOf[B],M=qt(n,B,d.x,d.y,d.z);i.stamp[C]!==m?(i.stamp[C]=m,i.slot[C]=w,i.err[C]=M,y+=1):M<i.err[C]?(p[i.slot[C]]=0,i.slot[C]=w,i.err[C]=M):p[w]=0}if(y<2){s&&c!==void 0&&g===0&&(s[c]=1);break}const P=Wr(n,d.x,d.y,d.z);let I=0;for(let w=0;w<u;w++)if(p[w]){const B=r[w];n.pointOf[B]=P,l&&l.add(P,n.imageOf[B]),f+=1}else I+=1;if(I<Po)break;const v=new Int32Array(I);let b=0;for(let w=0;w<u;w++)p[w]||(v[b++]=r[w]);r=v,u=I,g+=1}return f}function Br(n,e){qr(n);const o=Ar(n),{registered:a,corrPtr:t,corrTarget:i,imageOf:c,pointOf:s,imageOffset:l,numImages:f,rays:r}=n;let u=-1;if(e){let v=0;for(let b=0;b<f;b++)if(e[b]&&(v+=1,u=b,v>1)){u=-1;break}if(v===0)return 0}const p=u>=0?Uo(n,u):kr(n),g={stamp:new Int32Array(f),slot:new Int32Array(f),err:new Float64Array(f),curStamp:0};let d=0,m=new Int32Array(32);const y=new Uint8Array(n.numKeypoints),P=new Int32Array(n.numKeypoints);let I=0;for(let v=0;v<f;v++){if(!a[v]||e&&!e[v])continue;const b=l[v],w=l[v+1];for(let B=b;B<w;B++){const C=t[B],M=t[B+1];if(C===M||!vr(r,B))continue;if(s[B]<0){let _=-1,O=n.maxAngleErrorRad;for(let A=C;A<M;A++){const U=i[A],T=c[U];if(!a[T])continue;const k=s[U];if(k<0||!n.alive[k]||p.has(k,v))continue;const S=k*3,h=qt(n,B,n.xyz[S],n.xyz[S+1],n.xyz[S+2]);h<=O&&(O=h,_=k)}_>=0&&(s[B]=_,p.add(_,v),d+=1)}if(y[B])continue;I+=1,I===2147483647&&(P.fill(0),I=1);let j=0;const F=s[B]<0,x=M-C+(F?1:0);m.length<x&&(m=new Int32Array(Math.max(x,m.length*2))),F&&(m[j++]=B,P[B]=I);for(let _=C;_<M;_++){const O=i[_],A=c[O];a[A]&&(s[O]>=0||vr(r,O)&&P[O]!==I&&(P[O]=I,m[j++]=O))}j>=2&&(d+=To(n,o,m,j,B,g,B,y,p))}}return d}function Hr(n){qr(n);const e=Ar(n),{pairImages:o,matchPtr:a,matchKpA:t,matchKpB:i,registered:c,pointOf:s,alive:l,imageOf:f,rays:r,rotation:u,translation:p,maxAngleErrorRad:g,minTriangulationAngleRad:d}=n,m=kr(n),y=o.length>>>1,P=new Float64Array(3),I=g>0&&g<Math.PI*.5,v=I?Math.cos(g):0,b=v*v,w=d>0&&d<=Math.PI*.5?Math.cos(d):1,B=w*w;let C=0;for(let M=0;M<y;M++){const j=o[M*2],F=o[M*2+1];if(!c[j]||!c[F])continue;const x=a[M],_=a[M+1],O=_-x;if(O===0)continue;let A=0;for(let K=x;K<_;K++){const H=s[t[K]];H>=0&&l[H]&&H===s[i[K]]&&(A+=1)}if(A>=Ro*O)continue;const U=j*9,T=j*3,k=F*9,S=F*3,h=e[T],R=e[T+1],G=e[T+2],L=e[S],z=e[S+1],D=e[S+2];for(let K=x;K<_;K++){const H=t[K],E=i[K],V=s[H]>=0&&l[s[H]]?s[H]:-1,tn=s[E]>=0&&l[s[E]]?s[E]:-1;if(!(V>=0&&tn>=0))if(V>=0||tn>=0){const Z=V>=0?V:tn,an=V>=0?E:H;if(!vr(r,an))continue;const An=f[an];if(m.has(Z,An))continue;const yn=Z*3;qt(n,an,n.xyz[yn],n.xyz[yn+1],n.xyz[yn+2])<=_o&&(s[an]=Z,m.add(Z,An),C+=1)}else{const Z=f[H],an=f[E];if(Z===an)continue;const An=r[H*3],yn=r[H*3+1],kn=r[H*3+2],Tn=r[E*3],fe=r[E*3+1],ce=r[E*3+2];if(An*An+yn*yn+kn*kn<=1e-12||Tn*Tn+fe*fe+ce*ce<=1e-12||!Xr(u,e,Z,An,yn,kn,an,Tn,fe,ce,P,0))continue;const Nn=P[0],te=P[1],un=P[2],X=Z===j&&an===F,sn=X?U:Z*9,vn=X?T:Z*3,mn=X?k:an*9,Wn=X?S:an*3,Jn=u[sn+6]*Nn+u[sn+7]*te+u[sn+8]*un+p[vn+2],Mn=u[mn+6]*Nn+u[mn+7]*te+u[mn+8]*un+p[Wn+2];if(!(Jn>ie&&Mn>ie)||!tr(X?h:e[vn],X?R:e[vn+1],X?G:e[vn+2],X?L:e[Wn],X?z:e[Wn+1],X?D:e[Wn+2],Nn,te,un,B,d))continue;if(I){const Gn=u[sn]*Nn+u[sn+1]*te+u[sn+2]*un+p[vn],de=u[sn+3]*Nn+u[sn+4]*te+u[sn+5]*un+p[vn+1],$n=Gn*Gn+de*de+Jn*Jn,Qe=An*Gn+yn*de+kn*Jn;if(!($n>1e-36&&Qe>0&&Qe*Qe>=b*$n))continue;const nt=u[mn]*Nn+u[mn+1]*te+u[mn+2]*un+p[Wn],Re=u[mn+3]*Nn+u[mn+4]*te+u[mn+5]*un+p[Wn+1],we=nt*nt+Re*Re+Mn*Mn,xe=Tn*nt+fe*Re+ce*Mn;if(!(we>1e-36&&xe>0&&xe*xe>=b*we))continue}else if(qt(n,H,Nn,te,un)>g||qt(n,E,Nn,te,un)>g)continue;const On=Wr(n,Nn,te,un);s[H]=On,s[E]=On,m.add(On,Z),m.add(On,an),C+=2}}}return C}function rr(n){const{corrPtr:e,corrTarget:o,imageOf:a,registered:t,pointOf:i,alive:c,xyz:s,numKeypoints:l,numImages:f}=n,r=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,u=kr(n);let p=[],g=[];for(let v=0;v<l;v++){const b=i[v];b>=0&&c[b]&&t[a[v]]&&(p.push(v),g.push(b))}const d=new Int32Array(l),m=new Int32Array(l),y=new Float64Array(l),P=[];let I=0;for(let v=0;v<jo&&p.length>0;v++){const b=v+1;P.length=0;for(let M=0;M<p.length;M++){const j=p[M],F=g[M],x=F*3,_=s[x],O=s[x+1],A=s[x+2],U=e[j],T=e[j+1];for(let k=U;k<T;k++){const S=o[k];if(i[S]>=0)continue;const h=a[S];if(!t[h]||u.has(F,h))continue;const R=Vt(n,S,_,O,A);R>r||(d[S]!==b?(d[S]=b,m[S]=F,y[S]=R,P.push(S)):R<y[S]&&(y[S]=R,m[S]=F))}}if(P.length===0)break;const w=new Map;for(let M=0;M<P.length;M++){const j=P[M],F=m[j],x=a[j];if(u.has(F,x))continue;const _=F*f+x,O=w.get(_);(O===void 0||y[j]<y[O])&&w.set(_,j)}const B=[],C=[];for(const M of w.values()){const j=m[M];i[M]=j,u.add(j,a[M]),B.push(M),C.push(j)}if(B.length===0)break;I+=B.length,p=B,g=C}return I}function or(n,e){const{corrPtr:o,corrTarget:a,pointOf:t,alive:i,xyz:c,imageOf:s}=n,l=n.maxReprojectionErrorPx*n.maxReprojectionErrorPx,f=e??Te(n);if(f.numLivePoints<2)return 0;const{obsKp:r,ptPtr:u}=f,p=n.pointCount+1,g=new Set,d=new Uint8Array(n.pointCount),m=new Int32Array(n.numImages);let y=0;const P=new Map;let I=0;const v=B=>{const C=P.get(B);if(C!==void 0)return C;const M=u[B],j=u[B+1];if(!e)return r.subarray(M,j);let F=0;for(let O=M;O<j;O++)t[r[O]]!==B&&(F+=1);if(F===0)return r.subarray(M,j);const x=new Int32Array(j-M-F);let _=0;for(let O=M;O<j;O++){const A=r[O];t[A]===B&&(x[_++]=A)}return P.set(B,x),x};let b=null,w=f.numLivePoints;for(let B=0;B<Lo&&w>=2;B++){const C=B+1,M=[],j=x=>{if(x<0||!i[x]||d[x]===C)return;const _=v(x),O=_.length;if(O!==0)for(let A=0;A<O;A++){const U=_[A],T=o[U],k=o[U+1];for(let S=T;S<k;S++){const h=a[S],R=t[h];if(R<0||R===x||!i[R]||d[R]===C)continue;const G=x<R?x:R,L=x<R?R:x,z=G*p+L;if(g.has(z))continue;g.add(z);const D=G===x?_:v(G),K=L===x?_:v(L),H=D.length,E=K.length;if(H===0||E===0)continue;y+=1,y===2147483647&&(m.fill(0),y=1);let V=!1;for(let kn=0;kn<H;kn++){const Tn=s[D[kn]];if(m[Tn]===y){V=!0;break}m[Tn]=y}if(!V)for(let kn=0;kn<E;kn++){const Tn=s[K[kn]];if(m[Tn]===y){V=!0;break}m[Tn]=y}if(V)continue;const tn=1/(H+E),Z=(H*c[G*3]+E*c[L*3])*tn,an=(H*c[G*3+1]+E*c[L*3+1])*tn,An=(H*c[G*3+2]+E*c[L*3+2])*tn;let yn=!0;for(let kn=0;kn<H;kn++)if(Vt(n,D[kn],Z,an,An)>l){yn=!1;break}if(yn){for(let kn=0;kn<E;kn++)if(Vt(n,K[kn],Z,an,An)>l){yn=!1;break}}if(yn){d[G]=C,d[L]=C,M.push({a:G,b:L,mx:Z,my:an,mz:An,lenSum:H+E});return}}}};if(b===null)for(let x=0;x<n.pointCount;x++)j(x);else for(let x=0;x<b.length;x++)j(b[x]);if(M.length===0)break;const F=new Array(M.length);for(let x=0;x<M.length;x++){const{a:_,b:O,mx:A,my:U,mz:T,lenSum:k}=M[x],S=v(_),h=v(O),R=new Int32Array(S.length+h.length);R.set(S,0),R.set(h,S.length),P.set(_,R),P.delete(O),n.xyz[_*3]=A,n.xyz[_*3+1]=U,n.xyz[_*3+2]=T,!n.hasColor[_]&&n.hasColor[O]&&(n.rgb[_*3]=n.rgb[O*3],n.rgb[_*3+1]=n.rgb[O*3+1],n.rgb[_*3+2]=n.rgb[O*3+2],n.hasColor[_]=1);for(let G=0;G<h.length;G++)n.pointOf[h[G]]=_;n.alive[O]=0,w-=1,I+=k,F[x]=_}b=F}return I}function ir(n,e){const o=e??Te(n),{obsKp:a,ptPtr:t}=o,{rotation:i,translation:c,imageOf:s,xyz:l,pointOf:f,alive:r}=n;let u=0;for(let p=0;p<n.pointCount;p++){if(!r[p])continue;const g=t[p],d=t[p+1],m=d-g;if(m<2){for(let b=g;b<d;b++)f[a[b]]=-1;r[p]=0,u+=m;continue}const y=l[p*3],P=l[p*3+1],I=l[p*3+2];let v=0;for(let b=g;b<d;b++){const w=a[b],B=s[w],C=B*9,M=B*3;i[C+6]*y+i[C+7]*P+i[C+8]*I+c[M+2]>ie||(v+=1)}if(v!==0)if(m-v<2){for(let b=g;b<d;b++)f[a[b]]=-1;r[p]=0,u+=m}else for(let b=g;b<d;b++){const w=a[b],B=s[w],C=B*9,M=B*3;i[C+6]*y+i[C+7]*P+i[C+8]*I+c[M+2]>ie||(f[w]=-1,u+=1)}}return u}function _t(n,e,o,a){const t=n.maxReprojectionErrorPx,i=n.minTriangulationAngleRad,c=t*t,s=i>0&&i<=Math.PI*.5?Math.cos(i):1,l=s*s,f=a??Te(n),{obsKp:r,ptPtr:u}=f,{xyz:p,pointOf:g,alive:d,imageOf:m}=n,y=Ar(n),P=new Int32Array(n.numImages),I=new Int32Array(n.numImages),v=new Float64Array(n.numImages);let b=0,w=new Int32Array(32),B=0;for(let C=0;C<n.pointCount;C++){if(!d[C])continue;const M=u[C],j=u[C+1],F=j-M;if(!a&&F<2){for(let k=M;k<j;k++)g[r[k]]=-1;d[C]=0,B+=F;continue}const x=p[C*3],_=p[C*3+1],O=p[C*3+2];if(!Number.isFinite(x)||!Number.isFinite(_)||!Number.isFinite(O)){let k=0;for(let S=M;S<j;S++){const h=r[S];(!a||g[h]===C)&&(g[h]=-1,k+=1)}d[C]=0,B+=k;continue}w.length<F&&(w=new Int32Array(Math.max(F,w.length*2))),b+=1,b===2147483647&&(P.fill(0),b=1);let A=0,U=0;for(let k=M;k<j;k++){const S=r[k];if(a&&g[S]!==C)continue;A+=1;const h=Vt(n,S,x,_,O);if(h<=c){const R=m[S];P[R]!==b?(P[R]=b,I[R]=U,v[R]=h,w[U++]=S):h<v[R]?(g[w[I[R]]]=-1,w[I[R]]=S,v[R]=h):g[S]=-1}else g[S]=-1}if(U<2){for(let k=0;k<U;k++)g[w[k]]=-1;d[C]=0,B+=A;continue}B+=A-U;let T=!1;for(let k=0;k<U&&!T;k++){const S=m[w[k]]*3,h=y[S],R=y[S+1],G=y[S+2];for(let L=k+1;L<U;L++){const z=m[w[L]]*3;if(tr(h,R,G,y[z],y[z+1],y[z+2],x,_,O,l,i)){T=!0;break}}}if(!T){for(let k=0;k<U;k++)g[w[k]]=-1;d[C]=0,B+=U}}return B}function cr(n){const{numKeypoints:e,pointOf:o,alive:a,xyz:t}=n;let i=0,c=0;for(let s=0;s<e;s++){const l=o[s];if(l<0||!a[l])continue;const f=Vt(n,s,t[l*3],t[l*3+1],t[l*3+2]);Number.isFinite(f)&&(i+=Math.sqrt(f),c+=1)}return c>0?i/c:0}const Do=900;function zo(n,e,o){const{obsKp:a,ptPtr:t}=o.existingCsr??Te(n),i=o.existingCsr!==void 0,c=[],s=[],l=[],f=[0],r=[];for(let A=0;A<n.pointCount;A++){if(!n.alive[A])continue;const U=t[A],T=t[A+1];r.length=0;let k=!0,S=-1;for(let R=U;R<T;R++){const G=a[R];if(i&&n.pointOf[G]!==A)continue;const L=n.imageOf[G];n.registered[L]&&(o.includeImages&&!o.includeImages[L]||(L<S&&(k=!1),S=L,r.push(G)))}if(r.length<2)continue;k||r.sort((R,G)=>n.imageOf[R]-n.imageOf[G]);const h=c.length;c.push(A);for(let R=0;R<r.length;R++)s.push(r[R]),l.push(h);f.push(s.length)}const u=c.length,p=s.length,g=Int32Array.from(s),d=Int32Array.from(l),m=Int32Array.from(f),y=new Int32Array(p),P=new Int32Array(p),I=new Uint8Array(n.numImages),v=new Uint8Array(n.numCameras);for(let A=0;A<p;A++){const U=n.imageOf[g[A]];y[A]=U;const T=n.imageCamera[U];P[A]=T,I[U]=1,v[T]=1}const b=new Uint8Array(n.numImages*6);for(let A=0;A<n.numImages;A++)if(!I[A]||e.constantPose[A])for(let U=0;U<6;U++)b[A*6+U]=1;for(const A of e.fixedTranslation)A.image>=0&&A.image<n.numImages&&(b[A.image*6+3+A.axis]=1);let w=0;const B=new Int32Array(n.numImages*6).fill(-1),C=new Int32Array(n.numImages).fill(-1),M=new Int32Array(n.numImages);for(let A=0;A<n.numImages;A++){let U=0;for(let T=0;T<6;T++)b[A*6+T]||(U===0&&(C[A]=w),B[A*6+T]=w++,U+=1);M[A]=U}const j=w,F=new Array(n.numCameras),x=new Int32Array(n.numCameras*Cn).fill(-1);for(let A=0;A<n.numCameras;A++){if(!v[A]||o.constantCamera?.[A]){F[A]=[];continue}const U=hr(n.cameraModel[A],o.refineFocalLength,o.refinePrincipalPoint,o.refineExtraParams);F[A]=U;for(let T=0;T<U.length;T++)x[A*Cn+U[T]]=w++}const _=new Int32Array(w).fill(-1);for(let A=0;A<n.numImages;A++){const U=C[A],T=M[A];for(let k=0;k<T;k++)_[U+k]=A}const O=new Int32Array(p+1);for(let A=0;A<p;A++)O[A+1]=O[A]+M[y[A]]+F[P[A]].length;return{activePts:c,numPts:u,numObs:p,numPoseY:j,numY:w,obsKp:g,obsPt:d,obsImg:y,obsCam:P,activePtPtr:m,usedImg:I,poseParamIdx:B,imgPoseStart:C,imgPoseLen:M,yToImg:_,camFreeCols:F,camParamIdx:x,obsPtr:O}}function Mt(n,e,o){const a=o.gradientTolerance??1e-4,t=zo(n,e,o),{activePts:i,numPts:c,numObs:s,numPoseY:l,numY:f,obsKp:r,obsPt:u,obsImg:p,obsCam:g,activePtPtr:d,usedImg:m,poseParamIdx:y,imgPoseStart:P,imgPoseLen:I,yToImg:v,camFreeCols:b,camParamIdx:w,obsPtr:B}=t;if(c===0||s===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};const C=new Float64Array(n.rotation),M=new Float64Array(n.translation),j=new Float64Array(n.cameraParams),F=new Float64Array(c*3);for(let N=0;N<c;N++){const nn=i[N]*3;F[N*3]=n.xyz[nn],F[N*3+1]=n.xyz[nn+1],F[N*3+2]=n.xyz[nn+2]}const x=new Float64Array(n.rotation.length),_=new Float64Array(n.translation.length),O=new Float64Array(n.cameraParams.length),A=new Float64Array(c*3),U=B[s],T=new Int32Array(s),k=new Uint8Array(s),S=new Int32Array(U),h=new Float64Array(s*2),R=new Float64Array(U),G=new Float64Array(U),L=new Float64Array(s*6),z=f<=Do,D=z?new Float64Array(U*3):new Float64Array(0),K=z?new Float64Array(f*f):new Float64Array(0),H=z?new Int32Array(0):new Int32Array(n.numImages),E=z?new Uint8Array(0):new Uint8Array(n.numImages);let V=0;const tn=z?new Int32Array(0):new Int32Array(n.numCameras).fill(-1),Z=z?new Int32Array(0):new Int32Array(n.numCameras),an=z?new Uint8Array(0):new Uint8Array(n.numCameras);let An=0;if(!z){for(let N=0;N<n.numImages;N++){H[N]=V;const nn=I[N];V+=nn*nn}for(let N=0;N<n.numCameras;N++){Z[N]=An;const nn=b[N];nn.length>0&&(tn[N]=w[N*Cn+nn[0]],An+=nn.length*nn.length)}}const yn=z?new Float64Array(0):new Float64Array(V),kn=z?new Float64Array(0):new Float64Array(V),Tn=z?new Float64Array(0):new Float64Array(n.numImages*6),fe=z?new Float64Array(0):new Float64Array(An),ce=z?new Float64Array(0):new Float64Array(An),Nn=z?new Float64Array(0):new Float64Array(n.numCameras*Cn),te=new Float64Array(f),un=new Float64Array(c*3),X=new Float64Array(f),sn=new Float64Array(c*3),vn=new Float64Array(c*9),mn=new Float64Array(c*9),Wn=new Float64Array(2),Jn=new Float64Array(6),Mn=new Float64Array(2*Cn),On=new Float64Array(12),Gn=(N,nn,cn,hn)=>{let In=0,gn=0;for(let dn=0;dn<s;dn++){const xn=r[dn],rn=p[dn],Dn=g[dn],Y=u[dn],fn=n.cameraModel[Dn],q=rn*9,Pn=rn*3,ln=Y*3,bn=hn[ln],pn=hn[ln+1],J=hn[ln+2],on=N[q]*bn+N[q+1]*pn+N[q+2]*J+nn[Pn],wn=N[q+3]*bn+N[q+4]*pn+N[q+5]*J+nn[Pn+1],Sn=N[q+6]*bn+N[q+7]*pn+N[q+8]*J+nn[Pn+2];if(!(Sn>ie)||!xt(cn,Dn,fn,on,wn,Sn,Wn,0))continue;const jn=Wn[0]-n.xy[xn*2],Bn=Wn[1]-n.xy[xn*2+1];In+=Math.hypot(jn,Bn),gn+=1}return gn>0?In/gn:0},de=(N,nn,cn,hn,In)=>{let gn=0,dn=0,xn=0;In&&(te.fill(0),un.fill(0),X.fill(0),sn.fill(0),vn.fill(0),k.fill(0),z?K.fill(0):(yn.fill(0),fe.fill(0)));for(let rn=0;rn<s;rn++){const Dn=r[rn],Y=p[rn],fn=g[rn],q=u[rn],Pn=n.cameraModel[fn],ln=Y*9,bn=Y*3,pn=q*3,J=hn[pn],on=hn[pn+1],wn=hn[pn+2],Sn=N[ln]*J+N[ln+1]*on+N[ln+2]*wn,jn=N[ln+3]*J+N[ln+4]*on+N[ln+5]*wn,Bn=N[ln+6]*J+N[ln+7]*on+N[ln+8]*wn,Hn=Sn+nn[bn],oe=jn+nn[bn+1],ae=Bn+nn[bn+2];if(!(ae>ie)){if(!In&&k[rn])return{cost:1/0,meanErr:1/0};In&&(T[rn]=0,h[rn*2]=0,h[rn*2+1]=0,L.fill(0,rn*6,rn*6+6));continue}if(!(In?Gr(cn,fn,Pn,Hn,oe,ae,Wn,Jn,Mn):xt(cn,fn,Pn,Hn,oe,ae,Wn,0))){if(!In&&k[rn])return{cost:1/0,meanErr:1/0};In&&(T[rn]=0,h[rn*2]=0,h[rn*2+1]=0,L.fill(0,rn*6,rn*6+6));continue}const ke=Wn[0]-n.xy[Dn*2],Ft=Wn[1]-n.xy[Dn*2+1],Ut=ke*ke+Ft*Ft,Tt=Math.sqrt(1+Ut);if(gn+=Tt-1,xn+=1,!In)continue;dn+=Math.sqrt(Ut),k[rn]=1;const Be=1/Math.sqrt(Tt),yt=ke*Be,rt=Ft*Be;h[rn*2]=yt,h[rn*2+1]=rt;const ut=Jn[0],Ce=Jn[1],ee=Jn[2],ue=Jn[3],Ee=Jn[4],He=Jn[5],Ze=(ut*N[ln]+Ce*N[ln+3]+ee*N[ln+6])*Be,Ge=(ut*N[ln+1]+Ce*N[ln+4]+ee*N[ln+7])*Be,Oe=(ut*N[ln+2]+Ce*N[ln+5]+ee*N[ln+8])*Be,Ke=(ue*N[ln]+Ee*N[ln+3]+He*N[ln+6])*Be,$=(ue*N[ln+1]+Ee*N[ln+4]+He*N[ln+7])*Be,Q=(ue*N[ln+2]+Ee*N[ln+5]+He*N[ln+8])*Be,Rn=rn*6;L[Rn]=Ze,L[Rn+1]=Ge,L[Rn+2]=Oe,L[Rn+3]=Ke,L[Rn+4]=$,L[Rn+5]=Q,un[pn]+=Ze*yt+Ke*rt,un[pn+1]+=Ge*yt+$*rt,un[pn+2]+=Oe*yt+Q*rt;const En=q*9,se=Ze*Ze+Ke*Ke,le=Ze*Ge+Ke*$,Yn=Ze*Oe+Ke*Q,Ye=Ge*Ge+$*$,Je=Ge*Oe+$*Q,Ln=Oe*Oe+Q*Q;vn[En]+=se,vn[En+1]+=le,vn[En+2]+=Yn,vn[En+3]+=le,vn[En+4]+=Ye,vn[En+5]+=Je,vn[En+6]+=Yn,vn[En+7]+=Je,vn[En+8]+=Ln,sn[pn]+=se,sn[pn+1]+=Ye,sn[pn+2]+=Ln,On[0]=-Ce*Bn+ee*jn,On[1]=ut*Bn-ee*Sn,On[2]=-ut*jn+Ce*Sn,On[3]=ut,On[4]=Ce,On[5]=ee,On[6]=-Ee*Bn+He*jn,On[7]=ue*Bn-He*Sn,On[8]=-ue*jn+Ee*Sn,On[9]=ue,On[10]=Ee,On[11]=He;let Xn=0;const me=B[rn],Le=me*3;for(let en=0;en<6;en++){const qn=y[Y*6+en];if(qn<0)continue;const Vn=On[en]*Be,zn=On[6+en]*Be,Fn=me+Xn;S[Fn]=qn,R[Fn]=Vn,G[Fn]=zn,te[qn]+=Vn*yt+zn*rt,X[qn]+=Vn*Vn+zn*zn,z&&(D[Le+Xn*3]=Vn*Ze+zn*Ke,D[Le+Xn*3+1]=Vn*Ge+zn*$,D[Le+Xn*3+2]=Vn*Oe+zn*Q),Xn+=1}const Fe=b[fn];for(let en=0;en<Fe.length;en++){const qn=Fe[en],Vn=w[fn*Cn+qn];if(Vn<0)continue;const zn=Mn[qn]*Be,Fn=Mn[Cn+qn]*Be,be=me+Xn;S[be]=Vn,R[be]=zn,G[be]=Fn,te[Vn]+=zn*yt+Fn*rt,X[Vn]+=zn*zn+Fn*Fn,z&&(D[Le+Xn*3]=zn*Ze+Fn*Ke,D[Le+Xn*3+1]=zn*Ge+Fn*$,D[Le+Xn*3+2]=zn*Oe+Fn*Q),Xn+=1}if(T[rn]=Xn,z&&Xn>0)for(let en=0;en<Xn;en++){const qn=S[me+en],Vn=R[me+en],zn=G[me+en];for(let Fn=en;Fn<Xn;Fn++){const be=S[me+Fn];K[be*f+qn]+=Vn*R[me+Fn]+zn*G[me+Fn]}}else if(!z&&Xn>0){const en=I[Y];if(en>0){const Vn=H[Y];for(let zn=0;zn<en;zn++){const Fn=me+zn,be=R[Fn],mt=G[Fn];for(let qe=zn;qe<en;qe++){const ot=me+qe;yn[Vn+qe*en+zn]+=be*R[ot]+mt*G[ot]}}}const qn=Fe.length;if(qn>0){const Vn=Z[fn],zn=me+en;for(let Fn=0;Fn<qn;Fn++){const be=zn+Fn,mt=R[be],qe=G[be];for(let ot=Fn;ot<qn;ot++){const Dt=zn+ot;fe[Vn+ot*qn+Fn]+=mt*R[Dt]+qe*G[Dt]}}}}}return{cost:gn,meanErr:xn>0?dn/xn:0}};let $n=de(C,M,j,F,!0);const Qe=$n.cost,nt=()=>{let N=0;for(let nn=0;nn<f;nn++){const cn=Math.abs(te[nn]);cn>N&&(N=cn)}for(let nn=0;nn<c*3;nn++){const cn=Math.abs(un[nn]);cn>N&&(N=cn)}return N};if(nt()<=a)return{iterations:0,initialCost:Qe,finalCost:$n.cost,numObservations:s,meanReprojErrorPx:$n.meanErr,converged:!0};const Re=new Float64Array(f),we=new Float64Array(c*3),xe=new Float64Array(f),ne=new Float64Array(f),et=new Float64Array(c*3),je=new Float64Array(c*3),Xe=z?new Float64Array(f*f):new Float64Array(0),Xt=z?new Float64Array(f):new Float64Array(0);let Pe=z?new Float64Array(216):new Float64Array(0);const De=z?new Int32Array(f):new Int32Array(0),Pt=z?new Int32Array(f):new Int32Array(0);let ge=z?new Int32Array(Math.min(f,128)):new Int32Array(0),Kn=z?new Float64Array(216):new Float64Array(0),dt=0;const Se=z?new Float64Array(0):new Float64Array(f),ct=z?new Float64Array(0):new Float64Array(f),at=z?new Float64Array(0):new Float64Array(f),st=z?new Float64Array(0):new Float64Array(f),wt=z?new Float64Array(0):new Float64Array(f),At=(N,nn)=>{nn.fill(0);for(let cn=0;cn<c;cn++){const hn=d[cn],In=d[cn+1];let gn=0,dn=0,xn=0;for(let q=hn;q<In;q++){const Pn=T[q];if(Pn===0)continue;const ln=B[q];let bn=0,pn=0;for(let on=0;on<Pn;on++){const wn=ln+on,Sn=N[S[wn]];bn+=R[wn]*Sn,pn+=G[wn]*Sn}const J=q*6;gn+=L[J]*bn+L[J+3]*pn,dn+=L[J+1]*bn+L[J+4]*pn,xn+=L[J+2]*bn+L[J+5]*pn;for(let on=0;on<Pn;on++){const wn=ln+on;nn[S[wn]]+=R[wn]*bn+G[wn]*pn}}const rn=cn*9,Dn=mn[rn]*gn+mn[rn+1]*dn+mn[rn+2]*xn,Y=mn[rn+3]*gn+mn[rn+4]*dn+mn[rn+5]*xn,fn=mn[rn+6]*gn+mn[rn+7]*dn+mn[rn+8]*xn;for(let q=hn;q<In;q++){const Pn=T[q];if(Pn===0)continue;const ln=B[q],bn=q*6,pn=L[bn]*Dn+L[bn+1]*Y+L[bn+2]*fn,J=L[bn+3]*Dn+L[bn+4]*Y+L[bn+5]*fn;for(let on=0;on<Pn;on++){const wn=ln+on;nn[S[wn]]-=R[wn]*pn+G[wn]*J}}}for(let cn=0;cn<f;cn++)nn[cn]+=Re[cn]*N[cn]},he=f-l,kt=z&&he>0?new Int32Array(he):new Int32Array(0),pt=z&&he>0?new Int32Array(he):new Int32Array(0);let Ie=z&&he>0?new Int32Array(Math.min(he,16)):new Int32Array(0),Zn=z&&he>0?new Float64Array(Math.min(he,16)*3):new Float64Array(0),lt=0;const Bt=N=>{if(N>ge.length){let nn=ge.length;for(;nn<N;)nn*=2;const cn=new Int32Array(nn);cn.set(ge),ge=cn}if(N*3>Kn.length){let nn=Kn.length;for(;nn<N*3;)nn*=2;const cn=new Float64Array(nn);cn.set(Kn),Kn=cn,Pe=new Float64Array(nn)}},ft=N=>{if(N>Ie.length){let nn=Ie.length;for(;nn<N;)nn*=2;const cn=new Int32Array(nn);cn.set(Ie),Ie=cn}if(N*3>Zn.length){let nn=Zn.length;for(;nn<N*3;)nn*=2;const cn=new Float64Array(nn);cn.set(Zn),Zn=cn}},ze=()=>{Xe.set(K);for(let N=0;N<f;N++)Xe[N*f+N]+=Re[N];for(let N=0;N<c;N++){const nn=d[N],cn=d[N+1];let hn=0,In=-1,gn=!0,dn=0;lt+=1,lt===2147483647&&(kt.fill(0),lt=1);for(let J=nn;J<cn;J++){const on=T[J];if(on===0)continue;const wn=B[J],Sn=wn*3;for(let jn=0;jn<on;jn++){const Bn=S[wn+jn],Hn=Sn+jn*3;if(Bn<l){if(Bn<=In){gn=!1;break}In=Bn;const oe=hn++;Bt(hn),ge[oe]=Bn;const ae=oe*3;Kn[ae]=D[Hn],Kn[ae+1]=D[Hn+1],Kn[ae+2]=D[Hn+2]}else{const oe=Bn-l;let ae;if(kt[oe]===lt)ae=pt[oe];else{ae=dn++,kt[oe]=lt,pt[oe]=ae,ft(dn),Ie[ae]=Bn;const ke=ae*3;Zn[ke]=0,Zn[ke+1]=0,Zn[ke+2]=0}const Ae=ae*3;Zn[Ae]+=D[Hn],Zn[Ae+1]+=D[Hn+1],Zn[Ae+2]+=D[Hn+2]}}if(!gn)break}if(gn){if(dn>0){for(let J=1;J<dn;J++){const on=Ie[J],wn=Zn[J*3],Sn=Zn[J*3+1],jn=Zn[J*3+2];let Bn=J-1;for(;Bn>=0&&Ie[Bn]>on;)Ie[Bn+1]=Ie[Bn],Zn[(Bn+1)*3]=Zn[Bn*3],Zn[(Bn+1)*3+1]=Zn[Bn*3+1],Zn[(Bn+1)*3+2]=Zn[Bn*3+2],Bn-=1;Ie[Bn+1]=on,Zn[(Bn+1)*3]=wn,Zn[(Bn+1)*3+1]=Sn,Zn[(Bn+1)*3+2]=jn}Bt(hn+dn);for(let J=0;J<dn;J++){const on=hn++;ge[on]=Ie[J],Kn[on*3]=Zn[J*3],Kn[on*3+1]=Zn[J*3+1],Kn[on*3+2]=Zn[J*3+2]}}}else{dt+=1,dt===2147483647&&(De.fill(0),dt=1),hn=0;for(let J=nn;J<cn;J++){const on=T[J];if(on===0)continue;const wn=B[J],Sn=wn*3;for(let jn=0;jn<on;jn++){const Bn=S[wn+jn];let Hn;De[Bn]===dt?Hn=Pt[Bn]:(Hn=hn++,De[Bn]=dt,Pt[Bn]=Hn,Bt(hn),ge[Hn]=Bn,Kn[Hn*3]=0,Kn[Hn*3+1]=0,Kn[Hn*3+2]=0),Kn[Hn*3]+=D[Sn+jn*3],Kn[Hn*3+1]+=D[Sn+jn*3+1],Kn[Hn*3+2]+=D[Sn+jn*3+2]}}}if(hn===0)continue;const xn=N*9,rn=mn[xn],Dn=mn[xn+1],Y=mn[xn+2],fn=mn[xn+3],q=mn[xn+4],Pn=mn[xn+5],ln=mn[xn+6],bn=mn[xn+7],pn=mn[xn+8];for(let J=0;J<hn;J++){const on=J*3,wn=Kn[on],Sn=Kn[on+1],jn=Kn[on+2];Pe[on]=wn*rn+Sn*fn+jn*ln,Pe[on+1]=wn*Dn+Sn*q+jn*bn,Pe[on+2]=wn*Y+Sn*Pn+jn*pn}if(gn)for(let J=0;J<hn;J++){const on=J*3,wn=ge[J]*f,Sn=Pe[on],jn=Pe[on+1],Bn=Pe[on+2];for(let Hn=0;Hn<=J;Hn++){const oe=Hn*3;Xe[wn+ge[Hn]]-=Sn*Kn[oe]+jn*Kn[oe+1]+Bn*Kn[oe+2]}}else for(let J=0;J<hn;J++){const on=J*3,wn=ge[J],Sn=wn*f,jn=Pe[on],Bn=Pe[on+1],Hn=Pe[on+2];for(let oe=J;oe<hn;oe++){const ae=oe*3,Ae=ge[oe],ke=jn*Kn[ae]+Bn*Kn[ae+1]+Hn*Kn[ae+2];wn>=Ae?Xe[Sn+Ae]-=ke:Xe[Ae*f+wn]-=ke}}}return Vr(Xe,xe,ne,f,Xt)},Wt=(N,nn,cn,hn,In,gn)=>{for(let dn=0;dn<In;dn++)N[nn+dn*In+dn]+=Re[gn+dn];for(let dn=0;dn<In;dn++)for(let xn=0;xn<=dn;xn++){let rn=N[nn+dn*In+xn];for(let Dn=0;Dn<xn;Dn++)rn-=N[nn+dn*In+Dn]*N[nn+xn*In+Dn];if(dn===xn){if(!(rn>1e-18)||!Number.isFinite(rn))return!1;const Dn=Math.sqrt(rn);N[nn+dn*In+dn]=Dn,cn[hn+dn]=1/Dn}else N[nn+dn*In+xn]=rn*cn[hn+xn]}return!0},Nt=()=>{kn.set(yn);for(let N=0;N<n.numImages;N++){const nn=I[N];nn!==0&&(E[N]=Wt(kn,H[N],Tn,N*6,nn,P[N])?1:0)}if(fe.length>0){ce.set(fe);for(let N=0;N<n.numCameras;N++){const nn=b[N].length;nn!==0&&(an[N]=Wt(ce,Z[N],Nn,N*Cn,nn,tn[N])?1:0)}}},Ct=(N,nn,cn,hn,In,gn,dn,xn)=>{for(let rn=0;rn<In;rn++){let Dn=dn[gn+rn];for(let Y=0;Y<rn;Y++)Dn-=N[nn+rn*In+Y]*xn[gn+Y];xn[gn+rn]=Dn*cn[hn+rn]}for(let rn=In-1;rn>=0;rn--){const Dn=xn[gn+rn]*cn[hn+rn];xn[gn+rn]=Dn;for(let Y=0;Y<rn;Y++)xn[gn+Y]-=N[nn+rn*In+Y]*Dn}},tt=(N,nn)=>{for(let cn=0;cn<n.numImages;cn++){const hn=I[cn];if(hn===0)continue;const In=P[cn];if(!E[cn]){for(let gn=0;gn<hn;gn++)nn[In+gn]=N[In+gn]*wt[In+gn];continue}Ct(kn,H[cn],Tn,cn*6,hn,In,N,nn)}if(fe.length>0)for(let cn=0;cn<n.numCameras;cn++){const hn=b[cn].length;if(hn===0)continue;const In=tn[cn];if(!an[cn]){for(let gn=0;gn<hn;gn++)nn[In+gn]=N[In+gn]*wt[In+gn];continue}Ct(ce,Z[cn],Nn,cn*Cn,hn,In,N,nn)}else for(let cn=0;cn<f;cn++)v[cn]<0&&(nn[cn]=N[cn]*wt[cn])},Ht=()=>{let N=!0,nn=0;for(let gn=0;gn<f;gn++){const dn=X[gn]+Re[gn];wt[gn]=dn>1e-12?1/dn:1,ne[gn]=0;const xn=xe[gn];Se[gn]=xn,nn+=xn*xn}if(nn<=1e-24)return!0;Nt(),tt(Se,ct),at.set(ct);const cn=Math.max(1e-20,1e-16*nn);let hn=0;for(let gn=0;gn<f;gn++)hn+=Se[gn]*ct[gn];if(!Number.isFinite(hn))return!1;let In=0;for(let gn=1;gn<=200;gn++){At(at,st);let dn=0;for(let q=0;q<f;q++)dn+=at[q]*st[q];if(!(dn>1e-30)||!Number.isFinite(dn)){N=gn>1;break}const xn=hn/dn;if(!Number.isFinite(xn))return!1;let rn=0,Dn=0;for(let q=0;q<f;q++)ne[q]+=xn*at[q],Se[q]-=xn*st[q],rn-=ne[q]*(xe[q]+Se[q]),Dn+=Se[q]*Se[q];if(Dn<=cn||rn!==0&&gn*(rn-In)/rn<.1)break;In=rn,tt(Se,ct);let Y=0;for(let q=0;q<f;q++)Y+=Se[q]*ct[q];if(!Number.isFinite(Y))return!1;const fn=Y/Math.max(hn,1e-30);if(!Number.isFinite(fn))return!1;for(let q=0;q<f;q++)at[q]=ct[q]+fn*at[q];hn=Y}if(!N)return!1;for(let gn=0;gn<f;gn++)if(!Number.isFinite(ne[gn]))return!1;return!0},Et=o.refineFocalLength||o.refinePrincipalPoint||o.refineExtraParams,pe=new Uint8Array(n.numCameras);if(Et)for(let N=0;N<n.numCameras;N++)b[N].length===0||o.constantCamera?.[N]||It(j,N,n.cameraModel[N],n.cameraWidth[N],n.cameraHeight[N])&&(pe[N]=1);let re=1e4,ye=2,We=0,Ot=0,Zt=0,St=!0,ht=!1;for(;Ot<o.maxIterations;){Ot+=1;let N=!0;for(let Y=0;Y<c;Y++){const fn=Y*9,q=Y*3,Pn=zt(sn[q])/re,ln=zt(sn[q+1])/re,bn=zt(sn[q+2])/re;if(!uo(vn[fn]+Pn,vn[fn+1],vn[fn+2],vn[fn+4]+ln,vn[fn+5],vn[fn+8]+bn,mn,fn)){N=!1;break}const pn=un[q],J=un[q+1],on=un[q+2];we[q]=mn[fn]*pn+mn[fn+1]*J+mn[fn+2]*on,we[q+1]=mn[fn+3]*pn+mn[fn+4]*J+mn[fn+5]*on,we[q+2]=mn[fn+6]*pn+mn[fn+7]*J+mn[fn+8]*on}if(!N){if(We+=1,re/=ye,ye*=2,We>=10||re<1e-32)break;continue}for(let Y=0;Y<f;Y++)Re[Y]=zt(X[Y])/re,xe[Y]=-te[Y];for(let Y=0;Y<s;Y++){const fn=T[Y];if(fn===0)continue;const q=B[Y],Pn=u[Y]*3,ln=we[Pn],bn=we[Pn+1],pn=we[Pn+2];if(z){const J=q*3;for(let on=0;on<fn;on++)xe[S[q+on]]+=D[J+on*3]*ln+D[J+on*3+1]*bn+D[J+on*3+2]*pn}else{const J=Y*6,on=L[J]*ln+L[J+1]*bn+L[J+2]*pn,wn=L[J+3]*ln+L[J+4]*bn+L[J+5]*pn;for(let Sn=0;Sn<fn;Sn++){const jn=q+Sn;xe[S[jn]]+=R[jn]*on+G[jn]*wn}}}if(!(f===0?!0:z?ze():Ht())){if(We+=1,re/=ye,ye*=2,We>=10||re<1e-32)break;continue}let cn=!0;for(let Y=0;Y<f;Y++)if(!Number.isFinite(ne[Y])){cn=!1;break}if(!cn){if(We+=1,re/=ye,ye*=2,We>=10||re<1e-32)break;continue}je.fill(0);for(let Y=0;Y<s;Y++){const fn=T[Y];if(fn===0)continue;const q=B[Y],Pn=u[Y]*3;if(z){const ln=q*3;for(let bn=0;bn<fn;bn++){const pn=ne[S[q+bn]];je[Pn]+=D[ln+bn*3]*pn,je[Pn+1]+=D[ln+bn*3+1]*pn,je[Pn+2]+=D[ln+bn*3+2]*pn}}else{let ln=0,bn=0;for(let J=0;J<fn;J++){const on=q+J,wn=ne[S[on]];ln+=R[on]*wn,bn+=G[on]*wn}const pn=Y*6;je[Pn]+=L[pn]*ln+L[pn+3]*bn,je[Pn+1]+=L[pn+1]*ln+L[pn+4]*bn,je[Pn+2]+=L[pn+2]*ln+L[pn+5]*bn}}for(let Y=0;Y<c;Y++){const fn=Y*9,q=Y*3,Pn=-un[q]-je[q],ln=-un[q+1]-je[q+1],bn=-un[q+2]-je[q+2],pn=mn[fn]*Pn+mn[fn+1]*ln+mn[fn+2]*bn,J=mn[fn+3]*Pn+mn[fn+4]*ln+mn[fn+5]*bn,on=mn[fn+6]*Pn+mn[fn+7]*ln+mn[fn+8]*bn;if(!Number.isFinite(pn)||!Number.isFinite(J)||!Number.isFinite(on)){cn=!1;break}et[q]=pn,et[q+1]=J,et[q+2]=on}if(!cn){if(We+=1,re/=ye,ye*=2,We>=10||re<1e-32)break;continue}We=0;let hn=0,In=0;for(let Y=0;Y<s;Y++){const fn=T[Y];if(fn===0)continue;const q=B[Y],Pn=Y*6,ln=u[Y]*3,bn=et[ln],pn=et[ln+1],J=et[ln+2];let on=L[Pn]*bn+L[Pn+1]*pn+L[Pn+2]*J,wn=L[Pn+3]*bn+L[Pn+4]*pn+L[Pn+5]*J;for(let Sn=0;Sn<fn;Sn++){const jn=q+Sn,Bn=ne[S[jn]];on+=R[jn]*Bn,wn+=G[jn]*Bn}hn+=h[Y*2]*on+h[Y*2+1]*wn,In+=on*on+wn*wn}const gn=-(hn+.5*In);x.set(C),_.set(M),O.set(j);for(let Y=0;Y<n.numImages;Y++){if(!m[Y])continue;const fn=Y*6,q=y[fn],Pn=y[fn+1],ln=y[fn+2],bn=q>=0?ne[q]:0,pn=Pn>=0?ne[Pn]:0,J=ln>=0?ne[ln]:0;(bn!==0||pn!==0||J!==0)&&Ir(bn,pn,J,C,Y*9,x,Y*9);const on=y[fn+3],wn=y[fn+4],Sn=y[fn+5];on>=0&&(_[Y*3]+=ne[on]),wn>=0&&(_[Y*3+1]+=ne[wn]),Sn>=0&&(_[Y*3+2]+=ne[Sn])}for(let Y=0;Y<n.numCameras;Y++){const fn=b[Y];for(let q=0;q<fn.length;q++){const Pn=fn[q],ln=w[Y*Cn+Pn];ln>=0&&(O[Y*Cn+Pn]+=ne[ln])}}for(let Y=0;Y<c*3;Y++)A[Y]=F[Y]+et[Y];let dn=!1;if(Et){for(let Y=0;Y<n.numCameras;Y++)if(!(b[Y].length===0||o.constantCamera?.[Y]||pe[Y])&&It(O,Y,n.cameraModel[Y],n.cameraWidth[Y],n.cameraHeight[Y])){dn=!0;break}}if(dn){if(re/=ye,ye*=2,re<1e-32)break;continue}const xn=de(x,_,O,A,!1);if(!Number.isFinite(xn.cost)){if(re/=ye,ye*=2,re<1e-32)break;continue}const rn=$n.cost-xn.cost,Dn=gn>0?rn/gn:-1;if(Dn>.001){Zt+=1,C.set(x),M.set(_),j.set(O),F.set(A);const Y=Math.abs(rn)<=o.functionTolerance*Math.max(1e-12,$n.cost);if(Y||Ot>=o.maxIterations){$n=xn,St=!1,Y&&(ht=!0);break}$n=de(C,M,j,F,!0),St=!0;const fn=2*Dn-1,q=Math.max(1/3,1-fn*fn*fn);if(re=Math.min(re/q,1e16),ye=2,nt()<=a){ht=!0;break}}else if(re/=ye,ye*=2,re<1e-32)break}if(Zt>0){n.rotation.set(C),n.translation.set(M),Et&&(n.cameraParams.set(j),n.raysDirty=!0);for(let N=0;N<c;N++){const nn=i[N]*3;n.xyz[nn]=F[N*3],n.xyz[nn+1]=F[N*3+1],n.xyz[nn+2]=F[N*3+2]}}const fr=St?$n.meanErr:Gn(C,M,j,F);return{iterations:Ot,initialCost:Qe,finalCost:$n.cost,numObservations:s,meanReprojErrorPx:fr,converged:ht}}var Go=`// ---------------------------------------------------------------------------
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
// Coordinate centering:
//   - 3D points \`ptXyz\` and image translations \`imgPose[9..11]\` are shifted
//     on the host in Float64 around the scene median point.
//   - Observed keypoints \`obsStatic.u/v\` are centered by each camera's
//     initial principal point \`(cx0, cy0)\` in Float64; \`camParams[2..3]\`
//     (or \`[1..2]\` for 1-focal models) store \`(cx - cx0, cy - cy0)\`.
//
// NOTE: Each entry point uses its own explicit GPUBindGroupLayout in
// \`gpuSchurBa.ts\`, binds at most 8 storage buffers (within WebGPU's baseline
// guarantee), and writes every bound \`read_write\` buffer.
// ---------------------------------------------------------------------------

const WG_SIZE: u32 = 64u;
const CAM_PARAM_STRIDE: u32 = 12u;
const IMG_POSE_STRIDE: u32 = 12u;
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

struct ImgStatic {
  poseIdx0: i32,
  poseIdx1: i32,
  poseIdx2: i32,
  poseIdx3: i32,
  poseIdx4: i32,
  poseIdx5: i32,
  obsStart: u32,
  obsEnd: u32,
  poseStart: i32,
  poseLen: u32,
  blockOff: u32,
  _pad: u32,
};

struct CamStatic {
  kind: u32,
  obsStart: u32,
  obsEnd: u32,
  blockOff: u32,
  numFree: u32,
  blockStart: i32,
  _pad0: u32,
  _pad1: u32,
  paramIdx: array<i32, 12>,
  freeCols: array<u32, 8>,
};

struct ObsEval {
  jx0: vec3f,
  wrx: f32,
  jx1: vec3f,
  wry: f32,
  s0: f32,
  s1: f32,
  valid: u32,
  _pad: u32,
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
@group(0) @binding(2)  var<storage, read> imgStatic: array<ImgStatic>;
@group(0) @binding(3)  var<storage, read> camStatic: array<CamStatic>;
@group(0) @binding(4)  var<storage, read> sceneParams: array<f32>; // [imgPose (12*numImages), camParams (12*numCameras)]
@group(0) @binding(5)  var<storage, read> ptXyz: array<vec4f>;
@group(0) @binding(6)  var<storage, read_write> obsEvalRW: array<ObsEval>;
@group(0) @binding(7)  var<storage, read_write> obsJyRW: array<vec4f>;
@group(0) @binding(8)  var<storage, read_write> wgStats: array<vec4f>;
@group(0) @binding(9)  var<storage, read> ptPtr: array<u32>;
@group(0) @binding(10) var<storage, read> obsEvalR: array<ObsEval>;
@group(0) @binding(11) var<storage, read_write> ptNormalRW: array<PtNormal>;
@group(0) @binding(12) var<storage, read> ptNormalR: array<PtNormal>;
@group(0) @binding(13) var<storage, read_write> ptVinvRW: array<PtVinv>;
@group(0) @binding(14) var<storage, read> ptVinvR: array<PtVinv>;
@group(0) @binding(15) var<storage, read> obsJyR: array<vec4f>;
@group(0) @binding(16) var<storage, read> imgObsList: array<u32>;
@group(0) @binding(17) var<storage, read> camObsList: array<u32>;
@group(0) @binding(18) var<storage, read> camChunks: array<vec4u>; // (cam, start, end, outOff)
@group(0) @binding(19) var<storage, read_write> outY: array<f32>;
@group(0) @binding(20) var<storage, read_write> poseBlocks: array<f32>;
@group(0) @binding(21) var<storage, read_write> diagY: array<f32>;
@group(0) @binding(22) var<storage, read_write> camPartials: array<f32>;
@group(0) @binding(23) var<storage, read_write> camBlockPartials: array<f32>;
@group(0) @binding(24) var<storage, read> inY: array<f32>;
@group(0) @binding(25) var<storage, read_write> deltaXRW: array<vec4f>;
@group(0) @binding(26) var<storage, read> deltaXR: array<vec4f>;
// Resident-GPU batched PCG bindings (explicit per-entry layouts in gpuSchurBa.ts).
@group(0) @binding(27) var<uniform> pcgParams: vec4u; // (numY, numBlocks, numCamChunks, maxIters)
@group(0) @binding(28) var<storage, read_write> pcgScalars: array<f32>; // [rz, pAp, rNormSq, tolSq, done, qPrev, iter, pad]
@group(0) @binding(29) var<storage, read_write> pcgXRZ: array<vec4f>; // (xY, rY, zOrApY, dampY)
@group(0) @binding(30) var<storage, read> outYR: array<f32>;
@group(0) @binding(31) var<storage, read_write> inYRW: array<f32>;
@group(0) @binding(32) var<storage, read> pcgBlocks: array<vec4u>; // (start, len, lOff, invDOff)
@group(0) @binding(33) var<storage, read> pcgBlockData: array<f32>;
@group(0) @binding(34) var<storage, read> camPartialsR: array<f32>;
@group(0) @binding(35) var<storage, read> rhsYR: array<f32>;
@group(0) @binding(36) var<storage, read_write> pcgIndirect: array<u32>;

var<workgroup> wgBuf0: array<f32, 64>;
var<workgroup> wgBuf1: array<f32, 64>;
var<workgroup> wgU32: array<u32, 64>;
var<workgroup> wgVec: array<f32, 64u * 8u>;

fn isFiniteF32(v: f32) -> bool {
  return (v == v) && (abs(v) < 3.4e38);
}

fn lmDampDiagonal(diag: f32) -> f32 {
  var safeDiag = 0.0;
  if (diag > 0.0 && isFiniteF32(diag)) {
    safeDiag = diag;
  }
  return clamp(safeDiag, 1e-6, 1e32);
}

fn softL1Cost(sq: f32) -> f32 {
  // Numerically stable form of sqrt(1 + sq) - 1 (avoids cancellation for small sq).
  return sq / (sqrt(1.0 + sq) + 1.0);
}

fn getImgPoseIdx(img: ImgStatic, d: u32) -> i32 {
  switch (d) {
    case 0u: { return img.poseIdx0; }
    case 1u: { return img.poseIdx1; }
    case 2u: { return img.poseIdx2; }
    case 3u: { return img.poseIdx3; }
    case 4u: { return img.poseIdx4; }
    default: { return img.poseIdx5; }
  }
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
  } else if (kind == MODEL_RADIAL) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return vec3f(0.0, 0.0, 0.0); }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    let k1 = sceneParams[camOff + 3u];
    let k2 = sceneParams[camOff + 4u];
    let r2 = a * a + b * b;
    let radial = 1.0 + k1 * r2 + k2 * r2 * r2;
    mx = a * radial;
    my = b * radial;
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
    let ab2 = 2.0 * a * b;
    mx = a * radial + p1 * ab2 + p2 * (r2 + 2.0 * a * a);
    my = b * radial + p1 * (r2 + 2.0 * b * b) + p2 * ab2;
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

  if (kind == MODEL_SIMPLE_PINHOLE) {
    fx = sceneParams[camOff];
    if (!(fx > 0.0)) { return res; }
    fy = fx;
    dcx = sceneParams[camOff + 1u];
    dcy = sceneParams[camOff + 2u];
    res.dParam0[0] = mx;  res.dParam1[0] = my;
    res.dParam0[1] = 1.0; res.dParam1[1] = 0.0;
    res.dParam0[2] = 0.0; res.dParam1[2] = 1.0;
  } else if (kind == MODEL_PINHOLE) {
    fx = sceneParams[camOff];
    fy = sceneParams[camOff + 1u];
    if (!(fx > 0.0) || !(fy > 0.0)) { return res; }
    dcx = sceneParams[camOff + 2u];
    dcy = sceneParams[camOff + 3u];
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
  res.dPoint0 = vec3f(fxJ00 * invZ, fxJ01 * invZ, -(fxJ00 * a + fxJ01 * b) * invZ);
  res.dPoint1 = vec3f(fyJ10 * invZ, fyJ11 * invZ, -(fyJ10 * a + fyJ11 * b) * invZ);
  res.ok = true;
  return res;
}

// ---------------------------------------------------------------------------
// 1. evalObs: per-observation Soft-L1 residual, cost, J_p, J_y (ZERO atomics)
// Bindings: U0, S1..S5 (read), S6..S8 (read_write)  [8 storage buffers]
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
    let img = imgStatic[obs.img];
    let cam = camStatic[obs.cam];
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

    let pr = projectWithJacobian(camOff, cam.kind, xc, yc, zc);
    var ev: ObsEval;
    ev.jx0 = vec3f(0.0);
    ev.wrx = 0.0;
    ev.jx1 = vec3f(0.0);
    ev.wry = 0.0;
    ev.s0 = 0.0;
    ev.s1 = 0.0;
    ev.valid = 0u;
    ev._pad = 0u;

    if (pr.ok) {
      let rx = pr.u - obs.u;
      let ry = pr.v - obs.v;
      let sq = rx * rx + ry * ry;
      let s1 = sqrt(1.0 + sq);
      let w = 1.0 / sqrt(s1);
      let wrx = rx * w;
      let wry = ry * w;

      localCost = softL1Cost(sq);
      localErr = sqrt(sq);
      localValid = 1.0;

      let p0 = pr.dPoint0;
      let p1 = pr.dPoint1;

      ev.jx0 = vec3f(
        (p0.x * r0.x + p0.y * r1.x + p0.z * r2.x) * w,
        (p0.x * r0.y + p0.y * r1.y + p0.z * r2.y) * w,
        (p0.x * r0.z + p0.y * r1.z + p0.z * r2.z) * w,
      );
      ev.jx1 = vec3f(
        (p1.x * r0.x + p1.y * r1.x + p1.z * r2.x) * w,
        (p1.x * r0.y + p1.y * r1.y + p1.z * r2.y) * w,
        (p1.x * r0.z + p1.y * r1.z + p1.z * r2.z) * w,
      );
      ev.wrx = wrx;
      ev.wry = wry;
      ev.s0 = wrx;
      ev.s1 = wry;
      ev.valid = 1u;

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

      var localLen = 0u;
      let csrBase = obs.csrStart;
      for (var d = 0u; d < 6u; d++) {
        let gIdx = getImgPoseIdx(img, d);
        if (gIdx < 0) { continue; }
        obsJyRW[csrBase + localLen] = vec4f(dPose0[d] * w, dPose1[d] * w, bitcast<f32>(u32(gIdx)), 0.0);
        localLen += 1u;
      }
      for (var j = 0u; j < cam.numFree; j++) {
        let col = cam.freeCols[j];
        let gIdx = cam.paramIdx[col];
        if (gIdx < 0) { continue; }
        obsJyRW[csrBase + localLen] = vec4f(pr.dParam0[col] * w, pr.dParam1[col] * w, bitcast<f32>(u32(gIdx)), 0.0);
        localLen += 1u;
      }
    } else {
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        obsJyRW[csrBase + i] = vec4f(0.0);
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
// 2a. reducePoints: deterministic point-grouped V_p (sym 3x3) and gX_p
// Bindings: U0, S9 (read), S10 (read), S11 (rw), S8 (rw)  [4 storage buffers]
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
      if (ev.valid == 0u) { continue; }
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
// 2b. invertPointsAndRhsObs: damp V_p, diagonally equilibrated 3x3 inverse,
//     compute vInvGx, and write obsEval.s0/s1 = Jx_o * vInvGx for rhsY.
// Bindings: U0, S9 (read), S12 (read), S13 (rw), S6 (rw), S8 (rw) [5 storage]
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

      if (!isFiniteF32(det) || abs(det) <= 1e-12) {
        singular = 1u;
      } else {
        let invDet = 1.0 / det;
        out.v00 = c00 * invDet * s0 * s0;
        out.v01 = c01 * invDet * s0 * s1;
        out.v02 = c02 * invDet * s0 * s2;
        out.v11 = c11 * invDet * s1 * s1;
        out.v12 = c12 * invDet * s1 * s2;
        out.v22 = c22 * invDet * s2 * s2;

        let vgx0 = out.v00 * n.gx0 + out.v01 * n.gx1 + out.v02 * n.gx2;
        let vgx1 = out.v01 * n.gx0 + out.v11 * n.gx1 + out.v12 * n.gx2;
        let vgx2 = out.v02 * n.gx0 + out.v12 * n.gx1 + out.v22 * n.gx2;
        if (!isFiniteF32(vgx0) || !isFiniteF32(vgx1) || !isFiniteF32(vgx2)) {
          singular = 1u;
        } else {
          out.vgx0 = vgx0;
          out.vgx1 = vgx1;
          out.vgx2 = vgx2;
          out.ok = 1.0;

          let start = ptPtr[p];
          let end = ptPtr[p + 1u];
          let vg = vec3f(vgx0, vgx1, vgx2);
          for (var o = start; o < end; o++) {
            let ev = obsEvalRW[o];
            if (ev.valid == 0u) {
              obsEvalRW[o].s0 = 0.0;
              obsEvalRW[o].s1 = 0.0;
            } else {
              obsEvalRW[o].s0 = dot(ev.jx0, vg);
              obsEvalRW[o].s1 = dot(ev.jx1, vg);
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
// 3a. buildPoseBlocks: 1 workgroup per image -> lower-tri pose block + diagY
// Bindings: U0, S2, S16, S1, S10, S15 (read), S20, S21 (rw)  [7 storage]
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
  var blockOff = 0u;
  var pStart = 0u;
  if (validImg) {
    let img = imgStatic[imgIdx];
    k = min(img.poseLen, MAX_POSE_FREE);
    obsStart = img.obsStart;
    obsEnd = img.obsEnd;
    blockOff = img.blockOff;
    if (k > 0u) {
      pStart = u32(img.poseStart);
    }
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
      if (obsEvalR[o].valid == 0u) { continue; }
      let csrBase = obsStatic[o].csrStart;
      var j0: array<f32, MAX_POSE_FREE>;
      var j1: array<f32, MAX_POSE_FREE>;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        j0[i] = e.x;
        j1[i] = e.y;
      }
      var tIdx = 0u;
      for (var j = 0u; j < k; j++) {
        let jx = j0[j];
        let jy = j1[j];
        for (var i = 0u; i <= j; i++) {
          let x = j0[i] * jx + j1[i] * jy;
          let s = tri[tIdx];
          let t = s + x;
          if (abs(s) >= abs(x)) {
            comp[tIdx] += (s - t) + x;
          } else {
            comp[tIdx] += (x - t) + s;
          }
          tri[tIdx] = t;
          tIdx += 1u;
        }
      }
    }
  }

  // Unrolled pair reductions (11 calls vs 21): identical tree order, ~48% fewer barriers, strictly uniform.
  let p0 = wgReduceSumPair(tid, tri[0] + comp[0], tri[1] + comp[1]);
  let p1 = wgReduceSumPair(tid, tri[2] + comp[2], tri[3] + comp[3]);
  let p2 = wgReduceSumPair(tid, tri[4] + comp[4], tri[5] + comp[5]);
  let p3 = wgReduceSumPair(tid, tri[6] + comp[6], tri[7] + comp[7]);
  let p4 = wgReduceSumPair(tid, tri[8] + comp[8], tri[9] + comp[9]);
  let p5 = wgReduceSumPair(tid, tri[10] + comp[10], tri[11] + comp[11]);
  let p6 = wgReduceSumPair(tid, tri[12] + comp[12], tri[13] + comp[13]);
  let p7 = wgReduceSumPair(tid, tri[14] + comp[14], tri[15] + comp[15]);
  let p8 = wgReduceSumPair(tid, tri[16] + comp[16], tri[17] + comp[17]);
  let p9 = wgReduceSumPair(tid, tri[18] + comp[18], tri[19] + comp[19]);
  let p10 = wgReduceSum(tid, tri[20] + comp[20]);
  if (tid == 0u && isActive) {
    if (0u < k) {
      poseBlocks[blockOff + 0u] = p0.x; diagY[pStart + 0u] = p0.x;
    }
    if (1u < k) {
      poseBlocks[blockOff + 1u * k + 0u] = p0.y;
      poseBlocks[blockOff + 1u * k + 1u] = p1.x; diagY[pStart + 1u] = p1.x;
    }
    if (2u < k) {
      poseBlocks[blockOff + 2u * k + 0u] = p1.y;
      poseBlocks[blockOff + 2u * k + 1u] = p2.x;
      poseBlocks[blockOff + 2u * k + 2u] = p2.y; diagY[pStart + 2u] = p2.y;
    }
    if (3u < k) {
      poseBlocks[blockOff + 3u * k + 0u] = p3.x;
      poseBlocks[blockOff + 3u * k + 1u] = p3.y;
      poseBlocks[blockOff + 3u * k + 2u] = p4.x;
      poseBlocks[blockOff + 3u * k + 3u] = p4.y; diagY[pStart + 3u] = p4.y;
    }
    if (4u < k) {
      poseBlocks[blockOff + 4u * k + 0u] = p5.x;
      poseBlocks[blockOff + 4u * k + 1u] = p5.y;
      poseBlocks[blockOff + 4u * k + 2u] = p6.x;
      poseBlocks[blockOff + 4u * k + 3u] = p6.y;
      poseBlocks[blockOff + 4u * k + 4u] = p7.x; diagY[pStart + 4u] = p7.x;
    }
    if (5u < k) {
      poseBlocks[blockOff + 5u * k + 0u] = p7.y;
      poseBlocks[blockOff + 5u * k + 1u] = p8.x;
      poseBlocks[blockOff + 5u * k + 2u] = p8.y;
      poseBlocks[blockOff + 5u * k + 3u] = p9.x;
      poseBlocks[blockOff + 5u * k + 4u] = p9.y;
      poseBlocks[blockOff + 5u * k + 5u] = p10; diagY[pStart + 5u] = p10;
    }
  }
}

// ---------------------------------------------------------------------------
// 3b. buildCamBlocksChunked: 1 workgroup per cam chunk -> partial lower-tri
// Bindings: U0, S18, S3, S17, S1, S2, S10, S15 (read), S23 (rw)  [8 storage]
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
    let cam = camStatic[ch.x];
    cLen = min(cam.numFree, MAX_CAM_FREE);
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
      if (obsEvalR[o].valid == 0u) { continue; }
      let obs = obsStatic[o];
      let pLen = imgStatic[obs.img].poseLen;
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
          let x = j0[i] * jx + j1[i] * jy;
          let s = tri[tIdx];
          let t = s + x;
          if (abs(s) >= abs(x)) {
            comp[tIdx] += (s - t) + x;
          } else {
            comp[tIdx] += (x - t) + s;
          }
          tri[tIdx] = t;
          tIdx += 1u;
        }
      }
    }
  }

  // Unrolled pair reductions (18 calls vs 36): identical tree order, 50% fewer barriers, strictly uniform.
  let c0 = wgReduceSumPair(tid, tri[0] + comp[0], tri[1] + comp[1]);
  let c1 = wgReduceSumPair(tid, tri[2] + comp[2], tri[3] + comp[3]);
  let c2 = wgReduceSumPair(tid, tri[4] + comp[4], tri[5] + comp[5]);
  let c3 = wgReduceSumPair(tid, tri[6] + comp[6], tri[7] + comp[7]);
  let c4 = wgReduceSumPair(tid, tri[8] + comp[8], tri[9] + comp[9]);
  let c5 = wgReduceSumPair(tid, tri[10] + comp[10], tri[11] + comp[11]);
  let c6 = wgReduceSumPair(tid, tri[12] + comp[12], tri[13] + comp[13]);
  let c7 = wgReduceSumPair(tid, tri[14] + comp[14], tri[15] + comp[15]);
  let c8 = wgReduceSumPair(tid, tri[16] + comp[16], tri[17] + comp[17]);
  let c9 = wgReduceSumPair(tid, tri[18] + comp[18], tri[19] + comp[19]);
  let c10 = wgReduceSumPair(tid, tri[20] + comp[20], tri[21] + comp[21]);
  let c11 = wgReduceSumPair(tid, tri[22] + comp[22], tri[23] + comp[23]);
  let c12 = wgReduceSumPair(tid, tri[24] + comp[24], tri[25] + comp[25]);
  let c13 = wgReduceSumPair(tid, tri[26] + comp[26], tri[27] + comp[27]);
  let c14 = wgReduceSumPair(tid, tri[28] + comp[28], tri[29] + comp[29]);
  let c15 = wgReduceSumPair(tid, tri[30] + comp[30], tri[31] + comp[31]);
  let c16 = wgReduceSumPair(tid, tri[32] + comp[32], tri[33] + comp[33]);
  let c17 = wgReduceSumPair(tid, tri[34] + comp[34], tri[35] + comp[35]);
  let cTri = (cLen * (cLen + 1u)) >> 1u;
  if (tid == 0u && isActive) {
    if (0u < cTri) { camBlockPartials[outOff + 0u] = c0.x; }
    if (1u < cTri) { camBlockPartials[outOff + 1u] = c0.y; }
    if (2u < cTri) { camBlockPartials[outOff + 2u] = c1.x; }
    if (3u < cTri) { camBlockPartials[outOff + 3u] = c1.y; }
    if (4u < cTri) { camBlockPartials[outOff + 4u] = c2.x; }
    if (5u < cTri) { camBlockPartials[outOff + 5u] = c2.y; }
    if (6u < cTri) { camBlockPartials[outOff + 6u] = c3.x; }
    if (7u < cTri) { camBlockPartials[outOff + 7u] = c3.y; }
    if (8u < cTri) { camBlockPartials[outOff + 8u] = c4.x; }
    if (9u < cTri) { camBlockPartials[outOff + 9u] = c4.y; }
    if (10u < cTri) { camBlockPartials[outOff + 10u] = c5.x; }
    if (11u < cTri) { camBlockPartials[outOff + 11u] = c5.y; }
    if (12u < cTri) { camBlockPartials[outOff + 12u] = c6.x; }
    if (13u < cTri) { camBlockPartials[outOff + 13u] = c6.y; }
    if (14u < cTri) { camBlockPartials[outOff + 14u] = c7.x; }
    if (15u < cTri) { camBlockPartials[outOff + 15u] = c7.y; }
    if (16u < cTri) { camBlockPartials[outOff + 16u] = c8.x; }
    if (17u < cTri) { camBlockPartials[outOff + 17u] = c8.y; }
    if (18u < cTri) { camBlockPartials[outOff + 18u] = c9.x; }
    if (19u < cTri) { camBlockPartials[outOff + 19u] = c9.y; }
    if (20u < cTri) { camBlockPartials[outOff + 20u] = c10.x; }
    if (21u < cTri) { camBlockPartials[outOff + 21u] = c10.y; }
    if (22u < cTri) { camBlockPartials[outOff + 22u] = c11.x; }
    if (23u < cTri) { camBlockPartials[outOff + 23u] = c11.y; }
    if (24u < cTri) { camBlockPartials[outOff + 24u] = c12.x; }
    if (25u < cTri) { camBlockPartials[outOff + 25u] = c12.y; }
    if (26u < cTri) { camBlockPartials[outOff + 26u] = c13.x; }
    if (27u < cTri) { camBlockPartials[outOff + 27u] = c13.y; }
    if (28u < cTri) { camBlockPartials[outOff + 28u] = c14.x; }
    if (29u < cTri) { camBlockPartials[outOff + 29u] = c14.y; }
    if (30u < cTri) { camBlockPartials[outOff + 30u] = c15.x; }
    if (31u < cTri) { camBlockPartials[outOff + 31u] = c15.y; }
    if (32u < cTri) { camBlockPartials[outOff + 32u] = c16.x; }
    if (33u < cTri) { camBlockPartials[outOff + 33u] = c16.y; }
    if (34u < cTri) { camBlockPartials[outOff + 34u] = c17.x; }
    if (35u < cTri) { camBlockPartials[outOff + 35u] = c17.y; }
  }
}

// ---------------------------------------------------------------------------
// 4a. reducePoses: 1 workgroup per image -> outY[poseStart..+k] = sum Jy^T * s
// Bindings: U0, S2, S16, S1, S10, S15 (read), S19 (rw)  [6 storage]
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
    let img = imgStatic[imgIdx];
    k = min(img.poseLen, MAX_POSE_FREE);
    obsStart = img.obsStart;
    obsEnd = img.obsEnd;
    if (k > 0u) {
      pStart = u32(img.poseStart);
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
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let s0 = ev.s0;
      let s1 = ev.s1;
      let csrBase = obsStatic[o].csrStart;
      for (var i = 0u; i < k; i++) {
        let e = obsJyR[csrBase + i];
        let x = e.x * s0 + e.y * s1;
        let s = acc[i];
        let t = s + x;
        if (abs(s) >= abs(x)) {
          comp[i] += (s - t) + x;
        } else {
          comp[i] += (x - t) + s;
        }
        acc[i] = t;
      }
    }
  }

  // Single 6-step parallel tree reduction (7 barriers vs 24).
  let base = tid * 8u;
  wgVec[base + 0u] = acc[0] + comp[0];
  wgVec[base + 1u] = acc[1] + comp[1];
  wgVec[base + 2u] = acc[2] + comp[2];
  wgVec[base + 3u] = acc[3] + comp[3];
  wgVec[base + 4u] = acc[4] + comp[4];
  wgVec[base + 5u] = acc[5] + comp[5];
  workgroupBarrier();
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    if (tid < stride) {
      let dst = tid * 8u;
      let src = (tid + stride) * 8u;
      for (var j = 0u; j < 6u; j++) {
        wgVec[dst + j] += wgVec[src + j];
      }
    }
    workgroupBarrier();
  }
  if (tid == 0u && isActive) {
    for (var j = 0u; j < k; j++) {
      outY[pStart + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 4b. reduceCamsChunked: 1 workgroup per cam chunk -> camPartials[outOff*8+i]
// Bindings: U0, S18, S17, S3, S1, S2, S10, S15 (read), S22 (rw)  [8 storage]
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
    let cam = camStatic[ch.x];
    cLen = min(cam.numFree, MAX_CAM_FREE);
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
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let obs = obsStatic[o];
      let pLen = imgStatic[obs.img].poseLen;
      let cBase = obs.csrStart + pLen;
      let s0 = ev.s0;
      let s1 = ev.s1;
      for (var i = 0u; i < cLen; i++) {
        let e = obsJyR[cBase + i];
        let x = e.x * s0 + e.y * s1;
        let s = acc[i];
        let t = s + x;
        if (abs(s) >= abs(x)) {
          comp[i] += (s - t) + x;
        } else {
          comp[i] += (x - t) + s;
        }
        acc[i] = t;
      }
    }
  }

  // Single 6-step parallel tree reduction (7 barriers vs 32).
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
  for (var stride = 32u; stride > 0u; stride >>= 1u) {
    if (tid < stride) {
      let dst = tid * 8u;
      let src = (tid + stride) * 8u;
      for (var j = 0u; j < 8u; j++) {
        wgVec[dst + j] += wgVec[src + j];
      }
    }
    workgroupBarrier();
  }
  if (tid == 0u && isActive) {
    for (var j = 0u; j < cLen; j++) {
      camPartials[outOff + j] = wgVec[j];
    }
  }
}

// ---------------------------------------------------------------------------
// 5. schurMatVecPoints: 1 thread per point -> obsEval.s = Jy*vec - Jx*Vinv*b
// Bindings: U0, S9, S1, S15, S14, S24 (read), S6 (rw)  [6 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn schurMatVecPoints(@builtin(global_invocation_id) gid: vec3u) {
  let p = gid.x;
  if (p >= uniforms.numPts) { return; }

  let start = ptPtr[p];
  let end = ptPtr[p + 1u];
  var b = vec3f(0.0);

  for (var o = start; o < end; o++) {
    let ev = obsEvalRW[o];
    if (ev.valid == 0u) {
      obsEvalRW[o].s0 = 0.0;
      obsEvalRW[o].s1 = 0.0;
      continue;
    }
    let obs = obsStatic[o];
    let csrBase = obs.csrStart;
    var jv0 = 0.0;
    var jv1 = 0.0;
    for (var i = 0u; i < obs.csrLen; i++) {
      let e = obsJyR[csrBase + i];
      let vi = inY[bitcast<u32>(e.z)];
      jv0 += e.x * vi;
      jv1 += e.y * vi;
    }
    obsEvalRW[o].s0 = jv0;
    obsEvalRW[o].s1 = jv1;
    b += ev.jx0 * jv0 + ev.jx1 * jv1;
  }

  let vi = ptVinvR[p];
  let t = vec3f(
    vi.v00 * b.x + vi.v01 * b.y + vi.v02 * b.z,
    vi.v01 * b.x + vi.v11 * b.y + vi.v12 * b.z,
    vi.v02 * b.x + vi.v12 * b.y + vi.v22 * b.z,
  );

  for (var o = start; o < end; o++) {
    let ev = obsEvalRW[o];
    if (ev.valid == 0u) { continue; }
    obsEvalRW[o].s0 = ev.s0 - dot(ev.jx0, t);
    obsEvalRW[o].s1 = ev.s1 - dot(ev.jx1, t);
  }
}

// ---------------------------------------------------------------------------
// 6. backSubstituteX: deltaX_p = -Vinv_p * gX_p - Vinv_p * (W_p^T * deltaY)
// Bindings: U0, S9, S1, S15, S10, S14, S24 (read), S25, S8 (rw)  [8 storage]
// ---------------------------------------------------------------------------
@compute @workgroup_size(64)
fn backSubstituteX(
  @builtin(global_invocation_id) gid: vec3u,
  @builtin(local_invocation_id) lid: vec3u,
  @builtin(workgroup_id) wid: vec3u,
) {
  let p = gid.x;
  var bad = 0u;

  if (p < uniforms.numPts) {
    let start = ptPtr[p];
    let end = ptPtr[p + 1u];
    var wt0 = 0.0;
    var wt1 = 0.0;
    var wt2 = 0.0;

    for (var o = start; o < end; o++) {
      let ev = obsEvalR[o];
      if (ev.valid == 0u) { continue; }
      let obs = obsStatic[o];
      let csrBase = obs.csrStart;
      var jv0 = 0.0;
      var jv1 = 0.0;
      for (var i = 0u; i < obs.csrLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = inY[bitcast<u32>(e.z)];
        jv0 += e.x * dyi;
        jv1 += e.y * dyi;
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
      bad = 1u;
      deltaXRW[p] = vec4f(0.0);
    } else {
      deltaXRW[p] = vec4f(dx0, dx1, dx2, 1.0);
    }
  }

  let anyBad = wgReduceOrU32(lid.x, bad);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(0.0, 0.0, 0.0, f32(anyBad));
  }
}

// ---------------------------------------------------------------------------
// 7. evalModelChange: predicted decrease -(r^T J d + 0.5 ||J d||^2)
// Bindings: U0, S1, S10, S15, S26, S24 (read), S8 (rw)  [6 storage]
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

  if (o < uniforms.numObs) {
    let ev = obsEvalR[o];
    if (ev.valid != 0u) {
      let obs = obsStatic[o];
      let dx = deltaXR[obs.pt].xyz;
      var jd0 = dot(ev.jx0, dx);
      var jd1 = dot(ev.jx1, dx);
      let csrBase = obs.csrStart;
      for (var i = 0u; i < obs.csrLen; i++) {
        let e = obsJyR[csrBase + i];
        let dyi = inY[bitcast<u32>(e.z)];
        jd0 += e.x * dyi;
        jd1 += e.y * dyi;
      }
      rJd = ev.wrx * jd0 + ev.wry * jd1;
      jdSq = jd0 * jd0 + jd1 * jd1;
    }
  }

  let pairSum = wgReduceSumPair(lid.x, rJd, jdSq);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(pairSum.x, pairSum.y, 0.0, 0.0);
  }
}

// ---------------------------------------------------------------------------
// 8. evalTrialCost: Soft-L1 cost & depth validity on candidate params + X+dX
// Bindings: U0, S1, S3, S4, S5, S26, S10 (read), S8 (rw)  [7 storage]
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
    let obs = obsStatic[o];
    let cam = camStatic[obs.cam];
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

    let pr = projectOnly(camOff, cam.kind, xc, yc, zc);
    if (pr.z > 0.5) {
      let rx = pr.x - obs.u;
      let ry = pr.y - obs.v;
      let sq = rx * rx + ry * ry;
      localCost = softL1Cost(sq);
    } else if (obsEvalR[o].valid != 0u) {
      invalid = 1u;
    }
  }

  let costSum = wgReduceSum(lid.x, localCost);
  let anyInvalid = wgReduceOrU32(lid.x, invalid);
  if (lid.x == 0u) {
    wgStats[wid.x] = vec4f(costSum, 0.0, 0.0, f32(anyInvalid));
  }
}

// ---------------------------------------------------------------------------
// 9. Resident-GPU Batched PCG (block-Jacobi preconditioned, 1 workgroup)
// Eliminates per-PCG-iteration mapAsync() round-trips.
// ---------------------------------------------------------------------------

// Solve L * L^T * z = r in place into pcgXRZ[start..start+len].z (exact match with factorBlockInPlace).
// Assumes pcgXRZ[start..start+len].y holds r; falls back to diagonal when lOff == 0xffffffffu.
fn applyPcgBlock(blk: vec4u) {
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
    for (var i = 0u; i < MAX_CAM_FREE; i++) {
      if (i < k) {
        pcgXRZ[start + i].z = pcgXRZ[start + i].y * pcgBlockData[dOff + i];
      }
    }
    return;
  }
  let kk = k * k;
  if (lOff > dataLen || kk > dataLen - lOff) {
    return;
  }
  // Forward substitution: L * y = r (store y in .z)
  for (var i = 0u; i < MAX_CAM_FREE; i++) {
    if (i < k) {
      var s = pcgXRZ[start + i].y;
      let rowOff = lOff + i * k;
      for (var j = 0u; j < MAX_CAM_FREE; j++) {
        if (j < i) {
          s -= pcgBlockData[rowOff + j] * pcgXRZ[start + j].z;
        }
      }
      pcgXRZ[start + i].z = s * pcgBlockData[dOff + i];
    }
  }
  // Backward substitution: L^T * z = y
  for (var rev = 0u; rev < MAX_CAM_FREE; rev++) {
    if (rev < k) {
      let i = k - 1u - rev;
      let val = pcgXRZ[start + i].z * pcgBlockData[dOff + i];
      pcgXRZ[start + i].z = val;
      let rowOff = lOff + i * k;
      for (var j = 0u; j < MAX_CAM_FREE; j++) {
        if (j < i) {
          pcgXRZ[start + j].z -= pcgBlockData[rowOff + j] * val;
        }
      }
    }
  }
}

// 9a. pcgInit: U27, S28(rw), S29(rw), S31(rw), S32(r), S33(r)  [5 storage]
@compute @workgroup_size(64)
fn pcgInit(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numBlocks = pcgParams.y;

  // Initialize x=0, compute rNormSq; r is pre-loaded in pcgXRZ[i].y and damp in .w.
  var rNormLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    pcgXRZ[i].x = 0.0;
    pcgXRZ[i].z = 0.0;
    rNormLocal += ri * ri;
  }
  let rNormSq = wgReduceSum(tid, rNormLocal);
  workgroupBarrier();

  for (var b = tid; b < numBlocks; b += WG_SIZE) {
    applyPcgBlock(pcgBlocks[b]);
  }
  workgroupBarrier();

  var rzLocal = 0.0;
  for (var i = tid; i < numY; i += WG_SIZE) {
    let ri = pcgXRZ[i].y;
    let zi = pcgXRZ[i].z;
    inYRW[i] = zi;
    rzLocal += ri * zi;
  }
  let rz = wgReduceSum(tid, rzLocal);

  if (tid == 0u) {
    let tolSq = pcgScalars[3];
    let done = select(0.0, 1.0, rNormSq <= tolSq || !isFiniteF32(rz) || rNormSq <= 1e-24);
    pcgScalars[0] = rz;
    pcgScalars[1] = 0.0;
    pcgScalars[2] = rNormSq;
    pcgScalars[4] = done;
    pcgScalars[5] = 0.0;
    pcgScalars[6] = 0.0;
    pcgScalars[7] = select(1.0, 0.0, isFiniteF32(rz));
    if (done > 0.5) {
      pcgIndirect[0] = 0u;
      pcgIndirect[4] = 0u;
      pcgIndirect[8] = 0u;
    }
  }
}

// 9b. pcgFoldApAndDot: U27, S3(r), S18(r), S24(r), S28(rw), S29(rw), S30(r), S34(r)  [7 storage]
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

  // Fold camPartialsR deterministically on lane 0 (few chunks/free params).
  if (!done && tid == 0u && numCamChunks > 0u) {
    for (var ch = 0u; ch < numCamChunks; ch++) {
      let cInfo = camChunks[ch];
      let cam = camStatic[cInfo.x];
      let cLen = cam.numFree;
      if (cLen == 0u) { continue; }
      let start = u32(cam.blockStart);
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
        pcgIndirect[0] = 0u;
        pcgIndirect[4] = 0u;
        pcgIndirect[8] = 0u;
        if (pcgScalars[6] < 0.5) {
          pcgScalars[7] = 0.0;
        }
      }
    }
  }
}

// 9c. pcgStepUpdate: U27, S28(rw), S29(rw), S31(rw), S32(r), S33(r), S35(r)  [6 storage]
@compute @workgroup_size(64)
fn pcgStepUpdate(@builtin(local_invocation_id) lid: vec3u) {
  let tid = lid.x;
  let numY = pcgParams.x;
  let numBlocks = pcgParams.y;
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
      let pi = inYRW[i];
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
  workgroupBarrier();

  let convergedEarly =
    wasDone ||
    badAlpha ||
    !isFiniteF32(rNormSq) ||
    rNormSq <= tolSq ||
    iter >= maxIters ||
    (iter >= 2.0 && qCur != 0.0 && (iter * (qCur - qPrev)) / qCur < 0.1);

  if (!convergedEarly) {
    for (var b = tid; b < numBlocks; b += WG_SIZE) {
      applyPcgBlock(pcgBlocks[b]);
    }
  }
  workgroupBarrier();

  var rzNewLocal = 0.0;
  if (!convergedEarly) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      rzNewLocal += pcgXRZ[i].y * pcgXRZ[i].z;
    }
  }
  let rzNew = wgReduceSum(tid, rzNewLocal);
  let badBeta = !isFiniteF32(rzNew);
  let beta = select(rzNew / max(rz, 1e-30), 0.0, badBeta);

  if (!convergedEarly) {
    for (var i = tid; i < numY; i += WG_SIZE) {
      inYRW[i] = pcgXRZ[i].z + beta * inYRW[i];
    }
  }

  if (tid == 0u) {
    if (wasDone) {
      pcgScalars[4] = doneFlag;
    } else if (convergedEarly) {
      pcgScalars[2] = rNormSq;
      pcgScalars[4] = 1.0;
      pcgIndirect[0] = 0u;
      pcgIndirect[4] = 0u;
      pcgIndirect[8] = 0u;
      pcgScalars[5] = qCur;
      pcgScalars[6] = iter;
      if (badAlpha || !isFiniteF32(rNormSq)) {
        pcgScalars[7] = 0.0;
      }
    } else {
      pcgScalars[0] = rzNew;
      pcgScalars[2] = rNormSq;
      pcgScalars[4] = select(0.0, 1.0, badBeta);
      if (badBeta) {
        pcgIndirect[0] = 0u;
        pcgIndirect[4] = 0u;
        pcgIndirect[8] = 0u;
      }
      pcgScalars[5] = qCur;
      pcgScalars[6] = iter;
      if (badBeta) {
        pcgScalars[7] = 0.0;
      }
    }
  }
}
`;const Mr=new WeakMap;function W(n,e){return{binding:n,visibility:GPUShaderStage.COMPUTE,buffer:{type:e}}}async function Me(n,e,o,a){const t=n.createBindGroupLayout({label:`keystone-ba:${o}:bgl`,entries:a}),i=n.createPipelineLayout({label:`keystone-ba:${o}:pl`,bindGroupLayouts:[t]}),c=await n.createComputePipelineAsync({label:`keystone-ba:${o}`,layout:i,compute:{module:e,entryPoint:o}});return{layout:t,pipeline:c}}function Yo(n){const e=Mr.get(n);if(e)return e;const o=(async()=>{n.pushErrorScope("validation"),n.pushErrorScope("out-of-memory");try{const a=n.createShaderModule({label:"keystone-gpu-schur-ba",code:Go}),t=W(0,"uniform"),[i,c,s,l,f,r,u,p,g,d,m,y,P,I]=await Promise.all([Me(n,a,"evalObs",[t,W(1,"read-only-storage"),W(2,"read-only-storage"),W(3,"read-only-storage"),W(4,"read-only-storage"),W(5,"read-only-storage"),W(6,"storage"),W(7,"storage"),W(8,"storage")]),Me(n,a,"reducePoints",[t,W(9,"read-only-storage"),W(10,"read-only-storage"),W(11,"storage"),W(8,"storage")]),Me(n,a,"invertPointsAndRhsObs",[t,W(9,"read-only-storage"),W(12,"read-only-storage"),W(13,"storage"),W(6,"storage"),W(8,"storage")]),Me(n,a,"buildPoseBlocks",[t,W(2,"read-only-storage"),W(16,"read-only-storage"),W(1,"read-only-storage"),W(10,"read-only-storage"),W(15,"read-only-storage"),W(20,"storage"),W(21,"storage")]),Me(n,a,"buildCamBlocksChunked",[t,W(18,"read-only-storage"),W(3,"read-only-storage"),W(17,"read-only-storage"),W(1,"read-only-storage"),W(2,"read-only-storage"),W(10,"read-only-storage"),W(15,"read-only-storage"),W(23,"storage")]),Me(n,a,"reducePoses",[t,W(2,"read-only-storage"),W(16,"read-only-storage"),W(1,"read-only-storage"),W(10,"read-only-storage"),W(15,"read-only-storage"),W(19,"storage")]),Me(n,a,"reduceCamsChunked",[t,W(18,"read-only-storage"),W(17,"read-only-storage"),W(3,"read-only-storage"),W(1,"read-only-storage"),W(2,"read-only-storage"),W(10,"read-only-storage"),W(15,"read-only-storage"),W(22,"storage")]),Me(n,a,"schurMatVecPoints",[t,W(9,"read-only-storage"),W(1,"read-only-storage"),W(15,"read-only-storage"),W(14,"read-only-storage"),W(24,"read-only-storage"),W(6,"storage")]),Me(n,a,"backSubstituteX",[t,W(9,"read-only-storage"),W(1,"read-only-storage"),W(15,"read-only-storage"),W(10,"read-only-storage"),W(14,"read-only-storage"),W(24,"read-only-storage"),W(25,"storage"),W(8,"storage")]),Me(n,a,"evalModelChange",[t,W(1,"read-only-storage"),W(10,"read-only-storage"),W(15,"read-only-storage"),W(26,"read-only-storage"),W(24,"read-only-storage"),W(8,"storage")]),Me(n,a,"evalTrialCost",[t,W(1,"read-only-storage"),W(3,"read-only-storage"),W(4,"read-only-storage"),W(5,"read-only-storage"),W(26,"read-only-storage"),W(10,"read-only-storage"),W(8,"storage")]),Me(n,a,"pcgInit",[W(27,"uniform"),W(28,"storage"),W(29,"storage"),W(31,"storage"),W(32,"read-only-storage"),W(33,"read-only-storage"),W(36,"storage")]),Me(n,a,"pcgFoldApAndDot",[W(27,"uniform"),W(3,"read-only-storage"),W(18,"read-only-storage"),W(24,"read-only-storage"),W(28,"storage"),W(29,"storage"),W(30,"read-only-storage"),W(34,"read-only-storage"),W(36,"storage")]),Me(n,a,"pcgStepUpdate",[W(27,"uniform"),W(28,"storage"),W(29,"storage"),W(31,"storage"),W(32,"read-only-storage"),W(33,"read-only-storage"),W(35,"read-only-storage"),W(36,"storage")])]),v=await n.popErrorScope(),b=await n.popErrorScope();return v||b?null:{evalObs:i,reducePoints:c,invertPointsAndRhsObs:s,buildPoseBlocks:l,buildCamBlocksChunked:f,reducePoses:r,reduceCamsChunked:u,schurMatVecPoints:p,backSubstituteX:g,evalModelChange:d,evalTrialCost:m,pcgInit:y,pcgFoldApAndDot:P,pcgStepUpdate:I}}catch{try{await n.popErrorScope()}catch{}try{await n.popErrorScope()}catch{}return null}})();return Mr.set(n,o),o}function qo(n,e,o,a,t){const i=n.createBuffer({label:`keystone-ba:${o}`,size:a,usage:t});return e.push(i),i}function Ue(n,e,o){o instanceof ArrayBuffer?n.queue.writeBuffer(e,0,o):n.queue.writeBuffer(e,0,o.buffer,o.byteOffset,o.byteLength)}function Vo(n,e,o){return n.createBindGroup({layout:e.layout,entries:o.map(([a,t])=>({binding:a,resource:{buffer:t}}))})}const _r=64,xr=12,bt=8,Gt=36,Rr=2048,Xo=1e4,Wo=300,gr=128,jr=1e-6,Lr=32;function Zr(n){for(let e=0;e<n.numCameras;e++){const o=n.cameraModel[e];if(o!==_n.SIMPLE_PINHOLE&&o!==_n.PINHOLE&&o!==_n.SIMPLE_RADIAL&&o!==_n.RADIAL&&o!==_n.OPENCV)return!1}return!0}function Ho(n,e){return n>=Xo||e>Wo}function Zo(n,e,o){const{obsKp:a,ptPtr:t}=o.existingCsr??Te(n),i=o.existingCsr!==void 0,c=[],s=[],l=[],f=[0],r=[];for(let E=0;E<n.pointCount;E++){if(!n.alive[E])continue;const V=t[E],tn=t[E+1];r.length=0;let Z=!0,an=-1;for(let yn=V;yn<tn;yn++){const kn=a[yn];if(i&&n.pointOf[kn]!==E)continue;const Tn=n.imageOf[kn];n.registered[Tn]&&(o.includeImages&&!o.includeImages[Tn]||(Tn<an&&(Z=!1),an=Tn,r.push(kn)))}if(r.length<2)continue;Z||r.sort((yn,kn)=>n.imageOf[yn]-n.imageOf[kn]);const An=c.length;c.push(E);for(let yn=0;yn<r.length;yn++)s.push(r[yn]),l.push(An);f.push(s.length)}const u=c.length,p=s.length,g=Int32Array.from(s),d=Int32Array.from(l),m=Int32Array.from(f),y=new Int32Array(p),P=new Int32Array(p),I=new Uint8Array(n.numImages),v=new Uint8Array(n.numCameras),b=new Uint32Array(n.numImages),w=new Uint32Array(n.numCameras);for(let E=0;E<p;E++){const V=n.imageOf[g[E]];y[E]=V;const tn=n.imageCamera[V];P[E]=tn,I[V]=1,v[tn]=1,b[V]+=1,w[tn]+=1}const B=new Uint8Array(n.numImages*6);for(let E=0;E<n.numImages;E++)if(!I[E]||e.constantPose[E])for(let V=0;V<6;V++)B[E*6+V]=1;for(const E of e.fixedTranslation)E.image>=0&&E.image<n.numImages&&(B[E.image*6+3+E.axis]=1);let C=0;const M=new Int32Array(n.numImages*6).fill(-1),j=new Int32Array(n.numImages).fill(-1),F=new Int32Array(n.numImages),x=new Int32Array(n.numImages);let _=0;for(let E=0;E<n.numImages;E++){let V=0;for(let tn=0;tn<6;tn++)B[E*6+tn]||(V===0&&(j[E]=C),M[E*6+tn]=C++,V+=1);F[E]=V,x[E]=_,_+=V*V}const O=new Array(n.numCameras),A=new Int32Array(n.numCameras*Cn).fill(-1),U=new Int32Array(n.numCameras).fill(-1),T=new Int32Array(n.numCameras);let k=0;for(let E=0;E<n.numCameras;E++){if(!v[E]||o.constantCamera?.[E]){O[E]=[],T[E]=k;continue}const V=hr(n.cameraModel[E],o.refineFocalLength,o.refinePrincipalPoint,o.refineExtraParams);if(O[E]=V,T[E]=k,V.length>0){U[E]=C;for(let tn=0;tn<V.length;tn++)A[E*Cn+V[tn]]=C++;k+=V.length*V.length}}const S=new Int32Array(n.numImages+1);for(let E=0;E<n.numImages;E++)S[E+1]=S[E]+b[E];const h=new Uint32Array(p),R=new Uint32Array(n.numImages);for(let E=0;E<n.numImages;E++)R[E]=S[E];const G=new Int32Array(n.numCameras+1);for(let E=0;E<n.numCameras;E++)G[E+1]=G[E]+w[E];const L=new Uint32Array(p),z=new Uint32Array(n.numCameras);for(let E=0;E<n.numCameras;E++)z[E]=G[E];const D=new Int32Array(p+1);for(let E=0;E<p;E++){const V=y[E],tn=P[E];h[R[V]++]=E,L[z[tn]++]=E,D[E+1]=D[E]+F[V]+O[tn].length}const K=[],H=[];for(let E=0;E<n.numCameras;E++){if(O[E].length===0)continue;const V=G[E],tn=G[E+1];for(let Z=V;Z<tn;Z+=Rr){const an=Math.min(Z+Rr,tn),An=K.length;K.push(E),H.push(E,Z,an,An)}}return{activePts:c,numPts:u,numObs:p,numY:C,obsKp:g,obsPt:d,obsImg:y,obsCam:P,activePtPtr:m,usedImg:I,usedCam:v,poseParamIdx:M,imgPoseStart:j,imgPoseLen:F,poseBlockOff:x,totalPoseBlockCells:_,imgObsPtr:S,imgObsList:h,camFreeCols:O,camParamIdx:A,camBlockStart:U,camBlockOff:T,totalCamBlockCells:k,camObsPtr:G,camObsList:L,camChunks:Uint32Array.from(H),camChunkCam:Int32Array.from(K),numCamChunks:K.length,obsPtr:D}}function Ko(n,e,o,a,t,i,c,s,l){return{obsStaticBytes:Math.max(32,n*32),imgStaticBytes:Math.max(48,a*48),camStaticBytes:Math.max(112,t*112),sceneParamsBytes:Math.max(48,(a+t)*xr*4),ptXyzBytes:Math.max(16,e*16),obsEvalBytes:Math.max(48,n*48),obsJyBytes:Math.max(16,c*16),wgStatsBytes:Math.max(16,l*16),ptPtrBytes:Math.max(16,(e+1)*4),ptNormalBytes:Math.max(48,e*48),ptVinvBytes:Math.max(48,e*48),imgObsListBytes:Math.max(16,n*4),camObsListBytes:Math.max(16,n*4),camChunksBytes:Math.max(16,i*16),vecYBytes:Math.max(16,o*4),poseBlocksBytes:Math.max(16,s*4),camPartialsBytes:Math.max(16,i*bt*4),camBlockPartialsBytes:Math.max(16,i*Gt*4),deltaXBytes:Math.max(16,e*16)}}function Jo(n,e,o,a,t){const i=n.maxStorageBufferBindingSize,c=n.maxBufferSize,s=n.maxComputeWorkgroupsPerDimension;if(o>s||a>s||t>s)return!1;const l=Object.values(e);for(const f of l)if(f>i||f>c)return!1;return!0}function $o(n,e,o,a,t){const{numPts:i,numObs:c,numY:s,obsKp:l,obsPt:f,obsImg:r,obsCam:u,activePtPtr:p,poseParamIdx:g,imgPoseStart:d,imgPoseLen:m,poseBlockOff:y,imgObsPtr:P,camFreeCols:I,camParamIdx:v,camBlockStart:b,camBlockOff:w,camObsPtr:B,numCamChunks:C,obsPtr:M}=e,j=new ArrayBuffer(o.obsStaticBytes),F=new Uint32Array(j),x=new Float32Array(j);for(let S=0;S<c;S++){const h=S*8,R=l[S],G=u[S];F[h]=f[S],F[h+1]=r[S],F[h+2]=G,F[h+3]=M[S],x[h+4]=n.xy[R*2]-a[G],x[h+5]=n.xy[R*2+1]-t[G],F[h+6]=M[S+1]-M[S],F[h+7]=0}const _=new Int32Array(o.imgStaticBytes/4);for(let S=0;S<n.numImages;S++){const h=S*12,R=S*6;_[h]=g[R],_[h+1]=g[R+1],_[h+2]=g[R+2],_[h+3]=g[R+3],_[h+4]=g[R+4],_[h+5]=g[R+5],_[h+6]=P[S],_[h+7]=P[S+1],_[h+8]=d[S],_[h+9]=m[S],_[h+10]=y[S],_[h+11]=0}const O=new Int32Array(o.camStaticBytes/4);for(let S=0;S<n.numCameras;S++){const h=S*28,R=I[S];O[h]=n.cameraModel[S],O[h+1]=B[S],O[h+2]=B[S+1],O[h+3]=w[S],O[h+4]=R.length,O[h+5]=b[S],O[h+6]=0,O[h+7]=0;const G=S*Cn;for(let L=0;L<Cn;L++)O[h+8+L]=v[G+L];for(let L=0;L<R.length&&L<bt;L++)O[h+20+L]=R[L]}const A=new ArrayBuffer(32),U=new Uint32Array(A),T=new Float32Array(A);U[0]=c,U[1]=i,U[2]=s,U[3]=n.numImages,U[4]=n.numCameras,U[5]=C,T[6]=1e-4,T[7]=ie;const k=new Uint32Array(p.buffer,p.byteOffset,p.length);return{obsStaticBufData:j,imgStaticData:_,camStaticData:O,uniformsData:A,uniformsU32:U,uniformsF32:T,ptPtrU32:k}}function Qo(n,e,o,a){let t=0,i=0;for(let c=0;c<n;c++){const s=o[c];s>0&&(t+=1,i+=s*s+s)}for(let c=0;c<e;c++){const s=a[c].length;s>0&&(t+=1,i+=s*s+s)}return{pcgBlockCount:t,pcgDataLen:i}}function ni(n,e,o,a,t,i,c,s,l,f,r,u){const{imgPoseLen:p,imgPoseStart:g,poseBlockOff:d,camFreeCols:m,camBlockStart:y,camBlockOff:P}=o;let I=0,v=0;for(let b=0;b<n;b++){const w=p[b];if(w===0)continue;const B=g[b],C=I*4;if(a[b]){const M=v,j=d[b];for(let x=0;x<w*w;x++)u[M+x]=t[j+x];v+=w*w;const F=v;for(let x=0;x<w;x++)u[F+x]=i[b*6+x];v+=w,r[C]=B,r[C+1]=w,r[C+2]=M,r[C+3]=F}else{r[C]=B,r[C+1]=w,r[C+2]=4294967295,r[C+3]=v;for(let M=0;M<w;M++)u[v+M]=f[B+M];v+=w}I+=1}for(let b=0;b<e;b++){const w=m[b].length;if(w===0)continue;const B=y[b],C=I*4;if(c[b]){const M=v,j=P[b];for(let x=0;x<w*w;x++)u[M+x]=s[j+x];v+=w*w;const F=v;for(let x=0;x<w;x++)u[F+x]=l[b*Cn+x];v+=w,r[C]=B,r[C+1]=w,r[C+2]=M,r[C+3]=F}else{r[C]=B,r[C+1]=w,r[C+2]=4294967295,r[C+3]=v;for(let M=0;M<w;M++)u[v+M]=f[B+M];v+=w}I+=1}return v}function ei(n,e){if(e===0)return[0,0,0];const o=new Float64Array(e),a=new Float64Array(e),t=new Float64Array(e);for(let c=0;c<e;c++)o[c]=n[c*3],a[c]=n[c*3+1],t[c]=n[c*3+2];o.sort(),a.sort(),t.sort();const i=e>>1;return[Number.isFinite(o[i])?o[i]:0,Number.isFinite(a[i])?a[i]:0,Number.isFinite(t[i])?t[i]:0]}function Kr(n){return n===_n.PINHOLE||n===_n.OPENCV?[2,3]:[1,2]}function Nr(n,e,o,a,t,i,c){for(let s=0;s<t;s++)n[e+s*t+s]+=i[c+s];for(let s=0;s<t;s++)for(let l=0;l<=s;l++){let f=n[e+s*t+l];for(let r=0;r<l;r++)f-=n[e+s*t+r]*n[e+l*t+r];if(s===l){if(!(f>1e-18)||!Number.isFinite(f))return!1;const r=Math.sqrt(f);n[e+s*t+s]=r,o[a+s]=1/r}else n[e+s*t+l]=f*o[a+l]}return!0}function Ur(n,e,o,a,t,i){const c=new Float64Array(2);let s=0,l=0,f=0;for(let r=0;r<e.numObs;r++){const u=e.obsKp[r],p=e.obsImg[r],g=e.obsCam[r],d=e.obsPt[r],m=p*9,y=p*3,P=d*3,I=i[P],v=i[P+1],b=i[P+2],w=o[m]*I+o[m+1]*v+o[m+2]*b+a[y],B=o[m+3]*I+o[m+4]*v+o[m+5]*b+a[y+1],C=o[m+6]*I+o[m+7]*v+o[m+8]*b+a[y+2];if(!(C>ie)||!xt(t,g,n.cameraModel[g],w,B,C,c,0))continue;const M=c[0]-n.xy[u*2],j=c[1]-n.xy[u*2+1],F=M*M+j*j;s+=F/(Math.sqrt(1+F)+1),l+=Math.sqrt(F),f+=1}return{cost:s,meanErr:f>0?l/f:0}}function Jr(n,e,o,a,t,i,c){const s=n.numImages;for(let f=0;f<s;f++){const r=f*9,u=f*3,p=f*xr;c[p]=e[r],c[p+1]=e[r+1],c[p+2]=e[r+2],c[p+3]=e[r+3],c[p+4]=e[r+4],c[p+5]=e[r+5],c[p+6]=e[r+6],c[p+7]=e[r+7],c[p+8]=e[r+8],c[p+9]=o[u],c[p+10]=o[u+1],c[p+11]=o[u+2]}const l=s*xr;for(let f=0;f<n.numCameras;f++){const r=f*Cn,u=l+f*Cn,[p,g]=Kr(n.cameraModel[f]);for(let d=0;d<Cn;d++)c[u+d]=a[r+d];c[u+p]=a[r+p]-t[f],c[u+g]=a[r+g]-i[f]}}function ti(n,e,o,a,t,i,c,s,l,f,r,u,p){Jr(n,e,o,a,t,i,c);for(let g=0;g<l;g++){const d=g*3,m=g*4;p[m]=s[d]-f,p[m+1]=s[d+1]-r,p[m+2]=s[d+2]-u,p[m+3]=0}}async function ri(n,e,o,a){if(!n||!Zr(e))return null;const t=await Yo(n);if(!t)return null;const i=a.gradientTolerance??1e-4,c=Zo(e,o,a),{activePts:s,numPts:l,numObs:f,numY:r,usedImg:u,usedCam:p,poseParamIdx:g,imgPoseStart:d,imgPoseLen:m,poseBlockOff:y,totalPoseBlockCells:P,imgObsList:I,camFreeCols:v,camParamIdx:b,camBlockStart:w,camBlockOff:B,totalCamBlockCells:C,camObsList:M,camChunks:j,camChunkCam:F,numCamChunks:x,obsPtr:_}=c;if(l===0||f===0)return{iterations:0,initialCost:0,finalCost:0,numObservations:0,meanReprojErrorPx:0,converged:!0};for(let X=0;X<e.numCameras;X++)if(p[X]&&e.cameraModel[X]>_n.OPENCV)return null;const O=Math.ceil(f/_r),A=Math.ceil(l/_r),U=Math.max(O,A),T=_[f],k=Ko(f,l,r,e.numImages,e.numCameras,x,T,P,U);if(!Jo(n.limits,k,U,e.numImages,x))return null;const S=new Float64Array(e.rotation),h=new Float64Array(e.translation),R=new Float64Array(e.cameraParams),G=new Float64Array(l*3);for(let X=0;X<l;X++){const sn=s[X]*3,vn=e.xyz[sn],mn=e.xyz[sn+1],Wn=e.xyz[sn+2];if(!Number.isFinite(vn)||!Number.isFinite(mn)||!Number.isFinite(Wn))return null;G[X*3]=vn,G[X*3+1]=mn,G[X*3+2]=Wn}const[L,z,D]=ei(G,l),K=new Float64Array(e.numImages*3);for(let X=0;X<e.numImages;X++){const sn=X*9,vn=X*3;K[vn]=h[vn]+S[sn]*L+S[sn+1]*z+S[sn+2]*D,K[vn+1]=h[vn+1]+S[sn+3]*L+S[sn+4]*z+S[sn+5]*D,K[vn+2]=h[vn+2]+S[sn+6]*L+S[sn+7]*z+S[sn+8]*D}const H=new Float64Array(e.numCameras),E=new Float64Array(e.numCameras);for(let X=0;X<e.numCameras;X++){const[sn,vn]=Kr(e.cameraModel[X]);H[X]=R[X*Cn+sn],E[X]=R[X*Cn+vn]}const V=Ur(e,c,S,h,R,G),tn=V.cost;if(!Number.isFinite(tn))return null;const Z=new Float64Array(S.length),an=new Float64Array(K.length),An=new Float64Array(R.length),yn=new Float64Array(G.length),kn=$o(e,c,k,H,E),{uniformsData:Tn,uniformsF32:fe}=kn,ce=new Float32Array(k.sceneParamsBytes/4),Nn=new Float32Array(k.ptXyzBytes/4),te=[],un=(X,sn,vn)=>qo(n,te,X,sn,vn);try{const X=un("uniforms",32,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),sn=un("obsStatic",k.obsStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),vn=un("imgStatic",k.imgStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),mn=un("camStatic",k.camStaticBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Wn=un("sceneParams",k.sceneParamsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Jn=un("ptXyz",k.ptXyzBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Mn=un("obsEval",k.obsEvalBytes,GPUBufferUsage.STORAGE),On=un("obsJy",k.obsJyBytes,GPUBufferUsage.STORAGE),Gn=un("wgStats",k.wgStatsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),de=un("ptPtr",k.ptPtrBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),$n=un("ptNormal",k.ptNormalBytes,GPUBufferUsage.STORAGE),Qe=un("ptVinv",k.ptVinvBytes,GPUBufferUsage.STORAGE),nt=un("imgObsList",k.imgObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Re=un("camObsList",k.camObsListBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),we=un("camChunks",k.camChunksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),xe=un("outY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),ne=un("inY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),et=un("poseBlocks",k.poseBlocksBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),je=un("diagY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Xe=un("camPartials",k.camPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Xt=un("camBlockPartials",k.camBlockPartialsBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),Pe=un("deltaX",k.deltaXBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC),De=un("wgStatsStage",k.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Pt=un("wgStatsStage2",k.wgStatsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ge=un("outYStage",k.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Kn=un("poseBlocksStage",k.poseBlocksBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),dt=un("diagYStage",k.vecYBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Se=un("camPartialsStage",k.camPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),ct=un("camBlockPartialsStage",k.camBlockPartialsBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),at=un("deltaXStage",k.deltaXBytes,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),{pcgBlockCount:st,pcgDataLen:wt}=Qo(e.numImages,e.numCameras,m,v),At=un("pcgParams",16,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST),he=un("pcgScalars",32,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),kt=un("pcgScalarsStage",32,GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),pt=un("pcgXRZ",Math.max(16,r*16),GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST|GPUBufferUsage.COPY_SRC),Ie=un("pcgXRZStage",Math.max(16,r*16),GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST),Zn=un("pcgBlocks",Math.max(16,st*16),GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),lt=un("pcgBlockData",Math.max(16,wt*4),GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),Bt=un("rhsY",k.vecYBytes,GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST),ft=un("pcgIndirect",48,GPUBufferUsage.STORAGE|GPUBufferUsage.INDIRECT|GPUBufferUsage.COPY_DST),ze=new Uint32Array(12),Wt=new Uint32Array([r,st,x,gr]),Nt=new Float32Array(8),Ct=new Float32Array(8),tt=new Float32Array(Math.max(4,r*4)),Ht=new Uint32Array(Math.max(4,st*4)),Et=new Float32Array(Math.max(4,wt));n.queue.writeBuffer(At,0,Wt),Ue(n,sn,kn.obsStaticBufData),Ue(n,vn,kn.imgStaticData),Ue(n,mn,kn.camStaticData),Ue(n,de,kn.ptPtrU32),Ue(n,nt,I),Ue(n,Re,M),x>0&&Ue(n,we,j);const pe=($,Q)=>Vo(n,$,Q),re=pe(t.evalObs,[[0,X],[1,sn],[2,vn],[3,mn],[4,Wn],[5,Jn],[6,Mn],[7,On],[8,Gn]]),ye=pe(t.reducePoints,[[0,X],[9,de],[10,Mn],[11,$n],[8,Gn]]),We=pe(t.invertPointsAndRhsObs,[[0,X],[9,de],[12,$n],[13,Qe],[6,Mn],[8,Gn]]),Ot=pe(t.buildPoseBlocks,[[0,X],[2,vn],[16,nt],[1,sn],[10,Mn],[15,On],[20,et],[21,je]]),Zt=pe(t.buildCamBlocksChunked,[[0,X],[18,we],[3,mn],[17,Re],[1,sn],[2,vn],[10,Mn],[15,On],[23,Xt]]),St=pe(t.reducePoses,[[0,X],[2,vn],[16,nt],[1,sn],[10,Mn],[15,On],[19,xe]]),ht=pe(t.reduceCamsChunked,[[0,X],[18,we],[17,Re],[3,mn],[1,sn],[2,vn],[10,Mn],[15,On],[22,Xe]]),fr=pe(t.schurMatVecPoints,[[0,X],[9,de],[1,sn],[15,On],[14,Qe],[24,ne],[6,Mn]]),N=pe(t.backSubstituteX,[[0,X],[9,de],[1,sn],[15,On],[10,Mn],[14,Qe],[24,ne],[25,Pe],[8,Gn]]),nn=pe(t.evalModelChange,[[0,X],[1,sn],[10,Mn],[15,On],[26,Pe],[24,ne],[8,Gn]]),cn=pe(t.evalTrialCost,[[0,X],[1,sn],[3,mn],[4,Wn],[5,Jn],[26,Pe],[10,Mn],[8,Gn]]),hn=pe(t.pcgInit,[[27,At],[28,he],[29,pt],[31,ne],[32,Zn],[33,lt],[36,ft]]),In=pe(t.pcgFoldApAndDot,[[27,At],[3,mn],[18,we],[24,ne],[28,he],[29,pt],[30,xe],[34,Xe],[36,ft]]),gn=pe(t.pcgStepUpdate,[[27,At],[28,he],[29,pt],[31,ne],[32,Zn],[33,lt],[35,Bt],[36,ft]]),dn=async $=>{if($.length!==0){await Promise.all($.map(Q=>Q.buf.mapAsync(GPUMapMode.READ,0,Q.bytes)));try{for(const Q of $)Q.dst.set(new Float32Array(Q.buf.getMappedRange(0,Q.bytes)))}finally{for(const Q of $)try{Q.buf.unmap()}catch{}}}},xn=$=>{if(r!==0){for(let Q=0;Q<r;Q++)$[Q]=rn[Q];if(x>0){for(let Q=0;Q<e.numCameras;Q++){const Rn=v[Q].length;if(Rn===0)continue;const En=w[Q];for(let se=0;se<Rn;se++)$[En+se]=0}for(let Q=0;Q<x;Q++){const Rn=F[Q],En=v[Rn].length,se=w[Rn],le=Q*bt;for(let Yn=0;Yn<En;Yn++)$[se+Yn]+=Dn[le+Yn]}}}},rn=new Float32Array(Math.max(1,r)),Dn=new Float32Array(Math.max(1,x*bt)),Y=new Float32Array(Math.max(1,x*Gt)),fn=new Float32Array(Math.max(1,P)),q=new Float32Array(U*4),Pn=new Float32Array(U*4),ln=new Float32Array(l*4),bn=new Float64Array(r),pn=new Float64Array(r),J=new Float64Array(r),on=new Float64Array(r),wn=new Float64Array(r),Sn=new Float64Array(r),jn=new Float64Array(r),Bn=new Float64Array(P),Hn=new Float64Array(P),oe=new Float64Array(e.numImages*6),ae=new Uint8Array(e.numImages),Ae=new Float64Array(C),ke=new Float64Array(C),Ft=new Float64Array(e.numCameras*Cn),Ut=new Uint8Array(e.numCameras),Tt=async()=>{ti(e,S,K,R,H,E,ce,G,l,L,z,D,Nn),n.queue.writeBuffer(Wn,0,ce),n.queue.writeBuffer(Jn,0,Nn),n.queue.writeBuffer(X,0,Tn);const $=n.createCommandEncoder(),Q=$.beginComputePass();Q.setPipeline(t.evalObs.pipeline),Q.setBindGroup(0,re),Q.dispatchWorkgroups(O),Q.end(),$.copyBufferToBuffer(Gn,0,De,0,O*16);const Rn=$.beginComputePass();Rn.setPipeline(t.reducePoints.pipeline),Rn.setBindGroup(0,ye),Rn.dispatchWorkgroups(A),r>0&&e.numImages>0&&(Rn.setPipeline(t.buildPoseBlocks.pipeline),Rn.setBindGroup(0,Ot),Rn.dispatchWorkgroups(e.numImages),Rn.setPipeline(t.reducePoses.pipeline),Rn.setBindGroup(0,St),Rn.dispatchWorkgroups(e.numImages)),r>0&&x>0&&(Rn.setPipeline(t.buildCamBlocksChunked.pipeline),Rn.setBindGroup(0,Zt),Rn.dispatchWorkgroups(x),Rn.setPipeline(t.reduceCamsChunked.pipeline),Rn.setBindGroup(0,ht),Rn.dispatchWorkgroups(x)),Rn.end(),$.copyBufferToBuffer(Gn,0,Pt,0,A*16);const En=[{buf:De,bytes:O*16,dst:q},{buf:Pt,bytes:A*16,dst:Pn}];r>0&&(P>0&&($.copyBufferToBuffer(et,0,Kn,0,P*4),En.push({buf:Kn,bytes:P*4,dst:fn})),$.copyBufferToBuffer(je,0,dt,0,r*4),En.push({buf:dt,bytes:r*4,dst:rn}),$.copyBufferToBuffer(xe,0,ge,0,r*4),x>0&&($.copyBufferToBuffer(Xt,0,ct,0,x*Gt*4),En.push({buf:ct,bytes:x*Gt*4,dst:Y}),$.copyBufferToBuffer(Xe,0,Se,0,x*bt*4),En.push({buf:Se,bytes:x*bt*4,dst:Dn}))),n.queue.submit([$.finish()]);const se=r>0?ge.mapAsync(GPUMapMode.READ,0,r*4):null;await dn(En);let le=0,Yn=0,Ye=0;for(let Ln=0;Ln<O;Ln++)le+=q[Ln*4],Yn+=q[Ln*4+1],Ye+=q[Ln*4+3];if(!Number.isFinite(le)){if(se){await se.catch(()=>{});try{ge.unmap()}catch{}}return null}let Je=0;for(let Ln=0;Ln<A;Ln++){const Xn=Pn[Ln*4+2];Xn>Je&&(Je=Xn)}if(r>0){if(P>0)for(let Ln=0;Ln<P;Ln++)Bn[Ln]=fn[Ln];for(let Ln=0;Ln<r;Ln++)pn[Ln]=rn[Ln];if(x>0){Ae.fill(0);for(let Ln=0;Ln<x;Ln++){const Xn=F[Ln],me=v[Xn].length,Le=B[Xn],Fe=Ln*Gt;let en=0;for(let qn=0;qn<me;qn++)for(let Vn=0;Vn<=qn;Vn++)Ae[Le+qn*me+Vn]+=Y[Fe+en],en+=1}for(let Ln=0;Ln<e.numCameras;Ln++){const Xn=v[Ln].length;if(Xn===0)continue;const me=w[Ln],Le=B[Ln];for(let Fe=0;Fe<Xn;Fe++)pn[me+Fe]=Ae[Le+Fe*Xn+Fe]}}await se;try{rn.set(new Float32Array(ge.getMappedRange(0,r*4)))}finally{try{ge.unmap()}catch{}}xn(bn);for(let Ln=0;Ln<r;Ln++){const Xn=Math.abs(bn[Ln]);Xn>Je&&(Je=Xn)}}return{cost:le,meanErr:Ye>0?Yn/Ye:0,maxGrad:Je}},Be=()=>{Hn.set(Bn);for(let $=0;$<e.numImages;$++){const Q=m[$];Q!==0&&(ae[$]=Nr(Hn,y[$],oe,$*6,Q,J,d[$])?1:0)}if(Ae.length>0){ke.set(Ae);for(let $=0;$<e.numCameras;$++){const Q=v[$].length;Q!==0&&(Ut[$]=Nr(ke,B[$],Ft,$*Cn,Q,J,w[$])?1:0)}}},yt=async()=>{let $=0;for(let En=0;En<r;En++){const se=pn[En]+J[En];jn[En]=se>1e-12?1/se:1;const le=wn[En];rn[En]=le,tt[En*4]=0,tt[En*4+1]=le,tt[En*4+2]=0,tt[En*4+3]=J[En],$+=le*le}if($<=1e-24)return Sn.fill(0),!0;Be();const Q=ni(e.numImages,e.numCameras,c,ae,Hn,oe,Ut,ke,Ft,jn,Ht,Et);st>0&&(Ue(n,Zn,Ht.subarray(0,st*4)),Ue(n,lt,Et.subarray(0,Math.max(4,Q))));const Rn=Math.max(1e-20,jr*jr*$);Nt.fill(0),Nt[3]=Rn,Ue(n,he,Nt),Ue(n,pt,tt.subarray(0,r*4)),Ue(n,Bt,rn.subarray(0,r)),ze[0]=A,ze[1]=1,ze[2]=1,ze[4]=e.numImages,ze[5]=1,ze[6]=1,ze[8]=x,ze[9]=1,ze[10]=1,Ue(n,ft,ze);for(let En=0;En<gr;En+=Lr){const se=Math.min(Lr,gr-En),le=n.createCommandEncoder(),Yn=le.beginComputePass();En===0&&(Yn.setPipeline(t.pcgInit.pipeline),Yn.setBindGroup(0,hn),Yn.dispatchWorkgroups(1));for(let Ye=0;Ye<se;Ye++)Yn.setPipeline(t.schurMatVecPoints.pipeline),Yn.setBindGroup(0,fr),Yn.dispatchWorkgroupsIndirect(ft,0),e.numImages>0&&(Yn.setPipeline(t.reducePoses.pipeline),Yn.setBindGroup(0,St),Yn.dispatchWorkgroupsIndirect(ft,16)),x>0&&(Yn.setPipeline(t.reduceCamsChunked.pipeline),Yn.setBindGroup(0,ht),Yn.dispatchWorkgroupsIndirect(ft,32)),Yn.setPipeline(t.pcgFoldApAndDot.pipeline),Yn.setBindGroup(0,In),Yn.dispatchWorkgroups(1),Yn.setPipeline(t.pcgStepUpdate.pipeline),Yn.setBindGroup(0,gn),Yn.dispatchWorkgroups(1);if(Yn.end(),le.copyBufferToBuffer(he,0,kt,0,32),le.copyBufferToBuffer(pt,0,Ie,0,r*16),n.queue.submit([le.finish()]),await dn([{buf:kt,bytes:32,dst:Ct},{buf:Ie,bytes:r*16,dst:tt}]),Ct[4]>.5)break}if(Ct[7]>.5)return!1;for(let En=0;En<r;En++){const se=tt[En*4];if(!Number.isFinite(se))return!1;Sn[En]=se}return!0},rt=a.refineFocalLength||a.refinePrincipalPoint||a.refineExtraParams,ut=new Uint8Array(e.numCameras);if(rt)for(let $=0;$<e.numCameras;$++)v[$].length===0||a.constantCamera?.[$]||It(R,$,e.cameraModel[$],e.cameraWidth[$],e.cameraHeight[$])&&(ut[$]=1);let Ce=await Tt();if(!Ce)return null;if(Ce.maxGrad<=i)return{iterations:0,initialCost:tn,finalCost:tn,numObservations:f,meanReprojErrorPx:V.meanErr,converged:!0};let ee=1e4,ue=2,Ee=0,He=0,Ze=0,Ge=!1;for(;He<a.maxIterations;){He+=1,fe[6]=1/ee,n.queue.writeBuffer(X,0,Tn);let $=n.createCommandEncoder(),Q=$.beginComputePass();Q.setPipeline(t.invertPointsAndRhsObs.pipeline),Q.setBindGroup(0,We),Q.dispatchWorkgroups(A),r>0&&e.numImages>0&&(Q.setPipeline(t.reducePoses.pipeline),Q.setBindGroup(0,St),Q.dispatchWorkgroups(e.numImages)),r>0&&x>0&&(Q.setPipeline(t.reduceCamsChunked.pipeline),Q.setBindGroup(0,ht),Q.dispatchWorkgroups(x)),Q.end(),$.copyBufferToBuffer(Gn,0,De,0,A*16);const Rn=[{buf:De,bytes:A*16,dst:q}];r>0&&($.copyBufferToBuffer(xe,0,ge,0,r*4),Rn.push({buf:ge,bytes:r*4,dst:rn}),x>0&&($.copyBufferToBuffer(Xe,0,Se,0,x*bt*4),Rn.push({buf:Se,bytes:x*bt*4,dst:Dn}))),n.queue.submit([$.finish()]),await dn(Rn);let En=!1;for(let en=0;en<A;en++)if(q[en*4+3]>.5){En=!0;break}if(En){if(Ee+=1,ee/=ue,ue*=2,Ee>=10||ee<1e-32)break;continue}if(r>0){xn(on);for(let en=0;en<r;en++)J[en]=zt(pn[en])/ee,wn[en]=-bn[en]+on[en]}if(!(r===0?!0:await yt())){if(Ee+=1,ee/=ue,ue*=2,Ee>=10||ee<1e-32)break;continue}if(r>0){for(let en=0;en<r;en++)rn[en]=Sn[en];n.queue.writeBuffer(ne,0,rn.subarray(0,r))}$=n.createCommandEncoder(),Q=$.beginComputePass(),Q.setPipeline(t.backSubstituteX.pipeline),Q.setBindGroup(0,N),Q.dispatchWorkgroups(A),Q.end(),$.copyBufferToBuffer(Gn,0,De,0,A*16),Q=$.beginComputePass(),Q.setPipeline(t.evalModelChange.pipeline),Q.setBindGroup(0,nn),Q.dispatchWorkgroups(O),Q.end(),$.copyBufferToBuffer(Gn,0,Pt,0,O*16),n.queue.submit([$.finish()]),await dn([{buf:De,bytes:A*16,dst:q},{buf:Pt,bytes:O*16,dst:Pn}]);let le=!1;for(let en=0;en<A;en++)if(q[en*4+3]>.5){le=!0;break}if(le){if(Ee+=1,ee/=ue,ue*=2,Ee>=10||ee<1e-32)break;continue}Ee=0;let Yn=0,Ye=0;for(let en=0;en<O;en++)Yn+=Pn[en*4],Ye+=Pn[en*4+1];const Je=-(Yn+.5*Ye);Z.set(S),an.set(K),An.set(R);for(let en=0;en<e.numImages;en++){if(!u[en])continue;const qn=en*6,Vn=g[qn],zn=g[qn+1],Fn=g[qn+2],be=Vn>=0?Sn[Vn]:0,mt=zn>=0?Sn[zn]:0,qe=Fn>=0?Sn[Fn]:0;(be!==0||mt!==0||qe!==0)&&Ir(be,mt,qe,S,en*9,Z,en*9);const ot=g[qn+3],Dt=g[qn+4],Er=g[qn+5];ot>=0&&(an[en*3]+=Sn[ot]),Dt>=0&&(an[en*3+1]+=Sn[Dt]),Er>=0&&(an[en*3+2]+=Sn[Er])}for(let en=0;en<e.numCameras;en++){const qn=v[en];for(let Vn=0;Vn<qn.length;Vn++){const zn=qn[Vn],Fn=b[en*Cn+zn];Fn>=0&&(An[en*Cn+zn]+=Sn[Fn])}}let Ln=!1;if(rt){for(let en=0;en<e.numCameras;en++)if(!(v[en].length===0||a.constantCamera?.[en]||ut[en])&&It(An,en,e.cameraModel[en],e.cameraWidth[en],e.cameraHeight[en])){Ln=!0;break}}if(Ln){if(ee/=ue,ue*=2,ee<1e-32)break;continue}Jr(e,Z,an,An,H,E,ce),n.queue.writeBuffer(Wn,0,ce),$=n.createCommandEncoder(),Q=$.beginComputePass(),Q.setPipeline(t.evalTrialCost.pipeline),Q.setBindGroup(0,cn),Q.dispatchWorkgroups(O),Q.end(),$.copyBufferToBuffer(Gn,0,De,0,O*16),$.copyBufferToBuffer(Pe,0,at,0,l*16),n.queue.submit([$.finish()]),await dn([{buf:De,bytes:O*16,dst:q},{buf:at,bytes:l*16,dst:ln}]);let Xn=0,me=!1;for(let en=0;en<O;en++){if(q[en*4+3]>.5){me=!0;break}Xn+=q[en*4]}if(me||!Number.isFinite(Xn)){if(ee/=ue,ue*=2,ee<1e-32)break;continue}const Le=Ce.cost-Xn,Fe=Je>0?Le/Je:-1;if(Fe>.001){let en=!0;for(let Fn=0;Fn<l;Fn++){const be=G[Fn*3]+ln[Fn*4],mt=G[Fn*3+1]+ln[Fn*4+1],qe=G[Fn*3+2]+ln[Fn*4+2];if(!Number.isFinite(be)||!Number.isFinite(mt)||!Number.isFinite(qe)){en=!1;break}yn[Fn*3]=be,yn[Fn*3+1]=mt,yn[Fn*3+2]=qe}if(!en)return null;Ze+=1,S.set(Z),K.set(an),R.set(An),G.set(yn);const qn=Math.abs(Le)<=a.functionTolerance*Math.max(1e-12,Ce.cost);if(qn||He>=a.maxIterations){qn&&(Ge=!0);break}if(Ce=await Tt(),!Ce)return null;const Vn=2*Fe-1,zn=Math.max(1/3,1-Vn*Vn*Vn);if(ee=Math.min(ee/zn,1e16),ue=2,Ce.maxGrad<=i){Ge=!0;break}}else if(ee/=ue,ue*=2,ee<1e-32)break}const Oe=new Float64Array(h);if(Ze>0){for(let $=0;$<e.numImages;$++){if(!u[$])continue;const Q=$*9,Rn=$*3;Oe[Rn]=K[Rn]-(S[Q]*L+S[Q+1]*z+S[Q+2]*D),Oe[Rn+1]=K[Rn+1]-(S[Q+3]*L+S[Q+4]*z+S[Q+5]*D),Oe[Rn+2]=K[Rn+2]-(S[Q+6]*L+S[Q+7]*z+S[Q+8]*D)}e.rotation.set(S),e.translation.set(Oe),rt&&(e.cameraParams.set(R),e.raysDirty=!0);for(let $=0;$<l;$++){const Q=s[$]*3;e.xyz[Q]=G[$*3],e.xyz[Q+1]=G[$*3+1],e.xyz[Q+2]=G[$*3+2]}}const Ke=Ur(e,c,S,Oe,R,G);return{iterations:He,initialCost:tn,finalCost:Ke.cost,numObservations:f,meanReprojErrorPx:Ke.meanErr,converged:Ge}}catch{return null}finally{for(const X of te)try{X.destroy()}catch{}}}function dr(n,e,o,a){const t=o*9,i=a*9,c=o*3,s=a*3,l=n[i]*e[s]+n[i+3]*e[s+1]+n[i+6]*e[s+2],f=n[i+1]*e[s]+n[i+4]*e[s+1]+n[i+7]*e[s+2],r=n[i+2]*e[s]+n[i+5]*e[s+1]+n[i+8]*e[s+2],u=e[c]-(n[t]*l+n[t+1]*f+n[t+2]*r),p=e[c+1]-(n[t+3]*l+n[t+4]*f+n[t+5]*r),g=e[c+2]-(n[t+6]*l+n[t+7]*f+n[t+8]*r),d=Math.abs(u),m=Math.abs(p),y=Math.abs(g);let P=0,I=d;return m>I&&(I=m,P=1),y>I&&(I=y,P=2),{maxAbs:I,argMax:P,norm:Math.hypot(u,p,g)}}function gt(n,e,o,a,t,i){const c=new Uint8Array(n),s=[],l=new Map;for(let g=0;g<n;g++){if(!o[g])continue;const d=e[g];if(d<0)continue;let m=l.get(d);m||(m=[],l.set(d,m)),m.push(g)}const f=i instanceof Int32Array,r=i!==void 0&&(f?i.length>0:i.size>0),u=g=>{if(g.length===0)return null;let d=g[0].norm;if(g.length>1){const I=g.map(b=>b.norm).sort((b,w)=>b-w),v=I.length>>>1;d=(I.length&1)===1?I[v]:.5*(I[v-1]+I[v])}const m=Math.max(1e-6,d*.25);let y=g[0],P=y.cov*Math.min(1,y.norm/m);for(let I=1;I<g.length;I++){const v=g[I],b=v.cov*Math.min(1,v.norm/m);b>P&&(P=b,y=v)}return{first:y.first,second:y.second,axis:y.axis}},p=new Map;if(r&&!f)for(const[g,d]of i.entries()){if(d<=0)continue;const m=Math.floor(g/n),y=g-m*n;if(m<0||y<0||m>=n||y>=n||m===y||!o[m]||!o[y])continue;const P=e[m];if(P<0||e[y]!==P)continue;const I=dr(a,t,y,m);if(I.maxAbs<=1e-9)continue;let v=p.get(P);v||(v=[],p.set(P,v)),v.push({first:m,second:y,axis:I.argMax,cov:d,norm:I.norm})}for(const[g,d]of l.entries()){if(d.length<2)continue;let m=d[0],y=-1,P=0,I=-1;if(r)if(f){const v=[];for(let w=0;w<d.length;w++){const B=d[w];for(let C=w+1;C<d.length;C++){const M=d[C],j=dr(a,t,M,B);if(j.maxAbs<=1e-9)continue;const F=B*n+M,x=i[F];x>0?v.push({first:B,second:M,axis:j.argMax,cov:x,norm:j.norm}):j.norm*1e-6>I&&(I=j.norm*1e-6,m=B,y=M,P=j.argMax)}}const b=u(v);b&&(m=b.first,y=b.second,P=b.axis)}else{const v=p.get(g),b=v?u(v):null;b&&(m=b.first,y=b.second,P=b.axis)}if(y<0){m=d[0];for(let v=1;v<d.length;v++){const b=d[v],w=dr(a,t,b,m);if(w.maxAbs>1e-9){y=b,P=w.argMax;break}}}c[m]=1,y>=0&&s.push({image:y,axis:P})}return{constantPose:c,fixedTranslation:s}}function $r(n,e,o,a,t,i){return gt(n,e,o,a,t,i)}const oi=6,ii=3,pr=12,lr=12;function ar(n){return{cameraParams:n.cameraParams.slice(),registered:n.registered.slice(),rotation:n.rotation.slice(),translation:n.translation.slice(),pointOf:n.pointOf.slice(),pointCount:n.pointCount,xyz:n.xyz.slice(),rgb:n.rgb.slice(),hasColor:n.hasColor.slice(),alive:n.alive.slice()}}function vt(n,e){n.cameraParams=e.cameraParams.slice(),n.registered=e.registered.slice(),n.rotation=e.rotation.slice(),n.translation=e.translation.slice(),n.pointOf=e.pointOf.slice(),n.pointCount=e.pointCount,n.xyz=e.xyz.slice(),n.rgb=e.rgb.slice(),n.hasColor=e.hasColor.slice(),n.alive=e.alive.slice(),n.raysDirty=!0}function ci(n,e,o){const a=e*Cn;if(o===_n.SIMPLE_RADIAL){const t=n[a+3];return t===0||!Number.isFinite(t)?null:{k1:t}}if(o===_n.RADIAL){const t=n[a+3],i=n[a+4];return t===0&&i===0||!Number.isFinite(t)||!Number.isFinite(i)?null:{k1:t,k2:i}}if(o===_n.OPENCV){const t=n[a+4],i=n[a+5],c=n[a+6],s=n[a+7];return t===0&&i===0&&c===0&&s===0||!Number.isFinite(t)||!Number.isFinite(i)||!Number.isFinite(c)||!Number.isFinite(s)?null:{k1:t,k2:i,p1:c,p2:s}}if(o===_n.FULL_OPENCV){const t=n[a+4],i=n[a+5],c=n[a+6],s=n[a+7],l=n[a+8],f=n[a+9],r=n[a+10],u=n[a+11];return t===0&&i===0&&c===0&&s===0&&l===0&&f===0&&r===0&&u===0||!Number.isFinite(t)||!Number.isFinite(i)||!Number.isFinite(c)||!Number.isFinite(s)||!Number.isFinite(l)||!Number.isFinite(f)||!Number.isFinite(r)||!Number.isFinite(u)?null:{k1:t,k2:i,p1:c,p2:s,k3:l,k4:f,k5:r,k6:u}}return null}function Cr(n){const e=[],o=n.pixelCenterOffset;for(let a=0;a<n.numImages;a++){if(!n.registered[a])continue;const t=a*9,i=a*3,c=n.imageCamera[a],s=n.cameraModel[c],[l,f,r,u]=Sr(n.cameraParams,c,s),p=ci(n.cameraParams,c,s);e.push({uuid:n.imageUuids[a],R:[[n.rotation[t],n.rotation[t+1],n.rotation[t+2]],[n.rotation[t+3],n.rotation[t+4],n.rotation[t+5]],[n.rotation[t+6],n.rotation[t+7],n.rotation[t+8]]],t:[n.translation[i],n.translation[i+1],n.translation[i+2]],K:{fx:l,fy:f,cx:r-o,cy:u-o},groupKey:String(n.cameraIds[c]),modelKind:s,...p?{distortion:p}:{}})}return e}function Qr(n){const e=Te(n),{obsKp:o,ptPtr:a}=e,t=n.pixelCenterOffset,i=new Int32Array(n.numImages).fill(-1),c=[];for(let x=0;x<n.numImages;x++)n.registered[x]&&(i[x]=c.length,c.push(n.imageUuids[x]));let s=0,l=0;for(let x=0;x<n.pointCount;x++){if(!n.alive[x])continue;let _=0;for(let O=a[x];O<a[x+1];O++)i[n.imageOf[o[O]]]>=0&&(_+=1);_<2||(s+=1,l+=_)}const f=new Float64Array(s*3),r=new Uint8Array(s*3),u=new Uint8Array(s),p=new Float32Array(s),g=new Uint32Array(s),d=new Uint32Array(l),m=new Uint32Array(l),y=new Float32Array(l),P=new Float32Array(l),I=new Float64Array(2),{rotation:v,translation:b,cameraParams:w,cameraModel:B,imageCamera:C,xy:M}=n;let j=0,F=0;for(let x=0;x<n.pointCount;x++){if(!n.alive[x])continue;const _=a[x],O=a[x+1];let A=0;for(let R=_;R<O;R++)i[n.imageOf[o[R]]]>=0&&(A+=1);if(A<2)continue;const U=n.xyz[x*3],T=n.xyz[x*3+1],k=n.xyz[x*3+2];f[j*3]=U,f[j*3+1]=T,f[j*3+2]=k,r[j*3]=n.rgb[x*3],r[j*3+1]=n.rgb[x*3+1],r[j*3+2]=n.rgb[x*3+2],u[j]=n.hasColor[x],g[j]=A;let S=0,h=0;for(let R=_;R<O;R++){const G=o[R],L=n.imageOf[G],z=i[L];if(z<0)continue;d[F]=z,m[F]=G-n.imageOffset[L];const D=M[G*2],K=M[G*2+1];y[F]=D-t,P[F]=K-t,F+=1;const H=L*9,E=L*3,V=v[H]*U+v[H+1]*T+v[H+2]*k+b[E],tn=v[H+3]*U+v[H+4]*T+v[H+5]*k+b[E+1],Z=v[H+6]*U+v[H+7]*T+v[H+8]*k+b[E+2];if(Z>ie){const an=C[L];if(xt(w,an,B[an],V,tn,Z,I,0)){const An=Math.hypot(I[0]-D,I[1]-K);Number.isFinite(An)&&(S+=An,h+=1)}}}p[j]=h>0?S/h:0,j+=1}return{pos:f,col:r,colorMask:u,errors:p,viewUuids:c,vcount:g,vcam:d,vkp:m,vx:y,vy:P}}function no(n){const e=Cr(n);let o=0;for(let c=0;c<n.pointCount;c++)n.alive[c]&&(o+=1);const a=new Float64Array(o*3),t=new Uint8Array(o*3);let i=0;for(let c=0;c<n.pointCount;c++)n.alive[c]&&(a[i*3]=n.xyz[c*3],a[i*3+1]=n.xyz[c*3+1],a[i*3+2]=n.xyz[c*3+2],t[i*3]=n.rgb[c*3],t[i*3+1]=n.rgb[c*3+1],t[i*3+2]=n.rgb[c*3+2],i+=1);return{cameras:e,pos:a,col:t}}function _e(n){let e=0;for(let o=0;o<n.numImages;o++)e+=n.registered[o];return e}function it(n,e){const o=new Uint8Array(n.numImages);for(let a=0;a<n.numKeypoints;a++){const t=n.pointOf[a];if(t<0||!n.alive[t])continue;const i=n.imageOf[a];n.registered[i]&&(e&&!e[i]||(o[i]=1))}return o}const Qt=64;function Rt(n,e){const o=e??Te(n),{obsKp:a,ptPtr:t}=o,{imageOf:i,registered:c,alive:s,pointOf:l}=n,f=n.numImages,r=f<=1024,u=r?new Int32Array(f*f):null,p=r?null:new Map,g=[];for(let d=0;d<n.pointCount;d++){if(!s[d])continue;const m=t[d],y=t[d+1];g.length=0;for(let I=m;I<y;I++){const v=a[I];if(e&&l[v]!==d)continue;const b=i[v];c[b]&&g.push(b)}const P=g.length;if(!(P<2)){if(P>Qt){const I=P/Qt;for(let v=0;v<Qt;v++){const b=g[Math.floor(v*I)];for(let w=v+1;w<Qt;w++){const B=g[Math.floor(w*I)];if(b===B)continue;const C=b<B?b:B,M=b<B?B:b,j=C*f+M;u!==null?u[j]+=1:p.set(j,(p.get(j)??0)+1)}}continue}for(let I=0;I<P;I++){const v=g[I];for(let b=I+1;b<P;b++){const w=g[b];if(v===w)continue;const B=v<w?v:w,C=v<w?w:v,M=B*f+C;u!==null?u[M]+=1:p.set(M,(p.get(M)??0)+1)}}}}return u??p}function jt(n,e){const o=new Int32Array(n.numCameras);for(let i=0;i<n.numImages;i++)n.registered[i]&&(e&&!e[i]||(o[n.imageCamera[i]]+=1));let a=!1;for(let i=0;i<n.numCameras;i++)if(o[i]<3){a=!0;break}if(!a)return;const t=new Uint8Array(n.numCameras);for(let i=0;i<n.numCameras;i++)o[i]<3&&(t[i]=1);return t}function Lt(n){for(let e=0;e<n.numCameras;e++)if(It(n.cameraParams,e,n.cameraModel[e],n.cameraWidth[e],n.cameraHeight[e]))return!0;return!1}function sr(n){for(let e=0;e<n.cameraParams.length;e++)if(!Number.isFinite(n.cameraParams[e]))return!0;for(let e=0;e<n.numImages;e++){if(!n.registered[e])continue;const o=e*9;for(let t=0;t<9;t++)if(!Number.isFinite(n.rotation[o+t]))return!0;const a=e*3;for(let t=0;t<3;t++)if(!Number.isFinite(n.translation[a+t]))return!0}for(let e=0;e<n.pointCount;e++){if(!n.alive[e])continue;const o=e*3;if(!Number.isFinite(n.xyz[o])||!Number.isFinite(n.xyz[o+1])||!Number.isFinite(n.xyz[o+2]))return!0}return!1}function ai(n,e,o){const a=n.imageOffset[e],t=n.imageOffset[e+1],i=[],c=[];o.stamp.length<n.pointCount?(o.stamp=new Int32Array(Math.max(n.pointCount,o.stamp.length*2)),o.lastStamp=0):a<t&&a+1<=o.lastStamp&&(o.stamp.fill(0,0,n.pointCount),o.lastStamp=0);const s=o.stamp;for(let l=a;l<t;l++){const f=l+1,r=n.corrPtr[l],u=n.corrPtr[l+1];for(let p=r;p<u;p++){const g=n.corrTarget[p],d=n.imageOf[g];if(!n.registered[d])continue;const m=n.pointOf[g];m<0||!n.alive[m]||s[m]!==f&&(s[m]=f,i.push(l),c.push(m))}}return t>a&&(o.lastStamp=t),{kpIdx:i,ptId:c}}function yr(n){let e=n-(n>>>1&1431655765);return e=(e&858993459)+(e>>>2&858993459),(e+(e>>>4)&252645135)*16843009>>>24}function br(n){let e=(n|n>>>1)&1431655765;return e=(e|e>>>1)&858993459,e=(e|e>>>2)&252645135,e=(e|e>>>4)&16711935,e=(e|e>>>8)&65535,e}function si(n,e,o=lr){const a=1<<oi,t=new Uint32Array(128),i=[];for(let c=0;c<n.numImages;c++){if(n.registered[c]||e[c]>=ii)continue;const s=n.imageOffset[c],l=n.imageOffset[c+1],f=n.imageCamera[c],r=Math.max(1,n.cameraWidth[f]||1e3),u=Math.max(1,n.cameraHeight[f]||1e3);let p=0;t.fill(0);for(let m=s;m<l;m++){const y=n.corrPtr[m],P=n.corrPtr[m+1];let I=!1;for(let v=y;v<P;v++){const b=n.corrTarget[v];if(!n.registered[n.imageOf[b]])continue;const w=n.pointOf[b];if(w>=0&&n.alive[w]){I=!0;break}}if(I){p+=1;const v=Math.max(0,Math.min(a-1,Math.floor(a*n.xy[m*2]/r))),b=Math.max(0,Math.min(a-1,Math.floor(a*n.xy[m*2+1]/u)));t[(b<<1)+(v>>>5)]|=1<<(v&31)}}if(p<o)continue;let g=0;for(let m=0;m<128;m++)g+=yr(t[m]);let d=g*4096;g=0;for(let m=0;m<32;m++){const y=m*4,P=t[y]|t[y+2],I=t[y+1]|t[y+3],v=br(P)|br(I)<<16;t[m]=v,g+=yr(v)}d+=g*1024;for(let m=16;m>=2;m>>>=1){g=0;for(let y=0;y<m;y++){const P=br(t[y*2]|t[y*2+1]);t[y]=P,g+=yr(P)}d+=g*m*m}i.push({img:c,tried:e[c]>0,score:d})}return i.sort((c,s)=>c.tried!==s.tried?c.tried?1:-1:s.score-c.score),i.map(c=>c.img)}function eo(n,e,o,a=lr){const t=new Int32Array(n.numImages),i=new Int32Array(n.numCameras);for(let l=0;l<n.numImages;l++)n.registered[l]&&(i[n.imageCamera[l]]+=1);const c={stamp:new Int32Array(Math.max(64,n.pointCount)),lastStamp:0};let s=0;for(;;){const l=si(n,t,a);let f=!1;for(const r of l){t[r]+=1;const{kpIdx:u,ptId:p}=ai(n,r,c);if(u.length<a)continue;const g=u.length,d=new Float64Array(g*3),m=new Float64Array(g*2);for(let h=0;h<g;h++){const R=p[h]*3;d[h*3]=n.xyz[R],d[h*3+1]=n.xyz[R+1],d[h*3+2]=n.xyz[R+2];const G=u[h]*2;m[h*2]=n.xy[G],m[h*2+1]=n.xy[G+1]}const y=n.imageCamera[r],P=n.cameraModel[y],I=yo(d,m,g,n.cameraParams,y,P,pr,500,r);if(!I||I.inlierCount<a)continue;const v=n.rotation.slice(r*9,r*9+9),b=n.translation.slice(r*3,r*3+3),w=n.cameraParams.slice(y*Cn,(y+1)*Cn);n.rotation.set(I.R,r*9),n.translation.set(I.t,r*3);const B=new Float64Array(I.inlierCount*3),C=new Float64Array(I.inlierCount*2);let M=0;for(let h=0;h<g;h++)I.inliers[h]&&(B[M*3]=d[h*3],B[M*3+1]=d[h*3+1],B[M*3+2]=d[h*3+2],C[M*2]=m[h*2],C[M*2+1]=m[h*2+1],M+=1);const j=i[y]===0||It(n.cameraParams,y,P,n.cameraWidth[y],n.cameraHeight[y]);let F=Fr(n,r,B,C,I.inlierCount,j&&e,j&&o,100);if(!F.ok||j&&It(n.cameraParams,y,P,n.cameraWidth[y],n.cameraHeight[y]))if(n.rotation.set(v,r*9),n.translation.set(b,r*3),n.cameraParams.set(w,y*Cn),j&&(e||o)){if(n.rotation.set(I.R,r*9),n.translation.set(I.t,r*3),F=Fr(n,r,B,C,I.inlierCount,!1,!1,100),!F.ok){n.rotation.set(v,r*9),n.translation.set(b,r*3),n.cameraParams.set(w,y*Cn);continue}}else continue;const x=pr*pr,_=r*9,O=r*3,A=new Float64Array(2),U=new Map;let T=0;for(let h=0;h<g;h++){const R=d[h*3],G=d[h*3+1],L=d[h*3+2],z=n.rotation[_]*R+n.rotation[_+1]*G+n.rotation[_+2]*L+n.translation[O],D=n.rotation[_+3]*R+n.rotation[_+4]*G+n.rotation[_+5]*L+n.translation[O+1],K=n.rotation[_+6]*R+n.rotation[_+7]*G+n.rotation[_+8]*L+n.translation[O+2];if(!(K>ie)||!xt(n.cameraParams,y,P,z,D,K,A,0))continue;const H=A[0]-m[h*2],E=A[1]-m[h*2+1],V=H*H+E*E;if(V>x)continue;T+=1;const tn=u[h],Z=p[h],an=U.get(Z);(!an||V<an.errSq)&&U.set(Z,{kp:tn,errSq:V})}if(T<a){n.rotation.set(v,r*9),n.translation.set(b,r*3),n.cameraParams.set(w,y*Cn);continue}n.registered[r]=1,i[y]+=1,Yr(n,r);const k=new Set;for(let h=n.imageOffset[r];h<n.imageOffset[r+1];h++){const R=n.pointOf[h];R>=0&&n.alive[R]&&k.add(R)}for(const[h,{kp:R}]of U.entries())k.has(h)||n.pointOf[R]<0&&(n.pointOf[R]=h,k.add(h));const S=new Uint8Array(n.numImages);S[r]=1,Br(n,S),s+=1,f=!0;break}if(!f)break}return s}function to(n){const e=new Map;for(let o=0;o<n.numImages;o++){const a=n.component[o];if(a<0)continue;let t=e.get(a);t||(t=[],e.set(a,t)),t.push(o)}return[...e.values()]}function ro(n){const e=new Map;for(let o=0;o<n.numImages;o++){const a=n.component[o];if(a<0)continue;const t=n.imageCamera[o];let i=e.get(t);i||(i=new Set,e.set(t,i)),i.add(a)}for(const o of e.values())if(o.size>1)return!0;return!1}function li(n,e,o={}){const a=typeof performance<"u"?performance.now():Date.now(),t=wr(e);n.maxAngleErrorRad=t.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=t.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=t.maxReprojectionErrorPx;const i=_e(n),c=ve(n).numPoints,s=cr(n),l=Lt(n),f=ar(n),r=to(n),u=(t.refineFocalLength||t.refinePrincipalPoint||t.refineExtraParams)&&ro(n),p=u?!1:t.refineFocalLength,g=u?!1:t.refinePrincipalPoint,d=u?!1:t.refineExtraParams,m=Math.max(1,t.numRounds);let y=0,P=!1,I=null,v=0,b;const w=()=>{const _=Te(n);if(_.numLivePoints===0)return;ir(n,_);const O=Rt(n,_);if(r.length===0){const A=it(n),U=new Int32Array(n.numImages).fill(0),T=gt(n.numImages,U,A,n.rotation,n.translation,O),k={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,existingCsr:_};Mt(n,T,k)}else for(const A of r){const U=new Uint8Array(n.numImages);let T=0;for(const R of A)n.registered[R]&&(U[R]=1,T+=1);if(T<2)continue;const k=it(n,U),S=gt(n.numImages,n.component,k,n.rotation,n.translation,O),h={refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,includeImages:U,existingCsr:_};Mt(n,S,h)}_t(n,void 0,void 0,_)};for(let _=0;_<m;_++){if(o.signal?.aborted){P=!0;break}const O=_/m,A=1/m;if(o.onProgress?.({phase:"triangulation",round:_+1,totalRounds:m,progress:O+A*.1,message:`Round ${_+1}/${m}: triangulating tracks…`,registeredCameras:_e(n),pointCount:ve(n).numPoints}),n.corrTarget.length>0&&Br(n),ve(n).numPoints>0){n.corrTarget.length>0&&(rr(n),or(n),Hr(n));for(let S=0;S<t.numInnerIterations;S++){if(o.signal?.aborted){P=!0;break}const h=Te(n),R=h.numLivePoints,G=h.obsKp.length;ir(n,h),o.onProgress?.({phase:"refinement",round:_+1,totalRounds:m,progress:O+A*(.2+.6*((S+1)/Math.max(1,t.numInnerIterations))),message:`Round ${_+1}/${m}: bundle adjustment (${S+1}/${t.numInnerIterations})…`,registeredCameras:_e(n),pointCount:R});const L=Rt(n,h);if(r.length===0){const H=it(n),E=new Int32Array(n.numImages).fill(0),V=gt(n.numImages,E,H,n.rotation,n.translation,L),tn=jt(n),Z={refineFocalLength:p,refinePrincipalPoint:g,refineExtraParams:d,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...tn?{constantCamera:tn}:{},existingCsr:h};Mt(n,V,Z)}else for(const H of r){const E=new Uint8Array(n.numImages);let V=0;for(const yn of H)n.registered[yn]&&(E[yn]=1,V+=1);if(V<2)continue;const tn=it(n,E),Z=gt(n.numImages,n.component,tn,n.rotation,n.translation,L),an=jt(n,E),An={refineFocalLength:p,refinePrincipalPoint:g,refineExtraParams:d,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...an?{constantCamera:an}:{},includeImages:E,existingCsr:h};Mt(n,Z,An)}let z=0,D=0;n.corrTarget.length>0&&(z=rr(n),D=or(n,z===0?h:void 0));const K=z+D+_t(n,void 0,void 0,z===0&&D===0?h:void 0);if(G===0||K/G<t.minObservationChange)break}}if(P)break;if(t.registerUnposed&&n.corrTarget.length>0&&_e(n)<n.numImages&&(m===1||_<m-1)){o.onProgress?.({phase:"registration",round:_+1,totalRounds:m,progress:O+A*.85,message:"Registering unposed images…",registeredCameras:_e(n),pointCount:ve(n).numPoints});const S=eo(n,t.refineFocalLength,t.refineExtraParams,o.minRegInliers??lr);m===1&&S>0&&w()}if(u){const S=Te(n);if(S.numLivePoints>0){const h=it(n),R=Rt(n,S),G=$r(n.numImages,n.component,h,n.rotation,n.translation,R),L=jt(n),z={refineFocalLength:t.refineFocalLength,refinePrincipalPoint:t.refinePrincipalPoint,refineExtraParams:t.refineExtraParams,maxIterations:t.baMaxIterations,functionTolerance:t.baFunctionTolerance,...L?{constantCamera:L}:{},existingCsr:S};Mt(n,G,z),_t(n,void 0,void 0,S)}}const k=ve(n).numPoints===0?"0 triangulated 3D points":sr(n)?"non-finite pose or point coordinates":!l&&Lt(n)?"diverged camera intrinsics":void 0;if(!k)I=ar(n),v=_+1,y=_+1,o.onLiveSnapshot?.(no(n));else{I!==null?(vt(n,I),y=v):(b=k,y=_+1);break}}o.onProgress?.({phase:"finalize",round:y,totalRounds:m,progress:1,message:P?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:_e(n),pointCount:ve(n).numPoints});const B=ve(n);let C=!1;P?vt(n,f):(b||(B.numPoints===0?b="0 triangulated 3D points":sr(n)?b="non-finite pose or point coordinates":!l&&Lt(n)&&(b="diverged camera intrinsics")),b&&(I!==null?(vt(n,I),y=v,b=void 0):(vt(n,f),C=!0)));const M=ve(n),j=cr(n),F=(typeof performance<"u"?performance.now():Date.now())-a,x={roundsCompleted:y,initialRegistered:i,finalRegistered:_e(n),initialPoints:c,finalPoints:M.numPoints,initialReprojErrorPx:s,meanReprojErrorPx:j,rolledBack:C,...b?{rollbackReason:b}:{},elapsedMs:F};return{status:P?"aborted":C?"rollback":"ok",cameras:Cr(n),points:Qr(n),report:x}}async function fi(n,e,o={}){const a=o.gpuDevice??null;if(!a||!Zr(n))return li(n,e,o);const t=typeof performance<"u"?performance.now():Date.now(),i=wr(e);n.maxAngleErrorRad=i.maxAngleErrorDeg*Math.PI/180,n.minTriangulationAngleRad=i.minTriangulationAngleDeg*Math.PI/180,n.maxReprojectionErrorPx=i.maxReprojectionErrorPx;const c=_e(n),s=ve(n).numPoints,l=cr(n),f=Lt(n),r=ar(n),u=to(n),p=(i.refineFocalLength||i.refinePrincipalPoint||i.refineExtraParams)&&ro(n),g=p?!1:i.refineFocalLength,d=p?!1:i.refinePrincipalPoint,m=p?!1:i.refineExtraParams,y=Math.max(1,i.numRounds);let P=0,I=!1,v=null,b=0,w;const B=async(O,A)=>{const U=A.existingCsr?.obsKp.length??0,T=n.numImages*6+n.numCameras*8;Ho(U,T)&&await ri(a,n,O,A)||Mt(n,O,A)},C=async()=>{const O=Te(n);if(O.numLivePoints===0)return;ir(n,O);const A=Rt(n,O);if(u.length===0){const U=it(n),T=new Int32Array(n.numImages).fill(0),k=gt(n.numImages,T,U,n.rotation,n.translation,A);await B(k,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:i.baMaxIterations,functionTolerance:i.baFunctionTolerance,existingCsr:O})}else for(const U of u){const T=new Uint8Array(n.numImages);let k=0;for(const R of U)n.registered[R]&&(T[R]=1,k+=1);if(k<2)continue;const S=it(n,T),h=gt(n.numImages,n.component,S,n.rotation,n.translation,A);await B(h,{refineFocalLength:!1,refinePrincipalPoint:!1,refineExtraParams:!1,maxIterations:i.baMaxIterations,functionTolerance:i.baFunctionTolerance,includeImages:T,existingCsr:O})}_t(n,void 0,void 0,O)};for(let O=0;O<y;O++){if(o.signal?.aborted){I=!0;break}const A=O/y,U=1/y;if(o.onProgress?.({phase:"triangulation",round:O+1,totalRounds:y,progress:A+U*.1,message:`Round ${O+1}/${y}: triangulating tracks…`,registeredCameras:_e(n),pointCount:ve(n).numPoints}),n.corrTarget.length>0&&Br(n),ve(n).numPoints>0){n.corrTarget.length>0&&(rr(n),or(n),Hr(n));for(let h=0;h<i.numInnerIterations;h++){if(o.signal?.aborted){I=!0;break}const R=Te(n),G=R.numLivePoints,L=R.obsKp.length;ir(n,R),o.onProgress?.({phase:"refinement",round:O+1,totalRounds:y,progress:A+U*(.2+.6*((h+1)/Math.max(1,i.numInnerIterations))),message:`Round ${O+1}/${y}: bundle adjustment (${h+1}/${i.numInnerIterations})…`,registeredCameras:_e(n),pointCount:G});const z=Rt(n,R);if(u.length===0){const E=it(n),V=new Int32Array(n.numImages).fill(0),tn=gt(n.numImages,V,E,n.rotation,n.translation,z),Z=jt(n);await B(tn,{refineFocalLength:g,refinePrincipalPoint:d,refineExtraParams:m,maxIterations:i.baMaxIterations,functionTolerance:i.baFunctionTolerance,...Z?{constantCamera:Z}:{},existingCsr:R})}else for(const E of u){const V=new Uint8Array(n.numImages);let tn=0;for(const yn of E)n.registered[yn]&&(V[yn]=1,tn+=1);if(tn<2)continue;const Z=it(n,V),an=gt(n.numImages,n.component,Z,n.rotation,n.translation,z),An=jt(n,V);await B(an,{refineFocalLength:g,refinePrincipalPoint:d,refineExtraParams:m,maxIterations:i.baMaxIterations,functionTolerance:i.baFunctionTolerance,...An?{constantCamera:An}:{},includeImages:V,existingCsr:R})}let D=0,K=0;n.corrTarget.length>0&&(D=rr(n),K=or(n,D===0?R:void 0));const H=D+K+_t(n,void 0,void 0,D===0&&K===0?R:void 0);if(L===0||H/L<i.minObservationChange)break}}if(I)break;if(i.registerUnposed&&n.corrTarget.length>0&&_e(n)<n.numImages&&(y===1||O<y-1)){o.onProgress?.({phase:"registration",round:O+1,totalRounds:y,progress:A+U*.85,message:"Registering unposed images…",registeredCameras:_e(n),pointCount:ve(n).numPoints});const h=eo(n,i.refineFocalLength,i.refineExtraParams,o.minRegInliers??lr);y===1&&h>0&&await C()}if(p){const h=Te(n);if(h.numLivePoints>0){const R=it(n),G=Rt(n,h),L=$r(n.numImages,n.component,R,n.rotation,n.translation,G),z=jt(n);await B(L,{refineFocalLength:i.refineFocalLength,refinePrincipalPoint:i.refinePrincipalPoint,refineExtraParams:i.refineExtraParams,maxIterations:i.baMaxIterations,functionTolerance:i.baFunctionTolerance,...z?{constantCamera:z}:{},existingCsr:h}),_t(n,void 0,void 0,h)}}const S=ve(n).numPoints===0?"0 triangulated 3D points":sr(n)?"non-finite pose or point coordinates":!f&&Lt(n)?"diverged camera intrinsics":void 0;if(!S)v=ar(n),b=O+1,P=O+1,o.onLiveSnapshot?.(no(n));else{v!==null?(vt(n,v),P=b):(w=S,P=O+1);break}}o.onProgress?.({phase:"finalize",round:P,totalRounds:y,progress:1,message:I?"Keystone refinement aborted.":"Finalizing refined scene…",registeredCameras:_e(n),pointCount:ve(n).numPoints});const M=ve(n);let j=!1;I?vt(n,r):(w||(M.numPoints===0?w="0 triangulated 3D points":sr(n)?w="non-finite pose or point coordinates":!f&&Lt(n)&&(w="diverged camera intrinsics")),w&&(v!==null?(vt(n,v),P=b,w=void 0):(vt(n,r),j=!0)));const F=ve(n),x=cr(n),_=(typeof performance<"u"?performance.now():Date.now())-t;return{status:I?"aborted":j?"rollback":"ok",cameras:Cr(n),points:Qr(n),report:{roundsCompleted:P,initialRegistered:c,finalRegistered:_e(n),initialPoints:s,finalPoints:F.numPoints,initialReprojErrorPx:l,meanReprojErrorPx:x,rolledBack:j,...w?{rollbackReason:w}:{},elapsedMs:_}}}const Yt=self;Yt.onmessage=n=>{ui(n.data)};async function ui(n){if(!n||n.type!=="refine")return;let e=null;try{if(await po(),typeof navigator<"u"&&navigator.gpu)try{const s=await navigator.gpu.requestAdapter({powerPreference:"high-performance"});s&&(e=await s.requestDevice())}catch{e=null}const o=lo(n.state,n.options),a=await fi(o,n.options,{gpuDevice:e,minRegInliers:n.minRegInliers,onProgress:s=>{Yt.postMessage({id:n.id,type:"progress",progress:s})},onLiveSnapshot:s=>{const l=new Set,f=$e(s.pos,l),r=s.col?$e(s.col,l):null;Yt.postMessage({id:n.id,type:"snapshot",snapshot:{cameras:s.cameras,pos:f,col:r}},[...l])}}),t=new Set,i=a.points,c={status:a.status,cameras:a.cameras,points:{pos:$e(i.pos,t),col:i.col?$e(i.col,t):null,colorMask:i.colorMask?$e(i.colorMask,t):null,errors:i.errors?$e(i.errors,t):null,viewUuids:[...i.viewUuids],vcount:$e(i.vcount,t),vcam:$e(i.vcam,t),vkp:$e(i.vkp,t),vx:i.vx?$e(i.vx,t):null,vy:i.vy?$e(i.vy,t):null},report:a.report};Yt.postMessage({id:n.id,ok:!0,type:"refine",result:c},[...t])}catch(o){Yt.postMessage({id:n.id,ok:!1,error:io(o)})}finally{try{e?.destroy()}catch{}}}
