"""Naeba Prince. A continuous ski-out concourse, reception, equipment area and a Twin A with slope view."""
from lib import *
white=0xe1e0dc;light=0xf5f3ec;ice=0xf5f8ff;edge=0xa5adb4
blue=0x325367;metal=0x46515a;dark=0x212a31;warm=0xffdd98
walnut=0x885338;oak=0xcba076;warmwhite=0xf5eddc
brass=0xbc9156
origin=(394,909.30,-230);yaw=math.pi/2+math.atan(.173)
doors=[(-132,2),(-73,3),(-5,4),(74,6)]
room=(-5,7.9+4*3.26,-1.42)
def building():
    m=Model(bevel=lambda pos,dims:pos[1]<9);b=m.box;r=random.Random(90210);deco=random.Random(4)
    # Ground-floor bands and V-shaped arcade openings.
    b((-26,-2.14,10.0),(266,4.18,20.4),0x969899)
    b((-26,4.74,10.1),(266,.82,21.1),white)
    b((-26,5.18,10.1),(266,.2,21.45),ice,5)
    b((-26,2.04,18.4),(266,4.6,1.39),metal)
    # Long glazed concourse. Four working entrances through the actual facade.
    for i in range(-158,106):
        if min(abs(i+.5-u)for u,no in doors)<7:continue
        b((i+.5,2,0),(1.005,4.7,.24),white if i%6==1 else 0x486072,0 if i%6==1 else (3 if i%4==1 else 1))
        if i%3==0:b((i,2.1,-.18),(.11,4.3,.22),metal,2)
    for a,hno in doors:
        for s in (-1,1):
            b((a+s*7,2,-.17),(.53,4.5,.31),white)
            # Return windows beneath canopy.
            for j in range(3):
                b((a+s*(2.57+j*1.76),1.67,.01),(1.745,3.33,.105),0x455965,1 if j==0 else 3)
                b((a+s*(1.71+j*1.76),1.72,-.087),(.102,3.59,.16),dark,2)
            b((a+s*4.32,.323,-.103),(5.28,.69,.28),0x9a9b99,2)
            b((a+s*4.32,3.73,-.14),(5.41,1.63,.49),0x3b4548,2)
            b((a+s*1.69,1.74,-.086),(.14,3.67,.28),metal,2)
            b((a+s*4.32,2.73,-.12),(5.32,.06,.11),0xc1c3ba,2)
            b((a+s*4.82,1.61,-3.68),(.26,4.69,.26),metal,2)
            b((a+s*4.82,1.13,-3.68),(.36,3.3,.36),0x765340,6)
            b((a+s*4.82,2.8,-3.68),(.37,.23,.37),warm,4)
            b((a+s*2.42,1.77,-.335),(.19,.71,.14),warm,4)
            for j in range(3):
                b((a+s*(j*1.5+.82),3.197,-2.79),(.45,.044,.45),0xffedb6,4)
        b((a,3.48,-2.46),(11.8,.43,5.39),0x433b35,6)
        for jj in range(28):b((a+jj*.417-5.63,3.247,-2.46),(.079,.05,5.34),walnut,6)
        b((a,3.75,-2.47),(11.95,.25,5.47),metal,2)
        b((a,3.98,-2.47),(12.12,.29,5.58),ice,5)
        b((a,3.58,-5.23),(11.84,.87,.117),0x202f38)
        b((a,3.14,-5.239),(11.73,.036,.14),brass,2)
        b((a,2.92,-.067),(3.5,.82,.23),dark,2)
        b((a,-.068,-2.21),(8.86,.13,4.76),0x526272)
        b((a,.009,.0),(3.42,.018,.55),silver,2)
        for i in range(23):
            b((a,-.012,-.25-i*.166),(6.81,.037,.086),0x303c44)
            if i%2==0:b((a,.011,-.25-i*.166),(6.74,.01,.018),0x8e999e,2,bevel=0)
        for s in (-1,1):
            b((a+s*3.47,.0,-2.21),(.1,.04,4.0),silver,2)
            for k in range(3):b((a+s*(3.9+k*.18),.006,-2.21),(.05,.018,4.5),0x3b4a58,2,bevel=0)
        b((a,.0,-4.27),(6.9,.04,.1),silver,2)
        # Door head, floor guide, motion sensors and hands-free call plates.
        b((a,2.55,-.2),(3.3,.05,.03),silver,2)
        b((a,.022,-.15),(3.3,.012,.05),metal,2)
        for s in (-1,1):
            b((a+s*.6,2.62,-.21),(.2,.07,.07),dark,2)
            b((a+s*1.685,1.25,-.245),(.075,.2,.03),silver,2)
            m.glob((a+s*1.685,1.27,-.264),(.022,.022,.008),0x2b6f8f,2,12,8)
            # Window framing: transom, sill flashing and drifted snow.
            for j in range(3):
                x=a+s*(2.57+j*1.76)
                b((x,2.66,-.06),(1.73,.05,.05),metal,2)
                b((x,.69,-.09),(1.73,.05,.16),silver,2)
                m.pad((x,.73,-.17),(1.5,.075,.13),ice,5,n=20,levels=6)
        # Extra louvres, soffit trim, roof snow lip and downpipes on the canopy.
        for jj in range(27):b((a+jj*.417-5.42,3.29,-2.46),(.035,.03,5.3),0x6d4430,6)
        for s in (-1,1):
            b((a+s*5.9,3.22,-2.46),(.09,.1,5.36),metal,2)
            m.pipe([(a+s*5.84,3.7,-.45),(a+s*5.84,3.1,-.3),(a+s*5.84,.08,-.3)],.045,metal,2,10)
        b((a,3.22,-5.1),(11.8,.08,.08),metal,2)
        for k in range(13):m.pad((a-5.54+k*.923,4.105+.012*sin(k*2.3),-5.08+.03*sin(k*1.7)),(1.22,.12+.05*abs(sin(k*1.9)),.4+.07*sin(k*.9)),ice,5,profile=.62,n=16,levels=6)
        for k in range(1,6):b((a-6+k*2,3.75,-5.211),(.018,.24,.012),0x2d363d,2,bevel=0)
    # Hotel 2 tower, broad rounded horizontal window bands and rooftop penthouse.
    tower=Model(bevel=False)
    for i in range(22):
        y=5.3+i*3.14
        def layer(level,w,d,r,col,tag=0):
            lo,hi=level
            tower.loft([(y+lo,w,d,r),(y+hi,w,d,r)],col,tag,corner=3)
        layer((0,1.38),33.3,32.6,4.32,0xe4ded4)
        layer((1.39,3.14),32.87,32.11,4.22,0x40596b,1)
        layer((1.28,1.42),33.41,32.74,4.31,ice,5)
        layer((3.03,3.19),33.48,32.78,4.41,0xaba89f,2)
        for s in (-1,1):
            for j in range(-7,8):
                u=j*1.62
                tower.box((u,y+2.22,s*16.088),(.081,1.7,.083),edge,2)
                tower.box((s*16.47,y+2.22,u),(.093,1.7,.071),edge,2)
                if deco.random()<.42 and j<7:
                    cloth=deco.choice([0xe6dfcd,0xd8cdb4,0xcfc4ae])
                    for k in (.18,.37):
                        tower.box((u+k,y+2.2,s*(16.079 if k<.3 else 16.084)),(.17,1.58,.012),cloth if k<.3 else tint(cloth,.86),0)
                if r.random()<.35:
                    tower.box((u+.72,y+2.24,s*16.077),(1.36,1.55,.05),r.choice([0x576974,0x687377,0x3e6070]),3)
    tower.loft([(74.15,33.65,33,4.55),(74.85,33.77,33.09,4.6)],ice,5)
    tower.box((0,76.8,4.2),(22,4.5,16),white);tower.box((0,79.2,4.2),(22.46,.41,16.69),ice,5)
    tower.pole(8,78,1,.12,6.5,edge,2);tower.pole(8,84.5,1,.14,.17,0xf85134,4)
    # Parapet railing and plant on the tower roof.
    for k in range(-7,8):
        for s in (-1,1):
            tower.box((k*2.0,75.4,s*14.6),(.06,1.1,.06),metal,2)
            tower.box((s*14.9,75.4,k*1.95),(.06,1.1,.06),metal,2)
    for y in (75.45,75.93):
        for s in (-1,1):
            tower.box((0,y,s*14.6),(29.8,.05,.05),metal,2);tower.box((s*14.9,y,0),(.05,.05,29.2),metal,2)
    for x,z in ((-9,-7),(-3,-8),(5,-7.5),(-8,6)):hvac(tower,x,74.85,z,deco)
    m.join(tower,(-134,0,16.39))
    # A covered tunnel at the south end.
    for i in range(5):
        z=5+i*.058;u=-154-i*1.76
        b((u,1.48,z),(1.8,3.7,9),0x77a0b4,1)
        b((u,3.45,z),(1.816,.4,9.54),ice,5)
        b((u+.82,1.55,z),(.125,3.96,9.26),white)
    def wing(u,v,w,depth,floors,cols,y0,a=0,style=3):
        q=Model(bevel=False);h=3.26*floors;ymax=y0+h
        # At the room floor of wing four the corresponding bay is actually hollow.
        def slab(cx,cy,cz,dx,dy,dz,c,tag=0):q.box((cx,cy,cz),(dx,dy,dz),c,tag)
        slab(0,y0*.5+2.51,depth/2,w,y0-5.04,depth,0x89929a)
        if style==4:
            for s in (-1,1):slab(s*(w*.25+.82),y0+h*.5,depth/2,w*.5-1.64,h,depth,white)
            slab(0,y0+6.52,depth/2,3.3,13.04,depth,white)
            slab(0,y0+7.5*3.26,depth/2,3.3,5*3.26,depth,white)
            slab(0,y0+h*.5,depth*.77,3.3,h,depth*.46,white)
        else:slab(0,y0+h*.5,depth/2,w,h,depth,white)
        slab(0,ymax+.26,depth*.5,w+.9,.4,depth+1,0xa1aaac)
        slab(0,ymax+.63,depth*.5,w+1.23,.42,depth+1.2,ice,5)
        slab(0,ymax+1.6,depth*.71,w*.61,2,depth*.36,0xc8ccca)
        slab(0,ymax+2.65,depth*.71,w*.61+.39,.24,depth*.36+.43,ice,5)
        if style==4:
            slab(0,ymax+3.48,depth*.64,w*.94,5.37,depth*.68,white)
            slab(0,ymax+6.18,depth*.64,w*.95,.4,depth*.69,ice,5)
            slab(0,5.98,depth*.49,w+.1,1.77,depth+.08,0x49606d,1)
        dx=w/cols
        for i in range(floors):
            y=y0+3.26*i
            if style!=6:
                slab(0,y+.19,-.216,w+.21,.32,.72,0xd9d9d4)
                slab(0,y+.34,-.236,w+.27,.103,.771,ice,5)
            for j in range(cols):
                x=(j-(cols-1)*.5)*dx
                w2=dx*(.72 if style==4 else .69 if style==3 else .621)
                if abs(x)<1 and i==4 and style==4:continue
                col=r.choice([0x486071,0x6d7e85,0x43627a,0x476176,0x778694,0x596d7c])
                tag=3 if r.random()<.48 else 1
                slab(x,y+1.81,-.063,w2+.205,1.881,.191,metal,2)
                slab(x,y+1.81,-.174,w2,1.69,.08,col,tag)
                if style==3 or style==4:
                    slab(x+.25*w2,y+1.81,-.223,.061,1.76,.043,0xc2c8c9,2)
                    slab(x,y+1.26,-.223,w2,.061,.044,0xced1cf,2)
                    slab(x,y+.85,-.22,w2+.21,.093,.57,ice,5)
                if style!=3:slab(x,y+1.84,depth+.02,w2,1.76,.11,col,tag)
                slab(x,y+2.38,-.223,w2,.045,.038,0x9ba6ab,2)
                if style==6:
                    slab(x,y+1.81,-.223,.05,1.69,.038,0x9ba6ab,2)
                    slab(x,y+.9,-.26,w2+.24,.08,.22,0xc9ccc8,2)
                if deco.random()<.55:
                    cloth=deco.choice([0xe6dfcd,0xd8cdb4,0xcfc4ae,0xb9a98d])
                    for side in (-1,1):
                        if deco.random()<.8:
                            for k in range(2):
                                slab(x+side*(w2*.5-.09-k*.14),y+1.66,-.218-.003*k,.135,1.38,.006,tint(cloth,1-.13*k))
                if deco.random()<(.4 if style!=6 else .25):
                    at=(x+deco.uniform(-.18,.18)*w2,y+(.91 if style!=6 else .945),-.33 if style!=6 else -.27)
                    q.pad(at,(w2*deco.uniform(.45,.92),.09,.19),ice,5,n=12,levels=5)
            for s in (-1,1):
                for j in range(4):slab(s*w/2,y+1.86,(j+1)*depth/5,.09,1.52,2.22,0x566d7b,3 if j%2==0 else 1)
        # Side window bars, render joints on the piers and end walls.
        for i in range(floors):
            y=y0+3.26*i
            for s in (-1,1):
                for j in range(4):
                    slab(s*(w/2+.05),y+1.86,(j+1)*depth/5,.02,1.52,.07,0xb9c2c6,2)
                    slab(s*(w/2+.05),y+2.28,(j+1)*depth/5,.02,.05,2.22,0xb9c2c6,2)
                slab(s*(w/2+.216),y+.02,depth/2,.014,.035,depth+.39,0xb6b3aa)
            for j in range(cols+1):
                x=(j-cols/2)*dx
                slab(x,y+.02,-.488,.29 if style!=4 else .39,.035,.012,0xb6b3aa)
        for s in (-1,1):
            for z in (depth*.3,depth*.7):slab(s*(w/2+.216),y0+h*.5,z,.012,h,.03,0xb6b3aa)
        roof(q,w,depth,ymax,style,deco)
        for j in range(cols+1):
            x=(j-cols/2)*dx
            slab(x,y0+h*.5,-.21,.29 if style!=4 else .39,h+.34,.55,light)
        for s in (-1,1):
            slab(s*w*.5,y0+h*.5,depth/2,.42,h+.4,depth+.39,light)
        m.join(q,(u,0,v),a)
    wing(-72,0,44,23,8,12,5.36,0,3)
    wing(-5,-1.42,61.2,23,10,17,7.9,0,4)
    wing(71,1.75,75,20,8,22,5.4,.028,6)
    wing(153,15.8,85,19,8,24,4.92,-.326,6)
    wing(216,55,72,18,8,22,5,-.856,6)
    # Link towers & lobby colonnades
    # Panel joints along the white ground floor fascia and soffit of the glazed concourse.
    for i in range(-157,105,2):
        if min(abs(i-u) for u,no in doors)<7:continue
        b((i,4.74,-.453),(.022,.8,.012),0xa9a79f,0,bevel=0)
    for u,y,w,v in [(30,35,8.4,1.14),(112,35.6,12,1),(188,34,10,26),(-44,7,10,1.4),(-104,7,23,1)]:
        b((u,y*.5+1.8,v+11),(w,y-3.6,22),white)
        b((u,y+.26,v+11),(w+.63,.52,22.62),ice,5)
        for i in range(5,int(y-2),3):b((u,i,v),(w*.66,1.47,.12),0x44617a,1)
    for u,v,angle,w,h in [(153,17,-.326,90,6.4),(216,57,-.856,78,12),(285,115,.08,70,6.7),(357,111,.06,76,3.7)]:
        b((u,h*.5-13,v+12),(w,h+28,21),white,0,(0,angle,0))
        for yy in range(-16 if u>250 else -7,int(h),4):
            b((u,yy,v+12),(w+.56,1.77,21.48),blue,3 if yy%2==0 else 1,(0,angle,0))
        for j in range(1,int(w/3.25)):
            x=j*3.25-w*.5
            b((u+cos(angle)*x-10.8*sin(angle),h*.5-7,v+12-x*sin(angle)-10.8*cos(angle)),(.17,h+15,.21),white,0,(0,angle,0))
        if u>250:
            b((u-10,-7.73,v-.72),(21.5,1.76,7.2),metal,2,(0,angle,0))
            b((u-10,-6.78,v-.72),(21.92,.31,7.48),ice,5,(0,angle,0))
            for j in (-18,-12,-6,-2):
                b((u+j,-13.0,v-2.59-j*sin(angle)),(.48,11,.43),0x757a7e,2,(0,angle,0))
        # Curtain wall mullions on the slope side of the angled blocks.
        for j in range(int(w/1.62)):
            x=j*1.62+.81-w*.5
            if min(abs(x-(k*3.25-w*.5)) for k in range(1,int(w/3.25)))<.4:continue
            for yy in range(-16 if u>250 else -7,int(h),4):
                b((u+cos(angle)*x-10.77*sin(angle),yy,v+12-x*sin(angle)-10.77*cos(angle)),(.06,1.77,.05),0x93a3ad,2,(0,angle,0),bevel=0)
        b((u,h+1.61,v+12),(w+1.44,1.17,22.59),ice,5,(0,angle,0))
    return m
