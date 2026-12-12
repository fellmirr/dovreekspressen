"""Type 73A. Lengdemål i meter. Kjør med blender -b -P."""
from pathlib import Path
import bpy, math, os, random
from mathutils import Vector
from math import pi, sin, cos, sqrt
import numpy as np
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene
s.render.engine='CYCLES'
s.cycles.samples=int(os.getenv('SPP','24'))
s.cycles.use_denoising=True
s.cycles.max_bounces=5
s.cycles.sample_clamp_indirect=3
s.render.resolution_x=int(os.getenv('WIDTH','1920'))
s.render.resolution_y=s.render.resolution_x//2
s.render.resolution_percentage=100
s.render.film_transparent=True
s.render.image_settings.color_mode='RGBA'
s.render.filepath='/tmp/dovre/train.png'
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.world=bpy.data.worlds.new('Vinter')
s.world.use_nodes=True
bg=s.world.node_tree.nodes['Background']
bg.inputs[0].default_value=(.44,.62,1,1)
bg.inputs[1].default_value=.85
def paint(name,col,metal=0,r=.35,glow=0):
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    b=m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value=(*col,1)
    b.inputs['Metallic'].default_value=metal
    b.inputs['Roughness'].default_value=r
    if glow:
        b.inputs['Emission Color'].default_value=(*col,1)
        b.inputs['Emission Strength'].default_value=glow
    return m
silver=paint('Aluminium',(.59,.65,.71),.64,.29)
metal=paint('Stål',(.18,.21,.26),.75,.24)
rubber=paint('Gummi',(.002,.003,.006),0,.91)
glass=paint('Glass',(.007,.017,.034),.48,.047)
cab=paint('Frontrute',(.032,.069,.108),.46,.048)
red=paint('Rød',(.84,.042,.01))
gold=paint('Gull',(.99,.49,.025),.1,.32,.25)
lamp=paint('Lys',(1,.69,.32),0,.15,22)
snow=paint('Snø',(.9,.95,1))
def mesh(name,v,f,m,smooth=False):
    data=bpy.data.meshes.new(name)
    data.from_pydata(v,[],f)
    obj=bpy.data.objects.new(name,data)
    s.collection.objects.link(obj)
    data.materials.append(m)
    if smooth:
        for a in data.polygons:a.use_smooth=True
    return obj
def box(x,y,z,l,w,h,m,r=0):
    v=[(x+i*l/2,y+j*w/2,z+k*h/2) for k in (-1,1) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
    o=mesh(m.name,v,[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)],m)
    if r:
        b=o.modifiers.new('Radie','BEVEL'); b.width=r;b.segments=4;b.harden_normals=True
    return o
def rod(a,b,r,m):
    u=Vector(b)-Vector(a)
    e=u.orthogonal().normalized()*r
    g=u.cross(e).normalized()*r
    n=16
    v=[Vector(p)+e*cos(i*pi/8)+g*sin(i*pi/8) for p in (a,b) for i in range(n)]
    return mesh(m.name,v,[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]+[list(reversed(range(n))),list(range(n,2*n))],m,True)
def strip(rows,m):
    n=len(rows[0])
    return mesh(m.name,sum(rows,[]),[(i,i+1,i+1+n,i+n) for i in range(n*(len(rows)-1)) if i%n<n-1],m,True)
# Tverrsnitt fra plog til tak, avstand fra front, halv bredde
# Oppgradert 73A. SJ NORD, førerrom og frontskjørt.
blue=paint('Nattblå',(.012,.029,.08),.4,.26)
trim=paint('Lyslist',(.93,.95,1),.15,.28,.14)
dark=paint('Skjørt',(.083,.086,.092),.42,.31)
belt=paint('Vindusbånd',(.016,.034,.049),.47,.075)
amber=paint('Skilt',(1,.37,.035),0,.5,2)
# Rim nederst på plogen og på utsatte flater. Skala i meter.
def frost(material,zmax,amount):
    tree=material.node_tree
    nodes,link=tree.nodes,tree.links.new
    shader=nodes['Principled BSDF']
    xyz=nodes.new('ShaderNodeTexCoord')
    sep=nodes.new('ShaderNodeSeparateXYZ')
    link(xyz.outputs['Object'],sep.inputs[0])
    def noise(scale):
        tex=nodes.new('ShaderNodeTexNoise')
        link(xyz.outputs['Object'],tex.inputs['Vector'])
        tex.inputs['Scale'].default_value=scale
        tex.inputs['Detail'].default_value=5
        return tex.outputs['Fac']
    def op(kind,a,b):
        node=nodes.new('ShaderNodeMath');node.operation=kind
        link(a,node.inputs[0])
        if isinstance(b,float):node.inputs[1].default_value=b
        else:link(b,node.inputs[1])
        return node.outputs[0]
    fleck=noise(135.)
    mask=op('ADD',op('MULTIPLY',noise(5.),.64),op('MULTIPLY',fleck,.36))
    # Bare fast rim her. Løse korn avsettes og rives løs i snow.cpp ved 60 Hz.
    mask=op('SUBTRACT',mask,op('MULTIPLY',sep.outputs['Z'],.15/zmax))
    mask=op('MULTIPLY',op('SUBTRACT',mask,.421),amount)
    blend=nodes.new('ShaderNodeMixRGB')
    blend.inputs[1].default_value=shader.inputs['Base Color'].default_value
    blend.inputs[2].default_value=(.82,.89,.97,1)
    link(mask,blend.inputs[0]);link(blend.outputs[0],shader.inputs['Base Color'])
    bump=nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value=.002
    bump.inputs['Strength'].default_value=.26
    link(op('MULTIPLY',fleck,op('MAXIMUM',mask,0.)),bump.inputs['Height'])
    link(bump.outputs[0],shader.inputs['Normal'])
