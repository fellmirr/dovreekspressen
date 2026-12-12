"""Interpolate between rendered Cycles poses. Keep the glazing matte separate."""
from pathlib import Path
import cv2
import sys
import numpy as np
from PIL import Image
root=Path('/tmp/dovre')
poses=root/'turns'
h,w=960,1920
cv2.setNumThreads(3)
def pose(i):
    rgba=np.asarray(Image.open(poses/f'{i:02}.png').resize((w,h),Image.Resampling.LANCZOS)).astype('f')
    rgb=rgba[:,:,:3]
    alpha=rgba[:,:,3:]/255
    x=np.arange(w,dtype='f')[None,:,None]/w
    # Distance haze. All specular highlights are already in the Cycles pass.
    haze=.53*np.exp(-5*x)
    rgb[:]=((rgb-113)*1.16+109)*(1-haze)+np.array([246,239,231])*haze
    rgb[:]=rgb.clip(0,255)*alpha
    grey=cv2.cvtColor((rgb+(1-alpha)*220).astype('uint8'),cv2.COLOR_RGB2GRAY)
    matte=np.array(Image.open(root/'glazing'/f'{i:02}.png').convert('RGB'))
    matte[:,:,0]=cv2.erode(matte[:,:,0],np.ones((2,2),np.uint8))
    matte.tofile(poses/f'{i:02}.mask')
    rgba.astype('uint8').tofile(poses/f'{i:02}.raw')
    return grey
def tween(a,b,i):
    # Dense bidirectional optical flow at the silhouette and body panels.
    flow=cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    fwd=flow.calc(a,b,None)
    rev=flow.calc(b,a,None)
    out=np.dstack([fwd,rev])
    cv2.resize(out,(w//2,h//2),interpolation=cv2.INTER_AREA).astype('f').tofile(poses/f'{i:02}.flow')
start=int(sys.argv[1]) if len(sys.argv)>1 else 0
end=int(sys.argv[2]) if len(sys.argv)>2 else 40
a=pose(start)
for i in range(start,end):
    b=pose((i+1)%40)
    tween(a,b,i)
    a=b