silver=0xa5afb2
def hvac(m,x,y,z,r):
    """Roof air handler on skids with a guarded fan and a duct run; y is the roof surface."""
    w=r.uniform(1.8,2.8)
    for s in (-1,1):m.box((x+s*w*.38,y+.09,z),(.12,.18,1.5),metal,2)
    m.box((x,y+.72,z),(w,1.08,1.35),0xaab3b7,2)
    m.ring((x-w*.2,y+1.29,z),(0,1,0),.46,.04,dark,2,16,5)
    for k in range(3):
        a=k*pi/3
        m.rod((x-w*.2-.44*cos(a),y+1.29,z-.44*sin(a)),(x-w*.2+.44*cos(a),y+1.29,z+.44*sin(a)),.011,dark,2,4)
    for k in range(5):m.box((x+w*.2,y+.45+k*.13,z-.681),(w*.42,.045,.012),0x64727a,2)
    m.box((x+w*.5+.45,y+.62,z),(.9,.42,.5),0x929da2,2)
    m.box((x+w*.5+.9,y+.34,z),(.42,.68,.5),0x929da2,2)
    m.pad((x+w*.15,y+1.29,z),(w*.6,.12,1.25),ice,5,n=12,levels=5)
def roof(q,w,depth,ymax,style,r):
    top=ymax+.84
    xs=int(w/2.4)
    for k in range(xs+1):
        x=-w/2+.1+k*(w-.2)/xs
        q.box((x,top+.48,-.15),(.055,1.0,.055),metal,2)
        q.box((x,top+.48,depth+.15),(.055,1.0,.055),metal,2)
    for k in range(1,7):
        for s in (-1,1):q.box((s*(w/2-.1),top+.48,-.15+k*(depth+.3)/7),(.055,1.0,.055),metal,2)
    for y in (top+.53,top+.96):
        for z in (-.15,depth+.15):q.box((0,y,z),(w-.2,.045,.045),metal,2)
        for s in (-1,1):q.box((s*(w/2-.1),y,depth/2),(.045,.045,depth+.3),metal,2)
    if style!=4:
        for k in range(4):hvac(q,-w*.36+k*w*.23,top,depth*.24,r)
        for k in range(3):
            x=-w*.3+k*w*.3
            q.pole(x,top,depth*.4,.18,1.15,0x9ba4a8,2,8)
            q.pole(x,top+1.15,depth*.4,.27,.1,metal,2,8)