frost(blue,1.01,1.85)
frost(rubber,.94,3.4)
frost(metal,.41,3.45)
# Egne materialer gir separate masker for de to skinnene.
rail_steel=[paint(name,(.18,.21,.26),.75,.24) for name in ('Skinne venstre','Skinne høyre')]
# Reflektert skydekke i den hvelvede frontruten
tree=cab.node_tree
coord=tree.nodes.new('ShaderNodeTexCoord')
cloud=tree.nodes.new('ShaderNodeTexNoise')
cloud.inputs['Scale'].default_value=2.55
cloud.inputs['Detail'].default_value=6
tree.links.new(coord.outputs['Reflection'],cloud.inputs['Vector'])
ramp=tree.nodes.new('ShaderNodeValToRGB')
ramp.color_ramp.elements[0].position=.31
ramp.color_ramp.elements[0].color=(.001,.009,.023,1)
ramp.color_ramp.elements[1].position=.69
ramp.color_ramp.elements[1].color=(.185,.31,.39,1)
tree.links.new(cloud.outputs[0],ramp.inputs[0])
tree.links.new(ramp.outputs[0],tree.nodes['Principled BSDF'].inputs['Base Color'])
# Soft horizon and reflected sky confined to glazing.
tree=glass.node_tree
coord=tree.nodes.new('ShaderNodeTexCoord')
split=tree.nodes.new('ShaderNodeSeparateXYZ')
tree.links.new(coord.outputs['Reflection'],split.inputs[0])
bias=tree.nodes.new('ShaderNodeMath');bias.operation='ADD';bias.inputs[1].default_value=.5
tree.links.new(split.outputs['Z'],bias.inputs[0])
horizon=tree.nodes.new('ShaderNodeValToRGB')
horizon.color_ramp.elements[0].position=.425
horizon.color_ramp.elements[0].color=(.003,.009,.023,1)
horizon.color_ramp.elements[1].position=.595
horizon.color_ramp.elements[1].color=(.065,.124,.186,1)
tree.links.new(bias.outputs[0],horizon.inputs[0])
tree.links.new(horizon.outputs[0],tree.nodes['Principled BSDF'].inputs['Base Color'])
profile=[(.115,.17,1.15),(.17,.18,1.16),(.22,.19,1.17),(.52,.34,1.13),(.565,.37,1.14),(.59,.15,1.22),(.69,.04,1.27),(.82,.008,1.31),(1.08,0,1.39),(1.44,.042,1.44),(1.55,.065,1.46),(1.85,.14,1.482),(2.05,.21,1.493),(2.25,.32,1.497),(2.42,.47,1.49),(2.98,1.295,1.46),(3.70,2.29,1.34),(3.88,2.58,1.23),(3.99,2.8,1.05),(4.035,3.14,.84),(4.045,3.36,.01)]
def tip(z,a,off=0):
    for (lo,x,w),(hi,X,W) in zip(profile,profile[1:]):
        if z<=hi:
            t=(z-lo)/(hi-lo)
            u=abs(a)
            # Bred, nesten flat front med tydelig knekk langs rutestolpen
            sweep=.345*(1-cos(u))+1.37*(1-cos(max(0,u-.5)*1.466))
            return (x+(X-x)*t+sweep-off*cos(a),(w+(W-w)*t+off)*sin(a),z)
def number(value,xyz,size,m,angle=0):
    font=bpy.data.curves.new(value,'FONT')
    font.body=value;font.align_x='CENTER';font.size=size;font.space_character=1.1
    ob=bpy.data.objects.new(value,font);s.collection.objects.link(ob)
    ob.location=xyz;ob.rotation_euler=(angle,0,-pi/2);font.materials.append(m)
gasket=paint('Tetning',(.003,.005,.01),.12,.71)
reflector=paint('Lyktehus',(.018,.023,.031),.46,.48)
marker=paint('Rødt lykteglass',(.31,.006,.005),.17,.31)
ridge=paint('Riller',(.14,.002,.001),.18,.39)
inner=paint('Reflektor',(.58,.44,.28),.6,.21,.32)
canvas=paint('Vintertrekk',(.014,.017,.023),0,.94)
canvas.node_tree.nodes['Principled BSDF'].inputs['Specular IOR Level'].default_value=.14
lens=paint('Dekkglass',(.055,.09,.12),.17,.09)
nodes=lens.node_tree.nodes
link=lens.node_tree.links.new
mix=nodes.new('ShaderNodeMixShader')
mix.inputs[0].default_value=.16
link(nodes.new('ShaderNodeBsdfTransparent').outputs[0],mix.inputs[1])
link(nodes['Principled BSDF'].outputs[0],mix.inputs[2])
link(mix.outputs[0],nodes['Material Output'].inputs['Surface'])
# Ekstra snitt i frontplaten gir plass til innfelte lykteskåler.
for z in np.linspace(1.72,2.04,17):
    x=tip(z,0)[0]
    w=tip(z,pi/2)[1]
    profile.append((z,x,w))
    profile.sort()
