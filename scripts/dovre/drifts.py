"""Et 480 m langt snødekke. Vind og fonner er faste i terrenget."""
from pathlib import Path
import numpy as np
from scipy.ndimage import gaussian_filter, map_coordinates

rng=np.random.default_rng(274)
ny,nx=160,4096
y,x=np.mgrid[:ny,:nx]*np.array([.1,480/nx])[:,None,None]
def field(width,length,angle=0):
    raw=gaussian_filter(rng.normal(size=x.shape),(width/.1,length*nx/480),mode='wrap')
    if angle:
        raw=map_coordinates(raw,[(y+angle*x)/.1,x*nx/480],order=1,mode='grid-wrap')
    return raw/raw.std()
# Long variations in wind loading, with broken patches of fine wind crust.
bank=field(1.6,14)
slab=field(.69,5.5,1/15)
crust=field(.19,1.85,1/15)
grain=field(.085,.5,1/15)
texture=np.clip(.53+.39*field(.8,8),.07,1)
shelter=np.exp(-((y-2.24)/.94)**2)
h=-.18+.065*bank+.042*slab+texture*(.017*crust+.005*grain)
h+=shelter*(.075+.045*field(.5,3.9))
h=np.maximum(h,-.39)
dy,dx=np.gradient(h,.1,480/nx)
shade=np.clip(.49+1.06*dy-.79*dx+.048*slab+.066*bank+.018*texture*grain,0,1)
data=np.stack((h,shade),axis=2).astype('<f4')
data.tofile(Path('/tmp/dovre/drifts.raw'))