def sliding(sign):
    m=Model()
    # Glass handled separately in the renderer.
    for s in (-1,1):m.box((s*.796,1.41,0),(.062,2.79,.081),metal,2)
    for y in (.105,1.024,2.72):m.box((0,y,0),(1.62,.119,.081),metal if y!=1.024 else brass,2)
    m.box((0,.53,.002),(1.51,.83,.036),0x425667,2)
    for x in (-.56,-.28,0,.28,.56):m.box((x,1.515,0),(.059,.059,.03),0xe6e3cc,8,(0,0,.785))
    # Pull handles on both faces, glazing gaskets, kick plate and top rollers.
    for s in (-1,1):
        for z in (-.062,.062):
            m.pipe([(s*.7,.86,z*.5),(s*.7,.9,z),(s*.7,1.5,z),(s*.7,1.54,z*.5)],.014,silver,2,8)
        m.box((s*.758,1.875,0),(.012,1.6,.05),0x11161a,0,bevel=0)
        m.pole(s*.55,2.79,0,.028,.012,dark,2,12)
    for y in (1.092,2.655):m.box((0,y,0),(1.52,.012,.05),0x11161a,0,bevel=0)
    for z in (-.043,.043):
        m.box((0,.108,z),(1.5,.075,.006),silver,2,bevel=0)
        for x in (-.7,-.35,0,.35,.7):m.glob((x,.108,z*1.09),(.008,.008,.004),metal,2,8,6)
        m.box((0,.53,z*.55),(1.33,.62,.006),0x4d6273,2,bevel=0)
    m.box((0,2.795,0),(1.62,.016,.06),silver,2,bevel=0)
    return m
