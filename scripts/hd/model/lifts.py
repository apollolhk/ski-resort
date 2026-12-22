from lib import *
metal=0x7f8b92
white=0xe3e5e2
rubber=0x182834
pad=0xf26022
silver=0xb0babf
steel=0x495964
ice=0xf2f7ff
def gondola_details(m,w,d,blue):
    ys=[-4.10,-4.0,-3.34,-3.22,-2.55,-1.88]
    hx=lambda y:float(np.interp(y,ys,[w-.56,w-.27,w-.02,w+.045,w+.04,w-.17]))/2
    hz=lambda y:float(np.interp(y,ys,[d-.42,d-.27,d-.015,d+.03,d+.02,d-.18]))/2
    for s in (-1,1):
        # Door leaves on both long sides: rubber seals, handles, vent window.
        for z in (-.64,-.012,.012,.64):
            m.pipe([(s*(hx(y)+.004),y,z) for y in (-4.0,-3.34,-3.22,-2.55,-1.9)],.009,rubber,2,6)
        for y in (-3.93,-1.93):m.pipe([(s*(hx(y)+.006),y,-.64),(s*(hx(y)+.006),y,.64)],.009,rubber,2,6)
        for z in (-.09,.09):
            m.pipe([(s*(hx(-3.28)+.012),-3.36,z),(s*(hx(-3.12)+.034),-3.3,z),(s*(hx(-2.98)+.034),-3.02,z),(s*(hx(-2.9)+.012),-2.94,z)],.011,silver,2,6)
        for z in (-.34,.34):
            for y in (-2.12,-1.98):m.pipe([(s*(hx(y)+.008),y,z-.23),(s*(hx(y)+.008),y,z+.23)],.008,metal,2,6)
            for dz in (-.23,0,.23):m.pipe([(s*(hx(-2.12)+.008),-2.12,z+dz),(s*(hx(-1.98)+.008),-1.98,z+dz)],.008,metal,2,6)
        for z in (-.6,.6):m.box((s*(hx(-3.7)+.02),-3.7,z),(.03,.13,.055),steel,2)
        # End windows: centre mullion, vent frame and lamp.
        m.pipe([(0,y,s*(hz(y)+.004)) for y in (-3.2,-2.55,-1.9)],.009,rubber,2,6)
        for y in (-3.2,-2.2,-1.92):m.pipe([(-hx(y)+.22,y,s*(hz(y)+.004)),(hx(y)-.22,y,s*(hz(y)+.004))],.009,rubber,2,6)
        m.box((0,-3.57,s*(hz(-3.57)+.004)),(.42,.16,.014),0xf1f3f0,0)
        for x in (-.135,-.045,.045,.135):m.box((x,-3.57,s*(hz(-3.57)+.013)),(.055,.09,.006),0x1b2c3a,0,bevel=0)
        for x in (-w*.3,w*.3):m.glob((x,-3.84,s*(hz(-3.84)+.002)),(.07,.035,.018),0xd8e2e8,1,10,6)
        # Roof rail.
        m.pipe([(s*(w*.5-.4),-1.66,-d*.5+.42),(s*(w*.5-.4),-1.57,-d*.5+.46),(s*(w*.5-.4),-1.57,d*.5-.46),(s*(w*.5-.4),-1.66,d*.5-.42)],.02,silver,2,6)
    for i in range(7):m.box((0,-1.607,-.42+i*.14),(.6,.016,.05),steel,2)
    for y,grow in ((-3.985,-.25),(-3.355,.0)):
        pts=[]
        a=(w+grow)/2;b=(d+grow)/2;r=.24
        for i,(sx,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
            for j in range(7):
                f=(i+j/6)*pi/2;pts.append((sx*(a-r)+r*cos(f),y,sz*(b-r)+r*sin(f)))
        m.tube(pts+[pts[0],pts[1]],[.022]*(len(pts)+2),rubber,2,8,False)
def saloon_details(m,w,d,blue):
    for s in (-1,1):
        x=s*(w*.5-.31)
        for z in (-.6,-.2,.2,.6):
            m.pad((x,-3.463,z),(.45,.07,.37),0x2b4754,10)
            m.pad((s*(w*.5-.165),-3.24,z),(.075,.38,.37),0x21404f,10)
            for dz in (-.13,.13):m.rod((x-.19,-3.427,z+dz),(x+.19,-3.427,z+dz),.0028,0x7fa0ae,10,5)
        m.rod((s*(w*.5-.55),-3.5,-d*.5+.12),(s*(w*.5-.55),-3.5,d*.5-.12),.019,silver,2,8)
        for z in (-.55,.55):m.rod((s*(w*.5-.32),-3.97,z),(s*(w*.5-.32),-3.57,z),.035,silver,2,8)
        # Door seals, speaker, sign plate on the end walls.
        for x2 in (-.014,.014):m.box((x2,-3.62,s*(d*.5-.116)),(.009,.8,.012),rubber,2,bevel=0)
        m.box((s*.45,-3.55,s*(d*.5-.116)),(.34,.18,.012),0xe7e2cf,0)
        for k in range(3):m.box((s*.45,-3.51-k*.04,s*(d*.5-.125)),(.27,.012,.004),0x385063,0,bevel=0)
    for i in range(9):m.box((0,-3.962,-.56+i*.14),(w-1.0,.012,.035),0x53606a,2,bevel=0)
    m.box((0,-1.86,0),(.9,.028,.46),0xfff2cf,4)
    m.box((0,-1.852,0),(.96,.024,.52),silver,2)
    for i in range(6):m.box((.75,-1.855,-.2+i*.08),(.28,.02,.028),steel,2,bevel=0)
    m.ring((-.75,-1.86,0),(0,1,0),.11,.012,steel,2,24,6)
    for r in (.025,.052,.079):m.ring((-.75,-1.855,0),(0,1,0),r,.005,steel,2,20,5)
def carrier(kind,lite=False,interior=False):
    # Origin is the hanger grip at rope height. +Z looks up along the rope.
    m=Model(hd=not lite);box=m.box;rod=m.rod
    cabin=kind in ('A','B','DG')
    if not interior:
        rod((0,.01,-.19),(0,.01,.19),.065,steel,2,8)
        if not lite:
            for s in (-1,1):
                box((.08,-.04,.089*s),(.27,.09,.09),metal,2)
                rod((-.12,.05,.11*s),(.16,.05,.11*s),.034,white,2,8)
            box((0,.075,0),(.13,.1,.46),silver,2)
            rod((0,.02,0),(.28,.2,0),.03,steel,2)
            rod((.28,.2,-.19),(.28,.2,.19),.045,rubber,2,8)
    if cabin:
        blue=0x1062ad if kind=='A' else 0xe0e3df if kind=='B' else 0x197bb8
        w,d=(2.23,1.82) if kind=='B' else (2.65,2.0)
        if not interior:
            m.pipe([(0,-.02,0),(.38,-.32,0),(.46,-.83,0),(.38,-1.21,0),(.11,-1.52,0)],.072,metal,2,6)
            box((0,-1.54,0),(w*.46,.1,.7),rubber,2)
            m.loft([(-4.10,w-.56,d-.42,.18),(-4.0,w-.27,d-.27,.26),(-3.34,w-.02,d-.015,.24)],blue,0,2)
            m.loft([(-3.35,w,d,.24),(-3.22,w+.045,d+.03,.24)],rubber,0,2)
            m.loft([(-3.21,w+.034,d+.01,.24),(-2.55,w+.04,d+.02,.24),(-1.88,w-.17,d-.18,.25)],0x2d617d,1,2,True)
            m.loft([(-1.9,w-.135,d-.13,.25),(-1.76,w-.145,d-.15,.25),(-1.66,w-.39,d-.43,.27)],rubber,0,2)
            m.loft([(-1.69,w-.27,d-.33,.24),(-1.61,w-.48,d-.56,.29)],blue,2,2)
        else:
            box((0,-4.04,0),(w,.14,d),0x303841)
            box((0,-1.77,0),(w,.15,d),0xb5c3ca)
            for s in (-1,1):
                box((0,-3.62,s*(d*.5-.065)),(w,.84,.09),0x546574)
                box(((w*.5-.066)*s,-3.64,0),(.105,.78,d),0x697985)
                box((s*(w*.5-.31),-3.57,0),(.46,.14,d-.16),0x1a2d39)
                box((s*(w*.5-.13),-3.26,0),(.115,.66,d-.18),0x183043)
                for z in [-.6,-.2,.2,.6]:box((s*(w*.5-.3),-3.487,z),(.45,.034,.36),0x29414d)
                # Window seals, aluminium mullions and the handrail under the panoramic window.
                for yy in (-3.214,-1.868):
                    box((0,yy,s*(d*.5-.064)),(w-.25,.089,.094),rubber,2)
                    box((s*(w*.5-.057),yy,0),(.089,.089,d-.124),rubber,2)
                box((0,-3.125,s*(d/2-.119)),(w-.33,.073,.093),blue,2)
                for xx in [-.46,.46]:
                    box((xx,-3.149,s*(d*.5-.112)),(.09,.26,.066),silver,2)
                    for yy in [-3.06,-3.229]:
                        rod((xx,yy,s*(d*.5-.138)),(xx,yy,s*(d*.5-.167)),.013,rubber,2,8)
                for x in (-1,1):
                    rod((x*(w*.5-.16),-3.25,s*(d*.5-.14)),(x*(w*.5-.16),-1.78,s*(d*.5-.14)),.039,0x444c52,2)
                box((s*(w*.5-.19),-3.03,0),(.051,.033,d-.24),silver,2)
                rod((-w*.5+.1,-3.0,s*(d*.5-.21)),(w*.5-.1,-3.0,s*(d*.5-.21)),.035,steel,2)
        if not lite and not interior:gondola_details(m,w,d,blue)
        if not lite and not interior:
            # Grip jaws, spring pack and hanger flange.
            for s in (-1,1):
                m.pad((s*.055,.06,0),(.07,.12,.3),steel,2,n=16,levels=8)
                for z in (-.14,0,.14):m.glob((s*.095,.095,z),(.016,.016,.016),silver,2,8,6)
                rod((s*.05,.13,-.17),(s*.05,.13,.17),.019,silver,2,8)
                m.ring((s*.05,.13,.0),(0,0,1),.024,.006,steel,2,12,6)
            if not interior:
                box((0,-1.475,0),(.34,.035,.34),silver,2)
                for s in (-1,1):
                    for t in (-1,1):m.glob((s*.13,-1.452,t*.13),(.018,.012,.018),steel,2,8,6)
        if interior and not lite:saloon_details(m,w,d,blue)
        for s in [-1,1]:
            for t in [-1,1]:
                if not lite:
                    k=.24*(1-.7071)
                    m.pipe([(s*(a/2-k),y,t*(b/2-k)) for y,a,b in ((-3.95,w-.24,d-.25),(-3.34,w-.02,d-.015),(-3.22,w+.045,d+.03),(-2.55,w+.04,d+.02),(-1.88,w-.17,d-.18))],.043,rubber,2)
                else:rod((s*(w/2-.05),-3.32,t*(d/2-.09)),(s*(w/2-.11),-1.82,t*(d/2-.15)),.066,rubber,0,4)
                if not lite:m.pipe([(s*(w*.5-.2),-3.22,t*(d*.5+.014)),(s*(w*.5-.21),-2.55,t*(d*.5+.02)),(s*(w*.5-.27),-1.88,t*(d*.5-.08))],.026,rubber,0,6)
            if not lite:
                box((s*(w*.5+.021),-2.87,0),(.046,2.24,.051),rubber,2)
                box((s*(w*.5+.026),-3.16,0),(.047,.06,1.24),silver,2)
                box((0,-3.63,s*(d*.5-.043)),(w-.52,.049,.034),silver,2)
        if not lite and not interior:
            box((0,-4.08,0),(w-.75,.14,d-.46),rubber)
            box((w*.5+.098,-3.62,0),(.2,.25,1.35),steel,2)
            for j in range(4):
                box((w*.5+.147,-3.45,-.49+j*.32),(.18,.22,.255),silver,2)
            for j in range(2):
                box((w*.5+.15,-2.78,-.49+j*.14),(.05,1.57,.09),[0xed6527,0xcdd4df][j],0,(.08,0,0))
    else:
        w={'pair':1.23,'quad':2.31,'hood':2.34}[kind]
        m.pipe([(0,0,0),(.18,-.24,0),(.19,-.91,0),(0,-1.18,0)],.041,metal,2,6)
        rod((-w*.5,-1.18,0),(w*.5,-1.18,0),.045,metal,2,6)
        for s in [-1,1]:
            x=s*w*.5
            if not lite:m.pipe([(x,-1.18,0),(x,-1.48,-.28),(x,-2.75,-.37),(x,-2.96,-.21),(x,-2.96,.24)],.04,silver,2,6)
            else:rod((x,-1.18,0),(x,-2.96,-.27),.046,silver,2,4)
            rod((x,-2.25,-.33),(x,-2.43,.49),.033,metal,2,5)
        if not lite:
            for i in range(2 if kind=='pair' else 4):
                x=(i+.5)*w/(2 if kind=='pair' else 4)-w*.5
                m.pad((x,-2.9,.01),(.562,.115,.5),0x334755)
                m.pad((x,-2.55,-.243),(.562,.47,.09),0x243d53,0,(-.09,0,0))
                m.pad((x,-2.89,.261),(.54,.05,.04),0xef6430,n=16,levels=8)
                for dz in (-.17,.17):
                    rod((x-.24,-2.843,.01+dz),(x+.24,-2.843,.01+dz),.0028,0x6f8292,0,5)
                for dx in (-.225,.225):
                    rod((x+dx,-2.843,-.18),(x+dx,-2.843,.2),.0028,0x6f8292,0,5)
                    m.pipe([(x+dx,-2.74,-.182),(x+dx,-2.52,-.203),(x+dx,-2.37,-.216)],.0028,0x6f8292,0,5)
                box((x,-2.39,-.215),(.17,.052,.012),0xd9dde0,0,(-.09,0,0))
                box((x,-3.2+.024,.55),(.3,.012,.07),steel,2,bevel=.003)
                for dx in (-.1,-.033,.033,.1):box((x+dx,-3.166,.55),(.016,.01,.062),silver,2,bevel=0)
                rod((x,-2.44,.51),(x,-3.18,.55),.012,metal,2,4)
                rod((x-.17,-3.18,.55),(x+.17,-3.18,.55),.019,steel,2,4)
        else:
            box((0,-2.91,.01),(w,.13,.51),0x374555)
            box((0,-2.61,-.23),(w,.47,.085),0x344357)
        rod((-w/2,-2.43,.49),(w/2,-2.43,.49),.032,steel,2,6)
        rod((-w/2,-2.24,-.343),(w/2,-2.24,-.343),.03,metal,2,6)
        if not lite:
            for s in (-1,1):
                rod((s*.06,-2.429,.49),(s*(w*.45),-2.429,.49),.046,rubber,2,12)
                for t in (.13,.39):
                    rod((s*(w*t),-2.429,.49),(s*(w*t+.018),-2.429,.49),.047,silver,2,12)
                m.pipe([(s*(w/2-.041),-2.431,.49),(s*(w/2-.068),-2.453,.53),(s*(w/2-.068),-2.652,.53)],.02,metal,2,9)
        if not lite:
            # Detachable grip jaws, spring pack, bolts and seat-pan frame.
            for s in (-1,1):
                rod((s*.035,.07,-.12),(s*.035,.07,.12),.022,steel,2,8)
                for z in (-.14,.14):
                    m.ring((s*.035,.07,z),(0,0,1),.03,.008,silver,2,12,6)
                    rod((s*.12,-.01,z),(s*.12,.13,z),.012,steel,2,6)
                rod((s*w*.5,-1.18,-.02),(s*w*.5,-1.18,.02),.062,steel,2,12)
                m.glob((s*w*.5,-2.25,-.352),(.052,.052,.03),steel,2)
            m.ring((0,-1.18,0),(1,0,0),.055,.016,silver,2,16,8)
            for s in (-1,0,1):
                rod((s*(w*.5-.03),-2.96,-.205),(s*(w*.5-.03),-2.96,.245),.021,metal,2,8)
        if kind=='hood' and not interior:
            for x in (() if lite else (-w*.5-.012,-w*.17,w*.17,w*.5+.012)):
                m.pipe([(x,-2.27,.33),(x,-1.88,.664),(x,-1.38,.435),(x,-1.29,.27),(x,-1.29,-.21),(x,-1.38,-.39),(x,-1.88,-.7),(x,-2.27,-.66)],.016,metal,2,6)
            if not lite:rod((-w*.4,-2.19,.53),(w*.4,-2.19,.53),.022,steel,2,8)
            m.loft([(-2.29,w+.07,1.01,.095,0,-.17),(-1.88,w+.08,1.38,.12,0,-.02),(-1.37,w-.11,.84,.16,0,.02),(-1.28,w-.36,.49,.13,0,.04)],0x45647a,1,1)
    return m
def wheels(cab,lite=False):
    m=Model(hd=not lite);box=m.box;rod=m.rod
    w=2.58 if cab else 1.96
    # Rope saddles, gantry, hanger sheaves and maintenance catwalk.
    box((0,.45,0),(2*w+.95,.345,.45),steel,2)
    box((0,.67,0),(2*w+.98,.11,.52),ice,5)
    for s in [-1,1]:
        x=w*s
        m.beam((0,.5,0),(s*w*.71,1.73,0),.105,.125,metal,2)
        m.beam((s*w,.48,0),(s*w*.71,1.73,0),.082,.106,metal,2)
        box((x,.06,0),(.135,.26,3.5),metal,2)
        if lite:box((x,-.15,0),(.16,.23,3.83),rubber);continue
        box((x-s*.48,.42,0),(.63,.09,4.29),silver,2)
        for i in range(8):
            z=-1.82+i*.52;m.hd=False
            rod((x-.125,-.229,z),(x+.125,-.229,z),.219,rubber,0,16)
            rod((x-.144,-.229,z),(x+.145,-.229,z),.163,silver,2,14)
            rod((x-.173,-.229,z),(x+.176,-.229,z),.062,steel,2,8)
            m.hd=True
        for j in range(4):
            z=-2.08+j*1.38
            rod((x-s*.75,.43,z),(x-s*.75,1.22,z),.02,steel,2,5)
            box((x-.11*s,-.23,z*.73),(.12,.135,.92),metal,2)
        rod((x-s*.75,1.22,-2.08),(x-s*.75,1.22,2.08),.022,steel,2,5)
    rod((-w,1.78,0),(w,1.78,0),.065,silver,2)
    if not lite:
        for s in [-1,1]:
            x=w*s
            for i in range(8):
                z=-1.82+i*.52
                for t in (-1,1):
                    m.ring((x+t*.128,-.229,z),(1,0,0),.195,.015,steel,2,14,4)
                    for k in (range(3) if t==s else ()):
                        an=k*tau/3+i
                        m.glob((x+t*.175,-.229+.1*sin(an),z+.1*cos(an)),(.014,.018,.018),silver,2,6,3,exact=True)
            for i in range(4):
                z=-1.56+i*1.04
                for t in (-1,1):
                    m.beam((x+t*.155,-.229,z-.26),(x+t*.155,.0,z),.028,.05,metal,2)
                    m.beam((x+t*.155,-.229,z+.26),(x+t*.155,.0,z),.028,.05,metal,2)
                rod((x-.2,0,z),(x+.2,0,z),.038,silver,2,8)
            for t in (-1,1):
                rod((x,.19,t*1.78),(x,-.02,t*2.08),.022,0xf2af1f,0,8)
                rod((x-.16,-.02,t*2.08),(x+.16,-.02,t*2.08),.018,0xf2af1f,0,8)
            for i in range(14):box((x-s*.48,.473,-2.08+i*.31),(.6,.018,.032),metal,2,bevel=0)
            rod((x-s*.75,.82,-2.08),(x-s*.75,.82,2.08),.013,steel,2,6)
            box((x-s*.78,.51,0),(.025,.09,4.29),steel,2)
            m.ring((x*.71,1.79,0),(0,0,1),.06,.014,steel,2,16,6)
            box((s*w*.71,1.72,0),(.24,.12,.2),metal,2)
        for i in range(9):
            x=-w*.8+i*w*.2
            for z in (-.17,.17):m.glob((x,.73,z),(.03,.016,.03),steel,2,6,4,exact=True)
    return m
def tower(stemOnly=False):
    m=Model(hd=not stemOnly)
    m.pole(0,-1,0,.43,1.02,metal,2,12,.291)
    if not stemOnly:
        for s in [-1,1]:m.rod((s*.17,-.99,.474),(s*.17,0,.369),.024,steel,2,5)
        for i in range(32):
            x=i/32
            m.rod((-.184,-.983+x,.47-x*.10),(.184,-.983+x,.47-x*.10),.021,steel,2,4)
        for i in range(3):m.pole(0,-.93+i*.33,0,.47-.05*i,.011,steel,2,12)
    if not stemOnly:
        for i in range(12):
            a=i*tau/12
            m.rod((.385*cos(a),-1,.385*sin(a)),(.385*cos(a),-.985,.385*sin(a)),.022,silver,2,8)
        m.pole(0,-.999,0,.44,.008,silver,2,24)
        m.pole(0,-.02,0,.36,.03,silver,2,24)
        for k in range(14):
            y=-.72+k*.052
            t=(y+1)/1.02;zr=.474-.105*t
            pts=[(.22*cos(u),y,zr-.02+.1*sin(u)) for u in [pi*j/8 for j in range(9)]]
            if k%2==0:
                for p0,p1 in zip(pts,pts[1:]):m.rod(p0,p1,.0075,0xf2af1f,0,5,caps=False)
        for u in (pi*.18,pi*.5,pi*.82):
            m.rod((.22*cos(u),-.72,.45-.02+.1*sin(u)),(.22*cos(u),-.04,.375-.02+.1*sin(u)),.0075,0xf2af1f,0,5)
        m.box((0,-.77,-.405),(.26,.055,.02),0xf4f4ee,0,bevel=0)
        m.box((0,-.77,-.418),(.19,.026,.006),0x223040,0,bevel=0)
    return m
def station(cab):
    m=Model();b=m.box
    w=9 if cab else 7.3;d=17 if cab else 10;h=5.1 if cab else 3.78
    # Open bore for passengers. Decorative side equipment outside the swept car envelope.
    if not cab:
        m.loft([(-.28,w-.65,d-.58,2.6),(.15,w,d,2.9),(1.16,w,d,2.9),(1.34,w-.3,d-.35,2.92)],0x28516c,2,6)
        m.loft([(.62,w+.025,d+.025,2.9),(.76,w+.025,d+.025,2.9)],0xfab135,0,6)
        m.loft([(1.28,w+.04,d+.04,2.92),(1.51,w-.17,d-.17,2.9),(1.71,w-1.11,d-1.11,2.83)],ice,5,6,True)
        m.pole(0,-.48,0,1.93,.29,steel,2,24)
        b((0,-.81,0),(.42,.16,4.75),metal,2)
    else:
        b((0,.49,0),(w+1.29,1.48,d+1.6),0xbabdc0,2)
        b((0,.27,0),(w+1.34,.46,d+1.69),0x225783,2)
        b((0,1.36,0),(w+1.8,.47,d+2.1),ice,5)
        for s in (-1,1):
            b((s*(w*.5+.45),-h*.47,0),(1.08,h,d-.7),white)
            b((s*(w*.5+.45),-h*.44,0),(1.13,h*.33,d-.85),0x365262,1)
            b((s*(w*.5+.46),-h*.76,0),(1.18,.3,d-.6),0x487c9f)
            for z in np.linspace(-d*.46,d*.46,12):
                b((s*(w*.5+.45),-h*.47,z),(1.19,h,.07),silver,2)
            b((s*2.58,-.37,0),(.24,.26,d+1),rubber)
        b((0,-h+.14,0),(w+1.2,.38,d-1),0x56616a)
        for s in (-1,1):b((s*3.89,-h+.361,0),(.12,.03,d-.75),0xfcee54)
    for s in (-1,1):
        for z in (-d*.275,d*.275):
            x=s*(w*.5-.17)
            m.pole(x,-h-2,z,.22,h+2.2,metal,2)
            m.pole(x,-h-.3,z,.36,2.2,pad,0)
            b((x,-h+1.47,z),(.59,.153,.59),0xffbf52)
        for t in range(6):
            b((s*(w*.5-.49),-.304,-d*.36+d*.14*t),(.22,.08,.81),0xfff2bb,4)
    # Operator's hut beside the terminal
    x=-w*.5-2.7
    b((x,1.42-h,-.6),(3.22,3.69,4.54),0x929c9f)
    b((x,2.02-h,-.6),(3.26,1.22,4.62),0x375162,1)
    b((x,3.31-h,-.6),(3.91,.32,5.3),0x314957,2)
    b((x,3.63-h,-.6),(4,.47,5.35),ice,5)
    for y in range(5):b((x,.15+y*.205-h,-.6),(3.26,.037,4.62),steel,2)
    for t in (-1,1):
        for j in (-1,0,1):b((x+t*1.63,2-h,-.6+j*2.24),(.11,1.26,.109),silver,2)
    station_details(m,cab,w,d,h)
    return m
def station_details(m,cab,w,d,h):
    b=m.box;rod=m.rod
    for s in (-1,1):
        for z in (-d*.275,d*.275):
            x=s*(w*.5-.17)
            b((x,-h-1.93,z),(.72,.09,.72),steel,2)
            for t in (-1,1):
                for u in (-1,1):m.glob((x+t*.28,-h-1.87,z+u*.28),(.035,.035,.035),silver,2,8,6)
            m.ring((x,-h+1.9,z),(0,1,0),.36,.025,0xfab135,0,32,8)
            m.ring((x,-.02,z),(0,1,0),.23,.04,steel,2,32,8)
    # Return bull wheel above the hangers, spokes and drive motor.
    R=w*.5-1.7
    m.ring((0,.43,0),(0,1,0),R,.07,0xfab135,0,56,8)
    m.ring((0,.43,0),(0,1,0),R-.12,.035,rubber,0,56,8)
    for k in range(10):
        a=k*tau/10;m.beam((0,.43,0),(R*cos(a),.43,R*sin(a)),.09,.07,steel,2)
    m.pole(0,-.2,0,.28,.85,steel,2,24)
    # Ladder up one column with a small service platform.
    x=w*.5-.17;z=d*.275+.5
    for t in (-1,1):rod((x+t*.21,-h-1.5,z),(x+t*.21,-.45,z),.025,silver,2,8)
    for i in range(int((h+1)/.3)):rod((x-.21,-h-1.35+i*.3,z),(x+.21,-h-1.35+i*.3,z),.016,silver,2,6)
    for y in (-h+.1,-1.4):
        for t in (-1,1):rod((x+t*.21,y,z),(x+t*.1,y,z-.35),.018,steel,2,6)
    if not cab:
        def around(off,n=44):
            a=w/2+off;c=d/2+off;r=2.9+off;pts=[]
            for i,(sx,sz) in enumerate(((1,1),(-1,1),(-1,-1),(1,-1))):
                for j in range(n//4):
                    f=(i+j/(n//4-1))*pi/2;pts.append((sx*(a-r)+r*cos(f),sz*(c-r)+r*sin(f)))
            return pts
        for x,z in around(.006):rod((x,.16,z),(x,1.15,z),.011,0x1b3b50,2,6)
        for y in (.17,1.15):
            pts=[(x,y,z) for x,z in around(.01,60)]
            m.tube(pts+pts[:2],[.022]*(len(pts)+2),silver,2,8,False)
        for s in (-1,1):
            for k in range(6):b((s*(w*.5+.012),.27+k*.052,-.9),(.025,.022,.9),0x14252f,2,bevel=0)
            for k in range(6):b((s*(w*.5+.012),.27+k*.052,.9),(.025,.022,.9),0x14252f,2,bevel=0)
    else:
        for s in (-1,1):
            for y in (-h*.60,-h*.27,-h*.44):b((s*(w*.5+1.035),y,0),(.045,.065,d-.8),silver,2)
            for k in range(9):b((s*(w*.5+.45),-h*.9+k*.085,s*0+(d*.5-.33)),(.82,.035,.045),steel,2)
            b((s*(w*.5+.45),-h*.55,-(d*.5-.34)),(.72,2.2,.035),0x6a7880,2)
            m.glob((s*(w*.5+.2),-h*.56,-(d*.5-.3)),(.035,.035,.03),silver,2)
        for i in range(-3,4):
            for s in (-1,1):b((i*1.45,.5,s*(d*.5+.808)),(.035,1.44,.02),0x8d9296,2)
        for x in (-2.8,0,2.8):
            b((x,1.64,-4),(1.1,.09,1.5),0x9aa4aa,2);b((x,1.7,-4),(1.2,.06,1.6),ice,5)
        for s in (-1,1):
            for k in range(14):m.pad((s*(w*.5+.55),1.58,-d*.5+.2+k*(d/13.5)),(.65,.13,1.0),ice,5,n=16,levels=8)
    # Operator's hut: door, window frames, steps, roof unit, heater flue and shovel.
    x=-w*.5-2.7
    b((x+.55,.62-h,1.685),(.88,2.05,.05),0x405666,2)
    b((x+.55,1.2-h,1.718),(.55,.6,.025),0x86a9bd,1)
    rod((x+.22,.66-h,1.73),(x+.22,.66-h,1.79),.022,silver,2,8)
    for k in range(3):b((x+.55,-.52-h+k*.14,2.02-k*.14),(1.1,.09,.32),steel,2)
    for t in (-1,1):
        for y in (1.39,2.66):b((x+t*1.64,y-h,-.6),(.05,.075,4.68),silver,2)
        for y in (1.39,2.66):b((x,y-h,-.6+t*2.33),(3.3,.075,.05),silver,2)
    for i in (-1,0,1):b((x+i*.95,2.02-h,-2.925),(.07,1.25,.07),silver,2)
    b((x-.8,4.02-h,-1.3),(1.0,.36,1.2),0x8d989e,2)
    m.ring((x-.8,4.21-h,-1.3),(0,1,0),.31,.025,steel,2,28,8)
    for k in range(4):
        a=k*pi/4;rod((x-.8-.3*cos(a),4.21-h,-1.3-.3*sin(a)),(x-.8+.3*cos(a),4.21-h,-1.3+.3*sin(a)),.012,steel,2,6)
    rod((x+.9,3.8-h,.8),(x+.9,4.55-h,.8),.07,silver,2,12)
    m.pole(x+.9,4.53-h,.8,.14,.04,steel,2,20,.08)
    rod((x-1.67,.0-h,1.4),(x-1.83,1.45-h,1.5),.022,oak_,6,8)
    b((x-1.64,-.13-h,1.38),(.06,.34,.28),0xd8572a,2,(0,0,-.1))
oak_=0xcba076
def flood():
    m=Model()
    m.pole(0,-1,0,.225,14.7,0x50655e,2,10,.13)
    m.pole(0,-.4,0,.385,2.6,0xf25f26)
    for j in range(2):
        m.box((0,12.7+j*.82,0),(3.4,.19,.16),0x587275,2)
        for i in range(4):
            x=i*.82-1.23;y=12.7+j*.82
            m.rod((x,y,.06),(x,y-.24,.55),.22,steel,2,10,.361)
            m.rod((x,y-.24,.562),(x,y-.257,.584),.31,0xfff7e6,4,10)
    for j in range(2):
        y=12.7+j*.82
        for i in range(4):
            x=i*.82-1.23
            d=Vector((0,-.24,.49)).normalized()
            m.ring((x,y-.25,.572),d,.318,.022,silver,2,22,5)
            for t in (-1,1):
                m.beam((x+t*.25,y,.03),(x+t*.31,y-.12,.3),.035,.05,steel,2)
            m.pad((x,y+.13,.45),(.66,.05,.3),steel,2,(.42,0,0),n=14,levels=6)
            for k in (-1,0,1):m.rod((x-.2,y-.264+k*.1,.59+k*.05),(x+.2,y-.264+k*.1,.59+k*.05),.007,steel,2,6)
    m.box((0,13.1,-.03),(.09,1.15,.09),0x587275,2)
    for t in (-1,1):m.beam((0,11.9,0),(t*1.55,12.66,0),.045,.045,0x587275,2)
    for i in range(30):
        y=2.45+i*.34;r=.225-(y+1)/14.7*.095
        m.rod((-.17,y,-r-.09),(.17,y,-r-.09),.011,silver,2,8)
        if i%3==0:
            for t in (-1,1):m.rod((t*.17,y,-r-.09),(t*.04,y,-r+.02),.012,steel,2,6)
    for t in (-1,1):m.rod((t*.17,2.45,-.3),(t*.17,12.3,-.23),.017,silver,2,8)
    m.pole(0,-.99,0,.34,.07,steel,2,32)
    for i in range(8):
        a=i*tau/8;m.glob((.29*cos(a),-.91,.29*sin(a)),(.032,.03,.032),silver,2,6,4,exact=True)
    m.box((0,1.3,-.29),(.34,.5,.16),0x9aa6aa,2);m.box((0,1.3,-.366),(.27,.42,.012),0x7c898f,2)
    m.ring((0,2.2,0),(0,1,0),.385,.018,0xffd53a,0,32,8)
    for y in (12.6,13.42):m.pipe([(-1.65,y-.09,-.09),(0,y-.09,-.11),(1.65,y-.09,-.09)],.017,rubber,0,6)
    return m
def cannon():
    m=Model();m.box((0,.42,0),(1.94,.22,1.52),steel,2)
    for x in (-.78,.78):
        for z in (-.54,.54):
            m.rod((x-.14,.34,z),(x+.15,.34,z),.32,rubber,n=12)
        m.rod((x,.48,0),(x,1.88,0),.08,metal,2)
    m.rod((0,1.48,-.87),(0,2.21,.84),.64,0xf2af1f,n=20,top=.82)
    m.rod((0,2.21,.84),(0,2.26,.95),.84,steel,2,20)
    m.rod((0,2.26,.95),(0,2.27,.98),.677,rubber,0,20)
    for i in range(12):
        a=i*tau/12;m.rod((0,2.3,1),(.65*cos(a),2.3+.58*sin(a),1-.25*sin(a)),.023,silver,2,4)
    axis=Vector((0,.73,1.71)).normalized()
    at=lambda t:Vector((0,1.48,-.87))+Vector((0,.73,1.71))*t
    # Intake guard, fan, nozzle crown, control cabinet, drawbar and tread.
    for r in (.14,.3,.46,.6):m.ring(at(-.035),axis,r,.012,steel,2,32,4)
    u=Vector((1,0,0));v=axis.cross(u)
    for i in range(8):
        a=i*tau/8;e=u*cos(a)+v*sin(a)
        m.rod(at(-.035),at(-.035)+e*.63,.01,steel,2,6)
    for i in range(9):
        a=i*tau/9;e=u*cos(a)+v*sin(a);f=axis.cross(e)
        m.add([tuple(at(.0)+e*.1-axis*.01),tuple(at(.0)+e*.58+f*.02-axis*.012),tuple(at(.0)+e*.55+f*.2-axis*.008),tuple(at(.0)+e*.1+f*.08-axis*.008)],[(0,1,2,3)],0x55636d,2)
    m.pipe([tuple(at(-.012)),tuple(at(-.09))],.13,silver,2,12)
    for t in (.05,.5,.92):m.ring(at(t),axis,.645+(.82-.645)*t+.008,.018,0xc98a12,0,40,4)
    for i in range(24):
        a=i*tau/24;e=u*cos(a)+v*sin(a)
        m.rod(at(1.04)+e*.76,at(1.085)+e*.76,.011,0xcfa35a,2,8)
    m.box((.73,1.02,-.3),(.3,.55,.46),0x5d6a72,2);m.box((.888,1.08,-.3),(.012,.2,.28),0x1d2f3c,1)
    for k,col in enumerate((0x50d070,0xf0a020,0xe04030)):m.glob((.894,.86,-.4+k*.1),(.015,.022,.022),col,8,8,6)
    m.pipe([(.8,.74,-.45),(.72,.55,-.8),(.3,.5,-1.05),(-.3,.42,-1.04),(-.72,.55,-.7)],.035,rubber,0,8)
    for x in (-.45,.45):m.pipe([(x,.45,-.72),(x*.7,.45,-1.04),(x*.45,.45,-1.08)],.03,steel,2,8)
    m.pipe([(-.2,.45,-1.08),(.2,.45,-1.08)],.03,steel,2,8)
    for x in (-.93,.93):
        for z in (-.54,.54):
            m.ring((x,.34,z),(1,0,0),.17,.022,silver,2,16,4)
            for k in range(5):
                a=k*tau/5;m.glob((x,.34+.085*sin(a),z+.085*cos(a)),(.022,.022,.022),silver,2,6,4,exact=True)
    for x in (-.78,.78):m.ring((x,1.48,0),(1,0,0),.13,.035,steel,2,24,8)
    return m
