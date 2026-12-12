"""Vålåsjø, sett mot nordvest. Terreng © Kartverket via Mapzen Terrain Tiles."""
from pathlib import Path
import json, subprocess, concurrent.futures
import numpy as np
from scipy.ndimage import map_coordinates
from PIL import Image
cache=Path('/tmp/dovre')
cache.mkdir(exist_ok=True)
route=json.loads((Path(__file__).resolve().parents[2]/'site/data/route.json').read_text())
p,q=[a for a in route['points'] if a[2] in (370.93,372.53)]
lon,lat=np.mean([p[:2],q[:2]],axis=0)
c=np.cos(np.radians(lat))
heading=np.arctan2((p[0]-q[0])*c,p[1]-q[1])
n=2**11
x0=(180+lon)*n/360
y0=(1-np.arcsinh(np.tan(np.radians(lat)))/np.pi)*n/2
scale=n/(40075017*c)
def tile(ij):
    i,j=ij
    f=cache/f'{i}-{j}.png'
    if not f.exists():
        subprocess.run(['curl','-fsSL','--retry','3',f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/11/{i}/{j}.png','-o',f],check=True)
    a=np.asarray(Image.open(f)).astype(float)
    return a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
i0,j0=int(x0)-4,int(y0)-4
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    tiles=list(pool.map(tile,[(i,j) for j in range(j0,j0+5) for i in range(i0,i0+5)]))
dem=np.block([tiles[k:k+5] for k in range(0,25,5)])
def sample(d,a):
    return map_coordinates(dem,[(y0-j0-d*np.cos(a)*scale)*256-.5,(x0-i0+d*np.sin(a)*scale)*256-.5],order=1,mode='nearest')
d=np.geomspace(180,32500,560)[:,None]
a=heading+np.linspace(-.15,.94,950)
z=sample(d,a)-sample(np.array([0]),0)
print(lon,lat,np.degrees(heading),z.max(),(z/d).max())
np.save(cache/'terrain',np.stack(np.broadcast_arrays(d*np.cos(a-heading),-d*np.sin(a-heading),z),axis=-1).astype('f'))

# Bearings to the southwest, seen in the glass across the line. Treat the
# distant skyline as an angular environment and keep nearby scrub separate.
with concurrent.futures.ThreadPoolExecutor(6) as pool:
    south=list(pool.map(tile,[(i,j) for j in range(j0+5,j0+8) for i in range(i0,i0+5)]))
dem=np.vstack([dem,np.block([south[k:k+5] for k in range(0,15,5)])])
angles=np.linspace(-.15,.95,2048)
distance=np.geomspace(2500,22000,360)[:,None]
heights=sample(distance,heading-angles)-sample(np.array([0]),0)
ridge=np.max(heights/distance,axis=0)
print('Reflected skyline',np.percentile(ridge,[0,25,50,75,100]))
ridge.astype('<f4').tofile(cache/'ridge.raw')
