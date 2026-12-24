from comfy import *
from PIL import Image
a=Image.open('work/study0.png')
def crop(n,b): a.crop(b).save(f'work/{n}.png'); print(n,b); return f'work/{n}.png'
K="Keep everything else exactly as it is: same framing, same brushwork, same light and colours."
cat=crop('c_cat',(560,880,1328,1392)); fire=crop('c_fire',(480,720,1056,1232)); win=crop('c_win',(784,192,1200,896)); door=crop('c_door',(1536,512,2304,1472))
def j(n,p,f,w,h,seeds):
    for s in seeds: klein(f'{n}{s}',p+' '+K,[f],w,h,s,6,w*h/1048576)
j('nocat','Remove the ginger cat. Where it lay there is only the patterned rug and the floorboards in firelight.',cat,1152,768,(1,2))
j('catup','The ginger cat is awake: it lifts its head from its paws and looks straight at the viewer with calm amber eyes, its body still curled on the rug.',cat,1152,768,(1,2,3))
j('catsit','The ginger cat no longer sleeps: it sits upright on the rug in the same place, tail around its paws, looking at the viewer.',cat,1152,768,(1,2))
j('nofire','Remove all flames. The logs are only faintly glowing red embers, the inside of the fireplace is dark sooty brick.',fire,1152,1024,(1,2))
j('green','Replace the view through every window pane with one perfectly flat pure bright green, hex 00FF00, no shading. The stone mullions and tracery stay exactly as painted.',win,832,1408,(1,2))
j('doorcat','An old ginger cat sits on the lowest stone step in the open doorway, tail around its paws, looking back at the viewer, dimly lit from the left by firelight.',door,896,1120,(1,2,3))
