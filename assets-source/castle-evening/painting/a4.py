from comfy import *
from a2 import STY
STY=STY.replace('late dusk, heavy rain.','late dusk.')
P={
'S':"A castle sitting room and study at dusk, tall upright picture. In the middle one huge tall gothic window with three slender lights rises nearly to the beamed ceiling, in a deep stone alcove with a cushioned window seat; the clear glass shows a deep blue storm sky, black hills and one black distant castle tower. On the left, near, a massive old stone fireplace with a bright log fire on iron dogs. On the hearth rug in the firelight an old ginger cat sleeps curled up. On the right a big worn leather armchair turned towards the fire. In the foreground at the bottom, seen from just above, the top of a plain dark oak writing desk: lying flat on it an open brown leather case folder with two blank cream sheets, and beside it a plain white cup of black coffee on a saucer. Bookshelves sink into darkness on the right.",
'T':"The view from my own chair at a dark oak writing desk in an old castle room, tall upright picture. The desk top fills the bottom quarter of the picture: an open brown leather document folder with blank cream sheets lies flat in the lamplight, beside it a plain white cup of black coffee on a saucer. Beyond the desk a worn red rug where an old ginger cat sleeps curled up, and on the left the big carved stone fireplace with a bright log fire. A worn brown leather wing chair stands on the right. Behind, in a deep stone alcove with a cushioned seat, one immensely tall narrow gothic window with two lights and small old panes reaches up into the dark timber ceiling; through the clear glass deep blue dusk, black hills and one black distant tower.",
}
if __name__=='__main__':
    for k,p in P.items():
        for s in range(41,47): zimg(f'{k}{s}',p+STY,864,1472,s)
