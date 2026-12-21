import * as T from 'three'
import {patched,U} from './render'
import {textures} from './data'
export function interior(key:string){
 const bed=key==='twin'
 const tex=bed?'uTwin':'uLobby'
 U[tex]={value:textures[key]}
 const mat=patched(new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),'baked-'+key,`
    vec3 p=localRoom;
    float k=floor(vKind+.5);
    vec3 baked=texture2D(${tex},uvWarm).rgb;
    baked=baked*baked*3.22;
    vec3 nr=abs(normalize(inverseTransformDirection(normalize(vNormal),viewMatrix)));
    float faceSide=smoothstep(.3,.9,nr.y);
    vec2 uvp=mix(vec2(p.x+p.z,p.y),p.xz,faceSide);
    float lo=noise2(uvp*vec2(6.2,3.1));
    float hi=texture2D(uNoise,uvp*vec2(1.8,2.72)).r;
    if(k==6.||k==7.){
      vec2 st=k==7.?vec2(p.z,p.x):uvp;
      float planks=floor(st.x*5.4);
      vec2 block=vec2(st.x*5.4,st.y*.62+hash12(vec2(planks,2.36)));
      vec2 grain=vec2(st.x*24.+.4*sin(st.y*6.3)+lo*.46,st.y*1.36);
      float w=.46*fbm(grain)+.38*noise2(grain*5.)+.16*hi;
      diffuseColor.rgb*=.723+.494*w+.065*sin(grain.x*1.6+w*7.19);
      if(k==7.){
        vec2 f=abs(fract(block)-.5)*2.;
        float join=1.-smoothstep(.943,.994,max(f.x,pow(f.y,9.)));
        diffuseColor.rgb*=(.81+.28*hash12(floor(block)))*(.64+.36*join);
      }
    }
    if(k==10.){
      float fabric=texture2D(uNoise,vec2(p.x+p.y,p.y+p.z)*2.25).r;
      diffuseColor.rgb*=.93+fabric*.096+lo*.044;
    }
    if(k==11.){
      vec2 q=${bed?'vec2(p.z*1.29,p.y-1.3)':'vec2(p.x*1.42,(p.y-1.45)*.79)'};
      float r=fbm(q*vec2(.97,2.58));float m=fbm(q*vec2(2.69,3.74)+r*1.83);
      vec3 paper=vec3(.911,.86,.764)*(.904+.13*hi);
      float hill=.36+.22*cos(q.x*1.78)+r*.7;
      float ink=smoothstep(-.104,.018,q.y-hill+.26*m)*(.68+.24*m)*smoothstep(.215,.76,m+.181*sin(q.x*2.99));
      float wash=smoothstep(.15,.75,fbm(q*vec2(1.32,2.19)+m*.92)-.04)*.58;
      diffuseColor.rgb=mix(mix(paper,vec3(.4,.454,.305),wash),vec3(.098,.139,.077),ink);
    }
 `,'',`
    float night=uNight*.952+uDawn*.036;
    float nearGlass=${bed?'1.-smoothstep(.23,4.,p.z)':'1.-smoothstep(.5,7.,p.z)'};
    float glare=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
    vec3 light=baked*${bed?'1.69':'1.44'};
    light=mix(light,light*vec3(.918,.795,.67)*(1.-.729*nearGlass),night);
    light+=mix(vec3(.040,.055,.075),vec3(.042,.030,.019),night);
    light+=vec3(.113,.141,.189)*nearGlass*(1.-uNight);
    vec3 result=diffuseColor.rgb*light;
    if(k==7.)result+=vec3(.13,.155,.20)*glare*(1.-.6*uNight)*(.4+.6*lo);
    if(k==2.)result=result*(.75+.58*hi)+vec3(.28,.244,.213)*(.09+.64*glare);
    if(k==1.)result=vec3(.009,.017,.024)+vec3(.11,.132,.16)*glare+vec3(.035,.048,.065)*nearGlass;
    if(k==8.)result=vec3(1.35,.85,.46)*.85+diffuseColor.rgb*.62;
    // Soft bounded highlights for the window side of the room.
    result=mix(result,vec3(.77)+.208*(1.-exp(-max(result-.77,vec3(0.))*4.8)),step(vec3(.77),result));
    outgoingLight=result;
 `,`uniform sampler2D ${tex};varying vec2 uvWarm;varying vec3 localRoom;varying float vKind;`,
 'attribute vec2 bake;attribute float surface;varying vec2 uvWarm;varying vec3 localRoom;varying float vKind;',
 'uvWarm=bake;localRoom=position;vKind=surface;')
 return mat
}