def front(z,a):
    x,y,z=tip(z,a)
    gap=max(abs(abs(a)-.447)-.128,0)*1.31
    r=math.hypot(min(gap,abs(y)),z-1.888)
    return x+.108*max(0,min(1,(.132-r)/.038)),y,z
section=[(1.07,1.424),(1.22,1.459),(1.73,1.51),(2.14,1.525),(2.96,1.505),(3.36,1.459),(3.61,1.367),(3.79,1.25),(3.95,1.045),(4.015,.84),(4.045,.1)]
def width(z):
    # Nedre dørkant følger innsvingen mot skjørtet.
    return np.interp(z,*zip(*[(.74,1.411),*section]))
def stripe(z):
    return 6.53+.70*(z-2.49)

# La én flate gå fra frontglasset til fargeskillet bak førerdøra.
# De bakerste snittene har samme bredde som vognsiden.
for z,_ in section:
    if not any(abs(h-z)<.001 for h,_,_ in profile):
        profile.append((z,tip(z,0)[0],tip(z,pi/2)[1]))
        profile.sort()
def nose():
    rows=[]
    for z,_,w in profile:
        x=2.31 if z<=.565 else stripe(z) if z>=1.07 else 2.35+(z-.565)*4.37
        edge=w if z<1.07 else width(z)
        start=tip(z,pi/2)[0]
        # Myk tangering der den runde fronten møter den rette siden.
        side=[]
        for t in (.09,.22,.39,.56,.78,1):
            u=min(1,t/.47)
            side.append((start+(x-start)*t,w+(edge-w)*u*u*(3-2*u),z))
        rows.append([(X,-Y,Z) for X,Y,Z in reversed(side)]+
                    [front(z,i*pi/100) for i in range(-50,51)]+side)
    # Åpen utsparing til koblingen under lyktene.
    faces=[]
    materials=[]
    n=len(rows[0])
    for j in reversed(range(len(rows)-1)):
        for col in range(n-1):
            if .59<=profile[j][0] and profile[j+1][0]<=1.44 and abs(col-(n-2)/2)<19:continue
            i=(len(rows)-2-j)*n+col
            faces.append((i,i+1,i+1+n,i+n))
            materials.append(1 if j==0 else 2 if j<4 else 0)
    shell=mesh('Front',sum(rows[::-1],[]),faces,blue,True)
    for m in (gold,metal):shell.data.materials.append(m)
    for poly,index in zip(shell.data.polygons,materials):poly.material_index=index
    mod=shell.modifiers.new('Karosseri','SUBSURF');mod.levels=2;mod.render_levels=2
    # Pakk glass og pakning mot det ferdig avrundede skroget.
    # Bakre førerhus er en rotert kopi og får nøyaktig samme flater.
    from mathutils.bvhtree import BVHTree
    bpy.context.view_layer.update()
    hull=BVHTree.FromObject(shell,bpy.context.evaluated_depsgraph_get())
    def surface(point,d):
        pos,normal,_,_=hull.find_nearest(Vector(point))
        return pos+normal*d
    def windscreen(t,a,d):
        edge=max(0,(abs(a)-.579)/.79)
        z=3.403+.344*t-edge*(.25+.177*t)-.021*t*(a/1.35)**8
        return surface(tip(z,a),d)
    for m,d,k in [(gasket,.0018,1),(cab,.0036,.931)]:
        rows=[]
        for t in np.linspace(1,-1,57):
            extent=k*(1.35-.053*t-.065*t**8)
            rows.append([windscreen(t*k,j*extent,d) for j in np.linspace(-1,1,181)])
        strip(rows,m)
    for sign in (-1,1):
        strip([[windscreen(t,sign*(.583-.003*t)+j,.005) for j in (-.021,0,.021)]
               for t in np.linspace(1,-1,57)],gasket)
        # Sideruten følger den avrundede skulderen ved førerplassen.
        def side_window(x,z,w,h,m,offset,r):
            rows=[]
            for t in np.linspace(1,-1,59):
                height=z+t*h*.5
                dy=max(0,abs(t*h*.5)-h*.5+r)
                dx=r-sqrt(max(0,r*r-dy*dy))
                rows.append([surface((x+u*(w*.5-dx),sign*width(height),height),offset)
                             for u in np.linspace(-1,1,33)])
            strip(rows,m)
        side_window(4.822,2.628,1.224,1.22,gasket,.0018,.046)
        side_window(4.822,2.56,1.166,1.022,glass,.0036,.036)
        side_window(4.822,3.16,1.178,.152,belt,.0036,.024)
        side_window(4.686,2.56,.016,1.037,belt,.0045,0)
        # Selve vindusviskeren følger ruten i komposisjonen ved 60 bilder/s.
        rod(tip(2.886,.036*sign,.042),tip(2.886,.036*sign,.121),.028,gasket)
        # Lyktene ligger bak ett buet dekkglass på hver side.
        def pill(t,j,k,d):
            a=sign*.447+j*(.128+.104*sqrt(max(0,1-t*t)))*k
            return tip(1.888+t*.136*k,a,d)
        def pane(mat,k,d):
            strip([[pill(t,j,k,d) for j in np.linspace(-1,1,35)] for t in np.linspace(1,-1,29)],mat)
        pane(reflector,.98,-.072)
        for side in (-1,1):
            for swap in (False,True):
                strip([[pill(*( (u,side) if swap else (side,u) ),k,d) for u in np.linspace(-1,1,35)]
                       for k,d in [(1.025,-.009),(1,.005),(.925,.004),(.91,-.075)]],gasket)
        for a in (.326,.568):
            x,y,z=tip(1.888,a*sign,-.038)
            # Skrå reflektorer følger frontens helning.
            normal=Vector((-1,sign*(.11 if a<.5 else .31),.29)).normalized()
            p=Vector((x,y,z))
            for radius,mat,d in [(.082,metal,.003),(.064,lamp if a>.5 else inner,.012)]:
                rod(p-.047*normal,p+d*normal,radius,mat)
        # Rund, riflet rød linse uten egen sølvring.
        def marker_ring(radius):
            return [tip(1.888+radius*cos(t),sign*.447+radius*sin(t)/1.34,-.04-.009*(radius/.073)**2)
                    for t in np.linspace(0,2*pi,41)]
        strip([marker_ring(r) for r in np.linspace(.073,0,8)],marker)
        for dz in (-.048,-.024,0,.024,.048):
            span=sqrt(.069**2-dz**2)/1.34
            rod(tip(1.888+dz,sign*.447-span,-.039),tip(1.888+dz,sign*.447+span,-.039),.003,ridge)
        pane(lens,.937,.006)
        # Sideventilasjon og luke følger krummingen i frontskjørtet.
        def seam(z,a,Z,A):
            line=[tip(z+(Z-z)*t,sign*(a+(A-a)*t),.009) for t in np.linspace(0,1,12)]
            for u,v in zip(line,line[1:]):rod(u,v,.006,gasket)
        seam(1.44,.59,1.44,.91)
        seam(1.44,.91,1.69,1.36)
        seam(1.44,.91,1.01,.91)
        seam(1.01,.91,1.22,1.36)
        seam(1.22,1.36,1.69,1.36)
        for i in range(5):
            strip([[tip(1.27+i*.036+t*.011+j*.144,(.976+j*.32)*sign,.012)
                    for j in np.linspace(0,1,17)] for t in (1,-1)],gasket)
        rod(tip(1.127,.874*sign,.014),tip(1.179,.98*sign,.014),.035,reflector)
        rod(tip(1.14,.89*sign,.032),tip(1.14,.89*sign,.062),.017,metal)
    # Koblingsrom med inntrukket bakvegg og boltet flens.
    rim=[tip(1.44,i*pi/100) for i in range(-19,20)]
    rim+=[tip(z,.19*pi) for z in (1.08,.82,.69)]
    rim+=[tip(.59,i*pi/100) for i in range(19,-20,-1)]
    rim+=[tip(z,-.19*pi) for z in (.69,.82,1.08)]+[rim[0]]
    strip([rim,[(x+.06,y*.966,z*.94+.06) for x,y,z in rim],
           [(.72,y*.94,z*.9+.1) for x,y,z in rim]],gasket)
    box(.72,0,1.02,.09,1.66,.94,gasket)
    box(.34,0,1.015,.64,1.09,.46,reflector,.061)
    box(.053,0,1.015,.086,.737,.67,gasket,.041)
    for sign in (-1,1):
        for z in np.linspace(.76,1.28,5):
            rod((.013,sign*.341,z),(-.002,sign*.341,z),.012,metal)
        for z in np.linspace(.73,1.36,8):
            x,y,_=tip(z,.19*pi*sign)
            rod((x+.042,y*.97,z),(x+.025,y*.97,z),.009,metal)
        box(-.014,sign*.329,1.023,.032,.025,.136,gold,.009)
    # Vintertrekk med avrundede hjørner og svake folder i duken.
    def fold(t):
        return math.copysign(abs(t)**.32,t)
    cover=[]
    for x,k in [(.018,.96),(-.039,1),(-.204,1),(-.244,.957),(-.257,.82),(-.264,.47),(-.265,0)]:
        row=[]
        for a in np.linspace(0,2*pi,81):
            u=k*(1+.025*sin(9*a+12*x)+.014*cos(17*a))
            row.append((x+.006*k*k*sin(7*a),.319*u*fold(cos(a)),1.013+.346*u*fold(sin(a))))
        cover.append(row)
    strip(cover,canvas)
    rod((-.16,.096,.692),(-.51,.16,.518),.017,metal)
    rod((-.15,-.186,.71),(-.18,-.205,.59),.028,canvas)
    rod((-.18,-.205,.59),(-.24,-.218,.538),.027,canvas)
    # Den midtre lykten har egen rund innfatning og større reflektor.
    def ring(r,d):
        return [tip(1.888+r*cos(a),r*sin(a)/1.484,d) for a in np.linspace(0,2*pi,49)]
    strip([ring(.14,-.012),ring(.134,.006),ring(.119,.004),ring(.113,-.064)],gasket)
    strip([ring(.115,-.065),ring(.096,-.035),ring(.088,-.031)],metal)
    strip([ring(r,-.027-.006*(r/.09)**2) for r in np.linspace(.09,0,9)],inner)
    strip([ring(r,.011-.007*(r/.122)**2) for r in np.linspace(.122,0,9)],lens)
    number('73114',(.856,0,2.72),.174,trim,.666)
    # Små luker og snøplog
    for sign in (-1,1):

        # Lite, avsmalnende hus over sideruten. Bakplaten følger karosseriet.
        hood=[]
        for x,k in [(4.966,0),(4.982,.66),(5.01,1),(5.075,1),(5.214,.76),(5.25,.55),(5.265,0)]:
            hood.append([(x,sign*(1.497+.086*k*cos(t)),3.151+.061*k*sin(t)-.018*(x-5))
                         for t in np.linspace(0,2*pi,33)])
        strip(hood,blue)
        rod((5.047,sign*1.542,3.098),(5.047,sign*1.542,3.087),.028,gasket)

