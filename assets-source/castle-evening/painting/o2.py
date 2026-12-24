from comfy import *
from PIL import Image
a=Image.open('raw/S45.png').convert('RGB')
l=Image.new('RGB',(1056,1472),(0,255,0)); l.paste(a.crop((0,0,496,1472)),(560,0)); l.save('raw/_padL.png')
L='flux-2-klein-4B-outpaint-lora.safetensors'
for s in (4,5,6,7):
    kleinl(f'oL{s}','Fill the green spaces according to the image. To the left there is only a dark plain stone wall in deep shadow with an old faded woven tapestry of a forest hanging on it, and below it a tall long-case clock and a low oak chest with folded blankets. There is only one fireplace, the one on the right. The dark oak desk top continues along the bottom. Dark oil painting, same brushwork, same low light.',['raw/_padL.png'],1056,1472,s,L)
