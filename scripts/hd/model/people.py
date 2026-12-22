"""Skiers on the slopes, chair riders and the hotel concierge. Local y is vertical, facing +z."""
from lib import *
def limb(m,a,b,c,r0,r1,r2,col,tag=0,n=14):
    """One continuous sleeve or trouser leg through a rounded joint."""
    a,b,c=Vector(a),Vector(b),Vector(c)
    s=b+(a-b)*.2;e=b+(c-b)*.2
    pts=[a,a.lerp(s,.5),s]+[s.lerp(b,t).lerp(b.lerp(e,t),t) for t in (.25,.5,.75)]+[e,e.lerp(c,.5),c]
    radii=[r0,(r0+r1)*.52,r1*1.04,r1*1.06,r1*1.08,r1*1.06,r1*1.02,(r1+r2)*.53,r2]
    m.tube(pts,radii,col,tag,n)
def shell(m,centre,radii,a0,a1,low,high,col,tag=0,na=24,ne=8):
    """Patch of an ellipsoid between two elevation curves, azimuth 0 facing +z."""
    x,y,z=centre;rx,ry,rz=radii;rows=[]
    for j in range(ne+1):
        row=[]
        for i in range(na+1):
            a=a0+(a1-a0)*i/na;e=low(a)+(high(a)-low(a))*j/ne
            row.append(Vector((x+rx*cos(e)*sin(a),y+ry*sin(e),z+rz*cos(e)*cos(a))))
        rows.append(row)
    m.sheet(rows,col,tag)
def ski(m,x,y,z0,z1,slope,col,base=0x1b3039):
    """Sidecut ski with an upturned shovel. y is the centre height at z=0."""
    rows=[]
    zs=[z0,z0+.025,z0+.08]+[z0+.08+(z1-.2-z0-.08)*i/8 for i in range(1,9)]+[z1-.14,z1-.09,z1-.045,z1-.015,z1]
    for z in zs:
        t=max(0,(z-(z1-.2))/.2)
        h=y+z*slope+.056*t*t
        w=.047-.006*cos((z-(z0+z1)*.5)/(z1-z0)*pi)+.0015
        if z==z0 or z==z1:w*=.45
        elif z==z0+.025 or z==z1-.015:w*=.78
        th=.014 if t<.3 else .009
        rows.append([Vector((x+dx*w,h+dy*th,z)) for dx,dy in ((-1,-1),(1,-1),(1,.4),(.72,1),(-.72,1),(-1,.4),(-1,-1))])
    n=6
    for k,c in enumerate((base,col,col,col,col,col)):
        m.sheet([[r[k],r[k+1]] for r in rows],c,0)
    m.add([tuple(v) for v in rows[0][:6]],[(5,4,3,2,1,0)],base)
    m.add([tuple(v) for v in rows[-1][:6]],[(0,1,2,3,4,5)],col)
def boot(m,x,v,z,s):
    shell=0x202830;cuff=0x506272
    m.loft([(v-.113,.112,.262,.052,x,z+.04),(v-.101,.133,.286,.062,x,z+.04),(v-.055,.133,.278,.064,x,z+.038),(v-.016,.126,.232,.06,x,z+.022),(v+.008,.12,.17,.056,x,z-.004)],shell,0,3,True,True)
    m.loft([(v-.02,.146,.152,.07,x,z),(v+.02,.156,.158,.072,x,z+.002),(v+.047,.15,.152,.07,x,z+.002)],cuff,0,4,True,True)
    for yy,zz in ((.031,.083),(-.004,.084),(-.052,.166)):
        m.box((x,v+yy,z+zz),(.078,.013,.012),0xb8c2c8,2,bevel=.003)
        m.box((x+s*.043,v+yy,z+zz-.004),(.018,.022,.016),0x9aa6ad,2,bevel=0)