nose()
for part in list(s.objects):
    rear=part.copy()
    s.collection.objects.link(rear)
    rear.location=(108.487-part.location.x,-part.location.y,part.location.z)
    rear.rotation_euler.z+=pi
random.seed(73)
# Dørplassering og vindusgrupper basert på Norske togs vognskisser.
starts=[0,27.85,54.2435,80.637,108.487]
pivots=[(starts[i]+(6.18 if i==0 else 3.84),starts[i+1]-(6.18 if i==3 else 3.84)) for i in range(4)]
for i in range(4):
    start,end=starts[i:i+2]
    a=start+(4.75 if not i else .17);b=end-(4.75 if i==3 else .17)
    mid=(a+b)/2;l=b-a
    box(mid,0,2.42,l,2.68,2.75,silver,.45)
    # Sammenhengende takbue helt ut til de avrundede vognendene.
    left=a+.35 if i==0 else a
    right=b-.35 if i==3 else b
    crown=section+[(4.046,0)]
    for x,sign in ((left,1),(right,-1)):
        if (x==left and i==0) or (x==right and i==3):continue
        arc=[(side*w,z) for side,seq in [(1,crown),(-1,crown[-2::-1])] for z,w in seq]
        mesh('Vognende',[(x,y,z) for y,z in arc],[list(range(len(arc)))],silver)
    if i<3:
        # Belgen følger takets tverrsnitt.
        for side in (-1,1):
            strip([[(b-.01,side*(w*.96),z-.046),(b+.35,side*(w*.96),z-.046)]
                   for z,w in crown[6:]],rubber)
    box(start+14.7,0,.78,13.9,2.79,.81,dark,.17)
    if i<3:
        box(b+.17,0,2.41,.37,2.75,2.96,rubber,.085)
        for j in range(5):box(b+.031+j*.07,0,2.46,.039,2.81,2.92,dark,.019)
    for side in [-1,1]:
        def panel(x,z,w,h,m,offset=.014,r=0,slant=0):
            rows=[]
            # Samme knekkpunkter som vognkassen, også med millimeterklaring.
            levels=[2*(height-z)/h for height,_ in section if abs(height-z)<h/2]
            for t in sorted(set([*np.linspace(-1,1,31),*levels])):
                height=z+t*h*.5
                dy=max(0,abs(t*h*.5)-h*.5+r)
                dx=r-sqrt(max(0,r*r-dy*dy))
                rows.append([(x+slant*t+u*(w*.5-dx),side*(width(height)+offset),height) for u in [-1,1]])
            strip(rows,m)
        def body_row(z,w):
            row=[(left,side*w,z),(right,side*w,z)]
            if i==0:
                row[:1]=[(stripe(z)-.09,side*(w-.018),z),(stripe(z)+.045,side*w,z)]
            if i==3:
                row[1:]=[(end-stripe(z)-.045,side*w,z),(end-stripe(z)+.09,side*(w-.018),z)]
            return row
        strip([body_row(z,w) for z,w in crown],silver)
        # Tynn list i overgangen fra tak til vognside.
        rod((left,side*1.197,3.84),(right,side*1.197,3.84),.014,metal)
        if i==1:
            # Skrå skjerm ved strømavtakeren, trappet ned mot første dør.
            stations=[(28.04,3.92),(28.43,4.152),(33.62,4.152),
                      (33.86,3.976),(34.62,3.976),(34.98,3.84)]
            strip([[(x,side*y,3.775+(top-3.775)*t) for x,top in stations]
                   for y,t in [(1.267,0),(1.259,.16),(1.092,.94),(1.05,1),(.84,1),(.84,0)]],dark)
            rod((28.08,side*1.265,3.79),(34.94,side*1.265,3.79),.017,metal)

        for j in range(12):
            box(start+14.7,side*1.393,.51+.043*j,13.67,.024,.012,metal)
        for j in range(9):
            box(start+7.88+j*1.70,side*1.403,.77,.018,.013,.51,rubber)
        if i in (0,3):
            sign=1 if i==0 else -1
            pos=lambda x:start+x if i==0 else end-x
            panel(pos(6.55),2.49,.153,2.84,red,.007,0,.99*sign)
            panel(pos(6.411),2.49,.078,2.84,trim,.008,0,.99*sign)
            x=pos(6.22)
            panel(x,2.37,1.14,2.36,rubber,.009,.09)
            panel(x,2.37,1.084,2.304,silver,.010,.08)
            panel(x,2.77,1.005,1.434,glass,.012,.06)
            panel(x,3.512,1.082,.044,gasket,.013,.02)
            panel(pos(5.78),1.68,.036,.27,metal,.015)
            doors=[pos(9.73),pos(21.34)]
            windows=[pos(v) for v in (7.75,12.67,14.54,16.41,18.28,23.87,25.72)]
        else:
            doors=[start+7.12,start+18.91]
            windows=[start+v for v in (1.31,3.04,4.89,10.21,12.06,13.91,15.76,21.46,23.31,25.1)]
        # Vindusbåndet slutter ved dørfugene.
        edge=a+.012
        for door in sorted(doors):
            stop=door-.702
            panel((edge+stop)/2,2.56,stop-edge,1.11,belt,.002)
            edge=door+.702
        panel((edge+b-.012)/2,2.56,b-.012-edge,1.11,belt,.002)
        for j in range(11):
            panel(start+11.14+j*.267,1.804,.136,.256,trim,.003,0,.091)
        for j in range(7):
            panel(start+17.83+j*.267,1.804,.136,.256,trim,.003,0,-.091)
        if side==1:
            font=bpy.data.curves.new('Dovreekspressen','FONT')
            font.body='D O V R E E K S P R E S S E N'
            font.align_x='CENTER';font.size=.216
            name=bpy.data.objects.new('Dovreekspressen',font);s.collection.objects.link(name)
            name.location=(start+15.93,1.537,1.682)
            name.rotation_euler=(pi/2,0,pi);font.materials.append(blue)
        for j,x in enumerate(windows):
            panel(x,2.564,1.53,1.015,glass,.004,.052)
            panel(x+.655,2.561,.045,.948,belt,.005)
            if j%3:panel(x,3.039,1.27,.012,metal,.006)
        for j,x in enumerate(doors):
            panel(x,2.097,1.426,2.634,gasket,.003,.108)
            panel(x,2.097,1.378,2.586,blue if j else silver,.004,.089)
            panel(x,2.513,1.342,1.721,rubber,.005,.081)
            panel(x,2.513,1.245,1.628,glass,.006,.065)
            panel(x,.815,1.319,.028,metal,.007)
            if j:
                for k in range(3):panel(x,2.976-.071*k,.501-.062*k,.023,amber,.008)
            else:panel(x+1.61,3.315,.66,.385,red,.004)
    for x in pivots[i]:
        fixed=set(s.objects)
        for dx in (-1.28,1.28):
            for side in (-1,1):
                y=.75*side
                rod((x+dx,y-.089,.46),(x+dx,y+.089,.46),.46,metal)
                rod((x+dx,y,.46),(x+dx,side*1.23,.46),.179,rubber)
                rod((x+dx,side*1.18,.46),(x+dx,side*1.36,.46),.098,metal)
                for j in range(6):
                    rod((x+dx,side*1.25,.59+j*.045),(x+dx,side*1.25,.61+j*.045),.128,metal)
            box(x+dx,0,.46,.27,2.67,.23,metal)
        box(x,0,.59,3.54,2.32,.31,rubber,.08)
        for j in range(5): box(x,0,.43+j*.065,.54,2.55,.039,metal)
        for wheel in set(s.objects)-fixed:wheel["truck"]=x
