import glob,io,base64
from PIL import Image
for f in sorted(glob.glob('/tmp/shots/*.png')):
    b=io.BytesIO();Image.open(f).convert('RGB').save(b,'JPEG',quality=65);print('IMG '+f.split('/')[-1][:-4]+' '+base64.b64encode(b.getvalue()).decode(),flush=True)