def visitor(id,seated=False):
    m=Model(hd=True,bevel=False)
    jacket=[0xea5531,0x2471b2,0xd99f23,0x186b6b,0x833c59,0xc8d4d6][id]
    pants=[0x333a45,0x292d31,0x46586f,0x6f543d][id%4]
    hel=0x27313a if id%2 else 0xe6e2d5
    trim=tint(jacket,.62);skin=0xc99374;dark=0x1a2832
    if seated:y=-2.82;lean=.035
    else:y=.84;lean=.19
    for s in (-1,1):
        hip=(s*.12,y+.022,0);knee=(s*.162,y+.015 if seated else .462,.346 if seated else .187);ankle=(s*.163,y-.382 if seated else .159,.421 if seated else .012)
        limb(m,hip,knee,ankle,.116,.092,.083,pants)
        x,v,z=ankle
        m.ring((x,v+.048,z),(Vector(knee)-Vector(ankle)),.078,.012,tint(pants,.75),0,16,6)
        boot(m,x,v,z,s)
        if not seated:
            ski(m,x,.054,-.79,.868,0,jacket)
            bind=.054
        else:
            sl=.1511;ski(m,x,v-.139-z*sl,z-.72,z+.715,sl,0x324751)
            bind=v-.139
        for dz,ln in ((.19,.085),(-.118,.11)):
            m.box((x,bind+.026+(dz*.15 if seated else 0),z+dz),(.075,.032,ln),0x2b3238,2,bevel=.008)
            m.box((x,bind+.047+(dz*.15 if seated else 0),z+dz+(.02 if dz>0 else -.035)),(.05,.018,.036),jacket,0,bevel=.004)
        arm=(s*.198,y+.50,lean);elbow=(s*.28,y+.27,lean+.04);hand=(s*.32,y+.125,lean+.267)
        m.glob(Vector(arm)+Vector((-s*.012,-.022,0)),(.084,.078,.086),jacket,n=14,m=9,exact=True)
        limb(m,arm,elbow,hand,.074,.068,.052,jacket)
        fore=(Vector(hand)-Vector(elbow)).normalized()
        wrist=Vector(hand)-fore*.052
        m.tube([wrist-fore*.028,wrist+fore*.018],[.062,.058],trim,0,14)
        rot=fore.to_track_quat('Z','Y').to_matrix()
        m.glob(hand,(.052,.062,.074),dark,n=14,m=9,rot=rot,exact=True)
        m.tube([Vector(hand)+Vector((-s*.028,.02,-.012)),Vector(hand)+Vector((-s*.052,.04,.02)),Vector(hand)+Vector((-s*.048,.034,.05))],[.025,.022,.015],dark,0,8)
        if not seated:
            tip=Vector((s*.52,.04,-.25));top=Vector(hand)
            d=(tip-top).normalized()
            m.tube([top-d*.085,top-d*.07,top+d*.06],[.012,.022,.018],0x242a30,0,10)
            m.ring(top+d*.015+Vector((-s*.01,.0,.03)),(1,0,0),.036,.004,dark,0,14,5)
            m.tube([top+d*.06,tip-d*.02],[.011,.008],0x8f9da8,2,7)
            basket=tip-d*.075
            m.ring(basket,d,.047,.006,jacket,0,16,5)
            for k in range(3):
                e=d.orthogonal().normalized();f=d.cross(e);off=(e*cos(k*tau/3)+f*sin(k*tau/3))*.045
                m.tube([basket,basket+off],[.005,.004],jacket,0,5,False)
            m.tube([tip-d*.02,tip+d*.008],[.007,.0015],0x39434b,2,6)
    prof=[(y-.015,.40,.28,.11,0,0),(y+.012,.43,.298,.11,0,.001),(y+.106,.443,.351,.13,0,.017),(y+.24,.458,.34,.125,0,lean*.34),
          (y+.382,.481,.315,.12,0,lean*.71),(y+.465,.482,.314,.135,0,lean*.92),(y+.51,.462,.3,.135,0,lean),(y+.54,.37,.255,.115,0,lean),(y+.562,.17,.18,.075,0,lean)]
    m.loft(prof,jacket,0,5,True,True)
    front=[Vector((0,p[0],p[5]+p[2]*.5+.003)) for p in prof[1:-1]]
    m.tube(front,[.0065]*len(front),0x2a3036,2,6)
    m.box((0,front[-1].y-.012,front[-1].z+.006),(.014,.034,.008),0xd8dde0,2,bevel=0)
    m.tube([(0,p[0]+.004,p[5]) for p in prof[:2]],[.001,.001],trim,0,4)
    m.loft([(y-.022,.418,.296,.11),(y+.02,.442,.314,.115)],trim,0,5,True,True)
    for s in (-1,1):
        m.tube([(s*.062,y+.232,lean*.34+.1668),(s*.13,y+.142,.02+.17)],[.006,.006],0x2a3036,2,6)
        m.tube([(s*.07,y+.425,lean*.8+.158),(s*.13,y+.45,lean*.85+.147),(s*.165,y+.505,lean+.1)],[.005]*3,trim,0,6)
    neck=Vector((0,y+.56,lean+.012))
    m.tube([neck+Vector((0,-.03,0)),neck+Vector((0,.012,.004)),neck+Vector((0,.052,.012))],[.108,.1,.094],trim,0,18,False)
    m.ring(neck+Vector((0,.052,.012)),(0,1,0),.092,.01,trim,0,18,6)
    m.glob((0,y+.559,lean-.096),(.17,.105,.132),jacket,n=18,m=10,exact=True)
    head=Vector((0,y+.671,lean+.059))
    m.glob(head,(.112,.133,.124),skin,n=20,m=12,exact=True)
    shell(m,head,(.119,.14,.133),-1.9,1.9,lambda a:-1.32+.1*abs(a),lambda a:-.22-.08*abs(a),pants,0,22,7)
    m.glob(head+Vector((0,-.012,.126)),(.017,.026,.02),skin,n=8,m=6,exact=True)
    # Helmet shell, rim, ear pads and vents.
    hc=(0,y+.754,lean+.041)
    cz=lean+.041;base=y+.7
    m.lathe((0,0,cz),[(.128,base+.012),(.137,base+.036),(.138,base+.064),(.129,base+.104),(.108,base+.14),(.074,base+.166),(.036,base+.178),(.001,base+.179)],hel,0,24)
    m.ring((0,base+.022,cz),(0,1,0),.132,.008,tint(hel,.7),0,28,6)
    for s in (-1,1):
        m.glob((s*.114,y+.672,lean+.043),(.028,.066,.062),tint(hel,.82),n=12,m=8,exact=True)
        m.tube([(s*.115,y+.64,lean+.066),(s*.074,y+.565,lean+.138),(0,y+.548,lean+.17)],[.007]*3,dark,0,6)
        for k in (0,1):m.box((s*.036,y+.877-k*.006,lean+.035-k*.055),(.018,.008,.042),dark,0,bevel=0)
    # Goggles: curved frame and mirrored lens following the face, strap round the helmet.
    gy=y+.71
    def arc(a,h,R=.146):return Vector((R*.93*sin(a),gy+h,lean+.047+R*cos(a)))
    angles=[-.95+1.9*i/12 for i in range(13)]
    hh=lambda a:.036*(1-.3*(abs(a)/.95)**4)-(.013 if abs(a)<.12 else 0)*(1-abs(a)/.12)
    m.sheet([[arc(a,hh(a)*t,.149+.006*(1-t*t)) for a in angles] for t in (-1,-.5,0,.5,1)],0x1c3748 if id%2 else 0xb4662a,2)
    outline=[arc(a,.036*(1-.3*(abs(a)/.95)**4)) for a in angles]+[arc(a,-hh(a)) for a in reversed(angles)]
    m.tube(outline+[outline[0]],[.0075]*(len(outline)+1),dark,0,6,False)
    back=[Vector((.146*sin(a),gy+.004,cz+.143*cos(a))) for a in [.95+(tau-1.9)*i/20 for i in range(21)]]
    m.tube(back,[.013]*len(back),jacket,0,6,False,.35,(0,1,0))
    return m