# Reflektert fjellside og solstreif i glasset
for j in range(150):
    x=-66+j*.72
    h=4.1+sin(x*.43)*.54+1.6*sin(x*.11)+random.random()*1.12
    o=box(x,24,h/2-1,.81,1,h+2,metal)
    o.visible_camera=False
    o.visible_shadow=False
for j in range(40):
    x=-40+j*1.7
    h=random.uniform(.4,2.7)
    o=box(x,17,h/2,.16,.2,h,rubber)
    o.visible_shadow=o.visible_camera=False
# Strømavtaker på BMU73A, sett fra familieenden
before=set(s.objects)
for x in (28.73,29.24,30.14,30.55,31.35):
    box(x,0,4.083,.13,1.75,.087,dark)
    for j in range(5):
        rod((x,.51,4.13+j*.049),(x,.51,4.16+j*.049),.091,dark)
for y in (-.38,.38):
    for x in (29,30,31):
        rod((x,y,4),(x,y,4.32),.08,rubber)
    rod((29,y,4.33),(31,y,4.33),.05,metal)
moving=set(s.objects)
for y in (-.38,.38):
    rod((29,y,4.33),(30.62,y,4.92),.05,rubber)
    rod((30.62,y,4.92),(28.9,y,5.54),.032,metal)
