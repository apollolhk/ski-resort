from lib import *
# Separate Blender Cycles pass for subpixel foliage and winter beech twigs.
def plant(idx,detail=True):
    rng=random.Random(127+idx*99)
    r=rng.uniform;one=rng.choice; m=Model()
    P=Vector
    pine=idx<3;h=[12.1,11.45,12.25,10.6,10.9,10.7][idx]
    bark=0x635245 if pine else [0x786858,0x615343,0x4e423a][idx-3]
    snow=0xf2f5f7
    def bough(a,b,thick,short=.7):
        m.rod(a,b,thick,bark,n=(6 if detail or thick>.06 else 3),top=thick*short,caps=False)
        if thick>.022 and detail:
            t=P((-.33*thick,.75*thick,-.56*thick))
            m.rod(a+t,b+t*short,thick*r(.36,.84),snow,n=5,top=thick*short*.7,caps=False)
    if pine:
        br=[.25,.31,.28][idx]
        m.pole(0,-.19,0,.187,h+.18,bark,n=10,top=.026)
        rings=(23 if detail else 12)
        for j in range(rings):
            f=j/rings;alt=.96+(h-1)*f
            w=h*br*(1-f)**.72*r(.91,1.06)
            n=int(r(7,11) if detail else r(5,8))
            phase=r(0,tau)
            for i in range(n):
                az=phase+tau*i/n+r(-.31,.31)
                v=P((cos(az),0,sin(az)));side=P((-v.z,0,v.x));up=P((0,1,0))
                L=w*r(.67,1.1);drop=(.32-.49*f+r(-.11,.1))*L
                A=P((0,alt+r(-.16,.2),0));B=A+v*L-up*(drop-.14)
                if detail:bough(A,B,.051*(1-f*.64))
                def p(t):return A+v*L*t+up*(-drop*t+.28*t*t-.18*sin(t*3))
                color=one([0x153631,0x244439,0x18372e,0x0e302e,0x29504b])
                for o in range(9 if detail else 2):
                    t=r(.12,.93) if detail else .29+o*.47
                    a=p(t);rad=(.44-.19*f)*r(.61,1.29)
                    angle=az+r(-1,1)
                    if detail:
                        v2=P((cos(angle),0,sin(angle)))
                        start=a+side*r(-.35,.35)*rad
                        end=start+v2*rad*(r(.9,2.4) if j<rings-2 else 1.2)-up*rad*r(-.25,1.15)
                        m.rod(start,end,rad*.32,color,n=5,top=.01,caps=False)
                        # Tapered sprays of blue-green needles and tufts of snow.
                        for v3 in (-1,1):
                            base=start.lerp(end,r(.23,.7))
                            tip=end+side*v3*rad*r(.27,.98)-up*rad*r(.35,1.13)
                            m.rod(base,tip,rad*.25,color,n=4,top=.008,caps=False)
                        if r(0,1)>[.10,.41,.24][idx]:
                            q=start.lerp(end,.4)+up*rad*.19
                            rot=Euler((0,-angle,-drop*.21+r(-.18,.12)),'ZXY').to_matrix()
                            m.glob(q,(rad*r(.7,1.36),rad*r(.28,.68),rad*r(.5,.83)),snow,n=6,m=4,rot=rot)
                    else:
                        start=p(t-.25);end=p(min(t+.27,1))
                        m.rod(start,end,rad*.84,color,n=4,top=.067,caps=False)
                        m.rod(start+up*rad*.34,end+up*.02,rad*.72,snow,n=4,top=.06,caps=False)
        m.rod((0,h-1,0),(0,h+.18,0),.24,snow,n=7,top=.03)
    else:
        def branch(pos,direction,length,thick,depth):
            n=3 if detail or depth>=3 else 1
            pts=[pos];v=direction.normalized()
            for j in range(n):
                v=(v+P((r(-.21,.21),r(-.09,.23),r(-.18,.18)))).normalized()
                b=pts[-1]+v*(length/n)
                b.x=max(-4.59,min(4.59,b.x))
                b.y=min(12.63,b.y)
                bough(pts[-1],b,thick*(1-.42*j/n),1-.4/n)
                pts.append(b)
            if depth<=0:return
            for j in range(3 if depth>=2 else 2):
                angle=r(0,tau)
                v1=(v*.58+P((cos(angle)*.72,r(-.13,.5),sin(angle)*.72))).normalized()
                if j==0:v1=(v+v1).normalized()
                branch(pts[-1] if j==0 else one(pts[1:]),v1,length*r(.47,.82),thick*(.61 if j==0 else .44),depth-1)
        a=P((0,-.28,0));yaw=r(0,tau)
        n=12 if detail else 9
        for i in range(n):
            f=i/n
            b=P((.26*sin(yaw+i*.36),h*(i+1)/n,.31*cos(i*.41)))
            bough(a,b,.205*(1-f)**1.12)
            if i>=2:
                for j in range(2):
                    ang=i*2.37+pi*j+r(-.45,.45)
                    branch(b,P((cos(ang),r(.33,1.52),sin(ang))),(.52+1.74*(1-f)**.73)*r(.82,1.26),.081*(1-f)**.68,4 if detail else 2)
            a=b
    return m
if __name__=='__main__':
    for i in range(6):
        m=plant(i,True)
        o=m.mesh('Frost %s'%i,loc=((i-2.5)*9.75,0,0))
        print('tree',i,len(m.v))
    scene.render.resolution_x=4608;scene.render.resolution_y=1024
    camera((0,-62,6.23),(0,0,6.23),58.5);light()
    scene.render.filepath=str(assets/'trees.png')
    bpy.ops.render.render(write_still=True)
