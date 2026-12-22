"""Run with Blender's bpy Python module. Writes $HD_WORK/out/blender-hd.bin (same format as blender.bin)."""
from lib import *
import hotel, lifts, irradiance, people
pack={}
# Optional name prefixes build only those assets into out/quick.bin while iterating.
only=sys.argv[1:]
def mesh(name,make):
    if not only or name.startswith(tuple(only)):pack[name]=make().mesh(name)
for i in range(6):
    mesh('visitor'+str(i),lambda:people.visitor(i))
    if i<3:mesh('seated'+str(i),lambda:people.visitor(i,True))
for k in ('A','B','DG','pair','quad','hood'):
    mesh('car'+k,lambda:lifts.carrier(k));mesh('low'+k,lambda:lifts.carrier(k,True))
    if k in ('A','B','DG','hood'):mesh('inside'+k,lambda:lifts.carrier(k,False,True))
for i in (0,1):
    mesh('station'+str(i),lambda:lifts.station(i))
    mesh('sheave'+str(i),lambda:lifts.wheels(i));mesh('smallSheave'+str(i),lambda:lifts.wheels(i,True))
mesh('tower',lambda:lifts.tower());mesh('stem',lambda:lifts.tower(True));mesh('lamp',lambda:lifts.flood());mesh('cannon',lambda:lifts.cannon())
mesh('Prince',lambda:hotel.building())
mesh('concourse',lambda:hotel.concourse())
mesh('twin',lambda:hotel.twin())
mesh('door',lambda:hotel.sliding(1));mesh('rack',lambda:hotel.rack());mesh('elevator',lambda:hotel.elevator())
for i in range(3):mesh('staff'+str(i),lambda:people.concierge(i))
for section in ('twin','concourse'):
    if section in pack:irradiance.unwrap(pack[section],section,None if only else 'export')
bundle(pack,work/('quick.bin' if only else 'blender-hd.bin'))