rod((30.63,-.48,4.92),(30.63,.48,4.92),.061,rubber)
rod((29.09,-.38,4.34),(29.79,.38,4.605),.028,metal)
rod((29.09,.38,4.34),(29.79,-.38,4.605),.028,metal)
for x in (28.8,29):
    rod((x,-.87,5.56),(x,.87,5.56),.025,rubber)
    for d in (-1,1): rod((x,.87*d,5.56),(x,1.06*d,5.39),.024,metal)
moving=set(s.objects)-moving
for part in set(s.objects)-before:
    part.scale.x=-1
    part.location.x=61.45
# Track, bogies and car bodies use the same centreline and crossfall.
K=2*pi/480
R=1750
speed=36
gauge=1.50
cant=.050/gauge
def track(x,phase):
    return (cos(phase)-cos(K*x-phase)+K*x*sin(phase))/(R*K*K)
def bank(x,phase):
    return -cant*cos(K*x-phase)
def heading(x,phase):
    return math.atan((sin(K*x-phase)+sin(phase))/(R*K))
from mathutils import Matrix
def mount(x,p,centre=None,yaw=None,roll=None,pivot=0):
    if centre is None:centre=track(x,p)
    if yaw is None:yaw=heading(x,p)
    if roll is None:roll=bank(x,p)
    return Matrix.Translation((x,centre,pivot)) @ Matrix.Rotation(yaw,4,'Z') @ Matrix.Rotation(roll,4,'X') @ Matrix.Translation((-x,0,-pivot))
