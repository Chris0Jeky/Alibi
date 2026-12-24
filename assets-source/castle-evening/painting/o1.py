from comfy import *
from PIL import Image
a=Image.open('raw/S45.png').convert('RGB')
r=Image.new('RGB',(1360,1472),(0,255,0)); r.paste(a.crop((400,0,864,1472)),(0,0)); r.save('raw/_padR.png')
l=Image.new('RGB',(1056,1472),(0,255,0)); l.paste(a.crop((0,0,496,1472)),(560,0)); l.save('raw/_padL.png')
L='flux-2-klein-4B-outpaint-lora.safetensors'
for s in (1,2,3):
    kleinl(f'oR{s}','Fill the green spaces according to the image. The dark oak bookcase ends, and to the right of it in the shadowed stone wall is an old arched oak door with iron hinges, standing half open onto a dark spiral stone stair. The oak desk continues along the bottom. Dark oil painting, same brushwork, same low light.',['raw/_padR.png'],1360,1472,s,L)
    kleinl(f'oL{s}','Fill the green spaces according to the image. The carved stone fireplace and its mantel continue to the left, then a dark stone wall with a tall narrow oak cupboard in deep shadow. The oak desk continues along the bottom. Dark oil painting, same brushwork, same low light.',['raw/_padL.png'],1056,1472,s,L)