def concourse():
    m=Model();b=m.box
    def rug(x,z,w,d):
        b((x,.012,z),(w,.027,d),0x445358,10)
        for s in (-1,1):
            b((x+s*(w*.5-.14),.03,z),(.034,.012,d-.25),0xd8b884,8)
            b((x,.03,z+s*(d*.5-.14)),(w-.27,.012,.034),0xd8b884,8)
    def bench(x,z,width):
        b((x,.208,z),(width-.14,.3,.67),walnut,6)
        b((x,.404,z),(width-.04,.09,.76),0x406254,10)
        count=round(width/.65);seat=(width-.5)/count
        for j in range(count):
            px=x-(width-.5)*.5+seat*(j+.5)
            m.pad((px,.484,z-.02),(seat-.008,.135,.7),0x537467,10,profile=.22,n=24,levels=8)
            m.pad((px,.765,z+.3),(seat-.008,.6,.17),0x456a5c,10,(.12,0,0),profile=.24,n=24,levels=8)
            m.glob((px,.79,z+.205),(.018,.018,.008),0x2f4a40,10,6,4,exact=True)
            m.pipe([(px-seat*.5+.05,.546,z-.34),(px+seat*.5-.05,.546,z-.34)],.006,0x6d8f81,10,8)
        for s in (-1,1):
            m.pad((x+s*(width/2-.145),.57,z),(.26,.43,.83),0x744632,6,profile=.14,n=20,levels=8)
            for k in (-1,1):m.pole(x+s*(width/2-.14),0,z+k*.34,.025,.06,brass,2,12,.032)
    def table(x,z):
        m.pole(x,.01,z,.299,.042,brass,2,16)
        m.pole(x,.03,z,.046,.59,dark,2,10)
        m.lathe((x,.6,z),[(.001,0),(.455,0),(.482,.012),(.49,.042),(.482,.072),(.462,.084),(.001,.084)],oak,6,36)
        m.ring((x,.052,z),(0,1,0),.285,.016,brass,2,28,5)
        for j in range(2):
            px=x-.19+j*.37;pz=z+.11*j
            m.lathe((px,.684,pz),[(.001,.001),(.1,.002),(.112,.014),(.09,.012),(.001,.01)],white,10,18)
            cup(m,px,.696,pz,.058,.1,white)
            m.pole(px,.77,pz,.05,.006,0x46352d,10,20)
            m.pipe([(px-.11,.694,pz-.05),(px-.095,.7,pz+.03)],.005,silver,2,6)
    rand=random.Random(11)
    def plant(x,z):
        m.lathe((x,0,z),[(.001,.02),(.27,.02),(.292,.04),(.385,.55),(.405,.575),(.405,.612),(.372,.622),(.352,.585),(.001,.57)],0x423932,10,44)
        m.pole(x,.55,z,.352,.05,0x362e23,10,32)
        for k in range(26):
            an=k*2.39;rr=.29*((k%7)/7+.12)
            m.glob((x+rr*cos(an),.603,z+rr*sin(an)),(.038,.018,.03),0x6b5844 if k%3 else 0x8d7a62,10,6,3,exact=True)
        for j in range(5):
            an=j*tau/5;v=rand.uniform(1.34,2.27)
            tip=Vector((x+.26*cos(an),v,z+.26*sin(an)));root=Vector((x,.51,z))
            mid=root.lerp(tip,.5)+Vector((.04*cos(an+1.5),0,.04*sin(an+1.5)))
            m.tube([root,root.lerp(mid,.5),mid,mid.lerp(tip,.55),tip],[.03,.026,.022,.015,.008],0x59472b,6,10)
            for i in range(4):
                ax=an+i*1.4;tx=x+.23*cos(an)+.19*cos(ax);tz=z+.23*sin(an)+.19*sin(ax)
                colour=rand.choice([0x305537,0x42633f,0x63854d])
                leaf(m,(tx,v-i*.21,tz),ax,.33,.118,colour)
                leaf(m,(x+.17*cos(an)+.1*cos(ax+2.4),v-i*.21-.09,z+.17*sin(an)+.1*sin(ax+2.4)),ax+2.4,.2,.078,tint(colour,.88))
    def pendant(x,y,z):
        m.pole(x,y,z,.023,4.4-y,dark,2,6)
        m.lathe((x,y,z),[(.375,-.004),(.392,.008),(.384,.026),(.345,.07),(.28,.115),(.21,.148),(.155,.168),(.07,.178),(.045,.215),(.001,.218)],brass,2,36)
        m.ring((x,y+.006,z),(0,1,0),.383,.011,0x8c6b38,2,36,5)
        m.lathe((x,y,z),[(.001,-.04),(.2,-.034),(.31,-.018),(.357,.004),(.362,.028)],0xffe3a3,8,32)
        m.lathe((x,4.2,z),[(.001,0),(.075,.006),(.09,.06),(.001,.062)],brass,2,24)
    # Warm horizontal interior surfaces, timber valance, continuous lighting.
    b((-26,-.062,8.6),(265.7,.124,17.3),0xb58e6c,7)
    b((-26,4.32,8.6),(265.9,.12,17.7),warmwhite,10)
    b((-26,2.12,16.47),(265.96,4.3,.28),0x79482c,6)
    for u in (-158.32,106.21):b((u,2.17,8.6),(.4,4.38,17.2),0x87573c,6)
    for z in (2.2,6.43,10.66,14.89):
        b((-26,4.16,z),(265.54,.24,.214),walnut,6)
        b((-26,4.047,z+.152),(265.39,.049,.062),0xffeab7,8)
    for u in range(-156,105,4):
        b((u,4.112,8.31),(.12,.183,17.13),0x94644c,6)
        for z in (4.17,8.41,12.47):
            m.pole(u+1.8,4.14,z,.145,.123,0xffedbf,8,8)
        if min(abs(u-t[0]) for t in doors)<13:continue
        b((u,2.18,16.23),(3.84,3.94,.093),0xb07d53,6)
        b((u,2.28,16.155),(2.89,1.84,.159),0x3d4c50,10)
        b((u,2.32,16.053),(2.69,1.58,.062),0x94acae,11)
        if (u//4)%3==0:
            bench(u,1.34,3.33);table(u,2.62)
        elif (u//4)%3==1:b((u,1.63,1.07),(.62,3.26,.73),0x68402a,6)
    for u,no in doors:
        rug(u,2.18,3.89,4.2)
        for s in (-1,1):
            b((u+5.97*s,2.05,3.83),(.49,4.28,.49),walnut,6)
            b((u+5.97*s,2.25,3.82),(.525,.65,.525),warm,8)
            b((u+5.97*s,2.64,3.82),(.55,.14,.55),brass,2)
            plant(u+5*s,1.53)
            for y,h in ((.06,.12),(4.24,.08)):b((u+5.97*s,y,3.83),(.6,h,.6),metal if y<1 else brass,2)
        b((u,3.54,.212),(9.23,1.46,.42),0x5f4635,6)
        b((u,2.783,.212),(8.88,.052,.45),0xffd390,8)
        # Individual locker doors, vents, key pad, hanging ticket tags.
        for i in range(12):
            x=u-13.91+.56*i
            b((x,1.34,1.02),(.548,2.62,.712),0x49616a if i%3 else 0x3a515f,10)
            b((x,1.29,1.391),(.503,2.42,.033),0x567078,10)
            for j in range(3): b((x,2.188+.059*j,1.418),(.238,.031,.026),dark,10)
            b((x-.149,1.28,1.435),(.074,.223,.064),dark,2)
            b((x-.15,1.353,1.483),(.023,.034,.024),0x86f8b2,8)
            b((x,1.998,1.443),(.169,.081,.02),warmwhite,10)
            for k in range(3):b((x-.045+k*.045,1.998,1.455),(.022,.042,.004),dark,10,bevel=0)
            for y in (.45,2.15):m.pole(x+.236,y-.05,1.412,.011,.1,silver,2,8)
            m.pipe([(x+.17,1.2,1.41),(x+.17,1.22,1.45),(x+.17,1.38,1.45),(x+.17,1.4,1.41)],.009,silver,2,8)
        bench(u+9.7,2,4.1);table(u+9.1,3.22);table(u+10.65,3.23)
        # Reception / service desks and recessed slatted oak wall.
        b((u,2.12,16.15),(15,4.28,.24),0x77503c,6)
        for j in range(96):b((u+j*.15-7.15,2.11,15.98),(.072,4.22,.21),0xb37a51,6)
        b((u,2.55,15.69),(9.53,2.44,.26),0x293738,10)
        b((u,2.54,15.51),(9.38,2.32,.114),0x354649,10)
        b((u,.49,12.61),(10.4,.98,1.12),0xa1724c,6)
        b((u,.168,12.61),(10.47,.208,1.16),0x613c2d,6)
        b((u,.285,12.61),(10.433,.045,1.174),warm,8)
        b((u,.982,12.61),(10.72,.09,1.3),0xe6dccc,10)
        for i in range(58):
            b((u+i*.18-5.13,.59,12.044),(.029,.536,.029),0x745333,6)
        b((u,.903,12.047),(10.35,.023,.11),brass,2)
        for s in [-1,1]:
            for i in range(10):b((u+s*(5.242+i*.048),1.758,15.435),(.013,3.53,.093),0xa88551,2)
        for i in (-1,1):
            x=u+i*4.82
            m.lathe((x,1.02,12.54),[(.001,.004),(.118,.004),(.165,.06),(.172,.12),(.142,.22),(.118,.27),(.132,.3),(.118,.296),(.108,.27),(.001,.26)],0x484e52,2,36)
            for t in range(11):
                an=t*tau/11;v=1.47+rand.uniform(0,.31)
                head=Vector((x+.15*sin(an),v,12.54+.17*cos(an)))
                m.pipe([(x,1.269,12.54),(x+.06*sin(an),1.269+(v-1.269)*.6,12.54+.07*cos(an)),head],.006,0x627644,10,6)
                flower(m,head,an,rand.choice([0xead7c7,0xc64832,0xe7a661]))
                if t%2:leaf(m,(x+.1*sin(an+.5),v-.12,12.54+.11*cos(an+.5)),-an,.085,.032,0x56733f)
        # Desk bell, card reader and pen pot.
        m.lathe((u-2.05,1.027,12.3),[(.07,0),(.072,.012),(.06,.016),(.052,.05),(.03,.07),(.008,.076),(.008,.09),(.001,.092)],brass,2,32)
        b((u+1.45,1.055,12.28),(.09,.055,.15),0x262b2f,10)
        b((u+1.45,1.086,12.26),(.062,.006,.05),0x6fd6c2,8,bevel=0)
        m.lathe((u+2.1,1.027,12.32),[(.001,0),(.038,0),(.042,.09),(.036,.09),(.033,.01),(.001,.012)],dark,2,24)
        for k in range(4):m.rod((u+2.1+.012*cos(k*1.7),1.05,12.32+.012*sin(k*1.7)),(u+2.1+.04*cos(k*1.7),1.19,12.32+.04*sin(k*1.7)),.005,[0x1d4e89,0x222222,0xb03a2e,0xd9a441][k],10,n=6)
        for i in (-1,0,1):
            x=u+i*3.26
            b((x,1.127,12.81),(.087,.289,.147),dark,2)
            b((x,1.38,12.78),(.69,.426,.06),0x222629,10,(-.176,0,0))
            b((x+.54,1.191,12.28),(.28,.31,.05),0xede2c6,10)
            b((x+.54,1.172,12.232),(.25,.13,.018),brass,2)
            pendant(x,3.07,12.42)
            # Monitor foot, keyboard, mouse, telephone and brochure.
            m.pad((x,1.036,12.81),(.24,.018,.17),dark,2,n=24,levels=6)
            b((x,1.45,12.739),(.63,.37,.008),0x31414b,1,(-.176,0,0))
            b((x-.02,1.04,13.04),(.42,.022,.15),0x2b3033,10)
            for row in range(3):
                for col in range(11):b((x-.2+col*.036,1.055,13.0+row*.037),(.027,.009,.026),0x74797d,10,bevel=0)
            m.pad((x+.27,1.045,13.04),(.06,.034,.095),dark,2,n=20,levels=8)
            b((x-.45,1.055,12.95),(.17,.055,.2),0x34383c,10)
            m.pipe([(x-.51,1.09,12.87),(x-.51,1.112,12.9),(x-.51,1.112,13.0),(x-.51,1.09,13.03)],.021,dark,10,10)
            for k in range(3):b((x+.44+k*.07,1.085,12.33),(.062,.115,.006),[0x2f6f8f,0xd9a441,0x9b4b3a][k],10,(-.2,0,0),bevel=0)
        for s in (-1,1):
            plant(u+5.94*s,12.46)
            b((u+s*7.74,2,15.83),(3.09,4,.44),0x643e29,6)
            ex=u+s*7.74
            if s<0:
                for side in [-1,1]:b((ex+side*.563,1.485,15.549),(1.12,2.965,.138),0x92867a,2)
            else:
                # Recessed lift car, thresholds, panel and sliding door pockets.
                b((ex,1.496,15.535),(2.44,3,.074),0x735949,6)
                b((ex,1.676,15.461),(1.83,1.925,.066),0x908676,2)
                b((ex,.963,15.309),(2.18,.057,.094),0xe4c796,2)
                b((ex,.022,14.83),(2.39,.042,1.44),0x60574c,2)
                b((ex,2.94,14.86),(2.51,.17,1.48),0x61432d,6)
                b((ex,2.848,14.94),(1.69,.03,.517),0xffedbd,8)
                for side in (-1,1):
                    b((ex+side*1.248,1.489,14.896),(.191,2.95,1.432),0x665b55,2)
                    b((ex+side*1.324,1.62,14.047),(.424,3.284,.16),0x6e4831,6)
                    b((ex+side*1.122,1.479,14.11),(.058,2.947,.18),0xd0c4af,2)
                b((ex,3.126,14.016),(3.1,.521,.308),0x573724,6)
                b((ex,3.376,14.787),(3.1,.035,1.63),0x694732,6)
                b((ex,.028,14.103),(2.326,.056,.13),0xc1beb1,2)
                b((ex-1.298,1.181,13.96),(.159,.332,.04),0xa89a87,2)
                m.rod((ex-1.298,1.201,13.936),(ex-1.298,1.201,13.919),.041,warm,8,n=10)
            b((u+s*7.74,3.15,15.54),(.53,.168,.09),dark,2)
            b((u+s*7.74,3.15,15.48),(.2,.061,.023),warm,8)
            b((u+s*9.05,1.27,15.53),(.175,.37,.16),dark,2)
            m.rod((u+s*9.05,1.28,15.443),(u+s*9.05,1.28,15.425),.056,warm,8,n=12)
        # Café nook and luggage
        rug(u+12.63,11,6.84,6.17)
        bench(u+12.44,13.65,4.83)
        for i in (-1,0,1):
            table(u+12.44+1.63*i,12.23)
            pendant(u+12.44+1.63*i,2.63,12.23)
            x=u+12.44+1.63*i
            m.pole(x,.079,11.31,.16,.49,brass,2,12)
            m.pole(x,.49,11.31,.33,.14,0x835b45,10,12)
        for j in range(3):
            x=u-6.93-j*.63;z=12.26;colour=[0x496170,0xb98152,0x843c2a][j]
            m.loft([(.1,.43,.26,.09,x,z),(.112,.49,.32,.11,x,z),(.14,.51,.34,.12,x,z),(.84,.51,.34,.12,x,z),(.868,.49,.32,.11,x,z),(.88,.43,.26,.09,x,z)],colour,2,6,True,True)
            for k in (-2,-1,0,1,2):
                for t in (-1,1):m.pipe([(x+k*.07,.17,z+t*.169),(x+k*.07,.81,z+t*.169)],.009,tint(colour,.82),2,8)
            m.pipe([(x-.245,.49,z-.174),(x+.245,.49,z-.174)],.005,dark,2,6)
            for s in (-1,1):
                for t in (-1,1):
                    m.pole(x+s*.178,.07,z+t*.11,.022,.04,metal,2,10)
                    m.rod((x+s*.178-.022,.046,z+t*.11),(x+s*.178+.022,.046,z+t*.11),.045,dark,2,14)
                m.pole(x+s*.11,.86,z,.017,.36,metal,2,8)
            m.pipe([(x-.14,1.2,z),(x+.14,1.2,z)],.022,dark,2,10)
            m.pipe([(x-.09,.885,z-.06),(x-.06,.915,z-.06),(x+.06,.915,z-.06),(x+.09,.885,z-.06)],.012,dark,2,8)
    hall_fittings(m)
    return m
def leaf(m,centre,yaw,length,width,colour):
    """One cupped, drooping leaf blade with a midrib."""
    c=Vector(centre);f=Vector((cos(yaw),0,sin(yaw)));side=Vector((-f.z,0,f.x))
    rows=[]
    for k in range(7):
        t=k/6;w=width*max(.04,sin(pi*min(.985,t*.93+.03))**.8)*(1-.18*t)
        p=c+f*((t-.5)*length*2*.92)+Vector((0,.5*length*(.5-t)+.34*length*sin(pi*t),0))
        rows.append([p+side*(w*s)+Vector((0,.3*w*s*s,0)) for s in (-1,-.5,0,.5,1)])
    m.sheet(rows,colour,10)
    m.tube([row[2]+Vector((0,.004,0)) for row in rows[::2]],[.005,.004,.0025,.001],tint(colour,1.25),10,3,False)
def flower(m,head,yaw,colour):
    for k in range(6):
        a=k*tau/6+yaw
        m.glob(head+Vector((.033*cos(a),.008,.033*sin(a))),(.033,.013,.024),colour,10,8,4,Euler((0,-a,.35),'XYZ').to_matrix(),exact=True)
    m.glob(head+Vector((0,.022,0)),(.022,.02,.022),0xd9a02c,10,8,5,exact=True)
def hall_fittings(m):
    b=m.box
    near=lambda x,gap:min(abs(x-u) for u,_ in doors)<gap
    # Skirting on the back wall and side walls, sockets and switches.
    edge=-158.1
    for u,_ in doors+[(106+9.9,0)]:
        end=min(106,u-9.9)
        if end>edge:
            b(((edge+end)*.5,.075,16.31),(end-edge,.15,.035),0x3d2a20,6)
        edge=u+9.9
    for x in (-158.1,105.99):b((x,.075,8.6),(.035,.15,16.9),0x3d2a20,6)
    for u in range(-154,104,4):
        if near(u,13):continue
        b((u+1.99,.36,16.3),(.09,.09,.016),0xe9e4d8,10,bevel=.003)
        for dx in (-.018,.018):b((u+1.99+dx,.36,16.289),(.006,.018,.005),0x3a3630,10,bevel=0)
    for u,_ in doors:
        for s in (-1,1):
            x=u+s*9.45
            b((x,1.18,15.99),(.12,.12,.02),0xe9e4d8,10,bevel=.003)
            for dx in (-.026,.026):b((x+dx,1.18,15.976),(.036,.064,.01),0xd6d0c2,10,bevel=0)
    # Pleated drapes and a sill between the glazed bays.
    for x in range(-155,104,7):
        if near(x,9):continue
        drape(m,x-.55,x+.55,.24,.055,.06,3.86,5,[0xcbbd9f,0xc2b395],x,5,6)
        m.tube([(x-.66,3.9,.24),(x+.66,3.9,.24)],[.018,.018],brass,2,10)
    for i in range(-158,106,3):
        if near(i+1.5,9.5):continue
        b((i+1.5,.09,.17),(2.98,.18,.09),metal,2)
        b((i+1.5,3.28,.15),(2.98,.07,.06),metal,2)
    # Ceiling: trim rings, slot vents, sprinklers and smoke detectors.
    for u in range(-156,105,4):
        for z in (4.17,8.41,12.47):
            m.ring((u+1.8,4.255,z),(0,1,0),.165,.018,brass,2,16,4)
        for z in (6.3,10.55):
            if u%8==0:
                b((u+2.05,4.248,z),(.9,.022,.3),0xd9d2c3,10)
                for k in range(6):b((u+2.05,4.232,z-.11+k*.044),(.82,.008,.012),0x8b847a,10,bevel=0)
            else:
                m.lathe((u+2.05,4.205,z),[(.001,0),(.018,.002),(.01,.02),(.01,.042),(.05,.05),(.052,.055)],silver,2,8)
    # Picture frames and seams on the wall panels, handrail-height trim.
    for u in range(-156,105,4):
        if near(u,13):continue
        for y in (1.34,3.28):b((u,y,16.04),(3.01,.055,.05),brass,2)
        for x in (-1.48,1.48):b((u+x,2.31,16.04),(.055,1.89,.05),brass,2)
        for x in (-1.93,1.93):b((u+x,2.18,16.175),(.035,3.9,.012),0x3d2a20,6,bevel=0)
    return m
def elevator():
    m=Model()
    m.box((0,1.464,0),(1.106,2.858,.087),0x928777,2)
    m.box((0,1.46,-.052),(1.024,2.786,.02),0xa3998a,2)
    for s in [-1,1]:m.box((.539*s,1.461,-.047),(.023,2.858,.032),0x665a4c,2)
    m.box((0,.182,-.066),(1.091,.21,.015),0x71665d,2)
    # Raised stainless fields, centre reveal and meeting-edge gasket.
    for y,h in ((.86,1.06),(2.05,1.22)):
        m.box((0,y,-.065),(.82,h,.007),0xaea493,2,bevel=.0025)
        for x in (-.36,.36):m.box((x,y,-.069),(.012,h-.08,.004),0x857a6b,2,bevel=0)
        for k in (-1,1):m.box((0,y+k*(h*.5-.035),-.069),(.72,.012,.004),0x857a6b,2,bevel=0)
    for s in (-1,1):m.box((s*.546,1.46,-.062),(.007,2.84,.012),0x26201c,0,bevel=0)
    for x in (-.45,-.15,.15,.45):m.glob((x,.182,-.074),(.008,.008,.004),0xc4bcae,2,8,6)
    return m
def upright_ski(m,x,z0,lean,col):
    """Ski standing on its tail, leaning back against the rail, shovel turned forward."""
    ys=[.008,.03,.09]+[.09+1.43*i/10 for i in range(1,11)]+[1.57,1.62,1.665,1.7,1.72,1.73]
    rows=[]
    for y in ys:
        t=max(0,(y-1.5)/.23);z=z0+(y-.84)*lean+.085*t*t
        w=.05-.008*sin(min(1,y/1.5)*pi)
        if y in (.008,1.73):w*=.4
        elif y in (.03,1.72):w*=.78
        rows.append([Vector((x+dx*w,y,z+dz*.009)) for dx,dz in ((-1,1),(-1,-.4),(-.7,-1),(.7,-1),(1,-.4),(1,1),(-1,1))])
    for k in range(6):m.sheet([[r[k],r[k+1]] for r in rows],col if k<5 else 0x1b252c,2)
    m.add([tuple(v) for v in rows[0][:6]],[(5,4,3,2,1,0)],col)
    m.add([tuple(v) for v in rows[-1][:6]],[(0,1,2,3,4,5)],col)
def rack():
    m=Model();r=random.Random(91);b=m.box
    for end in (-1,1):
        for s in (-1,1):
            m.rod((end*1.76,.006,s*.52),(end*1.76,1.19,0),.035,metal,2)
            m.box((end*1.76,.02,s*.52),(.14,.04,.1),dark,2)
        m.rod((end*1.76,.46,-.27),(end*1.76,.46,.3),.022,metal,2)
        m.glob((end*1.83,1.19,0),(.02,.052,.052),dark,2,12,8)
    m.rod((-1.83,1.19,0),(1.83,1.19,0),.047,silver,2)
    m.rod((-1.76,.46,.3),(1.76,.46,.3),.022,metal,2)
    for j in range(9):
        x=-1.47+j*.36;col=r.choice([0xd74723,0x126dac,0x27242b,0x673537,0xe5b121])
        for s in (-1,1):
            a=x+.062*s
            upright_ski(m,a,-.136,.14,col)
            b((a,.84,-.173),(.07,.245,.028),dark,2,(.14,0,0))
            for y,ln in ((.93,.07),(.73,.09)):
                b((a,y,-.205+(y-.84)*.14),(.066,ln,.05),0x2b3238,2,(.14,0,0))
                b((a,y+.01,-.236+(y-.84)*.14),(.034,.03,.022),silver,2,(.14,0,0))
            b((a,1.43,-.064),(.072,.116,.012),light,0,(.14,0,0))
        for dx in (-.135,.135):b((x+dx,1.19,-.055),(.022,.08,.07),0x11161a,0)
    for x in (-1.62,1.63):
        for dz in (-.05,.04):
            m.rod((x,.02,-.2+dz),(x,1.22,-.05+dz),.008,silver,2,8)
            m.rod((x,1.08,-.067+dz),(x,1.25,-.046+dz),.016,dark,2,8)
            m.ring((x,.11,-.189+dz),(0,1,0),.04,.005,0xd74723,0,14,5)
    return m
def cushion(m,p,size,c,rot=(0,0,0),profile=.5,wrinkle=1):
    # Superellipsoid with a pressed border and mild cloth tension at the seams.
    pts=[];n=48;levels=24;r=Euler(rot,'ZXY').to_matrix()
    def sp(v,e):return math.copysign(abs(v)**e,v)
    for j in range(levels+1):
        t=pi*(j/levels-.5)*.9999;h=sp(sin(t),profile);waist=sp(cos(t),profile)
        for i in range(n):
            a=tau*i/n
            u=sp(cos(a),profile);v=sp(sin(a),profile)
            fold=(sin(v*22+2.3*sin(h*3))+sin(v*15-2.5*h))*.5
            sag=(.052*abs(v)**4+.09*h**6+.023*fold*max(abs(v),abs(h))**2)*wrinkle
            x=waist*u*(1-sag)
            y=h*(1+.063*abs(v)**3*wrinkle)
            z=waist*v*(1+.084*abs(h)**3*wrinkle)
            pts.append(Vector(p)+r@Vector((size[0]*x,size[1]*y,size[2]*z)))
    m.add(pts,[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n)for j in range(levels) for i in range(n)],c,10,True)
def quilt(m,x,z):
    # Upper sheet rolled over the duvet at the head, with a narrow sewn rim.
    xs=[-.556,-.522,-.454,-.374,-.32,-.27,-.241,-.218,-.168,-.04,.106,.216,.344,.453,.537,.678,.746,.865,.944,.997,1.044,1.069,1.073]
    top=[.554,.573,.585,.599,.608,.606,.584,.563,.574,.584,.592,.593,.596,.59,.592,.597,.604,.6,.591,.573,.539,.481,.337]
    vs=[(-.587,-.17),(-.58,-.088),(-.554,-.026),(-.522,-.006)]
    vs+=[(-.49+i*.07,0) for i in range(15)]
    vs+=[(.522,-.006),(.554,-.026),(.58,-.088),(.587,-.17)]
    from scipy.interpolate import PchipInterpolator
    def refine_axis(a,parts):
        return [p+(q-p)*k/parts for p,q in zip(a,a[1:]) for k in range(parts)]+[a[-1]]
    top_at=PchipInterpolator(xs,top);dh_at=PchipInterpolator([v for v,_ in vs],[h for _,h in vs])
    us=refine_axis(xs,3);ws=refine_axis([v for v,_ in vs],3)
    points=[];faces=[];n=len(ws)
    for i,u in enumerate(us):
        for j,v in enumerate(ws):
            tuck=abs(v/.587)**3;dh=float(dh_at(v))
            # Broad creases, finer diagonal folds toward the hanging sides, gentle channel quilting.
            y=float(top_at(u))+dh*.99+.01*sin(z*3.91+u*7-.7*v)*cos(v*3)+tuck*.006*sin(u*29+v*.6)
            y+=.0042*sin(u*17+v*9+z)*sin(u*5-v*13)*(.35+tuck)-.0035*abs(sin(u*pi/.27))**10*(1-tuck)
            dx=.005*sin(17*v+z*11)+.002*cos(v*22-u)
            dz=.004*cos(24*u+v*3)
            points.append((x+u+dx,y,z+v+dz))
            if i<len(us)-1 and j+1<n:
                a=i*n+j;faces.append((a,a+1,a+n+1,a+n))
    m.add(points,faces,0xfdfbf8,10,True)
    for i in [0,18]:
        edge=points[i*n:(i+1)*n];m.pipe(edge,.004,0xddd7c9,10,5)
def drape(m,x0,x1,z,amp,y0,y1,folds,colours,seed,per=7,levels=14):
    """Pleated curtain hanging between x0 and x1, folds deepening toward the floor."""
    cols=int(folds*2)*per;rows=[]
    for j in range(levels+1):
        t=j/levels;y=y0+(y1-y0)*t;row=[]
        for i in range(cols+1):
            u=i/cols;a=u*folds*tau+seed
            sway=.006*sin(u*9+t*5+seed)*(1-t)
            row.append(Vector((x0+(x1-x0)*u+sway,y+(.008*sin(a*.5) if j==0 else 0),z+amp*(1-.3*t)*sin(a+.35*sin(a*.37+t*2)))))
        rows.append(row)
    for k in range(int(folds*2)):
        m.sheet([r[k*per:k*per+per+1] for r in rows],colours[k%len(colours)],10)
    for row,y in ((rows[0],y0+.02),(rows[-1],y1-.015)):
        pts=[(p.x,y,p.z+.002) for p in row[::3]]
        m.tube(pts,[.006]*len(pts),colours[0],10,4)
def plate(m,x,y,z,s,kind):
    """Switch or socket plate on a side wall facing -s."""
    m.box((x,y,z),(.014,.09,.09),0xe9e4d8,10,bevel=.003)
    if kind=='socket':
        for dz in (-.02,.02):
            for dy in (-.008,.01):m.box((x-s*.008,y+dy,z+dz),(.004,.012,.005),0x3a3630,10,bevel=0)
    else:
        for dz in (-.021,.021):m.box((x-s*.01,y,z+dz),(.008,.046,.028),0xd6d0c2,10,bevel=0)
def cup(m,x,y,z,r=.042,h=.085,c=0xf5f3ec):
    m.lathe((x,y,z),[(.001,.004),(r*.72,0),(r*.9,.012),(r,h),(r*.9,h),(r*.82,.016),(.001,.014)],c,10,16)
    m.ring((x+r+.014,y+h*.52,z),(0,0,1),.021,.0055,c,10,10,5)
def twin_fittings(m):
    b=m.box
    for x,y,z,s,kind in [(-1.548,.35,2.2,-1,'socket'),(-1.385,1.0,5.95,-1,'switch'),(1.546,.33,2.35,1,'socket'),(1.546,.33,4.5,1,'socket'),(1.546,1.18,5.7,1,'switch'),(1.546,.34,.62,1,'socket')]:
        plate(m,x,y,z,s,kind)
    # Skirting and architrave on the entrance wall, lever handle, spy hole, hooks.
    b((-1.0,.07,8.128),(1.1,.13,.028),0x684938,6)
    for x in (.43,1.405):b((x,1.13,8.09),(.05,2.28,.09),walnut,6)
    b((.918,2.265,8.09),(1.02,.05,.09),walnut,6)
    m.pipe([(.61,1.1,8.02),(.61,1.1,7.975),(.75,1.1,7.975)],.012,brass,2,10)
    m.ring((.918,1.55,8.044),(0,0,1),.018,.006,brass,2,20,8)
    for i in range(3):m.pipe([(.29,1.72,6.42+i*.3),(.355,1.72,6.42+i*.3),(.368,1.76,6.42+i*.3)],.008,brass,2,8)
    b((.33,1.11,6.76),(.012,.3,.02),brass,2)
    for dz in (-.53,.53):b((.327,1.22,6.76+dz),(.008,2.33,.012),0xd9d3c2,10,bevel=0)
    # Two pairs of slippers, a phone, tissue box, amenity tray and tea things.
    for x in (.46,.63):
        m.pad((x,.022,6.0),(.11,.032,.27),0xe8e3d6,10,n=24,levels=8)
        m.pad((x,.05,6.052),(.108,.05,.12),0xd8d0bd,10,n=24,levels=8)
    b((-1.2,.722,5.36),(.17,.035,.2),0xe4e0d4,10)
    m.pipe([(-1.25,.752,5.28),(-1.25,.772,5.31),(-1.25,.772,5.41),(-1.25,.752,5.44)],.019,0xd9d4c6,10,10)
    for i in range(3):
        for j in range(4):b((-1.2+i*.028,.745,5.31+j*.03),(.016,.008,.018),0x55514a,10,bevel=0)
    b((-1.16,.714,2.27),(.15,.075,.11),0x9a8a6e,6)
    m.sheet([[Vector((-1.19+i*.02,.752+.045*sin(i*pi/3)*k*.5+.006*sin(i*2.1+k),2.255+k*.015+.008*sin(i))) for i in range(4)] for k in range(3)],0xfbfaf6,10)
    b((1.155,.944,1.43),(.2,.012,.34),0x3d2c22,6)
    for k in range(4):b((1.07+k*.035,.962,1.56),(.022,.014,.075),[0x6e8a5a,0xb9925a,0x8c3f35,0x4d6072][k],10,bevel=0)
    # Reading lamps over the headboard, smoke detector and air-conditioning grille.
    for z in (2.44,5.39):
        b((-1.41,1.42,z),(.03,.13,.09),brass,2)
        m.pipe([(-1.4,1.42,z),(-1.3,1.45,z),(-1.25,1.52,z)],.009,dark,2,10)
        m.lathe((-1.22,1.45,z),[(.066,0),(.069,.012),(.05,.07),(.022,.1),(.001,.104)],brass,2,28)
        m.pole(-1.22,1.448,z,.05,.006,0xffe2a8,8,24)
    m.lathe((0,2.732,5.2),[(.001,0),(.052,.002),(.066,.022),(.07,.04)],0xf1efe8,10,28)
    b((0,2.757,6.35),(.9,.02,.34),0xe4e1d8,10)
    for i in range(9):b((0,2.744,6.22+i*.033),(.82,.008,.011),0x8d8a82,10,bevel=0)
    # Buttons on the remote and piping on the window seat.
    for j in range(6):b((1.376,.652,3.26+j*.022),(.03,.006,.012),0x8c9296,10,bevel=0)
    m.glob((1.376,.652,3.395),(.009,.005,.009),0xc0392b,8,12,8)
    for z in (.37,1.2):m.pipe([(-1.31,.557,z),(.582,.557,z)],.006,0x756c57,10,8)
    for x in (-1.314,-.364,.586):m.pipe([(x,.557,.37),(x,.557,1.2)],.006,0x756c57,10,8)
    for x in (-1.25,.52):
        for z in (.45,1.13):m.pole(x,0,z,.022,.04,dark,2,12)
def twin():
    # Twin A. Approx. 3.12 x 8.21m, two 110 x 206 cm main beds, 190 cm day bed.
    m=Model();b=m.box
    b((0,-.056,4.1),(3.23,.112,8.27),0xba946e,7)
    b((0,2.83,4.1),(3.22,.12,8.26),warmwhite,10)
    for s in (-1,1):
        b((s*1.61,1.36,4.1),(.11,2.77,8.26),0xe2daca if s<0 else 0x827866,10)
        b((s*1.54,.078,4.1),(.071,.14,8.24),0x684938,6)
        b((s*1.51,2.71,4.1),(.09,.13,8.24),oak,6)
        b((s*1.446,1.357,.012),(.23,2.73,.15),0x6c5e54,10)
        drape(m,s*1.155,s*1.53,.205,.043,.042,2.65,4.5,[0x786e61,0x6d6357],s)
        drape(m,s*1.1,s*1.385,.103,.022,.04,2.56,5.5,[0xd4ccbd,0xd4ccbd],s+2)
        b((s*1.232,1.381,.057),(.049,2.13,.083),0x352e26,2)
        b((s*1.374,.97,.214),(.278,.138,.076),0x62503b,6)
    b((0,2.206,.036),(2.48,.078,.108),0x292726,2)
    b((0,.636,.024),(2.49,.048,.107),0x38322a,2)
    b((0,1.36,8.19),(3.11,2.78,.1),0x79614b,6)
    b((.918,1.1,8.104),(.919,2.22,.113),0x553c31,6)
    b((.656,1.097,8.005),(.21,.06,.089),brass,2)
    b((-.62,1.36,6.942),(1.82,2.79,2.406),0xb09980,6)
    b((.292,1.22,6.76),(.062,2.37,1.094),0xf2eede,10)
    b((0,2.485,.035),(3.21,.59,.212),0x917254,6)
    b((0,.285,.028),(3.23,.57,.129),0x705944,6)
    b((0,.57,.056),(3.21,.07,.2),0xccaf8b,6)
    b((0,2.263,.228),(3.16,.049,.065),0xffebc4,8)
    # Full-width headboard, cove light and watercolor panel.
    b((-1.494,.68,3.074),(.121,1.31,5.31),0x986b4a,6)
    b((-1.409,1.024,3.074),(.056,.34,5.3),0x7e7564,10)
    b((-1.397,.833,3.074),(.084,.043,5.21),0xffd48a,8)
    b((-1.527,1.946,3.1),(.054,1.298,4.962),0xe2d4b8,11)
    for z in (3.25,4.56):
        x=-.367
        b((x,.178,z),(2.064,.31,1.11),0x77543a,6)
        m.loft([(.276,2,1.05,.09,x,z),(.336,2.06,1.10,.09,x,z),(.469,2.06,1.10,.10,x,z),(.536,2.02,1.065,.11,x,z)],0xe7e4de,10,4,True)
        quilt(m,x,z)
        for i in (0,1):
            cushion(m,(-1.265+i*.189,.772,z+i*.069),(.123,.267,.41-i*.086),0xfaf9f5 if i else 0xd9d8d5,(.014+.033*i,.02-i*.042,-.265-i*.064),.50,1.15)
        for side in [-1,1]:
            b((-.37,.224,z+side*.553),(2.06,.023,.009),0x49382b,6)
        b((-1.383,1.005,z-.421),(.033,.137,.259),0xa59a85,2)
        for j in range(3):b((-1.363,1.009,z-.507+j*.076),(.017,.084,.064),0xd9cdb5,2)
    # Travertine bedside ledge and the bedside controls.
    for z in [2.385,5.442]:
        b((-1.227,.482,z),(.376,.328,.439),0x78563b,6)
        b((-1.227,.659,z),(.40,.035,.465),0x533d2e,6)
        b((-1.242,.687,z),(.225,.037,.329),0x25272c,2)
        b((-1.159,.71,z),(.036,.01,.123),0x95b9b5,8)
    for z in [2.73,4.025,5.38]:b((-1.413,.602,z),(.003,.356,.003),dark,2)
    # Window seat, table and kettle cabinet.
    b((-.364,.21,.785),(1.90,.36,.89),0x73634b,10)
    m.pad((-.364,.472,.785),(1.9,.175,.84),0x948a71,10,profile=.14,n=64,levels=16)
    for i in range(2):m.pad((-.836+.944*i,.704,.434),(.95,.39,.19),0x525d35,10,profile=.16,n=40,levels=14)
    for i in range(2):cushion(m,(-.86+.426*i,.737,.699),(.212,.226,.072),[0xb75230,0xbba889][i],(.178,.068+.14*i,.12-.239*i),.37,.7)
    m.pole(-.316,.02,1.66,.209,.069,dark,2,20)
    m.pole(-.316,.074,1.66,.029,.48,metal,2,10)
    m.pole(-.316,.548,1.66,.29,.063,oak,6,28)
    b((1.285,.448,1.21),(.50,.876,1.31),0x69422e,6)
    b((1.28,.904,1.21),(.54,.064,1.354),0x4a362d,6)
    for i in (-1,1):b((1.014,.432,1.21+.32*i),(.022,.76,.61),0x555339,10)
    m.pole(1.202,.95,1.054,.106,.239,silver,2,16,.073)
    for i in range(2):cup(m,1.16,.95,1.38+i*.19,.052,.09)
    m.rod((1.18,.996,.941),(1.173,1.132,.869),.047,silver,2,9,.029)
    m.pipe([(1.2,1.129,1.103),(1.2,1.123,1.209),(1.2,.981,1.185),(1.2,.976,1.108)],.016,dark,2,8)
    m.pole(1.202,1.186,1.054,.083,.018,dark,2,14,.062)
    for i in range(2):
        m.pole(1.16,.968,1.38+i*.19,.04,.004,0x8a6a45,10,n=20)
    b((1.376,.634,3.322),(.067,.031,.185),dark,2)
    b((1.441,1.448,2.99),(.072,1.237,1.652),0x653f2b,6)
    b((1.461,1.476,2.98),(.124,.78,1.24),0x282729,10)
    b((1.393,1.477,2.98),(.021,.737,1.181),0x18212a,1)
    b((1.449,.563,3.089),(.189,.075,1.616),walnut,6)
    for i in (1,2,3):
        m.pole(.943,2.729,i*2,.093,.059,0xffe4ac,8,16)
        m.ring((.943,2.752,i*2),(0,1,0),.112,.014,silver,2,28,8)
    twin_fittings(m)
    return m