# Keyed track geometry, including the snow shoulder. Keep top of steel at z=0.
rails=[]
def ribbon(name,y,w,z,h,m):
    stations=np.arange(-21,160,.5)
    faces=[(4*i+j,4*i+(j+1)%4,4*i+4+(j+1)%4,4*i+4+j) for i in range(len(stations)-1) for j in range(4)]
    def coords(p):
        return [mount(x,p) @ Vector((x,y+dy,z+dz)) for x in stations for dy,dz in ((-w/2,-h),(w/2,-h),(w/2,0),(-w/2,0))]
    ob=mesh(name,coords(0),faces,m)
    ob.shape_key_add(name='Basis')
    rails.append((ob,coords))
for y,steel in zip((-.75,.75),rail_steel):
    ribbon('Skinne',y,.075,-.014,.132,steel)
    ribbon('Skinnehode',y,.075,0,.014,silver)
ribbon('Snø langs sporet',0,3.18,-.098,.24,snow)
floor=box(0,0,-.4,700,700,.1,snow)
floor.visible_camera=False
def light(kind,loc,target,energy,color,size):
    data=bpy.data.lights.new(kind,kind)
    data.energy=energy; data.color=color
    if kind=='SUN': data.angle=size
    else: data.shape='DISK';data.size=size
    obj=bpy.data.objects.new(kind,data);s.collection.objects.link(obj)
    obj.location=loc;obj.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    return data

if os.getenv('DOVRE_RIM','1')=='1':
    light('SUN',(7,-9,2.85),(0,0,0),5.35,(1,.66,.36),.055)
    light('AREA',(-4,-8,6),(1,0,2),1250,(1,.76,.49),7)
    light('AREA',(-7,5,8),(1,0,2),490,(.66,.81,1),10)
    light('AREA',(4,8,10),(0,0,1),610,(1,.76,.54),8)
    # Smalt, varmt streif langs takbuen og kjølig lys fra snøen.
    edge_light=light('AREA',(8,-3,6.6),(1,0,2),305,(1,.72,.44),5)
    edge_light.shape='RECTANGLE'
    edge_light.size=10
    edge_light.size_y=2.2
else:
    light('SUN',(7,-9,3.4),(0,0,0),4.7,(1,.60,.28),.075)
    light('AREA',(-4,-8,5),(1,0,2),2200,(1,.78,.52),6)
    light('AREA',(-7,5,8),(1,0,2),525,(.66,.81,1),8)
    light('AREA',(3,7,9),(0,0,1),730,(1,.73,.43),6.4)
camera=bpy.data.cameras.new('Vålåsjø')
s.camera=bpy.data.objects.new('Kamera',camera);s.collection.objects.link(s.camera)
s.camera.location=(-18,15,2.68)
s.camera.rotation_euler=Vector((cos(.472),-sin(.472),0)).to_track_quat('-Z','Y').to_euler()
camera.lens=40.68
camera.shift_y=.018
camera.clip_end=1000
# Armene animeres med leddgeometri i snow.cpp. Behold hele modellen i .blend.
for part in moving:
    part.hide_render=True
bpy.context.view_layer.update()
base=Path(os.getenv('DOVRE_WORK','/tmp/dovre'))/'turns'
base.mkdir(parents=True,exist_ok=True)
if os.getenv('GLAZING'):
    # R er sideglass. G og B er de synlige sidene på hver sin skinne.
    base=base.parent/'glazing'
    base.mkdir(parents=True,exist_ok=True)
    s.cycles.samples=2
    s.cycles.use_denoising=False
    s.cycles.max_bounces=0
    s.view_settings.look='None'
    s.view_settings.view_transform='Raw'
    for m in bpy.data.materials:
        if not m.node_tree:continue
        nodes=m.node_tree.nodes
        em=nodes.new('ShaderNodeEmission')
        strength=1 if m==glass else .24 if m==belt else 0
        em.inputs[0].default_value=(strength,float(m==rail_steel[0]),float(m==rail_steel[1]),1)
        m.node_tree.links.new(em.outputs[0],nodes['Material Output'].inputs['Surface'])