def concierge(v=0):
    m=Model()
    dark=0x1a2a3a;coat=[0x2c3b4e,0x3f414a,0x323644][v];cloth=0xece8df
    skin=[0xc98b68,0xe6b18c,0xd7a27c][v];hair=[0x1f1b1a,0x30211e,0x1e2020][v]
    scarf=[0xb47f36,0x892f39,0x33536c][v]
    pants=0x2a313d
    for s in [-1,1]:
        limb(m,(s*.098,.893,0),(s*.103,.463,.031),(s*.115,.09,.003),.107,.08,.059,pants,10,16)
        m.glob((s*.115,.072,.052),(.067,.066,.147),hair,10,12,9)
        m.loft([(0,.118,.27,.055,s*.115,.052),(.012,.138,.296,.064,s*.115,.052),(.03,.132,.288,.062,s*.115,.052)],0x14181c,10,3,True)
        m.tube([(s*.115,.1,.015),(s*.116,.132,.008)],[.064,.062],pants,10,20)
        m.tube([(s*.101,.87,.096),(s*.103,.48,.105),(s*.115,.11,.062)],[.003]*3,0x3a4352,10,5)
    m.loft([(.735,.402,.28,.111),(.908,.387,.259,.114),(1.11,.369,.248,.105,0,.027),(1.259,.402,.246,.097,0,.051),(1.398,.436,.231,.063,0,.045),(1.445,.29,.217,.077,0,.049)],coat,10,3,True)
    m.rod((0,1.37,.055),(0,1.545,.101),.071,skin,10,12)
    m.loft([(1.36,.177,.215,.064,0,.085),(1.449,.199,.212,.067,0,.073)],cloth,10,3)
    m.add([(-.12,1.429,.176),(.116,1.429,.176),(0,1.092,.167)],[(0,1,2)],cloth,10)
    m.add([(-.034,1.417,.194),(.027,1.417,.194),(.038,1.208,.19),(0,1.117,.187),(-.029,1.205,.191)],[(0,1,2,3,4)],scarf,10)
    for s in (-1,1):
        m.add([(s*.085,1.444,.183),(s*.161,1.373,.159),(s*.098,1.348,.187),(s*.157,1.315,.179),(0,1.067,.171)],[(0,1,2),(0,2,4),(2,3,4)],dark,10)
    m.box((.121,1.305,.182),(.075,.025,.009),0xe0b669,2)
    for j in range(3):m.glob((0,1.065-j*.104,.163-j*.011),(.009,.009,.008),0xc49a60,2,6,4)
    m.glob((0,1.588,.109),(.093,.124,.105),skin,10,16,12)
    m.glob((0,1.544,.145),(.073,.074,.066),skin,10,14,9)
    hairline=lambda a:.56-.3*min(1,abs(a))**2-.62*max(0,min(1,(abs(a)-1.2)/1.2))+.09*sin(a*1.4+.5)*max(0,1-abs(a))
    shell(m,(0,1.598,.102),(.102,.126,.117),-pi,pi,hairline,lambda a:pi/2,hair,10,40,10)
    m.tube([(-.034,1.598+.126*sin(e),.103+.118*cos(e)) for e in (.55,.8,1.05,1.3)],[.0012]*4,tint(hair,1.9),10,5)
    m.glob((0,1.566,.213),(.014,.022,.014),skin,10,9,7)
    for s in (-1,1):
        m.glob((s*.091,1.563,.099),(.017,.026,.019),skin,10,8,7)
        m.glob((s*.032,1.587,.209),(.017,.004,.003),0x392923,10,9,6)
        m.glob((s*.036,1.606,.202),(.024,.003,.007),hair,10,9,6)
        m.glob((s*.085,1.607,.125),(.011,.041,.029),hair,10,9,8)
        m.rod((0,1.523,.213),(s*.023,1.527,.208),.0025,0x864530,10,6)
        if v==1:m.glob((s*.081,1.56,.059),(.029,.094,.061),hair,10,9,8)
        shoulder=(s*.193,1.333,.044);elbow=(s*.237,1.085,.149);wrist=(s*.143,1.083,.376)
        m.glob(shoulder,(.074,.084,.081),coat,10,9,7)
        m.glob(elbow,(.059,.064,.061),coat,10,9,7)
        limb(m,shoulder,elbow,wrist,.078,.061,.049,coat,10,16)
        for k in range(3):
            q=Vector(wrist).lerp(Vector(elbow),.07+.07*k)
            m.glob((q.x+s*.022,q.y+.047,q.z),(.006,.006,.006),0xc49a60,2,8,6)
        m.rod(wrist,(s*.132,1.079,.399),.045,cloth,10,10)
        m.glob((s*.122,1.071,.434),(.042,.027,.052),skin,10,12,8)
        for k in range(4):
            x=s*(.094+k*.018)
            m.tube([(x,1.074,.455),(x-s*.004,1.07,.481),(x-s*.006,1.058,.498-abs(k-1.5)*.006)],[.0095,.0088,.0072],skin,10,8)
        m.tube([(s*.09,1.072,.42),(s*.072,1.068,.45),(s*.07,1.06,.47)],[.012,.01,.008],skin,10,8)
    if v==1:m.glob((0,1.596,-.017),(.07,.081,.079),hair,10,12,9)
    # Belt, pocket flaps, shirt buttons, collar points and locks of hair.
    m.loft([(.885,.396,.268,.116),(.925,.392,.264,.116)],0x161b22,10,3,True)
    m.box((0,.905,.137),(.052,.032,.012),0xc49a60,2)
    for s in (-1,1):
        m.tube([(s*.075,.99,.13),(s*.15,.992,.112)],[.0055]*2,dark,10,6)
        m.add([(s*.004,1.447,.19),(s*.066,1.455,.167),(s*.048,1.398,.196)],[(0,1,2) if s<0 else (0,2,1)],cloth,10)
    m.box((-.11,1.3,.176),(.062,.02,.008),0xf2eede,10)
    return m
