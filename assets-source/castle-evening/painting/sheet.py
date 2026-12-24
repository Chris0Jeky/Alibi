import sys
from PIL import Image,ImageDraw
out,cols,w=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]); fs=sys.argv[4:]
ims=[Image.open(f'raw/{f}.png' if '/' not in f else f).convert('RGB') for f in fs]
ims=[i.resize((w,round(i.height*w/i.width)),3) for i in ims]; h=max(i.height for i in ims)
s=Image.new('RGB',(cols*w,-(-len(ims)//cols)*h)); d=ImageDraw.Draw(s)
for k,i in enumerate(ims): s.paste(i,(k%cols*w,k//cols*h)); d.text((k%cols*w+6,k//cols*h+4),fs[k],fill='white')
s.save(out,quality=90)
