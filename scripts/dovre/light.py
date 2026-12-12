"""Lys, dis og snø på terrengmodellen. Samme perspektiv som Blender."""
import numpy as np
from PIL import Image
from pathlib import Path
from scipy.ndimage import gaussian_filter,zoom
root=Path('/tmp/dovre')
rng=np.random.default_rng(732)
import sys
portrait='--portrait' in sys.argv
W,H=(960,1152) if portrait else (1920,960)
lift=336 if portrait else 0
def sat(x):return np.clip(x,0,1)
def mix(a,b,t):return a+(np.array(b)-a)*sat(t)[...,None]
def wash(h,w,y,x):
    return zoom(rng.normal(size=(y,x)),(h/y,w/x),order=2)
def fb(h,w,y,x):
    return sum(wash(h,w,y*2**i,x*2**i)*.62**i for i in range(7))
def save(name,a):Image.fromarray(np.clip(a,0,255).astype('uint8')).save(root/name)
y,x=np.mgrid[:H,:W]/W
y-=lift/W
x=.5+1.12*(x-.5)
n=fb(H,W,13 if portrait else 8,4)
detail=fb(H,W,32 if portrait else 23,11)
sun=np.hypot(x-.78,y-.084)
cloud=sat((n+detail*.34+.4)*.72)
sky=mix(np.array([100,140,184]),[255,228,192],(y*2.18+.48 if portrait else y*4+.27)+detail*.034)
sky=mix(sky,[255,240,223],cloud*.76)
sky=mix(sky,[255,199,133],np.exp(-sun*6)*.93)
sky+=np.exp(-sun[...,None]*27)*90
sky[sun<.011]=[255,255,244]
# Fra kartkoordinater til bildeflaten. Tre avstandsbelter med ulik luftdis.
a=np.load(root/'terrain.npy')
d=np.hypot(a[:,:,0],a[:,:,1])
theta=np.arctan(1.12*(np.arange(W)/W-.5)/1.13)
j=np.interp(theta+.472,np.linspace(-.15,.94,950),np.arange(950))
elev=np.array([np.interp(j,np.arange(950),row) for row in a[:,:,2]])/d[:,:1]
for k,(near,far,scale,bottom) in enumerate([(8500,33000,1.04,.269),(3300,8500,.71,.278),(180,3300,.29,.288)]):
    z=elev[(d[:,0]>near)&(d[:,0]<far)]*scale
    h=len(z)
    rough=fb(h,W,7,24)
    z+=rough*.00094
    # Tørr snø på lesiden, vindblåste mørke rygger i forkant.
    dz,dx=np.gradient(z)
    light=sat(.22+dx*720+dz*260+rough*.071)
    rock=sat((abs(dx)*1120+rough*.24-.59)*1.5)
    col=mix(np.array([112,139,177])-k*9,[255,218,172],light)
    col=mix(col,[56,73,103],rock*.77)
    # Synlig flate fra nær til fjern langs hver siktlinje.
    line=(bottom-z*1.13/np.cos(theta))*W+lift
    top=line.min(axis=0)
    layer=np.empty_like(sky)
    for j in range(W):
        idx=np.flatnonzero(np.diff(np.minimum.accumulate(np.r_[H,line[:,j]]))<0)[::-1]
        for ch in range(3):
            layer[:,j,ch]=np.interp(np.arange(H),np.r_[line[idx,j],line[idx[-1],j]+9],np.r_[col[idx,j,ch],(161,177,202)[ch]])
    fog=sat(.26-.085*k+(y-(top-lift)/W)*9+.11*n)
    layer=mix(layer,sky,fog)
    layer+=fb(H,W,13,22)[...,None]*8
    layer=gaussian_filter(layer,(1.7,5.8,0))
    layer=mix(layer,np.array([134,155,181]),.12)
    layer+=fb(H,W,12,12)[...,None]*9
    # Vindrygger langs fjellsiden og lyse snøfelt i søkkene
    slope=fb(H,W,7,42)
    erosion=sat((slope+.52*detail-.4)*1.55)*sat(1-(y-(top-lift)/W)*17)
    layer=mix(layer,[69,88,123],(.24-.055*k)*erosion)
    layer=mix(layer,[255,242,211],.20*sat(-slope-.23)*sat(1-(y-(top-lift)/W)*18))
    layer=mix(layer,[255,217,169],.87*np.exp(-sun*8))
    sky=mix(sky,layer,(y*W+lift-top+.75)*.65)
sky=mix(sky,[238,240,245],(y-.218)*20+.09*n)
sky=mix(sky,[153,179,212],(y-.263)*4+.055*detail)
sky+=detail[...,None]*2
name='sky-portrait' if portrait else 'sky'
save(name+'.png',sky)
(root/(name+'.raw')).write_bytes(Image.open(root/(name+'.png')).tobytes())