s.render.use_persistent_data=True
bodies=[]
for obj in s.objects:
    if obj.type not in ('MESH','FONT') or not obj.visible_camera or obj.data.shape_keys:continue
    x,y,z=obj.matrix_world @ (sum((Vector(v) for v in obj.bound_box),Vector())/8)
    if abs(y)>4:continue
    i=next((i for i,b in enumerate(starts[1:]) if x<b),3)
    key=('Boggi',obj['truck']) if 'truck' in obj else ('Tak' if 28<x<35 and z>4.07 else 'Vogn',i)
    bodies.append((obj,obj.matrix_world.copy(),key))

def pose(phase):
    transforms={}
    for i,(a,b) in enumerate(pivots):
        for x in (a,b):
            transforms['Boggi',x]=mount(x,phase)
        mid=(a+b)/2
        yaw=math.atan2(track(b,phase)-track(a,phase),b-a)
        centre=(track(a,phase)+track(b,phase))/2
        # Compensate a fraction of the lateral acceleration remaining after cant.
        roll=bank(mid,phase)
        residual=math.atan(speed**2*cos(K*mid-phase)/(R*9.81))+roll
        transforms['Vogn',i]=mount(mid,phase,centre,yaw,roll-.63*residual,1.04)
        transforms['Tak',i]=mount(mid,phase,centre,yaw,0)
    return transforms
rig=os.getenv('RIG_ONLY')
if rig:
    # Apply the same interpolation to the rail shapes and running gear.
    groups={}
    for key in pose(0):
        group=bpy.data.objects.new('%s %s'%key,None)
        s.collection.objects.link(group)
        groups[key]=group
    for part in moving:part.hide_render=False
    for ob,original,key in bodies:
        ob.parent=groups[key]
        ob.matrix_basis=original
    # Vindusvisker i den redigerbare modellen. Samme bevegelse som i snow.cpp.
    def blade_points(y,z,d):
        x=1.295+(1.474 if z<2.98 else 1.382)*(z-2.98)
        return Vector((x+.089*y*y-d,y,z))
    def linkage(k):
        angle=.654*cos(2*pi*max(0,min(1,(k-294)/86)))
        y,z=1.017*sin(angle),2.886+1.017*cos(angle)/1.73
        p=blade_points
        for side in (-.052,.052):
            yield p(side,2.886,.12),p(y+side,z,.134),.014
        yield p(y-.064,z,.134),p(y+.064,z,.134),.022
        yield p(y,z-.218,.083),p(y,z+.218,.083),.016
        for side in (-.156,.156):
            yield p(y,z+side,.089),p(y,z,.14),.01
    for rear in (False,True):
        for j,(_,_,radius) in enumerate(linkage(0)):
            arm=rod((0,0,0),(0,0,1),radius,gasket)
            arm.name='Vindusvisker'
            arm.parent=groups['Vogn',3 if rear else 0]
            arm.rotation_mode='QUATERNION'
            for k in ([0] if rear else [0,*range(294,381),800]):
                u,v,_=list(linkage(k))[j]
                if rear:
                    u,v=[Vector((starts[-1]-p.x,-p.y,p.z)) for p in (u,v)]
                arm.location=u
                arm.scale.z=(v-u).length
                arm.rotation_quaternion=Vector((0,0,1)).rotation_difference(v-u)
                if not rear:
                    for path in ('location','scale','rotation_quaternion'):
                        arm.keyframe_insert(data_path=path,frame=k+1)
    s.render.fps=60
    s.frame_start=1;s.frame_end=800
for frame in range(41 if rig else int(os.getenv('POSES','40'))):
    phase=2*pi*frame/40
    transforms=pose(phase)
    for ob,coords in rails:
        key=ob.shape_key_add(name='Spor %02d'%frame) if rig else ob.data.shape_keys.key_blocks[0]
        vertices=np.asarray(coords(phase),dtype='f').ravel()
        key.data.foreach_set('co',vertices)
        if not rig:
            ob.data.vertices.foreach_set('co',vertices)
            ob.data.update()
        else:
            for delta in (-1,0,1):
                key.value=float(delta==0)
                key.keyframe_insert(data_path='value',frame=1+(frame+delta)*20)
    if rig:
        for key,ob in groups.items():
            ob.matrix_world=transforms[key]
            for path in ('location','rotation_euler'):
                ob.keyframe_insert(data_path=path,frame=1+frame*20)
    else:
        for ob,original,key in bodies:
            ob.matrix_world=transforms[key] @ original
        s.render.filepath=str(base/f'{frame:02}.png')
        bpy.ops.render.render(write_still=True)
if rig:
    for a in bpy.data.actions:
        for layer in a.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    for fc in bag.fcurves:
                        for point in fc.keyframe_points:
                            point.interpolation='LINEAR'
                        fc.update()
    s.frame_set(1)
    for ob in s.objects:
        if ob.type=='MESH' and not ob.visible_camera:ob.hide_set(True)
    bpy.ops.wm.save_as_mainfile(filepath=str(base.parent/'Type73.blend'))
