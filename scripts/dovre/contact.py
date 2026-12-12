"""Kontroller hjul mot skinnehode i den lagrede Blender-modellen."""
import bpy
from mathutils import Vector
s=bpy.context.scene
trucks=[o for o in s.objects if o.name.startswith('Boggi ')]
rails=sorted([o for o in s.objects if o.name.startswith('Skinnehode')],key=lambda r:r.data.vertices[0].co.y)
assert len(trucks)==8 and len(rails)==2
def top(vertices,i):
    return (vertices[4*i+2].co+vertices[4*i+3].co)*.5
def inspect(frame):
    s.frame_set(frame)
    dg=bpy.context.evaluated_depsgraph_get()
    for rail,side in zip(rails,[-1,1]):
        verts=rail.evaluated_get(dg).data.vertices
        for bogie in trucks:
            pivot=float(bogie.name.split()[1])
            for dx in (-1.28,1.28):
                tread=bogie.matrix_world @ Vector((pivot+dx,.75*side,0))
                i=int((tread.x+21)*2)
                a,b=top(verts,i),top(verts,i+1)
                surface=a.lerp(b,(tread.x-a.x)/(b.x-a.x))
                yield abs(tread.y-surface.y),abs(tread.z-surface.z)
for step in (20,1):
    values=[d for frame in range(1,802,step) for d in inspect(frame)]
    lateral,height=[max(v)*1000 for v in zip(*values)]
    print(f'{step=} {len(values)} kontaktpunkter. Største avvik sideveis {lateral:.3f} mm og i høyden {height:.3f} mm',flush=True)
    assert lateral<37 and height<3
