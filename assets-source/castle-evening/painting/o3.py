from comfy import *
from a2 import STY
from PIL import Image
L='flux-2-klein-4B-outpaint-lora.safetensors'
for s in (8,9,10):
    kleinl(f'oL{s}','Fill the green spaces according to the image. To the left there is only a dark plain stone wall in deep shadow with an old faded woven tapestry of a forest hanging on it, and below it a long low oak chest with folded blankets. There is only one fireplace, the one on the right. The dark oak desk top continues along the bottom. Dark oil painting, same brushwork, same low light.',['raw/_padL.png'],1056,1472,s,L)
ST=STY.replace('Very low light, late dusk, heavy rain. Deep perspective, strong contrast between cold window and warm hearth.','Very low light, late dusk.')
for s in (51,52,53,54):
    zimg(f'X{s}',"View from high in a castle at late dusk over a wet courtyard: on the right, near, the black silhouette of an old square castle tower with battlements and one small arched window near the top, unlit. Behind it a deep valley of black pine woods, ridge behind ridge, low storm clouds torn open over a last strip of cold blue light. No lights anywhere, no houses, no road."+ST,1024,1472,s)
for s in (61,62,63,64,65):
    zimg(f'U{s}',"The round top room of an old castle tower at night, tall upright picture. Four tall slender lancet windows with stone mullions stand side by side around the curved wall, their clear glass showing deep blue night sky, storm cloud and black mountains. High above, dark timber rafters meet in a point, and from them hangs a big iron ring with six unlit glass lanterns on chains. On a small round table in the middle a single oil lamp burns with a warm flame beside a stack of blank papers and a plain white cup. Low curved bookshelves under the windows, a brass telescope on a stand, a wooden stool. Bare floorboards with a worn round rug. The room is empty, tidy and still."+ST,864,1472,s)
