// The ray is expressed in bridge space. Angular coordinates keep the sky
// fixed beyond the curved pane, including when the player looks sideways.
export const voyage = /* glsl */ `
  uniform vec4 flight; // coverage, visibility, pulse, charge
  uniform float driveTime,heading,destination,calm;
  uniform vec3 spill;

  // A clear line of sight uses discrete stars, with a fainter distant
  // population in place of both the galactic dust map and the gas layers.
  vec3 clearSky(vec2 a){
    vec2 uv=mat2(.89,-.456,.456,.89)*a;
    return vec3(.008,.014,.031)+pointStars(uv)+.23*starLayer(uv,153.,.32);
  }

  // Use seamless noise for the gas instead of wrapping an Earth cloud
  // map over its poles. The stars stay independent of both moving layers.
  vec3 nebula(vec2 a, vec3 tone, float clock) {
    vec2 wind=vec2(.18,-.093)*clock;
    vec2 q=turn(.44*destination-.83)*a*vec2(15.,23.);
    vec2 curl=fog(q*.46+wind*.33).xy-.5;
    vec2 eddy=fog(q*.91+curl*.78-wind*.28).zw-.5;
    vec2 p=q+2.1*curl+.84*eddy;
    vec4 gas=fog(p+wind*.18);
    vec4 cloud=fog(p*2.42+gas.rg*.94-wind*.3);
    vec4 thread=fog(5.4*p+cloud.gr*1.7+wind*.57);
    vec4 grain=fog(12.9*p+thread.zw*2.+wind*.9);
    float mass=gas.x*.5+cloud.y*.28+thread.z*.15+grain.z*.07;
    float ridge=pow(max(0.,1.-abs(mass*2.-1.12)),5.);
    float dust=smoothstep(.22,.89,mass+.27*curl.x+.12*eddy.y);
    float veil=smoothstep(.27,.80,gas.w+.19*cloud.x+.11*curl.y);
    float radiance=(.025+dust*(.23+.18*ridge+.08*thread.x))*(.31+.69*veil);
    // A broad, infrequent pulse of light scattered inside the denser gas.
    float wave=sin(clock*.42+dot(p,vec2(.43,.36))+destination*2.);
    float glow=smoothstep(.8,1.,wave)*smoothstep(.52,.87,gas.z)*dust;
    return vec3(.014,.019,.052)+tone*radiance+mix(tone,vec3(.63,.75,1.),.4)*glow*.128;
  }
  float weather(vec2 p,float clock){
    float shift=.015*sin(clock*.31);
    float r=length((p-vec2(.31+shift,.07))*vec2(.68,1.));
    return exp(-r*r*56.)*smoothstep(.74,1.,sin(clock*.74+.4))*smoothstep(.33,.73,fog(p*11.).r);
  }
  vec3 starSun(vec2 q,vec3 light,float size) {
    float d=length(q);
    float g=size/max(.0005,d);
    vec3 halo=light*(g*.62+.11*exp(-d*7.)+1.26*exp(-d*1.36/size));
    halo+=vec3(1.,.94,.86)*(1.-smoothstep(size-.0015,size+.0015,d));
    halo+=flares*light*(.24*exp(-abs(q.y)*470.-d*6.)+.065*exp(-abs(q.y)*74.-d*8.));
    float phase=atan(q.y,q.x);
    float rays=.5+.5*sin(phase*11.+sin(phase*5.-t*.10)+t*.29);
    float corona=exp(-abs(d-size)*2.4/size)*(.12+.19*rays)*(.76+.24*sin(t*.67+phase*3.));
    return halo*(.98+.02*sin(t*.57+light.r*7.))+light*corona;
  }
  // Solve the ring plane in local planet coordinates. Occlude the far
  // half with the globe and put a moving shadow on the near-side bands.
  vec3 asterion(vec2 q,vec3 bg){
    vec2 x=(q-vec2(.104,-.008))/.147;
    x=mat2(.978,.209,-.209,.978)*x;
    float d=length(x);
    vec3 l=normalize(vec3(-.86,.47,-.36));
    vec3 n=vec3(x,sqrt(max(0.,1.-d*d)));
    float k=dot(n,l);
    float day=smoothstep(-.08,.66,k);
    // Only sample a surface on the globe. The ring can extend beyond it.
    float edge=exp(-abs(d-1.)*68.);
    bg+=vec3(.89,.47,.25)*(.21*exp(-abs(d-1.)*14.)+.36*edge)*smoothstep(-.13,.62,k);
    if(d<1.01) {
      float u=atan(n.x,max(n.z,.00001))*.159+t*.0018;
      float lat=asin(clamp(n.y*.963+n.z*.268,-1.,1.))*.32+.5;
      vec2 wind=vec2(u*1.8+.02*sin(35.*lat+t*.16),.5+.405*sin(lat*26.));
      float storm=texture2D(clouds,wind).r;
      float stripe=texture2D(clouds,vec2(.16*wind.x+1.2,.5+.38*sin(lat*48.+storm*.31))).r;
      float band=.39+.19*sin(lat*107.+1.52*storm)+.06*sin(lat*411.+stripe)+.56*stripe+.13*storm;
      vec3 dust=mix(vec3(.48,.26,.205),vec3(.98,.84,.69),clamp(band,0.,1.));
      vec3 disk=dust*(.16+day*.95)+vec3(.053,.042,.102)*(1.-day);
      disk*=1.-.46*(1.-smoothstep(.02,.062,abs(n.y+.279*n.z+.078)));
      disk+=vec3(.865,.56,.28)*(.43*pow(1.-n.z,3.)+.4*edge)*smoothstep(-.15,.64,k);
      disk+=vec3(.39,.34,.59)*weather(x,t)*(.26+storm)*(1.-day);
      bg=mix(bg,disk,1.-smoothstep(.993,1.006,d));
    }
    vec3 w=vec3(x,-x.y*3.59);
    float r=length(w);
    if(r>1.22 && r<2.38 && (x.y<0.||d>=1.)){
      float g=texture2D(clouds,vec2(.35+.016*sin(atan(w.z,w.x)+t*.084),.5+.4*sin(r*13.))).r;
      float dd=fwidth(r);
      float grain=.77+.10*sin(r*101.)*exp(-dd*64.)+.08*sin(r*229.)*exp(-dd*125.)+.26*g;
      grain*=.76+.24*smoothstep(1.22,1.56,r)+.11*sin(r*24.);
      float clear=smoothstep(.012,.034,abs(r-1.886))*smoothstep(.002,.012,abs(r-2.18));
      float density=smoothstep(1.22,1.5,r)*(1.-smoothstep(2.21,2.38,r))*clear;
      float shadow=dot(w,l)<0.?smoothstep(.91,1.04,length(cross(w,l))):1.;
      vec3 ring=vec3(.99,.826,.618)*grain*(.21+.69*shadow);
      bg=mix(bg,ring,density*(.71+.15*g));
    }
    return bg;
  }
  // The far side of the accretion disk is lensed above and below the
  // shadow. Both arcs use the same turbulent bands as the nearer disk.
  vec3 umbra(vec2 a){
    vec2 p=turn(.17)*(a-vec2(.048,.018));
    float r=max(.0001,length(p));
    float theta=atan(p.y,p.x);
    vec2 bent=p*(1.-.0062/max(.0043,r*r));
    vec3 bg=clearSky(bent+vec2(-.61,-.32))*.82;
    float side=p.x/r;
    float bend=.108*exp(-pow(abs(p.x)*8.2,3.1));
    float arc=abs(p.y-(p.y>0.?bend:-.79*bend));
    float depth=length(vec2(p.x,(p.y+.033)*4.8));
    float front=(1.-smoothstep(.12,.43,depth))*smoothstep(.00,.046,-p.y+.012);
    float arcMask=exp(-arc*63.)*(1.-smoothstep(.053,.252,abs(p.x)));
    float orbital=theta/6.283185+t*.027;
    float ring=r+arc*.31;
    vec2 dust=fog(vec2(orbital*36.,ring*560.)).rg;
    float lanes=.78+.13*sin(366.*depth+dust.x*3.)+.09*sin(513.*depth);
    float disk=front*exp(-abs(p.y+.036)*23.)*lanes;
    float streak=arcMask*(.74+.48*dust.x)*(.91+.09*sin(922.*arc+2.*dust.y));
    float heat=disk+streak*(.96-.4*side)+.78*exp(-abs(r-.078)*286.);
    float shadow=smoothstep(.067,.071,r);
    bg*=shadow;
    vec3 plasma=mix(vec3(1.,.31,.075),vec3(1.,.84,.56),smoothstep(.12,1.14,heat));
    bg+=plasma*heat*shadow*(.86-.3*side);
    bg+=vec3(1.,.72,.37)*(.64*exp(-abs(r-.07)*970.)+.11*exp(-abs(r-.081)*19.));
    return bg;
  }
  // A foreshortened, logarithmic two-arm spiral seen over the nightside
  // of a near moon. Dark lanes cross the arms at a different pitch.
  vec3 lyra(vec2 a){
    vec2 p=turn(-.34)*(a+vec2(.113,-.019));
    p.y*=2.63;
    float r=max(.001,length(p));
    vec2 n=p/r;
    vec2 flow=turn(2.85*log(r+.045)-t*.003)*n;
    vec4 knots=fog(flow*8.7+p*84.);
    vec4 dust=fog(2.3*flow+knots.xy*.57+p*46.);
    vec4 grain=fog(p*284.+1.6*dust.xy);
    float arm=exp(-abs(flow.y+.23*(dust.x-.5))*4.1);
    float lane=exp(-abs(flow.y+.18*sign(flow.x)+.27*(dust.z-.5))*8.);
    float veil=(.24+.94*arm)*exp(-2.6*r)*(.46+.45*dust.w+.47*knots.x+.45*grain.w);
    vec3 bg=starlight(a+vec2(.22,-.63))*.87+nebula(a+vec2(-.46,.05),vec3(.32,.24,.58),t)*.83;
    vec3 violet=mix(vec3(.42,.39,1.),vec3(.98,.32,.68),dust.y*knots.z);
    bg+=violet*veil*(1.-.81*lane)*(.57+.83*grain.x);
    bg+=vec3(.42,.67,1.)*veil*pow(grain.z,9.)*2.4;
    bg+=vec3(1.,.71,.53)*exp(-r*17.)*1.37+vec3(1.,.9,.84)*exp(-r*50.)*.93;
    vec2 x=(a-vec2(.235,-.122))/.16;
    bg=luna(x,normalize(vec3(-.85,.59,-.38)),bg);
    bg+=vec3(.43,.46,1.)*exp(-abs(length(x)-1.)*58.)*.29*smoothstep(0.,1.,x.y-x.x);
    return luna((a-vec2(.346,.061)-vec2(.004*sin(t*.048),0.))/.023,normalize(vec3(-.87,.4,.06)),bg);
  }
  // A slowly precessing jet and a shell of luminous ejecta.
  vec3 caelum(vec2 a){
    vec2 q=a-vec2(.122,.035);
    vec2 p=turn(.52+.058*sin(t*.27))*q;
    float r=max(.001,length(p));
    vec2 dir=p/r;
    vec4 filament=fog(dir*7.+p*29.+.07*t);
    vec4 silk=fog(dir*18.2+p*156.+filament.xy);
    float rim=length(p*vec2(.83,1.23))+.04*(filament.x-.5)+.014*silk.z;
    float shell=exp(-abs(rim-.258)*29.)*(.3+.7*silk.r);
    float pulse=.64+.23*sin(t*1.43-r*12.)+.13*sin(t*.39);
    float jet=abs(p.x+.026*p.y*sin(p.y*16.-.86*t));
    float beam=exp(-jet/(.002+.083*abs(p.y)))*exp(-abs(p.y)*4.5);
    vec3 bg=clearSky(a+vec2(.48,.49));
    bg+=vec3(.18,.87,.81)*(shell*.57+beam*(.42+.83*pulse));
    bg+=vec3(.45,.56,1.)*(beam*.33+shell*.36+exp(-r*15.)*.49);
    bg+=starSun(q,vec3(.47,.76,1.),.011)*(.91+.19*pulse);
    vec2 x=(a+vec2(.235,.104))/.132;
    bg=luna(x,normalize(vec3(.73,.22,-.3)),bg);
    bg+=vec3(.08,.7,1.)*exp(-abs(length(x)-1.)*54.)*(.44+.16*pulse)*smoothstep(-.4,.82,x.x);
    return bg;
  }
  // On a cloud crossing the ship is inside the nearer dust and ice.
  // Broad drifting shadows and sunlit edges pass in front of the distant lights.
  vec3 cloudBank(vec2 a, vec3 sky) {
    vec2 q=turn(.7*destination)*a*vec2(2.7,4.2)+vec2(destination*3.7,1.);
    float clock=calm>.5?0.:t;
    vec2 wind=clock*vec2(.009,-.006);
    vec2 flow=fog(q+wind).gb-.5;
    vec4 base=fog(2.27*q+flow*1.34+wind);
    vec4 puff=fog(5.73*q+2.2*base.xy-wind*1.3);
    vec4 silk=fog(13.3*q+1.67*puff.zw+wind*1.5);
    vec4 fine=fog(37.*q+2.*silk.gr-wind*2.);
    float mass=base.r*.44+puff.g*.27+silk.g*.17+fine.g*.12+.24*flow.y;
    float density=smoothstep(.29,.8,mass);
    float lit=pow(max(0.,1.-abs(mass-.61)*2.7),3.)*(.36+.74*base.w);
    float filament=pow(max(0.,1.-abs(puff.b+.28*silk.a-.72)*2.),4.);
    vec3 cold=destination<2.5?vec3(.09,.48,.69):vec3(.245,.17,.64);
    vec3 hot=destination<2.5?vec3(.29,.92,.93):vec3(1.,.39,.52);
    float wave=.5+.5*sin(3.*q.y+q.x*1.4+.36*clock);
    float scatter=lit*(.65+.3*silk.r)+density*(.2+.4*filament*wave);
    vec3 gas=cold*(.32+.72*base.a)*density+mix(cold,hot,puff.y)*scatter*.73;
    float shimmer=smoothstep(.87,1.,wave)*smoothstep(.56,.8,puff.w);
    gas+=vec3(.32,.57,.75)*shimmer*(.25+.55*filament);
    return sky*(1.-.64*density)+gas*.87;
  }
  // A tidally heated night side. The edge of a broken plate stays luminous
  // while the ash layer drifts independently over the hot rock.
  uniform vec2 impulseOffset;
  vec3 kharon(vec2 a) {
    vec3 bg=clearSky(a+vec2(.65,-.5));
    vec2 q=a-vec2(-.379,.125);
    vec3 sunColor=vec3(1.,.52,.25);
    bg+=starSun(q,sunColor,.009);
    // A short impulse burn has visible parallax against the near world,
    // far less against the moons, and none against the background stars.
    vec2 orbit=vec2(.009*sin(t*.036),.007*cos(t*.023))-.32*vec2(impulseOffset.x,-.6*impulseOffset.y);
    bg=luna((a-orbit-vec2(.343,.084))/.047,normalize(vec3(-.98,.22,-.51)),bg);
    bg=luna((a+orbit-vec2(.409,.052))/.011,normalize(vec3(-.98,.22,-.51)),bg);
    // Match the motion of the limb to the motion of the surface. Project
    // the center and radius together, with gentle orbital parallax.
    vec2 center=vec2(-.34,-.172)-vec2(impulseOffset.x,0.);
    vec2 p=(a*(1.-impulseOffset.y)-center)/.288;
    float r=length(p);
    vec3 daylight=normalize(vec3(-.17,1.,-.43));
    float dawn=smoothstep(-.27,1.,dot(p,daylight.xy));
    vec3 heat=vec3(1.,.22,.049);
    vec3 glow=heat*(.36*exp(-abs(r-1.)*27.)+.94*exp(-abs(r-1.)*159.))*(.23+.94*dawn);
    if(r>1.005) return bg+glow;
    vec3 n=vec3(p,sqrt(max(0.,1.-r*r)));
    vec2 uv=vec2(.41+.24*atan(n.x,max(.001,n.z))+.0013*t,.5+.28*asin(clamp(n.y,-.99999,.99999)));
    vec2 plate=uv*24.;
    vec2 curl=fog(plate*1.3).rg-.5;
    vec4 ridges=fog(plate*4.2+curl*1.6);
    float rock=texture2D(moon,uv*1.21).r;
    float strata=fog(plate+curl*.63+.21*(ridges.gr-.5)).r+.10*ridges.b+.32*(rock-.5);
    float crack=abs(strata-.527);
    float flow=(.74+.26*sin(t*.9+strata*32.+plate.x));
    float magma=exp(-crack*56.)*(.21+1.8*ridges.g*ridges.g)*flow;
    magma+=.4*smoothstep(.59,.78,strata)*ridges.a*ridges.a;
    float day=smoothstep(-.1,.66,dot(n,daylight));
    float cloud=texture2D(clouds,uv*vec2(2.2,1.5)+vec2(-t*.0021,.02)).r;
    vec3 body=vec3(.15,.125,.18)*rock*(.63+.54*ridges.z);
    body+=vec3(.91,.32,.084)*day*(.17+1.5*rock+.32*cloud);
    body+=vec3(1.55,.225,.018)*magma*(1.-cloud*.72);
    body+=heat*(.57*exp(-crack*11.)*ridges.r+.14*cloud);
    body+=vec3(.64,.16,.052)*pow(1.-n.z,3.);
    vec3 color=mix(body,bg,smoothstep(.996,1.005,r))+glow;
    return color+sunColor*(.34*exp(-length(q)*19.)+.19*flares*exp(-abs(q.y)*316.-length(q)*6.));
  }

  vec3 newSystem(vec2 a) {
    if(destination>6.5)return kharon(a);
    if(destination>5.5)return caelum(a);
    if(destination>4.5)return lyra(a);
    if(destination>3.5)return umbra(a);
    vec2 axis=destination<1.5?vec2(-.34,.31):destination<2.5?vec2(.78,-.67):vec2(-.72,.65);
    vec3 bg;
    vec2 orbit=vec2(.007*sin(t*.042),.004*sin(t*.055));
    if(destination<1.5){
      bg=clearSky(a+axis);
      bg+=starSun(a-vec2(-.29,.095),vec3(1.,.77,.48),.010);
      bg=asterion(a,bg);
      return luna((a-orbit-vec2(-.193,-.028))/.027,normalize(vec3(-.64,.71,-.3)),bg);
    }
    if(destination<2.5){
      bg=starlight(a+axis)*.93+nebula(a+axis,vec3(.19,.68,.71),t);
      bg+=starSun(a-vec2(.156,.09),vec3(.54,.89,1.),.007);
      bg=luna((a+orbit-vec2(.28,.042))/.042,normalize(vec3(-.93,.22,.35)),bg);
      vec2 x=(a-vec2(-.134,-.113))/.236;
      float d=length(x);
      if(d>1.4) return bg;
      vec3 n=vec3(x,sqrt(max(0.,1.-d*d)));
      float day=smoothstep(-.12,.64,dot(n,normalize(vec3(.81,.43,-.13))));
      float rim=(.63*exp(-abs(d-1.)*119.)+.22*exp(-abs(d-1.)*23.))*(.22+.78*day);
      if(d>=1.005) return bg+vec3(.36,1.,.98)*rim;
      vec2 ice=vec2(atan(n.x,max(.00001,n.z))*.19+.27+t*.0011,asin(clamp(n.y,-.99999,.99999))*.292+.5);
      float salt=texture2D(moon,ice).r;
      float fissure=texture2D(clouds,vec2(ice.x*2.8,.5+.39*sin(ice.y*8.))).r;
      float mist=texture2D(clouds,vec2(ice.x*6.-t*.003,.5+.4*cos(ice.y*16.+.14*sin(t*.18)))).r;
      vec3 crust=mix(vec3(.05,.43,.55),vec3(.92,1.,1.),clamp(salt*.81+fissure*.9+mist*.41,0.,1.));
      vec3 disk=crust*(vec3(.012,.084,.134)+day*vec3(.72,.99,1.));
      disk+=vec3(.046,.71,.60)*smoothstep(.54,.91,abs(n.y+.12*n.x))*(.19+mist)*(.51+.49*sin(ice.x*299.+.85*sin(t*.64+ice.y*17.)))*(1.-day);
      float curtain=exp(-32.*abs(n.y-.72-.054*sin(18.*n.x+.41*t)-.11*n.x));
      disk+=vec3(.055,.67,.46)*curtain*(.12+.61*mist)*(.57+.43*sin(ice.x*191.+t*.91))*(1.-day);
      bg=mix(bg,disk,1.-smoothstep(.995,1.005,d));
      return bg+vec3(.36,1.,.98)*rim;
    }
    bg=clearSky(a+axis);
    vec2 binary=vec2(.004*sin(.059*t),.006*sin(.041*t));
    bg+=starSun(a-binary-vec2(-.172,.033),vec3(1.,.46,.18),.034);
    bg+=starSun(a+binary-vec2(-.089,.087),vec3(1.,.84,.65),.013);
    vec2 x=(a-vec2(.223,-.067))/.182;
    vec3 daylight=normalize(vec3(-.85,.18,-.84));
    vec3 rock=luna(x,daylight,bg);
    if(length(x)<1.005){
      float shade=1.-smoothstep(.981,1.,length(x));
      vec3 n=vec3(x,sqrt(max(0.,1.-dot(x,x))));
      vec2 uvRock=vec2(atan(n.x,max(n.z,.00001))*.29+.3+t*.0016,asin(clamp(n.y,-.99999,.99999))*.25+.5);
      float cracks=texture2D(night,uvRock).r;
      float ash=texture2D(clouds,vec2(uvRock.x*2.1-t*.00056,uvRock.y*.94)).r;
      float hot=smoothstep(.27,.69,cracks+.19*ash);
      rock+=vec3(.96,.22,.027)*shade*hot*(.79+.20*sin(uvRock.x*96.+t*.47));
      rock+=vec3(.84,.28,.09)*shade*(.41+.49*ash)*smoothstep(-.19,.64,dot(daylight,n));
      rock+=vec3(.94,.15,.035)*shade*pow(max(0.,1.-n.z),4.)*.18;
      rock+=vec3(.94,.20,.042)*weather(x,t)*ash*.81;
    }
    float glow=exp(-abs(length(x)-1.)*35.)*.4;
    rock+=vec3(1.,.29,.084)*glow*max(0.,dot(x/max(.0001,length(x)),daylight.xy));
    return luna((a-orbit-vec2(-.28,-.06))/.024,normalize(vec3(.9,.38,-.83)),rock);
  }
`
