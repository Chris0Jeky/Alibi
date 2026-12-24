from PIL import Image
import numpy as np
from scipy.ndimage import gaussian_filter
c=np.asarray(Image.open('raw/S45.png').convert('RGB')).astype(float)
R=np.asarray(Image.open('raw/oR1.png').convert('RGB')).astype(float)
L=np.asarray(Image.open('raw/oL8.png').convert('RGB')).astype(float)
W=560+400+1360-10; H=1472   # drop 10 px right rim
out=np.zeros((H,560+400+1360,3)); 
# colour match low freq on overlaps
def match(src,ref_s,ref_t,sig=60):
    # gain field from overlap averaged by row
    d=(ref_t-ref_s); d=gaussian_filter(d,(80,0,0)).mean(1,keepdims=True); return src+d
R2=match(R,R[:,60:400],c[:,460:800]); L2=match(L,L[:,600:1000],c[:,40:440])
out[:,:1056]=L2; out[:,560+400:560+400+1360]=R2
x=np.arange(864); f=np.clip(np.minimum((x-10)/90,(864-10-x)/110),0,1); f=(f*f*(3-2*f))[None,:,None]
under=out[:,560:1424].copy()
out[:,560:1424]=c*f+under*(1-f)
im=out[:, :W]
Image.fromarray(np.clip(im,0,255).astype('uint8')).save('work/study0.png'); print(im.shape)
